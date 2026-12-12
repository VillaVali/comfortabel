import { describe, it, expect, vi } from "vitest";

// Mock Resend so this suite never produces a network call.
vi.mock("resend", () => ({
  Resend: vi.fn().mockImplementation(() => ({
    emails: { send: vi.fn().mockResolvedValue({ data: { id: "test-id" }, error: null }) },
  })),
}));

import {
  sendEmail,
  sendInvitationEmail,
  sendPasswordResetEmail,
  sendPortalAccessEmail,
  sendReportReadyEmail,
} from "./email";

async function expectSecurityStop(operation: Promise<{ success: boolean; error?: string }>) {
  await expect(operation).resolves.toMatchObject({
    success: false,
    error: expect.stringMatching(/E-mailverzending is tijdelijk (gestopt|niet beschikbaar)/i),
  });
}

describe("email release stop", () => {
  it("blocks generic email dispatch while the external-email release gate is closed", async () => {
    await expectSecurityStop(sendEmail({ to: "test@example.invalid", subject: "Test", html: "<p>Test</p>" }));
  });

  it("blocks password-reset email before dispatch", async () => {
    await expectSecurityStop(sendPasswordResetEmail({
      to: "user@example.invalid",
      name: "Jan",
      resetUrl: "https://example.invalid/wachtwoord-reset?token=synthetic",
    }));
  });

  it("blocks invitation email before dispatch", async () => {
    await expectSecurityStop(sendInvitationEmail({
      to: "klant@example.invalid",
      name: "Maria",
      inviteUrl: "https://example.invalid/registreren",
      propertyAddress: "Synthetische straat 1, Teststad",
      invitedBy: "Comfortabel",
    }));
  });

  it("blocks portal-access email before dispatch", async () => {
    await expectSecurityStop(sendPortalAccessEmail({
      to: "dossier@example.invalid",
      name: "Darryl",
      loginUrl: "https://example.invalid/inloggen",
      propertyAddress: "Synthetische straat 2, Teststad",
    }));
  });

  it("blocks report-ready email before dispatch", async () => {
    await expectSecurityStop(sendReportReadyEmail({
      to: "klant@example.invalid",
      name: "Piet",
      reportType: "Woningpaspoort™",
      propertyAddress: "Synthetische straat 3, Teststad",
      downloadUrl: "https://example.invalid/api/pdf/woningpaspoort/1",
    }));
  });

  it("has a configured Resend sender address without using it", () => {
    expect(process.env.RESEND_FROM?.trim()).toBeTruthy();
    expect(process.env.RESEND_FROM).toMatch(/noreply@comfortabel\.org/);
    expect(process.env.RESEND_REPLY_TO).toBe("info@comfortabel.org");
  });
});
