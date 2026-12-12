CREATE TABLE `adminFeatureStates` (
	`id` int AUTO_INCREMENT NOT NULL,
	`featureKey` varchar(64) NOT NULL,
	`enabled` boolean NOT NULL DEFAULT false,
	`updatedBy` int,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `adminFeatureStates_id` PRIMARY KEY(`id`),
	CONSTRAINT `adminFeatureStates_featureKey_unique` UNIQUE(`featureKey`)
);
--> statement-breakpoint
CREATE TABLE `adminUserFeatureOverrides` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`featureKey` varchar(64) NOT NULL,
	`enabled` boolean NOT NULL,
	`expiresAt` timestamp,
	`updatedBy` int,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `adminUserFeatureOverrides_id` PRIMARY KEY(`id`),
	CONSTRAINT `adminUserFeatureOverrides_user_feature_uq` UNIQUE(`userId`,`featureKey`)
);
--> statement-breakpoint
ALTER TABLE `adminFeatureStates` ADD CONSTRAINT `adminFeatureStates_updatedBy_users_id_fk` FOREIGN KEY (`updatedBy`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `adminUserFeatureOverrides` ADD CONSTRAINT `adminUserFeatureOverrides_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `adminUserFeatureOverrides` ADD CONSTRAINT `adminUserFeatureOverrides_updatedBy_users_id_fk` FOREIGN KEY (`updatedBy`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;