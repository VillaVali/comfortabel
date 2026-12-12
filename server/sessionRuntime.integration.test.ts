import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb } from "./db";
import { createSessionToken } from "./context";
import { users } from "../drizzle/schema";

// This test is explicitly opt-in because it verifies the running WebDev
// environment, rather than a standalone test fixture. It reads only one numeric
// active user id and asserts no response payload beyond that id.
const describeRuntime = process.env.RUN_RUNTIME_SESSION_TEST === "1" ? describe : describe.skip;

describeRuntime("WebDev session runtime", () => {
  it("accepts a server-signed active session at the auth endpoint", async () => {
    const db = await getDb();
    if (!db) throw new Error("Runtime database unavailable");
    const activeUser = (await db.select({ id: users.id })
      .from(users)
      .where(eq(users.isActive, true))
      .limit(1))[0];
    if (!activeUser) throw new Error("No active user available for non-mutating runtime validation");

    const session = await createSessionToken(activeUser.id);
    const response = await fetch(`${process.env.RUNTIME_SESSION_TEST_ORIGIN ?? "http://127.0.0.1:3000"}/api/auth/me`, {
      headers: { cookie: `mc_session=${session}` },
    });
    expect(response.status).toBe(200);
    const body = await response.json() as { id?: number } | null;
    expect(body?.id).toBe(activeUser.id);
  });
});
