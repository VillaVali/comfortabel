import React, { useEffect, useState } from "react";
import { ArrowUpRight, BarChart3, Loader2, Megaphone, ShieldCheck } from "lucide-react";
import AdminLayout from "../../components/AdminLayout";
import { useAuth } from "../../hooks/useAuth";
import { CAMPAIGNS, LANDING_PAGES } from "../../../../shared/landingPages";
import { getAcquisitionSummary, type AcquisitionSummary } from "../../lib/acquisition";

type Row = Record<string, unknown>;
const METRICS: Array<{ key: string; label: string; aliases?: string[] }> = [
  { key: "landing_page_view", label: "Gemeten landingsbezoeken", aliases: ["landingPageViews", "pageViews", "visits"] },
  { key: "activation_started", label: "Activaties gestart", aliases: ["activationStarted", "activationStarts", "starts"] },
  { key: "address_found", label: "Adressen gevonden", aliases: ["addressFound", "addressesFound", "addresses"] },
  { key: "registration_submitted", label: "Aanvragen ontvangen", aliases: ["activation_requested", "requests"] },
  { key: "verification_email_sent", label: "Bevestigingsmails verzonden", aliases: ["verification_sent"] },
  { key: "activation_confirmed", label: "Activaties bevestigd", aliases: ["email_confirmed", "confirmed"] },
];
const STAGE_LABELS: Record<string, string> = { claim_pending: "Claims in behandeling", passport_claim_pending: "Claims in behandeling", confirmation_sent: "Bevestiging verzonden", verification_sent: "Bevestiging verzonden", activation_confirmed: "Bevestiging verwerkt" };
function displayNumber(value: unknown): string { return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value.toLocaleString("nl-NL") : "Niet gemeten"; }
function metricValue(row: Row | undefined, key: string, aliases: string[] = []): unknown {
  if (!row) return undefined;
  const nested = row.totals && typeof row.totals === "object" ? row.totals as Row : row.events && typeof row.events === "object" ? row.events as Row : row.counts && typeof row.counts === "object" ? row.counts as Row : {};
  for (const name of [key, ...aliases]) { if (typeof row[name] === "number") return row[name]; if (typeof nested[name] === "number") return nested[name]; }
  return undefined;
}
function rowName(row: Row): string {
  for (const key of ["label", "name", "campaignLabel", "employeeName", "campaignId", "employeeId", "staffId", "staffUserId", "id"]) { const value = row[key]; if (typeof value === "string" || typeof value === "number") return key === "staffId" ? `Medewerker #${value}` : String(value); }
  return "Onbekend";
}

export function acquisitionConversion(confirmed: unknown, requested: unknown): string {
  if (typeof confirmed !== "number" || typeof requested !== "number" || !Number.isFinite(confirmed) || !Number.isFinite(requested) || requested <= 0 || confirmed < 0) return "Niet berekenbaar";
  return `${(100 * confirmed / requested).toFixed(1).replace(".", ",")}%`;
}

