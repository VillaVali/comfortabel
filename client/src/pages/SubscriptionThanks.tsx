import { useEffect, useRef, useState } from "react";
import { ArrowRight, Building2, CheckCircle2, Clock3, Home, Loader2, ShieldCheck } from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { trpc } from "../lib/trpc";
import { CHECKOUT_PROPERTY_KEY, CHECKOUT_RETURN_KEY, MONEYBIRD_THANKS_PATH, checkoutThanksUrl, parseCheckoutPropertyId } from "../lib/moneybirdReturn";
import { CURRENT_LEGAL_FOOTER } from "../../../shared/legalConfig";

type VerificationResult = {
  propertyId: number;
  verifiedUserId: number;
  status: "active" | "not_started" | "pending_contract" | "pending_payment" | "pending_mandate";
};

export default function SubscriptionThanks() {
  const { user, loading: authLoading, isAuthenticated } = useAuth();
  const gate = trpc.subscriptions.moneybirdPilotAvailable.useQuery(undefined, { enabled: isAuthenticated });
  const pilotOpen = isAuthenticated && !gate.isLoading && !gate.error && gate.data === true;
  const propertiesQuery = trpc.properties.myProperties.useQuery(undefined, { enabled: pilotOpen });
  const properties = propertiesQuery.data ?? [];
  const [propertyId, setPropertyId] = useState<number | null>(() => {
    const params = new URLSearchParams(window.location.search);
    // An explicit URL choice must never silently fall back to another home.
    if (params.has("woning")) return parseCheckoutPropertyId(params.get("woning"));
    try { return parseCheckoutPropertyId(sessionStorage.getItem(CHECKOUT_PROPERTY_KEY)); } catch { return null; }
  });
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const inFlight = useRef<string | null>(null);
  const currentTarget = useRef("");
  const verification = trpc.subscriptions.verifyMoneybirdNativeCheckout.useMutation();
  const { mutateAsync: verifyPayment } = verification;
  const utils = trpc.useUtils();
  const selectedProperty = properties.find(property => property.id === propertyId);
  const canVerify = pilotOpen && !propertiesQuery.isLoading && !propertiesQuery.error && Boolean(selectedProperty);
  currentTarget.current = canVerify ? `${user?.id}:${selectedProperty?.id}` : "";
  const currentResult = canVerify && result?.verifiedUserId === user?.id && result?.propertyId === selectedProperty?.id ? result : null;
  const checkingCurrent = checking && canVerify && inFlight.current === currentTarget.current;
  const active = currentResult?.status === "active";

  const checkPayment = async () => {
    if (!canVerify || !selectedProperty || !user) return;
    const target = `${user.id}:${selectedProperty.id}`;
    if (inFlight.current === target) return;
    inFlight.current = target;
    setChecking(true);
    setCheckError(null);
    try {
      const evidence = await verifyPayment({ propertyId: selectedProperty.id });
      if (currentTarget.current !== target) return;
      if (evidence.propertyId !== selectedProperty.id) throw new Error("PAYMENT_PROPERTY_MISMATCH");
      setResult({ ...evidence, verifiedUserId: user.id });
      if (evidence.status === "active") {
        void utils.properties.myProperties.invalidate();
        void utils.subscriptions.listMine.invalidate();
      }
    } catch {
      if (currentTarget.current !== target) return;
      setResult(null);
      setCheckError("We kunnen je betaling op dit moment niet veilig bevestigen. Probeer de controle later opnieuw. Start geen tweede abonnement.");
    } finally {
      if (inFlight.current === target) inFlight.current = null;
      if (currentTarget.current === target) setChecking(false);
    }
  };

  useEffect(() => {
    // The marker only routes the browser; it can never establish a paid status.
    try { sessionStorage.removeItem(CHECKOUT_RETURN_KEY); } catch { /* Storage is optional. */ }
  }, []);

  useEffect(() => {
    if (!canVerify) return;
    void checkPayment();
    const onFocus = () => { void checkPayment(); };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
    // Recheck only the currently authenticated, API-owned home. No polling or checkout creation.
  }, [canVerify, selectedProperty?.id, user?.id, verifyPayment]);

  const loading = authLoading || (isAuthenticated && gate.isLoading) || (pilotOpen && propertiesQuery.isLoading);
  const pageError = checkError
    ?? (isAuthenticated && gate.error ? "We kunnen de betaalcontrole nu niet openen. Vernieuw de pagina of probeer het later opnieuw." : null)
    ?? (pilotOpen && propertiesQuery.error ? "Je woningen konden niet worden geladen. Vernieuw de pagina en probeer het opnieuw." : null);
  const title = active ? "Bedankt! Digitaal Premium is actief."
    : loading || checkingCurrent ? "We controleren je betaling"
    : !isAuthenticated ? "Welkom terug bij Comfortabel"
    : !pilotOpen ? "Je betaalstatus bekijken"
    : !selectedProperty ? "Voor welke woning heb je betaald?"
    : pageError ? "Je betaling is nog niet bevestigd"
    : currentResult?.status === "not_started" ? "Nog geen betaling gevonden"
    : "Je bevestiging is onderweg";
  const description = active ? "Je betaling en incassomachtiging zijn bevestigd. Digitaal Premium is nu beschikbaar voor jouw woning. Bedankt voor je vertrouwen in Comfortabel."
    : loading || checkingCurrent ? "Een ogenblik. We controleren bij Moneybird of je betaling en incassomachtiging zijn bevestigd."
    : !isAuthenticated ? "Log in met hetzelfde account waarmee je het abonnement bent gestart. Daarna controleren we je betaling voor de juiste woning."
    : !pilotOpen ? "De betaalcontrole is momenteel niet beschikbaar voor dit account. Je bestaande account en woninggegevens blijven behouden."
    : !selectedProperty ? "Kies hieronder je eigen woning. We laten pas een bevestiging zien nadat je betaling en machtiging zijn gecontroleerd."
    : currentResult?.status === "pending_mandate" ? "Je betaling is gevonden. Moneybird heeft je incassomachtiging nog niet bevestigd. Zodra die bevestiging beschikbaar is, kunnen we Digitaal Premium activeren."
    : currentResult?.status === "pending_payment" ? "Je abonnement is gevonden. De volledige betaling is nog niet bevestigd. Heb je net betaald? De verwerking kan even duren."
    : currentResult?.status === "not_started" ? "Voor deze woning is nog geen betaalpoging gevonden. Heb je zojuist betaald? Controleer of je de juiste woning en het juiste account gebruikt."
    : "Je nieuwe abonnement is nog niet bevestigd door Moneybird. Heb je net betaald? De verwerking kan even duren. Controleer je status straks opnieuw.";
  const resumeUrl = propertyId ? checkoutThanksUrl(propertyId) : MONEYBIRD_THANKS_PATH;
  const actionClass = "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-light sm:w-auto";

  return (
    <div className="min-h-screen bg-brand-cream text-brand-text">
      <header className="border-b border-brand-heading/10 bg-white/75">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-5 sm:px-8">
          <a href="/" aria-label="Comfortabel startpagina" className="flex items-center gap-2 font-semibold tracking-tight">
            <img src="/manus-storage/comfortabel-logo_8c90d4c3.png" alt="Comfortabel — zorgeloos wonen" className="h-10 w-auto max-w-[150px] object-contain sm:h-12 sm:max-w-[180px]" />
          </a>
          <a href={isAuthenticated ? "/mijn" : `/login?next=${encodeURIComponent(resumeUrl)}`} className="text-sm font-semibold underline-offset-4 hover:underline">
            {isAuthenticated ? "Mijn overzicht" : "Inloggen"}
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-5 py-10 sm:px-8 sm:py-16">
        <p className="mb-6 text-xs font-bold uppercase tracking-[0.2em] text-brand-heading">Comfortabel Digitaal Premium</p>
        <div className="grid items-start gap-7 lg:grid-cols-[1.5fr_1fr]">
          <section aria-labelledby="payment-thanks-title" className="rounded-[20px] border border-brand-heading/10 bg-white p-6 shadow-sm sm:p-9">
            <div className={`mb-6 inline-flex h-16 w-16 items-center justify-center rounded-2xl ${active ? "bg-emerald-50 text-emerald-700" : "bg-brand-light/15 text-brand-heading"}`}>
              {active ? <CheckCircle2 className="h-9 w-9" aria-hidden="true" /> : loading || checkingCurrent ? <Loader2 className="h-8 w-8 motion-safe:animate-spin" aria-hidden="true" /> : <Clock3 className="h-8 w-8" aria-hidden="true" />}
            </div>
            <div role="status" aria-live="polite" aria-atomic="true">
              <h1 id="payment-thanks-title" className="text-3xl font-bold leading-tight tracking-tight sm:text-4xl">{title}</h1>
              <p className="mt-4 text-base leading-relaxed text-slate-600">{description}</p>
            </div>
            {pageError && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-relaxed text-red-800">{pageError}</p>}

            {pilotOpen && !propertiesQuery.isLoading && !propertiesQuery.error && (!selectedProperty || properties.length > 1) && (
              <div className="mt-6">
                <label htmlFor="thanks-property" className="block text-sm font-semibold">Jouw woning</label>
                <select id="thanks-property" value={selectedProperty?.id ?? ""} disabled={checkingCurrent} onChange={event => { setPropertyId(parseCheckoutPropertyId(event.target.value)); setResult(null); setCheckError(null); }} className="mt-2 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm disabled:opacity-60">
                  <option value="">{properties.length ? "Kies de woning waarvoor je hebt betaald" : "Geen actieve eigen woning beschikbaar"}</option>
                  {properties.map(property => <option key={property.id} value={property.id}>{property.street} {property.houseNumber}, {property.city}</option>)}
                </select>
              </div>
            )}

            {active && <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">Betaling bevestigd · Incassomachtiging bevestigd · Digitaal Premium actief</div>}
            {!active && isAuthenticated && selectedProperty && <p className="mt-5 text-sm leading-relaxed text-slate-600">Heb je al betaald? Betaal niet opnieuw en start geen tweede abonnement. Deze controle vraagt geen nieuwe betaling aan.</p>}

            <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              {active && selectedProperty ? <a href={`/mijn/woning/${selectedProperty.id}`} className={`${actionClass} bg-brand-blue text-white hover:bg-brand-hover`}><Home className="h-4 w-4" aria-hidden="true" />Naar mijn WoningPaspoort<ArrowRight className="h-4 w-4" aria-hidden="true" /></a>
                : !loading && !isAuthenticated ? <a href={`/login?next=${encodeURIComponent(resumeUrl)}`} className={`${actionClass} bg-brand-blue text-white hover:bg-brand-hover`}>Inloggen en betaling controleren<ArrowRight className="h-4 w-4" aria-hidden="true" /></a>
                : <button type="button" onClick={() => void checkPayment()} disabled={!canVerify || checkingCurrent || loading} aria-busy={checkingCurrent} className={`${actionClass} bg-brand-blue text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-60`}>{checkingCurrent ? "Betaling controleren…" : "Controleer mijn betaling"}</button>}
              <a href={isAuthenticated ? "/mijn" : "/abonnementen"} className={`${actionClass} border border-brand-heading/20 hover:bg-slate-50`}>{isAuthenticated ? "Naar mijn overzicht" : "Terug naar abonnementen"}</a>
            </div>
          </section>

          <aside className="space-y-5" aria-label="Je abonnement en vervolgstappen">
            <section className="brand-panel rounded-[20px] brand-panel bg-brand-deep p-6 text-white sm:p-7">
              <p className="text-xs font-semibold uppercase tracking-widest text-white">Jouw gekozen abonnement</p>
              <h2 className="mt-3 text-xl font-bold">Digitaal Premium</h2>
              <p className="mt-4 text-3xl font-bold">€9,95 <span className="text-base font-normal text-white">per maand</span></p>
              <p className="mt-1 text-sm text-white">Inclusief btw, voor één woning.</p>
              {selectedProperty && <div className="mt-5 border-t border-white/15 pt-4 text-sm leading-relaxed"><p className="font-semibold">{selectedProperty.street} {selectedProperty.houseNumber}</p><p className="text-white">{selectedProperty.postalCode} {selectedProperty.city}</p></div>}
              <p className="mt-5 flex items-start gap-2 text-sm leading-relaxed text-white"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-white" aria-hidden="true" />{active ? "De volgende maandtermijnen lopen via de afgesproken automatische incasso bij Moneybird." : "Activatie volgt pas nadat je betaling én incassomachtiging zijn bevestigd."}</p>
            </section>
            <section className="px-1 py-2">
              <h2 className="text-base font-bold">{active ? "Je kunt nu verder" : "Wat gebeurt er nu?"}</h2>
              <ol className="mt-4 space-y-3 text-sm leading-relaxed text-slate-600">
                <li><span className="font-semibold text-brand-heading">1. {active ? "Betaling gecontroleerd." : "Betaling controleren."}</span> We gebruiken de bevestiging van Moneybird.</li>
                <li><span className="font-semibold text-brand-heading">2. {active ? "Jouw woning geactiveerd." : "Jouw woning activeren."}</span> Alleen de woning die bij dit abonnement hoort.</li>
                <li><span className="font-semibold text-brand-heading">3. Open je WoningPaspoort.</span> Je bestaande woninggegevens blijven bewaard.</li>
              </ol>
            </section>
          </aside>
        </div>
        <p className="mt-8 text-sm leading-relaxed text-slate-600">Kom je er niet uit? Mail naar <a href="mailto:info@comfortabel.org" className="font-semibold text-brand-heading underline underline-offset-4">info@comfortabel.org</a>. Deel nooit je bankgegevens of persoonlijke betaallink.</p>
      </main>
      <footer className="brand-panel border-t border-brand-heading/10 bg-brand-blue px-5 py-6 pb-24 sm:pb-6 text-center text-xs leading-relaxed text-white">{CURRENT_LEGAL_FOOTER}</footer>
    </div>
  );
}
