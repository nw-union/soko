-- void:allow-destructive
-- better-auth のテーブルと招待を消す（ログイン・招待は NWU ID に移した）。元に戻せないので、id に写し終えたことを確かめてから流す。
-- invites 以外は drizzle-kit のスナップショットではもう消えたことになっているので、手で書いた（20261221214759_fat_blob.sql）。
-- 外部キーがあるので、参照している側から消す。`sessions`（soko のログインのセッション）は別のテーブルで、消さない
DROP TABLE `invites`;--> statement-breakpoint
DROP TABLE IF EXISTS `oauthAccessToken`;--> statement-breakpoint
DROP TABLE IF EXISTS `oauthRefreshToken`;--> statement-breakpoint
DROP TABLE IF EXISTS `oauthConsent`;--> statement-breakpoint
DROP TABLE IF EXISTS `oauthClientAssertion`;--> statement-breakpoint
DROP TABLE IF EXISTS `oauthClientResource`;--> statement-breakpoint
DROP TABLE IF EXISTS `oauthResource`;--> statement-breakpoint
DROP TABLE IF EXISTS `oauthClient`;--> statement-breakpoint
DROP TABLE IF EXISTS `passkey`;--> statement-breakpoint
DROP TABLE IF EXISTS `session`;--> statement-breakpoint
DROP TABLE IF EXISTS `account`;--> statement-breakpoint
DROP TABLE IF EXISTS `verification`;--> statement-breakpoint
DROP TABLE IF EXISTS `jwks`;--> statement-breakpoint
DROP TABLE IF EXISTS `user`;
