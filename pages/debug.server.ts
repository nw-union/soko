import { defineHandler, defineHead, type InferProps } from "void";
import { container } from "../server/container.ts";
import { valueOrThrow } from "../server/http/error.ts";
import { getMember, loginUrl } from "../server/http/session.ts";

export type Props = InferProps<typeof loader>;

// 動画の同期とプレイリストの管理を手で行うデバッグ用の画面. ログインしている人だけが入れる
export const loader = defineHandler(async (c) => {
  if (!getMember(c)) return c.redirect(loginUrl("/debug"));
  return valueOrThrow(container().contentUsecase.listPlaylists());
});

export const head = defineHead(() => ({ title: "Debug | Soko" }));
