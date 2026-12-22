// メンバー集約の入口の I/F（ユースケース）: MemberUsecase と、Cmd / Evt / Query / View / DTO。
// プロフィール・招待・パスキーは NWU ID（id.nw-union.net）にある。soko が持つのはログインのセッションと、soko を使ったことのあるメンバーだけ。
// Web 層（pages/ routes/ middleware/ crons/）は、ここに定義した型と server/container.ts の memberUsecase だけを使う
import type { ResultAsync } from "@nw-union/nw-utils/lib/rslt";
import type { AppError } from "../shared/error.ts";

// ----------------------------------------------------------------------------
// Commands: セッション (workflow/session.ts)
// ----------------------------------------------------------------------------
/**
 * StartSession ログインする
 *
 * id から受け取ったトークン (認可コードの交換と ID トークンの検証は Web 層の server/id/oidc.ts が済ませている) でセッションを作り,
 * メンバーに入れる. ID トークンのクレームが足りなければ ValidationError
 */
type StartSession = (
  cmd: StartSessionCmd,
) => ResultAsync<StartSessionEvt, AppError>;

export type StartSessionCmd = {
  refreshToken: string;
  idToken: string;
  claims: Record<string, unknown>;
};
export type StartSessionEvt = { session: SessionDto };

/**
 * RefreshSession セッションを取り直す
 *
 * Cookie の値が古くなったら (SessionDto の freshUntil), ページを開いたときに呼ぶ. 結果は:
 * - Refreshed: id から取り直した. Cookie を作り直す
 * - Reloaded: ほかのタブが先に取り直していた. その値で Cookie を作り直す (id には聞かない)
 * - Busy: ほかのタブが取り直している最中. 古い Cookie のまま通す
 * - Unavailable: id に届かなかった. 古い Cookie のまま通す (error はログに残す)
 * - Ended: セッションがない・期限切れ・id が断った (退会・ログアウト). ログアウトにする
 */
type RefreshSession = (
  cmd: RefreshSessionCmd,
) => ResultAsync<RefreshSessionEvt, AppError>;

export type RefreshSessionCmd = {
  // Cookie のまま
  sessionId: unknown;
  // Cookie を作った日時 (SessionDto の issuedAt)
  issuedAt: number;
};
export type RefreshSessionEvt =
  | { type: "Refreshed"; session: SessionDto }
  | { type: "Reloaded"; session: SessionDto }
  | { type: "Busy" }
  | { type: "Unavailable"; error: AppError }
  | { type: "Ended" };

/**
 * EndSession ログアウトする
 *
 * セッションを消し, id のログアウトに渡す ID トークンを返す (セッションがなければ null)
 */
type EndSession = (cmd: EndSessionCmd) => ResultAsync<EndSessionEvt, AppError>;

export type EndSessionCmd = { sessionId: unknown };
export type EndSessionEvt = { idToken: string | null };

/**
 * PurgeExpiredSessions 期限の切れたセッションを消す (cron)
 */
type PurgeExpiredSessions = () => ResultAsync<void, AppError>;

// ----------------------------------------------------------------------------
// Commands: メンバー (workflow/member.ts)
// ----------------------------------------------------------------------------
/**
 * RemoveMember 退会したメンバーを消す
 *
 * id からのイベント (user.deleted) で呼ぶ. セッション・メンバー・通知の購読・視聴記録を消す. 何度呼んでも同じ結果
 */
type RemoveMember = (cmd: RemoveMemberCmd) => ResultAsync<void, AppError>;

export type RemoveMemberCmd = { userId: string };

// ----------------------------------------------------------------------------
// Queries
// ----------------------------------------------------------------------------
/**
 * GetMemberStatus メンバーがいるか (退会していないか)
 *
 * 外部のアプリ (MCP) のアクセストークンは DB を引かずに検証するので, 退会した人のトークンを止めるのに使う.
 * soko を一度も開いていない人もいない扱いになる
 */
type GetMemberStatus = (
  q: GetMemberStatusQuery,
) => ResultAsync<MemberStatusView, AppError>;

export type GetMemberStatusQuery = { userId: string };
export type MemberStatusView = { active: boolean };

// ----------------------------------------------------------------------------
// Usecase
// ----------------------------------------------------------------------------
export interface MemberUsecase {
  // Commands: セッション
  startSession: StartSession;
  refreshSession: RefreshSession;
  endSession: EndSession;
  purgeExpiredSessions: PurgeExpiredSessions;
  // Commands: メンバー
  removeMember: RemoveMember;

  // Queries
  getMemberStatus: GetMemberStatus;
}

// ----------------------------------------------------------------------------
// DTO
// ----------------------------------------------------------------------------
/**
 * ログイン中のセッション. Web 層が Cookie に入れる (server/http/session-cookie.ts). 日時は Unix 時間のミリ秒
 */
export type SessionDto = {
  sessionId: string;
  userId: string;
  name: string;
  color: string;
  image: string | null;
  // ISO 8601
  joinedAt: string;
  // この値を作った日時
  issuedAt: number;
  // この日時までは id に聞かずに使う
  freshUntil: number;
  expiresAt: number;
};
