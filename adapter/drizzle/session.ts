// セッションのリポジトリ（sessions テーブル）。id のトークンは SESSION_SECRET で暗号化して置く。
// 日時の列は ISO 8601（toISOString。桁がそろうので文字列のまま比べられる）
import { stepAsync } from "@nw-union/nw-utils/lib/rslt";
import { sql } from "void/db";
import type { SessionRepositoryPort } from "../../domain/Member/port.ts";
import type { MemberProfile, Session } from "../../domain/Member/type.ts";
import type { SessionId } from "../../domain/Member/vo.ts";
import type { UserId } from "../../domain/shared/vo.ts";
import type { Cipher } from "../crypto/cipher.ts";
import { type Database, query } from "./util.ts";

type Row = {
  id: string;
  user_id: string;
  refresh_token: string;
  id_token: string;
  profile: string;
  refreshed_at: string;
  expires_at: string;
};

type StoredProfile = Omit<MemberProfile, "type" | "userId" | "joinedAt"> & {
  joinedAt: string;
};

const toStoredProfile = (p: MemberProfile): string =>
  JSON.stringify({
    name: p.name,
    color: p.color,
    image: p.image,
    joinedAt: p.joinedAt.toISOString(),
  } satisfies StoredProfile);

// 鍵を替えた・壊れているなど, 読めない行はないものとする（ログインし直してもらう）
const toSession = async (
  row: Row | undefined,
  cipher: Cipher,
): Promise<Session | null> => {
  if (!row) return null;
  try {
    const p = JSON.parse(row.profile) as StoredProfile;
    const userId = row.user_id as UserId;
    return {
      type: "Session",
      id: row.id as SessionId,
      userId,
      refreshToken: await cipher.decrypt(row.refresh_token),
      idToken: await cipher.decrypt(row.id_token),
      profile: {
        type: "MemberProfile",
        userId,
        name: p.name,
        color: p.color,
        image: p.image,
        joinedAt: new Date(p.joinedAt),
      },
      refreshedAt: new Date(row.refreshed_at),
      expiresAt: new Date(row.expires_at),
    };
  } catch {
    return null;
  }
};

const COLUMNS = sql`id, user_id, refresh_token, id_token, profile, refreshed_at, expires_at`;

export const newSessionRepository = (
  db: Database,
  cipher: Cipher,
): SessionRepositoryPort => ({
  insertSession: (s) =>
    query("insertSession", async () => {
      await db.run(sql`
        INSERT INTO sessions (id, user_id, refresh_token, id_token, profile, refreshed_at, expires_at)
        VALUES (${s.id}, ${s.userId}, ${await cipher.encrypt(s.refreshToken)}, ${await cipher.encrypt(s.idToken)},
          ${toStoredProfile(s.profile)}, ${s.refreshedAt.toISOString()}, ${s.expiresAt.toISOString()})`);
    }),

  findSession: (id, now) =>
    stepAsync(
      query("findSession", () =>
        db.all<Row>(
          sql`SELECT ${COLUMNS} FROM sessions WHERE id = ${id} AND expires_at > ${now.toISOString()}`,
        ),
      ),
      ([row]) => toSession(row, cipher),
    ),

  lockRefresh: (id, now, until) =>
    stepAsync(
      query("lockRefresh", () =>
        db.all<Row>(sql`
        UPDATE sessions SET refreshing_until = ${until.toISOString()}
        WHERE id = ${id} AND expires_at > ${now.toISOString()}
          AND (refreshing_until IS NULL OR refreshing_until <= ${now.toISOString()})
        RETURNING ${COLUMNS}`),
      ),
      ([row]) => toSession(row, cipher),
    ),

  saveRefreshed: (id, r) =>
    query("saveRefreshed", async () => {
      await db.run(sql`
        UPDATE sessions SET
          refresh_token = ${await cipher.encrypt(r.refreshToken)},
          id_token = ${await cipher.encrypt(r.idToken)},
          profile = ${toStoredProfile(r.profile)},
          refreshed_at = ${r.refreshedAt.toISOString()},
          expires_at = ${r.expiresAt.toISOString()},
          refreshing_until = NULL
        WHERE id = ${id}`);
    }),

  unlockRefresh: (id) =>
    query("unlockRefresh", async () => {
      await db.run(
        sql`UPDATE sessions SET refreshing_until = NULL WHERE id = ${id}`,
      );
    }),

  deleteSession: (id) =>
    query("deleteSession", async () => {
      await db.run(sql`DELETE FROM sessions WHERE id = ${id}`);
    }),

  deleteExpiredSessions: (now) =>
    query("deleteExpiredSessions", async () => {
      await db.run(
        sql`DELETE FROM sessions WHERE expires_at <= ${now.toISOString()}`,
      );
    }),
});
