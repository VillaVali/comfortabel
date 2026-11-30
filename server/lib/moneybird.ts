import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, eq, isNull, or } from "drizzle-orm";
import type { MySql2Database } from "drizzle-orm/mysql2";
import { z } from "zod";
import { customers, digitalCheckouts, properties } from "../../drizzle/schema";
import { SUBSCRIPTION_PRICES } from "../../shared/const";
import { getMembership } from "./membership";

const providerId = z.string().regex(/^\d{1,32}$/);
const configSchema = z.object({
  token: z.string().min(1),
  administrationId: providerId,
  productId: providerId,
  workflowId: providerId,
  templateId: providerId,
  webhookSecret: z.string().min(1),
});
type Config = z.infer<typeof configSchema>;
type Checkout = typeof digitalCheckouts.$inferSelect;

export function moneybirdConfig() {
  const result = configSchema.safeParse({
    token: process.env.MONEYBIRD_API_TOKEN,
    administrationId: process.env.MONEYBIRD_ADMINISTRATION_ID,
    productId: process.env.MONEYBIRD_DIGITAL_PRODUCT_ID,
    workflowId: process.env.MONEYBIRD_DIGITAL_WORKFLOW_ID,
    templateId: process.env.MONEYBIRD_DIGITAL_TEMPLATE_ID,
    webhookSecret: process.env.MONEYBIRD_WEBHOOK_SECRET,
  });
  return result.success ? result.data : null;
}

export function moneybirdCheckoutEnabled(email: string) {
  const testEmail = process.env.MONEYBIRD_CHECKOUT_TEST_EMAIL?.trim().toLowerCase();
  const allowed = process.env.MONEYBIRD_CHECKOUT_ENABLED === "true" ||
    (!!testEmail && email.trim().toLowerCase() === testEmail);
  return allowed && moneybirdConfig() !== null;
}

