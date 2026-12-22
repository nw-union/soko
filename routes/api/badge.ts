import { defineHandler } from "void";
import { requireMember } from "../../server/http/session.ts";
import { container } from "../../server/container.ts";
import { respond } from "../../server/http/error.ts";

// アプリのアイコンのバッジに出す、未視聴の New の本数。ブラウザ（src/lib/client/push.ts）が取りに来る
export const GET = defineHandler(async (c) => {
  const member = requireMember(c);
  return respond(
    c,
    container().contentUsecase.getBadgeCount({ userId: member.userId }),
    (evt) => evt,
  );
});
