import { describe, expect, test } from "bun:test";
import { newMemberUsecase } from "./usecase.ts";

describe("newMemberUsecase", () => {
  test("セッションとメンバーのコマンドと Query をまとめて返す", () => {
    const uc = newMemberUsecase(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    expect(Object.keys(uc).sort()).toEqual(
      [
        // Commands: セッション
        "startSession",
        "refreshSession",
        "endSession",
        "purgeExpiredSessions",
        // Commands: メンバー
        "removeMember",
        // Queries
        "getMemberStatus",
      ].sort(),
    );
  });
});
