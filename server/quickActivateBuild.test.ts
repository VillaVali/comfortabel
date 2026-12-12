import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const publicDir = process.env.QUICK_ACTIVATE_PWA_BUILD_DIR || resolve(import.meta.dirname, "../dist/public");
const appSource = readFileSync(resolve(import.meta.dirname, "../client/src/App.tsx"), "utf8");
const apiMethods = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"];

// Execute both generated AMD modules, including the real Workbox router and
// strategies. Only browser primitives (network, CacheStorage and events) are
// simulated; this is not a regex-only check of the Vite configuration.
function generatedWorker() {
  const origin = "https://comfortabel.test";
  const listeners = new Map<string, Array<(event: any) => void>>();
  class WorkerRequest extends Request {
    constructor(input: string | URL | Request, init?: RequestInit) {
      super(typeof input === "string" ? new URL(input, origin) : input, init);
    }
  }
  const cacheEntries = new Map<string, Response>();
  const cacheMatch = vi.fn(async (request: Request | string) => {
    const key = typeof request === "string" ? request : request.url;
    return cacheEntries.get(key)?.clone();
  });
  const cachePut = vi.fn(async () => undefined);
  const caches = {
    open: vi.fn(async () => ({ match: cacheMatch, put: cachePut, keys: async () => [], delete: async () => true })),
    match: vi.fn(async (request: Request | string) => cacheMatch(request)),
    keys: vi.fn(async () => ["api-cache"]),
    delete: vi.fn(async () => true),
  };
  const fetch = vi.fn(async () => new Response("fresh private API result", { status: 200 }));
  class WorkerFetchEvent {
    readonly request: Request;
    response?: Promise<Response>;
    readonly lifetime: Promise<unknown>[] = [];
    constructor(request: Request) { this.request = request; }
    respondWith(response: Promise<Response>) { this.response = response; }
    waitUntil(promise: Promise<unknown>) { this.lifetime.push(promise); void promise.catch(() => undefined); }
  }
  const registrations: Array<{ capture: any; handler: any; method: string }> = [];
  const precache: Array<{ url: string; revision: string | null }> = [];
  const workbox: Record<string, any> = {};
  const context = createContext({
    URL, Request: WorkerRequest, Response, Headers, FetchEvent: WorkerFetchEvent, ExtendableEvent: WorkerFetchEvent,
    AbortController, setTimeout, clearTimeout, console, fetch, caches,
    location: new URL(`${origin}/sw.js`), navigator: { userAgent: "Node Workbox test" },
    registration: { scope: `${origin}/` },
    clients: { claim: async () => undefined },
    skipWaiting: async () => undefined,
    __WB_DISABLE_DEV_LOGS: true,
    addEventListener: (type: string, handler: (event: any) => void) => {
      listeners.set(type, [...(listeners.get(type) ?? []), handler]);
    },
    define: (dependencies: string[], factory: (...modules: any[]) => void) => {
      factory(...dependencies.map(name => name === "exports" ? workbox : workbox));
    },
  });
  runInContext("self = globalThis", context);
  const sw = readFileSync(resolve(publicDir, "sw.js"), "utf8");
  const runtimeName = readdirSync(publicDir).find(name => /^workbox-[\w-]+\.js$/.test(name));
  if (!runtimeName) throw new Error("Generated Workbox runtime missing; run the sanitized build first");
  runInContext(readFileSync(resolve(publicDir, runtimeName), "utf8"), context, { filename: runtimeName });
  const registerRoute = workbox.registerRoute;
  workbox.registerRoute = (capture: any, handler?: any, method = "GET") => {
    registrations.push({ capture, handler, method });
    return registerRoute(capture, handler, method);
  };
  const precacheAndRoute = workbox.precacheAndRoute;
  workbox.precacheAndRoute = (entries: typeof precache, options: any) => {
    precache.push(...entries);
    return precacheAndRoute(entries, options);
  };
  runInContext(sw, context, { filename: "sw.js" });
  async function dispatch(path: string, method = "GET", navigation = false) {
    const request = new WorkerRequest(new URL(path, origin), { method });
    if (navigation) Object.defineProperty(request, "mode", { value: "navigate" });
    const event = new WorkerFetchEvent(request);
    for (const listener of listeners.get("fetch") ?? []) listener(event);
    if (!event.response) return undefined; // Browser network pass-through.
    const response = await event.response;
    await Promise.allSettled(event.lifetime);
    return response;
  }
  return { origin, sw, registrations, precache, workbox, caches, cacheEntries, cacheMatch, cachePut, fetch, dispatch };
}

