import { describe, expect, test } from "bun:test";
import { newCipher } from "../../adapter/crypto/cipher.ts";
import type { SessionDto } from "../../domain/Member/api.ts";
import {
  APP_CODE_MS,
  isAppState,
  isCodeChallenge,
  issueAppCode,
  redeemAppCode,
  toCodeChallenge,
} from "./app-code.ts";

const NOW = 1_800_000_000_000;
const cipher = newCipher(new Uint8Array(32).fill(1));
const verifier = "v".repeat(43);

const session: SessionDto = {
  sessionId: "A".repeat(43),
  userId: "u1",
  name: "テスト",
  color: "#123456",
  image: null,
  joinedAt: "2026-01-01T00:00:00.000Z",
  issuedAt: NOW,
  freshUntil: NOW + 1,
  expiresAt: NOW + 60 * 60 * 1000,
};

const issue = async () =>
  issueAppCode(cipher, session, await toCodeChallenge(verifier), NOW);

describe("アプリに渡すコード", () => {
  test("challenge は RFC 7636 の例と同じ値になる", async () => {
    expect(
      await toCodeChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"),
    ).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });

  test("正しい verifier ならセッションに換えられる", async () => {
    expect(await redeemAppCode(cipher, await issue(), verifier, NOW)).toEqual(
      session,
    );
  });

  test("verifier が違う・形が違うなら null", async () => {
    const code = await issue();
    for (const v of ["w".repeat(43), "short", undefined])
      expect(await redeemAppCode(cipher, code, v, NOW)).toBeNull();
  });

  test("期限切れなら null", async () => {
    expect(
      await redeemAppCode(cipher, await issue(), verifier, NOW + APP_CODE_MS),
    ).toBeNull();
  });

  test("別の鍵・壊れた値・同じ鍵で暗号化した別の値は null", async () => {
    const other = newCipher(new Uint8Array(32).fill(2));
    const cookie = await cipher.encrypt(JSON.stringify(session));
    expect(await redeemAppCode(other, await issue(), verifier, NOW)).toBeNull();
    for (const code of ["abc", cookie, undefined])
      expect(await redeemAppCode(cipher, code, verifier, NOW)).toBeNull();
  });

  test("challenge と state の形を確かめる", () => {
    expect(isCodeChallenge("a".repeat(43))).toBe(true);
    expect(isCodeChallenge("a".repeat(42))).toBe(false);
    expect(isCodeChallenge(undefined)).toBe(false);
    expect(isAppState("a".repeat(16))).toBe(true);
    expect(isAppState("a&code=x".repeat(4))).toBe(false);
  });
});
