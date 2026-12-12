import { afterEach, beforeEach, describe, expect, it } from "vitest";
import express from "express";
import { createServer, type Server } from "node:http";
import { clearMockRevocations, getMockRevocationAudits, getMockRevocations, revocationRouter, revocationSchema } from "./revocation";
import { renderRevocationConfirmationEmail, sendRevocationConfirmationEmail } from "./email";

let server: Server;
let baseUrl: string;

async function startTestServer(): Promise<void> {
  const app = express();
  app.use(express.json());
  app.use("/api/herroepen", revocationRouter);
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Testserver heeft geen adres.");
  baseUrl = `http://127.0.0.1:${address.port}`;
}

async function stopTestServer(): Promise<void> {
  await new Promise<void>(resolve => server.close(() => resolve()));
}

beforeEach(async () => {
  process.env.NODE_ENV = "test";
  process.env.REVOCATION_STORAGE_MODE = "mock";
  process.env.REVOCATION_EMAIL_MODE = "mock";
  clearMockRevocations();
  await startTestServer();
});

afterEach(async () => {
  await stopTestServer();
  clearMockRevocations();
});

describe("minimal online revocation route", () => {
  it("requires name, email and contract reference", () => {
    expect(revocationSchema.safeParse({ name: "A", email: "geen-email" }).success).toBe(false);
    expect(revocationSchema.safeParse({ name: "Arjan Ten", email: "arjan@example.invalid", contractReference: "C-100" }).success).toBe(true);
  });

  it("stores a synthetic request and returns an on-screen receipt", async () => {
    const response = await fetch(`${baseUrl}/api/herroepen`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Test Herroeping",
        email: "test-herroeping@example.invalid",
        contractReference: "SYNTH-001",
        reason: "Fictieve test",
        company: "",
      }),
    });
    const result = await response.json() as { success: boolean; reference: string; status: string; receiptMode: string; emailStatus: string };
    expect(response.status).toBe(201);
    expect(result.success).toBe(true);
    expect(result.reference).toMatch(/^COMF-HR-\d{8}-\d{6}$/);
    expect(result.status).toBe("received");
    expect(result.receiptMode).toBe("on_screen");
    expect(result.emailStatus).toBe("mocked");
    expect(getMockRevocations()).toHaveLength(1);
    expect(getMockRevocations()[0].email).toBe("test-herroeping@example.invalid");
  });

  it("normalizes email and never creates an account or subscription record", async () => {
    const response = await fetch(`${baseUrl}/api/herroepen`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Test", email: "  TEST@EXAMPLE.INVALID ", contractReference: "SYNTH-002" }),
    });
    expect(response.status).toBe(201);
    expect(getMockRevocations()[0]).toMatchObject({ email: "test@example.invalid", status: "received" });
    expect(Object.keys(getMockRevocations()[0])).not.toContain("userId");
  });

  it("returns the same receipt for an identical repeat request and writes one audit event", async () => {
    const payload = { name: "Dubbele Test", email: "duplicate@example.invalid", contractReference: "SYNTH-DUP-001", reason: "Test" };
    const first = await fetch(`${baseUrl}/api/herroepen`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    const firstResult = await first.json() as { reference: string; receivedAt: string };
    const second = await fetch(`${baseUrl}/api/herroepen`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    const secondResult = await second.json() as { reference: string; receivedAt: string; replayed: boolean };

    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(secondResult.reference).toBe(firstResult.reference);
    expect(secondResult.receivedAt).toBe(firstResult.receivedAt);
    expect(secondResult.replayed).toBe(true);
    expect(getMockRevocations()).toHaveLength(1);
    expect(getMockRevocationAudits()).toHaveLength(2);
    expect(getMockRevocationAudits()[0].action).toBe("revocation.request_received");
    expect(getMockRevocationAudits()[1].action).toBe("revocation.email");
  });

  it("blocks malformed requests before storage", async () => {
    const response = await fetch(`${baseUrl}/api/herroepen`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "X", email: "wrong", contractReference: "" }),
    });
    expect(response.status).toBe(400);
    expect(getMockRevocations()).toHaveLength(0);
  });
});

describe("revocation confirmation email", () => {
  it("renders escaped durable receipt content and remains fail-closed for live sending", async () => {
    const message = renderRevocationConfirmationEmail({ name: "<Test>", reference: "COMF-HR-TEST", receivedAt: "15-11-2026 04:00" });
    expect(message.subject).toContain("COMF-HR-TEST");
    expect(message.html).toContain("&lt;Test&gt;");
    expect(message.text).toContain("COMF-HR-TEST");
    const sendResult = await sendRevocationConfirmationEmail({ to: "test@example.invalid", name: "Test", reference: "COMF-HR-TEST", receivedAt: "15-11-2026 04:00" });
    expect(sendResult.success).toBe(false);
    expect(sendResult.error).toMatch(/niet beschikbaar|geblokkeerd|gesloten/i);
  });
});
