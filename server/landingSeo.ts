import type { RequestHandler } from "express";
import { getLandingPublicOrigin } from "../shared/landingPages";

/** This adapter only accepts the reviewed, public landing registry. It never
 * embeds request queries, account state, addresses or verification tokens. */
export type LandingSeoContent = {
  title: string;
  subtitle: string;
  cta: string;
  usps: readonly string[];
  seo: { title: string; description: string };
  path: string;
};

export function escapeLandingHtml(value: string): string {
  return value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]!));
}

export function renderLandingInitialHtml(template: string, page: LandingSeoContent, options: { publicOrigin?: string; indexable?: boolean } = {}): string {
  const origin = getLandingPublicOrigin(options.publicOrigin);
  const e = escapeLandingHtml;
  const url = origin ? `${origin}${page.path}` : undefined;
  const image = origin ? `${origin}/brand/comfortabel-logo.png` : undefined;
  const head = [
    `<title>${e(page.seo.title)}</title>`,
    `<meta name="description" content="${e(page.seo.description)}">`,
    `<meta name="robots" content="${options.indexable ? "index,follow" : "noindex,nofollow"}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:title" content="${e(page.seo.title)}">`,
    `<meta property="og:description" content="${e(page.seo.description)}">`,
    `<meta property="og:site_name" content="Comfortabel®">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${e(page.seo.title)}">`,
    `<meta name="twitter:description" content="${e(page.seo.description)}">`,
    ...(url ? [`<link rel="canonical" href="${e(url)}">`, `<meta property="og:url" content="${e(url)}">`] : []),
    ...(image ? [`<meta property="og:image" content="${e(image)}">`, `<meta name="twitter:image" content="${e(image)}">`] : []),
  ].join("\n");
  const body = `<div id="root"><main style="max-width:1050px;margin:auto;padding:24px;background:#FAF9F7;color:#1F2C36;font-family:'Red Hat Display',system-ui,sans-serif"><header><a href="/"><img src="/brand/comfortabel-logo.png" width="240" height="80" alt="Comfortabel"></a></header><h1 style="color:#2C6D93">${e(page.title)}</h1><p>${e(page.subtitle)}</p><section aria-labelledby="activation-heading"><h2 id="activation-heading">${e(page.cta)}</h2><p>Vind uw woning, vul uw gegevens in en bevestig uw e-mailadres. Een aanvraag geeft geen toegang tot bestaande bewonersdossiers.</p><p>Stap 1 van 3 · Woning vinden</p><noscript>Voor de beveiligde activatie is JavaScript nodig. <a href="/aanmelden">U kunt ook de bestaande aanvraagroute bekijken.</a></noscript></section><ul>${page.usps.map(usp => `<li>${e(usp)}</li>`).join("")}</ul><footer><a href="/privacy">Privacyverklaring</a> · <a href="/algemene-voorwaarden">Algemene voorwaarden</a></footer></main></div>`;
  const withoutMetadata = template.replace(/<title>[\s\S]*?<\/title>/gi, "").replace(/<meta\b[^>]*(?:name=["'](?:description|robots|twitter:[^"']+)["']|property=["']og:[^"']+["'])[^>]*>/gi, "").replace(/<link\b[^>]*rel=["']canonical["'][^>]*>/gi, "");
  return withoutMetadata.replace("</head>", `${head}\n</head>`).replace(/<body([^>]*)>([\s\S]*?)<\/body>/i, (_match, attrs: string, previous: string) => {
    const scripts = previous.match(/<script\b[\s\S]*?<\/script>/gi)?.join("\n") ?? "";
    return `<body${attrs}>${body}\n${scripts}</body>`;
  });
}

export function createLandingSeoHandler(options: { template: (url: string) => Promise<string>; lookup: (path: string) => LandingSeoContent | undefined; publicOrigin?: string; indexable?: boolean }): RequestHandler {
  return async (req, res, next) => {
    if (!(req.path === "/activeer" || /^\/lp\/[^/]+$/.test(req.path))) return next();
    const page = options.lookup(req.path);
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cache-Control", "no-store");
    if (!page) return res.status(404).type("html").send('<!doctype html><html lang="nl"><head><title>Pagina niet gevonden | Comfortabel</title><meta name="robots" content="noindex,nofollow"></head><body><h1>Pagina niet gevonden</h1><a href="/activeer">Gratis WoningPaspoort</a></body></html>');
    try {
      const template = await options.template(req.path);
      return res.status(200).type("html").send(renderLandingInitialHtml(template, page, { publicOrigin: options.publicOrigin, indexable: options.indexable }));
    } catch { return res.status(503).type("html").send('<!doctype html><html lang="nl"><head><title>Tijdelijk niet beschikbaar | Comfortabel</title><meta name="robots" content="noindex"></head><body><h1>Probeer het later opnieuw</h1></body></html>'); }
  };
}
