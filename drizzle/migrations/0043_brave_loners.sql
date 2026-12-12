CREATE TABLE `paymentCheckoutRequests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`requestId` varchar(160) NOT NULL,
	`userId` int NOT NULL,
	`customerId` int NOT NULL,
	`propertyId` int NOT NULL,
	`provider` varchar(32) NOT NULL,
	`providerCustomerId` varchar(128) NOT NULL,
	`providerSubscriptionId` varchar(128),
	`status` enum('pending_link','linked','consumed','ambiguous','rejected') NOT NULL DEFAULT 'pending_link',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`linkedAt` timestamp,
	`consumedAt` timestamp,
	CONSTRAINT `paymentCheckoutRequests_id` PRIMARY KEY(`id`),
	CONSTRAINT `paymentCheckoutRequests_requestId_unique` UNIQUE(`requestId`)
);
--> statement-breakpoint
ALTER TABLE `paymentWebhookEvents` MODIFY COLUMN `status` enum('received','pending_link','processed','ignored','failed') NOT NULL DEFAULT 'received';--> statement-breakpoint
ALTER TABLE `paymentWebhookEvents` ADD `payload` text;--> statement-breakpoint
ALTER TABLE `paymentWebhookEvents` ADD `requestId` varchar(160);--> statement-breakpoint
ALTER TABLE `paymentCheckoutRequests` ADD CONSTRAINT `paymentCheckoutRequests_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `paymentCheckoutRequests` ADD CONSTRAINT `paymentCheckoutRequests_customerId_customers_id_fk` FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `paymentCheckoutRequests` ADD CONSTRAINT `paymentCheckoutRequests_propertyId_properties_id_fk` FOREIGN KEY (`propertyId`) REFERENCES `properties`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `paymentCheckoutRequests_contact_idx` ON `paymentCheckoutRequests` (`provider`,`providerCustomerId`);--> statement-breakpoint
CREATE INDEX `paymentCheckoutRequests_scope_idx` ON `paymentCheckoutRequests` (`userId`,`customerId`,`propertyId`);