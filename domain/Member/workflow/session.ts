// ワークフロー: セッション (ログイン・取り直し・ログアウト)。
// ログインは NWU ID (id.nw-union.net) の OIDC. soko は id のリフレッシュトークンを DB に持ち, Cookie には表示用の値だけを入れる.
// Cookie の値は FRESH_MS ごとに, ページを開いたときに id から取り直す (名前などの変更と, 退会・id でのログアウトが伝わる)
import { match } from "@nw-union/nw-utils/lib/match";
import {
  err,
  ok,
  type Result,
  type ResultAsync,
  stepAsync,
} from "@nw-union/nw-utils/lib/rslt";
import {
  type AppError,
  newValidationErrorWithMessage,
  type ValidationError,
} from "../../shared/error.ts";
import type { ClockPort, RandomPort } from "../../shared/port.ts";
import { newUserId } from "../../shared/vo.ts";
import type { MemberUsecase, RefreshSessionEvt } from "../api.ts";
import { convToSessionDto, resolveColor, resolveImage } from "../converter.ts";
import type {
  IdProviderPort,
  MemberRepositoryPort,
  SessionRepositoryPort,
} from "../port.ts";
import type { IdTokens, MemberProfile, Session } from "../type.ts";
import {
  createSessionId,
  newSessionId,
  SESSION_ID_BYTES,
  type SessionId,
} from "../vo.ts";

// ----------------------------------------------------------------------------
// 依存
// ----------------------------------------------------------------------------
type SessionRepository = SessionRepositoryPort;
type MemberRepository = Pick<MemberRepositoryPort, "upsertMember">;

// ----------------------------------------------------------------------------
// 定数
// ----------------------------------------------------------------------------
const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** Cookie の値を id に聞かずに使う時間. 退会・id でのログアウト・名前の変更は, 最大これだけ遅れて伝わる */
export const FRESH_MS = 5 * MINUTE_MS;

/** セッションの寿命 (id のリフレッシュトークンの寿命と同じ). 取り直すたびに延びる */
export const SESSION_DAYS = 30;

/** 取り直し中の印の長さ. id に届かずに印が残っても, これだけ経てば次のタブが取り直す */
export const REFRESH_LOCK_MS = 10 * 1000;

/** 名前がないときに出す名前 */
const NAMELESS = "メンバー";

// ----------------------------------------------------------------------------
// Step
// ----------------------------------------------------------------------------
const invalidClaims = (message: string): ValidationError =>
  newValidationErrorWithMessage("id_token", message);

/**
 * ID トークンのクレームから, 画面に出すプロフィールを作る.
 * sub と joined_at (id 独自のクレーム) は必須. 色と画像は画面に出してよい値にする (style・src に埋め込むため)
 */
export const parseProfile = (
  claims: Record<string, unknown>,
): Result<MemberProfile, ValidationError> => {
  const { sub, name, color, picture, joined_at } = claims;
  const userId = newUserId(sub, "sub");
  if (userId.type === "Failure")
    return err(invalidClaims("ID トークンに sub がありません"));
  const joinedAt =
    typeof joined_at === "string" ? new Date(joined_at) : new Date(Number.NaN);
  if (Number.isNaN(joinedAt.getTime()))
    return err(invalidClaims("ID トークンに joined_at がありません"));
  const trimmed = typeof name === "string" ? name.trim() : "";
  return ok({
    type: "MemberProfile",
    userId: userId.value,
    name: trimmed || NAMELESS,
    color: resolveColor(color, userId.value),
    image: resolveImage(picture),
    joinedAt,
  });
};

/**
 * 新しいセッションを作る. 期限は SESSION_DAYS 日後
 */
export const createSession = (
  id: SessionId,
  tokens: IdTokens,
  profile: MemberProfile,
  now: Date,
): Session => ({
  type: "Session",
  id,
  userId: profile.userId,
  refreshToken: tokens.refreshToken,
  idToken: tokens.idToken,
  profile,
  refreshedAt: now,
  expiresAt: new Date(now.getTime() + SESSION_DAYS * DAY_MS),
});

/**
 * ほかのタブが, この Cookie を作った後に取り直したか
 */
export const isRefreshedSince = (session: Session, issuedAt: number): boolean =>
  session.refreshedAt.getTime() > issuedAt;

// ----------------------------------------------------------------------------
// 実装
// ----------------------------------------------------------------------------
export const newSessionWorkflow = (
  sessions: SessionRepository,
  members: MemberRepository,
  idp: IdProviderPort,
  clock: ClockPort,
  random: RandomPort,
): Pick<
  MemberUsecase,
  "startSession" | "refreshSession" | "endSession" | "purgeExpiredSessions"
