import { describe, expect, it } from "bun:test";
import { decodeBase64url } from "./base64url.ts";

describe("decodeBase64url", () => {
  it("base64url をバイト列にする", () => {
    expect(decodeBase64url("-_8")).toEqual(new Uint8Array([251, 255]));
  });

  it("壊れている場合, 例外にする", () => {
    expect(() => decodeBase64url("!!")).toThrow();
  });
});
