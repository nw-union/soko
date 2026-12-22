CREATE TABLE `members` (
	`user_id` text PRIMARY KEY NOT NULL,
	`joined_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`refresh_token` text NOT NULL,
	`id_token` text NOT NULL,
	`profile` text NOT NULL,
	`refreshed_at` text NOT NULL,
	`refreshing_until` text,
	`expires_at` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `sessions_user_id_idx` ON `sessions` (`user_id`);--> statement-breakpoint
-- better-auth のテーブル（user・session・passkey・oauth* など）は、まだ消さない（id に写し終えて落ち着いてから、次の片付けで消す）。
-- drizzle-kit はスキーマからなくなったので DROP を出したが、ここでは外した（スナップショットでは消えたことになっている）。
-- いまのメンバーを members に入れておく（プッシュ通知のバッジと MCP が、soko を開き直す前から使えるように）
INSERT INTO `members` (`user_id`, `joined_at`, `updated_at`)
SELECT `id`, strftime('%Y-%m-%dT%H:%M:%fZ', `createdAt` / 1000.0, 'unixepoch'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM `user`
WHERE true
ON CONFLICT (`user_id`) DO NOTHING;
