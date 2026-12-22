// Converter: ドメインの型 (type.ts) → DTO (api.ts) の変換. 画面に出す形にする
import { isHttpUrl } from "@nw-union/nw-utils/lib/url";
import type { SessionDto } from "./api.ts";
import { isHexColor } from "./rule.ts";
import type { Session } from "./type.ts";

/**
 * ユーザー ID から決まる色 (#rrggbb). イメージカラー未設定のユーザーに使う.
 * 画面にカラーコードとして出すので, hsl() ではなく #rrggbb で返す
 */
const fallbackColor = (userId: string): string => {
  let hash = 0;
  for (const ch of userId) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const hue = hash % 360;
  const [saturation, lightness] = [0.7, 0.55];
  const a = saturation * Math.min(lightness, 1 - lightness);
  const channel = (n: number) => {
    const k = (n + hue / 30) % 12;
    const value = lightness - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
};

/**
 * 画面に出すイメージカラー. 未設定 (や不正な値) なら, ユーザー ID から決まる色
 */
export const resolveColor = (color: unknown, userId: string): string =>
  isHexColor(color) ? color.toLowerCase() : fallbackColor(userId);

/**
 * 画面に出す画像の URL. http(s) の URL だけを使う (id のアイコンは id の絶対 URL)
 */
export const resolveImage = (image: unknown): string | null =>
  typeof image === "string" && isHttpUrl(image) ? image : null;

/**
 * セッションを, Cookie に入れる形にする
 *
 * @param now - この値を作った日時
 * @param freshMs - id に聞かずに使う時間
 */
export const convToSessionDto = (
  s: Session,
  now: Date,
  freshMs: number,
): SessionDto => ({
  sessionId: s.id,
  userId: s.userId,
  name: s.profile.name,
  color: s.profile.color,
  image: s.profile.image,
  joinedAt: s.profile.joinedAt.toISOString(),
  issuedAt: now.getTime(),
  freshUntil: Math.min(now.getTime() + freshMs, s.expiresAt.getTime()),
  expiresAt: s.expiresAt.getTime(),
});
