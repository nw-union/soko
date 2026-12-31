// NWU ID へのトークンの取り直し（リフレッシュ）。
// id が断ったら（invalid_grant: 退会・id でのログアウト・取り消し・期限切れ）Revoked、届かないなどは ExternalError
import { match } from "@nw-union/nw-utils/lib/match";
import type { OidcClient } from "@nw-union/nw-utils/lib/oidc";
import { err, ok, type ResultAsync } from "@nw-union/nw-utils/lib/rslt";
import type { IdProviderPort } from "../../domain/Member/port.ts";
import type { RefreshResult } from "../../domain/Member/type.ts";
import { type AppError, ExternalError } from "../../domain/shared/error.ts";
import { toIdTokens } from "./client.ts";

export const newIdProvider = (
  client: Pick<OidcClient, "refresh"> | null,
): IdProviderPort => ({
  refresh: async (refreshToken): ResultAsync<RefreshResult, AppError> => {
    if (!client) return err(new ExternalError("id のクライアントが未設定です"));
    return match(await client.refresh(refreshToken))
      .ok(toIdTokens)
      .err({ type: "OAuthError", error: "invalid_grant" }, () =>
        ok({ type: "Revoked" as const }),
      )
      .err((e) =>
        err(new ExternalError("id からトークンを取り直せませんでした", e)),
      )
      .exhaustive();
  },
});
