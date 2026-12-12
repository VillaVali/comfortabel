// Navigation hints only. Payment proof and ownership always come from the server.
export const MONEYBIRD_THANKS_PATH = "/abonnementen/bedankt";
export const CHECKOUT_PROPERTY_KEY = "comfortabel-checkout-property";
export const CHECKOUT_RETURN_KEY = "comfortabel-checkout-return";

export function makeCheckoutReturnMarker(userId: number, propertyId: number, now = Date.now()): string {
  return JSON.stringify({ userId, propertyId, createdAt: now });
}

export function readCheckoutReturnMarker(value: string | null, userId: number, now = Date.now()): number | null {
  try {
    const marker = JSON.parse(value ?? "null");
    if (!marker || marker.userId !== userId || !Number.isFinite(marker.createdAt)
      || marker.createdAt > now || now - marker.createdAt > 2 * 60 * 60 * 1000) return null;
    return parseCheckoutPropertyId(String(marker.propertyId));
  } catch { return null; }
}

export function parseCheckoutPropertyId(value: string | null | undefined): number | null {
  if (!value || !/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

export function checkoutThanksUrl(propertyId: number): string {
  if (!Number.isSafeInteger(propertyId) || propertyId <= 0) return MONEYBIRD_THANKS_PATH;
  return `${MONEYBIRD_THANKS_PATH}?woning=${propertyId}`;
}
