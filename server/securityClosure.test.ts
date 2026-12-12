import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { assertCapabilityOpen, isCapabilityOpen, ReleaseGateError } from "./featureGates";
import { assertSessionConfiguration } from "./context";

describe("VV-2026-007 security closure", () => {
  it("houdt externe en activerende capabilities gesloten, behalve Mati", () => {
    expect(isCapabilityOpen("ai")).toBe(true);
    expect(() => assertCapabilityOpen("ai")).not.toThrow();
    const capabilities = ["email", "public_data", "partner_intake", "document_storage", "customer_activation"] as const;
    for (const capability of capabilities) {
      expect(isCapabilityOpen(capability)).toBe(false);
      expect(() => assertCapabilityOpen(capability)).toThrow(ReleaseGateError);
    }
  });

  it("faalt gesloten zonder geldige sessiesecret en accepteert alleen een sterke projectsleutel", () => {
    const original = process.env.JWT_SECRET;
    const originalProjectSecret = process.env.COMFORTABEL_SESSION_SECRET;
    try {
      delete process.env.JWT_SECRET;
      delete process.env.COMFORTABEL_SESSION_SECRET;
      expect(() => assertSessionConfiguration()).toThrow(/JWT_SECRET/);
      process.env.JWT_SECRET = "te-kort";
      expect(() => assertSessionConfiguration()).toThrow(/minimale sterkte-eis/);
      process.env.COMFORTABEL_SESSION_SECRET = "ook-te-kort";
      expect(() => assertSessionConfiguration()).toThrow(/minimale sterkte-eis/);
      process.env.COMFORTABEL_SESSION_SECRET = "c".repeat(32);
      expect(() => assertSessionConfiguration()).not.toThrow();
    } finally {
      if (original === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = original;
      if (originalProjectSecret === undefined) delete process.env.COMFORTABEL_SESSION_SECRET;
      else process.env.COMFORTABEL_SESSION_SECRET = originalProjectSecret;
    }
  });

  it("plaatst de uploadstop vóór multipartverwerking", () => {
    const source = readFileSync(new URL("./upload.ts", import.meta.url), "utf8");
    expect(source).toContain('router.post("/client", requireUser, requireDocumentStorageOpen, withJsonUploadErrors');
    expect(source).toContain('router.post("/", requireAdmin, requireDocumentStorageOpen, withJsonUploadErrors');
  });

  it("houdt documentverwijdering gesloten totdat byteverwijdering en retentie aantoonbaar zijn", () => {
    const source = readFileSync(new URL("./routers.ts", import.meta.url), "utf8");
    expect(source).toContain("Documentverwijdering blijft geblokkeerd totdat byteverwijdering en retentie aantoonbaar zijn gevalideerd.");
    expect(source).toContain("document.delete_blocked_security_stop");
  });

  it("geeft geen directe document-URL terug uit de klantdocumentenlijst", () => {
    const source = readFileSync(new URL("./routers.ts", import.meta.url), "utf8");
    const start = source.indexOf("const documentsRouter");
    const end = source.indexOf("const subscriptionsRouter", start);
    const documentRouter = source.slice(start, end);
    expect(documentRouter).not.toContain("fileUrl: documents.fileUrl");
    expect(documentRouter).not.toContain("fileKey: documents.fileKey");
  });

  it("plaatst securityheaders en login-abusebescherming vóór de applicatieroutes", () => {
    const source = readFileSync(new URL("./index.ts", import.meta.url), "utf8");
    expect(source).toContain("app.disable(\"x-powered-by\")");
    expect(source).toContain("app.use(securityHeaders)");
    expect(source).toContain('app.use("/api/auth/login", createLocalRateLimit({ windowMs: 60_000, max: 10 }))');
    expect(source).toContain('express.json({ limit: "256kb" })');
  });
});
