// NWU ID の公開鍵（JWKS）を取ってきて、Worker のインスタンスの中でしばらく使い回す。
// MCP のアクセストークン（<ID_ORIGIN>/api/auth/jwks）と、id からのイベント（<ID_ORIGIN>/api/events/jwks）の検証に使う
import type { Jwks } from "@nw-union/nw-utils/lib/jwt";

const TTL_MS = 10 * 60 * 1000;
// 取り直しの間隔の下限. でたらめなトークンを送り続けられても, id へ取りに行くのは 30 秒に 1 回まで
const MIN_REFETCH_MS = 30 * 1000;

const cache = new Map<string, { at: number; jwks: Promise<Jwks> }>();

const fetchJwks = async (url: string): Promise<Jwks> => {
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`JWKS を取れませんでした: ${url} ${res.status}`);
  const body = (await res.json()) as Partial<Jwks>;
  if (!Array.isArray(body.keys)) throw new Error(`JWKS の形が違います: ${url}`);
  return { keys: body.keys };
};

/**
 * JWKS を取る. TTL_MS の間は使い回す. 失敗したら次に取り直す
 */
export const getRemoteJwks = (url: string, now = Date.now()): Promise<Jwks> => {
  const hit = cache.get(url);
  if (hit && now - hit.at < TTL_MS) return hit.jwks;
  const jwks = fetchJwks(url);
  cache.set(url, { at: now, jwks });
  jwks.catch(() => cache.delete(url));
  return jwks;
};

/**
 * 確かめられなかったとき（id が鍵を替えた直後かもしれない）に, 使い回しをやめて次に取り直す.
 * 取ってから MIN_REFETCH_MS たっていなければ何もしない
 */
export const forgetRemoteJwks = (url: string, now = Date.now()) => {
  const hit = cache.get(url);
  if (hit && now - hit.at >= MIN_REFETCH_MS) cache.delete(url);
};
