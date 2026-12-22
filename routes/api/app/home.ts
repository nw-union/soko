import { defineHandler } from "void";
import { container } from "../../../server/container.ts";
import { respond } from "../../../server/http/error.ts";
import { requireMember } from "../../../server/http/session.ts";
import { idAccountUrl } from "../../../server/id/oidc.ts";

// iOS アプリのホーム。Web の / のページ（pages/index.server.ts）と同じ内容に、ログイン中のメンバーを添えて返す。
// アプリはページを開かないので、セッションの取り直し（middleware/01.auth.ts）もここで行う
export const GET = defineHandler(async (c) => {
  const member = requireMember(c);
  return respond(
    c,
    container().contentUsecase.getHomeFeed({
      userId: member.userId,
      joinedAt: member.joinedAt,
    }),
    (feed) => ({
      user: { name: member.name, color: member.color, image: member.image },
      idAccountUrl: idAccountUrl(),
      ...feed,
    }),
  );
});
