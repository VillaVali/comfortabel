import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getLandingPage } from "../shared/landingPages";
import ActivationForm from "../client/src/components/landing/ActivationForm";
import LandingShell, { FIRST_LANDING_CTA, FIRST_LANDING_TITLE } from "../client/src/components/landing/LandingShell";
import QuickActivate, { QuickActivateConfirm } from "../client/src/pages/QuickActivate";
import { AcquisitionOverview, acquisitionConversion } from "../client/src/pages/admin/MarketingAcquisition";
import {
  getCampaignContext, readConfirmationHash, safeActivationNextPath,
  trackAcquisitionEvent, requestActivation,
} from "../client/src/lib/acquisition";

const page = getLandingPage("free-passport", { preview: true, environment: "test" })!;
const context = { campaignId: "organic", pageSlug: "free-passport", utm: {} };
const config = { enabled: true, privacyVersion: "privacy-test", termsVersion: "terms-test" };
const funnelId = "018fa133-5232-42f2-9730-b0a6b02b40ad";
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("Quick activation actual React UI", () => {
  it("renders exact first landing copy, original logo and five USPs with the form before mobile benefits", () => {
    const html = renderToStaticMarkup(React.createElement(LandingShell, { page, children: React.createElement(ActivationForm, { page, config, context }) }));
    expect(html).toContain(FIRST_LANDING_TITLE);
    expect(html).toContain(FIRST_LANDING_CTA);
    expect(html).toContain('/brand/comfortabel-logo.png');
    expect(page.usps).toHaveLength(5);
    page.usps.forEach(usp => expect(html).toContain(usp));
    expect(html.indexOf('id="activation-postcode"')).toBeLessThan(html.indexOf("Een rustige start voor jouw woning"));
  });
  it("renders a real native address form, accessible progress and analytics unchecked by default", () => {
    const html = renderToStaticMarkup(React.createElement(ActivationForm, { page, config, context }));
    expect(html).toContain('<form');
    expect(html).toContain('for="activation-postcode"');
    expect(html).toContain('for="activation-number"');
    expect(html).toContain('inputMode="numeric"');
    expect(html).toContain('aria-current="step"');
    expect(html).toContain("Adres"); expect(html).toContain("Bewoner"); expect(html).toContain("Bevestigen");
    const checkbox = html.match(/<input[^>]*name="analyticsConsent"[^>]*>/)?.[0];
    expect(checkbox).toBeDefined(); expect(checkbox).not.toContain("checked"); expect(checkbox).not.toContain("required");
    expect(html).not.toContain('type="password"'); expect(html).not.toContain('name="email"'); expect(html).not.toContain('name="creditCard"');
  });
  it("renders preview disclosure without inserting a synthetic login or resident", () => {
    const html = renderToStaticMarkup(React.createElement(ActivationForm, { page, config: { ...config, preview: true }, context }));
    expect(html).toContain("@synthetisch.invalid");
    expect(html).toContain("geen echte e-mails.");
    expect(html).not.toContain('value="1234 AB"');
  });
  it("never starts network access or consumes a confirmation token during rendering", () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    const html = renderToStaticMarkup(React.createElement(QuickActivateConfirm));
    expect(html).toContain("Bevestigingslink controleren"); expect(fetch).not.toHaveBeenCalled();
    renderToStaticMarkup(React.createElement(QuickActivate)); expect(fetch).not.toHaveBeenCalled();
  });
  it("does not render an assisted resident form before a real signed staff session is verified", () => {
    const html = renderToStaticMarkup(React.createElement(QuickActivate, { assisted: true }));
    expect(html).toContain("Toegang en activatie controleren");
    expect(html).not.toContain('name="email"'); expect(html).not.toContain('name="residentConsent"');
  });
  it("rejects an unregistered route without injecting route copy or HTML", () => {
    const html = renderToStaticMarkup(React.createElement(QuickActivate, { slug: "<script>attack</script>" }));
    expect(html).toContain("Deze pagina is niet beschikbaar"); expect(html).not.toContain("<script>");
  });
  it("renders actual server counts and leaves unconnected downstream facts not measured", () => {
    const html = renderToStaticMarkup(React.createElement(AcquisitionOverview, { summary: {
      totals: { landing_page_view: 12, registration_submitted: 4, activation_confirmed: 2, passport_completed: 0, subscription_started: 0 },
      pages: [{ pageSlug: "free-passport", totals: {} }],
      byEmployee: [{ staffId: 42, totals: { registration_submitted: 3 } }], metricool: { configured: true },
    } }));
    expect(html).toContain(">12<"); expect(html).toContain(">4<"); expect(html).toContain(">2<");
    expect(html).toContain("Medewerker #42"); expect(html).toContain("Jouw woning. Alles geregeld.");
    expect(html).toContain("Niet gemeten · nog geen gekoppelde serverfeiten");
    expect(html).not.toContain("<iframe");
    expect(html).not.toContain("tracker.metricool.com");
  });
  it("shows a downstream count only when the protected summary contains positive server facts", () => {
    const html = renderToStaticMarkup(React.createElement(AcquisitionOverview, { summary: { totals: { passport_completed: 7, subscription_started: 5 } } }));
    expect(html).toContain(">7<"); expect(html).toContain(">5<");
  });
  it("shows the real measurement window and marks stage ratios as provisional rather than cohorts", () => {
    const html = renderToStaticMarkup(React.createElement(AcquisitionOverview, { summary: {
      window: { days: 30, from: "2026-11-12T20:00:00.000Z", to: "2026-12-12T20:00:00.000Z" },
      totals: { registration_submitted: 8, activation_confirmed: 4, subscription_started: 0 },
    } }));
    expect(html).toContain("Meetvenster: 30 dagen"); expect(html).toContain("UTC");
    expect(html).toContain("Voorlopige meting"); expect(html).toContain("niet dezelfde klantgroep");
    expect(html).toContain("Gemeten verhouding: bevestigd / aangevraagd"); expect(html).toContain("50,0%");
    expect(html).toContain("Niet berekenbaar · betaalmeting onvolledig"); expect(html).not.toContain(">0,0%<");
  });
  it("does not invent a window or a complete paid ratio when server facts are incomplete", () => {
    const html = renderToStaticMarkup(React.createElement(AcquisitionOverview, { summary: {
      window: { days: 30, from: "invalid", to: "2026-12-12T20:00:00.000Z" },
      totals: { activation_confirmed: 4, subscription_started: 2 },
    } }));
    expect(html).toContain("Meetvenster niet aangeleverd."); expect(html).not.toContain("Invalid Date");
    expect(html).toContain("Niet berekenbaar · betaalmeting onvolledig"); expect(html).not.toContain("50,0%");
  });
  it("keeps non-finite or absent stage numbers out of ratios", () => {
    for (const [confirmed, requested] of [[NaN, 2], [1, Infinity], [Infinity, 2], [0, 0], [-1, 2], [undefined, 2], [1, "2"]]) {
      expect(acquisitionConversion(confirmed, requested)).toBe("Niet berekenbaar");
    }
  });
});

