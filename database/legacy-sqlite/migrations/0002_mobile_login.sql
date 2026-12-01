CREATE TABLE `travel_challenges` (
	`owner` text PRIMARY KEY NOT NULL,
	`phone` text NOT NULL,
	`sid` text NOT NULL,
	`started` integer NOT NULL,
	`window` integer NOT NULL,
	`sends` integer NOT NULL,
	`attempts` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `travel_logins` (
	`owner` text PRIMARY KEY NOT NULL,
	`phone` text NOT NULL,
	`hash` text NOT NULL,
	`salt` text NOT NULL,
	`vibe` text NOT NULL,
	`climate` text NOT NULL,
	`session` text NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `travel_logins_phone_unique` ON `travel_logins` (`phone`);