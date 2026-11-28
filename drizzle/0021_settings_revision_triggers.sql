CREATE TRIGGER `broadcast_revision_camera_settings_insert` AFTER INSERT ON `camera_settings`
BEGIN
	UPDATE `broadcast_state` SET `revision` = `revision` + 1 WHERE `id` = 1;
END;
--> statement-breakpoint
CREATE TRIGGER `broadcast_revision_camera_settings_update` AFTER UPDATE ON `camera_settings`
BEGIN
	UPDATE `broadcast_state` SET `revision` = `revision` + 1 WHERE `id` = 1;
END;
--> statement-breakpoint
CREATE TRIGGER `broadcast_revision_provider_settings_insert` AFTER INSERT ON `provider_settings`
BEGIN
	UPDATE `broadcast_state` SET `revision` = `revision` + 1 WHERE `id` = 1;
END;
--> statement-breakpoint
CREATE TRIGGER `broadcast_revision_provider_settings_update` AFTER UPDATE ON `provider_settings`
BEGIN
	UPDATE `broadcast_state` SET `revision` = `revision` + 1 WHERE `id` = 1;
END;
