CREATE TABLE `service_plan_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`service_run_id` text NOT NULL,
	`plan_id` text,
	`items_json` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`service_run_id`) REFERENCES `service_runs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `service_plan_snapshots_run_unique` ON `service_plan_snapshots` (`service_run_id`);
--> statement-breakpoint
CREATE TABLE `plan_actual_alignment_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`service_run_id` text NOT NULL,
	`version` integer NOT NULL,
	`plan_snapshot_id` text NOT NULL,
	`timeline_version_id` text,
	`feature_id` text NOT NULL,
	`task_id` text NOT NULL,
	`config_version` text NOT NULL,
	`analysis_run_id` text,
	`status` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`service_run_id`) REFERENCES `service_runs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`plan_snapshot_id`) REFERENCES `service_plan_snapshots`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`timeline_version_id`) REFERENCES `service_timeline_versions`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`analysis_run_id`) REFERENCES `analysis_runs`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `plan_actual_alignment_versions_run_version_unique` ON `plan_actual_alignment_versions` (`service_run_id`,`version`);
--> statement-breakpoint
CREATE INDEX `plan_actual_alignment_versions_run_status_idx` ON `plan_actual_alignment_versions` (`service_run_id`,`status`);
--> statement-breakpoint
CREATE TABLE `plan_actual_alignment_pairs` (
	`id` text PRIMARY KEY NOT NULL,
	`alignment_version_id` text NOT NULL,
	`sequence` integer NOT NULL,
	`planned_item_id` text,
	`actual_occurrence_id` text,
	`observation` text NOT NULL,
	`confidence` real NOT NULL,
	`evidence_json` text NOT NULL,
	`planned_duration_us` integer,
	`actual_duration_us` integer,
	FOREIGN KEY (`alignment_version_id`) REFERENCES `plan_actual_alignment_versions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `plan_actual_alignment_pairs_version_sequence_unique` ON `plan_actual_alignment_pairs` (`alignment_version_id`,`sequence`);
--> statement-breakpoint
CREATE TABLE `plan_actual_alignment_overrides` (
	`id` text PRIMARY KEY NOT NULL,
	`service_run_id` text NOT NULL,
	`alignment_version_id` text NOT NULL,
	`kind` text NOT NULL,
	`target_pair_ids_json` text NOT NULL,
	`remapped_planned_item_id` text,
	`remapped_actual_occurrence_id` text,
	`note` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`service_run_id`) REFERENCES `service_runs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`alignment_version_id`) REFERENCES `plan_actual_alignment_versions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `plan_actual_alignment_overrides_run_idx` ON `plan_actual_alignment_overrides` (`service_run_id`,`created_at`);
--> statement-breakpoint
CREATE TABLE `plan_actual_alignment_conflicts` (
	`id` text PRIMARY KEY NOT NULL,
	`alignment_version_id` text NOT NULL,
	`override_id` text NOT NULL,
	`kind` text NOT NULL,
	`detail` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`alignment_version_id`) REFERENCES `plan_actual_alignment_versions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`override_id`) REFERENCES `plan_actual_alignment_overrides`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `plan_actual_alignment_conflicts_version_idx` ON `plan_actual_alignment_conflicts` (`alignment_version_id`);
