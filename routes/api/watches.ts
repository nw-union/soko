import { defineHandler } from "void";
import { requireMember } from "../../server/http/session.ts";
import { container } from "../../server/container.ts";
import { respond } from "../../server/http/error.ts";

// 動画を見たことを記録する。再生が始まったとき・YouTube で開いたときに、ブラウザ（pages/index.svelte）が送る。
// 登録済みの動画だけを受け付け、同じ動画を何度送っても 1 行のまま（最初に見た日時が残る）
export const POST = defineHandler(async (c) => {
  const member = requireMember(c);
  const body = (await c.req.json().catch(() => null)) as {
    youtubeId?: unknown;
  } | null;
  return respond(
    c,
    container().contentUsecase.watch({
      userId: member.userId,
      youtubeId: body?.youtubeId,
    }),
    () => null,
  );
});

// 視聴記録を消して、未視聴に戻す
export const DELETE = defineHandler(async (c) => {
  const member = requireMember(c);
  return respond(
    c,
    container().contentUsecase.unwatch({
      userId: member.userId,
      youtubeId: c.req.query("youtubeId"),
    }),
    () => null,
  );
});
