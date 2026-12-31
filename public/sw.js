// 新着動画のプッシュ通知のためのサービスワーカー。
// 通知を表示し、押されたらその動画を開く（domain/Notification が送る）。
// リクエストには関与しない。ハッシュ付きの /assets/ は immutable で配信されるので、ブラウザのキャッシュに任せる

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // 以前のサービスワーカーが /assets/ などをためていたキャッシュを消す
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

// アイコンのバッジを更新する。失敗しても通知は出したいので、エラーにしない
async function updateBadge(count) {
  if (typeof count !== "number" || !("setAppBadge" in navigator)) return;
  try {
    await navigator.setAppBadge(count);
  } catch {
    // バッジを出せない端末では、何もしない
  }
}

// 中身は { title, body, url, badge }（domain/Notification/type.ts の PushPayload）。
// iPhone は、届いたプッシュを毎回通知として表示しないと購読を止めるので、必ず表示する
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data?.json() ?? {};
  } catch {
    // 壊れた中身でも、通知は出す
  }
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(data.title || "Soko", {
        body: data.body || "",
        icon: "/icons/icon-192.png",
        // 新着の通知は、たまっても 1 つにまとめる
        tag: "new-videos",
        // まとめたときも、音やバナーで知らせ直す
        renotify: true,
        data: { url: data.url || "/" },
      }),
      updateBadge(data.badge),
    ]),
  );
});

// 通知を押したら、開いているアプリをその動画のページ（/?v=…）に移す。開いていなければ新しく開く
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(
    event.notification.data?.url || "/",
    self.location.origin,
  );
  if (url.origin !== self.location.origin) return;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window" });
      for (const client of windows) {
        try {
          const focused = await client.focus();
          if (await focused.navigate(url.href)) return;
        } catch {
          // 移せなかったら、新しく開く
        }
      }
      await self.clients.openWindow(url.href);
    })(),
  );
});
