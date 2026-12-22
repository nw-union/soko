// NWU ID のモック（ローカルの開発用）。id に行かずに、だれでも決まったメンバーとしてログインできる。
// 確かめずに通すので、本番では絶対に使わない（server/container.ts が開発サーバーのときだけ組み込み、本番のビルドには入らない）
import { ok } from "@nw-union/nw-utils/lib/rslt";
import type { IdProviderPort } from "../../domain/Member/port.ts";
import type { IdTokens } from "../../domain/Member/type.ts";
import type { IdLogin } from "./login.ts";

const MOCK_TOKENS: IdTokens = {
  type: "IdTokens",
  refreshToken: "mock-refresh-token",
  idToken: "mock-id-token",
  claims: {
    sub: "mock-member",
    name: "ローカル太郎",
    joined_at: "2026-01-01T00:00:00.000Z",
  },
};

/** SESSION_SECRET が未設定のときに使う鍵（32 バイトの base64url）。秘密ではない */
export const MOCK_SESSION_SECRET = "A".repeat(43);

export const newIdMock = (): IdLogin & IdProviderPort => ({
  // id の画面を挟まず、そのまま戻り先へ送る
  authorizationUrl: async ({ redirectUri, state }) => {
    const url = new URL(redirectUri);
    url.search = new URLSearchParams({ code: "mock", state }).toString();
    return url.toString();
  },

  exchange: async (callback, { state }) => {
    if (callback.searchParams.get("state") !== state)
      throw new Error("state が違います");
    return MOCK_TOKENS;
  },

  logoutUrl: () => null,

  // 本物の id で作ったセッションが残っていたら、ログインし直してもらう
  refresh: async (refreshToken) =>
    ok(
      refreshToken === MOCK_TOKENS.refreshToken
        ? MOCK_TOKENS
        : { type: "Revoked" },
    ),
});
