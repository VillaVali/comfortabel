import express from "express";
import multer from "multer";
import { getDb } from "./db";
import { documents, inspectionItems, inspections } from "../drizzle/schema";
import { COOKIE_NAME, resolveActiveSessionUser } from "./context";
import { eq } from "drizzle-orm";
import { validateInspectionPhotoContext } from "../shared/inspectionPhotoRules";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL } from "../shared/uploadLimits";
import { assertCapabilityOpen, ReleaseGateError } from "./featureGates";
import { assertPropertyAccess } from "./lib/membership";
import type { AccountRole } from "./lib/passport";

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES } });

function withJsonUploadErrors(uploadMiddleware: express.RequestHandler): express.RequestHandler {
  return (req, res, next) => {
    uploadMiddleware(req, res, (err?: unknown) => {
      if (!err) return next();
      if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
        res.status(413).json({ error: `Bestand te groot. Upload maximaal ${MAX_UPLOAD_LABEL}.` });
        return;
      }
      res.status(400).json({ error: "Upload kon niet worden verwerkt." });
    });
  };
}

const FORGE_URL = process.env.BUILT_IN_FORGE_API_URL!;
const FORGE_KEY = process.env.BUILT_IN_FORGE_API_KEY!;
class InspectionPhotoContextError extends Error {}

async function resolveInspectionPhotoContext(
  db: any,
  propertyId: number,
  input: { type?: string; inspectionId?: string | number; inspectionItemId?: string | number }
) {
  const validationError = validateInspectionPhotoContext(input);
  if (validationError) throw new InspectionPhotoContextError(validationError);

  if (!input.inspectionId && !input.inspectionItemId) {
    return { inspectionId: undefined, inspectionItemId: undefined };
  }

  const inspectionId = Number(input.inspectionId);
  const inspectionItemId = Number(input.inspectionItemId);
  const item = await db
    .select({ inspectionId: inspectionItems.inspectionId })
    .from(inspectionItems)
    .where(eq(inspectionItems.id, inspectionItemId))
    .limit(1);
  if (!item[0] || item[0].inspectionId !== inspectionId) {
    throw new InspectionPhotoContextError("Dit inspectieonderdeel hoort niet bij de gekozen inspectie.");
  }

  const inspection = await db
    .select({ propertyId: inspections.propertyId })
    .from(inspections)
    .where(eq(inspections.id, inspectionId))
    .limit(1);
  if (!inspection[0] || inspection[0].propertyId !== propertyId) {
    throw new InspectionPhotoContextError("Deze inspectie hoort niet bij de gekozen woning.");
  }

  return { inspectionId, inspectionItemId };
}

// Middleware: require admin
async function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  try {
    const user = await resolveActiveSessionUser(req.cookies?.[COOKIE_NAME]);
    if (!user) { res.status(401).json({ error: "Ongeldige sessie" }); return; }
    if (user.role !== "admin") { res.status(403).json({ error: "Geen toegang" }); return; }
    next();
  } catch {
    res.status(401).json({ error: "Ongeldige sessie" });
  }
}

// Middleware: require any authenticated user (client upload)
async function requireUser(req: express.Request, res: express.Response, next: express.NextFunction) {
  try {
    const user = await resolveActiveSessionUser(req.cookies?.[COOKIE_NAME]);
    if (!user) { res.status(401).json({ error: "Ongeldige sessie" }); return; }
    (req as any).userId = user.id;
    (req as any).userRole = user.role;
    next();
  } catch {
    res.status(401).json({ error: "Ongeldige sessie" });
  }
}

function requireDocumentStorageOpen(_req: express.Request, res: express.Response, next: express.NextFunction) {
  try {
    assertCapabilityOpen("document_storage");
    next();
  } catch (error) {
    const message = error instanceof ReleaseGateError ? error.message : "Documentopslag is tijdelijk niet beschikbaar.";
    res.status(503).json({ error: message, code: "SECURITY_RELEASE_STOP" });
  }
}

// POST /api/upload/client — client-side document/photo upload (any authenticated user)
// Allowed types: foto, keuring, overig (not rapport/factuur which are staff-generated)
const ALLOWED_CLIENT_TYPES = ["foto", "keuring", "overig"];
const ALLOWED_MIME = ["image/jpeg", "image/png", "image/webp", "application/pdf",
  "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"];
const clientUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES } });

