import { describe, expect, it, vi } from "vitest";

const send = vi.hoisted(() => vi.fn().mockResolvedValue({ data: { id: "synthetic-provider-id" }, error: null }));

vi.mock("resend", () => ({
  Resend: vi.fn().mockImplementation(() => ({ emails: { send } })),
}));

vi.mock("./featureGates", () => ({
  assertCapabilityOpen: vi.fn(),
}));

import { sendInvitationEmail, sendPasswordResetEmail } from "./email";

describe("production Resend sender and reply-to binding", () => {
  it("uses the configured sender and reply-to on invitation and password-reset paths", async () => {
    expect(process.env.RESEND_FROM).toMatch(/noreply@comfortabel\.org/);
    expect(process.env.RESEND_REPLY_TO).toBe("info@comfortabel.org");

    await sendInvitationEmail({
      to: "synthetic-invitation@example.invalid",
      name: "Synthetic Invite",
      inviteUrl: "https://example.invalid/registreren?invite=synthetic",
    });
    await sendPasswordResetEmail({
      to: "synthetic-reset@example.invalid",
      name: "Synthetic Reset",
      resetUrl: "https://example.invalid/wachtwoord-reset?token=synthetic",
    });

    expect(send).toHaveBeenCalledTimes(2);
    for (const [payload] of send.mock.calls) {
      expect(payload).toMatchObject({
        from: "MijnComfortabel <noreply@comfortabel.org>",
        replyTo: "info@comfortabel.org",
      });
      expect(payload).not.toHaveProperty("tracking");
    }
  });
});
