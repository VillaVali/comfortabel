import { describe, expect, it } from "vitest";
import { validateMaintenanceLifecycle } from "../shared/maintenanceLifecycle";

const date = new Date("2026-09-05T10:00:00.000Z");

describe("maintenance lifecycle", () => {
  it("accepts the complete lifecycle with dated evidence", () => {
    expect(validateMaintenanceLifecycle({ currentStatus: "in_behandeling", nextStatus: "gepland", dueDate: date })).toBeNull();
    expect(validateMaintenanceLifecycle({ currentStatus: "gepland", nextStatus: "uitgevoerd", dueDate: date, executedAt: date })).toBeNull();
    expect(validateMaintenanceLifecycle({ currentStatus: "uitgevoerd", nextStatus: "afgerond", dueDate: date, executedAt: date, resolvedAt: date, completionEvidence: "Kitwerk hersteld; foto en factuur geregistreerd." })).toBeNull();
  });

  it("requires a planned date before planning", () => {
    expect(validateMaintenanceLifecycle({ currentStatus: "in_behandeling", nextStatus: "gepland" })).toContain("geplande datum");
  });

  it("requires execution date and completion evidence", () => {
    expect(validateMaintenanceLifecycle({ currentStatus: "gepland", nextStatus: "uitgevoerd", dueDate: date })).toContain("uitvoerdatum");
    expect(validateMaintenanceLifecycle({ currentStatus: "uitgevoerd", nextStatus: "afgerond", executedAt: date, resolvedAt: date })).toContain("afrondbewijs");
  });

  it("rejects skipping the executed state", () => {
    expect(validateMaintenanceLifecycle({ currentStatus: "gepland", nextStatus: "afgerond", dueDate: date, executedAt: date, resolvedAt: date, completionEvidence: "bewijs" })).toContain("Ongeldige onderhoudsovergang");
  });

  it("allows a documented reopening from completed", () => {
    expect(validateMaintenanceLifecycle({ currentStatus: "afgerond", nextStatus: "in_behandeling", resolvedAt: date, completionEvidence: "bewijs" })).toBeNull();
  });

  it("rejects whitespace-only completion evidence", () => {
    expect(validateMaintenanceLifecycle({ currentStatus: "uitgevoerd", nextStatus: "afgerond", executedAt: date, resolvedAt: date, completionEvidence: "   " })).toContain("afrondbewijs");
  });
});
