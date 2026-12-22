import { defineHandler } from "void";
import { finishLogin } from "../../server/id/oidc.ts";

// NWU ID から戻ってくるところ（認可コードを受け取って、セッションを作る）。id に登録した redirect_uri
export const GET = defineHandler((c) => finishLogin(c));
