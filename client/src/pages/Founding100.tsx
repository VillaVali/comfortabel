import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  HeartHandshake,
  Home,
  Loader2,
  MessageCircle,
  ShieldCheck,
  Sparkles,
  Wrench,
} from "lucide-react";
import {
  captureFounding100Attribution,
  getFounding100Attribution,
} from "@/lib/attribution";
import { trackEvent } from "@/lib/analytics";
import { setPageMetadata } from "@/lib/pageMetadata";
import { CURRENT_LEGAL_FOOTER } from "../../../shared/legalConfig";

type FormState = {
  name: string;
  email: string;
  phone: string;
  postalCode: string;
  message: string;
  privacyAccepted: boolean;
  contactConsent: boolean;
  marketingOptIn: boolean;
  company: string;
};

const initialForm: FormState = {
  name: "",
  email: "",
  phone: "",
  postalCode: "",
  message: "",
  privacyAccepted: false,
  contactConsent: false,
  marketingOptIn: false,
  company: "",
};

const benefits = [
  {
    icon: Home,
    title: "Persoonlijke start",
    description:
      "We helpen je persoonlijk om je Woningpaspoort te activeren en goed in te vullen.",
  },
  {
    icon: Sparkles,
    title: "MijnComfortabel + MATI",
    description:
      "Je ontvangt persoonlijke opvolging. Toegang tot MijnComfortabel en MATI volgt alleen na een aparte bevestiging.",
  },
  {
    icon: MessageCircle,
    title: "Jouw ervaring telt",
    description:
      "Je feedback helpt bepalen wat duidelijker, slimmer en vooral comfortabeler kan.",
  },
];

const inputClassName =
  "mt-1.5 min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-base text-brand-blue placeholder:text-slate-400 focus:border-brand-blue focus:outline-none focus:ring-2 focus:ring-brand-blue/15 disabled:bg-slate-50 disabled:text-slate-500";
const checkboxClassName =
  "mt-0.5 h-5 w-5 shrink-0 rounded border-slate-300 accent-brand-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue";

