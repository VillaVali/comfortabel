CREATE TABLE `paymentTransactions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`subscriptionId` int NOT NULL,
	`customerId` int NOT NULL,
	`provider` varchar(32) NOT NULL,
	`providerPaymentId` varchar(128),
	`mandateId` varchar(128),
	`transactionType` enum('initial','renewal','refund','chargeback') NOT NULL,
	`status` enum('pending','paid','failed','charged_back','refunded') NOT NULL,
	`currency` varchar(3) NOT NULL DEFAULT 'EUR',
	`amountMinor` int NOT NULL,
	`idempotencyKey` varchar(160) NOT NULL,
	`failureCode` varchar(128),
	`occurredAt` timestamp NOT NULL DEFAULT (now()),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `paymentTransactions_id` PRIMARY KEY(`id`),
	CONSTRAINT `paymentTransactions_idempotencyKey_unique` UNIQUE(`idempotencyKey`),
	CONSTRAINT `paymentTransactions_provider_payment_uq` UNIQUE(`provider`,`providerPaymentId`)
);
--> statement-breakpoint
CREATE TABLE `paymentWebhookEvents` (
	`id` int AUTO_INCREMENT NOT NULL,
	`provider` varchar(32) NOT NULL,
	`providerEventId` varchar(160) NOT NULL,
	`idempotencyKey` varchar(160) NOT NULL,
	`eventType` varchar(80) NOT NULL,
	`resourceId` varchar(160) NOT NULL,
	`status` enum('received','processed','ignored','failed') NOT NULL DEFAULT 'received',
	`payloadHash` varchar(64) NOT NULL,
	`errorMessage` varchar(255),
	`receivedAt` timestamp NOT NULL DEFAULT (now()),
	`processedAt` timestamp,
	CONSTRAINT `paymentWebhookEvents_id` PRIMARY KEY(`id`),
	CONSTRAINT `paymentWebhookEvents_provider_event_uq` UNIQUE(`provider`,`providerEventId`),
	CONSTRAINT `paymentWebhookEvents_idempotency_uq` UNIQUE(`provider`,`idempotencyKey`)
);
--> statement-breakpoint
CREATE TABLE `subscriptionAuditEvents` (
	`id` int AUTO_INCREMENT NOT NULL,
	`subscriptionId` int,
	`customerId` int NOT NULL,
	`action` varchar(80) NOT NULL,
	`fromStatus` varchar(32),
	`toStatus` varchar(32),
	`reason` varchar(255),
	`correlationKey` varchar(160) NOT NULL,
	`metadata` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `subscriptionAuditEvents_id` PRIMARY KEY(`id`),
	CONSTRAINT `subscriptionAuditEvents_correlationKey_unique` UNIQUE(`correlationKey`)
);
--> statement-breakpoint
CREATE TABLE `subscriptions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`customerId` int NOT NULL,
	`propertyId` int,
	`planCode` enum('free','digital','basis','plus','premium') NOT NULL,
	`status` enum('pending','active','past_due','cancelled','expired') NOT NULL DEFAULT 'pending',
	`currency` varchar(3) NOT NULL DEFAULT 'EUR',
	`amountMinor` int NOT NULL,
	`vatRateBps` int NOT NULL,
	`vatAmountMinor` int NOT NULL,
	`provider` varchar(32) NOT NULL DEFAULT 'mock',
	`providerCustomerId` varchar(128),
	`providerSubscriptionId` varchar(128),
	`currentPeriodStart` timestamp,
	`currentPeriodEnd` timestamp,
	`renewalAt` timestamp,
	`cancelAt` timestamp,
	`cancelledAt` timestamp,
	`cancellationReason` varchar(255),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `subscriptions_id` PRIMARY KEY(`id`),
	CONSTRAINT `subscriptions_provider_subscription_uq` UNIQUE(`provider`,`providerSubscriptionId`)
);
--> statement-breakpoint
ALTER TABLE `paymentTransactions` ADD CONSTRAINT `paymentTransactions_subscriptionId_subscriptions_id_fk` FOREIGN KEY (`subscriptionId`) REFERENCES `subscriptions`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `paymentTransactions` ADD CONSTRAINT `paymentTransactions_customerId_customers_id_fk` FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `subscriptionAuditEvents` ADD CONSTRAINT `subscriptionAuditEvents_subscriptionId_subscriptions_id_fk` FOREIGN KEY (`subscriptionId`) REFERENCES `subscriptions`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `subscriptionAuditEvents` ADD CONSTRAINT `subscriptionAuditEvents_customerId_customers_id_fk` FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `subscriptions` ADD CONSTRAINT `subscriptions_customerId_customers_id_fk` FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `subscriptions` ADD CONSTRAINT `subscriptions_propertyId_properties_id_fk` FOREIGN KEY (`propertyId`) REFERENCES `properties`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `paymentTransactions_subscription_idx` ON `paymentTransactions` (`subscriptionId`);--> statement-breakpoint
CREATE INDEX `subscriptionAuditEvents_customer_idx` ON `subscriptionAuditEvents` (`customerId`);--> statement-breakpoint
CREATE INDEX `subscriptionAuditEvents_subscription_idx` ON `subscriptionAuditEvents` (`subscriptionId`);--> statement-breakpoint
CREATE INDEX `subscriptions_customer_idx` ON `subscriptions` (`customerId`);--> statement-breakpoint
CREATE INDEX `subscriptions_property_idx` ON `subscriptions` (`propertyId`);