import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import { request as httpRequest, type Server } from "node:http";
import bcrypt from "bcryptjs";
import { emailVerificationTokens, passwordResetTokens, users } from "../drizzle/schema";
import { REGISTRATION_PRIVACY_VERSION, REGISTRATION_TERMS_VERSION } from "../shared/registrationContract";

// The real auth router/templates run, but no application DB module, session
// issuer, contact provider or Resend implementation is imported by this suite.
const mocks = vi.hoisted(() => ({
  getDb: vi.fn(), send: vi.fn(), gate: vi.fn(), session: vi.fn(),
  verifySession: vi.fn(), queue: vi.fn(), process: vi.fn(),
  validateInvitation: vi.fn(), activateInvitation: vi.fn(),
  acceptanceActive: vi.fn(), consumeReservation: vi.fn(), fetch: vi.fn(),
}));
vi.mock("./db", () => ({ getDb: mocks.getDb }));
vi.mock("resend", () => ({ Resend: vi.fn(function () { return { emails: { send: mocks.send } }; }) }));
vi.mock("./featureGates", async importOriginal => ({
  ...await importOriginal<typeof import("./featureGates")>(), assertCapabilityOpen: mocks.gate,
}));
vi.mock("./context", () => ({ COOKIE_NAME: "synthetic-session", createSessionToken: mocks.session, verifySessionToken: mocks.verifySession }));
vi.mock("./moneybirdContacts", () => ({ queueMoneybirdContact: mocks.queue, tryProcessMoneybirdContact: mocks.process }));
vi.mock("./lib/audit", () => ({ writeAudit: vi.fn(), clientIp: () => "127.0.0.1" }));
vi.mock("./invitationActivation", () => ({
  validateInvitationActivation: mocks.validateInvitation, activateInvitation: mocks.activateInvitation,
  InvitationActivationError: class extends Error {},
}));
vi.mock("./woningPaspoortAcceptance", () => ({
  isWoningPaspoortAcceptanceActive: mocks.acceptanceActive,
  bindWoningPaspoortAcceptanceIdentity: vi.fn(), reserveWoningPaspoortAcceptanceAction: vi.fn(),
  releaseWoningPaspoortAcceptanceReservation: vi.fn(),
  consumeWoningPaspoortAcceptanceReservation: mocks.consumeReservation,
  WONINGPASPOORT_ACCEPTANCE_TOKEN_MS: 15 * 60 * 1000,
}));

import { authRouter } from "./auth";
import { sendEmail } from "./email";

const ORIGIN = "https://app.synthetic.invalid";
const EMAIL = "resident@synthetic.invalid";
const SECRET = "synthetic-token-never-log";
const privateError = `${EMAIL} token=${SECRET} <body>private-synthetic-body</body> stack-secret`;
const user = { id: 71, name: "Synthetic Resident", email: EMAIL, role: "user", isActive: true, emailVerifiedAt: new Date(), loginMethod: "email", passwordHash: null as string | null };
const registration = { name: user.name, email: EMAIL, password: "Synthetic-password-123!", termsAccepted: true, privacyVersion: REGISTRATION_PRIVACY_VERSION, termsVersion: REGISTRATION_TERMS_VERSION, marketingOptIn: false };
const forgedHeaders = { Origin: "https://attacker.invalid", Host: "attacker-host.invalid", "X-Forwarded-Host": "attacker-proxy.invalid", "X-Forwarded-Proto": "https" };
let server: Server;
let port: number;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use("/api/auth", authRouter);
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  port = (server.address() as { port: number }).port;
});
afterAll(async () => { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); });
beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  vi.stubEnv("QUICK_ACTIVATE_ENABLED", "true");
  vi.stubEnv("QUICK_ACTIVATE_APP_ORIGIN", ORIGIN);
  vi.stubEnv("COMFORTABEL_FREE_REGISTRATION_RELEASE", "true");
  mocks.getDb.mockRejectedValue(new Error("UNEXPECTED_DATABASE_ADAPTER_ACCESS"));
  mocks.send.mockResolvedValue({ error: null, data: { id: "synthetic-receipt" } });
  mocks.gate.mockReturnValue(null); // injected test gate, never a production flag
  mocks.session.mockResolvedValue("synthetic-session-value");
  mocks.queue.mockResolvedValue(undefined); mocks.process.mockResolvedValue(undefined);
  mocks.acceptanceActive.mockReturnValue(false); mocks.consumeReservation.mockReturnValue(false);
  mocks.fetch.mockImplementation(() => { throw new Error("REAL_PROVIDER_FORBIDDEN"); });
  vi.stubGlobal("fetch", mocks.fetch);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  expect(process.env.DATABASE_URL).toBeUndefined();
  expect(process.env.DRIZZLE_DATABASE_URL).toBeUndefined();
  expect(process.env.RESEND_API_KEY).toBeUndefined();
});
afterEach(() => {
  expect(mocks.fetch).not.toHaveBeenCalled();
  vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks();
});

