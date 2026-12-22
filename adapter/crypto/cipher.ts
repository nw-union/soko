// SESSION_SECRET での暗号化（JWE の dir + A256GCM）。
// DB に置く id のトークン（adapter/drizzle/session.ts）と、セッションの Cookie（server/http/session-cookie.ts）に使う
import { match } from "@nw-union/nw-utils/lib/match";
import { base64urlToBytes, bytesToBase64url } from "@nw-union/nw-utils/lib/url";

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

// JWE の Compact 形式: ヘッダー.暗号化した鍵（dir なので空）.IV.暗号文.認証タグ
const HEADER = bytesToBase64url(
  new TextEncoder().encode(JSON.stringify({ alg: "dir", enc: "A256GCM" })),
);
const IV_BYTES = 12;
const TAG_BYTES = 16;

const decode = (value: string): Uint8Array<ArrayBuffer> =>
  match(base64urlToBytes(value))
    .ok((bytes) => bytes)
    .err((e) => {
      throw e;
    })
    .exhaustive();

export const newCipher = (secret: Uint8Array): Cipher => {
  // container() のたびに作られるので、鍵は初めて使うときに読み込む
  let imported: Promise<CryptoKey> | undefined;
  const key = () => {
    imported ??= crypto.subtle.importKey(
      "raw",
      new Uint8Array(secret),
      "AES-GCM",
      false,
      ["encrypt", "decrypt"],
    );
    return imported;
  };
  // ヘッダーも改ざんできないよう、認証の対象（AAD）に入れる
  const params = (iv: Uint8Array<ArrayBuffer>) => ({
    name: "AES-GCM",
    iv,
    additionalData: new TextEncoder().encode(HEADER),
    tagLength: TAG_BYTES * 8,
  });
  return {
    encrypt: async (plain) => {
      const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
      const out = new Uint8Array(
        await crypto.subtle.encrypt(
          params(iv),
          await key(),
          new TextEncoder().encode(plain),
        ),
      );
      // WebCrypto は暗号文の後ろに認証タグを付けて返す
      return [
        HEADER,
        "",
        bytesToBase64url(iv),
        bytesToBase64url(out.slice(0, -TAG_BYTES)),
        bytesToBase64url(out.slice(-TAG_BYTES)),
      ].join(".");
    },
    decrypt: async (token) => {
      const [header, encryptedKey, iv, body, tag, ...rest] = token.split(".");
      // 自分で書いたものしか読まないので、ヘッダーは 1 通りだけ受け付ける
      if (header !== HEADER || encryptedKey !== "" || !tag || rest.length > 0)
        throw new Error("暗号文の形が違います");
      const ivBytes = decode(iv);
      const tagBytes = decode(tag);
      if (ivBytes.length !== IV_BYTES || tagBytes.length !== TAG_BYTES)
        throw new Error("暗号文の形が違います");
      const bodyBytes = decode(body);
      const data = new Uint8Array(bodyBytes.length + TAG_BYTES);
      data.set(bodyBytes);
      data.set(tagBytes, bodyBytes.length);
      return new TextDecoder().decode(
        await crypto.subtle.decrypt(params(ivBytes), await key(), data),
      );
    },
  };
};
