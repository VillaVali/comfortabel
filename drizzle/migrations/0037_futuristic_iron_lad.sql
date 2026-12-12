CREATE TABLE `creditAccounts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`subscriptionType` enum('free','digital','basis','plus','premium') NOT NULL DEFAULT 'free',
	`availableCredits` int NOT NULL DEFAULT 0,
	`reservedCredits` int NOT NULL DEFAULT 0,
	`lastGrantedPeriod` varchar(7),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `creditAccounts_id` PRIMARY KEY(`id`),
	CONSTRAINT `creditAccounts_userId_unique` UNIQUE(`userId`)
);
--> statement-breakpoint
CREATE TABLE `creditReservations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`accountId` int NOT NULL,
	`userId` int NOT NULL,
	`actionType` varchar(64) NOT NULL,
	`amount` int NOT NULL,
	`idempotencyKey` varchar(128) NOT NULL,
	`status` enum('reserved','committed','released') NOT NULL DEFAULT 'reserved',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`resolvedAt` timestamp,
	CONSTRAINT `creditReservations_id` PRIMARY KEY(`id`),
	CONSTRAINT `creditReservations_idempotencyKey_unique` UNIQUE(`idempotencyKey`)
);
--> statement-breakpoint
CREATE TABLE `creditTransactions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`accountId` int NOT NULL,
	`userId` int NOT NULL,
	`type` enum('grant','reserve','commit','release','adjustment') NOT NULL,
	`amount` int NOT NULL,
	`actionType` varchar(64),
	`reservationId` int,
	`referenceKey` varchar(128),
	`note` varchar(255),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `creditTransactions_id` PRIMARY KEY(`id`),
	CONSTRAINT `creditTransactions_referenceKey_unique` UNIQUE(`referenceKey`)
);
--> statement-breakpoint
ALTER TABLE `creditAccounts` ADD CONSTRAINT `creditAccounts_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `creditReservations` ADD CONSTRAINT `creditReservations_accountId_creditAccounts_id_fk` FOREIGN KEY (`accountId`) REFERENCES `creditAccounts`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `creditReservations` ADD CONSTRAINT `creditReservations_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `creditTransactions` ADD CONSTRAINT `creditTransactions_accountId_creditAccounts_id_fk` FOREIGN KEY (`accountId`) REFERENCES `creditAccounts`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `creditTransactions` ADD CONSTRAINT `creditTransactions_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `creditTransactions` ADD CONSTRAINT `creditTransactions_reservationId_creditReservations_id_fk` FOREIGN KEY (`reservationId`) REFERENCES `creditReservations`(`id`) ON DELETE no action ON UPDATE no action;