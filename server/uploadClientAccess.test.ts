import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import cookieParser from "cookie-parser";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { getTableName } from "drizzle-orm";
import { FakeDb, type OrderSpec, type Pred } from "./test/fakeDb";

// Route-level proof for POST /api/upload/client:
// session -> fail-closed document_storage gate -> central assertPropertyAccess.
// Uses an in-memory FakeDb; storage is stubbed and no provider is contacted.

const state = vi.hoisted(() => ({
  gateOpenForTest: false,
  sessions: {} as Record<string, { id: number; role: "user" | "admin" | "manager" | "comfortabel_employee" }>,
  db: null as unknown,
  storageCalls: 0,
}));

vi.mock("drizzle-orm", async (importOriginal) => {
  const actual = await importOriginal<typeof import("drizzle-orm")>();
  return {
    ...actual,
    eq: (col: any, value: any): Pred => ({ kind: "eq", col: { name: col?.name }, value }),
    inArray: (col: any, values: any[]): Pred => ({ kind: "in", col: { name: col?.name }, values }),
    and: (...parts: Pred[]): Pred => ({ kind: "and", parts: parts.filter(Boolean) }),
    desc: (col: any): OrderSpec => ({ col: { name: col?.name }, dir: "desc" }),
    asc: (col: any): OrderSpec => ({ col: { name: col?.name }, dir: "asc" }),
  };
});
vi.mock("./db", () => ({ getDb: async () => state.db }));
vi.mock("./context", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./context")>();
  return {
    ...actual,
    resolveActiveSessionUser: async (token?: string) => {
      const session = token ? state.sessions[token] : undefined;
      return session ? { ...session, email: `u${session.id}@example.invalid`, name: `U${session.id}`, isActive: true } : null;
    },
  };
});
// Only this test may simulate an opened document_storage gate, to reach the
// authorization step. The production gate set itself is not modified.
vi.mock("./featureGates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./featureGates")>();
  return {
    ...actual,
    assertCapabilityOpen: (capability: Parameters<typeof actual.assertCapabilityOpen>[0]) => {
      if (capability === "document_storage" && state.gateOpenForTest) return;
      actual.assertCapabilityOpen(capability);
    },
  };
});

import { uploadRouter } from "./upload";
import { customers, documents, properties, propertyMembers, users } from "../drizzle/schema";

const T = {
  users: getTableName(users),
  customers: getTableName(customers),
  properties: getTableName(properties),
  propertyMembers: getTableName(propertyMembers),
  documents: getTableName(documents),
};

const realFetch = globalThis.fetch;
let server: Server;
let baseUrl = "";
let fake: FakeDb;

function member(id: number, propertyId: number, userId: number, role: string, status: string) {
  return { id, propertyId, userId, role, status, updatedAt: new Date(2026, 9, 1) };
}

function seed() {
  // Users 10..18 are customers; 1 is admin. All data is fictitious.
  const userIds = [1, 10, 11, 12, 13, 14, 15, 16, 17, 18];
  fake = new FakeDb({
    [T.users]: userIds.map((id) => ({ id, name: `U${id}`, email: `u${id}@example.invalid`, role: id === 1 ? "admin" : "user", isActive: true })),
    [T.customers]: [
      { id: 50, userId: 10 }, // legacy-only owner of property 100
      { id: 52, userId: 16 }, // legacy link to 102, but a pending membership row exists
      { id: 53, userId: 17 }, // legacy link to 103, but a revoked membership row exists
      { id: 54, userId: 18 }, // legacy link to 104, but a pending_applicant row exists
    ],
    [T.properties]: [
      { id: 100, customerId: 50 },
      { id: 101, customerId: null },
      { id: 102, customerId: 52 },
      { id: 103, customerId: 53 },
      { id: 104, customerId: 54 },
    ],
    [T.propertyMembers]: [
      member(1, 101, 11, "owner", "active"),
      member(2, 100, 12, "pending_applicant", "pending"),
      member(3, 101, 13, "owner", "revoked"),
      member(4, 101, 14, "owner", "pending"),
      member(5, 102, 16, "owner", "pending"),
      member(6, 103, 17, "owner", "revoked"),
      member(7, 104, 18, "pending_applicant", "pending"),
    ],
    [T.documents]: [],
  });
  state.db = fake;
  state.sessions = Object.fromEntries(userIds.map((id) => [`s${id}`, { id, role: id === 1 ? "admin" as const : "user" as const }]));
}