async function post(path: string, body: unknown, headers: Record<string, string> = forgedHeaders) {
  const payload = JSON.stringify(body);
  return await new Promise<{ status: number; body: any; headers: Record<string, unknown> }>((resolve, reject) => {
    const req = httpRequest({ hostname: "127.0.0.1", port, path: `/api/auth${path}`, method: "POST", headers: { ...headers, "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) } }, res => {
      let text = "";
      res.setEncoding("utf8"); res.on("data", part => { text += part; });
      res.on("end", () => resolve({ status: res.statusCode!, body: JSON.parse(text), headers: res.headers }));
    });
    req.on("error", reject); req.end(payload);
  });
}
function rows(values: unknown[]) {
  const query: any = { from: vi.fn(() => query), where: vi.fn(() => query), limit: vi.fn(async () => values) };
  return query;
}
function fakeDb(found: unknown[] = [user]) {
  const writes: Array<{ table: unknown; kind: string; value: any }> = [];
  const db: any = {
    select: vi.fn(() => rows(found)),
    update: vi.fn((table: unknown) => ({ set: (value: unknown) => ({ where: vi.fn(async () => { writes.push({ table, kind: "update", value }); return [{ affectedRows: 1 }]; }) }) })),
    insert: vi.fn((table: unknown) => ({ values: vi.fn(async (value: unknown) => { writes.push({ table, kind: "insert", value }); return [{ insertId: user.id }]; }) })),
    transaction: vi.fn(async (work: (tx: unknown) => Promise<unknown>) => work(db)),
  };
  mocks.getDb.mockResolvedValue(db);
  return { db, writes };
}
function mailPayload() { expect(mocks.send).toHaveBeenCalledTimes(1); return mocks.send.mock.calls[0][0] as { html: string; text: string }; }
function assertPrivateErrorAbsent(result: unknown) {
  const output = JSON.stringify({ result, errors: vi.mocked(console.error).mock.calls, warnings: vi.mocked(console.warn).mock.calls, logs: vi.mocked(console.log).mock.calls });
  for (const secret of [EMAIL, SECRET, "private-synthetic-body", "stack-secret"]) expect(output).not.toContain(secret);
}

const invalidOrigins = [undefined, "", " ", "http://app.synthetic.invalid", "//app.synthetic.invalid", "https:///app.synthetic.invalid", "https://user:password@app.synthetic.invalid", "https://app.synthetic.invalid/subpath", "https://app.synthetic.invalid/?next=evil", "https://app.synthetic.invalid/#evil", "https://app.synthetic.invalid?", "https://app.synthetic.invalid#", "https://app.synthetic.invalid\\evil", "https://app.synthetic.invalid\n", "https://app.synthetic.invalid https://evil.invalid", "https://app.synthetic.invalid,evil.invalid", "https://app.synthetic.invalid:99999", "https://%"];

describe("configured auth mail origin — actual HTTP, fake DB and send adapters", () => {
  it.each(invalidOrigins)("missing/invalid origin %s rejects reset AND verification before any DB/token/mail write despite forged headers", async value => {
    vi.stubEnv("QUICK_ACTIVATE_APP_ORIGIN", value);
    for (const [path, body] of [["/forgot-password", { email: EMAIL }], ["/register", registration]] as const) {
      const result = await post(path, body);
      expect(result.status).toBe(503);
      expect(result.body).toEqual({ error: "E-mailverzending is tijdelijk niet beschikbaar.", code: "AUTH_MAIL_ORIGIN_UNAVAILABLE" });
      expect(result.headers["set-cookie"]).toBeUndefined();
    }
    expect(mocks.getDb).not.toHaveBeenCalled(); expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.session).not.toHaveBeenCalled(); expect(mocks.gate).not.toHaveBeenCalled();
  });

  it("ignores forged Origin/Host/body/query destinations and uses configured reset path while preserving expiry and identity", async () => {
    vi.stubEnv("QUICK_ACTIVATE_APP_ORIGIN", `${ORIGIN}/`);
    const before = Date.now(); const fixture = fakeDb();
    const result = await post("/forgot-password?origin=https://query-evil.invalid", { email: ` ${EMAIL.toUpperCase()} `, origin: "https://body-evil.invalid", returnTo: "//body-evil.invalid" });
    expect(result.status).toBe(200); expect(result.body.success).toBe(true);
    const token = fixture.writes.find(write => write.table === passwordResetTokens && write.kind === "insert")!.value;
    expect(token).toMatchObject({ userId: user.id, token: expect.stringMatching(/^[a-f0-9]{96}$/) });
    expect(token.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 2 * 60 * 60 * 1000);
    expect(token.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 2 * 60 * 60 * 1000);
    expect(fixture.writes.map(write => write.kind)).toEqual(["update", "insert"]);
    expect(fixture.writes.some(write => write.table === users)).toBe(false);
    const mail = mailPayload(); expect(mail.text).toContain(`${ORIGIN}/wachtwoord-reset?token=${token.token}`);
    expect(mail.html).not.toMatch(/attacker|body-evil|query-evil/); expect(mail.text).not.toMatch(/attacker|body-evil|query-evil/);
    expect(JSON.stringify(result.body)).not.toContain(token.token);
    expect(mocks.gate).toHaveBeenCalledWith("email", { capability: "email", purpose: "password_reset", recipient: EMAIL });
    expect(result.headers["set-cookie"]).toBeUndefined(); expect(mocks.session).not.toHaveBeenCalled();
  });

  it("uses only configured verification path and preserves inactive account/hash/24-hour token/consent transaction", async () => {
    const before = Date.now(); const fixture = fakeDb([]);
    const result = await post("/register", registration);
    expect(result.status).toBe(202); expect(fixture.db.transaction).toHaveBeenCalledTimes(1);
    const account = fixture.writes.find(write => write.table === users)!.value;
    expect(account).toMatchObject({ email: EMAIL, loginMethod: "email", isActive: false, emailVerifiedAt: null });
    expect(bcrypt.getRounds(account.passwordHash)).toBe(12);
    expect(await bcrypt.compare(registration.password, account.passwordHash)).toBe(true);
    const token = fixture.writes.find(write => write.table === emailVerificationTokens)!.value;
    expect(token.userId).toBe(user.id); expect(token.token).toMatch(/^[a-f0-9]{96}$/);
    expect(token.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 24 * 60 * 60 * 1000);
    expect(token.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 24 * 60 * 60 * 1000);
    const mail = mailPayload(); expect(mail.text).toContain(`${ORIGIN}/api/auth/verify-email?token=${token.token}`);
    expect(mail.html + mail.text).not.toContain("attacker");
    expect(mocks.gate).toHaveBeenCalledWith("email", { capability: "email", purpose: "email_verification", recipient: EMAIL });
    expect(mocks.session).not.toHaveBeenCalled(); expect(mocks.queue).not.toHaveBeenCalled(); expect(mocks.process).not.toHaveBeenCalled();
  });

  it("never overwrites an existing account or issues verification token/mail", async () => {
    const fixture = fakeDb(); const result = await post("/register", registration);
    expect(result.status).toBe(202); expect(fixture.writes).toEqual([]); expect(mocks.send).not.toHaveBeenCalled();
  });

  it("returns existing generic unknown-account response without token/mail writes", async () => {
    const fixture = fakeDb([]); const result = await post("/forgot-password", { email: EMAIL });
    expect(result.body).toEqual({ success: true, message: "Als dit e-mailadres bekend is, ontvangt u een resetlink." });
    expect(fixture.writes).toEqual([]); expect(mocks.send).not.toHaveBeenCalled();
  });

  it("applies safe origin to recovery even with Quick Activate disabled", async () => {
    vi.stubEnv("QUICK_ACTIVATE_ENABLED", "false"); vi.stubEnv("QUICK_ACTIVATE_APP_ORIGIN", undefined);
    expect((await post("/forgot-password", { email: EMAIL })).status).toBe(503);
    expect(mocks.getDb).not.toHaveBeenCalled(); expect(mocks.send).not.toHaveBeenCalled();
  });

  it.each([undefined, "https://app.synthetic.invalid/not-an-origin"])("preserves invitation activation/session when optional welcome origin is %s", async origin => {
    vi.stubEnv("QUICK_ACTIVATE_APP_ORIGIN", origin);
    const fixture = fakeDb(); const activated = { id: user.id, email: EMAIL, name: user.name, role: "user" };
    mocks.validateInvitation.mockResolvedValue({}); mocks.activateInvitation.mockResolvedValue(activated);
    const result = await post("/register", { ...registration, inviteToken: "synthetic-invitation" });
    expect(result.status).toBe(201); expect(result.body).toEqual(activated);
    expect(mocks.validateInvitation).toHaveBeenCalledWith(fixture.db, "synthetic-invitation", EMAIL);
    expect(mocks.activateInvitation).toHaveBeenCalledTimes(1);
    const activation = mocks.activateInvitation.mock.calls[0][1];
    expect(activation.token).toBe("synthetic-invitation"); expect(bcrypt.getRounds(activation.passwordHash)).toBe(12);
    expect(mocks.session).toHaveBeenCalledWith(user.id); expect(result.headers["set-cookie"]).toBeDefined();
    expect(mocks.send).not.toHaveBeenCalled(); expect(mocks.process).toHaveBeenCalledWith(user.id);
  });

  it("welcome link also ignores attacker Origin/Host when configuration exists", async () => {
    fakeDb(); mocks.validateInvitation.mockResolvedValue({}); mocks.activateInvitation.mockResolvedValue({ id: user.id, email: EMAIL, name: user.name, role: "user" });
    expect((await post("/register", { ...registration, inviteToken: "synthetic-invitation" })).status).toBe(201);
    const mail = mailPayload(); expect(mail.text).toContain(`${ORIGIN}/login`); expect(mail.text + mail.html).not.toContain("attacker");
  });
});

