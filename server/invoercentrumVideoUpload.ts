import express from "express";
import { eq } from "drizzle-orm";
import { users } from "../drizzle/schema";
import { getDb } from "./db";
import { COOKIE_NAME, verifySessionToken } from "./context";
import { SPRINT3_SYNTHETIC_TEST_BATCH } from "../shared/invoercentrum";
import {
  addManualVideoTimelineProposal,
  createSyntheticVideoSession,
  finalizeSyntheticVideoSession,
  forgeVideoStorage,
  getSyntheticVideoSessionStatus,
  uploadSyntheticVideoChunk,
} from "./invoercentrumVideo";
import type { EvidenceActor } from "./invoercentrumEvidence";

const router = express.Router();
type AdminRequest = express.Request & { sprint3Actor?: EvidenceActor };

async function requireSprint3TestAdmin(req: AdminRequest, res: express.Response, next: express.NextFunction) {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) { res.status(401).json({ error: "Niet ingelogd" }); return; }
  const session = await verifySessionToken(token);
  if (!session) { res.status(401).json({ error: "Ongeldige sessie" }); return; }
  const db = await getDb();
  if (!db) { res.status(500).json({ error: "Database niet beschikbaar" }); return; }
  const user = (await db.select({ id: users.id, role: users.role, isActive: users.isActive }).from(users).where(eq(users.id, session.userId)).limit(1))[0];
  if (!user?.isActive) { res.status(403).json({ error: "Geen toegang" }); return; }
  if (user.role !== "admin" && user.role !== "manager") { res.status(403).json({ error: "Geen toegang tot de afgeschermde testomgeving" }); return; }
  req.sprint3Actor = {
    userId: user.id,
    label: `authenticated_${user.role}`,
    ipAddress: typeof req.headers["x-forwarded-for"] === "string" ? req.headers["x-forwarded-for"].split(",")[0]?.trim() : req.ip ?? null,
  };
  next();
}

function inputString(value: unknown, max: number) {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= max ? value.trim() : null;
}

router.post("/video/sessions", requireSprint3TestAdmin, async (req: AdminRequest, res) => {
  try {
    const fixtureId = inputString(req.body?.fixtureId, 120);
    if (!fixtureId || req.body?.testBatchKey !== SPRINT3_SYNTHETIC_TEST_BATCH || !req.sprint3Actor) { res.status(400).json({ error: "Ongeldige synthetische videosessie." }); return; }
    const db = await getDb();
    if (!db) { res.status(500).json({ error: "Testomgeving niet beschikbaar" }); return; }
    const result = await createSyntheticVideoSession(db, { testBatchKey: SPRINT3_SYNTHETIC_TEST_BATCH, fixtureId }, req.sprint3Actor);
    res.status(201).json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Videosessie kon niet worden aangemaakt.";
    res.status(400).json({ error: message });
  }
});

router.get("/video/sessions/:sessionKey", requireSprint3TestAdmin, async (req: AdminRequest, res) => {
  try {
    if (!req.sprint3Actor) { res.status(500).json({ error: "Testomgeving niet beschikbaar" }); return; }
    const db = await getDb();
    if (!db) { res.status(500).json({ error: "Testomgeving niet beschikbaar" }); return; }
    res.json(await getSyntheticVideoSessionStatus(db, req.params.sessionKey, req.sprint3Actor));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Videosessie niet beschikbaar.";
    res.status(404).json({ error: message });
  }
});

// No browser bytes are accepted. The server reads the exact allowlisted chunk by fixture ID.
router.post("/video/sessions/:sessionKey/chunks/:chunkIndex", requireSprint3TestAdmin, async (req: AdminRequest, res) => {
  try {
    if (!req.sprint3Actor) { res.status(500).json({ error: "Testomgeving niet beschikbaar" }); return; }
    const chunkIndex = Number(req.params.chunkIndex);
    if (!Number.isInteger(chunkIndex)) { res.status(400).json({ error: "Ongeldig chunknummer." }); return; }
    const db = await getDb();
    if (!db) { res.status(500).json({ error: "Testomgeving niet beschikbaar" }); return; }
    const status = await getSyntheticVideoSessionStatus(db, req.params.sessionKey, req.sprint3Actor);
    const { syntheticVideoFixture } = await import("./invoercentrumVideo");
    const fixture = syntheticVideoFixture(status.fixtureId as "video-fixture-3chunk-v1" | "video-fixture-4chunk-v1");
    const start = chunkIndex * fixture.chunkBytes;
    const bytes = fixture.bytes.subarray(start, Math.min(start + fixture.chunkBytes, fixture.bytes.length));
    const result = await uploadSyntheticVideoChunk(db, { sessionKey: req.params.sessionKey, chunkIndex, bytes, declaredMimeType: "video/mp4" }, req.sprint3Actor, forgeVideoStorage);
    res.status(result.duplicate ? 200 : 201).json({ ...result, private: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Videochunk kon niet worden verwerkt.";
    res.status(400).json({ error: message });
  }
});

router.post("/video/sessions/:sessionKey/finalize", requireSprint3TestAdmin, async (req: AdminRequest, res) => {
  try {
    if (!req.sprint3Actor) { res.status(500).json({ error: "Testomgeving niet beschikbaar" }); return; }
    const db = await getDb();
    if (!db) { res.status(500).json({ error: "Testomgeving niet beschikbaar" }); return; }
    res.json(await finalizeSyntheticVideoSession(db, req.params.sessionKey, req.sprint3Actor, forgeVideoStorage));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Video kon niet worden afgerond.";
    res.status(400).json({ error: message });
  }
});

router.post("/video/sessions/:sessionKey/timeline", requireSprint3TestAdmin, async (req: AdminRequest, res) => {
  try {
    if (!req.sprint3Actor) { res.status(500).json({ error: "Testomgeving niet beschikbaar" }); return; }
    const timestampMs = Number(req.body?.timestampMs);
    const endTimestampMs = req.body?.endTimestampMs === undefined || req.body?.endTimestampMs === "" ? undefined : Number(req.body.endTimestampMs);
    const component = inputString(req.body?.component, 120);
    const observation = inputString(req.body?.observation, 2000);
    if (!Number.isInteger(timestampMs) || (endTimestampMs !== undefined && !Number.isInteger(endTimestampMs)) || !component || !observation) { res.status(400).json({ error: "Tijdstip, component en observatie zijn verplicht." }); return; }
    const db = await getDb();
    if (!db) { res.status(500).json({ error: "Testomgeving niet beschikbaar" }); return; }
    res.status(201).json(await addManualVideoTimelineProposal(db, { sessionKey: req.params.sessionKey, timestampMs, endTimestampMs, component, observation }, req.sprint3Actor));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Videotijdlijnvoorstel kon niet worden toegevoegd.";
    res.status(400).json({ error: message });
  }
});

export { router as invoercentrumVideoRouter };
