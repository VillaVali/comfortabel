export type ZeroMeasurementStatus =
  | "aangevraagd"
  | "capaciteit_in_review"
  | "capaciteit_goedgekeurd"
  | "capaciteit_afgewezen"
  | "beschikbaar_bevestigd"
  | "betaalverzoek_verzonden"
  | "betaald"
  | "ingepland"
  | "uitgevoerd"
  | "geannuleerd";
export type CapacityDecision = "pending" | "approved" | "rejected";
export type PaymentStatus =
  | "not_requested"
  | "requested"
  | "paid"
  | "failed"
  | "refunded";
export type ZeroMeasurementWorkflowState = {
  status: ZeroMeasurementStatus;
  capacityDecision: CapacityDecision;
  availabilityConfirmedAt: Date | null;
  paymentStatus: PaymentStatus;
  orderId: string | null;
};
export class ZeroMeasurementWorkflowError extends Error {
  readonly code = "ZERO_MEASUREMENT_WORKFLOW_BLOCKED" as const;
}
export function capacityReviewTransition(
  state: ZeroMeasurementWorkflowState,
  decision: Exclude<CapacityDecision, "pending">
): Pick<ZeroMeasurementWorkflowState, "status" | "capacityDecision"> {
  if (
    ["geannuleerd", "uitgevoerd", "ingepland", "betaald"].includes(state.status)
  ) {
    throw new ZeroMeasurementWorkflowError(
      "Capaciteit kan niet meer worden herzien in deze status."
    );
  }
  return decision === "approved"
    ? { status: "capaciteit_goedgekeurd", capacityDecision: "approved" }
    : { status: "capaciteit_afgewezen", capacityDecision: "rejected" };
}
export function availabilityTransition(
  state: ZeroMeasurementWorkflowState,
  available: boolean
) {
  if (
    state.capacityDecision !== "approved" ||
    state.status !== "capaciteit_goedgekeurd"
  ) {
    throw new ZeroMeasurementWorkflowError(
      "Beschikbaarheid kan pas na goedgekeurde capaciteit worden bevestigd."
    );
  }
  if (!available)
    throw new ZeroMeasurementWorkflowError(
      "Zonder beschikbaarheid kan geen betaalverzoek worden aangemaakt."
    );
  return { status: "beschikbaar_bevestigd" as const };
}
export function paymentRequestTransition(
  state: ZeroMeasurementWorkflowState,
  requestId: number
) {
  if (state.paymentStatus === "requested" && state.orderId)
    return {
      status: "betaalverzoek_verzonden" as const,
      orderId: state.orderId,
      reused: true,
    };
  if (
    state.capacityDecision !== "approved" ||
    !state.availabilityConfirmedAt ||
    state.status !== "beschikbaar_bevestigd"
  ) {
    throw new ZeroMeasurementWorkflowError(
      "Een betaalverzoek vereist goedgekeurde capaciteit en bevestigde beschikbaarheid."
    );
  }
  if (state.paymentStatus !== "not_requested")
    throw new ZeroMeasurementWorkflowError(
      "De betaalstatus laat geen nieuw betaalverzoek toe."
    );
  return {
    status: "betaalverzoek_verzonden" as const,
    orderId: `zm_${requestId}`,
    reused: false,
  };
}
export function schedulingTransition(state: ZeroMeasurementWorkflowState) {
  if (state.paymentStatus !== "paid" || state.status !== "betaald") {
    throw new ZeroMeasurementWorkflowError(
      "Handmatige planning is pas toegestaan na bevestigde betaling."
    );
  }
  return { status: "ingepland" as const };
}
