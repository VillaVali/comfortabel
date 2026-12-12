import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Pure source/assets contracts: no server imports, database, account or provider calls.
const root = resolve(import.meta.dirname, "..");
const read = (file: string) => readFileSync(resolve(root, file), "utf8");
const logo = "/brand/comfortabel-logo.png";

describe("Comfortabel branded loading and PWA startup", () => {
  it("shows the original logo before JavaScript mounts without timers or delays", () => {
    const html = read("client/index.html");
    expect(html).toContain('data-brand-boot role="status"');
    expect(html).toContain(`src="${logo}"`);
    expect(html).toContain(`href="${logo}" as="image"`);
    expect(html).toContain("background:#FAF9F7;color:#1F2C36");
    expect(html).not.toMatch(/setTimeout|setInterval|#1[Bb]2[Aa]4[1-9]|#F5D57A/);
  });

  it("uses an accessible, unfiltered logo loader with reduced-motion support", () => {
    const loader = read("client/src/components/BrandLoadingScreen.tsx");
    expect(loader).toContain(`src="${logo}"`);
    expect(loader).toContain('role="status" aria-live="polite" aria-busy="true"');
    expect(loader).toContain("bg-brand-cream text-brand-text");
    expect(loader).toContain("motion-safe:animate-spin");
    expect(loader).not.toMatch(/useAuth|useEffect|setTimeout|fetch\(|trpc|brightness|invert|lucide/);
  });

  for (const file of ["components/ClientLayout.tsx", "components/AdminLayout.tsx", "pages/Login.tsx"]) {
    it(`uses the logo during authentication loading in ${file}`, () => {
      const source = read(`client/src/${file}`);
      expect(source).toMatch(/if \(loading\) \{\s*return <BrandLoadingScreen \/>;/);
      expect(source).toContain("useAuth()");
    });
  }

  it("keeps account and staff guards in place", () => {
    expect(read("client/src/components/ClientLayout.tsx")).toContain("if (!isAuthenticated) return null;");
    expect(read("client/src/components/ClientLayout.tsx")).toContain('window.location.href = "/login";');
    expect(read("client/src/components/AdminLayout.tsx")).toContain("if (!isStaff) return null;");
    expect(read("client/src/pages/Login.tsx")).toContain("await login(email, password)");
  });

  it("uses new manifest URLs and a square Apple icon without changing app identity or caching policy", () => {
    const config = read("vite.config.ts");
    for (const size of [192, 512]) expect(config).toContain(`/icons/comfortabel-logo-${size}-v2.png`);
    expect(config).not.toMatch(/src: "\/icons\/icon-(192|512)\.png"/);
    expect(config).toContain('background_color: "#FAF9F7"');
    expect(config).toContain('registerType: "autoUpdate"');
    expect(config).toContain('start_url: "/"');
    expect(read("client/index.html")).toContain('sizes="180x180" href="/icons/comfortabel-apple-touch-v2.png"');
  });

  it("ships correctly sized logo PNGs and replaces legacy house assets too", () => {
    for (const [file, size] of [["icons/comfortabel-logo-192-v2.png",192], ["icons/comfortabel-logo-512-v2.png",512], ["icons/comfortabel-apple-touch-v2.png",180], ["icons/icon-192.png",192], ["icons/icon-512.png",512], ["apple-touch-icon.png",180]] as const) {
      const png = readFileSync(resolve(root, "client/public", file));
      expect(png.subarray(1,4).toString()).toBe("PNG");
      expect(png.readUInt32BE(16)).toBe(size);
      expect(png.readUInt32BE(20)).toBe(size);
    }
  });
});
