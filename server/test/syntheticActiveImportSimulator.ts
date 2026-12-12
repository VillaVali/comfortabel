import { createHash } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { auditLog, customers, maintenanceIssues, properties, propertyMembers, users } from "../../drizzle/schema";
import type { PartnerEnvelope } from "../invoercentrumPartner";
import { normalizeAddressKey } from "../lib/passport";
import { validateMaintenanceLifecycle } from "../../shared/maintenanceLifecycle";
import { FakeDb } from "./fakeDb";

/**
 * VV-2026-007 test-only projection harness.
 *
 * It deliberately accepts only predefined, fictitious fixture identities and a
 * FakeDb. It has no route, getDb import, DATABASE_URL access or provider call.
 * The harness is evidence for the intended active-table mapping; it is not an
 * active import capability and must never be connected to a production database.
 */

const CASE_KEYS = ["001", "002", "003", "004", "005"] as const;
type CaseKey = (typeof CASE_KEYS)[number];
type FaultStage = "after_user" | "after_customer" | "after_property" | "after_membership" | "before_history";

type SyntheticSource = {
  envelope: PartnerEnvelope;
  reviewedCompletionLineIds?: string[];
};

export type SyntheticActiveImportInput = {
  fixture: true;
  caseKey: CaseKey;
  sources: SyntheticSource[];
  /** Historical execution dates are fixture-only until CSV has a versioned workDate column. */
  fixtureExecutedAt: Date;
  testFaultAt?: FaultStage;
};

export type SyntheticActiveImportResult = {
  outcome: "projected" | "replayed";
  userId: number | null;
  customerId: number | null;
  propertyId: number | null;
  membershipId: number | null;
  maintenanceIssueIds: number[];
  parsedSourceCount: number;
  projectedExecutionCount: number;
  activeWriteAttempts: number;
  runtimeExposed: false;
  providerCalls: 0;
};

function fail(code: "BAD_REQUEST" | "CONFLICT" | "FORBIDDEN", message: string): never {
  throw new TRPCError({ code, message });
}