export function AcquisitionOverview({ summary }: { summary: AcquisitionSummary }) {
  const totals = summary.totals;
  const window = summary.window;
  const from = window ? new Date(window.from) : null;
  const to = window ? new Date(window.to) : null;
  const validWindow = window && Number.isInteger(window.days) && window.days >= 1 && window.days <= 90 && from && to && Number.isFinite(from.getTime()) && Number.isFinite(to.getTime()) && from <= to;
  const campaigns = Array.isArray(summary.byCampaign) ? summary.byCampaign : [];
  const employees = Array.isArray(summary.byEmployee) ? summary.byEmployee : [];
  const pages = Array.isArray(summary.pages) && summary.pages.length ? summary.pages : LANDING_PAGES as unknown as Row[];
  const catalog = Array.isArray(summary.campaigns) && summary.campaigns.length ? summary.campaigns : CAMPAIGNS as unknown as Row[];
  const extraStages = totals ? Object.keys(totals).filter(key => STAGE_LABELS[key]) : [];
  return <div className="space-y-6">
    <section aria-labelledby="acquisition-stats-title">
      <h2 id="acquisition-stats-title" className="mb-3 text-lg font-semibold text-brand-heading">Van bezoek naar WoningPaspoort</h2>
      <p className="mb-4 max-w-3xl text-xs leading-relaxed text-slate-500">Dit is uitsluitend de vrijwillig gemeten instroom, niet alle bezoekers of aanvragen. Aanvragen en bevestigingen worden alleen als serverfeit en met toestemming opgenomen. Een ontbrekende meting is niet hetzelfde als nul.</p>
      <p className="mb-3 text-xs text-slate-500">{validWindow ? `Meetvenster: ${window.days} dagen · ${from.toLocaleString("nl-NL", { timeZone: "UTC" })} t/m ${to.toLocaleString("nl-NL", { timeZone: "UTC" })} UTC` : "Meetvenster niet aangeleverd."}</p>
      <p role="status" className="mb-4 rounded-xl bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">Voorlopige meting · automatische aanvulling en volledige betaalmeting zijn nog niet operationeel. De verhouding hieronder vergelijkt gemeten stadia binnen het meetvenster, niet dezelfde klantgroep. Gebruik deze cijfers niet als volledig campagneresultaat.</p>
      <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 xl:grid-cols-3">{METRICS.map(metric => <div key={metric.key} className="rounded-[20px] border border-brand-blue/15 bg-white p-5"><p className="text-xs text-slate-500">{metric.label}</p><p className="mt-2 text-2xl font-semibold text-brand-heading">{displayNumber(metricValue(totals, metric.key, metric.aliases))}</p></div>)}</div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">{[{ key: "passport_completed", label: "WoningPaspoort volledig ingevuld" }, { key: "subscription_started", label: "Abonnement gestart" }].map(metric => { const value = metricValue(totals, metric.key); return <div key={metric.key} className="rounded-xl border border-brand-blue/10 bg-white p-4"><p className="text-xs text-slate-500">{metric.label}</p><p className="mt-1 text-sm font-semibold text-brand-heading">{typeof value === "number" && value > 0 ? displayNumber(value) : "Niet gemeten · nog geen gekoppelde serverfeiten"}</p></div>; })}</div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">{[
        { label: "Gemeten verhouding: bevestigd / aangevraagd", value: acquisitionConversion(metricValue(totals, "activation_confirmed"), metricValue(totals, "registration_submitted")) },
        { label: "Bevestigd WoningPaspoort naar betaald", value: "Niet berekenbaar · betaalmeting onvolledig" },
      ].map(metric => <div key={metric.label} className="rounded-xl border border-brand-blue/10 bg-white p-4"><p className="text-xs text-slate-500">{metric.label}</p><p className="mt-1 text-xl font-semibold text-brand-heading">{metric.value}</p></div>)}</div>
      {extraStages.length > 0 && <div className="mt-3 flex flex-wrap gap-3">{extraStages.map(key => <div key={key} className="rounded-xl border border-brand-blue/15 bg-white p-3 text-sm"><span className="text-slate-500">{STAGE_LABELS[key]}: </span><strong>{displayNumber(totals?.[key])}</strong></div>)}</div>}
    </section>
    <section className="rounded-[20px] border border-brand-blue/15 bg-white p-5" aria-labelledby="acquisition-pages-title">
      <h2 id="acquisition-pages-title" className="text-lg font-semibold text-brand-heading">Landingspagina’s</h2>
      <p className="mt-1 text-xs text-slate-500">Pagina’s uit het gedeelde register met hun werkelijke concept- of publicatiestatus. Geen vrije HTML of willekeurige scripts.</p>
      <div className="mt-4 divide-y divide-slate-100">{pages.map((page, index) => {
        const slug = typeof page.pageSlug === "string" ? page.pageSlug : typeof page.slug === "string" ? page.slug : "";
        const approved = LANDING_PAGES.find(item => item.slug === slug);
        const title = typeof page.title === "string" ? page.title : approved?.title || slug || "Landingspagina";
        const isPublished = approved?.status === "published";
        const path = approved?.path || (approved ? `/lp/${approved.slug}` : "");
        return <div key={slug || index} className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center"><div><p className="font-semibold text-brand-heading">{title}</p><p className="mt-1 text-xs text-slate-500">{path || "Niet gepubliceerd"} · {isPublished ? "Gepubliceerd" : "Concept / niet beschikbaar"}</p></div>{isPublished && path && <a href={path} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 self-start rounded-full border border-brand-blue/20 px-4 text-sm font-semibold text-brand-heading">Bekijk pagina<ArrowUpRight className="h-4 w-4" aria-hidden="true" /></a>}</div>;
      })}</div>
    </section>
    <Breakdown title="Resultaten per campagne" rows={campaigns} empty="Nog geen campagnegegevens beschikbaar." />
    <Breakdown title="Begeleide activaties per medewerker" rows={employees} empty="Nog geen begeleide activaties gemeten." />
    <section className="rounded-[20px] border border-brand-blue/15 bg-white p-5" aria-labelledby="acquisition-campaigns-title"><h2 id="acquisition-campaigns-title" className="text-lg font-semibold text-brand-heading">Campagneregister</h2><div className="mt-4 flex flex-wrap gap-2">{catalog.map((campaign, index) => <span key={String(campaign.id || index)} className="rounded-full bg-brand-light/20 px-3 py-2 text-xs text-brand-heading">{rowName(campaign)}</span>)}</div></section>
    <section className="rounded-[20px] border border-brand-blue/15 bg-white p-5"><div className="flex items-center gap-2"><BarChart3 className="h-5 w-5 text-brand-heading" aria-hidden="true" /><h2 className="text-lg font-semibold text-brand-heading">Metricool</h2></div><p className="mt-2 text-sm leading-relaxed text-slate-600">{summary.metricool?.configured || summary.metricool?.status === "configured" ? "Configuratie aanwezig. De tracker wordt alleen op de landingspagina, na toestemming en met de afzonderlijke serverflag geladen." : "Niet gekoppeld. Extern bereik en advertentieresultaten zijn niet gemeten."}</p><p className="mt-2 text-xs leading-relaxed text-slate-500">Er worden geen namen, e-mailadressen, woningadressen of activatietokens naar Metricool gestuurd. Deze pagina laadt geen externe tracker of iframe.</p></section>
    <div className="flex items-start gap-2 rounded-xl bg-brand-light/20 p-4 text-xs leading-relaxed text-brand-text"><ShieldCheck className="h-4 w-4 shrink-0 text-brand-heading" aria-hidden="true" /><span>Een bevestigde e-mail of ontvangen aanvraag is niet automatisch een volledig WoningPaspoort of abonnement. Niet aangesloten vervolgstappen worden niet als conversie weergegeven.</span></div>
  </div>;
}