router.post("/client", requireUser, requireDocumentStorageOpen, withJsonUploadErrors(clientUpload.single("file")), async (req, res) => {
  try {
    if (!req.file) { res.status(400).json({ error: "Geen bestand ontvangen" }); return; }
    if (!ALLOWED_MIME.includes(req.file.mimetype)) {
      res.status(400).json({ error: "Bestandstype niet toegestaan. Gebruik PDF, JPG, PNG of Word." }); return;
    }
    const { propertyId, inspectionId, inspectionItemId, title, type = "foto" } = req.body;
    if (!propertyId) { res.status(400).json({ error: "propertyId is verplicht" }); return; }
    if (!ALLOWED_CLIENT_TYPES.includes(type)) {
      res.status(400).json({ error: "Type niet toegestaan voor klant-upload" }); return;
    }
    // Verify the user has access to this property through the single central
    // rights model (staff override, propertyMembers authority, legacy bridge only
    // when no membership row exists). Pending, revoked and pending_applicant rows
    // never fall through to the legacy customer link.
    const db = await getDb();
    if (!db) { res.status(500).json({ error: "Database niet beschikbaar" }); return; }
    const userId = (req as any).userId as number;
    const userRole = (req as any).userRole as AccountRole;
    const propId = Number(propertyId);
    if (!Number.isInteger(propId) || propId <= 0) { res.status(400).json({ error: "propertyId is ongeldig" }); return; }
    try {
      await assertPropertyAccess(db, { id: userId, role: userRole }, propId);
    } catch {
      res.status(403).json({ error: "Geen toegang tot deze woning" }); return;
    }
    if ((inspectionId || inspectionItemId) && !req.file.mimetype.startsWith("image/")) {
      res.status(400).json({ error: "Aan een inspectieonderdeel kan alleen een afbeelding worden gekoppeld." }); return;
    }
    const photoContext = await resolveInspectionPhotoContext(db, propId, { type, inspectionId, inspectionItemId });
    const safeName = req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");
    const fileKey = photoContext.inspectionItemId
      ? `documents/client/inspection/${photoContext.inspectionId}/item/${photoContext.inspectionItemId}/${Date.now()}_${safeName}`
      : `documents/client/${Date.now()}_${safeName}`;
    const form = new FormData();
    form.append("file", new Blob([req.file.buffer], { type: req.file.mimetype }), safeName);
    form.append("path", fileKey);
    const forgeRes = await fetch(`${FORGE_URL}/v1/storage/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${FORGE_KEY}` },
      body: form as unknown as BodyInit,
    });
    if (!forgeRes.ok) { res.status(500).json({ error: "Upload mislukt" }); return; }
    const { url: fileUrl } = await forgeRes.json() as { url: string };
    const result = await db.insert(documents).values({
      propertyId: propId,
      inspectionId: photoContext.inspectionId,
      inspectionItemId: photoContext.inspectionItemId,
      uploadedBy: userId,
      type: type as "foto" | "keuring" | "overig",
      contextSource: photoContext.inspectionItemId ? "customer_request" : "general",
      title: title || req.file.originalname,
      fileUrl,
      fileKey,
      mimeType: req.file.mimetype,
    });
    res.json({ id: Number((result[0] as { insertId: number }).insertId), fileUrl, fileKey });
  } catch (err) {
    if (err instanceof InspectionPhotoContextError) { res.status(400).json({ error: err.message }); return; }
    console.error("Client upload error:", err);
    res.status(500).json({ error: "Onverwachte fout bij upload" });
  }
});

// POST /api/upload — upload a document and save to DB
router.post("/", requireAdmin, requireDocumentStorageOpen, withJsonUploadErrors(upload.single("file")), async (req, res) => {
  try {
    if (!req.file) { res.status(400).json({ error: "Geen bestand ontvangen" }); return; }

    const { propertyId, inspectionId, inspectionItemId, title, type = "overig" } = req.body;
    if (!propertyId) { res.status(400).json({ error: "propertyId is verplicht" }); return; }

    if ((inspectionId || inspectionItemId) && !req.file.mimetype.startsWith("image/")) {
      res.status(400).json({ error: "Aan een inspectieonderdeel kan alleen een afbeelding worden gekoppeld." }); return;
    }

    const db = await getDb();
    if (!db) { res.status(500).json({ error: "Database niet beschikbaar" }); return; }
    const photoContext = await resolveInspectionPhotoContext(db, Number(propertyId), { type, inspectionId, inspectionItemId });

    const fileExt = req.file.originalname.split(".").pop() || "bin";
    const safeName = req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");
    const fileKey = photoContext.inspectionItemId
      ? `documents/inspection/${photoContext.inspectionId}/item/${photoContext.inspectionItemId}/${Date.now()}_${safeName}`
      : `documents/${Date.now()}_${safeName}`;

    // Upload to Forge storage
    const form = new FormData();
    form.append("file", new Blob([req.file.buffer], { type: req.file.mimetype }), safeName);
    form.append("path", fileKey);

    const forgeRes = await fetch(`${FORGE_URL}/v1/storage/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${FORGE_KEY}` },
      body: form as unknown as BodyInit,
    });

    if (!forgeRes.ok) {
      const err = await forgeRes.text();
      console.error("Forge upload error:", err);
      res.status(500).json({ error: "Upload mislukt" }); return;
    }

    const { url: fileUrl } = await forgeRes.json() as { url: string };

    const result = await db.insert(documents).values({
      propertyId: Number(propertyId),
      inspectionId: photoContext.inspectionId,
      inspectionItemId: photoContext.inspectionItemId,
      type: type as "rapport" | "offerte" | "factuur" | "keuring" | "foto" | "overig",
      contextSource: photoContext.inspectionItemId ? "admin_inspection" : "general",
      title: title || req.file.originalname,
      fileUrl,
      fileKey,
      mimeType: req.file.mimetype,
    });

    res.json({ id: Number((result[0] as { insertId: number }).insertId), fileUrl, fileKey });
  } catch (err) {
    if (err instanceof InspectionPhotoContextError) { res.status(400).json({ error: err.message }); return; }
    console.error("Upload error:", err);
    res.status(500).json({ error: "Onverwachte fout bij upload" });
  }
});

export { router as uploadRouter };
