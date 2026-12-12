ALTER TABLE `evidenceRecords` ADD `checksumAlgorithm` varchar(32);--> statement-breakpoint
ALTER TABLE `evidenceRecords` ADD `evidenceLineageKey` varchar(128);--> statement-breakpoint
ALTER TABLE `evidenceRecords` ADD `storageKey` varchar(512);--> statement-breakpoint
ALTER TABLE `evidenceRecords` ADD `storageProvider` varchar(64);--> statement-breakpoint
ALTER TABLE `evidenceRecords` ADD `reviewerId` int;--> statement-breakpoint
ALTER TABLE `evidenceRecords` ADD `reviewedAt` timestamp;--> statement-breakpoint
ALTER TABLE `evidenceRecords` ADD `reviewerNote` text;--> statement-breakpoint
ALTER TABLE `evidenceRecords` ADD CONSTRAINT `evidenceRecords_batch_checksum_unique` UNIQUE(`testBatchKey`,`checksum`);--> statement-breakpoint
ALTER TABLE `evidenceRecords` ADD CONSTRAINT `evidenceRecords_lineage_version_unique` UNIQUE(`testBatchKey`,`evidenceLineageKey`,`sourceVersion`);--> statement-breakpoint
ALTER TABLE `evidenceRecords` ADD CONSTRAINT `evidenceRecords_reviewerId_users_id_fk` FOREIGN KEY (`reviewerId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;