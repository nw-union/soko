import { defineHandler } from "void";
import { requireMember } from "../../../../server/http/session.ts";
import { container } from "../../../../server/container.ts";
import { respond } from "../../../../server/http/error.ts";

// プレイリストを消す
export const DELETE = defineHandler(async (c) => {
  requireMember(c);
  return respond(
    c,
    container().contentUsecase.deletePlaylist({ id: c.req.param("id") ?? "" }),
    () => null,
  );
});
