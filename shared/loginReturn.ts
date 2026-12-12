export function safeLoginReturn(value: string | null): string | null {
  if (!value || /[\\\x00-\x20]/.test(value) || value.length > 1000) return null;
  // Navigation only. The assisted page still verifies the active staff session.
  if (value === "/activeer/begeleid") return value;
  if (/^\/abonnementen\/bedankt(?:\?woning=[1-9]\d*)?$/.test(value)) {
    const property = value.split("?woning=")[1];
    return !property || Number.isSafeInteger(Number(property)) ? value : null;
  }
  return /^\/mijn\/woning\/\d+\/inspecties\/\d+(?:\?(?:bevinding=[A-Z0-9a-z]+|revision=\d+)(?:&(?:bevinding=[A-Z0-9a-z]+|revision=\d+))*)?$/.test(value) ? value : null;
}