async function upload(session: string | null, propertyId: string) {
  const form = new FormData();
  form.append("file", new Blob([Buffer.from("%PDF-1.4 synthetic")], { type: "application/pdf" }), "synthetisch.pdf");
  form.append("propertyId", propertyId);
  form.append("type", "overig");
  const response = await realFetch(`${baseUrl}/api/upload/client`, {
    method: "POST",
    headers: session ? { cookie: `mc_session=${session}` } : {},
    body: form,
  });
  return { status: response.status, body: await response.json().catch(() => null) as any };
}

beforeAll(async () => {
  vi.stubGlobal("fetch", async (input: any, init?: any) => {
    const url = String(input?.url ?? input);
    if (url.includes("/v1/storage/upload")) {
      state.storageCalls += 1;
      return new Response(JSON.stringify({ url: "/manus-storage/synthetic-test.pdf" }), { status: 200, headers: { "content-type": "application/json" } });
    }
    return realFetch(input, init);
  });
  const app = express();
  app.use(cookieParser());
  app.use("/api/upload", uploadRouter);
  server = await new Promise<Server>((resolve) => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  vi.unstubAllGlobals();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  seed();
  state.gateOpenForTest = false;
  state.storageCalls = 0;
});

describe("POST /api/upload/client — fail-closed gate", () => {
  it("rejects anonymous uploads with 401", async () => {
    expect((await upload(null, "101")).status).toBe(401);
  });

  it("keeps document storage closed for an authorised active owner (503, no storage call, no document row)", async () => {
    const result = await upload("s11", "101");
    expect(result.status).toBe(503);
    expect(result.body.code).toBe("SECURITY_RELEASE_STOP");
    expect(state.storageCalls).toBe(0);
    expect(fake.rowsOf(T.documents)).toHaveLength(0);
  });
});

describe("POST /api/upload/client — central property authorization (gate simulated open)", () => {
  beforeEach(() => { state.gateOpenForTest = true; });

  it.each([
    ["pending_applicant claim", "s12", "100"],
    ["revoked membership", "s13", "101"],
    ["pending owner membership", "s14", "101"],
    ["user without any relation", "s15", "101"],
    ["legacy link with pending membership row", "s16", "102"],
    ["legacy link with revoked membership row", "s17", "103"],
    ["legacy link with pending_applicant row", "s18", "104"],
    ["legacy owner on someone else's property", "s10", "101"],
  ])("blocks %s with 403 and stores nothing", async (_label, session, propertyId) => {
    const result = await upload(session, propertyId);
    expect(result.status).toBe(403);
    expect(state.storageCalls).toBe(0);
    expect(fake.rowsOf(T.documents)).toHaveLength(0);
  });

  it("rejects a malformed propertyId with 400", async () => {
    expect((await upload("s11", "abc")).status).toBe(400);
    expect(state.storageCalls).toBe(0);
  });

  it("lets an active owner membership through to the document record", async () => {
    const result = await upload("s11", "101");
    expect(result.status).toBe(200);
    expect(state.storageCalls).toBe(1);
    expect(fake.rowsOf(T.documents)).toHaveLength(1);
    expect(fake.rowsOf(T.documents)[0]).toMatchObject({ propertyId: 101, uploadedBy: 11, type: "overig" });
  });

  it("keeps the legacy bridge only for a pre-migration owner without any membership row", async () => {
    const result = await upload("s10", "100");
    expect(result.status).toBe(200);
    expect(fake.rowsOf(T.documents)[0]).toMatchObject({ propertyId: 100, uploadedBy: 10 });
  });

  it("keeps staff override for an admin", async () => {
    expect((await upload("s1", "101")).status).toBe(200);
  });
});
