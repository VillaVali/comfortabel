import { Router, type RequestHandler } from "express";
import { randomUUID } from "node:crypto";
import multer from "multer";
import { getDb } from "./db";
import {
  properties,
  customers,
  inspections,
  maintenanceIssues,
  maintenancePlanning,
  chatMessages,
  aiChatUsage,
  documents,
} from "../drizzle/schema";
import { eq, and, desc, asc } from "drizzle-orm";
import { verifySessionToken, COOKIE_NAME } from "./context";
import { users } from "../drizzle/schema";
import { PLAN_FEATURES, type SubscriptionTier } from "../shared/const";
import { commitCredits, CreditError, releaseCredits, reserveCredits } from "./credits";
import { canUserAccessProperty } from "./lib/membership";
import { canUseValidatedFeatures, type AccountRole } from "./lib/passport";
import { clientIp, writeAudit } from "./lib/audit";
import {
  assertCapabilityOpen,
  isCapabilityOpen,
  isLimitedReleaseActiveFor,
  limitedReleaseAllows,
  ReleaseGateError,
} from "./featureGates";
import {
  formatMatiPhotoAnalysis,
  isMatiPhotoAnalysis,
  MATI_ANALYSIS_MAX_IMAGE_BYTES,
  validateMatiAnalysisImage,
} from "../shared/matiPhotoAnalysis";

export const chatRouter = Router();

// Free receives two monthly credits and a standard Mati question costs two credits.
// Keep the visible question limit aligned with that allowance.
const FREE_TIER_MONTHLY_LIMIT = 1;
const matiImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MATI_ANALYSIS_MAX_IMAGE_BYTES },
});

function withMatiPhotoUploadErrors(uploadMiddleware: ReturnType<typeof matiImageUpload.single>) {
  return (req: Parameters<typeof uploadMiddleware>[0], res: Parameters<typeof uploadMiddleware>[1], next: Parameters<typeof uploadMiddleware>[2]) => {
    uploadMiddleware(req, res, (err?: unknown) => {
      if (!err) return next();
      if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
        res.status(413).json({ error: "Deze foto is te groot voor Mati. Kies een foto van maximaal 10 MB." });
        return;
      }
      res.status(400).json({ error: "De foto kon niet worden verwerkt." });
    });
  };
}

const requireMatiPhotoUser: RequestHandler = async (req, res, next) => {
  try {
    const token = req.cookies?.[COOKIE_NAME];
    if (!token) { res.status(401).json({ error: "Niet ingelogd" }); return; }
    const payload = await verifySessionToken(token);
    if (!payload) { res.status(401).json({ error: "Sessie verlopen" }); return; }
    const db = await getDb();
    if (!db) { res.status(500).json({ error: "Database niet beschikbaar" }); return; }
    const [user] = await db.select().from(users).where(eq(users.id, payload.userId)).limit(1);
    if (!user || !user.isActive) { res.status(401).json({ error: "Gebruiker niet gevonden" }); return; }
    (req as typeof req & { matiPhotoUser?: typeof users.$inferSelect }).matiPhotoUser = user;
    next();
  } catch {
    res.status(401).json({ error: "Ongeldige sessie" });
  }
};

const requireMatiOpen: RequestHandler = (_req, res, next) => {
  try {
    assertCapabilityOpen("ai");
    next();
  } catch (error) {
    const message = error instanceof ReleaseGateError ? error.message : "Mati kan momenteel geen antwoord geven. Probeer het later opnieuw.";
    res.status(503).json({ error: message, code: "SECURITY_RELEASE_STOP" });
  }
};

/**
 * Text route only. Identical to requireMatiOpen unless the limited synthetic
 * MATI text test (VV7-LR-03) is active; then the request may continue to the
 * session check, after which the account itself must match the release scope.
 */
const requireMatiTextOpen: RequestHandler = (req, res, next) => {
  if (isCapabilityOpen("ai") || isLimitedReleaseActiveFor("ai")) {
    next();
    return;
  }
  requireMatiOpen(req, res, next);
};

function matiStop(res: Parameters<RequestHandler>[1]): void {
  res.status(503).json({ error: "Mati kan momenteel geen antwoord geven. Probeer het later opnieuw.", code: "SECURITY_RELEASE_STOP" });
}

/**
 * MATI text model. The previous ID (claude-3-5-sonnet-20241022, streamed) is not
 * offered by this project's model catalogue and no catalogue model supports
 * streaming, so the route could not answer even with an open gate. Choice of
 * this model requires the human decision recorded for VV7-LR-03.
 */
export const MATI_TEXT_MODEL = "gpt-6.1-sol";
const MATI_TEXT_TIMEOUT_MS = 90_000;

