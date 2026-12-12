-- Quick Activate v1: additive, anonymous/consent-gated acquisition counts only.
-- Apply via the parent's guarded migration process; no live execution here.
-- Operational retention MUST delete rows older than 90 days. This DDL does not
-- install a scheduled job. A bounded janitor may delete, in batches, by createdAt.
CREATE TABLE IF NOT EXISTS `acquisitionEvents` (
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
) ENGINE=InnoDB;
