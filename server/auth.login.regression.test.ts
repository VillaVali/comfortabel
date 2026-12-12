import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const authSource = fs.readFileSync(path.resolve(process.cwd(), "server/auth.ts"), "utf8");
const migration = fs.readFileSync(path.resolve(process.cwd(), "drizzle/migrations/0046_powerful_baron_zemo.sql"), "utf8");

describe("customer authentication schema contract", () => {
  it("keeps the email verification column and token table in the deployed migration contract", () => {
    expect(migration).toMatch(/ALTER TABLE `users` ADD `emailVerifiedAt` timestamp/i);
    expect(migration).toMatch(/CREATE TABLE `emailVerificationTokens`/i);
    expect(authSource).toContain("user.emailVerifiedAt");
    expect(authSource).toContain("emailVerificationTokens");
  });

  it("does not confuse a missing schema column with a bad customer password", () => {
    expect(authSource).toContain('return res.status(500).json({ error: "Inloggen mislukt" });');
    expect(authSource).toContain('status(401)');
    expect(authSource).toContain('status(403)');
  });
});
