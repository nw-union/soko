import { match } from "@nw-union/nw-utils/lib/match";
import { base64urlToBytes } from "@nw-union/nw-utils/lib/url";

// base64url をバイト列にする。壊れていれば例外にする（鍵や自分で書いた値など、正しいはずのものに使う）
export const decodeBase64url = (value: string): Uint8Array<ArrayBuffer> =>
  match(base64urlToBytes(value))
    .ok((bytes) => bytes)
    .err((e) => {
      throw e;
    })
    .exhaustive();
