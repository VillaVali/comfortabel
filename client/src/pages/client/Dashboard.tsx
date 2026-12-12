import { SUBSCRIPTION_DISPLAY_COLORS as SUBSCRIPTION_COLORS } from "@/lib/brand";
import ClientLayout from "../../components/ClientLayout";
import { trpc } from "../../lib/trpc";
import WoningScore from "../../components/WoningScore";
import { Home, ArrowRight, ClipboardCheck, AlertTriangle, Plus, FileText, Zap, Clock, Bot, User, CalendarClock, Wrench, MessageCircleQuestion, ArrowUpRight } from "lucide-react";
import {
  SUBSCRIPTION_LABELS, type SubscriptionTier,
} from "@shared/const";
import { getTs4PropertyRoutes } from "@shared/ts4Dashboard";

export default function ClientDashboard() {
  const { data: properties = [], isLoading } = trpc.properties.myProperties.useQuery();
  const { data: pendingClaims = [] } = trpc.passport.myPendingClaims.useQuery();
  const routes = getTs4PropertyRoutes(properties.length === 1 ? properties[0]?.id : undefined);

  return (
    <ClientLayout title="Mijn woningen">
      {pendingClaims.length > 0 && (
        <div className="mb-5 space-y-3">
          {pendingClaims.map((c) => (
            <div
              key={c.memberId}
              className="flex items-start gap-3 p-4 bg-amber-50 border border-amber-200 rounded-2xl"
            >
              <div className="w-9 h-9 bg-amber-100 rounded-lg flex items-center justify-center flex-shrink-0">
                <Clock className="w-4 h-4 text-amber-600" />
              </div>
              <div className="flex-1">
                <p className="text-sm font-semibold text-amber-900">
                  Koppelingsaanvraag in behandeling
                </p>
                <p className="text-xs text-amber-700 mt-0.5">
                  Uw koppelingsverzoek wordt door Comfortabel gecontroleerd. U krijgt toegang tot de
                  woninggegevens zodra de aanvraag is bevestigd.
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {[1, 2].map((i) => (
            <div key={i} className="bg-white rounded-2xl border border-slate-200 p-5 animate-pulse">
              <div className="h-4 bg-slate-100 rounded w-3/4 mb-3" />
              <div className="h-3 bg-slate-100 rounded w-1/2 mb-5" />
              <div className="h-10 bg-slate-100 rounded" />
            </div>
          ))}
        </div>
      ) : properties.length === 0 && pendingClaims.length > 0 ? (
        <div className="max-w-md mx-auto py-12 text-center">
          <div className="w-20 h-20 bg-amber-50 rounded-3xl flex items-center justify-center mx-auto mb-4">
            <Clock className="w-10 h-10 text-amber-600" />
          </div>
          <h2 className="text-xl font-bold text-brand-heading mb-2">Uw aanvraag wordt gecontroleerd</h2>
          <p className="text-slate-500 text-sm leading-relaxed">
            Zodra Comfortabel uw koppelingsaanvraag heeft bevestigd, verschijnt uw WoningPaspoort hier.
          </p>
        </div>
      ) : properties.length === 0 ? (
        <div className="max-w-md mx-auto py-12">
          <div className="text-center mb-8">
            <div className="w-20 h-20 bg-brand-blue/10 rounded-3xl flex items-center justify-center mx-auto mb-4">
              <Home className="w-10 h-10 text-brand-blue" />
            </div>
            <h2 className="text-xl font-bold text-brand-heading mb-2">Voeg uw eerste woning toe</h2>
            <p className="text-slate-500 text-sm leading-relaxed">
              Maak een Woningpaspoort™ aan en krijg direct toegang tot alle woninggegevens, gratis deeplinks en Mati, jouw digitale woonvriend.
            </p>
          </div>

          {/* Benefits */}
          <div className="space-y-3 mb-8">
            {[
              { icon: FileText, title: "Woningpaspoort™", desc: "Alle gegevens op één plek" },
              { icon: Zap, title: "Gratis deeplinks", desc: "BAG, WOZ, Energielabel, Kadaster" },
              { icon: Home, title: "Onderhoudskalender", desc: "Nooit meer een moment missen" },
            ].map(({ icon: Icon, title, desc }) => (
              <div key={title} className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl">
                <div className="w-9 h-9 bg-brand-blue/10 rounded-lg flex items-center justify-center flex-shrink-0">
                  <Icon className="w-4 h-4 text-brand-blue" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-800">{title}</p>
                  <p className="text-xs text-slate-500">{desc}</p>
                </div>
              </div>
            ))}
          </div>

          <a
            href="/mijn/onboarding"
            className="brand-panel w-full py-3 bg-brand-blue hover:bg-brand-hover text-white font-semibold rounded-full flex items-center justify-center gap-2 transition active:scale-[0.97] text-sm"
          >
            <Plus className="w-4 h-4" />
            Woning toevoegen
          </a>
        </div>
      ) : (
        <>
          <section className="mb-6 rounded-3xl border border-brand-blue/15 bg-gradient-to-br from-white via-white to-brand-blue/[0.06] p-5 shadow-sm sm:p-6" aria-labelledby="portal-intro-title">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-brand-heading">MijnComfortabel helpt je vooruit</p>
            <h2 id="portal-intro-title" className="mt-1 text-2xl font-bold tracking-tight text-brand-heading">Wat wil je vandaag met je woning doen?</h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">Zie wat je woning nodig heeft, stel een vraag aan Mati of kies een vervolgstap. Je woningdossier ondersteunt dit op de achtergrond.</p>

            <div className="mt-5 grid gap-3 lg:grid-cols-3">
              <a href={routes.ahead} className="group flex min-h-[220px] flex-col rounded-[20px] border border-slate-200 bg-white p-5 transition hover:-translate-y-0.5 hover:border-brand-blue/35 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-brand-blue/30">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-light/30 text-brand-heading"><CalendarClock className="h-5 w-5" /></div>
                <h3 className="mt-4 text-base font-bold text-brand-heading">Ik wil weten wat eraan komt</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">Bekijk onderhoud, aandachtspunten, planning en geschatte kosten die al voor je woning zijn geregistreerd.</p>
                <span className="mt-auto inline-flex items-center gap-1.5 pt-4 text-sm font-semibold text-brand-blue">{routes.needsPropertySelection ? "Kies eerst een woning" : "Bekijk mijn aandachtspunten"}<ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></span>
              </a>

              <a href={routes.mati} className="brand-panel group flex min-h-[220px] flex-col rounded-[20px] bg-brand-blue p-5 text-white transition hover:-translate-y-0.5 hover:bg-brand-hover hover:shadow-md focus:outline-none focus:ring-2 focus:ring-brand-blue/30">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-white"><Bot className="h-5 w-5" /></div>
                <h3 className="mt-4 text-base font-bold">Ik heb een vraag of probleem</h3>
                <p className="mt-2 text-sm leading-relaxed text-white">Vraag Mati bijvoorbeeld wat een vochtplek, onderhoudspunt, offerte of verduurzaming voor je woning kan betekenen.</p>
                <span className="mt-auto inline-flex items-center gap-1.5 pt-4 text-sm font-bold text-white">{routes.needsPropertySelection ? "Kies eerst een woning" : "Stel Mati een vraag"}<MessageCircleQuestion className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></span>
              </a>

              <a href={routes.arrange} className="group flex min-h-[220px] flex-col rounded-[20px] border border-slate-200 bg-white p-5 transition hover:-translate-y-0.5 hover:border-brand-blue/35 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-brand-blue/30">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600"><Wrench className="h-5 w-5" /></div>
                <h3 className="mt-4 text-base font-bold text-brand-heading">Ik wil iets laten regelen</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">Bespreek een inspectie, beoordeling, offerte of uitvoering met Comfortabel.</p>
                <span className="mt-auto inline-flex items-center gap-1.5 pt-4 text-sm font-semibold text-brand-blue">Bespreek een vervolgstap<ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></span>
              </a>
            </div>

            <div className="mt-4 flex flex-col gap-2 rounded-xl bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-500 sm:flex-row sm:items-center sm:justify-between">
              <p><strong className="text-slate-700">Voorbeeldvragen voor Mati:</strong> “Wat moet ik dit jaar onderhouden?” · “Is deze offerte redelijk?” · “Welke verduurzaming past bij mijn woning?”</p>
              <a href="/abonnementen" className="shrink-0 font-semibold text-brand-blue hover:underline">Bekijk wat extra pakketten bieden</a>
            </div>
            <p className="mt-3 text-xs text-slate-500">Via deze route bespreek je je vraag met Comfortabel. Er wordt niet automatisch een vakman ingeschakeld en er wordt geen offerte uitgezet zonder jouw aparte bevestiging.</p>
          </section>
          <p className="text-slate-500 text-sm mb-5">
            Welkom terug. Hieronder vindt u een overzicht van uw{" "}
            {properties.length === 1 ? "woning" : `${properties.length} woningen`}.
          </p>
          <div id="mijn-woningen" className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {properties.map((p) => (
              <PropertyCard key={p.id} property={p} />
            ))}
          </div>
        </>
      )}
    </ClientLayout>
  );
}

function PropertyCard({ property }: { property: any }) {
  const propertyRoutes = getTs4PropertyRoutes(property.id);
  const { data: inspections = [] } = trpc.inspections.listByProperty.useQuery({
    propertyId: property.id,
  });
  const { data: issues = [] } = trpc.maintenance.listIssues.useQuery({
    propertyId: property.id,
  });

  const latestInspection = inspections.find((i) => i.status === "afgerond");
  const openIssues = issues.filter((i) => i.status !== "afgerond");
  const urgentIssues = issues.filter((i) => i.priority === "urgent" && i.status !== "afgerond");

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 hover:shadow-md hover:border-brand-blue/20 transition-all group">
      <a href={`/mijn/woning/${property.id}`} className="block">
      {/* Address */}
      <div className="flex items-start gap-3 mb-4">
        <div className="w-10 h-10 bg-brand-blue/10 rounded-xl flex items-center justify-center flex-shrink-0">
          <Home className="w-5 h-5 text-brand-blue" />
        </div>
        <div>
          <h3 className="font-semibold text-brand-heading">
            {property.street} {property.houseNumber}
          </h3>
          <p className="text-sm text-slate-500">
            {property.postalCode} {property.city}
          </p>
        </div>
      </div>

      {/* Score */}
      <div className="mb-4">
        <WoningScore
          grade={latestInspection?.woningGrade as any}
          totalScore={latestInspection?.totalScore}
          size="sm"
        />
      </div>

      {/* Stats */}
      <div className="flex items-center gap-3 text-xs text-slate-500">
        {latestInspection ? (
          <span className="flex items-center gap-1">
            <ClipboardCheck className="w-3.5 h-3.5" />
            Inspectie: {new Date(latestInspection.inspectionDate).toLocaleDateString("nl-NL")}
          </span>
        ) : (
          <span className="text-slate-400">Nog geen inspectie</span>
        )}
        {openIssues.length > 0 && (
          <span
            className={`flex items-center gap-1 ml-auto ${
              urgentIssues.length > 0 ? "text-red-600" : "text-amber-600"
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            {openIssues.length} punt{openIssues.length !== 1 ? "en" : ""}
          </span>
        )}
        <ArrowRight className="w-4 h-4 ml-auto text-slate-300 group-hover:text-brand-blue transition-colors" />
      </div>

        {/* Subscription badge */}
        <div className="mt-3 pt-3 border-t border-slate-50 flex items-center justify-between">
          {property.subscriptionType ? (
            <span
              className="inline-flex items-center text-xs font-bold px-2.5 py-1 rounded-full"
              style={{
                backgroundColor: `color-mix(in srgb, ${SUBSCRIPTION_COLORS[property.subscriptionType as SubscriptionTier]} 9%, transparent)`,
                color: SUBSCRIPTION_COLORS[property.subscriptionType as SubscriptionTier],
              }}
            >
              {SUBSCRIPTION_LABELS[property.subscriptionType as SubscriptionTier]}
            </span>
          ) : (
            <span className="text-xs text-slate-400">Geen pakket</span>
          )}
        </div>
      </a>
      <div className="mt-3 grid grid-cols-1 gap-2 border-t border-slate-100 pt-3 sm:grid-cols-3">
        <a
          href={propertyRoutes.passport}
          className="brand-panel inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full bg-brand-blue px-3 py-2 text-xs font-semibold text-white transition hover:bg-brand-hover active:scale-[0.98]"
        >
          <Home className="h-3.5 w-3.5" />
          WoningPaspoort
        </a>
        <a
          href={`/mijn/woning/${property.id}/huismeester`}
          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-brand-blue/20 px-3 py-2 text-xs font-semibold text-brand-blue transition hover:bg-brand-blue/5 active:scale-[0.98]"
        >
          <Bot className="h-3.5 w-3.5" />
          Vraag Mati
        </a>
        <a
          href="/mijn/profiel"
          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:border-brand-blue/30 hover:text-brand-blue active:scale-[0.98]"
        >
          <User className="h-3.5 w-3.5" />
          MijnHuisDossier
        </a>
      </div>
    </div>
  );
}
