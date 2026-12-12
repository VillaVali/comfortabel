import { boolean, index, int, mysqlEnum, mysqlTable, text, timestamp, varchar } from "drizzle-orm/mysql-core";
import { properties, users } from "./schema";

/** E-mail possession and an address request are NOT proof of property ownership.
 * Nullable private fields represent genuine minimization, never fabricated hashes.
 * The separate pilotLedger marker identifies an internal hash-only quota record. */
export const quickActivateRequests = mysqlTable("quickActivateRequests", {
  id: int("id").autoincrement().primaryKey(),
  requestKey: varchar("requestKey", { length: 128 }).unique(),
  payloadHash: varchar("payloadHash", { length: 64 }),
  tokenHash: varchar("tokenHash", { length: 64 }).unique(),
  email: varchar("email", { length: 320 }),
  firstName: varchar("firstName", { length: 100 }),
  lastName: varchar("lastName", { length: 100 }),
  addressJson: text("addressJson"),
  normalizedAddressKey: varchar("normalizedAddressKey", { length: 64 }),
  privacyVersion: varchar("privacyVersion", { length: 80 }).notNull(),
  termsVersion: varchar("termsVersion", { length: 80 }).notNull(),
  termsAcceptedAt: timestamp("termsAcceptedAt").notNull(),
  followupConsent: boolean("followupConsent").default(false).notNull(),
  analyticsConsent: boolean("analyticsConsent").default(false).notNull(),
  campaignId: varchar("campaignId", { length: 128 }),
  funnelId: varchar("funnelId", { length: 128 }),
  pageSlug: varchar("pageSlug", { length: 128 }).default("free-passport").notNull(),
  mode: mysqlEnum("mode", ["self_service", "assisted"]).notNull(),
  initiatedByUserId: int("initiatedByUserId").references(() => users.id),
  residentConsentAt: timestamp("residentConsentAt"),
  status: mysqlEnum("status", ["requested", "confirmed", "claim_pending"]).default("requested").notNull(),
  deliveryStatus: mysqlEnum("deliveryStatus", ["pending", "sent", "failed"]).default("pending").notNull(),
  sentAt: timestamp("sentAt"),
  expiresAt: timestamp("expiresAt").notNull(),
  confirmedAt: timestamp("confirmedAt"),
  userId: int("userId").references(() => users.id),
  propertyId: int("propertyId").references(() => properties.id),
  createdNewUser: boolean("createdNewUser").default(false).notNull(),
  pilotLedger: boolean("pilotLedger").default(false).notNull(),
  pilotWindowId: varchar("pilotWindowId", { length: 64 }),
  pilotParticipantHash: varchar("pilotParticipantHash", { length: 64 }),
  pilotInviteHash: varchar("pilotInviteHash", { length: 64 }),
  pilotCapabilityHash: varchar("pilotCapabilityHash", { length: 64 }),
  pilotRedeemedAt: timestamp("pilotRedeemedAt"),
  pilotActivationCount: int("pilotActivationCount").default(0).notNull(),
  pilotResetCount: int("pilotResetCount").default(0).notNull(),
  pilotRequestKey: varchar("pilotRequestKey", { length: 128 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [
  index("quickActivateRequests_email_idx").on(table.email),
  index("quickActivateRequests_expiry_idx").on(table.status, table.expiresAt),
  index("quickActivateRequests_actor_idx").on(table.initiatedByUserId),
]);

export type QuickActivateRequest = typeof quickActivateRequests.$inferSelect;
