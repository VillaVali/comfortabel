CREATE TABLE `revocationRequests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`reference` varchar(40) NOT NULL,
	`name` varchar(200) NOT NULL,
	`email` varchar(320) NOT NULL,
	`contractReference` varchar(100) NOT NULL,
	`reason` text,
	`receivedAt` timestamp NOT NULL,
	`status` enum('received','in_review','completed','rejected') NOT NULL DEFAULT 'received',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `revocationRequests_id` PRIMARY KEY(`id`),
	CONSTRAINT `revocationRequests_reference_unique` UNIQUE(`reference`)
);
