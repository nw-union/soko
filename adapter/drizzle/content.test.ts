import { Database as Sqlite } from "bun:sqlite";
import { describe, expect, it } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { unwrap } from "@nw-union/nw-utils/lib/rslt/testing";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { mustUserId } from "../../domain/shared/vo.test.ts";
import { newContentRepository } from "./content.ts";
import { newMemberRepository } from "./member.ts";
import type { Database } from "./util.ts";

const MIGRATIONS = new URL("../../db/migrations/", import.meta.url);

// マイグレーションをすべて流した, 空の DB (D1 の代わりにメモリ上の SQLite を使う)
const newDb = () => {
  const sqlite = new Sqlite(":memory:");
  for (const file of readdirSync(MIGRATIONS).sort())
    if (file.endsWith(".sql"))
      sqlite.exec(readFileSync(new URL(file, MIGRATIONS), "utf8"));
  return drizzle(sqlite) as unknown as Database;
};

describe("listMembers", () => {
  it("NWU ID でログインした人の登録日時を返し, いない人は含めない", async () => {
    // Arrange:
    const db = newDb();
    const user = mustUserId("new-user");
    const joinedAt = new Date("2026-12-22T01:02:03.456Z");
    unwrap(
      await newMemberRepository(db).upsertMember(user, joinedAt, joinedAt),
    );

    // Act:
    const actual = await newContentRepository(db).listMembers([
      user,
      mustUserId("unknown"),
    ]);

    // Assert:
    expect(unwrap(actual)).toEqual([{ id: user, joinedAt }]);
  });
});
