import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Source contract only: no page/server imports, database, email or provider calls.
const projectRoot = resolve(import.meta.dirname, "..");
const readPage = (page: string) => readFileSync(resolve(projectRoot, `client/src/pages/${page}.tsx`), "utf8");

const freeCta = "Activeer je WoningPaspoort gratis";
const basicDescription = 'isFree ? "Alleen basisgegevens: adres, bouwjaar, woningtype en oppervlakte" : SUBSCRIPTION_DESCRIPTIONS[tier]';

describe("customer experience UI — invited Free activation and commercial Digital launch", () => {
  it("offers only Free signup on Home and preserves the exact activation CTA", () => {
    const home = readPage("Home");
    expect(home).toContain('const isFree = tier === "free";');
    expect(home).toContain(basicDescription);
    expect(home).toContain('free: ["Woningpaspoort™ basisgegevens", "Adres & bouwjaar", "Woningtype & oppervlakte"]');
    expect(home).not.toContain("Gratis voor altijd");
    expect(home).toContain("Binnenkort beschikbaar");
    expect(home).toContain(') : isDigital ? (');
    expect(home).toContain('href="/abonnementen"');
    expect(home).not.toContain('"Aan de slag"');
  });

  it("opens Digital Premium while keeping future tiers clearly staged", () => {
    const pricing = readPage("Pricing");
    expect(pricing).toContain("const { user, isAuthenticated, logout } = useAuth();");
    expect(pricing).toContain('{user.name || user.email}');
    expect(pricing).toContain("onClick={() => void logout()}");
    expect(pricing).toContain('href="/login?next=%2Fabonnementen"');
    expect(pricing).toContain("De persoonlijke betaalpilot is momenteel niet beschikbaar.");
    expect(pricing).toContain("createMoneybirdCheckoutRequest.useMutation()");
    expect(pricing).toContain("checkout.mutateAsync({ propertyId: selectedProperty.id });");
    expect(pricing).toContain("window.location.assign(result.checkoutUrl)");
    expect(pricing).toContain("trpc.subscriptions.moneybirdPilotAvailable.useQuery");
    expect(pricing).not.toContain("MONEYBIRD_CHECKOUT_URLS.digitalOneTime");
    expect(pricing).toContain("Start maandabonnement — €9,95/mnd");
    expect(pricing).toContain("Digitaal Premium starten");
    expect(pricing).not.toContain("DIGITAL_PREMIUM_LAUNCH_OPEN");
    expect(pricing).not.toContain("Moneybird-pilot");
    expect(pricing.match(/\{isFree \? \(\s*<a href="\/aanmelden"[^>]*>\s*Activeer je WoningPaspoort gratis\s*<\/a>\s*\) : isDigital \? \(/g)).toHaveLength(2);
    expect(pricing.match(/\) : \(\s*<button type="button" disabled[^>]*>\s*Binnenkort beschikbaar\s*<\/button>/g)).toHaveLength(2);
    expect(pricing).toContain(basicDescription);
    expect(pricing).toContain('{!isFree && (\n                    <p className="text-xs text-brand-heading mt-2">');
    expect(pricing).toContain('tier === "free" ? feature === "paspoortBeperkt" : PLAN_FEATURES[tier][feature]');
    expect(pricing).toContain("Scores, documenten, onderhoud en MATI zijn niet inbegrepen bij Free.");
    expect(pricing).toContain("zijn inclusief btw.");
  });

  it("explains native monthly collection and rechecks server-side payment on return without trusting the redirect", () => {
    const pricing = readPage("Pricing");
    expect(pricing).toContain("€9,95 per maand — voorlopig op persoonlijke uitnodiging");
    expect(pricing).toContain("geeft u toestemming voor automatische incasso");
    expect(pricing).toContain("Moneybird verzorgt daarna de maandelijkse facturatie en incasso");
    expect(pricing).toContain("verifyMoneybirdNativeCheckout.useMutation");
    expect(pricing).toContain('window.addEventListener("focus", check)');
    expect(pricing).toContain("Controleer betaling");
    expect(pricing).toContain("checkoutStarting.current");
    expect(pricing).not.toContain("setInterval");
    expect(pricing).not.toContain("Nu beschikbaar:");
    expect(pricing).not.toContain("providerSubscriptionId:");
    expect(pricing).not.toContain("providerCustomerId:");
  });

  it("explains application, approval and invited activation without replacing upcoming services", () => {
    for (const page of ["Home", "Pricing", "UpcomingServices"]) {
      const source = readPage(page);
      expect(source).toContain(freeCta);
      expect(source).toContain("Je dient eerst een aanvraag in.");
      expect(source).toContain("alleen als je aanvraag wordt goedgekeurd");
      expect(source).toContain("Met die uitnodiging activeer je je account");
      expect(source).toContain("basisgegevens");
      expect(source).toContain("directe accounttoegang");
    }
    const services = readPage("UpcomingServices");
    for (const title of ["Woningpaspoort actualiseren", "Preventieve onderhoudsplanning", "Inspecties en bewijsdossier", "Mati — uw digitale woonvriend", "Onderhoudsrapport en dossieroverzicht"]) {
      expect(services).toContain(`title: "${title}"`);
    }
    for (const status of ["Beschikbaar via aanvraag", "Komt binnenkort", "In ontwikkeling", "Gefaseerde introductie"]) {
      expect(services).toContain(`status: "${status}"`);
    }
    expect(services).toContain("toekomstig aanbod");
  });

  it("uses native linked labels, associated alerts and a named existing password toggle", () => {
    const login = readPage("Login");
    expect(login).toMatch(/<a href="\/aanmelden"[^>]*>\s*Gratis aanmelden\s*<\/a>/);
    expect(login).not.toContain('href="/registreren"');

    const screens = [
      { page: "Login", fields: ["login-email", "login-password"], errorId: "login-error" },
      { page: "ForgotPassword", fields: ["email"], errorId: "forgot-password-error" },
      { page: "ResetPassword", fields: ["password", "confirmPassword"], errorId: "reset-password-error" },
    ];
    for (const { page, fields, errorId } of screens) {
      const source = readPage(page);
      expect(source).not.toContain("<Label");
      expect(source).toContain(`id="${errorId}" role="alert"`);
      for (const field of fields) {
        expect(source).toContain(`<label htmlFor="${field}"`);
        const input = source.match(new RegExp(`<(?:input|Input)\\s+id="${field}"[^>]*>`))?.[0];
        expect(input).toBeDefined();
        expect(input).toContain("aria-invalid={Boolean(error)}");
        expect(input).toContain("aria-describedby={error ?");
        expect(input).toContain(errorId);
      }
    }
    const reset = readPage("ResetPassword");
    expect(reset).toContain('id="reset-link-error" role="alert"');
    expect(reset).toContain('aria-label={showPassword ? "Wachtwoorden verbergen" : "Wachtwoorden tonen"}');
    expect(reset).toContain("aria-pressed={showPassword}");
    expect(reset).toContain('aria-controls="password confirmPassword"');
    expect(reset).toContain('id="reset-password-hint"');
    expect(readPage("ForgotPassword")).toContain('fetch("/api/auth/forgot-password"');
    expect(reset).toContain('fetch("/api/auth/reset-password"');
  });

  it("never bypasses the required zero-measurement pre-checkout controls", () => {
    for (const page of ["client/Onboarding", "client/Property"]) {
      const source = readPage(page);
      expect(source).not.toContain("https://mnbrd.com/p/b6VbAQQQR2YY");
      expect(source).not.toContain("Nulmeting kopen · €99");
      expect(source).toContain("werkgebied, capaciteit en koppeling aan uw WoningPaspoort");
    }
  });
  it("presents Founders Club only as a non-binding request proposal", () => {
    const source = readPage("Founding100");
    expect(source).toContain("Voorbereide Founders Club-propositie");
    for (const amount of ["€588 per jaar", "€1.068 per jaar", "€1.548 per jaar"]) expect(source).toContain(amount);
    expect(source).toContain("geen bindend aanbod, vooruitbetaling of automatische activatie");
    expect(source).not.toContain("i.p.");
  });
  it("leaves route metadata to the central owner instead of module-level page mutations", () => {
    for (const page of ["Home", "Pricing", "UpcomingServices", "Login", "ForgotPassword", "ResetPassword"]) {
      expect(readPage(page)).not.toMatch(/\bsetPageMeta\s*\(/);
    }
  });
});
