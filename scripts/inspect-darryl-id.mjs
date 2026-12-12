import { eq } from "drizzle-orm";
import { getDb } from "../server/db.ts";
import { customers, properties } from "../drizzle/schema.ts";

const db = await getDb();
if (!db) throw new Error("Database unavailable");
const customerRows = await db.select({ id: customers.id, userId: customers.userId, emailPresent: customers.email }).from(customers).where(eq(customers.id, 360001));
const propertyRows = await db.select({ id: properties.id, customerId: properties.customerId }).from(properties).where(eq(properties.customerId, 360001));
console.log(JSON.stringify({ customerMatches: customerRows.length, linkedAccount: Boolean(customerRows[0]?.userId), emailPresent: Boolean(customerRows[0]?.emailPresent), propertyMatches: propertyRows.length }));
