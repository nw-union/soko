import { sql } from "void/db";
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
} from "void/schema-d1";

// ホームに並べる YouTube 動画。サムネイルは youtube_id から URL を組み立てるので保存しない
export const videos = sqliteTable("videos", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  // YouTube の動画 ID（watch?v= の後ろの 11 文字）
  youtubeId: text("youtube_id").notNull().unique(),
  title: text("title").notNull(),
  // 動画の長さ（秒）。サムネイルの右下に表示する。わからなければ空（表示しない）
  durationSeconds: integer("duration_seconds"),
  // 動画の縦横比（幅 ÷ 高さ。16:9 なら 1.78、スクエアなら 1）。再生画面の枠の形に使う。
  // crons/sync-videos.ts・crons/sync-new-videos.ts が埋める。わからなければ空（16:9 として扱う）
  aspectRatio: real("aspect_ratio"),
  // 概要欄。ポップアップに表示する。crons/sync-videos.ts が埋める
  description: text("description"),
  // 投稿日時（ISO 8601）。プレイリスト内の新着順に使う。crons/sync-videos.ts が埋める
  publishedAt: text("published_at"),
  // 概要欄のハッシュタグ（# なし）の JSON 配列。絞り込みに使う。crons/sync-videos.ts が埋める
  tags: text("tags").notNull().default("[]"),
  // 新着通知を送った（送らないと決めた）日時。空なら未通知。通知の WorkFlow（notify）が埋める
  notifiedAt: text("notified_at"),
  createdAt: text("created_at").notNull().default(sql`(datetime('now'))`),
});

// ユーザーごとの視聴記録。再生したとき・YouTube で開いたときに、routes/api/watches.ts が入れる。行がなければ未視聴。
// 動画は同期で消えて入り直すと id が変わるので、記録が残るよう youtube_id で持つ。ユーザー削除時は auth.ts で消す
export const videoWatches = sqliteTable(
  "video_watches",
  {
    userId: text("user_id").notNull(),
    youtubeId: text("youtube_id").notNull(),
    watchedAt: text("watched_at").notNull().default(sql`(datetime('now'))`),
  },
  (table) => [primaryKey({ columns: [table.userId, table.youtubeId] })],
);

// 新着動画のプッシュ通知の購読。端末（ブラウザ）ごとに 1 行。endpoint は購読ごとに一意。
// 送れなくなった購読（404 / 410）は、送るときに消す。ユーザー削除時は auth.ts で消す
export const pushSubscriptions = sqliteTable(
  "push_subscriptions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    // 購読したユーザーの ID（user.id）
    userId: text("user_id").notNull(),
    // プッシュサービス（FCM・APNs など）の URL
    endpoint: text("endpoint").notNull().unique(),
    // 暗号化に使う、端末の公開鍵と認証用の乱数（base64url）
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: text("created_at").notNull().default(sql`(datetime('now'))`),
  },
  (table) => [index("push_subscriptions_user_idx").on(table.userId)],
);

// 動画を取得する YouTube のプレイリスト。crons/sync-videos.ts は、ここに登録されたプレイリストの動画を取得する
export const playlists = sqliteTable("playlists", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  // YouTube のプレイリスト ID（list= の後ろ。PL…）
  playlistId: text("playlist_id").notNull().unique(),
  // プレイリストの名前（トップ画面の見出し）。crons/sync-videos.ts（全件の同期）が YouTube のタイトルで上書きする
  name: text("name").notNull().default(""),
  // YouTube のプレイリストの説明。crons/sync-videos.ts（全件の同期）が YouTube から取り直して更新する。
  // 説明がないときは空文字
  description: text("description").notNull().default(""),
  position: integer("position").notNull().default(0),
  createdAt: text("created_at").notNull().default(sql`(datetime('now'))`),
});

// プレイリストと動画の紐付け（多対多）。1 本の動画が複数のプレイリストに入っていてもよい。
// プレイリストごとの取得結果で、crons/sync-videos.ts が作り直す。どちらかが消えると、紐付けも消える
export const playlistVideos = sqliteTable(
  "playlist_videos",
  {
    playlistId: integer("playlist_id")
      .notNull()
      .references(() => playlists.id, { onDelete: "cascade" }),
    videoId: integer("video_id")
      .notNull()
      .references(() => videos.id, { onDelete: "cascade" }),
    // プレイリスト内での並び（YouTube 上の順、0 始まり）
    position: integer("position").notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.playlistId, table.videoId] }),
    index("playlist_videos_video_idx").on(table.videoId),
  ],
);

