import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Source-only visual contracts: no app/server imports or runtime credentials.
const root = resolve(import.meta.dirname, "..");
const read = (file: string) => readFileSync(resolve(root, file), "utf8");
const css = read("client/src/index.css");
const html = read("client/index.html");

describe("Comfortabel supplied brand guidelines", () => {
  it("defines the five exact approved palette colors centrally", () => {
    for (const [name, hex] of Object.entries({ blue: "#417D9F", heading: "#2C6D93", deep: "#286181", light: "#B8CEDB", cream: "#FAF9F7" })) {
      expect(css).toContain(`--color-brand-${name}: ${hex};`);
    }
    expect(css).toContain("--background: #FAF9F7;");
    expect(css).toContain("--foreground: #1F2C36;");
  });

  it("self-hosts both licensed variable webfonts without Google visitor requests", () => {
    for (const family of ["Elms Sans", "Red Hat Display"]) expect(css).toContain(`font-family: "${family}";`);
    expect(css).toContain('--font-display: "Elms Sans", system-ui, sans-serif;');
    expect(css).toContain('--font-sans: "Red Hat Display", system-ui, sans-serif;');
    expect(css).toContain("font-display: swap;");
    expect(css).toContain("font-weight: 100 900;");
    expect(css).toContain("font-weight: 300 900;");
    expect(html).not.toContain("fonts.googleapis.com");
    expect(html).not.toContain("fonts.gstatic.com");
    expect(html.match(/as="font" type="font\/woff2" crossorigin/g)).toHaveLength(2);
    for (const family of ["elmssans", "redhatdisplay"]) expect(read(`docs/font-licenses/${family}-OFL.txt`)).toContain("SIL OPEN FONT LICENSE");
  });

  it("uses pill buttons, twenty-pixel cards and visible keyboard focus", () => {
    expect(read("client/src/components/ui/button.tsx")).toContain("rounded-full");
    expect(read("client/src/components/ui/button.tsx")).toContain("focus-visible:ring");
    expect(read("client/src/components/ui/card.tsx")).toContain("rounded-[1.25rem]");
    expect(css).toContain("--radius-card: 1.25rem;");
    expect(css).toContain("button:focus-visible, a:focus-visible");
  });

  it("keeps the original logo unfiltered on public and customer navigation", () => {
    for (const file of ["pages/Home.tsx", "pages/Pricing.tsx", "pages/Founding100.tsx", "pages/Login.tsx", "pages/Register.tsx", "components/ClientLayout.tsx", "components/AdminLayout.tsx"]) {
      const source = read(`client/src/${file}`);
      expect(source).toContain("/manus-storage/comfortabel-logo_8c90d4c3.png");
      expect(source).not.toMatch(/brightness-0|\binvert\b/);
    }
    expect(read("client/src/pages/Founding100.tsx")).toContain("bg-brand-cream");
    expect(read("client/src/components/ClientLayout.tsx")).toContain("bg-brand-cream");
  });

  it("separates presentation tier accents from business constants", () => {
    const brand = read("client/src/lib/brand.ts");
    expect(brand).toContain("SUBSCRIPTION_DISPLAY_COLORS");
    expect(brand).toContain("var(--color-brand-deep)");
    expect(brand).not.toMatch(/(?:9[,.]95|504434|MONEYBIRD)/);
    const pricing = read("client/src/pages/Pricing.tsx");
    expect(pricing).toContain("color-mix(in srgb,");
    expect(pricing).toContain("SUBSCRIPTION_PRICES");
  });

  it("preserves energy-label colors and semantic success/error statuses", () => {
    const property = read("client/src/pages/client/Property.tsx");
    for (const color of ["#00a651", "#50b848", "#bed630", "#ffd800", "#f7941d", "#f15a24", "#ed1c24"]) expect(property).toContain(color);
    expect(css).toContain("--color-status-green:");
    expect(css).toContain("--color-status-red:");
    expect(read("client/src/pages/Founding100.tsx")).toContain("text-red-800");
    expect(read("client/src/pages/SubscriptionThanks.tsx")).toContain("text-emerald-800");
  });
});
