import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const projectRoot = resolve(import.meta.dirname, "..");

function readProjectFile(relativePath: string) {
  return readFileSync(resolve(projectRoot, relativePath), "utf8");
}

describe("public website navigation contract", () => {
  it("registers the public upcoming services route", () => {
    const app = readProjectFile("client/src/App.tsx");
    expect(app).toContain('import UpcomingServices from "./pages/UpcomingServices";');
    expect(app).toContain('<Route path="/diensten" component={UpcomingServices} />');
  });

  it("keeps the services action visible from the global shell", () => {
    const app = readProjectFile("client/src/App.tsx");
    expect(app).toContain('href="/diensten"');
    expect(app).toContain("Komende diensten");
  });

  it("makes the free passport the clear launch CTA while keeping login visible", () => {
    const home = readProjectFile("client/src/pages/Home.tsx");
    expect(home).toContain("Activeer je WoningPaspoort gratis");
    expect(home).toContain('href="/login"');
    expect(home).toContain('href="/privacy"');
    expect(home).toContain('href="/algemene-voorwaarden"');
  });

  it("shows Digital Premium as one monthly Moneybird payment route", () => {
    const pricing = readProjectFile("client/src/pages/Pricing.tsx");
    expect(pricing).toContain("Start maandabonnement — €9,95/mnd");
    expect(pricing).not.toContain("Eenmalig betalen via Moneybird");
    expect(pricing).toContain("Moneybird verzorgt daarna de maandelijkse facturatie en incasso");
    expect(pricing).not.toContain("DIGITAL_PREMIUM_LAUNCH_OPEN");
    expect(pricing).not.toContain("Moneybird-pilot");
    expect(pricing).toContain("createMoneybirdCheckoutRequest");
  });

  it("keeps the public page honest about staged availability", () => {
    const page = readProjectFile("client/src/pages/UpcomingServices.tsx");
    expect(page).toContain("Beschikbaar via aanvraag");
    expect(page).toContain("Komt binnenkort");
    expect(page).toContain("Gefaseerde introductie");
    expect(page).toContain('href="/aanmelden"');
  });

  it("uses current legal labels on public cross-links", () => {
    const privacy = readProjectFile("client/src/pages/Privacy.tsx");
    const terms = readProjectFile("client/src/pages/AlgemeneVoorwaarden.tsx");
    expect(privacy).toContain('otherLabel="Bekijk de algemene voorwaarden"');
    expect(terms).toContain('otherLabel="Bekijk de privacyverklaring"');
  });
});
