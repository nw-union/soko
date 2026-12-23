<script lang="ts">
import { useShared } from "@void/svelte";
import Avatar from "./Avatar.svelte";
import {
	disablePush,
	enablePush,
	type PushState,
	pushState,
} from "../client/push";
import { swipeToClose } from "../client/swipe-to-close";

// アプリのページはログイン必須（middleware/01.auth.ts）なので、user は必ずある
const shared = useShared();
const user = shared.auth.user;
if (!user) throw new Error("ログインしていません");
const idAccountUrl = shared.idAccountUrl;

// ログアウトする（フォームの送信）。ログアウトした端末には、このアカウントの通知を送らないよう、先に通知を止める
let signingOut = $state(false);
async function signOut(event: SubmitEvent) {
	event.preventDefault();
	const form = event.currentTarget as HTMLFormElement;
	signingOut = true;
	await disablePush().catch(() => {});
	form.submit();
}

// ---- 新着動画の通知 ----
// 読み込むまでは null（何も出さない）
let push = $state<PushState | null>(null);
let pushBusy = $state(false);
let pushError = $state("");

async function togglePush(event: Event) {
	const on = (event.currentTarget as HTMLInputElement).checked;
	pushError = "";
	pushBusy = true;
	try {
		push = on ? await enablePush() : await disablePush();
	} catch {
		pushError = on
			? "通知をオンにできませんでした。時間をおいて、もう一度お試しください"
			: "通知をオフにできませんでした。時間をおいて、もう一度お試しください";
		push = await pushState().catch(() => push);
	} finally {
		pushBusy = false;
	}
}

// ---- 下からせり上がるシート ----
// 再生画面（pages/index.svelte）と同じ作り。開いたときに一度だけ、通知の状態を読み込む
let dialog = $state<HTMLDialogElement>();
let loaded = false;

export function open() {
	dialog?.showModal();
	if (loaded) return;
	loaded = true;
	pushState()
		.then((state) => (push = state))
		.catch(() => (push = "unsupported"));
}

// 閉じるときは、画面の下へ滑らせて消してから dialog を閉じる（CSS の .closing と同じ長さ）
const CLOSE_MS = 320;
let closing = $state(false);

const close = async () => {
	if (!dialog?.open || closing) return;
	if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
		dialog.close();
		return;
	}
	closing = true;
	setTimeout(() => dialog?.close(), CLOSE_MS);
};

const closed = () => {
	closing = false;
	dragY = 0;
};

const cancel = (e: Event) => {
	e.preventDefault();
	close();
};

// 上の帯を下へスワイプして閉じる
const SWIPE_CLOSE = 100;
let dragY = $state(0);
let dragStart: number | null = null;

