ALTER TABLE `maintenanceIssues` MODIFY COLUMN `status` enum('open','in_behandeling','gepland','uitgevoerd','afgerond') NOT NULL DEFAULT 'open';--> statement-breakpoint
ALTER TABLE `maintenanceIssues` ADD `executedAt` timestamp;--> statement-breakpoint
ALTER TABLE `maintenanceIssues` ADD `completionEvidence` text;