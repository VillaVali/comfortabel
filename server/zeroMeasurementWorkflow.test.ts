import { describe, expect, it } from "vitest";
import {
  availabilityTransition,
  capacityReviewTransition,
  paymentRequestTransition,
  schedulingTransition,
  ZeroMeasurementWorkflowError,
  type ZeroMeasurementWorkflowState,
} from "./zeroMeasurementWorkflow";

const requested: ZeroMeasurementWorkflowState = {
  status: "aangevraagd",
  capacityDecision: "pending",
  availabilityConfirmedAt: null,
  paymentStatus: "not_requested",
  orderId: null,
};

describe("Nulmeting commercial workflow", () => {
  it("requires capacity approval before availability and payment request", () => {
    const approved = capacityReviewTransition(requested, "approved");
    expect(approved).toEqual({
      status: "capaciteit_goedgekeurd",
      capacityDecision: "approved",
    });
    expect(() => availabilityTransition(requested, true)).toThrow(
      ZeroMeasurementWorkflowError
    );
    expect(() =>
      paymentRequestTransition({ ...requested, ...approved }, 41)
    ).toThrow(ZeroMeasurementWorkflowError);
  });

  it("requires confirmed availability before creating a local payment request", () => {
    const state: ZeroMeasurementWorkflowState = {
      ...requested,
      status: "beschikbaar_bevestigd",
      capacityDecision: "approved",
      availabilityConfirmedAt: new Date(),
    };
    expect(paymentRequestTransition(state, 41)).toEqual({
      status: "betaalverzoek_verzonden",
      orderId: "zm_41",
      reused: false,
    });
  });

  it("is idempotent for the same payment request", () => {
    const state: ZeroMeasurementWorkflowState = {
      status: "betaalverzoek_verzonden",
      capacityDecision: "approved",
      availabilityConfirmedAt: new Date(),
      paymentStatus: "requested",
      orderId: "zm_41",
    };
    expect(paymentRequestTransition(state, 41)).toEqual({
      status: "betaalverzoek_verzonden",
      orderId: "zm_41",
      reused: true,
    });
  });

  it("blocks manual planning until a provider-confirmed paid state exists", () => {
    const pending: ZeroMeasurementWorkflowState = {
      status: "betaalverzoek_verzonden",
      capacityDecision: "approved",
      availabilityConfirmedAt: new Date(),
      paymentStatus: "requested",
      orderId: "zm_41",
    };
    expect(() => schedulingTransition(pending)).toThrow(
      ZeroMeasurementWorkflowError
    );
    expect(
      schedulingTransition({
        ...pending,
        status: "betaald",
        paymentStatus: "paid",
      })
    ).toEqual({ status: "ingepland" });
  });
});
