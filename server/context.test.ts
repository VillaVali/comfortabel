import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSessionToken, verifySessionToken } from "./context";

afterEach(() => vi.unstubAllEnvs());

describe("session signing configuration", () => {
  it("requires a configured signing key", async () => {
    vi.stubEnv("JWT_SECRET", undefined);
    await expect(createSessionToken(42)).rejects.toThrow("JWT_SECRET");
  });

  it("accepts a valid session and rejects it after key rotation", async () => {
    vi.stubEnv("JWT_SECRET", randomBytes(32).toString("hex"));
    const token = await createSessionToken(42);
    await expect(verifySessionToken(token)).resolves.toEqual({ userId: 42 });

    vi.stubEnv("JWT_SECRET", randomBytes(32).toString("hex"));
    await expect(verifySessionToken(token)).resolves.toBeNull();
  });
});
