ALTER TABLE `zeroMeasurementRequests` MODIFY COLUMN `status` enum('aangevraagd','capaciteit_in_review','capaciteit_goedgekeurd','capaciteit_afgewezen','beschikbaar_bevestigd','betaalverzoek_verzonden','betaald','ingepland','uitgevoerd','geannuleerd') NOT NULL DEFAULT 'aangevraagd';--> statement-breakpoint
ALTER TABLE `zeroMeasurementRequests` ADD `capacityDecision` enum('pending','approved','rejected') DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE `zeroMeasurementRequests` ADD `capacityReviewedAt` timestamp;--> statement-breakpoint
ALTER TABLE `zeroMeasurementRequests` ADD `capacityReviewedBy` int;--> statement-breakpoint
ALTER TABLE `zeroMeasurementRequests` ADD `availabilityConfirmedAt` timestamp;--> statement-breakpoint
ALTER TABLE `zeroMeasurementRequests` ADD `availabilityConfirmedBy` int;--> statement-breakpoint
ALTER TABLE `zeroMeasurementRequests` ADD `orderId` varchar(128);--> statement-breakpoint
ALTER TABLE `zeroMeasurementRequests` ADD `paymentStatus` enum('not_requested','requested','paid','failed','refunded') DEFAULT 'not_requested' NOT NULL;--> statement-breakpoint
ALTER TABLE `zeroMeasurementRequests` ADD `paymentRequestedAt` timestamp;--> statement-breakpoint
ALTER TABLE `zeroMeasurementRequests` ADD `paymentConfirmedAt` timestamp;--> statement-breakpoint
ALTER TABLE `zeroMeasurementRequests` ADD CONSTRAINT `zeroMeasurementRequests_orderId_unique` UNIQUE(`orderId`);--> statement-breakpoint
ALTER TABLE `zeroMeasurementRequests` ADD CONSTRAINT `zeroMeasurementRequests_capacityReviewedBy_users_id_fk` FOREIGN KEY (`capacityReviewedBy`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `zeroMeasurementRequests` ADD CONSTRAINT `zeroMeasurementRequests_availabilityConfirmedBy_users_id_fk` FOREIGN KEY (`availabilityConfirmedBy`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;