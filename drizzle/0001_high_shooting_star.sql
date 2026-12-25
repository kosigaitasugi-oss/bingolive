CREATE TABLE `draws` (
	`id` int AUTO_INCREMENT NOT NULL,
	`gameId` varchar(12) NOT NULL,
	`number` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `draws_id` PRIMARY KEY(`id`),
	CONSTRAINT `draws_game_number_idx` UNIQUE(`gameId`,`number`)
);
--> statement-breakpoint
CREATE TABLE `games` (
	`id` varchar(12) NOT NULL,
	`hostToken` varchar(64) NOT NULL,
	`previousId` varchar(12),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `games_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `players` (
	`id` varchar(32) NOT NULL,
	`gameId` varchar(12) NOT NULL,
	`name` varchar(30) NOT NULL,
	`theme` varchar(32) NOT NULL,
	`card` json NOT NULL,
	`marks` json NOT NULL,
	`lastSeenAt` timestamp NOT NULL DEFAULT (now()),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `players_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `draws_game_idx` ON `draws` (`gameId`);--> statement-breakpoint
CREATE INDEX `players_game_idx` ON `players` (`gameId`);