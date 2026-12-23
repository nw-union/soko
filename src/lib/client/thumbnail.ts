// YouTube のサムネイルをブラウザで扱う処理（img を使う）。ID や URL の組み立ては lib/youtube.ts

// <img use:thumbnailFallback> で使う。maxresdefault が読めなかったら hqdefault にする。
// ハイドレーション前に読み込みが失敗していた場合も拾う
export const thumbnailFallback = (img: HTMLImageElement) => {
  const fallback = () => {
    if (img.src.includes("/maxresdefault.jpg"))
      img.src = img.src.replace("/maxresdefault.jpg", "/hqdefault.jpg");
  };
  img.addEventListener("error", fallback);
  if (img.complete && img.naturalWidth === 0) fallback();
  return { destroy: () => img.removeEventListener("error", fallback) };
};
