import { beforeAll, describe, expect, test } from "bun:test";
import { type Jwk, type Jwks, signJwt } from "@nw-union/nw-utils/lib/jwt";
import { verifyIdEvent } from "./events.ts";

const ID = "https://id.example";
const CLIENT = "soko";
const NOW = Math.floor(Date.now() / 1000);

let key: CryptoKey;
let jwks: Jwks;

beforeAll(async () => {
  const pair = (await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  key = pair.privateKey;
  const pub = (await crypto.subtle.exportKey("jwk", pair.publicKey)) as Jwk;
  jwks = { keys: [{ ...pub, kid: "e1", alg: "ES256" }] };
});

const sign = (claims: Record<string, unknown> = {}, typ = "secevent+jwt") =>
  signJwt(
    {
      iss: ID,
      aud: CLIENT,
      sub: "user1",
      jti: "j1",
      iat: NOW,
      events: {
        [`${ID}/events/user.deleted`]: {
          subject: { format: "opaque", id: "user1" },
        },
      },
      ...claims,
    },
    key,
    { alg: "ES256", kid: "e1", typ },
  );

const verify = (token: string) =>
  verifyIdEvent(token, {
    idOrigin: ID,
    clientId: CLIENT,
    getJwks: async () => jwks,
  });

describe("verifyIdEvent", () => {
  test("退会のイベントを読む", async () => {
    expect(await verify(await sign())).toEqual({
      type: "UserDeleted",
      userId: "user1",
      jti: "j1",
    });
  });

  test.each([
    ["発行者が別", { iss: "https://evil.example" }],
    ["宛先が別", { aud: "other" }],
    ["知らないイベント", { events: { [`${ID}/events/user.updated`]: {} } }],
    ["jti がない", { jti: undefined }],
  ])("%s なら null", async (_, claims) => {
    expect(await verify(await sign(claims))).toBeNull();
  });

  test("typ が違えば null", async () => {
    expect(await verify(await sign({}, "JWT"))).toBeNull();
  });

  test("JWKS が取れなければ null", async () => {
    const r = await verifyIdEvent(await sign(), {
      idOrigin: ID,
      clientId: CLIENT,
      getJwks: () => Promise.reject(new Error("down")),
    });
    expect(r).toBeNull();
  });
});
