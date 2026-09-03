CREATE TABLE `transcript_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`service_run_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`model_id` text NOT NULL,
	`backend_id` text NOT NULL,
	`language` text,
	`policy_id` text NOT NULL,
	`retention_mode` text NOT NULL,
	`status` text NOT NULL,
	`started_at` integer NOT NULL,
	`ended_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`service_run_id`) REFERENCES `service_runs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `transcript_sessions_run_idx` ON `transcript_sessions` (`service_run_id`);
--> statement-breakpoint
CREATE TABLE `transcript_segments` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`service_run_id` text NOT NULL,
	`sequence` integer NOT NULL,
	`text` text NOT NULL,
	`content_hash` text NOT NULL,
	`start_service_us` integer,
	`end_service_us` integer,
	`hypothesis_window_start_ms` integer,
	`hypothesis_window_end_ms` integer,
	`language` text,
	`confidence` real,
	`supersedes_segment_id` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `transcript_sessions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`service_run_id`) REFERENCES `service_runs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `transcript_segments_session_sequence_unique` ON `transcript_segments` (`session_id`,`sequence`);
--> statement-breakpoint
CREATE INDEX `transcript_segments_run_seq_idx` ON `transcript_segments` (`service_run_id`,`sequence`);
--> statement-breakpoint
CREATE TABLE `analysis_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`service_run_id` text NOT NULL,
	`session_id` text,
	`feature_id` text NOT NULL,
	`task_id` text NOT NULL,
	`model_version` text,
	`runtime_version` text,
	`prompt_version` text,
	`schema_version` text,
	`config_version` text,
	`input_segment_sequence_start` integer,
	`input_segment_sequence_end` integer,
	`source_hashes_json` text NOT NULL,
	`status` text NOT NULL,
	`failure_reason` text,
	`started_at` integer NOT NULL,
	`ended_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`service_run_id`) REFERENCES `service_runs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`session_id`) REFERENCES `transcript_sessions`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `analysis_runs_run_idx` ON `analysis_runs` (`service_run_id`,`started_at`);
