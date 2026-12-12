import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { describe, expect, it, vi } from "vitest";

// Execute the real Pricing TSX and its handlers with deterministic hook doubles.
// No browser/DOM, server imports, network, database, provider, or environment access.
// These tests prove wiring and adjacent React elements, not viewport layout or React scheduling.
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
    require(name: string) {
      if (name === "react/jsx-runtime") return jsxRuntime;
      if (Object.hasOwn(imports, name)) return imports[name];
      throw new Error(`Blocked import: ${name}`);
    },
    ...globals,
  }, { filename: resolve(root, file) });
  return exports;
}

const constants = evaluate("shared/const.ts");
const credits = evaluate("shared/credits.ts");
const moneybirdReturn = evaluate("client/src/lib/moneybirdReturn.ts");
const brand = evaluate("client/src/lib/brand.ts");

function hooksHarness() {
  const slots: any[] = [];
  let cursor = 0;
  let effects: (() => void)[] = [];
  return {
    hooks: {
      useState(initial: any) {
        const i = cursor++;
        if (!(i in slots)) slots[i] = typeof initial === "function" ? initial() : initial;
        return [slots[i], (value: any) => { slots[i] = typeof value === "function" ? value(slots[i]) : value; }];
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
      cursor = 0; effects = [];
      const tree = fn();
      effects.forEach(effect => effect());
      return tree;
    },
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
function directChild(children: any, target: any): boolean {
  return children === target || (Array.isArray(children) && children.some(child => directChild(child, target)));
}

const property = { id: 180001, customerId: null, street: "Synthetisch", houseNumber: "1", postalCode: "9999 ZZ", city: "Test" };
function setup(options: any = {}) {
  const h = hooksHarness();
  const storage = new Map<string, string>(options.storedId === undefined ? [] : [["comfortabel-checkout-property", options.storedId]]);
  if (options.returnId !== undefined) storage.set(moneybirdReturn.CHECKOUT_RETURN_KEY, moneybirdReturn.makeCheckoutReturnMarker(options.returnUserId ?? 1, options.returnId, options.returnCreatedAt ?? Date.now()));
  if (options.rawReturnMarker !== undefined) storage.set(moneybirdReturn.CHECKOUT_RETURN_KEY, options.rawReturnMarker);
  const sessionStorage = {
    getItem: vi.fn((key: string) => { if (options.storageThrows) throw new Error("Storage denied"); return storage.get(key) ?? null; }),
    setItem: vi.fn((key: string, value: string) => { if (options.storageThrows) throw new Error("Storage denied"); storage.set(key, value); }),
    removeItem: vi.fn((key: string) => { if (options.storageThrows) throw new Error("Storage denied"); storage.delete(key); }),
  };
  const listeners = new Map<string, Set<(event: any) => void>>();
  const location = { href: "/abonnementen", search: "", assign: vi.fn(), replace: vi.fn() };
  const auth = options.auth ?? { isAuthenticated: true, user: { id: 1, name: "Synthetic" }, logout: vi.fn() };
  const gate = options.gate ?? { data: true, isLoading: false, error: null };
  const properties = options.properties ?? { data: [property], isLoading: false, error: null };
  const checkout = { isPending: false, mutateAsync: vi.fn(async () => ({ checkoutUrl: "https://payment.invalid/synthetic" })), ...options.checkout };
  const verification = { data: undefined, isPending: false, error: null, mutate: vi.fn(), ...options.verification };
  const invalidations = { properties: vi.fn(), subscriptions: vi.fn() };
  let verificationOptions: any;
  const queryOptions: any = {};
  const trpc = {
    subscriptions: {
      moneybirdPilotAvailable: { useQuery: (_: any, opts: any) => { queryOptions.gate = opts; return gate; } },
      createMoneybirdCheckoutRequest: { useMutation: () => checkout },
      verifyMoneybirdNativeCheckout: { useMutation: (opts: any) => { verificationOptions = opts; return verification; } },
    },
    properties: { myProperties: { useQuery: (_: any, opts: any) => { queryOptions.properties = opts; return properties; } } },
    useUtils: () => ({ properties: { myProperties: { invalidate: invalidations.properties } }, subscriptions: { listMine: { invalidate: invalidations.subscriptions } } }),
  };
  const icons = Object.fromEntries(["Building2", "ArrowRight", "Check", "X", "Star", "FileText", "Wrench", "ClipboardCheck"].map(name => [name, () => null]));
  const { default: Pricing } = evaluate("client/src/pages/Pricing.tsx", {
    react: h.hooks, "lucide-react": icons, "../hooks/useAuth": { useAuth: () => auth }, "../lib/trpc": { trpc },
    "@shared/const": constants, "../../../shared/credits": credits,
    "@/lib/brand": brand,
    "../../../shared/legalConfig": { CURRENT_LEGAL_FOOTER: "Synthetic footer" },
    "../lib/moneybirdReturn": moneybirdReturn,
    "../../../shared/serviceArea": { STANDARD_SERVICE_AREA_TEXT: "Synthetic service area" },
  }, { sessionStorage, window: {
    location, sessionStorage,
    addEventListener: (name: string, handler: (event: any) => void) => { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name)!.add(handler); },
    removeEventListener: (name: string, handler: (event: any) => void) => { listeners.get(name)?.delete(handler); },
  } });
  let tree: any;
  const render = () => tree = h.render(Pricing);
  render();
  const ctas = () => all(tree, n => n.type === "button" && /Start maandabonnement|Digitaal Premium starten|Inloggen om te starten|Maandabonnement voorbereiden|Even geduld|Digitaal Premium actief/.test(text(n)));
  const select = () => all(tree, n => n.type === "select")[0];
  const manualVerify = () => all(tree, n => n.type === "button" && /^(Controleer betaling|Betaling controleren…)$/.test(text(n)))[0];
  return {
    render, ctas, select, manualVerify, tree: () => tree, location, checkout, verification, storage, sessionStorage, auth, properties, gate, queryOptions, invalidations,
    verifySuccess(result: any) { verificationOptions.onSuccess(result); },
    dispatch(name: string, event = {}) { listeners.get(name)?.forEach(handler => handler(event)); render(); },
    nearCta(index: number) { return all(tree, n => directChild(n.props.children, ctas()[index]))[0]; },
    async click(index = 0) { const button = ctas()[index]; if (!button.props.disabled) await button.props.onClick(); render(); },
  };
}

function expectBothFeedback(s: ReturnType<typeof setup>, role: string, message: string) {
  expect(s.ctas()).toHaveLength(2);
  for (let i = 0; i < 2; i++) {
    expect(all(s.nearCta(i), n => n.props.role === role).some(n => text(n).includes(message))).toBe(true);
  }
}

describe("Pricing actual TSX — property-only checkout and visible feedback", () => {
  it.each([0, 1])("CTA %i starts exactly one property-only request for a null-customer property", async index => {
    const s = setup();
    expect(s.checkout.mutateAsync).not.toHaveBeenCalled(); // No automatic checkout.
    await s.click(index);
    expect(s.checkout.mutateAsync.mock.calls).toEqual([[{ propertyId: 180001 }]]);
    expect(s.location.assign.mock.calls).toEqual([["https://payment.invalid/synthetic"]]);
    expect(s.storage.get("comfortabel-checkout-property")).toBe("180001");
    expect(moneybirdReturn.readCheckoutReturnMarker(s.storage.get(moneybirdReturn.CHECKOUT_RETURN_KEY), 1)).toBe(180001);
  });

  it("double click across both CTAs cannot create a second request and immediately shows loading", async () => {
    let resolveCheckout!: (value: any) => void;
    const pending = new Promise(resolve => { resolveCheckout = resolve; });
    const s = setup({ checkout: { mutateAsync: vi.fn(() => pending) } });
    const firstButton = s.ctas()[0]; const secondButton = s.ctas()[1];
    const first = firstButton.props.onClick();
    await secondButton.props.onClick(); // Same render: the ref must guard before React/query state updates.
    s.render();
    expect(s.checkout.mutateAsync.mock.calls).toEqual([[{ propertyId: 180001 }]]);
    expect(s.ctas().every(b => b.props.disabled && b.props["aria-busy"])).toBe(true);
    expect(text(s.ctas()[0])).toBe("Maandabonnement voorbereiden…");
    expect(text(s.ctas()[1])).toBe("Even geduld…");
    expect(s.select().props.disabled).toBe(true);
    expect(s.storage.has(moneybirdReturn.CHECKOUT_RETURN_KEY)).toBe(false);
    s.dispatch("pageshow", { persisted: false });
    expect(s.ctas().every(b => b.props.disabled)).toBe(true);
    resolveCheckout({ checkoutUrl: "https://payment.invalid/synthetic" }); await first;
  });

  it("checkout failure is adjacent to BOTH CTAs and releases the retry guard", async () => {
    const s = setup({ checkout: { mutateAsync: vi.fn().mockRejectedValue(new Error("SYNTHETIC_CHECKOUT_ERROR")) } });
    await s.click();
    expectBothFeedback(s, "alert", "SYNTHETIC_CHECKOUT_ERROR");
    expect(s.location.assign).not.toHaveBeenCalled();
    expect(s.storage.has(moneybirdReturn.CHECKOUT_RETURN_KEY)).toBe(false);
    expect(s.ctas().every(b => !b.props.disabled && !b.props["aria-busy"])).toBe(true);
    await s.click(1); expect(s.checkout.mutateAsync).toHaveBeenCalledTimes(2);
  });

  it.each([undefined, "999", "-1", "Infinity", "1.5", "broken"])("remembered ID %s only falls back to an API-owned property", async storedId => {
    const s = setup({ storedId });
    expect(s.select().props.value).toBe(180001);
    await s.click();
    expect(s.checkout.mutateAsync.mock.calls).toEqual([[{ propertyId: 180001 }]]);
  });

  it.each([undefined, "180001", "999"])("no API property means no mutation, even with storage %s", async storedId => {
    const s = setup({ storedId, properties: { data: [], isLoading: false, error: null } });
    await s.click();
    expect(s.select().props.value).toBe("");
    expect(s.checkout.mutateAsync).not.toHaveBeenCalled();
    expect(s.verification.mutate).not.toHaveBeenCalled();
    expectBothFeedback(s, "alert", "Kies een actief gekoppelde woning");
    expect(s.manualVerify().props.disabled).toBe(true);
  });

  it("keeps valid remembered and explicit property choices, with a deliberate empty choice blocking checkout", async () => {
    const second = { ...property, id: 180002 };
    const s = setup({ storedId: "180002", properties: { data: [property, second], isLoading: false } });
    expect(s.select().props.value).toBe(180002);
    s.select().props.onChange({ target: { value: "" } }); s.render();
    expect(s.select().props.value).toBe(""); await s.click();
    expect(s.checkout.mutateAsync).not.toHaveBeenCalled();
    s.select().props.onChange({ target: { value: "180001" } }); s.render();
    expect(all(s.tree(), n => n.props.role === "alert")).toHaveLength(0);
    expect(s.storage.get("comfortabel-checkout-property")).toBe("180002");
    await s.click(); expect(s.checkout.mutateAsync.mock.calls).toEqual([[{ propertyId: 180001 }]]);
  });

  it("storage errors do not prevent checkout", async () => {
    const s = setup({ storageThrows: true }); await s.click();
    expect(s.checkout.mutateAsync.mock.calls).toEqual([[{ propertyId: 180001 }]]);
  });

  it.each([
    { gate: { data: false, isLoading: false }, role: "status", message: "De persoonlijke betaalpilot is momenteel niet beschikbaar." },
    { gate: { isLoading: true }, role: "status", message: "Betaalpilot laden…" },
    { gate: { data: true, isLoading: false, error: new Error("SYNTHETIC_GATE_ERROR") }, role: "alert", message: "De beschikbaarheid van de betaalpilot kon niet worden geladen." },
  ])("pilot gate state blocks both checkout and verification with accurate feedback: $message", async ({ gate, role, message }) => {
    const s = setup({ gate });
    expectBothFeedback(s, role, message);
    expect(s.ctas().every(b => b.props.disabled)).toBe(true);
    await s.ctas()[0].props.onClick(); // Also prove the handler gate, not just native disabled behavior.
    expect(s.checkout.mutateAsync).not.toHaveBeenCalled();
    expect(s.verification.mutate).not.toHaveBeenCalled();
    expect(s.queryOptions.properties.enabled).toBe(false);
  });

  it.each([
    { query: { isLoading: true }, role: "status", message: "Woningen laden…" },
    { query: { data: [property], isLoading: false, error: new Error("SYNTHETIC_PROPERTIES_ERROR") }, role: "alert", message: "Uw woningen konden niet worden geladen." },
  ])("property query blocks requests and shows feedback beside both CTAs: $message", async ({ query, role, message }) => {
    const s = setup({ properties: query });
    expectBothFeedback(s, role, message);
    expect(s.ctas().every(b => b.props.disabled)).toBe(true);
    await s.ctas()[0].props.onClick();
    s.manualVerify().props.onClick();
    expect(s.checkout.mutateAsync).not.toHaveBeenCalled();
    expect(s.verification.mutate).not.toHaveBeenCalled();
  });

  it("auto, focus and manual verification all send propertyId only for a null-customer property", () => {
    const s = setup();
    expect(s.verification.mutate.mock.calls).toEqual([[{ propertyId: 180001 }]]);
    s.dispatch("focus");
    expect(s.manualVerify().props.disabled).toBe(false); s.manualVerify().props.onClick();
    expect(s.verification.mutate).toHaveBeenCalledTimes(3);
    expect(s.verification.mutate.mock.calls.every(([payload]: any[]) => Object.keys(payload).join() === "propertyId" && payload.propertyId === 180001)).toBe(true);
    expect(s.checkout.mutateAsync).not.toHaveBeenCalled();
  });

  it("property change replaces the focus listener and verifies only the selected API property", () => {
    const s = setup({ properties: { data: [property, { ...property, id: 180002 }], isLoading: false } });
    s.select().props.onChange({ target: { value: "180002" } }); s.render();
    expect(s.verification.mutate).toHaveBeenLastCalledWith({ propertyId: 180002 });
    s.verification.mutate.mockClear(); s.dispatch("focus");
    expect(s.verification.mutate.mock.calls).toEqual([[{ propertyId: 180002 }]]);
  });

  it("verifiedActive is property-specific, keeps the gate and invalidates only after active server evidence", async () => {
    const s = setup({ verification: { data: { propertyId: 180001, status: "active" } } });
    expect(s.ctas().every(b => b.props.disabled && text(b) === "Digitaal Premium actief")).toBe(true);
    expect(s.location.replace).not.toHaveBeenCalled(); // Active status alone is not a browser-return marker.
    await s.ctas()[0].props.onClick(); expect(s.checkout.mutateAsync).not.toHaveBeenCalled();
    s.verifySuccess({ status: "pending_payment" }); expect(s.invalidations.properties).not.toHaveBeenCalled();
    s.verifySuccess({ status: "active" }); expect(s.invalidations.properties).toHaveBeenCalledOnce(); expect(s.invalidations.subscriptions).toHaveBeenCalledOnce();
    expect(setup({ verification: { data: { propertyId: 999, status: "active" } } }).ctas().every(b => !b.props.disabled)).toBe(true);
  });

  it("browser back from bfcache routes the completed checkout to thanks and never starts a second checkout", async () => {
    const s = setup(); await s.click();
    expect(s.ctas().every(b => b.props.disabled)).toBe(true);
    expect(s.location.replace).not.toHaveBeenCalled();
    s.dispatch("pageshow", { persisted: true });
    expect(s.location.replace.mock.calls).toEqual([["/abonnementen/bedankt?woning=180001"]]);
    expect(s.storage.has(moneybirdReturn.CHECKOUT_RETURN_KEY)).toBe(false);
    expect(s.checkout.mutateAsync).toHaveBeenCalledOnce();
    s.dispatch("pageshow", { persisted: true });
    expect(s.location.replace).toHaveBeenCalledOnce();
    expect(s.checkout.mutateAsync).toHaveBeenCalledOnce();
  });

  it("bfcache without a completed-checkout marker preserves ordinary retry behavior", async () => {
    const s = setup(); await s.click(); s.storage.delete(moneybirdReturn.CHECKOUT_RETURN_KEY);
    s.dispatch("pageshow", { persisted: true });
    expect(s.location.replace).not.toHaveBeenCalled();
    expect(s.ctas().every(b => !b.props.disabled)).toBe(true);
    await s.click(1); expect(s.checkout.mutateAsync).toHaveBeenCalledTimes(2);
  });

  it("an in-flight mutation is not unlocked by bfcache pageshow", () => {
    const s = setup({ checkout: { isPending: true } });
    s.dispatch("pageshow", { persisted: true });
    expect(s.ctas().every(b => b.props.disabled)).toBe(true);
  });

  it("signed-out CTA preserves existing login behavior without mutation or verification", async () => {
    const s = setup({ auth: { isAuthenticated: false, user: null, logout: vi.fn() } });
    await s.click(); expect(s.location.href).toBe("/login");
    expect(s.checkout.mutateAsync).not.toHaveBeenCalled(); expect(s.verification.mutate).not.toHaveBeenCalled();
  });
});


describe("Pricing actual TSX — scoped checkout return navigation", () => {
  it("mount consumes a current-user owned-property marker once and only replaces with a local thanks URL", () => {
    const s = setup({ returnId: 180001 });
    expect(s.location.replace.mock.calls).toEqual([["/abonnementen/bedankt?woning=180001"]]);
    expect(s.storage.has(moneybirdReturn.CHECKOUT_RETURN_KEY)).toBe(false);
    expect(s.checkout.mutateAsync).not.toHaveBeenCalled();
    s.render(); s.dispatch("pageshow", { persisted: true });
    expect(s.location.replace).toHaveBeenCalledOnce();
  });

  it("return routing uses the saved owned property, not the currently selected first property", () => {
    const s = setup({ returnId: 180002, properties: { data: [property, { ...property, id: 180002 }], isLoading: false } });
    expect(s.location.replace.mock.calls).toEqual([["/abonnementen/bedankt?woning=180002"]]);
    expect(s.checkout.mutateAsync).not.toHaveBeenCalled();
  });

  it.each([
    { name: "missing marker" },
    { name: "plain property ID instead of marker", rawReturnMarker: "180001" },
    { name: "malformed marker", rawReturnMarker: "broken" },
    { name: "other user's marker", returnId: 180001, returnUserId: 2 },
    { name: "expired marker", returnId: 180001, returnCreatedAt: Date.now() - 2 * 60 * 60 * 1000 - 1000 },
    { name: "future marker", returnId: 180001, returnCreatedAt: Date.now() + 60_000 },
    { name: "foreign property", returnId: 999 },
    { name: "unsafe property", returnId: 9007199254740992 },
    { name: "closed gate", returnId: 180001, gate: { data: false, isLoading: false } },
    { name: "gate error", returnId: 180001, gate: { data: true, isLoading: false, error: new Error("SYNTHETIC_GATE_ERROR") } },
    { name: "properties error", returnId: 180001, properties: { data: [property], isLoading: false, error: new Error("SYNTHETIC_PROPERTIES_ERROR") } },
    { name: "signed out", returnId: 180001, auth: { isAuthenticated: false, user: null } },
    { name: "denied storage", returnId: 180001, storageThrows: true },
  ])("$name never redirects or starts a checkout automatically", options => {
    const s = setup(options); s.dispatch("pageshow", { persisted: true }); s.dispatch("focus");
    expect(s.location.replace).not.toHaveBeenCalled();
    expect(s.checkout.mutateAsync).not.toHaveBeenCalled();
  });

  it("waits for protected property loading before a marker may route the mount", () => {
    const query = { data: undefined as any, isLoading: true, error: null };
    const s = setup({ returnId: 180001, properties: query });
    expect(s.location.replace).not.toHaveBeenCalled();
    query.data = [property]; query.isLoading = false; s.render();
    expect(s.location.replace.mock.calls).toEqual([["/abonnementen/bedankt?woning=180001"]]);
  });

  it("focus and non-persisted pageshow after checkout do not consume a newly written marker too early", async () => {
    const s = setup(); await s.click();
    s.dispatch("focus"); s.dispatch("pageshow", { persisted: false });
    expect(s.location.replace).not.toHaveBeenCalled();
    expect(moneybirdReturn.readCheckoutReturnMarker(s.storage.get(moneybirdReturn.CHECKOUT_RETURN_KEY), 1)).toBe(180001);
    expect(s.checkout.mutateAsync).toHaveBeenCalledOnce();
  });
});
