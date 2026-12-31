import { timing } from "hono/timing";
import { defineMiddleware } from "void";

// 応答に Server-Timing ヘッダーを付ける（DevTools の Network → Timing に、段階ごとの時間が出る）。
// 各段階は startTime / endTime で計る（01.auth.ts の refresh、pages/index.server.ts の feed）。
// total はこのミドルウェアから応答まで（セッションの Cookie の読み出しも含む）。TTFB − total が、ネットワークなどの時間になる
export default defineMiddleware(timing({ totalDescription: "app" }));
