ALTER TABLE `founding100Leads` ADD `customerId` int;--> statement-breakpoint
ALTER TABLE `founding100Leads` ADD `decisionBy` int;--> statement-breakpoint
ALTER TABLE `founding100Leads` ADD `decidedAt` timestamp;--> statement-breakpoint
ALTER TABLE `founding100Leads` ADD `rejectionReason` text;--> statement-breakpoint
ALTER TABLE `founding100Leads` ADD `invitationLastSentAt` timestamp;--> statement-breakpoint
ALTER TABLE `founding100Leads` ADD `invitationError` text;--> statement-breakpoint
ALTER TABLE `founding100Leads` ADD CONSTRAINT `founding100Leads_customerId_customers_id_fk` FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `founding100Leads` ADD CONSTRAINT `founding100Leads_decisionBy_users_id_fk` FOREIGN KEY (`decisionBy`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;