CREATE TABLE `service_note_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`service_run_id` text NOT NULL,
	`version` integer NOT NULL,
	`status` text NOT NULL,
	`feature_id` text NOT NULL,
	`task_id` text NOT NULL,
	`config_version` text NOT NULL,
	`analysis_run_id` text,
	`document_json` text NOT NULL,
	`source_hashes_json` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`service_run_id`) REFERENCES `service_runs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`analysis_run_id`) REFERENCES `analysis_runs`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `service_note_versions_run_version_unique` ON `service_note_versions` (`service_run_id`,`version`);
--> statement-breakpoint
CREATE INDEX `service_note_versions_run_status_idx` ON `service_note_versions` (`service_run_id`,`status`);
--> statement-breakpoint
CREATE TABLE `service_note_overrides` (
	`id` text PRIMARY KEY NOT NULL,
	`service_run_id` text NOT NULL,
	`note_version_id` text NOT NULL,
	`kind` text NOT NULL,
	`target_section_id` text,
	`target_claim_id` text,
	`payload_json` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`service_run_id`) REFERENCES `service_runs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`note_version_id`) REFERENCES `service_note_versions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `service_note_overrides_run_idx` ON `service_note_overrides` (`service_run_id`,`created_at`);
--> statement-breakpoint
CREATE TABLE `service_note_conflicts` (
	`id` text PRIMARY KEY NOT NULL,
	`note_version_id` text NOT NULL,
	`override_id` text NOT NULL,
	`kind` text NOT NULL,
	`detail` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`note_version_id`) REFERENCES `service_note_versions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`override_id`) REFERENCES `service_note_overrides`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `service_note_conflicts_version_idx` ON `service_note_conflicts` (`note_version_id`);
