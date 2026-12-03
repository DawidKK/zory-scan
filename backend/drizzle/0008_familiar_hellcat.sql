ALTER TABLE `points` ADD `pole_type` text;--> statement-breakpoint
ALTER TABLE `points` ADD `pole_type_other` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `points` ADD `height` real;