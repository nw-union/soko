import { stepAsync } from "@nw-union/nw-utils/lib/rslt";
import { sql } from "void/db";
import type { MemberRepositoryPort } from "../../domain/Member/port.ts";
import { type Database, query } from "./util.ts";

export const newMemberRepository = (db: Database): MemberRepositoryPort => ({
  upsertMember: (user, joinedAt, now) =>
    stepAsync(
      query("upsertMember", () =>
        db.run(sql`
        INSERT INTO members (user_id, joined_at, updated_at)
        VALUES (${user}, ${joinedAt.toISOString()}, ${now.toISOString()})
        ON CONFLICT (user_id) DO UPDATE SET joined_at = excluded.joined_at, updated_at = excluded.updated_at`),
      ),
      () => undefined,
    ),

  existsMember: (user) =>
    stepAsync(
      query("existsMember", () =>
        db.all<{ found: number }>(
          sql`SELECT 1 AS found FROM members WHERE user_id = ${user} LIMIT 1`,
        ),
      ),
      (rows) => rows.length > 0,
    ),

  deleteMemberData: (user) =>
    // 1 文ずつ消す（drizzle の batch は db.run(sql) を受け付けない）。途中で失敗しても, id がイベントを送り直すので消し直せる
    query("deleteMemberData", async () => {
      await db.run(sql`DELETE FROM sessions WHERE user_id = ${user}`);
      await db.run(sql`DELETE FROM push_subscriptions WHERE user_id = ${user}`);
      await db.run(sql`DELETE FROM video_watches WHERE user_id = ${user}`);
      await db.run(sql`DELETE FROM members WHERE user_id = ${user}`);
    }),
});
