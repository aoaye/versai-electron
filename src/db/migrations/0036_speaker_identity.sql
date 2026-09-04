CREATE TABLE `persons` (
	`id` text PRIMARY KEY NOT NULL,
	`display_name` text NOT NULL,
	`role` text NOT NULL DEFAULT 'unspecified',
	`pronouns_hint` text,
	`notes` text,
	`status` text NOT NULL DEFAULT 'ACTIVE',
	`deletion_generation` integer NOT NULL DEFAULT 0,
	`merged_into_person_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`merged_into_person_id`) REFERENCES `persons`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `persons_status_idx` ON `persons` (`status`);
--> statement-breakpoint
CREATE INDEX `persons_deletion_generation_idx` ON `persons` (`deletion_generation`);
--> statement-breakpoint
CREATE TABLE `service_participants` (
	`id` text PRIMARY KEY NOT NULL,
	`service_run_id` text NOT NULL,
	`kind` text NOT NULL,
	`person_id` text,
	`display_label` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`service_run_id`) REFERENCES `service_runs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`person_id`) REFERENCES `persons`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `service_participants_run_idx` ON `service_participants` (`service_run_id`);
--> statement-breakpoint
CREATE INDEX `service_participants_person_idx` ON `service_participants` (`person_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `service_participants_run_label_unique` ON `service_participants` (`service_run_id`,`display_label`);
--> statement-breakpoint
CREATE TABLE `speaker_suggestions` (
	`id` text PRIMARY KEY NOT NULL,
	`service_run_id` text NOT NULL,
	`diarization_run_id` text NOT NULL,
	`speaker_cluster_id` text NOT NULL,
	`suggested_person_id` text NOT NULL,
	`origin` text NOT NULL,
	`confidence` real,
	`profile_version` text,
	`status` text NOT NULL DEFAULT 'PENDING',
	`accepted_assignment_id` text,
	`rejected_reason` text,
	`created_at` integer NOT NULL,
	`resolved_at` integer,
	FOREIGN KEY (`service_run_id`) REFERENCES `service_runs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`diarization_run_id`) REFERENCES `diarization_runs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`speaker_cluster_id`) REFERENCES `speaker_clusters`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`suggested_person_id`) REFERENCES `persons`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `speaker_suggestions_run_status_idx` ON `speaker_suggestions` (`service_run_id`,`status`);
--> statement-breakpoint
CREATE INDEX `speaker_suggestions_diarization_status_idx` ON `speaker_suggestions` (`diarization_run_id`,`status`);
--> statement-breakpoint
CREATE INDEX `speaker_suggestions_person_idx` ON `speaker_suggestions` (`suggested_person_id`);
--> statement-breakpoint
CREATE INDEX `speaker_suggestions_cluster_idx` ON `speaker_suggestions` (`speaker_cluster_id`);
--> statement-breakpoint
CREATE TABLE `speaker_assignments` (
	`id` text PRIMARY KEY NOT NULL,
	`service_run_id` text NOT NULL,
	`diarization_run_id` text NOT NULL,
	`service_participant_id` text NOT NULL,
	`scope` text NOT NULL,
	`speaker_cluster_id` text,
	`speaker_turn_id` text,
	`source` text NOT NULL,
	`accepted_from_suggestion_id` text,
	`supersedes_assignment_id` text,
	`reviewer_note_excerpt` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`service_run_id`) REFERENCES `service_runs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`diarization_run_id`) REFERENCES `diarization_runs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`service_participant_id`) REFERENCES `service_participants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`speaker_cluster_id`) REFERENCES `speaker_clusters`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`speaker_turn_id`) REFERENCES `speaker_turns`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`accepted_from_suggestion_id`) REFERENCES `speaker_suggestions`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`supersedes_assignment_id`) REFERENCES `speaker_assignments`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `speaker_assignments_run_idx` ON `speaker_assignments` (`service_run_id`);
--> statement-breakpoint
CREATE INDEX `speaker_assignments_diarization_idx` ON `speaker_assignments` (`diarization_run_id`);
--> statement-breakpoint
CREATE INDEX `speaker_assignments_participant_idx` ON `speaker_assignments` (`service_participant_id`);
--> statement-breakpoint
CREATE INDEX `speaker_assignments_cluster_idx` ON `speaker_assignments` (`speaker_cluster_id`);
--> statement-breakpoint
CREATE INDEX `speaker_assignments_turn_idx` ON `speaker_assignments` (`speaker_turn_id`);
--> statement-breakpoint
CREATE INDEX `speaker_assignments_supersedes_idx` ON `speaker_assignments` (`supersedes_assignment_id`);
--> statement-breakpoint
CREATE TABLE `voice_enrollment_consents` (
	`id` text PRIMARY KEY NOT NULL,
	`person_id` text NOT NULL,
	`purpose` text NOT NULL,
	`status` text NOT NULL DEFAULT 'GRANTED',
	`profile_version` text NOT NULL,
	`granted_at` integer NOT NULL,
	`revoked_at` integer,
	`expires_at` integer,
	`deletion_generation_on_revoke` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`person_id`) REFERENCES `persons`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `voice_enrollment_consents_person_idx` ON `voice_enrollment_consents` (`person_id`);
--> statement-breakpoint
CREATE INDEX `voice_enrollment_consents_status_idx` ON `voice_enrollment_consents` (`status`);
--> statement-breakpoint
CREATE TABLE `identity_deletion_generations` (
	`id` text PRIMARY KEY NOT NULL,
	`scope` text NOT NULL,
	`scope_id` text NOT NULL,
	`generation` integer NOT NULL,
	`cascade_targets_json` text NOT NULL,
	`reason` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `identity_deletion_generations_scope_generation_unique` ON `identity_deletion_generations` (`scope`,`scope_id`,`generation`);
--> statement-breakpoint
CREATE INDEX `identity_deletion_generations_scope_idx` ON `identity_deletion_generations` (`scope`,`scope_id`);
--> statement-breakpoint
CREATE INDEX `identity_deletion_generations_created_idx` ON `identity_deletion_generations` (`created_at`);
