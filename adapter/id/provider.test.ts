import { describe, expect, test } from "bun:test";
import { AuthError, SystemError } from "@nw-union/nw-utils/lib/err";
import {
  OAuthError,
  type OidcRefreshedTokens,
} from "@nw-union/nw-utils/lib/oidc";
import {
  errAsync,
  okAsync,
  unwrap,
  unwrapErr,
} from "@nw-union/nw-utils/lib/rslt/testing";
import { newIdProvider } from "./provider.ts";

const claims = { iss: "i", sub: "user1", aud: "soko", exp: 2, iat: 1 };
const tokens: OidcRefreshedTokens = {
  accessToken: "at",
  expiresIn: 3600,
  refreshToken: "rt2",
  idToken: "it2",
  claims,
};

describe("refresh", () => {
  test("取り直したトークンを返す", async () => {
    const p = newIdProvider({ refresh: () => okAsync(tokens) });
    expect(unwrap(await p.refresh("rt1"))).toEqual({
      type: "IdTokens",
      refreshToken: "rt2",
      idToken: "it2",
      claims,
    });
  });

  test("invalid_grant なら Revoked", async () => {
    const p = newIdProvider({
      refresh: () => errAsync(new OAuthError("invalid_grant")),
    });
    expect(unwrap(await p.refresh("rt1"))).toEqual({ type: "Revoked" });
  });

  // Revoked にするとセッションが消えるので, 使えなくなったとは限らないものは ExternalError にする
  test.each([
    ["ほかの OAuth のエラー", new OAuthError("invalid_client")],
    ["検証の失敗", new AuthError("bad")],
    ["id に届かない", new SystemError("down")],
  ])("%s なら ExternalError", async (_, error) => {
    const p = newIdProvider({ refresh: () => errAsync(error) });
    const e = unwrapErr(await p.refresh("rt1"));
    expect(e.type).toBe("ExternalError");
    expect(e.cause).toBe(error);
  });

  test.each([
    ["リフレッシュトークン", { ...tokens, refreshToken: null }],
    ["ID トークン", { ...tokens, idToken: null, claims: null }],
  ])("応答に%sがなければ ExternalError", async (_, value) => {
    const p = newIdProvider({ refresh: () => okAsync(value) });
    expect(unwrapErr(await p.refresh("rt1")).type).toBe("ExternalError");
  });

  test("クライアントが未設定なら ExternalError", async () => {
    const e = unwrapErr(await newIdProvider(null).refresh("rt1"));
    expect(e.type).toBe("ExternalError");
  });
});
