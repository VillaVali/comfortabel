import { describe, expect, it } from "vitest";
import { nativeMoneybirdSettings, verifyNativeMoneybirdContact } from "./moneybirdHosted";

// Explicit opt-in read-only acceptance. No DB, mutation, link or payment.
// Never runs merely because a real key happens to exist in the test process.
describe("Moneybird pilot contact identity — read-only acceptance", () => {
  it.skipIf(process.env.RUN_MONEYBIRD_PILOT_IDENTITY_CHECK !== "1")("binds the configured contact to the exact configured pilot email", async () => {
    const settings = nativeMoneybirdSettings();
    expect(Boolean(settings)).toBe(true);
    expect(Boolean(process.env.MONEYBIRD_PILOT_EMAIL)).toBe(true);
    expect(Boolean(process.env.MONEYBIRD_PILOT_CONTACT_ID)).toBe(true);
    await verifyNativeMoneybirdContact(settings!, process.env.MONEYBIRD_PILOT_CONTACT_ID!, process.env.MONEYBIRD_PILOT_EMAIL!);
  }, 12000);
});
