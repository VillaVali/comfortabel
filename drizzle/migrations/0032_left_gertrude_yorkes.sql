CREATE TABLE `syntheticImportPlans` (
	`id` int AUTO_INCREMENT NOT NULL,
	`testBatchKey` varchar(120) NOT NULL,
	`passportDraftId` int,
	`sourceImportId` int,
	`caseKey` varchar(20) NOT NULL,
	`planHash` varchar(128) NOT NULL,
	`customerAlias` varchar(128) NOT NULL,
	`userAlias` varchar(128) NOT NULL,
	`propertyAlias` varchar(128) NOT NULL,
	`membershipAlias` varchar(128) NOT NULL,
	`disposition` enum('ready_for_human_review','review_required','rejected') NOT NULL,
	`sourceKind` enum('offer','invoice','completion_report') NOT NULL,
	`workStatus` enum('offered','invoiced','completed_claimed','completed_verified','unknown') NOT NULL,
	`reliabilityScore` int NOT NULL,
	`reliabilityBasis` varchar(200) NOT NULL,
	`activeWriteAttempts` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `syntheticImportPlans_id` PRIMARY KEY(`id`),
	CONSTRAINT `syntheticImportPlans_batch_case_unique` UNIQUE(`testBatchKey`,`caseKey`),
	CONSTRAINT `syntheticImportPlans_batch_hash_unique` UNIQUE(`testBatchKey`,`planHash`)
);
--> statement-breakpoint
ALTER TABLE `partnerEvidenceLinks` MODIFY COLUMN `evidenceRole` enum('offer','invoice','acceptance','completion','supporting') NOT NULL;--> statement-breakpoint
ALTER TABLE `syntheticImportPlans` ADD CONSTRAINT `syntheticImportPlans_passportDraftId_passportDrafts_id_fk` FOREIGN KEY (`passportDraftId`) REFERENCES `passportDrafts`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `syntheticImportPlans` ADD CONSTRAINT `syntheticImportPlans_sourceImportId_sourceImports_id_fk` FOREIGN KEY (`sourceImportId`) REFERENCES `sourceImports`(`id`) ON DELETE no action ON UPDATE no action;
