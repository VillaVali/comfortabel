import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName } from "drizzle-orm";
import { FakeDb, type OrderSpec, type Pred } from "./test/fakeDb";

// ─────────────────────────────────────────────────────────────────────────────
// VV-2026-007 limited synthetic test releases (VV7-LR-01/02/03).
//
// Proves, without network or a real database:
//   • all gates stay closed; without an activated release nothing passes;
//   • an activated release only passes its own, exact scope;
//   • production mode, a non-loopback database, expiry and the use budget all
//     close the release again;
//   • the three routes (application e-mail, activation, MATI text) only open for
//     the synthetic scope, and the activation bypass routes are closed.
// Resend and the AI provider are mocked; no real e-mail or AI call is made.
// ─────────────────────────────────────────────────────────────────────────────

vi.mock("drizzle-orm", async importOriginal => {
  const actual = await importOriginal<typeof import("drizzle-orm")>();
  return {
    ...actual,
    eq: (col: any, value: any): Pred => ({
      kind: "eq",
      col: { name: col?.name },
      value,
    }),
    inArray: (col: any, values: any[]): Pred => ({
      kind: "in",
      col: { name: col?.name },
      values,
    }),
    and: (...parts: Pred[]): Pred => ({
      kind: "and",
      parts: parts.filter(Boolean),
    }),
    // Expiry is asserted by the route; the fake treats gt() as always true.
    gt: (): Pred => ({ kind: "true" }),
    desc: (col: any): OrderSpec => ({ col: { name: col?.name }, dir: "desc" }),
    asc: (col: any): OrderSpec => ({ col: { name: col?.name }, dir: "asc" }),
  };
});

const { resendSend } = vi.hoisted(() => ({
  resendSend: vi
    .fn()
    .mockResolvedValue({ data: { id: "mock-id" }, error: null }),
}));
vi.mock("resend", () => ({
  Resend: vi.fn().mockImplementation(() => ({ emails: { send: resendSend } })),
}));

let fake: FakeDb;
vi.mock("./db", () => ({ getDb: async () => fake }));
vi.mock("./_core/notification", () => ({ notifyOwner: async () => true }));

import {
  assertCapabilityOpen,
  LR01_RECIPIENT,
  releaseGateStatus,
  resetLimitedReleaseUsageForTests,
  ReleaseGateError,
} from "./featureGates";
import {
  sendEmail,
  sendFounding100ConfirmationEmail,
  sendFounding100InternalNotificationEmail,
  sendPasswordResetEmail,
} from "./email";
import { appRouter } from "./routers";
import { authRouter } from "./auth";
import { chatRouter, MATI_TEXT_MODEL } from "./chat";
import { createSessionToken, COOKIE_NAME, type TrpcContext } from "./context";
import {
  aiChatUsage,
  auditLog,
  chatMessages,
  customers,
  invitations,
  maintenanceIssues,
  maintenancePlanning,
  properties,
  propertyMembers,
  userProfile,
  users,
} from "../drizzle/schema";
import { REGISTRATION_TERMS_VERSION } from "../shared/registrationContract";

const T = {
  users: getTableName(users),
  customers: getTableName(customers),
  invitations: getTableName(invitations),
  properties: getTableName(properties),
  propertyMembers: getTableName(propertyMembers),
  auditLog: getTableName(auditLog),
  userProfile: getTableName(userProfile),
  aiChatUsage: getTableName(aiChatUsage),
  chatMessages: getTableName(chatMessages),
  maintenanceIssues: getTableName(maintenanceIssues),
  maintenancePlanning: getTableName(maintenancePlanning),
};

const LOOPBACK_DB =
  "mysql://synthetic:synthetic@127.0.0.1:3307/comfortabel_import_test";
const SYN_A = "vv7-lr-klant-a@synthetisch.invalid";
const SYN_B = "vv7-lr-klant-b@synthetisch.invalid";

