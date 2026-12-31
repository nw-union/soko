// NWU ID（id.nw-union.net）の OIDC のクライアント（nw-utils の lib/oidc）。
// ログイン（server/id/oidc.ts）と、トークンの取り直し（adapter/id/provider.ts）で使う
import {
  newOidcClient,
  type OidcClient,
  type OidcRefreshedTokens,
} from "@nw-union/nw-utils/lib/oidc";
import { err, ok, type Result } from "@nw-union/nw-utils/lib/rslt";
import type { IdTokens } from "../../domain/Member/type.ts";
import { ExternalError } from "../../domain/shared/error.ts";

export type IdClientConfig = {
  // id の origin（https://id.nw-union.net）
  origin: string;
  clientId: string;
  clientSecret: string;
};

/** id の OAuth の発行者（iss）。better-auth のパス（/api/auth） */
export const idIssuer = (origin: string) => `${origin}/api/auth`;

// クライアントは id の設定と公開鍵を中に覚えるので, Worker のインスタンスごとに 1 つを使い回す
const clients = new Map<string, OidcClient>();

/**
 * id のクライアント. 同じ設定なら同じものを返す（作るだけでは id と通信しない）
 */
export const getIdClient = (cfg: IdClientConfig): OidcClient => {
  const key = JSON.stringify([cfg.origin, cfg.clientId, cfg.clientSecret]);
  const cached = clients.get(key);
  if (cached) return cached;
  const client = newOidcClient({
    issuer: idIssuer(cfg.origin),
    clientId: cfg.clientId,
    clientSecret: cfg.clientSecret,
    // ローカルの id（http）につなぐときだけ http を許す
    allowInsecure: cfg.origin.startsWith("http://"),
  });
  clients.set(key, client);
  return client;
};

/** トークンの応答から, ドメインに渡す値を取り出す（リフレッシュトークンと ID トークンは必須） */
export const toIdTokens = (
  tokens: OidcRefreshedTokens,
): Result<IdTokens, ExternalError> =>
  tokens.refreshToken === null || tokens.idToken === null
    ? err(
        new ExternalError(
          "id の応答に、リフレッシュトークンか ID トークンがありません",
        ),
      )
    : ok({
        type: "IdTokens",
        refreshToken: tokens.refreshToken,
        idToken: tokens.idToken,
        claims: tokens.claims,
      });
