// MCP（/api/mcp）の OAuth のスコープと、リソース（RFC 8707）の URL。
// 認可サーバー（トークンの発行・同意画面・接続中のアプリ）は NWU ID（id.nw-union.net）にある。soko はトークンを確かめるだけ

/** MCP のツールの権限。名前は「サービス名:read / write / admin」（id の server/oauth/scope.ts と同じ） */
export const MCP_SCOPES = [
  // 動画・プレイリスト・概要欄・自分の未視聴の本数を読む
  "soko:read",
  // 自分のこと（視聴記録）を書く
  "soko:write",
  // 全員に影響すること（同期するプレイリストを足す・新着の取り込みを今すぐ実行する）
  "soko:admin",
] as const;

export type McpScope = (typeof MCP_SCOPES)[number];

/** リフレッシュトークンを出すためのスコープ（OIDC の offline_access） */
export const OFFLINE_ACCESS = "offline_access";

/** クライアントに要求してほしいスコープのすべて */
export const OAUTH_SCOPES = [...MCP_SCOPES, OFFLINE_ACCESS];

export const isMcpScope = (s: string): s is McpScope =>
  (MCP_SCOPES as readonly string[]).includes(s);

/** MCP のエンドポイントのパス */
export const MCP_PATH = "/api/mcp";

/** origin（https://soko.nw-union.net など）から、リソースの URL（トークンの aud）を作る */
export const mcpResource = (origin: string) => `${origin}${MCP_PATH}`;