const savedEnv = { ...process.env };
function activate(
  release: string | undefined,
  databaseUrl = LOOPBACK_DB,
  nodeEnv = "development"
) {
  if (release) process.env.COMFORTABEL_LIMITED_RELEASE = release;
  else delete process.env.COMFORTABEL_LIMITED_RELEASE;
  process.env.DATABASE_URL = databaseUrl;
  process.env.NODE_ENV = nodeEnv;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-27T12:00:00+01:00"));
  resetLimitedReleaseUsageForTests();
  resendSend.mockClear();
  process.env.COMFORTABEL_SESSION_SECRET =
    "vv7-limited-release-test-secret-0123456789abcdef";
  activate(undefined);
  fake = new FakeDb({
    [T.users]: [
      {
        id: 1,
        name: "Admin",
        email: "admin@synthetisch.invalid",
        role: "admin",
        isActive: true,
      },
      {
        id: 20,
        name: "Echte klant (synthetisch model)",
        email: "bestaande-klant@example.nl",
        role: "user",
        isActive: true,
      },
    ],
    [T.customers]: [
      {
        id: 101,
        email: SYN_A,
        firstName: "Testklant",
        lastName: "A",
        type: "particulier",
        userId: null,
      },
      {
        id: 102,
        email: SYN_B,
        firstName: "Testklant",
        lastName: "B",
        type: "particulier",
        userId: null,
      },
      {
        id: 103,
        email: "bestaande-klant@example.nl",
        firstName: "Bestaand",
        lastName: "Klant",
        type: "particulier",
        userId: null,
      },
    ],
    [T.invitations]: [],
    [T.properties]: [
      {
        id: 201,
        customerId: 101,
        street: "Synthetischestraat",
        houseNumber: "1",
        postalCode: "9999 ZZ",
        city: "Testdorp",
        status: "gevalideerd",
        subscriptionType: "free",
      },
      {
        id: 202,
        customerId: 102,
        street: "Synthetischestraat",
        houseNumber: "2",
        postalCode: "9999 ZZ",
        city: "Testdorp",
        status: "gevalideerd",
        subscriptionType: "free",
      },
    ],
    [T.propertyMembers]: [],
    [T.auditLog]: [],
    [T.userProfile]: [],
    [T.aiChatUsage]: [],
    [T.chatMessages]: [],
    [T.maintenanceIssues]: [],
    [T.maintenancePlanning]: [],
  });
});

afterEach(() => {
  vi.useRealTimers();
  process.env = { ...savedEnv };
  vi.unstubAllGlobals();
});

function adminCtx(): TrpcContext {
  return {
    user: {
      id: 1,
      email: "admin@synthetisch.invalid",
      name: "Admin",
      role: "admin",
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    } as NonNullable<TrpcContext["user"]>,
    req: {
      protocol: "https",
      headers: {},
      ip: "127.0.0.1",
    } as TrpcContext["req"],
    res: { clearCookie: () => {} } as TrpcContext["res"],
  };
}

function routeHandler(router: any, method: string, path: string) {
  const layer = router.stack.find(
    (entry: any) => entry.route?.path === path && entry.route.methods[method]
  );
  return layer.route.stack.map((s: any) => s.handle) as Array<
    (req: any, res: any, next: () => void) => unknown
  >;
}

function recorder() {
  const state: {
    status: number;
    body: unknown;
    written: string[];
    ended: boolean;
    cookies: Record<string, string>;
  } = {
    status: 200,
    body: undefined,
    written: [],
    ended: false,
    cookies: {},
  };
  const res: any = {
    headersSent: false,
    status: vi.fn((s: number) => {
      state.status = s;
      return res;
    }),
    json: vi.fn((b: unknown) => {
      state.body = b;
      state.ended = true;
      return res;
    }),
    setHeader: vi.fn(),
    flushHeaders: vi.fn(() => {
      res.headersSent = true;
    }),
    write: vi.fn((chunk: string) => {
      state.written.push(chunk);
      return true;
    }),
    end: vi.fn(() => {
      state.ended = true;
    }),
    cookie: vi.fn((name: string, value: string) => {
      state.cookies[name] = value;
    }),
  };
  return { res, state };
}

async function runChain(
  handlers: Array<(req: any, res: any, next: () => void) => unknown>,
  req: any,
  res: any
) {
  for (const handler of handlers) {
    let advanced = false;
    await handler(req, res, () => {
      advanced = true;
    });
    if (!advanced) return;
  }
}