async function moneybirdRequest(config: Config, path: string, options: RequestInit = {}) {
  return fetch(`https://moneybird.com/api/v2/${config.administrationId}/${path}`, {
    ...options,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.token}`,
    },
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
}

export function checkoutUrl(value: unknown): string {
  const url = new URL(z.string().parse(value));
  if (!["https://checkout.moneybird.com", "https://mnbrd.com"].includes(url.origin) ||
      !/^\/o\/[A-Za-z0-9_-]+$/.test(url.pathname) || url.username || url.password) {
    throw new Error("Unexpected Moneybird checkout origin");
  }
  return url.href;
}

function matchesConfig(order: Checkout, config: Config) {
  return order.administrationId === config.administrationId &&
    order.productId === config.productId && order.workflowId === config.workflowId &&
    order.templateId === config.templateId;
}

export async function startDigitalCheckout(
  db: MySql2Database,
  config: Config,
  propertyId: number,
  user: { id: number; name: string; email: string },
) {
  const [property] = await db.select().from(properties).where(eq(properties.id, propertyId)).limit(1);
  if (!property) throw new TRPCError({ code: "NOT_FOUND" });
  const membership = await getMembership(db, user.id, propertyId);
  const [legacyOwner] = membership.memberStatus === null && property.customerId
    ? await db.select({ id: customers.id }).from(customers)
      .where(and(eq(customers.id, property.customerId), eq(customers.userId, user.id))).limit(1)
    : [];
  if (!(membership.memberStatus === "active" && membership.memberRole === "owner") && !legacyOwner) {
    throw new TRPCError({ code: "FORBIDDEN" });
  }

  return db.transaction(async (tx) => {
    const [lockedProperty] = await tx.select().from(properties)
      .where(eq(properties.id, propertyId)).for("update");
    if (!lockedProperty || (lockedProperty.subscriptionType && lockedProperty.subscriptionType !== "free")) {
      throw new TRPCError({ code: "CONFLICT", message: "Deze woning heeft al een betaald pakket." });
    }
    let [order] = await tx.select().from(digitalCheckouts).where(eq(digitalCheckouts.propertyId, propertyId))
      .for("update");
    if (!order) {
      const reference = `MC-${randomUUID()}`;
      await tx.insert(digitalCheckouts).values({
        propertyId, userId: user.id, reference,
        administrationId: config.administrationId,
        productId: config.productId,
        workflowId: config.workflowId,
        templateId: config.templateId,
      });
      [order] = await tx.select().from(digitalCheckouts).where(eq(digitalCheckouts.propertyId, propertyId));
    }
    if (order.userId !== user.id || !matchesConfig(order, config) || order.activatedAt) {
      throw new TRPCError({ code: "CONFLICT", message: "Neem contact op over de bestaande bestelling." });
    }
    if (order.checkoutUrl && order.checkoutStartedAt) {
      if (Date.now() - order.checkoutStartedAt.getTime() >= 3600000) {
        throw new TRPCError({ code: "CONFLICT", message: "Deze betaallink is verlopen. Neem contact op voordat je opnieuw betaalt." });
      }
      return { url: checkoutUrl(order.checkoutUrl) };
    }
    // Commit the order before performing external requests so retry uses the same reference.
    return { reference: order.reference };
  }).then(async (result) => {
    if ("url" in result && result.url) return { url: result.url };
    return db.transaction(async (tx) => {
      // Lock in the same order as the activation transaction.
      const [currentProperty] = await tx.select({ tier: properties.subscriptionType }).from(properties)
        .where(eq(properties.id, propertyId)).for("update");
      const [order] = await tx.select().from(digitalCheckouts).where(eq(digitalCheckouts.propertyId, propertyId))
        .for("update");
      if (!currentProperty || (currentProperty.tier && currentProperty.tier !== "free") ||
          !order || order.reference !== result.reference || order.userId !== user.id || order.activatedAt) {
        throw new TRPCError({ code: "CONFLICT" });
      }
      if (order.checkoutUrl) return { url: checkoutUrl(order.checkoutUrl) };

      let contact = await moneybirdRequest(config, `contacts/customer_id/${order.reference}.json`);
      if (contact.status === 404) {
        contact = await moneybirdRequest(config, "contacts.json", {
          method: "POST",
          body: JSON.stringify({ contact: {
            customer_id: order.reference,
            lastname: user.name,
            email: user.email,
            country: "NL",
          } }),
        });
      }
      if (!contact.ok) throw new Error("Moneybird contact lookup or creation failed");
      const identity = z.object({ id: providerId, customer_id: z.literal(order.reference) })
        .parse(await contact.json());
      const query = new URLSearchParams({ contact_id: identity.id, product_id: config.productId });
      const link = await moneybirdRequest(config, `subscription_templates/${config.templateId}/sales_link.json?${query}`, {
        method: "POST",
      });
      if (!link.ok) throw new Error("Moneybird checkout creation failed");
      const url = checkoutUrl(await link.json());
      await tx.update(digitalCheckouts).set({
        contactId: identity.id, checkoutUrl: url, checkoutStartedAt: new Date(),
      }).where(eq(digitalCheckouts.propertyId, propertyId));
      return { url };
    });
  });
}

const amount = z.string().regex(/^\d{1,9}(?:\.\d{1,2})?$/);
const invoiceSchema = z.object({
  id: providerId,
  contact_id: providerId,
  workflow_id: providerId,
  subscription_id: providerId.nullable(),
  state: z.string(),
  currency: z.string(),
  total_price_incl_tax: amount,
  total_paid: amount,
  total_unpaid: amount,
  details: z.array(z.object({ product_id: providerId.nullable() })),
});
type Invoice = z.infer<typeof invoiceSchema>;

export function isPaidDigitalInvoice(invoice: Invoice, order: Pick<Checkout, "contactId" | "workflowId" | "productId">) {
  const cents = (value: string) => Math.round(Number(value) * 100);
  const expected = Math.round(SUBSCRIPTION_PRICES.digital * 100);
  return invoice.contact_id === order.contactId && invoice.workflow_id === order.workflowId &&
    !!invoice.subscription_id && invoice.state === "paid" && invoice.currency === "EUR" &&
    cents(invoice.total_price_incl_tax) === expected && cents(invoice.total_paid) === expected &&
    cents(invoice.total_unpaid) === 0 && invoice.details.length === 1 &&
    invoice.details[0].product_id === order.productId;
}

export async function activatePaidDigitalCheckout(db: MySql2Database, config: Config, invoiceId: string) {
  const response = await moneybirdRequest(config, `sales_invoices/${providerId.parse(invoiceId)}.json`);
  if (!response.ok) throw new Error("Moneybird invoice verification failed");
  const verification = invoiceSchema.safeParse(await response.json());
  if (!verification.success || verification.data.id !== invoiceId) return;
  const invoice = verification.data;
  const [order] = await db.select().from(digitalCheckouts)
    .where(eq(digitalCheckouts.contactId, invoice.contact_id)).limit(1);
  if (!order || order.activatedAt || !matchesConfig(order, config) || !isPaidDigitalInvoice(invoice, order)) return;
  const subscriptionId = invoice.subscription_id!;
  await db.transaction(async (tx) => {
    const [property] = await tx.select().from(properties).where(eq(properties.id, order.propertyId)).for("update");
    const [currentOrder] = await tx.select().from(digitalCheckouts)
      .where(eq(digitalCheckouts.propertyId, order.propertyId)).for("update");
    if (!property || !currentOrder || currentOrder.activatedAt || currentOrder.reference !== order.reference) return;
    if (property.subscriptionType && property.subscriptionType !== "free") {
      throw new Error("Paid checkout conflicts with an existing subscription");
    }
    const activatedAt = new Date();
    await tx.update(properties).set({
      subscriptionType: "digital", subscriptionActive: true,
      subscriptionStartDate: activatedAt, subscriptionEndDate: null,
    }).where(and(eq(properties.id, order.propertyId),
      or(eq(properties.subscriptionType, "free"), isNull(properties.subscriptionType))));
    await tx.update(digitalCheckouts).set({ subscriptionId, activatedAt })
      .where(eq(digitalCheckouts.propertyId, order.propertyId));
  });
}

export function verifyMoneybirdSignature(raw: Buffer, header: string, secret: string, now = Date.now()) {
  const parts = header.split(",").map((part) => part.trim());
  const timestamps = parts.filter((part) => part.startsWith("t="));
  if (timestamps.length !== 1) return false;
  const timestamp = timestamps[0].slice(2);
  if (!/^\d{1,12}$/.test(timestamp) || Math.abs(now / 1000 - Number(timestamp)) > 300) return false;
  const expected = createHmac("sha256", secret).update(`${timestamp}.`).update(raw).digest();
  return parts.some((part) => /^v1=[a-f\d]{64}$/i.test(part) &&
    timingSafeEqual(expected, Buffer.from(part.slice(3), "hex")));
}

export const paidInvoiceEvent = z.object({
  action: z.literal("sales_invoice_state_changed_to_paid"),
  entity_type: z.literal("SalesInvoice"),
  entity_id: providerId,
});
