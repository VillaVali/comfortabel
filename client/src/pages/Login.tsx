import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { Loader2 } from "lucide-react";
import { CURRENT_LEGAL_FOOTER } from "../../../shared/legalConfig";
import { safeLoginReturn } from "../../../shared/loginReturn";
import BrandLoadingScreen from "@/components/BrandLoadingScreen";

export default function Login() {
  const { login, isAuthenticated, user, loading } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!loading && isAuthenticated && user) {
      // Staff roles (admin/manager/comfortabel_employee) go to the back office;
      // regular customers go to their portal. Mirrors Home.tsx redirect logic.
      const isStaff =
        user.role === "admin" ||
        user.role === "manager" ||
        user.role === "comfortabel_employee";
      const returnPath = safeLoginReturn(new URLSearchParams(window.location.search).get("next"));
      window.location.href = returnPath || (isStaff ? "/admin" : "/mijn");
    }
  }, [loading, isAuthenticated, user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    const result = await login(email, password);
    if (result.error) {
      setError(result.error);
      setSubmitting(false);
    }
    // on success: useEffect redirect handles it
  };

  if (loading) {
    return <BrandLoadingScreen />;
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-brand-cream text-brand-text px-4">
      <div className="w-full max-w-md">
        {/* Logo */}
        <div className="text-center mb-8">
          <div className="flex justify-center mb-4">
            <img
              src="/brand/comfortabel-logo.png"
              alt="Comfortabel — zorgeloos wonen"
              className="h-14 w-auto object-contain"
            />
          </div>
          <p className="text-sm text-brand-text mt-1">Grip op je woning. Rust in je hoofd.</p>
        </div>

        {/* Card */}
        <div className="bg-white rounded-[20px] shadow-2xl p-8">
          <h2 className="text-xl font-semibold text-brand-heading mb-6">Inloggen</h2>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-sm font-medium text-gray-700 mb-1">
                E-mailadres
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="username"
                aria-invalid={Boolean(error)}
                aria-describedby={error ? "login-error" : undefined}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="naam@voorbeeld.nl"
                required
                autoFocus
                className="w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue focus:border-transparent transition"
              />
            </div>

            <div>
              <label htmlFor="login-password" className="block text-sm font-medium text-gray-700 mb-1">
                Wachtwoord
              </label>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                aria-invalid={Boolean(error)}
                aria-describedby={error ? "login-error" : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
                className="w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue focus:border-transparent transition"
              />
            </div>

            {error && (
              <div id="login-error" role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 bg-brand-blue hover:bg-brand-hover text-white font-medium rounded-full text-sm transition disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2 active:scale-[0.97]"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Inloggen...
                </>
              ) : (
                "Inloggen"
              )}
            </button>
          </form>

          <div className="flex flex-col items-center gap-2 mt-6">
            <a href="/wachtwoord-vergeten" className="text-xs text-gray-400 hover:text-gray-600 transition-colors underline">
              Wachtwoord vergeten?
            </a>
            <p className="text-xs text-gray-400">
              Nog geen account?{" "}
              <a href="/aanmelden" className="text-brand-heading hover:text-brand-hover font-medium transition-colors">
                Gratis aanmelden
              </a>
            </p>
          </div>
        </div>

        <p className="text-center text-xs text-brand-text mt-6">
          {CURRENT_LEGAL_FOOTER}
        </p>
      </div>
    </div>
  );
}
