/**
 * Non-essential analytics is intentionally disabled for the privacy release.
 * Keep the typed call surface so existing UI flows remain stable, but never
 * send beacons, fetches, cookies or identifiers to an analytics provider.
 */
export type AnalyticsEvent =
  | "founding100_view"
  | "founding100_form_start"
  | "founding100_submit_success"
  | "founding100_submit_error"
  | "founding100_thanks_view";

export async function trackEvent(_event: AnalyticsEvent): Promise<void> {
  return;
}
