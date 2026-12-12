import { afterEach, describe, expect, it, vi } from "vitest";
import {
  bindWoningPaspoortAcceptanceIdentity,
  canUseWoningPaspoortAcceptanceAction,
  consumeWoningPaspoortAcceptanceReservation,
  isWoningPaspoortAcceptanceActive,
  reserveWoningPaspoortAcceptanceAction,
  releaseWoningPaspoortAcceptanceReservation,
  revokeWoningPaspoortAcceptanceRecipient,
  resetWoningPaspoortAcceptanceForTests,
  WONINGPASPOORT_ACCEPTANCE_RELEASE_ID,
} from "./woningPaspoortAcceptance";

const originalEnv = { ...process.env };

function activate() {
  process.env.NODE_ENV = "test";
  process.env.TEST_ISOLATED = "true";
  process.env.DATABASE_URL = "mysql://test:test@127.0.0.1:3307/comfortabel_acceptance";
  process.env.COMFORTABEL_LIMITED_RELEASE = WONINGPASPOORT_ACCEPTANCE_RELEASE_ID;
}

afterEach(() => {
  vi.useRealTimers();
  resetWoningPaspoortAcceptanceForTests();
  process.env = { ...originalEnv };
});

describe("WoningPaspoort acceptance release", () => {
  it("is fail-closed without isolated runtime and rejects a third recipient", () => {
    expect(isWoningPaspoortAcceptanceActive()).toBe(false);
    activate();
    expect(isWoningPaspoortAcceptanceActive()).toBe(true);
    expect(bindWoningPaspoortAcceptanceIdentity({ email: "third@example.com", customerId: 1, propertyId: 2 })).toBe(false);
  });

  it("binds both synthetic IDs and rejects a collision with different IDs", () => {
    activate();
    expect(bindWoningPaspoortAcceptanceIdentity({ email: "vadiboa@gmail.com", customerId: 11, propertyId: 21 })).toBe(true);
    expect(bindWoningPaspoortAcceptanceIdentity({ email: "vadiboa@gmail.com", customerId: 12, propertyId: 21 })).toBe(false);
    expect(canUseWoningPaspoortAcceptanceAction({ email: "vadiboa@gmail.com", action: "invitation", customerId: 11, propertyId: 21 })).toBe(true);
    expect(canUseWoningPaspoortAcceptanceAction({ email: "vadiboa@gmail.com", action: "invitation", customerId: 12, propertyId: 21 })).toBe(false);
  });

  it("allows at most one invitation and one reset, with one-time reservations", () => {
    activate();
    bindWoningPaspoortAcceptanceIdentity({ email: "vadiboa@gmail.com", customerId: 11, propertyId: 21 });
    const invitation = reserveWoningPaspoortAcceptanceAction({ email: "vadiboa@gmail.com", action: "invitation", customerId: 11, propertyId: 21 });
    expect(invitation).toBeTypeOf("string");
    expect(reserveWoningPaspoortAcceptanceAction({ email: "vadiboa@gmail.com", action: "invitation", customerId: 11, propertyId: 21 })).toBeNull();
    expect(consumeWoningPaspoortAcceptanceReservation(invitation!, "vadiboa@gmail.com", "invitation")).toBe(true);
    expect(consumeWoningPaspoortAcceptanceReservation(invitation!, "vadiboa@gmail.com", "invitation")).toBe(false);

    const reset = reserveWoningPaspoortAcceptanceAction({ email: "vadiboa@gmail.com", action: "password_reset", customerId: 11, propertyId: 21 });
    expect(reset).toBeTypeOf("string");
    expect(consumeWoningPaspoortAcceptanceReservation(reset!, "vadiboa@gmail.com", "password_reset")).toBe(true);
  });

  it("revokes the recipient and automatically expires the release window", async () => {
    activate();
    bindWoningPaspoortAcceptanceIdentity({ email: "amsterdamcakeshop@gmail.com", customerId: 31, propertyId: 41 });
    const reservation = reserveWoningPaspoortAcceptanceAction({ email: "amsterdamcakeshop@gmail.com", action: "invitation", customerId: 31, propertyId: 41 });
    expect(reservation).toBeTruthy();
    releaseWoningPaspoortAcceptanceReservation(reservation!);
    expect(consumeWoningPaspoortAcceptanceReservation(reservation!, "amsterdamcakeshop@gmail.com", "invitation")).toBe(false);
    expect(revokeWoningPaspoortAcceptanceRecipient("amsterdamcakeshop@gmail.com")).toBe(true);
    expect(canUseWoningPaspoortAcceptanceAction({ email: "amsterdamcakeshop@gmail.com", action: "password_reset", customerId: 31, propertyId: 41 })).toBe(false);

    resetWoningPaspoortAcceptanceForTests();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-27T16:10:00.000Z"));
    activate();
    bindWoningPaspoortAcceptanceIdentity({ email: "amsterdamcakeshop@gmail.com", customerId: 31, propertyId: 41 });
    reserveWoningPaspoortAcceptanceAction({ email: "amsterdamcakeshop@gmail.com", action: "invitation", customerId: 31, propertyId: 41 });
    vi.advanceTimersByTime(30 * 60 * 1000 + 1);
    expect(isWoningPaspoortAcceptanceActive()).toBe(false);
  });
});
