// プッシュ通知用のサービスワーカー。開発中は、通知を試すときだけ登録する（push.ts）ので、ここでは本番ビルドでのみ登録する
export function registerServiceWorker() {
  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }
}
