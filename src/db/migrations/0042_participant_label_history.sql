-- Participants are identified by ID. An unlink or correction can retain a label
-- while the previous assignment continues to reference its original participant.
DROP INDEX `service_participants_run_label_unique`;
--> statement-breakpoint
CREATE INDEX `service_participants_run_label_idx` ON `service_participants` (`service_run_id`,`display_label`);
--> statement-breakpoint
ALTER TABLE `service_participants` ADD COLUMN `review_only` integer NOT NULL DEFAULT 0;
