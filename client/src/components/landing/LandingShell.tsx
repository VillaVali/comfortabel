import React from "react";
import { Check, ArrowRight, LockKeyhole } from "lucide-react";
import type { LandingPageDefinition } from "../../../../shared/landingPages";
import { CURRENT_LEGAL_FOOTER } from "../../../../shared/legalConfig";
import { getMetricoolConfig } from "../../lib/acquisition";

export const FIRST_LANDING_TITLE = "Jouw woning. Alles geregeld.";
export const FIRST_LANDING_CTA = "Activeer mijn gratis WoningPaspoort";
export const LANDING_USPS = [
  "Alle basisgegevens van je woning op één plek",
  "Een overzichtelijk startpunt voor onderhoud",
  "Inzicht in wat je woning nodig heeft",
  "Je gegevens blijven van jou",
  "Gratis starten, zonder betaalgegevens",
];

function safeMediaSrc(src: string): string | null {
  if (src.startsWith("/")) return !src.startsWith("//") && !src.includes("..") && /^[^?#<>\\]+$/.test(src) ? src : null;
  try { const url = new URL(src); return url.protocol === "https:" && !url.username && !url.password ? url.href : null; } catch { return null; }
}

export function MetricoolFrame({ analyticsConsent, pageSlug }: { analyticsConsent: boolean; pageSlug: string }) {
  const [enabled, setEnabled] = React.useState(false);
  const frame = React.useRef<HTMLIFrameElement>(null);
  React.useEffect(() => {
    if (!analyticsConsent) { setEnabled(false); return; }
    const controller = new AbortController();
    void getMetricoolConfig(controller.signal).then(config => { if (!controller.signal.aborted) setEnabled(config.enabled); }).catch(() => { if (!controller.signal.aborted) setEnabled(false); });
    return () => controller.abort();
  }, [analyticsConsent]);
  React.useEffect(() => {
    if (!enabled || !analyticsConsent) return;
    const onMessage = (event: MessageEvent) => {
      if (!event.source || event.source !== frame.current?.contentWindow || !event.data || event.data.type !== "comfortabel:metricool-ready" || Object.keys(event.data).length !== 1) return;
      frame.current?.contentWindow?.postMessage({ type: "comfortabel:analytics-consent", analyticsConsent: true }, "*");
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [enabled, analyticsConsent]);
  if (!analyticsConsent || !enabled || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(pageSlug)) return null;
  return <iframe ref={frame} data-metricool="true" title="Metricool" aria-hidden="true" tabIndex={-1} sandbox="allow-scripts" referrerPolicy="no-referrer" src={`/api/acquisition/metricool/${pageSlug}`} className="hidden" />;
}

export function landingText(page: LandingPageDefinition): { title: string; subtitle: string; cta: string; usps: string[] } {
  const isFirst = page.slug === "free-passport";
  const title = page.title || page.seo.title;
  const subtitle = page.subtitle || page.seo.description;
  const cta = page.cta.label;
  const supplied = [...page.usps];
  return { title: isFirst ? FIRST_LANDING_TITLE : title, subtitle, cta: isFirst ? FIRST_LANDING_CTA : cta, usps: supplied.length ? supplied.slice(0, 5) : LANDING_USPS };
}

export default function LandingShell({ page, children, assisted = false }: { page: LandingPageDefinition; children: React.ReactNode; assisted?: boolean }) {
  const content = landingText(page);
  const image = page.hero.images.map(item => ({ ...item, src: safeMediaSrc(item.src) })).find(item => item.src);
  const video = page.hero.video ? { ...page.hero.video, src: safeMediaSrc(page.hero.video.src), poster: page.hero.video.poster ? safeMediaSrc(page.hero.video.poster) : null } : null;
  return <div className="min-h-screen bg-brand-cream text-brand-text">
    <header className="border-b border-brand-blue/10">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-8 sm:py-5">
        <a href="/" aria-label="Comfortabel, naar de startpagina" className="shrink-0 rounded">
          <img src="/brand/comfortabel-logo.png" width={180} height={48} alt="Comfortabel — zorgeloos wonen" className="h-9 w-auto max-w-[155px] object-contain sm:h-12 sm:max-w-[180px]" />
        </a>
        <a href="/login" className="inline-flex min-h-11 items-center rounded-full border border-brand-blue/20 px-4 text-sm font-semibold text-brand-heading hover:bg-brand-light/20">Inloggen</a>
      </div>
    </header>
    <main className="mx-auto max-w-6xl px-4 pb-14 pt-5 sm:px-8 sm:pt-12">
      <div className="grid items-start gap-5 lg:grid-cols-[1fr_1.02fr] lg:gap-14">
        <section aria-labelledby="activation-hero-title" className="lg:pt-6">
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.13em] text-brand-heading">{assisted ? "Samen activeren · begeleide aanvraag" : "Gratis WoningPaspoort"}</p>
          <h1 id="activation-hero-title" className="max-w-xl font-display text-[2.15rem] font-medium leading-[1.1] tracking-tight text-brand-heading sm:text-5xl lg:text-[3.5rem]">{content.title}</h1>
          <p className="mt-3 max-w-lg text-sm leading-relaxed text-brand-text sm:mt-5 sm:text-lg">{content.subtitle}</p>
          {(image || video?.src) && <div className="hidden lg:block mt-5 overflow-hidden rounded-[20px] border border-brand-blue/15 bg-white lg:mt-8">{video?.src ? <video controls playsInline preload="metadata" poster={video.poster ?? undefined} title={video.title} className="aspect-video w-full object-cover"><source src={video.src} /></video> : <img src={image!.src!} alt={image!.alt} className="aspect-video w-full object-cover" />}</div>}
          <ul className="mt-7 hidden space-y-4 lg:block" aria-label="Voordelen van het WoningPaspoort">
            {content.usps.map(usp => <li key={usp} className="flex items-start gap-3"><Check className="mt-0.5 h-5 w-5 shrink-0 text-brand-heading" aria-hidden="true" /><span className="text-sm leading-relaxed">{usp}</span></li>)}
          </ul>
          <div className="mt-7 hidden items-center gap-2 text-sm text-brand-heading lg:flex"><LockKeyhole className="h-4 w-4" aria-hidden="true" />Geen wachtwoord of betaling bij deze eerste stap.</div>
        </section>
        <section id="activeren" aria-label="Activeer jouw gratis WoningPaspoort">{children}</section>
      </div>
      {(image || video?.src) && <div className="lg:hidden mt-5 overflow-hidden rounded-[20px] border border-brand-blue/15 bg-white lg:mt-8">{video?.src ? <video controls playsInline preload="metadata" poster={video.poster ?? undefined} title={video.title} className="aspect-video w-full object-cover"><source src={video.src} /></video> : <img src={image!.src!} alt={image!.alt} className="aspect-video w-full object-cover" />}</div>}
      <section className="mt-9 rounded-[20px] border border-brand-blue/15 bg-white p-5 lg:hidden" aria-label="Voordelen van het WoningPaspoort">
        <h2 className="mb-4 text-lg font-semibold text-brand-heading">Een rustige start voor jouw woning</h2>
        <ul className="space-y-3">{content.usps.map(usp => <li key={usp} className="flex items-start gap-2.5 text-sm"><Check className="h-5 w-5 shrink-0 text-brand-heading" aria-hidden="true" /><span>{usp}</span></li>)}</ul>
      </section>
      <section className="mt-10 border-t border-brand-blue/15 pt-7 text-center">
        <h2 className="font-display text-2xl font-medium text-brand-heading">Van losse informatie naar één overzicht.</h2>
        <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed">Begin met je adres, vertel wie je bent en bevestig je e-mail. Bestaande woninggegevens zijn pas toegankelijk nadat je recht op toegang is gecontroleerd.</p>
        <a href="#activeren" className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-full border border-brand-blue/25 px-5 text-sm font-semibold text-brand-heading">{content.cta}<ArrowRight className="h-4 w-4" aria-hidden="true" /></a>
      </section>
    </main>
    <footer className="brand-panel bg-brand-deep px-4 py-7 text-center text-xs text-white">
      <p>{CURRENT_LEGAL_FOOTER}</p>
      <nav aria-label="Juridische informatie" className="mt-3 flex flex-wrap justify-center gap-x-5">
        <a className="inline-flex min-h-11 items-center underline underline-offset-4" href="/privacy">Privacyverklaring</a>
        <a className="inline-flex min-h-11 items-center underline underline-offset-4" href="/algemene-voorwaarden">Platformvoorwaarden</a>
      </nav>
    </footer>
  </div>;
}
