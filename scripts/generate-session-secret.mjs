#!/usr/bin/env bun
// SESSION_SECRET（セッションの Cookie と、DB に置く id のトークンの暗号化の鍵）を作る。32 バイトの乱数の base64url。
//
//   bun scripts/generate-session-secret.mjs | bunx void secret put SESSION_SECRET
//
// 鍵を替えると、全員の Cookie と sessions の行が読めなくなり、ログインし直しになる（id のログインが残っていれば、ボタンを押さずに戻る）
process.stdout.write(
	Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url"),
);
