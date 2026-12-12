ALTER TABLE `partnerSourceDocuments` MODIFY COLUMN `documentType` enum('offer','invoice','acceptance','completion_report','inspection_report','other') NOT NULL;
