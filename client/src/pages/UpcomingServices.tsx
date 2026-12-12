import { ArrowRight, CalendarClock, CheckCircle2, ClipboardCheck, FileText, ShieldCheck, Sparkles, Wrench } from "lucide-react";

const SERVICES = [
  {
    icon: ClipboardCheck,
    title: "Woningpaspoort actualiseren",
    description: "Het gratis WoningPaspoort bevat alleen basisgegevens: adres, bouwjaar, woningtype en oppervlakte. Toegang volgt na goedkeuring van uw aanvraag en activatie via een uitnodiging.",
    status: "Beschikbaar via aanvraag",
    tone: "gold",
  },
  {
    icon: Wrench,
    title: "Preventieve onderhoudsplanning",
    description: "Van losse aandachtspunten naar een rustig overzicht van wat wanneer aandacht verdient.",
    status: "Komt binnenkort",
    tone: "blue",
  },
  {
    icon: ShieldCheck,
    title: "Inspecties en bewijsdossier",
    description: "Leg inspecties, bevindingen en onderbouwend bewijs gestructureerd vast in één dossier.",
    status: "In ontwikkeling",
    tone: "blue",
  },
  {
    icon: Sparkles,
    title: "Mati — uw digitale woonvriend",
    description: "Persoonlijke wooninformatie en onderhoudsadvies op basis van het WoningPaspoort en uw Eigen Huis Dossier.",
    status: "Gefaseerde introductie",
    tone: "purple",
  },
  {
    icon: FileText,
    title: "Onderhoudsrapport en dossieroverzicht",
    description: "Een helder overzicht van bekende feiten, open punten, bewijs en nog ontbrekende informatie.",
    status: "Komt binnenkort",
    tone: "blue",
  },
];

const toneClasses = {
  gold: "border-brand-light/35 bg-brand-light/10 text-brand-heading",
  blue: "border-brand-blue/15 bg-brand-blue/5 text-brand-blue",
  purple: "border-brand-light bg-brand-light/30 text-brand-heading",
} as const;

export default function UpcomingServices() {
  return (
    <main className="min-h-screen bg-brand-cream text-brand-text">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4 sm:px-8">
          <a href="/" className="flex items-center gap-3" aria-label="Terug naar Comfortabel">
            <img src="/manus-storage/comfortabel-logo_8c90d4c3.png" alt="Comfortabel" className="h-9 w-auto" />
          </a>
          <nav className="flex items-center gap-3 text-sm font-semibold">
            <a href="/" className="hidden text-slate-500 transition hover:text-brand-heading sm:inline">Home</a>
            <a href="/abonnementen" className="hidden text-slate-500 transition hover:text-brand-heading sm:inline">Abonnementen</a>
            <a href="/login" className="brand-panel rounded-full bg-brand-blue px-3.5 py-2 text-white transition hover:bg-brand-hover">Inloggen</a>
          </nav>
        </div>
      </header>

      <section className="brand-panel brand-panel bg-brand-blue px-5 py-16 text-white sm:px-8 sm:py-20">
        <div className="mx-auto max-w-6xl">
          <div className="max-w-3xl">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-sm text-white">
              <CalendarClock className="h-4 w-4 text-brand-light" />
              Stap voor stap uitgebreid
            </div>
            <h1 className="text-4xl font-bold leading-tight sm:text-5xl">Komende diensten</h1>
            <p className="mt-5 max-w-2xl text-lg leading-8 text-white">
              Comfortabel ontwikkelt diensten rond woninginformatie, onderhoud en persoonlijke begeleiding.
              Nu kunt u gratis toegang tot de basisgegevens aanvragen. De overige diensten hieronder
              zijn toekomstig aanbod; de statuslabels geven aan welke onderdelen nog niet beschikbaar zijn.
            </p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-12 sm:px-8 sm:py-16">
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {SERVICES.map(({ icon: Icon, title, description, status, tone }) => (
            <article key={title} className="flex flex-col rounded-[20px] border border-slate-200 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
              <div className="flex items-start justify-between gap-4">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-blue/8 text-brand-blue">
                  <Icon className="h-5 w-5" />
                </div>
                <span className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${toneClasses[tone as keyof typeof toneClasses]}`}>{status}</span>
              </div>
              <h2 className="mt-5 text-lg font-bold text-brand-heading">{title}</h2>
              <p className="mt-2 flex-1 text-sm leading-6 text-slate-600">{description}</p>
              <div className="mt-5 flex items-center gap-2 text-xs font-semibold text-slate-500">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Transparant over wat wel en nog niet beschikbaar is
              </div>
            </article>
          ))}
        </div>

        <div className="mt-12 rounded-[20px] border border-brand-light/35 bg-brand-cream p-6 sm:p-8">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-2xl">
              <p className="text-sm font-bold uppercase tracking-[0.16em] text-brand-heading">Uw volgende stap</p>
              <h2 className="mt-2 text-2xl font-bold text-brand-heading">Wilt u weten wat Comfortabel voor uw woning kan betekenen?</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">Je dient eerst een aanvraag in. Na persoonlijke beoordeling ontvang je, alleen als je aanvraag wordt goedgekeurd, een uitnodiging. Met die uitnodiging activeer je je account en krijg je toegang tot de basisgegevens van je WoningPaspoort. Een aanvraag geeft geen directe accounttoegang; betaalde pakketten zijn nog niet te kopen.</p>
            </div>
            <a href="/aanmelden" className="brand-panel inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-brand-blue px-5 py-3 font-bold text-white transition hover:bg-brand-hover">
              Activeer je WoningPaspoort gratis
              <ArrowRight className="h-4 w-4" />
            </a>
          </div>
        </div>
      </section>

      <footer className="brand-panel border-t border-brand-blue/20 bg-brand-blue px-5 py-8 pb-24 sm:pb-8 text-center text-sm text-white sm:px-8">
        <p>Comfortabel — Villa Vali Projects B.V. (KvK 99533162)</p>
        <div className="mt-2 flex items-center justify-center gap-4">
          <a href="/privacy" className="underline underline-offset-2 hover:text-brand-heading">Privacyverklaring</a>
          <a href="/algemene-voorwaarden" className="underline underline-offset-2 hover:text-brand-heading">Algemene voorwaarden</a>
        </div>
      </footer>
    </main>
  );
}
