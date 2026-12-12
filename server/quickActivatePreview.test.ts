import { describe, expect, it } from "vitest";
import { getQuickActivatePreviewAdapters } from "./quickActivatePreview";
const dsn = "mysql://synthetic:fixture@127.0.0.1:3307/comfortabel_quick_fixture";
const safe = { NODE_ENV: "development", TEST_ISOLATED: "true", QUICK_ACTIVATE_PREVIEW: "true", DATABASE_URL: dsn, TEST_DATABASE_URL: dsn, QUICK_ACTIVATE_PREVIEW_MAILBOX: "/home/ubuntu/quick-activate-fixture/private/mailbox.jsonl" };
describe("Trusted synthetic Quick Activate adapters", () => {
  it("adds no adapter by default", () => expect(getQuickActivatePreviewAdapters({})).toBeUndefined());
  it("rejects production even when preview flags are set", () => expect(() => getQuickActivatePreviewAdapters({ ...safe, NODE_ENV: "production" })).toThrow("ISOLATION_REQUIRED"));
  it("rejects shared DSNs, wrong hosts, mismatched contexts and public mailboxes", () => { for (const env of [{ ...safe, DATABASE_URL: "mysql://fixture@tidbcloud.com/production" }, { ...safe, DATABASE_URL: "mysql://fixture@localhost/comfortabel_quick_fixture" }, { ...safe, TEST_DATABASE_URL: "mysql://different@127.0.0.1/comfortabel_quick_fixture" }, { ...safe, DRIZZLE_DATABASE_URL: dsn }, { ...safe, TEST_ISOLATED: "false" }, { ...safe, QUICK_ACTIVATE_PREVIEW_MAILBOX: "/home/ubuntu/public/mailbox.jsonl" }]) expect(() => getQuickActivatePreviewAdapters(env)).toThrow("ISOLATION_REQUIRED"); });
  it("uses only public synthetic address fixtures and refuses real mail recipients", async () => { const adapter = getQuickActivatePreviewAdapters(safe)!; expect(await adapter.lookupAddress!({ postalCode: "1234AB", houseNumber: "1", addition: "A" })).toHaveLength(1); expect(await adapter.lookupAddress!({ postalCode: "1000AA", houseNumber: "1", addition: "" })).toEqual([]); expect(await adapter.sendVerification!({ to: "person@example.com", name: "Do not send", verifyUrl: "https://example.com" })).toEqual({ success: false, error: "SYNTHETIC_RECIPIENT_REQUIRED" }); });
});