export const MATI_TRUST_GUARDRAILS = `TRUST & SAFETY:
- Onderscheid altijd FEIT, AFLEIDING, ONBEKEND en AANBEVELING. Gebruik alleen feiten die letterlijk in WONINGDATA staan of duidelijk als gebruikersvraag zijn aangeleverd.
  - Zeg nooit “geen gebrek”, “geen risico”, “veilig”, “goedgekeurd” of “schadevrij” wanneer alleen geen geregistreerde melding of geen passende keuring bekend is. Formuleer dan: “Ik zie hierover geen geregistreerde melding in het dossier; dat bewijst niet dat het gebrek afwezig is.”
  - Bij een onderhoudsoverzicht benoem je alleen concrete geregistreerde meldingen. Als je de afwezigheid van andere meldingen moet noemen, zeg exact: “Naast dit punt zie ik geen andere geregistreerde openstaande onderhoudsmeldingen.” Voeg altijd toe dat dit niet bewijst dat er geen andere gebreken zijn.
- Verzin nooit de inspectievorm, inspectiedatum, fotostatus, documentinhoud, expertbeoordeling of officiële bron. Noem een bron alleen wanneer die in WONINGDATA staat.
- Benoem een gevalideerde PDOK/BAG-adresbron bij relevante adresvragen expliciet als adresfeit; koppel daar geen uitspraken over woningkwaliteit, bouwkundige staat of energielabel aan.
- Beschrijf een score en klasse uitsluitend als uitkomst van de betreffende inspectie. Zeg niet dat de score bewijst dat de woning volledig, veilig of goed onderhouden is.
- Gebruik een totaalscore uitsluitend om de totaalscore en de opgeslagen deelcijfers uit te leggen. Trek nooit een conclusie over één onderdeel uitsluitend uit de totaalscore.
- Geef bij veiligheid, gas, elektra, constructie, dak, vocht of schimmel geen diagnose of garantie. Benoem onzekerheid en adviseer zo nodig een passende vakdeskundige controle.
- Als een technische uitspraak niet door WONINGDATA wordt gedragen, zeg dat expliciet en stel hooguit een gerichte vervolgvraag of optionele aanbeveling voor.
- VERIFY-BEFORE-ASK: gebruik eerst alle betrouwbare feiten die al in WONINGDATA staan; vraag niet opnieuw naar een bekend gegeven. Benoem ontbrekende informatie als ONBEKEND en vraag alleen gericht om aanvulling wanneer dat nodig is.`;

