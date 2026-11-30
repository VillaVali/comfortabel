CREATE TABLE `digitalCheckouts` (
	`propertyId` int NOT NULL,
	`userId` int NOT NULL,
	`reference` varchar(48) NOT NULL,
	`administrationId` varchar(32) NOT NULL,
	`productId` varchar(32) NOT NULL,
	`workflowId` varchar(32) NOT NULL,
	`templateId` varchar(32) NOT NULL,
	`contactId` varchar(32),
	`checkoutUrl` text,
	`checkoutStartedAt` timestamp,
	`subscriptionId` varchar(32),
	`activatedAt` timestamp,
	CONSTRAINT `digitalCheckouts_propertyId` PRIMARY KEY(`propertyId`),
	CONSTRAINT `digitalCheckouts_reference_unique` UNIQUE(`reference`),
	CONSTRAINT `digitalCheckouts_contactId_unique` UNIQUE(`contactId`),
	CONSTRAINT `digitalCheckouts_subscriptionId_unique` UNIQUE(`subscriptionId`)
);
