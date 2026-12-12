CREATE TABLE `sourceImports` (
	`id` int AUTO_INCREMENT NOT NULL,
	`testBatchKey` varchar(120) NOT NULL,
	`sourceSystem` varchar(100) NOT NULL,
	`sourceAccount` varchar(160) NOT NULL,
	`externalRecordId` varchar(160) NOT NULL,
	`sourceVersion` varchar(80) NOT NULL,
	`sourceLineageKey` varchar(320) NOT NULL,
	`offerNumber` varchar(160) NOT NULL,
	`acceptanceMethod` varchar(160) NOT NULL,
	`acceptedAt` timestamp NOT NULL,
	`sourceIntegrityStatus` enum('synthetic_only') NOT NULL DEFAULT 'synthetic_only',
	`worksiteStatus` enum('synthetic_verified','unbound_review_required') NOT NULL,
	`status` enum('unbound_review_required','processed_to_draft','rejected') NOT NULL,
	`payloadHash` varchar(128) NOT NULL,
	`metadata` text,
	`createdBy` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `sourceImports_id` PRIMARY KEY(`id`),
	CONSTRAINT `sourceImports_idempotency_unique` UNIQUE(`sourceSystem`,`sourceAccount`,`externalRecordId`,`sourceVersion`)
);
--> statement-breakpoint
ALTER TABLE `passportDrafts` MODIFY COLUMN `status` enum('concept','review_nodig','accepted_for_concept','rejected','published','draft_inactive') NOT NULL DEFAULT 'concept';--> statement-breakpoint
ALTER TABLE `evidenceRecords` ADD `sourceImportId` int;--> statement-breakpoint
ALTER TABLE `evidenceRecords` ADD `testBatchKey` varchar(120);--> statement-breakpoint
ALTER TABLE `observationProposals` ADD `testBatchKey` varchar(120);--> statement-breakpoint
ALTER TABLE `observationProposals` ADD `executionStatus` enum('not_confirmed','confirmed') DEFAULT 'not_confirmed' NOT NULL;--> statement-breakpoint
ALTER TABLE `passportDrafts` ADD `sourceImportId` int;--> statement-breakpoint
ALTER TABLE `passportDrafts` ADD `testBatchKey` varchar(120);--> statement-breakpoint
ALTER TABLE `sourceImports` ADD CONSTRAINT `sourceImports_createdBy_users_id_fk` FOREIGN KEY (`createdBy`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `evidenceRecords` ADD CONSTRAINT `evidenceRecords_sourceImportId_sourceImports_id_fk` FOREIGN KEY (`sourceImportId`) REFERENCES `sourceImports`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `passportDrafts` ADD CONSTRAINT `passportDrafts_sourceImportId_sourceImports_id_fk` FOREIGN KEY (`sourceImportId`) REFERENCES `sourceImports`(`id`) ON DELETE no action ON UPDATE no action;