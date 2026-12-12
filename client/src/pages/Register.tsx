import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { Building2, Loader2, Eye, EyeOff, CheckCircle2 } from "lucide-react";
import { Link } from "wouter";
import {
  CURRENT_LEGAL_FOOTER,
  LEGAL_REGISTRATION_GATE,
} from "../../../shared/legalConfig";
import {
  REGISTRATION_PRIVACY_VERSION,
  REGISTRATION_TERMS_VERSION,
} from "../../../shared/registrationContract";

export default function Register() {
  const { register, isAuthenticated, user, loading } = useAuth();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Read invite token from URL query param
  const inviteToken =
    new URLSearchParams(window.location.search).get("invite") || "";
  const [selfRegistrationEnabled, setSelfRegistrationEnabled] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [inviteState, setInviteState] = useState<
    "missing" | "loading" | "valid" | "invalid"
  >(inviteToken ? "loading" : "missing");

  useEffect(() => {
    fetch("/api/auth/registration-mode")
      .then(response => response.json() as Promise<{ selfRegistrationEnabled?: boolean }>)
      .then(mode => setSelfRegistrationEnabled(mode.selfRegistrationEnabled === true))
      .catch(() => setSelfRegistrationEnabled(false));
  }, []);
  useEffect(() => {
    if (!inviteToken) return;
    fetch(`/api/auth/invitation?invite=${encodeURIComponent(inviteToken)}`)
      .then(async response => {
        if (!response.ok) throw new Error("invalid");
        return response.json() as Promise<{ email?: string; name?: string }>;
      })
      .then(invitation => {
        if (!invitation.email) throw new Error("invalid");
        setEmail(invitation.email);
        if (invitation.name) setName(invitation.name);
        setInviteState("valid");
      })
      .catch(() => setInviteState("invalid"));
  }, [inviteToken]);

  useEffect(() => {
    if (!loading && isAuthenticated && user) {
      window.location.href = "/mijn/onboarding";
    }
  }, [loading, isAuthenticated, user]);

  const passwordStrength = (() => {
    if (password.length === 0) return 0;
    let score = 0;
    if (password.length >= 8) score++;
    if (/[A-Z]/.test(password)) score++;
    if (/[0-9]/.test(password)) score++;
    if (/[^A-Za-z0-9]/.test(password)) score++;
    return score;
  })();

  const strengthLabel = ["", "Zwak", "Matig", "Goed", "Sterk"][
    passwordStrength
  ];
  const strengthColor = [
    "",
    "bg-red-400",
    "bg-amber-400",
    "bg-blue-400",
    "bg-green-500",
  ][passwordStrength];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (password !== passwordConfirm) {
      setError("Wachtwoorden komen niet overeen");
      return;
    }
    if (password.length < 8) {
      setError("Wachtwoord moet minimaal 8 tekens bevatten");
      return;
    }
    if (!termsAccepted) {
      setError(
        "Je moet de platformvoorwaarden accepteren om een account aan te maken"
      );
      return;
    }

    setSubmitting(true);
    const result = await register(
      name,
      email,
      password,
      inviteToken || undefined,
      {
        termsAccepted,
        privacyVersion: REGISTRATION_PRIVACY_VERSION,
        termsVersion: REGISTRATION_TERMS_VERSION,
        marketingOptIn,
      }
    );
    if (result.error) {
      setError(result.error);
      setSubmitting(false);
    } else if (result.verificationRequired) {
      setVerificationSent(true);
      setSubmitting(false);
    }
    // Invitation success redirects through auth state; self-registration waits for email verification.
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-brand-cream">
        <Loader2 className="w-8 h-8 animate-spin text-brand-blue" />
      </div>
    );
  }

  if (verificationSent) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-brand-cream text-brand-text px-4 py-8">
        <section className="w-full max-w-md rounded-[20px] bg-white p-8 shadow-2xl" aria-labelledby="verification-title">
          <CheckCircle2 className="mb-4 h-10 w-10 text-green-600" aria-hidden="true" />
          <h1 id="verification-title" className="text-xl font-semibold text-brand-heading">Controleer je inbox</h1>
          <p className="mt-3 text-sm leading-relaxed text-gray-600">We hebben een verificatielink gestuurd. Bevestig je e-mailadres om je gratis account te activeren. Je hoeft nog geen woninggegevens in te voeren.</p>
          <Link href="/login" className="mt-6 inline-block font-medium text-brand-blue hover:underline">Naar inloggen</Link>
        </section>
      </div>
    );
  }
  if (inviteState !== "valid" && !(selfRegistrationEnabled && !inviteToken)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-brand-cream text-brand-text px-4 py-8">
        <div className="w-full max-w-md">
          <div className="text-center mb-8">
            <div className="flex justify-center mb-4">
              <img
                src="/manus-storage/comfortabel-logo_8c90d4c3.png"
                alt="Comfortabel — zorgeloos wonen"
                className="h-14 w-auto object-contain"
              />
            </div>
          </div>
          <section
            className="rounded-[20px] bg-white p-8 shadow-2xl"
            aria-labelledby="registration-paused-title"
          >
            <h1
              id="registration-paused-title"
              className="text-xl font-semibold text-brand-heading"
            >
              Accountactivatie via uitnodiging
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-gray-600">
              {inviteState === "loading"
                ? "Uitnodiging controleren…"
                : inviteState === "invalid"
                  ? "Deze uitnodiging is niet geldig of niet meer beschikbaar."
                  : LEGAL_REGISTRATION_GATE.reason}
            </p>
            <p className="mt-3 text-xs leading-relaxed text-gray-500">
              Openbare zelfregistratie is gesloten. Een account kan alleen
              worden geactiveerd met een uitnodiging na goedkeuring van je
              aanvraag.
            </p>
            <div className="mt-6 flex flex-col gap-3 text-sm">
              <Link
                href="/privacy"
                className="font-medium text-brand-blue hover:underline"
              >
                Bekijk privacyverklaring
              </Link>
              <Link
                href="/algemene-voorwaarden"
                className="font-medium text-brand-blue hover:underline"
              >
                Bekijk algemene voorwaarden
              </Link>
              <Link
                href="/login"
                className="font-medium text-brand-blue hover:underline"
              >
                Al een account? Inloggen
              </Link>
            </div>
          </section>
          <p className="mt-6 text-center text-xs text-brand-text">
            {CURRENT_LEGAL_FOOTER}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-brand-cream text-brand-text px-4 py-8">
      <div className="w-full max-w-md">
        {/* Logo */}
        <div className="text-center mb-8">
          <div className="flex justify-center mb-4">
            <img
              src="/manus-storage/comfortabel-logo_8c90d4c3.png"
              alt="Comfortabel — zorgeloos wonen"
              className="h-14 w-auto object-contain"
            />
          </div>
          <p className="text-sm text-brand-text mt-1">
            Grip op je woning. Rust in je hoofd.
          </p>
        </div>

        {/* Card */}
        <div className="bg-white rounded-[20px] shadow-2xl p-8">
          <h2 className="text-xl font-semibold text-brand-heading mb-1">
            Account aanmaken
          </h2>
          <p className="text-sm text-gray-500 mb-6">
            Start gratis — geen creditcard vereist
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Name */}
            <div>
              <label
                htmlFor="registration-name"
                className="block text-sm font-medium text-gray-700 mb-1"
              >
                Volledige naam
              </label>
              <input
                id="registration-name"
                type="text"
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="Jan de Vries"
                required
                autoFocus
                className="w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue focus:border-transparent transition"
              />
            </div>

            {/* Email */}
            <div>
              <label
                htmlFor="registration-email"
                className="block text-sm font-medium text-gray-700 mb-1"
              >
                E-mailadres
              </label>
              <input
                id="registration-email"
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="naam@voorbeeld.nl"
                required
                className="w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue focus:border-transparent transition"
              />
            </div>

            {/* Password */}
            <div>
              <label
                htmlFor="registration-password"
                className="block text-sm font-medium text-gray-700 mb-1"
              >
                Wachtwoord
              </label>
              <div className="relative">
                <input
                  id="registration-password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="Minimaal 8 tekens"
                  required
                  className="w-full px-4 py-2.5 pr-10 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue focus:border-transparent transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={
                    showPassword ? "Wachtwoord verbergen" : "Wachtwoord tonen"
                  }
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 rounded-full"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
              {password.length > 0 && (
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="flex gap-1 flex-1">
                    {[1, 2, 3, 4].map(i => (
                      <div
                        key={i}
                        className={`h-1 flex-1 rounded-full transition-colors ${
                          i <= passwordStrength ? strengthColor : "bg-gray-200"
                        }`}
                      />
                    ))}
                  </div>
                  <span className="text-xs text-gray-500">{strengthLabel}</span>
                </div>
              )}
            </div>

            {/* Confirm Password */}
            <div>
              <label
                htmlFor="registration-password-confirm"
                className="block text-sm font-medium text-gray-700 mb-1"
              >
                Wachtwoord bevestigen
              </label>
              <div className="relative">
                <input
                  id="registration-password-confirm"
                  type={showPassword ? "text" : "password"}
                  value={passwordConfirm}
                  onChange={e => setPasswordConfirm(e.target.value)}
                  placeholder="Herhaal wachtwoord"
                  required
                  className="w-full px-4 py-2.5 pr-10 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue focus:border-transparent transition"
                />
                {passwordConfirm.length > 0 && password === passwordConfirm && (
                  <CheckCircle2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-green-500" />
                )}
              </div>
            </div>

            <div className="space-y-3 rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs leading-relaxed text-gray-600">
              <label
                htmlFor="registration-terms"
                className="flex items-start gap-2"
              >
                <input
                  id="registration-terms"
                  type="checkbox"
                  checked={termsAccepted}
                  onChange={e => setTermsAccepted(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-gray-300 text-brand-blue focus:ring-brand-blue"
                />
                <span>
                  Ik heb de{" "}
                  <Link
                    href="/algemene-voorwaarden"
                    className="font-medium text-brand-blue underline"
                  >
                    platformvoorwaarden
                  </Link>{" "}
                  gelezen en accepteer deze. De{" "}
                  <Link
                    href="/privacy"
                    className="font-medium text-brand-blue underline"
                  >
                    privacyverklaring
                  </Link>{" "}
                  is afzonderlijke informatie over de verwerking van mijn
                  gegevens.
                </span>
              </label>
              <label
                htmlFor="registration-marketing"
                className="flex items-start gap-2"
              >
                <input
                  id="registration-marketing"
                  type="checkbox"
                  checked={marketingOptIn}
                  onChange={e => setMarketingOptIn(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-gray-300 text-brand-blue focus:ring-brand-blue"
                />
                <span>
                  Ik wil vrijwillig commerciële updates ontvangen. Dit vakje
                  staat standaard uit en mijn keuze kan later worden
                  ingetrokken.
                </span>
              </label>
            </div>

            {error && (
              <div
                id="registration-error"
                role="alert"
                aria-live="polite"
                className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              aria-describedby={error ? "registration-error" : undefined}
              className="w-full py-2.5 px-4 bg-brand-blue hover:bg-brand-hover text-white font-medium rounded-full text-sm transition disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2 active:scale-[0.97]"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Account aanmaken...
                </>
              ) : (
                "Gratis account aanmaken"
              )}
            </button>
          </form>

          {/* Benefits */}
          <div className="mt-5 pt-5 border-t border-gray-100">
            <p className="text-xs text-gray-500 text-center mb-3">
              Wat u krijgt met een gratis account:
            </p>
            <div className="space-y-1.5">
              {[
                "Woningpaspoort™ aanmaken",
                "Directe links naar BAG, WOZ en Energielabel",
                "Basis onderhoudskalender",
                "Mati — jouw digitale woonvriend (3 vragen/maand)",
              ].map(benefit => (
                <div key={benefit} className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-brand-heading flex-shrink-0" />
                  <span className="text-xs text-gray-600">{benefit}</span>
                </div>
              ))}
            </div>
          </div>

          <p className="text-xs text-gray-400 text-center mt-5">
            Al een account?{" "}
            <Link
              href="/login"
              className="text-brand-blue font-medium hover:underline"
            >
              Inloggen
            </Link>
          </p>
          <p className="text-xs text-gray-300 text-center mt-3">
            De privacyverklaring en platformvoorwaarden zijn gepubliceerd.
            Bij accountactivatie wordt je acceptatie van de platformvoorwaarden
            bij de geldende documentversie vastgelegd.
          </p>
        </div>

        <p className="text-center text-xs text-brand-text mt-6">
          {CURRENT_LEGAL_FOOTER}
        </p>
      </div>
    </div>
  );
}