describe("featureGates — limited release boundary", () => {
  it("keeps every gate closed and reports no active release by default", () => {
    const status = releaseGateStatus();
    expect(status.closedCapabilities).toEqual(
      expect.arrayContaining([
        "email",
        "customer_activation",
        "historical_import",
        "document_storage",
        "public_data",
        "partner_intake",
      ])
    );
    expect(status.activeLimitedRelease).toBeNull();
    expect(() =>
      assertCapabilityOpen("email", {
        capability: "email",
        purpose: "application_internal",
        recipient: LR01_RECIPIENT,
      })
    ).toThrow(ReleaseGateError);
  });

  it("never lets a call without scope pass, even with an active release", () => {
    activate("VV7-LR-01-EMAIL-PROOF");
    expect(() => assertCapabilityOpen("email")).toThrow(ReleaseGateError);
  });

  it("passes only the exact LR-01 recipient and purpose", () => {
    activate("VV7-LR-01-EMAIL-PROOF");
    expect(
      assertCapabilityOpen("email", {
        capability: "email",
        purpose: "application_internal",
        recipient: "Inschrijving@Comfortabel.org ",
      })
    ).toBe("VV7-LR-01-EMAIL-PROOF");
    expect(() =>
      assertCapabilityOpen("email", {
        capability: "email",
        purpose: "application_internal",
        recipient: "inschrijving@villavali.nl",
      })
    ).toThrow(ReleaseGateError);
    expect(() =>
      assertCapabilityOpen("email", {
        capability: "email",
        purpose: "application_confirmation",
        recipient: "iemand@example.nl",
      })
    ).toThrow(ReleaseGateError);
  });

  it("closes again in production mode, against a non-loopback database and for other capabilities", () => {
    activate("VV7-LR-01-EMAIL-PROOF", LOOPBACK_DB, "production");
    expect(() =>
      assertCapabilityOpen("email", {
        capability: "email",
        purpose: "application_internal",
        recipient: LR01_RECIPIENT,
      })
    ).toThrow(ReleaseGateError);
    activate(
      "VV7-LR-01-EMAIL-PROOF",
      "mysql://u:p@gateway01.eu-central-1.prod.aws.tidbcloud.com:4000/db"
    );
    expect(() =>
      assertCapabilityOpen("email", {
        capability: "email",
        purpose: "application_internal",
        recipient: LR01_RECIPIENT,
      })
    ).toThrow(ReleaseGateError);
    activate("VV7-LR-01-EMAIL-PROOF");
    expect(() =>
      assertCapabilityOpen("customer_activation", {
        capability: "customer_activation",
        customerEmail: SYN_A,
      })
    ).toThrow(ReleaseGateError);
    expect(() => assertCapabilityOpen("historical_import")).toThrow(
      ReleaseGateError
    );
    activate("VV7-LR-99-UNKNOWN");
    expect(releaseGateStatus().activeLimitedRelease).toBeNull();
  });

  it("closes after its use budget and after its end date", () => {
    activate("VV7-LR-01-EMAIL-PROOF");
    const scope = {
      capability: "email" as const,
      purpose: "application_internal" as const,
      recipient: LR01_RECIPIENT,
    };
    for (let i = 0; i < 4; i++)
      expect(assertCapabilityOpen("email", scope)).toBe(
        "VV7-LR-01-EMAIL-PROOF"
      );
    expect(() => assertCapabilityOpen("email", scope)).toThrow(
      ReleaseGateError
    );
    resetLimitedReleaseUsageForTests();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-28T00:00:01+01:00"));
    expect(() => assertCapabilityOpen("email", scope)).toThrow(
      ReleaseGateError
    );
    vi.useRealTimers();
  });
});

