ALTER TABLE `bible_translations` ADD `language_tag` text;
--> statement-breakpoint
ALTER TABLE `bible_verses` ADD `normalized_text` text;
--> statement-breakpoint
ALTER TABLE `bible_verses` ADD `search_text` text;
