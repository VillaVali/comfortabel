import { describe, expect, it } from "vitest";
import { isUploadWithinLimit, MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL } from "../shared/uploadLimits";

describe("upload limits", () => {
  it("accepts a file at exactly the advertised 20 MB limit", () => {
    expect(isUploadWithinLimit(MAX_UPLOAD_BYTES)).toBe(true);
  });

  it("rejects files larger than the advertised limit", () => {
    expect(isUploadWithinLimit(MAX_UPLOAD_BYTES + 1)).toBe(false);
  });

  it("keeps the user-facing limit label explicit", () => {
    expect(MAX_UPLOAD_LABEL).toBe("20 MB");
  });
});
