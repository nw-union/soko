// NWU ID（id.nw-union.net）でのログイン（OIDC の認可コードフロー。PKCE・state・nonce）と、ログアウト（RP-Initiated Logout）。
// 認可リクエスト・トークンの交換・ID トークンの検証は oauth4webapi に任せる。設計は id の docs/design/split-from-soko.md の 4.1
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import * as oauth from "oauth4webapi";
import type { Cipher } from "../../adapter/crypto/cipher.ts";
import { newIdClient, toIdTokens } from "../../adapter/id/client.ts";
import { systemClock } from "../../adapter/system.ts";
import {
  container,
  idClientConfig,
  idOrigin,
  sessionCipher,
} from "../container.ts";
import { valueOrThrow } from "../http/error.ts";
import {
  deleteSessionCookie,
  readSessionCookie,
  writeSessionCookie,
} from "../http/session-cookie.ts";
import { safeReturnTo } from "../http/session.ts";
import { log } from "../log/log.ts";

/** id に要求するスコープ。offline_access でリフレッシュトークンを受け取り、ページを開いたときに取り直す */
const SCOPE = "openid profile offline_access";

/** ログインの途中（id へ行って戻るまで）の値を入れる Cookie。戻り先の /auth/callback にだけ送る */
const LOGIN_COOKIE = "soko_login";
const LOGIN_MAX_AGE = 10 * 60;

type LoginState = {
  state: string;
  nonce: string;
  verifier: string;
  returnTo: string;
};

const callbackUrl = (c: Context) =>
  `${new URL(c.req.url).origin}/auth/callback`;

const isHttps = (c: Context) => new URL(c.req.url).protocol === "https:";

// 設定が足りないときは、ログインできない旨の 500 にする（ログに残す）
const requireConfig = () => {
  const cfg = idClientConfig();
  const cipher = sessionCipher();
  if (!cfg || !cipher)
    throw new Error(
      "id でのログインの設定（ID_CLIENT_ID・ID_CLIENT_SECRET・SESSION_SECRET）が足りません",
    );
  return { cfg, cipher };
};

/**
 * GET /auth/login: id の認可エンドポイントへ送る
 */
export const startLogin = async (c: Context) => {
  const { cfg, cipher } = requireConfig();
  const { as } = await newIdClient(cfg);
  if (!as.authorization_endpoint)
    throw new Error("id の設定に authorization_endpoint がありません");
  const login: LoginState = {
    state: oauth.generateRandomState(),
    nonce: oauth.generateRandomNonce(),
    verifier: oauth.generateRandomCodeVerifier(),
    returnTo: safeReturnTo(c.req.query("return_to")),
  };
  setCookie(c, LOGIN_COOKIE, await cipher.encrypt(JSON.stringify(login)), {
    path: "/auth/callback",
    httpOnly: true,
    secure: isHttps(c),
    // id から戻ってくるのはトップレベルのナビゲーション（GET）なので Lax で送られる
    sameSite: "Lax",
    maxAge: LOGIN_MAX_AGE,
  });
  const url = new URL(as.authorization_endpoint);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: cfg.clientId,
    redirect_uri: callbackUrl(c),
    scope: SCOPE,
    state: login.state,
    nonce: login.nonce,
    code_challenge: await oauth.calculatePKCECodeChallenge(login.verifier),
    code_challenge_method: "S256",
  }).toString();
  return c.redirect(url.toString());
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
  const { cfg, cipher } = requireConfig();
  const login = await readLoginState(c, cipher);
  // ログインの途中の Cookie がない（期限切れ・別のブラウザで開いた）: もう一度ログインからやり直す
  if (!login) return c.redirect("/auth/login");
  const { as, client, auth, options } = await newIdClient(cfg);
  let tokens: ReturnType<typeof toIdTokens>;
  try {
    const params = oauth.validateAuthResponse(
      as,
      client,
      new URL(c.req.url),
      login.state,
    );
    const res = await oauth.authorizationCodeGrantRequest(
      as,
      client,
      auth,
      params,
      callbackUrl(c),
      login.verifier,
      { ...options, signal: AbortSignal.timeout(5000) },
    );
    tokens = toIdTokens(
      await oauth.processAuthorizationCodeResponse(as, client, res, {
        expectedNonce: login.nonce,
      }),
    );
  } catch (e) {
    // id が断った（本人がやめた・期限切れのコードなど）・応答がおかしい。ログに残して、ログインからやり直してもらう
    log().warn(
      `id でのログインに失敗しました: ${
        e instanceof oauth.AuthorizationResponseError
          ? e.error
          : e instanceof Error
            ? e.message
            : String(e)
      }`,
    );
    return c.text("ログインできませんでした。もう一度お試しください。", 400);
  }
  const { session } = await valueOrThrow(
    container().memberUsecase.startSession(tokens),
  );
  await writeSessionCookie(c, cipher, session, systemClock.now().getTime());
  return c.redirect(login.returnTo);
};

/**
 * POST /auth/logout: soko のセッションを消し, id のログアウトへ送る（id のログインも終わる）
 */
export const logout = async (c: Context) => {
  const cipher = sessionCipher();
  const cfg = idClientConfig();
  const current = await readSessionCookie(
    c,
    cipher,
    systemClock.now().getTime(),
  );
  deleteSessionCookie(c);
  const origin = new URL(c.req.url).origin;
  if (!current || !cfg) return c.redirect("/");
  const { idToken } = await valueOrThrow(
    container().memberUsecase.endSession({ sessionId: current.sessionId }),
  );
  const endpoint = await newIdClient(cfg)
    .then(({ as }) => as.end_session_endpoint)
    .catch(() => undefined);
  if (!endpoint || !idToken) return c.redirect("/");
  const url = new URL(endpoint);
  url.search = new URLSearchParams({
    id_token_hint: idToken,
    client_id: cfg.clientId,
    post_logout_redirect_uri: `${origin}/`,
  }).toString();
  return c.redirect(url.toString());
};

/** id のアカウントの画面（プロフィール・招待・パスキー・接続中のアプリ） */
export const idAccountUrl = () => `${idOrigin()}/#account`;
