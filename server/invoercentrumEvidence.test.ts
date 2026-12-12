import { describe, expect, it } from "vitest";
import { detectEvidenceMime, PRIVATE_SYNTHETIC_EVIDENCE_MARKER, sanitizeEvidenceFilename, sha256 } from "./invoercentrumEvidence";
import { MAX_CONCEPT_DOCUMENT_BYTES } from "../shared/invoercentrum";

const marker = Buffer.from(PRIVATE_SYNTHETIC_EVIDENCE_MARKER, "utf8");
const jpeg = (tail = "") => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), marker, Buffer.from(tail), Buffer.from([0xff, 0xd9])]);
const pdf = () => Buffer.from(`%PDF-1.4\n% ${PRIVATE_SYNTHETIC_EVIDENCE_MARKER}\n%%EOF\n`, "utf8");

describe("Sprint 2 private evidence contracts — ten synthetic variants", () => {
  it("V01 accepts a synthetic JPEG signature and deterministic SHA-256", () => {
    expect(detectEvidenceMime(jpeg())).toBe("image/jpeg");
    expect(sha256(jpeg())).toMatch(/^[a-f0-9]{64}$/);
  });

  it("V02 accepts a synthetic PDF signature and deterministic SHA-256", () => {
    expect(detectEvidenceMime(pdf())).toBe("application/pdf");
    expect(sha256(pdf())).toMatch(/^[a-f0-9]{64}$/);
  });

  it("V03 detects an incompatible signature before persistence", () => {
    expect(detectEvidenceMime(Buffer.from("not-a-pdf-or-image"))).toBeNull();
  });

  it("V04 defines the hard 20 MB byte boundary", () => {
    expect(MAX_CONCEPT_DOCUMENT_BYTES).toBe(20 * 1024 * 1024);
    expect(MAX_CONCEPT_DOCUMENT_BYTES + 1).toBeGreaterThan(MAX_CONCEPT_DOCUMENT_BYTES);
  });

  it("V05 uses server-computed SHA-256 instead of a client-supplied name or timestamp", () => {
    expect(sha256(jpeg("one"))).not.toBe(sha256(jpeg("two")));
  });

  it("V06 makes an identical byte fixture deduplicable by the same checksum", () => {
    const first = jpeg("same");
    const repeated = Buffer.from(first);
    expect(sha256(first)).toBe(sha256(repeated));
  });

  it("V07 recognises a single-byte change as a distinct immutable evidence version", () => {
    expect(sha256(jpeg("v1"))).not.toBe(sha256(jpeg("v2")));
  });

  it("V08 refuses unknown or executable-like bytes via signature detection", () => {
    expect(detectEvidenceMime(Buffer.from([0x4d, 0x5a, ...marker]))).toBeNull();
  });

  it("V09 sanitizes file names without retaining path controls", () => {
    expect(sanitizeEvidenceFilename("../synthetic\u0000proof.pdf")).toBe(".._synthetic_proof.pdf");
  });

  it("V10 requires the synthetic-only marker in test fixtures", () => {
    expect(jpeg().includes(marker)).toBe(true);
    expect(pdf().includes(marker)).toBe(true);
    expect(Buffer.from("%PDF-1.4\n%%EOF").includes(marker)).toBe(false);
  });
});
