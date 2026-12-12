import { assertCapabilityOpen } from "./featureGates";

type StoragePutResult = { key: string; url?: string };

const FORGE_URL = process.env.BUILT_IN_FORGE_API_URL;
const FORGE_KEY = process.env.BUILT_IN_FORGE_API_KEY;

/**
 * Stores bytes through the project storage API. Callers persist only `key`;
 * a returned signed URL is intentionally never stored as an authority token.
 */
export async function storagePut(key: string, bytes: Buffer | Uint8Array | string, mimeType: string): Promise<StoragePutResult> {
  assertCapabilityOpen("document_storage");
  if (!FORGE_URL || !FORGE_KEY) throw new Error("Private storage is niet beschikbaar.");
  const body = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  const form = new FormData();
  form.append("file", new Blob([body], { type: mimeType }), "private-object");
  form.append("path", key);
  const response = await fetch(`${FORGE_URL}/v1/storage/upload`, {
    method: "POST",
    headers: { Authorization: `Bearer ${FORGE_KEY}` },
    body: form as unknown as BodyInit,
  });
  if (!response.ok) throw new Error("Private storage upload failed");
  const result = await response.json() as { key?: string; url?: string };
  return { key: result.key ?? key, url: result.url };
}
