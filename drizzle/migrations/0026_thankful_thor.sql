CREATE TABLE `partnerApiCredentials` (
	`id` int AUTO_INCREMENT NOT NULL,
	`testBatchKey` varchar(120) NOT NULL,
	`partnerOrganizationId` int NOT NULL,
	`tenantKey` varchar(120) NOT NULL,
	`keyId` varchar(80) NOT NULL,
	`secretHash` varchar(255) NOT NULL,
	`scopes` text NOT NULL,
	`requestLimitPerMinute` int NOT NULL DEFAULT 20,
	`rowLimitPerDay` int NOT NULL DEFAULT 100,
	`windowStartedAt` timestamp,
	`requestCount` int NOT NULL DEFAULT 0,
	`dayStartedAt` timestamp,
	`rowCount` int NOT NULL DEFAULT 0,
	`lastUsedAt` timestamp,
	`expiresAt` timestamp,
	`revokedAt` timestamp,
	`revokedReason` varchar(160),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `partnerApiCredentials_id` PRIMARY KEY(`id`),
	CONSTRAINT `partnerApiCredentials_keyId_unique` UNIQUE(`keyId`)
);
--> statement-breakpoint
CREATE TABLE `partnerAssertions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`submissionId` int NOT NULL,
	`sourceDocumentId` int NOT NULL,
	`objectReferenceId` int NOT NULL,
	`passportDraftId` int,
	`sourceImportId` int,
	`sourceLineId` varchar(120) NOT NULL,
	`componentCode` varchar(120) NOT NULL,
	`componentLabel` varchar(200) NOT NULL,
	`scope` text NOT NULL,
	`offerState` enum('offered','not_offered','unknown') NOT NULL DEFAULT 'unknown',
	`acceptanceState` enum('accepted','not_accepted','unknown') NOT NULL DEFAULT 'unknown',
	`completionState` enum('not_completed','completed_claimed','completed_verified','unknown','disputed') NOT NULL DEFAULT 'unknown',
	`reliabilityScore` int NOT NULL DEFAULT 0,
	`reliabilityBasis` varchar(200) NOT NULL,
	`verificationState` enum('reported','source_verified','evidence_integrity_verified','review_verified','disputed','rejected') NOT NULL DEFAULT 'reported',
	`reviewStatus` enum('proposed','accepted','rejected','needs_more_evidence','conflict') NOT NULL DEFAULT 'proposed',
	`retentionUntil` timestamp NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `partnerAssertions_id` PRIMARY KEY(`id`),
	CONSTRAINT `partnerAssertions_document_line_unique` UNIQUE(`sourceDocumentId`,`sourceLineId`)
);
--> statement-breakpoint
CREATE TABLE `partnerAuditEvents` (
	`id` int AUTO_INCREMENT NOT NULL,
	`testBatchKey` varchar(120) NOT NULL,
	`tenantKey` varchar(120) NOT NULL,
	`partnerOrganizationId` int,
	`credentialId` int,
	`submissionId` int,
	`action` varchar(120) NOT NULL,
	`correlationId` varchar(120),
	`payloadHash` varchar(128),
	`redactedMetadata` text NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `partnerAuditEvents_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `partnerEvidenceLinks` (
	`id` int AUTO_INCREMENT NOT NULL,
	`partnerAssertionId` int NOT NULL,
	`evidenceId` int NOT NULL,
	`evidenceRole` enum('offer','acceptance','completion','supporting') NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `partnerEvidenceLinks_id` PRIMARY KEY(`id`),
	CONSTRAINT `partnerEvidenceLinks_assertion_evidence_role_unique` UNIQUE(`partnerAssertionId`,`evidenceId`,`evidenceRole`)
);
--> statement-breakpoint
CREATE TABLE `partnerIntakeExceptions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`submissionId` int NOT NULL,
	`partnerAssertionId` int,
	`code` varchar(120) NOT NULL,
	`severity` enum('info','review','rejected','security') NOT NULL,
	`status` enum('open','resolved','rejected') NOT NULL DEFAULT 'open',
	`redactedDetail` varchar(500) NOT NULL,
	`reviewerId` int,
	`reviewedAt` timestamp,
	`reviewerNote` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `partnerIntakeExceptions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `partnerIntakeJobs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`submissionId` int NOT NULL,
	`tenantKey` varchar(120) NOT NULL,
	`partnerOrganizationId` int NOT NULL,
	`status` enum('ready','leased','retry_wait','completed','failed') NOT NULL DEFAULT 'ready',
	`attemptCount` int NOT NULL DEFAULT 0,
	`maxAttempts` int NOT NULL DEFAULT 3,
	`leaseToken` varchar(128),
	`leaseExpiresAt` timestamp,
	`nextAttemptAt` timestamp,
	`lastErrorCode` varchar(120),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`finishedAt` timestamp,
	CONSTRAINT `partnerIntakeJobs_id` PRIMARY KEY(`id`),
	CONSTRAINT `partnerIntakeJobs_submissionId_unique` UNIQUE(`submissionId`)
);
--> statement-breakpoint
CREATE TABLE `partnerObjectReferences` (
	`id` int AUTO_INCREMENT NOT NULL,
	`submissionId` int NOT NULL,
	`tenantKey` varchar(120) NOT NULL,
	`partnerOrganizationId` int NOT NULL,
	`referenceScheme` varchar(80) NOT NULL,
	`referenceValue` varchar(200) NOT NULL,
	`street` varchar(200),
	`houseNumber` varchar(20),
	`addition` varchar(20),
	`postalCode` varchar(10),
	`city` varchar(100),
	`countryCode` varchar(2) NOT NULL DEFAULT 'NL',
	`addressCompleteness` enum('complete','missing','incomplete') NOT NULL,
	`matchStatus` enum('unmatched','conflict') NOT NULL DEFAULT 'unmatched',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `partnerObjectReferences_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `partnerOrganizations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`testBatchKey` varchar(120) NOT NULL,
	`tenantKey` varchar(120) NOT NULL,
	`organizationId` varchar(120) NOT NULL,
	`displayName` varchar(200) NOT NULL,
	`status` enum('active','revoked') NOT NULL DEFAULT 'active',
	`allowedChannels` text NOT NULL,
	`allowedPurposes` text NOT NULL,
	`retentionMaxDays` int NOT NULL DEFAULT 30,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `partnerOrganizations_id` PRIMARY KEY(`id`),
	CONSTRAINT `partnerOrganizations_tenant_org_unique` UNIQUE(`tenantKey`,`organizationId`)
);
--> statement-breakpoint
CREATE TABLE `partnerSourceDocuments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`submissionId` int NOT NULL,
	`tenantKey` varchar(120) NOT NULL,
	`partnerOrganizationId` int NOT NULL,
	`sourceSystem` varchar(120) NOT NULL,
	`sourceAccountId` varchar(160) NOT NULL,
	`sourceDocumentId` varchar(160) NOT NULL,
	`sourceDocumentVersion` varchar(80) NOT NULL,
	`documentType` enum('offer','acceptance','completion_report','inspection_report','other') NOT NULL,
	`issuedAt` timestamp NOT NULL,
	`workDate` timestamp,
	`canonicalHash` varchar(128) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `partnerSourceDocuments_id` PRIMARY KEY(`id`),
	CONSTRAINT `partnerSourceDocuments_version_unique` UNIQUE(`tenantKey`,`partnerOrganizationId`,`sourceSystem`,`sourceAccountId`,`sourceDocumentId`,`sourceDocumentVersion`)
);
--> statement-breakpoint
CREATE TABLE `partnerSubmissions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`testBatchKey` varchar(120) NOT NULL,
	`receiptKey` varchar(120) NOT NULL,
	`tenantKey` varchar(120) NOT NULL,
	`partnerOrganizationId` int NOT NULL,
	`credentialId` int,
	`contractVersion` varchar(80) NOT NULL,
	`channel` enum('csv','json','api_json','api_csv') NOT NULL,
	`idempotencyHash` varchar(128) NOT NULL,
	`payloadHash` varchar(128) NOT NULL,
	`canonicalPayload` text NOT NULL,
	`purpose` varchar(80) NOT NULL,
	`allowedFieldsSnapshot` text NOT NULL,
	`retentionUntil` timestamp NOT NULL,
	`status` enum('queued','processing','accepted_for_review','review_required','rejected','duplicate','failed') NOT NULL DEFAULT 'queued',
	`sourceDocumentId` varchar(160) NOT NULL,
	`sourceDocumentVersion` varchar(80) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`processedAt` timestamp,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `partnerSubmissions_id` PRIMARY KEY(`id`),
	CONSTRAINT `partnerSubmissions_receiptKey_unique` UNIQUE(`receiptKey`),
	CONSTRAINT `partnerSubmissions_tenant_org_idempotency_unique` UNIQUE(`tenantKey`,`partnerOrganizationId`,`idempotencyHash`)
);
--> statement-breakpoint
ALTER TABLE `partnerApiCredentials` ADD CONSTRAINT `s6_pac_org_fk` FOREIGN KEY (`partnerOrganizationId`) REFERENCES `partnerOrganizations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `partnerAssertions` ADD CONSTRAINT `s6_pa_sub_fk` FOREIGN KEY (`submissionId`) REFERENCES `partnerSubmissions`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `partnerAssertions` ADD CONSTRAINT `s6_pa_doc_fk` FOREIGN KEY (`sourceDocumentId`) REFERENCES `partnerSourceDocuments`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `partnerAssertions` ADD CONSTRAINT `s6_pa_obj_fk` FOREIGN KEY (`objectReferenceId`) REFERENCES `partnerObjectReferences`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `partnerAssertions` ADD CONSTRAINT `s6_pa_draft_fk` FOREIGN KEY (`passportDraftId`) REFERENCES `passportDrafts`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `partnerAssertions` ADD CONSTRAINT `s6_pa_import_fk` FOREIGN KEY (`sourceImportId`) REFERENCES `sourceImports`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `partnerAuditEvents` ADD CONSTRAINT `s6_pae_org_fk` FOREIGN KEY (`partnerOrganizationId`) REFERENCES `partnerOrganizations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `partnerAuditEvents` ADD CONSTRAINT `s6_pae_cred_fk` FOREIGN KEY (`credentialId`) REFERENCES `partnerApiCredentials`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `partnerAuditEvents` ADD CONSTRAINT `s6_pae_sub_fk` FOREIGN KEY (`submissionId`) REFERENCES `partnerSubmissions`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `partnerEvidenceLinks` ADD CONSTRAINT `s6_pel_assert_fk` FOREIGN KEY (`partnerAssertionId`) REFERENCES `partnerAssertions`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `partnerEvidenceLinks` ADD CONSTRAINT `s6_pel_evidence_fk` FOREIGN KEY (`evidenceId`) REFERENCES `evidenceRecords`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `partnerIntakeExceptions` ADD CONSTRAINT `s6_pie_sub_fk` FOREIGN KEY (`submissionId`) REFERENCES `partnerSubmissions`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `partnerIntakeExceptions` ADD CONSTRAINT `s6_pie_assert_fk` FOREIGN KEY (`partnerAssertionId`) REFERENCES `partnerAssertions`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `partnerIntakeExceptions` ADD CONSTRAINT `s6_pie_user_fk` FOREIGN KEY (`reviewerId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `partnerIntakeJobs` ADD CONSTRAINT `s6_pij_sub_fk` FOREIGN KEY (`submissionId`) REFERENCES `partnerSubmissions`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `partnerIntakeJobs` ADD CONSTRAINT `s6_pij_org_fk` FOREIGN KEY (`partnerOrganizationId`) REFERENCES `partnerOrganizations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `partnerObjectReferences` ADD CONSTRAINT `s6_por_sub_fk` FOREIGN KEY (`submissionId`) REFERENCES `partnerSubmissions`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `partnerObjectReferences` ADD CONSTRAINT `s6_por_org_fk` FOREIGN KEY (`partnerOrganizationId`) REFERENCES `partnerOrganizations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `partnerSourceDocuments` ADD CONSTRAINT `s6_psd_sub_fk` FOREIGN KEY (`submissionId`) REFERENCES `partnerSubmissions`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `partnerSourceDocuments` ADD CONSTRAINT `s6_psd_org_fk` FOREIGN KEY (`partnerOrganizationId`) REFERENCES `partnerOrganizations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `partnerSubmissions` ADD CONSTRAINT `s6_psu_org_fk` FOREIGN KEY (`partnerOrganizationId`) REFERENCES `partnerOrganizations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `partnerSubmissions` ADD CONSTRAINT `s6_psu_cred_fk` FOREIGN KEY (`credentialId`) REFERENCES `partnerApiCredentials`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `partnerApiCredentials_tenant_org_idx` ON `partnerApiCredentials` (`tenantKey`,`partnerOrganizationId`);--> statement-breakpoint
CREATE INDEX `partnerAuditEvents_tenant_created_idx` ON `partnerAuditEvents` (`tenantKey`,`createdAt`);--> statement-breakpoint
CREATE INDEX `partnerIntakeExceptions_submission_status_idx` ON `partnerIntakeExceptions` (`submissionId`,`status`);--> statement-breakpoint
CREATE INDEX `partnerIntakeJobs_due_claim_idx` ON `partnerIntakeJobs` (`tenantKey`,`status`,`nextAttemptAt`,`id`);--> statement-breakpoint
CREATE INDEX `partnerIntakeJobs_lease_idx` ON `partnerIntakeJobs` (`tenantKey`,`leaseExpiresAt`);--> statement-breakpoint
CREATE INDEX `partnerObjectReferences_tenant_reference_idx` ON `partnerObjectReferences` (`tenantKey`,`referenceScheme`,`referenceValue`);--> statement-breakpoint
CREATE INDEX `partnerSubmissions_tenant_org_created_idx` ON `partnerSubmissions` (`tenantKey`,`partnerOrganizationId`,`createdAt`);
