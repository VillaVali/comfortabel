import { afterEach, describe, expect, it, vi } from "vitest";
import { readPilotInviteHash, exchangePilotInvite, confirmActivation } from "../client/src/lib/acquisition";

const invite = "synthetic_header.synthetic_payload.synthetic_signature";
afterEach(() => vi.unstubAllGlobals());
describe("private pilot client transport", () => {
  it("reads only one valid fragment invite", () => {
    expect(readPilotInviteHash(`#invite=${invite}`)).toBe(invite);
    expect(readPilotInviteHash(`#other=x&invite=${invite}`)).toBe(invite);
  });
  it.each(["", "#token=abc", "#invite=abc", `#invite=${invite}&invite=${invite}`,
    "#invite=https://evil.invalid", `#invite=${"a".repeat(2100)}.b.c`, "#invite=a.b.<script>"])
  ("rejects absent, duplicate, invalid or oversized proof %s", hash => {
    expect(readPilotInviteHash(hash)).toBe("");
  });
  it("exchanges using POST JSON and same-origin cookies, never a URL credential", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ status: "authorized" }), { status: 200 }));
    vi.stubGlobal("fetch", fetcher);
    await exchangePilotInvite(invite);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, options] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/quick-activate/pilot/exchange");
    expect(url).not.toContain(invite);
    expect(options.method).toBe("POST"); expect(options.credentials).toBe("include");
    expect(options.cache).toBe("no-store");
    expect(JSON.parse(options.body as string)).toEqual({ invite });
  });
  it("fails closed if response does not explicitly authorize", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ status: "pending" }), { status: 200 })));
    await expect(exchangePilotInvite(invite)).rejects.toThrow("besloten activatie");
  });
  it("surfaces a safe rejected exchange without storing credentials", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "Besloten toegang geweigerd" }), { status: 403 })));
    await expect(exchangePilotInvite(invite)).rejects.toThrow("Besloten toegang geweigerd");
  });
  it("explicit confirmation authorizes a separate resident browser before activation", async () => {
    const token = "a".repeat(96);
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ status: "authorized" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: "confirmed" }), { status: 200 }));
    vi.stubGlobal("fetch", fetcher);
    await expect(confirmActivation(token)).resolves.toEqual({ status: "confirmed" });
    expect(fetcher.mock.calls.map(call => call[0])).toEqual([
      "/api/quick-activate/pilot/confirmation-exchange", "/api/quick-activate/confirm",
    ]);
    for (const [url, options] of fetcher.mock.calls) {
      expect(url).not.toContain(token); expect(options.credentials).toBe("include");
      expect(options.method).toBe("POST"); expect(JSON.parse(options.body)).toEqual({ token });
    }
  });
  it.each([403, 409, 503])("a refused confirmation exchange %s never consumes the activation token", async status => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ error: "Besloten bevestiging geweigerd" }), { status }));
    vi.stubGlobal("fetch", fetcher);
    await expect(confirmActivation("b".repeat(96))).rejects.toThrow("Besloten bevestiging geweigerd");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("a non-authorizing exchange cannot activate", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ status: "pending" }), { status: 200 }));
    vi.stubGlobal("fetch", fetcher);
    await expect(confirmActivation("c".repeat(96))).rejects.toThrow("besloten bevestiging");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