function Breakdown({ title, rows, empty }: { title: string; rows: Row[]; empty: string }) {
  return <section className="rounded-[20px] border border-brand-blue/15 bg-white p-5"><h2 className="text-lg font-semibold text-brand-heading">{title}</h2>{!rows.length ? <p className="mt-4 text-sm text-slate-500">{empty}</p> : <div className="mt-4 overflow-x-auto"><table className="min-w-full text-left text-xs"><thead className="border-b border-brand-blue/15 text-slate-500"><tr><th scope="col" className="py-3 pr-4">Naam</th>{METRICS.slice(1).map(metric => <th key={metric.key} scope="col" className="px-3 py-3 font-medium">{metric.label}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={`${rowName(row)}-${index}`} className="border-b border-slate-100"><th scope="row" className="whitespace-nowrap py-4 pr-4 font-semibold text-brand-heading">{rowName(row)}</th>{METRICS.slice(1).map(metric => <td key={metric.key} className="whitespace-nowrap px-3 py-4">{displayNumber(metricValue(row, metric.key, metric.aliases))}</td>)}</tr>)}</tbody></table></div>}</section>;
}

export default function MarketingAcquisition() {
  const { loading: authLoading, isAdmin } = useAuth();
  const [summary, setSummary] = useState<AcquisitionSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (authLoading || !isAdmin) return;
    const controller = new AbortController(); setLoading(true); setError("");
    getAcquisitionSummary(controller.signal).then(data => { if (!controller.signal.aborted) setSummary(data); }).catch(reason => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Het overzicht kon niet worden geladen."); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [authLoading, isAdmin, reload]);
  return <AdminLayout title="Marketing & Acquisitie"><div className="mx-auto max-w-7xl space-y-6">
    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start"><div><p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-brand-heading"><Megaphone className="h-4 w-4" aria-hidden="true" />Marketing & Acquisitie</p><h1 className="text-2xl font-semibold text-brand-heading">Een heldere kijk op je instroom.</h1><p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">Goedgekeurde landingspagina’s, campagneherkomst en echte activatiestappen in één overzicht.</p></div>{isAdmin && <button type="button" disabled={loading} onClick={() => setReload(current => current + 1)} className="inline-flex min-h-11 items-center justify-center rounded-full border border-brand-blue/25 px-4 text-sm font-semibold text-brand-heading disabled:opacity-50">Vernieuwen</button>}</div>
    {authLoading || loading ? <div role="status" className="flex items-center gap-3 rounded-[20px] bg-white p-6"><Loader2 className="h-5 w-5 animate-spin text-brand-heading" aria-hidden="true" /><span className="text-sm">Overzicht laden…</span></div> : !isAdmin ? <p role="alert" className="rounded-xl bg-white p-5 text-sm">Dit overzicht is alleen beschikbaar voor een ingelogde beheerder.</p> : error ? <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error} Er worden geen voorbeeldresultaten getoond.</p> : summary ? <AcquisitionOverview summary={summary} /> : <p className="text-sm text-slate-500">Nog geen meetgegevens beschikbaar.</p>}
  </div></AdminLayout>;
}
