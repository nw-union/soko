// ログイン（NWU ID の OIDC）のミドルウェア。
// 1. 書き込みのリクエスト（POST など）は、soko 自身の画面からのものだけを受け付ける（CSRF）
// 2. セッションの Cookie を読んで、ログイン中のメンバーを Context に置く（server/http/session.ts の getMember）
// 3. Cookie の値が古ければ（5 分）、ページを開いたとき（と iOS アプリのホーム）だけ id から取り直す（domain/Member/workflow/session.ts）
// 4. アプリのページは、ログインしていなければ /auth/login（→ id）へ送る
import { match } from "@nw-union/nw-utils/lib/match";
import type { Context } from "hono";
import { endTime, startTime } from "hono/timing";
import { defineMiddleware } from "void";
import type { SessionDto } from "../domain/Member/api.ts";
import { container, sessionCipher } from "../server/container.ts";
import { loginUrl } from "../server/http/session.ts";
import {
  deleteSessionCookie,
  readSessionCookie,
  writeSessionCookie,
} from "../server/http/session-cookie.ts";
import { idAccountUrl } from "../server/id/oidc.ts";
import { log } from "../server/log/log.ts";
import { logAppError } from "../server/log/logger.ts";

declare module "void" {
  interface CloudContextVariables {
    // 全ページで useShared() から参照できるログインユーザー（画面表示に必要な最小限）
    shared: {
      auth: {
        user: { name: string; color: string; image: string | null } | null;
      };
      // NWU ID のアカウントの画面（プロフィール・招待・パスキー・接続中のアプリ）
      idAccountUrl: string;
    };
  }
}

// ファイル（拡張子つき）や開発サーバーのモジュール（/pages/…、/src/…、/@vite/… など）
const isFile = (path: string) =>
  /\.[a-z0-9]+$/i.test(path) ||
  /^\/(@|pages\/|src\/|node_modules\/|__void)/.test(path);

// ログインしなくても開ける（ログインの入口・API・メタデータ・ファイル）
const isPublic = (path: string) =>
  path.startsWith("/auth/") ||
  path.startsWith("/api/") ||
  // MCP のメタデータ（RFC 9728）。MCP のクライアントがログインなしで読む
  path.startsWith("/.well-known/") ||
  isFile(path);

// 自分で確かめるので CSRF の確認をしないもの: /api/mcp（Bearer のトークンと Origin を確かめる）・/api/id/events（id のサーバーから。署名を確かめる）
const skipsCsrf = (path: string) =>
  path === "/api/mcp" || path === "/api/id/events";

// セッションを取り直す API。iOS アプリはページを開かないので、ホームを読むときに取り直す（routes/api/app/home.ts）
const APP_HOME_PATH = "/api/app/home";

// soko 自身の画面からのリクエストか（Sec-Fetch-Site、なければ Origin で見る）
const isSameOrigin = (c: Context) => {
  const site = c.req.header("sec-fetch-site");
  if (site) return site === "same-origin";
  return c.req.header("origin") === new URL(c.req.url).origin;
};

const SAFE_METHODS = ["GET", "HEAD", "OPTIONS"];

export default defineMiddleware(async (c, next) => {
  const path = c.req.path;
  if (
    !SAFE_METHODS.includes(c.req.method) &&
    !skipsCsrf(path) &&
    !isSameOrigin(c)
  )
    return c.json({ message: "Forbidden" }, 403);

  const cipher = sessionCipher();
  const now = Date.now();
  let member: SessionDto | null = await readSessionCookie(c, cipher, now);
  const isPage = c.req.method === "GET" && !isPublic(path);

  // Cookie の値が古い: ページを開いたとき（とアプリのホーム）だけ id から取り直す（ほかの API は古いまま受け付ける）
  const refreshes =
    isPage || (c.req.method === "GET" && path === APP_HOME_PATH);
  if (member && cipher && refreshes && member.freshUntil <= now) {
    startTime(c, "refresh");
    const r = await container().memberUsecase.refreshSession({
      sessionId: member.sessionId,
      issuedAt: member.issuedAt,
    });
    endTime(c, "refresh");
    const current: SessionDto = member;
    member = await match(r)
      .ok(async (evt): Promise<SessionDto | null> => {
        switch (evt.type) {
          case "Refreshed":
          case "Reloaded":
            await writeSessionCookie(c, cipher, evt.session, now);
            return evt.session;
          case "Busy":
            return current;
          case "Unavailable":
            // id に届かない: 古い Cookie のまま通す（見るだけのサービスなので、止めるより使える方を取る）
            logAppError(log(), evt.error);
            return current;
          case "Ended":
            // 退会・id でのログアウト・期限切れ
            deleteSessionCookie(c);
            return null;
        }
      })
      .err(async (e) => {
        logAppError(log(), e);
        return current;
      })
      .exhaustive();
  }

  c.set("member", member);
  c.set("shared", {
    idAccountUrl: idAccountUrl(),
    auth: {
      user: member
        ? { name: member.name, color: member.color, image: member.image }
        : null,
    },
  });

  // アプリのページはログイン必須。ページごとに loader で確認しなくてよいようにここで止める
  if (isPage && !member) {
    const url = new URL(c.req.url);
    return c.redirect(loginUrl(`${url.pathname}${url.search}`));
  }
  await next();
  // ログイン中の応答は、ブラウザにも共有のキャッシュにも残さない（Void の認証が付けていたもの。ルートが自分で決めたものはそのまま）
  if (member && !c.res.headers.has("Cache-Control")) {
    // fetch の応答などはヘッダーを変えられないので、作り直してから付ける
    c.res = new Response(c.res.body, c.res);
    c.res.headers.set("Cache-Control", "no-store");
  }
});
