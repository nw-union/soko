import { defineHandler } from "void";
import { container } from "../../../server/container.ts";
import { respond } from "../../../server/http/error.ts";
import { requireMember } from "../../../server/http/session.ts";

// デバッグ画面 (pages/debug.svelte) から, プレイリストを足す. 本文は { playlistId }
export const POST = defineHandler(async (c) => {
  requireMember(c);
  const body = (await c.req.json().catch(() => null)) as {
    playlistId?: unknown;
  } | null;
  return respond(
    c,
    container().contentUsecase.createPlaylist({
      // 文字列でなければ空にする (形式の検証はドメインで行う)
      playlistId: typeof body?.playlistId === "string" ? body.playlistId : "",
    }),
    (evt) => evt,
  );
});
