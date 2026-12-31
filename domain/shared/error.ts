/**
 * アプリケーションエラー
 *
 * nw-utils の lib/err のエラー (標準の Error + 文字列リテラルの `type`) に, soko で使うものを足した判別共用体.
 * `match(e).with({ type: ... }).exhaustive()` で網羅的に分岐できる.
 *
 * ValidationError の message は, 自分で作るときはそのまま画面に出してよい文言にする
 * (VO のエラーは, 理由が details に英語で入る)
 */
import {
  BaseError,
  type NotFoundError,
  type ValidationError,
} from "@nw-union/nw-utils/lib/err";

export { NotFoundError, ValidationError } from "@nw-union/nw-utils/lib/err";

export type AppError =
  | ValidationError
  | NotFoundError
  | ConflictError
  | DatabaseError
  | ExternalError;

/**
 * 今の状態では受け付けられない時のエラー (プレイリストが既に登録されている, など)
 *
 * message はそのまま画面に出してよい文言にする
 */
export class ConflictError extends BaseError {
  get type() {
    return "ConflictError" as const;
  }
}

/**
 * データベース関連の致命的なエラー
 */
export class DatabaseError extends BaseError {
  get type() {
    return "DatabaseError" as const;
  }

  constructor(message: string, cause?: unknown) {
    super(message, [], cause);
  }
}

/**
 * 外部のサービス (YouTube Data API など) 関連のエラー
 */
export class ExternalError extends BaseError {
  get type() {
    return "ExternalError" as const;
  }

  constructor(message: string, cause?: unknown) {
    super(message, [], cause);
  }
}

/**
 * ValidationError を見せるときの文言. VO のエラーは理由 (details), それ以外は message
 */
export const validationMessage = (e: ValidationError): string =>
  e.details[0] ?? e.message;

/**
 * 内部のエラー (DB・外部のサービス) のときに見せる文言. エラーの中身は見せず, ログにだけ残す
 */
export const INTERNAL_MESSAGE =
  "サーバーでエラーが発生しました。時間をおいて、もう一度お試しください";
