CREATE TABLE `evidenceRecords` (
	`id` int AUTO_INCREMENT NOT NULL,
	`passportDraftId` int NOT NULL,
	`evidenceType` enum('moneybird_offer','document','photo','video','manual','partner_batch','public_data') NOT NULL,
	`sourceSystem` varchar(100) NOT NULL,
	`sourceAccount` varchar(160) NOT NULL,
	`externalRecordId` varchar(160) NOT NULL,
	`sourceVersion` varchar(80) NOT NULL,
	`originalName` varchar(255),
	`mimeType` varchar(120),
	`sizeBytes` int,
	`checksum` varchar(128),
	`evidenceLocation` text,
	`metadata` text,
	`status` enum('ontvangen','gecontroleerd','uitgelezen','review_nodig','goedgekeurd_voor_concept','afgekeurd') NOT NULL DEFAULT 'ontvangen',
	`importedAt` timestamp NOT NULL DEFAULT (now()),
	`createdBy` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `evidenceRecords_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `observationProposals` (
	`id` int AUTO_INCREMENT NOT NULL,
	`passportDraftId` int NOT NULL,
	`evidenceId` int NOT NULL,
	`component` varchar(120) NOT NULL,
	`observationType` varchar(120) NOT NULL,
	`rawObservation` text NOT NULL,
	`extractedValue` text,
	`unit` varchar(30),
	`evidenceLocation` varchar(255) NOT NULL,
	`verificationStatus` enum('unverified','reported','source_verified','physically_verified','disputed','rejected') NOT NULL DEFAULT 'unverified',
	`workStatus` enum('offered','accepted','scheduled','in_progress','completed_verified','unknown','disputed') NOT NULL DEFAULT 'unknown',
	`confidence` int NOT NULL DEFAULT 50,
	`validFrom` timestamp,
	`retentionClass` varchar(80) NOT NULL DEFAULT 'concept_standard',
	`personalDataClass` varchar(80) NOT NULL DEFAULT 'none',
	`accessPolicy` varchar(80) NOT NULL DEFAULT 'admin_only',
	`reviewStatus` enum('proposed','accepted','corrected','rejected','needs_more_evidence','conflict') NOT NULL DEFAULT 'proposed',
	`reviewerId` int,
	`reviewedAt` timestamp,
	`reviewerNote` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `observationProposals_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `passportDrafts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`draftKey` varchar(120) NOT NULL,
	`sourceSummary` varchar(255) NOT NULL,
	`status` enum('concept','review_nodig','accepted_for_concept','rejected','published') NOT NULL DEFAULT 'concept',
	`street` varchar(200),
	`houseNumber` varchar(20),
	`addition` varchar(20),
	`houseLetter` varchar(5),
	`postalCode` varchar(10),
	`city` varchar(100),
	`normalizedAddressKey` varchar(64),
	`candidatePropertyId` int,
	`matchStatus` enum('unmatched','exact','conflict') NOT NULL DEFAULT 'unmatched',
	`privacyStatus` enum('inactief') NOT NULL DEFAULT 'inactief',
	`customerLinkStatus` enum('none') NOT NULL DEFAULT 'none',
	`createdBy` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `passportDrafts_id` PRIMARY KEY(`id`),
	CONSTRAINT `passportDrafts_draftKey_unique` UNIQUE(`draftKey`)
);
--> statement-breakpoint
ALTER TABLE `evidenceRecords` ADD CONSTRAINT `evidenceRecords_passportDraftId_passportDrafts_id_fk` FOREIGN KEY (`passportDraftId`) REFERENCES `passportDrafts`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `evidenceRecords` ADD CONSTRAINT `evidenceRecords_createdBy_users_id_fk` FOREIGN KEY (`createdBy`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `observationProposals` ADD CONSTRAINT `observationProposals_passportDraftId_passportDrafts_id_fk` FOREIGN KEY (`passportDraftId`) REFERENCES `passportDrafts`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `observationProposals` ADD CONSTRAINT `observationProposals_evidenceId_evidenceRecords_id_fk` FOREIGN KEY (`evidenceId`) REFERENCES `evidenceRecords`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `observationProposals` ADD CONSTRAINT `observationProposals_reviewerId_users_id_fk` FOREIGN KEY (`reviewerId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `passportDrafts` ADD CONSTRAINT `passportDrafts_createdBy_users_id_fk` FOREIGN KEY (`createdBy`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;