// ─── Build property context for AI ───────────────────────────────────────────
async function buildPropertyContext(propertyId: number): Promise<string> {
  const db = await getDb();
  if (!db) return "Geen woningdata beschikbaar.";

  const [prop] = await db.select().from(properties).where(eq(properties.id, propertyId)).limit(1);
  if (!prop) return "Woning niet gevonden.";

  const lines: string[] = [];

  // Blok 1: Basisidentiteit
  lines.push("=== WONINGPASPOORT ===");
  lines.push(`Adres: ${prop.street} ${prop.houseNumber}, ${prop.postalCode} ${prop.city}`);
  if (prop.addressSource === "bag" && prop.addressValidationStatus === "validated") {
    lines.push("Adresbron: PDOK/BAG — officieel adres bevestigd");
    if (prop.bagObjectId) lines.push(`BAG-verblijfsobject-ID: ${prop.bagObjectId}`);
    if (prop.bagNumberDesignationId) lines.push(`BAG-nummeraanduiding-ID: ${prop.bagNumberDesignationId}`);
  } else {
    lines.push("Adresbron: nog niet officieel bevestigd");
  }
  if (prop.propertyType) lines.push(`Type: ${prop.propertyType}`);
  if (prop.buildYear) lines.push(`Bouwjaar: ${prop.buildYear}`);
  if (prop.surfaceM2) lines.push(`Oppervlakte: ${prop.surfaceM2} m²`);
  if (prop.residents) lines.push(`Bewoners: ${prop.residents}`);
  if (prop.energyLabel) lines.push(`Energielabel: ${prop.energyLabel}`);
  if (prop.subscriptionType) lines.push(`Pakket: ${prop.subscriptionType}`);

  // Blok 2: Waarde & Financieel
  if (prop.wozValue || prop.purchasePrice) {
    lines.push("\n=== WAARDE & FINANCIEEL ===");
    if (prop.wozValue) lines.push(`WOZ-waarde: €${prop.wozValue.toLocaleString("nl-NL")} (${prop.wozYear || "onbekend"})`);
    if (prop.purchasePrice) lines.push(`Aankoopprijs: €${prop.purchasePrice.toLocaleString("nl-NL")} (${prop.purchaseYear || "onbekend"})`);
    if (prop.vveContribution) lines.push(`VvE-bijdrage: €${prop.vveContribution}/mnd`);
  }

  // Blok 3: Juridisch
  if (prop.ownershipType || prop.kadastraleAanduiding) {
    lines.push("\n=== JURIDISCH ===");
    if (prop.ownershipType) lines.push(`Eigendomsvorm: ${prop.ownershipType}`);
    if (prop.kadastraleAanduiding) lines.push(`Kadastrale aanduiding: ${prop.kadastraleAanduiding}`);
    if (prop.isMonument) lines.push(`Monumentstatus: Ja (${prop.monumentType || "onbekend type"})`);
    if (prop.hasErfpacht) lines.push(`Erfpacht: Ja${prop.erfpachtCanon ? ` (€${prop.erfpachtCanon}/jr)` : ""}`);
  }

  // Blok 4: Technisch
  const techFields = [
    prop.foundationType && `Fundering: ${prop.foundationType}`,
    prop.roofType && `Dak: ${prop.roofType}${prop.roofMaterial ? ` (${prop.roofMaterial})` : ""}`,
    prop.heatingSystem && `Verwarming: ${prop.heatingSystem}${prop.heatingYear ? ` (${prop.heatingYear})` : ""}`,
    prop.hotWaterSystem && `Warm water: ${prop.hotWaterSystem}`,
    prop.glazingType && `Beglazing: ${prop.glazingType}`,
    prop.wallInsulation && `Gevelisolatie: ${prop.wallInsulation}`,
    prop.roofInsulation && `Dakisolatie: ${prop.roofInsulation}`,
    prop.floorInsulation && `Vloerisolatie: ${prop.floorInsulation}`,
    prop.hasSolarPanels && `Zonnepanelen: ${prop.solarPanelCount || "ja"}${prop.solarPanelYear ? ` (${prop.solarPanelYear})` : ""}`,
    prop.hasEVCharger && "Laadpaal: aanwezig",
    prop.hasGasConnection === false && "Aardgasaansluiting: nee (aardgasvrij)",
  ].filter(Boolean);
  if (techFields.length > 0) {
    lines.push("\n=== TECHNISCHE KENMERKEN ===");
    techFields.forEach((f) => lines.push(f as string));
  }

  // Blok 5: Verduurzaming
  if (prop.targetEnergyLabel || prop.gasVrijDoeljaar) {
    lines.push("\n=== VERDUURZAMING ===");
    if (prop.targetEnergyLabel) lines.push(`Streef-energielabel: ${prop.targetEnergyLabel}`);
    if (prop.gasVrijDoeljaar) lines.push(`Aardgasvrij doeljaar: ${prop.gasVrijDoeljaar}`);
    if (prop.sustainabilityMeasures) lines.push(`Genomen maatregelen: ${prop.sustainabilityMeasures}`);
  }

  // Onderhoud
  const issues = await db
    .select()
    .from(maintenanceIssues)
    .where(eq(maintenanceIssues.propertyId, propertyId))
    .orderBy(desc(maintenanceIssues.createdAt))
    .limit(10);

  if (issues.length > 0) {
    lines.push("\n=== ONDERHOUD (recente meldingen) ===");
    issues.forEach((i) => {
      lines.push(`- [${i.priority?.toUpperCase() || "NORMAAL"}] ${i.title}: ${i.description || ""} (status: ${i.status})`);
    });
  }

  // Planning
  const planning = await db
    .select()
    .from(maintenancePlanning)
    .where(eq(maintenancePlanning.propertyId, propertyId))
    .orderBy(maintenancePlanning.plannedYear)
    .limit(10);

  if (planning.length > 0) {
    lines.push("\n=== MEERJARENPLANNING ===");
    planning.forEach((p) => {
      lines.push(`- ${p.plannedYear}: ${p.title}${p.estimatedCost ? ` (€${p.estimatedCost})` : ""} [${p.status}]`);
    });
  }

  // Laatste inspectie
  const [lastInspection] = await db
    .select()
    .from(inspections)
    .where(and(eq(inspections.propertyId, propertyId), eq(inspections.status, "afgerond")))
    .orderBy(desc(inspections.inspectionDate))
    .limit(1);

  if (lastInspection) {
    lines.push("\n=== LAATSTE INSPECTIE ===");
    lines.push(`Datum: ${new Date(lastInspection.inspectionDate).toLocaleDateString("nl-NL")}`);
    if (lastInspection.totalScore) lines.push(`Inspectiescore: ${lastInspection.totalScore}/100`);
    if (lastInspection.woningGrade) lines.push(`Inspectieklasse: ${lastInspection.woningGrade} (alleen deze inspectie)`);
    if (lastInspection.summary) lines.push(`Samenvatting: ${lastInspection.summary}`);
  }

  if (prop.notes) {
    lines.push(`\n=== NOTITIES ===\n${prop.notes}`);
  }

  return lines.join("\n");
}