describe("Quick activation browser-safe helpers", () => {
  it("only retains the exact catalog UTM values, no arbitrary safe-looking names or emails", () => {
    const context = getCampaignContext("free-passport", "?utm_source=instagram&utm_medium=social&utm_campaign=instagram&utm_content=bio&email=someone%40example.com&token=secret");
    expect(context).toEqual({ campaignId: "instagram", pageSlug: "free-passport", utm: { source: "instagram", medium: "social", campaign: "instagram", content: "bio" } });
    const unsafe = getCampaignContext("free-passport", "?utm_source=Jan&utm_medium=street-12&utm_campaign=someone%40example.com&utm_content=activation-token");
    expect(unsafe.utm).toEqual({}); expect(unsafe.campaignId).toBe("organic");
    expect(getCampaignContext("free-passport", "?utm_source=instagram&utm_source=facebook").utm).toEqual({});
  });
  it("makes zero tracking requests without consent and sanitizes the actual request with consent", async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ recorded: true }) }); vi.stubGlobal("fetch", fetch);
    await trackAcquisitionEvent("landing_page_view", context, funnelId, false); expect(fetch).not.toHaveBeenCalled();
    await trackAcquisitionEvent("address_found", { ...context, utm: { source: "someone@example.com", medium: "social" } }, funnelId, true);
    expect(fetch).toHaveBeenCalledOnce();
    const [url, options] = fetch.mock.calls[0]; const payload = JSON.parse(options.body);
    expect(url).toBe("/api/acquisition/events"); expect(payload.analyticsConsent).toBe(true);
    expect(payload.utm).toEqual({ medium: "social" });
    expect(Object.keys(payload).sort()).toEqual(["analyticsConsent", "campaignId", "event", "eventId", "funnelId", "pageSlug", "utm"]);
    expect(options.body).not.toContain("someone@example.com");
  });
  it("accepts token only from a well-formed hash and constrains continuation paths", () => {
    expect(readConfirmationHash(`#token=${"a".repeat(96)}`)).toBe("a".repeat(96));
    expect(readConfirmationHash("#token=<script>" )).toBe("");
    expect(safeActivationNextPath("//evil.example/mijn")).toBe("/mijn");
    expect(safeActivationNextPath("/mijn?token=secret")).toBe("/mijn");
    expect(safeActivationNextPath("/mijn/woning/4")).toBe("/mijn/woning/4");
    expect(safeActivationNextPath("/mijn", true)).toBe("/login");
  });
  it("uses the actual request endpoint without an initial password or tracking storage", async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ status: "requested" }) }); vi.stubGlobal("fetch", fetch);
    await requestActivation({ addressToken: "private-address-token", firstName: "Test", lastName: "Bewoner", email: "test@synthetisch.invalid", termsAccepted: true, privacyVersion: "privacy-test", termsVersion: "terms-test", followupConsent: false, campaignId: "organic", pageSlug: "free-passport", funnelId, requestKey: funnelId, mode: "self_service", honeypot: "", startedAt: Date.now(), analyticsConsent: false });
    expect(fetch.mock.calls[0][0]).toBe("/api/quick-activate/requests");
    const payload = JSON.parse(fetch.mock.calls[0][1].body);
    expect(typeof payload.startedAt).toBe("number"); expect(payload.analyticsConsent).toBe(false);
    expect(payload).not.toHaveProperty("password"); expect(payload).not.toHaveProperty("employeeId");
  });
});
