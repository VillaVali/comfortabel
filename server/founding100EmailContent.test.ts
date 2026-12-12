import { describe, expect, it, vi } from "vitest";

const resendSend = vi.hoisted(() => vi.fn().mockResolvedValue({ data: { id: "synthetic-email-id" }, error: null }));

vi.mock("resend", () => ({
  Resend: vi.fn().mockImplementation(() => ({ emails: { send: resendSend } })),
}));

vi.mock("./featureGates", () => ({
  assertCapabilityOpen: vi.fn(),
}));

import {
  sendFounding100ConfirmationEmail,
  sendFounding100InternalNotificationEmail,
} from "./email";

describe("Comfortabel application notification content", () => {
  it("includes a reference, timestamp, separate consent choices and escapes applicant input", async () => {
    const result = await sendFounding100InternalNotificationEmail({
      to: "inschrijving@comfortabel.org",
      lead: {
        reference: "COMF-20261029-000123",
        name: "<Synthetic Applicant>",
        email: "synthetic@example.invalid",
        phone: "+31 6 12345678",
        postalCode: "1011AB",
        message: "Vraag <dak>\nmet tweede regel",
        privacyAccepted: true,
        contactConsent: true,
        marketingOptIn: false,
        utmSource: "synthetic",
        utmMedium: "test",
        utmCampaign: "launch",
        utmTerm: "woning",
        utmContent: "cta",
        referrer: "https://example.invalid",
        landingPath: "/aanmelden",
        submittedAt: "29-10-2026 01:30",
      },
    });

    expect(result).toEqual({ success: true });
    expect(resendSend).toHaveBeenCalledOnce();
    const payload = resendSend.mock.calls[0]?.[0] as { to: string; subject: string; html: string; text: string };
    expect(payload.to).toBe("inschrijving@comfortabel.org");
    expect(payload.subject).toContain("COMF-20261029-000123");
    expect(payload.html).toContain("Aanvraagreferentie");
    expect(payload.html).toContain("COMF-20261029-000123");
    expect(payload.html).toContain("Ontvangen op");
    expect(payload.html).toContain("Contacttoestemming");
    expect(payload.html).toContain("Marketingtoestemming");
    expect(payload.html).toContain("Nee");
    expect(payload.html).toContain("&lt;Synthetic Applicant&gt;");
    expect(payload.html).toContain("Vraag &lt;dak&gt;<br/>met tweede regel");
    expect(payload.text).toContain("Contacttoestemming: Ja");
    expect(payload.text).toContain("Marketingtoestemming: Nee");

    await sendFounding100ConfirmationEmail({
      to: "synthetic@example.invalid",
      name: "Synthetic Applicant",
    });
    const confirmation = resendSend.mock.calls[1]?.[0] as { html: string; text: string };
    expect(confirmation.html).toContain("geen directe accounttoegang");
    expect(confirmation.text).toContain("geen directe accounttoegang");
    expect(confirmation.html).not.toContain("Gratis toegang tot MijnComfortabel");
  });
});
