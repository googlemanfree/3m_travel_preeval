CREATE TABLE `admin_accounts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`email` varchar(320) NOT NULL,
	`adminType` enum('evaluation','accompagnement','procedures') NOT NULL,
	`role` enum('admin') NOT NULL DEFAULT 'admin',
	`passwordHash` varchar(255),
	`otpCode` varchar(6),
	`otpExpiresAt` timestamp,
	`otpAttempts` int NOT NULL DEFAULT 0,
	`sessionToken` varchar(256),
	`sessionExpiresAt` timestamp,
	`lastLoginAt` timestamp,
	`lastActivityAt` timestamp,
	`fullName` varchar(255) NOT NULL,
	`phone` varchar(50),
	`status` enum('active','inactive','suspended') NOT NULL DEFAULT 'active',
	`maxActiveCases` int NOT NULL DEFAULT 20,
	`requiresPasswordChange` boolean NOT NULL DEFAULT true,
	`passwordChangedAt` timestamp,
	`resetToken` varchar(256),
	`resetTokenExpiresAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `admin_accounts_id` PRIMARY KEY(`id`),
	CONSTRAINT `admin_accounts_email_unique` UNIQUE(`email`)
);
--> statement-breakpoint
CREATE TABLE `admin_activity_logs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`adminEmail` varchar(320) NOT NULL,
	`action` enum('status_changed','csv_exported','pdf_exported') NOT NULL,
	`evaluationType` varchar(50),
	`evaluationId` varchar(100),
	`oldStatus` varchar(80),
	`newStatus` varchar(80),
	`resultCount` int,
	`details` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `admin_activity_logs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `admin_audit_logs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`adminAccountId` int,
	`adminEmail` varchar(320) NOT NULL,
	`action` varchar(120) NOT NULL,
	`category` varchar(40) NOT NULL,
	`resourceType` varchar(80),
	`resourceId` varchar(120),
	`outcome` enum('success','failure') NOT NULL DEFAULT 'success',
	`details` text,
	`ipAddress` varchar(64),
	`userAgent` varchar(512),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `admin_audit_logs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `admin_notifications` (
	`id` int AUTO_INCREMENT NOT NULL,
	`type` enum('new_evaluation','new_contact_message','new_document','payment_received','simulator_load_failed','evaluation_review_deadline') NOT NULL,
	`title` varchar(255) NOT NULL,
	`message` text NOT NULL,
	`relatedId` varchar(100),
	`targetAdminType` enum('evaluation','accompagnement','procedures'),
	`isRead` boolean NOT NULL DEFAULT false,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `admin_notifications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `admin_saved_views` (
	`id` int AUTO_INCREMENT NOT NULL,
	`adminAccountId` int NOT NULL,
	`name` varchar(80) NOT NULL,
	`stateJson` text NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `admin_saved_views_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `admin_session_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`adminId` int NOT NULL,
	`eventType` varchar(32) NOT NULL,
	`expiresAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `admin_session_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `advisor_alert_thresholds` (
	`id` int AUTO_INCREMENT NOT NULL,
	`advisorEmail` varchar(320) NOT NULL,
	`failureThreshold` int NOT NULL DEFAULT 3,
	`isActive` boolean NOT NULL DEFAULT true,
	`updatedBy` varchar(320),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `advisor_alert_thresholds_id` PRIMARY KEY(`id`),
	CONSTRAINT `advisor_alert_thresholds_advisorEmail_unique` UNIQUE(`advisorEmail`)
);
--> statement-breakpoint
CREATE TABLE `agency_dossier_document_annotations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`documentId` int NOT NULL,
	`dossierId` int NOT NULL,
	`authorEmail` varchar(320) NOT NULL,
	`message` text NOT NULL,
	`areaLabel` varchar(120),
	`x` int,
	`y` int,
	`width` int,
	`height` int,
	`status` enum('open','resolved') NOT NULL DEFAULT 'open',
	`resolvedBy` varchar(320),
	`resolvedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `agency_dossier_document_annotations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `agency_dossier_documents` (
	`id` int AUTO_INCREMENT NOT NULL,
	`dossierId` int NOT NULL,
	`documentType` varchar(100) NOT NULL,
	`documentName` varchar(255) NOT NULL,
	`documentUrl` text NOT NULL,
	`fileSize` int,
	`source` enum('agency_scan','admin_upload','candidate_upload') NOT NULL DEFAULT 'agency_scan',
	`uploadedBy` varchar(320) NOT NULL,
	`verificationStatus` enum('pending','verified','rejected') NOT NULL DEFAULT 'pending',
	`verificationComment` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `agency_dossier_documents_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `agency_dossier_history` (
	`id` int AUTO_INCREMENT NOT NULL,
	`dossierId` int NOT NULL,
	`action` varchar(100) NOT NULL,
	`changedBy` varchar(320) NOT NULL,
	`oldValue` text,
	`newValue` text,
	`details` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `agency_dossier_history_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `agency_dossiers` (
	`id` int AUTO_INCREMENT NOT NULL,
	`fullName` varchar(255) NOT NULL,
	`email` varchar(320) NOT NULL,
	`phone` varchar(50) NOT NULL,
	`dateOfBirth` varchar(20),
	`nationality` varchar(100),
	`destination` varchar(100) NOT NULL,
	`visaType` varchar(100) NOT NULL,
	`status` enum('nouveau','en_cours','documents_requis','recherche_employeur','validation_adem','soumis','approuve','refuse') NOT NULL DEFAULT 'nouveau',
	`createdByAdmin` varchar(320) NOT NULL,
	`assignedToAdmin` varchar(320),
	`adminNotes` text,
	`educationLevel` varchar(100),
	`employmentStatus` varchar(100),
	`monthlyIncome` int,
	`bankBalance` int,
	`cvFileUrl` text,
	`cvFileName` varchar(255),
	`additionalDocuments` text,
	`lastStatusChangeAt` timestamp,
	`lastStatusChangeBy` varchar(320),
	`initialPaymentStatus` enum('unknown','pending','paid') NOT NULL DEFAULT 'unknown',
	`depositDate` timestamp,
	`evaluationValidatedAt` timestamp,
	`evaluationValidatedBy` varchar(320),
	`evaluationValidationNote` text,
	`welcomeEmailSent` boolean NOT NULL DEFAULT false,
	`statusUpdateEmailSent` boolean NOT NULL DEFAULT false,
	`source` enum('manual_admin','online_form') NOT NULL DEFAULT 'manual_admin',
	`deletedAt` timestamp,
	`deletedBy` varchar(320),
	`deletionReason` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `agency_dossiers_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `agency_settings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`settingKey` varchar(100) NOT NULL,
	`settingValue` text NOT NULL,
	`updatedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `agency_settings_id` PRIMARY KEY(`id`),
	CONSTRAINT `agency_settings_settingKey_unique` UNIQUE(`settingKey`)
);
--> statement-breakpoint
CREATE TABLE `ai_evaluations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`candidateId` int NOT NULL,
	`email` varchar(320) NOT NULL,
	`fullName` varchar(255) NOT NULL,
	`quizResponses` text NOT NULL,
	`aiScore` int,
	`aiRecommendations` text,
	`aiReport` text,
	`aiProcessedAt` timestamp,
	`recommendedDestinations` text,
	`status` enum('draft','completed','submitted','approved','rejected') NOT NULL DEFAULT 'draft',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `ai_evaluations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `ai_report_history` (
	`id` int AUTO_INCREMENT NOT NULL,
	`applicationId` int,
	`candidateId` int,
	`candidateName` varchar(255) NOT NULL,
	`candidateEmail` varchar(320) NOT NULL,
	`destination` varchar(100) NOT NULL,
	`reportId` varchar(100) NOT NULL,
	`reportContent` text,
	`sendStatus` enum('pending','sent','failed','bounced') NOT NULL DEFAULT 'pending',
	`sendAttempts` int NOT NULL DEFAULT 0,
	`lastSendError` text,
	`generatedAt` timestamp NOT NULL DEFAULT (now()),
	`sentAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `ai_report_history_id` PRIMARY KEY(`id`),
	CONSTRAINT `ai_report_history_reportId_unique` UNIQUE(`reportId`)
);
--> statement-breakpoint
CREATE TABLE `ambassadors` (
	`id` int AUTO_INCREMENT NOT NULL,
	`fullName` varchar(255) NOT NULL,
	`email` varchar(320) NOT NULL,
	`phone` varchar(50),
	`country` varchar(100),
	`referralCode` varchar(16) NOT NULL,
	`commissionRateBps` int NOT NULL DEFAULT 1500,
	`status` enum('active','suspended') NOT NULL DEFAULT 'active',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `ambassadors_id` PRIMARY KEY(`id`),
	CONSTRAINT `ambassadors_email_unique` UNIQUE(`email`),
	CONSTRAINT `ambassadors_referralCode_unique` UNIQUE(`referralCode`)
);
--> statement-breakpoint
CREATE TABLE `application_status_history` (
	`id` int AUTO_INCREMENT NOT NULL,
	`applicationId` int NOT NULL,
	`previousStatus` varchar(50) NOT NULL,
	`newStatus` varchar(50) NOT NULL,
	`changedBy` varchar(320),
	`reason` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `application_status_history_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `applications` (
	`id` int AUTO_INCREMENT NOT NULL,
	`dossierNumber` varchar(20) NOT NULL,
	`gdsReference` varchar(100),
	`ticketNumber` varchar(100),
	`candidateId` int,
	`referredByCode` varchar(16),
	`fullName` varchar(255) NOT NULL,
	`email` varchar(320) NOT NULL,
	`whatsappNumber` varchar(50) NOT NULL,
	`age` int,
	`nationality` varchar(100),
	`academicLevel` varchar(100),
	`experienceYears` int,
	`languageSkills` varchar(255),
	`jobSector` varchar(100),
	`destination` enum('canada','luxembourg','pologne','europe','golfe','oceanie','caucase','autre') NOT NULL,
	`formulaChosen` enum('integral','echelonne','garanti') NOT NULL DEFAULT 'integral',
	`documentsUrls` text,
	`passportUrl` text,
	`cvUrl` text,
	`diplomaUrl` text,
	`dateOfBirth` varchar(20),
	`placeOfBirth` varchar(150),
	`gender` enum('homme','femme','autre'),
	`maritalStatus` enum('celibataire','marie','divorce','veuf','union_libre'),
	`currentAddress` text,
	`currentCity` varchar(100),
	`currentCountry` varchar(100),
	`diplomaTitle` varchar(255),
	`diplomaInstitution` varchar(255),
	`diplomaYear` int,
	`fieldOfStudy` varchar(150),
	`additionalDiplomas` text,
	`currentEmployer` varchar(255),
	`currentJobTitle` varchar(150),
	`monthlyIncome` int,
	`incomeCurrency` varchar(10) DEFAULT 'XAF',
	`bankBalance` int,
	`bankBalanceCurrency` varchar(10) DEFAULT 'XAF',
	`hasSponsorship` boolean DEFAULT false,
	`sponsorName` varchar(255),
	`sponsorRelation` varchar(100),
	`numberOfChildren` int DEFAULT 0,
	`spouseFullName` varchar(255),
	`spouseNationality` varchar(100),
	`familyMemberInDestination` boolean DEFAULT false,
	`familyMemberRelation` varchar(100),
	`familyMemberStatus` varchar(100),
	`visaType` varchar(50),
	`scoringTotal` int,
	`scoringDetails` text,
	`scoringBadge` enum('eligible','admissible','faible'),
	`paymentStatus` enum('PENDING','SUCCESS','FAILED','CANCELLED') NOT NULL DEFAULT 'PENDING',
	`paymentTransactionId` varchar(255),
	`paymentAmount` int NOT NULL DEFAULT 65000,
	`paymentExpectedAmount` int NOT NULL DEFAULT 65000,
	`paymentConfirmedAmount` int,
	`paymentCurrency` varchar(10) NOT NULL DEFAULT 'XAF',
	`paymentMethod` varchar(50),
	`paymentDate` timestamp,
	`paymentSecretCodeHash` varchar(128),
	`paymentSecretCodeSubmittedAt` timestamp,
	`paymentValidatedAt` timestamp,
	`paymentValidatedBy` varchar(320),
	`dossierStatus` enum('nouveau','en_evaluation','bilan_envoye','en_attente_paiement','paye','en_attente_documents','documents_recus','soumis_agences','en_cours_recrutement','contrat_obtenu','visa_approuve','refuse') NOT NULL DEFAULT 'nouveau',
	`adminNote` text,
	`emailVerified` boolean NOT NULL DEFAULT false,
	`emailOtp` varchar(10),
	`emailOtpExpiresAt` timestamp,
	`agreementSigned` boolean NOT NULL DEFAULT false,
	`agreementSignedAt` int,
	`agreementSignatureName` varchar(255),
	`agreementIpAddress` varchar(64),
	`secondAgreementReadyAt` timestamp,
	`secondAgreementReadyBy` varchar(320),
	`secondAgreementEmployer` varchar(255),
	`secondAgreementPosition` varchar(255),
	`secondAgreementFormula` varchar(20),
	`secondAgreementSigned` boolean NOT NULL DEFAULT false,
	`secondAgreementSignedAt` int,
	`secondAgreementSignatureName` varchar(255),
	`secondAgreementIpAddress` varchar(64),
	`evaluationStartedAt` timestamp,
	`evaluationCompletedAt` timestamp,
	`evaluationReportUrl` text,
	`evaluationScore` int,
	`evaluationBadge` varchar(50),
	`evaluationScheduledAt` timestamp,
	`evaluationDeliveryMessage` text,
	`evaluationDeliverySubject` varchar(255),
	`evaluationDeliveryStatus` enum('draft','scheduled','sent','failed') NOT NULL DEFAULT 'draft',
	`evaluationRequiresSecondApproval` boolean NOT NULL DEFAULT false,
	`evaluationApprovalStatus` enum('not_required','pending','approved','rejected') NOT NULL DEFAULT 'not_required',
	`evaluationApprovedAt` timestamp,
	`evaluationApprovedByAdminId` int,
	`evaluationReportPdfKey` varchar(512),
	`evaluationReportPdfUrl` varchar(512),
	`evaluationReportViewedAt` timestamp,
	`evaluationReportReminderSentAt` timestamp,
	`evaluationClientConfirmedAt` timestamp,
	`activationRequestedAt` timestamp,
	`paymentOpeningRequestedAt` timestamp,
	`documentsSubmissionMethod` enum('en_ligne','agence_physique'),
	`documentsReceivedAt` timestamp,
	`documentsVerifiedAt` timestamp,
	`documentsVerifiedBy` varchar(255),
	`submittedToAgenciesAt` timestamp,
	`submittedToAgenciesBy` varchar(255),
	`recruitmentPartnerName` varchar(255),
	`recruitmentPartnerReference` varchar(100),
	`adminAssignedTo` varchar(255),
	`lastStatusUpdateAt` timestamp,
	`lastStatusUpdatedBy` varchar(255),
	`deletedAt` timestamp,
	`deletedBy` varchar(320),
	`deletionReason` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `applications_id` PRIMARY KEY(`id`),
	CONSTRAINT `applications_dossierNumber_unique` UNIQUE(`dossierNumber`)
);
--> statement-breakpoint
CREATE TABLE `aureol_questions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`question` text NOT NULL,
	`answer` text NOT NULL,
	`visitorEmail` varchar(320),
	`sourceWidget` varchar(50) NOT NULL DEFAULT 'copilot_widget',
	`pagePath` varchar(255),
	`categoryTag` varchar(100),
	`isHelpful` boolean,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `aureol_questions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `bilans` (
	`id` int AUTO_INCREMENT NOT NULL,
	`applicationId` int NOT NULL,
	`dossierNumber` varchar(20) NOT NULL,
	`candidateEmail` varchar(320) NOT NULL,
	`candidateName` varchar(255) NOT NULL,
	`score` int NOT NULL,
	`verdict` enum('tres_favorable','favorable_sous_reserve','risque_non_admissible') NOT NULL,
	`strengths` text NOT NULL,
	`weaknesses` text NOT NULL,
	`recommendations` text NOT NULL,
	`status` enum('draft','validated','sent','rejected') NOT NULL DEFAULT 'draft',
	`validatedBy` varchar(255),
	`validatedAt` timestamp,
	`adminNotes` text,
	`sentAt` timestamp,
	`emailTemplate` varchar(50) DEFAULT 'bilan_standard',
	`generatedAt` timestamp NOT NULL DEFAULT (now()),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `bilans_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `candidate_access_recovery_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`requestId` int NOT NULL,
	`adminEmail` varchar(320) NOT NULL,
	`action` enum('reviewing','identity_verified','rejected','closed') NOT NULL,
	`note` varchar(500) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `candidate_access_recovery_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `candidate_access_recovery_requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`fullName` varchar(255) NOT NULL,
	`dossierNumber` varchar(40),
	`newEmail` varchar(320) NOT NULL,
	`phone` varchar(50) NOT NULL,
	`preferredContact` enum('phone','whatsapp','email') NOT NULL,
	`details` varchar(500),
	`status` enum('pending','reviewing','identity_verified','rejected','closed') NOT NULL DEFAULT 'pending',
	`reviewedBy` varchar(320),
	`reviewedAt` timestamp,
	`reviewNote` varchar(500),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `candidate_access_recovery_requests_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `candidate_email_change_requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`candidateId` int NOT NULL,
	`currentEmail` varchar(320) NOT NULL,
	`newEmail` varchar(320) NOT NULL,
	`currentEmailTokenHash` varchar(128) NOT NULL,
	`newEmailTokenHash` varchar(128) NOT NULL,
	`currentEmailConfirmedAt` timestamp,
	`newEmailConfirmedAt` timestamp,
	`status` enum('pending','confirmed','cancelled','expired') NOT NULL DEFAULT 'pending',
	`expiresAt` timestamp NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `candidate_email_change_requests_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `candidate_files` (
	`id` int AUTO_INCREMENT NOT NULL,
	`candidateId` int NOT NULL,
	`fileType` enum('cv','passeport','diplome','releve_notes','photo','justificatif_domicile','extrait_naissance','casier_judiciaire','justificatif_paiement','document_remis_main_propre','autre') NOT NULL,
	`fileName` varchar(255) NOT NULL,
	`fileUrl` text NOT NULL,
	`fileKey` varchar(512) NOT NULL,
	`fileSizeBytes` int,
	`mimeType` varchar(100),
	`status` enum('uploaded','verified','rejected') NOT NULL DEFAULT 'uploaded',
	`rejectionReason` text,
	`correctionComment` text,
	`replacesFileId` int,
	`uploadedAt` timestamp NOT NULL DEFAULT (now()),
	`extractedData` text,
	CONSTRAINT `candidate_files_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `candidate_messages` (
	`id` int AUTO_INCREMENT NOT NULL,
	`candidateId` int NOT NULL,
	`notificationId` int,
	`senderRole` enum('candidate','advisor') NOT NULL,
	`content` text NOT NULL,
	`attachmentUrl` text,
	`attachmentName` varchar(255),
	`attachmentMimeType` varchar(100),
	`attachmentSizeBytes` int,
	`evisaSnapshotJson` text,
	`isRead` boolean NOT NULL DEFAULT false,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `candidate_messages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `candidates` (
	`id` int AUTO_INCREMENT NOT NULL,
	`fullName` varchar(255) NOT NULL,
	`email` varchar(320) NOT NULL,
	`phone` varchar(50),
	`nationality` varchar(100),
	`dateOfBirth` varchar(20),
	`passwordHash` varchar(255) NOT NULL,
	`acquisitionSource` enum('facebook','whatsapp','direct','other') NOT NULL DEFAULT 'direct',
	`acquisitionCampaign` varchar(160),
	`destination` enum('canada','luxembourg','pologne','europe','golfe','autre') DEFAULT 'autre',
	`preferredDestinations` text,
	`visaType` varchar(100),
	`dossierStatus` enum('nouveau','evaluation','documents','traitement','soumis','approuve','refuse') NOT NULL DEFAULT 'nouveau',
	`activeDossierNumber` varchar(80),
	`evaluationDeclarationStatus` enum('not_declared','pending_validation','validated','refused') NOT NULL DEFAULT 'not_declared',
	`evaluationDeclaredAt` timestamp,
	`evaluationReviewedAt` timestamp,
	`evaluationReviewedBy` varchar(320),
	`evaluationReviewNote` text,
	`dossierNote` text,
	`activeDossierSetAt` timestamp,
	`formulaChosen` varchar(100),
	`scoreResult` varchar(50),
	`scoreDetails` text,
	`educationLevel` varchar(100),
	`employmentStatus` varchar(100),
	`languageLevel` varchar(100),
	`preferredLanguage` enum('fr','en'),
	`avatarUrl` text,
	`avatarVerificationStatus` enum('missing','pending','verified','rejected') NOT NULL DEFAULT 'missing',
	`avatarVerificationMethod` enum('camera','gallery') DEFAULT 'gallery',
	`avatarVerificationReason` varchar(255),
	`avatarFaceCount` int NOT NULL DEFAULT 0,
	`avatarVerifiedAt` timestamp,
	`deletedAt` timestamp,
	`deletedBy` varchar(320),
	`deletionReason` text,
	`emailVerified` boolean NOT NULL DEFAULT false,
	`verificationToken` varchar(128),
	`verificationExpiresAt` timestamp,
	`emailOtp` varchar(10),
	`emailOtpExpiresAt` timestamp,
	`passwordResetToken` varchar(128),
	`passwordResetExpiresAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`lastLoginAt` timestamp,
	CONSTRAINT `candidates_id` PRIMARY KEY(`id`),
	CONSTRAINT `candidates_email_unique` UNIQUE(`email`)
);
--> statement-breakpoint
CREATE TABLE `client_documents` (
	`id` int AUTO_INCREMENT NOT NULL,
	`evaluationId` int NOT NULL,
	`candidateEmail` varchar(320) NOT NULL,
	`documentType` enum('passport','national_id','driver_license','cv','diploma','certificate','cover_letter','employment_contract','birth_certificate','marriage_certificate','bank_statement','employment_letter','language_test','medical_exam','police_clearance','proof_of_residence','visa','travel_document','insurance_document','medical_document','educational_transcript','other') NOT NULL,
	`documentName` varchar(255) NOT NULL,
	`documentUrl` text,
	`fileSize` int,
	`uploadedAt` timestamp NOT NULL DEFAULT (now()),
	`source` enum('online','scanned_agency','manual_admin') NOT NULL DEFAULT 'online',
	`uploadedByAdmin` varchar(320),
	`receivedByAdmin` boolean NOT NULL DEFAULT false,
	`adminNotes` text,
	`receiptGeneratedAt` timestamp,
	`receiptUrl` text,
	`receiptNumber` varchar(50),
	`aiClassification` json,
	`aiClassificationConfidence` int,
	`aiClassifiedAt` timestamp,
	`suggestedFolder` varchar(255),
	`extractedData` json,
	`status` enum('pending','received','verified','rejected') NOT NULL DEFAULT 'pending',
	`verificationStatus` enum('pending','approved','rejected') NOT NULL DEFAULT 'pending',
	`verificationComment` text,
	`verifiedByAdmin` varchar(320),
	`verifiedAt` timestamp,
	`replacesDocumentId` int,
	`readabilityScore` int,
	`readabilityIssues` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `client_documents_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `client_dossiers` (
	`id` int AUTO_INCREMENT NOT NULL,
	`dossierNumber` varchar(20) NOT NULL,
	`candidateId` int NOT NULL,
	`email` varchar(320) NOT NULL,
	`fullName` varchar(255) NOT NULL,
	`whatsappNumber` varchar(50) NOT NULL,
	`aiEvaluationId` int NOT NULL,
	`aiScore` int,
	`recommendedDestination` varchar(100),
	`paymentStatus` enum('PENDING','SUCCESS','FAILED','CANCELLED') NOT NULL DEFAULT 'PENDING',
	`paymentAmount` int NOT NULL DEFAULT 65000,
	`paymentCurrency` varchar(10) NOT NULL DEFAULT 'XAF',
	`paymentMethod` varchar(50),
	`paymentTransactionId` varchar(255),
	`paymentDate` timestamp,
	`dossierStatus` enum('nouveau','evaluation_complete','en_attente_paiement','paye','en_attente_documents','documents_recus','en_cours_traitement','approuve','refuse') NOT NULL DEFAULT 'nouveau',
	`adminAssignedTo` varchar(255),
	`adminNote` text,
	`lastStatusUpdateAt` timestamp,
	`lastStatusUpdatedBy` varchar(255),
	`documentsUrls` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `client_dossiers_id` PRIMARY KEY(`id`),
	CONSTRAINT `client_dossiers_dossierNumber_unique` UNIQUE(`dossierNumber`)
);
--> statement-breakpoint
CREATE TABLE `client_payments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`evaluationId` int NOT NULL,
	`candidateEmail` varchar(320) NOT NULL,
	`amount` decimal(10,2) NOT NULL,
	`currency` varchar(10) NOT NULL DEFAULT 'EUR',
	`paymentMethod` enum('cash','bank_transfer','card','mobile_money','check','other') NOT NULL,
	`paymentDescription` varchar(255) NOT NULL,
	`paidAt` timestamp NOT NULL DEFAULT (now()),
	`confirmedByAdmin` boolean NOT NULL DEFAULT false,
	`adminNotes` text,
	`invoiceGeneratedAt` timestamp,
	`invoiceUrl` text,
	`invoiceNumber` varchar(50),
	`status` enum('pending','confirmed','verified','cancelled') NOT NULL DEFAULT 'pending',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `client_payments_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `consultation_requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`fullName` varchar(255) NOT NULL,
	`email` varchar(320) NOT NULL,
	`phone` varchar(50),
	`targetCountry` varchar(100),
	`message` text,
	`cvFileUrl` text,
	`cvFileName` varchar(255),
	`aiReportContent` text,
	`aiProcessedAt` timestamp,
	`aiProcessingError` text,
	`status` enum('pending_ai','pending_review','validated_sent','rejected') NOT NULL DEFAULT 'pending_ai',
	`finalReportContent` text,
	`adminNotes` text,
	`validatedByAdminEmail` varchar(320),
	`validatedAt` timestamp,
	`sentToClientAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `consultation_requests_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `contact_messages` (
	`id` int AUTO_INCREMENT NOT NULL,
	`visitorName` varchar(255) NOT NULL,
	`visitorEmail` varchar(320) NOT NULL,
	`visitorPhone` varchar(50),
	`sessionId` varchar(128) NOT NULL,
	`senderRole` enum('visitor','support') NOT NULL,
	`content` text NOT NULL,
	`isRead` boolean NOT NULL DEFAULT false,
	`subject` varchar(255),
	`status` enum('active','closed','archived') NOT NULL DEFAULT 'active',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `contact_messages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `customer_reviews` (
	`id` int AUTO_INCREMENT NOT NULL,
	`fullName` varchar(255) NOT NULL,
	`email` varchar(320) NOT NULL,
	`destinationCountry` varchar(100),
	`serviceType` varchar(100),
	`rating` int NOT NULL,
	`reviewText` text NOT NULL,
	`consentToPublish` boolean NOT NULL DEFAULT false,
	`displayNameChoice` enum('full_name','first_name_only','initials') NOT NULL DEFAULT 'first_name_only',
	`status` enum('pending_review','approved','rejected') NOT NULL DEFAULT 'pending_review',
	`adminNotes` text,
	`reviewedByAdminEmail` varchar(320),
	`reviewedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `customer_reviews_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `destination_documents` (
	`id` int AUTO_INCREMENT NOT NULL,
	`title` varchar(255) NOT NULL,
	`country` varchar(100) NOT NULL,
	`category` varchar(100) NOT NULL,
	`fileUrl` text NOT NULL,
	`fileKey` varchar(512) NOT NULL,
	`extracted_text` text,
	`fileSize` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `destination_documents_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `destination_media` (
	`id` int AUTO_INCREMENT NOT NULL,
	`destinationId` varchar(160) NOT NULL,
	`imageUrl` text,
	`imageKey` varchar(512),
	`flagUrl` text,
	`flagKey` varchar(512),
	`imageAlt` varchar(255),
	`flagAlt` varchar(255),
	`updatedByAdminId` int,
	`updatedByAdminEmail` varchar(320),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `destination_media_id` PRIMARY KEY(`id`),
	CONSTRAINT `destination_media_destinationId_unique` UNIQUE(`destinationId`)
);
--> statement-breakpoint
CREATE TABLE `digital_service_content` (
	`id` int NOT NULL,
	`heroTitle` varchar(255) NOT NULL,
	`heroDescription` text NOT NULL,
	`serviceIntro` text NOT NULL,
	`requestIntro` text NOT NULL,
	`serviceDefinitionsJson` text NOT NULL,
	`pricingJson` text NOT NULL,
	`updatedByAdminEmail` varchar(320),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `digital_service_content_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `digital_service_requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`reference` varchar(40) NOT NULL,
	`service` enum('web_platform','digital_growth','it_support','professional_training') NOT NULL,
	`fullName` varchar(255) NOT NULL,
	`email` varchar(320) NOT NULL,
	`phone` varchar(50) NOT NULL,
	`organization` varchar(255),
	`message` text NOT NULL,
	`status` enum('new','contacted','proposal_sent','completed','cancelled') NOT NULL DEFAULT 'new',
	`adminNotes` text,
	`handledByAdminEmail` varchar(320),
	`handledAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `digital_service_requests_id` PRIMARY KEY(`id`),
	CONSTRAINT `digital_service_requests_reference_unique` UNIQUE(`reference`)
);
--> statement-breakpoint
CREATE TABLE `document_clarification_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`clarificationRequestId` int NOT NULL,
	`candidateId` int NOT NULL,
	`actorRole` enum('candidate','advisor','system') NOT NULL,
	`eventType` varchar(80) NOT NULL,
	`message` text,
	`candidateMessageId` int,
	`advisorMessageId` int,
	`candidateFileId` int,
	`actorAdminId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `document_clarification_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `document_clarification_requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`candidateId` int NOT NULL,
	`documentLabel` varchar(180) NOT NULL,
	`requestMessage` text NOT NULL,
	`status` enum('pending','answered','closed') NOT NULL DEFAULT 'pending',
	`responseMessage` text,
	`answeredByAdminId` int,
	`candidateMessageId` int,
	`advisorMessageId` int,
	`notificationId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`dueAt` timestamp,
	`answeredAt` timestamp,
	`uploadedCandidateFileId` int,
	`uploadedAt` timestamp,
	`closedAt` timestamp,
	CONSTRAINT `document_clarification_requests_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `dossier_updates` (
	`id` int AUTO_INCREMENT NOT NULL,
	`dossierId` int NOT NULL,
	`dossierNumber` varchar(20) NOT NULL,
	`updateType` enum('status_change','document_received','payment_received','admin_note','approval','rejection') NOT NULL,
	`oldValue` text,
	`newValue` text,
	`description` text,
	`updatedBy` varchar(255) NOT NULL,
	`notificationSent` boolean NOT NULL DEFAULT false,
	`notificationSentAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `dossier_updates_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `email_delivery_incidents` (
	`id` int AUTO_INCREMENT NOT NULL,
	`advisorEmail` varchar(320) NOT NULL,
	`serviceType` varchar(80) NOT NULL DEFAULT 'general',
	`failureCount` int NOT NULL DEFAULT 0,
	`thresholdValue` int NOT NULL DEFAULT 3,
	`status` enum('open','acknowledged','resolved') NOT NULL DEFAULT 'open',
	`acknowledgedBy` varchar(320),
	`acknowledgedAt` timestamp,
	`resolvedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `email_delivery_incidents_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `email_delivery_logs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`recipientEmail` varchar(320) NOT NULL,
	`subject` varchar(255) NOT NULL,
	`status` varchar(50) NOT NULL DEFAULT 'sent',
	`providerMessageId` varchar(255),
	`errorDetails` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `email_delivery_logs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `evaluation_comments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`dossierNumber` varchar(100) NOT NULL,
	`parentCommentId` int,
	`authorType` enum('candidate','admin') NOT NULL,
	`authorId` int,
	`authorName` varchar(255) NOT NULL,
	`authorEmail` varchar(320) NOT NULL,
	`content` text NOT NULL,
	`isQuestion` boolean NOT NULL DEFAULT true,
	`isRead` boolean NOT NULL DEFAULT false,
	`readAt` timestamp,
	`isResolved` boolean NOT NULL DEFAULT false,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `evaluation_comments_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `evaluation_emails` (
	`id` int AUTO_INCREMENT NOT NULL,
	`evaluationId` int NOT NULL,
	`candidateEmail` varchar(320) NOT NULL,
	`candidateName` varchar(255) NOT NULL,
	`destinationCountry` varchar(100) NOT NULL,
	`visaType` varchar(100) NOT NULL,
	`emailType` enum('admissibility_report','reminder','follow_up') NOT NULL DEFAULT 'admissibility_report',
	`language` enum('fr','en') NOT NULL DEFAULT 'fr',
	`scheduledAt` timestamp NOT NULL,
	`sentAt` timestamp,
	`status` enum('pending','sent','failed','bounced') NOT NULL DEFAULT 'pending',
	`failureReason` text,
	`reportContent` text,
	`secureLink` varchar(500),
	`sentVia` varchar(50) DEFAULT 'email',
	`openedAt` timestamp,
	`clickedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `evaluation_emails_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `evaluation_review_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`evaluationId` int NOT NULL,
	`adminEmail` varchar(320) NOT NULL,
	`action` varchar(40) NOT NULL,
	`note` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `evaluation_review_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `evaluation_validation_cases` (
	`id` int AUTO_INCREMENT NOT NULL,
	`evaluationId` int NOT NULL,
	`versionNumber` int NOT NULL DEFAULT 1,
	`workflowStatus` varchar(40) NOT NULL DEFAULT 'dossier_recu',
	`aiDraftJson` mediumtext,
	`aiDraftGeneratedAt` timestamp,
	`aiDraftModel` varchar(80),
	`aiDraftWarningsJson` text,
	`aiDraftError` text,
	`adminVersionJson` mediumtext,
	`adminVersionUpdatedAt` timestamp,
	`adminVersionUpdatedBy` varchar(320),
	`firstValidatedBy` varchar(320),
	`firstValidatedAt` timestamp,
	`infoRequestJson` mediumtext,
	`infoRequestedAt` timestamp,
	`infoRequestedBy` varchar(320),
	`publishedReportJson` mediumtext,
	`publishedAt` timestamp,
	`publishedBy` varchar(320),
	`publishedChecklistJson` text,
	`emailSubject` varchar(200),
	`emailSentAt` timestamp,
	`emailError` text,
	`emailClaimedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `evaluation_validation_cases_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_evaluation_validation_case_version` UNIQUE(`evaluationId`,`versionNumber`)
);
--> statement-breakpoint
CREATE TABLE `evaluation_validation_changes` (
	`id` int AUTO_INCREMENT NOT NULL,
	`evaluationId` int NOT NULL,
	`versionNumber` int NOT NULL DEFAULT 1,
	`adminEmail` varchar(320) NOT NULL,
	`field` varchar(80) NOT NULL,
	`oldValueJson` mediumtext,
	`newValueJson` mediumtext,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `evaluation_validation_changes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `evaluations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`candidateId` int,
	`acquisitionSource` enum('facebook','whatsapp','direct','other') NOT NULL DEFAULT 'direct',
	`acquisitionCampaign` varchar(160),
	`fullName` varchar(255) NOT NULL,
	`email` varchar(320) NOT NULL,
	`phone` varchar(50) NOT NULL,
	`dateOfBirth` varchar(20),
	`nationality` varchar(100),
	`cityOfResidence` varchar(150),
	`maritalStatus` varchar(50),
	`numberOfDependents` int,
	`educationLevel` varchar(100),
	`diplomaTitle` varchar(255),
	`graduationYear` varchar(10),
	`fieldOfStudy` varchar(255),
	`employmentStatus` varchar(100),
	`currentJobTitle` varchar(255),
	`yearsOfExperience` varchar(20),
	`industrySector` varchar(150),
	`mainTasks` text,
	`frenchLevel` varchar(50),
	`englishLevel` varchar(50),
	`languageTestsTaken` varchar(255),
	`destinationCategory` enum('schengen','canada','autre') NOT NULL,
	`destinationCountry` varchar(100),
	`visaType` enum('schengen_etude','schengen_tourisme','schengen_travail','canada_rp','canada_travail','canada_etude','canada_tourisme','autre') NOT NULL,
	`travelReason` varchar(255),
	`availableBudget` varchar(100),
	`projectType` varchar(50),
	`projectDetailsJson` text,
	`priorVisaRefusal` boolean DEFAULT false,
	`priorVisaRefusalCountry` varchar(150),
	`criminalRecord` boolean DEFAULT false,
	`familyAbroad` boolean DEFAULT false,
	`message` text,
	`cvFileUrl` text,
	`cvFileName` varchar(255),
	`referenceCode` varchar(32),
	`status` enum('pending','reviewed','contacted','closed') NOT NULL DEFAULT 'pending',
	`reviewDeadline` timestamp,
	`reviewDeadlineAlertedAt` timestamp,
	`receiptSentAt` timestamp,
	`reviewDraft` text,
	`reviewDraftUpdatedAt` timestamp,
	`reviewDraftUpdatedBy` varchar(320),
	`reviewedAt` timestamp,
	`reviewedBy` varchar(320),
	`reviewNote` text,
	`secondReviewRequired` boolean NOT NULL DEFAULT false,
	`secondReviewedAt` timestamp,
	`secondReviewedBy` varchar(320),
	`secondReviewNote` text,
	`finalResponseSentAt` timestamp,
	`aiReportContent` text,
	`aiProcessedAt` timestamp,
	`aiProcessingError` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `evaluations_id` PRIMARY KEY(`id`),
	CONSTRAINT `evaluations_referenceCode_unique` UNIQUE(`referenceCode`)
);
--> statement-breakpoint
CREATE TABLE `faq_feedback` (
	`id` int AUTO_INCREMENT NOT NULL,
	`questionKey` varchar(191) NOT NULL,
	`helpful` boolean NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `faq_feedback_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `favorite_flights` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`flightData` text NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `favorite_flights_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `flight_booking_notifications` (
	`id` int AUTO_INCREMENT NOT NULL,
	`requestId` int NOT NULL,
	`channel` enum('email','whatsapp') NOT NULL,
	`recipient` varchar(320) NOT NULL,
	`status` enum('sent','failed','skipped') NOT NULL,
	`statusValue` varchar(64) NOT NULL,
	`errorMessage` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `flight_booking_notifications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `flight_booking_request_history` (
	`id` int AUTO_INCREMENT NOT NULL,
	`requestId` int NOT NULL,
	`action` varchar(80) NOT NULL,
	`changedBy` varchar(320) NOT NULL,
	`oldValue` text,
	`newValue` text,
	`details` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `flight_booking_request_history_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `flight_booking_requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`requestRef` varchar(32) NOT NULL,
	`candidateId` int,
	`candidateEmail` varchar(320) NOT NULL,
	`flightId` varchar(255) NOT NULL,
	`flightData` json NOT NULL,
	`passengerData` json NOT NULL,
	`candidatePhone` varchar(32),
	`priority` enum('low','normal','high','urgent') NOT NULL DEFAULT 'normal',
	`status` enum('pending_review','assigned','needs_info','revalidated','awaiting_payment','issued','cancelled') NOT NULL DEFAULT 'pending_review',
	`assignedAgentEmail` varchar(320),
	`agentNotes` text,
	`pnrReference` varchar(120),
	`issuedPdfUrl` text,
	`issuanceChecklist` json,
	`pnrViewedAt` timestamp,
	`pnrDownloadedAt` timestamp,
	`paymentMethod` varchar(50),
	`paymentTransactionId` varchar(120),
	`clientValidated` boolean NOT NULL DEFAULT false,
	`onlinePaymentStatus` enum('PENDING','SUCCESS','FAILED'),
	`onlinePaymentTransactionId` varchar(120),
	`onlinePaymentAmount` int,
	`onlinePaymentCurrency` varchar(6),
	`onlinePaymentMethod` varchar(50),
	`onlinePaymentDate` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `flight_booking_requests_id` PRIMARY KEY(`id`),
	CONSTRAINT `flight_booking_requests_requestRef_unique` UNIQUE(`requestRef`)
);
--> statement-breakpoint
CREATE TABLE `flight_loyalty_accounts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`candidateId` int NOT NULL,
	`availablePoints` int NOT NULL DEFAULT 0,
	`lifetimePoints` int NOT NULL DEFAULT 0,
	`issuedBookings` int NOT NULL DEFAULT 0,
	`tier` enum('explorer','silver','gold','platinum') NOT NULL DEFAULT 'explorer',
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `flight_loyalty_accounts_id` PRIMARY KEY(`id`),
	CONSTRAINT `flight_loyalty_accounts_candidateId_unique` UNIQUE(`candidateId`)
);
--> statement-breakpoint
CREATE TABLE `flight_loyalty_transactions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`candidateId` int NOT NULL,
	`requestId` int NOT NULL,
	`points` int NOT NULL,
	`reason` varchar(255) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `flight_loyalty_transactions_id` PRIMARY KEY(`id`),
	CONSTRAINT `flight_loyalty_transactions_requestId_unique` UNIQUE(`requestId`)
);
--> statement-breakpoint
CREATE TABLE `flight_partner_quotes` (
	`id` int AUTO_INCREMENT NOT NULL,
	`requestId` int NOT NULL,
	`partnerName` varchar(160) NOT NULL,
	`quotedAmountXaf` int NOT NULL,
	`currency` varchar(8) NOT NULL DEFAULT 'XAF',
	`fareDetails` text,
	`baggageDetails` text,
	`terms` text,
	`sourceReference` varchar(255) NOT NULL,
	`verifiedBy` varchar(320) NOT NULL,
	`verifiedAt` timestamp NOT NULL DEFAULT (now()),
	`isActive` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `flight_partner_quotes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `flight_search_history` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int,
	`userEmail` varchar(320),
	`origin` varchar(10) NOT NULL,
	`destination` varchar(10) NOT NULL,
	`departureDate` varchar(30) NOT NULL,
	`returnDate` varchar(30),
	`adults` int NOT NULL DEFAULT 1,
	`cabinClass` varchar(50) NOT NULL DEFAULT 'ECONOMY',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `flight_search_history_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `hotel_catalog` (
	`id` int AUTO_INCREMENT NOT NULL,
	`source` enum('openstreetmap','official','manual') NOT NULL DEFAULT 'openstreetmap',
	`sourceId` varchar(120) NOT NULL,
	`sourceUrl` text,
	`sourceAttribution` varchar(255) NOT NULL,
	`name` varchar(255) NOT NULL,
	`country` varchar(100) NOT NULL,
	`city` varchar(120) NOT NULL,
	`address` text,
	`latitude` decimal(10,7),
	`longitude` decimal(10,7),
	`officialWebsiteUrl` text,
	`officialBookingUrl` text,
	`phone` varchar(80),
	`stars` int,
	`amenitiesJson` text,
	`verificationStatus` enum('imported','verified','inactive') NOT NULL DEFAULT 'imported',
	`lastImportedAt` timestamp NOT NULL DEFAULT (now()),
	`lastVerifiedAt` timestamp,
	`verifiedByAdminEmail` varchar(320),
	`rawSourceJson` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `hotel_catalog_id` PRIMARY KEY(`id`),
	CONSTRAINT `hotel_catalog_sourceId_unique` UNIQUE(`sourceId`)
);
--> statement-breakpoint
CREATE TABLE `email_delivery_incident_comments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`incidentId` int NOT NULL,
	`authorEmail` varchar(320) NOT NULL,
	`comment` text NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `email_delivery_incident_comments_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `insurance_requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`reference` varchar(32) NOT NULL,
	`fullName` varchar(255) NOT NULL,
	`email` varchar(320) NOT NULL,
	`phone` varchar(50) NOT NULL,
	`dateOfBirth` date NOT NULL,
	`nationality` varchar(100) NOT NULL,
	`passportNumber` varchar(64) NOT NULL,
	`residenceCountry` varchar(100) NOT NULL,
	`destinationCountry` varchar(100) NOT NULL,
	`departureDate` date NOT NULL,
	`returnDate` date NOT NULL,
	`tripPurpose` varchar(80) NOT NULL,
	`coveragePlan` varchar(80) NOT NULL,
	`travelersCount` int NOT NULL,
	`travelersJson` text NOT NULL,
	`emergencyContactName` varchar(255) NOT NULL,
	`emergencyContactPhone` varchar(50) NOT NULL,
	`notes` text,
	`couponFileKey` varchar(512),
	`couponFileName` varchar(255),
	`couponGeneratedAt` timestamp,
	`couponEmailSentAt` timestamp,
	`attestationFileKey` varchar(512),
	`attestationFileName` varchar(255),
	`attestationEmailSentAt` timestamp,
	`consentAt` timestamp NOT NULL,
	`status` enum('new','contacted','quote_sent','completed','cancelled') NOT NULL DEFAULT 'new',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `insurance_requests_id` PRIMARY KEY(`id`),
	CONSTRAINT `insurance_requests_reference_unique` UNIQUE(`reference`)
);
--> statement-breakpoint
CREATE TABLE `luxembourg_evaluations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`fullName` varchar(255) NOT NULL,
	`email` varchar(320) NOT NULL,
	`phone` varchar(50),
	`jobTitle` varchar(255) NOT NULL,
	`yearsExperience` int NOT NULL,
	`sector` enum('sante','documentation','education','finance','technologie','administration','rh','metiers_mecanique','autre') NOT NULL,
	`educationLevel` enum('master_dual','licence_cert','bac_cqp') NOT NULL,
	`frenchLevel` enum('natif_c2','b2','b1') NOT NULL,
	`englishLevel` enum('b2_plus','b1_b2','moins_b1','absent') NOT NULL,
	`skillsLevel` enum('excellentes','bonnes','basiques') NOT NULL,
	`softSkills` json DEFAULT ('[]'),
	`scoreFormation` int NOT NULL,
	`scoreExperience` int NOT NULL,
	`scoreFrancais` int NOT NULL,
	`scoreAnglais` int NOT NULL,
	`scoreSecteur` int NOT NULL,
	`scoreCompetences` int NOT NULL,
	`scoreBonus` int NOT NULL,
	`scoreTotal` int NOT NULL,
	`eligibilityStatus` enum('tres_eligible','eligible','moderement_eligible','non_eligible') NOT NULL,
	`emailSentAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `luxembourg_evaluations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `media_library` (
	`id` int AUTO_INCREMENT NOT NULL,
	`title` varchar(255) NOT NULL,
	`category` enum('hero','procedure','service','flag','testimonial','other') NOT NULL DEFAULT 'procedure',
	`url` text NOT NULL,
	`storageKey` varchar(512) NOT NULL,
	`fileSize` int,
	`mimeType` varchar(100) NOT NULL DEFAULT 'image/webp',
	`uploadedByAdminEmail` varchar(320),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `media_library_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `passport_scan_requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`candidateId` int NOT NULL,
	`fileKey` varchar(512) NOT NULL,
	`fileUrl` text NOT NULL,
	`fileName` varchar(255) NOT NULL,
	`mimeType` varchar(100) NOT NULL,
	`scanStatus` enum('pending','completed','failed') NOT NULL DEFAULT 'pending',
	`extractedData` json,
	`confidence` int,
	`issues` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `passport_scan_requests_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `passport_verification_audits` (
	`id` int AUTO_INCREMENT NOT NULL,
	`documentId` int NOT NULL,
	`applicationId` int,
	`adminEmail` varchar(320) NOT NULL,
	`decision` enum('approved','rejected') NOT NULL,
	`comment` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `passport_verification_audits_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `payment_audit_logs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`adminName` varchar(255) NOT NULL,
	`adminEmail` varchar(255) NOT NULL,
	`action` varchar(100) NOT NULL,
	`paymentId` int NOT NULL,
	`candidateEmail` varchar(255) NOT NULL,
	`amount` varchar(50) NOT NULL,
	`details` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `payment_audit_logs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `payment_receipt_approvals` (
	`id` int AUTO_INCREMENT NOT NULL,
	`source` enum('online','agency') NOT NULL,
	`paymentId` int NOT NULL,
	`dossierNumber` varchar(50) NOT NULL,
	`candidateEmail` varchar(320) NOT NULL,
	`amount` varchar(50) NOT NULL,
	`currency` varchar(10) NOT NULL,
	`approvedByName` varchar(255) NOT NULL,
	`approvedByEmail` varchar(320) NOT NULL,
	`approvedAt` timestamp NOT NULL DEFAULT (now()),
	`signatureLabel` varchar(255) NOT NULL,
	`signatureHash` varchar(128) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `payment_receipt_approvals_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `profile_evaluations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`destination` varchar(100) NOT NULL,
	`projectType` enum('student','visitor','worker','permanent_residence','family_reunification','other') NOT NULL,
	`currentCountry` varchar(100),
	`communicationLanguage` enum('fr','en') DEFAULT 'fr',
	`fullName` varchar(255) NOT NULL,
	`gender` enum('homme','femme','autre'),
	`dateOfBirth` varchar(20),
	`placeOfBirth` varchar(150),
	`nationality` varchar(100),
	`currentAddress` text,
	`whatsappPhone` varchar(50) NOT NULL,
	`email` varchar(320) NOT NULL,
	`passportNumber` varchar(50),
	`passportCountry` varchar(100),
	`passportIssueDate` varchar(20),
	`passportExpiryDate` varchar(20),
	`passportCopyAvailable` boolean DEFAULT false,
	`educationLevel` varchar(100),
	`diplomaTitle` varchar(255),
	`diplomaInstitution` varchar(255),
	`diplomaYear` int,
	`fieldOfStudy` varchar(150),
	`additionalDiplomas` text,
	`employmentStatus` varchar(100),
	`currentEmployer` varchar(255),
	`currentJobTitle` varchar(150),
	`yearsOfExperience` int,
	`jobSector` varchar(100),
	`monthlyIncome` int,
	`incomeCurrency` varchar(10) DEFAULT 'XAF',
	`languageSkills` varchar(255),
	`englishLevel` varchar(50),
	`frenchLevel` varchar(50),
	`otherLanguages` varchar(255),
	`bankBalance` int,
	`bankBalanceCurrency` varchar(10) DEFAULT 'XAF',
	`hasSponsorship` boolean DEFAULT false,
	`sponsorName` varchar(255),
	`sponsorRelation` varchar(100),
	`maritalStatus` enum('celibataire','marie','divorce','veuf','union_libre'),
	`numberOfChildren` int DEFAULT 0,
	`spouseFullName` varchar(255),
	`spouseNationality` varchar(100),
	`familyMemberInDestination` boolean DEFAULT false,
	`familyMemberRelation` varchar(100),
	`projectDescription` text,
	`studyProgram` varchar(255),
	`workJobOffer` varchar(255),
	`scoringTotal` int,
	`scoringDetails` text,
	`scoringBadge` enum('eligible','admissible','faible'),
	`passportCopyUrl` text,
	`cvUrl` text,
	`diplomaCopyUrl` text,
	`status` enum('draft','submitted','reviewed','completed') NOT NULL DEFAULT 'draft',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `profile_evaluations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `saved_travel_plans` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`origin` varchar(100) NOT NULL,
	`destination` varchar(100) NOT NULL,
	`planContent` text NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `saved_travel_plans_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `study_visa_evaluations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`fullName` varchar(255) NOT NULL,
	`email` varchar(320) NOT NULL,
	`phone` varchar(50),
	`targetCountry` varchar(100),
	`academicLevel` enum('master_mention','licence','bac2','bac') NOT NULL,
	`gradeLevel` enum('tres_bien','bien','assez_bien','passable') NOT NULL,
	`languageLevel` enum('c1_c2','b2','b1','moins_b1') NOT NULL,
	`admissionStatus` enum('admis','en_cours','pas_commence') NOT NULL,
	`financialCapacity` enum('complete','partielle','incertaine') NOT NULL,
	`returnTies` enum('solide','modere','faible') NOT NULL,
	`scoreAcademic` int NOT NULL,
	`scoreGrades` int NOT NULL,
	`scoreLanguage` int NOT NULL,
	`scoreAdmission` int NOT NULL,
	`scoreFinancial` int NOT NULL,
	`scoreReturnTies` int NOT NULL,
	`scoreTotal` int NOT NULL,
	`eligibilityStatus` enum('tres_favorable','favorable','a_renforcer','risque_eleve') NOT NULL,
	`emailSentAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `study_visa_evaluations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `tourism_service_requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`reference` varchar(32) NOT NULL,
	`candidateId` int,
	`fullName` varchar(255) NOT NULL,
	`email` varchar(320) NOT NULL,
	`phone` varchar(50) NOT NULL,
	`destination` varchar(160) NOT NULL,
	`departureDate` date,
	`returnDate` date,
	`travelersCount` int NOT NULL DEFAULT 1,
	`serviceTypesJson` text NOT NULL,
	`packType` varchar(80),
	`hotelCategory` varchar(80),
	`vehicleCategory` varchar(80),
	`pickupLocation` varchar(255),
	`budgetXaf` int,
	`quotedPriceXaf` int,
	`notes` text,
	`adminNotes` text,
	`enrichmentJson` text,
	`status` enum('new','contacted','quote_sent','confirmed','completed','cancelled') NOT NULL DEFAULT 'new',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `tourism_service_requests_id` PRIMARY KEY(`id`),
	CONSTRAINT `tourism_service_requests_reference_unique` UNIQUE(`reference`)
);
--> statement-breakpoint
CREATE TABLE `transactions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`dossierNumber` varchar(100),
	`candidateEmail` varchar(320),
	`candidateName` varchar(255),
	`amount` decimal(10,2) NOT NULL,
	`currency` varchar(10) NOT NULL DEFAULT 'XAF',
	`paymentMethod` varchar(50),
	`status` enum('pending','processing','success','failed','cancelled') NOT NULL DEFAULT 'pending',
	`reference` varchar(100),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `transactions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `translation_languages` (
	`id` int AUTO_INCREMENT NOT NULL,
	`code` varchar(10) NOT NULL,
	`name` varchar(100) NOT NULL,
	`isActive` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `translation_languages_id` PRIMARY KEY(`id`),
	CONSTRAINT `translation_languages_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `translation_pricing` (
	`id` int AUTO_INCREMENT NOT NULL,
	`documentType` enum('birth_certificate','diploma','transcript','criminal_record','marriage_certificate','divorce_decree','employment_letter','bank_statement','passport','driver_license','medical_report','other') NOT NULL,
	`sourceLanguageCode` varchar(10) NOT NULL,
	`targetLanguageCode` varchar(10) NOT NULL,
	`pricePerPage` decimal(10,2) NOT NULL,
	`currency` varchar(10) NOT NULL DEFAULT 'EUR',
	`turnaroundDays` int NOT NULL DEFAULT 3,
	`isActive` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `translation_pricing_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `translation_requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`evaluationId` int,
	`candidateEmail` varchar(320) NOT NULL,
	`candidateName` varchar(255) NOT NULL,
	`candidatePhone` varchar(50),
	`documentType` enum('birth_certificate','diploma','transcript','criminal_record','marriage_certificate','divorce_decree','employment_letter','bank_statement','passport','driver_license','medical_report','other') NOT NULL,
	`sourceLanguageCode` varchar(10) NOT NULL,
	`targetLanguageCode` varchar(10) NOT NULL,
	`numberOfPages` int NOT NULL,
	`sourceDocumentUrl` text NOT NULL,
	`sourceDocumentName` varchar(255) NOT NULL,
	`sourceDocumentSize` int,
	`pricePerPage` decimal(10,2) NOT NULL,
	`totalPrice` decimal(10,2) NOT NULL,
	`currency` varchar(10) NOT NULL DEFAULT 'EUR',
	`paymentStatus` enum('pending','completed','failed','refunded') NOT NULL DEFAULT 'pending',
	`paymentMethod` varchar(50),
	`paymentTransactionId` varchar(255),
	`paymentDate` timestamp,
	`invoiceNumber` varchar(50),
	`invoiceUrl` text,
	`status` enum('pending_payment','pending_translation','in_progress','completed','rejected') NOT NULL DEFAULT 'pending_payment',
	`assignedToTranslator` varchar(320),
	`translatorNotes` text,
	`translatedDocumentUrl` text,
	`translatedDocumentName` varchar(255),
	`translatedDocumentSize` int,
	`completionDate` timestamp,
	`paymentNotificationSent` boolean NOT NULL DEFAULT false,
	`completionNotificationSent` boolean NOT NULL DEFAULT false,
	`adminNotes` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `translation_requests_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `user_accounts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`fullName` varchar(255) NOT NULL,
	`email` varchar(320) NOT NULL,
	`passwordHash` varchar(255) NOT NULL,
	`emailVerified` boolean NOT NULL DEFAULT false,
	`verificationToken` varchar(128),
	`verificationExpiresAt` timestamp,
	`passwordResetToken` varchar(128),
	`passwordResetExpiresAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`lastLoginAt` timestamp,
	CONSTRAINT `user_accounts_id` PRIMARY KEY(`id`),
	CONSTRAINT `user_accounts_email_unique` UNIQUE(`email`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` int AUTO_INCREMENT NOT NULL,
	`openId` varchar(64) NOT NULL,
	`name` text,
	`email` varchar(320),
	`loginMethod` varchar(64),
	`role` enum('user','admin','translator') NOT NULL DEFAULT 'user',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`lastSignedIn` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `users_openId_unique` UNIQUE(`openId`)
);
--> statement-breakpoint
CREATE TABLE `case_activity_logs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`caseId` int NOT NULL,
	`actorRole` enum('candidate','admin','system') NOT NULL,
	`actorId` int,
	`actionType` varchar(100) NOT NULL,
	`entityType` varchar(100) NOT NULL,
	`entityId` varchar(100),
	`description` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `case_activity_logs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `case_admin_notes` (
	`id` int AUTO_INCREMENT NOT NULL,
	`caseId` int NOT NULL,
	`adminId` int,
	`note` text NOT NULL,
	`isPrivate` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `case_admin_notes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `case_applicants` (
	`id` int AUTO_INCREMENT NOT NULL,
	`caseId` int NOT NULL,
	`relationshipType` varchar(80) NOT NULL DEFAULT 'principal',
	`fullName` varchar(255) NOT NULL,
	`dateOfBirth` date,
	`nationality` varchar(100),
	`passportNumber` varchar(64),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `case_applicants_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `case_documents` (
	`id` int AUTO_INCREMENT NOT NULL,
	`caseId` int NOT NULL,
	`candidateId` int,
	`legacyCandidateFileId` int,
	`documentType` varchar(100) NOT NULL,
	`fileName` varchar(255) NOT NULL,
	`fileKey` varchar(512),
	`mimeType` varchar(100),
	`fileSizeBytes` int,
	`uploadedByRole` enum('candidate','admin','agency') NOT NULL,
	`reviewStatus` enum('received','pending','approved','rejected','correction_required') NOT NULL DEFAULT 'received',
	`reviewNote` text,
	`versionNo` int NOT NULL DEFAULT 1,
	`uploadedAt` timestamp NOT NULL DEFAULT (now()),
	`reviewedAt` timestamp,
	CONSTRAINT `case_documents_id` PRIMARY KEY(`id`),
	CONSTRAINT `case_documents_legacyCandidateFileId_unique` UNIQUE(`legacyCandidateFileId`)
);
--> statement-breakpoint
CREATE TABLE `case_status_history` (
	`id` int AUTO_INCREMENT NOT NULL,
	`caseId` int NOT NULL,
	`oldStatus` varchar(80),
	`newStatus` varchar(80) NOT NULL,
	`changedByRole` enum('candidate','admin','system') NOT NULL,
	`changedById` int,
	`comment` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `case_status_history_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `case_tasks` (
	`id` int AUTO_INCREMENT NOT NULL,
	`caseId` int NOT NULL,
	`title` varchar(255) NOT NULL,
	`description` text,
	`assignedAdminId` int,
	`dueAt` timestamp,
	`taskStatus` enum('open','in_progress','completed','cancelled') NOT NULL DEFAULT 'open',
	`createdByAdminId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `case_tasks_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `cases` (
	`id` int AUTO_INCREMENT NOT NULL,
	`caseNumber` varchar(32) NOT NULL,
	`candidateId` int,
	`legacyApplicationId` int,
	`legacyAgencyDossierId` int,
	`sourceChannel` enum('online','agency_manual','whatsapp','email') NOT NULL,
	`countryTarget` varchar(100),
	`caseType` varchar(80),
	`visaType` varchar(100),
	`currentStatus` varchar(80) NOT NULL DEFAULT 'nouveau',
	`assignedAdminId` int,
	`priority` enum('low','normal','high','urgent') NOT NULL DEFAULT 'normal',
	`labelsJson` text,
	`dueAt` timestamp,
	`openedAt` timestamp,
	`closedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `cases_id` PRIMARY KEY(`id`),
	CONSTRAINT `cases_caseNumber_unique` UNIQUE(`caseNumber`),
	CONSTRAINT `cases_legacyApplicationId_unique` UNIQUE(`legacyApplicationId`),
	CONSTRAINT `cases_legacyAgencyDossierId_unique` UNIQUE(`legacyAgencyDossierId`)
);
--> statement-breakpoint
CREATE TABLE `client_notifications` (
	`id` int AUTO_INCREMENT NOT NULL,
	`candidateId` int NOT NULL,
	`caseId` int,
	`type` varchar(80) NOT NULL,
	`title` varchar(255) NOT NULL,
	`body` text NOT NULL,
	`actionUrl` varchar(512),
	`isRead` boolean NOT NULL DEFAULT false,
	`isArchived` boolean NOT NULL DEFAULT false,
	`emailSentAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `client_notifications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `document_requirements` (
	`id` int AUTO_INCREMENT NOT NULL,
	`caseId` int NOT NULL,
	`documentType` varchar(100) NOT NULL,
	`isRequired` boolean NOT NULL DEFAULT true,
	`status` enum('pending','received','approved','rejected','waived') NOT NULL DEFAULT 'pending',
	`dueAt` timestamp,
	`requestedAt` timestamp NOT NULL DEFAULT (now()),
	`validatedAt` timestamp,
	`rejectedAt` timestamp,
	`adminComment` text,
	CONSTRAINT `document_requirements_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `evaluation_bilan_versions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`applicationId` int NOT NULL,
	`versionNumber` int NOT NULL,
	`contentJson` text NOT NULL,
	`reportHtml` text NOT NULL,
	`createdByAdminAccountId` int NOT NULL,
	`requiresSecondApproval` boolean NOT NULL DEFAULT false,
	`approvalStatus` enum('draft','pending','approved','rejected','sent') NOT NULL DEFAULT 'draft',
	`approvedByAdminAccountId` int,
	`approvalComment` text,
	`approvedAt` timestamp,
	`pdfKey` varchar(512),
	`pdfUrl` varchar(512),
	`sentAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `evaluation_bilan_versions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `procedure_checklist_progress` (
	`id` int AUTO_INCREMENT NOT NULL,
	`dossierKey` varchar(64) NOT NULL,
	`candidateId` int NOT NULL,
	`destination` varchar(100),
	`visaType` varchar(100),
	`completedStepIds` text NOT NULL,
	`updatedByRole` enum('candidate','admin','system') NOT NULL DEFAULT 'candidate',
	`updatedById` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `procedure_checklist_progress_id` PRIMARY KEY(`id`),
	CONSTRAINT `procedure_checklist_progress_dossierKey_unique` UNIQUE(`dossierKey`)
);
--> statement-breakpoint
CREATE TABLE `procedure_reminder_templates` (
	`id` int AUTO_INCREMENT NOT NULL,
	`procedureType` varchar(80) NOT NULL,
	`subject` varchar(255) NOT NULL,
	`body` text NOT NULL,
	`updatedByAdminId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `procedure_reminder_templates_id` PRIMARY KEY(`id`),
	CONSTRAINT `procedure_reminder_templates_procedureType_unique` UNIQUE(`procedureType`)
);
--> statement-breakpoint
CREATE TABLE `unified_client_request_history` (
	`id` int AUTO_INCREMENT NOT NULL,
	`requestId` int NOT NULL,
	`actionType` varchar(80) NOT NULL,
	`previousValue` varchar(120),
	`newValue` varchar(120),
	`comment` text,
	`actorAdminAccountId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `unified_client_request_history_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `unified_client_requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`sourceType` enum('application','evaluation','consultation','flight','insurance','translation','contact','agency_dossier','tourism','digital') NOT NULL,
	`sourceRecordId` int NOT NULL,
	`candidateId` int,
	`caseId` int,
	`displayReference` varchar(64) NOT NULL,
	`fullName` varchar(255) NOT NULL,
	`email` varchar(320) NOT NULL,
	`phone` varchar(50),
	`destination` varchar(100),
	`requestTypeLabel` varchar(120) NOT NULL,
	`workflowStatus` enum('new','qualifying','waiting_customer','documents_review','payment_review','processing','submitted','completed','closed','rejected') NOT NULL DEFAULT 'new',
	`priority` enum('low','normal','high','urgent') NOT NULL DEFAULT 'normal',
	`assignedAdminAccountId` int,
	`firstRespondedAt` timestamp,
	`dueAt` timestamp,
	`lastActivityAt` timestamp NOT NULL DEFAULT (now()),
	`closedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `unified_client_requests_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `managed_consular_portal_audit_logs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`portalId` int NOT NULL,
	`countryCode` varchar(120) NOT NULL,
	`action` enum('created','updated') NOT NULL,
	`summary` varchar(500) NOT NULL,
	`previousSnapshotJson` text,
	`nextSnapshotJson` text,
	`actorAdminId` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `managed_consular_portal_audit_logs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `managed_consular_portals` (
	`id` int AUTO_INCREMENT NOT NULL,
	`countryCode` varchar(120) NOT NULL,
	`countryName` varchar(160) NOT NULL,
	`officialPortalUrl` text,
	`officialPortalLabel` varchar(255),
	`officialVerifiedAt` varchar(80),
	`verificationStatus` enum('verifie','a_completer') NOT NULL DEFAULT 'a_completer',
	`verificationNote` text,
	`revalidateDueAt` timestamp,
	`lastRevalidationAlertAt` timestamp,
	`updatedByAdminId` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `managed_consular_portals_id` PRIMARY KEY(`id`),
	CONSTRAINT `managed_consular_portals_countryCode_unique` UNIQUE(`countryCode`)
);
--> statement-breakpoint
CREATE TABLE `saved_destination_comparisons` (
	`id` int AUTO_INCREMENT NOT NULL,
	`candidateId` int NOT NULL,
	`primaryDestinationId` varchar(180) NOT NULL,
	`secondaryDestinationId` varchar(180) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `saved_destination_comparisons_id` PRIMARY KEY(`id`),
	CONSTRAINT `saved_destination_comparisons_candidate_pair_unique` UNIQUE(`candidateId`,`primaryDestinationId`,`secondaryDestinationId`)
);
--> statement-breakpoint
CREATE TABLE `evisa_catalogue_audit_logs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`destinationId` int,
	`destinationSlug` varchar(100) NOT NULL,
	`action` varchar(32) NOT NULL,
	`summary` varchar(500) NOT NULL,
	`previousSnapshotJson` text,
	`nextSnapshotJson` text,
	`actorAdminId` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `evisa_catalogue_audit_logs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `managed_evisa_destinations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`slug` varchar(100) NOT NULL,
	`country` varchar(160) NOT NULL,
	`capital` varchar(160) NOT NULL,
	`flag` varchar(16) NOT NULL,
	`region` varchar(100) NOT NULL,
	`visaType` varchar(160) NOT NULL,
	`duration` varchar(160) NOT NULL,
	`delay` varchar(160) NOT NULL,
	`requirements` text NOT NULL,
	`fee` varchar(160) NOT NULL,
	`notes` text NOT NULL,
	`imageUrl` text,
	`officialPortalUrl` varchar(1000) NOT NULL,
	`officialPortalLabel` varchar(255) NOT NULL,
	`officialVerifiedAt` varchar(80) NOT NULL,
	`highlightsJson` text,
	`emblemsJson` text,
	`stepsJson` text,
	`isActive` boolean NOT NULL DEFAULT true,
	`createdByAdminId` int NOT NULL,
	`updatedByAdminId` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `managed_evisa_destinations_id` PRIMARY KEY(`id`),
	CONSTRAINT `managed_evisa_destinations_slug_unique` UNIQUE(`slug`)
);
--> statement-breakpoint
CREATE TABLE `external_link_checks` (
	`id` int AUTO_INCREMENT NOT NULL,
	`url` varchar(2000) NOT NULL,
	`label` varchar(255),
	`status` enum('pending','ok','broken','redirect','timeout','error') NOT NULL DEFAULT 'pending',
	`httpStatus` int,
	`responseMs` int,
	`errorMessage` varchar(1000),
	`checkedAt` timestamp,
	`createdByAdminId` int,
	`updatedByAdminId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `external_link_checks_id` PRIMARY KEY(`id`),
	CONSTRAINT `external_link_checks_url_unique` UNIQUE(`url`(512))
);
--> statement-breakpoint
CREATE TABLE `route_404_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`path` varchar(512) NOT NULL,
	`referrer` varchar(1000),
	`userAgent` varchar(512),
	`occurrenceCount` int NOT NULL DEFAULT 1,
	`lastSeenAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`firstSeenAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `route_404_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `site_404_config` (
	`id` int AUTO_INCREMENT NOT NULL,
	`title` varchar(180) NOT NULL DEFAULT 'Page introuvable',
	`message` text NOT NULL,
	`linksJson` text NOT NULL DEFAULT ('[]'),
	`isActive` int NOT NULL DEFAULT 1,
	`updatedByAdminId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `site_404_config_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `admin_text_template_audit_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`templateId` int NOT NULL,
	`templateName` varchar(120) NOT NULL,
	`scope` enum('candidate_message','evaluation_message','general','employer_message','university_message') NOT NULL,
	`language` enum('fr','en') NOT NULL,
	`action` enum('created','updated','deleted') NOT NULL,
	`actorAdminId` int NOT NULL,
	`contentFingerprint` varchar(64) NOT NULL,
	`reason` varchar(500),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `admin_text_template_audit_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `admin_text_templates` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(120) NOT NULL,
	`scope` enum('candidate_message','evaluation_message','general','employer_message','university_message') NOT NULL DEFAULT 'general',
	`language` enum('fr','en') NOT NULL DEFAULT 'fr',
	`contentHtml` text NOT NULL,
	`contentText` text NOT NULL,
	`createdByAdminId` int NOT NULL,
	`updatedByAdminId` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `admin_text_templates_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `footer_engagement_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`surface` enum('footer_shortcut','footer_social') NOT NULL,
	`target_key` varchar(80) NOT NULL,
	`href` varchar(512) NOT NULL,
	`language` enum('fr','en') NOT NULL DEFAULT 'fr',
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `footer_engagement_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `newsletter_subscribers` (
	`id` int AUTO_INCREMENT NOT NULL,
	`email` varchar(320) NOT NULL,
	`language` varchar(2) NOT NULL DEFAULT 'fr',
	`consentGiven` boolean NOT NULL DEFAULT true,
	`subscribedAt` timestamp NOT NULL DEFAULT (now()),
	`unsubscribedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `newsletter_subscribers_id` PRIMARY KEY(`id`),
	CONSTRAINT `newsletter_subscribers_email_unique` UNIQUE(`email`)
);
--> statement-breakpoint
CREATE TABLE `partner_interactions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organization_id` int NOT NULL,
	`kind` enum('note','call','email','meeting','status_change','invitation','document') NOT NULL DEFAULT 'note',
	`summary` text NOT NULL,
	`follow_up_at` timestamp,
	`created_by_admin_id` int,
	`created_by_label` varchar(160),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `partner_interactions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `partner_invitations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organization_id` int NOT NULL,
	`email` varchar(320) NOT NULL,
	`full_name` varchar(255) NOT NULL,
	`collaboration_role` enum('reader','manager') NOT NULL DEFAULT 'reader',
	`permissions` text,
	`token_hash` varchar(128) NOT NULL,
	`expires_at` timestamp NOT NULL,
	`used_at` timestamp,
	`revoked_at` timestamp,
	`created_by_admin_id` int,
	`created_by_account_id` int,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `partner_invitations_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_partner_invitations_token` UNIQUE(`token_hash`)
);
--> statement-breakpoint
CREATE TABLE `partner_profiles` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organization_id` int NOT NULL,
	`category` enum('employer','recruiter','placement_agency') NOT NULL DEFAULT 'employer',
	`relationship_status` enum('prospect','contacted','in_verification','validated','active','suspended') NOT NULL DEFAULT 'prospect',
	`primary_contact_name` varchar(255),
	`primary_contact_email` varchar(320),
	`primary_contact_phone` varchar(64),
	`primary_contact_role` varchar(160),
	`specialties` text,
	`operating_countries` text,
	`owner_admin_id` int,
	`owner_admin_label` varchar(160),
	`next_follow_up_at` timestamp,
	`public_display_consent` boolean NOT NULL DEFAULT false,
	`public_display_consented_at` timestamp,
	`mandate_company` varchar(255),
	`mandate_confidential` boolean NOT NULL DEFAULT false,
	`internal_note` text,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `partner_profiles_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_partner_profiles_org` UNIQUE(`organization_id`)
);
--> statement-breakpoint
CREATE TABLE `partner_registration_extras` (
	`id` int AUTO_INCREMENT NOT NULL,
	`request_id` int NOT NULL,
	`category` enum('employer','recruiter','placement_agency') NOT NULL,
	`mandate_company` varchar(255),
	`mandate_confidential` boolean NOT NULL DEFAULT false,
	`authorization_doc_key` varchar(512),
	`authorization_doc_name` varchar(255),
	`authorization_doc_mime` varchar(64),
	`upload_token_hash` varchar(128),
	`upload_token_expires_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `partner_registration_extras_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_partner_registration_extras_request` UNIQUE(`request_id`)
);
--> statement-breakpoint
CREATE TABLE `partner_user_permissions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`account_id` int NOT NULL,
	`permissions` text NOT NULL,
	`updated_by_label` varchar(160),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `partner_user_permissions_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_partner_user_permissions_account` UNIQUE(`account_id`)
);
--> statement-breakpoint
CREATE TABLE `partnership_applications` (
	`id` int AUTO_INCREMENT NOT NULL,
	`kind` enum('travel_agency','individual') NOT NULL,
	`status` enum('submitted','in_review','protocol_issued','partner_signed','active','rejected','suspended') NOT NULL DEFAULT 'submitted',
	`contact_name` varchar(255) NOT NULL,
	`email` varchar(320) NOT NULL,
	`phone` varchar(50),
	`country` varchar(100) NOT NULL,
	`city` varchar(120),
	`company_name` varchar(255),
	`representative_role` varchar(160),
	`legal_registration` varchar(120),
	`tax_id` varchar(80),
	`licence_number` varchar(120),
	`website` varchar(255),
	`years_active` int,
	`channels` varchar(255),
	`volume_band` varchar(10),
	`message` text,
	`consent_privacy_at` timestamp NOT NULL,
	`code_of_conduct_at` timestamp NOT NULL,
	`source_ip` varchar(64),
	`admin_note` text,
	`rejection_reason` varchar(500),
	`commission_rate_bps` int,
	`term_months` int,
	`attribution_months` int,
	`payment_delay_days` int,
	`territory` varchar(200),
	`protocol_version` varchar(40),
	`protocol_text` mediumtext,
	`protocol_fingerprint` varchar(64),
	`protocol_issued_at` timestamp,
	`protocol_issued_by` varchar(320),
	`sign_token_hash` varchar(128),
	`sign_token_expires_at` timestamp,
	`partner_signed_at` timestamp,
	`partner_signature_name` varchar(255),
	`partner_signature_ip` varchar(64),
	`partner_signature_key` varchar(512),
	`partner_signed_pdf_key` varchar(512),
	`countersigned_at` timestamp,
	`countersigned_by` varchar(320),
	`final_pdf_key` varchar(512),
	`ambassador_id` int,
	`referral_code` varchar(16),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `partnership_applications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `partnership_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`application_id` int NOT NULL,
	`kind` varchar(40) NOT NULL,
	`summary` varchar(500) NOT NULL,
	`actor` varchar(320),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `partnership_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `partnership_payouts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`application_id` int NOT NULL,
	`period` varchar(7) NOT NULL,
	`amount_xaf` int NOT NULL,
	`payments_count` int NOT NULL,
	`reference` varchar(120),
	`method` varchar(60),
	`note` varchar(500),
	`paid_at` timestamp NOT NULL,
	`paid_by` varchar(320),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `partnership_payouts_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_partnership_payout_period` UNIQUE(`application_id`,`period`)
);
--> statement-breakpoint
CREATE TABLE `partnership_space_links` (
	`id` int AUTO_INCREMENT NOT NULL,
	`application_id` int NOT NULL,
	`token_hash` varchar(128) NOT NULL,
	`expires_at` timestamp NOT NULL,
	`revoked_at` timestamp,
	`last_used_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `partnership_space_links_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_partnership_space_token` UNIQUE(`token_hash`)
);
--> statement-breakpoint
CREATE TABLE `consent_records` (
	`id` int AUTO_INCREMENT NOT NULL,
	`subject_type` enum('candidate','partner_user') NOT NULL,
	`subject_id` int NOT NULL,
	`kind` varchar(60) NOT NULL,
	`version` varchar(32) NOT NULL,
	`granted` boolean NOT NULL,
	`source` varchar(40),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `consent_records_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `cvtheque_profiles` (
	`id` int AUTO_INCREMENT NOT NULL,
	`profile_id` int NOT NULL,
	`candidate_id` int NOT NULL,
	`job_title` varchar(160),
	`sector` varchar(160),
	`skills` text,
	`education_level` varchar(60),
	`experience_years` int,
	`languages` text,
	`availability` varchar(32),
	`destinations` text,
	`residence_country` varchar(120),
	`contract_types` text,
	`work_authorization` enum('none','other_country','application_in_progress','not_specified') NOT NULL DEFAULT 'not_specified',
	`visibility_state` enum('draft','pending_review','published','withdrawn','rejected') NOT NULL DEFAULT 'draft',
	`verification_levels` text,
	`search_text` text,
	`published_at` timestamp,
	`withdrawn_at` timestamp,
	`reviewed_at` timestamp,
	`reviewed_by_admin_id` int,
	`review_note` text,
	`next_review_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `cvtheque_profiles_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_cvtheque_profiles_profile` UNIQUE(`profile_id`)
);
--> statement-breakpoint
CREATE TABLE `data_processors` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(160) NOT NULL,
	`purpose` varchar(255) NOT NULL,
	`hosting_country` varchar(120),
	`data_categories` varchar(255) NOT NULL,
	`contract_basis` varchar(255),
	`safeguards_status` enum('unreviewed','reviewed','refused') NOT NULL DEFAULT 'unreviewed',
	`integration_enabled` boolean NOT NULL DEFAULT false,
	`notes` text,
	`reviewed_by_admin_id` int,
	`reviewed_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `data_processors_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_data_processors_name` UNIQUE(`name`)
);
--> statement-breakpoint
CREATE TABLE `document_transmissions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`candidate_id` int NOT NULL,
	`file_id` int NOT NULL,
	`file_label` varchar(255) NOT NULL,
	`purpose` varchar(500) NOT NULL,
	`recipient` varchar(255) NOT NULL,
	`issued_by_admin_id` int NOT NULL,
	`issued_by_label` varchar(160),
	`link_expires_at` timestamp NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `document_transmissions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `partner_selections` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organization_id` int NOT NULL,
	`account_id` int NOT NULL,
	`cvtheque_profile_id` int NOT NULL,
	`note` varchar(1000),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `partner_selections_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_partner_selections_account_profile` UNIQUE(`account_id`,`cvtheque_profile_id`)
);
--> statement-breakpoint
CREATE TABLE `privacy_audit_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`actor_type` enum('admin','employer','candidate','system') NOT NULL,
	`actor_id` int,
	`actor_label` varchar(160),
	`organization_id` int,
	`action` varchar(80) NOT NULL,
	`resource_type` varchar(60),
	`resource_id` varchar(120),
	`outcome` enum('success','denied','failure') NOT NULL DEFAULT 'success',
	`details` varchar(500),
	`ip_hash` varchar(64),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `privacy_audit_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `interview_requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organization_id` int NOT NULL,
	`requested_by_account_id` int NOT NULL,
	`cvtheque_profile_id` int NOT NULL,
	`need_id` int,
	`proposed_slots` varchar(500),
	`mode` enum('video','phone','onsite','undecided') NOT NULL DEFAULT 'undecided',
	`message` varchar(1000),
	`status` enum('received','accepted','candidate_confirmed','scheduled','done','declined','cancelled') NOT NULL DEFAULT 'received',
	`scheduled_at` timestamp,
	`admin_note` text,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `interview_requests_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `need_candidates` (
	`id` int AUTO_INCREMENT NOT NULL,
	`need_id` int NOT NULL,
	`cvtheque_profile_id` int NOT NULL,
	`origin` enum('employer','admin') NOT NULL DEFAULT 'employer',
	`status` enum('proposed','admin_review','candidate_contacted','candidate_interested','candidate_declined','presented','interview_requested','interview_scheduled','interview_done','employer_selected','employer_not_selected','closed') NOT NULL DEFAULT 'proposed',
	`employer_decision` enum('pending','selected','not_selected','on_hold') NOT NULL DEFAULT 'pending',
	`employer_comment` varchar(1000),
	`admin_note` text,
	`candidate_responded_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `need_candidates_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_need_candidates_pair` UNIQUE(`need_id`,`cvtheque_profile_id`)
);
--> statement-breakpoint
CREATE TABLE `partner_notifications` (
	`id` int AUTO_INCREMENT NOT NULL,
	`recipient_kind` enum('admin','organization','candidate') NOT NULL,
	`organization_id` int,
	`candidate_id` int,
	`kind` varchar(60) NOT NULL,
	`title` varchar(200) NOT NULL,
	`message` varchar(500) NOT NULL,
	`related_type` varchar(40),
	`related_id` int,
	`read_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `partner_notifications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `recruitment_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`subject_type` enum('need','need_candidate','interview') NOT NULL,
	`subject_id` int NOT NULL,
	`organization_id` int,
	`actor_type` enum('admin','employer','candidate','system') NOT NULL,
	`actor_label` varchar(160),
	`action` varchar(80) NOT NULL,
	`note` varchar(500),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `recruitment_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `recruitment_needs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organization_id` int NOT NULL,
	`created_by_account_id` int NOT NULL,
	`title` varchar(200) NOT NULL,
	`company_name` varchar(255),
	`beneficiary_confidential` boolean NOT NULL DEFAULT false,
	`missions` text NOT NULL,
	`country` varchar(120) NOT NULL,
	`work_location` varchar(200),
	`salary_gross` int,
	`salary_currency` varchar(8),
	`salary_period` enum('hour','month','year'),
	`contract_duration` varchar(120),
	`required_skills` text,
	`required_qualifications` text,
	`required_experience` varchar(300),
	`required_languages` varchar(300),
	`recognitions_required` text,
	`foreign_applications` enum('yes','no','tbc') NOT NULL DEFAULT 'tbc',
	`no_local_work_auth` enum('yes','no','tbc') NOT NULL DEFAULT 'tbc',
	`review_residence_countries` text,
	`intl_support` enum('yes','no','to_specify') NOT NULL DEFAULT 'to_specify',
	`intl_support_detail` text,
	`status` enum('received','under_review','verified','needs_info','closed','rejected') NOT NULL DEFAULT 'received',
	`admin_note` text,
	`verified_at` timestamp,
	`verified_by_admin_id` int,
	`related_cvtheque_profile_id` int,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `recruitment_needs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `evaluation_form_overrides` (
	`id` int AUTO_INCREMENT NOT NULL,
	`field_key` varchar(60) NOT NULL,
	`action` enum('hide','relabel','require','optional','add') NOT NULL,
	`project_kind` enum('travail','etudes','tourisme','evisa','immigration'),
	`program_id` varchar(80),
	`domain_id` varchar(40),
	`country_code` varchar(2),
	`payload` text,
	`note` varchar(300),
	`active` boolean NOT NULL DEFAULT true,
	`created_by_admin_id` int,
	`created_by_label` varchar(160),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `evaluation_form_overrides_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `candidate_placement_consents` (
	`id` int AUTO_INCREMENT NOT NULL,
	`candidate_id` int NOT NULL,
	`status` enum('granted','withdrawn') NOT NULL DEFAULT 'withdrawn',
	`pdf_share_consent` tinyint NOT NULL DEFAULT 0,
	`photo_share_consent` tinyint NOT NULL DEFAULT 0,
	`consented_at` timestamp,
	`withdrawn_at` timestamp,
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `candidate_placement_consents_id` PRIMARY KEY(`id`),
	CONSTRAINT `candidate_placement_consents_candidate_id_unique` UNIQUE(`candidate_id`)
);
--> statement-breakpoint
CREATE TABLE `placement_access_requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organization_type` enum('placement_partner','employer') NOT NULL,
	`legal_name` varchar(255) NOT NULL,
	`registration_number` varchar(120),
	`country` varchar(120) NOT NULL,
	`city` varchar(120),
	`website` varchar(320),
	`contact_full_name` varchar(255) NOT NULL,
	`contact_email` varchar(320) NOT NULL,
	`contact_phone` varchar(64) NOT NULL,
	`contact_role` varchar(160) NOT NULL,
	`sectors` varchar(255),
	`target_markets` varchar(255),
	`message` text NOT NULL,
	`status` enum('pending','under_review','approved','rejected') NOT NULL DEFAULT 'pending',
	`organization_id` int,
	`reviewed_at` timestamp,
	`reviewed_by_admin_id` int,
	`review_note` text,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `placement_access_requests_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `placement_candidate_profiles` (
	`id` int AUTO_INCREMENT NOT NULL,
	`candidate_id` int NOT NULL,
	`profile_code` varchar(48) NOT NULL,
	`summary` text NOT NULL,
	`target_destination` varchar(120) NOT NULL,
	`target_procedure` varchar(160) NOT NULL,
	`sector` varchar(160),
	`years_experience` varchar(32),
	`languages_summary` varchar(255),
	`summary_status` enum('draft','approved','rejected','needs_revalidation') NOT NULL DEFAULT 'draft',
	`summary_draft` text,
	`summary_pdf_key` varchar(512),
	`summary_fingerprint` varchar(128),
	`summary_review_note` text,
	`summary_validated_at` timestamp,
	`summary_validated_by_admin_id` int,
	`summary_updated_at` timestamp,
	`created_by_admin_id` int NOT NULL,
	`archived_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `placement_candidate_profiles_id` PRIMARY KEY(`id`),
	CONSTRAINT `placement_candidate_profiles_profile_code_unique` UNIQUE(`profile_code`)
);
--> statement-breakpoint
CREATE TABLE `placement_employer_accounts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organization_id` int NOT NULL,
	`full_name` varchar(255) NOT NULL,
	`email` varchar(320) NOT NULL,
	`password_hash` varchar(255) NOT NULL,
	`session_token_hash` varchar(128),
	`session_expires_at` timestamp,
	`status` enum('invited','active','suspended') NOT NULL DEFAULT 'invited',
	`collaboration_role` enum('reader','manager') NOT NULL DEFAULT 'reader',
	`created_by_admin_id` int NOT NULL,
	`last_login_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `placement_employer_accounts_id` PRIMARY KEY(`id`),
	CONSTRAINT `placement_employer_accounts_email_unique` UNIQUE(`email`)
);
--> statement-breakpoint
CREATE TABLE `placement_organizations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organization_type` enum('placement_partner','employer') NOT NULL,
	`legal_name` varchar(255) NOT NULL,
	`country` varchar(120) NOT NULL,
	`contact_email` varchar(320) NOT NULL,
	`verification_status` enum('pending','verified','suspended') NOT NULL DEFAULT 'pending',
	`verified_at` timestamp,
	`verified_by_admin_id` int,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `placement_organizations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `placement_profile_submissions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`profile_id` int NOT NULL,
	`organization_id` int NOT NULL,
	`status` enum('submitted','under_review','shortlisted','selected','not_selected','documents_requested','procedure_ready','withdrawn') NOT NULL DEFAULT 'submitted',
	`admin_pipeline_stage` enum('selected','contract_invitation','protocol_two','procedure_ready'),
	`contract_confirmed_at` timestamp,
	`invitation_confirmed_at` timestamp,
	`protocol_two_opened_at` timestamp,
	`submitted_by_admin_id` int NOT NULL,
	`submitted_at` timestamp NOT NULL DEFAULT (now()),
	`last_response_at` timestamp,
	`admin_note` text,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `placement_profile_submissions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `placement_submission_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`submission_id` int NOT NULL,
	`actor_type` enum('admin','employer','candidate','system') NOT NULL,
	`actor_id` int,
	`action` varchar(100) NOT NULL,
	`note` text,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `placement_submission_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `placement_employer_collaboration_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organization_id` int NOT NULL,
	`actor_employer_account_id` int NOT NULL,
	`actor_name` varchar(255) NOT NULL,
	`target_employer_account_id` int,
	`target_name` varchar(255),
	`action` varchar(100) NOT NULL,
	`share_id` int,
	`profile_code` varchar(48),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `placement_employer_collaboration_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `placement_employer_favorite_shares` (
	`id` int AUTO_INCREMENT NOT NULL,
	`source_favorite_id` int NOT NULL,
	`organization_id` int NOT NULL,
	`recipient_employer_account_id` int NOT NULL,
	`shared_by_employer_account_id` int NOT NULL,
	`revoked_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `placement_employer_favorite_shares_id` PRIMARY KEY(`id`),
	CONSTRAINT `uniq_favorite_share_recipient` UNIQUE(`source_favorite_id`,`recipient_employer_account_id`)
);
--> statement-breakpoint
CREATE TABLE `placement_employer_favorites` (
	`id` int AUTO_INCREMENT NOT NULL,
	`employer_account_id` int NOT NULL,
	`submission_id` int NOT NULL,
	`private_note` text,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `placement_employer_favorites_id` PRIMARY KEY(`id`),
	CONSTRAINT `uniq_employer_favorite_submission` UNIQUE(`employer_account_id`,`submission_id`)
);
--> statement-breakpoint
CREATE TABLE `placement_employer_notifications` (
	`id` int AUTO_INCREMENT NOT NULL,
	`organization_id` int NOT NULL,
	`recipient_employer_account_id` int NOT NULL,
	`actor_employer_account_id` int,
	`type` enum('favorite_shared','share_revoked','role_changed','collaborator_suspended','collaborator_reactivated') NOT NULL,
	`share_id` int,
	`message` varchar(500) NOT NULL,
	`read_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `placement_employer_notifications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `security_recovery_codes` (
	`id` int AUTO_INCREMENT NOT NULL,
	`actor_type` enum('admin','employer') NOT NULL,
	`actor_id` int NOT NULL,
	`code_hash` varchar(255) NOT NULL,
	`used_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `security_recovery_codes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `security_totp_factors` (
	`id` int AUTO_INCREMENT NOT NULL,
	`actor_type` enum('admin','employer') NOT NULL,
	`actor_id` int NOT NULL,
	`secret_ciphertext` text NOT NULL,
	`enabled` boolean NOT NULL DEFAULT false,
	`enrolled_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `security_totp_factors_id` PRIMARY KEY(`id`),
	CONSTRAINT `uniq_totp_actor` UNIQUE(`actor_type`,`actor_id`)
);
--> statement-breakpoint
CREATE TABLE `country_pathways` (
	`id` int AUTO_INCREMENT NOT NULL,
	`country_code` varchar(2) NOT NULL,
	`pathway` enum('work','study','visit') NOT NULL,
	`coverage` enum('named','to_document','not_offered') NOT NULL DEFAULT 'to_document',
	`summary` text,
	`status` enum('draft','needs_review','published','retired') NOT NULL DEFAULT 'needs_review',
	`schema_version` int NOT NULL DEFAULT 1,
	`checked_at` timestamp,
	`checked_by_admin_id` int,
	`checked_by_label` varchar(160),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `country_pathways_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_country_pathways_country_pathway` UNIQUE(`country_code`,`pathway`)
);
--> statement-breakpoint
CREATE TABLE `country_sources` (
	`id` int AUTO_INCREMENT NOT NULL,
	`country_code` varchar(2) NOT NULL,
	`pathway` enum('work','study','visit') NOT NULL,
	`label` varchar(200) NOT NULL,
	`url` varchar(600) NOT NULL,
	`authority` enum('immigration','embassy','ministry','education','employment','other') NOT NULL DEFAULT 'other',
	`status` enum('verified','needs_review','missing') NOT NULL DEFAULT 'needs_review',
	`note` varchar(300),
	`checked_at` timestamp,
	`checked_by_admin_id` int,
	`checked_by_label` varchar(160),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `country_sources_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `country_visa_programs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`country_code` varchar(2) NOT NULL,
	`pathway` enum('work','study','visit') NOT NULL,
	`program_ref` varchar(80),
	`official_name` varchar(200) NOT NULL,
	`name_fr` varchar(200),
	`legal_basis` varchar(300),
	`route_type` enum('employer','qualified','transfer','seasonal','jobseeker','quota','points'),
	`offer_required` enum('yes','no','depends'),
	`sponsor_licence_required` boolean,
	`labour_market_test` boolean,
	`salary_note` text,
	`duration_note` text,
	`renewable` boolean,
	`family_allowed` boolean,
	`residence_path_note` text,
	`fees_note` text,
	`processing_note` text,
	`status` enum('draft','needs_review','published','retired') NOT NULL DEFAULT 'needs_review',
	`checked_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `country_visa_programs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `procedure_steps` (
	`id` int AUTO_INCREMENT NOT NULL,
	`program_id` int NOT NULL,
	`step_no` int NOT NULL,
	`actor` enum('employer','candidate','authority','agency','institution') NOT NULL,
	`title` varchar(200) NOT NULL,
	`description` text,
	`documents_json` json,
	`delay_note` varchar(300),
	`fee_note` varchar(300),
	`official_url` varchar(600),
	`status` enum('draft','needs_review','published','retired') NOT NULL DEFAULT 'needs_review',
	`checked_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `procedure_steps_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `study_application_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`application_id` int NOT NULL,
	`actor_type` enum('candidate','admin','system') NOT NULL,
	`actor_id` int,
	`action` varchar(80) NOT NULL,
	`note` varchar(1000),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `study_application_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `study_applications` (
	`id` int AUTO_INCREMENT NOT NULL,
	`candidate_id` int NOT NULL,
	`intake_id` int NOT NULL,
	`preference_rank` tinyint NOT NULL DEFAULT 1,
	`status` enum('submitted_to_agency','agency_review','documents_requested','submitted_to_institution','offer_conditional','offer_unconditional','deposit_paid','admission_letter_received','visa_phase','rejected','withdrawn') NOT NULL DEFAULT 'submitted_to_agency',
	`consent_text_version` varchar(20) NOT NULL,
	`consent_at` timestamp NOT NULL DEFAULT (now()),
	`candidate_note` varchar(1000),
	`admin_note` text,
	`institution_reference` varchar(120),
	`submitted_at` timestamp NOT NULL DEFAULT (now()),
	`last_status_at` timestamp NOT NULL DEFAULT (now()),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `study_applications_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_study_applications_candidate_intake` UNIQUE(`candidate_id`,`intake_id`)
);
--> statement-breakpoint
CREATE TABLE `study_institutions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`country_code` varchar(2) NOT NULL,
	`city` varchar(120),
	`name` varchar(255) NOT NULL,
	`institution_type` enum('university','college','business_school','language_school','vocational','other') NOT NULL DEFAULT 'university',
	`public_private` enum('public','private'),
	`accreditation_note` varchar(500),
	`admin_website` varchar(600),
	`agency_relation` enum('partner','listed') NOT NULL DEFAULT 'listed',
	`status` enum('draft','needs_review','published','retired') NOT NULL DEFAULT 'needs_review',
	`checked_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `study_institutions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `study_intakes` (
	`id` int AUTO_INCREMENT NOT NULL,
	`program_id` int NOT NULL,
	`label` varchar(120) NOT NULL,
	`start_date` date NOT NULL,
	`applications_open_at` date,
	`application_deadline` date,
	`documents_deadline` date,
	`availability` enum('open','closing_soon','closed','waitlist') NOT NULL DEFAULT 'open',
	`status` enum('draft','needs_review','published','retired') NOT NULL DEFAULT 'needs_review',
	`checked_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `study_intakes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `study_program_documents` (
	`program_id` int NOT NULL,
	`items` text NOT NULL,
	`updated_by` varchar(320),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `study_program_documents_program_id` PRIMARY KEY(`program_id`)
);
--> statement-breakpoint
CREATE TABLE `study_programs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`institution_id` int NOT NULL,
	`name` varchar(255) NOT NULL,
	`level` enum('language','certificate','diploma','bachelor','master','phd','vocational') NOT NULL DEFAULT 'bachelor',
	`field` varchar(160),
	`teaching_language` varchar(80),
	`duration_months` smallint,
	`mode` enum('on_site','hybrid') NOT NULL DEFAULT 'on_site',
	`admission_note` text,
	`language_note` varchar(500),
	`status` enum('draft','needs_review','published','retired') NOT NULL DEFAULT 'needs_review',
	`checked_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `study_programs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `study_tuition_fees` (
	`id` int AUTO_INCREMENT NOT NULL,
	`program_id` int NOT NULL,
	`academic_year` varchar(9) NOT NULL,
	`student_category` enum('international','local') NOT NULL DEFAULT 'international',
	`amount` decimal(12,2) NOT NULL,
	`currency` char(3) NOT NULL,
	`period` enum('year','semester','total') NOT NULL DEFAULT 'year',
	`application_fee` decimal(10,2),
	`extra_note` varchar(500),
	`source_note` varchar(500),
	`status` enum('draft','needs_review','published','retired') NOT NULL DEFAULT 'needs_review',
	`checked_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `study_tuition_fees_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `job_application_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`application_id` int NOT NULL,
	`actor_type` enum('candidate','admin','system') NOT NULL,
	`actor_id` int,
	`action` varchar(80) NOT NULL,
	`note` varchar(1000),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `job_application_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `job_applications` (
	`id` int AUTO_INCREMENT NOT NULL,
	`offer_id` int NOT NULL,
	`candidate_id` int NOT NULL,
	`status` enum('submitted','screening','documents_requested','shortlisted','interview','offer_sent','accepted','hired','rejected','withdrawn') NOT NULL DEFAULT 'submitted',
	`disclosure_level` tinyint NOT NULL DEFAULT 1,
	`precheck_json` json,
	`profile_snapshot_json` json,
	`cover_note` varchar(1000),
	`rejection_code` varchar(40),
	`admin_note` text,
	`consent_text_version` varchar(20) NOT NULL,
	`consent_at` timestamp NOT NULL DEFAULT (now()),
	`submitted_at` timestamp NOT NULL DEFAULT (now()),
	`last_status_at` timestamp NOT NULL DEFAULT (now()),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `job_applications_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_job_applications_offer_candidate` UNIQUE(`offer_id`,`candidate_id`)
);
--> statement-breakpoint
CREATE TABLE `job_offer_reports` (
	`id` int AUTO_INCREMENT NOT NULL,
	`offer_id` int NOT NULL,
	`reporter_candidate_id` int NOT NULL,
	`reason` enum('fees_requested','fake_offer','discrimination','illegal_content','wrong_info','other') NOT NULL,
	`details` varchar(1000),
	`status` enum('open','reviewing','upheld','dismissed') NOT NULL DEFAULT 'open',
	`handled_by_admin_id` int,
	`decision_note` varchar(1000),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `job_offer_reports_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_job_offer_reports_offer_reporter` UNIQUE(`offer_id`,`reporter_candidate_id`)
);
--> statement-breakpoint
CREATE TABLE `job_offers` (
	`id` int AUTO_INCREMENT NOT NULL,
	`reference` varchar(24) NOT NULL,
	`organization_id` int,
	`employer_name` varchar(255),
	`hide_employer_name` boolean NOT NULL DEFAULT false,
	`title` varchar(255) NOT NULL,
	`country_code` varchar(2) NOT NULL,
	`city` varchar(120),
	`domain_id` varchar(40),
	`program_ref` varchar(80),
	`visa_sponsorship` enum('employer_sponsors','employer_assists','candidate_handles') NOT NULL DEFAULT 'employer_assists',
	`contract_type` enum('cdi','cdd','seasonal','interim','internship','apprenticeship','freelance') NOT NULL DEFAULT 'cdi',
	`contract_months` smallint,
	`salary_min` decimal(12,2),
	`salary_max` decimal(12,2),
	`salary_currency` char(3),
	`salary_period` enum('hour','month','year'),
	`salary_visible` boolean NOT NULL DEFAULT false,
	`benefits` text,
	`languages_json` json,
	`diplomas_json` json,
	`experience_min_years` smallint,
	`start_date` date,
	`start_flexible` boolean NOT NULL DEFAULT true,
	`positions_count` smallint NOT NULL DEFAULT 1,
	`application_deadline` date,
	`description` text NOT NULL,
	`requirements` text,
	`status` enum('draft','in_moderation','published','closed','rejected','archived') NOT NULL DEFAULT 'draft',
	`moderation_note` text,
	`moderated_by_admin_id` int,
	`moderated_at` timestamp,
	`published_at` timestamp,
	`closed_at` timestamp,
	`close_reason` enum('filled','cancelled','expired','withdrawn_by_admin'),
	`version` int NOT NULL DEFAULT 1,
	`created_by_admin_id` int,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `job_offers_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_job_offers_reference` UNIQUE(`reference`)
);
--> statement-breakpoint
CREATE TABLE `stay_programs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`country_code` varchar(2) NOT NULL,
	`city` varchar(120),
	`title` varchar(255) NOT NULL,
	`category` enum('discovery','family_visit','events','language_stay','wellness','business_visit','other') NOT NULL DEFAULT 'discovery',
	`summary` varchar(500) NOT NULL,
	`description` text NOT NULL,
	`duration_days_min` smallint,
	`duration_days_max` smallint,
	`season_note` varchar(300),
	`included_note` varchar(1000),
	`visa_note` varchar(1000),
	`price_from` decimal(12,2),
	`price_currency` char(3),
	`price_basis` varchar(80),
	`price_source_note` varchar(500),
	`price_checked_at` timestamp,
	`provider_note` varchar(500),
	`status` enum('draft','needs_review','published','retired') NOT NULL DEFAULT 'needs_review',
	`checked_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `stay_programs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `stay_request_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`request_id` int NOT NULL,
	`actor_type` enum('candidate','admin','system') NOT NULL,
	`actor_id` int,
	`action` varchar(80) NOT NULL,
	`note` varchar(1000),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `stay_request_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `stay_requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`candidate_id` int NOT NULL,
	`program_id` int NOT NULL,
	`preferred_start` date,
	`travelers` tinyint NOT NULL DEFAULT 1,
	`status` enum('requested','quote_prepared','confirmed','declined','cancelled') NOT NULL DEFAULT 'requested',
	`consent_text_version` varchar(20) NOT NULL,
	`consent_at` timestamp NOT NULL DEFAULT (now()),
	`candidate_note` varchar(1000),
	`admin_note` text,
	`submitted_at` timestamp NOT NULL DEFAULT (now()),
	`last_status_at` timestamp NOT NULL DEFAULT (now()),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `stay_requests_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_stay_requests_candidate_program` UNIQUE(`candidate_id`,`program_id`)
);
--> statement-breakpoint
CREATE TABLE `bilan_templates` (
	`id` int AUTO_INCREMENT NOT NULL,
	`profile` varchar(40) NOT NULL,
	`name` varchar(120) NOT NULL,
	`version` int NOT NULL DEFAULT 1,
	`body_html` mediumtext NOT NULL,
	`created_by` varchar(160),
	`archived_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `bilan_templates_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_bilan_templates_version` UNIQUE(`profile`,`name`,`version`)
);
--> statement-breakpoint
CREATE TABLE `candidate_login_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`candidate_id` int NOT NULL,
	`device_hash` char(64) NOT NULL,
	`device_label` varchar(120),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `candidate_login_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `candidate_notification_prefs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`candidate_id` int NOT NULL,
	`email_enabled` tinyint NOT NULL DEFAULT 1,
	`whatsapp_opt_in` tinyint,
	`whatsapp_consented_at` timestamp,
	`quiet_from` tinyint,
	`quiet_to` tinyint,
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `candidate_notification_prefs_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_candidate_notification_prefs` UNIQUE(`candidate_id`)
);
--> statement-breakpoint
CREATE TABLE `case_next_actions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`candidate_id` int NOT NULL,
	`action` varchar(300) NOT NULL,
	`owner_admin_id` int,
	`owner_label` varchar(160),
	`due_on` date,
	`status` enum('open','done','cancelled') NOT NULL DEFAULT 'open',
	`candidate_visible` tinyint NOT NULL DEFAULT 0,
	`candidate_text` varchar(300),
	`done_at` timestamp,
	`created_by` varchar(160),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `case_next_actions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `case_outcomes` (
	`id` int AUTO_INCREMENT NOT NULL,
	`candidate_id` int NOT NULL,
	`destination` varchar(100) NOT NULL,
	`visa_type` varchar(100) NOT NULL,
	`outcome` enum('accepted','refused','withdrawn') NOT NULL,
	`decided_on` date,
	`refusal_reason` varchar(300),
	`recorded_by` varchar(160) NOT NULL,
	`voided_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `case_outcomes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `content_reviews` (
	`id` int AUTO_INCREMENT NOT NULL,
	`page_path` varchar(190) NOT NULL,
	`reviewed_at` timestamp NOT NULL DEFAULT (now()),
	`reviewed_by` varchar(160) NOT NULL,
	`note` varchar(300),
	CONSTRAINT `content_reviews_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_content_reviews_path` UNIQUE(`page_path`)
);
--> statement-breakpoint
CREATE TABLE `content_updates` (
	`id` int AUTO_INCREMENT NOT NULL,
	`title` varchar(160) NOT NULL,
	`summary` varchar(600) NOT NULL,
	`page_path` varchar(190),
	`published` tinyint NOT NULL DEFAULT 0,
	`published_at` timestamp,
	`archived_at` timestamp,
	`created_by` varchar(160) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `content_updates_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `payment_schedule_items` (
	`id` int AUTO_INCREMENT NOT NULL,
	`candidate_id` int NOT NULL,
	`label` varchar(160) NOT NULL,
	`amount` int NOT NULL,
	`currency` char(3) NOT NULL DEFAULT 'XAF',
	`due_on` date NOT NULL,
	`status` enum('pending','paid','waived','cancelled') NOT NULL DEFAULT 'pending',
	`paid_on` date,
	`note` varchar(300),
	`recorded_by` varchar(160),
	`created_by` varchar(160),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `payment_schedule_items_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `remote_acknowledgements` (
	`id` int AUTO_INCREMENT NOT NULL,
	`candidate_id` int NOT NULL,
	`title` varchar(200) NOT NULL,
	`body_text` text NOT NULL,
	`body_hash` char(64) NOT NULL,
	`status` enum('pending','accepted','declined','cancelled') NOT NULL DEFAULT 'pending',
	`typed_name` varchar(255),
	`decline_reason` varchar(500),
	`answered_at` timestamp,
	`ip_hash` char(64),
	`created_by` varchar(160),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `remote_acknowledgements_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `remote_slots` (
	`id` int AUTO_INCREMENT NOT NULL,
	`starts_at` timestamp NOT NULL,
	`duration_min` smallint NOT NULL DEFAULT 30,
	`channel` enum('video','whatsapp','phone') NOT NULL DEFAULT 'video',
	`join_url` varchar(500),
	`topic` varchar(200),
	`status` enum('open','booked','done','cancelled','no_show') NOT NULL DEFAULT 'open',
	`candidate_id` int,
	`candidate_note` varchar(500),
	`booked_at` timestamp,
	`reminder_sent_at` timestamp,
	`minutes_text` text,
	`created_by` varchar(160),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `remote_slots_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `satisfaction_responses` (
	`id` int AUTO_INCREMENT NOT NULL,
	`candidate_id` int NOT NULL,
	`milestone` varchar(40) NOT NULL,
	`score` tinyint NOT NULL,
	`comment` varchar(500),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `satisfaction_responses_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `sensitive_action_requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`action` enum('deactivate') NOT NULL DEFAULT 'deactivate',
	`candidate_id` int NOT NULL,
	`reason` varchar(500) NOT NULL,
	`requested_by_admin_id` int NOT NULL,
	`requested_by_label` varchar(160) NOT NULL,
	`status` enum('pending','approved','rejected') NOT NULL DEFAULT 'pending',
	`decided_by_label` varchar(160),
	`decision_note` varchar(500),
	`decided_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `sensitive_action_requests_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `bilan_auto_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`runId` int,
	`evaluationId` int NOT NULL,
	`actor` varchar(320) NOT NULL,
	`action` varchar(64) NOT NULL,
	`detail` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `bilan_auto_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `bilan_auto_outbox` (
	`id` int AUTO_INCREMENT NOT NULL,
	`runId` int NOT NULL,
	`dedupKey` varchar(191) NOT NULL,
	`channel` varchar(16) NOT NULL,
	`recipient` varchar(320) NOT NULL,
	`kind` varchar(32) NOT NULL,
	`state` varchar(24) NOT NULL DEFAULT 'pending',
	`attempts` int NOT NULL DEFAULT 0,
	`providerMessageId` varchar(191),
	`lastError` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `bilan_auto_outbox_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_bilan_auto_outbox_dedup` UNIQUE(`dedupKey`)
);
--> statement-breakpoint
CREATE TABLE `bilan_auto_runs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`evaluationId` int NOT NULL,
	`candidateId` int,
	`dossierRef` varchar(64),
	`submissionId` varchar(64) NOT NULL,
	`inputVersion` varchar(64) NOT NULL,
	`rubricVersion` varchar(40) NOT NULL,
	`promptVersion` varchar(40) NOT NULL,
	`model` varchar(80),
	`idempotencyKey` varchar(191) NOT NULL,
	`mode` varchar(24) NOT NULL,
	`state` varchar(32) NOT NULL,
	`attempts` int NOT NULL DEFAULT 0,
	`maxAttempts` int NOT NULL DEFAULT 4,
	`nextAttemptAt` timestamp,
	`lockedBy` varchar(80),
	`lockedAt` timestamp,
	`lastError` text,
	`outcome` varchar(2),
	`score` int,
	`scoreMax` int,
	`thresholdReached` boolean,
	`inputSnapshotJson` mediumtext NOT NULL,
	`factsJson` mediumtext,
	`scoreJson` mediumtext,
	`orientationsJson` mediumtext,
	`reportJson` mediumtext,
	`reportHash` varchar(64),
	`pdfKey` varchar(512),
	`complementJson` text,
	`previousJson` text,
	`flagsJson` text,
	`reviewStatus` varchar(16) NOT NULL DEFAULT 'none',
	`validatedBy` varchar(320),
	`validatedAt` timestamp,
	`publishedAt` timestamp,
	`notificationState` varchar(24) NOT NULL DEFAULT 'none',
	`supersededById` int,
	`costEurMilli` int,
	`tokensUsed` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `bilan_auto_runs_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_bilan_auto_runs_idempotency` UNIQUE(`idempotencyKey`)
);
--> statement-breakpoint
CREATE TABLE `bilan_auto_sources` (
	`id` int AUTO_INCREMENT NOT NULL,
	`country` varchar(80) NOT NULL,
	`kind` varchar(12) NOT NULL,
	`occupation` varchar(160) NOT NULL,
	`employer` varchar(160),
	`city` varchar(120),
	`amountMin` int,
	`amountMax` int,
	`currency` varchar(8),
	`period` varchar(24),
	`grossOrNet` varchar(8),
	`geography` varchar(120),
	`url` varchar(700) NOT NULL,
	`title` varchar(200) NOT NULL,
	`observedAt` varchar(10) NOT NULL,
	`remoteRecruiting` varchar(16) NOT NULL DEFAULT 'non_confirmee',
	`active` boolean NOT NULL DEFAULT true,
	`createdBy` varchar(320) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `bilan_auto_sources_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `bilan_auto_versions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`runId` int NOT NULL,
	`evaluationId` int NOT NULL,
	`versionNumber` int NOT NULL,
	`authorKind` varchar(10) NOT NULL,
	`author` varchar(320) NOT NULL,
	`reason` text,
	`status` varchar(12) NOT NULL,
	`baseVersion` int,
	`reportJson` mediumtext NOT NULL,
	`scoreJson` mediumtext,
	`sourcesJson` text,
	`reportHash` varchar(64) NOT NULL,
	`pdfKey` varchar(512),
	`publishedAt` timestamp,
	`publishedBy` varchar(320),
	`notifiedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `bilan_auto_versions_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_bilan_auto_versions_run_number` UNIQUE(`runId`,`versionNumber`)
);
--> statement-breakpoint
CREATE TABLE `data_coherence_log` (
	`id` int AUTO_INCREMENT NOT NULL,
	`batchId` varchar(40) NOT NULL,
	`tableName` varchar(60) NOT NULL,
	`rowId` int NOT NULL,
	`field` varchar(60) NOT NULL,
	`oldValue` text,
	`newValue` text,
	`actor` varchar(320) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`revertedAt` timestamp,
	CONSTRAINT `data_coherence_log_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `document_intake` (
	`id` int AUTO_INCREMENT NOT NULL,
	`source` varchar(20) NOT NULL,
	`refId` int NOT NULL,
	`evaluationId` int NOT NULL,
	`documentType` varchar(40) NOT NULL,
	`fileName` varchar(255) NOT NULL,
	`fileKey` varchar(512),
	`sha256` varchar(64) NOT NULL,
	`sizeBytes` int NOT NULL,
	`pages` int,
	`textChars` int NOT NULL DEFAULT 0,
	`kind` varchar(16) NOT NULL,
	`status` varchar(16) NOT NULL,
	`issuesJson` text,
	`expiresOn` varchar(10),
	`verification` varchar(16) NOT NULL DEFAULT 'non_verifie',
	`verificationNote` text,
	`verifiedBy` varchar(320),
	`verifiedAt` timestamp,
	`duplicateOf` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `document_intake_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `idx_admin_audit_created` ON `admin_audit_logs` (`createdAt`);--> statement-breakpoint
CREATE INDEX `idx_admin_audit_admin_created` ON `admin_audit_logs` (`adminAccountId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `idx_admin_audit_action_created` ON `admin_audit_logs` (`action`,`createdAt`);--> statement-breakpoint
CREATE INDEX `idx_ambassadors_referral_code` ON `ambassadors` (`referralCode`);--> statement-breakpoint
CREATE INDEX `candidate_access_recovery_events_request_idx` ON `candidate_access_recovery_events` (`requestId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `candidate_access_recovery_requests_status_idx` ON `candidate_access_recovery_requests` (`status`,`createdAt`);--> statement-breakpoint
CREATE INDEX `idx_destination_media_updated_at` ON `destination_media` (`updatedAt`);--> statement-breakpoint
CREATE INDEX `idx_document_clarification_events_request_created` ON `document_clarification_events` (`clarificationRequestId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `idx_document_clarification_events_candidate_created` ON `document_clarification_events` (`candidateId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `idx_document_clarifications_candidate_status` ON `document_clarification_requests` (`candidateId`,`status`,`createdAt`);--> statement-breakpoint
CREATE INDEX `idx_document_clarifications_status_created` ON `document_clarification_requests` (`status`,`createdAt`);--> statement-breakpoint
CREATE INDEX `idx_document_clarifications_candidate_due` ON `document_clarification_requests` (`candidateId`,`status`,`dueAt`);--> statement-breakpoint
CREATE INDEX `idx_evaluation_review_events_evaluation_created` ON `evaluation_review_events` (`evaluationId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `idx_evaluation_review_events_admin_created` ON `evaluation_review_events` (`adminEmail`,`createdAt`);--> statement-breakpoint
CREATE INDEX `idx_evaluation_validation_case_status` ON `evaluation_validation_cases` (`workflowStatus`,`updatedAt`);--> statement-breakpoint
CREATE INDEX `idx_evaluation_validation_changes_evaluation` ON `evaluation_validation_changes` (`evaluationId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `idx_flight_notifications_request` ON `flight_booking_notifications` (`requestId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `idx_flight_request_history_request` ON `flight_booking_request_history` (`requestId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `idx_flight_requests_status` ON `flight_booking_requests` (`status`);--> statement-breakpoint
CREATE INDEX `idx_flight_requests_assignee_status` ON `flight_booking_requests` (`assignedAgentEmail`,`status`);--> statement-breakpoint
CREATE INDEX `idx_flight_requests_candidate` ON `flight_booking_requests` (`candidateId`);--> statement-breakpoint
CREATE INDEX `idx_flight_loyalty_tier` ON `flight_loyalty_accounts` (`tier`);--> statement-breakpoint
CREATE INDEX `idx_flight_loyalty_candidate_created` ON `flight_loyalty_transactions` (`candidateId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `idx_flight_partner_quotes_request_active` ON `flight_partner_quotes` (`requestId`,`isActive`);--> statement-breakpoint
CREATE INDEX `idx_hotel_catalog_country_city_status` ON `hotel_catalog` (`country`,`city`,`verificationStatus`);--> statement-breakpoint
CREATE INDEX `idx_passport_scans_candidate` ON `passport_scan_requests` (`candidateId`);--> statement-breakpoint
CREATE INDEX `idx_passport_scans_status` ON `passport_scan_requests` (`scanStatus`);--> statement-breakpoint
CREATE INDEX `idx_passport_audit_document_created` ON `passport_verification_audits` (`documentId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `idx_passport_audit_admin_created` ON `passport_verification_audits` (`adminEmail`,`createdAt`);--> statement-breakpoint
CREATE INDEX `idx_tourism_service_requests_status_created` ON `tourism_service_requests` (`status`,`createdAt`);--> statement-breakpoint
CREATE INDEX `idx_tourism_service_requests_candidate_created` ON `tourism_service_requests` (`candidateId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `idx_case_activity_logs_case_created` ON `case_activity_logs` (`caseId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `idx_case_admin_notes_case_created` ON `case_admin_notes` (`caseId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `idx_case_applicants_case` ON `case_applicants` (`caseId`);--> statement-breakpoint
CREATE INDEX `idx_case_documents_case_status` ON `case_documents` (`caseId`,`reviewStatus`);--> statement-breakpoint
CREATE INDEX `idx_case_documents_candidate` ON `case_documents` (`candidateId`);--> statement-breakpoint
CREATE INDEX `idx_case_status_history_case_created` ON `case_status_history` (`caseId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `idx_case_tasks_assignee_status` ON `case_tasks` (`assignedAdminId`,`taskStatus`);--> statement-breakpoint
CREATE INDEX `idx_cases_candidate_status` ON `cases` (`candidateId`,`currentStatus`);--> statement-breakpoint
CREATE INDEX `idx_cases_assignee_status` ON `cases` (`assignedAdminId`,`currentStatus`);--> statement-breakpoint
CREATE INDEX `idx_client_notifications_candidate_read` ON `client_notifications` (`candidateId`,`isRead`);--> statement-breakpoint
CREATE INDEX `idx_document_requirements_case_status` ON `document_requirements` (`caseId`,`status`);--> statement-breakpoint
CREATE INDEX `idx_evaluation_bilan_versions_application` ON `evaluation_bilan_versions` (`applicationId`,`versionNumber`);--> statement-breakpoint
CREATE INDEX `idx_evaluation_bilan_versions_approval` ON `evaluation_bilan_versions` (`approvalStatus`,`createdAt`);--> statement-breakpoint
CREATE INDEX `idx_checklist_progress_candidate` ON `procedure_checklist_progress` (`candidateId`,`updatedAt`);--> statement-breakpoint
CREATE INDEX `idx_checklist_progress_destination` ON `procedure_checklist_progress` (`destination`,`visaType`);--> statement-breakpoint
CREATE INDEX `idx_unified_request_history_request` ON `unified_client_request_history` (`requestId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `idx_unified_request_source` ON `unified_client_requests` (`sourceType`,`sourceRecordId`);--> statement-breakpoint
CREATE INDEX `idx_unified_request_queue` ON `unified_client_requests` (`workflowStatus`,`assignedAdminAccountId`,`dueAt`);--> statement-breakpoint
CREATE INDEX `idx_unified_request_candidate` ON `unified_client_requests` (`candidateId`,`email`);--> statement-breakpoint
CREATE INDEX `external_link_checks_status_idx` ON `external_link_checks` (`status`);--> statement-breakpoint
CREATE INDEX `external_link_checks_checked_idx` ON `external_link_checks` (`checkedAt`);--> statement-breakpoint
CREATE INDEX `route_404_events_path_idx` ON `route_404_events` (`path`);--> statement-breakpoint
CREATE INDEX `route_404_events_last_seen_idx` ON `route_404_events` (`lastSeenAt`);--> statement-breakpoint
CREATE INDEX `admin_text_template_audit_template_idx` ON `admin_text_template_audit_events` (`templateId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `admin_text_template_audit_actor_idx` ON `admin_text_template_audit_events` (`actorAdminId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `admin_text_templates_scope_idx` ON `admin_text_templates` (`scope`);--> statement-breakpoint
CREATE INDEX `admin_text_templates_language_idx` ON `admin_text_templates` (`language`);--> statement-breakpoint
CREATE INDEX `admin_text_templates_updated_idx` ON `admin_text_templates` (`updatedAt`);--> statement-breakpoint
CREATE INDEX `footer_engagement_surface_created_idx` ON `footer_engagement_events` (`surface`,`created_at`);--> statement-breakpoint
CREATE INDEX `footer_engagement_target_created_idx` ON `footer_engagement_events` (`target_key`,`created_at`);--> statement-breakpoint
CREATE INDEX `newsletter_subscribers_active_idx` ON `newsletter_subscribers` (`unsubscribedAt`,`subscribedAt`);--> statement-breakpoint
CREATE INDEX `idx_partner_interactions_org` ON `partner_interactions` (`organization_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_partner_invitations_org` ON `partner_invitations` (`organization_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_partner_invitations_email` ON `partner_invitations` (`email`);--> statement-breakpoint
CREATE INDEX `idx_partner_profiles_status` ON `partner_profiles` (`relationship_status`,`next_follow_up_at`);--> statement-breakpoint
CREATE INDEX `idx_partnership_email_kind` ON `partnership_applications` (`email`,`kind`);--> statement-breakpoint
CREATE INDEX `idx_partnership_status` ON `partnership_applications` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_partnership_events_application` ON `partnership_events` (`application_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_partnership_space_application` ON `partnership_space_links` (`application_id`);--> statement-breakpoint
CREATE INDEX `idx_consent_records_subject` ON `consent_records` (`subject_type`,`subject_id`,`kind`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_cvtheque_profiles_state` ON `cvtheque_profiles` (`visibility_state`,`published_at`);--> statement-breakpoint
CREATE INDEX `idx_cvtheque_profiles_candidate` ON `cvtheque_profiles` (`candidate_id`);--> statement-breakpoint
CREATE INDEX `idx_document_transmissions_candidate` ON `document_transmissions` (`candidate_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_partner_selections_org` ON `partner_selections` (`organization_id`);--> statement-breakpoint
CREATE INDEX `idx_privacy_audit_created` ON `privacy_audit_events` (`created_at`);--> statement-breakpoint
CREATE INDEX `idx_privacy_audit_actor` ON `privacy_audit_events` (`actor_type`,`actor_id`,`action`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_privacy_audit_resource` ON `privacy_audit_events` (`resource_type`,`resource_id`);--> statement-breakpoint
CREATE INDEX `idx_interview_requests_org` ON `interview_requests` (`organization_id`,`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_interview_requests_profile` ON `interview_requests` (`cvtheque_profile_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_need_candidates_profile` ON `need_candidates` (`cvtheque_profile_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_partner_notifications_org` ON `partner_notifications` (`recipient_kind`,`organization_id`,`read_at`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_partner_notifications_candidate` ON `partner_notifications` (`recipient_kind`,`candidate_id`,`read_at`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_recruitment_events_subject` ON `recruitment_events` (`subject_type`,`subject_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_recruitment_needs_org` ON `recruitment_needs` (`organization_id`,`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_recruitment_needs_status` ON `recruitment_needs` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_evaluation_form_overrides_active` ON `evaluation_form_overrides` (`active`,`project_kind`,`program_id`);--> statement-breakpoint
CREATE INDEX `idx_placement_access_requests_status` ON `placement_access_requests` (`status`,`organization_type`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_placement_access_requests_email` ON `placement_access_requests` (`contact_email`,`status`);--> statement-breakpoint
CREATE INDEX `idx_placement_profiles_candidate` ON `placement_candidate_profiles` (`candidate_id`,`archived_at`);--> statement-breakpoint
CREATE INDEX `idx_placement_employer_org` ON `placement_employer_accounts` (`organization_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_placement_organizations_status` ON `placement_organizations` (`verification_status`,`organization_type`);--> statement-breakpoint
CREATE INDEX `idx_placement_submissions_org` ON `placement_profile_submissions` (`organization_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_placement_events_submission` ON `placement_submission_events` (`submission_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_collaboration_event_organization` ON `placement_employer_collaboration_events` (`organization_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_favorite_share_recipient` ON `placement_employer_favorite_shares` (`organization_id`,`recipient_employer_account_id`,`revoked_at`);--> statement-breakpoint
CREATE INDEX `idx_employer_favorites_account` ON `placement_employer_favorites` (`employer_account_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_employer_notification_recipient` ON `placement_employer_notifications` (`organization_id`,`recipient_employer_account_id`,`read_at`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_recovery_actor` ON `security_recovery_codes` (`actor_type`,`actor_id`,`used_at`);--> statement-breakpoint
CREATE INDEX `idx_country_pathways_status` ON `country_pathways` (`status`,`pathway`);--> statement-breakpoint
CREATE INDEX `idx_country_sources_country` ON `country_sources` (`country_code`,`pathway`);--> statement-breakpoint
CREATE INDEX `idx_country_visa_programs_country` ON `country_visa_programs` (`country_code`,`pathway`,`status`);--> statement-breakpoint
CREATE INDEX `idx_procedure_steps_program` ON `procedure_steps` (`program_id`,`step_no`);--> statement-breakpoint
CREATE INDEX `idx_study_application_events_app` ON `study_application_events` (`application_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_study_applications_status` ON `study_applications` (`status`,`last_status_at`);--> statement-breakpoint
CREATE INDEX `idx_study_institutions_country` ON `study_institutions` (`country_code`,`status`);--> statement-breakpoint
CREATE INDEX `idx_study_intakes_program` ON `study_intakes` (`program_id`,`status`,`start_date`);--> statement-breakpoint
CREATE INDEX `idx_study_programs_institution` ON `study_programs` (`institution_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_study_tuition_fees_program` ON `study_tuition_fees` (`program_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_job_application_events_app` ON `job_application_events` (`application_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_job_applications_status` ON `job_applications` (`status`,`last_status_at`);--> statement-breakpoint
CREATE INDEX `idx_job_applications_candidate` ON `job_applications` (`candidate_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_job_offer_reports_status` ON `job_offer_reports` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_job_offers_country_status` ON `job_offers` (`country_code`,`status`);--> statement-breakpoint
CREATE INDEX `idx_job_offers_org` ON `job_offers` (`organization_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_stay_programs_country` ON `stay_programs` (`country_code`,`status`);--> statement-breakpoint
CREATE INDEX `idx_stay_request_events_request` ON `stay_request_events` (`request_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_stay_requests_status` ON `stay_requests` (`status`,`last_status_at`);--> statement-breakpoint
CREATE INDEX `idx_bilan_templates_profile` ON `bilan_templates` (`profile`,`archived_at`);--> statement-breakpoint
CREATE INDEX `idx_candidate_login_events` ON `candidate_login_events` (`candidate_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_case_next_actions_queue` ON `case_next_actions` (`status`,`owner_admin_id`,`due_on`);--> statement-breakpoint
CREATE INDEX `idx_case_next_actions_candidate` ON `case_next_actions` (`candidate_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_case_outcomes_candidate` ON `case_outcomes` (`candidate_id`);--> statement-breakpoint
CREATE INDEX `idx_case_outcomes_stats` ON `case_outcomes` (`destination`,`visa_type`,`outcome`);--> statement-breakpoint
CREATE INDEX `idx_content_updates_published` ON `content_updates` (`published`,`archived_at`,`published_at`);--> statement-breakpoint
CREATE INDEX `idx_payment_schedule_candidate` ON `payment_schedule_items` (`candidate_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_payment_schedule_due` ON `payment_schedule_items` (`status`,`due_on`);--> statement-breakpoint
CREATE INDEX `idx_remote_ack_candidate` ON `remote_acknowledgements` (`candidate_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_remote_slots_start` ON `remote_slots` (`starts_at`,`status`);--> statement-breakpoint
CREATE INDEX `idx_remote_slots_candidate` ON `remote_slots` (`candidate_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_satisfaction_created` ON `satisfaction_responses` (`created_at`);--> statement-breakpoint
CREATE INDEX `idx_sensitive_requests_status` ON `sensitive_action_requests` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_sensitive_requests_candidate` ON `sensitive_action_requests` (`candidate_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_bilan_auto_events_run` ON `bilan_auto_events` (`runId`,`id`);--> statement-breakpoint
CREATE INDEX `idx_bilan_auto_outbox_state` ON `bilan_auto_outbox` (`state`,`id`);--> statement-breakpoint
CREATE INDEX `idx_bilan_auto_runs_state` ON `bilan_auto_runs` (`state`,`nextAttemptAt`);--> statement-breakpoint
CREATE INDEX `idx_bilan_auto_runs_evaluation` ON `bilan_auto_runs` (`evaluationId`,`id`);--> statement-breakpoint
CREATE INDEX `idx_bilan_auto_runs_candidate` ON `bilan_auto_runs` (`candidateId`,`id`);--> statement-breakpoint
CREATE INDEX `idx_bilan_auto_runs_review` ON `bilan_auto_runs` (`reviewStatus`,`state`);--> statement-breakpoint
CREATE INDEX `idx_bilan_auto_sources_country` ON `bilan_auto_sources` (`country`,`kind`,`active`);--> statement-breakpoint
CREATE INDEX `idx_bilan_auto_versions_evaluation` ON `bilan_auto_versions` (`evaluationId`,`id`);--> statement-breakpoint
CREATE INDEX `idx_data_coherence_log_batch` ON `data_coherence_log` (`batchId`,`id`);--> statement-breakpoint
CREATE INDEX `idx_document_intake_evaluation` ON `document_intake` (`evaluationId`,`id`);--> statement-breakpoint
CREATE INDEX `idx_document_intake_sha` ON `document_intake` (`sha256`);--> statement-breakpoint
CREATE INDEX `idx_document_intake_ref` ON `document_intake` (`source`,`refId`);