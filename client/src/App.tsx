import { Toaster } from "sonner";
import { Route, Switch } from "wouter";
import { lazy, Suspense, useEffect } from "react";
import { CalendarClock } from "lucide-react";
import { useLocation } from "wouter";
import { setPageMetadata } from "./lib/pageMetadata";
import { getActivationConfig, getClientLandingPage } from "./lib/acquisition";
import { getLandingPublicOrigin } from "../../shared/landingPages";
import PwaInstallPrompt from "./components/PwaInstallPrompt";
import Home from "./pages/Home";
import Login from "./pages/Login";
import AdminDashboard from "./pages/admin/Dashboard";
import AdminCustomers from "./pages/admin/Customers";
import AdminCustomerDetail from "./pages/admin/CustomerDetail";
import AdminProperties from "./pages/admin/Properties";
const AdminPropertyDetail = lazy(() => import("./pages/admin/PropertyDetail"));
import AdminInspection from "./pages/admin/Inspection";
import AdminUsers from "./pages/admin/Users";
import AdminValidation from "./pages/admin/Validation";
import AdminZeroMeasurements from "./pages/admin/ZeroMeasurements";
import Invoercentrum from "./pages/admin/Invoercentrum";
import ProfileBDemo from "./pages/admin/ProfileBDemo";
const InspectionImport = lazy(() => import("./pages/admin/InspectionImport"));
import AdminControlCenter from "./pages/admin/ControlCenter";
import AdminFounding100Leads from "./pages/admin/Founding100Leads";
import InspectionDossier from "./pages/client/InspectionDossier";
import ClientDashboard from "./pages/client/Dashboard";
const ClientProperty = lazy(() => import("./pages/client/Property"));
import NotFound from "./pages/NotFound";
import Pricing from "./pages/Pricing";
import SubscriptionThanks from "./pages/SubscriptionThanks";
import Onboarding from "./pages/Onboarding";
import Register from "./pages/Register";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import ClientOnboarding from "./pages/client/Onboarding";
import AIHuismeester from "./pages/client/AIHuismeester";
import ClientProfile from "./pages/client/Profile";
import PrivacyRequests from "./pages/client/PrivacyRequests";
import Privacy from "./pages/Privacy";
import AlgemeneVoorwaarden from "./pages/AlgemeneVoorwaarden";
import Founding100 from "./pages/Founding100";
import Founding100Thanks from "./pages/Founding100Thanks";
import Revocation from "./pages/Revocation";
import UpcomingServices from "./pages/UpcomingServices";
import Credits from "./pages/client/Credits";
import BrandLoadingScreen from "./components/BrandLoadingScreen";
const QuickActivate = lazy(() => import("./pages/QuickActivate"));
const AssistedQuickActivate = lazy(() => import("./pages/QuickActivate").then(module => ({ default: module.AssistedQuickActivate })));
const QuickActivateConfirm = lazy(() => import("./pages/QuickActivate").then(module => ({ default: module.QuickActivateConfirm })));
const MarketingAcquisition = lazy(() => import("./pages/admin/MarketingAcquisition"));

