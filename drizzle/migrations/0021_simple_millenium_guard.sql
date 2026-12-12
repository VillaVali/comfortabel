CREATE TABLE `videoProcessingJobs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`testBatchKey` varchar(120) NOT NULL,
	`videoSessionId` int NOT NULL,
	`evidenceId` int NOT NULL,
	`jobType` enum('transcription') NOT NULL DEFAULT 'transcription',
	`inputChecksum` varchar(128) NOT NULL,
	`status` enum('queued','transcription_unavailable','failed_terminal') NOT NULL DEFAULT 'queued',
	`attemptCount` int NOT NULL DEFAULT 0,
	`failureCode` varchar(120),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`finishedAt` timestamp,
	CONSTRAINT `videoProcessingJobs_id` PRIMARY KEY(`id`),
	CONSTRAINT `videoProcessingJobs_evidence_checksum_unique` UNIQUE(`evidenceId`,`jobType`,`inputChecksum`)
);
--> statement-breakpoint
ALTER TABLE `videoProcessingJobs` ADD CONSTRAINT `videoProcessingJobs_videoSessionId_videoSessions_id_fk` FOREIGN KEY (`videoSessionId`) REFERENCES `videoSessions`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `videoProcessingJobs` ADD CONSTRAINT `videoProcessingJobs_evidenceId_evidenceRecords_id_fk` FOREIGN KEY (`evidenceId`) REFERENCES `evidenceRecords`(`id`) ON DELETE no action ON UPDATE no action;