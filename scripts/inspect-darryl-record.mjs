import { eq, and, sql } from "drizzle-orm";
import { getDb } from "../server/db.ts";
import { customers, properties } from "../drizzle/schema.ts";

const db = await getDb();
if (!db) throw new Error("Database unavailable");
const customerRows = await db
  .select({ id: customers.id, userId: customers.userId })
  .from(customers)
  .where(and(eq(customers.firstName, "Darryl"), eq(customers.lastName, "van Duivenboorde")));
const propertyRows = customerRows.length
  ? await db.select({ id: properties.id, customerId: properties.customerId }).from(properties).where(sql`${properties.customerId} IN (${sql.join(customerRows.map((row) => sql`${row.id}`), sql`, `)})`)
  : [];
console.log(JSON.stringify({ customerMatches: customerRows.length, linkedCustomerAccounts: customerRows.filter((row) => row.userId != null).length, propertyMatches: propertyRows.length }));
