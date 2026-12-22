// /api/mcp のアクセストークン（OAuth の JWT）の検証。
// トークンは NWU ID（id.nw-union.net）が発行し、id の JWKS（<ID_ORIGIN>/api/auth/jwks）の鍵で署名している。
// Cookie のセッションは使わない（Authorization: Bearer だけ）。ユーザーはトークンの sub からだけ決める
import {
  type Jwks,
  type JwtPayload,
  verifyJwt,
} from "@nw-union/nw-utils/lib/jwt";
import { match } from "@nw-union/nw-utils/lib/match";
import { isMcpScope, type McpScope, mcpResource } from "./scope.ts";

/** トークンから決まる、MCP を呼んでいる人とアプリ */
export type McpPrincipal = {
  userId: string;
  // 登録日時（ISO 8601）。ホームの New を決めるのに使う（id の auth.ts の customAccessTokenClaims）
  joinedAt: string;
  // OAuth のクライアント ID（監査ログ用）
  clientId: string;
  // このトークンで使えるスコープ（MCP のものだけ）
  scopes: McpScope[];
};

/**
 * Authorization ヘッダーから Bearer トークンを取り出す. なければ null
 */
export const parseBearer = (header: string | null | undefined) => {
  const m = /^Bearer[ ]+([A-Za-z0-9\-._~+/]+=*)$/i.exec(header?.trim() ?? "");
  return m?.[1] ?? null;
};

/**
 * アクセストークンを検証する関数を作る.
 * 署名（id の jwks）・期限・発行者（iss = id）・宛先（aud = この origin の /api/mcp）・種類（typ: at+jwt）を確かめ,
 * ユーザーのトークン（sub・joined_at がある）でなければ null
 */
export const newAccessTokenVerifier =
  (origin: string, issuer: string, getJwks: () => Promise<Jwks>) =>
  async (token: string): Promise<McpPrincipal | null> => {
    // JWKS が取れない・形が違う（keys がないなど）ときの例外も, 検証できなかったものとして 401 にする
    const r = await getJwks()
      .then((jwks) =>
        verifyJwt(token, jwks, {
          issuer,
          audience: mcpResource(origin),
          typ: "at+jwt",
          requiredClaims: ["exp", "sub"],
        }),
      )
      .catch(() => null);
    if (r === null) return null;
    return (
      match(r)
        .ok(({ payload }) => toPrincipal(payload))
        // 形式・署名・期限・iss・aud・typ のどれかが違う
        .err(() => null)
        .exhaustive()
    );
  };

// ユーザーのトークン（sub・joined_at・クライアントがある）でなければ null
const toPrincipal = (payload: JwtPayload): McpPrincipal | null => {
  const { sub, joined_at, azp, client_id, scope } = payload;
  const clientId = typeof azp === "string" ? azp : client_id;
  if (
    typeof sub !== "string" ||
    typeof joined_at !== "string" ||
    typeof clientId !== "string"
  )
    return null;
  const scopes =
    typeof scope === "string"
      ? scope.split(" ").filter((s): s is McpScope => isMcpScope(s))
      : [];
  return { userId: sub, joinedAt: joined_at, clientId, scopes };
};
