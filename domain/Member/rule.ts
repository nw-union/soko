// メンバーの決まりのうち、ブラウザからも使うもの。
// ブラウザのバンドルに VO のパーサー（lib/vo）を入れないよう、このファイルは何にも依存させない

/**
 * イメージカラー (#rrggbb). 値は style 属性に埋め込むので, 必ずこの検証を通ったものだけを使う
 */
const HEX_COLOR = /^#[0-9a-f]{6}$/i;
export const isHexColor = (value: unknown): value is string =>
  typeof value === "string" && HEX_COLOR.test(value);
