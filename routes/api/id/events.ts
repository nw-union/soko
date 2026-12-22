import { defineHandler } from "void";
import {
  container,
  idClientConfig,
  idOrigin,
} from "../../../server/container.ts";
import { verifyIdEvent } from "../../../server/id/events.ts";
import { forgetRemoteJwks, getRemoteJwks } from "../../../server/id/jwks.ts";
import { log } from "../../../server/log/log.ts";
import { logAppError } from "../../../server/log/logger.ts";
import { onUserDeleted } from "../../../server/process/policy.ts";
import { match } from "@nw-union/nw-utils/lib/match";

// NWU ID からのイベントの受け口（SET の Push。RFC 8935）。いまは退会（user.deleted）だけ。
// 何度届いても同じ結果になる（消すだけ）。2xx を返すまで、id が送り直す
export const POST = defineHandler(async (c) => {
  const cfg = idClientConfig();
  if (!cfg) return c.json({ err: "not_configured" }, 503);
  const token = (await c.req.text()).trim();
  const url = `${idOrigin()}/api/events/jwks`;
  const opts = {
    idOrigin: idOrigin(),
    clientId: cfg.clientId,
    getJwks: () => getRemoteJwks(url),
  };
  // 鍵が替わった直後かもしれないので、1 回だけ鍵を取り直して確かめ直す
  let event = await verifyIdEvent(token, opts);
  if (!event) {
    forgetRemoteJwks(url);
    event = await verifyIdEvent(token, opts);
  }
  if (!event) {
    log().warn("id からのイベントを確かめられませんでした");
    // RFC 8935: 確かめられない SET は 400（id はログに残し、送り直す）
    return c.json({ err: "invalid_request" }, 400);
  }
  const r = await onUserDeleted(event.userId, container().memberUsecase);
  return match(r)
    .ok(() => c.body(null, 202))
    .err((e) => {
      logAppError(log(), e);
      return c.json({ err: "temporarily_unavailable" }, 503);
    })
    .exhaustive();
});
