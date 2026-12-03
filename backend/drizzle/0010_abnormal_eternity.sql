ALTER TABLE `points` ADD `source` text;--> statement-breakpoint
ALTER TABLE `points` ADD `source_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `points_source_id_uq` ON `points` (`source_id`);