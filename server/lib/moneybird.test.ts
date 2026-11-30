import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { MySql2Database } from "drizzle-orm/mysql2";
import {
  activatePaidDigitalCheckout, checkoutUrl, isPaidDigitalInvoice, moneybirdCheckoutEnabled, verifyMoneybirdSignature,
} from "./moneybird";

const order = { contactId: "111", workflowId: "222", productId: "333" };
const invoice = {
  id: "444",
  contact_id: "111",
  workflow_id: "222",
  subscription_id: "555",
  state: "paid",
  currency: "EUR",
  total_price_incl_tax: "9.95",
  total_paid: "9.95",
  total_unpaid: "0.0",
  details: [{ product_id: "333" }],
};

describe("Moneybird checkout", () => {
  it("accepts a hosted HTTPS checkout and rejects an external redirect", () => {
    expect(checkoutUrl("https://checkout.moneybird.com/o/test")).toBe("https://checkout.moneybird.com/o/test");
    expect(checkoutUrl("https://mnbrd.com/o/test")).toBe("https://mnbrd.com/o/test");
    expect(() => checkoutUrl("https://checkout.moneybird.com.example.org/o/test")).toThrow();
    expect(() => checkoutUrl("http://checkout.moneybird.com/o/test")).toThrow();
    expect(() => checkoutUrl("https://mnbrd.com/s/test")).toThrow();
  });

  it("keeps checkout off for all users except the configured test account", () => {
    const env = {
      MONEYBIRD_CHECKOUT_ENABLED: "false",
      MONEYBIRD_CHECKOUT_TEST_EMAIL: "pilot@example.test",
      MONEYBIRD_API_TOKEN: "synthetic-test-token",
      MONEYBIRD_ADMINISTRATION_ID: "1",
      MONEYBIRD_DIGITAL_PRODUCT_ID: "2",
      MONEYBIRD_DIGITAL_WORKFLOW_ID: "3",
      MONEYBIRD_DIGITAL_TEMPLATE_ID: "4",
      MONEYBIRD_WEBHOOK_SECRET: "synthetic-test-secret",
    };
    for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
    try {
      expect(moneybirdCheckoutEnabled("customer@example.test")).toBe(false);
      expect(moneybirdCheckoutEnabled("Pilot@Example.Test")).toBe(true);
      vi.stubEnv("MONEYBIRD_WEBHOOK_SECRET", "");
      expect(moneybirdCheckoutEnabled("pilot@example.test")).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("only accepts a fully paid invoice for the linked contact, workflow and subscription product", () => {
    expect(isPaidDigitalInvoice(invoice, order)).toBe(true);
    for (const changes of [
      { state: "pending_payment" },
      { total_paid: "8.00", total_unpaid: "1.95" },
      { currency: "USD" },
      { contact_id: "999" },
      { workflow_id: "999" },
      { subscription_id: null },
      { total_price_incl_tax: "11.95" },
      { details: [{ product_id: "999" }] },
      { details: [{ product_id: "333" }, { product_id: "333" }] },
    ]) {
      expect(isPaidDigitalInvoice({ ...invoice, ...changes }, order)).toBe(false);
    }
  });

  it("checks raw bytes and timestamp and accepts a matching signature during rotation", () => {
    const raw = Buffer.from('{"action":"test"}');
    const timestamp = 1700000000;
    const now = timestamp * 1000;
    const secret = "synthetic-test-webhook-secret";
    const signature = createHmac("sha256", secret).update(`${timestamp}.`).update(raw).digest("hex");
    const header = `t=${timestamp},v1=${"0".repeat(64)},v1=${signature}`;

    expect(verifyMoneybirdSignature(raw, header, secret, now)).toBe(true);
    expect(verifyMoneybirdSignature(Buffer.from('{"action": "test"}'), header, secret, now)).toBe(false);
    expect(verifyMoneybirdSignature(raw, header, secret, now + 301000)).toBe(false);
    expect(verifyMoneybirdSignature(raw, header, "different-test-secret", now)).toBe(false);
  });

  it("leaves an unpaid order alone and activates a paid order only once", async () => {
    const config = {
      administrationId: "600", productId: "333", workflowId: "222", templateId: "777",
      token: "synthetic-test-token", webhookSecret: "synthetic-test-webhook-secret",
    };
    const storedOrder = {
      ...order, propertyId: 42, reference: "MC-test",
      administrationId: config.administrationId, templateId: config.templateId,
      activatedAt: null as Date | null,
    };
    const property = { subscriptionType: "free" };
    const writeProperty = vi.fn();
    const writeOrder = vi.fn();
    const outer = {
      select: () => ({ from: () => ({ where: () => ({ limit: async () => [storedOrder] }) }) }),
      transaction: async (callback: (tx: unknown) => Promise<void>) => {
        const selections = [property, storedOrder];
        const writes = [writeProperty, writeOrder];
        await callback({
          select: () => ({ from: () => ({ where: () => ({ for: async () => [selections.shift()] }) }) }),
          update: () => ({ set: (fields: Record<string, unknown>) => ({ where: async () => {
            const write = writes.shift();
            write?.(fields);
            Object.assign(write === writeProperty ? property : storedOrder, fields);
          } }) }),
        });
      },
    };
    vi.stubGlobal("fetch", vi.fn()
      .mockImplementationOnce(async () => Response.json({ ...invoice, state: "open" }))
      .mockImplementation(async () => Response.json(invoice)));
    try {
      const db = outer as unknown as MySql2Database;
      await activatePaidDigitalCheckout(db, config, invoice.id);
      expect(writeProperty).not.toHaveBeenCalled();
      await activatePaidDigitalCheckout(db, config, invoice.id);
      await activatePaidDigitalCheckout(db, config, invoice.id);
      expect(writeProperty).toHaveBeenCalledTimes(1);
      expect(writeProperty).toHaveBeenCalledWith(expect.objectContaining({
        subscriptionType: "digital", subscriptionActive: true,
      }));
      expect(writeOrder).toHaveBeenCalledTimes(1);
      expect(writeOrder).toHaveBeenCalledWith(expect.objectContaining({
        subscriptionId: "555",
      }));
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
