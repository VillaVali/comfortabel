-- Controlled additive reconciliation. NO historical migration replay.
-- MySQL DDL is nontransactional; use guarded runner, not this file directly.

CREATE TABLE `billingBindings` (
  `id` int NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `requestId` varchar(160) NOT NULL,
  `userId` int NOT NULL,
  `customerId` int NOT NULL,
  `propertyId` int NOT NULL,
  `subscriptionId` int NOT NULL,
  `administrationId` varchar(30) NOT NULL,
  `contactId` varchar(30) NOT NULL,
  `productId` varchar(30) NOT NULL,
  `templateId` varchar(30) NOT NULL,
  `workflowId` varchar(30) NOT NULL,
  `baselineSubscriptionIds` json NOT NULL,
  `preparedAt` timestamp(3) NOT NULL,
  `providerSubscriptionId` varchar(30),
  `recurringId` varchar(30),
  `contractStart` varchar(10),
  `cancellationPaidEnd` timestamp(3) NULL,
  `providerStopped` boolean NOT NULL DEFAULT 0,
  `leaseToken` varchar(36),
  `leaseExpiresAt` timestamp(3) NULL,
  `nextPollAt` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `pollAttempt` int NOT NULL DEFAULT 0,
  UNIQUE KEY `billing_binding_request_uq` (`requestId`),
  UNIQUE KEY `billing_binding_contact_product_uq` (`administrationId`, `contactId`, `productId`),
  UNIQUE KEY `billing_binding_subscription_uq` (`subscriptionId`),
  UNIQUE KEY `billing_binding_provider_subscription_uq` (`administrationId`, `providerSubscriptionId`),
  KEY `billing_binding_poll_idx` (`nextPollAt`),
  CONSTRAINT `billingBindings_userId_fk` FOREIGN KEY (`userId`) REFERENCES `users` (`id`),
  CONSTRAINT `billingBindings_customerId_fk` FOREIGN KEY (`customerId`) REFERENCES `customers` (`id`),
  CONSTRAINT `billingBindings_propertyId_fk` FOREIGN KEY (`propertyId`) REFERENCES `properties` (`id`),
  CONSTRAINT `billingBindings_subscriptionId_fk` FOREIGN KEY (`subscriptionId`) REFERENCES `subscriptions` (`id`)
,
  KEY `billingBindings_userId_fk` (`userId`)
,
  KEY `billingBindings_customerId_fk` (`customerId`)
,
  KEY `billingBindings_propertyId_fk` (`propertyId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `billingEntitlements` (
  `id` int NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `bindingId` int NOT NULL,
  `invoiceId` varchar(30) NOT NULL,
  `propertyId` int NOT NULL,
  `startsAt` timestamp(3) NOT NULL,
  `endsAt` timestamp(3) NOT NULL,
  `active` boolean NOT NULL DEFAULT 0,
  UNIQUE KEY `billing_entitlement_invoice_uq` (`bindingId`, `invoiceId`),
  KEY `billing_entitlement_property_idx` (`propertyId`, `active`),
  CONSTRAINT `billingEntitlements_bindingId_fk` FOREIGN KEY (`bindingId`) REFERENCES `billingBindings` (`id`),
  CONSTRAINT `billingEntitlements_propertyId_fk` FOREIGN KEY (`propertyId`) REFERENCES `properties` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `billingEvents` (
  `id` int NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `eventKey` varchar(64) NOT NULL,
  `bindingId` int NOT NULL,
  `invoiceId` varchar(30) NOT NULL,
  `action` varchar(80) NOT NULL,
  `providerSubscriptionId` varchar(30),
  `payloadHash` varchar(64) NOT NULL,
  `status` enum('pending','processing','retry','done','review') NOT NULL DEFAULT 'pending',
  `attempt` int NOT NULL DEFAULT 0,
  `leaseToken` varchar(36),
  `leaseExpiresAt` timestamp(3) NULL,
  `nextAttemptAt` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `lastError` varchar(80),
  `createdAt` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY `billing_event_key_uq` (`eventKey`),
  KEY `billing_event_due_idx` (`status`, `nextAttemptAt`),
  CONSTRAINT `billingEvents_bindingId_fk` FOREIGN KEY (`bindingId`) REFERENCES `billingBindings` (`id`)
,
  KEY `billingEvents_bindingId_fk` (`bindingId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `billingInvoices` (
  `id` int NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `bindingId` int NOT NULL,
  `administrationId` varchar(30) NOT NULL,
  `invoiceId` varchar(30) NOT NULL,
  `paymentId` varchar(30),
  `periodStart` timestamp(3) NOT NULL,
  `periodEnd` timestamp(3) NOT NULL,
  `state` enum('unpaid','paid','reversed') NOT NULL,
  `everPaid` boolean NOT NULL DEFAULT 0,
  `recoveryPaymentId` varchar(30),
  `recoveryApprovedBy` int,
  `sepaMandate` boolean NOT NULL DEFAULT 0,
  `mandateType` varchar(40),
  `mandateCreatedAt` varchar(40),
  `checkedAt` timestamp(3) NOT NULL,
  UNIQUE KEY `billing_invoice_provider_uq` (`administrationId`, `invoiceId`),
  UNIQUE KEY `billing_invoice_payment_uq` (`administrationId`, `paymentId`),
  UNIQUE KEY `billing_invoice_period_uq` (`bindingId`, `periodStart`),
  KEY `billing_invoice_binding_idx` (`bindingId`),
  CONSTRAINT `billingInvoices_bindingId_fk` FOREIGN KEY (`bindingId`) REFERENCES `billingBindings` (`id`),
  CONSTRAINT `billingInvoices_recoveryApprovedBy_fk` FOREIGN KEY (`recoveryApprovedBy`) REFERENCES `users` (`id`)
,
  KEY `billingInvoices_recoveryApprovedBy_fk` (`recoveryApprovedBy`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `privacyRestoreEpochs` (
  `id` varchar(36) NOT NULL,
  `status` enum('quarantined','replaying','blocked','verified','opened') NOT NULL DEFAULT 'quarantined',
  `journalSequence` int NOT NULL,
  `journalHead` varchar(64) NOT NULL,
  `policy` varchar(64) NOT NULL,
  `lastCode` varchar(64) NULL,
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`), KEY `privacyRestoreEpochs_status_idx` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `privacyRestoreJobs` (
  `id` int NOT NULL AUTO_INCREMENT,
  `jobKey` varchar(128) NOT NULL,
  `subjectKey` varchar(64) NOT NULL,
  `intentSequence` int NOT NULL,
  `epochId` varchar(36) NULL,
  `status` enum('pending','retry','blocked_storage','completed') NOT NULL DEFAULT 'pending',
  `attemptCount` int NOT NULL DEFAULT 0,
  `nextAttemptAt` timestamp NULL,
  `lastCode` varchar(64) NULL,
  `receiptHash` varchar(64) NULL,
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`), UNIQUE KEY `privacyRestoreJobs_key_uq` (`jobKey`),
  KEY `privacyRestoreJobs_due_idx` (`status`,`nextAttemptAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `acquisitionEvents` (
  `id` int NOT NULL AUTO_INCREMENT,
  `eventId` varchar(36) NOT NULL,
  `funnelId` varchar(36) NOT NULL,
  `event` enum('landing_page_view','activation_started','address_found','registration_submitted','verification_email_sent','activation_confirmed','passport_started','passport_completed','subscription_started') NOT NULL,
  `pageSlug` varchar(64) NOT NULL,
  `campaignId` varchar(32) NOT NULL,
  `utmSource` varchar(32) NULL,
  `utmMedium` varchar(32) NULL,
  `utmContent` varchar(32) NULL,
  `staffId` int NULL,
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `acquisitionEvents_eventId_uq` (`eventId`),
  UNIQUE KEY `acquisitionEvents_funnel_event_uq` (`funnelId`,`event`),
  KEY `acquisitionEvents_campaign_event_created_idx` (`campaignId`,`event`,`createdAt`),
  KEY `acquisitionEvents_created_idx` (`createdAt`),
  KEY `acquisitionEvents_staff_created_idx` (`staffId`,`createdAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `quickActivateRequests` (
  `id` int NOT NULL AUTO_INCREMENT,
  `requestKey` varchar(128) NULL,
  `payloadHash` varchar(64) NULL,
  `tokenHash` varchar(64) NULL,
  `email` varchar(320) NULL,
  `firstName` varchar(100) NULL,
  `lastName` varchar(100) NULL,
  `addressJson` text NULL,
  `normalizedAddressKey` varchar(64) NULL,
  `privacyVersion` varchar(80) NOT NULL,
  `termsVersion` varchar(80) NOT NULL,
  `termsAcceptedAt` timestamp NOT NULL,
  `followupConsent` boolean NOT NULL DEFAULT false,
  `analyticsConsent` boolean NOT NULL DEFAULT false,
  `campaignId` varchar(128) NULL,
  `funnelId` varchar(128) NULL,
  `pageSlug` varchar(128) NOT NULL DEFAULT 'free-passport',
  `mode` enum('self_service','assisted') NOT NULL,
  `initiatedByUserId` int NULL,
  `residentConsentAt` timestamp NULL,
  `status` enum('requested','confirmed','claim_pending') NOT NULL DEFAULT 'requested',
  `deliveryStatus` enum('pending','sent','failed') NOT NULL DEFAULT 'pending',
  `sentAt` timestamp NULL,
  `expiresAt` timestamp NOT NULL,
  `confirmedAt` timestamp NULL,
  `userId` int NULL,
  `propertyId` int NULL,
  `createdNewUser` boolean NOT NULL DEFAULT false,
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `quickActivateRequests_requestKey_uq` (`requestKey`),
  UNIQUE KEY `quickActivateRequests_tokenHash_uq` (`tokenHash`),
  KEY `quickActivateRequests_email_idx` (`email`),
  KEY `quickActivateRequests_expiry_idx` (`status`,`expiresAt`),
  KEY `quickActivateRequests_actor_idx` (`initiatedByUserId`),
  CONSTRAINT `quickActivateRequests_actor_fk` FOREIGN KEY (`initiatedByUserId`) REFERENCES `users` (`id`),
  CONSTRAINT `quickActivateRequests_user_fk` FOREIGN KEY (`userId`) REFERENCES `users` (`id`),
  CONSTRAINT `quickActivateRequests_property_fk` FOREIGN KEY (`propertyId`) REFERENCES `properties` (`id`)
,
  `pilotLedger` boolean NOT NULL DEFAULT false,
  `pilotWindowId` varchar(64) NULL,
  `pilotParticipantHash` varchar(64) NULL,
  `pilotInviteHash` varchar(64) NULL,
  `pilotCapabilityHash` varchar(64) NULL,
  `pilotRedeemedAt` timestamp NULL,
  `pilotActivationCount` int NOT NULL DEFAULT 0,
  `pilotResetCount` int NOT NULL DEFAULT 0,
  `pilotRequestKey` varchar(128) NULL
,
  KEY `quickActivateRequests_user_fk` (`userId`)
,
  KEY `quickActivateRequests_property_fk` (`propertyId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `inspectionImportRuns` (
	`id` int AUTO_INCREMENT NOT NULL,
	`propertyId` int NOT NULL,
	`inspectionId` int NOT NULL,
	`importId` varchar(100) NOT NULL,
	`payloadHash` varchar(64) NOT NULL,
	`sourceLabel` varchar(200) NOT NULL,
	`sourceVersion` varchar(80) NOT NULL,
	`inspectorName` varchar(200) NOT NULL,
	`permissionReference` varchar(200) NOT NULL,
	`context` text,
	`synthetic` boolean NOT NULL DEFAULT true,
	`status` enum('concept','published') NOT NULL DEFAULT 'concept',
	`latestRevision` int NOT NULL DEFAULT 0,
	`createdBy` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `inspectionImportRuns_id` PRIMARY KEY(`id`),
	CONSTRAINT `inspectionImport_idempotency` UNIQUE(`propertyId`,`importId`)
,
  CONSTRAINT `inspectionImportRuns_propertyId_properties_id_fk` FOREIGN KEY (`propertyId`) REFERENCES `properties`(`id`) ON DELETE no action ON UPDATE no action
,
  CONSTRAINT `inspectionImportRuns_inspectionId_inspections_id_fk` FOREIGN KEY (`inspectionId`) REFERENCES `inspections`(`id`) ON DELETE no action ON UPDATE no action
,
  CONSTRAINT `inspectionImportRuns_createdBy_users_id_fk` FOREIGN KEY (`createdBy`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action
,
  KEY `inspectionImport_property` (`propertyId`,`createdAt`)
,
  KEY `inspectionImportRuns_inspectionId_inspections_id_fk` (`inspectionId`)
,
  KEY `inspectionImportRuns_createdBy_users_id_fk` (`createdBy`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `inspectionFindingDetails` (
	`id` int AUTO_INCREMENT NOT NULL,
	`runId` int NOT NULL,
	`itemId` int NOT NULL,
	`issueId` int NOT NULL,
	`code` varchar(30) NOT NULL,
	`parentCode` varchar(30),
	`suspectedCause` text NOT NULL,
	`risk` text NOT NULL,
	`advice` text NOT NULL,
	`responsibility` enum('eigenaar','vve','specialist','te_verifieren') NOT NULL DEFAULT 'te_verifieren',
	`budgetMin` float,
	`budgetMax` float,
	`priceStatus` enum('indicatief','te_verifieren'),
	`inclVat` boolean,
	`safetyCritical` boolean NOT NULL DEFAULT false,
	`sourceStatus` enum('inspectiewaarneming','volgens_aanvullend_advies','te_verifieren') NOT NULL,
	`internalNote` text,
	`reviewStatus` enum('te_verifieren','goedgekeurd','meer_bewijs','afgewezen') NOT NULL DEFAULT 'te_verifieren',
	`reviewedBy` int,
	`reviewedAt` timestamp NULL,
	`releaseReference` varchar(255),
	`updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `inspectionFindingDetails_id` PRIMARY KEY(`id`),
	CONSTRAINT `inspectionFinding_code` UNIQUE(`runId`,`code`),
	CONSTRAINT `inspectionFinding_item` UNIQUE(`itemId`)
,
  CONSTRAINT `inspectionFindingDetails_runId_inspectionImportRuns_id_fk` FOREIGN KEY (`runId`) REFERENCES `inspectionImportRuns`(`id`) ON DELETE no action ON UPDATE no action
,
  CONSTRAINT `inspectionFindingDetails_itemId_inspectionItems_id_fk` FOREIGN KEY (`itemId`) REFERENCES `inspectionItems`(`id`) ON DELETE no action ON UPDATE no action
,
  CONSTRAINT `inspectionFindingDetails_issueId_maintenanceIssues_id_fk` FOREIGN KEY (`issueId`) REFERENCES `maintenanceIssues`(`id`) ON DELETE no action ON UPDATE no action
,
  CONSTRAINT `inspectionFindingDetails_reviewedBy_users_id_fk` FOREIGN KEY (`reviewedBy`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action
,
  KEY `inspectionFindingDetails_issueId_maintenanceIssues_id_fk` (`issueId`)
,
  KEY `inspectionFindingDetails_reviewedBy_users_id_fk` (`reviewedBy`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `inspectionEvidenceLinks` (
	`id` int AUTO_INCREMENT NOT NULL,
	`findingId` int NOT NULL,
	`sourceId` varchar(160) NOT NULL,
	`originalName` varchar(255) NOT NULL,
	`mediaType` enum('photo','video','document') NOT NULL,
	`checksum` varchar(64),
	`capturedAt` timestamp NULL,
	`timecodeSeconds` float,
	`note` text,
	`verification` enum('te_verifieren','gecontroleerd','afgewezen') NOT NULL DEFAULT 'te_verifieren',
	`visibility` enum('owner','internal') NOT NULL DEFAULT 'owner',
	`privateLocalKey` varchar(80),
	`createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `inspectionEvidenceLinks_id` PRIMARY KEY(`id`)
,
  CONSTRAINT `inspectionEvidenceLinks_findingId_inspectionFindingDetails_id_fk` FOREIGN KEY (`findingId`) REFERENCES `inspectionFindingDetails`(`id`) ON DELETE no action ON UPDATE no action
,
  KEY `inspectionEvidence_finding` (`findingId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `inspectionReportVersions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`runId` int NOT NULL,
	`revision` int NOT NULL,
	`snapshotJson` text NOT NULL,
	`snapshotHash` varchar(64) NOT NULL,
	`approvedBy` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `inspectionReportVersions_id` PRIMARY KEY(`id`),
	CONSTRAINT `inspectionReport_revision` UNIQUE(`runId`,`revision`)
,
  CONSTRAINT `inspectionReportVersions_runId_inspectionImportRuns_id_fk` FOREIGN KEY (`runId`) REFERENCES `inspectionImportRuns`(`id`) ON DELETE no action ON UPDATE no action
,
  CONSTRAINT `inspectionReportVersions_approvedBy_users_id_fk` FOREIGN KEY (`approvedBy`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action
,
  KEY `inspectionReportVersions_approvedBy_users_id_fk` (`approvedBy`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `inspectionMonitoringRounds` (
	`id` int AUTO_INCREMENT NOT NULL,
	`runId` int NOT NULL,
	`roundNumber` int NOT NULL,
	`dueDate` timestamp NOT NULL,
	`status` enum('voorstel','uitgevoerd') NOT NULL DEFAULT 'voorstel',
	CONSTRAINT `inspectionMonitoringRounds_id` PRIMARY KEY(`id`),
	CONSTRAINT `inspectionRound_number` UNIQUE(`runId`,`roundNumber`)
,
  CONSTRAINT `inspectionMonitoringRounds_runId_inspectionImportRuns_id_fk` FOREIGN KEY (`runId`) REFERENCES `inspectionImportRuns`(`id`) ON DELETE no action ON UPDATE no action
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `inspectionMonitoringResults` (
	`id` int AUTO_INCREMENT NOT NULL,
	`roundId` int NOT NULL,
	`findingId` int NOT NULL,
	`result` enum('ongewijzigd','verbeterd','verslechterd','niet_gecontroleerd') NOT NULL,
	`note` text,
	`evidenceReference` varchar(255) NOT NULL,
	`recordedBy` int NOT NULL,
	`recordedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `inspectionMonitoringResults_id` PRIMARY KEY(`id`),
	CONSTRAINT `inspectionRound_finding` UNIQUE(`roundId`,`findingId`)
,
  CONSTRAINT `inspectionMonitoringResults_recordedBy_users_id_fk` FOREIGN KEY (`recordedBy`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action
,
  CONSTRAINT `inspectionResult_round_fk` FOREIGN KEY (`roundId`) REFERENCES `inspectionMonitoringRounds`(`id`) ON DELETE no action ON UPDATE no action
,
  CONSTRAINT `inspectionResult_finding_fk` FOREIGN KEY (`findingId`) REFERENCES `inspectionFindingDetails`(`id`) ON DELETE no action ON UPDATE no action
,
  KEY `inspectionMonitoringResults_recordedBy_users_id_fk` (`recordedBy`)
,
  KEY `inspectionResult_finding_fk` (`findingId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
