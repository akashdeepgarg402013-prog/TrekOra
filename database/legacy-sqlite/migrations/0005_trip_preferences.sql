CREATE TABLE `trip_preferences` (
	`trip` text NOT NULL,
	`member` text NOT NULL,
	`choices` text NOT NULL,
	PRIMARY KEY(`trip`, `member`),
	FOREIGN KEY (`trip`) REFERENCES `shared_trips`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member`) REFERENCES `profiles`(`code`) ON UPDATE no action ON DELETE no action
);
