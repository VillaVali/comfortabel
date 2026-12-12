import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { inflateSync } from "node:zlib";
import { proposedMonitoringDates, type InspectionSnapshot } from "../shared/inspectionImport";
import { CURRENT_LEGAL_CONFIGURATION } from "../shared/legalConfig";

const INK = "#173D38";
const MUTED = "#536560";
const MARGIN = 42;
const TOP = 78;
const MAX_PHOTO_BYTES = 16 * 1024 * 1024;
const MAX_EXAMPLE_PHOTOS = 3;
const CODE_PATTERN = /^[A-Z][A-Z0-9]{0,12}[0-9](?:[a-z])?$/;
const LABELS: Record<string, string> = {
  open: "Open", in_behandeling: "In behandeling", gepland: "Gepland",
  uitgevoerd: "Uitgevoerd", afgerond: "Afgerond", te_verifieren: "Te verifiëren",
  goedgekeurd: "Goedgekeurd", meer_bewijs: "Meer bewijs nodig", afgewezen: "Afgewezen",
  gecontroleerd: "Gecontroleerd", eigenaar: "Eigenaar", vve: "VvE",
  specialist: "Specialist", inspectiewaarneming: "Inspectiewaarneming",
  volgens_aanvullend_advies: "Volgens aanvullend advies", indicatief: "Indicatief",
  ongewijzigd: "Ongewijzigd", verbeterd: "Verbeterd", verslechterd: "Verslechterd",
  niet_gecontroleerd: "Niet gecontroleerd", laag: "Laag", normaal: "Normaal",
  hoog: "Hoog", urgent: "Urgent", photo: "Foto", video: "Video", document: "Document",
};
const label = (value: string) => LABELS[value] ?? value.replace(/_/g, " ");
const clean = (value: string) => value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
const shown = (value: string) => clean(value).trim() || "Niet vastgelegd; te verifiëren";
const money = (value: number) => new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(value);
const date = (value: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})(.*)$/.exec(value);
  return match ? `${match[3]}-${match[2]}-${match[1]}${match[4] ? ` ${match[4].replace(/^T/, " ").trim()}` : ""}` : shown(value);
};
const timecode = (seconds: number) => {
  const whole = Math.floor(seconds);
  return `${String(Math.floor(whole / 3600)).padStart(2, "0")}:${String(Math.floor(whole / 60) % 60).padStart(2, "0")}:${String(whole % 60).padStart(2, "0")}`;
};

/** PDFKit decodes PNG alpha asynchronously; preflight avoids uncaught inflate errors. */
function validPhotoBytes(bytes: Buffer): boolean {
  if (!bytes.length || bytes.length > MAX_PHOTO_BYTES) return false;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return true;
  if (!bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return false;
  try {
    let offset = 8, rowBytes = 0, rows = 0, ended = false;
    const compressed: Buffer[] = [];
    while (offset + 12 <= bytes.length) {
      const length = bytes.readUInt32BE(offset);
      if (offset + length + 12 > bytes.length) return false;
      const type = bytes.toString("ascii", offset + 4, offset + 8);
      const data = bytes.subarray(offset + 8, offset + 8 + length);
      if (offset === 8 && type !== "IHDR") return false;
      if (type === "IHDR") {
        if (length !== 13 || rowBytes) return false;
        const columns = data.readUInt32BE(0);
        rows = data.readUInt32BE(4);
        // Standard non-interlaced 8-bit photos; unsupported variants are honestly omitted.
        const channels = ({ 0: 1, 2: 3, 4: 2, 6: 4 } as Record<number, number>)[data[9]];
        if (!columns || !rows || columns * rows > 16000000 || data[8] !== 8 ||
            !channels || data[10] || data[11] || data[12]) return false;
        rowBytes = columns * channels + 1;
      } else if (type === "IDAT") compressed.push(data);
      else if (type === "IEND") { ended = length === 0; break; }
      offset += length + 12;
    }
    if (!ended || !rowBytes || !compressed.length) return false;
    const decoded = inflateSync(Buffer.concat(compressed), { maxOutputLength: rowBytes * rows });
    if (decoded.length !== rowBytes * rows) return false;
    for (let row = 0; row < rows; row++) if (decoded[row * rowBytes] > 4) return false;
    return true;
  } catch { return false; }
}

/** Accept an origin only, never credentials, a path, query, fragment or an insecure remote host. */
function safeOrigin(input: string): string {
  if (input !== input.trim() || /[\s\\]/.test(input) || !/^https?:\/\//.test(input)) {
    throw new Error("Portaalorigine moet een HTTPS-origin of lokale HTTP-origin zijn");
  }
  let url: URL;
  try { url = new URL(input); } catch { throw new Error("Ongeldige portaalorigine"); }
  if (url.username || url.password || url.pathname !== "/" || url.search || url.hash ||
      !/^https?:\/\/[^/?#]+\/?$/.test(input)) {
    throw new Error("Portaalorigine mag geen pad, credentials, query of fragment bevatten");
  }
  const authority = input.match(/^https?:\/\/([^/]+)/)?.[1] ?? "";
  const localAuthority = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(authority);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && localAuthority)) {
    throw new Error("Een externe portaalorigine vereist HTTPS");
  }
  return url.origin;
}

