import { describe, expect, it } from "vitest";

// Opt-in only: ordinary regressions never contact Moneybird, even if a project
// credential is present. This proves read access, not a successful contact POST.
const enabled = process.env.RUN_MONEYBIRD_CONTACT_CREDENTIAL_CHECK === "true"
  && Boolean(process.env.MONEYBIRD_CONTACTS_API_TOKEN)
  && Boolean(process.env.MONEYBIRD_ADMINISTRATION_ID);
describe("Moneybird dedicated contact credential — explicit read-only check", () => {
  it.skipIf(!enabled)("can see the configured administration and read the contact endpoint", async () => {
    const administrationId = process.env.MONEYBIRD_ADMINISTRATION_ID!;
    expect(/^[0-9]{1,30}$/.test(administrationId)).toBe(true);
    const headers = { Authorization: `Bearer ${process.env.MONEYBIRD_CONTACTS_API_TOKEN!}`, Accept: "application/json" };
    let administrationVisible = false;
    let contactsReadable = false;
    try {
      const administrations = await fetch("https://moneybird.com/api/v2/administrations.json", {
        method: "GET", headers, redirect: "error", signal: AbortSignal.timeout(8000),
      });
      if (administrations.status === 200) {
        const data: unknown = await administrations.json();
        administrationVisible = Array.isArray(data) && data.some(item =>
          item && typeof item === "object" && "id" in item && item.id === administrationId);
      }
      if (administrationVisible) {
        const contacts = await fetch(`https://moneybird.com/api/v2/${administrationId}/contacts.json?per_page=1`, {
          method: "GET", headers, redirect: "error", signal: AbortSignal.timeout(8000),
        });
        contactsReadable = contacts.status === 200 && (contacts.headers.get("content-type") ?? "").includes("application/json");
        await contacts.body?.cancel();
      }
    } catch {
      throw new Error("CONTACT_CREDENTIAL_READ_CHECK_FAILED");
    }
    expect(administrationVisible).toBe(true);
    expect(contactsReadable).toBe(true);
  }, 20_000);
});
