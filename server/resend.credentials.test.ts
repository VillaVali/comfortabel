import { describe, expect, it } from "vitest";

const describeLive = process.env.RUN_RESEND_LIVE === "1" ? describe : describe.skip;

describeLive("Resend credentials", () => {
  it("accepts the configured sending key without delivering an email", async () => {
    const apiKey = process.env.RESEND_API_KEY?.trim();
    expect(apiKey).toBeTruthy();

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "User-Agent": "MijnComfortabel/1.0",
      },
      // Intentionally incomplete: a recognized sending key reaches request
      // validation (4xx other than auth), but no email can be created or sent.
      body: "{}",
    });

    expect(response.status).not.toBe(401);
    expect(response.status).not.toBe(403);
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(response.status).toBeLessThan(500);
  }, 15_000);
});
