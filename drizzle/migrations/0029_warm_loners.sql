CREATE TABLE `syntheticOnboardingAuthorizations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`caseId` int NOT NULL,
	`status` enum('granted','revoked') NOT NULL,
	`authorizedActorLabel` varchar(120) NOT NULL,
	`authorizedAt` timestamp NOT NULL DEFAULT (now()),
	`reason` varchar(500) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `syntheticOnboardingAuthorizations_id` PRIMARY KEY(`id`),
	CONSTRAINT `s7_onboarding_authorization_case_unique` UNIQUE(`caseId`)
);
--> statement-breakpoint
CREATE TABLE `syntheticOnboardingCases` (
	`id` int AUTO_INCREMENT NOT NULL,
	`testBatchKey` varchar(120) NOT NULL,
	`caseKey` varchar(20) NOT NULL,
	`label` varchar(160) NOT NULL,
	`sourceReference` varchar(160) NOT NULL,
	`sourceManifestHash` varchar(128) NOT NULL,
	`evidenceManifestHash` varchar(128) NOT NULL,
	`conceptManifestHash` varchar(128) NOT NULL,
	`sourceStatus` enum('registered','rejected') NOT NULL,
	`objectVerificationStatus` enum('verified','missing','conflict') NOT NULL,
	`evidenceStatus` enum('complete','missing') NOT NULL,
	`conceptStatus` enum('not_created','inactive_concept') NOT NULL DEFAULT 'not_created',
	`reviewStatus` enum('pending','approved','rejected','needs_more_evidence') NOT NULL DEFAULT 'pending',
	`authorizationStatus` enum('not_granted','granted','revoked') NOT NULL DEFAULT 'not_granted',
	`releaseStatus` enum('blocked_source','blocked_object','blocked_evidence','blocked_review','blocked_authorization','ready_for_separate_release','production_gate_disabled') NOT NULL,
	`redactedReason` varchar(500),
	`reviewerActorLabel` varchar(120),
	`reviewedAt` timestamp,
	`reviewerNote` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `syntheticOnboardingCases_id` PRIMARY KEY(`id`),
	CONSTRAINT `s7_onboarding_case_unique` UNIQUE(`testBatchKey`,`caseKey`)
);
--> statement-breakpoint
ALTER TABLE `syntheticOnboardingAuthorizations` ADD CONSTRAINT `s7_auth_case_fk` FOREIGN KEY (`caseId`) REFERENCES `syntheticOnboardingCases`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `s7_onboarding_release_idx` ON `syntheticOnboardingCases` (`testBatchKey`,`releaseStatus`);