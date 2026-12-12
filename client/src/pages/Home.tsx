import { SUBSCRIPTION_DISPLAY_COLORS as SUBSCRIPTION_COLORS } from "@/lib/brand";
import { useEffect } from "react";
import { useAuth } from "../hooks/useAuth";
import {
  Building2, Shield, ClipboardCheck, BarChart3, ArrowRight, Star,
  Check, FileText, Wrench, Zap,
} from "lucide-react";
import {
  SUBSCRIPTION_TIERS, SUBSCRIPTION_LABELS, SUBSCRIPTION_PRICES,
  SUBSCRIPTION_DESCRIPTIONS, type SubscriptionTier,
} from "@shared/const";
import { CURRENT_LEGAL_FOOTER } from "../../../shared/legalConfig";

const TIER_HIGHLIGHTS: Record<SubscriptionTier, string[]> = {
  free: ["Woningpaspoort™ basisgegevens", "Adres & bouwjaar", "Woningtype & oppervlakte"],
  digital: ["Alles van Free", "Digitaal met MATI", "Digitale documentenmap", "Slimme herinneringen"],
  basis: ["Alles van Digital", "1 bezoek per jaar", "Jaarlijks onderhoudsrapport", "Digitaal met MATI inbegrepen"],
  plus: ["Alles van Basis", "2 bezoeken per jaar", "Meerjarenplanning (MJOP)", "Digitaal met MATI inbegrepen"],
  premium: ["Alles van Plus", "4 bezoeken per jaar", "Vast technisch aanspreekpunt", "Digitaal met MATI inbegrepen"],
};

const TIER_ICONS: Record<SubscriptionTier, React.ReactNode> = {
  free: <Building2 className="w-5 h-5" />,
  digital: <FileText className="w-5 h-5" />,
  basis: <ClipboardCheck className="w-5 h-5" />,
  plus: <Wrench className="w-5 h-5" />,
  premium: <Star className="w-5 h-5" />,
};

