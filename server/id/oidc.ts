// NWU ID（id.nw-union.net）でのログイン（OIDC の認可コードフロー。PKCE・state・nonce）と、ログアウト（RP-Initiated Logout）。
// id とのやりとりは adapter/id/login.ts（ローカルではモックの adapter/id/mock.ts）に任せる。設計は id の docs/design/split-from-soko.md の 4.1
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import * as oauth from "oauth4webapi";
import type { Cipher } from "../../adapter/crypto/cipher.ts";
import type { IdLogin } from "../../adapter/id/login.ts";
import { systemClock } from "../../adapter/system.ts";
import { container, idLogin, idOrigin, sessionCipher } from "../container.ts";
import { valueOrThrow } from "../http/error.ts";
import { safeReturnTo } from "../http/session.ts";
import {
  deleteSessionCookie,
  readSessionCookie,
  writeSessionCookie,
} from "../http/session-cookie.ts";
import { log } from "../log/log.ts";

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
const missingConfig = () =>
  new Error(
    "id でのログインの設定（ID_CLIENT_ID・ID_CLIENT_SECRET・SESSION_SECRET）が足りません",
  );

const requireCipher = (): Cipher => {
  const cipher = sessionCipher();
  if (!cipher) throw missingConfig();
  return cipher;
};

const requireIdLogin = async (): Promise<IdLogin> => {
  const id = await idLogin();
  if (!id) throw missingConfig();
  return id;
};

/**
 * GET /auth/login: id の認可エンドポイントへ送る
 */
export const startLogin = async (c: Context) => {
  const cipher = requireCipher();
  const id = await requireIdLogin();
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
  return c.redirect(
    await id.authorizationUrl({ ...login, redirectUri: callbackUrl(c) }),
  );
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
  const cipher = requireCipher();
  const login = await readLoginState(c, cipher);
  // ログインの途中の Cookie がない（期限切れ・別のブラウザで開いた）: もう一度ログインからやり直す
  if (!login) return c.redirect("/auth/login");
  const id = await requireIdLogin();
  let tokens: Awaited<ReturnType<IdLogin["exchange"]>>;
  try {
    tokens = await id.exchange(new URL(c.req.url), {
      ...login,
      redirectUri: callbackUrl(c),
    });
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
  const current = await readSessionCookie(
    c,
    cipher,
    systemClock.now().getTime(),
  );
  deleteSessionCookie(c);
  const origin = new URL(c.req.url).origin;
  if (!current) return c.redirect("/");
  const { idToken } = await valueOrThrow(
    container().memberUsecase.endSession({ sessionId: current.sessionId }),
  );
  if (!idToken) return c.redirect("/");
  // id に届かなくても、soko のログアウトは済んでいるのでトップへ戻す
  const url = await idLogin()
    .then((id) => id?.logoutUrl(idToken, `${origin}/`))
    .catch(() => undefined);
  return c.redirect(url ?? "/");
};

/** id のアカウントの画面（プロフィール・招待・パスキー・接続中のアプリ） */
export const idAccountUrl = () => `${idOrigin()}/#account`;
