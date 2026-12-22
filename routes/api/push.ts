import { defineHandler } from "void";
import { container } from "../../server/container.ts";
import { respond } from "../../server/http/error.ts";
import { requireMember } from "../../server/http/session.ts";

// 新着動画のプッシュ通知の購読（端末ごと）。購読の作成はブラウザ（src/lib/client/push.ts）が行い、ここには結果を保存する

// 購読に使う VAPID の公開鍵。サーバーに鍵がなければ null（通知の設定を出さない）
export const GET = defineHandler(async (c) => {
  // 認証
  requireMember(c);
  // WF 実行: 購読に使う VAPID の公開鍵取得する
  return respond(
    c,
    container().notificationUsecase.getPublicKey(),
    (evt) => evt,
  );
});

// 購読を保存する。同じ端末（endpoint）なら、ログインしているユーザーと鍵を上書きする。
// アプリを開くたびにも送られ、プッシュサービス側で購読が変わったときに追いつく
export const POST = defineHandler(async (c) => {
  const member = requireMember(c);
  const body = await c.req.json().catch(() => null);
  return respond(
    c,
    container().notificationUsecase.subscribe({ userId: member.userId, body }),
    () => null,
  );
});

// 購読を消す（通知をオフにしたとき・ログアウトするとき）
export const DELETE = defineHandler(async (c) => {
  const member = requireMember(c);
  return respond(
    c,
    container().notificationUsecase.unsubscribe({
      userId: member.userId,
      endpoint: c.req.query("endpoint"),
    }),
    () => null,
  );
});
