CREATE TABLE `changes` (
	`id` text PRIMARY KEY NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`action` text NOT NULL,
	`role` text NOT NULL,
	`changed_at` integer NOT NULL,
	`diff` text DEFAULT '[]' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `changes_entity_idx` ON `changes` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE INDEX `changes_changed_at_idx` ON `changes` (`changed_at`);