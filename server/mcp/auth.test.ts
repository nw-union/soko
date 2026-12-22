import { beforeAll, describe, expect, test } from "bun:test";
import { type Jwk, type Jwks, signJwt } from "@nw-union/nw-utils/lib/jwt";
import { newAccessTokenVerifier, parseBearer } from "./auth.ts";

const ORIGIN = "https://soko.example";
const ISSUER = "https://id.example/api/auth";
const NOW = Math.floor(Date.now() / 1000);

let privateKey: CryptoKey;
let otherKey: CryptoKey;
let jwks: Jwks;

const generateKeyPair = () =>
  crypto.subtle.generateKey({ name: "Ed25519" }, true, [
    "sign",
    "verify",
  ]) as Promise<CryptoKeyPair>;

beforeAll(async () => {
  const pair = await generateKeyPair();
  privateKey = pair.privateKey;
  otherKey = (await generateKeyPair()).privateKey;
  const publicJwk = (await crypto.subtle.exportKey(
    "jwk",
    pair.publicKey,
  )) as Jwk;
  jwks = { keys: [{ ...publicJwk, kid: "k1", alg: "EdDSA" }] };
});

const sign = (
  claims: Record<string, unknown> = {},
  opts: {
    key?: CryptoKey;
    typ?: string;
    exp?: number;
    iss?: string;
    aud?: string;
  } = {},
) =>
  signJwt(
    {
      sub: "user1",
      azp: "client1",
      scope: "soko:read soko:write offline_access openid",
      joined_at: "2026-01-01T00:00:00.000Z",
      iss: opts.iss ?? ISSUER,
      aud: opts.aud ?? `${ORIGIN}/api/mcp`,
      iat: NOW,
      exp: opts.exp ?? NOW + 3600,
      ...claims,
    },
    opts.key ?? privateKey,
    { alg: "EdDSA", kid: "k1", typ: opts.typ ?? "at+jwt" },
  );

const verify = (token: string) =>
  newAccessTokenVerifier(ORIGIN, ISSUER, async () => jwks)(token);

describe("parseBearer", () => {
  test.each([
    ["Bearer abc.def-ghi_", "abc.def-ghi_"],
    ["bearer abc", "abc"],
    [null, null],
    ["", null],
    ["Basic abc", null],
    ["Bearer", null],
    ["Bearer a b", null],
  ])("%p → %p", (header, expected) => {
    expect(parseBearer(header)).toBe(expected);
  });
});

describe("newAccessTokenVerifier", () => {
  test("正しいトークンなら, ユーザー・クライアント・MCP のスコープを返す", async () => {
    expect(await verify(await sign())).toEqual({
      userId: "user1",
      joinedAt: "2026-01-01T00:00:00.000Z",
      clientId: "client1",
      // offline_access・openid は MCP のスコープではないので落とす
      scopes: ["soko:read", "soko:write"],
    });
  });

  test("スコープがなければ空", async () => {
    const actual = await verify(await sign({ scope: undefined }));
    expect(actual?.scopes).toEqual([]);
  });

  test.each([
    ["別の鍵の署名", () => sign({}, { key: otherKey })],
    ["期限切れ", () => sign({}, { exp: NOW - 10 })],
    ["typ が at+jwt でない（ID トークンなど）", () => sign({}, { typ: "JWT" })],
    ["宛先が別のリソース", () => sign({}, { aud: `${ORIGIN}/api/other` })],
    [
      "宛先が別のホスト",
      () => sign({}, { aud: "https://evil.example/api/mcp" }),
    ],
    ["発行者が別", () => sign({}, { iss: "https://evil.example/api/auth" })],
    ["joined_at がない", () => sign({ joined_at: undefined })],
    ["クライアントがない", () => sign({ azp: undefined })],
  ])("拒否する: %s", async (_, make) => {
    expect(await verify(await make())).toBeNull();
  });

  test.each([
    ["取得に失敗する", () => Promise.reject(new Error("db"))],
    ["keys がない", () => Promise.resolve({} as Jwks)],
  ])("JWKS が %s なら, 例外にせず拒否する", async (_, getJwks) => {
    const token = await sign();
    expect(
      await newAccessTokenVerifier(ORIGIN, ISSUER, getJwks)(token),
    ).toBeNull();
  });

  test("JWT でない文字列は拒否する", async () => {
    expect(await verify("not-a-jwt")).toBeNull();
  });
});
