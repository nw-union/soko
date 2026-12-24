// NWU ID でのログインの往復（認可リクエスト・トークンの交換・ログアウト）。
// 本物は OIDC（oauth4webapi）、ローカルでは mock.ts。どちらを使うかは server/container.ts が決める
import * as oauth from "oauth4webapi";
import type { IdTokens } from "../../domain/Member/type.ts";
import { type IdClientConfig, newIdClient, toIdTokens } from "./client.ts";

/** id に要求するスコープ。offline_access でリフレッシュトークンを受け取り、ページを開いたときに取り直す */
const SCOPE = "openid profile offline_access";

/** ログインの途中（id へ行って戻るまで）で変わらない値 */
export type LoginRequest = {
  state: string;
  nonce: string;
  verifier: string;
  redirectUri: string;
};

export interface IdLogin {
  // ログインのためにブラウザを送る先
  authorizationUrl(req: LoginRequest): Promise<string>;
  // 戻ってきた URL（code と state が付いている）を確かめて、トークンに換える。断られた・応答がおかしければ例外
  exchange(callback: URL, req: LoginRequest): Promise<IdTokens>;
  // ログアウトのためにブラウザを送る先。id にログアウトの画面がなければ null
  logoutUrl(idToken: string, returnTo: string): string | null;
}

/**
 * NWU ID につなぐ. id の設定を読めなければ例外
 */
export const newIdLogin = async (cfg: IdClientConfig): Promise<IdLogin> => {
  const { as, client, auth, options } = await newIdClient(cfg);
  return {
    authorizationUrl: async (req) => {
      if (!as.authorization_endpoint)
        throw new Error("id の設定に authorization_endpoint がありません");
      const url = new URL(as.authorization_endpoint);
      url.search = new URLSearchParams({
        response_type: "code",
        client_id: cfg.clientId,
        redirect_uri: req.redirectUri,
        scope: SCOPE,
        state: req.state,
        nonce: req.nonce,
        code_challenge: await oauth.calculatePKCECodeChallenge(req.verifier),
        code_challenge_method: "S256",
      }).toString();
      return url.toString();
    },

    exchange: async (callback, req) => {
      const params = oauth.validateAuthResponse(
        as,
        client,
        callback,
        req.state,
      );
      const res = await oauth.authorizationCodeGrantRequest(
        as,
        client,
        auth,
        params,
        req.redirectUri,
        req.verifier,
        { ...options, signal: AbortSignal.timeout(5000) },
      );
      return toIdTokens(
        await oauth.processAuthorizationCodeResponse(as, client, res, {
          expectedNonce: req.nonce,
        }),
      );
    },

    logoutUrl: (idToken, returnTo) => {
      if (!as.end_session_endpoint) return null;
      const url = new URL(as.end_session_endpoint);
      url.search = new URLSearchParams({
        id_token_hint: idToken,
        client_id: cfg.clientId,
        post_logout_redirect_uri: returnTo,
      }).toString();
      return url.toString();
    },
  };
};
