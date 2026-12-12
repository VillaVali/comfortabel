import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const publicDir = process.env.QUICK_ACTIVATE_PWA_BUILD_DIR || resolve(root, "dist/public");
const read = (file: string) => readFileSync(resolve(root, file), "utf8");
// Run scripts/test-quick-activate-pwa.mts for a fresh isolated build, not stale dist/.
const describeBuilt = existsSync(resolve(publicDir, "manifest.webmanifest")) ? describe : describe.skip;

describeBuilt("Quick Activate generated PWA manifest", () => {
  const manifest = () => JSON.parse(readFileSync(resolve(publicDir, "manifest.webmanifest"), "utf8"));

  it("adds exactly one navigation-only assisted shortcut inside the existing scope", () => {
    const actual = manifest();
    expect(actual.shortcuts).toEqual([{
      name: "Begeleid activeren",
      short_name: "Activeren",
      description: "Open begeleide activatie. Inloggen als medewerker is vereist.",
      url: "/activeer/begeleid",
      icons: [{ src: "/icons/comfortabel-logo-192-v2.png", sizes: "192x192", type: "image/png" }],
    }]);
    const url = new URL(actual.shortcuts[0].url, "https://comfortabel.test/manifest.webmanifest");
    expect(url.origin).toBe("https://comfortabel.test");
    expect(url.pathname.startsWith(actual.scope)).toBe(true);
    expect(url.search).toBe("");
    expect(url.hash).toBe("");
    expect(url.username).toBe("");
    expect(url.password).toBe("");
  });

  it("preserves the normal start URL, app identity, display, colors and all original icons", () => {
    const actual = manifest();
    expect(actual).toMatchObject({
      name: "MijnComfortabel", short_name: "MijnComfortabel",
      description: "Grip op uw woning. Rust in uw hoofd.",
      theme_color: "#FAF9F7", background_color: "#FAF9F7",
      display: "standalone", orientation: "portrait", scope: "/", start_url: "/", lang: "nl",
    });
    expect(actual.icons).toEqual([
      { src: "/icons/comfortabel-logo-192-v2.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/comfortabel-logo-512-v2.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/comfortabel-logo-512-v2.png", sizes: "512x512", type: "image/png", purpose: "any maskable" },
    ]);
    expect(actual.id).toBeUndefined();
  });

  it("ships the real existing 192px shortcut PNG and links the application-owned manifest", () => {
    const icon = manifest().shortcuts[0].icons[0];
    const png = readFileSync(resolve(publicDir, icon.src.slice(1)));
    expect(png.equals(readFileSync(resolve(root, "client/public", icon.src.slice(1))))).toBe(true);
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect(png.readUInt32BE(16)).toBe(192);
    expect(png.readUInt32BE(20)).toBe(192);
    const html = readFileSync(resolve(publicDir, "index.html"), "utf8");
    const links = html.match(/<link\b[^>]*rel="manifest"[^>]*>/g) || [];
    expect(links.length).toBeGreaterThan(0);
    expect(links.every(link => link.includes('href="/manifest.webmanifest"'))).toBe(true);
    expect(html).toContain('href="/icons/comfortabel-apple-touch-v2.png"');
  });
});

describe("Quick Activate shortcut does not grant access", () => {
  it("keeps the real assisted route and existing signed-session UI guard", () => {
    expect(read("client/src/App.tsx")).toContain('<Route path="/activeer/begeleid" component={AssistedQuickActivate} />');
    const source = read("client/src/pages/QuickActivate.tsx");
    expect(source).toContain("const [staffAllowed, setStaffAllowed] = useState(false)");
    expect(source).toContain("await getAssistedSession(controller.signal)");
    expect(source).toContain("if (!session.assistedAllowed)");
    expect(source).toContain("assisted && !staffAllowed");
    expect(source).toContain("Inloggen als medewerker");
  });
});