// ─── GET /api/chat/:propertyId/history — load chat history ───────────────────
chatRouter.get("/:propertyId/history", async (req, res) => {
  try {
    const token = req.cookies?.[COOKIE_NAME];
    if (!token) { res.status(401).json({ error: "Niet ingelogd" }); return; }
    const payload = await verifySessionToken(token);
    if (!payload) { res.status(401).json({ error: "Sessie verlopen" }); return; }

    const db = await getDb();
    if (!db) { res.status(500).json({ error: "Database niet beschikbaar" }); return; }

    const propertyId = parseInt(req.params.propertyId);
    if (isNaN(propertyId)) { res.status(400).json({ error: "Ongeldig woning-ID" }); return; }

    // Ownership check
    const [prop] = await db.select().from(properties).where(eq(properties.id, propertyId)).limit(1);
    if (!prop) { res.status(404).json({ error: "Woning niet gevonden" }); return; }

    const [userRow] = await db.select().from(users).where(eq(users.id, payload.userId)).limit(1);
    if (!userRow) { res.status(401).json({ error: "Gebruiker niet gevonden" }); return; }

    const okHistory = await canUserAccessProperty(db, { id: userRow.id, role: userRow.role as AccountRole }, propertyId);
    if (!okHistory) { res.status(403).json({ error: "Geen toegang" }); return; }

    // Load last 50 messages
    const history = await db
      .select()
      .from(chatMessages)
      .where(and(eq(chatMessages.propertyId, propertyId), eq(chatMessages.userId, payload.userId)))
      .orderBy(asc(chatMessages.createdAt))
      .limit(50);

    // Get monthly usage for Free tier
    const monthYear = new Date().toISOString().slice(0, 7);
    const [usage] = await db
      .select()
      .from(aiChatUsage)
      .where(and(
        eq(aiChatUsage.userId, payload.userId),
        eq(aiChatUsage.propertyId, propertyId),
        eq(aiChatUsage.monthYear, monthYear)
      ))
      .limit(1);

    res.json({
      messages: history,
      monthlyUsage: usage?.questionCount ?? 0,
      monthlyLimit: PLAN_FEATURES[(prop.subscriptionType as SubscriptionTier) || "free"]?.aiHuismeesterUitgebreid ? null : FREE_TIER_MONTHLY_LIMIT,
    });
  } catch (err) {
    console.error("[Chat History] Error:", err);
    res.status(500).json({ error: "Interne fout" });
  }
});

