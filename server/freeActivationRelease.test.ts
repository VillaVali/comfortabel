import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("resend", () => ({
  Resend: vi.fn().mockImplementation(() => ({
    emails: { send: vi.fn().mockResolvedValue({ data: { id: "synthetic-id" }, error: null }) },
  })),
}));

import { assertCapabilityOpen, isFreeActivationReleaseActive } from "./featureGates";
import { sendEmail, sendInvitationEmail, sendPasswordResetEmail } from "./email";

describe("free activation production release", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("keeps the scoped release closed by default", async () => {
    vi.stubEnv("COMFORTABEL_FREE_ACTIVATION_RELEASE", "false");
    expect(isFreeActivationReleaseActive()).toBe(false);
    expect(() => assertCapabilityOpen("customer_activation", { capability: "customer_activation", customerEmail: "approved@example.com" })).toThrow();
    await expect(sendInvitationEmail({
      to: "approved@example.com",
      name: "Approved",
      inviteUrl: "https://example.invalid/invite",
    })).resolves.toMatchObject({ success: false });
  });

  it("opens only approved activation and reset paths when explicitly enabled", async () => {
    vi.stubEnv("COMFORTABEL_FREE_ACTIVATION_RELEASE", "true");
    expect(isFreeActivationReleaseActive()).toBe(true);
    expect(() => assertCapabilityOpen("customer_activation", { capability: "customer_activation", customerEmail: "approved@example.com" })).not.toThrow();
    await expect(sendInvitationEmail({
      to: "approved@example.com",
      name: "Approved",
      inviteUrl: "https://example.invalid/invite",
    })).resolves.toMatchObject({ success: true });
    await expect(sendPasswordResetEmail({
      to: "approved@example.com",
      name: "Approved",
      resetUrl: "https://example.invalid/reset",
    })).resolves.toMatchObject({ success: true });
    await expect(sendEmail({
      to: "approved@example.com",
      subject: "Generic",
      html: "<p>Generic</p>",
    })).resolves.toMatchObject({ success: false });
  });

  const describeReleaseApi = process.env.RUN_RELEASE_API === "1" ? describe : describe.skip;
  describeReleaseApi("configured project endpoint", () => {
    it("responds while the explicit release flag is active", async () => {
      expect(isFreeActivationReleaseActive()).toBe(true);
      const response = await fetch("http://127.0.0.1:3000/api/build-info");
      expect(response.status).toBe(200);
      const body = await response.json() as { service?: string };
      expect(body.service).toBe("mijncomfortabel");
    });
  });
});
