import { index, int, mysqlEnum, mysqlTable, timestamp, uniqueIndex, varchar } from "drizzle-orm/mysql-core";

export const ACQUISITION_CLIENT_EVENTS = ["landing_page_view", "activation_started", "address_found"] as const;
export const ACQUISITION_SERVER_EVENTS = ["registration_submitted", "verification_email_sent", "activation_confirmed", "passport_started", "passport_completed", "subscription_started"] as const;
export const ACQUISITION_EVENT_NAMES = [...ACQUISITION_CLIENT_EVENTS, ...ACQUISITION_SERVER_EVENTS] as const;
export type AcquisitionEventName = (typeof ACQUISITION_EVENT_NAMES)[number];

/** Consent-gated first-party counts only. No account/customer/property foreign
 * key, email, address, IP, user agent, URL, referrer, session or token column.
 * staffId is the only allowed staff identifier, obtained from an active signed
 * session. Retain <=90 days; the module does not invent a scheduled cleanup job.
 */
export const acquisitionEvents = mysqlTable("acquisitionEvents", {
  id: int("id").autoincrement().primaryKey(),
  eventId: varchar("eventId", { length: 36 }).notNull(),
  funnelId: varchar("funnelId", { length: 36 }).notNull(),
  event: mysqlEnum("event", ACQUISITION_EVENT_NAMES).notNull(),
  pageSlug: varchar("pageSlug", { length: 64 }).notNull(),
  campaignId: varchar("campaignId", { length: 32 }).notNull(),
  utmSource: varchar("utmSource", { length: 32 }),
  utmMedium: varchar("utmMedium", { length: 32 }),
  utmContent: varchar("utmContent", { length: 32 }),
  staffId: int("staffId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [
  uniqueIndex("acquisitionEvents_eventId_uq").on(table.eventId),
  uniqueIndex("acquisitionEvents_funnel_event_uq").on(table.funnelId, table.event),
  index("acquisitionEvents_campaign_event_created_idx").on(table.campaignId, table.event, table.createdAt),
  index("acquisitionEvents_created_idx").on(table.createdAt),
  index("acquisitionEvents_staff_created_idx").on(table.staffId, table.createdAt),
]);

export type AcquisitionEvent = typeof acquisitionEvents.$inferSelect;
export type InsertAcquisitionEvent = typeof acquisitionEvents.$inferInsert;
