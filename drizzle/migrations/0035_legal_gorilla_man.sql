CREATE TABLE `historicalImportCustomerBindings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`sourceSystem` varchar(120) NOT NULL,
	`sourceAccountId` varchar(160) NOT NULL,
	`userId` int NOT NULL,
	`customerId` int NOT NULL,
	`firstRunId` int NOT NULL,
	`identitySha256` varchar(64) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `historicalImportCustomerBindings_id` PRIMARY KEY(`id`),
	CONSTRAINT `hicb_source_account_unique` UNIQUE(`sourceSystem`,`sourceAccountId`),
	CONSTRAINT `hicb_user_unique` UNIQUE(`userId`),
	CONSTRAINT `hicb_customer_unique` UNIQUE(`customerId`)
);
--> statement-breakpoint
CREATE TABLE `historicalImportLines` (
	`id` int AUTO_INCREMENT NOT NULL,
	`runId` int NOT NULL,
	`bindingId` int NOT NULL,
	`lineKey` varchar(64) NOT NULL,
	`payloadSha256` varchar(64) NOT NULL,
	`sourceSystem` varchar(120) NOT NULL,
	`sourceAccountId` varchar(160) NOT NULL,
	`documentId` varchar(160) NOT NULL,
	`documentVersion` varchar(80) NOT NULL,
	`documentType` enum('offer','invoice','acceptance','completion_report','inspection_report','other') NOT NULL,
	`sourceLineId` varchar(120) NOT NULL,
	`componentCode` varchar(120) NOT NULL,
	`completionState` varchar(40) NOT NULL,
	`evidenceId` varchar(160) NOT NULL,
	`evidenceVersion` varchar(80) NOT NULL,
	`evidenceRole` varchar(40) NOT NULL,
	`evidenceSha256` varchar(64) NOT NULL,
	`workDate` timestamp,
	`workDateCertainty` enum('exact','approximate','unknown') NOT NULL,
	`propertyId` int NOT NULL,
	`propertyMemberId` int NOT NULL,
	`maintenanceIssueId` int,
	`disposition` enum('work_projected','source_recorded','needs_review') NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `historicalImportLines_id` PRIMARY KEY(`id`),
	CONSTRAINT `hil_line_key_unique` UNIQUE(`lineKey`),
	CONSTRAINT `hil_maintenance_issue_unique` UNIQUE(`maintenanceIssueId`)
);
--> statement-breakpoint
CREATE TABLE `historicalImportRuns` (
	`id` int AUTO_INCREMENT NOT NULL,
	`mode` enum('synthetic_test','real') NOT NULL,
	`csvSha256` varchar(64) NOT NULL,
	`sourceSystem` varchar(120) NOT NULL,
	`status` enum('running','completed','completed_with_rejections','failed','reverted') NOT NULL DEFAULT 'running',
	`actorUserId` int,
	`customerCount` int NOT NULL DEFAULT 0,
	`rejectedCustomerCount` int NOT NULL DEFAULT 0,
	`newLineCount` int NOT NULL DEFAULT 0,
	`replayedLineCount` int NOT NULL DEFAULT 0,
	`maintenanceCreatedCount` int NOT NULL DEFAULT 0,
	`resultJson` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`completedAt` timestamp,
	`revertedAt` timestamp,
	CONSTRAINT `historicalImportRuns_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `historicalImportCustomerBindings` ADD CONSTRAINT `hicb_user_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `historicalImportCustomerBindings` ADD CONSTRAINT `hicb_customer_fk` FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `historicalImportCustomerBindings` ADD CONSTRAINT `hicb_first_run_fk` FOREIGN KEY (`firstRunId`) REFERENCES `historicalImportRuns`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `historicalImportLines` ADD CONSTRAINT `hil_run_fk` FOREIGN KEY (`runId`) REFERENCES `historicalImportRuns`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `historicalImportLines` ADD CONSTRAINT `hil_binding_fk` FOREIGN KEY (`bindingId`) REFERENCES `historicalImportCustomerBindings`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `historicalImportLines` ADD CONSTRAINT `hil_property_fk` FOREIGN KEY (`propertyId`) REFERENCES `properties`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `historicalImportLines` ADD CONSTRAINT `hil_member_fk` FOREIGN KEY (`propertyMemberId`) REFERENCES `propertyMembers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `historicalImportLines` ADD CONSTRAINT `hil_maintenance_fk` FOREIGN KEY (`maintenanceIssueId`) REFERENCES `maintenanceIssues`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `historicalImportRuns` ADD CONSTRAINT `hir_actor_user_fk` FOREIGN KEY (`actorUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `hil_source_line_idx` ON `historicalImportLines` (`sourceSystem`,`sourceAccountId`,`documentId`,`sourceLineId`);--> statement-breakpoint
CREATE INDEX `historicalImportRuns_csv_idx` ON `historicalImportRuns` (`csvSha256`);