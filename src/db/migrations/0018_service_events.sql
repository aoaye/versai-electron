CREATE TABLE `service_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`plan_id` text,
	`title` text NOT NULL,
	`started_at` integer NOT NULL,
	`ended_at` integer,
	`start_source` text NOT NULL,
	`status` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `service_events` (
	`id` text PRIMARY KEY NOT NULL,
	`service_run_id` text NOT NULL,
	`sequence` integer NOT NULL,
	`event_type` text NOT NULL,
	`data_level` text NOT NULL,
	`source` text NOT NULL,
	`start_ms` integer NOT NULL,
	`end_ms` integer,
	`observed_at` integer NOT NULL,
	`confidence` real,
	`payload_json` text NOT NULL,
	`parent_event_id` text,
	`supersedes_event_id` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`service_run_id`) REFERENCES `service_runs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `service_events_run_sequence_unique` ON `service_events` (`service_run_id`,`sequence`);
--> statement-breakpoint
CREATE INDEX `service_events_run_start_ms_idx` ON `service_events` (`service_run_id`,`start_ms`);
