// ログインのセッションの Cookie。中身は SessionDto（セッション ID と表示用の値）を SESSION_SECRET で暗号化したもの（JWE）。
// ふだんのリクエストは、この Cookie を復号するだけで済ませる（DB も id も見ない）。取り直しは middleware/01.auth.ts
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { Cipher } from "../../adapter/crypto/cipher.ts";
import type { SessionDto } from "../../domain/Member/api.ts";

// https では __Host-（Secure・Path=/・Domain なし を強制する）。ローカルの http では付けられないので、付けない名前にする
const cookieName = (c: Context) =>
  new URL(c.req.url).protocol === "https:"
    ? "__Host-soko_session"
    : "soko_session";

const isSessionDto = (v: unknown): v is SessionDto => {
  const s = v as Partial<SessionDto> | null;
  return (
    typeof s?.sessionId === "string" &&
    typeof s.userId === "string" &&
    typeof s.name === "string" &&
    typeof s.color === "string" &&
    (s.image === null || typeof s.image === "string") &&
    typeof s.joinedAt === "string" &&
    typeof s.issuedAt === "number" &&
    typeof s.freshUntil === "number" &&
    typeof s.expiresAt === "number"
  );
};

/**
 * Cookie のセッション. ない・読めない・期限切れなら null
 */
export const readSessionCookie = async (
  c: Context,
  cipher: Cipher | null,
  now: number,
): Promise<SessionDto | null> => {
  const value = getCookie(c, cookieName(c));
  if (!value || !cipher) return null;
  try {
    const dto: unknown = JSON.parse(await cipher.decrypt(value));
    return isSessionDto(dto) && dto.expiresAt > now ? dto : null;
  } catch {
    return null;
  }
};

export const writeSessionCookie = async (
  c: Context,
  cipher: Cipher,
  session: SessionDto,
  now: number,
) => {
  setCookie(c, cookieName(c), await cipher.encrypt(JSON.stringify(session)), {
    path: "/",
    httpOnly: true,
    secure: new URL(c.req.url).protocol === "https:",
    sameSite: "Lax",
    maxAge: Math.max(0, Math.floor((session.expiresAt - now) / 1000)),
  });
};

export const deleteSessionCookie = (c: Context) =>
  deleteCookie(c, cookieName(c), {
    path: "/",
    secure: new URL(c.req.url).protocol === "https:",
  });
