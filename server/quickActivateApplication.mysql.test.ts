import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import { beforeAll, afterAll, beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import { drizzle } from "drizzle-orm/mysql2";
import { eq, inArray, like } from "drizzle-orm";
import superjson from "superjson";
import { request as httpRequest, type Server } from "node:http";
import { createIsolatedTestPool } from "./test/isolatedDatabaseGuard";
import { createApplication } from "./index";
import { createSessionToken, verifySessionToken } from "./context";
import { users, properties, documents, userProfile } from "../drizzle/schema";
import { quickActivateRequests } from "../drizzle/quickActivateSchema";
import { acquisitionEvents } from "../drizzle/acquisitionSchema";
import { exportMyPrivacyData } from "./privacy";
import { handleQuickActivateAcquisitionEvent, projectAcquisitionMilestones } from "./acquisitionLifecycle";
import { QUICK_ACTIVATE_PILOT_ORIGIN, QUICK_ACTIVATE_PILOT_COOKIE, hashPilotIdentity, signQuickActivatePilotTestInvite } from "./quickActivatePilot";

// The runtime getDb adapter returns the actual guarded MySQL transaction, not a
// fake query store. Never populate DATABASE_URL or use production bootstrap.
let applicationDb: ReturnType<typeof drizzle>;
vi.mock("./db", () => ({ getDb: async () => applicationDb }));
// No API key: trusted local sendVerification handles delivery; any SDK send fails.
vi.mock("resend", () => ({ Resend: class { emails = { send: () => { throw Error("EXTERNAL_EMAIL_FORBIDDEN"); } }; } }));

const suite = process.env.QUICK_ACTIVATE_DB_TEST === "true" ? describe : describe.skip;
suite("Quick Activate actual application, MySQL and privacy boundaries", () => {
  let pool: ReturnType<typeof createIsolatedTestPool>;
  let transactionDone: Promise<void>, releaseTransaction: () => void;
  const rollback = new Error("OWNED_HTTP_FIXTURE_ROLLBACK");
  let db: ReturnType<typeof drizzle>, server: Server, origin: string;
  let operatorId: number, existingId: number, pilotCookie: string;
  const prefix = `app-${randomUUID().slice(0, 8)}`;
  const mails = new Map<string, string>();
  let windows: string[] = [];
  const digest = (value: string) => createHash("sha256").update(value).digest("hex");
  const transport = { Host: "mijncomfortabel.nl", Origin: QUICK_ACTIVATE_PILOT_ORIGIN, "X-Forwarded-Proto": "https" };
  beforeAll(() => {
    expect(process.env.DATABASE_URL).toBeUndefined(); expect(process.env.DRIZZLE_DATABASE_URL).toBeUndefined();
    expect(process.env.RESEND_API_KEY).toBeUndefined();
    if (process.env.RELEASE_NAMESPACE !== "comfortabel_release3_7cf93532fb91" ||
      new URL(process.env.TEST_DATABASE_URL!).pathname !== "/comfortabel_release3_7cf93532fb91") throw Error("OWNED_FINAL_SCHEMA_REQUIRED");
    pool = createIsolatedTestPool();
  });
  beforeEach(async () => {
    let resolveReady!: () => void, rejectReady!: (error: unknown) => void;
    const ready = new Promise<void>((resolve, reject) => { resolveReady = resolve; rejectReady = reject; });
    // Use the transaction object: nested service transactions become SAVEPOINTs,
    // never COMMIT the outer fixture. This also covers setup/assertion failures.
    transactionDone = drizzle(pool).transaction(async tx => {
      db = tx; applicationDb = tx; resolveReady();
      await new Promise<void>(resolve => { releaseTransaction = resolve; });
      throw rollback;
    }).catch(error => { if (error !== rollback) { rejectReady(error); throw error; } });
    await ready; pilotCookie = ""; mails.clear(); windows = [];
    vi.stubEnv("QUICK_ACTIVATE_ENABLED", "true"); vi.stubEnv("ACQUISITION_PREVIEW", "true");
    vi.stubEnv("QUICK_ACTIVATE_PILOT_AUTHORIZED", "true");
    vi.stubEnv("QUICK_ACTIVATE_PILOT_MAIL_CONTRACT_ACCEPTED", "true");
    vi.stubEnv("QUICK_ACTIVATE_PILOT_ADDRESS_CONTRACT_ACCEPTED", "true");
    vi.stubEnv("QUICK_ACTIVATE_PILOT_REVOKED", "false"); vi.stubEnv("QUICK_ACTIVATE_PILOT_TEST_SIGNING", "true");
    vi.stubEnv("QUICK_ACTIVATE_APP_ORIGIN", QUICK_ACTIVATE_PILOT_ORIGIN);
    vi.stubEnv("QUICK_ACTIVATE_PILOT_SECRET", randomBytes(48).toString("base64url"));
    vi.stubEnv("QUICK_ACTIVATE_SIGNING_SECRET", "synthetic-only-application-address-secret-32-chars");
    vi.stubEnv("COMFORTABEL_SESSION_SECRET", "synthetic-only-application-session-secret-32-chars");
    vi.stubEnv("COMFORTABEL_LIMITED_RELEASE", undefined);
    const operator = await db.insert(users).values({ name: "Synthetic HTTP Operator", email: `${randomUUID()}-operator@synthetisch.invalid`, role: "comfortabel_employee", isActive: true });
    operatorId = Number(operator[0].insertId);
    const existing = await db.insert(users).values({ name: "Synthetic Policy Resident", email: `${randomUUID()}-existing@synthetisch.invalid`, role: "user", isActive: true });
    existingId = Number(existing[0].insertId);
    const resolveSession = async (token: string | undefined) => {
      const identity = token ? await verifySessionToken(token) : null;
      if (!identity) return null;
      const [row] = await db.select().from(users).where(eq(users.id, identity.userId)).limit(1);
      return row?.isActive ? row as any : null;
    };
    const app = createApplication({ acquisition: { db, resolveSession }, quickActivate: { db, resolveSession,
      appOrigin: QUICK_ACTIVATE_PILOT_ORIGIN, lookupAddress: async input => [{ postcode: input.postalCode, huisnummer: Number(input.houseNumber),
        huisletter: null, huisnummertoevoeging: input.addition || null, straatnaam: `Synthetische ${prefix}`, woonplaatsnaam: "Teststad",
        adresseerbaarobject_id: `OBJ-${prefix}-${input.houseNumber}-${input.addition}`, nummeraanduiding_id: `NUM-${prefix}-${input.houseNumber}-${input.addition}` }],
      sendVerification: async input => { mails.set(input.to, input.verifyUrl.split("#token=")[1]); return { success: true }; },
    }});
    server = app.listen(0, "127.0.0.1"); await new Promise<void>(resolve => server.once("listening", resolve));
    origin = `http://127.0.0.1:${(server.address() as any).port}`;
  });
  afterEach(async () => {
    let ownedProperties: number[] = [];
    try {
      if (windows.length) ownedProperties = (await db.select({ id: quickActivateRequests.propertyId }).from(quickActivateRequests)
        .where(inArray(quickActivateRequests.pilotWindowId, windows))).map(row => row.id).filter((id): id is number => id !== null);
    } finally {
      try { if (server) await new Promise<void>(resolve => server.close(() => resolve())); }
      finally {
        try { releaseTransaction?.(); await transactionDone; }
        finally { vi.unstubAllEnvs(); }
      }
    }
    const fresh = drizzle(pool);
    expect(await fresh.select({ id: users.id }).from(users).where(inArray(users.id, [operatorId, existingId]))).toEqual([]);
    expect(await fresh.select({ id: users.id }).from(users).where(like(users.email, `${prefix}%`))).toEqual([]);
    if (windows.length) expect(await fresh.select({ id: quickActivateRequests.id }).from(quickActivateRequests)
      .where(inArray(quickActivateRequests.pilotWindowId, windows))).toEqual([]);
    if (ownedProperties.length) expect(await fresh.select({ id: properties.id }).from(properties).where(inArray(properties.id, ownedProperties))).toEqual([]);
  });
  afterAll(async () => { await pool?.end(); });
  // Undici/fetch does not preserve the custom Host needed for this loopback
  // simulation. Node HTTP sends exact headers; Express still decides transport.
  const pilotHttp = async (path: string, body?: unknown, sessionCookie?: string) => {
    const cookie = [pilotCookie, sessionCookie].filter(Boolean).join("; ");
    return new Promise<Response>((resolve, reject) => {
      const req = httpRequest(origin + path, { method: body === undefined ? "GET" : "POST", headers: {
        ...transport, "Content-Type": "application/json", Connection: "close", ...(cookie ? { Cookie: cookie } : {}),
      } }, res => {
        const chunks: Buffer[] = []; res.on("data", chunk => chunks.push(Buffer.from(chunk)));
        res.on("end", () => {
          const headers = new Headers();
          for (const [key, value] of Object.entries(res.headers)) if (value !== undefined)
            for (const item of Array.isArray(value) ? value : [value]) headers.append(key, item);
          resolve(new Response(Buffer.concat(chunks), { status: res.statusCode, headers }));
        });
      });
      req.on("error", reject); req.end(body === undefined ? undefined : JSON.stringify(body));
    });
  };
  const post = async (path: string, body: unknown, sessionCookie?: string) => {
    const response = await pilotHttp(path, body, sessionCookie);
    return { response, body: await response.json() };
  };
  const config = async () => (await pilotHttp("/api/quick-activate/config")).json();
  async function openPilot(email: string, participantId?: number) {
    const nonce = randomBytes(32).toString("hex"), otherNonce = randomBytes(32).toString("hex");
    const [existing] = await db.select().from(users).where(eq(users.id, existingId));
    const newEmail = participantId ? `${randomUUID()}-new@synthetisch.invalid` : email;
    const windowId = randomUUID(); windows.push(windowId);
    vi.stubEnv("QUICK_ACTIVATE_PILOT_POLICY", JSON.stringify({ windowId, startsAt: new Date(Date.now() - 60_000).toISOString(),
      endsAt: new Date(Date.now() + 30 * 60_000).toISOString(), maxParticipants: 5, operatorId, participants: [
        { emailHash: hashPilotIdentity(newEmail), inviteHash: digest(participantId ? otherNonce : nonce), account: "new" },
        { emailHash: hashPilotIdentity(participantId ? email : existing.email), inviteHash: digest(participantId ? nonce : otherNonce), account: "existing", userId: participantId ?? existingId }] }));
    pilotCookie = "";
    const invite = await signQuickActivatePilotTestInvite(email, nonce);
    const exchanged = await post("/api/quick-activate/pilot/exchange", { invite });
    expect(exchanged.response.status, JSON.stringify(exchanged.body)).toBe(200);
    pilotCookie = exchanged.response.headers.get("set-cookie")!.split(";")[0];
    expect(pilotCookie).toContain(QUICK_ACTIVATE_PILOT_COOKIE + "=");
    expect((await config()).enabled).toBe(true);
  }
  const portalQuery = async (procedure: string, cookie: string, input?: unknown) => {
    const query = input === undefined ? "" : `?input=${encodeURIComponent(JSON.stringify(superjson.serialize(input)))}`;
    const response = await fetch(`${origin}/api/trpc/${procedure}${query}`, { headers: { cookie } });
    const body = await response.json();
    return { response, body, data: body.result ? superjson.deserialize(body.result.data) as any : null };
  };
  async function activate(number: string, suffix: string, analytics = false) {
    const email = `${prefix}-${randomUUID()}@synthetisch.invalid`.toLowerCase();
    await openPilot(email);
    const address = await post("/api/quick-activate/address", { postalCode: "1234AB", houseNumber: number, addition: suffix });
    expect(address.response.status, JSON.stringify(address.body)).toBe(200);
    const contract = await config(), requestKey = randomUUID(), funnelId = randomUUID();
    const payload = { addressToken: address.body.addressToken, firstName: "Synthetisch", lastName: "Bewoner", email, termsAccepted: true,
      privacyVersion: contract.privacyVersion, termsVersion: contract.termsVersion, requestKey, mode: "self_service", analyticsConsent: analytics, funnelId, campaignId: "instagram", pageSlug: "free-passport" };
    const requested = await post("/api/quick-activate/requests", payload); expect(requested.response.status, JSON.stringify(requested.body)).toBe(202);
    const [row] = await db.select().from(quickActivateRequests).where(eq(quickActivateRequests.requestKey, requestKey));
    expect(await db.select().from(users).where(eq(users.email, email))).toHaveLength(0);
    const confirmed = await post("/api/quick-activate/confirm", { token: mails.get(email) });
    expect(confirmed.response.status, JSON.stringify(confirmed.body)).toBe(200);
    const [after] = await db.select().from(quickActivateRequests).where(eq(quickActivateRequests.id, row.id));
    return { confirmed, after, payload, email, token: mails.get(email)! };
  }
  it("real HTTP creates a signed new account only on POST confirmation and one consented funnel", async () => {
    const result = await activate(String(randomInt(10000, 99999)), "", true);
    expect(result.confirmed.body).toEqual({ status: "confirmed", nextPath: "/mijn", requiresLogin: false });
    expect(result.confirmed.response.headers.get("set-cookie")).toContain("SameSite=None");
    expect(result.confirmed.response.headers.get("set-cookie")).toContain("HttpOnly");
    const cookie = result.confirmed.response.headers.get("set-cookie")!.split(";")[0];
    const parsed = await verifySessionToken(cookie.slice("mc_session=".length)); expect(parsed?.userId).toBe(result.after.userId);
    const [createdUser] = await db.select().from(users).where(eq(users.id, result.after.userId!));
    expect(createdUser.onboardingCompletedAt).toEqual(result.after.confirmedAt); expect(createdUser.onboardingCompletedAt).toBeInstanceOf(Date);
    const me = await portalQuery("auth.me", cookie); expect(me.response.status).toBe(200);
    expect(me.data).toMatchObject({ id: result.after.userId, onboardingCompletedAt: createdUser.onboardingCompletedAt });
    const ownPortal = await portalQuery("properties.myProperties", cookie); expect(ownPortal.response.status).toBe(200);
    expect(ownPortal.data).toHaveLength(1); expect(ownPortal.data[0]).toMatchObject({ id: result.after.propertyId, subscriptionType: "free", status: "wacht_op_validatie" });
    const stages = await db.select().from(acquisitionEvents).where(eq(acquisitionEvents.funnelId, result.payload.funnelId));
    expect(stages.map(row => row.event).sort()).toEqual(["activation_confirmed", "registration_submitted", "verification_email_sent"]);
    const replay = await post("/api/quick-activate/confirm", { token: result.token }, cookie); expect(replay.body.requiresLogin).toBe(true); expect(replay.response.headers.get("set-cookie")).toBeNull();
    await projectAcquisitionMilestones(db, { userId: result.after.userId!, userRole: "user", propertyId: result.after.propertyId!, completenessScore: 99 });
    await projectAcquisitionMilestones(db, { userId: result.after.userId!, userRole: "user", propertyId: result.after.propertyId!, completenessScore: 100 });
    const used = await db.select().from(acquisitionEvents).where(eq(acquisitionEvents.funnelId, result.payload.funnelId));
    expect(used.filter(row => row.event === "passport_started")).toHaveLength(1); expect(used.filter(row => row.event === "passport_completed")).toHaveLength(1); expect(used.some(row => row.event === "subscription_started")).toBe(false);
    const ownDossier = await portalQuery("properties.get", cookie, { id: result.after.propertyId }); expect(ownDossier.response.status).toBe(200);
    expect(ownDossier.data).toMatchObject({ id: result.after.propertyId, subscriptionType: "free", status: "wacht_op_validatie" });
  });
  it("a second resident cannot retrieve a claimed existing dossier even through privacy export", async () => {
    const number = String(randomInt(10000, 99999)), owner = await activate(number, "", false);
    const [prop] = await db.select().from(properties).where(eq(properties.id, owner.after.propertyId!));
    await db.insert(documents).values({ propertyId: prop.id, title: "PRIVATE OWNER DOSSIER", fileKey: "synthetic/private-owner", fileUrl: "https://invalid.example/private", uploadedBy: owner.after.userId!, category: "overig" });
    const claim = await activate(number, "A", false);
    const requestKey = randomUUID(), email = `${prefix}-claim@synthetisch.invalid`, funnelId = randomUUID();
    await openPilot(email);
    // Address proofs are recipient-bound: request a current proof, never clone the owner's token.
    const address = await post("/api/quick-activate/address", { postalCode: "1234AB", houseNumber: number, addition: "" }); expect(address.response.status).toBe(200);
    const payload = { ...owner.payload, addressToken: address.body.addressToken, email, requestKey, funnelId, analyticsConsent: true };
    expect((await post("/api/quick-activate/requests", payload)).response.status).toBe(202);
    const pending = await post("/api/quick-activate/confirm", { token: mails.get(email) }); expect(pending.response.status).toBe(200); expect(pending.body.status).toBe("claim_pending");
    const [user] = await db.select().from(users).where(eq(users.email, email)); expect(user.onboardingCompletedAt).toBeInstanceOf(Date);
    const cookie = pending.response.headers.get("set-cookie")!.split(";")[0];
    expect((await portalQuery("auth.me", cookie)).data.onboardingCompletedAt).toEqual(user.onboardingCompletedAt);
    expect((await portalQuery("properties.myProperties", cookie)).data).toEqual([]);
    expect((await portalQuery("properties.get", cookie, { id: prop.id })).response.status).toBe(403);
    await handleQuickActivateAcquisitionEvent({ eventType: "activation_confirmed", requestKey }, db);
    await post("/api/quick-activate/confirm", { token: mails.get(email) });
    const stages = await db.select().from(acquisitionEvents).where(eq(acquisitionEvents.funnelId, funnelId));
    expect(stages.map(row => row.event).sort()).toEqual(["registration_submitted", "verification_email_sent"]);
    const exported = await exportMyPrivacyData(db, user.id);
    expect(exported.properties).toHaveLength(0); expect(exported.files).toHaveLength(0); expect(JSON.stringify(exported)).not.toContain("PRIVATE OWNER DOSSIER");
    expect(exported.quickActivateRequests).toHaveLength(1); expect(JSON.stringify(exported.quickActivateRequests)).not.toContain("tokenHash");
    expect(exported.user).not.toHaveProperty("passwordHash"); expect(claim.confirmed.body.status).toBe("confirmed");
  });
  it("real HTTP preserves an existing account and incomplete onboarding without issuing a new session", async () => {
    const email = `${prefix}-existing@synthetisch.invalid`, retainedAt = new Date("2020-01-02T03:04:05Z");
    const inserted = await db.insert(users).values({ name: "Existing resident retained", email, role: "user", isActive: true,
      passwordHash: "synthetic-retained-hash", loginMethod: "email", emailVerifiedAt: retainedAt, lastSignedIn: retainedAt,
      onboardingCompletedAt: null, isFoundingMember: true, createdAt: retainedAt, updatedAt: retainedAt });
    const userId = Number(inserted[0].insertId);
    await db.insert(userProfile).values({ userId, preferredContact: "phone", marketingOptIn: true });
    const [before] = await db.select().from(users).where(eq(users.id, userId));
    const [profileBefore] = await db.select().from(userProfile).where(eq(userProfile.userId, userId));
    await openPilot(email, userId);
    const address = await post("/api/quick-activate/address", { postalCode: "1234AB", houseNumber: String(randomInt(10000, 99999)), addition: "" }); expect(address.response.status).toBe(200);
    const contract = await config(), requestKey = randomUUID();
    const requested = await post("/api/quick-activate/requests", { addressToken: address.body.addressToken, firstName: "Do not", lastName: "Overwrite",
      email, termsAccepted: true, privacyVersion: contract.privacyVersion, termsVersion: contract.termsVersion, requestKey, mode: "self_service" }); expect(requested.response.status).toBe(202);
    const [row] = await db.select().from(quickActivateRequests).where(eq(quickActivateRequests.requestKey, requestKey));
    const confirmation = await post("/api/quick-activate/confirm", { token: mails.get(email) }); expect(confirmation.response.status).toBe(200);
    expect(confirmation.body).toEqual({ status: "confirmed", nextPath: "/login", requiresLogin: true }); expect(confirmation.response.headers.get("set-cookie")).toBeNull();
    const [afterRequest] = await db.select().from(quickActivateRequests).where(eq(quickActivateRequests.id, row.id)); expect(afterRequest).toMatchObject({ userId, createdNewUser: false });
    expect((await db.select().from(users).where(eq(users.id, userId)))[0]).toEqual(before);
    expect((await db.select().from(userProfile).where(eq(userProfile.userId, userId)))[0]).toEqual(profileBefore);
    const cookie = `mc_session=${await createSessionToken(userId)}`; expect((await portalQuery("auth.me", cookie)).data.onboardingCompletedAt).toBeNull();
  });
  it("the real application quarantine blocks activation before address, database and mail adapters", async () => {
    const blocked = createApplication({ restoreMode: "quarantine", quickActivate: { db, lookupAddress: async () => { throw Error("Must not execute"); } } });
    const tmp = blocked.listen(0, "127.0.0.1"); await new Promise<void>(resolve => tmp.once("listening", resolve));
    try { const response = await fetch(`http://127.0.0.1:${(tmp.address() as any).port}/api/quick-activate/address`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ postalCode: "1234AB", houseNumber: "1" }) });
      expect(response.status).toBe(503); expect((await response.json()).error).toBe("PRIVACY_RESTORE_QUARANTINE");
    } finally { await new Promise<void>(resolve => tmp.close(() => resolve())); }
  });
});
