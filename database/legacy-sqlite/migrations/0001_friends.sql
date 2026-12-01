CREATE TABLE `friendships` (
	`sender` text NOT NULL,
	`recipient` text NOT NULL,
	`accepted` integer NOT NULL,
	PRIMARY KEY(`sender`, `recipient`)
);
--> statement-breakpoint
CREATE TABLE `profiles` (
	`owner` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`moods` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `profiles_code_unique` ON `profiles` (`code`);--> statement-breakpoint
CREATE TABLE `shared_trips` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`members` text NOT NULL,
	`itinerary` text NOT NULL,
	`revision` integer NOT NULL
);