function hash(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function identityFor(caseKey: CaseKey) {
  return {
    name: `Synthetisch testdossier ${caseKey}`,
    email: `vv2026007-minipilot5-${caseKey}@synthetic.invalid`,
    customerAlias: `mp5-customer-${caseKey}`,
  };
}

function requireFixture(input: SyntheticActiveImportInput) {
  if (process.env.NODE_ENV !== "test") {
    fail("FORBIDDEN", "Deze projectiesimulator is uitsluitend beschikbaar tijdens tests.");
  }
  if (input.fixture !== true || !(CASE_KEYS as readonly string[]).includes(input.caseKey)) {
    fail("FORBIDDEN", "Alleen de vijf vaste Mini Pilot 5-fixtures zijn toegestaan.");
  }
  if (!input.sources.length) fail("BAD_REQUEST", "Minimaal één synthetische CSV-bron is vereist.");
}

function sourceKey(source: PartnerEnvelope) {
  return `${source.source.system}:${source.source.accountId}:${source.source.documentId}:${source.source.documentVersion}`;
}

function propertyAddress(input: SyntheticActiveImportInput) {
  const addresses = input.sources.map(({ envelope }) => envelope.object.workAddress);
  if (addresses.some((address) => !address)) {
    fail("BAD_REQUEST", "Iedere projecteerbare synthetische bron heeft een volledig werkadres nodig.");
  }
  const [first] = addresses as NonNullable<typeof addresses[number]>[];
  const addressKey = normalizeAddressKey(first);
  for (const address of addresses.slice(1)) {
    if (normalizeAddressKey(address!) !== addressKey) {
      fail("CONFLICT", "Synthetische brondocumenten verwijzen niet naar dezelfde woning.");
    }
  }
  return { ...first, normalizedAddressKey: addressKey };
}

function fixtureSourceChecks(input: SyntheticActiveImportInput) {
  const sourceKeys = input.sources.map(({ envelope }) => sourceKey(envelope));
  if (new Set(sourceKeys).size !== sourceKeys.length) {
    fail("CONFLICT", "Een synthetische brondocumentversie is dubbel aangeboden.");
  }
  for (const { envelope } of input.sources) {
    if (
      envelope.source.system !== "vv_2026_007_synthetic_csv" ||
      !envelope.source.accountId.startsWith("VV7-SYNTHETIC-") ||
      !envelope.object.objectRef.value.startsWith(`VV7-${input.caseKey}-`)
    ) {
      fail("FORBIDDEN", "Alleen de expliciet toegestane Mini Pilot 5-CSV-fixture mag worden geprojecteerd.");
    }
  }
}

function faultAt(input: SyntheticActiveImportInput, stage: FaultStage) {
  if (input.testFaultAt === stage) throw new Error(`SYNTHETIC_ACTIVE_IMPORT_TEST_FAULT_${stage}`);
}

function projectionHash(input: SyntheticActiveImportInput) {
  return hash({
    fixture: input.fixture,
    caseKey: input.caseKey,
    sources: input.sources.map(({ envelope, reviewedCompletionLineIds = [] }) => ({
      sourceKey: sourceKey(envelope),
      payload: hash(envelope),
      reviewedCompletionLineIds: [...reviewedCompletionLineIds].sort(),
    })),
    fixtureExecutedAt: input.fixtureExecutedAt.toISOString(),
  });
}

function existingReplay(db: FakeDb, key: string): SyntheticActiveImportResult | null {
  const event = db.rowsOf("auditLog").find((row) => {
    if (row.action !== "synthetic_import.projected") return false;
    try {
      return JSON.parse(row.newValue).projectionHash === key;
    } catch {
      return false;
    }
  });
  if (!event) return null;
  const data = JSON.parse(event.newValue) as Omit<SyntheticActiveImportResult, "outcome">;
  return { ...data, outcome: "replayed", maintenanceIssueIds: [...data.maintenanceIssueIds] };
}

/**
 * Projects only accepted synthetic sources into the in-memory active-table model.
 * The write order follows the real unique identity constraint: user -> customer
 * -> property -> propertyMembers -> verified maintenance history.
 */
export async function projectSyntheticActiveImport(db: FakeDb, input: SyntheticActiveImportInput): Promise<SyntheticActiveImportResult> {
  requireFixture(input);
  fixtureSourceChecks(input);
  const address = propertyAddress(input);
  const key = projectionHash(input);
  const replay = existingReplay(db, key);
  if (replay) return replay;

  const identity = identityFor(input.caseKey);
  const completedLines = input.sources.flatMap(({ envelope, reviewedCompletionLineIds = [] }) =>
    envelope.workItems
      .filter((item) => item.completionState === "completed_claimed" && reviewedCompletionLineIds.includes(item.sourceLineId))
      .map((item) => ({ envelope, item })),
  );

  for (const { envelope, item } of completedLines) {
    if (!item.evidenceRefs.some((evidence) => evidence.role === "completion")) {
      fail("BAD_REQUEST", "Een synthetische uitvoeringsprojectie vereist completion-bewijsmetadata.");
    }
  }

  return db.transaction(async (tx) => {
    let user = tx.rowsOf("users").find((row) => row.email === identity.email);
    if (user && (user.name !== identity.name || user.role !== "user" || user.isActive !== true)) {
      fail("CONFLICT", "Synthetische klantidentiteit botst met een bestaande identiteit.");
    }
    if (!user) {
      await tx.insert(users).values({ name: identity.name, email: identity.email, role: "user", isActive: true, loginMethod: "synthetic_test_only" });
      user = tx.rowsOf("users").find((row) => row.email === identity.email)!;
    }
    faultAt(input, "after_user");

    let customer = tx.rowsOf("customers").find((row) => row.userId === user.id);
    if (customer && (customer.email !== identity.email || customer.isActive !== true)) {
      fail("CONFLICT", "Synthetische klantidentiteit botst met een bestaande klantkoppeling.");
    }
    if (!customer) {
      await tx.insert(customers).values({ userId: user.id, type: "particulier", email: identity.email, isActive: true });
      customer = tx.rowsOf("customers").find((row) => row.userId === user!.id)!;
    }
    faultAt(input, "after_customer");

    let property = tx.rowsOf("properties").find((row) => row.normalizedAddressKey === address.normalizedAddressKey);
    if (property) {
      const owner = tx.rowsOf("propertyMembers").find((row) => row.propertyId === property!.id && row.userId === user!.id);
      if (!owner || owner.status !== "active" || owner.role !== "owner") {
        fail("CONFLICT", "Synthetische woningclaim botst met een bestaande niet-bevestigde of andere eigenaar.");
      }
    } else {
      await tx.insert(properties).values({
        customerId: customer.id,
        street: address.street,
        houseNumber: address.houseNumber,
        addition: address.addition,
        postalCode: address.postalCode,
        city: address.city,
        normalizedAddressKey: address.normalizedAddressKey,
        addressSource: "import",
        status: "concept",
        createdByRole: "migration",
        createdByUserId: user.id,
        isActive: true,
      });
      property = tx.rowsOf("properties").find((row) => row.normalizedAddressKey === address.normalizedAddressKey)!;
    }
    faultAt(input, "after_property");

    let member = tx.rowsOf("propertyMembers").find((row) => row.propertyId === property!.id && row.userId === user!.id);
    if (member && (member.status !== "active" || member.role !== "owner")) {
      fail("CONFLICT", "Synthetische membership bestaat maar is niet een actieve owner-koppeling.");
    }
    if (!member) {
      await tx.insert(propertyMembers).values({
        propertyId: property.id,
        userId: user.id,
        role: "owner",
        status: "active",
        confirmedBy: user.id,
        confirmedAt: new Date(),
      });
      member = tx.rowsOf("propertyMembers").find((row) => row.propertyId === property!.id && row.userId === user!.id)!;
    }
    faultAt(input, "after_membership");
    faultAt(input, "before_history");

    const issueIds: number[] = [];
    for (const { envelope, item } of completedLines) {
      const lifecycleError = validateMaintenanceLifecycle({
        currentStatus: "gepland",
        nextStatus: "uitgevoerd",
        executedAt: input.fixtureExecutedAt,
      });
      if (lifecycleError) fail("BAD_REQUEST", lifecycleError);
      const workKey = `${sourceKey(envelope)}:${item.sourceLineId}`;
      const existing = tx.rowsOf("maintenanceIssues").find((row) => row.notes === `synthetic_work_key:${workKey}`);
      if (existing) {
        issueIds.push(existing.id);
        continue;
      }
      await tx.insert(maintenanceIssues).values({
        propertyId: property.id,
        title: `Synthetische historische uitvoering — ${item.component.label}`,
        description: "Uitsluitend Mini Pilot 5-fixture; geen klant- of productiegegeven.",
        category: item.component.code,
        priority: "normaal",
        status: "uitgevoerd",
        executedAt: input.fixtureExecutedAt,
        completionEvidence: `synthetic_completion_metadata:${workKey}`,
        notes: `synthetic_work_key:${workKey}`,
      });
      issueIds.push(tx.rowsOf("maintenanceIssues").find((row) => row.notes === `synthetic_work_key:${workKey}`)!.id);
    }

    const result: SyntheticActiveImportResult = {
      outcome: "projected",
      userId: user.id,
      customerId: customer.id,
      propertyId: property.id,
      membershipId: member.id,
      maintenanceIssueIds: issueIds,
      parsedSourceCount: input.sources.length,
      projectedExecutionCount: issueIds.length,
      activeWriteAttempts: 0,
      runtimeExposed: false,
      providerCalls: 0,
    };
    await tx.insert(auditLog).values({
      actorUserId: null,
      action: "synthetic_import.projected",
      entityType: "synthetic_test_projection",
      entityId: property.id,
      newValue: JSON.stringify({ ...result, projectionHash: key, caseKey: input.caseKey, customerAlias: identity.customerAlias, syntheticOnly: true }),
      ipAddress: null,
    });
    return result;
  });
}
