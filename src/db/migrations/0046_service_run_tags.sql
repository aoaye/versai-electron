-- VRS-434: Persist optional operator-editable and SLM-suggested tags on service_runs.
ALTER TABLE `service_runs` ADD COLUMN `tags_json` text;
