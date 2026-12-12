import { useAuth } from "../hooks/useAuth";
import { useEffect } from "react";
import { useLocation } from "wouter";
import { Building2, LogOut, Home, ChevronLeft, Bot, User, Coins } from "lucide-react";
import { trpc } from "../lib/trpc";
import BrandLoadingScreen from "./BrandLoadingScreen";

export default function ClientLayout({
  children,
  title,
  backHref,
}: {
  children: React.ReactNode;
  title?: string;
  backHref?: string;
}) {
  const { user, loading, isAuthenticated, logout } = useAuth();
  const [location] = useLocation();
  const propertyIdMatch = location.match(/\/mijn\/woning\/(\d+)/);
  const matiHref = propertyIdMatch ? `/mijn/woning/${propertyIdMatch[1]}/huismeester` : "/mijn";
  // Fetch current user's full record to check onboardingCompletedAt.
  const { data: me } = trpc.auth.me.useQuery(undefined, { enabled: isAuthenticated });

  useEffect(() => {
    if (!loading && !isAuthenticated) {
      window.location.href = "/login";
    }
  }, [loading, isAuthenticated]);

  // Route-guard: force onboarding for users who haven't completed it yet.
  // Exempt the onboarding route itself to avoid redirect loops.
  useEffect(() => {
    if (
      !loading &&
      isAuthenticated &&
      me &&
      !(me as any).onboardingCompletedAt &&
      !location.startsWith("/mijn/onboarding")
    ) {
      window.location.href = "/mijn/onboarding";
    }
  }, [loading, isAuthenticated, me, location]);

  if (loading) {
    return <BrandLoadingScreen />;
  }

  if (!isAuthenticated) return null;

  return (
    <div className="min-h-screen bg-brand-cream text-brand-text flex flex-col">
      {/* Top navigation */}
      <header className="bg-brand-cream text-brand-text border-b border-brand-light sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            {backHref ? (
              <a
                href={backHref}
                className="flex items-center gap-1 text-brand-text hover:bg-brand-light hover:text-brand-ink rounded-full text-sm transition-colors min-h-[44px] px-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-heading focus-visible:ring-offset-2"
              >
                <ChevronLeft className="w-5 h-5" />
                <span className="hidden sm:inline">Terug</span>
              </a>
            ) : (
              <div className="flex items-center">
                <img
                  src="/brand/comfortabel-logo.png"
                  alt="Comfortabel"
                  className="h-7 w-auto object-contain"
                />
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            {/* Desktop nav links */}
            <a
              href="/mijn"
              className="hidden sm:flex items-center gap-1.5 text-brand-text hover:bg-brand-light hover:text-brand-ink rounded-full px-2 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-heading focus-visible:ring-offset-2"
            >
              <Home className="w-4 h-4" />
              Mijn woningen
            </a>
            {propertyIdMatch && (
              <a
                href={`/mijn/woning/${propertyIdMatch[1]}`}
                className={`hidden sm:flex items-center gap-1.5 hover:bg-brand-light hover:text-brand-ink rounded-full px-2 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-heading focus-visible:ring-offset-2 ${location.includes("/huismeester") ? "text-brand-text" : "bg-brand-light text-brand-ink"}`}
              >
                <Building2 className="w-4 h-4" />
                WoningPaspoort
              </a>
            )}
            <a
              href={matiHref}
              className={`hidden sm:flex items-center gap-1.5 hover:bg-brand-light hover:text-brand-ink rounded-full px-2 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-heading focus-visible:ring-offset-2 ${location.includes("/huismeester") ? "bg-brand-light text-brand-ink" : "text-brand-text"}`}
            >
              <Bot className="w-4 h-4" />
              Mati
            </a>
            <a
              href="/mijn/profiel"
              className="hidden sm:flex items-center gap-1.5 text-brand-text hover:bg-brand-light hover:text-brand-ink rounded-full px-2 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-heading focus-visible:ring-offset-2"
            >
              <User className="w-4 h-4" />
              MijnHuisDossier
            </a>
            <a
              href="/mijn/credits"
              className={`hidden sm:flex items-center gap-1.5 hover:bg-brand-light hover:text-brand-ink rounded-full px-2 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-heading focus-visible:ring-offset-2 ${location === "/mijn/credits" ? "bg-brand-light text-brand-ink" : "text-brand-text"}`}
            >
              <Coins className="w-4 h-4" />
              Credits
            </a>
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-brand-light flex items-center justify-center text-brand-ink font-bold text-xs">
                {user?.name?.charAt(0) || "K"}
              </div>
              <span className="text-sm text-brand-text hidden md:block">{user?.name}</span>
            </div>
            <button
              onClick={logout}
              className="flex items-center gap-1.5 text-brand-text hover:bg-brand-light hover:text-brand-ink rounded-full text-sm transition-colors min-h-[44px] min-w-[44px] justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-heading focus-visible:ring-offset-2"
              aria-label="Uitloggen"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {title && (
        <div className="bg-brand-cream border-b border-brand-light">
          <div className="max-w-5xl mx-auto px-4 py-4">
            <h1 className="text-lg font-semibold text-brand-heading">{title}</h1>
          </div>
        </div>
      )}

      {/* Main content — extra bottom padding on mobile for bottom nav */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-6 pb-44 sm:pb-8">
        {children}
      </main>

      {/* Mobile bottom navigation */}
      <nav className="fixed bottom-0 left-0 right-0 bg-brand-cream border-t border-brand-light flex sm:hidden z-20 safe-area-inset-bottom">
        <a
          href="/mijn"
          className={`flex-1 flex flex-col items-center justify-center py-3 min-h-[56px] text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-heading ${
            location === "/mijn" ? "bg-brand-light text-brand-ink" : "text-brand-text hover:bg-brand-light hover:text-brand-ink"
          }`}
        >
          <Home className={`w-5 h-5 mb-1 ${location === "/mijn" ? "text-brand-heading" : ""}`} />
          Woningen
        </a>
        <a
          href={matiHref}
          className={`flex-1 flex flex-col items-center justify-center py-3 min-h-[56px] text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-heading ${
            location.includes("/huismeester") ? "bg-brand-light text-brand-ink" : "text-brand-text hover:bg-brand-light hover:text-brand-ink"
          }`}
        >
          <Bot className={`w-5 h-5 mb-1 ${location.includes("/huismeester") ? "text-brand-heading" : ""}`} />
          Mati
        </a>
        <a
              href="/mijn/profiel"
              className={`flex-1 flex flex-col items-center justify-center py-3 min-h-[56px] text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-heading ${
                location === "/mijn/profiel" ? "bg-brand-light text-brand-ink" : "text-brand-text hover:bg-brand-light hover:text-brand-ink"
              }`}
            >
              <User className={`w-5 h-5 mb-1 ${location === "/mijn/profiel" ? "text-brand-heading" : ""}`} />
              Mijn dossier
        </a>
        <a
          href="/mijn/credits"
          className={`flex-1 flex flex-col items-center justify-center py-3 min-h-[56px] text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-heading ${
            location === "/mijn/credits" ? "bg-brand-light text-brand-ink" : "text-brand-text hover:bg-brand-light hover:text-brand-ink"
          }`}
        >
          <Coins className={`w-5 h-5 mb-1 ${location === "/mijn/credits" ? "text-brand-heading" : ""}`} />
          Credits
        </a>
        <button
          onClick={logout}
          className="flex-1 flex flex-col items-center justify-center py-3 min-h-[56px] text-xs font-medium text-brand-text hover:bg-brand-light hover:text-brand-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-heading"
        >
          <LogOut className="w-5 h-5 mb-1" />
          Uitloggen
        </button>
      </nav>
    </div>
  );
}
