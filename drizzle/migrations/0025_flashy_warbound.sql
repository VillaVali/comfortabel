CREATE TABLE `syntheticQueueAttempts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`jobId` int NOT NULL,
	`queueItemId` int NOT NULL,
	`attemptNumber` int NOT NULL,
	`claimGeneration` int NOT NULL,
	`workerId` varchar(120) NOT NULL,
	`outcome` enum('claimed','processed','duplicate','review_required','rejected','retry_scheduled','dead_letter','lease_recovered') NOT NULL,
	`errorCode` varchar(120),
	`errorHash` varchar(128),
	`durationMs` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `syntheticQueueAttempts_id` PRIMARY KEY(`id`),
	CONSTRAINT `syntheticQueueAttempts_item_attempt_claim_unique` UNIQUE(`queueItemId`,`attemptNumber`,`claimGeneration`,`outcome`)
);
--> statement-breakpoint
CREATE TABLE `syntheticQueueDeadLetters` (
	`id` int AUTO_INCREMENT NOT NULL,
	`jobId` int NOT NULL,
	`queueItemId` int NOT NULL,
	`recordKey` varchar(120) NOT NULL,
	`idempotencyKey` varchar(320) NOT NULL,
	`payloadHash` varchar(128) NOT NULL,
	`finalAttemptCount` int NOT NULL,
	`failureCode` varchar(120) NOT NULL,
	`failureHash` varchar(128) NOT NULL,
	`reviewStatus` enum('open','replayed','rejected') NOT NULL DEFAULT 'open',
	`reviewedBy` int,
	`reviewedAt` timestamp,
	`reviewerNote` text,
	`deadLetteredAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `syntheticQueueDeadLetters_id` PRIMARY KEY(`id`),
	CONSTRAINT `syntheticQueueDeadLetters_item_unique` UNIQUE(`queueItemId`)
);
--> statement-breakpoint
CREATE TABLE `syntheticQueueItems` (
	`id` int AUTO_INCREMENT NOT NULL,
	`jobId` int NOT NULL,
	`ordinal` int NOT NULL,
	`recordKey` varchar(120) NOT NULL,
	`sourceReference` varchar(160) NOT NULL,
	`sourceVersion` varchar(80) NOT NULL,
	`sourceKind` varchar(120) NOT NULL,
	`idempotencyKey` varchar(320) NOT NULL,
	`payloadHash` varchar(128) NOT NULL,
	`expectedDisposition` enum('process','duplicate','review','reject','retry_then_process','dead_letter') NOT NULL,
	`status` enum('ready','leased','retry_wait','processed','duplicate','review_required','rejected','dead_letter') NOT NULL DEFAULT 'ready',
	`attemptCount` int NOT NULL DEFAULT 0,
	`maxAttempts` int NOT NULL,
	`nextAttemptAt` timestamp,
	`leaseToken` varchar(128),
	`leaseOwner` varchar(120),
	`leaseExpiresAt` timestamp,
	`claimGeneration` int NOT NULL DEFAULT 0,
	`lastErrorCode` varchar(120),
	`lastErrorHash` varchar(128),
	`sourceImportId` int,
	`passportDraftId` int,
	`evidenceId` int,
	`terminalAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `syntheticQueueItems_id` PRIMARY KEY(`id`),
	CONSTRAINT `syntheticQueueItems_job_record_unique` UNIQUE(`jobId`,`recordKey`),
	CONSTRAINT `syntheticQueueItems_job_idempotency_unique` UNIQUE(`jobId`,`idempotencyKey`)
);
--> statement-breakpoint
CREATE TABLE `syntheticQueueJobs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`testBatchKey` varchar(120) NOT NULL,
	`jobKey` varchar(160) NOT NULL,
	`tenantKey` varchar(120) NOT NULL,
	`fixtureSetVersion` varchar(120) NOT NULL,
	`manifestHash` varchar(128) NOT NULL,
	`expectedRecordCount` int NOT NULL,
	`configuredConcurrency` int NOT NULL,
	`maxAttempts` int NOT NULL,
	`state` enum('created','running','draining','completed','failed','cancelled') NOT NULL DEFAULT 'created',
	`checkpointCursor` int NOT NULL DEFAULT 0,
	`terminalCount` int NOT NULL DEFAULT 0,
	`peakActiveWorkers` int NOT NULL DEFAULT 0,
	`peakHeapBytes` int NOT NULL DEFAULT 0,
	`retryCount` int NOT NULL DEFAULT 0,
	`deadLetterCount` int NOT NULL DEFAULT 0,
	`recoveredLeaseCount` int NOT NULL DEFAULT 0,
	`resetGeneration` int NOT NULL DEFAULT 0,
	`createdBy` int,
	`actorLabel` varchar(120) NOT NULL,
	`startedAt` timestamp,
	`lastHeartbeatAt` timestamp,
	`finishedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `syntheticQueueJobs_id` PRIMARY KEY(`id`),
	CONSTRAINT `syntheticQueueJobs_testBatchKey_unique` UNIQUE(`testBatchKey`),
	CONSTRAINT `syntheticQueueJobs_jobKey_unique` UNIQUE(`jobKey`)
);
--> statement-breakpoint
ALTER TABLE `syntheticQueueAttempts` ADD CONSTRAINT `syntheticQueueAttempts_jobId_syntheticQueueJobs_id_fk` FOREIGN KEY (`jobId`) REFERENCES `syntheticQueueJobs`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `syntheticQueueAttempts` ADD CONSTRAINT `syntheticQueueAttempts_queueItemId_syntheticQueueItems_id_fk` FOREIGN KEY (`queueItemId`) REFERENCES `syntheticQueueItems`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `syntheticQueueDeadLetters` ADD CONSTRAINT `syntheticQueueDeadLetters_jobId_syntheticQueueJobs_id_fk` FOREIGN KEY (`jobId`) REFERENCES `syntheticQueueJobs`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `syntheticQueueDeadLetters` ADD CONSTRAINT `syntheticQueueDeadLetters_queueItemId_syntheticQueueItems_id_fk` FOREIGN KEY (`queueItemId`) REFERENCES `syntheticQueueItems`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `syntheticQueueDeadLetters` ADD CONSTRAINT `syntheticQueueDeadLetters_reviewedBy_users_id_fk` FOREIGN KEY (`reviewedBy`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `syntheticQueueItems` ADD CONSTRAINT `syntheticQueueItems_jobId_syntheticQueueJobs_id_fk` FOREIGN KEY (`jobId`) REFERENCES `syntheticQueueJobs`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `syntheticQueueItems` ADD CONSTRAINT `syntheticQueueItems_sourceImportId_sourceImports_id_fk` FOREIGN KEY (`sourceImportId`) REFERENCES `sourceImports`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `syntheticQueueItems` ADD CONSTRAINT `syntheticQueueItems_passportDraftId_passportDrafts_id_fk` FOREIGN KEY (`passportDraftId`) REFERENCES `passportDrafts`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `syntheticQueueItems` ADD CONSTRAINT `syntheticQueueItems_evidenceId_evidenceRecords_id_fk` FOREIGN KEY (`evidenceId`) REFERENCES `evidenceRecords`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `syntheticQueueJobs` ADD CONSTRAINT `syntheticQueueJobs_createdBy_users_id_fk` FOREIGN KEY (`createdBy`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `syntheticQueueAttempts_job_outcome_idx` ON `syntheticQueueAttempts` (`jobId`,`outcome`);--> statement-breakpoint
CREATE INDEX `syntheticQueueDeadLetters_job_review_idx` ON `syntheticQueueDeadLetters` (`jobId`,`reviewStatus`);--> statement-breakpoint
CREATE INDEX `syntheticQueueItems_due_claim_idx` ON `syntheticQueueItems` (`jobId`,`status`,`nextAttemptAt`,`id`);--> statement-breakpoint
CREATE INDEX `syntheticQueueItems_lease_expiry_idx` ON `syntheticQueueItems` (`jobId`,`leaseExpiresAt`);--> statement-breakpoint
CREATE INDEX `syntheticQueueItems_ordinal_idx` ON `syntheticQueueItems` (`jobId`,`ordinal`);--> statement-breakpoint
CREATE INDEX `syntheticQueueJobs_tenant_state_idx` ON `syntheticQueueJobs` (`tenantKey`,`state`);