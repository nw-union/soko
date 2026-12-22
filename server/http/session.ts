// ログイン中のメンバー。middleware/01.auth.ts が Cookie（server/http/session-cookie.ts）から読んで、Context に置く。
// pages/ と routes/ は、ここの getMember・requireMember だけを使う
import { HTTPException } from "hono/http-exception";
import type { SessionDto } from "../../domain/Member/api.ts";

declare module "void" {
  interface CloudContextVariables {
    // ログイン中のメンバー（ログインしていなければ null）
    member: SessionDto | null;
  }
}

type HasGet = { get: (key: never) => unknown };

/**
 * ログイン中のメンバー. ログインしていなければ null
 */
export const getMember = (c: HasGet): SessionDto | null =>
  ((c.get as (key: string) => unknown)("member") as SessionDto | null) ?? null;

/**
 * ログイン中のメンバー. ログインしていなければ 401 にする（API 用）
 */
export const requireMember = (c: HasGet): SessionDto => {
  const member = getMember(c);
  if (!member)
    throw new HTTPException(401, {
      res: Response.json({ message: "ログインしてください" }, { status: 401 }),
    });
  return member;
};

/**
 * ログインの後に戻る先. 同じサイトのパスだけ（ほかのサイトへ飛ばされないように）.
 * ブラウザは URL の中のタブ・改行を捨て, \ を / と読むので, 空白・制御文字・\ を含むものは使わない
 */
export const safeReturnTo = (value: string | null | undefined): string =>
  value?.startsWith("/") &&
  !value.startsWith("//") &&
  !value.startsWith("/auth/") &&
  // biome-ignore lint/suspicious/noControlCharactersInRegex: 制御文字を弾くための正規表現
  !/[\\\s\u0000-\u001f\u007f]/.test(value)
    ? value
    : "/";

/** ログインの入口（戻る先を付ける） */
export const loginUrl = (returnTo: string) =>
  `/auth/login?return_to=${encodeURIComponent(safeReturnTo(returnTo))}`;
