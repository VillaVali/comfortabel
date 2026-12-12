import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName } from "drizzle-orm";
import { FakeDb, type OrderSpec, type Pred } from "./test/fakeDb";

// Future path: once registration is legally opened, an invitation token must
// only link the customer record of the address it was sent to. The legal gate is
// mocked open here; nothing in production configuration changes.

vi.mock("drizzle-orm", async (importOriginal) => {
  const actual = await importOriginal<typeof import("drizzle-orm")>();
  return {
    ...actual,
    eq: (col: any, value: any): Pred => ({ kind: "eq", col: { name: col?.name }, value }),
    and: (...parts: Pred[]): Pred => ({ kind: "and", parts: parts.filter(Boolean) }),
    gt: (): Pred => ({ kind: "true" }),
    desc: (col: any): OrderSpec => ({ col: { name: col?.name }, dir: "desc" }),
  };
});
vi.mock("../shared/legalConfig", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../shared/legalConfig")>();
  return { ...actual, LEGAL_REGISTRATION_GATE: { ...actual.LEGAL_REGISTRATION_GATE, isOpen: true } };
});
vi.mock("resend", () => ({
  Resend: vi.fn().mockImplementation(() => ({ emails: { send: vi.fn().mockResolvedValue({ data: { id: "x" }, error: null }) } })),
}));
let fake: FakeDb;
vi.mock("./db", () => ({ getDb: async () => fake }));

import { authRouter } from "./auth";
import { customers, founding100Leads, invitations, userProfile, users } from "../drizzle/schema";
import { REGISTRATION_PRIVACY_VERSION, REGISTRATION_TERMS_VERSION } from "../shared/registrationContract";

const T = { users: getTableName(users), customers: getTableName(customers), invitations: getTableName(invitations), userProfile: getTableName(userProfile), founding100Leads: getTableName(founding100Leads) };
const INVITE_TOKEN = "a".repeat(96);

beforeEach(() => {
  process.env.COMFORTABEL_SESSION_SECRET = "invite-binding-test-secret-0123456789abcdef";
  fake = new FakeDb({
    [T.users]: [{ id: 99, name: "Synthetische beheerder", email: "admin@example.invalid", role: "admin", isActive: true }],
    [T.customers]: [{ id: 7, email: "uitgenodigd@example.invalid", userId: null, type: "particulier", isActive: true }],
    [T.invitations]: [{ id: 1, customerId: 7, email: "uitgenodigd@example.invalid", token: INVITE_TOKEN, invitedBy: 99, acceptedAt: null, expiresAt: new Date(Date.now() + 86_400_000) }],
    [T.founding100Leads]: [{ id: 7, name: "Uitgenodigd", email: "uitgenodigd@example.invalid", status: "accepted", customerId: 7, decisionBy: 99, decidedAt: new Date() }],
    [T.userProfile]: [],
  });
});

function register() {
  const layer = (authRouter as any).stack.find((e: any) => e.route?.path === "/register" && e.route.methods.post);
  return layer.route.stack[0].handle as (req: any, res: any, next: () => void) => Promise<unknown>;
}
function res() {
  const r: any = { statusCode: 200 };
  r.status = (s: number) => { r.statusCode = s; return r; };
  r.json = () => r;
  r.cookie = () => r;
  return r;
}

describe("registration with an invitation (after a future legal opening)", () => {
  it("does not link the invited customer when the token is used with another address", async () => {
    await register()({ body: { name: "Ander", email: "ander@example.invalid", password: "Synthetisch-123", inviteToken: INVITE_TOKEN, termsAccepted: true, privacyVersion: REGISTRATION_PRIVACY_VERSION, termsVersion: REGISTRATION_TERMS_VERSION, marketingOptIn: false }, headers: {}, protocol: "http" }, res(), () => {});
    expect(fake.rowsOf(T.customers).find((c) => c.id === 7)?.userId).toBeNull();
    expect(fake.rowsOf(T.invitations)[0].acceptedAt).toBeNull();
  });

  it("links the invited customer for the invited address", async () => {
    await register()({ body: { name: "Uitgenodigd", email: "uitgenodigd@example.invalid", password: "Synthetisch-123", inviteToken: INVITE_TOKEN, termsAccepted: true, privacyVersion: REGISTRATION_PRIVACY_VERSION, termsVersion: REGISTRATION_TERMS_VERSION, marketingOptIn: false }, headers: {}, protocol: "http" }, res(), () => {});
    const user = fake.rowsOf(T.users).find((u) => u.email === "uitgenodigd@example.invalid");
    expect(fake.rowsOf(T.customers).find((c) => c.id === 7)?.userId).toBe(user?.id);
  });
});
