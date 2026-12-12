CREATE TABLE `syntheticImportBatches` (
	`id` int AUTO_INCREMENT NOT NULL,
	`testBatchKey` varchar(120) NOT NULL,
	`expectedRecordCount` int NOT NULL,
	`checkpointCursor` int NOT NULL DEFAULT 0,
	`resumeCount` int NOT NULL DEFAULT 0,
	`state` enum('created','running','interrupted','completed','failed') NOT NULL DEFAULT 'created',
	`startedAt` timestamp,
	`interruptedAt` timestamp,
	`finishedAt` timestamp,
	`elapsedMs` int NOT NULL DEFAULT 0,
	`createdBy` int,
	`actorLabel` varchar(120) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `syntheticImportBatches_id` PRIMARY KEY(`id`),
	CONSTRAINT `syntheticImportBatches_testBatchKey_unique` UNIQUE(`testBatchKey`)
);
--> statement-breakpoint
CREATE TABLE `syntheticImportExceptions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`batchId` int NOT NULL,
	`recordId` int NOT NULL,
	`category` enum('address_conflict','missing_address','invalid_source','technical_retry') NOT NULL,
	`status` enum('open_review','retry_required','resolved','rejected') NOT NULL,
	`reason` varchar(500) NOT NULL,
	`retryable` boolean NOT NULL DEFAULT false,
	`reviewerId` int,
	`reviewedAt` timestamp,
	`reviewerNote` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `syntheticImportExceptions_id` PRIMARY KEY(`id`),
	CONSTRAINT `syntheticImportExceptions_record_category_unique` UNIQUE(`recordId`,`category`)
);
--> statement-breakpoint
CREATE TABLE `syntheticImportRecords` (
	`id` int AUTO_INCREMENT NOT NULL,
	`batchId` int NOT NULL,
	`recordKey` varchar(120) NOT NULL,
	`sourceReference` varchar(160) NOT NULL,
	`sourceVersion` varchar(80) NOT NULL,
	`sourceKind` enum('moneybird_offer','photo_report','pdf_report','inspection_result','video_observation','video_transcript_unavailable','address_conflict','missing_address','invalid_source','technical_retry') NOT NULL,
	`payloadHash` varchar(128) NOT NULL,
	`expectedDisposition` enum('process','duplicate','review','reject','retry_then_process') NOT NULL,
	`outcome` enum('pending','processed','duplicate','review_required','rejected','retry_required','technical_failed') NOT NULL DEFAULT 'pending',
	`reasonCode` varchar(120),
	`attemptCount` int NOT NULL DEFAULT 0,
	`sourceImportId` int,
	`passportDraftId` int,
	`evidenceId` int,
	`processedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `syntheticImportRecords_id` PRIMARY KEY(`id`),
	CONSTRAINT `syntheticImportRecords_batch_record_unique` UNIQUE(`batchId`,`recordKey`)
);
--> statement-breakpoint
ALTER TABLE `syntheticImportBatches` ADD CONSTRAINT `syntheticImportBatches_createdBy_users_id_fk` FOREIGN KEY (`createdBy`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `syntheticImportExceptions` ADD CONSTRAINT `syntheticImportExceptions_batchId_syntheticImportBatches_id_fk` FOREIGN KEY (`batchId`) REFERENCES `syntheticImportBatches`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `syntheticImportExceptions` ADD CONSTRAINT `syntheticImportExceptions_recordId_syntheticImportRecords_id_fk` FOREIGN KEY (`recordId`) REFERENCES `syntheticImportRecords`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `syntheticImportExceptions` ADD CONSTRAINT `syntheticImportExceptions_reviewerId_users_id_fk` FOREIGN KEY (`reviewerId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `syntheticImportRecords` ADD CONSTRAINT `syntheticImportRecords_batchId_syntheticImportBatches_id_fk` FOREIGN KEY (`batchId`) REFERENCES `syntheticImportBatches`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `syntheticImportRecords` ADD CONSTRAINT `syntheticImportRecords_sourceImportId_sourceImports_id_fk` FOREIGN KEY (`sourceImportId`) REFERENCES `sourceImports`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `syntheticImportRecords` ADD CONSTRAINT `syntheticImportRecords_passportDraftId_passportDrafts_id_fk` FOREIGN KEY (`passportDraftId`) REFERENCES `passportDrafts`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `syntheticImportRecords` ADD CONSTRAINT `syntheticImportRecords_evidenceId_evidenceRecords_id_fk` FOREIGN KEY (`evidenceId`) REFERENCES `evidenceRecords`(`id`) ON DELETE no action ON UPDATE no action;