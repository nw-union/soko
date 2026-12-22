// NWU ID へのトークンの取り直し（リフレッシュ）。
// id が断ったら（invalid_grant: 退会・id でのログアウト・取り消し・期限切れ）Revoked、届かないなどは ExternalError
import { rslt } from "@nw-union/nw-utils/lib/rslt";
import * as oauth from "oauth4webapi";
import type { IdProviderPort } from "../../domain/Member/port.ts";
import type { RefreshResult } from "../../domain/Member/type.ts";
import { newExternalError } from "../../domain/shared/error.ts";
import { type IdClientConfig, newIdClient, toIdTokens } from "./client.ts";

export const newIdProvider = (cfg: IdClientConfig | null): IdProviderPort => ({
  refresh: (refreshToken) =>
    rslt.tryAsync(
      async (): Promise<RefreshResult> => {
        if (!cfg) throw new Error("id のクライアントが未設定です");
        const { as, client, auth, options } = await newIdClient(cfg);
        try {
          const res = await oauth.refreshTokenGrantRequest(
            as,
            client,
            auth,
            refreshToken,
            { ...options, signal: AbortSignal.timeout(5000) },
          );
          return toIdTokens(
            await oauth.processRefreshTokenResponse(as, client, res),
          );
        } catch (e) {
          if (
            e instanceof oauth.ResponseBodyError &&
            e.error === "invalid_grant"
          )
            return { type: "Revoked" };
          throw e;
        }
      },
      (e) => newExternalError("id からトークンを取り直せませんでした", e),
    ),
});
