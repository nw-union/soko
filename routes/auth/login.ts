import { defineHandler } from "void";
import { startLogin } from "../../server/id/oidc.ts";

// NWU ID でログインする（id の認可エンドポイントへ送る）。?return_to=<パス> で、ログインの後に戻る
export const GET = defineHandler((c) => startLogin(c));
