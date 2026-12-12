export const SERVICE_REQUEST_STATUSES = [
  "aangevraagd",
  "in_behandeling",
  "afgerond",
  "geannuleerd",
] as const;

export type ServiceRequestStatus = (typeof SERVICE_REQUEST_STATUSES)[number];

export const ACTIVE_SERVICE_REQUEST_STATUSES: readonly ServiceRequestStatus[] = [
  "aangevraagd",
  "in_behandeling",
];

export function isActiveServiceRequestStatus(status: string): status is "aangevraagd" | "in_behandeling" {
  return (ACTIVE_SERVICE_REQUEST_STATUSES as readonly string[]).includes(status);
}

export function normalizeServiceRequestNote(note?: string | null): string | undefined {
  const normalized = note?.trim();
  return normalized ? normalized.slice(0, 500) : undefined;
}

export function canRequestHelpForIssue(issueStatus: string): boolean {
  return issueStatus !== "afgerond";
}
