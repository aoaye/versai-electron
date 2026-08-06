ALTER TABLE media ADD COLUMN is_favorite integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE slides ADD COLUMN is_favorite integer NOT NULL DEFAULT 0;
