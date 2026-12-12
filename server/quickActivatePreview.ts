import { appendFile } from "node:fs/promises";
import { isAbsolute } from "node:path";
import type { QuickActivateRouterOptions } from "./quickActivate";

/** No fake identity or authentication bypass. These only replace PUBLIC address
 * lookup and EXTERNAL email delivery for an explicitly guarded synthetic preview.
 * The launcher verifies the existing NEG-01 guard before setting DATABASE_URL. */
export function getQuickActivatePreviewAdapters(env: NodeJS.ProcessEnv = process.env): QuickActivateRouterOptions | undefined {
  if (env.QUICK_ACTIVATE_PREVIEW !== "true") return undefined;
  const dsn = env.DATABASE_URL;
  const explicit = env.TEST_DATABASE_URL;
  let valid = false;
  try {
    const parsed = new URL(dsn || "");
    valid = env.NODE_ENV === "development" && env.TEST_ISOLATED === "true"
      && parsed.protocol === "mysql:" && parsed.hostname === "127.0.0.1"
      && /^\/comfortabel_quick_[a-z0-9_]+$/.test(parsed.pathname)
      && explicit === dsn && !env.DRIZZLE_DATABASE_URL;
  } catch { /* Invalid or shared environments must never receive test adapters. */ }
  const mailbox = env.QUICK_ACTIVATE_PREVIEW_MAILBOX;
  if (!valid || !mailbox || !isAbsolute(mailbox) || !mailbox.startsWith("/home/ubuntu/quick-activate-") || !mailbox.includes("/private/")) {
    throw new Error("QUICK_ACTIVATE_PREVIEW_ISOLATION_REQUIRED");
  }
  return {
    appOrigin: env.QUICK_ACTIVATE_APP_ORIGIN,
    lookupAddress: async input => {
      if (input.postalCode !== "1234AB" || !/^[1-9][0-9]{0,4}$/.test(input.houseNumber) || !/^(?:|A|B)$/i.test(input.addition)) return [];
      return [{ id: `synthetic-${input.houseNumber}-${input.addition || "none"}`,
        weergavenaam: `Fictieve Teststraat ${input.houseNumber}${input.addition}, 1234 AB Teststad`,
        postcode: "1234AB", huisnummer: Number(input.houseNumber), huisletter: null,
        huisnummertoevoeging: input.addition || null, straatnaam: "Fictieve Teststraat", woonplaatsnaam: "Teststad",
        adresseerbaarobject_id: `SYNTHETIC-OBJECT-${input.houseNumber}`, nummeraanduiding_id: `SYNTHETIC-NUM-${input.houseNumber}-${input.addition || "0"}`,
      }];
    },
    sendVerification: async input => {
      // Delivery proof is captured privately, never served as an unauthenticated
      // route, placed in the browser, written to public logs, or sent to Resend.
      if (!/^[a-z0-9._+-]+@synthetisch\.invalid$/i.test(input.to)) return { success: false, error: "SYNTHETIC_RECIPIENT_REQUIRED" };
      await appendFile(mailbox, JSON.stringify({ ...input, capturedAt: new Date().toISOString(), provider: "private-local-capture" }) + "\n", { mode: 0o600 });
      return { success: true };
    },
  };
}