// もう使わない（招待は NWU ID に移った。id の scripts/import-from-soko.mjs がここから写す）。better-auth のテーブルと一緒に、次の片付けで消す。
// 招待。メンバーが発行し（1 人 3 回まで）、新規の人は「トークン」を入力して名前とパスキーを設定し、登録する。
// 名前は招待された人が登録時に決める。トークンそのものは保存せず、SHA-256 のハッシュだけを持つ
// （DB が見られても使えないように）。発行した本人にも、発行時に 1 回だけ表示する。
export const invites = sqliteTable("invites", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  tokenHash: text("token_hash").notNull().unique(),
  // 発行したユーザーの ID（user.id）。管理者スクリプトで作った招待は空
  inviterUserId: text("inviter_user_id"),
  // この日時（UTC、"YYYY-MM-DD HH:MM:SS"）を過ぎると使えない。空なら無期限
  expiresAt: text("expires_at"),
  // 使われた日時。空でなければ使用済み（1 回だけ使える）
  usedAt: text("used_at"),
  // 使ったユーザーの ID（user.id）
  usedByUserId: text("used_by_user_id"),
  createdAt: text("created_at").notNull().default(sql`(datetime('now'))`),
});

// レート制限の回数（固定の時間窓）。key は「何を・誰が」（例: mcp:user:<userId>、mcp:sync）。
// 窓が変わったら 1 から数え直す（adapter/drizzle/rate-limit.ts が 1 文で数える）。古い行は全件の同期の cron が消す
export const rateLimits = sqliteTable("rate_limits", {
  key: text("key").primaryKey(),
  // 窓の始まり（Unix 時間の秒）
  windowStart: integer("window_start").notNull(),
  count: integer("count").notNull(),
});

// soko を使ったことのあるメンバー。NWU ID（id.nw-union.net）でログインした人を、ログインと更新のたびに入れる（server/http/session.ts）。
// プッシュ通知のバッジの本数（New を決める登録日）と、MCP の退会の確認（いなければ止める）に使う。
// 退会（id からのイベント user.deleted）で消す
export const members = sqliteTable("members", {
  // id のユーザー ID（ID トークンの sub）
  userId: text("user_id").primaryKey(),
  // id に登録した日時（ID トークンの joined_at。ISO 8601）
  joinedAt: text("joined_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

// ログインのセッション。Cookie（__Host-soko_session）には、ここの id と表示用の値を暗号化して入れる（server/http/session-cookie.ts）。
// id のリフレッシュトークンは Cookie に入れず、ここに SESSION_SECRET で暗号化して置く。
// Cookie は 5 分ごとに、ページを開いたときに id から取り直す（refreshing_until で 1 本だけが取り直す）
export const sessions = sqliteTable(
  "sessions",
  {
    // ランダム（256 ビット）。Cookie に入れる
    id: text("id").primaryKey(),
    // id のユーザー ID
    userId: text("user_id").notNull(),
    // id のリフレッシュトークン（暗号化）
    refreshToken: text("refresh_token").notNull(),
    // id の ID トークン（暗号化）。ログアウトで id に送る（id_token_hint）
    idToken: text("id_token").notNull(),
    // 表示用の値（name・color・image・joined_at）の JSON。ほかのタブが取り直した後の Cookie を作り直すのに使う
    profile: text("profile").notNull(),
    // 最後に id から取り直した日時。日時の列は ISO 8601（ミリ秒まで。文字列のまま比べる）
    refreshedAt: text("refreshed_at").notNull(),
    // 取り直し中の印。空か過去なら、誰も取り直していない
    refreshingUntil: text("refreshing_until"),
    // この日時を過ぎたら使えない（id のリフレッシュトークンの寿命）
    expiresAt: text("expires_at").notNull(),
    createdAt: text("created_at").notNull().default(sql`(datetime('now'))`),
  },
  (t) => [index("sessions_user_id_idx").on(t.userId)],
);