describe("retained auth validation and account permissions", () => {
  it.each([
    ["/forgot-password", {}, "E-mail is verplicht"],
    ["/reset-password", { token: SECRET, password: "short" }, "Wachtwoord moet minimaal 8 tekens bevatten"],
    ["/reset-password", { password: registration.password }, "Token en wachtwoord zijn verplicht"],
    ["/register", { ...registration, password: "short" }, "Wachtwoord moet minimaal 8 tekens bevatten"],
    ["/register", { ...registration, email: "invalid" }, "Ongeldig e-mailadres"],
    ["/login", { email: EMAIL }, "E-mail en wachtwoord zijn verplicht"],
  ])("%s preserves invalid-input response before DB/mail", async (path, body, error) => {
    vi.stubEnv("QUICK_ACTIVATE_APP_ORIGIN", undefined);
    const result = await post(path as string, body);
    expect(result.status).toBe(400); expect(result.body).toEqual({ error });
    expect(mocks.getDb).not.toHaveBeenCalled(); expect(mocks.send).not.toHaveBeenCalled();
  });

  it("does not open self-registration when its existing gate is closed", async () => {
    vi.stubEnv("COMFORTABEL_FREE_REGISTRATION_RELEASE", "false");
    const result = await post("/register", registration);
    expect(result.status).toBe(403); expect(result.body.code).toBe("INVITATION_REQUIRED"); expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("retains legal consent gate without account/token/mail mutation", async () => {
    const fixture = fakeDb([]); const result = await post("/register", { ...registration, termsAccepted: false });
    expect(result.status).toBe(400); expect(result.body.code).toBe("LEGAL_CONSENT_REQUIRED");
    expect(fixture.writes).toEqual([]); expect(mocks.send).not.toHaveBeenCalled();
  });

  it.each([undefined, new Date()])("rejects passwordless account login, including verifiedAt %s", async verifiedAt => {
    const fixture = fakeDb([{ ...user, emailVerifiedAt: verifiedAt, passwordHash: null }]);
    const result = await post("/login", { email: EMAIL, password: registration.password });
    expect(result.status).toBe(401); expect(fixture.writes).toEqual([]); expect(mocks.session).not.toHaveBeenCalled();
  });

  it.each([
    { isActive: false, emailVerifiedAt: new Date(), status: 403 },
    { isActive: true, emailVerifiedAt: null, status: 403 },
    { isActive: true, emailVerifiedAt: new Date(), status: 401 },
  ])("retains inactive/unverified/wrong-password login boundary $status", async entry => {
    const hash = await bcrypt.hash(registration.password, 12);
    const fixture = fakeDb([{ ...user, ...entry, passwordHash: hash }]);
    const result = await post("/login", { email: EMAIL, password: "wrong-password" });
    expect(result.status).toBe(entry.status); expect(fixture.writes).toEqual([]); expect(mocks.session).not.toHaveBeenCalled();
  });

  it.each([{ tokens: [] }, { tokens: [{ id: 19, userId: user.id, usedAt: new Date() }] }])("unknown/used reset token preserves password and permissions", async ({ tokens }) => {
    const fixture = fakeDb(tokens); const result = await post("/reset-password", { token: SECRET, password: registration.password });
    expect(result.status).toBe(400); expect(fixture.writes).toEqual([]); expect(mocks.session).not.toHaveBeenCalled();
  });

  it("successful reset only changes existing passwordHash and consumes token; ordinary login uses same identity/role", async () => {
    // These existing non-mail routes do not acquire a new origin requirement.
    vi.stubEnv("QUICK_ACTIVATE_APP_ORIGIN", undefined);
    const fixture = fakeDb([{ id: 19, userId: user.id, usedAt: null }]);
    const result = await post("/reset-password", { token: SECRET, password: registration.password });
    expect(result.status).toBe(200);
    expect(fixture.writes).toHaveLength(2);
    const account = fixture.writes.find(write => write.table === users)!.value;
    expect(Object.keys(account)).toEqual(["passwordHash"]); expect(bcrypt.getRounds(account.passwordHash)).toBe(12);
    expect(fixture.writes.find(write => write.table === passwordResetTokens)!.value).toEqual({ usedAt: expect.any(Date) });
    expect(mocks.session).not.toHaveBeenCalled(); expect(mocks.send).not.toHaveBeenCalled();
    const loginFixture = fakeDb([{ ...user, passwordHash: account.passwordHash }]);
    const login = await post("/login", { email: EMAIL, password: registration.password });
    expect(login.status).toBe(200); expect(login.body).toEqual({ id: user.id, email: EMAIL, name: user.name, role: "user" });
    expect(loginFixture.writes).toEqual([{ table: users, kind: "update", value: { lastSignedIn: expect.any(Date) } }]);
    expect(mocks.session).toHaveBeenCalledWith(user.id); expect(mocks.process).toHaveBeenCalledWith(user.id);
  });
});

describe("safe provider results and fixed-code logging", () => {
  const input = { to: EMAIL, subject: SECRET, html: "<body>private-synthetic-body</body>" };
  it("preserves successful public result with no provider receipt/payload logging", async () => {
    expect(await sendEmail(input)).toEqual({ success: true });
    expect(mocks.send).toHaveBeenCalledTimes(1); assertPrivateErrorAbsent({ success: true });
  });
  it("redacts rejected provider objects from logs and public error", async () => {
    mocks.send.mockResolvedValue({ error: { message: privateError, name: "provider", stack: privateError }, data: null });
    const result = await sendEmail(input);
    expect(result).toEqual({ success: false, error: "E-mailverzending is tijdelijk niet beschikbaar. Probeer het later opnieuw." });
    expect(console.error).toHaveBeenCalledWith("[email] EMAIL_PROVIDER_REJECTED"); assertPrivateErrorAbsent(result);
  });
  it.each([new Error(privateError), { message: privateError, toString: () => privateError }, privateError])("redacts thrown provider cause without stringifying it", async cause => {
    mocks.send.mockRejectedValue(cause); const result = await sendEmail(input);
    expect(result).toEqual({ success: false, error: "E-mailverzending is tijdelijk niet beschikbaar. Probeer het later opnieuw." });
    expect(console.error).toHaveBeenCalledWith("[email] EMAIL_PROVIDER_UNAVAILABLE"); assertPrivateErrorAbsent(result);
  });
  it("redacts gate exceptions and never dispatches", async () => {
    mocks.gate.mockImplementation(() => { throw new Error(privateError); });
    const result = await sendEmail(input);
    expect(result.success).toBe(false); expect(result.error).toMatch(/E-mailverzending is tijdelijk niet beschikbaar/);
    expect(console.warn).toHaveBeenCalledWith("[email] EMAIL_RELEASE_BLOCKED"); expect(mocks.send).not.toHaveBeenCalled(); assertPrivateErrorAbsent(result);
  });
  it("retains actual closed capability gate despite Quick Activate enabled", async () => {
    const actual = await vi.importActual<typeof import("./featureGates")>("./featureGates");
    mocks.gate.mockImplementation(actual.assertCapabilityOpen);
    expect(actual.isCapabilityOpen("email")).toBe(false);
    const result = await sendEmail(input); expect(result.success).toBe(false); expect(mocks.send).not.toHaveBeenCalled(); assertPrivateErrorAbsent(result);
  });
  it("retains one-time acceptance reservation gate before provider dispatch", async () => {
    const result = await sendEmail({ ...input, acceptanceAction: "password_reset", acceptanceReservationId: "synthetic-reservation" });
    expect(result.success).toBe(false); expect(mocks.consumeReservation).toHaveBeenCalledWith("synthetic-reservation", EMAIL, "password_reset");
    expect(mocks.gate).not.toHaveBeenCalled(); expect(mocks.send).not.toHaveBeenCalled(); assertPrivateErrorAbsent(result);
  });
  it("reset provider failure retains generic response with only fixed log codes", async () => {
    fakeDb(); mocks.send.mockResolvedValue({ error: { message: privateError }, data: null });
    const result = await post("/forgot-password", { email: EMAIL });
    expect(result.status).toBe(200); expect(result.body).toEqual({ success: true, message: "Als dit e-mailadres bekend is, ontvangt u een e-mail met een resetlink." });
    expect(console.error).toHaveBeenCalledWith("[Auth] AUTH_PASSWORD_RESET_EMAIL_UNAVAILABLE"); assertPrivateErrorAbsent(result.body);
  });
  it("reset DB exception emits no DB payload/stack and offers existing public failure", async () => {
    mocks.getDb.mockRejectedValue(new Error(privateError));
    const result = await post("/forgot-password", { email: EMAIL });
    expect(result.status).toBe(500); expect(result.body).toEqual({ error: "Verzoek mislukt" });
    expect(console.error).toHaveBeenCalledWith("[Auth] AUTH_PASSWORD_RESET_REQUEST_FAILED"); expect(mocks.send).not.toHaveBeenCalled(); assertPrivateErrorAbsent(result.body);
  });
  it.each([
    { path: "/login", body: { email: EMAIL, password: registration.password }, code: "AUTH_LOGIN_FAILED", error: "Inloggen mislukt" },
    { path: "/reset-password", body: { token: SECRET, password: registration.password }, code: "AUTH_PASSWORD_RESET_FAILED", error: "Wachtwoord reset mislukt" },
  ])("$path DB exception preserves public error and never logs cause", async entry => {
    mocks.getDb.mockRejectedValue(new Error(privateError)); const result = await post(entry.path, entry.body);
    expect(result.status).toBe(500); expect(result.body).toEqual({ error: entry.error });
    expect(console.error).toHaveBeenCalledWith(`[Auth] ${entry.code}`); assertPrivateErrorAbsent(result.body);
  });
  it("registration DB exception emits no DB payload/stack", async () => {
    mocks.getDb.mockRejectedValue(new Error(privateError)); const result = await post("/register", registration);
    expect(result.status).toBe(500); expect(console.error).toHaveBeenCalledWith("[Auth] AUTH_ACTIVATION_FAILED");
    expect(mocks.send).not.toHaveBeenCalled(); assertPrivateErrorAbsent(result.body);
  });
});
