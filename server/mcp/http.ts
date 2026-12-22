// /api/mcp と .well-known の HTTP の決まりごと（ヘッダー・401 のチャレンジ・メタデータ）
import { MCP_PATH, mcpResource, OAUTH_SCOPES } from "./scope.ts";

/** リクエストの本文の上限（JSON-RPC 1 件には十分） */
export const MAX_BODY_BYTES = 64 * 1024;

/** MCP の応答に付けるヘッダー. キャッシュさせない */
export const mcpHeaders = (
  extra: Record<string, string> = {},
): Record<string, string> => ({ "Cache-Control": "no-store", ...extra });

/** RFC 9728 の Protected Resource Metadata の URL（パス付きのリソースなので、パスを後ろに付ける） */
export const protectedResourceMetadataUrl = (origin: string) =>
  `${origin}/.well-known/oauth-protected-resource${MCP_PATH}`;

/**
 * 401 の WWW-Authenticate. クライアントはここからメタデータをたどって認可の流れに入る.
 * スコープは, 要求してほしいもの（書き込みは id の同意画面で既定でオフにする）
 */
export const bearerChallenge = (origin: string, invalid: boolean) =>
  [
    `Bearer resource_metadata="${protectedResourceMetadataUrl(origin)}"`,
    `scope="${OAUTH_SCOPES.join(" ")}"`,
    ...(invalid ? ['error="invalid_token"'] : []),
  ].join(", ");

/**
 * RFC 9728 の Protected Resource Metadata. 認可サーバーは NWU ID（issuer は <ID_ORIGIN>/api/auth）
 */
export const protectedResourceMetadata = (origin: string, issuer: string) => ({
  resource: mcpResource(origin),
  authorization_servers: [issuer],
  scopes_supported: OAUTH_SCOPES,
  bearer_methods_supported: ["header"],
  // 画面に出す名前. Claude はコネクタの既定の名前にこれを使うようなので, 表示用の表記にする
  resource_name: "Soko",
});
