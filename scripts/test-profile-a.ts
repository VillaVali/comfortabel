import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const html = await readFile(path.join(root, "dist", "profile-a", "index.html"), "utf8");
const manifest = await readFile(path.join(root, "dist", "profile-a", "BUILD-MANIFEST.txt"), "utf8");
const headers = await readFile(path.join(root, "dist", "profile-a", "_headers"), "utf8");

const forbidden = [
  /<script\b/i,
  /<form\b/i,
  /\bfetch\s*\(/i,
  /\/api\//i,
  /manus-storage/i,
  /https?:\/\//i,
  /href=["']\/(login|registreren|aanmelden|mijn|admin)/i,
  /<input\b/i,
  /<button\b/i,
];

for (const pattern of forbidden) {
  if (pattern.test(html)) {
    throw new Error(`Profile A violates its static boundary: ${pattern}`);
  }
}

for (const required of [
  "Profiel A — alleen informatie.",
  "Villa Vali Projects B.V.",
  "runtime_api_calls=0",
  "external_resources=0",
  "forms=0",
  "scripts=0",
  "status=not_published",
]) {
  const haystack = required.includes("=") ? manifest : html;
  if (!haystack.includes(required)) throw new Error(`Profile A missing required assertion: ${required}`);
}

for (const requiredHeader of [
  "Content-Security-Policy: default-src 'self'",
  "form-action 'none'",
  "connect-src 'none'",
  "script-src 'none'",
  "X-Content-Type-Options: nosniff",
  "X-Frame-Options: DENY",
  "Referrer-Policy: no-referrer",
]) {
  if (!headers.includes(requiredHeader)) throw new Error(`Profile A missing required security header: ${requiredHeader}`);
}

console.log("Profile A static-boundary test passed");
