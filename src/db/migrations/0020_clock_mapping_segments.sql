CREATE TABLE `clock_mapping_segments` (
	`id` text PRIMARY KEY NOT NULL,
	`service_run_id` text NOT NULL,
	`version` integer NOT NULL,
	`source_kind` text NOT NULL,
	`source_id` text NOT NULL,
	`source_unit` text NOT NULL,
	`source_anchor` real NOT NULL,
	`service_us_anchor` integer NOT NULL,
	`rate` real,
	`sample_rate` real,
	`frame_rate` real,
	`drop_frame` integer,
	`offset_us` integer NOT NULL,
	`drift_estimate` real NOT NULL,
	`uncertainty_us` integer NOT NULL,
	`observation_start_us` integer NOT NULL,
	`observation_end_us` integer,
	`quality` real NOT NULL,
	`discontinuity_reason` text,
	`supersedes_segment_id` text,
	`created_at` integer NOT NULL,
	`closed_at` integer,
	FOREIGN KEY (`service_run_id`) REFERENCES `service_runs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `clock_mapping_segments_run_source_idx` ON `clock_mapping_segments` (`service_run_id`,`source_kind`,`source_id`);
--> statement-breakpoint
CREATE INDEX `clock_mapping_segments_run_open_idx` ON `clock_mapping_segments` (`service_run_id`,`observation_end_us`);
