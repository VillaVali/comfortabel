import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Source-only UI contracts. No application imports, DB, mail or provider traffic.
const root = resolve(import.meta.dirname, "..");
const page = readFileSync(resolve(root, "client/src/pages/Founding100.tsx"), "utf8");
const home = readFileSync(resolve(root, "client/src/pages/Home.tsx"), "utf8");

describe("aanmelden — Comfortabel brand and preserved request contract", () => {
  it("reuses the exact original logo and the approved blue/cream palette", () => {
    const logo = '/manus-storage/comfortabel-logo_8c90d4c3.png';
    expect(home).toContain(logo);
    expect(page).toContain(`src="${logo}"`);
    expect(page).toContain('alt="Comfortabel — zorgeloos wonen"');
    expect(page).not.toContain("brightness-0 invert");
    expect(page).toContain('min-h-screen bg-brand-cream text-brand-text');
    expect(page).toMatch(/<button\s+type="submit"\s+disabled=\{submitting\}\s+className="[^"]*rounded-full bg-brand-blue[^\"]*text-white/);
    const css = readFileSync(resolve(root, "client/src/index.css"), "utf8");
    for (const declaration of ["--color-brand-blue: #417D9F", "--color-brand-deep: #286181", "--color-brand-cream: #FAF9F7"]) expect(css).toContain(declaration);
  });

  it("keeps home, login, upcoming services and legal navigation", () => {
    for (const href of ["/", "/login", "/diensten", "/privacy", "/algemene-voorwaarden"]) {
      expect(page).toContain(`href="${href}"`);
    }
    expect(page).toContain("CURRENT_LEGAL_FOOTER");
  });

  it("links every text field to its visible native label", () => {
    for (const id of ["signup-name", "signup-email", "signup-phone", "signup-postal-code", "signup-message"]) {
      expect(page).toContain(`<label htmlFor="${id}"`);
      expect(page).toMatch(new RegExp(`<(?:input|textarea)\\s+id="${id}"`));
    }
    for (const type of ["name", "email", "tel", "postal-code"]) expect(page).toContain(`autoComplete="${type}"`);
    expect(page).toContain('id="signup-error" role="alert"');
    expect(page).toContain('aria-labelledby="signup-form-title"');
    expect(page).toContain("aria-busy={submitting}");
  });

  it("preserves all three separate unchecked consent choices", () => {
    for (const key of ["privacyAccepted", "contactConsent", "marketingOptIn"]) {
      expect(page).toContain(`${key}: false`);
      expect(page).toContain(`checked={form.${key}}`);
      expect(page).toContain(`update("${key}", e.target.checked)`);
    }
    expect(page.match(/type="checkbox"/g)).toHaveLength(3);
    expect(page).toContain("if (!form.privacyAccepted)");
    expect(page).toContain("if (!form.contactConsent)");
    expect(page).not.toContain("if (!form.marketingOptIn)");
  });

  it("preserves POST, payload, honeypot state and attribution", () => {
    expect(page).toContain('fetch("/api/founding-100", {');
    expect(page).toContain('method: "POST"');
    expect(page).toContain('company: ""');
    expect(page).toContain("...form,");
    expect(page).toContain("attribution: getFounding100Attribution()");
    expect(page).toContain("captureFounding100Attribution();");
    expect(page).toContain('trackEvent("founding100_submit_success")');
    expect(page).toContain('trackEvent("founding100_submit_error")');
  });

  it("sets the existing completion marker only after an accepted API response", () => {
    const rejected = page.indexOf("if (!response.ok)");
    const marker = page.indexOf('sessionStorage.setItem("mc_founding100_submission_complete", "1")');
    const navigation = page.indexOf("window.location.assign(");
    expect(rejected).toBeGreaterThan(0);
    expect(marker).toBeGreaterThan(rejected);
    expect(navigation).toBeGreaterThan(marker);
    expect(page).toContain('${isGeneralSignup ? "aanmelden" : "founding-100"}/bedankt');
    expect(page).toContain("setSubmitting(false)");
    expect(page).toContain("disabled={submitting}");
  });

  it("keeps the approval/invitation boundary and legacy proposal", () => {
    for (const text of ["geen directe registratie", "Na goedkeuring", "afzonderlijke uitnodiging", "Voorbereide Founders Club-propositie", "geen bindend aanbod, vooruitbetaling of automatische activatie"]) {
      expect(page).toContain(text);
    }
    for (const amount of ["€588 per jaar", "€1.068 per jaar", "€1.548 per jaar"]) expect(page).toContain(amount);
  });

  it("uses mobile-first fields and a reachable blue submit button", () => {
    expect(page).toContain("grid-cols-1 gap-4 min-[380px]:grid-cols-2");
    expect(page).toContain("min-h-11 w-full min-w-0");
    expect(page).toContain("min-h-12 w-full");
    expect(page).toContain('type="submit"');
    expect(page).toContain("focus-visible:outline");
    expect(page).toContain('"Aanvraag versturen"');
  });
});
