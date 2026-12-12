import express from "express";
import multer from "multer";
import { eq } from "drizzle-orm";
import { users } from "../drizzle/schema";
import { getDb } from "./db";
import { COOKIE_NAME, verifySessionToken } from "./context";
import { CTO_SYNTHETIC_TEST_BATCH, MAX_CONCEPT_DOCUMENT_BYTES } from "../shared/invoercentrum";
import { assertCapabilityOpen, ReleaseGateError } from "./featureGates";
import {
  findPrivateEvidenceForDownload,
  registerPrivateSyntheticEvidence,
  type EvidenceActor,
  type PrivateEvidenceStorage,
} from "./invoercentrumEvidence";

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_CONCEPT_DOCUMENT_BYTES, files: 1 } });
const FORGE_URL = process.env.BUILT_IN_FORGE_API_URL;
const FORGE_KEY = process.env.BUILT_IN_FORGE_API_KEY;

type AdminRequest = express.Request & { sprint2Actor?: EvidenceActor };

function requireEvidenceStorageOpen(_req: express.Request, res: express.Response, next: express.NextFunction) {
  try {
    assertCapabilityOpen("document_storage");
    next();
  } catch (error) {
    const message = error instanceof ReleaseGateError ? error.message : "Privébewijsopslag is tijdelijk niet beschikbaar.";
    res.status(503).json({ error: message, code: "SECURITY_RELEASE_STOP" });
  }
}

function withJsonUploadErrors(middleware: express.RequestHandler): express.RequestHandler {
  return (req, res, next) => {
    middleware(req, res, (error?: unknown) => {
      if (!error) return next();
      if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
        res.status(413).json({ error: "Bestand is groter dan 20 MB." });
        return;
      }
      res.status(400).json({ error: "Upload kon niet veilig worden verwerkt." });
    });
  };
}

async function requireSprint2TestAdmin(req: AdminRequest, res: express.Response, next: express.NextFunction) {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) { res.status(401).json({ error: "Niet ingelogd" }); return; }
  const session = await verifySessionToken(token);
  if (!session) { res.status(401).json({ error: "Ongeldige sessie" }); return; }
  const db = await getDb();
  if (!db) { res.status(500).json({ error: "Database niet beschikbaar" }); return; }
  const user = (await db.select({ id: users.id, role: users.role, isActive: users.isActive }).from(users)
    .where(eq(users.id, session.userId)).limit(1))[0];
  if (!user?.isActive) { res.status(403).json({ error: "Geen toegang" }); return; }
  if (user.role !== "admin" && user.role !== "manager") { res.status(403).json({ error: "Geen toegang tot de afgeschermde testomgeving" }); return; }
  req.sprint2Actor = {
    userId: user.id,
    label: `authenticated_${user.role}`,
    ipAddress: typeof req.headers["x-forwarded-for"] === "string" ? req.headers["x-forwarded-for"].split(",")[0]?.trim() : req.ip ?? null,
  };
  next();
}

const forgePrivateStorage: PrivateEvidenceStorage = {
  async put({ key, buffer, mimeType }) {
    if (!FORGE_URL || !FORGE_KEY) throw new Error("Private storage is niet beschikbaar.");
    const form = new FormData();
    form.append("file", new Blob([buffer], { type: mimeType }), "synthetic-evidence");
    form.append("path", key);
    const response = await fetch(`${FORGE_URL}/v1/storage/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${FORGE_KEY}` },
      body: form as unknown as BodyInit,
    });
    if (!response.ok) throw new Error("Private storage upload failed");
    // The generated URL is intentionally discarded. Only the opaque key is persisted.
    await response.json();
    return { key };
  },
};

router.post("/evidence", requireSprint2TestAdmin, requireEvidenceStorageOpen, withJsonUploadErrors(upload.single("file")), async (req: AdminRequest, res) => {
  try {
    if (!req.file) { res.status(400).json({ error: "Geen bestand ontvangen" }); return; }
    if (req.body.testBatchKey !== CTO_SYNTHETIC_TEST_BATCH) { res.status(403).json({ error: "Alleen de afgeschermde CTO-testbatch is beschikbaar" }); return; }
    const evidenceType = req.body.evidenceType;
    if (evidenceType !== "photo" && evidenceType !== "document") { res.status(400).json({ error: "Kies foto of PDF als bewijssoort." }); return; }
    const passportDraftId = req.body.passportDraftId ? Number(req.body.passportDraftId) : undefined;
    if (req.body.passportDraftId && (!Number.isInteger(passportDraftId) || (passportDraftId ?? 0) <= 0)) {
      res.status(400).json({ error: "Conceptreferentie is ongeldig." }); return;
    }
    const db = await getDb();
    if (!db || !req.sprint2Actor) { res.status(500).json({ error: "Testomgeving niet beschikbaar" }); return; }
    const result = await registerPrivateSyntheticEvidence(db, {
      testBatchKey: CTO_SYNTHETIC_TEST_BATCH,
      passportDraftId,
      evidenceType,
      originalName: req.file.originalname,
      declaredMimeType: req.file.mimetype,
      buffer: req.file.buffer,
    }, req.sprint2Actor, forgePrivateStorage);
    res.status(result.duplicate ? 200 : 201).json({
      ...result,
      // Never expose a storage key or unguarded object URL in the upload response.
      storage: result.storage,
      private: true,
      activePropertyChanged: false,
    });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && "message" in error) {
      const typed = error as { code: string; message: string };
      const status = typed.code === "PAYLOAD_TOO_LARGE" ? 413 : typed.code === "NOT_FOUND" ? 404 : typed.code === "FORBIDDEN" ? 403 : 400;
      res.status(status).json({ error: typed.message });
      return;
    }
    console.error("[invoercentrum] private evidence upload failed", error);
    res.status(500).json({ error: "Privébewijs kon niet worden opgeslagen." });
  }
});

router.get("/evidence/:id/download", requireSprint2TestAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) { res.status(400).json({ error: "Ongeldige bewijsreferentie." }); return; }
    const db = await getDb();
    if (!db) { res.status(500).json({ error: "Testomgeving niet beschikbaar" }); return; }
    const evidence = await findPrivateEvidenceForDownload(db, id);
    const storageKey = evidence.storageKey;
    if (!storageKey) { res.status(404).json({ error: "Privébewijs niet beschikbaar." }); return; }
    // Auth is checked before redirect; the underlying Manus storage issues a signed redirect.
    res.redirect(302, `/manus-storage/${encodeURIComponent(storageKey)}`);
  } catch (error) {
    const message = error && typeof error === "object" && "message" in error ? String((error as { message: unknown }).message) : "Privébewijs niet beschikbaar.";
    res.status(404).json({ error: message });
  }
});

export { router as invoercentrumEvidenceRouter };
