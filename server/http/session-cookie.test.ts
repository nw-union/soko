import { describe, expect, test } from "bun:test";
import { Hono } from "hono";
import { newCipher } from "../../adapter/crypto/cipher.ts";
import type { SessionDto } from "../../domain/Member/api.ts";
import {
  deleteSessionCookie,
  readSessionCookie,
  writeSessionCookie,
} from "./session-cookie.ts";

const NOW = 1_800_000_000_000;
const cipher = newCipher(new Uint8Array(32).fill(1));
const otherCipher = newCipher(new Uint8Array(32).fill(2));

const dto: SessionDto = {
  sessionId: "A".repeat(43),
  userId: "u1",
  name: "テスト",
  color: "#123456",
  image: null,
  joinedAt: "2026-01-01T00:00:00.000Z",
  issuedAt: NOW,
  freshUntil: NOW + 5 * 60 * 1000,
  expiresAt: NOW + 60 * 60 * 1000,
};

const app = new Hono();
app.get("/write", async (c) => {
  await writeSessionCookie(c, cipher, dto, NOW);
  return c.body(null, 204);
});
app.get("/read", async (c) =>
  c.json(await readSessionCookie(c, cipher, Number(c.req.query("now") ?? NOW))),
);
app.get("/read-other", async (c) =>
  c.json(await readSessionCookie(c, otherCipher, NOW)),
);
app.get("/delete", (c) => {
  deleteSessionCookie(c);
  return c.body(null, 204);
});

const write = async (origin: string) => {
  const res = await app.request(`${origin}/write`);
  return res.headers.get("set-cookie") ?? "";
};
const read = async (cookie: string, path = "/read") =>
  (
    await app.request(`http://soko.test${path}`, { headers: { cookie } })
  ).json();

describe("セッションの Cookie", () => {
  test("https では __Host- の名前で Secure・HttpOnly・Lax・Path=/", async () => {
    const set = await write("https://soko.test");
    expect(set).toStartWith("__Host-soko_session=");
    expect(set).toContain("Secure");
    expect(set).toContain("HttpOnly");
    expect(set).toContain("SameSite=Lax");
    expect(set).toContain("Path=/");
    expect(set).toContain("Max-Age=3600");
  });

  test("http（ローカル）では soko_session で Secure なし", async () => {
    const set = await write("http://soko.test");
    expect(set).toStartWith("soko_session=");
    expect(set).not.toContain("Secure");
  });

  test("書いたものを読める", async () => {
    const cookie = (await write("http://soko.test")).split(";")[0] ?? "";
    expect(await read(cookie)).toEqual(dto);
  });

  test("期限切れ・別の鍵・壊れた値・形の違うものは null", async () => {
    const cookie = (await write("http://soko.test")).split(";")[0] ?? "";
    expect(await read(cookie, `/read?now=${dto.expiresAt}`)).toBeNull();
    expect(await read(cookie, "/read-other")).toBeNull();
    expect(await read("soko_session=abc")).toBeNull();
    const wrongShape = await cipher.encrypt(JSON.stringify({ userId: "u1" }));
    expect(await read(`soko_session=${wrongShape}`)).toBeNull();
  });

  test("消す", async () => {
    const res = await app.request("https://soko.test/delete");
    const set = res.headers.get("set-cookie") ?? "";
    expect(set).toStartWith("__Host-soko_session=;");
    expect(set).toContain("Max-Age=0");
  });
});
