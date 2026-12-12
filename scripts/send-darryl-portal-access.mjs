import { eq } from "drizzle-orm";
import { getDb } from "../server/db.ts";
import { customers } from "../drizzle/schema.ts";
import { sendPortalAccessEmail } from "../server/email.ts";

const db = await getDb();
if (!db) throw new Error("Database unavailable");

const rows = await db
  .select({
    customerId: customers.id,
    userId: customers.userId,
    email: customers.email,
    firstName: customers.firstName,
    lastName: customers.lastName,
  })
  .from(customers)
  .where(eq(customers.id, 360001))
  .limit(2);

if (rows.length !== 1) {
  throw new Error(rows.length === 0 ? "Confirmed customer record not found" : "Multiple customer records matched confirmed id");
}

const target = rows[0];
if (!target.userId) throw new Error("Matching customer has no linked existing account");
if (!target.email) throw new Error("Matching customer has no email address");

const name = `${target.firstName || ""} ${target.lastName || ""}`.trim() || "Darryl";
const result = await sendPortalAccessEmail({
  to: target.email,
  name,
  loginUrl: "https://comfortabel.manus.space/login",
});

console.log(JSON.stringify({
  success: result.success,
  emailSent: result.success,
  deliveryKind: "existing_account",
  matchedCustomer: true,
  linkedExistingAccount: true,
}));
if (!result.success) process.exitCode = 1;
