CREATE TABLE `privacyRequestEvents` (
	`id` int AUTO_INCREMENT NOT NULL,
	`privacyRequestId` int NOT NULL,
	`actorUserId` int,
	`eventCode` varchar(120) NOT NULL,
	`redactedMetadata` varchar(1000) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `privacyRequestEvents_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `privacyRequests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`requesterUserId` int NOT NULL,
	`kind` enum('access','rectification','restriction','portability','account_stop','erasure') NOT NULL,
	`status` enum('submitted','identity_verified','in_review','blocked_storage','completed','rejected','cancelled') NOT NULL DEFAULT 'submitted',
	`requestNote` varchar(500),
	`resolutionCode` varchar(120),
	`handledByUserId` int,
	`verifiedAt` timestamp,
	`completedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `privacyRequests_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `propertyMembers` ADD CONSTRAINT `propertyMembers_property_user_unique` UNIQUE(`propertyId`,`userId`);--> statement-breakpoint
ALTER TABLE `privacyRequestEvents` ADD CONSTRAINT `privacyRequestEvents_privacyRequestId_privacyRequests_id_fk` FOREIGN KEY (`privacyRequestId`) REFERENCES `privacyRequests`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `privacyRequestEvents` ADD CONSTRAINT `privacyRequestEvents_actorUserId_users_id_fk` FOREIGN KEY (`actorUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `privacyRequests` ADD CONSTRAINT `privacyRequests_requesterUserId_users_id_fk` FOREIGN KEY (`requesterUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `privacyRequests` ADD CONSTRAINT `privacyRequests_handledByUserId_users_id_fk` FOREIGN KEY (`handledByUserId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `privacyRequestEvents_request_created_idx` ON `privacyRequestEvents` (`privacyRequestId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `privacyRequests_requester_status_idx` ON `privacyRequests` (`requesterUserId`,`status`,`createdAt`);