export default function App() {
  const [location] = useLocation();
  const isAcquisitionRoute = location === "/activeer" || location.startsWith("/activeer/") || location.startsWith("/lp/");

  useEffect(() => {
    if (isAcquisitionRoute) {
      const controller = new AbortController();
      const slug = location === "/activeer" ? "free-passport" : location.startsWith("/lp/") ? location.slice(4) : undefined;
      const page = slug ? getClientLandingPage(slug) : undefined;
      // Remove stale metadata from a previous SPA route; never guess an origin.
      document.querySelector('link[rel="canonical"]')?.remove();
      for (const property of ["og:url", "og:image", "twitter:image"]) document.querySelector(`meta[property="${property}"],meta[name="${property}"]`)?.remove();
      const current = page?.seo ?? { title: location === "/activeer/bevestigen" ? "E-mailadres bevestigen | Comfortabel®" : location === "/activeer/begeleid" ? "Begeleide activatie | Comfortabel®" : "Pagina niet gevonden | Comfortabel", description: "Gratis WoningPaspoort van Comfortabel®." };
      setPageMetadata({ title: current.title, description: current.description, ogType: "website" });
      let robots = document.querySelector('meta[name="robots"]');
      if (!robots) { robots = document.createElement("meta"); robots.setAttribute("name", "robots"); document.head.appendChild(robots); }
      robots.setAttribute("data-acquisition-robots", "true");
      robots.setAttribute("content", page?.status === "published" ? "index,follow" : "noindex,nofollow");
      if (page) void getActivationConfig(controller.signal).then(config => {
        const origin = getLandingPublicOrigin(config.publicOrigin);
        if (controller.signal.aborted || !origin) return;
        const canonicalUrl = `${origin}${page.seo.canonicalPath}`;
        setPageMetadata({ title: page.seo.title, description: page.seo.description, canonicalUrl, ogImage: `${origin}/brand/comfortabel-logo.png`, ogType: "website" });
        let ogUrl = document.querySelector('meta[property="og:url"]');
        if (!ogUrl) { ogUrl = document.createElement("meta"); ogUrl.setAttribute("property", "og:url"); document.head.appendChild(ogUrl); }
        ogUrl.setAttribute("content", canonicalUrl);
      }).catch(() => { /* Unknown origin leaves absolute metadata omitted. */ });
      return () => controller.abort();
    }
    document.querySelector('meta[data-acquisition-robots="true"]')?.remove();
    const metadata: Record<string, { title: string; description: string }> = {
      "/": { title: "Comfortabel | Grip op je woning. Rust in je hoofd.", description: "Activeer je WoningPaspoort gratis via Comfortabel." },
      "/login": { title: "Inloggen | MijnComfortabel", description: "Log in op je MijnComfortabel-account." },
      "/registreren": { title: "Account activeren | MijnComfortabel", description: "Activeer je account met je persoonlijke uitnodiging." },
      "/aanmelden": { title: "WoningPaspoort aanvragen | Comfortabel", description: "Dien een aanvraag in voor je gratis WoningPaspoort." },
      "/abonnementen": { title: "Abonnementen | Comfortabel", description: "Bekijk het gratis WoningPaspoort en start Digitaal Premium via Moneybird." },
      "/abonnementen/bedankt": { title: "Betaalbevestiging | MijnComfortabel", description: "Bekijk de bevestiging van je betaling en de activatie van Digitaal Premium voor je woning." },
      "/diensten": { title: "Diensten | Comfortabel", description: "Bekijk beschikbare en toekomstige Comfortabel-diensten." },
      "/herroepen": { title: "Herroepen | Comfortabel", description: "Dien online een herroepingsverzoek in bij Comfortabel." },
      "/privacy": { title: "Privacyverklaring | Comfortabel", description: "Privacyverklaring van Comfortabel." },
      "/algemene-voorwaarden": { title: "Algemene voorwaarden | Comfortabel", description: "Algemene voorwaarden van Comfortabel." },
      "/activeer": { title: "Gratis WoningPaspoort activeren | Comfortabel®", description: "Alle belangrijke informatie over jouw woning overzichtelijk op één plek. Ontdek het gratis WoningPaspoort van Comfortabel®." },
      "/activeer/bevestigen": { title: "E-mailadres bevestigen | Comfortabel®", description: "Bevestig uw eigen aanvraag voor een gratis WoningPaspoort." },
      "/activeer/begeleid": { title: "Begeleide activatie | Comfortabel®", description: "Een geautoriseerde medewerker helpt een bewoner met zijn eigen aanvraag." },
      "/lp/free-passport": { title: "Gratis WoningPaspoort activeren | Comfortabel®", description: "Alle belangrijke informatie over jouw woning overzichtelijk op één plek. Ontdek het gratis WoningPaspoort van Comfortabel®." },
      "/admin/marketing-acquisition": { title: "Marketing & Acquisition | Comfortabel®", description: "Geaggregeerde campagne- en activatieresultaten voor bevoegde beheerders." },
    };
    const current = metadata[location] ?? { title: "MijnComfortabel | Comfortabel", description: "Grip op je woning. Rust in je hoofd." };
    setPageMetadata({ ...current, canonicalUrl: `https://mijncomfortabel.nl${location}` });
  }, [location, isAcquisitionRoute]);

  return (
    <>
      <Toaster position="top-right" richColors />
      {!isAcquisitionRoute && <PwaInstallPrompt />}
      {location !== "/abonnementen/bedankt" && !isAcquisitionRoute && <a
        href="/diensten"
        aria-label="Bekijk komende diensten"
        className="services-shortcut fixed bottom-4 right-4 z-50 inline-flex items-center gap-2 rounded-full border border-brand-light/50 bg-brand-blue px-4 py-3 text-sm font-bold text-white shadow-lg shadow-slate-900/20 transition hover:-translate-y-0.5 hover:bg-brand-hover focus:outline-none focus:ring-2 focus:ring-brand-deep focus:ring-offset-2"
      >
        <CalendarClock className="h-4 w-4 text-brand-light" />
        <span className="hidden sm:inline">Komende diensten</span>
        <span className="sm:hidden">Diensten</span>
      </a>}
      <Suspense fallback={<BrandLoadingScreen />}><Switch>
        <Route path="/" component={Home} />
        <Route path="/login" component={Login} />
        <Route path="/registreren" component={Register} />
        <Route path="/wachtwoord-vergeten" component={ForgotPassword} />
        <Route path="/wachtwoord-reset" component={ResetPassword} />
        <Route path="/abonnementen/bedankt" component={SubscriptionThanks} />
        <Route path="/abonnementen" component={Pricing} />
        <Route path="/diensten" component={UpcomingServices} />
        <Route path="/welkom" component={Onboarding} />
        <Route path="/privacy" component={Privacy} />
        <Route path="/algemene-voorwaarden" component={AlgemeneVoorwaarden} />
        <Route path="/herroepen" component={Revocation} />
        <Route path="/aanmelden/bedankt" component={Founding100Thanks} />
        <Route path="/aanmelden" component={Founding100} />
        <Route path="/founding-100/bedankt" component={Founding100Thanks} />
        <Route path="/founding-100" component={Founding100} />
        <Route path="/activeer/bevestigen" component={QuickActivateConfirm} />
        <Route path="/activeer/begeleid" component={AssistedQuickActivate} />
        <Route path="/activeer" component={QuickActivate} />
        <Route path="/lp/:slug" component={QuickActivate} />
        {/* Admin routes */}
        <Route path="/admin" component={AdminDashboard} />
        <Route path="/admin/customers" component={AdminCustomers} />
        <Route path="/admin/customers/:id" component={AdminCustomerDetail} />
        <Route path="/admin/properties" component={AdminProperties} />
        <Route path="/admin/properties/:id" component={AdminPropertyDetail} />
        <Route path="/admin/inspections/:id" component={AdminInspection} />
        <Route path="/admin/users" component={AdminUsers} />
        <Route path="/admin/control-center" component={AdminControlCenter} />
        <Route path="/admin/aanvragen-woningpaspoort" component={AdminFounding100Leads} />
        <Route path="/admin/marketing-acquisition" component={MarketingAcquisition} />
        <Route path="/admin/validatie" component={AdminValidation} />
        <Route path="/admin/nulmetingen" component={AdminZeroMeasurements} />
        <Route path="/admin/invoercentrum" component={Invoercentrum} />
        <Route path="/admin/keten-demo" component={ProfileBDemo} />
        <Route path="/admin/importeer-nulmeting" component={InspectionImport} />
        {/* Client routes */}
        <Route path="/mijn" component={ClientDashboard} />
        <Route path="/mijn/profiel" component={ClientProfile} />
        <Route path="/mijn/privacy" component={PrivacyRequests} />
        <Route path="/mijn/credits" component={Credits} />
        <Route path="/mijn/onboarding" component={ClientOnboarding} />
        <Route path="/mijn/woning/:id" component={ClientProperty} />
        <Route path="/mijn/woning/:propertyId/huismeester" component={AIHuismeester} />
        <Route path="/mijn/woning/:propertyId/inspecties/:runId" component={InspectionDossier} />
        {/* Fallback */}
        <Route component={NotFound} />
      </Switch></Suspense>
    </>
  );
}
