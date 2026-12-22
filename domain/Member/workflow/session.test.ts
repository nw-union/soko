import { describe, expect, test } from "bun:test";
import {
  errAsync,
  okAsync,
  unwrap,
  unwrapErr,
} from "@nw-union/nw-utils/lib/rslt/testing";
import { newExternalError } from "../../shared/error.ts";
import type { ClockPort, RandomPort } from "../../shared/port.ts";
import { mustUserId } from "../../shared/vo.test.ts";
import type { IdProviderPort, SessionRepositoryPort } from "../port.ts";
import type { RefreshResult, Session } from "../type.ts";
import { createSessionId } from "../vo.ts";
import {
  FRESH_MS,
  isRefreshedSince,
  newSessionWorkflow,
  parseProfile,
  SESSION_DAYS,
} from "./session.ts";

// ----------------------------------------------------------------------------
// Fake・テストデータ
// ----------------------------------------------------------------------------
const NOW = new Date("2026-12-22T00:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;
const clock: ClockPort = { now: () => NOW };
const random: RandomPort = {
  bytes: (n) => new Uint8Array(n).fill(1),
  float: () => 0,
};
const SID = createSessionId(new Uint8Array(32).fill(1));

const claims = (extra: Record<string, unknown> = {}) => ({
  sub: "user1",
  name: "  たろう ",
  color: "#FF8800",
  picture: "https://id.example/files/avatars/a.png",
  joined_at: "2026-01-01T00:00:00.000Z",
  ...extra,
});

const tokens = (extra: Record<string, unknown> = {}) => ({
  type: "IdTokens" as const,
  refreshToken: "rt2",
  idToken: "it2",
  claims: claims(extra),
});

const session = (over: Partial<Session> = {}): Session => ({
  type: "Session",
  id: SID,
  userId: mustUserId("user1"),
  refreshToken: "rt1",
  idToken: "it1",
  profile: unwrap(parseProfile(claims({ name: "前の名前" }))),
  refreshedAt: new Date(NOW.getTime() - 10 * 60 * 1000),
  expiresAt: new Date(NOW.getTime() + DAY_MS),
  ...over,
});

const newFakes = (
  init: {
    row?: Session | null;
    // lockRefresh が返す行 (省略すると row)
    locked?: Session | null;
    refresh?: () => ReturnType<IdProviderPort["refresh"]>;
  } = {},
) => {
  const calls: string[] = [];
  const saved: unknown[] = [];
  const upserted: { user: string; joinedAt: Date }[] = [];
  const refreshedWith: string[] = [];
  const row = init.row === undefined ? session() : init.row;
  const sessions: SessionRepositoryPort = {
    insertSession: (s) => {
      saved.push(s);
      return okAsync();
    },
    findSession: () => okAsync(row),
    lockRefresh: () => {
      calls.push("lock");
      return okAsync(init.locked === undefined ? row : init.locked);
    },
    saveRefreshed: (_, r) => {
      calls.push("save");
      saved.push(r);
      return okAsync();
    },
    unlockRefresh: () => {
      calls.push("unlock");
      return okAsync();
    },
    deleteSession: () => {
      calls.push("delete");
      return okAsync();
    },
    deleteExpiredSessions: () => okAsync(),
  };
  const idp: IdProviderPort = {
    refresh: (rt) => {
      refreshedWith.push(rt);
      return init.refresh ? init.refresh() : okAsync(tokens() as RefreshResult);
    },
  };
  const wf = newSessionWorkflow(
    sessions,
    {
      upsertMember: (user, joinedAt) => {
        upserted.push({ user, joinedAt });
        return okAsync();
      },
    },
    idp,
    clock,
    random,
  );
  return { wf, calls, saved, upserted, refreshedWith };
};

// ----------------------------------------------------------------------------
// Step
// ----------------------------------------------------------------------------
describe("parseProfile", () => {
  test("名前は前後の空白を除き, 色は小文字にする", () => {
    const p = unwrap(parseProfile(claims()));
    expect(p).toMatchObject({
      userId: "user1",
      name: "たろう",
      color: "#ff8800",
      image: "https://id.example/files/avatars/a.png",
    });
    expect(p.joinedAt.toISOString()).toBe("2026-01-01T00:00:00.000Z");
  });

  test("名前がない・色と画像が正しくないなら, 代わりの値にする", () => {
    const p = unwrap(
      parseProfile(
        claims({ name: " ", color: "red;x", picture: "javascript:alert(1)" }),
      ),
    );
    expect(p.name).toBe("メンバー");
    expect(p.color).toMatch(/^#[0-9a-f]{6}$/);
    expect(p.image).toBeNull();
  });

  test.each([
    ["sub がない", { sub: undefined }],
    ["joined_at がない", { joined_at: undefined }],
    ["joined_at が日時でない", { joined_at: "x" }],
  ])("%s なら ValidationError", (_, extra) => {
    expect(unwrapErr(parseProfile(claims(extra))).type).toBe("ValidationError");
  });
});

describe("isRefreshedSince", () => {
  test("Cookie を作った後に取り直したときだけ true", () => {
    const s = session({ refreshedAt: new Date(1000) });
    expect(isRefreshedSince(s, 999)).toBe(true);
    expect(isRefreshedSince(s, 1000)).toBe(false);
  });
});

// ----------------------------------------------------------------------------
// startSession
// ----------------------------------------------------------------------------
describe("startSession", () => {
  test("セッションを作り, メンバーに入れる", async () => {
    const { wf, saved, upserted } = newFakes();
    const { session: dto } = unwrap(
      await wf.startSession({
        refreshToken: "rt",
        idToken: "it",
        claims: claims(),
      }),
    );
    expect(dto).toMatchObject({
      sessionId: SID,
      userId: "user1",
      name: "たろう",
      issuedAt: NOW.getTime(),
      freshUntil: NOW.getTime() + FRESH_MS,
      expiresAt: NOW.getTime() + SESSION_DAYS * DAY_MS,
    });
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ refreshToken: "rt", idToken: "it" });
    expect(upserted).toEqual([
      { user: "user1", joinedAt: new Date("2026-01-01T00:00:00.000Z") },
    ]);
  });

  test("クレームが足りなければ, 何も保存しない", async () => {
    const { wf, saved } = newFakes();
    const r = await wf.startSession({
      refreshToken: "rt",
      idToken: "it",
      claims: claims({ sub: "" }),
    });
    expect(unwrapErr(r).type).toBe("ValidationError");
    expect(saved).toEqual([]);
  });
});

