// メンバー集約の出口の I/F (副作用). adapter/ が実装する
import type { ResultAsync } from "@nw-union/nw-utils/lib/rslt";
import type { AppError } from "../shared/error.ts";
import type { UserId } from "../shared/vo.ts";
import type { RefreshedSession, RefreshResult, Session } from "./type.ts";
import type { SessionId } from "./vo.ts";

/**
 * セッションのリポジトリ (sessions テーブル). トークンの暗号化は adapter が行う (ドメインは平文で扱う)
 */
export interface SessionRepositoryPort {
  insertSession(session: Session): ResultAsync<void, AppError>;

  // 期限内のセッション. なければ (期限切れも) null
  findSession(id: SessionId, now: Date): ResultAsync<Session | null, AppError>;

  // 取り直し中の印を付ける. 誰も取り直していなければ (印が空か now 以前) 印を until にし, その時点の行を返す. 付けられなければ null.
  // 確認と印を付けるのを 1 文で行う (同時に開いたタブのうち 1 本だけが id に聞く. リフレッシュトークンは使うたびに変わるので, 2 本が使うと失効する)
  lockRefresh(
    id: SessionId,
    now: Date,
    until: Date,
  ): ResultAsync<Session | null, AppError>;

  // 取り直した値を保存し, 印を外す
  saveRefreshed(
    id: SessionId,
    refreshed: RefreshedSession,
  ): ResultAsync<void, AppError>;

  // 印を外す (id に届かなかったとき)
  unlockRefresh(id: SessionId): ResultAsync<void, AppError>;

  deleteSession(id: SessionId): ResultAsync<void, AppError>;

  // 期限の切れたセッションを消す
  deleteExpiredSessions(now: Date): ResultAsync<void, AppError>;
}

/**
 * メンバーのリポジトリ (members テーブル)
 */
export interface MemberRepositoryPort {
  // メンバーを入れる (いれば登録日を上書きする)
  upsertMember(
    user: UserId,
    joinedAt: Date,
    now: Date,
  ): ResultAsync<void, AppError>;

  existsMember(user: UserId): ResultAsync<boolean, AppError>;

  // 退会したメンバーのデータを消す: セッション・メンバー・通知の購読・視聴記録. いなくても成功 (何度届いても同じ結果)
  deleteMemberData(user: UserId): ResultAsync<void, AppError>;
}

/**
 * NWU ID (OIDC の OP)
 */
export interface IdProviderPort {
  // リフレッシュトークンで, トークンを取り直す. 使えなくなっていれば Revoked. id に届かないなどは ExternalError
  refresh(refreshToken: string): ResultAsync<RefreshResult, AppError>;
}
