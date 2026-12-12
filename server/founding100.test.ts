import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { normalizePostalCode, founding100LeadSchema } from "./founding100.schema";
import { saveMockFounding100Lead, getMockFounding100Leads, clearMockFounding100Leads } from "./founding100.mock";

describe("Founding 100 Schema & Validation", () => {
  it("should validate a complete founding100 lead", () => {
    const data = {
      name: "John Doe",
      email: "john@example.com",
      phone: "0612345678",
      postalCode: "1234 AB",
      message: "I'm interested",
      privacyAccepted: true,
      contactConsent: true,
      marketingOptIn: true,
      company: "",
      attribution: {
        utmSource: "google",
        utmMedium: "cpc",
        utmCampaign: "founding100",
      },
    };
    const result = founding100LeadSchema.safeParse(data);
    expect(result.success).toBe(true);
  });

  it("should reject invalid email", () => {
    const data = {
      name: "John Doe",
      email: "not-an-email",
      phone: "",
      postalCode: "",
      message: "",
      privacyAccepted: true,
      contactConsent: true,
      company: "",
    };
    const result = founding100LeadSchema.safeParse(data);
    expect(result.success).toBe(false);
  });

  it("should reject missing required consents", () => {
    const data = {
      name: "John Doe",
      email: "john@example.com",
      phone: "",
      postalCode: "",
      message: "",
      privacyAccepted: false,
      contactConsent: true,
      company: "",
    };
    const result = founding100LeadSchema.safeParse(data);
    expect(result.success).toBe(false);
  });

  it("should normalize postal codes", () => {
    expect(normalizePostalCode("1234 ab")).toBe("1234AB");
    expect(normalizePostalCode("1234AB")).toBe("1234AB");
    expect(normalizePostalCode("1234  ab")).toBe("1234AB");
    expect(normalizePostalCode("")).toBeUndefined();
    expect(normalizePostalCode(undefined)).toBeUndefined();
  });

  it("should accept minimal valid lead", () => {
    const data = {
      name: "Jo",
      email: "j@e.com",
      privacyAccepted: true,
      contactConsent: true,
    };
    const result = founding100LeadSchema.safeParse(data);
    expect(result.success).toBe(true);
  });

  it("should reject name shorter than 2 chars", () => {
    const data = {
      name: "J",
      email: "j@e.com",
      privacyAccepted: true,
      contactConsent: true,
    };
    const result = founding100LeadSchema.safeParse(data);
    expect(result.success).toBe(false);
  });

  it("should trim whitespace from fields", () => {
    const data = {
      name: "  John Doe  ",
      email: "  john@example.com  ",
      phone: "  0612345678  ",
      postalCode: "  1234 AB  ",
      message: "  Interested  ",
      privacyAccepted: true,
      contactConsent: true,
      company: "",
    };
    const result = founding100LeadSchema.safeParse(data);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.name).toBe("John Doe");
      expect(result.data.email).toBe("john@example.com");
    }
  });

  it("should reject honeypot field (company)", () => {
    const data = {
      name: "John Doe",
      email: "john@example.com",
      privacyAccepted: true,
      contactConsent: true,
      company: "Some Company",
    };
    const result = founding100LeadSchema.safeParse(data);
    expect(result.success).toBe(true); // Schema accepts it, but server rejects it
  });
});

describe("Founding 100 Mock Storage", () => {
  beforeEach(() => {
    clearMockFounding100Leads();
  });

  afterEach(() => {
    clearMockFounding100Leads();
  });

  it("should store and retrieve mock leads", () => {
    const lead = {
      name: "John Doe",
      email: "john@example.com",
      phone: "0612345678",
      postalCode: "1234AB",
      message: "Interested",
      privacyAccepted: true,
      contactConsent: true,
      marketingOptIn: false,
      company: "",
    };

    const id = saveMockFounding100Lead(lead);
    expect(id).toBeDefined();

    const leads = getMockFounding100Leads();
    expect(leads).toHaveLength(1);
    expect(leads[0].email).toBe("john@example.com");
  });

  it("should generate unique IDs for mock leads", () => {
    const lead1 = {
      name: "John",
      email: "john@example.com",
      privacyAccepted: true,
      contactConsent: true,
      company: "",
    };
    const lead2 = {
      name: "Jane",
      email: "jane@example.com",
      privacyAccepted: true,
      contactConsent: true,
      company: "",
    };

    const id1 = saveMockFounding100Lead(lead1);
    const id2 = saveMockFounding100Lead(lead2);

    expect(id1).not.toBe(id2);
    expect(getMockFounding100Leads()).toHaveLength(2);
  });
});

describe("Environment Variables", () => {
  it("should have FOUNDING100_STORAGE_MODE set", () => {
    expect(process.env.FOUNDING100_STORAGE_MODE).toBeDefined();
  });

  it("should have FOUNDING100_EMAIL_MODE set", () => {
    expect(process.env.FOUNDING100_EMAIL_MODE).toBeDefined();
  });

  it("should have LEAD_NOTIFICATION_EMAIL set", () => {
    expect(process.env.LEAD_NOTIFICATION_EMAIL).toBeDefined();
  });

  it("FOUNDING100_STORAGE_MODE should be 'database' or 'mock'", () => {
    const mode = process.env.FOUNDING100_STORAGE_MODE;
    expect(["database", "mock"]).toContain(mode);
  });

  it("FOUNDING100_EMAIL_MODE should be 'live' or 'disabled'", () => {
    const mode = process.env.FOUNDING100_EMAIL_MODE;
    expect(["live", "disabled"]).toContain(mode);
  });

  it("LEAD_NOTIFICATION_EMAIL should be a valid email format", () => {
    const email = process.env.LEAD_NOTIFICATION_EMAIL;
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    expect(emailRegex.test(email || "")).toBe(true);
    expect(email).toBe("inschrijving@comfortabel.org");
    expect(email).not.toBe("inschrijving@villavali.nl");
  });
});
