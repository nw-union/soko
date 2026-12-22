import { describe, expect, test } from "bun:test";
import {
  okAsync,
  unwrap,
  unwrapErr,
} from "@nw-union/nw-utils/lib/rslt/testing";
import { newMemberWorkflow } from "./member.ts";

const newFakes = (members: string[]) => {
  const deleted: string[] = [];
  const wf = newMemberWorkflow({
    existsMember: (user) => okAsync(members.includes(user)),
    deleteMemberData: (user) => {
      deleted.push(user);
      return okAsync();
    },
  });
  return { wf, deleted };
};

describe("removeMember", () => {
  test("その人のデータを消す", async () => {
    const { wf, deleted } = newFakes(["user1"]);
    unwrap(await wf.removeMember({ userId: "user1" }));
    expect(deleted).toEqual(["user1"]);
  });

  test("ID が空なら ValidationError", async () => {
    const { wf, deleted } = newFakes([]);
    expect(unwrapErr(await wf.removeMember({ userId: "" })).type).toBe(
      "ValidationError",
    );
    expect(deleted).toEqual([]);
  });
});

describe("getMemberStatus", () => {
  test("メンバーがいるか", async () => {
    const { wf } = newFakes(["user1"]);
    expect(unwrap(await wf.getMemberStatus({ userId: "user1" }))).toEqual({
      active: true,
    });
    expect(unwrap(await wf.getMemberStatus({ userId: "user2" }))).toEqual({
      active: false,
    });
  });
});
