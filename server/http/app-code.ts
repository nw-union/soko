// iOS アプリ（nw-union/SokoApp）に、ブラウザで作ったログインのセッションを渡すためのコード。
// アプリは ASWebAuthenticationSession で /app/authorize を開き、戻り先の URL でコードを受け取って、POST /api/app/session で Cookie に換える。
// コードはセッションと PKCE の challenge を SESSION_SECRET で暗号化したもので、DB には置かない。
// 戻り先の URL を横取りされても、verifier を持つアプリでなければ使えない
import { bytesToBase64url } from "@nw-union/nw-utils/lib/url";
import type { Cipher } from "../../adapter/crypto/cipher.ts";
import type { SessionDto } from "../../domain/Member/api.ts";

/** アプリの戻り先（SokoApp の SokoApp/Net/Login.swift と同じ値） */
export const APP_CALLBACK_URL = "net.nw-union.soko://auth";

/** コードの寿命。アプリは受け取ってすぐに使う */
export const APP_CODE_MS = 60 * 1000;

// 同じ鍵で暗号化するほかの値（セッションの Cookie・ログインの途中の Cookie）と取り違えないための印
const TYPE = "app-code";

type AppCode = {
  type: typeof TYPE;
  session: SessionDto;
  challenge: string;
  expiresAt: number;
};

/** PKCE の code_challenge（S256）の形か. SHA-256 の base64url は 43 文字 */
export const isCodeChallenge = (v: unknown): v is string =>
  typeof v === "string" && /^[\w-]{43}$/.test(v);

/** state の形か. そのまま戻り先の URL に付ける */
export const isAppState = (v: unknown): v is string =>
  typeof v === "string" && /^[\w-]{16,128}$/.test(v);

const isCodeVerifier = (v: unknown): v is string =>
  typeof v === "string" && /^[\w\-.~]{43,128}$/.test(v);

export const toCodeChallenge = async (verifier: string): Promise<string> =>
  bytesToBase64url(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
    ),
  );

export const issueAppCode = (
  cipher: Cipher,
  session: SessionDto,
  challenge: string,
  now: number,
): Promise<string> => {
  const code: AppCode = {
    type: TYPE,
    session,
    challenge,
    expiresAt: now + APP_CODE_MS,
  };
  return cipher.encrypt(JSON.stringify(code));
};

/**
 * コードをセッションに換える. 読めない・期限切れ・verifier が合わないなら null
 */
export const redeemAppCode = async (
  cipher: Cipher,
  code: unknown,
  verifier: unknown,
  now: number,
): Promise<SessionDto | null> => {
  if (typeof code !== "string" || !isCodeVerifier(verifier)) return null;
  try {
    const v = JSON.parse(await cipher.decrypt(code)) as Partial<AppCode> | null;
    return v?.type === TYPE &&
      v.session &&
      typeof v.expiresAt === "number" &&
      v.expiresAt > now &&
      v.challenge === (await toCodeChallenge(verifier))
      ? v.session
      : null;
  } catch {
    return null;
  }
};
