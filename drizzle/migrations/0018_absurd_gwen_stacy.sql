ALTER TABLE `evidenceRecords` MODIFY COLUMN `createdBy` int;--> statement-breakpoint
ALTER TABLE `passportDrafts` MODIFY COLUMN `createdBy` int;--> statement-breakpoint
ALTER TABLE `sourceImports` MODIFY COLUMN `createdBy` int;--> statement-breakpoint
ALTER TABLE `sourceImports` ADD `actorLabel` varchar(120) NOT NULL;