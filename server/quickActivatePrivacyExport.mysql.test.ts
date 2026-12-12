import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { drizzle } from "drizzle-orm/mysql2";
import { users } from "../drizzle/schema";
import { quickActivateRequests } from "../drizzle/quickActivateSchema";
import { createIsolatedTestPool } from "./test/isolatedDatabaseGuard";
import { exportMyPrivacyData } from "./privacy";

const suite = process.env.QUICK_ACTIVATE_PRIVACY_EXPORT_DB_TEST === "true" ? describe : describe.skip;
let pool: ReturnType<typeof createIsolatedTestPool>;
let db: ReturnType<typeof drizzle>;
const rollback = new Error("OWNED_SYNTHETIC_EXPORT_ROLLBACK");
suite("actual MySQL Quick privacy export authoritative resident scope", () => {
  beforeAll(() => {
    expect(process.env.DATABASE_URL).toBeUndefined(); expect(process.env.DRIZZLE_DATABASE_URL).toBeUndefined();
    expect(process.env.RESEND_API_KEY).toBeUndefined(); pool = createIsolatedTestPool(); db = drizzle(pool);
  });
  afterAll(async () => { await pool?.end(); });
  it("verified same email cannot export unbound/other-account requests or pilotledgers", async () => {
    let checked = false;
    try {
      await db.transaction(async tx => {
        const prefix = randomUUID();
        const email = `${prefix}@synthetisch.invalid`;
        const own = await tx.insert(users).values({ name: "Synthetic Export Owner", email, role: "user", isActive: true, emailVerifiedAt: new Date() });
        const other = await tx.insert(users).values({ name: "Synthetic Other Export", email: `other-${email}`, role: "user", isActive: true });
        const ownerId = Number(own[0].insertId), otherId = Number(other[0].insertId);
        for (const [label, userId, pilotLedger] of [["own", ownerId, false], ["unbound", null, false], ["other", otherId, false], ["ledger", ownerId, true]] as const) {
          await tx.insert(quickActivateRequests).values({ requestKey: `${prefix}-${label}`, payloadHash: "a".repeat(64), tokenHash: `${label}`.padEnd(64, "b"),
            email, firstName: label, lastName: "Synthetic", addressJson: "{}", normalizedAddressKey: `${prefix}-${label}`,
            privacyVersion: "synthetic-privacy", termsVersion: "synthetic-terms", termsAcceptedAt: new Date(),
            mode: "self_service", status: "requested", deliveryStatus: "sent", expiresAt: new Date(Date.now() + 60_000), userId, pilotLedger });
        }
        const result = await exportMyPrivacyData(tx, ownerId);
        expect(result.quickActivateRequests).toHaveLength(1);
        expect(result.quickActivateRequests[0]).toMatchObject({ firstName: "own", privacyVersion: "synthetic-privacy" });
        for (const key of ["tokenHash", "requestKey", "payloadHash", "pilotCapabilityHash", "pilotParticipantHash"]) expect(result.quickActivateRequests[0]).not.toHaveProperty(key);
        expect(result.user).not.toHaveProperty("passwordHash"); checked = true;
        throw rollback;
      });
    } catch (error) { if (error !== rollback) throw error; }
    expect(checked).toBe(true);
  });
});
