ALTER TABLE `partnerAuditEvents` DROP FOREIGN KEY `s6_pae_org_fk`;
--> statement-breakpoint
ALTER TABLE `partnerAuditEvents` DROP FOREIGN KEY `s6_pae_cred_fk`;
--> statement-breakpoint
ALTER TABLE `partnerAuditEvents` DROP FOREIGN KEY `s6_pae_sub_fk`;
--> statement-breakpoint
ALTER TABLE `partnerAuditEvents` ADD CONSTRAINT `s6_pae_org_fk` FOREIGN KEY (`partnerOrganizationId`) REFERENCES `partnerOrganizations`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `partnerAuditEvents` ADD CONSTRAINT `s6_pae_cred_fk` FOREIGN KEY (`credentialId`) REFERENCES `partnerApiCredentials`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `partnerAuditEvents` ADD CONSTRAINT `s6_pae_sub_fk` FOREIGN KEY (`submissionId`) REFERENCES `partnerSubmissions`(`id`) ON DELETE set null ON UPDATE no action;
