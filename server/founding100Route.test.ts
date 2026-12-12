import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName } from "drizzle-orm";
import { founding100Leads } from "../drizzle/schema";

const { sendFounding100ConfirmationEmail, sendFounding100InternalNotificationEmail, writeAudit } = vi.hoisted(() => ({
  sendFounding100ConfirmationEmail: vi.fn(),
  sendFounding100InternalNotificationEmail: vi.fn(),
  writeAudit: vi.fn(),
}));

vi.mock("drizzle-orm", async (importOriginal) => {
  const actual = await importOriginal<typeof import("drizzle-orm")>();
  return { ...actual, eq: (col: any, value: any) => ({ col: { name: col?.name }, value }) };
});
vi.mock("./email", () => ({ sendFounding100ConfirmationEmail, sendFounding100InternalNotificationEmail }));
vi.mock("./lib/audit", () => ({ writeAudit }));

const tableName = getTableName(founding100Leads);
let rows: any[];
const fakeDb = {
  insert: () => ({
    values: (row: any) => ({
      onDuplicateKeyUpdate: async ({ set }: { set: Record<string, unknown> }) => {
        const existing = rows.find((candidate) => candidate.email === row.email);
        if (existing) Object.assign(existing, set);
        else rows.push({ ...row, id: 1, notificationError: null });
        return [{ insertId: existing?.id ?? 1 }];
      },
    }),
  }),
  select: (projection?: Record<string, any>) => ({
    from: () => ({
      where: () => ({
        limit: async () => rows.slice(0, 1).map((row) => projection ? Object.fromEntries(Object.keys(projection).map((key) => [key, row.id])) : row),
      }),
    }),
  }),
  update: () => ({
    set: (patch: Record<string, unknown>) => ({
      where: async () => {
        Object.assign(rows[0], patch);
        return [{ affectedRows: 1 }];
      },
    }),
  }),
};
vi.mock("./db", () => ({ getDb: async () => fakeDb }));

import { founding100Router } from "./founding100";

function submitHandler() {
  const layer = (founding100Router as any).stack.find((entry: any) => entry.route?.path === "/" && entry.route.methods.post);
  return layer.route.stack.at(-1).handle as (req: any, res: any, next: () => void) => Promise<unknown>;
}

function response() {
  const result: any = { statusCode: 200, body: undefined };
  result.status = (status: number) => { result.statusCode = status; return result; };
  result.json = (body: unknown) => { result.body = body; return result; };
  return result;
}

beforeEach(() => {
  rows = [];
  sendFounding100ConfirmationEmail.mockReset();
  sendFounding100InternalNotificationEmail.mockReset();
  writeAudit.mockReset();
  sendFounding100ConfirmationEmail.mockResolvedValue({ success: false, error: "security gate closed" });
  sendFounding100InternalNotificationEmail.mockResolvedValue({ success: false, error: "should not be called" });
  vi.stubEnv("FOUNDING100_STORAGE_MODE", "database");
  vi.stubEnv("FOUNDING100_EMAIL_MODE", "live");
  vi.stubEnv("LEAD_NOTIFICATION_EMAIL", "inschrijving@comfortabel.org");
});

afterEach(() => vi.unstubAllEnvs());

describe("REG-01 — founding100 aanvraag met gesloten e-mailgate", () => {
  it("persists the lead and returns a non-error response without attempting internal delivery", async () => {
    const result = response();
    await submitHandler()({
      body: {
        name: "Synthetische Aanvrager",
        email: "reg-01@synthetisch.invalid",
        phone: "0612345678",
        postalCode: "1507 XW",
        message: "REG-01 synthetische aanvraag",
        privacyAccepted: true,
        contactConsent: true,
        marketingOptIn: false,
        company: "",
      },
      headers: { origin: "https://test.invalid" },
      protocol: "https",
    }, result, () => {});

    expect(result.statusCode).toBe(201);
    expect(result.body).toMatchObject({ success: true, notifications: "disabled", code: "EMAIL_GATE_CLOSED" });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ email: "reg-01@synthetisch.invalid", marketingOptIn: false });
    expect(sendFounding100ConfirmationEmail).toHaveBeenCalledTimes(1);
    expect(sendFounding100InternalNotificationEmail).not.toHaveBeenCalled();
    expect(writeAudit).toHaveBeenCalledTimes(1);
  });
});
