import { defineHandler } from "void";
import { logout } from "../../server/id/oidc.ts";

// ログアウト（soko のセッションを消して、id のログアウトへ送る）。
// 別のサイトから勝手にログアウトさせられないよう POST だけ（Origin は middleware/01.auth.ts が確かめる）
export const POST = defineHandler((c) => logout(c));
