// ワークフロー: メンバー (退会・メンバーかどうか)。
// メンバーはログイン (workflow/session.ts) で入り, id からの退会のイベント (user.deleted) で消える
import { stepAsync } from "@nw-union/nw-utils/lib/rslt";
import { newUserId } from "../../shared/vo.ts";
import type { MemberUsecase } from "../api.ts";
import type { MemberRepositoryPort } from "../port.ts";

// ----------------------------------------------------------------------------
// 依存
// ----------------------------------------------------------------------------
type MemberRepository = Pick<
  MemberRepositoryPort,
  "existsMember" | "deleteMemberData"
>;

// ----------------------------------------------------------------------------
// 実装
// ----------------------------------------------------------------------------
export const newMemberWorkflow = (
  r: MemberRepository,
): Pick<MemberUsecase, "removeMember" | "getMemberStatus"> => ({
  /**
   * 退会したメンバーを消す
   */
  removeMember: ({ userId }) =>
    stepAsync(
      // Step 1. バリデーション: string -> UserId
      newUserId(userId),
      // Step 2. DB 削除
      (user) => r.deleteMemberData(user),
    ),

  /**
   * メンバーがいるか
   */
  getMemberStatus: ({ userId }) =>
    stepAsync(
      // Step 1. バリデーション: string -> UserId
      newUserId(userId),
      // Step 2. DB 取得
      (user) => r.existsMember(user),
      // Step 3. View に組み立てる
      (active) => ({ active }),
    ),
});
