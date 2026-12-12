import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const project = resolve(import.meta.dirname, "..");
const read = (relative: string) => readFileSync(resolve(project, relative), "utf8");

const activeSurfaces = [
  "client/src/pages/Home.tsx",
  "client/src/pages/Pricing.tsx",
  "client/src/pages/Login.tsx",
  "client/src/pages/Register.tsx",
  "client/src/pages/Privacy.tsx",
  "client/src/pages/AlgemeneVoorwaarden.tsx",
  "server/email.ts",
  "server/pdf.ts",
  "server/invoercentrumPartnerApi.ts",
];

describe("legal identity surface regression", () => {
  it("keeps legacy legal-entity strings out of active surfaces", () => {
    for (const surface of activeSurfaces) {
      const content = read(surface);
      expect(content, surface).not.toMatch(/Villa Vali Bouwgroep|Comfortabel B\.V\./i);
    }
  });

  it("uses the central configuration across website, email, report and integration surfaces", () => {
    expect(read("client/src/pages/Home.tsx")).toContain("CURRENT_LEGAL_FOOTER");
    expect(read("client/src/pages/Pricing.tsx")).toContain("CURRENT_LEGAL_FOOTER");
    expect(read("server/email.ts")).toContain("CURRENT_LEGAL_FOOTER");
    expect(read("server/pdf.ts")).toContain("CURRENT_LEGAL_CONFIGURATION");
    expect(read("server/invoercentrumPartnerApi.ts")).toContain("legalContext");
  });

  it("keeps public legal pages centrally rendered with document-specific publication status", () => {
    expect(read("client/src/pages/Privacy.tsx")).toContain("LegalDraftPage");
    expect(read("client/src/pages/AlgemeneVoorwaarden.tsx")).toContain("LegalDraftPage");
    expect(read("client/src/components/LegalDraftPage.tsx")).toContain('publicationState === "published"');
    expect(read("client/src/components/LegalDraftPage.tsx")).toContain("voorwaarden:");
    expect(read("client/src/components/LegalDraftPage.tsx")).toContain("privacy:");
  });

  it("uses the conditions route title instead of the revocation title", () => {
    const page = read("client/src/pages/AlgemeneVoorwaarden.tsx");
    const renderer = read("client/src/components/LegalDraftPage.tsx");
    expect(page).toContain('documentKey="platform_terms"');
    expect(renderer).toContain('"Algemene voorwaarden | Comfortabel"');
    expect(renderer).toContain('"https://mijncomfortabel.nl/algemene-voorwaarden"');
    expect(page).not.toContain('title: "Herroepen | Comfortabel"');
  });
});
