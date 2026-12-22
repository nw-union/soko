import { describe, expect, test } from "bun:test";
import { loginUrl, safeReturnTo } from "./session.ts";

describe("safeReturnTo", () => {
  test.each([
    ["/", "/"],
    ["/videos/abc?t=10", "/videos/abc?t=10"],
    ["/debug", "/debug"],
  ])("同じサイトのパスはそのまま: %s", (input, expected) => {
    expect(safeReturnTo(input)).toBe(expected);
  });

  test.each([
    [undefined],
    [null],
    [""],
    ["https://evil.example/"],
    ["//evil.example/"],
    ["/\\evil.example/"],
    ["/\t/evil.example/"],
    ["/\n/evil.example/"],
    ["/a b"],
    ["/auth/login"],
    ["/auth/callback?code=x"],
    ["javascript:alert(1)"],
  ])("ほかのサイト・ログインの入口・おかしな値は / にする: %p", (input) => {
    expect(safeReturnTo(input)).toBe("/");
  });
});

describe("loginUrl", () => {
  test("戻る先を付ける", () => {
    expect(loginUrl("/videos/abc?t=10")).toBe(
      "/auth/login?return_to=%2Fvideos%2Fabc%3Ft%3D10",
    );
  });
  test("ほかのサイトは / にする", () => {
    expect(loginUrl("//evil.example/")).toBe("/auth/login?return_to=%2F");
  });
});