describe("VV7-LR-01 — controlled delivery proof (Resend mocked)", () => {
  const lead = {
    reference: "COMF-20261030-000001",
    name: "VV7 LR-01 Testaanvraag",
    email: "vv7-lr-aanvrager@synthetisch.invalid",
    privacyAccepted: true,
    contactConsent: true,
    marketingOptIn: false,
    submittedAt: "30-10-2026 10:00:00",
  };

  it("sends nothing without an active release", async () => {
    const result = await sendFounding100InternalNotificationEmail({
      to: LR01_RECIPIENT,
      lead,
    });
    expect(result.success).toBe(false);
    expect(resendSend).not.toHaveBeenCalled();
  });

  it("sends the internal notification and confirmation copy only to inschrijving@comfortabel.org", async () => {
    activate("VV7-LR-01-EMAIL-PROOF");
    expect(
      (
        await sendFounding100InternalNotificationEmail({
          to: LR01_RECIPIENT,
          lead,
        })
      ).success
    ).toBe(true);
    expect(
      (
        await sendFounding100ConfirmationEmail({
          to: LR01_RECIPIENT,
          name: lead.name,
        })
      ).success
    ).toBe(true);
    expect(resendSend).toHaveBeenCalledTimes(2);
    for (const call of resendSend.mock.calls)
      expect(call[0].to).toBe(LR01_RECIPIENT);
  });

  it("keeps every other template and recipient closed during LR-01", async () => {
    activate("VV7-LR-01-EMAIL-PROOF");
    expect(
      (
        await sendFounding100ConfirmationEmail({
          to: "echte-aanvrager@example.nl",
          name: "X",
        })
      ).success
    ).toBe(false);
    expect(
      (
        await sendPasswordResetEmail({
          to: LR01_RECIPIENT,
          name: "X",
          resetUrl: "https://example.invalid/r",
        })
      ).success
    ).toBe(false);
    expect(
      (await sendEmail({ to: LR01_RECIPIENT, subject: "x", html: "<p>x</p>" }))
        .success
    ).toBe(false);
    expect(resendSend).not.toHaveBeenCalled();
  });
});

