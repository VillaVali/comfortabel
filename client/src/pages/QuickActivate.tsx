import React, { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, CheckCircle2, Clock3 } from "lucide-react";
import LandingShell from "../components/landing/LandingShell";
import ActivationForm from "../components/landing/ActivationForm";
import {
  getActivationConfig, getAssistedSession, getCampaignContext, getClientLandingPage, confirmActivation,
  readConfirmationHash, safeActivationNextPath,
  type ActivationConfig, type ConfirmationResult,
  readPilotInviteHash, exchangePilotInvite,
} from "../lib/acquisition";

export interface QuickActivateProps { params?: { slug?: string }; slug?: string; assisted?: boolean }

export default function QuickActivate({ params, slug, assisted = false }: QuickActivateProps) {
  const selectedSlug = slug || params?.slug || "free-passport";
  const page = getClientLandingPage(selectedSlug);
  const [config, setConfig] = useState<ActivationConfig | null>(null);
  const [staffAllowed, setStaffAllowed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const search = typeof window === "undefined" ? "" : window.location.search;
  const context = useMemo(() => getCampaignContext(selectedSlug, search), [selectedSlug, search]);

  const inviteRead = useRef(false);
  const inviteExchange = useRef<Promise<void> | null>(null);
  useEffect(() => {
    if (inviteRead.current) return;
    inviteRead.current = true;
    const invite = readPilotInviteHash(window.location.hash);
    // Remove before starting any network/analytics work; no session/local storage.
    if (window.location.hash) window.history.replaceState(null, "", window.location.pathname + window.location.search);
    if (invite) {
      inviteExchange.current = exchangePilotInvite(invite);
      // StrictMode may remount effects; share this one promise, never redeem twice.
      void inviteExchange.current.catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    if (!page) { setLoading(false); return; }
    const controller = new AbortController();
    setLoading(true); setError("");
    const load = async () => {
      try {
        if (inviteExchange.current) await inviteExchange.current;
        // Real, signed staff session must be verified before rendering assisted fields.
        if (assisted) {
          const session = await getAssistedSession(controller.signal);
          if (!session.assistedAllowed) { if (!controller.signal.aborted) { setStaffAllowed(false); setLoading(false); } return; }
          setStaffAllowed(true);
        }
        const nextConfig = await getActivationConfig(controller.signal);
        if (!controller.signal.aborted) setConfig(nextConfig);
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Activatie is tijdelijk niet beschikbaar.");
      } finally { if (!controller.signal.aborted) setLoading(false); }
    };
    void load(); return () => controller.abort();
  }, [selectedSlug, assisted]);

  if (!page) return <div className="flex min-h-screen items-center justify-center bg-brand-cream px-5"><section className="max-w-md text-center"><h1 className="text-2xl text-brand-heading">Deze pagina is niet beschikbaar</h1><p className="mt-3 text-sm">Kies de officiële startpagina voor je gratis WoningPaspoort.</p><a href="/activeer" className="mt-5 inline-flex min-h-11 items-center rounded-full bg-brand-blue px-5 font-semibold text-white">Naar gratis activeren</a></section></div>;
  return <LandingShell page={page} assisted={assisted}>
    {loading ? <div role="status" aria-live="polite" className="rounded-[20px] border border-brand-blue/15 bg-white p-6"><Loader2 className="mb-3 h-6 w-6 animate-spin text-brand-heading" aria-hidden="true" /><p className="text-sm">{assisted ? "Toegang en activatie controleren…" : "Activatie laden…"}</p></div>
      : assisted && !staffAllowed ? <div className="rounded-[20px] border border-brand-blue/15 bg-white p-6"><h2 className="text-xl font-semibold">Begeleide activatie voor medewerkers</h2><p className="mt-3 text-sm leading-relaxed">Log in met je eigen medewerkersaccount om een bewoner te helpen. Er is geen begeleid formulier beschikbaar zonder gecontroleerde toegang.</p><a href="/login?next=%2Factiveer%2Fbegeleid" className="mt-5 inline-flex min-h-11 items-center rounded-full bg-brand-blue px-5 font-semibold text-white">Inloggen als medewerker</a></div>
      : error || !config?.enabled ? <div className="rounded-[20px] border border-brand-blue/15 bg-white p-6"><h2 className="text-xl font-semibold">{config?.privatePilot ? "Besloten activatie" : "Activeren is tijdelijk niet beschikbaar"}</h2><p role={error ? "alert" : undefined} className="mt-3 text-sm leading-relaxed">{error || (config?.privatePilot ? "Activeren kan nu alleen met een persoonlijke uitnodiging binnen de afgesproken proef. Je kunt nog geen openbare aanvraag starten." : "Je kunt nu nog geen activatieaanvraag starten. Probeer het later opnieuw.")}</p><a href="/" className="mt-5 inline-flex min-h-11 items-center text-sm font-semibold text-brand-heading">Terug naar Comfortabel</a></div>
      : <ActivationForm key={`${selectedSlug}-${assisted}`} page={page} config={config} context={context} mode={assisted ? "assisted" : "self_service"} autoFocus />}
  </LandingShell>;
}

export function AssistedQuickActivate() { return <QuickActivate assisted />; }

/** Hash is removed immediately. Loading/rendering never consumes the token. */
export function QuickActivateConfirm() {
  const [token, setToken] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ConfirmationResult | null>(null);
  const [error, setError] = useState("");
  const readOnce = useRef(false);
  useEffect(() => {
    if (readOnce.current) return;
    readOnce.current = true;
    const value = readConfirmationHash(window.location.hash);
    window.history.replaceState(null, "", window.location.pathname);
    setToken(value); setReady(true);
  }, []);
  const submitConfirmation = async () => {
    if (!token || busy) return;
    setBusy(true); setError("");
    try {
      const confirmation = await confirmActivation(token);
      if (!["confirmed", "claim_pending"].includes(confirmation.status)) throw new Error("Je bevestiging kon niet worden verwerkt.");
      setResult(confirmation); setToken("");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Bevestigen is tijdelijk niet beschikbaar. Probeer het opnieuw."); }
    finally { setBusy(false); }
  };
  return <div className="flex min-h-screen flex-col items-center justify-center bg-brand-cream px-4 py-8 text-brand-text">
    <a href="/" className="mb-6 inline-flex min-h-11 items-center" aria-label="Comfortabel, naar de startpagina"><img src="/brand/comfortabel-logo.png" alt="Comfortabel — zorgeloos wonen" width={180} height={48} className="h-11 w-auto" /></a>
    <main aria-busy={busy} className="w-full max-w-lg rounded-[20px] border border-brand-blue/15 border-t-4 border-t-brand-blue bg-white p-6 shadow-lg shadow-black/5 sm:p-8">
      {!ready ? <p role="status">Bevestigingslink controleren…</p> : result ? <div role="status" aria-live="polite">
        {result.status === "claim_pending" ? <Clock3 className="mb-4 h-10 w-10 text-brand-heading" aria-hidden="true" /> : <CheckCircle2 className="mb-4 h-10 w-10 text-brand-heading" aria-hidden="true" />}
        <h1 className="text-2xl font-semibold">{result.status === "claim_pending" ? "Je aanvraag is in behandeling" : "Je e-mailadres is bevestigd"}</h1>
        <p className="mt-3 text-sm leading-relaxed">{result.status === "claim_pending" ? "Er bestaat al een WoningPaspoort voor dit adres. Comfortabel controleert eerst je recht op toegang. Je krijgt nog geen toegang tot bestaande privégegevens." : "Je bevestiging is verwerkt. Je kunt verder naar je WoningPaspoort. Als inloggen nodig is, gebruik dan je eigen account."}</p>
        <a href={safeActivationNextPath(result.nextPath, result.requiresLogin)} className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-full bg-brand-blue px-5 text-sm font-bold text-white">{result.requiresLogin ? "Inloggen met mijn eigen account" : result.status === "claim_pending" ? "Naar mijn eigen overzicht" : "Naar mijn WoningPaspoort"}</a>
        <p className="mt-4 text-xs leading-relaxed text-slate-600">Heb je nog geen wachtwoord, wil je later opnieuw inloggen of is je sessie onderbroken? Stel via de bestaande veilige e-mailroute zelf een wachtwoord in.</p>
        <a href="/wachtwoord-vergeten" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-brand-heading underline">Wachtwoord instellen of herstellen</a>
        <a href="/activeer" className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-brand-heading">Terug naar Comfortabel</a>
      </div> : <>
        <h1 className="text-2xl font-semibold">Bevestig je e-mailadres</h1>
        <p className="mt-3 text-sm leading-relaxed">Klik zelf op de knop om je aanvraag te bevestigen. Alleen het openen van deze pagina activeert niets.</p>
        {!token && <p role="alert" className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Deze bevestigingslink ontbreekt of is niet geldig. Open de volledige link uit je e-mail.</p>}
        {error && <p id="confirm-error" role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        <button type="button" disabled={!token || busy} onClick={submitConfirmation} aria-describedby={error ? "confirm-error" : undefined} className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-brand-blue px-5 font-bold text-white disabled:cursor-not-allowed disabled:opacity-60">{busy ? <><Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />Bevestigen…</> : "Bevestig mijn e-mailadres"}</button>
        <p className="mt-4 text-xs leading-relaxed text-slate-500">E-mailbevestiging is geen bewijs dat je eigenaar of bewoner bent. Bij een bestaand WoningPaspoort wordt toegang afzonderlijk gecontroleerd.</p>
      </>}
    </main>
    <nav aria-label="Juridische informatie" className="mt-5 flex gap-5 text-xs text-brand-heading"><a href="/privacy" className="inline-flex min-h-11 items-center underline">Privacyverklaring</a><a href="/algemene-voorwaarden" className="inline-flex min-h-11 items-center underline">Platformvoorwaarden</a></nav>
  </div>;
}
