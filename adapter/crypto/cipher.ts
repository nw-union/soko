// SESSION_SECRET での暗号化（JWE の dir + A256GCM）。
// DB に置く id のトークン（adapter/drizzle/session.ts）と、セッションの Cookie（server/http/session-cookie.ts）に使う
import { match } from "@nw-union/nw-utils/lib/match";
import { base64urlToBytes } from "@nw-union/nw-utils/lib/url";
import { CompactEncrypt, compactDecrypt } from "jose";

/** SESSION_SECRET を鍵にする. 32 バイトの base64url でなければ null（ログインできない） */
export const parseSessionSecret = (
  secret: string | undefined,
): Uint8Array | null => {
  if (!secret || !/^[A-Za-z0-9_-]{43}$/.test(secret)) return null;
  return match(base64urlToBytes(secret))
    .ok((key) => (key.length === 32 ? key : null))
    .err(() => null)
    .exhaustive();
};

export type Cipher = {
  encrypt(plain: string): Promise<string>;
  // 鍵が違う・壊れているなら例外
  decrypt(token: string): Promise<string>;
};

export const newCipher = (key: Uint8Array): Cipher => ({
  encrypt: (plain) =>
    new CompactEncrypt(new TextEncoder().encode(plain))
      .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
      .encrypt(key),
  decrypt: async (token) =>
    new TextDecoder().decode(
      (
        await compactDecrypt(token, key, {
          keyManagementAlgorithms: ["dir"],
          contentEncryptionAlgorithms: ["A256GCM"],
        })
      ).plaintext,
    ),
});
