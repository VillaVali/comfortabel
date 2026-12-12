import { SUBSCRIPTION_DISPLAY_COLORS as SUBSCRIPTION_COLORS } from "@/lib/brand";
import {
  Building2, ArrowRight, Check, X, Star, FileText, Wrench, ClipboardCheck,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "../hooks/useAuth";
import { trpc } from "../lib/trpc";
import {
  SUBSCRIPTION_TIERS, SUBSCRIPTION_LABELS, SUBSCRIPTION_PRICES,
  SUBSCRIPTION_DESCRIPTIONS, PLAN_FEATURES,
  FEATURE_LABELS, FEATURE_ORDER, type SubscriptionTier,
} from "@shared/const";
import { MONTHLY_CREDIT_ALLOWANCE_BY_TIER } from "../../../shared/credits";
import { CURRENT_LEGAL_FOOTER } from "../../../shared/legalConfig";
import { STANDARD_SERVICE_AREA_TEXT } from "../../../shared/serviceArea";
import { CHECKOUT_PROPERTY_KEY, CHECKOUT_RETURN_KEY, checkoutThanksUrl, makeCheckoutReturnMarker, readCheckoutReturnMarker } from "../lib/moneybirdReturn";

const TIER_ICONS: Record<SubscriptionTier, React.ReactNode> = {
  free: <Building2 className="w-5 h-5" />,
  digital: <FileText className="w-5 h-5" />,
  basis: <ClipboardCheck className="w-5 h-5" />,
  plus: <Wrench className="w-5 h-5" />,
  premium: <Star className="w-5 h-5" />,
};

export default function Pricing() {
  const { user, isAuthenticated, logout } = useAuth();
  const { data: moneybirdPilotAvailable = false, isLoading: pilotLoading, error: pilotError } = trpc.subscriptions.moneybirdPilotAvailable.useQuery(undefined, { enabled: isAuthenticated });
  const moneybirdCheckoutOpen = isAuthenticated && !pilotLoading && !pilotError && moneybirdPilotAvailable;
  const { data: properties = [], isLoading: propertiesLoading, error: propertiesError } = trpc.properties.myProperties.useQuery(undefined, { enabled: moneybirdCheckoutOpen });
  const [selectedPropertyId, setSelectedPropertyId] = useState<number | null>(() => {
    try { return Number(sessionStorage.getItem(CHECKOUT_PROPERTY_KEY)) || null; } catch { return null; }
  });
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [checkoutPreparing, setCheckoutPreparing] = useState(false);
  const checkoutStarting = useRef(false);
  const returnNavigating = useRef(false);
  const outboundNavigation = useRef(false);
  const checkout = trpc.subscriptions.createMoneybirdCheckoutRequest.useMutation();
  const utils = trpc.useUtils();
  const verification = trpc.subscriptions.verifyMoneybirdNativeCheckout.useMutation({
    onSuccess: (result) => {
      if (result.status === "active") {
        void utils.properties.myProperties.invalidate();
        void utils.subscriptions.listMine.invalidate();
      }
    },
  });
  const { mutate: verifyPayment } = verification;
  // A remembered ID is only a preference; checkout always uses a property from this user's API result.
  // Zero preserves an explicitly selected empty placeholder instead of silently choosing another home.
  const selectedProperty = properties.find((property) => property.id === selectedPropertyId)
    ?? (selectedPropertyId === 0 ? undefined : properties[0]);
  const verifiedActive = verification.data?.propertyId === selectedProperty?.id && verification.data?.status === "active";
  const checkoutBusy = checkoutPreparing || checkout.isPending;
  const checkoutDisabled = (isAuthenticated && !moneybirdCheckoutOpen) || checkoutBusy || propertiesLoading || Boolean(propertiesError) || verifiedActive;
  const feedbackError = checkoutError
    ?? (isAuthenticated && pilotError ? "De beschikbaarheid van de betaalpilot kon niet worden geladen. Vernieuw de pagina en probeer het opnieuw." : null)
    ?? (moneybirdCheckoutOpen && propertiesError ? "Uw woningen konden niet worden geladen. Vernieuw de pagina en probeer het opnieuw." : null);
  const feedbackStatus = isAuthenticated && pilotLoading ? "Betaalpilot laden…"
    : moneybirdCheckoutOpen && propertiesLoading ? "Woningen laden…"
    : isAuthenticated && !pilotError && !moneybirdCheckoutOpen ? "De persoonlijke betaalpilot is momenteel niet beschikbaar. Uw gratis account blijft actief."
    : null;
  const checkoutFeedback = <>
    {feedbackError && <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{feedbackError}</p>}
    {feedbackStatus && <p role="status" className="mt-2 text-center text-xs leading-relaxed text-brand-heading">{feedbackStatus}</p>}
  </>;

  const resumeCheckout = () => {
    if (!moneybirdCheckoutOpen || propertiesLoading || propertiesError || !user || returnNavigating.current) return false;
    try {
      const propertyId = readCheckoutReturnMarker(sessionStorage.getItem(CHECKOUT_RETURN_KEY), user.id);
      if (!propertyId || !properties.some(property => property.id === propertyId)) return false;
      returnNavigating.current = true;
      sessionStorage.removeItem(CHECKOUT_RETURN_KEY);
      window.location.replace(checkoutThanksUrl(propertyId));
      return true;
    } catch { return false; }
  };

  useEffect(() => {
    if (!moneybirdCheckoutOpen || propertiesLoading || propertiesError || !selectedProperty) return;
    if (!outboundNavigation.current && resumeCheckout()) return;
    const check = () => verifyPayment({ propertyId: selectedProperty.id });
    check();
    // A browser return/focus is only a trigger to re-read provider evidence.
    // It is never accepted as payment proof and is not a background scheduler.
    window.addEventListener("focus", check);
    return () => window.removeEventListener("focus", check);
  }, [moneybirdCheckoutOpen, propertiesLoading, propertiesError, selectedProperty?.id, verifyPayment]);

  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted && !checkout.isPending) {
        outboundNavigation.current = false;
        if (resumeCheckout()) return;
        checkoutStarting.current = false;
        setCheckoutPreparing(false);
      }
    };
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, [checkout.isPending, moneybirdCheckoutOpen, propertiesLoading, propertiesError, properties, user?.id]);

  const startDigitalCheckout = async () => {
    if (!isAuthenticated) { window.location.href = "/login"; return; }
    if (!moneybirdCheckoutOpen || checkoutStarting.current || checkout.isPending || verifiedActive) return;
    setCheckoutError(null);
    if (propertiesLoading || propertiesError) return;
    if (!selectedProperty) { setCheckoutError("Kies een actief gekoppelde woning voordat u Digitaal Premium start."); return; }
    checkoutStarting.current = true;
    setCheckoutPreparing(true);
    try {
      try { sessionStorage.setItem(CHECKOUT_PROPERTY_KEY, String(selectedProperty.id)); } catch { /* Storage is optional. */ }
      const result = await checkout.mutateAsync({ propertyId: selectedProperty.id });
      outboundNavigation.current = true;
      try { if (user) sessionStorage.setItem(CHECKOUT_RETURN_KEY, makeCheckoutReturnMarker(user.id, selectedProperty.id)); } catch { /* Storage is optional. */ }
      window.location.assign(result.checkoutUrl);
    } catch (error) {
      outboundNavigation.current = false;
      try { sessionStorage.removeItem(CHECKOUT_RETURN_KEY); } catch { /* Storage is optional. */ }
      setCheckoutError(error instanceof Error ? error.message : "De betaalbinding kon niet worden opgeslagen. Probeer het opnieuw.");
      checkoutStarting.current = false;
      setCheckoutPreparing(false);
    }
  };

  return (
    <div className="min-h-screen bg-brand-cream text-brand-text">
      {/* Header */}
      <header className="px-5 py-5 flex flex-wrap gap-3 items-center justify-between max-w-6xl mx-auto sm:px-6">
        <a href="/" className="flex items-center gap-2">
          <img src="/manus-storage/comfortabel-logo_8c90d4c3.png" alt="Comfortabel — zorgeloos wonen" className="h-10 w-auto max-w-[150px] object-contain sm:h-12 sm:max-w-[180px]" />
        </a>
        {isAuthenticated && user ? (
          <div className="flex items-center gap-2">
            <a
              href="/mijn"
              className="flex max-w-[190px] items-center gap-2 break-words rounded-full border border-brand-blue/20 bg-brand-light/20 px-4 py-2 text-sm font-semibold text-brand-heading transition-colors hover:bg-brand-light/40"
            >
              {user.name || user.email}
              <ArrowRight className="w-4 h-4" />
            </a>
            <button
              type="button"
              onClick={() => void logout()}
              className="rounded-full border border-brand-blue/20 px-3 py-2 text-sm font-semibold text-brand-heading transition-colors hover:bg-brand-light/40 hover:text-brand-text"
            >
              Uitloggen
            </button>
          </div>
        ) : (
          <a
            href="/login?next=%2Fabonnementen"
            className="brand-panel flex items-center gap-2 bg-brand-blue text-white px-4 py-2 rounded-full font-semibold text-sm hover:bg-brand-hover transition-colors"
          >
            Inloggen
            <ArrowRight className="w-4 h-4" />
          </a>
        )}
      </header>

      {/* Hero */}
      <section className="max-w-6xl mx-auto px-6 pt-12 pb-16 text-center">
        <h1 className="text-3xl md:text-4xl font-bold mb-4">
          Kies het pakket dat bij u past
        </h1>
        <p className="text-brand-text max-w-xl mx-auto">
          Start met het gratis WoningPaspoort of kies Digitaal Premium voor digitaal
          woninginzicht, slimme herinneringen en MATI. Alle genoemde consumentenprijzen
          zijn inclusief btw.
        </p>
        <p className="mt-4 text-sm text-brand-text max-w-2xl mx-auto">
          Je dient eerst een aanvraag in. Na persoonlijke beoordeling ontvang je,
          alleen als je aanvraag wordt goedgekeurd, een uitnodiging.
          Met die uitnodiging activeer je je account en krijg je toegang tot de basisgegevens
          van je WoningPaspoort. Een aanvraag geeft nog geen directe accounttoegang.
        </p>
        <div className="mx-auto mt-8 max-w-2xl rounded-[20px] border border-brand-light/35 bg-brand-light/10 p-5 text-left">
          <p className="font-semibold text-brand-heading">Digitaal Premium met MATI — uw digitale huisconciërge</p>
          <p className="mt-1 text-sm font-semibold text-brand-heading">€9,95 per maand — voorlopig op persoonlijke uitnodiging</p>
          <p className="mt-1 text-sm leading-relaxed text-brand-text">
            U sluit een maandabonnement af voor één actieve woning. Bij Moneybird betaalt u de eerste termijn en geeft u toestemming voor automatische incasso. Moneybird verzorgt daarna de maandelijkse facturatie en incasso. Uw woning wordt pas geactiveerd na controle van de betaling en machtiging.
          </p>
          <p className="mt-2 text-sm text-brand-text">Een nulmeting kost €99 eenmalig en duurt circa 45 minuten.</p>
        </div>
        <p className="mx-auto mt-5 max-w-3xl text-left text-xs leading-relaxed text-brand-text">{STANDARD_SERVICE_AREA_TEXT}</p>
      </section>

      {/* Tier cards */}
      <section className="max-w-6xl mx-auto px-6 pb-16">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {SUBSCRIPTION_TIERS.map((tier) => {
            const isFree = tier === "free";
            const isDigital = tier === "digital";
            const isPlus = tier === "plus";
            const color = SUBSCRIPTION_COLORS[tier];
            const price = SUBSCRIPTION_PRICES[tier];

            return (
              <div
                key={tier}
                className={`relative rounded-[20px] p-5 flex flex-col border ${
                  isDigital
                    ? "bg-brand-light/30 border-brand-blue/35 ring-1 ring-brand-blue/20"
                    : isPlus
                    ? "bg-brand-light/20 border-brand-blue/20"
                    : "bg-brand-light/20 border-brand-blue/20"
                }`}
              >
                {isDigital && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                    <span className="brand-panel bg-brand-blue text-white text-xs font-bold px-3 py-1 rounded-full whitespace-nowrap">
                      Uitgelicht: MATI inbegrepen
                    </span>
                  </div>
                )}

                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center mb-3"
                  style={{ backgroundColor: `color-mix(in srgb, ${color} 15%, transparent)`, color }}
                >
                  {TIER_ICONS[tier]}
                </div>
                <h3 className="font-bold text-brand-heading text-lg mb-1">{SUBSCRIPTION_LABELS[tier]}</h3>
                <p className="text-xs text-brand-text mb-4 leading-snug">
                  {isFree ? "Alleen basisgegevens: adres, bouwjaar, woningtype en oppervlakte" : SUBSCRIPTION_DESCRIPTIONS[tier]}
                </p>
                {!isFree && !isDigital && <p className="mb-3 text-xs text-brand-heading">Binnenkort beschikbaar</p>}

                <div className="mb-5">
                  {price === 0 ? (
                    <span className="text-3xl font-bold text-brand-heading">Gratis</span>
                  ) : (
                    <div className="flex items-baseline gap-1">
                      <span className="text-3xl font-bold text-brand-heading">€{Number.isInteger(price) ? price : price.toFixed(2).replace(".", ",")}</span>
                      <span className="text-brand-text text-sm">/mnd</span>
                    </div>
                  )}
                  {price > 0 && (
                    <p className="text-xs text-brand-text mt-1">incl. btw, per woning</p>
                  )}
                  {!isFree && (
                    <p className="text-xs text-brand-heading mt-2">
                      {`Beoogd: ${MONTHLY_CREDIT_ALLOWANCE_BY_TIER[tier]} MATI-punten per maand`}
                    </p>
                  )}
                </div>

                {isFree ? (
                  <a href="/aanmelden" className="w-full text-center py-2.5 rounded-full text-sm font-semibold transition-all mt-auto bg-brand-light/20 text-brand-text hover:bg-brand-light/40 border border-brand-blue/20">
                    Activeer je WoningPaspoort gratis
                  </a>
                ) : isDigital ? (
                  <div className="mt-auto">
                    <button type="button" onClick={startDigitalCheckout} disabled={checkoutDisabled} aria-busy={checkoutBusy} className="w-full text-center py-2.5 rounded-full text-sm font-semibold transition-all bg-brand-blue text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-80">
                      {verifiedActive ? "Digitaal Premium actief" : checkoutBusy ? "Maandabonnement voorbereiden…" : isAuthenticated ? "Start maandabonnement — €9,95/mnd" : "Inloggen om te starten"}
                    </button>
                    {checkoutFeedback}
                  </div>
                ) : (
                  <button type="button" disabled className="w-full text-center py-2.5 rounded-full text-sm font-semibold mt-auto bg-brand-light/20 text-brand-text border border-brand-blue/20 disabled:cursor-not-allowed disabled:opacity-80">
                    Binnenkort beschikbaar
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {moneybirdCheckoutOpen && (
        <section className="max-w-2xl mx-auto px-6 pb-12" aria-labelledby="premium-checkout-title">
          <div className="rounded-[20px] border border-brand-light/30 bg-brand-light/20 p-5">
            <h2 id="premium-checkout-title" className="font-bold text-brand-heading">Veilig starten voor één woning</h2>
            <p className="mt-1 text-sm text-brand-text">Uw woning wordt eerst aan het maandabonnement gekoppeld. Pas daarna openen we de beveiligde Moneybird-betaalpagina.</p>
            <label className="mt-4 block text-sm font-semibold text-brand-heading" htmlFor="premium-property">Woning</label>
            <select id="premium-property" value={selectedProperty?.id ?? ""} onChange={(event) => { setSelectedPropertyId(Number(event.target.value)); setCheckoutError(null); }} disabled={propertiesLoading || Boolean(propertiesError) || properties.length === 0 || checkoutBusy} className="mt-2 w-full rounded-xl border border-brand-blue/20 bg-white px-3 py-3 text-sm text-brand-text disabled:opacity-60">
              <option value="">{propertiesLoading ? "Woningen laden…" : properties.length ? "Kies uw woning" : "Geen actieve woning beschikbaar"}</option>
              {properties.map((property) => <option key={property.id} value={property.id}>{property.street} {property.houseNumber}, {property.postalCode} {property.city}</option>)}
            </select>
            <p className="mt-4 text-sm text-brand-text">Heeft u bij Moneybird betaald? Keer terug naar Comfortabel, eventueel met de terugknop van uw browser. Op de bevestigingspagina controleren we uw betaling en machtiging. Betaal niet opnieuw zolang de controle loopt.</p>
            {selectedProperty && <a href={checkoutThanksUrl(selectedProperty.id)} className="mt-3 block text-sm font-semibold text-brand-heading underline underline-offset-4">Bekijk mijn betaalstatus en bevestiging</a>}
            <button type="button" onClick={() => { if (moneybirdCheckoutOpen && !propertiesLoading && !propertiesError && selectedProperty && !verification.isPending && !checkoutBusy) verifyPayment({ propertyId: selectedProperty.id }); }} disabled={propertiesLoading || Boolean(propertiesError) || !selectedProperty || verification.isPending || checkoutBusy} className="mt-3 rounded-full border border-brand-blue/20 px-4 py-2 text-sm font-semibold disabled:opacity-60">
              {verification.isPending ? "Betaling controleren…" : "Controleer betaling"}
            </button>
            {verification.error && <p role="alert" className="mt-3 text-sm text-red-800">{verification.error.message}</p>}
            {verification.data?.propertyId === selectedProperty?.id && verification.data?.status !== "not_started" && <p role="status" className="mt-3 text-sm text-brand-heading">{
              verification.data?.status === "active" ? "Betaling en machtiging bevestigd. Digitaal Premium is actief voor deze woning."
                : verification.data?.status === "pending_mandate" ? "Uw betaling is gevonden. We wachten nog op de bevestiging van uw incassomachtiging."
                : verification.data?.status === "pending_payment" ? "Uw abonnement is gevonden. De volledige betaling is nog niet bevestigd. Start geen tweede abonnement."
                : "Uw nieuwe abonnement is nog niet bevestigd door Moneybird. Heeft u zojuist betaald? Controleer over enkele ogenblikken opnieuw."
            }</p>}
          </div>
        </section>
      )}

      {/* Comparison table */}
      <section className="max-w-6xl mx-auto px-6 pb-24">
        <h2 className="text-xl font-bold text-brand-heading mb-6 text-center">Volledige vergelijking</h2>
        <p className="mb-5 text-center text-sm text-brand-text">
          Free bevat alleen basisgegevens. Digitaal Premium is beschikbaar voor de persoonlijke pilot; Basis, Plus
          en Premium worden later toegevoegd. Scores, documenten, onderhoud en MATI zijn niet inbegrepen bij Free.
        </p>

        <div className="overflow-x-auto rounded-[20px] border border-brand-blue/20">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-brand-blue/20">
                <th className="text-left p-4 text-brand-text font-medium w-48">Functie</th>
                {SUBSCRIPTION_TIERS.map((tier) => (
                  <th key={tier} className="p-4 text-center">
                    <div className="flex flex-col items-center gap-1">
                      <span
                        className="text-xs font-bold px-2 py-0.5 rounded-full"
                        style={{
                          backgroundColor: `color-mix(in srgb, ${SUBSCRIPTION_COLORS[tier]} 15%, transparent)`,
                          color: SUBSCRIPTION_COLORS[tier],
                        }}
                      >
                        {SUBSCRIPTION_LABELS[tier]}
                      </span>
                      <span className="text-brand-text text-xs">
                        {SUBSCRIPTION_PRICES[tier] === 0
                          ? "Gratis"
                          : `€${Number.isInteger(SUBSCRIPTION_PRICES[tier]) ? SUBSCRIPTION_PRICES[tier] : SUBSCRIPTION_PRICES[tier].toFixed(2).replace(".", ",")}/mnd`}
                      </span>
                      {tier !== "free" && tier !== "digital" && <span className="text-xs text-brand-heading">Binnenkort beschikbaar</span>}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {FEATURE_ORDER.map((feature, idx) => (
                <tr
                  key={feature}
                  className={`border-b border-brand-blue/20 ${
                    idx % 2 === 0 ? "bg-brand-light/20" : ""
                  }`}
                >
                  <td className="p-4 text-brand-text">{feature === "paspoortBeperkt" ? "Basisgegevens: adres, bouwjaar, woningtype en oppervlakte" : FEATURE_LABELS[feature]}</td>
                  {SUBSCRIPTION_TIERS.map((tier) => {
                    const hasFeature = tier === "free" ? feature === "paspoortBeperkt" : PLAN_FEATURES[tier][feature];
                    return (
                      <td key={tier} className="p-4 text-center">
                        {hasFeature ? (
                          <Check
                            aria-label={tier === "free" ? "Inbegrepen na activatie" : "Beoogd in toekomstig aanbod"}
                            className="w-4 h-4 mx-auto"
                            style={{ color: SUBSCRIPTION_COLORS[tier] }}
                          />
                        ) : (
                          <X aria-label="Niet inbegrepen" className="w-4 h-4 mx-auto text-brand-text" />
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-brand-blue/20">
                <td className="p-4" />
                {SUBSCRIPTION_TIERS.map((tier) => {
                  const isFree = tier === "free";
                  const isDigital = tier === "digital";
                  return (
                    <td key={tier} className="p-4 text-center">
                      {isFree ? (
                        <a href="/aanmelden" className="inline-block px-4 py-2 rounded-full text-xs font-semibold transition-all bg-brand-light/20 text-brand-text hover:bg-brand-light/40 border border-brand-blue/20">
                          Activeer je WoningPaspoort gratis
                        </a>
                      ) : isDigital ? (
                        <>
                          <button type="button" onClick={startDigitalCheckout} disabled={checkoutDisabled} aria-busy={checkoutBusy} className="inline-block px-4 py-2 rounded-full text-xs font-semibold transition-all bg-brand-blue text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-80">
                            {verifiedActive ? "Digitaal Premium actief" : checkoutBusy ? "Even geduld…" : isAuthenticated ? "Digitaal Premium starten" : "Inloggen om te starten"}
                          </button>
                          {checkoutFeedback}
                        </>
                      ) : (
                        <button type="button" disabled className="inline-block px-4 py-2 rounded-full text-xs font-semibold bg-brand-light/20 text-brand-text border border-brand-blue/20 disabled:cursor-not-allowed disabled:opacity-80">
                          Binnenkort beschikbaar
                        </button>
                      )}
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {/* FAQ / Info */}
      <section className="max-w-3xl mx-auto px-6 pb-24">
        <h2 className="text-xl font-bold text-brand-heading mb-6 text-center">Veelgestelde vragen</h2>
        <p className="mb-5 text-center text-sm text-brand-text">Digitaal Premium is beschikbaar voor de persoonlijke pilot. Basis, Plus en Premium worden later toegevoegd.</p>
        <div className="space-y-4">
          {[
            {
              q: "Kan ik op elk moment opzeggen?",
              a: "Ja, alle betaalde abonnementen zijn maandelijks opzegbaar. Bij opzegging behoudt u toegang tot het einde van de betaalde periode.",
            },
            {
              q: "Wat is inbegrepen bij het Free pakket?",
              a: "Het Free pakket geeft u na goedkeuring van uw aanvraag en activatie via een uitnodiging toegang tot de basisgegevens van uw Woningpaspoort™: adres, bouwjaar, woningtype en oppervlakte. Scores, documenten, onderhoud en MATI zijn niet inbegrepen.",
            },
            {
              q: "Hoe werkt de jaarlijkse inspectie bij Premium?",
              a: "Bij het Premium pakket stuurt Comfortabel jaarlijks een inspecteur langs voor een volledige 0-meting. De resultaten worden direct in uw portaal verwerkt.",
            },
            {
              q: "Kan ik upgraden of downgraden?",
              a: "Digitaal Premium kunt u binnen de persoonlijke pilot starten. Basis, Plus en Premium worden later toegevoegd.",
            },
          ].map((faq) => (
            <div key={faq.q} className="bg-brand-light/20 border border-brand-blue/20 rounded-[20px] p-5">
              <h3 className="font-semibold text-brand-heading mb-2">{faq.q}</h3>
              <p className="text-sm text-brand-text leading-relaxed">{faq.a}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer className="brand-panel border-t border-brand-blue/20 bg-brand-blue py-6 pb-24 sm:pb-6 text-center text-white text-sm">
        {CURRENT_LEGAL_FOOTER} | MijnComfortabel is een besloten portaal
      </footer>
    </div>
  );
}