/**
 * Render only a captured report snapshot; no DB, network, storage URL or provider access.
 * The optional loader must itself enforce access to evidence and returns bytes, not URLs.
 */
export async function renderInspectionReportPdf(
  snapshot: InspectionSnapshot,
  portalOrigin: string,
  photoLoader?: (evidenceId: number) => Promise<Buffer | null>,
): Promise<Buffer> {
  const origin = safeOrigin(portalOrigin);
  for (const id of [snapshot.propertyId, snapshot.runId, snapshot.revision]) {
    if (!Number.isSafeInteger(id) || id < 1) throw new Error("Ongeldige object-, run- of revisie-identificatie");
  }
  if (snapshot.findings.some(f => !CODE_PATTERN.test(f.code)) ||
      new Set(snapshot.findings.map(f => f.code)).size !== snapshot.findings.length) {
    throw new Error("Ongeldige of dubbele bevindingcode");
  }
  // Capture before the first asynchronous loader: later input mutations cannot alter this revision.
  snapshot = structuredClone(snapshot);
  const objectUrl = `${origin}/mijn/woning/${snapshot.propertyId}/inspecties/${snapshot.runId}`;
  const brand = CURRENT_LEGAL_CONFIGURATION.brand.displayName;
  const entity = CURRENT_LEGAL_CONFIGURATION.legalEntity;
  const doc = new PDFDocument({
    size: "A4", margins: { top: TOP, bottom: 48, left: MARGIN, right: MARGIN },
    bufferPages: true, autoFirstPage: false, compress: true,
    info: {
      Title: `${brand} | Inspectierapport | revisie ${snapshot.revision}`,
      Author: `${brand} / ${entity.legalName}`,
      Subject: snapshot.synthetic ? "SYNTHETISCH VOORBEELD - geen echte inspectie" : "Vastgelegde inspectierevisie",
      CreationDate: new Date(snapshot.generatedAt), ModDate: new Date(snapshot.generatedAt),
    },
  });
  const chunks: Buffer[] = [];
  const completed = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  // Attach rejection handling immediately, including while a caller's photo loader is pending.
  void completed.catch(() => undefined);
  const width = () => doc.page.width - MARGIN * 2;
  const bottom = () => doc.page.height - doc.page.margins.bottom;
  const body = () => doc.font("Helvetica").fontSize(9.5).fillColor(INK);
  doc.on("pageAdded", () => {
    doc.font("Helvetica-Bold").fontSize(12).fillColor(INK)
      .text(brand, MARGIN, 22, { lineBreak: false });
    doc.font("Helvetica").fontSize(8).fillColor(MUTED)
      .text(`Inspectierapport | vaste revisie ${snapshot.revision}`, 200, 25, { width: width() - 158, align: "right", lineBreak: false });
    if (snapshot.synthetic) {
      doc.rect(MARGIN, 43, width(), 22).fill("#FCE8C5");
      doc.font("Helvetica-Bold").fontSize(9).fillColor("#7B3400")
        .text("SYNTHETISCH VOORBEELD - GEEN ECHTE INSPECTIE", MARGIN + 8, 49, { width: width() - 16, lineBreak: false });
    } else {
      doc.moveTo(MARGIN, 48).lineTo(doc.page.width - MARGIN, 48).strokeColor("#D8E1DC").stroke();
    }
    body(); doc.x = MARGIN; doc.y = TOP;
  });
  const ensure = (height: number) => {
    if (doc.y + height > bottom() && doc.y > TOP) doc.addPage();
  };
  const text = (value: string, options: PDFKit.Mixins.TextOptions = {}, size = 9.5, bold = false) => {
    doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(size).fillColor(INK);
    const config = { width: width(), lineGap: 2, ...options };
    const content = shown(value);
    const height = doc.heightOfString(content, config);
    if (height <= bottom() - TOP) ensure(height);
    // No height/ellipsis limit: PDFKit wraps and paginates long paragraphs instead of clipping.
    doc.text(content, MARGIN, doc.y, config);
    doc.y += 4;
    body();
  };
  const field = (name: string, value: string) => text(`${name}: ${shown(value)}`);
  const section = (title: string, destination: string) => {
    ensure(60);
    doc.y += 8;
    doc.addNamedDestination(destination, "FitH", doc.y);
    text(title, {}, 16, true);
  };
  const qr = (url: string, x: number, y: number, size: number) => {
    const matrix = QRCode.create(url, { errorCorrectionLevel: "M" }).modules;
    const quiet = 4;
    const cell = size / (matrix.size + quiet * 2);
    doc.save().rect(x, y, size, size).fill("#FFFFFF");
    doc.fillColor("#000000");
    for (let row = 0; row < matrix.size; row++) {
      for (let col = 0; col < matrix.size; col++) {
        if (matrix.get(row, col)) doc.rect(x + (col + quiet) * cell, y + (row + quiet) * cell, cell, cell);
      }
    }
    doc.fill().restore();
    doc.link(x, y, size, size, url);
  };
  const count = (predicate: (f: InspectionSnapshot["findings"][number]) => boolean) => snapshot.findings.filter(predicate).length;

  try {
    doc.addPage();
    text("Grip op je woning.\nRust in je hoofd.", {}, 24, true);
    text("Inspectierapport & monitoring", {}, 18, true);
    text(snapshot.objectLabel, {}, 15, true);
    field("Eigenaar", snapshot.ownerLabel);
    field("Inspectiedatum", date(snapshot.inspectionDate));
    field("Rapportdatum", date(snapshot.generatedAt));
    field("Statusdatum (laatst vastgelegd)", date(snapshot.lastStatusAt));
    field("Inspecteur", snapshot.inspectorName);
    field("Rapportvrijgave door", snapshot.approvedBy);
    field("Onveranderlijke revisie", `${snapshot.revision} | rapport-run ${snapshot.runId}`);
    field("Bron", `${snapshot.sourceLabel} | versie ${snapshot.sourceVersion}`);
    text("Dit PDF-bestand is een vaste momentopname. Nieuwe statussen, bewijs of wijzigingen in het portaal veranderen deze revisie niet; daarvoor is een nieuwe rapportrevisie nodig.");
    if (snapshot.synthetic) text("Alle gegevens in dit voorbeeld zijn synthetisch. Niet gebruiken als inspectiebewijs, veiligheidsbeoordeling of basis voor een opdracht.", {}, 11, true);
    ensure(126);
    const qrY = doc.y + 4;
    qr(objectUrl, doc.page.width - MARGIN - 100, qrY, 100);
    text(`${snapshot.findings.length} bevindingen | ${count(f => ["hoog", "urgent"].includes(f.priority))} hoge/urgente prioriteiten\n${count(f => f.safetyCritical || ["V1", "V2"].includes(f.code))} veiligheidsbevindingen`, { width: width() - 120 }, 11, true);
    text("Open de inspectie in MijnComfortabel", { width: width() - 120, link: objectUrl, underline: true });
    text("De QR bevat alleen object-/run-ID's. Inloggen en toegangscontrole blijven vereist.", { width: width() - 120 });
    doc.y = Math.max(doc.y, qrY + 108);
    text(`${brand} is het merk waaronder ${entity.legalName} deze dienst aanbiedt. KvK ${entity.chamberOfCommerceNumber}.`, {}, 8);

    doc.addPage();
    section("Inhoud & klikbare index", "index");
    for (const [title, target] of [
      ["Samenvatting bouwdelen & veiligheid", "summary"],
      ["Overzicht codes, status & actie", "overview"],
      ["Detailbevindingen & eigenaarbewijs", "details"],
      ["Monitoring: baseline en vervolg", "monitoring"],
      ["Beperkingen & gebruik", "limitations"],
    ]) text(title, { goTo: target, underline: true });
    text("Direct naar een bevinding", {}, 10, true);
    snapshot.findings.forEach((finding, i) => text(`${finding.code} - ${finding.title}`, { goTo: `finding-${i}`, underline: true }, 9));

    section("Samenvatting bouwdelen & veiligheid", "summary");
    const components = new Map<string, typeof snapshot.findings>();
    for (const finding of snapshot.findings) {
      const group = components.get(finding.component) ?? [];
      group.push(finding); components.set(finding.component, group);
    }
    for (const [component, findings] of Array.from(components.entries())) {
      text(`${component}: ${findings.length} bevinding(en) | codes ${findings.map(f => f.code).join(", ")} | ${findings.filter(f => ["hoog", "urgent"].includes(f.priority)).length} hoog/urgent`);
    }
    text("Veiligheid", {}, 12, true);
    const safety = snapshot.findings.filter(f => f.safetyCritical || ["V1", "V2"].includes(f.code));
    if (!safety.length) text("Geen als veiligheidskritisch gemarkeerde bevindingen in deze momentopname. Dit is geen verklaring dat het object veilig is.");
    for (const f of safety) text(`${f.code} - ${f.title} | ${label(f.status)} | beoordeling: ${label(f.reviewStatus)}. Risico: ${shown(f.risk)}. Actie: ${shown(f.advice)}`);
    text("Een administratieve status is geen veiligheidsvrijgave. Bevestiging en passend bewijs door een bevoegde specialist blijven nodig; oorzaak en herstelresultaat niet afleiden uit een status.");
    text("Context & herstel badkamer (apart van oorzaakonderzoek)", {}, 12, true);
    text(snapshot.context);
    text("Herstel of werkzaamheden aan de badkamer vormen context, geen bewezen oorzaak van andere bevindingen en geen bewijs dat een onderliggend probleem is opgelost. De vermoedelijke oorzaak staat per bevinding afzonderlijk en blijft te verifiëren.");
    if (snapshot.warnings.length) {
      // Free-form import warnings may name internal files. Never copy them into an owner PDF.
      text(`Bron-/bewijscontrole: ${snapshot.warnings.length} waarschuwing(en) bij deze revisie. Raadpleeg de bronstatus, beoordeling en eigenaar-zichtbare bewijsstatus per detail; ontbrekend bewijs blijft te verifiëren.`, {}, 10, true);
    }

    section("Overzicht codes, status & actie", "overview");
    text("Elke regel koppelt aan het detailblok. Budgetten en VvE-toedeling zijn geen offerte of formeel besluit.");
    snapshot.findings.forEach((f, i) => {
      ensure(46);
      text(`${f.code}${f.parentCode ? ` (deelactie van ${f.parentCode})` : ""} | ${f.title} | ${label(f.status)} | ${label(f.priority)}`, { goTo: `finding-${i}`, underline: true }, 10, true);
      text(`Actie: ${shown(f.advice)} | Verantwoordelijkheid: ${label(f.responsibility)}${f.targetDate ? ` | Streefdatum: ${date(f.targetDate)}` : ""}`);
    });

    section("Detailbevindingen & eigenaarbewijs", "details");
    for (let i = 0; i < snapshot.findings.length; i++) {
      const f = snapshot.findings[i];
      ensure(120);
      doc.y += 6;
      doc.addNamedDestination(`finding-${i}`, "FitH", doc.y);
      const headingY = doc.y;
      const findingUrl = `${objectUrl}?bevinding=${encodeURIComponent(f.code)}`;
      qr(findingUrl, doc.page.width - MARGIN - 76, headingY, 76);
      text(`${f.code} - ${f.title}`, { width: width() - 94 }, 13, true);
      text(`${f.component} | ${f.location}${f.parentCode ? ` | deelactie van ${f.parentCode}` : ""}`, { width: width() - 94 });
      text("Open deze bevinding in het portaal", { width: width() - 94, link: findingUrl, underline: true }, 8);
      doc.y = Math.max(doc.y, headingY + 82);
      field("Status / prioriteit", `${label(f.status)} / ${label(f.priority)} | statusdatum rapport: ${date(snapshot.lastStatusAt)}`);
      field("Bronstatus / beoordeling", `${label(f.sourceStatus)} / ${label(f.reviewStatus)}`);
      field("Feitelijke waarneming", f.observation);
      field("Vermoedelijke oorzaak (geen vastgestelde conclusie)", f.suspectedCause);
      field("Risico", f.risk);
      field("Advies / vervolgactie", f.advice);
      field("Verantwoordelijkheid / VvE", `${label(f.responsibility)}. VvE-toedeling zo nodig toetsen aan splitsingsakte en besluitvorming; geen vastgesteld VvE-besluit.`);
      field("Streefdatum", f.targetDate ? date(f.targetDate) : "Niet vastgelegd");
      field("Budget / prijsstatus", f.budget
        ? `${money(f.budget.min)} - ${money(f.budget.max)} | ${label(f.budget.priceStatus)} | ${f.budget.inclVat ? "inclusief" : "exclusief"} btw. Geen offerte; omvang, prijs en uitvoering verifiëren.`
        : "Niet beschikbaar / te verifiëren. Geen prijs vastgesteld.");
      field("Veiligheidsmarkering", f.safetyCritical || ["V1", "V2"].includes(f.code) ? "Veiligheidsbevinding; specialistische verificatie vereist" : "Niet als veiligheidskritisch gemarkeerd; geen veiligheidsverklaring");
      const evidence = f.evidence.filter(e => e.visibility === "owner");
      if (!evidence.length) text("Eigenaarbewijs: geen bewijs beschikbaar. Foto ontbreekt; waarneming en bewijs te verifiëren.");
      let exampleCount = 0;
      for (const e of evidence) {
        let photo: Buffer | null = null;
        const eligible = e.mediaType === "photo" && e.available && e.verification !== "afgewezen";
        const example = eligible && exampleCount < MAX_EXAMPLE_PHOTOS;
        if (example) {
          exampleCount++;
          if (photoLoader && Number.isSafeInteger(e.id) && e.id > 0) {
            try {
              const loaded = await photoLoader(e.id);
              // Only local image bytes; strings, PDF, arbitrary paths and URLs are never passed to PDFKit.
              if (Buffer.isBuffer(loaded) && validPhotoBytes(loaded)) photo = loaded;
            } catch { /* Deliberately do not expose loader errors or storage details. */ }
          }
        }
        let embedded = false;
        if (photo) {
          ensure(166);
          try {
            doc.image(photo, MARGIN, doc.y, { fit: [230, 150] });
            doc.y += 154;
            embedded = true;
          } catch { /* Unreadable bytes remain honestly marked missing below. */ }
        }
        field(`${label(e.mediaType)}caption / verificatie`, `${shown(e.note)} | ${label(e.verification)}`);
        field("Bewijsmoment", `${e.capturedAt ? date(e.capturedAt) : "Opnamedatum niet vastgelegd"}${e.timecodeSeconds !== undefined ? ` | Tijdcode ${timecode(e.timecodeSeconds)}` : ""}`);
        if (e.mediaType === "photo" && !embedded) {
          text(e.verification === "afgewezen" ? "Afgewezen bewijs; geen voorbeeldfoto opgenomen."
            : eligible && !example ? "Extra foto niet opgenomen (maximaal 3 voorbeelden per bevinding); zie beveiligd portaal."
            : "Foto ontbreekt in dit PDF-bestand of is niet leesbaar/beschikbaar; te verifiëren. Geen vervangend beeld gebruikt.");
        } else if (e.mediaType !== "photo") text(`${label(e.mediaType)} niet ingesloten. ${e.available ? "Beschikbaar via het beveiligde portaal" : "Niet beschikbaar; te verifiëren"}.`);
        if (embedded && e.verification !== "gecontroleerd") text("VOORBEELDFOTO - bewijs nog te verifiëren; geen bevestiging van oorzaak of herstel.", {}, 9, true);
      }
      text("Terug naar index", { goTo: "index", underline: true }, 8);
      doc.moveTo(MARGIN, doc.y).lineTo(doc.page.width - MARGIN, doc.y).strokeColor("#D8E1DC").stroke();
      doc.y += 8;
    }

    section("Monitoring: 12 rondes over 3 jaar", "monitoring");
    text("Het driejarige kwartaalplan omvat 12 rondes in totaal: ronde 1 is de baseline / 0-meting, gevolgd door 11 vervolgrondes. Dus niet 12 vervolgbezoeken bovenop de baseline. De laatste geplande ronde valt na 33 maanden; afspraken en uitkomsten zijn geen reeds uitgevoerde controles.");
    const planned = proposedMonitoringDates(snapshot.inspectionDate);
    planned.forEach((due, i) => text(`Ronde ${i + 1}: ${i === 0 ? "baseline / 0-meting" : `vervolg ${i}`} | voorstel ${date(due)}`, {}, 9));
    text("Vastgelegde rondes in deze revisie", {}, 12, true);
    if (!snapshot.rounds.length) text("Nog geen rondestatussen of controle-uitkomsten vastgelegd; planning is uitsluitend een voorstel.");
    snapshot.rounds.forEach((round, i) => {
      text(`Vastgelegde ronde ${i + 1} | datum ${date(round.dueDate)} | status ${label(round.status)}`, {}, 10, true);
      if (!round.results.length) text("Geen controle-uitkomsten vastgelegd.");
      for (const result of round.results) {
        field(`${result.code} / controle-uitkomst`, `${label(result.result)} | ${shown(result.note)}`);
        if (result.evidenceReference) text("Bewijsverwijzing: raadpleeg het beveiligde portaal (geen opslagverwijzing in dit PDF-bestand).");
      }
    });

    section("Beperkingen & gebruik", "limitations");
    text("Dit rapport legt aangeleverde inspectiewaarnemingen vast binnen de zichtbare en toegankelijke scope. Geen destructief onderzoek, volledige bouwkundige keuring, constructieberekening of certificering van installaties tenzij dit expliciet door een bevoegde specialist is bevestigd. Verborgen gebreken of niet onderzochte onderdelen kunnen niet worden uitgesloten.");
    text("Waarneming, vermoedelijke oorzaak, risico en advies zijn bewust gescheiden. Een vermoedelijke oorzaak is geen diagnose. Bronstatus, beoordeling, foto's en tijdcodes geven de verificatiestatus weer; ontbrekend of afgewezen bewijs wordt niet vervangen door willekeurige beelden.");
    text("Budgetten zijn uitsluitend weergegeven met hun vastgelegde prijsstatus, btw-basis en bandbreedte. Offertes, VvE-bevoegdheid, toestemmingen, prioritering en veiligheidsvrijgave afzonderlijk bevestigen. Bij acuut gevaar: gebruik beperken en een bevoegde hulpdienst of specialist inschakelen.");
    text("Het rapport toont uitsluitend eigenaar-zichtbaar bewijs. Interne notities, bron-ID's, opslagpaden, checksums en toegangssleutels worden niet opgenomen. QR-codes bevatten alleen de beveiligde portaalroute met object-/run-ID en eventueel bevindingcode; geen eigenaargegevens of opslaggegevens.");
    text("PDF-links geven geen toegang zonder de gebruikelijke portaalautorisatie. Rapportdatum, inspectiedatum en statusdatum zijn verschillende momenten; een nieuwe actuele portaalstatus maakt de vaste revisie niet alsnog actueel.");
    text(`${brand} / ${entity.legalName} | KvK ${entity.chamberOfCommerceNumber} | juridische configuratie ${CURRENT_LEGAL_CONFIGURATION.version}`, {}, 8);
    text("Terug naar index", { goTo: "index", underline: true }, 9);

    const pages = doc.bufferedPageRange();
    for (let i = pages.start; i < pages.start + pages.count; i++) {
      doc.switchToPage(i);
      const previousBottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      doc.font("Helvetica").fontSize(7).fillColor(MUTED)
        .text(`${brand} | ${entity.legalName} | revisie ${snapshot.revision} | ${i + 1} / ${pages.count}`,
          MARGIN, doc.page.height - 28, { width: width(), align: "center", lineBreak: false });
      doc.page.margins.bottom = previousBottom;
    }
    doc.end();
    return await completed;
  } catch (error) {
    doc.destroy();
    throw error;
  }
}
