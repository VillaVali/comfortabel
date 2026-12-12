CREATE TABLE `moneybirdContactLinks` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`administrationId` varchar(30) NOT NULL,
	`externalCustomerId` varchar(80) NOT NULL,
	`providerContactId` varchar(30),
	`identityHash` varchar(64) NOT NULL,
	`status` enum('pending','processing','retry_wait','linked','review_required') NOT NULL DEFAULT 'pending',
	`attemptCount` int NOT NULL DEFAULT 0,
	`createAttemptedAt` timestamp,
	`nextAttemptAt` timestamp,
	`leaseToken` varchar(36),
	`leaseExpiresAt` timestamp,
	`lastErrorCode` varchar(64),
	`linkedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `moneybirdContactLinks_id` PRIMARY KEY(`id`),
	CONSTRAINT `moneybirdContactLinks_userId_unique` UNIQUE(`userId`),
	CONSTRAINT `moneybirdContactLinks_externalCustomerId_unique` UNIQUE(`externalCustomerId`),
	CONSTRAINT `moneybirdContactLinks_admin_contact_uq` UNIQUE(`administrationId`,`providerContactId`)
);
--> statement-breakpoint
ALTER TABLE `moneybirdContactLinks` ADD CONSTRAINT `moneybirdContactLinks_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `moneybirdContactLinks_due_idx` ON `moneybirdContactLinks` (`status`,`nextAttemptAt`);--> statement-breakpoint
CREATE INDEX `moneybirdContactLinks_lease_idx` ON `moneybirdContactLinks` (`status`,`leaseExpiresAt`);