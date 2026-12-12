CREATE TABLE `serviceRequests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`propertyId` int NOT NULL,
	`maintenanceIssueId` int NOT NULL,
	`requestedBy` int NOT NULL,
	`contactPreference` enum('email','phone','none') NOT NULL DEFAULT 'email',
	`note` varchar(500),
	`status` enum('aangevraagd','in_behandeling','afgerond','geannuleerd') NOT NULL DEFAULT 'aangevraagd',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `serviceRequests_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `serviceRequests` ADD CONSTRAINT `serviceRequests_propertyId_properties_id_fk` FOREIGN KEY (`propertyId`) REFERENCES `properties`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `serviceRequests` ADD CONSTRAINT `serviceRequests_maintenanceIssueId_maintenanceIssues_id_fk` FOREIGN KEY (`maintenanceIssueId`) REFERENCES `maintenanceIssues`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `serviceRequests` ADD CONSTRAINT `serviceRequests_requestedBy_users_id_fk` FOREIGN KEY (`requestedBy`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;