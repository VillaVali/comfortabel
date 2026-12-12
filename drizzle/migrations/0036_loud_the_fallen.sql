CREATE TABLE `inspectionEvidenceLinks` (
	`id` int AUTO_INCREMENT NOT NULL,
	`findingId` int NOT NULL,
	`sourceId` varchar(160) NOT NULL,
	`originalName` varchar(255) NOT NULL,
	`mediaType` enum('photo','video','document') NOT NULL,
	`checksum` varchar(64),
	`capturedAt` timestamp,
	`timecodeSeconds` float,
	`note` text,
	`verification` enum('te_verifieren','gecontroleerd','afgewezen') NOT NULL DEFAULT 'te_verifieren',
	`visibility` enum('owner','internal') NOT NULL DEFAULT 'owner',
	`privateLocalKey` varchar(80),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `inspectionEvidenceLinks_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `inspectionFindingDetails` (
	`id` int AUTO_INCREMENT NOT NULL,
	`runId` int NOT NULL,
	`itemId` int NOT NULL,
	`issueId` int NOT NULL,
	`code` varchar(30) NOT NULL,
	`parentCode` varchar(30),
	`suspectedCause` text NOT NULL,
	`risk` text NOT NULL,
	`advice` text NOT NULL,
	`responsibility` enum('eigenaar','vve','specialist','te_verifieren') NOT NULL DEFAULT 'te_verifieren',
	`budgetMin` float,
	`budgetMax` float,
	`priceStatus` enum('indicatief','te_verifieren'),
	`inclVat` boolean,
	`safetyCritical` boolean NOT NULL DEFAULT false,
	`sourceStatus` enum('inspectiewaarneming','volgens_aanvullend_advies','te_verifieren') NOT NULL,
	`internalNote` text,
	`reviewStatus` enum('te_verifieren','goedgekeurd','meer_bewijs','afgewezen') NOT NULL DEFAULT 'te_verifieren',
	`reviewedBy` int,
	`reviewedAt` timestamp,
	`releaseReference` varchar(255),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `inspectionFindingDetails_id` PRIMARY KEY(`id`),
	CONSTRAINT `inspectionFinding_code` UNIQUE(`runId`,`code`),
	CONSTRAINT `inspectionFinding_item` UNIQUE(`itemId`)
);
--> statement-breakpoint
CREATE TABLE `inspectionImportRuns` (
	`id` int AUTO_INCREMENT NOT NULL,
	`propertyId` int NOT NULL,
	`inspectionId` int NOT NULL,
	`importId` varchar(100) NOT NULL,
	`payloadHash` varchar(64) NOT NULL,
	`sourceLabel` varchar(200) NOT NULL,
	`sourceVersion` varchar(80) NOT NULL,
	`inspectorName` varchar(200) NOT NULL,
	`permissionReference` varchar(200) NOT NULL,
	`context` text,
	`synthetic` boolean NOT NULL DEFAULT true,
	`status` enum('concept','published') NOT NULL DEFAULT 'concept',
	`latestRevision` int NOT NULL DEFAULT 0,
	`createdBy` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `inspectionImportRuns_id` PRIMARY KEY(`id`),
	CONSTRAINT `inspectionImport_idempotency` UNIQUE(`propertyId`,`importId`)
);
--> statement-breakpoint
CREATE TABLE `inspectionMonitoringResults` (
	`id` int AUTO_INCREMENT NOT NULL,
	`roundId` int NOT NULL,
	`findingId` int NOT NULL,
	`result` enum('ongewijzigd','verbeterd','verslechterd','niet_gecontroleerd') NOT NULL,
	`note` text,
	`evidenceReference` varchar(255) NOT NULL,
	`recordedBy` int NOT NULL,
	`recordedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `inspectionMonitoringResults_id` PRIMARY KEY(`id`),
	CONSTRAINT `inspectionRound_finding` UNIQUE(`roundId`,`findingId`)
);
--> statement-breakpoint
CREATE TABLE `inspectionMonitoringRounds` (
	`id` int AUTO_INCREMENT NOT NULL,
	`runId` int NOT NULL,
	`roundNumber` int NOT NULL,
	`dueDate` timestamp NOT NULL,
	`status` enum('voorstel','uitgevoerd') NOT NULL DEFAULT 'voorstel',
	CONSTRAINT `inspectionMonitoringRounds_id` PRIMARY KEY(`id`),
	CONSTRAINT `inspectionRound_number` UNIQUE(`runId`,`roundNumber`)
);
--> statement-breakpoint
CREATE TABLE `inspectionReportVersions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`runId` int NOT NULL,
	`revision` int NOT NULL,
	`snapshotJson` text NOT NULL,
	`snapshotHash` varchar(64) NOT NULL,
	`approvedBy` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `inspectionReportVersions_id` PRIMARY KEY(`id`),
	CONSTRAINT `inspectionReport_revision` UNIQUE(`runId`,`revision`)
);
--> statement-breakpoint
ALTER TABLE `inspectionEvidenceLinks` ADD CONSTRAINT `inspectionEvidenceLinks_findingId_inspectionFindingDetails_id_fk` FOREIGN KEY (`findingId`) REFERENCES `inspectionFindingDetails`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `inspectionFindingDetails` ADD CONSTRAINT `inspectionFindingDetails_runId_inspectionImportRuns_id_fk` FOREIGN KEY (`runId`) REFERENCES `inspectionImportRuns`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `inspectionFindingDetails` ADD CONSTRAINT `inspectionFindingDetails_itemId_inspectionItems_id_fk` FOREIGN KEY (`itemId`) REFERENCES `inspectionItems`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `inspectionFindingDetails` ADD CONSTRAINT `inspectionFindingDetails_issueId_maintenanceIssues_id_fk` FOREIGN KEY (`issueId`) REFERENCES `maintenanceIssues`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `inspectionFindingDetails` ADD CONSTRAINT `inspectionFindingDetails_reviewedBy_users_id_fk` FOREIGN KEY (`reviewedBy`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `inspectionImportRuns` ADD CONSTRAINT `inspectionImportRuns_propertyId_properties_id_fk` FOREIGN KEY (`propertyId`) REFERENCES `properties`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `inspectionImportRuns` ADD CONSTRAINT `inspectionImportRuns_inspectionId_inspections_id_fk` FOREIGN KEY (`inspectionId`) REFERENCES `inspections`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `inspectionImportRuns` ADD CONSTRAINT `inspectionImportRuns_createdBy_users_id_fk` FOREIGN KEY (`createdBy`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `inspectionMonitoringResults` ADD CONSTRAINT `inspectionMonitoringResults_recordedBy_users_id_fk` FOREIGN KEY (`recordedBy`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `inspectionMonitoringResults` ADD CONSTRAINT `inspectionResult_round_fk` FOREIGN KEY (`roundId`) REFERENCES `inspectionMonitoringRounds`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `inspectionMonitoringResults` ADD CONSTRAINT `inspectionResult_finding_fk` FOREIGN KEY (`findingId`) REFERENCES `inspectionFindingDetails`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `inspectionMonitoringRounds` ADD CONSTRAINT `inspectionMonitoringRounds_runId_inspectionImportRuns_id_fk` FOREIGN KEY (`runId`) REFERENCES `inspectionImportRuns`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `inspectionReportVersions` ADD CONSTRAINT `inspectionReportVersions_runId_inspectionImportRuns_id_fk` FOREIGN KEY (`runId`) REFERENCES `inspectionImportRuns`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `inspectionReportVersions` ADD CONSTRAINT `inspectionReportVersions_approvedBy_users_id_fk` FOREIGN KEY (`approvedBy`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `inspectionEvidence_finding` ON `inspectionEvidenceLinks` (`findingId`);--> statement-breakpoint
CREATE INDEX `inspectionImport_property` ON `inspectionImportRuns` (`propertyId`,`createdAt`);