const dragDown = (e: PointerEvent) => {
	if ((e.target as Element).closest("button")) return;
	dragStart = e.clientY;
	(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
};

const dragMove = (e: PointerEvent) => {
	if (dragStart !== null) dragY = Math.max(0, e.clientY - dragStart);
};

const dragEnd = () => {
	if (dragStart === null) return;
	dragStart = null;
	if (dragY > SWIPE_CLOSE) close();
	dragY = 0;
};

// 本文でも、いちばん上までスクロールした状態で下へスワイプしたら閉じる
const bodySwipe = {
	enabled: () => !closing,
	onstart: (startY: number) => {
		dragStart = startY;
	},
	onmove: (distance: number) => {
		dragY = distance;
	},
	onend: dragEnd,
};
</script>

<dialog
  bind:this={dialog}
  class="sheet"
  aria-label="プロフィール"
  class:dragging={dragY > 0}
  class:closing
  style:translate={dragY > 0 && !closing ? `0 ${dragY}px` : undefined}
  oncancel={cancel}
  onclose={closed}
>
<div
  class="top"
  onpointerdown={dragDown}
  onpointermove={dragMove}
  onpointerup={dragEnd}
  onpointercancel={dragEnd}
>
  <span class="grabber" aria-hidden="true"></span>
  <button type="button" class="close" aria-label="閉じる" onclick={close}>
    <svg class="x" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>
  </button>
</div>
<div class="body" use:swipeToClose={bodySwipe}>
<div class="grid">
  <!-- アイコン・名前・イメージカラー。変えるのは NWU ID のアカウントの画面（編集ボタンで開く） -->
  <section class="tile profile" aria-label="プロフィール">
    <Avatar name={user.name} color={user.color} image={user.image} size={4.5} />
    <div class="who">
      <p class="name">{user.name}</p>
      <p class="code"><span class="swatch" style:background={user.color} aria-hidden="true"></span>{user.color}</p>
    </div>
    <a class="btn edit" href={idAccountUrl} target="_blank" rel="noopener" aria-label="プロフィールを編集（NWU ID を開く）">編集</a>
  </section>

  <!-- 新着動画の通知。使えない端末では出さない。iPhone はホーム画面に追加したアプリでだけ使える -->
  {#if push && push !== "unsupported"}
    <section class="tile" aria-labelledby="push-title">
      <h2 id="push-title">通知</h2>
      {#if push === "needs-install"}
        <p class="note">ホーム画面に追加したアプリから、新着動画の通知を受け取れます。Safari の共有ボタンから「ホーム画面に追加」を選んでください。</p>
      {:else if push === "denied"}
        <p class="note">通知が許可されていません。端末の「設定」で、Soko の通知を許可してください。</p>
      {:else}
        <label class="switch-row">
          <span class="item-name">新着動画の通知</span>
          <input type="checkbox" role="switch" class="switch" checked={push === "on"} aria-checked={push === "on"} disabled={pushBusy} onchange={togglePush} />
        </label>
      {/if}
      {#if pushError}
        <p role="alert" class="error">{pushError}</p>
      {/if}
    </section>
  {/if}

  <!-- 普段使う操作と分けるため、一番下に置く -->
  <!-- soko と NWU ID の両方からログアウトする（server/id/oidc.ts） -->
  <form method="POST" action="/auth/logout" onsubmit={signOut}>
    <button type="submit" class="btn logout" disabled={signingOut}>ログアウト</button>
  </form>
</div>
</div>
</dialog>

<style>
  .sheet {
    --ease: cubic-bezier(0.32, 0.72, 0, 1);
    /* ブロックやボタンの色。NWU ID のアカウントの画面（id の src/lib/styles/app.css）と同じ値にそろえる */
    --ink: #f5f5f7;
    --muted: #b9bbc3;
    --danger: #ffb1a9;
    --focus: #7db8ff;
    --glass: rgb(36 38 45 / 0.56);
    --glass-top: rgb(66 69 80 / 0.52);
    --fill: rgb(255 255 255 / 0.1);
    --fill-hover: rgb(255 255 255 / 0.18);
    --line: rgb(255 255 255 / 0.15);
    --field-line: rgb(255 255 255 / 0.42);
    --shine: rgb(255 255 255 / 0.42);
    --shadow: rgb(0 0 0 / 0.42);
    /* 上に残す隙間。ステータスバーの分だけ空け、奥のトップページを暗くして見せる */
    --gap: env(safe-area-inset-top);
    position: fixed;
    inset: var(--gap) 0 0;
    box-sizing: border-box;
    width: 100%;
    max-width: none;
    height: calc(100dvh - var(--gap));
    max-height: none;
    margin: 0;
    padding: 0;
    border: 0;
    border-radius: 1.4rem 1.4rem 0 0;
    overflow: hidden;
    /* 手前に出る面なので、奥のトップページの色味（#2c3939）のまま暗くした色にする。黒まで落とさない */
    background: #1a2423;
    color: var(--ink);
    font:
      15px / 1.7 -apple-system,
      BlinkMacSystemFont,
      "Hiragino Sans",
      "Noto Sans JP",
      "Yu Gothic UI",
      sans-serif;
    transition: translate 260ms var(--ease);
  }

  /* ホーム画面から開いたとき（PWA）も、画面の下端まで覆う（Stage.svelte の .stage と同じ） */
  @media (display-mode: standalone) {
    .sheet {
      bottom: auto;
      height: calc(100lvh - var(--gap));
    }
  }

  .sheet[open] {
    display: flex;
    flex-direction: column;
    animation: rise 480ms var(--ease);
  }

  .sheet.dragging {
    transition: none;
  }

  .sheet.closing {
    translate: 0 100%;
    transition: translate 320ms var(--ease);
  }

  @keyframes rise {
    from {
      translate: 0 100%;
    }
  }

  .sheet::backdrop {
    background: rgb(0 0 0 / 0.5);
  }

  .top {
    position: relative;
    flex: none;
    display: flex;
    justify-content: flex-end;
    align-items: center;
    padding: 0.5rem calc(env(safe-area-inset-right) + 0.5rem) 0.5rem
      calc(env(safe-area-inset-left) + 0.5rem);
    touch-action: none;
    cursor: grab;
  }

  .grabber {
    position: absolute;
    top: 0.4rem;
    left: 50%;
    width: 2.25rem;
    height: 0.3rem;
    translate: -50% 0;
    border-radius: 999px;
    background: rgb(255 255 255 / 0.3);
  }

  .close {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .x {
    box-sizing: border-box;
    width: 32px;
    height: 32px;
    padding: 8px;
    border-radius: 50%;
    background: rgb(255 255 255 / 0.14);
    fill: none;
    stroke: #f5f5f7;
    stroke-width: 2.5;
    stroke-linecap: round;
  }

  .body {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 0.5rem calc(env(safe-area-inset-right) + 1.25rem) calc(env(safe-area-inset-bottom) + 2.5rem)
      calc(env(safe-area-inset-left) + 1.25rem);
  }

  .grid {
    width: min(100%, 520px);
    margin: 0 auto;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
  }

  /* ガラスの板。id の .glass と同じ形 */
  .tile {
    position: relative;
    min-width: 0;
    padding: 24px;
    border-radius: 28px;
    background: linear-gradient(165deg, var(--glass-top), var(--glass) 45%);
    box-shadow:
      inset 0 0 22px rgb(255 255 255 / 0.05),
      0 14px 44px var(--shadow);
  }

  /* ガラスのふちの光。左上と右下だけが明るい */
  .tile::before {
    content: "";
    position: absolute;
    inset: 0;
    padding: 1.5px;
    border-radius: inherit;
    background: linear-gradient(135deg, var(--shine), var(--line) 32%, var(--line) 68%, var(--shine));
    -webkit-mask:
      linear-gradient(#000 0 0) content-box,
      linear-gradient(#000 0 0);
    -webkit-mask-composite: xor;
    mask:
      linear-gradient(#000 0 0) content-box exclude,
      linear-gradient(#000 0 0);
    pointer-events: none;
  }

  h2 {
    margin: 0 0 10px;
    font-size: 17px;
    line-height: 1.4;
  }

  .profile {
    display: flex;
    align-items: center;
    gap: 16px;
  }

  .who {
    flex: 1;
    min-width: 0;
  }

  .name {
    margin: 0;
    font-size: 24px;
    font-weight: 700;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }

  /* イメージカラーのカラーコード */
  .code {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0;
    font-size: 13px;
    color: var(--muted);
  }

  .swatch {
    flex: none;
    box-sizing: border-box;
    width: 12px;
    height: 12px;
    border: 1px solid var(--field-line);
    border-radius: 50%;
  }

  .item-name {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  /* ガラスのボタン。id の .btn と同じ形。タップできる高さは 44pt 以上（HIG） */
  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    min-height: 44px;
    padding: 0 20px;
    font: inherit;
    font-weight: 600;
    line-height: 1.3;
    color: var(--ink);
    background: var(--fill);
    border: 1px solid var(--line);
    border-radius: 999px;
    box-shadow: inset 0 1px 0 var(--shine);
    text-decoration: none;
    cursor: pointer;
    transition:
      background-color 0.15s,
      transform 0.15s;
  }

  .btn:hover {
    background: var(--fill-hover);
  }

  .btn:active {
    transform: scale(0.97);
  }

  .btn:focus-visible {
    outline: 3px solid var(--focus);
    outline-offset: 2px;
  }

  .btn:disabled {
    opacity: 0.5;
    cursor: default;
    transform: none;
  }

  /* プロフィールの右端の編集ボタン（リンク） */
  .edit {
    flex: none;
  }

  .logout {
    width: 100%;
  }

  .note {
    margin: 0;
    font-size: 13px;
    color: var(--muted);
  }

  /* 通知のオン・オフ。行全体を押せるようにし、高さは 44pt 以上（HIG） */
  .switch-row {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    min-height: 44px;
    cursor: pointer;
  }

  /* iOS のスイッチの形。チェックボックスの見た目を置き換える */
  .switch {
    appearance: none;
    position: relative;
    flex: none;
    width: 51px;
    height: 31px;
    margin: 0;
    border-radius: 999px;
    background: rgb(255 255 255 / 0.22);
    cursor: pointer;
    transition: background 0.2s;
  }

  .switch::before {
    content: "";
    position: absolute;
    top: 2px;
    left: 2px;
    width: 27px;
    height: 27px;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 2px 4px rgb(0 0 0 / 0.25);
    transition: translate 0.2s;
  }

  .switch:checked {
    background: #34c759;
  }

  .switch:checked::before {
    translate: 20px 0;
  }

  .switch:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .switch:focus-visible {
    outline: 2px solid #fff;
    outline-offset: 2px;
  }

  @media (prefers-reduced-motion: reduce) {
    .btn,
    .switch,
    .switch::before {
      transition: none;
    }
  }

  .error {
    margin: 10px 0 0;
    font-size: 13px;
    color: var(--danger);
  }

  /* 「コントラストを上げる」設定のときは、ふちを明るくし、薄い文字を白にする */
  @media (prefers-contrast: more) {
    .sheet {
      --line: rgb(255 255 255 / 0.4);
      --muted: var(--ink);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .sheet[open] {
      animation: none;
    }

    .sheet {
      transition: none;
    }
  }
</style>
