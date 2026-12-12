CREATE TABLE `brandLegalReleases` (
	`id` int AUTO_INCREMENT NOT NULL,
	`brandId` varchar(120) NOT NULL,
	`displayName` varchar(160) NOT NULL,
	`productName` varchar(160) NOT NULL,
	`tenantScope` varchar(160) NOT NULL,
	`legalEntityId` varchar(120) NOT NULL,
	`version` varchar(100) NOT NULL,
	`releaseHash` varchar(128) NOT NULL,
	`status` enum('draft','pending_approval','published','superseded') NOT NULL,
	`effectiveFrom` timestamp NOT NULL,
	`publishedAt` timestamp,
	`createdActorLabel` varchar(160) NOT NULL,
	`approvedByUserId` int,
	`approvalState` enum('not_requested','pending_manon_clo','approved','rejected') NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `brandLegalReleases_id` PRIMARY KEY(`id`),
	CONSTRAINT `brandLegalReleases_brand_version_unique` UNIQUE(`brandId`,`version`)
);
--> statement-breakpoint
CREATE TABLE `futureLegalEntityMigrations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`brandId` varchar(120) NOT NULL,
	`sourceLegalEntityId` varchar(120) NOT NULL,
	`proposedLegalName` varchar(240) NOT NULL,
	`status` enum('disabled','evidence_pending','approved_for_separate_release') NOT NULL DEFAULT 'disabled',
	`requiredEvidence` text NOT NULL,
	`effectiveFrom` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `futureLegalEntityMigrations_id` PRIMARY KEY(`id`),
	CONSTRAINT `futureLegalEntityMigrations_brand_proposed_unique` UNIQUE(`brandId`,`proposedLegalName`)
);
--> statement-breakpoint
CREATE TABLE `legalArtifactSnapshots` (
	`id` int AUTO_INCREMENT NOT NULL,
	`artifactType` enum('email','pdf','report','integration_export') NOT NULL,
	`artifactReference` varchar(200) NOT NULL,
	`brandReleaseId` int NOT NULL,
	`releaseHash` varchar(128) NOT NULL,
	`documentHashes` text NOT NULL,
	`renderedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `legalArtifactSnapshots_id` PRIMARY KEY(`id`),
	CONSTRAINT `legalArtifactSnapshots_artifact_unique` UNIQUE(`artifactType`,`artifactReference`)
);
--> statement-breakpoint
CREATE TABLE `legalControllerAssignments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`brandReleaseId` int NOT NULL,
	`processingPurpose` varchar(160) NOT NULL,
	`controllerEntityId` varchar(120) NOT NULL,
	`legalBasisStatus` enum('unreviewed','reviewed','approved') NOT NULL,
	`policyVersion` varchar(100) NOT NULL,
	`approvalState` enum('draft','pending_manon_clo','approved','rejected') NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `legalControllerAssignments_id` PRIMARY KEY(`id`),
	CONSTRAINT `legalControllerAssignments_release_purpose_unique` UNIQUE(`brandReleaseId`,`processingPurpose`)
);
--> statement-breakpoint
CREATE TABLE `legalDocumentAcceptances` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`legalDocumentId` int NOT NULL,
	`brandReleaseId` int NOT NULL,
	`documentContentHash` varchar(128) NOT NULL,
	`acceptedAt` timestamp NOT NULL DEFAULT (now()),
	`channel` enum('registration','reauthorisation') NOT NULL,
	`ipAddress` varchar(64),
	`userAgentHash` varchar(128),
	CONSTRAINT `legalDocumentAcceptances_id` PRIMARY KEY(`id`),
	CONSTRAINT `legalAcceptances_user_doc_hash_unique` UNIQUE(`userId`,`legalDocumentId`,`documentContentHash`)
);
--> statement-breakpoint
CREATE TABLE `legalDocuments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`brandReleaseId` int NOT NULL,
	`documentKey` enum('privacy','platform_terms') NOT NULL,
	`locale` varchar(16) NOT NULL DEFAULT 'nl-NL',
	`version` varchar(100) NOT NULL,
	`title` varchar(240) NOT NULL,
	`contentHash` varchar(128) NOT NULL,
	`conceptContent` text NOT NULL,
	`approvalState` enum('concept_pending_clo_manon','approved','rejected') NOT NULL,
	`publicationState` enum('not_published','published','superseded') NOT NULL,
	`effectiveFrom` timestamp,
	`publishedAt` timestamp,
	`approvedByUserId` int,
	`createdActorLabel` varchar(160) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `legalDocuments_id` PRIMARY KEY(`id`),
	CONSTRAINT `legalDocuments_release_key_version_unique` UNIQUE(`brandReleaseId`,`documentKey`,`version`)
);
--> statement-breakpoint
CREATE TABLE `legalEntities` (
	`id` varchar(120) NOT NULL,
	`legalName` varchar(240) NOT NULL,
	`chamberOfCommerceNumber` varchar(32) NOT NULL,
	`verificationState` enum('unverified','confirmed_by_human_ceo','verified_by_registry') NOT NULL,
	`validFrom` timestamp NOT NULL,
	`validTo` timestamp,
	`registeredAddress` text,
	`legalContactEmail` varchar(320),
	`immutableVersion` varchar(80) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `legalEntities_id` PRIMARY KEY(`id`),
	CONSTRAINT `legalEntities_name_kvk_version_unique` UNIQUE(`legalName`,`chamberOfCommerceNumber`,`immutableVersion`)
);
--> statement-breakpoint
ALTER TABLE `brandLegalReleases` ADD CONSTRAINT `brandLegalReleases_approvedByUserId_users_id_fk` FOREIGN KEY (`approvedByUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `brandLegalReleases` ADD CONSTRAINT `legal_release_entity_fk` FOREIGN KEY (`legalEntityId`) REFERENCES `legalEntities`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `futureLegalEntityMigrations` ADD CONSTRAINT `future_legal_source_fk` FOREIGN KEY (`sourceLegalEntityId`) REFERENCES `legalEntities`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `legalArtifactSnapshots` ADD CONSTRAINT `legal_artifact_release_fk` FOREIGN KEY (`brandReleaseId`) REFERENCES `brandLegalReleases`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `legalControllerAssignments` ADD CONSTRAINT `legal_controller_release_fk` FOREIGN KEY (`brandReleaseId`) REFERENCES `brandLegalReleases`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `legalControllerAssignments` ADD CONSTRAINT `legal_controller_entity_fk` FOREIGN KEY (`controllerEntityId`) REFERENCES `legalEntities`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `legalDocumentAcceptances` ADD CONSTRAINT `legalDocumentAcceptances_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `legalDocumentAcceptances` ADD CONSTRAINT `legal_acceptance_document_fk` FOREIGN KEY (`legalDocumentId`) REFERENCES `legalDocuments`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `legalDocumentAcceptances` ADD CONSTRAINT `legal_acceptance_release_fk` FOREIGN KEY (`brandReleaseId`) REFERENCES `brandLegalReleases`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `legalDocuments` ADD CONSTRAINT `legalDocuments_approvedByUserId_users_id_fk` FOREIGN KEY (`approvedByUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `legalDocuments` ADD CONSTRAINT `legal_document_release_fk` FOREIGN KEY (`brandReleaseId`) REFERENCES `brandLegalReleases`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `brandLegalReleases_status_effective_idx` ON `brandLegalReleases` (`brandId`,`status`,`effectiveFrom`);--> statement-breakpoint
CREATE INDEX `legalDocuments_public_resolver_idx` ON `legalDocuments` (`documentKey`,`publicationState`,`effectiveFrom`);