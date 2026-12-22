import { describe, expect, it } from "bun:test";
import { newCipher, parseSessionSecret } from "./cipher.ts";

const KEY = new Uint8Array(32).fill(1);
const cipher = newCipher(KEY);

// jose の CompactEncrypt（alg: dir, enc: A256GCM）で KEY を使って作った値
const WRITTEN_BY_JOSE =
  "eyJhbGciOiJkaXIiLCJlbmMiOiJBMjU2R0NNIn0..Ak-IY9kcUprTj0op.GgwB1fn-M3qc3pCTgt8exBuHgVY.XfoSGxMoLRiHqgy3WZFmww";

describe("newCipher", () => {
  it.each(["", "a", "日本語🍺", "z".repeat(100_000)])(
    "暗号化したものを復号できる (%#)",
    async (plain) => {
      expect(await cipher.decrypt(await cipher.encrypt(plain))).toBe(plain);
    },
  );

  it("jose で作った値を読める (前の版で書いた Cookie と DB の行)", async () => {
    expect(await cipher.decrypt(WRITTEN_BY_JOSE)).toBe("jose で書いた値");
  });

  it("同じ値でも、毎回違う暗号文になる", async () => {
    expect(await cipher.encrypt("a")).not.toBe(await cipher.encrypt("a"));
  });

  it("別の鍵では例外になる", async () => {
    const other = newCipher(new Uint8Array(32).fill(2));
    await expect(other.decrypt(WRITTEN_BY_JOSE)).rejects.toThrow();
  });

  const parts = WRITTEN_BY_JOSE.split(".");
  const replaced = (i: number, value: string) =>
    parts.map((part, j) => (i === j ? value : part)).join(".");
  const flipped = (i: number) =>
    replaced(i, (parts[i]?.[0] === "A" ? "B" : "A") + parts[i]?.slice(1));

  it.each([
    ["空", ""],
    ["形が違う", "abc"],
    ["中身がすべて空", "...."],
    ["部分が多い", `${WRITTEN_BY_JOSE}.x`],
    ["ヘッダーが違う", flipped(0)],
    ["暗号化した鍵がある", replaced(1, "AA")],
    ["IV を変えた", flipped(2)],
    ["IV が短い", replaced(2, "AAAA")],
    ["暗号文を変えた", flipped(3)],
    ["認証タグを変えた", flipped(4)],
    ["認証タグが短い", replaced(4, "AAAA")],
  ])("%s値は例外になる", async (_, token) => {
    await expect(cipher.decrypt(token)).rejects.toThrow();
  });
});

describe("parseSessionSecret", () => {
  it("32 バイトの base64url だけを鍵にする", () => {
    expect(parseSessionSecret("A".repeat(43))).toEqual(new Uint8Array(32));
    expect(parseSessionSecret("A".repeat(42))).toBeNull();
    expect(parseSessionSecret(`${"A".repeat(42)}=`)).toBeNull();
    expect(parseSessionSecret(undefined)).toBeNull();
  });
});
