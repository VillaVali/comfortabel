import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { promises as fs } from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { assertIsolatedTestDatabaseUrl, createIsolatedTestPool } from "./test/isolatedDatabaseGuard";
import { FileErasureJournal, GENESIS_HEAD, JournalAnchor, PrivacyKeyCodec } from "./privacyRestoreJournal";
import { DrizzlePrivacyRestoreDb } from "./privacyRestoreDb";
import { LocalTestPrivacyFileAdapter } from "./privacyRestoreFiles";
import { PrivacyRestoreService, authorizeRestoreAdminFromResolvedSession } from "./privacyRestore";

const enabled = process.env.PRIVACY_RESTORE_MYSQL_TEST === "true";
const describeDb = enabled ? describe : describe.skip;
describeDb("Execution003 real guarded MySQL product integration; own namespace only", () => {
  let pool: ReturnType<typeof createIsolatedTestPool>;
  let db: any;
  let own: number; let other: number; let customer: number; let property: number;
  let ownDocument: number; let sharedDocument: number; let financialDocument: number;
  let adapter: DrizzlePrivacyRestoreDb; let service: PrivacyRestoreService; let journal: FileErasureJournal;
  let objects: string; let originalUser: any; let originalProfile: any;
  let linkedUser: number; let staff: number; let staffRequest: number; let unboundRequest: number;
  let originalQuickRequests: any[];
  let scope = randomUUID();
  const ownObjectKey = `private/${scope}/one.bin`;
  let codec = new PrivacyKeyCodec(Buffer.alloc(32, 7), "execution003-mysql");
  const auth = () => authorizeRestoreAdminFromResolvedSession({ id: 999991, role: "admin", isActive: true });
  async function insertRequest(userId: number | null, initiatedByUserId: number | null,
    key: string, status: "requested" | "confirmed" | "claim_pending", email: string) {
    // Synthetic fixtures, not scrub placeholders or authentication evidence.
    const tokenHash = createHash("sha256").update(`fixture-only:${scope}:${key}`).digest("hex");
    const [result]: any = await pool.execute(
      "INSERT INTO quickActivateRequests(requestKey,payloadHash,tokenHash,email,firstName,lastName,addressJson,normalizedAddressKey,privacyVersion,termsVersion,termsAcceptedAt,followupConsent,analyticsConsent,mode,initiatedByUserId,residentConsentAt,status,expiresAt,confirmedAt,userId,propertyId) VALUES(?,?,?,?,?,?,?,?,?,?,?,true,true,?,?,?,?,?,?,?,?)",
      [`privacy-${scope}-${key}`, "a".repeat(64), tokenHash, email, "Synthetic", "Resident",
        JSON.stringify({ street: "Synthetic privacy street", houseNumber: "1", postalCode: "0000XX" }),
        "0000XX-1", "v1.7", "v1.3", "2026-12-02 00:00:00",
        initiatedByUserId == null ? "self_service" : "assisted", initiatedByUserId,
        initiatedByUserId == null ? null : "2026-12-02 00:00:00", status, "2027-01-01 00:00:00",
        status === "requested" ? null : "2026-12-02 00:01:00", userId, userId == null ? null : property]);
    return Number(result.insertId);
  }
  beforeAll(async () => {
    // Mandatory BEFORE any connection factory/import path. Only dedicated parent
    // empty Execution003 DB accepted; never inherited DATABASE_URL or old A/B DB.
    const config = assertIsolatedTestDatabaseUrl(process.env.TEST_DATABASE_URL);
    const release = process.env.RELEASE_NAMESPACE;
    const ownedRelease = release === "comfortabel_release3_7cf93532fb91" && config.database === release;
    if (config.database !== "comfortabel_exec003_830923d0" && !ownedRelease) throw Error("dedicated owned privacy DB required");
    pool = createIsolatedTestPool(config.url);
    const { drizzle } = await import("drizzle-orm/mysql2"); db = drizzle(pool);
    // Parent/migrationagent applies the reviewed additive manifest. This test
    // does NOT ALTER, DROP, RESET or migrate the retained own loopback DB.
    const [columns]: any = await pool.execute("SELECT COLUMN_NAME, IS_NULLABLE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='quickActivateRequests'");
    const metadata = new Map(columns.map((row: any) => [row.COLUMN_NAME, row.IS_NULLABLE]));
    for (const column of ["requestKey", "payloadHash", "tokenHash", "email", "firstName", "lastName", "addressJson", "normalizedAddressKey"])
      if (metadata.get(column) !== "YES") throw Error("reviewed nullable Quick schema migration required before test");
    for (const column of ["pilotLedger", "pilotParticipantHash", "pilotInviteHash", "pilotCapabilityHash", "pilotRequestKey"])
      if (!metadata.has(column)) throw Error("reviewed pilot schema migration required before test");
    const insert = async (sql: string, values: (string | number | null)[]) => { const [result]: any = await pool.execute(sql, values); return Number(result.insertId); };
    own = await insert("INSERT INTO users(name,email,passwordHash,isActive,createdAt) VALUES(?,?,?,true,?)", ["Synthetic privacy own", `privacy-${scope}@synthetisch.invalid`, "fixture-not-credential", "2026-12-01 00:00:00"]);
    other = await insert("INSERT INTO users(name,email,isActive,createdAt) VALUES(?,?,true,?)", ["Synthetic privacy other", `privacy-other-${scope}@synthetisch.invalid`, "2026-12-01 00:00:00"]);
    customer = await insert("INSERT INTO customers(userId,firstName,lastName,email,phone,notes) VALUES(?,?,?,?,?,?)", [own, "Synthetic", "Own", `customer-${scope}@synthetisch.invalid`, "private-test", "private-test"]);
    property = await insert("INSERT INTO properties(customerId,street,houseNumber,postalCode,city,buildYear) VALUES(?,?,?,?,?,?)", [customer, "Synthetic privacy street", "1", "0000XX", "Synthetic", 1980]);
    await insert("INSERT INTO propertyMembers(propertyId,userId,role,status) VALUES(?,?,'owner','active'),(?,?,'partner','active')", [property, own, property, other]);
    await insert("INSERT INTO userProfile(userId,phone,marketingOptIn) VALUES(?,?,true)", [own, "private-profile"]);
    await insert("INSERT INTO consents(userId,consentType,granted) VALUES(?,'synthetic-marketing',true)", [own]);
    await insert("INSERT INTO invitations(customerId,email,token,expiresAt) VALUES(?,?,?,?)", [customer, `invitation-${scope}@synthetisch.invalid`, `synthetic-${scope}`, "2027-01-01 00:00:00"]);
    objects = `/home/ubuntu/execution-003-20261210/privacy/mysql-fixtures/${scope}/live/objects`;
    const outside = `/home/ubuntu/execution-003-20261210/privacy/mysql-fixtures/${scope}/outside-restore`;
    await fs.mkdir(objects, { recursive: true, mode: 0o700 }); await fs.mkdir(outside, { recursive: true, mode: 0o700 });
    for (const key of [ownObjectKey, "shared/house.bin", "financial/invoice.bin"]) {
      await fs.mkdir(path.dirname(path.join(objects, key)), { recursive: true, mode: 0o700 });
      await fs.writeFile(path.join(objects, key), "own synthetic bytes", { mode: 0o600 });
    }
    ownDocument = await insert("INSERT INTO documents(propertyId,type,title,fileUrl,fileKey,uploadedBy) VALUES(NULL,'foto','private-title','synthetic-private-url',?,?)", [ownObjectKey, own]);
    sharedDocument = await insert("INSERT INTO documents(propertyId,type,title,fileUrl,fileKey,uploadedBy) VALUES(?,'foto','shared-title','synthetic-shared-url','shared/house.bin',?)", [property, own]);
    financialDocument = await insert("INSERT INTO documents(propertyId,type,title,fileUrl,fileKey,uploadedBy) VALUES(NULL,'factuur','legal-title','synthetic-financial-url','financial/invoice.bin',?)", [own]);
    const subscription = await insert("INSERT INTO subscriptions(customerId,propertyId,planCode,status,currency,amountMinor,vatRateBps,vatAmountMinor,provider) VALUES(?,?,'basis','active','EUR',10000,2100,1736,'synthetic')", [customer, property]);
    await insert("INSERT INTO paymentTransactions(subscriptionId,customerId,provider,transactionType,status,currency,amountMinor,idempotencyKey) VALUES(?,?,'synthetic','initial','paid','EUR',10000,?)", [subscription, customer, `privacy-${scope}`]);
    let anchor: JournalAnchor = { expectedHead: GENESIS_HEAD, minSequence: 0 };
    journal = new FileErasureJournal({ directory: outside, appDataRoots: [path.dirname(objects)], codec, outsideRestoreBoundary: true,
      trustedAnchor: { async read() { return { ...anchor }; }, async advance(previous, next) {
        if (JSON.stringify(anchor) !== JSON.stringify(previous) || next.minSequence !== previous.minSequence + 1) throw Error("external fixture CAS failed"); anchor = { ...next }; } } });
    await journal.initializeEmpty(); adapter = new DrizzlePrivacyRestoreDb(db, codec, { execution: "synthetic" });
    service = new PrivacyRestoreService({ journal, db: adapter, codec, files: new LocalTestPrivacyFileAdapter(objects) });
    const [userRows]: any = await pool.execute("SELECT * FROM users WHERE id=?", [own]); originalUser = userRows[0];
    const [profileRows]: any = await pool.execute("SELECT * FROM userProfile WHERE userId=?", [own]); originalProfile = profileRows[0];
    linkedUser = await insert("INSERT INTO users(name,email,isActive,createdAt) VALUES(?,?,true,?)", ["Synthetic linked own", `privacy-linked-${scope}@synthetisch.invalid`, "2026-12-01 00:00:00"]);
    staff = await insert("INSERT INTO users(name,email,role,isActive,createdAt) VALUES(?,?,'comfortabel_employee',true,?)", ["Synthetic privacy staff", `privacy-staff-${scope}@synthetisch.invalid`, "2026-12-01 00:00:00"]);
    await insert("INSERT INTO userProfile(userId,phone,marketingOptIn) VALUES(?,?,true)", [linkedUser, "linked-private-profile"]);
    await insert("INSERT INTO consents(userId,consentType,granted) VALUES(?,'synthetic-marketing',true)", [linkedUser]);
    await insertRequest(linkedUser, staff, "linked-confirmed", "confirmed", `privacy-linked-${scope}@synthetisch.invalid`);
    await insertRequest(linkedUser, null, "linked-pending", "claim_pending", `privacy-linked-${scope}@synthetisch.invalid`);
    staffRequest = await insertRequest(other, staff, "staff-other", "claim_pending", `privacy-other-${scope}@synthetisch.invalid`);
    unboundRequest = await insertRequest(null, null, "unbound-same-email", "requested", originalUser.email);
    const [quickRows]: any = await pool.execute("SELECT * FROM quickActivateRequests WHERE userId=? OR id IN(?,?) ORDER BY id", [linkedUser, staffRequest, unboundRequest]);
    originalQuickRequests = quickRows;
  });
  afterAll(async () => { if (pool) await pool.end(); });
  it("real DDL stores own pending job before private appdata changes", async () => {
    const result = await service.recordErasureIntent(own); expect(result.intentSequence).toBe(1);
    const [rows]: any = await pool.execute("SELECT status,subjectKey,intentSequence FROM privacyRestoreJobs WHERE jobKey='intent:1' AND subjectKey=?", [codec.subject((await adapter.getSubject(own))!)]);
    expect(rows[0].status).toBe("pending"); expect(rows[0].subjectKey).toMatch(/^[a-f0-9]{64}$/);
    const [users]: any = await pool.execute("SELECT name,isActive FROM users WHERE id=?", [own]); expect(users[0].name).toBe("Synthetic privacy own"); expect(users[0].isActive).toBe(1);
  });
  it("real linked requests are scrubbed with NULL fields, preserving exact evidence and genuine bindings", async () => {
    const subject = await adapter.getSubject(linkedUser);
    expect(await adapter.verifyPrivateAbsent(subject!)).toBe(false);
    await adapter.erasePrivate(subject!); expect(await adapter.verifyPrivateAbsent(subject!)).toBe(true);
    const [rows]: any = await pool.execute("SELECT * FROM quickActivateRequests WHERE userId=? ORDER BY id", [linkedUser]);
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row).toMatchObject({ email: null, firstName: null, lastName: null, addressJson: null, normalizedAddressKey: null,
        tokenHash: null, payloadHash: null, pilotParticipantHash: null, pilotInviteHash: null, pilotCapabilityHash: null,
        pilotRequestKey: null, followupConsent: 0, analyticsConsent: 0, userId: linkedUser, propertyId: property,
        privacyVersion: "v1.7", termsVersion: "v1.3" });
      const original = originalQuickRequests.find(r => r.id === row.id);
      for (const key of ["termsAcceptedAt", "confirmedAt", "status", "initiatedByUserId", "residentConsentAt", "requestKey"])
        expect(row[key], key).toEqual(original[key]);
    }
    const [profiles]: any = await pool.execute("SELECT phone FROM userProfile WHERE userId=?", [linkedUser]); expect(profiles).toHaveLength(0);
    // Refresh only own scrubbed fixture baseline for subsequent preservation asserts.
    const [baseline]: any = await pool.execute("SELECT * FROM quickActivateRequests WHERE userId=? OR id IN(?,?) ORDER BY id", [linkedUser, staffRequest, unboundRequest]);
    originalQuickRequests = baseline;
  });
  it("real staff erasure is not resident erasure; unrelated and unbound same-email requests survive", async () => {
    const subject = await adapter.getSubject(staff);
    await adapter.erasePrivate(subject!); expect(await adapter.verifyPrivateAbsent(subject!)).toBe(true);
    const [quickRows]: any = await pool.execute("SELECT * FROM quickActivateRequests WHERE userId=? OR id IN(?,?) ORDER BY id", [linkedUser, staffRequest, unboundRequest]);
    expect(quickRows).toEqual(originalQuickRequests);
    const [resident]: any = await pool.execute("SELECT name,isActive FROM users WHERE id=?", [other]);
    expect(resident[0]).toMatchObject({ name: "Synthetic privacy other", isActive: 1 });
  });
  it("real MySQL erases private fields/tokens/invitations, local bytes and preserves membership/property/financial minimum", async () => {
    const admin = auth(); await service.startRestore(admin); expect((await service.replay(admin)).status).toBe("replayed");
    expect(await adapter.verifyPrivateAbsent((await adapter.getSubject(own))!)).toBe(true);
    const [members]: any = await pool.execute("SELECT userId,status FROM propertyMembers WHERE propertyId=? ORDER BY userId", [property]);
    expect(members).toHaveLength(2); expect(members.every((m: any) => m.status === "active")).toBe(true);
    const [payments]: any = await pool.execute("SELECT amountMinor,status FROM paymentTransactions WHERE customerId=?", [customer]); expect(payments[0]).toMatchObject({ amountMinor: 10000, status: "paid" });
    const [shared]: any = await pool.execute("SELECT title,fileUrl FROM documents WHERE id IN(?,?) ORDER BY id", [sharedDocument, financialDocument]); expect(shared.map((r: any) => r.title)).toEqual(["shared-title", "legal-title"]);
    const [otherUser]: any = await pool.execute("SELECT name,isActive FROM users WHERE id=?", [other]); expect(otherUser[0]).toMatchObject({ name: "Synthetic privacy other", isActive: 1 });
    const [quickRows]: any = await pool.execute("SELECT * FROM quickActivateRequests WHERE userId=? OR id IN(?,?) ORDER BY id", [linkedUser, staffRequest, unboundRequest]);
    expect(quickRows).toEqual(originalQuickRequests);
    await service.verifyRestore(admin); expect((await service.accessDecision()).open).toBe(false); await service.unquarantine(admin); expect((await service.accessDecision()).open).toBe(true);
  });
  it("real reintroduced pre-erasure identity and profile replay after a second restore stays closed until verified", async () => {
    const admin = auth(); await service.startRestore(admin);
    // Own row pre-restore reintroduction only; no provider restore or global DB reset.
    await pool.execute("UPDATE users SET name=?,email=?,passwordHash=?,isActive=true WHERE id=?", [originalUser.name, originalUser.email, originalUser.passwordHash, own]);
    await pool.execute("INSERT INTO userProfile(userId,phone,marketingOptIn) VALUES(?,?,true)", [own, originalProfile.phone]);
    await pool.execute("UPDATE documents SET title='restored-private-title',fileUrl='restored-synthetic-url' WHERE id=?", [ownDocument]);
    await fs.writeFile(path.join(objects, ownObjectKey), "synthetic restored bytes", { mode: 0o600 });
    expect((await service.accessDecision()).open).toBe(false);
    await expect(service.unquarantine(admin)).rejects.toMatchObject({ code: "RESTORE_NOT_VERIFIED" });
    expect((await service.replay(admin)).status).toBe("replayed");
    await service.verifyRestore(admin); await service.unquarantine(admin);
    expect(await adapter.verifyPrivateAbsent((await adapter.getSubject(own))!)).toBe(true);
    expect((await journal.verify()).events.filter(e => e.kind === "erasure_pending")).toHaveLength(1);
  });
  it("real restored request PII after verification blocks verify and opening without deleting its evidence or property binding", async () => {
    const admin = auth(); await service.startRestore(admin);
    expect((await service.replay(admin)).status).toBe("replayed"); await service.verifyRestore(admin);
    const restoredRequest = await insertRequest(own, null, "restored-own", "confirmed", originalUser.email);
    const [before]: any = await pool.execute("SELECT * FROM quickActivateRequests WHERE id=?", [restoredRequest]);
    expect(await adapter.verifyPrivateAbsent((await adapter.getSubject(own))!)).toBe(false);
    await expect(service.verifyRestore(admin)).rejects.toMatchObject({ code: "PRIVATE_APPDATA_REMAINS" });
    await expect(service.unquarantine(admin)).rejects.toMatchObject({ code: "PRIVATE_APPDATA_REMAINS" });
    expect((await service.accessDecision()).open).toBe(false);
    const [after]: any = await pool.execute("SELECT * FROM quickActivateRequests WHERE id=?", [restoredRequest]); expect(after).toEqual(before);
    expect(after[0]).toMatchObject({ userId: own, propertyId: property, privacyVersion: "v1.7", termsVersion: "v1.3" });
    // A new restore replay really removes restored Quick-private payload; it
    // does not just keep reporting a permanent closed-scope placeholder.
    await service.startRestore(admin); expect((await service.replay(admin)).status).toBe("replayed");
    expect(await adapter.verifyPrivateAbsent((await adapter.getSubject(own))!)).toBe(true);
    const [scrubbed]: any = await pool.execute("SELECT * FROM quickActivateRequests WHERE id=?", [restoredRequest]);
    expect(scrubbed[0]).toMatchObject({ email: null, addressJson: null, payloadHash: null, tokenHash: null,
      userId: own, propertyId: property, privacyVersion: "v1.7", termsVersion: "v1.3" });
    await service.verifyRestore(admin); await service.unquarantine(admin); expect((await service.accessDecision()).open).toBe(true);
  });
});
