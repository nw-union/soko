import { defineHandler } from "void";
import { sessionCipher } from "../../../server/container.ts";
import { redeemAppCode } from "../../../server/http/app-code.ts";
import { writeSessionCookie } from "../../../server/http/session-cookie.ts";

// iOS アプリのログインの仕上げ。/app/authorize で受け取ったコードを、Web と同じセッションの Cookie に換える
export const POST = defineHandler(async (c) => {
  const body = (await c.req.json().catch(() => null)) as {
    code?: unknown;
    verifier?: unknown;
  } | null;
  const cipher = sessionCipher();
  const now = Date.now();
  const session = cipher
    ? await redeemAppCode(cipher, body?.code, body?.verifier, now)
    : null;
  if (!cipher || !session)
    return c.json(
      { message: "ログインできませんでした。もう一度お試しください" },
      400,
    );
  await writeSessionCookie(c, cipher, session, now);
  return c.body(null, 204);
});