export default function Founding100() {
  const isGeneralSignup = typeof window !== "undefined" && window.location.pathname === "/aanmelden";
  const [form, setForm] = useState<FormState>(initialForm);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const formStarted = useRef(false);

  useEffect(() => {
    captureFounding100Attribution();
    trackEvent("founding100_view");
    return setPageMetadata({
      title: isGeneralSignup ? "Aanmelden | MijnComfortabel" : "Founding 100-pilot | MijnComfortabel",
      description: isGeneralSignup
        ? "Meld je aan voor MijnComfortabel en krijg grip op je woning, onderhoud en vervolgstappen."
        : "Word één van maximaal 100 pilotdeelnemers en bouw mee aan MijnComfortabel en MATI.",
      canonicalUrl: isGeneralSignup ? "https://mijncomfortabel.nl/aanmelden" : "https://mijncomfortabel.nl/founding-100",
    });
  }, []);

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    if (!formStarted.current) {
      formStarted.current = true;
      trackEvent("founding100_form_start");
    }
    setForm(current => ({ ...current, [key]: value }));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");

    if (form.name.trim().length < 2) {
      setError("Vul je naam in.");
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setError("Vul een geldig e-mailadres in.");
      return;
    }

    if (!form.privacyAccepted) {
      setError(
        "Bevestig dat we je gegevens mogen gebruiken om je aanmelding te behandelen."
      );
      return;
    }

    if (!form.contactConsent) {
      setError(
        "Geef toestemming om per e-mail en, als je een telefoonnummer invult, telefonisch contact op te nemen."
      );
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/founding-100", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          attribution: getFounding100Attribution(),
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.error || "Aanmelden is niet gelukt.");
      }

      trackEvent("founding100_submit_success");
      try {
        sessionStorage.setItem("mc_founding100_submission_complete", "1");
        const firstName = form.name.trim().split(/\s+/)[0];
        if (firstName) sessionStorage.setItem("mc_signup_first_name", firstName);
      } catch {}
      const isLocalPreview = ["localhost", "127.0.0.1"].includes(
        window.location.hostname
      );
      window.location.assign(
          import.meta.env.PROD && !isLocalPreview
          ? `https://mijncomfortabel.nl/${isGeneralSignup ? "aanmelden" : "founding-100"}/bedankt`
          : `/${isGeneralSignup ? "aanmelden" : "founding-100"}/bedankt`
      );
    } catch (submitError) {
      trackEvent("founding100_submit_error");
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Aanmelden is niet gelukt. Probeer het opnieuw."
      );
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-brand-cream text-brand-text">
      <header className="border-b border-brand-blue/15 bg-brand-cream">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-5 sm:px-8">
          <a href="/" aria-label="Terug naar MijnComfortabel" className="rounded focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-deep">
            <img
              src="/manus-storage/comfortabel-logo_8c90d4c3.png"
              alt="Comfortabel — zorgeloos wonen"
              width={180}
              height={48}
              className="h-10 w-auto max-w-[180px] object-contain sm:h-12"
            />
          </a>
          <nav aria-label="Hoofdnavigatie" className="flex shrink-0 items-center gap-6">
            <a href="/diensten" className="hidden rounded text-sm text-brand-text hover:text-brand-heading focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-deep sm:inline-flex">
              Komende diensten
            </a>
            <a href="/login" className="rounded-full border border-brand-blue/20 px-4 py-2.5 text-sm font-semibold text-brand-text transition-colors hover:bg-brand-light/40 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-deep">
              Inloggen
            </a>
          </nav>
        </div>
      </header>

      <main>
        <section className="bg-brand-cream text-brand-text">
          <div className="mx-auto grid max-w-6xl gap-9 px-5 pb-14 pt-9 sm:px-8 sm:py-14 lg:grid-cols-[1fr_1.05fr] lg:items-start lg:gap-14 lg:py-16">
            <div className="lg:pt-4">
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-brand-light/40 bg-brand-light/10 px-3.5 py-1.5 text-sm font-semibold text-brand-heading">
                <HeartHandshake className="h-4 w-4" aria-hidden="true" />
                {isGeneralSignup ? "Gratis WoningPaspoort · persoonlijke start" : "Gratis pilot · maximaal 100 deelnemers"}
              </div>
              <h1 className="max-w-lg font-display text-[2.5rem] font-medium leading-[1.12] tracking-tight text-brand-heading sm:text-5xl lg:text-[3.25rem]">
                {isGeneralSignup ? "Krijg grip op je woning." : "Word één van de"}{" "}
                {isGeneralSignup
                  ? <span className="mt-2 block text-brand-heading">Rust in je hoofd.</span>
                  : <span className="text-brand-heading">Founding 100</span>}
              </h1>
              <p className="mt-5 max-w-lg text-base leading-relaxed text-brand-text sm:text-lg">
                {isGeneralSignup
                  ? "Dien je aanvraag in. Na persoonlijke beoordeling nemen we contact met je op over de volgende stap en een eventuele uitnodiging voor MijnComfortabel."
                  : "Bouw mee aan MijnComfortabel en MATI. Je ontvangt persoonlijke opvolging; toegang volgt alleen na een aparte bevestiging."}
              </p>

              {isGeneralSignup && (
                <div className="mt-8 hidden lg:block">
                  <h2 className="text-lg font-semibold text-brand-heading">In drie stappen aan de slag</h2>
                  <ol className="mt-5 space-y-5">
                    {[
                      { title: "Vertel ons wie je bent", description: "Vul het aanvraagformulier in met je contactgegevens." },
                      { title: "We kijken persoonlijk met je mee", description: "We beoordelen je aanvraag en nemen contact met je op." },
                      { title: "Activeer na je uitnodiging", description: "Na goedkeuring ontvang je een uitnodiging voor je account en WoningPaspoort." },
                    ].map((step, index) => (
                      <li key={step.title} className="flex items-start gap-3.5">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-brand-light/50 text-sm font-bold text-brand-heading">{index + 1}</span>
                        <div>
                          <p className="font-semibold text-brand-text">{step.title}</p>
                          <p className="mt-1 text-sm leading-relaxed text-brand-text">{step.description}</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                  <div className="mt-8 rounded-[20px] border border-brand-blue/20 bg-brand-light/20 p-5">
                    <div className="flex items-center gap-2.5 text-sm font-semibold text-brand-text">
                      <Home className="h-5 w-5 text-brand-heading" aria-hidden="true" />
                      De basis van jouw WoningPaspoort
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-brand-text">Adres, bouwjaar, woningtype en oppervlakte: de basisgegevens van je woning op één plek.</p>
                  </div>
                </div>
              )}

              {!isGeneralSignup && (
                <div className="mt-8 rounded-[20px] border border-brand-light/40 bg-brand-light/20 p-5">
                  <p className="text-sm font-bold text-brand-heading">Voorbereide Founders Club-propositie</p>
                  <div className="mt-3 grid gap-2 text-sm text-brand-text sm:grid-cols-3">
                    <span>Basis: €588 per jaar</span>
                    <span>Plus: €1.068 per jaar</span>
                    <span>Premium: €1.548 per jaar</span>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-brand-text">
                    Jaarbetaling vooraf en een gratis fysieke nulmeting ter waarde van €99 zijn onderdeel van het voorgestelde aanbod. Dit is uitsluitend een aanvraag en voorbereiding; er is geen bindend aanbod, vooruitbetaling of automatische activatie beschikbaar.
                  </p>
                </div>
              )}
            </div>

            <form
              onSubmit={handleSubmit}
              aria-labelledby="signup-form-title"
              aria-describedby={error ? "signup-form-note signup-error" : "signup-form-note"}
              aria-busy={submitting}
              className="space-y-4 rounded-[20px] border-t-4 border-brand-blue bg-white p-5 text-brand-text shadow-lg shadow-black/10 sm:p-8"
            >
              <div className="border-b border-slate-200 pb-5">
                <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-brand-heading">{isGeneralSignup ? "Gratis aanvragen" : "Jouw aanmelding"}</p>
                <h2 id="signup-form-title" className="text-2xl font-bold text-brand-heading">
                  {isGeneralSignup ? "Begin met jouw woning" : "Meld je nu aan"}
                </h2>
                <p id="signup-form-note" className="mt-2 text-sm leading-relaxed text-slate-600">
                  {isGeneralSignup
                    ? "Dit formulier is een aanvraag, geen directe registratie. We beoordelen je aanvraag persoonlijk. Na goedkeuring ontvang je een afzonderlijke uitnodiging om je account aan te maken en je WoningPaspoort te openen."
                    : "Vul je gegevens in. We nemen persoonlijk contact met je op over je aanmelding."}
                </p>
              </div>

              <div>
                <label htmlFor="signup-name" className="block text-sm font-semibold text-brand-blue">Naam *</label>
                <input
                  id="signup-name"
                  name="name"
                  autoComplete="name"
                  aria-required="true"
                  type="text"
                  value={form.name}
                  onChange={e => update("name", e.target.value)}
                  className={inputClassName}
                  placeholder="Je volledige naam"
                  disabled={submitting}
                />
              </div>

              <div>
                <label htmlFor="signup-email" className="block text-sm font-semibold text-brand-blue">E-mail *</label>
                <input
                  id="signup-email"
                  name="email"
                  autoComplete="email"
                  aria-required="true"
                  type="email"
                  value={form.email}
                  onChange={e => update("email", e.target.value)}
                  className={inputClassName}
                  placeholder="jij@voorbeeld.nl"
                  disabled={submitting}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 min-[380px]:grid-cols-2">
                <div className="min-w-0">
                  <label htmlFor="signup-phone" className="block text-sm font-semibold text-brand-blue">Telefoon</label>
                  <input
                    id="signup-phone"
                    name="phone"
                    autoComplete="tel"
                    type="tel"
                    value={form.phone}
                    onChange={e => update("phone", e.target.value)}
                    className={inputClassName}
                    placeholder="06 12345678"
                    disabled={submitting}
                  />
                </div>
                <div className="min-w-0">
                  <label htmlFor="signup-postal-code" className="block text-sm font-semibold text-brand-blue">Postcode</label>
                  <input
                    id="signup-postal-code"
                    name="postalCode"
                    autoComplete="postal-code"
                    type="text"
                    value={form.postalCode}
                    onChange={e => update("postalCode", e.target.value)}
                    className={inputClassName}
                    placeholder="1234 AB"
                    disabled={submitting}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="signup-message" className="block text-sm font-semibold text-brand-blue">Bericht</label>
                <textarea
                  id="signup-message"
                  name="message"
                  value={form.message}
                  onChange={e => update("message", e.target.value)}
                  className={inputClassName}
                  placeholder="Vertel ons waarom je geïnteresseerd bent..."
                  rows={3}
                  disabled={submitting}
                />
              </div>

              <div className="space-y-3 rounded-[20px] border border-slate-200 bg-slate-50 p-4">
                <label className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    aria-required="true"
                    checked={form.privacyAccepted}
                    onChange={e => update("privacyAccepted", e.target.checked)}
                    className={checkboxClassName}
                    disabled={submitting}
                  />
                  <span className="text-sm leading-snug text-slate-600">
                    Ik ga akkoord met het gebruik van mijn gegevens voor deze aanmelding. Bekijk de{" "}
                    <a href="/privacy" className="font-semibold text-brand-blue underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2">privacyverklaring</a>{" "}
                    en de{" "}
                    <a href="/algemene-voorwaarden" className="font-semibold text-brand-blue underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2">algemene voorwaarden</a>. *
                  </span>
                </label>

                <label className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    aria-required="true"
                    checked={form.contactConsent}
                    onChange={e => update("contactConsent", e.target.checked)}
                    className={checkboxClassName}
                    disabled={submitting}
                  />
                  <span className="text-sm leading-snug text-slate-600">Ik geef toestemming voor contact per e-mail en telefoon *</span>
                </label>

                <label className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={form.marketingOptIn}
                    onChange={e => update("marketingOptIn", e.target.checked)}
                    className={checkboxClassName}
                    disabled={submitting}
                  />
                  <span className="text-sm leading-snug text-slate-600">Ik wil graag updates ontvangen over MijnComfortabel</span>
                </label>
              </div>

              {error && (
                <div id="signup-error" role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-brand-blue px-5 py-3 text-base font-bold text-white transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-blue disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Aanmelden...
                  </>
                ) : (
                  <>
                    {isGeneralSignup ? "Aanvraag versturen" : "Aanmelden voor opvolging"}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </>
                )}
              </button>
              <p className="text-xs text-slate-500">* Verplichte velden</p>
            </form>
          </div>
        </section>

        <section className="bg-brand-cream py-12 text-brand-blue sm:py-16">
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <p className="mb-3 text-center text-xs font-bold uppercase tracking-[0.16em] text-brand-heading">Persoonlijk. Overzichtelijk. Comfortabel.</p>
            <h2 className="mx-auto max-w-2xl text-center font-display text-3xl font-bold leading-tight sm:text-4xl">
              {isGeneralSignup ? "Wat je na je aanmelding kunt verwachten" : "Wat krijg je als Founding Member?"}
            </h2>
            <div className="mt-8 grid gap-5 sm:grid-cols-3">
              {benefits.map(benefit => {
                const Icon = benefit.icon;
                return (
                  <div key={benefit.title} className="rounded-[20px] border border-slate-200 bg-white p-6">
                    <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-lg bg-brand-light/15">
                      <Icon className="h-5 w-5 text-brand-heading" aria-hidden="true" />
                    </div>
                    <h3 className="mb-2 text-lg font-semibold text-brand-heading">{benefit.title}</h3>
                    <p className="text-sm leading-relaxed text-slate-600">{benefit.description}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section className="brand-panel brand-panel bg-brand-blue py-10 text-white sm:py-12">
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <h2 className="font-display text-2xl font-bold sm:text-3xl">Waarom deelnemen?</h2>
            <div className="mt-7 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { icon: ShieldCheck, title: "Veilig & Vertrouwd", desc: "Je gegevens zijn beveiligd en privé." },
                { icon: Sparkles, title: "Innovatief", desc: "Wees er bij van het begin van iets nieuws." },
                { icon: Wrench, title: "Praktisch", desc: "Echt hulp bij het beheren van je woning." },
                { icon: Check, title: "Jouw Stem", desc: "Jouw feedback bepaalt de toekomst." },
              ].map(item => {
                const Icon = item.icon;
                return (
                  <div key={item.title} className="flex items-start gap-3">
                    <Icon className="mt-0.5 h-5 w-5 shrink-0 text-white" aria-hidden="true" />
                    <div>
                      <h3 className="font-semibold">{item.title}</h3>
                      <p className="mt-1 text-sm leading-relaxed text-white">{item.desc}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <footer className="brand-panel border-t border-brand-blue/20 bg-brand-deep px-5 pb-24 pt-7 text-center text-sm text-white sm:pb-8">
        <p>{CURRENT_LEGAL_FOOTER}</p>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
          <a href="/privacy" className="underline underline-offset-4 hover:text-brand-heading focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-deep">Privacyverklaring</a>
          <a href="/algemene-voorwaarden" className="underline underline-offset-4 hover:text-brand-heading focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-deep">Algemene voorwaarden</a>
        </div>
      </footer>
    </div>
  );
}