// This optional artifact suite runs against a real completed build. Source
// contracts below run even in a clean checkout without dist/. Release checks
// must build first, then explicitly run this file via the isolated runner.
const describeBuilt = existsSync(resolve(publicDir, "sw.js")) ? describe : describe.skip;
describeBuilt("Quick activation actual generated service worker", () => {
  it("registers explicit NetworkOnly for every Workbox-supported API method and never caches private responses", async () => {
    const worker = generatedWorker();
    const routes = worker.registrations.filter(route => typeof route.capture === "function");
    expect(routes.map(route => route.method).sort()).toEqual([...apiMethods].sort());
    for (const route of routes) {
      expect(route.handler).toBeInstanceOf(worker.workbox.NetworkOnly);
      expect(route.handler.fetchOptions.cache).toBe("no-store");
      for (const href of [
        `${worker.origin}/api`, `${worker.origin}/api/`,
        `${worker.origin}/api/trpc/auth.me?batch=1`,
        `${worker.origin}/api/quick-activate/requests`,
        `${worker.origin}/api/acquisition/events`,
        "https://other.test/api/resident/private",
      ]) expect(route.capture({ url: new URL(href) })).toBe(true);
      for (const path of ["/apiculture", "/apiary", "/assets/api/logo.png", "/activeer"])
        expect(route.capture({ url: new URL(path, worker.origin) })).toBe(false);
    }
    for (const method of apiMethods) {
      const response = await worker.dispatch("/api/resident/private?user=synthetic", method);
      expect(response?.status).toBe(200);
    }
    expect(worker.fetch).toHaveBeenCalledTimes(apiMethods.length);
    for (const call of worker.fetch.mock.calls as unknown as Array<[Request, RequestInit]>)
      expect(call[1]?.cache).toBe("no-store");
    expect(worker.caches.open).not.toHaveBeenCalled();
    expect(worker.caches.match).not.toHaveBeenCalled();
    expect(worker.cacheMatch).not.toHaveBeenCalled();
    expect(worker.cachePut).not.toHaveBeenCalled();
    // OPTIONS is not supported by Workbox; it must pass through, not hit a cache.
    expect(await worker.dispatch("/api/resident/private", "OPTIONS")).toBeUndefined();
    expect(worker.cacheMatch).not.toHaveBeenCalled();
  });

  it("fails closed offline, including direct API navigations, instead of returning old private data or the app shell", async () => {
    const worker = generatedWorker();
    worker.cacheEntries.set(`${worker.origin}/api/resident/private`, new Response("old private resident data"));
    worker.fetch.mockRejectedValue(new TypeError("Synthetic offline"));
    for (const method of apiMethods)
      await expect(worker.dispatch("/api/resident/private", method)).rejects.toThrow();
    await expect(worker.dispatch("/api/resident/private", "GET", true)).rejects.toThrow();
    await expect(worker.dispatch("/api", "GET", true)).rejects.toThrow();
    expect(worker.caches.open).not.toHaveBeenCalled();
    expect(worker.caches.match).not.toHaveBeenCalled();
    expect(worker.cacheMatch).not.toHaveBeenCalled();
    expect(worker.cachePut).not.toHaveBeenCalled();
  });

  it("retains actual offline hashed assets, app-shell navigation, branding and the unchanged 2 MiB precache ceiling", async () => {
    const worker = generatedWorker();
    const main = worker.precache.find(entry => /^assets\/index-[\w-]+\.js$/.test(entry.url))!;
    expect(main).toBeDefined();
    worker.cacheEntries.set(new URL(main.url, `${worker.origin}/`).href, new Response("offline asset bytes"));
    const index = worker.precache.find(entry => entry.url === "index.html")!;
    worker.cacheEntries.set(`${worker.origin}/index.html?__WB_REVISION__=${index.revision}`, new Response("offline app shell"));
    worker.fetch.mockRejectedValue(new TypeError("Synthetic offline"));
    expect(await (await worker.dispatch(`/${main.url}`))?.text()).toBe("offline asset bytes");
    expect(await (await worker.dispatch("/activeer", "GET", true))?.text()).toBe("offline app shell");
    expect(await (await worker.dispatch("/activeer/begeleid", "GET", true))?.text()).toBe("offline app shell");
    expect(worker.fetch).not.toHaveBeenCalled();
    for (const url of ["brand/comfortabel-logo.png", "icons/comfortabel-logo-192-v2.png", "manifest.webmanifest"])
      expect(worker.precache.some(entry => entry.url === url)).toBe(true);
    for (const name of readdirSync(resolve(publicDir, "assets")).filter(name => name.endsWith(".js"))) {
      expect(statSync(resolve(publicDir, "assets", name)).size).toBeLessThanOrEqual(2 * 1024 * 1024);
      expect(worker.precache.some(entry => entry.url === `assets/${name}`)).toBe(true);
    }
    expect(worker.precache.some(entry => /^\/?api(?:\/|$)/.test(entry.url))).toBe(false);
  });
});

