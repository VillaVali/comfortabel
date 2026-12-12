export type MaintenanceStatus = "open" | "in_behandeling" | "gepland" | "uitgevoerd" | "afgerond";

export interface MaintenanceLifecycleInput {
  currentStatus: MaintenanceStatus;
  nextStatus?: MaintenanceStatus;
  dueDate?: Date | null;
  executedAt?: Date | null;
  resolvedAt?: Date | null;
  completionEvidence?: string | null;
}

const allowedTransitions: Record<MaintenanceStatus, MaintenanceStatus[]> = {
  open: ["open", "in_behandeling"],
  in_behandeling: ["in_behandeling", "open", "gepland"],
  gepland: ["gepland", "in_behandeling", "uitgevoerd"],
  uitgevoerd: ["uitgevoerd", "gepland", "afgerond"],
  afgerond: ["afgerond", "in_behandeling"],
};

/**
 * Validates the maintenance flywheel without touching persistence or customer data.
 * Existing records remain compatible because all evidence fields are nullable.
 */
export function validateMaintenanceLifecycle(input: MaintenanceLifecycleInput): string | null {
  const nextStatus = input.nextStatus ?? input.currentStatus;
  if (!allowedTransitions[input.currentStatus].includes(nextStatus)) {
    return `Ongeldige onderhoudsovergang: ${input.currentStatus} naar ${nextStatus}.`;
  }

  if (nextStatus === "gepland" && !input.dueDate) {
    return "Een geplande onderhoudsactie heeft een geplande datum nodig.";
  }

  if (nextStatus === "uitgevoerd" && !input.executedAt) {
    return "Een uitgevoerde onderhoudsactie heeft een uitvoerdatum nodig.";
  }

  if (nextStatus === "afgerond") {
    if (!input.executedAt) return "Een afgeronde onderhoudsactie heeft een uitvoerdatum nodig.";
    if (!input.resolvedAt) return "Een afgeronde onderhoudsactie heeft een afrondingsdatum nodig.";
    if (!input.completionEvidence?.trim()) {
      return "Een afgeronde onderhoudsactie heeft geregistreerd afrondbewijs nodig.";
    }
  }

  return null;
}

export function isMaintenanceStatus(value: string): value is MaintenanceStatus {
  return ["open", "in_behandeling", "gepland", "uitgevoerd", "afgerond"].includes(value);
}

export const MAINTENANCE_STATUS_LABELS: Record<MaintenanceStatus, string> = {
  open: "Open",
  in_behandeling: "In behandeling",
  gepland: "Gepland",
  uitgevoerd: "Uitgevoerd",
  afgerond: "Afgerond",
};
