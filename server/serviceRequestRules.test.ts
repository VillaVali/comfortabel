import { describe, expect, it } from "vitest";
import {
  ACTIVE_SERVICE_REQUEST_STATUSES,
  canRequestHelpForIssue,
  isActiveServiceRequestStatus,
  normalizeServiceRequestNote,
} from "../shared/serviceRequestRules";

describe("service request rules", () => {
  it("blocks help requests for completed maintenance issues", () => {
    expect(canRequestHelpForIssue("afgerond")).toBe(false);
    expect(canRequestHelpForIssue("open")).toBe(true);
    expect(canRequestHelpForIssue("in_behandeling")).toBe(true);
  });

  it("recognizes only active request statuses for deduplication", () => {
    expect(ACTIVE_SERVICE_REQUEST_STATUSES).toEqual(["aangevraagd", "in_behandeling"]);
    expect(isActiveServiceRequestStatus("aangevraagd")).toBe(true);
    expect(isActiveServiceRequestStatus("in_behandeling")).toBe(true);
    expect(isActiveServiceRequestStatus("afgerond")).toBe(false);
    expect(isActiveServiceRequestStatus("geannuleerd")).toBe(false);
  });

  it("trims optional notes and caps them at 500 characters", () => {
    expect(normalizeServiceRequestNote("  lekkage bij het kozijn  ")).toBe("lekkage bij het kozijn");
    expect(normalizeServiceRequestNote("   ")).toBeUndefined();
    expect(normalizeServiceRequestNote("x".repeat(600))).toHaveLength(500);
  });
});