describe("Quick activation route and loading contracts", () => {
  it("retains all 43 named routes plus the fallback in the original order", () => {
    const paths = Array.from(appSource.matchAll(/<Route path="([^"]+)"/g), match => match[1]);
    expect(paths).toEqual([
      "/", "/login", "/registreren", "/wachtwoord-vergeten", "/wachtwoord-reset",
      "/abonnementen/bedankt", "/abonnementen", "/diensten", "/welkom", "/privacy",
      "/algemene-voorwaarden", "/herroepen", "/aanmelden/bedankt", "/aanmelden",
      "/founding-100/bedankt", "/founding-100", "/activeer/bevestigen", "/activeer/begeleid",
      "/activeer", "/lp/:slug", "/admin", "/admin/customers", "/admin/customers/:id",
      "/admin/properties", "/admin/properties/:id", "/admin/inspections/:id", "/admin/users",
      "/admin/control-center", "/admin/aanvragen-woningpaspoort", "/admin/marketing-acquisition",
      "/admin/validatie", "/admin/nulmetingen", "/admin/invoercentrum", "/admin/keten-demo",
      "/admin/importeer-nulmeting", "/mijn", "/mijn/profiel", "/mijn/privacy", "/mijn/credits",
      "/mijn/onboarding", "/mijn/woning/:id", "/mijn/woning/:propertyId/huismeester",
      "/mijn/woning/:propertyId/inspecties/:runId",
    ]);
    expect(appSource).toContain("<Route component={NotFound} />");
    expect(appSource).toContain("<Suspense fallback={<BrandLoadingScreen />}>");
  });

  it("lazy-loads three heavy original pages and keeps acquisition pages free of installation prompts and service shortcuts", () => {
    for (const path of ["./pages/admin/PropertyDetail", "./pages/admin/InspectionImport", "./pages/client/Property"])
      expect(appSource).toContain(`lazy(() => import("${path}"))`);
    expect(appSource).toContain('location === "/activeer" || location.startsWith("/activeer/") || location.startsWith("/lp/")');
    expect(appSource).toContain("{!isAcquisitionRoute && <PwaInstallPrompt />}");
    expect(appSource).toContain('location !== "/abonnementen/bedankt" && !isAcquisitionRoute && <a');
  });
});