// ─── POST /api/chat/:propertyId/photo-analysis — single-image Mati analysis ───
chatRouter.post("/:propertyId/photo-analysis", requireMatiPhotoUser, requireMatiOpen, withMatiPhotoUploadErrors(matiImageUpload.single("image")), async (req, res) => {
  try {
    if (!req.file) { res.status(400).json({ error: "Kies eerst een foto voor Mati." }); return; }

    const imageError = validateMatiAnalysisImage(req.file);
    if (imageError) { res.status(400).json({ error: imageError }); return; }

    const propertyId = Number(req.params.propertyId);
    if (!Number.isInteger(propertyId) || propertyId <= 0) { res.status(400).json({ error: "Ongeldig woning-ID" }); return; }
    const contextQuestion = typeof req.body.context === "string" ? req.body.context.trim().slice(0, 600) : "";
    const saveToPassport = req.body.saveToPassport === "true";

    const db = await getDb();
    if (!db) { res.status(500).json({ error: "Database niet beschikbaar" }); return; }
    const user = (req as typeof req & { matiPhotoUser?: typeof users.$inferSelect }).matiPhotoUser;
    if (!user) { res.status(401).json({ error: "Gebruiker niet gevonden" }); return; }
    const [prop] = await db.select().from(properties).where(eq(properties.id, propertyId)).limit(1);
    if (!prop) { res.status(404).json({ error: "Woning niet gevonden" }); return; }
    const hasAccess = await canUserAccessProperty(db, { id: user.id, role: user.role as AccountRole }, propertyId);
    if (!hasAccess) { res.status(403).json({ error: "Geen toegang tot deze woning" }); return; }
    if (!canUseValidatedFeatures({ accountRole: user.role as AccountRole, propertyStatus: prop.status })) {
      res.status(403).json({ error: "Mati is beschikbaar zodra Comfortabel uw woning heeft gevalideerd (0-meting)." }); return;
    }

    const features = PLAN_FEATURES[(prop.subscriptionType as SubscriptionTier) || "free"];
    const hasAI = features?.aiHuismeesterBeperkt || features?.aiHuismeesterUitgebreid;
    if (!hasAI) { res.status(403).json({ error: "Mati is niet beschikbaar in uw huidige pakket." }); return; }

    const isFreeTier = !features?.aiHuismeesterUitgebreid;
    const monthYear = new Date().toISOString().slice(0, 7);
    const [usage] = await db.select().from(aiChatUsage).where(and(
      eq(aiChatUsage.userId, user.id),
      eq(aiChatUsage.propertyId, propertyId),
      eq(aiChatUsage.monthYear, monthYear)
    )).limit(1);
    const currentCount = usage?.questionCount ?? 0;
    if (isFreeTier && currentCount >= FREE_TIER_MONTHLY_LIMIT) {
      res.status(429).json({
        error: `U heeft uw maandlimiet van ${FREE_TIER_MONTHLY_LIMIT} vragen bereikt.`,
        limitReached: true,
        monthlyUsage: currentCount,
        monthlyLimit: FREE_TIER_MONTHLY_LIMIT,
      });
      return;
    }

    const propertyContext = await buildPropertyContext(propertyId);
    const systemPrompt = `Je bent Mati, de digitale woonvriend van MijnComfortabel. Je beoordeelt één woningfoto als visuele aanwijzing, niet als inspectie.

WONINGDATA:
${propertyContext}

${MATI_TRUST_GUARDRAILS}

FOTOANALYSE-REGELS:
- Beschrijf bij visibleFacts uitsluitend wat zichtbaar is, zonder oorzaak, diagnose, kwaliteitsclaim of materiaalclaim die je niet duidelijk kunt zien.
- Zet mogelijke oorzaken, risico’s of interpretaties uitsluitend bij inferences met voorzichtige taal zoals “kan passen bij”.
- Noem bij unknowns wat niet met één foto kan worden vastgesteld, zoals oorzaak, achterliggende schade, maatvoering, ouderdom, technische staat of veiligheid.
- recommendedAction is één praktische, proportionele vervolgstap. Adviseer bij mogelijk acuut gevaar alleen afstand houden en passende professionele of nooddiensthulp inschakelen.
- Zeg nooit dat iets veilig, goedgekeurd, schadevrij of technisch in orde is. Zeg nooit dat een gebrek bewezen is op basis van een foto.
- Antwoord in het Nederlands en houd iedere lijst kort en concreet.`;

    const baseUrl = (process.env.BUILT_IN_FORGE_API_URL || "").replace(/\/+$/, "");
    const apiKey = process.env.BUILT_IN_FORGE_API_KEY;
    if (!baseUrl || !apiKey) { res.status(503).json({ error: "Mati kan momenteel geen antwoord geven. Probeer het later opnieuw." }); return; }

    const imageDataUrl = `data:${req.file.mimetype};base64,${req.file.buffer.toString("base64")}`;
    const visionResponse = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: "gemini-3-flash-preview",
        // Gemini consumes its internal reasoning budget before visible output.
        // Leave enough room for the complete strict JSON response.
        max_tokens: 2500,
        messages: [
          { role: "system", content: systemPrompt },
          {
            role: "user",
            content: [
              { type: "text", text: `VRAAG VAN DE GEBRUIKER: ${contextQuestion || "Wat valt je op en wat is een logische volgende stap?"}` },
              { type: "image_url", image_url: { url: imageDataUrl, detail: "high" } },
            ],
          },
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "mati_photo_analysis",
            strict: true,
            schema: {
              type: "object",
              properties: {
                visibleFacts: { type: "array", items: { type: "string" } },
                inferences: { type: "array", items: { type: "string" } },
                unknowns: { type: "array", items: { type: "string" } },
                recommendedAction: { type: "string" },
                urgency: { type: "string", enum: ["geen_direct_signaal", "laat_beoordelen", "directe_veiligheidsactie"] },
              },
              required: ["visibleFacts", "inferences", "unknowns", "recommendedAction", "urgency"],
              additionalProperties: false,
            },
          },
        },
      }),
    });

    if (!visionResponse.ok) {
      console.warn("[Mati photo analysis] model response", { status: visionResponse.status });
      res.status(502).json({ error: "Mati kon deze foto nu niet betrouwbaar analyseren. Probeer het later opnieuw." });
      return;
    }
    const visionPayload = await visionResponse.json() as { choices?: Array<{ message?: { content?: string | null } }> };
    const modelContent = visionPayload.choices?.[0]?.message?.content;
    let analysis: unknown;
    try { analysis = modelContent ? JSON.parse(modelContent) : null; } catch { analysis = null; }
    if (!isMatiPhotoAnalysis(analysis)) {
      console.warn("[Mati photo analysis] unexpected structured response");
      res.status(502).json({ error: "Mati kon de foto niet volgens de veiligheidsregels verwerken. Probeer het met een duidelijke foto opnieuw." });
      return;
    }

    let documentId: number | null = null;
    let documentSaveError = false;
    // Saving a photo is document storage: it stays behind its own closed gate,
    // independently of the AI gate that guards this route.
    if (saveToPassport && !isCapabilityOpen("document_storage")) {
      documentSaveError = true;
    } else if (saveToPassport) {
      try {
        const safeName = req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_") || "mati-foto.jpg";
        const fileKey = `documents/client/mati/${propertyId}/${Date.now()}_${safeName}`;
        const form = new FormData();
        form.append("file", new Blob([req.file.buffer], { type: req.file.mimetype }), safeName);
        form.append("path", fileKey);
        const storageResponse = await fetch(`${baseUrl}/v1/storage/upload`, {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}` },
          body: form as unknown as BodyInit,
        });
        if (!storageResponse.ok) throw new Error("storage upload failed");
        const { url: fileUrl } = await storageResponse.json() as { url: string };
        const inserted = await db.insert(documents).values({
          propertyId,
          uploadedBy: user.id,
          type: "foto",
          contextSource: "general",
          title: "Foto voor Mati-analyse",
          fileUrl,
          fileKey,
          mimeType: req.file.mimetype,
        });
        documentId = Number((inserted[0] as { insertId: number }).insertId);
      } catch (storageError) {
        documentSaveError = true;
        console.warn("[Mati photo analysis] optional passport save failed");
      }
    }

    const questionForHistory = `Fotoanalyse aangevraagd: ${contextQuestion || "Wat valt je op en wat is een logische volgende stap?"}`;
    const formattedAnalysis = formatMatiPhotoAnalysis(analysis);
    await db.insert(chatMessages).values([
      { propertyId, userId: user.id, role: "user", content: questionForHistory },
      { propertyId, userId: user.id, role: "assistant", content: formattedAnalysis },
    ]);

    const newCount = currentCount + 1;
    if (usage) {
      await db.update(aiChatUsage).set({ questionCount: newCount }).where(eq(aiChatUsage.id, usage.id));
    } else {
      await db.insert(aiChatUsage).values({ userId: user.id, propertyId, monthYear, questionCount: newCount });
    }

    await writeAudit(db, {
      actorUserId: user.id,
      action: "mati.photo_analysis",
      entityType: documentId ? "document" : "property",
      entityId: documentId ?? propertyId,
      newValue: {
        propertyId,
        photoPersisted: Boolean(documentId),
        mimeType: req.file.mimetype,
        sizeBytes: req.file.size,
        analysisStatus: "completed",
        urgency: analysis.urgency,
      },
      ipAddress: clientIp(req),
    });

    res.json({
      analysis: formattedAnalysis,
      photoSavedToPassport: Boolean(documentId),
      documentSaveError,
      monthlyUsage: newCount,
      monthlyLimit: isFreeTier ? FREE_TIER_MONTHLY_LIMIT : null,
    });
  } catch (error) {
    console.error("[Mati photo analysis] unexpected error");
    res.status(500).json({ error: "De fotoanalyse is niet gelukt. Probeer het later opnieuw." });
  }
});

// ─── POST /api/chat/:propertyId — streaming SSE ───────────────────────────────
chatRouter.post("/:propertyId", requireMatiTextOpen, async (req, res) => {
  let creditReservationId: number | undefined;
  let creditCommitted = false;
  try {
    // Auth check
    const token = req.cookies?.[COOKIE_NAME];
    if (!token) {
      res.status(401).json({ error: "Niet ingelogd" });
      return;
    }
    const payload = await verifySessionToken(token);
    if (!payload) {
      res.status(401).json({ error: "Sessie verlopen" });
      return;
    }
    const db = await getDb();
    if (!db) {
      res.status(500).json({ error: "Database niet beschikbaar" });
      return;
    }
    const [userRow] = await db.select().from(users).where(eq(users.id, payload.userId)).limit(1);
    if (!userRow || !userRow.isActive) {
      res.status(401).json({ error: "Gebruiker niet gevonden" });
      return;
    }
    const user = userRow;

    // Limited release: only a synthetic customer account (.invalid) may pass;
    // checked before any property data is read. No use is consumed yet.
    const aiScope = { capability: "ai" as const, route: "mati_text" as const, userEmail: user.email, userRole: user.role };
    if (!isCapabilityOpen("ai") && !limitedReleaseAllows(aiScope)) {
      matiStop(res);
      return;
    }
    const propertyId = parseInt(req.params.propertyId);
    if (isNaN(propertyId)) {
      res.status(400).json({ error: "Ongeldig woning-ID" });
      return;
    }

    // Verify property access
    const [prop] = await db.select().from(properties).where(eq(properties.id, propertyId)).limit(1);
    if (!prop) {
      res.status(404).json({ error: "Woning niet gevonden" });
      return;
    }

    const okChat = await canUserAccessProperty(db, { id: user.id, role: user.role as AccountRole }, propertyId);
    if (!okChat) {
      res.status(403).json({ error: "Geen toegang" });
      return;
    }

    // Validation gate (Optie A): Mati is locked until Comfortabel validates the
    // property. Staff bypass this for support.
    if (!canUseValidatedFeatures({ accountRole: user.role as AccountRole, propertyStatus: prop.status })) {
      res.status(403).json({
        error: "Mati is beschikbaar zodra Comfortabel uw woning heeft gevalideerd (0-meting). U ontvangt bericht zodra dit klaar is.",
        awaitingValidation: true,
      });
      return;
    }

    // Check AI feature access
    const features = PLAN_FEATURES[(prop.subscriptionType as SubscriptionTier) || "free"];
    const hasAI = features?.aiHuismeesterBeperkt || features?.aiHuismeesterUitgebreid;
    if (!hasAI) {
      res.status(403).json({ error: "AI Huismeester is niet beschikbaar in uw huidige pakket" });
      return;
    }

    // Check Free-tier monthly quota
    const isFreeTier = !features?.aiHuismeesterUitgebreid;
    const monthYear = new Date().toISOString().slice(0, 7);

    if (isFreeTier) {
      const [usage] = await db
        .select()
        .from(aiChatUsage)
        .where(and(
          eq(aiChatUsage.userId, user.id),
          eq(aiChatUsage.propertyId, propertyId),
          eq(aiChatUsage.monthYear, monthYear)
        ))
        .limit(1);

      const currentCount = usage?.questionCount ?? 0;
      if (currentCount >= FREE_TIER_MONTHLY_LIMIT) {
        res.status(429).json({
          error: `U heeft uw maandlimiet van ${FREE_TIER_MONTHLY_LIMIT} vragen bereikt. Upgrade naar Digital of hoger voor onbeperkte toegang.`,
          limitReached: true,
          monthlyLimit: FREE_TIER_MONTHLY_LIMIT,
          monthlyUsage: currentCount,
        });
        return;
      }
    }

    const { messages, userMessage } = req.body as {
      messages: Array<{ role: string; content: string }>;
      userMessage?: string;
    };
    if (!messages || !Array.isArray(messages)) {
      res.status(400).json({ error: "Berichten ontbreken" });
      return;
    }

    // Every check passed: consume exactly one use of the limited release (or
    // pass an open gate) before anything is written or sent to the provider.
    try {
      assertCapabilityOpen("ai", aiScope);
    } catch {
      matiStop(res);
      return;
    }

    const creditKeyHeader = typeof req.header === "function"
      ? req.header("x-credit-idempotency-key")
      : (req.headers?.["x-credit-idempotency-key"] as string | undefined);
    const creditIdempotencyKey = creditKeyHeader && /^[A-Za-z0-9._:-]{8,128}$/.test(creditKeyHeader)
      ? creditKeyHeader
      : `mati:${user.id}:${propertyId}:${randomUUID()}`;
    try {
      const reservation = await reserveCredits({
        userId: user.id,
        subscriptionType: prop.subscriptionType as SubscriptionTier,
        actionType: "mati_standard",
        idempotencyKey: creditIdempotencyKey,
      });
      creditReservationId = reservation.reservationId;
    } catch (error) {
      if (error instanceof CreditError && error.code === "INSUFFICIENT_CREDITS") {
        res.status(402).json({ error: error.message, code: error.code });
        return;
      }
      throw error;
    }

    // Save user message to history
    const lastUserMsg = userMessage || messages[messages.length - 1]?.content;
    if (lastUserMsg) {
      await db.insert(chatMessages).values({
        propertyId,
        userId: user.id,
        role: "user",
        content: lastUserMsg,
      });
    }

    // Update monthly usage counter
    const [existingUsage] = await db
      .select()
      .from(aiChatUsage)
      .where(and(
        eq(aiChatUsage.userId, user.id),
        eq(aiChatUsage.propertyId, propertyId),
        eq(aiChatUsage.monthYear, monthYear)
      ))
      .limit(1);

    if (existingUsage) {
      await db
        .update(aiChatUsage)
        .set({ questionCount: existingUsage.questionCount + 1 })
        .where(eq(aiChatUsage.id, existingUsage.id));
    } else {
      await db.insert(aiChatUsage).values({
        userId: user.id,
        propertyId,
        monthYear,
        questionCount: 1,
      });
    }

    // Build context
    const propertyContext = await buildPropertyContext(propertyId);

    const systemPrompt = `Je bent Mati, de digitale woonvriend van MijnComfortabel™ — een vriendelijke, deskundige en praktische assistent voor woningbeheer en onderhoud. Stel je indien relevant voor als "Mati".

Je helpt de eigenaar van de woning met vragen over onderhoud, verduurzaming, kosten, planning, technische kenmerken en meer.

WONINGDATA:
${propertyContext}

RICHTLIJNEN:
- Antwoord altijd in het Nederlands
- Wees concreet en praktisch — geef direct bruikbaar advies
- Verwijs naar de specifieke gegevens van DEZE woning waar relevant
- Als je iets niet weet, zeg dat eerlijk
- Houd antwoorden beknopt maar volledig (max 300 woorden tenzij gevraagd)
- Gebruik geen markdown-headers, wel bullet points waar nuttig
- Wees warm en persoonlijk — dit is iemands thuis
${MATI_TRUST_GUARDRAILS}`;

    // Set up SSE streaming
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();

    const baseUrl = (process.env.BUILT_IN_FORGE_API_URL || "").replace(/\/+$/, "");
    const apiKey = process.env.BUILT_IN_FORGE_API_KEY;

    if (!baseUrl || !apiKey) {
      if (creditReservationId !== undefined) await releaseCredits(creditReservationId);
      creditReservationId = undefined;
      res.write(`data: ${JSON.stringify({ error: "AI niet geconfigureerd" })}\n\n`);
      res.end();
      return;
    }

    const apiMessages = [
      { role: "system", content: systemPrompt },
      ...messages.map((m) => ({ role: m.role, content: m.content })),
    ];

    // Non-streaming request: the catalogue offers no streaming. The answer is
    // relayed to the existing client as one SSE content event.
    const response = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: MATI_TEXT_MODEL,
        messages: apiMessages,
        max_completion_tokens: 1500,
        reasoning: { effort: "low" },
      }),
      signal: AbortSignal.timeout(MATI_TEXT_TIMEOUT_MS),
    });

    if (!response.ok) {
      if (creditReservationId !== undefined) await releaseCredits(creditReservationId);
      creditReservationId = undefined;
      res.write(`data: ${JSON.stringify({ error: `AI fout: ${response.status}` })}\n\n`);
      res.end();
      return;
    }

    // The proxy can report errors as HTTP 200 with an `error` body.
    const completion = (await response.json().catch(() => null)) as
      | {
          error?: unknown;
          choices?: Array<{ message?: { content?: string | null } }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number };
        }
      | null;
    // Metadata only (no content, no identifiers): makes the real cost measurable.
    console.info(
      `[Chat] MATI usage model=${MATI_TEXT_MODEL} prompt_tokens=${completion?.usage?.prompt_tokens ?? "?"} completion_tokens=${completion?.usage?.completion_tokens ?? "?"}`,
    );
    const fullContent = typeof completion?.choices?.[0]?.message?.content === "string"
      ? completion.choices[0].message.content.trim()
      : "";
    if (!completion || completion.error || !fullContent) {
      if (creditReservationId !== undefined) await releaseCredits(creditReservationId);
      creditReservationId = undefined;
      console.error("[Chat] AI-antwoord ontbreekt of bevat een providerfout");
      res.write(`data: ${JSON.stringify({ error: "Mati kon nu geen antwoord geven. Probeer het later opnieuw." })}\n\n`);
      res.end();
      return;
    }
    if (creditReservationId === undefined) throw new Error("Creditreservering ontbreekt");
    await commitCredits(creditReservationId);
    creditCommitted = true;
    res.write(`data: ${JSON.stringify({ content: fullContent, creditsUsed: 2 })}\n\n`);

    // Save assistant response to history
    if (fullContent) {
      await db.insert(chatMessages).values({
        propertyId,
        userId: user.id,
        role: "assistant",
        content: fullContent,
      });
    }

    // Send updated usage info
    const newCount = (existingUsage?.questionCount ?? 0) + 1;
    res.write(`data: ${JSON.stringify({
      done: true,
      monthlyUsage: newCount,
      monthlyLimit: isFreeTier ? FREE_TIER_MONTHLY_LIMIT : null,
    })}\n\n`);

    res.write("data: [DONE]\n\n");
    res.end();
  } catch (err) {
    if (creditReservationId !== undefined && !creditCommitted) {
      await releaseCredits(creditReservationId).catch((releaseError) => {
        console.error("[Chat] Failed to release credit reservation", releaseError);
      });
    }
    console.error("[Chat] Error:", err);
    if (!res.headersSent) {
      res.status(500).json({ error: "Interne fout" });
    } else {
      res.write(`data: ${JSON.stringify({ error: "Verbinding verbroken" })}\n\n`);
      res.end();
    }
  }
});
