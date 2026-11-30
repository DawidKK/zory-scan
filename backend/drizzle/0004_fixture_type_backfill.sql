-- Uzupełnia typ oprawy na podstawie dotychczasowego opisu (model). Opis zostaje bez zmian.
UPDATE `fixtures` SET `type` = 'led' WHERE `type` IS NULL AND `model` LIKE 'LED%';--> statement-breakpoint
UPDATE `fixtures` SET `type` = 'sodium' WHERE `type` IS NULL AND (`model` LIKE 'SON%' OR `model` LIKE '%sodow%');--> statement-breakpoint
UPDATE `fixtures` SET `type` = 'other' WHERE `type` IS NULL AND trim(`model`) <> '';
