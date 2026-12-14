// 再生中の動画を、Picture-in-Picture の小窓（Document Picture-in-Picture API）で流す。
// 埋め込みプレイヤーは別オリジンの iframe なので、中の <video> に requestPictureInPicture() は呼べない。
// そこで、小窓（同じオリジンの別ウィンドウ）に同じ動画の iframe を作り、今の位置と速度から続きを流す。
// iframe はウィンドウをまたいで動かすと読み込み直しになるので、動かさずに新しく作る。
// 対応しているのは、いまはパソコンの Chrome・Edge だけ（Safari・Firefox・スマホは、プレイヤーの機能で小窓にする）
// https://developer.chrome.com/docs/web-platform/document-picture-in-picture

import { isPlayingState, youtubePlayer } from "./youtube-player";

// 使う分だけの型。TypeScript の DOM の型にまだ入っていない
type DocumentPictureInPicture = {
  window: Window | null;
  requestWindow(options?: {
    width?: number;
    height?: number;
    disallowReturnToOpener?: boolean;
  }): Promise<Window>;
};

declare global {
  interface Window {
    documentPictureInPicture?: DocumentPictureInPicture;
  }
}

export const isPipSupported = () =>
  typeof window !== "undefined" && "documentPictureInPicture" in window;

// 小窓を閉じたときの再生位置と、再生していたか。アプリのプレイヤーで続きから流すのに使う
export type PipResult = { time: number; moving: boolean };

// 小窓の幅（px）。高さは動画の縦横比から決める。大きさはあとでユーザーが変えられる
const PIP_WIDTH = 480;

// 小窓を開いて、動画を start 秒・rate 倍速から流す。ユーザーの操作（クリック）の中で呼ぶ。
// 小窓が閉じたら（× ボタン・タブへ戻るボタン・close()）onclose を一度だけ呼ぶ。
// 戻り値の close() で、アプリ側から小窓を閉じる
export const openPip = async (options: {
  embed: string;
  title: string;
  aspectRatio: number;
  start: number;
  rate: number;
  onplay: () => void;
  onclose: (result: PipResult) => void;
}) => {
  const api = window.documentPictureInPicture;
  if (!api) return null;
  // 前の小窓が残っていれば閉じる（小窓は 1 つしか開けない）
  api.window?.close();

  const pip = await api.requestWindow({
    width: PIP_WIDTH,
    height: Math.round(PIP_WIDTH / (options.aspectRatio || 16 / 9)),
  });
  const doc = pip.document;
  doc.title = options.title;
  const style = doc.createElement("style");
  style.textContent =
    "html, body { margin: 0; height: 100%; background: #000; overflow: hidden; } iframe { display: block; width: 100%; height: 100%; border: 0; }";
  doc.head.appendChild(style);

  const url = new URL(options.embed);
  url.searchParams.set("autoplay", "1");
  url.searchParams.set("start", `${Math.floor(options.start)}`);
  const iframe = doc.createElement("iframe");
  iframe.src = url.toString();
  iframe.title = options.title;
  iframe.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
  iframe.allowFullscreen = true;
  iframe.referrerPolicy = "strict-origin-when-cross-origin";
  doc.body.appendChild(iframe);

  // 閉じたときに位置を返せるよう、最後に知った状態を覚えておく（閉じる時点ではもう iframe に聞けないことがある）
  let time = options.start;
  let moving = false;
  let read = () => time;
  const action = youtubePlayer(iframe, {
    onready: (player) => {
      // start は秒単位なので、細かい位置に合わせ直す
      if (options.start > 0) player.seekTo(options.start, true);
      if (options.rate !== 1) player.setPlaybackRate(options.rate);
      player.playVideo();
      read = () => player.getCurrentTime();
    },
    onstatechange: (state) => {
      moving = isPlayingState(state);
      time = read();
      if (state === 1) options.onplay();
    },
    onratechange: () => {},
  });

  let done = false;
  pip.addEventListener("pagehide", () => {
    if (done) return;
    done = true;
    try {
      time = read();
    } catch {
      // 閉じかけで iframe に届かなければ、最後に知った位置を使う
    }
    action.destroy();
    options.onclose({ time, moving });
  });

  return { close: () => pip.close() };
};
