// NWU ID（id.nw-union.net）でのログイン（OIDC の認可コードフロー。PKCE・state・nonce）と、ログアウト（RP-Initiated Logout）。
// 認可リクエスト・トークンの交換・ID トークンの検証は nw-utils の lib/oidc に任せる。設計は id の docs/design/split-from-soko.md の 4.1
import { match } from "@nw-union/nw-utils/lib/match";
import { newOidcLogin, type OidcLogin } from "@nw-union/nw-utils/lib/oidc";
import { rslt, stepAsync } from "@nw-union/nw-utils/lib/rslt";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { Cipher } from "../../adapter/crypto/cipher.ts";
import { toIdTokens } from "../../adapter/id/client.ts";
import { systemClock } from "../../adapter/system.ts";
import { ExternalError } from "../../domain/shared/error.ts";
import { container, idClient, idOrigin, sessionCipher } from "../container.ts";
import { valueOrThrow } from "../http/error.ts";
import { safeReturnTo } from "../http/session.ts";
import {
  deleteSessionCookie,
  readSessionCookie,
  writeSessionCookie,
} from "../http/session-cookie.ts";
import { log } from "../log/log.ts";

/** id に要求するスコープ。offline_access でリフレッシュトークンを受け取り、ページを開いたときに取り直す */
const SCOPE = "openid profile offline_access";

/** ログインの途中（id へ行って戻るまで）の値を入れる Cookie。戻り先の /auth/callback にだけ送る */
const LOGIN_COOKIE = "soko_login";
const LOGIN_MAX_AGE = 10 * 60;

type LoginState = OidcLogin & { returnTo: string };

const callbackUrl = (c: Context) =>
  `${new URL(c.req.url).origin}/auth/callback`;

const isHttps = (c: Context) => new URL(c.req.url).protocol === "https:";

// 設定が足りないときは、ログインできない旨の 500 にする（ログに残す）
const requireConfig = () => {
  const client = idClient();
  const cipher = sessionCipher();
  if (!client || !cipher)
    throw new Error(
      "id でのログインの設定（ID_CLIENT_ID・ID_CLIENT_SECRET・SESSION_SECRET）が足りません",
    );
  return { client, cipher };
};

/**
 * GET /auth/login: id の認可エンドポイントへ送る
 */
export const startLogin = async (c: Context) => {
  const { client, cipher } = requireConfig();
  const login: LoginState = {
    ...newOidcLogin(),
    returnTo: safeReturnTo(c.req.query("return_to")),
  };
  const url = await valueOrThrow(
    client
      .authorizationUrl(login, { redirectUri: callbackUrl(c), scope: SCOPE })
      .then(
        rslt.mapErr((e) => new ExternalError("id の設定を読めませんでした", e)),
      ),
  );
  setCookie(c, LOGIN_COOKIE, await cipher.encrypt(JSON.stringify(login)), {
    path: "/auth/callback",
    httpOnly: true,
    secure: isHttps(c),
    // id から戻ってくるのはトップレベルのナビゲーション（GET）なので Lax で送られる
    sameSite: "Lax",
    maxAge: LOGIN_MAX_AGE,
  });
  return c.redirect(url);
};

const readLoginState = async (
  c: Context,
  cipher: Cipher,
): Promise<LoginState | null> => {
  const value = getCookie(c, LOGIN_COOKIE);
  deleteCookie(c, LOGIN_COOKIE, { path: "/auth/callback", secure: isHttps(c) });
  if (!value) return null;
  try {
    const s = JSON.parse(await cipher.decrypt(value)) as Partial<LoginState>;
    return typeof s.state === "string" &&
      typeof s.nonce === "string" &&
      typeof s.verifier === "string" &&
      typeof s.returnTo === "string"
      ? (s as LoginState)
      : null;
  } catch {
    return null;
  }
};

/**
 * GET /auth/callback: 認可コードをトークンに換え, セッションを作る
 */
export const finishLogin = async (c: Context) => {
  const { client, cipher } = requireConfig();
  const login = await readLoginState(c, cipher);
  // ログインの途中の Cookie がない（期限切れ・別のブラウザで開いた）: もう一度ログインからやり直す
  if (!login) return c.redirect("/auth/login");
  const tokens = await stepAsync(
    client.exchange(new URL(c.req.url), login, { redirectUri: callbackUrl(c) }),
    toIdTokens,
  );
  if (tokens.type === "Failure") {
    // id が断った（本人がやめた・期限切れのコードなど）・id に届かない・応答がおかしい。ログに残して、ログインからやり直してもらう
    const { error } = tokens;
    log().warn(
      `id でのログインに失敗しました: ${[error.message, ...error.details].join(" / ")}`,
    );
    return c.text("ログインできませんでした。もう一度お試しください。", 400);
  }
  const { session } = await valueOrThrow(
    container().memberUsecase.startSession(tokens.value),
  );
  await writeSessionCookie(c, cipher, session, systemClock.now().getTime());
  return c.redirect(login.returnTo);
};

/**
 * POST /auth/logout: soko のセッションを消し, id のログアウトへ送る（id のログインも終わる）
 */
export const logout = async (c: Context) => {
  const cipher = sessionCipher();
  const client = idClient();
  const current = await readSessionCookie(
    c,
    cipher,
    systemClock.now().getTime(),
  );
  deleteSessionCookie(c);
  const origin = new URL(c.req.url).origin;
  if (!current || !client) return c.redirect("/");
  const { idToken } = await valueOrThrow(
    container().memberUsecase.endSession({ sessionId: current.sessionId }),
  );
  if (!idToken) return c.redirect("/");
  // id の設定を読めないときや, id にログアウトの画面がないときは, soko だけログアウトする
  const url = await client.logoutUrl(idToken, { returnTo: `${origin}/` });
  return c.redirect(
    match(url)
      .ok((v) => v ?? "/")
      .err(() => "/")
      .exhaustive(),
  );
};

/** id のアカウントの画面（プロフィール・招待・パスキー・接続中のアプリ） */
export const idAccountUrl = () => `${idOrigin()}/#account`;
