CREATE TABLE `trackora_records` (
	`owner_id` text NOT NULL,
	`record_key` text NOT NULL,
	`value_json` text NOT NULL,
	`revision` integer NOT NULL,
	PRIMARY KEY(`owner_id`, `record_key`),
	CONSTRAINT "positive_revision" CHECK("trackora_records"."revision" > 0)
);
