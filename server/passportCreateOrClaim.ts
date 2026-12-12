import { and, eq } from "drizzle-orm";
import { customers, properties, propertyMembers } from "../drizzle/schema";
import { normalizeAddressKey, normalizeDutchPostalCode, type AccountRole } from "./lib/passport";
import { writeCriticalAudit } from "./lib/audit";

export type PassportAddress = {
  street: string; houseNumber: string; postalCode: string; city: string;
  addition?: string | null; houseLetter?: string | null;
  bagObjectId?: string | null; bagNumberDesignationId?: string | null;
  source?: "bag" | "customer" | "admin" | "import" | "migration";
};

/** Caller owns the transaction and retries unique-address/account races. No provider calls. */
export async function createOrClaimPassport(tx: any, input: {
  address: PassportAddress; residentUserId: number; actorUserId: number;
  actorRole: AccountRole; ipAddress?: string | null;
  /** Quick Activate never releases validated features, even for assisted intake. */
  awaitingValidation?: boolean;
  verifiedAddress?: boolean;
  initialFields?: { propertyType?: "tussenwoning" | "hoekwoning" | "vrijstaand" | "appartement" | "bedrijfspand" | "overig"; buildYear?: number; surfaceM2?: number; residents?: number };
}) {
  const key = normalizeAddressKey(input.address);
  let query = tx.select().from(properties).where(eq(properties.normalizedAddressKey, key));
  if (typeof query.for === "function") query = query.for("update");
  const [property] = await query.limit(1);
  if (property) {
    // Inactive passports still reserve the unique physical address. Never reactivate.
    if (property.isActive !== true) throw new PassportClaimError("ADDRESS_UNAVAILABLE");
    let membershipQuery = tx.select().from(propertyMembers).where(and(
      eq(propertyMembers.propertyId, property.id), eq(propertyMembers.userId, input.residentUserId),
    ));
    if (typeof membershipQuery.for === "function") membershipQuery = membershipQuery.for("update");
    const [member] = await membershipQuery.limit(1);
    if (member) {
      if (member.status === "active" && member.role !== "pending_applicant")
        return { outcome: "already_member" as const, propertyId: property.id };
      // Revoked and malformed rows are never upgraded by mailbox verification.
      return { outcome: "claim_pending" as const, propertyId: property.id };
    }
    if (property.customerId != null) {
      const legacy = await tx.select({ id: customers.id }).from(customers).where(and(
        eq(customers.id, property.customerId), eq(customers.userId, input.residentUserId), eq(customers.isActive, true),
      )).limit(1);
      if (legacy[0]) return { outcome: "already_member" as const, propertyId: property.id };
    }
    await tx.insert(propertyMembers).values({
      propertyId: property.id, userId: input.residentUserId, role: "pending_applicant", status: "pending",
    });
    await writeCriticalAudit(tx, { actorUserId: input.actorUserId, action: "member.claim",
      entityType: "property", entityId: property.id,
      newValue: { userId: input.residentUserId, role: "pending_applicant", status: "pending" }, ipAddress: input.ipAddress });
    return { outcome: "claim_pending" as const, propertyId: property.id };
  }
  const result = await tx.insert(properties).values({
    street: input.address.street, houseNumber: input.address.houseNumber,
    addition: input.address.addition ?? null, houseLetter: input.address.houseLetter ?? null,
    postalCode: normalizeDutchPostalCode(input.address.postalCode), city: input.address.city,
    normalizedAddressKey: key, bagObjectId: input.address.bagObjectId ?? null,
    bagNumberDesignationId: input.address.bagNumberDesignationId ?? null,
    addressSource: input.address.source ?? "customer",
    addressValidationStatus: input.verifiedAddress === true ? "validated" : "unvalidated",
    createdByRole: input.actorRole, createdByUserId: input.actorUserId,
    ...input.initialFields, propertyType: input.initialFields?.propertyType ?? "tussenwoning",
    subscriptionType: "free", status: input.awaitingValidation !== false ? "wacht_op_validatie" : "concept", isActive: true,
  });
  const propertyId = Number(result[0].insertId);
  await tx.insert(propertyMembers).values({ propertyId, userId: input.residentUserId,
    role: "owner", status: "active", confirmedBy: input.residentUserId, confirmedAt: new Date() });
  await writeCriticalAudit(tx, { actorUserId: input.actorUserId, action: "property.create",
    entityType: "property", entityId: propertyId,
    newValue: { normalizedAddressKey: key, residentUserId: input.residentUserId, role: "owner" }, ipAddress: input.ipAddress });
  return { outcome: "created" as const, propertyId };
}

export class PassportClaimError extends Error {
  constructor(readonly code: "ADDRESS_UNAVAILABLE") { super("Dit adres kan niet automatisch worden gekoppeld."); }
}