> => {
  const ended: RefreshSessionEvt = { type: "Ended" };

  // id から取り直す (印を付けた後). 断られたらセッションを消してログアウトにする
  const refreshWithIdp = (
    session: Session,
    now: Date,
  ): ResultAsync<RefreshSessionEvt, AppError> =>
    idp.refresh(session.refreshToken).then((r) =>
      match(r)
        // id に届かない: 印を外して, 古い Cookie のまま通す
        .err(
          (error): ResultAsync<RefreshSessionEvt, AppError> =>
            stepAsync(sessions.unlockRefresh(session.id), () => ({
              type: "Unavailable" as const,
              error,
            })),
        )
        .ok((result) =>
          result.type === "Revoked"
            ? stepAsync(sessions.deleteSession(session.id), () => ended)
            : saveRefreshed(session, result, now),
        )
        .exhaustive(),
    );

  const saveRefreshed = (
    session: Session,
    tokens: IdTokens,
    now: Date,
  ): ResultAsync<RefreshSessionEvt, AppError> =>
    stepAsync(
      // Step 1. バリデーション: claims -> MemberProfile (別の人のトークンになっていたら, おかしいので止める)
      parseProfile(tokens.claims),
      (profile) =>
        profile.userId === session.userId
          ? ok(profile)
          : err(invalidClaims("ID トークンの sub がセッションと違います")),
      // Step 2. セッションの作り直し: MemberProfile -> Session
      (profile) => ({
        ...createSession(session.id, tokens, profile, now),
      }),
      // Step 3. DB 保存
      async (s) => {
        const saved = await sessions.saveRefreshed(s.id, {
          type: "RefreshedSession",
          refreshToken: s.refreshToken,
          idToken: s.idToken,
          profile: s.profile,
          refreshedAt: s.refreshedAt,
          expiresAt: s.expiresAt,
        });
        return saved.type === "Failure"
          ? saved
          : stepAsync(
              members.upsertMember(s.userId, s.profile.joinedAt, now),
              () => s,
            );
      },
      // Step 4. イベント発行
      (s) => ({
        type: "Refreshed" as const,
        session: convToSessionDto(s, now, FRESH_MS),
      }),
    );

  return {
    /**
     * ログインする
     */
    startSession: ({ refreshToken, idToken, claims }) => {
      const now = clock.now();
      const id = createSessionId(random.bytes(SESSION_ID_BYTES));
      return stepAsync(
        // Step 1. バリデーション: claims -> MemberProfile
        parseProfile(claims),
        // Step 2. セッションの作成: MemberProfile -> Session
        (profile) =>
          createSession(
            id,
            { type: "IdTokens", refreshToken, idToken, claims },
            profile,
            now,
          ),
        // Step 3. DB 保存 (セッションとメンバー)
        async (s) => {
          const inserted = await sessions.insertSession(s);
          return inserted.type === "Failure"
            ? inserted
            : stepAsync(
                members.upsertMember(s.userId, s.profile.joinedAt, now),
                () => s,
              );
        },
        // Step 4. イベント発行
        (s) => ({ session: convToSessionDto(s, now, FRESH_MS) }),
      );
    },

    /**
     * セッションを取り直す
     */
    refreshSession: ({ sessionId, issuedAt }) => {
      const now = clock.now();
      const reloaded = (s: Session): RefreshSessionEvt => ({
        type: "Reloaded",
        session: convToSessionDto(s, now, FRESH_MS),
      });
      return match(newSessionId(sessionId))
        .err(async (): ResultAsync<RefreshSessionEvt, AppError> => ok(ended))
        .ok((id) =>
          stepAsync(
            // Step 1. セッションの取得: SessionId -> Session | null
            sessions.findSession(id, now),
            (
              found,
            ): ResultAsync<RefreshSessionEvt, AppError> | RefreshSessionEvt => {
              // セッションがない・期限切れ
              if (found === null) return ended;
              // Step 2. ほかのタブが取り直し済みなら, その値を使う
              if (isRefreshedSince(found, issuedAt)) return reloaded(found);
              // Step 3. 取り直し中の印を付ける (取れなければ, ほかのタブが取り直している)
              return stepAsync(
                sessions.lockRefresh(
                  id,
                  now,
                  new Date(now.getTime() + REFRESH_LOCK_MS),
                ),
                (
                  locked,
                ):
                  | ResultAsync<RefreshSessionEvt, AppError>
                  | RefreshSessionEvt => {
                  if (locked === null) return { type: "Busy" };
                  // 印を付けるまでの間に, ほかのタブが取り直し終えていた
                  if (isRefreshedSince(locked, issuedAt))
                    return stepAsync(sessions.unlockRefresh(id), () =>
                      reloaded(locked),
                    );
                  // Step 4. id から取り直す (印を付けた時点の, 最新のリフレッシュトークンで)
                  return refreshWithIdp(locked, now);
                },
              );
            },
          ),
        )
        .exhaustive();
    },

    /**
     * ログアウトする
     */
    endSession: ({ sessionId }) =>
      match(newSessionId(sessionId))
        .err(async () => ok({ idToken: null }))
        .ok((id) =>
          stepAsync(
            // Step 1. セッションの取得 (id のログアウトに ID トークンを渡すため)
            sessions.findSession(id, clock.now()),
            // Step 2. DB 削除
            (found) =>
              stepAsync(sessions.deleteSession(id), () => ({
                idToken: found?.idToken ?? null,
              })),
          ),
        )
        .exhaustive(),

    /**
     * 期限の切れたセッションを消す
     */
    purgeExpiredSessions: () => sessions.deleteExpiredSessions(clock.now()),
  };
};
