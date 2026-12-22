// Composition Root。ドメインの …Usecase（ContentUsecase・MemberUsecase・NotificationUsecase）に、実際の adapter を組み込む。
// 作るのは軽いクロージャだけなので、ハンドラの中で毎回 container() を呼んでよい。
// auth.ts からも読み込まれるので（Void の CLI は拡張子なしの相対 import を解決できない）、相対 import には .ts を付けること
import { stepAsync } from "@nw-union/nw-utils/lib/rslt";
import { db } from "void/db";
import { env } from "void/env";
import { newCipher, parseSessionSecret } from "../adapter/crypto/cipher.ts";
import { newContentRepository } from "../adapter/drizzle/content.ts";
import { newMemberRepository } from "../adapter/drizzle/member.ts";
import { newPushRepository } from "../adapter/drizzle/push.ts";
import { newRateLimitRepository } from "../adapter/drizzle/rate-limit.ts";
import { newSessionRepository } from "../adapter/drizzle/session.ts";
import { type IdClientConfig, idIssuer } from "../adapter/id/client.ts";
import { type IdLogin, newIdLogin } from "../adapter/id/login.ts";
import { MOCK_SESSION_SECRET, newIdMock } from "../adapter/id/mock.ts";
import { newIdProvider } from "../adapter/id/provider.ts";
import { cryptoRandom, systemClock } from "../adapter/system.ts";
import { webPushSender } from "../adapter/webpush/sender.ts";
import { newYoutubeApi } from "../adapter/youtube/api.ts";
import { newContentUsecase } from "../domain/Content/usecase.ts";
import { newMemberUsecase } from "../domain/Member/usecase.ts";
import type { VapidKeys } from "../domain/Notification/type.ts";
import { newNotificationUsecase } from "../domain/Notification/usecase.ts";
import { log } from "./log/log.ts";
import { newRateLimiter } from "./mcp/rate-limit.ts";

// VAPID の鍵（新着動画のプッシュ通知）。どれかが未設定なら null（通知を送らず、プロフィールにも通知の設定を出さない）
const vapidKeys = (): VapidKeys | null =>
  env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT
    ? {
        publicKey: env.VAPID_PUBLIC_KEY,
        privateKey: env.VAPID_PRIVATE_KEY,
        subject: env.VAPID_SUBJECT,
      }
    : null;

/** NWU ID の origin。未設定なら本番 */
export const idOrigin = (): string =>
  (env.ID_ORIGIN ?? "https://id.nw-union.net").replace(/\/+$/, "");

/** id の OAuth の発行者（iss）。MCP のアクセストークンの iss・メタデータの authorization_servers */
export const idOauthIssuer = (): string => idIssuer(idOrigin());

/** id に登録した soko のクライアント。未設定ならログインできない */
export const idClientConfig = (): IdClientConfig | null =>
  env.ID_CLIENT_ID && env.ID_CLIENT_SECRET
    ? {
        origin: idOrigin(),
        clientId: env.ID_CLIENT_ID,
        clientSecret: env.ID_CLIENT_SECRET,
      }
    : null;

// id のモックを使うか: 開発サーバー（vp dev）で、id のクライアントが未設定のとき。
// 使う側で import.meta.env.DEV と並べて書く。本番のビルドで false に置き換わり、モックごと消える（関数の中に入れると消えずに残る）
const noIdClient = (): boolean => !env.ID_CLIENT_ID && !env.ID_CLIENT_SECRET;

/** id でのログインの往復（server/id/oidc.ts が使う）。未設定なら null、id の設定を読めなければ例外 */
export const idLogin = async (): Promise<IdLogin | null> => {
  if (import.meta.env.DEV && noIdClient()) return newIdMock();
  const cfg = idClientConfig();
  return cfg ? newIdLogin(cfg) : null;
};

const idProvider = () =>
  import.meta.env.DEV && noIdClient()
    ? newIdMock()
    : newIdProvider(idClientConfig());

/** SESSION_SECRET の暗号化。未設定（か形が違う）ならログインできない（id のモックのときは、決まった鍵を使う） */
export const sessionCipher = () => {
  const secret =
    import.meta.env.DEV && noIdClient()
      ? (env.SESSION_SECRET ?? MOCK_SESSION_SECRET)
      : env.SESSION_SECRET;
  const key = parseSessionSecret(secret);
  return key ? newCipher(key) : null;
};

// 鍵がないときの暗号化. 使われたら例外にする（ログインの入口で先に止めている）
const noCipher = {
  encrypt: () => Promise.reject(new Error("SESSION_SECRET が未設定です")),
  decrypt: () => Promise.reject(new Error("SESSION_SECRET が未設定です")),
};

export const container = () => {
  const contentRepository = newContentRepository(db);
  const rateLimit = newRateLimitRepository(db);
  const vapid = vapidKeys();
  // コンテンツ集約: 動画の自動取得・プレイリストの登録・視聴記録と、ホーム・バッジの本数・プレイリストの一覧。
  // YOUTUBE_API_KEY が未設定なら取得しない（アプリは動く）。取得するプレイリストは DB の playlists に登録する
  const contentUsecase = newContentUsecase(
    contentRepository,
    env.YOUTUBE_API_KEY ? newYoutubeApi(env.YOUTUBE_API_KEY) : null,
    cryptoRandom,
  );
  return {
    contentUsecase,
    // メンバー集約: ログインのセッション（NWU ID の OIDC）と, soko を使ったことのあるメンバー
    memberUsecase: newMemberUsecase(
      newSessionRepository(db, sessionCipher() ?? noCipher),
      newMemberRepository(db),
      idProvider(),
      systemClock,
      cryptoRandom,
    ),
    // 通知集約: Web Push の購読と、新着動画の通知
    notificationUsecase: newNotificationUsecase(
      newPushRepository(db),
      webPushSender,
      // バッジの本数はコンテンツ集約の Read Model を使う
      {
        countUnwatchedNew: (userIds) =>
          stepAsync(
            contentUsecase.countUnwatchedNew({ userIds }),
            (v) => v.counts,
          ),
      },
      systemClock,
      vapid,
    ),
    // レート制限（MCP。server/mcp/rate-limit.ts）。回数は D1 の rate_limits に数える
    rateLimit,
    checkRateLimit: newRateLimiter(rateLimit, systemClock, log()),
  };
};
