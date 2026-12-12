import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { describe, expect, it, vi } from "vitest";

// Runs the actual page TSX and pure return helper. Hook doubles expose the real
// rendered elements/handlers without a DOM, network, database or provider config.
// This proves wiring and state transitions, not browser layout or React scheduling.
const root = resolve(import.meta.dirname, "..");
const requireLocal = createRequire(resolve(root, "package.json"));
const ts = requireLocal("typescript");
const jsxRuntime = requireLocal("react/jsx-runtime");

function evaluate(file: string, imports: Record<string, any> = {}, globals: Record<string, any> = {}) {
  const exports: Record<string, any> = {};
  const js = ts.transpileModule(readFileSync(resolve(root, file), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(js, {
    exports, Error, URLSearchParams,
    fetch: () => { throw new Error("Network forbidden in UI fixture"); },
    require(name: string) {
      if (name === "react/jsx-runtime") return jsxRuntime;
      if (Object.hasOwn(imports, name)) return imports[name];
      throw new Error(`Blocked import: ${name}`);
    },
    ...globals,
  }, { filename: resolve(root, file) });
  return exports;
}

function hooksHarness() {
  const slots: any[] = [];
  let cursor = 0;
  let dirty = false;
  let effects: (() => void)[] = [];
  return {
    hooks: {
      useState(initial: any) {
        const i = cursor++;
        if (!(i in slots)) slots[i] = typeof initial === "function" ? initial() : initial;
        return [slots[i], (value: any) => {
          const next = typeof value === "function" ? value(slots[i]) : value;
          if (!Object.is(next, slots[i])) { slots[i] = next; dirty = true; }
        }];
      },
      useRef(initial: any) {
        const i = cursor++;
        if (!(i in slots)) slots[i] = { current: initial };
        return slots[i];
      },
      useEffect(fn: () => any, deps: any[]) {
        const i = cursor++;
        const previous = slots[i];
        if (!previous || deps.some((dep, j) => !Object.is(dep, previous.deps[j]))) {
          effects.push(() => { previous?.cleanup?.(); slots[i] = { deps, cleanup: fn() }; });
        }
      },
    },
    render(fn: () => any) {
      let tree: any;
      for (let attempt = 0; attempt < 20; attempt++) {
        cursor = 0; effects = []; dirty = false;
        tree = fn();
        effects.forEach(effect => effect());
        if (!dirty) return tree;
      }
      throw new Error("Non-converging component fixture");
    },
    unmount() { slots.forEach(slot => slot?.cleanup?.()); },
  };
}

function all(node: any, predicate: (node: any) => boolean, out: any[] = []): any[] {
  if (Array.isArray(node)) node.forEach(item => all(item, predicate, out));
  else if (node && typeof node === "object" && "props" in node) {
    if (predicate(node)) out.push(node);
    all(node.props.children, predicate, out);
  }
  return out;
}
function text(node: any): string {
  if (Array.isArray(node)) return node.map(text).join("");
  if (node == null || typeof node === "boolean") return "";
  return typeof node === "object" ? text(node.props?.children) : String(node);
}

const property = { id: 180001, customerId: null, street: "Synthetisch", houseNumber: "1", postalCode: "9999 ZZ", city: "Test" };
const successTitle = "Bedankt! Digitaal Premium is actief.";
function setup(options: any = {}) {
  const h = hooksHarness();
  const helper = evaluate("client/src/lib/moneybirdReturn.ts");
  const storage = new Map<string, string>();
  if (options.storedId !== undefined) storage.set(helper.CHECKOUT_PROPERTY_KEY, options.storedId);
  const sessionStorage = {
    getItem: vi.fn((key: string) => { if (options.storageThrows) throw new Error("Storage denied"); return storage.get(key) ?? null; }),
    setItem: vi.fn((key: string, value: string) => { if (options.storageThrows) throw new Error("Storage denied"); storage.set(key, value); }),
    removeItem: vi.fn((key: string) => { if (options.storageThrows) throw new Error("Storage denied"); storage.delete(key); }),
  };
  const auth = options.auth ?? { isAuthenticated: true, loading: false, user: { id: 1, name: "Synthetic" } };
  const gate = options.gate ?? { data: true, isLoading: false, error: null };
  const properties = options.properties ?? { data: [property], isLoading: false, error: null };
  const verification = {
    isPending: false, data: options.staleData, error: null,
    mutateAsync: vi.fn(async () => options.result ?? { propertyId: property.id, status: "pending_payment" }),
    ...options.verification,
  };
  const createCheckout = vi.fn(() => { throw new Error("Bedankpagina mag geen checkout starten"); });
  const invalidations = { properties: vi.fn(), subscriptions: vi.fn() };
  const queryOptions: any = {};
  const trpc = {
    subscriptions: {
      moneybirdPilotAvailable: { useQuery: (_: any, opts: any) => { queryOptions.gate = opts; return gate; } },
      verifyMoneybirdNativeCheckout: { useMutation: () => verification },
      createMoneybirdCheckoutRequest: { useMutation: createCheckout },
    },
    properties: { myProperties: { useQuery: (_: any, opts: any) => { queryOptions.properties = opts; return properties; } } },
    useUtils: () => ({ properties: { myProperties: { invalidate: invalidations.properties } }, subscriptions: { listMine: { invalidate: invalidations.subscriptions } } }),
  };
  const listeners = new Map<string, Set<(event: any) => void>>();
  const location = { search: options.search ?? "?woning=180001", href: "/abonnementen/bedankt", replace: vi.fn(), assign: vi.fn() };
  const window = {
    location, sessionStorage,
    addEventListener(name: string, handler: (event: any) => void) { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name)!.add(handler); },
    removeEventListener(name: string, handler: (event: any) => void) { listeners.get(name)?.delete(handler); },
  };
  const icons = new Proxy({}, { get: () => () => null });
  const { default: SubscriptionThanks } = evaluate("client/src/pages/SubscriptionThanks.tsx", {
    react: h.hooks, "lucide-react": icons,
    "../hooks/useAuth": { useAuth: () => auth }, "../lib/trpc": { trpc },
    "../lib/moneybirdReturn": helper,
    "../../../shared/legalConfig": { CURRENT_LEGAL_FOOTER: "Synthetic legal footer" },
  }, { window, location, sessionStorage });
  let tree: any;
  const render = () => tree = h.render(SubscriptionThanks);
  render();
  return {
    render, tree: () => tree, verification, createCheckout, auth, gate, properties, queryOptions, invalidations, storage, sessionStorage,
    content: () => text(tree),
    links: () => all(tree, n => n.type === "a").map(n => n.props.href),
    manual: () => all(tree, n => n.type === "button" && /controleer|controleren|opnieuw/i.test(text(n)))[0],
    async settle() { for (let i = 0; i < 6; i++) await Promise.resolve(); render(); },
    dispatch(name: string, event = {}) { listeners.get(name)?.forEach(handler => handler(event)); render(); },
    unmount: h.unmount,
    listeners,
  };
}

function expectNotSuccess(s: ReturnType<typeof setup>) {
  expect(s.content()).not.toContain(successTitle);
  expect(s.createCheckout).not.toHaveBeenCalled();
}
function expectPrice(s: ReturnType<typeof setup>) {
  expect(s.content()).toContain("€9,95");
  expect(s.content()).toMatch(/per maand/);
  expect(s.content()).toMatch(/incl(?:usief|\.)?\s*btw/i);
}

// The helper is evaluated, not mocked, so parser/security changes reach page tests.
describe("Moneybird checkout return helper — actual pure module", () => {
  it("defines stable paths/storage keys and emits a local property-specific return URL", () => {
    const helper = evaluate("client/src/lib/moneybirdReturn.ts");
    expect(helper.MONEYBIRD_THANKS_PATH).toBe("/abonnementen/bedankt");
    expect(helper.CHECKOUT_PROPERTY_KEY).toBe("comfortabel-checkout-property");
    expect(helper.CHECKOUT_RETURN_KEY).toBe("comfortabel-checkout-return");
    expect(helper.checkoutThanksUrl(180001)).toBe("/abonnementen/bedankt?woning=180001");
  });
  it.each([null, undefined, "", "0", "-1", "1.5", "NaN", "Infinity", "broken", "9007199254740992"])("rejects non-positive/unsafe property ID %s", value => {
    expect(evaluate("client/src/lib/moneybirdReturn.ts").parseCheckoutPropertyId(value)).toBeNull();
  });
  it.each(["1", "180001", "9007199254740991"])("accepts positive safe property ID %s", value => {
    expect(evaluate("client/src/lib/moneybirdReturn.ts").parseCheckoutPropertyId(value)).toBe(Number(value));
  });
  it("binds a JSON return marker to the exact user and property for at most two hours", () => {
    const helper = evaluate("client/src/lib/moneybirdReturn.ts");
    const now = 1_800_000_000_000;
    const marker = helper.makeCheckoutReturnMarker(1, 180001, now);
    expect(JSON.parse(marker)).toEqual({ userId: 1, propertyId: 180001, createdAt: now });
    expect(helper.readCheckoutReturnMarker(marker, 1, now)).toBe(180001);
    expect(helper.readCheckoutReturnMarker(marker, 1, now + 2 * 60 * 60 * 1000)).toBe(180001);
    expect(helper.readCheckoutReturnMarker(marker, 1, now + 2 * 60 * 60 * 1000 + 1)).toBeNull();
    expect(helper.readCheckoutReturnMarker(marker, 2, now)).toBeNull();
    expect(helper.readCheckoutReturnMarker(marker, 1, now - 1)).toBeNull();
  });
  it.each([
    null, "180001", "broken", "null", "[]", "{}",
    JSON.stringify({ userId: "1", propertyId: 180001, createdAt: 1000 }),
    JSON.stringify({ userId: 1, propertyId: 0, createdAt: 1000 }),
    JSON.stringify({ userId: 1, propertyId: -1, createdAt: 1000 }),
    JSON.stringify({ userId: 1, propertyId: 1.5, createdAt: 1000 }),
    JSON.stringify({ userId: 1, propertyId: 9007199254740992, createdAt: 1000 }),
    JSON.stringify({ userId: 1, propertyId: 180001, createdAt: "1000" }),
  ])("rejects malformed or invalid marker %s", marker => {
    expect(evaluate("client/src/lib/moneybirdReturn.ts").readCheckoutReturnMarker(marker, 1, 1000)).toBeNull();
  });

});

describe("SubscriptionThanks actual TSX — server-evidenced, property-specific return", () => {
  it("verifies on mount once, never starts checkout, and keeps the monthly VAT-inclusive price visible", async () => {
    const s = setup(); await s.settle(); s.render(); s.render();
    expect(s.verification.mutateAsync.mock.calls).toEqual([[{ propertyId: property.id }]]);
    expectNotSuccess(s); expectPrice(s);
  });

  it("renders the success title and both destination links only after matching active server evidence", async () => {
    let resolveVerification!: (result: any) => void;
    const s = setup({ verification: { mutateAsync: vi.fn(() => new Promise(resolve => { resolveVerification = resolve; })) } });
    expectNotSuccess(s);
    resolveVerification({ propertyId: property.id, status: "active" }); await s.settle();
    expect(all(s.tree(), n => n.type === "h1").map(text)).toContain(successTitle);
    expect(s.links()).toContain(`/mijn/woning/${property.id}`);
    expect(s.links()).toContain("/mijn");
    expect(s.createCheckout).not.toHaveBeenCalled(); expectPrice(s);
  });

  it.each(["pending_payment", "pending_mandate", "pending_contract", "not_started"])("%s is not success and permits a deliberate recheck", async status => {
    const s = setup({ result: { propertyId: property.id, status } }); await s.settle();
    expectNotSuccess(s); expectPrice(s);
    expect(s.manual()).toBeDefined(); expect(s.manual().props.disabled).toBeFalsy();
    await s.manual().props.onClick(); await s.settle();
    expect(s.verification.mutateAsync).toHaveBeenCalledTimes(2); expectNotSuccess(s);
  });

  it.each([999, "180001", undefined])("active server evidence for wrong/malformed property %s never activates this property", async propertyId => {
    const s = setup({ result: { propertyId, status: "active" } }); await s.settle(); expectNotSuccess(s);
  });

  it.each([
    { name: "signed out", auth: { isAuthenticated: false, loading: false, user: null } },
    { name: "authentication loading", auth: { isAuthenticated: false, loading: true, user: null } },
    { name: "pilot loading", gate: { data: true, isLoading: true } },
    { name: "pilot closed", gate: { data: false, isLoading: false } },
    { name: "pilot error with cached true", gate: { data: true, isLoading: false, error: new Error("SYNTHETIC_GATE_ERROR") } },
    { name: "properties loading", properties: { data: [property], isLoading: true } },
    { name: "properties error with cached property", properties: { data: [property], isLoading: false, error: new Error("SYNTHETIC_PROPERTIES_ERROR") } },
    { name: "unknown property", properties: { data: [], isLoading: false } },
  ])("$name blocks all verification, even with cached active mutation data", async options => {
    const s = setup({ ...options, staleData: { propertyId: property.id, status: "active" } });
    s.dispatch("focus");
    if (s.manual()) await s.manual().props.onClick();
    await s.settle();
    expect(s.verification.mutateAsync).not.toHaveBeenCalled(); expectNotSuccess(s); expectPrice(s);
    if (options.auth || options.gate) expect(s.queryOptions.properties.enabled).toBe(false);
    if (options.auth) expect(s.queryOptions.gate.enabled).toBe(false);
  });

  it("a rejected verification promise shows an alert, never success, and releases the retry guard", async () => {
    const s = setup({ verification: { mutateAsync: vi.fn().mockRejectedValue(new Error("SYNTHETIC_VERIFY_ERROR")) } });
    await s.settle();
    expectNotSuccess(s);
    expect(all(s.tree(), n => n.props.role === "alert").length).toBeGreaterThan(0);
    expect(s.manual().props.disabled).toBeFalsy();
    await s.manual().props.onClick(); await s.settle();
    expect(s.verification.mutateAsync).toHaveBeenCalledTimes(2); expectNotSuccess(s);
  });

  it("uses URL property in preference to a different owned storage property", async () => {
    const s = setup({ storedId: "180002", properties: { data: [property, { ...property, id: 180002 }], isLoading: false } });
    await s.settle(); expect(s.verification.mutateAsync.mock.calls).toEqual([[{ propertyId: property.id }]]);
  });

  it("uses a valid owned stored property when no URL property exists", async () => {
    const s = setup({ search: "", storedId: "180001" }); await s.settle();
    expect(s.verification.mutateAsync.mock.calls).toEqual([[{ propertyId: property.id }]]);
  });

  it("does not silently choose the first owned property when query and storage are missing", async () => {
    const s = setup({ search: "" }); await s.settle();
    expect(s.verification.mutateAsync).not.toHaveBeenCalled(); expectNotSuccess(s); expectPrice(s);
  });

  it.each(["0", "-1", "1.5", "Infinity", "broken", "9007199254740992"])("invalid URL property %s cannot trigger verification", async value => {
    const s = setup({ search: `?woning=${encodeURIComponent(value)}` }); await s.settle();
    expect(s.verification.mutateAsync).not.toHaveBeenCalled(); expectNotSuccess(s);
  });

  it("a valid but foreign URL ID cannot fall back to an owned storage ID or cached active data", async () => {
    const s = setup({ search: "?woning=999", storedId: "180001", staleData: { propertyId: property.id, status: "active" } });
    await s.settle(); expect(s.verification.mutateAsync).not.toHaveBeenCalled(); expectNotSuccess(s);
  });

  it.each(["?woning=180001&paid=true&status=active&success=1", "?paid=true&status=active&success=1"])("forged paid/success query is never payment evidence: %s", async search => {
    const s = setup({ search }); await s.settle(); expectNotSuccess(s);
    expect(s.verification.mutateAsync).toHaveBeenCalledTimes(search.includes("woning=") ? 1 : 0);
  });

  it("storage access failures do not block a valid URL-based verification", async () => {
    const s = setup({ storageThrows: true, result: { propertyId: property.id, status: "active" } }); await s.settle();
    expect(s.verification.mutateAsync.mock.calls).toEqual([[{ propertyId: property.id }]]);
    expect(s.content()).toContain(successTitle);
  });

  it("storage access failures without a URL never select an arbitrary owned property", async () => {
    const s = setup({ storageThrows: true, search: "" }); await s.settle();
    expect(s.verification.mutateAsync).not.toHaveBeenCalled(); expectNotSuccess(s);
  });

  it("same-render manual/focus double-checks share a ref guard until the pending verification settles", async () => {
    let resolveVerification!: (result: any) => void;
    const s = setup({ verification: { mutateAsync: vi.fn(() => new Promise(resolve => { resolveVerification = resolve; })) } });
    const manual = s.manual(); expect(manual).toBeDefined();
    await manual.props.onClick(); s.dispatch("focus"); s.dispatch("focus"); s.render();
    expect(s.verification.mutateAsync.mock.calls).toEqual([[{ propertyId: property.id }]]);
    expect(s.manual().props.disabled).toBeTruthy(); expectNotSuccess(s);
    resolveVerification({ propertyId: property.id, status: "pending_payment" }); await s.settle();
    expect(s.manual().props.disabled).toBeFalsy();
    s.dispatch("focus"); expect(s.verification.mutateAsync).toHaveBeenCalledTimes(2);
    resolveVerification({ propertyId: property.id, status: "pending_mandate" }); await s.settle(); expectNotSuccess(s);
  });

  it("unmount removes the focus listener and cannot start another verification", async () => {
    const s = setup(); await s.settle();
    s.unmount(); s.dispatch("focus");
    expect(s.verification.mutateAsync).toHaveBeenCalledOnce();
    expect(s.listeners.get("focus")?.size ?? 0).toBe(0);
  });
  it("pending responses never invalidate premium queries; matching active evidence does", async () => {
    const s = setup(); await s.settle();
    expect(s.invalidations.properties).not.toHaveBeenCalled();
    expect(s.invalidations.subscriptions).not.toHaveBeenCalled();
    s.verification.mutateAsync.mockResolvedValue({ propertyId: property.id, status: "active" });
    await s.manual().props.onClick(); await s.settle();
    expect(s.invalidations.properties).toHaveBeenCalledOnce();
    expect(s.invalidations.subscriptions).toHaveBeenCalledOnce();
  });

  it("ignores an old user's active response after authentication changes, including when property data was cached", async () => {
    const resolvers: ((result: any) => void)[] = [];
    const s = setup({ verification: { mutateAsync: vi.fn(() => new Promise(resolve => { resolvers.push(resolve); })) } });
    s.auth.user = { id: 2, name: "Other synthetic user" }; s.render();
    expect(resolvers).toHaveLength(2);
    resolvers[0]({ propertyId: property.id, status: "active" }); await s.settle();
    expectNotSuccess(s);
    expect(s.invalidations.properties).not.toHaveBeenCalled();
    expect(s.invalidations.subscriptions).not.toHaveBeenCalled();
  });

  it("does not keep a verified success when the authenticated user changes", async () => {
    const s = setup({ result: { propertyId: property.id, status: "active" } }); await s.settle();
    expect(s.content()).toContain(successTitle);
    s.verification.mutateAsync.mockImplementation(() => new Promise(() => {}));
    s.auth.user = { id: 2, name: "Other synthetic user" }; s.render();
    expectNotSuccess(s);
  });

  it("ignores an active response for a previously selected property after the selection changes", async () => {
    const resolvers: ((result: any) => void)[] = [];
    const s = setup({
      properties: { data: [property, { ...property, id: 180002 }], isLoading: false },
      verification: { mutateAsync: vi.fn(() => new Promise(resolve => { resolvers.push(resolve); })) },
    });
    const select = all(s.tree(), n => n.type === "select")[0];
    select.props.onChange({ target: { value: "180002" } }); s.render();
    expect(resolvers).toHaveLength(2);
    resolvers[0]({ propertyId: property.id, status: "active" }); await s.settle();
    expectNotSuccess(s);
    expect(s.invalidations.properties).not.toHaveBeenCalled();
    expect(s.invalidations.subscriptions).not.toHaveBeenCalled();
  });

  it("manual double-click and focus after a completed mount check share one new in-flight request", async () => {
    const s = setup(); await s.settle();
    let resolveManual!: (result: any) => void;
    s.verification.mutateAsync.mockImplementation(() => new Promise(resolve => { resolveManual = resolve; }));
    const button = s.manual();
    button.props.onClick(); button.props.onClick(); s.dispatch("focus");
    expect(s.verification.mutateAsync.mock.calls).toEqual([[{ propertyId: property.id }], [{ propertyId: property.id }]]);
    expect(s.manual().props.disabled).toBeTruthy();
    resolveManual({ propertyId: property.id, status: "pending_contract" }); await s.settle();
    expect(s.manual().props.disabled).toBeFalsy(); expectNotSuccess(s);
  });

  it("a missing target requires deliberate own-property selection even when there is only one own property", async () => {
    const s = setup({ search: "" }); await s.settle();
    expect(s.verification.mutateAsync).not.toHaveBeenCalled();
    const select = all(s.tree(), n => n.type === "select")[0];
    expect(select.props.value).toBe("");
    select.props.onChange({ target: { value: "180001" } }); s.render(); await s.settle();
    expect(s.verification.mutateAsync.mock.calls).toEqual([[{ propertyId: property.id }]]); expectNotSuccess(s);
  });

});
