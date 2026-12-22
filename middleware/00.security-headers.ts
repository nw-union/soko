import { secureHeaders } from "hono/secure-headers";
import { defineMiddleware } from "void";

// 本番の NWU ID（ログイン・アイコン画像）。CSP は本番だけなので、本番の値を書く
const ID_ORIGIN = "https://id.nw-union.net";

// すべての応答に付けるセキュリティヘッダー。01.auth.ts のリダイレクトにも付くよう、最初に動かす。
// CSP は本番だけ。開発サーバー（Vite）はインラインのスクリプトや HMR の接続を使うので、付けると動かなくなる
export default defineMiddleware(
  secureHeaders({
    contentSecurityPolicy: import.meta.env.PROD
      ? {
          defaultSrc: ["'self'"],
          // YouTube の IFrame Player API（src/lib/client/youtube-player.ts）は www.youtube.com からスクリプトを読む
          scriptSrc: ["'self'", "https://www.youtube.com"],
          // Svelte が style 属性（--ring など）を使う
          styleSrc: ["'self'", "'unsafe-inline'"],
          // アイコン画像は NWU ID（id.nw-union.net）が配る
          imgSrc: ["'self'", "data:", "https://i.ytimg.com", ID_ORIGIN],
          fontSrc: ["'self'", "data:"],
          frameSrc: ["https://www.youtube-nocookie.com"],
          connectSrc: ["'self'"],
          workerSrc: ["'self'"],
          manifestSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          // ログアウトのフォーム（/auth/logout）は id のログアウトへリダイレクトする（form-action はリダイレクト先にも効く）
          formAction: ["'self'", ID_ORIGIN],
          frameAncestors: ["'none'"],
        }
      : undefined,
    xFrameOptions: "DENY",
    // no-referrer（既定）だと、YouTube の埋め込みプレイヤーが再生できない
    referrerPolicy: "strict-origin-when-cross-origin",
    // 独自ドメインの他のサブドメインには影響させない
    strictTransportSecurity: "max-age=15552000",
    permissionsPolicy: { camera: [], microphone: [], geolocation: [] },
  }),
);
