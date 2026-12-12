/**
 * UTM attribution tracking for Founding 100 landing page
 * Captures and stores UTM parameters and referrer data
 */

export interface Attribution {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmTerm?: string;
  utmContent?: string;
  referrer?: string;
  landingPath?: string;
}

const ATTRIBUTION_KEY = "mc_founding100_attribution";

export function captureFounding100Attribution(): void {
  if (typeof window === "undefined") return;

  const url = new URL(window.location.href);
  const params = url.searchParams;

  const attribution: Attribution = {
    utmSource: params.get("utm_source") || undefined,
    utmMedium: params.get("utm_medium") || undefined,
    utmCampaign: params.get("utm_campaign") || undefined,
    utmTerm: params.get("utm_term") || undefined,
    utmContent: params.get("utm_content") || undefined,
    referrer: document.referrer || undefined,
    landingPath: window.location.pathname + window.location.search,
  };

  try {
    sessionStorage.setItem(ATTRIBUTION_KEY, JSON.stringify(attribution));
  } catch {
    // Silently fail if sessionStorage is unavailable
  }
}

export function getFounding100Attribution(): Attribution {
  if (typeof window === "undefined") return {};

  try {
    const stored = sessionStorage.getItem(ATTRIBUTION_KEY);
    if (stored) {
      return JSON.parse(stored);
    }
  } catch {
    // Silently fail if sessionStorage is unavailable
  }

  return {};
}
