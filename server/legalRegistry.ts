import { and, eq } from "drizzle-orm";
import type { MySql2Database } from "drizzle-orm/mysql2";
import { TRPCError } from "@trpc/server";
import {
  brandLegalReleases,
  futureLegalEntityMigrations,
  legalControllerAssignments,
  legalDocuments,
  legalEntities,
} from "../drizzle/schema";
import {
  COMFORTABEL_TENANT_SCOPE,
  CURRENT_BRAND_ID,
  CURRENT_LEGAL_CONFIGURATION,
  CURRENT_LEGAL_ENTITY_ID,
  LEGAL_DOCUMENT_DRAFTS,
  LEGAL_REGISTRATION_GATE,
  isFutureLegalEntityTransitionAllowed,
} from "../shared/legalConfig";
import { legalDocumentHash } from "./legalHash";

export type LegalRegistryDb = MySql2Database;

const LEGAL_BOOTSTRAP_ACTOR = "technical_legal_config_bootstrap";

function releaseHash(): string {
  return `${CURRENT_LEGAL_CONFIGURATION.version}:${CURRENT_LEGAL_CONFIGURATION.legalEntity.legalName}:${CURRENT_LEGAL_CONFIGURATION.legalEntity.chamberOfCommerceNumber}`;
}

/**
 * Inserts only the current, non-published legal configuration when it is absent.
 * Existing records are intentionally not updated: correction means a future
 * version, never rewriting the record that was originally registered.
 */
export async function ensureLegalDraftRegistry(db: LegalRegistryDb) {
  return db.transaction(async (tx) => {
    const entity = (await tx.select().from(legalEntities)
      .where(eq(legalEntities.id, CURRENT_LEGAL_ENTITY_ID)).limit(1))[0];
    if (!entity) {
      await tx.insert(legalEntities).values({
        id: CURRENT_LEGAL_ENTITY_ID,
        legalName: CURRENT_LEGAL_CONFIGURATION.legalEntity.legalName,
        chamberOfCommerceNumber: CURRENT_LEGAL_CONFIGURATION.legalEntity.chamberOfCommerceNumber,
        verificationState: CURRENT_LEGAL_CONFIGURATION.legalEntity.verificationState,
        validFrom: new Date(CURRENT_LEGAL_CONFIGURATION.effectiveFrom),
        registeredAddress: null,
        legalContactEmail: null,
        immutableVersion: CURRENT_LEGAL_CONFIGURATION.version,
      });
    }

    let release = (await tx.select().from(brandLegalReleases).where(and(
      eq(brandLegalReleases.brandId, CURRENT_BRAND_ID),
      eq(brandLegalReleases.version, CURRENT_LEGAL_CONFIGURATION.version),
    )).limit(1))[0];

    if (!release) {
      const inserted = await tx.insert(brandLegalReleases).values({
        brandId: CURRENT_BRAND_ID,
        displayName: CURRENT_LEGAL_CONFIGURATION.brand.displayName,
        productName: CURRENT_LEGAL_CONFIGURATION.brand.productName,
        tenantScope: COMFORTABEL_TENANT_SCOPE,
        legalEntityId: CURRENT_LEGAL_ENTITY_ID,
        version: CURRENT_LEGAL_CONFIGURATION.version,
        releaseHash: releaseHash(),
        status: "pending_approval",
        effectiveFrom: new Date(CURRENT_LEGAL_CONFIGURATION.effectiveFrom),
        createdActorLabel: LEGAL_BOOTSTRAP_ACTOR,
        approvalState: "pending_manon_clo",
      });
      release = (await tx.select().from(brandLegalReleases)
        .where(eq(brandLegalReleases.id, Number(inserted[0].insertId))).limit(1))[0];
    }
    if (!release) throw new Error("Legal release bootstrap failed");

    for (const purpose of ["account_and_portal_provisioning", "passport_and_maintenance_service", "service_communications"]) {
      const existing = (await tx.select().from(legalControllerAssignments).where(and(
        eq(legalControllerAssignments.brandReleaseId, release.id),
        eq(legalControllerAssignments.processingPurpose, purpose),
      )).limit(1))[0];
      if (!existing) {
        await tx.insert(legalControllerAssignments).values({
          brandReleaseId: release.id,
          processingPurpose: purpose,
          controllerEntityId: CURRENT_LEGAL_ENTITY_ID,
          legalBasisStatus: "unreviewed",
          policyVersion: "pending-clo-review",
          approvalState: "pending_manon_clo",
        });
      }
    }

    for (const key of ["privacy", "platform_terms"] as const) {
      const definition = LEGAL_DOCUMENT_DRAFTS[key];
      const existing = (await tx.select().from(legalDocuments).where(and(
        eq(legalDocuments.brandReleaseId, release.id),
        eq(legalDocuments.documentKey, key),
        eq(legalDocuments.version, definition.version),
      )).limit(1))[0];
      if (!existing) {
        await tx.insert(legalDocuments).values({
          brandReleaseId: release.id,
          documentKey: key,
          locale: "nl-NL",
          version: definition.version,
          title: definition.title,
          contentHash: legalDocumentHash(key),
          conceptContent: definition.body.join("\n\n"),
          approvalState: definition.approvalState,
          publicationState: definition.publicationState,
          createdActorLabel: LEGAL_BOOTSTRAP_ACTOR,
        });
      }
    }

    const future = (await tx.select().from(futureLegalEntityMigrations).where(and(
      eq(futureLegalEntityMigrations.brandId, CURRENT_BRAND_ID),
      eq(futureLegalEntityMigrations.proposedLegalName, "Comfortabel B.V. (alleen na aantoonbare oprichting)"),
    )).limit(1))[0];
    if (!future) {
      await tx.insert(futureLegalEntityMigrations).values({
        brandId: CURRENT_BRAND_ID,
        sourceLegalEntityId: CURRENT_LEGAL_ENTITY_ID,
        proposedLegalName: "Comfortabel B.V. (alleen na aantoonbare oprichting)",
        status: "disabled",
        requiredEvidence: JSON.stringify(CURRENT_LEGAL_CONFIGURATION.futureEntityTransition.requiredEvidence),
      });
    }

    return { releaseId: release.id, status: release.status, initialized: true };
  });
}

