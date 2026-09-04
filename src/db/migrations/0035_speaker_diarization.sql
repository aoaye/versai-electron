CREATE TABLE `diarization_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`service_run_id` text NOT NULL,
	`recording_id` text NOT NULL,
	`version` integer NOT NULL,
	`status` text NOT NULL,
	`version_status` text NOT NULL,
	`profile_id` text NOT NULL,
	`feature_id` text NOT NULL,
	`task_id` text NOT NULL,
	`config_version` text NOT NULL,
	`analysis_run_id` text,
	`source_hashes_json` text NOT NULL,
	`failure_reason` text,
	`started_at` integer NOT NULL,
	`ended_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`service_run_id`) REFERENCES `service_runs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`analysis_run_id`) REFERENCES `analysis_runs`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `diarization_runs_run_version_unique` ON `diarization_runs` (`service_run_id`,`version`);
--> statement-breakpoint
CREATE INDEX `diarization_runs_run_status_idx` ON `diarization_runs` (`service_run_id`,`version_status`);
--> statement-breakpoint
CREATE INDEX `diarization_runs_recording_idx` ON `diarization_runs` (`recording_id`);
--> statement-breakpoint
CREATE TABLE `speaker_clusters` (
	`id` text PRIMARY KEY NOT NULL,
	`diarization_run_id` text NOT NULL,
	`label` text NOT NULL,
	`anonymous` integer NOT NULL DEFAULT 1,
	`source_turn_count` integer NOT NULL DEFAULT 0,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`diarization_run_id`) REFERENCES `diarization_runs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `speaker_clusters_run_idx` ON `speaker_clusters` (`diarization_run_id`);
--> statement-breakpoint
CREATE TABLE `speaker_turns` (
	`id` text PRIMARY KEY NOT NULL,
	`diarization_run_id` text NOT NULL,
	`service_run_id` text NOT NULL,
	`recording_id` text NOT NULL,
	`speaker_cluster_id` text,
	`source` text NOT NULL,
	`stale` integer NOT NULL DEFAULT 0,
	`transcript_segment_ids_json` text NOT NULL,
	`start_service_us` integer,
	`end_service_us` integer,
	`overlap` integer NOT NULL DEFAULT 0,
	`gap_after_us` integer,
	`confidence` real,
	`notes` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`diarization_run_id`) REFERENCES `diarization_runs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`service_run_id`) REFERENCES `service_runs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`speaker_cluster_id`) REFERENCES `speaker_clusters`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `speaker_turns_run_idx` ON `speaker_turns` (`diarization_run_id`);
--> statement-breakpoint
CREATE INDEX `speaker_turns_service_run_idx` ON `speaker_turns` (`service_run_id`);
--> statement-breakpoint
CREATE INDEX `speaker_turns_source_idx` ON `speaker_turns` (`diarization_run_id`,`source`);
