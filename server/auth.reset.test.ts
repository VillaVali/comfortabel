import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashPilotIdentity, QUICK_ACTIVATE_PILOT_ORIGIN } from "./quickActivatePilot";

const { getDbMock, sendPasswordResetEmailMock } = vi.hoisted(() => ({
  getDbMock: vi.fn(),
  sendPasswordResetEmailMock: vi.fn(),
}));

vi.mock("./db", () => ({ getDb: getDbMock }));
vi.mock("./email", () => ({
  sendPasswordResetEmail: sendPasswordResetEmailMock,
  sendWelcomeEmail: vi.fn(),
  sendAdminNewUserEmail: vi.fn(),
}));

import { authRouter } from "./auth";

type ResetRequest = { body: { email?: string; name?: string; password?: string; inviteToken?: string }; headers: Record<string, string>; protocol: string };

function responseRecorder() {
  const state: { status: number; body: unknown } = { status: 200, body: undefined };
  const res = {
    status: vi.fn((status: number) => {
      state.status = status;
      return res;
    }),
    json: vi.fn((body: unknown) => {
      state.body = body;
      return res;
    }),
  };
  return { res, state };
}

function forgotPasswordHandler() {
  const layer = (authRouter as any).stack.find((entry: any) => entry.route?.path === "/forgot-password");
  return layer.route.stack[0].handle as (req: ResetRequest, res: ReturnType<typeof responseRecorder>["res"]) => Promise<void>;
}

function registerHandler() {
  const layer = (authRouter as any).stack.find((entry: any) => entry.route?.path === "/register");
  return layer.route.stack[0].handle as (req: ResetRequest, res: ReturnType<typeof responseRecorder>["res"]) => Promise<void>;
}

function selectReturning(rows: unknown[]) {
  return {
    from: () => ({
      where: () => ({
        limit: async () => rows,
      }),
    }),
  };
}

// Every case owns its configuration; no inherited shell or earlier suite.
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("QUICK_ACTIVATE_APP_ORIGIN", QUICK_ACTIVATE_PILOT_ORIGIN);
  vi.stubEnv("QUICK_ACTIVATE_PILOT_POLICY", undefined);
  vi.stubEnv("COMFORTABEL_LIMITED_RELEASE", undefined);
});
afterEach(() => vi.unstubAllEnvs());

describe("auth reset password privacy", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sendPasswordResetEmailMock.mockResolvedValue({ success: true });
  });

  it("returns the same generic response for an unknown account without sending email", async () => {
    getDbMock.mockResolvedValue({ select: () => selectReturning([]) });
    const { res, state } = responseRecorder();

    await forgotPasswordHandler()(
      { body: { email: "unknown@example.com" }, headers: { host: "example.test" }, protocol: "https" },
      res,
    );

    expect(state.status).toBe(200);
    expect(state.body).toEqual({ success: true, message: "Als dit e-mailadres bekend is, ontvangt u een resetlink." });
    expect(sendPasswordResetEmailMock).not.toHaveBeenCalled();
    expect(JSON.stringify(state.body)).not.toMatch(/token|resetUrl/i);
  });

  it("keeps the response generic for a known account when the mail provider fails", async () => {
    const revokeWhere = vi.fn().mockResolvedValue(undefined);
    const revokeSet = vi.fn(() => ({ where: revokeWhere }));
    const revokeUpdate = vi.fn(() => ({ set: revokeSet }));
    const issueValues = vi.fn().mockResolvedValue(undefined);
    const db = {
      select: () => selectReturning([{ id: 7, name: "Testklant", email: "known@example.com" }]),
      insert: vi.fn(() => ({ values: issueValues })),
      update: revokeUpdate,
    };
    getDbMock.mockResolvedValue(db);
    sendPasswordResetEmailMock.mockResolvedValue({ success: false, error: "provider unavailable" });
    const { res, state } = responseRecorder();

    await forgotPasswordHandler()(
      { body: { email: "known@example.com" }, headers: { host: "example.test" }, protocol: "https" },
      res,
    );

    expect(state.status).toBe(200);
    expect(state.body).toEqual({ success: true, message: "Als dit e-mailadres bekend is, ontvangt u een e-mail met een resetlink." });
    expect(sendPasswordResetEmailMock).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(state.body)).not.toMatch(/token|resetUrl|provider/i);
    expect(revokeUpdate).toHaveBeenCalledTimes(1);
    expect(revokeSet).toHaveBeenCalledWith(expect.objectContaining({ usedAt: expect.any(Date) }));
    expect(revokeWhere).toHaveBeenCalledTimes(1);
    expect(issueValues).toHaveBeenCalledTimes(1);
    expect(revokeWhere.mock.invocationCallOrder[0]).toBeLessThan(issueValues.mock.invocationCallOrder[0]);
  });

  it.each(["unknown@example.com", "known@example.com"])("fails closed without trusted mail origin for %s before database or mail", async email => {
    vi.stubEnv("QUICK_ACTIVATE_APP_ORIGIN", undefined);
    const { res, state } = responseRecorder();
    await forgotPasswordHandler()({ body: { email }, headers: { host: "attacker.example", "x-forwarded-host": "attacker.example" }, protocol: "https" }, res);
    expect(state.status).toBe(503);
    expect(state.body).toMatchObject({ code: "AUTH_MAIL_ORIGIN_UNAVAILABLE" });
    expect(getDbMock).not.toHaveBeenCalled();
    expect(sendPasswordResetEmailMock).not.toHaveBeenCalled();
  });

  it("does not bypass a configured pilot recipient when the pilot is closed", async () => {
    const email = "known@example.com";
    vi.stubEnv("QUICK_ACTIVATE_ENABLED", "false");
    vi.stubEnv("QUICK_ACTIVATE_PILOT_POLICY", JSON.stringify({ participants: [{ emailHash: hashPilotIdentity(email) }] }));
    const { res, state } = responseRecorder();
    const req = { body: { email }, headers: { host: "mijncomfortabel.nl", origin: QUICK_ACTIVATE_PILOT_ORIGIN },
      hostname: "mijncomfortabel.nl", protocol: "https", cookies: {}, query: {} };
    await forgotPasswordHandler()(req, res);
    // Auth deliberately sanitizes thrown pilot errors instead of exposing policy.
    expect(state.status).toBe(500);
    expect(state.body).toEqual({ error: "Verzoek mislukt" });
    expect(getDbMock).not.toHaveBeenCalled();
    expect(sendPasswordResetEmailMock).not.toHaveBeenCalled();
    expect(JSON.stringify(state.body)).not.toMatch(/known@example|token|resetUrl/i);
  });
});

describe("auth registration legal publication gate", () => {
  beforeEach(() => vi.clearAllMocks());

  it("rejects public self-registration before validation or database access", async () => {
    const { res, state } = responseRecorder();
    await registerHandler()(
      { body: { name: "Synthetic User", email: "synthetic@example.test", password: "not-stored" }, headers: { host: "example.test" }, protocol: "https" },
      res,
    );

    expect(state.status).toBe(403);
    expect(state.body).toMatchObject({ code: "INVITATION_REQUIRED" });
    expect(getDbMock).not.toHaveBeenCalled();
  });
});
