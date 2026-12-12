import { createHash } from "node:crypto";
import { canonicalLegalDocumentText, type LegalDocumentKey } from "../shared/legalConfig";

/** Server-only SHA-256 for immutable legal document revisions. */
export function legalDocumentHash(key: LegalDocumentKey): string {
  return createHash("sha256").update(canonicalLegalDocumentText(key)).digest("hex");
}