describe("VV7-LR-02 — bounded activation test", () => {
  it("keeps invitations, direct customer logins and customer links closed without a release", async () => {
    const caller = appRouter.createCaller(adminCtx());
    await expect(
      caller.invitations.send({
        customerId: 101,
        origin: "http://127.0.0.1:3000",
      })
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    await expect(
      caller.users.create({
        name: "X",
        email: SYN_A,
        password: "Synthetisch-123",
        role: "user",
      })
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    await expect(
      caller.users.linkToCustomer({ userId: 20, customerId: 103 })
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    await expect(
      caller.customers.update({ id: 103, userId: 20 })
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(fake.rowsOf(T.invitations)).toHaveLength(0);
    expect(fake.rowsOf(T.customers).find(c => c.id === 103)?.userId).toBeNull();
  });

  it("keeps the bypass routes closed even during LR-02 (only the invitation route is in scope)", async () => {
    activate("VV7-LR-02-ACTIVATION-TEST");
    const caller = appRouter.createCaller(adminCtx());
    await expect(
      caller.users.linkToCustomer({ userId: 20, customerId: 101 })
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    await expect(
      caller.customers.update({ id: 101, userId: 20 })
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    await expect(
      caller.users.create({
        name: "X",
        email: SYN_B,
        password: "Synthetisch-123",
        role: "user",
      })
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("invites only a synthetic customer; a non-synthetic customer stays closed", async () => {
    activate("VV7-LR-02-ACTIVATION-TEST");
    const caller = appRouter.createCaller(adminCtx());
    await expect(
      caller.invitations.send({
        customerId: 103,
        origin: "http://127.0.0.1:3000",
      })
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    const sent = await caller.invitations.send({
      customerId: 101,
      origin: "http://127.0.0.1:3000",
    });
    expect(sent.success).toBe(true);
    expect(sent.emailSent).toBe(false); // the e-mail gate stays closed: no invitation mail is sent
    expect(resendSend).not.toHaveBeenCalled();
    expect(fake.rowsOf(T.invitations)).toHaveLength(1);
    expect(fake.rowsOf(T.invitations)[0].email).toBe(SYN_A);
  });

  it("keeps public registration closed and rejects an invalid invitation", async () => {
    activate("VV7-LR-02-ACTIVATION-TEST");
    const [register] = routeHandler(authRouter, "post", "/register");

    const wrongMail = recorder();
    await register(
      {
        body: {
          name: "Testklant B",
          email: SYN_B,
          password: "Synthetisch-123",
          inviteToken: "a".repeat(96),
        },
        headers: {},
        protocol: "http",
      },
      wrongMail.res,
      () => {}
    );
    expect(wrongMail.state.status).toBe(403);

    const noInvite = recorder();
    await register(
      {
        body: {
          name: "Testklant A",
          email: SYN_A,
          password: "Synthetisch-123",
        },
        headers: {},
        protocol: "http",
      },
      noInvite.res,
      () => {}
    );
    expect(noInvite.state.status).toBe(403);
    expect(noInvite.state.body).toMatchObject({ code: "INVITATION_REQUIRED" });
    expect(fake.rowsOf(T.users)).toHaveLength(2);
  });

  it("refuses a non-synthetic registration with an invitation token outside the release", async () => {
    const [register] = routeHandler(authRouter, "post", "/register");
    const r = recorder();
    await register(
      {
        body: {
          name: "X",
          email: "iemand@example.nl",
          password: "Synthetisch-123",
          inviteToken: "abc",
        },
        headers: {},
        protocol: "http",
      },
      r.res,
      () => {}
    );
    expect(r.state.status).toBe(403);
    expect(fake.rowsOf(T.users)).toHaveLength(2);
  });
});

describe("VV7-LR-03 — MATI text test (provider mocked)", () => {
  async function seedActivatedCustomer(
    id: number,
    email: string,
    propertyId: number,
    customerId: number
  ) {
    fake
      .rowsOf(T.users)
      .push({
        id,
        name: `Synthetisch ${id}`,
        email,
        role: "user",
        isActive: true,
      });
    const cust = fake.rowsOf(T.customers).find(c => c.id === customerId)!;
    cust.userId = id;
    return createSessionToken(id);
  }

  function providerMock(
    content = "FEIT: In het dossier staat een zadeldak. ONBEKEND: de staat van de dakpannen."
  ) {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ choices: [{ message: { content } }] }),
      });
    vi.stubGlobal("fetch", fetchMock);
    process.env.BUILT_IN_FORGE_API_URL = "https://forge.invalid";
    process.env.BUILT_IN_FORGE_API_KEY = "synthetic-test-key";
    return fetchMock;
  }

  const handlers = () => routeHandler(chatRouter, "post", "/:propertyId");
  const ask = (token: string, propertyId: number) => ({
    cookies: { [COOKIE_NAME]: token },
    params: { propertyId: String(propertyId) },
    headers: {},
    body: {
      messages: [{ role: "user", content: "Wat weet je over mijn dak?" }],
    },
  });

  it("stops before provider when the session is missing", async () => {
    const fetchMock = providerMock();
    const r = recorder();
    await runChain(handlers(), ask("geen-token", 201), r.res);
    expect(r.state.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("answers a synthetic customer for its own validated property with the supported non-streaming model", async () => {
    activate("VV7-LR-03-MATI-TEXT-TEST");
    const token = await seedActivatedCustomer(30, SYN_A, 201, 101);
    const fetchMock = providerMock();
    const r = recorder();
    await runChain(handlers(), ask(token, 201), r.res);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(body.model).toBe(MATI_TEXT_MODEL);
    expect(body.stream).toBeUndefined();
    expect(body.max_completion_tokens).toBe(1500);
    expect(r.state.written.join("")).toContain("zadeldak");
    expect(fake.rowsOf(T.chatMessages).map(m => m.role)).toEqual([
      "user",
      "assistant",
    ]);
  });

  it("does not let synthetic customer B ask about customer A's property", async () => {
    activate("VV7-LR-03-MATI-TEXT-TEST");
    await seedActivatedCustomer(30, SYN_A, 201, 101);
    const tokenB = await seedActivatedCustomer(31, SYN_B, 202, 102);
    const fetchMock = providerMock();
    const r = recorder();
    await runChain(handlers(), ask(tokenB, 201), r.res);
    expect(r.state.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps regular accounts gated while staff retain the support bypass", async () => {
    activate("VV7-LR-03-MATI-TEXT-TEST");
    const fetchMock = providerMock();
    const real = recorder();
    await runChain(
      handlers(),
      ask(await createSessionToken(20), 201),
      real.res
    );
    expect(real.state.status).toBe(403);
    const admin = recorder();
    await runChain(
      handlers(),
      ask(await createSessionToken(1), 201),
      admin.res
    );
    expect(admin.state.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("keeps the MATI photo route input-safe during LR-03", async () => {
    activate("VV7-LR-03-MATI-TEXT-TEST");
    const fetchMock = providerMock();
    const photoHandlers = routeHandler(
      chatRouter,
      "post",
      "/:propertyId/photo-analysis"
    );
    const token = await seedActivatedCustomer(30, SYN_A, 201, 101);
    const r = recorder();
    await runChain(
      photoHandlers,
      {
        cookies: { [COOKIE_NAME]: token },
        params: { propertyId: "201" },
        headers: {},
        body: {},
      },
      r.res
    );
    expect(r.state.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
