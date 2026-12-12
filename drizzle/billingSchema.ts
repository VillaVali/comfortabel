import { boolean, index, int, mysqlEnum, mysqlTable, timestamp, uniqueIndex, varchar, json } from "drizzle-orm/mysql-core";
import { users, customers, properties, subscriptions } from "./schema";

export const billingBindings = mysqlTable("billingBindings", {
  id: int("id").autoincrement().primaryKey(),
  requestId: varchar("requestId", { length: 160 }).notNull(),
  userId: int("userId").notNull().references(() => users.id),
  customerId: int("customerId").notNull().references(() => customers.id),
  propertyId: int("propertyId").notNull().references(() => properties.id),
  subscriptionId: int("subscriptionId").notNull().references(() => subscriptions.id),
  administrationId: varchar("administrationId", { length: 30 }).notNull(),
  contactId: varchar("contactId", { length: 30 }).notNull(),
  productId: varchar("productId", { length: 30 }).notNull(),
  templateId: varchar("templateId", { length: 30 }).notNull(),
  workflowId: varchar("workflowId", { length: 30 }).notNull(),
  baselineSubscriptionIds: json("baselineSubscriptionIds").$type<string[]>().notNull(),
  preparedAt: timestamp("preparedAt", { fsp: 3 }).notNull(),
  providerSubscriptionId: varchar("providerSubscriptionId", { length: 30 }),
  recurringId: varchar("recurringId", { length: 30 }),
  contractStart: varchar("contractStart", { length: 10 }),
  cancellationPaidEnd: timestamp("cancellationPaidEnd", { fsp: 3 }),
  providerStopped: boolean("providerStopped").notNull().default(false),
  leaseToken: varchar("leaseToken", { length: 36 }),
  leaseExpiresAt: timestamp("leaseExpiresAt", { fsp: 3 }),
  nextPollAt: timestamp("nextPollAt", { fsp: 3 }).notNull().defaultNow(),
  pollAttempt: int("pollAttempt").notNull().default(0),
}, t => [uniqueIndex("billing_binding_request_uq").on(t.requestId),
  uniqueIndex("billing_binding_contact_product_uq").on(t.administrationId, t.contactId, t.productId),
  uniqueIndex("billing_binding_subscription_uq").on(t.subscriptionId),
  uniqueIndex("billing_binding_provider_subscription_uq").on(t.administrationId, t.providerSubscriptionId),
  index("billing_binding_poll_idx").on(t.nextPollAt)]);

export const billingEvents = mysqlTable("billingEvents", {
  id: int("id").autoincrement().primaryKey(),
  eventKey: varchar("eventKey", { length: 64 }).notNull(),
  bindingId: int("bindingId").notNull().references(() => billingBindings.id),
  invoiceId: varchar("invoiceId", { length: 30 }).notNull(),
  action: varchar("action", { length: 80 }).notNull(),
  providerSubscriptionId: varchar("providerSubscriptionId", { length: 30 }),
  payloadHash: varchar("payloadHash", { length: 64 }).notNull(),
  status: mysqlEnum("status", ["pending", "processing", "retry", "done", "review"]).notNull().default("pending"),
  attempt: int("attempt").notNull().default(0),
  leaseToken: varchar("leaseToken", { length: 36 }),
  leaseExpiresAt: timestamp("leaseExpiresAt", { fsp: 3 }),
  nextAttemptAt: timestamp("nextAttemptAt", { fsp: 3 }).notNull().defaultNow(),
  lastError: varchar("lastError", { length: 80 }),
  createdAt: timestamp("createdAt", { fsp: 3 }).notNull().defaultNow(),
}, t => [uniqueIndex("billing_event_key_uq").on(t.eventKey), index("billing_event_due_idx").on(t.status, t.nextAttemptAt)]);

export const billingInvoices = mysqlTable("billingInvoices", {
  id: int("id").autoincrement().primaryKey(),
  bindingId: int("bindingId").notNull().references(() => billingBindings.id),
  administrationId: varchar("administrationId", { length: 30 }).notNull(),
  invoiceId: varchar("invoiceId", { length: 30 }).notNull(),
  paymentId: varchar("paymentId", { length: 30 }),
  periodStart: timestamp("periodStart", { fsp: 3 }).notNull(),
  periodEnd: timestamp("periodEnd", { fsp: 3 }).notNull(),
  state: mysqlEnum("state", ["unpaid", "paid", "reversed"]).notNull(),
  everPaid: boolean("everPaid").notNull().default(false),
  recoveryPaymentId: varchar("recoveryPaymentId", { length: 30 }),
  recoveryApprovedBy: int("recoveryApprovedBy").references(() => users.id),
  sepaMandate: boolean("sepaMandate").notNull().default(false),
  mandateType: varchar("mandateType", { length: 40 }),
  mandateCreatedAt: varchar("mandateCreatedAt", { length: 40 }),
  checkedAt: timestamp("checkedAt", { fsp: 3 }).notNull(),
}, t => [uniqueIndex("billing_invoice_provider_uq").on(t.administrationId, t.invoiceId),
  uniqueIndex("billing_invoice_payment_uq").on(t.administrationId, t.paymentId), uniqueIndex("billing_invoice_period_uq").on(t.bindingId, t.periodStart), index("billing_invoice_binding_idx").on(t.bindingId)]);

// Only these rows are revoked by V2. Existing/manual/non-V2 property rights remain untouched.
export const billingEntitlements = mysqlTable("billingEntitlements", {
  id: int("id").autoincrement().primaryKey(),
  bindingId: int("bindingId").notNull().references(() => billingBindings.id),
  invoiceId: varchar("invoiceId", { length: 30 }).notNull(),
  propertyId: int("propertyId").notNull().references(() => properties.id),
  startsAt: timestamp("startsAt", { fsp: 3 }).notNull(),
  endsAt: timestamp("endsAt", { fsp: 3 }).notNull(),
  active: boolean("active").notNull().default(false),
}, t => [uniqueIndex("billing_entitlement_invoice_uq").on(t.bindingId, t.invoiceId), index("billing_entitlement_property_idx").on(t.propertyId, t.active)]);
