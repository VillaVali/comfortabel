ALTER TABLE `revocationRequests` ADD `emailStatus` enum('not_sent','pending','sent','failed','mocked') DEFAULT 'not_sent' NOT NULL;--> statement-breakpoint
ALTER TABLE `revocationRequests` ADD `emailSentAt` timestamp;--> statement-breakpoint
ALTER TABLE `revocationRequests` ADD `emailError` varchar(500);