export default function Home() {
  const { loading, isAuthenticated, isStaff } = useAuth();

  useEffect(() => {
    if (!loading && isAuthenticated) {
      if (isStaff) {
        window.location.href = "/admin";
      } else {
        window.location.href = "/mijn";
      }
    }
  }, [loading, isAuthenticated, isStaff]);

  if (loading) {
    return (
      <div className="min-h-screen bg-brand-cream flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-brand-light border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-brand-cream text-brand-text">
      {/* Header */}
      <header className="px-6 py-5 flex items-center justify-between max-w-6xl mx-auto">
        <div className="flex items-center">
          <img
            src="/manus-storage/comfortabel-logo_8c90d4c3.png"
            alt="Comfortabel — zorgeloos wonen"
            className="h-10 w-auto object-contain"
          />
        </div>
        <nav className="flex items-center gap-4">
          <a
            href="/abonnementen"
            className="text-brand-text hover:text-brand-heading text-sm transition-colors hidden sm:block"
          >
            Abonnementen
          </a>
          <a
            href="/diensten"
            className="text-brand-text hover:text-brand-heading text-sm transition-colors hidden sm:block"
          >
            Komende diensten
          </a>
          <a
            href="/login"
            className="brand-panel flex items-center gap-2 bg-brand-blue text-white px-4 py-2 rounded-full font-semibold text-sm hover:bg-brand-hover transition-colors"
          >
            Inloggen
            <ArrowRight className="w-4 h-4" />
          </a>
        </nav>
      </header>

      {/* Hero */}
      <section className="max-w-6xl mx-auto px-6 pt-16 pb-20 text-center">
        <div className="inline-flex items-center gap-2 bg-brand-light/20 rounded-full px-4 py-1.5 text-sm text-brand-text mb-6">
          <Star className="w-3.5 h-3.5 text-brand-heading" />
          Uw persoonlijk woningportaal
        </div>
        <h1 className="text-4xl md:text-5xl font-medium text-brand-heading leading-tight mb-6">
          Grip op uw woning.
          <br />
          <span className="text-brand-heading">Rust in uw hoofd.</span>
        </h1>
        <p className="text-lg text-brand-text max-w-2xl mx-auto mb-10">
          Begin met de basisgegevens van uw woning in het gratis Comfortabel
          Woningpaspoort™: adres, bouwjaar, woningtype en oppervlakte.
          Scores, documenten, onderhoud en MATI zijn niet inbegrepen bij Free.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <a
            href="/aanmelden"
            className="brand-panel inline-flex items-center gap-2 bg-brand-blue text-white px-8 py-3.5 rounded-full font-bold text-base hover:bg-brand-hover transition-all hover:scale-105 active:scale-95"
          >
            Activeer je WoningPaspoort gratis
            <ArrowRight className="w-5 h-5" />
          </a>
          <a
            href="/login"
            className="inline-flex items-center gap-2 bg-brand-light/20 text-brand-text px-8 py-3.5 rounded-full font-semibold text-base hover:bg-brand-light/40 transition-all border border-brand-blue/20"
          >
            Ik heb al een account
          </a>
          <a
            href="/abonnementen"
            className="inline-flex items-center gap-2 bg-brand-light/20 text-brand-text px-8 py-3.5 rounded-full font-semibold text-base hover:bg-brand-light/40 transition-all border border-brand-blue/20"
          >
            Bekijk abonnementen
          </a>
        </div>
        <p className="mt-4 text-sm text-brand-text">
          Je dient eerst een aanvraag in. Na persoonlijke beoordeling ontvang je,
          alleen als je aanvraag wordt goedgekeurd, een uitnodiging.
          Met die uitnodiging activeer je je account en krijg je toegang tot de basisgegevens
          van je WoningPaspoort. Een aanvraag geeft dus nog geen directe accounttoegang.
        </p>
      </section>

      {/* Features */}
      <section className="max-w-6xl mx-auto px-6 pb-20">
        <h2 className="text-2xl md:text-3xl font-bold text-center text-brand-heading mb-10">
          Alles over uw woning op één plek
        </h2>
        <div className="grid md:grid-cols-3 gap-6">
          {[
            {
              icon: ClipboardCheck,
              title: "Woningpaspoort™",
              desc: "Free bevat alleen de basisgegevens: adres, bouwjaar, woningtype en oppervlakte. Toegang volgt na goedkeuring van uw aanvraag en activatie via een uitnodiging.",
            },
            {
              icon: BarChart3,
              title: "Woning Score™",
              desc: "Toekomstig aanbod — nog niet beschikbaar en niet inbegrepen bij Free: inzicht op basis van een professionele 0-meting door Comfortabel.",
            },
            {
              icon: Shield,
              title: "Onderhoudsbeheer",
              desc: "Toekomstig aanbod — nog niet beschikbaar en niet inbegrepen bij Free: open punten, geplande werkzaamheden en historisch onderhoud op één plek.",
            },
          ].map((f) => (
            <div key={f.title} className="bg-white border border-brand-blue/15 border-l-4 border-l-brand-blue rounded-[20px] p-6">
              <div className="w-10 h-10 bg-brand-light/20 rounded-xl flex items-center justify-center mb-4">
                <f.icon className="w-5 h-5 text-brand-heading" />
              </div>
              <h3 className="font-semibold text-brand-heading mb-2">{f.title}</h3>
              <p className="text-sm text-brand-text leading-relaxed">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Pricing Section */}
      <section className="max-w-6xl mx-auto px-6 pb-24">
        <div className="text-center mb-12">
          <div className="inline-flex items-center gap-2 bg-brand-light/20 rounded-full px-4 py-1.5 text-sm text-brand-text mb-4">
            <Zap className="w-3.5 h-3.5 text-brand-heading" />
            Kies uw pakket
          </div>
          <h2 className="text-2xl md:text-3xl font-bold text-brand-heading mb-3">
            Van gratis tot volledig ontzorgd
          </h2>
          <p className="text-brand-text max-w-xl mx-auto">
            Vraag gratis toegang tot de basisgegevens aan of bekijk Digitaal Premium.
            Basis, Plus en Premium worden later toegevoegd.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {SUBSCRIPTION_TIERS.map((tier) => {
            const isFree = tier === "free";
            const isDigital = tier === "digital";
            const isPlus = tier === "plus";
            const color = SUBSCRIPTION_COLORS[tier];
            const highlights = TIER_HIGHLIGHTS[tier];
            const price = SUBSCRIPTION_PRICES[tier];
            return (
              <div
                key={tier}
                className={`relative rounded-[20px] p-5 flex flex-col border transition-all ${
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
                      Uitgelicht
                    </span>
                  </div>
                )}
                <div className="mb-4">
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center mb-3"
                    style={{ backgroundColor: `color-mix(in srgb, ${color} 15%, transparent)`, color }}
                  >
                    {TIER_ICONS[tier]}
                  </div>
                  <h3 className="font-bold text-brand-heading text-base">{SUBSCRIPTION_LABELS[tier]}</h3>
                  <p className="text-xs text-brand-text mt-0.5 leading-snug">
                    {isFree ? "Alleen basisgegevens: adres, bouwjaar, woningtype en oppervlakte" : SUBSCRIPTION_DESCRIPTIONS[tier]}
                  </p>
                  {!isFree && !isDigital && <p className="mt-2 text-xs text-brand-heading">Binnenkort beschikbaar</p>}
                </div>
                <div className="mb-4">
                  {price === 0 ? (
                    <span className="text-2xl font-bold text-brand-heading">Gratis</span>
                  ) : (
                    <div className="flex items-baseline gap-1">
                      <span className="text-2xl font-bold text-brand-heading">&euro;{Number.isInteger(price) ? price : price.toFixed(2).replace(".", ",")}</span>
                      <span className="text-brand-text text-xs">/mnd</span>
                    </div>
                  )}
                </div>
                <ul className="space-y-1.5 flex-1 mb-5">
                  {highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2 text-xs text-brand-text">
                      <Check className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" style={{ color }} />
                      {item}
                    </li>
                  ))}
                </ul>
                {isFree ? (
                  <a
                    href="/aanmelden"
                    className="w-full text-center py-2.5 rounded-full text-sm font-semibold transition-all bg-brand-light/20 text-brand-text hover:bg-brand-light/40 border border-brand-blue/20"
                  >
                    Activeer je WoningPaspoort gratis
                  </a>
                ) : isDigital ? (
                  <a
                    href="/abonnementen"
                    className="brand-panel w-full text-center py-2.5 rounded-full text-sm font-semibold bg-brand-blue text-white hover:bg-brand-hover transition-colors"
                  >
                    Bekijk Digitaal Premium
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="w-full text-center py-2.5 rounded-full text-sm font-semibold bg-brand-light/20 text-brand-text border border-brand-blue/20 disabled:cursor-not-allowed disabled:opacity-80"
                  >
                    Binnenkort beschikbaar
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div className="text-center mt-8">
          <a
            href="/abonnementen"
            className="inline-flex items-center gap-2 text-brand-text hover:text-brand-heading text-sm transition-colors"
          >
            Volledige vergelijking bekijken
            <ArrowRight className="w-4 h-4" />
          </a>
        </div>
      </section>

      {/* Footer */}
      <footer className="brand-panel border-t border-brand-blue/20 bg-brand-blue py-8 pb-24 sm:pb-8 text-center text-white text-sm">
        <p>{CURRENT_LEGAL_FOOTER}</p>
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 px-4 mt-2">
          <a href="/privacy" className="hover:text-white transition underline">Privacyverklaring</a>
          <span>·</span>
          <a href="/algemene-voorwaarden" className="hover:text-white transition underline">Algemene Voorwaarden</a>
          <span>·</span>
          <a href="/abonnementen" className="hover:text-white transition underline">Abonnementen</a>
        </div>
      </footer>
    </div>
  );
}
