// Value Object。複数のコンテキストで使うものだけをここに置く（1 つのコンテキストでしか使わないものは、そのコンテキストの vo.ts に置く）。
//
// domain/ の中の相対 import は、必ず拡張子（.ts）を付けること。
// Void の CLI などから Node で直接読まれると、拡張子なしの相対 import を解決できない

import { match } from "@nw-union/nw-utils/lib/match";
import type { Result } from "@nw-union/nw-utils/lib/rslt";
import { type InferVo, newVo, v } from "@nw-union/nw-utils/lib/vo";
import { isYoutubeId } from "../../lib/youtube.ts";
import type { ValidationError } from "./error.ts";

/**
 * 内部で作った値を VO にする. 検証に通らなければ例外 (プログラムの誤り)
 */
export const mustVo = <T>(r: Result<T, ValidationError>): T =>
  match(r)
    .ok((value) => value)
    .err((e) => {
      // details には入力値が入る (セッション ID などのことがある) ので, message だけにする
      throw new Error(e.message);
    })
    .exhaustive();

/**
 * UserId ユーザーの ID (NWU ID のユーザー ID. ID トークンの sub)
 *
 * 形式は id が決めるので, 空でない文字列であることだけを確かめる
 */
export const newUserId = newVo("UserId", v.chain(v.string, v.minLength(1)));
export type UserId = InferVo<typeof newUserId>;

/**
 * YoutubeId YouTube の動画 ID (watch?v= の後ろの 11 文字)
 *
 * href / src に埋め込むので, 必ずこの検証を通してから使う
 */
export const newYoutubeId = newVo(
  "YoutubeId",
  v.chain(v.string, v.check(isYoutubeId)),
);
export type YoutubeId = InferVo<typeof newYoutubeId>;