// ----------------------------------------------------------------------------
// refreshSession
// ----------------------------------------------------------------------------
describe("refreshSession", () => {
  const issuedAt = NOW.getTime() - 6 * 60 * 1000;

  test("id から取り直して保存し, 新しい値を返す", async () => {
    const { wf, calls, saved, refreshedWith, upserted } = newFakes();
    const evt = unwrap(await wf.refreshSession({ sessionId: SID, issuedAt }));
    expect(evt.type).toBe("Refreshed");
    if (evt.type !== "Refreshed") return;
    expect(evt.session.name).toBe("たろう");
    expect(refreshedWith).toEqual(["rt1"]);
    expect(calls).toEqual(["lock", "save"]);
    expect(saved[0]).toMatchObject({
      refreshToken: "rt2",
      idToken: "it2",
      refreshedAt: NOW,
    });
    expect(upserted).toHaveLength(1);
  });

  test("印を付けた時点の, 最新のリフレッシュトークンを使う", async () => {
    const { wf, refreshedWith } = newFakes({
      locked: session({ refreshToken: "rt-latest" }),
    });
    await wf.refreshSession({ sessionId: SID, issuedAt });
    expect(refreshedWith).toEqual(["rt-latest"]);
  });

  test("ほかのタブが取り直し済みなら, id に聞かずにその値を返す", async () => {
    const { wf, calls, refreshedWith } = newFakes({
      row: session({ refreshedAt: new Date(issuedAt + 1) }),
    });
    const evt = unwrap(await wf.refreshSession({ sessionId: SID, issuedAt }));
    expect(evt.type).toBe("Reloaded");
    expect(calls).toEqual([]);
    expect(refreshedWith).toEqual([]);
  });

  test("印を付けるまでの間に取り直し終えていたら, 印を外してその値を返す", async () => {
    const { wf, calls, refreshedWith } = newFakes({
      locked: session({ refreshedAt: new Date(issuedAt + 1) }),
    });
    const evt = unwrap(await wf.refreshSession({ sessionId: SID, issuedAt }));
    expect(evt.type).toBe("Reloaded");
    expect(calls).toEqual(["lock", "unlock"]);
    expect(refreshedWith).toEqual([]);
  });

  test("ほかのタブが取り直し中なら Busy", async () => {
    const { wf, refreshedWith } = newFakes({ locked: null });
    const evt = unwrap(await wf.refreshSession({ sessionId: SID, issuedAt }));
    expect(evt).toEqual({ type: "Busy" });
    expect(refreshedWith).toEqual([]);
  });

  test("id が断ったら, セッションを消して Ended", async () => {
    const { wf, calls } = newFakes({
      refresh: () => okAsync({ type: "Revoked" } as RefreshResult),
    });
    const evt = unwrap(await wf.refreshSession({ sessionId: SID, issuedAt }));
    expect(evt).toEqual({ type: "Ended" });
    expect(calls).toEqual(["lock", "delete"]);
  });

  test("id に届かなければ, 印を外して Unavailable", async () => {
    const { wf, calls } = newFakes({
      refresh: () => errAsync(newExternalError("down")),
    });
    const evt = unwrap(await wf.refreshSession({ sessionId: SID, issuedAt }));
    expect(evt.type).toBe("Unavailable");
    expect(calls).toEqual(["lock", "unlock"]);
  });

  test("別の人のトークンが返ってきたら, 保存しない", async () => {
    const { wf, calls } = newFakes({
      refresh: () => okAsync(tokens({ sub: "user2" }) as RefreshResult),
    });
    const r = await wf.refreshSession({ sessionId: SID, issuedAt });
    expect(unwrapErr(r).type).toBe("ValidationError");
    expect(calls).toEqual(["lock"]);
  });

  test.each([
    ["セッションがない", { row: null }, SID],
    ["ID の形が違う", {}, "short"],
  ])("%s なら Ended", async (_, init, sessionId) => {
    const { wf, calls } = newFakes(init);
    const evt = unwrap(await wf.refreshSession({ sessionId, issuedAt }));
    expect(evt).toEqual({ type: "Ended" });
    expect(calls).toEqual([]);
  });
});

// ----------------------------------------------------------------------------
// endSession
// ----------------------------------------------------------------------------
describe("endSession", () => {
  test("セッションを消し, ID トークンを返す", async () => {
    const { wf, calls } = newFakes();
    expect(unwrap(await wf.endSession({ sessionId: SID }))).toEqual({
      idToken: "it1",
    });
    expect(calls).toEqual(["delete"]);
  });

  test("セッションがなければ null", async () => {
    const { wf } = newFakes({ row: null });
    expect(unwrap(await wf.endSession({ sessionId: SID }))).toEqual({
      idToken: null,
    });
  });
});
