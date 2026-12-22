<samp>
<p align="center">
  <img src="public/icons/icon-192.png" alt="soko" width="96" height="96">
</p>

<h1 align="center">Soko</h1>

<!-- Badge -->
<p align="center">
<a href="https://github.com/nw-union/soko/actions/workflows/void-deploy.yml"><img alt="GitHub Actions Workflow Status" src="https://img.shields.io/github/actions/workflow/status/nw-union/soko/void-deploy.yml?style=flat-square&logo=github&label=deploy"></a>
<a href="https://discord.com/channels/805068364476973076/1281497540830822473"><img alt="Discord" src="https://img.shields.io/discord/805068364476973076?style=flat-square"></a>
</p>

<!-- About this Project -->
<p align="center">
NWU の創作を「置く」場所
</p>
<br />

## 🌏 URL

| Name       | URL                      |
| :--------- | :----------------------- |
| Production | https://soko.nw-union.net |
| Local      | http://localhost:5173    |

<br />

## 🔑 ログイン

ログインは **NWU ID**（https://id.nw-union.net）の OIDC。soko は自前のアカウント・パスキー・招待を持たない（プロフィール・招待・パスキー・接続中のアプリは、id のアカウントの画面 `https://id.nw-union.net/#account` で扱う）。

- 未ログインでページを開くと `/auth/login` → id の認可 → `/auth/callback`（`server/id/oidc.ts`。oauth4webapi で PKCE・state・nonce・ID トークンを確かめる）
- id のリフレッシュトークンと ID トークンは `sessions` に `SESSION_SECRET` で暗号化して置く。Cookie（`__Host-soko_session`）には、セッション ID と表示用の値（名前・色・アイコン・登録日）を暗号化して入れる
- ふだんのリクエストは Cookie の復号だけ。Cookie が 5 分より古ければ、ページを開いたときにだけ id から取り直す（名前の変更・id でのログアウト・退会が、最大 5 分遅れて伝わる）
- ログアウト（`POST /auth/logout`）は、soko のセッションを消して id のログアウト（RP-Initiated Logout）へ送る
- 書き込みのリクエスト（POST など）は、soko 自身の画面からのものだけを受け付ける（`middleware/01.auth.ts`。`/api/mcp`・`/api/id/events` は自分で確かめる）
- iOS アプリ（[soko-app](https://github.com/nw-union/soko-app)）: アプリが `/app/authorize?code_challenge=…&state=…` をシステムのブラウザで開き、ログインが済むと `net.nw-union.soko://auth?code=…&state=…` に戻る。アプリは `POST /api/app/session` でコード（60 秒・PKCE）を同じ Cookie に換える。ホームは `GET /api/app/home`、ほかは Web と同じ API を使う（`server/http/app-code.ts`）
- 退会: id が `POST /api/id/events` に SET（`user.deleted`）を送る。id のイベント用の JWKS で確かめ、その人のデータを消す
- MCP（`/api/mcp`）のアクセストークンも id が出す（`iss = https://id.nw-union.net/api/auth`・`aud = https://soko.nw-union.net/api/mcp`・スコープ `soko:read` / `soko:write` / `soko:admin`）。soko は id の JWKS で確かめるだけ。soko を一度も開いていない人（`members` にいない人）は使えない

| 環境変数 | 内容 |
| :-- | :-- |
| `ID_ORIGIN` | id の origin。未設定なら `https://id.nw-union.net`（ローカルで手元の id とつなぐときは `http://localhost:5173`） |
| `ID_CLIENT_ID`・`ID_CLIENT_SECRET` | id に登録した soko のクライアント（id の `bun scripts/register-client.mjs soko --remote` が作る） |
| `SESSION_SECRET` | 暗号化の鍵（`bun scripts/generate-session-secret.mjs \| bunx void secret put SESSION_SECRET`） |

ローカルで手元の id とつなぐ: soko を `http://127.0.0.1:5174` で起動し（`bunx vp dev --host 127.0.0.1 --port 5174`）、id で `bun scripts/register-client.mjs soko` を実行して、`.env` に上の 4 つを入れる。id の better-auth は web のクライアントに http の戻り先を許さないので、id の `auth.ts` の `oauthProvider` に `allowInsecureRedirectUri` が要る。

<br />

## 🎫 Event Storming

![Event Storming](./event_storming.drawio.svg)

<br />

## 🔄 Usecase

Web 層（`pages/`・`routes/`・`middleware/`・`crons/`）は、`domain/<Context>/api.ts` に定義した `…Usecase` だけを呼ぶ。コンテキスト（イベストの集約）は Content・Member・Notification の 3 つで、それぞれ 1 つの `…Usecase` を持ち、`container()` の `contentUsecase`・`memberUsecase`・`notificationUsecase` から呼ぶ。`…Usecase` の操作は 2 種類に分かれる。

- **コマンド**（表の WF）: 状態を変える。イベストの「〜する」。実装は `domain/<Context>/workflow/` のワークフローのファイル。全 14 本
- **Query**（表の Qry）: 読むだけ（Read Model）。戻り値は `…View` / `…Dto`。コマンドと同じワークフローのファイルに置く。全 7 本

### Member（ログインのセッション・メンバー）

| 種類 | 名前 | 内容 |
| :-- | :-- | :-- |
| WF | `startSession` | id から受け取ったトークンでセッションを作り、メンバー（`members`）に入れる |
| WF | `refreshSession` | Cookie が古くなったら（5 分）、ページを開いたときに id から取り直す。ほかのタブが取り直し中・済みなら id に聞かない。id が断ったらログアウト |
| WF | `endSession` | セッションを消し、id のログアウトに渡す ID トークンを返す |
| WF | `purgeExpiredSessions` | 期限の切れたセッションを消す（全件の同期の cron） |
| WF | `removeMember` | 退会（id からの `user.deleted`）で、セッション・メンバー・通知の購読・視聴記録を消す |
| Qry | `getMemberStatus` | メンバーがいるか。MCP のトークンで、退会した人を止める |

### Content（動画の同期・ホーム・視聴記録）

| 種類 | 名前 | 内容 |
| :-- | :-- | :-- |
| WF | `syncAll` | 全件の同期。全動画を取り直して反映し、紐付けを作り直す。どのプレイリストにもない動画は消す。YouTube から先にすべて取得し、1 つでも失敗したら DB は変えない |
| WF | `syncNew` | 差分の同期。プレイリストに増えた動画だけを足す。更新・並び替え・削除はしない |
| WF | `createPlaylist` | 同期するプレイリストを足す。同じ ID が既にあれば ConflictError |
| WF | `deletePlaylist` | プレイリストを消す（動画との紐付けも消える） |
| WF | `watch` | 視聴を記録する。登録済みの動画だけ。何度送っても 1 件 |
| WF | `unwatch` | 視聴記録を消して未視聴に戻す |
| Qry | `listPlaylists` | 同期の対象のプレイリストの一覧（並び順） |
| Qry | `getHomeFeed` | ホームに並べる動画（New の候補・ランダム・プレイリストごと） |
| Qry | `getBadgeCount` | アイコンのバッジに出す、未視聴の New の本数 |
| Qry | `countUnwatchedNew` | ユーザーごとの未視聴の New の本数（通知のバッジ用） |

### Notification（プッシュ通知）

| 種類 | 名前 | 内容 |
| :-- | :-- | :-- |
| WF | `subscribe` | 購読を保存する。1 人 10 件まで（超えたら古いものから削除） |
| WF | `unsubscribe` | 購読を消す（通知オフ・ログアウト時） |
| WF | `notify` | 未通知の動画を通知済みにして、最近のものを全購読者に 1 通で知らせる。全件・差分の同期で動画が増えたとき、ポリシー（`server/process/policy.ts` の `onVideosSynced`）が呼ぶ。未通知の動画はすべて対象にするので、前回の取りこぼしも次の新着と一緒に拾う |
| Qry | `getPublicKey` | 購読用の VAPID 公開鍵を取得。鍵がなければ null |

<br/>
<br/>

--

Happy hacking 💛
</samp>

