CREATE TABLE `videoChunks` (
	`id` int AUTO_INCREMENT NOT NULL,
	`testBatchKey` varchar(120) NOT NULL,
	`videoSessionId` int NOT NULL,
	`chunkIndex` int NOT NULL,
	`sizeBytes` int NOT NULL,
	`checksum` varchar(128) NOT NULL,
	`checksumAlgorithm` varchar(32) NOT NULL DEFAULT 'sha256',
	`storageKey` varchar(512) NOT NULL,
	`storageProvider` varchar(64) NOT NULL DEFAULT 'forge_private_object',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `videoChunks_id` PRIMARY KEY(`id`),
	CONSTRAINT `videoChunks_session_index_unique` UNIQUE(`videoSessionId`,`chunkIndex`)
);
--> statement-breakpoint
CREATE TABLE `videoSessions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`testBatchKey` varchar(120) NOT NULL,
	`passportDraftId` int NOT NULL,
	`sessionKey` varchar(128) NOT NULL,
	`originalName` varchar(255) NOT NULL,
	`declaredMimeType` varchar(120) NOT NULL,
	`expectedBytes` int NOT NULL,
	`expectedChunks` int NOT NULL,
	`receivedBytes` int NOT NULL DEFAULT 0,
	`receivedChunks` int NOT NULL DEFAULT 0,
	`manifestChecksum` varchar(128),
	`checksumAlgorithm` varchar(32) NOT NULL DEFAULT 'sha256',
	`status` enum('created','uploading','ready_for_finalize','transcription_unavailable','review_nodig','failed','cancelled') NOT NULL DEFAULT 'created',
	`transcriptionStatus` enum('pending','transcription_unavailable') NOT NULL DEFAULT 'pending',
	`failureCode` varchar(120),
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`finalizedAt` timestamp,
	CONSTRAINT `videoSessions_id` PRIMARY KEY(`id`),
	CONSTRAINT `videoSessions_sessionKey_unique` UNIQUE(`sessionKey`),
	CONSTRAINT `videoSessions_batch_session_unique` UNIQUE(`testBatchKey`,`sessionKey`)
);
--> statement-breakpoint
CREATE TABLE `videoTimelineProposals` (
	`id` int AUTO_INCREMENT NOT NULL,
	`testBatchKey` varchar(120) NOT NULL,
	`videoSessionId` int NOT NULL,
	`evidenceId` int NOT NULL,
	`timestampMs` int NOT NULL,
	`endTimestampMs` int,
	`component` varchar(120) NOT NULL,
	`observation` text NOT NULL,
	`closeupEvidenceId` int,
	`extractionStatus` enum('manual_reported','transcription_unavailable') NOT NULL DEFAULT 'manual_reported',
	`executionStatus` enum('not_confirmed') NOT NULL DEFAULT 'not_confirmed',
	`reviewStatus` enum('proposed','accepted','rejected','needs_more_evidence') NOT NULL DEFAULT 'proposed',
	`reviewerId` int,
	`reviewedAt` timestamp,
	`reviewerNote` text,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `videoTimelineProposals_id` PRIMARY KEY(`id`),
	CONSTRAINT `videoTimeline_session_timestamp_component_unique` UNIQUE(`videoSessionId`,`timestampMs`,`component`)
);
--> statement-breakpoint
ALTER TABLE `videoChunks` ADD CONSTRAINT `videoChunks_videoSessionId_videoSessions_id_fk` FOREIGN KEY (`videoSessionId`) REFERENCES `videoSessions`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `videoSessions` ADD CONSTRAINT `videoSessions_passportDraftId_passportDrafts_id_fk` FOREIGN KEY (`passportDraftId`) REFERENCES `passportDrafts`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `videoSessions` ADD CONSTRAINT `videoSessions_createdBy_users_id_fk` FOREIGN KEY (`createdBy`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `videoTimelineProposals` ADD CONSTRAINT `videoTimelineProposals_videoSessionId_videoSessions_id_fk` FOREIGN KEY (`videoSessionId`) REFERENCES `videoSessions`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `videoTimelineProposals` ADD CONSTRAINT `videoTimelineProposals_evidenceId_evidenceRecords_id_fk` FOREIGN KEY (`evidenceId`) REFERENCES `evidenceRecords`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `videoTimelineProposals` ADD CONSTRAINT `videoTimelineProposals_closeupEvidenceId_evidenceRecords_id_fk` FOREIGN KEY (`closeupEvidenceId`) REFERENCES `evidenceRecords`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `videoTimelineProposals` ADD CONSTRAINT `videoTimelineProposals_reviewerId_users_id_fk` FOREIGN KEY (`reviewerId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `videoTimelineProposals` ADD CONSTRAINT `videoTimelineProposals_createdBy_users_id_fk` FOREIGN KEY (`createdBy`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;