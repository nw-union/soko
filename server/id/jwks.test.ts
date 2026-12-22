import { afterEach, describe, expect, mock, test } from "bun:test";
import { forgetRemoteJwks, getRemoteJwks } from "./jwks.ts";

const KEYS = { keys: [{ kty: "OKP", crv: "Ed25519", x: "x", kid: "k1" }] };
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const stubFetch = () => {
  const f = mock(async () => Response.json(KEYS));
  globalThis.fetch = f as unknown as typeof fetch;
  return f;
};

describe("getRemoteJwks", () => {
  test("TTL の間は使い回し、過ぎたら取り直す", async () => {
    const f = stubFetch();
    const url = "https://id.example/ttl/jwks";
    expect(JSON.stringify(await getRemoteJwks(url, 0))).toBe(
      JSON.stringify(KEYS),
    );
    await getRemoteJwks(url, 9 * 60 * 1000);
    expect(f).toHaveBeenCalledTimes(1);
    await getRemoteJwks(url, 10 * 60 * 1000);
    expect(f).toHaveBeenCalledTimes(2);
  });

  test("取れなかったら使い回さない", async () => {
    globalThis.fetch = (async () =>
      new Response("x", { status: 500 })) as unknown as typeof fetch;
    const url = "https://id.example/fail/jwks";
    await expect(getRemoteJwks(url, 0)).rejects.toThrow();
    const f = stubFetch();
    await getRemoteJwks(url, 1);
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe("forgetRemoteJwks", () => {
  test("取ってから 30 秒たっていなければ忘れない（id へ取りに行きすぎない）", async () => {
    const f = stubFetch();
    const url = "https://id.example/forget/jwks";
    await getRemoteJwks(url, 0);
    forgetRemoteJwks(url, 29_999);
    await getRemoteJwks(url, 29_999);
    expect(f).toHaveBeenCalledTimes(1);
    forgetRemoteJwks(url, 30_000);
    await getRemoteJwks(url, 30_000);
    expect(f).toHaveBeenCalledTimes(2);
  });
});
