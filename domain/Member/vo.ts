// メンバー集約の Value Object
import { bytesToBase64url } from "@nw-union/nw-utils/lib/url";
import { type InferVo, newVo, v } from "@nw-union/nw-utils/lib/vo";
import { mustVo } from "../shared/vo.ts";

/** セッション ID のバイト数 (256 ビット) */
export const SESSION_ID_BYTES = 32;

/**
 * SessionId セッション ID (32 バイトの乱数の base64url. 43 文字)
 */
export const newSessionId = newVo(
  "SessionId",
  v.chain(v.string, v.regex(/^[A-Za-z0-9_-]{43}$/)),
);
export type SessionId = InferVo<typeof newSessionId>;

/**
 * 乱数からセッション ID を作る
 *
 * @param bytes - 暗号論的に安全な乱数 (SESSION_ID_BYTES バイト)
 */
export const createSessionId = (bytes: Uint8Array): SessionId =>
  mustVo(newSessionId(bytesToBase64url(bytes.slice(0, SESSION_ID_BYTES))));
