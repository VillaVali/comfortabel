import { describe, expect, it } from "vitest";

const hasMoneybirdCredentials = Boolean(
  process.env.MONEYBIRD_ADMINISTRATION_ID
  && process.env.MONEYBIRD_API_TOKEN
  && process.env.MONEYBIRD_DIGITAL_PRODUCT_ID
  && process.env.MONEYBIRD_WEBHOOK_SECRET,
);

const checkoutUrls = [
  process.env.MONEYBIRD_DIGITAL_CHECKOUT_URL,
  process.env.MONEYBIRD_DIGITAL_ONE_TIME_CHECKOUT_URL,
].filter((value): value is string => Boolean(value));

describe("Moneybird production credentials", () => {
  it.skipIf(!hasMoneybirdCredentials)("can read one sales invoice from the configured administration", async () => {
    const administrationId = process.env.MONEYBIRD_ADMINISTRATION_ID!;
    const response = await fetch(
      `https://moneybird.com/api/v2/${administrationId}/sales_invoices.json?per_page=1`,
      {
        headers: {
          Authorization: `Bearer ${process.env.MONEYBIRD_API_TOKEN!}`,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(8000),
        redirect: "error",
      },
    );

    expect(response.ok).toBe(true);
    expect(response.headers.get("content-type") ?? "").toContain("application/json");
  });

  it.skipIf(checkoutUrls.length !== 2)("can reach both configured hosted checkout links", async () => {
    for (const checkoutUrl of checkoutUrls) {
      const response = await fetch(checkoutUrl, {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(8000),
      });
      expect([200, 301, 302, 303, 307, 308]).toContain(response.status);
      expect(new URL(checkoutUrl).hostname).toBe("mnbrd.com");
    }
  });
});
