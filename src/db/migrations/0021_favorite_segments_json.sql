ALTER TABLE `favorite_scriptures` ADD `segments_json` text;
--> statement-breakpoint
UPDATE `favorite_scriptures`
SET `segments_json` = json_array(
  json_object(
    'bookNumber', `book_number`,
    'bookName', `book_name`,
    'chapter', `chapter`,
    'start', `verse_start`,
    'end', `verse_end`
  )
)
WHERE `segments_json` IS NULL;
