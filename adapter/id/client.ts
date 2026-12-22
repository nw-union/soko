// NWU ID（id.nw-union.net）の OIDC のクライアントの設定（oauth4webapi）。
// ログイン（server/id/oidc.ts）と、トークンの取り直し（adapter/id/provider.ts）で使う
import * as oauth from "oauth4webapi";

export type IdClientConfig = {
  // id の origin（https://id.nw-union.net）
  origin: string;
  clientId: string;
  clientSecret: string;
};

/** id の OAuth の発行者（iss）。better-auth のパス（/api/auth） */
export const idIssuer = (origin: string) => `${origin}/api/auth`;

export type IdClient = {
  as: oauth.AuthorizationServer;
  client: oauth.Client;
  auth: oauth.ClientAuth;
  // ローカルの id（http）につなぐときだけ http を許す
  options: { [oauth.allowInsecureRequests]?: boolean };
};

// id の設定（/.well-known/openid-configuration）は, Worker のインスタンスごとに 1 回だけ読む（失敗したら次に読み直す）
const discovered = new Map<string, Promise<oauth.AuthorizationServer>>();

const insecure = (origin: string) => origin.startsWith("http://");

const discover = (origin: string): Promise<oauth.AuthorizationServer> => {
  const cached = discovered.get(origin);
  if (cached) return cached;
  const issuer = new URL(idIssuer(origin));
  const p = oauth
    .discoveryRequest(issuer, {
      algorithm: "oidc",
      [oauth.allowInsecureRequests]: insecure(origin),
      signal: AbortSignal.timeout(5000),
    })
    .then((res) => oauth.processDiscoveryResponse(issuer, res));
  discovered.set(origin, p);
  p.catch(() => discovered.delete(origin));
  return p;
};

/**
 * id のクライアントを作る. id の設定を読めなければ例外
 */
export const newIdClient = async (cfg: IdClientConfig): Promise<IdClient> => {
  const as = await discover(cfg.origin);
  return {
    as,
    client: {
      client_id: cfg.clientId,
      // id の ID トークンの署名（better-auth の jwt プラグインは EdDSA）
      id_token_signed_response_alg:
        as.id_token_signing_alg_values_supported?.[0] ?? "EdDSA",
    },
    auth: oauth.ClientSecretBasic(cfg.clientSecret),
    options: { [oauth.allowInsecureRequests]: insecure(cfg.origin) },
  };
};

/** トークンの応答から, ドメインに渡す値を取り出す（リフレッシュトークンと ID トークンは必須） */
export const toIdTokens = (res: oauth.TokenEndpointResponse) => {
  const claims = oauth.getValidatedIdTokenClaims(res);
  if (!res.refresh_token || !res.id_token || !claims)
    throw new Error(
      "id の応答に、リフレッシュトークンか ID トークンがありません",
    );
  return {
    type: "IdTokens" as const,
    refreshToken: res.refresh_token,
    idToken: res.id_token,
    claims: { ...claims } as Record<string, unknown>,
  };
};
