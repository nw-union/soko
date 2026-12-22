import { defineHandler } from "void";
import { sessionCipher } from "../../server/container.ts";
import {
  APP_CALLBACK_URL,
  isAppState,
  isCodeChallenge,
  issueAppCode,
} from "../../server/http/app-code.ts";
import { requireMember } from "../../server/http/session.ts";

// iOS アプリのログイン。アプリが ASWebAuthenticationSession で開く（?code_challenge=…&state=…）。
// ログインしていなければ、ページと同じく middleware/01.auth.ts が /auth/login（→ id）へ送り、終わるとここに戻ってくる
export const GET = defineHandler(async (c) => {
  const member = requireMember(c);
  const challenge = c.req.query("code_challenge");
  const state = c.req.query("state");
  const cipher = sessionCipher();
  if (!isCodeChallenge(challenge) || !isAppState(state) || !cipher)
    return c.text("アプリからログインし直してください。", 400);
  const code = await issueAppCode(cipher, member, challenge, Date.now());
  return c.redirect(
    `${APP_CALLBACK_URL}?${new URLSearchParams({ code, state })}`,
  );
});
