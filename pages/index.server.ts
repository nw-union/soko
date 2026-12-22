import { endTime, startTime } from "hono/timing";
import { defineHandler, defineHead, type InferProps } from "void";
import { container } from "../server/container.ts";
import { valueOrThrow } from "../server/http/error.ts";
import { getMember, loginUrl } from "../server/http/session.ts";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  // 限定公開の動画も並ぶので、ミドルウェアだけに頼らずここでもログインを確かめる
  const member = getMember(c);
  if (!member) return c.redirect(loginUrl("/"));
  startTime(c, "feed");
  const feed = await valueOrThrow(
    container().contentUsecase.getHomeFeed({
      userId: member.userId,
      joinedAt: member.joinedAt,
    }),
  );
  endTime(c, "feed");
  return feed;
});

export const head = defineHead(() => ({ title: "Soko" }));
