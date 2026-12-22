// NWU ID からのイベント（Security Event Token。RFC 8417 / RFC 8935）の検証。
// 署名は id のイベント用の鍵（<ID_ORIGIN>/api/events/jwks）、iss は id の origin、aud は soko の client_id
import { type Jwks, verifyJwt } from "@nw-union/nw-utils/lib/jwt";
import { match } from "@nw-union/nw-utils/lib/match";

/** soko が受け取るイベント */
export type IdEvent = { type: "UserDeleted"; userId: string; jti: string };

/**
 * SET を確かめて, イベントにする. 正しくない・知らないイベントなら null
 */
export const verifyIdEvent = async (
  token: string,
  opts: { idOrigin: string; clientId: string; getJwks: () => Promise<Jwks> },
): Promise<IdEvent | null> => {
  const r = await opts
    .getJwks()
    .then((jwks) =>
      verifyJwt(token, jwks, {
        issuer: opts.idOrigin,
        audience: opts.clientId,
        typ: "secevent+jwt",
        requiredClaims: ["sub", "jti", "iat"],
        algorithms: ["ES256"],
      }),
    )
    .catch(() => null);
  if (r === null) return null;
  return match(r)
    .ok(({ payload }) => {
      const events = payload.events as Record<string, unknown> | undefined;
      const { sub, jti } = payload;
      if (typeof sub !== "string" || typeof jti !== "string" || !events)
        return null;
      return `${opts.idOrigin}/events/user.deleted` in events
        ? ({ type: "UserDeleted", userId: sub, jti } as const)
        : null;
    })
    .err(() => null)
    .exhaustive();
};
