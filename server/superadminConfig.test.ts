import { describe, expect, it } from "vitest";
import { isConfiguredSuperadmin } from "./accountErasure";

describe("Superadmin configuration", () => {
  it("recognizes the configured current admin without opening other roles", () => {
    expect(isConfiguredSuperadmin({ id: 1, role: "admin", openId: null })).toBe(true);
    expect(isConfiguredSuperadmin({ id: 2, role: "admin", openId: null })).toBe(false);
    expect(isConfiguredSuperadmin({ id: 1, role: "user", openId: null })).toBe(false);
  });
});
