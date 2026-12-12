import { Router, type Request } from "express";
import { z } from "zod";
import { assertCapabilityOpen, ReleaseGateError } from "./featureGates";

const router = Router();
const PDOK_FREE_URL = "https://api.pdok.nl/bzk/locatieserver/search/v3_1/free";
const MAX_REQUESTS_PER_WINDOW = 20;
const WINDOW_MS = 15 * 60 * 1000;
const requestWindows = new Map<string, { startedAt: number; count: number }>();

const addressInputSchema = z.object({
  postalCode: z.string().trim().toUpperCase().regex(/^[1-9][0-9]{3}\s?[A-Z]{2}$/, "Ongeldige postcode"),
  houseNumber: z.string().trim().regex(/^[1-9][0-9]{0,4}$/, "Ongeldig huisnummer"),
});

type PdokDoc = Record<string, unknown>;

function getClientKey(req: Request) {
  return req.ip || req.socket.remoteAddress || "unknown";
}

function isRateLimited(req: Request) {
  const now = Date.now();
  const key = getClientKey(req);
  const current = requestWindows.get(key);
  if (!current || now - current.startedAt >= WINDOW_MS) {
    requestWindows.set(key, { startedAt: now, count: 1 });
    return false;
  }
  current.count += 1;
  return current.count > MAX_REQUESTS_PER_WINDOW;
}

function text(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function normalizePdokCandidate(doc: PdokDoc) {
  return {
    sourceId: text(doc.id),
    displayName: text(doc.weergavenaam),
    postalCode: text(doc.postcode),
    houseNumber: typeof doc.huisnummer === "number" ? doc.huisnummer : null,
    street: text(doc.straatnaam),
    city: text(doc.woonplaatsnaam),
    municipality: text(doc.gemeentenaam),
    bagObjectId: text(doc.adresseerbaarobject_id),
    numberDesignationId: text(doc.nummeraanduiding_id),
    centroid: text(doc.centroide_ll),
    source: "PDOK Locatieserver v3.1",
  };
}

router.get("/address", async (req, res) => {
  try {
    assertCapabilityOpen("public_data");
  } catch (error) {
    const message = error instanceof ReleaseGateError ? error.message : "Openbare bronverrijking is tijdelijk niet beschikbaar.";
    return res.status(503).json({ error: message, code: "SECURITY_RELEASE_STOP" });
  }
  if (isRateLimited(req)) {
    return res.status(429).json({ error: "Te veel adresaanvragen. Probeer het later opnieuw." });
  }

  const parsed = addressInputSchema.safeParse({
    postalCode: req.query.postalCode,
    houseNumber: req.query.houseNumber,
  });
  if (!parsed.success) {
    return res.status(400).json({ error: "Vul een geldige postcode en huisnummer in." });
  }

  const postalCode = parsed.data.postalCode.replace(/\s/g, "");
  const query = `${postalCode} ${parsed.data.houseNumber}`;
  const params = new URLSearchParams({
    q: query,
    fq: "type:adres",
    rows: "5",
    fl: "id weergavenaam postcode huisnummer straatnaam woonplaatsnaam gemeentenaam adresseerbaarobject_id nummeraanduiding_id centroide_ll",
    wt: "json",
  });

  try {
    const response = await fetch(`${PDOK_FREE_URL}?${params.toString()}`, {
      // PDOK can respond just beyond 3.5s under normal public-network load.
      // Eight seconds keeps the onboarding responsive while avoiding false
      // “unreachable source” fallbacks for valid official address lookups.
      signal: AbortSignal.timeout(8000),
      headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      return res.status(502).json({ error: "De openbare adresbron is tijdelijk niet beschikbaar." });
    }
    const payload = (await response.json()) as { response?: { docs?: PdokDoc[] } };
    const docs = Array.isArray(payload.response?.docs) ? payload.response.docs : [];
    return res.json({
      candidates: docs.map(normalizePdokCandidate),
      source: "PDOK Locatieserver v3.1",
      retrievedAt: new Date().toISOString(),
    });
  } catch {
    return res.status(502).json({ error: "De openbare adresbron kon niet worden bereikt. Probeer het later opnieuw." });
  }
});

export { router as publicDataRouter };
