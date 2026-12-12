-- Execution003: additive app-DB projections only. External journal is NOT here.
-- Apply only after parent isolated-DDL guard; no production execution/backfill.
CREATE TABLE IF NOT EXISTS `privacyRestoreEpochs` (
  `id` varchar(36) NOT NULL,
  `status` enum('quarantined','replaying','blocked','verified','opened') NOT NULL DEFAULT 'quarantined',
  `journalSequence` int NOT NULL,
  `journalHead` varchar(64) NOT NULL,
  `policy` varchar(64) NOT NULL,
  `lastCode` varchar(64) NULL,
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`), KEY `privacyRestoreEpochs_status_idx` (`status`)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `privacyRestoreJobs` (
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
) ENGINE=InnoDB;
