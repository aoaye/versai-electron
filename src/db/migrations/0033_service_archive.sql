CREATE TABLE `archived_services` (
	`service_run_id` text PRIMARY KEY NOT NULL,
	`contract_version` integer NOT NULL,
	`lifecycle_state` text NOT NULL,
	`retention_json` text NOT NULL,
	`visibility_json` text NOT NULL,
	`deletion_generation` integer NOT NULL,
	`evidence_refs_json` text NOT NULL,
	`provenance_json` text NOT NULL,
	`tombstone_json` text,
	`reviewed_participant_refs_json` text NOT NULL,
	`archived_at` integer NOT NULL,
	`finalized_at` integer,
	`reopened_at` integer,
	`payload_json` text NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`service_run_id`) REFERENCES `service_runs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `archived_services_lifecycle_idx` ON `archived_services` (`lifecycle_state`);
--> statement-breakpoint
CREATE INDEX `archived_services_deletion_gen_idx` ON `archived_services` (`deletion_generation`);
--> statement-breakpoint
CREATE TABLE `archive_index_generations` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_version` text NOT NULL,
	`model_id` text NOT NULL,
	`chunk_profile_version` text NOT NULL,
	`status` text NOT NULL,
	`is_active` integer NOT NULL,
	`ready` integer NOT NULL,
	`row_count` integer NOT NULL,
	`checksum` text NOT NULL,
	`exact_matrix_built` integer NOT NULL,
	`exact_matrix_rows` integer NOT NULL,
	`dimension` integer NOT NULL,
	`quantization` text NOT NULL,
	`error_message` text,
	`built_at` integer,
	`activated_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `archive_index_generations_active_idx` ON `archive_index_generations` (`is_active`);
--> statement-breakpoint
CREATE INDEX `archive_index_generations_status_idx` ON `archive_index_generations` (`status`);
--> statement-breakpoint
CREATE TABLE `archive_chunks` (
	`id` text PRIMARY KEY NOT NULL,
	`generation_id` text NOT NULL,
	`service_run_id` text NOT NULL,
	`source_key` text NOT NULL,
	`source_record_id` text NOT NULL,
	`deletion_generation` integer NOT NULL,
	`ordinal` integer NOT NULL,
	`text` text NOT NULL,
	`search_text` text NOT NULL,
	`content_hash` text NOT NULL,
	`model_hash` text NOT NULL,
	`metadata_json` text NOT NULL,
	`vector_int8` blob,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`generation_id`) REFERENCES `archive_index_generations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`service_run_id`) REFERENCES `service_runs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `archive_chunks_gen_source_ordinal_unique` ON `archive_chunks` (`generation_id`,`source_key`,`service_run_id`,`source_record_id`,`ordinal`);
--> statement-breakpoint
CREATE INDEX `archive_chunks_generation_idx` ON `archive_chunks` (`generation_id`);
--> statement-breakpoint
CREATE INDEX `archive_chunks_run_source_idx` ON `archive_chunks` (`service_run_id`,`source_key`);
--> statement-breakpoint
CREATE INDEX `archive_chunks_content_hash_idx` ON `archive_chunks` (`content_hash`);
--> statement-breakpoint
CREATE TABLE `archive_ingest_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`service_run_id` text NOT NULL,
	`source_key` text NOT NULL,
	`deletion_generation` integer NOT NULL,
	`status` text NOT NULL,
	`source_hash` text NOT NULL,
	`checkpoint_json` text NOT NULL,
	`error_message` text,
	`generation_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`started_at` integer,
	`completed_at` integer,
	FOREIGN KEY (`service_run_id`) REFERENCES `service_runs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`generation_id`) REFERENCES `archive_index_generations`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `archive_ingest_jobs_idempotency_unique` ON `archive_ingest_jobs` (`service_run_id`,`source_key`,`deletion_generation`);
--> statement-breakpoint
CREATE INDEX `archive_ingest_jobs_status_idx` ON `archive_ingest_jobs` (`status`);
--> statement-breakpoint
CREATE VIRTUAL TABLE IF NOT EXISTS `archive_chunks_fts` USING fts5(
	chunk_id UNINDEXED,
	generation_id UNINDEXED,
	service_run_id UNINDEXED,
	source_key UNINDEXED,
	search_text,
	tokenize = 'porter unicode61'
);