export async function legalRegistryStatus(db: LegalRegistryDb) {
  const entities = await db.select().from(legalEntities).where(eq(legalEntities.id, CURRENT_LEGAL_ENTITY_ID));
  const releases = await db.select().from(brandLegalReleases).where(eq(brandLegalReleases.brandId, CURRENT_BRAND_ID));
  const documents = await db.select().from(legalDocuments).where(eq(legalDocuments.brandReleaseId, releases[0]?.id ?? -1));
  const transition = await db.select().from(futureLegalEntityMigrations).where(eq(futureLegalEntityMigrations.brandId, CURRENT_BRAND_ID));

  return {
    canonical: {
      entity: CURRENT_LEGAL_CONFIGURATION.legalEntity,
      brand: CURRENT_LEGAL_CONFIGURATION.brand,
      version: CURRENT_LEGAL_CONFIGURATION.version,
      registration: LEGAL_REGISTRATION_GATE,
    },
    registry: {
      entityPresent: entities.length === 1,
      releaseStatus: releases[0]?.status ?? "not_initialized",
      releaseApprovalState: releases[0]?.approvalState ?? "not_initialized",
      documentVersions: documents.map((document) => ({
        key: document.documentKey,
        version: document.version,
        contentHash: document.contentHash,
        approvalState: document.approvalState,
        publicationState: document.publicationState,
      })),
      futureEntityTransition: transition[0]?.status ?? "not_initialized",
    },
  };
}

export function assertRegistrationAllowed(): void {
  if (!LEGAL_REGISTRATION_GATE.isOpen) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: LEGAL_REGISTRATION_GATE.reason,
    });
  }
}

export function assertFutureEntityTransitionDisabled(): never {
  const allowed = isFutureLegalEntityTransitionAllowed({
    registrationEvidenceVerified: false,
    authorizedDecisionVerified: false,
    legalTransferReviewVerified: false,
    customerNoticeApproved: false,
    specificReleaseApproved: false,
  });
  if (!allowed) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "De toekomstige Comfortabel B.V.-overgang is technisch uitgeschakeld en vereist een aparte juridische en productrelease.",
    });
  }
  throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
}
