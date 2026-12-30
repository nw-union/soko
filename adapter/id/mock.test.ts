import { describe, expect, test } from "bun:test";
import { unwrap } from "@nw-union/nw-utils/lib/rslt/testing";
import { parseProfile } from "../../domain/Member/workflow/session.ts";
import { parseSessionSecret } from "../crypto/cipher.ts";
import { MOCK_SESSION_SECRET, newIdMock } from "./mock.ts";

const REQ = {
  state: "state-1",
  nonce: "nonce-1",
  verifier: "verifier-1",
  redirectUri: "http://localhost:5173/auth/callback",
};

describe("newIdMock", () => {
  test("id に行かずに戻り先へ送り、そのままログインできる", async () => {
    const id = newIdMock();
    const url = new URL(await id.authorizationUrl(REQ));
    expect(url.origin + url.pathname).toBe(REQ.redirectUri);
    const tokens = await id.exchange(url, REQ);
    expect(unwrap(parseProfile(tokens.claims)).name).toBe("ローカル太郎");
  });

  test("state が違えば断る", async () => {
    const url = new URL(`${REQ.redirectUri}?code=mock&state=other`);
    expect(newIdMock().exchange(url, REQ)).rejects.toThrow("state");
  });

  test("モックのトークンは取り直せて、ほかのトークンは Revoked", async () => {
    const id = newIdMock();
    expect(unwrap(await id.refresh("mock-refresh-token")).type).toBe(
      "IdTokens",
    );
    expect(unwrap(await id.refresh("real-token")).type).toBe("Revoked");
  });

  test("MOCK_SESSION_SECRET は鍵として読める", () => {
    expect(parseSessionSecret(MOCK_SESSION_SECRET)).not.toBeNull();
  });
});
