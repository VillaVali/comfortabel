import { copyFile, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CURRENT_LEGAL_CONFIGURATION, CURRENT_LEGAL_FOOTER } from "../shared/legalConfig";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputDir = path.join(root, "dist", "profile-a");

const escapeHtml = (value: string) => value
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;")
  .replaceAll("'", "&#039;");

const product = escapeHtml(CURRENT_LEGAL_CONFIGURATION.brand.displayName);
const operator = escapeHtml(CURRENT_LEGAL_CONFIGURATION.legalEntity.legalName);
const kvk = escapeHtml(CURRENT_LEGAL_CONFIGURATION.legalEntity.chamberOfCommerceNumber);
const configurationVersion = escapeHtml(CURRENT_LEGAL_CONFIGURATION.version);

const html = `<!doctype html>
<html lang="nl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex,nofollow,noarchive">
  <meta name="profile" content="A-informatief-statisch">
  <meta name="legal-configuration-version" content="${configurationVersion}">
  <title>${product} | Informatieve website</title>
  <style>
    :root { color-scheme: dark; --ink:#102746; --gold:#c9a84c; --paper:#f8fafc; --muted:#d1d9e6; }
    * { box-sizing:border-box; } body { margin:0; font-family:ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; background:linear-gradient(135deg,#102746,#07182d); color:#fff; line-height:1.55; }
    main { width:min(960px,calc(100% - 40px)); margin:0 auto; padding:72px 0 48px; } .eyebrow { color:var(--gold); font-size:.78rem; letter-spacing:.14em; text-transform:uppercase; font-weight:700; }
    h1 { font-family:Georgia,serif; max-width:760px; font-size:clamp(2.3rem,6vw,4.8rem); line-height:1.08; margin:.35rem 0 1.25rem; } h2 { font-family:Georgia,serif; font-size:1.6rem; margin:0 0 .7rem; }
    .lead { max-width:680px; color:var(--muted); font-size:1.15rem; } .line { height:1px; background:rgba(255,255,255,.15); margin:3.5rem 0; }
    .grid { display:grid; gap:18px; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); } .card { background:rgba(255,255,255,.06); border:1px solid rgba(255,255,255,.14); border-radius:16px; padding:22px; }
    .card p, footer { color:var(--muted); } .notice { border-left:4px solid var(--gold); padding:18px 20px; background:rgba(201,168,76,.11); border-radius:0 12px 12px 0; }
    footer { font-size:.86rem; padding-top:12px; } code { color:#f4d582; }
  </style>
</head>
<body>
  <main>
    <p class="eyebrow">Comfortabel · informatieve website</p>
    <h1>Grip op uw woning.<br>Rust in uw hoofd.</h1>
    <p class="lead">Comfortabel werkt aan een helder overzicht van woninginformatie, onderhoud en toekomstige begeleiding. Deze openbare uitgave is uitsluitend informatief.</p>
    <div class="line"></div>
    <section class="grid" aria-label="Informatieve onderwerpen">
      <article class="card"><h2>Woninginzicht</h2><p>Een toekomstig WoningPaspoort brengt relevante woninginformatie op één plek samen.</p></article>
      <article class="card"><h2>Onderhoud</h2><p>Comfortabel ontwikkelt ondersteuning om onderhoudsvragen en vervolgstappen begrijpelijk te maken.</p></article>
      <article class="card"><h2>Rust en overzicht</h2><p>De productvisie is praktische begeleiding, met duidelijke grenzen tussen feiten, aannames en onbekende informatie.</p></article>
    </section>
    <div class="line"></div>
    <section class="notice" aria-label="Profiel A-beperking">
      <strong>Profiel A — alleen informatie.</strong>
      <p>Deze versie bevat geen account, login, registratie, formulier, upload, AI-analyse, betaling, partnerverwerking, klantimport, analytics of externe API-aanroep. Er worden geen persoonsgegevens verwerkt.</p>
    </section>
    <div class="line"></div>
    <footer>
      <p>${escapeHtml(CURRENT_LEGAL_FOOTER)}</p>
      <p>Juridische documenten zijn nog concept en niet gepubliceerd. Configuratieversie: <code>${configurationVersion}</code>.</p>
      <p>Dit statische artefact bevat geen scripts, externe bronnen, formulieren of runtimeconfiguratie.</p>
    </footer>
  </main>
</body>
</html>
`;

await rm(outputDir, { recursive: true, force: true });
await mkdir(outputDir, { recursive: true });
await writeFile(path.join(outputDir, "index.html"), html, "utf8");
await writeFile(path.join(outputDir, "robots.txt"), "User-agent: *\nDisallow: /\n", "utf8");
await writeFile(path.join(outputDir, "BUILD-MANIFEST.txt"), [
  "profile=A-informatief-statisch",
  `legal_configuration_version=${CURRENT_LEGAL_CONFIGURATION.version}`,
  `brand=${CURRENT_LEGAL_CONFIGURATION.brand.displayName}`,
  `operator=${CURRENT_LEGAL_CONFIGURATION.legalEntity.legalName}`,
  `kvk=${CURRENT_LEGAL_CONFIGURATION.legalEntity.chamberOfCommerceNumber}`,
  "runtime_api_calls=0",
  "external_resources=0",
  "forms=0",
  "scripts=0",
  "status=not_published",
].join("\n") + "\n", "utf8");
await copyFile(path.join(root, "scripts", "profile-a-headers.txt"), path.join(outputDir, "_headers"));

console.log(`Profile A static build written to ${path.relative(root, outputDir)}`);
