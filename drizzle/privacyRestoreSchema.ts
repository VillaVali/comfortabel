import { int, mysqlEnum, mysqlTable, timestamp, varchar, index, uniqueIndex } from "drizzle-orm/mysql-core";

// App-DB projections, NOT the authoritative journal/restore gate. They may be
// restored/rolled back and are rebuilt from the external verified journal.
export const privacyRestoreEpochs = mysqlTable("privacyRestoreEpochs", {
  id: varchar("id", { length: 36 }).primaryKey(),
  status: mysqlEnum("status", ["quarantined", "replaying", "blocked", "verified", "opened"]).default("quarantined").notNull(),
  journalSequence: int("journalSequence").notNull(),
  journalHead: varchar("journalHead", { length: 64 }).notNull(),
  policy: varchar("policy", { length: 64 }).notNull(),
  lastCode: varchar("lastCode", { length: 64 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, t => [index("privacyRestoreEpochs_status_idx").on(t.status)]);

export const privacyRestoreJobs = mysqlTable("privacyRestoreJobs", {
  id: int("id").autoincrement().primaryKey(),
  jobKey: varchar("jobKey", { length: 128 }).notNull(),
  subjectKey: varchar("subjectKey", { length: 64 }).notNull(),
  intentSequence: int("intentSequence").notNull(),
  epochId: varchar("epochId", { length: 36 }),
  status: mysqlEnum("status", ["pending", "retry", "blocked_storage", "completed"]).default("pending").notNull(),
  attemptCount: int("attemptCount").default(0).notNull(),
  nextAttemptAt: timestamp("nextAttemptAt"),
  lastCode: varchar("lastCode", { length: 64 }),
  receiptHash: varchar("receiptHash", { length: 64 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, t => [uniqueIndex("privacyRestoreJobs_key_uq").on(t.jobKey), index("privacyRestoreJobs_due_idx").on(t.status, t.nextAttemptAt)]);
