import type { ClockPort, RandomPort } from "../shared/port.ts";
import type { MemberUsecase } from "./api.ts";
import type {
  IdProviderPort,
  MemberRepositoryPort,
  SessionRepositoryPort,
} from "./port.ts";
import { newMemberWorkflow } from "./workflow/member.ts";
import { newSessionWorkflow } from "./workflow/session.ts";

/**
 * メンバー集約のユースケース. workflow/ のワークフローに依存を渡してまとめる
 */
export const newMemberUsecase = (
  sessions: SessionRepositoryPort,
  members: MemberRepositoryPort,
  idp: IdProviderPort,
  clock: ClockPort,
  random: RandomPort,
): MemberUsecase => ({
  ...newSessionWorkflow(sessions, members, idp, clock, random),
  ...newMemberWorkflow(members),
});
