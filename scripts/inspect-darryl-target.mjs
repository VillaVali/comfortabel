import { sql } from "drizzle-orm";
import { getDb } from "../server/db.ts";
import { customers, properties } from "../drizzle/schema.ts";

const db = await getDb();
if (!db) throw new Error("Database unavailable");
const rows = await db
  .select({ propertyId: properties.id, customerId: properties.customerId, userId: customers.userId })
  .from(properties)
  .innerJoin(customers, sql`${properties.customerId} = ${customers.id}`)
  .where(sql`LOWER(TRIM(${properties.street})) = LOWER(TRIM('Mansarijnenstraat')) AND TRIM(${properties.houseNumber}) = '78' AND LOWER(TRIM(${properties.city})) = LOWER(TRIM('Amsterdam'))`);
console.log(JSON.stringify({ matches: rows.length, linkedAccounts: rows.filter((row) => row.userId != null).length, uniqueCustomers: new Set(rows.map((row) => row.customerId)).size }));
