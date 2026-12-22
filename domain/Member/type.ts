// メンバー集約のドメインの型。
// プロフィール・招待・パスキーは NWU ID（id.nw-union.net）が持つ。soko が持つのは、ログインのセッションと、soko を使ったことのあるメンバーだけ
import type { UserId } from "../shared/vo.ts";
import type { SessionId } from "./vo.ts";

/**
 * 画面に出すプロフィール. id の ID トークンのクレームから作る (workflow/session.ts の parseProfile)
 */
export type MemberProfile = {
  type: "MemberProfile";
  userId: UserId;
  name: string;
  // #rrggbb (未設定ならユーザー ID から決まる色)
  color: string;
  // id のアイコンの URL (http(s) だけ)
  image: string | null;
  // id に登録した日時. ホームの New を決める
  joinedAt: Date;
};

/**
 * id から受け取ったトークン. ログイン (認可コード) と取り直し (リフレッシュ) のどちらでも同じ形
 */
export type IdTokens = {
  type: "IdTokens";
  refreshToken: string;
  idToken: string;
  // ID トークンのクレーム (検証は adapter・server/id/oidc.ts が済ませている)
  claims: Record<string, unknown>;
};

/**
 * id にリフレッシュトークンを送った結果. 退会・ログアウト・取り消しで使えなくなっていれば Revoked
 */
export type RefreshResult = IdTokens | { type: "Revoked" };

/**
 * ログインのセッション (sessions テーブルの 1 行)
 */
export type Session = {
  type: "Session";
  id: SessionId;
  userId: UserId;
  refreshToken: string;
  idToken: string;
  profile: MemberProfile;
  // 最後に id から取り直した日時
  refreshedAt: Date;
  expiresAt: Date;
};

/**
 * 取り直した後のセッションの値
 */
export type RefreshedSession = Omit<Session, "type" | "id" | "userId"> & {
  type: "RefreshedSession";
};
