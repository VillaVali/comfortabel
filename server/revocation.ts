import { Router } from "express";
import rateLimit from "express-rate-limit";
import { randomInt } from "node:crypto";
import { eq } from "drizzle-orm";
import { revocationRequests } from "../drizzle/schema";
import { getDb } from "./db";
import { writeAudit } from "./lib/audit";
import { sendRevocationConfirmationEmail } from "./email";
import { z } from "zod";

const submitLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Te veel verzoeken. Probeer het later opnieuw." },
});

const revocationSchema = z.object({
  name: z.string().trim().min(2).max(200),
  email: z.string().trim().email().max(320),
  contractReference: z.string().trim().min(2).max(100),
  reason: z.string().trim().max(2000).optional().default(""),
  company: z.string().max(200).optional().default(""),
});

type StoredRevocation = {
  reference: string;
  name: string;
  email: string;
  contractReference: string;
  reason: string;
  receivedAt: string;
  status: "received";
  receiptMode: "on_screen" | "email_pending";
  auditAction: "revocation.request_received";
  emailStatus: "not_sent" | "pending" | "sent" | "failed" | "mocked";
};

const mockRevocations: StoredRevocation[] = [];
const mockRevocationAudits: Array<{ action: string; reference: string; receivedAt: string }> = [];

function createReference(now: Date): string {
  const date = now.toISOString().slice(0, 10).replace(/-/g, "");
  const suffix = randomInt(100000, 1000000).toString();
  return `COMF-HR-${date}-${suffix}`;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function getMockRevocations(): readonly StoredRevocation[] {
  return mockRevocations;
}

export function clearMockRevocations(): void {
  mockRevocations.length = 0;
  mockRevocationAudits.length = 0;
}

export function getMockRevocationAudits(): readonly typeof mockRevocationAudits[number][] {
  return mockRevocationAudits;
}

export const revocationRouter = Router();

revocationRouter.post("/", submitLimiter, async (req, res) => {
  const parsed = revocationSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Vul naam, e-mailadres en contractreferentie correct in." });
  }

  // Honeypot: do not create a case for automated submissions.
  if (parsed.data.company) {
    return res.status(201).json({ success: true, receiptMode: "on_screen" });
  }

  const now = new Date();
  const reference = createReference(now);
  const email = normalizeEmail(parsed.data.email);
  const contractReference = parsed.data.contractReference.trim();
  const dedupeKey = `${email}|${contractReference.toLowerCase()}`;
  const storageMode = process.env.REVOCATION_STORAGE_MODE ?? (process.env.NODE_ENV === "production" ? "database" : "mock");
  const emailMode = process.env.REVOCATION_EMAIL_MODE ?? (process.env.NODE_ENV === "production" ? "live" : "mock");
  const receiptMode: StoredRevocation["receiptMode"] = emailMode === "live" ? "email_pending" : "on_screen";
  const initialEmailStatus: StoredRevocation["emailStatus"] = emailMode === "mock" ? "mocked" : "not_sent";

  if (storageMode === "mock") {
    const existing = mockRevocations.find(item => `${item.email}|${item.contractReference.toLowerCase()}` === dedupeKey);
    if (existing) {
      return res.status(200).json({
        success: true,
        reference: existing.reference,
        receivedAt: existing.receivedAt,
        status: existing.status,
        receiptMode: existing.receiptMode,
        emailStatus: existing.emailStatus,
        replayed: true,
      });
    }
    mockRevocations.push({
      reference,
      name: parsed.data.name,
      email,
      contractReference,
      reason: parsed.data.reason,
      receivedAt: now.toISOString(),
      status: "received",
      receiptMode,
      emailStatus: initialEmailStatus,
      auditAction: "revocation.request_received",
    });
    mockRevocationAudits.push({ action: "revocation.request_received", reference, receivedAt: now.toISOString() });
    mockRevocationAudits.push({ action: "revocation.email", reference, receivedAt: now.toISOString() });
    return res.status(201).json({
      success: true,
      reference,
      receivedAt: now.toISOString(),
      status: "received",
      receiptMode,
      emailStatus: initialEmailStatus,
      emailConfirmation: emailMode === "mock" ? "mocked" : "not_sent_in_preview",
    });
  }

  const db = await getDb();
  if (!db) return res.status(503).json({ error: "Herroepingen zijn tijdelijk niet beschikbaar." });

  try {
    const [existing] = await db.select().from(revocationRequests).where(eq(revocationRequests.dedupeKey, dedupeKey)).limit(1);
    if (existing) {
      return res.status(200).json({
        success: true,
        reference: existing.reference,
        receivedAt: existing.receivedAt.toISOString(),
        status: existing.status,
        receiptMode,
        emailStatus: existing.emailStatus,
        replayed: true,
      });
    }

    const inserted = await db.insert(revocationRequests).values({
      reference,
      dedupeKey,
      name: parsed.data.name,
      email,
      contractReference,
      reason: parsed.data.reason || null,
      receivedAt: now,
      status: "received",
      emailStatus: initialEmailStatus,
    });
    const requestId = Number((inserted[0] as any).insertId);

    await writeAudit(db, {
      action: "revocation.request_received",
      entityType: "revocationRequest",
      entityId: requestId,
      newValue: { reference, status: "received", receiptMode },
      ipAddress: req.ip ?? null,
    });

    let emailStatus: StoredRevocation["emailStatus"] = initialEmailStatus;
    let emailError: string | null = null;
    if (emailMode === "live") {
      await db.update(revocationRequests).set({ emailStatus: "pending" }).where(eq(revocationRequests.id, requestId));
      const confirmation = await sendRevocationConfirmationEmail({
        to: email,
        name: parsed.data.name,
        reference,
        receivedAt: now.toLocaleString("nl-NL", { timeZone: "Europe/Amsterdam" }),
      });
      emailStatus = confirmation.success ? "sent" : "failed";
      emailError = confirmation.success ? null : (confirmation.error ?? "E-mail kon niet worden verzonden.").slice(0, 500);
      await db.update(revocationRequests).set({ emailStatus, emailSentAt: confirmation.success ? new Date() : null, emailError }).where(eq(revocationRequests.id, requestId));
      await writeAudit(db, {
        action: "revocation.email",
        entityType: "revocationRequest",
        entityId: requestId,
        newValue: { reference, emailStatus, errorRecorded: Boolean(emailError) },
        ipAddress: req.ip ?? null,
      });
    }

    return res.status(201).json({
      success: true,
      reference,
      receivedAt: now.toISOString(),
      status: "received",
      receiptMode,
      emailStatus,
      emailConfirmation: emailStatus === "sent" ? "sent" : emailStatus === "failed" ? "failed_but_request_valid" : emailStatus,
    });
  } catch (error) {
    console.error("[Revocation] Submit failed:", error);
    return res.status(500).json({ error: "De herroeping kon niet veilig worden opgeslagen. Probeer het opnieuw." });
  }
});

export { revocationSchema };
