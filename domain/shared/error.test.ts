import { describe, expect, it } from "bun:test";
import { match } from "@nw-union/nw-utils/lib/match";
import { unwrapErr } from "@nw-union/nw-utils/lib/rslt/testing";
import { newVo, v } from "@nw-union/nw-utils/lib/vo";
import {
  type AppError,
  ConflictError,
  DatabaseError,
  ExternalError,
  ForbiddenError,
  NotFoundError,
  StorageError,
  ValidationError,
  validationMessage,
} from "./error.ts";

describe("AppError", () => {
  it.each<[AppError["type"], AppError]>([
    ["ValidationError", new ValidationError("x")],
    ["NotFoundError", new NotFoundError("x")],
    ["ForbiddenError", new ForbiddenError("x")],
    ["ConflictError", new ConflictError("x")],
    ["DatabaseError", new DatabaseError("x")],
    ["StorageError", new StorageError("x")],
    ["ExternalError", new ExternalError("x")],
  ])("%s を type で見分けられる", (type, e) => {
    expect(e).toBeInstanceOf(Error);
    expect(e.type).toBe(type);
    expect(
      match(e)
        .with({ type: "ValidationError" }, (e) => e.type)
        .with({ type: "NotFoundError" }, (e) => e.type)
        .with({ type: "ForbiddenError" }, (e) => e.type)
        .with({ type: "ConflictError" }, (e) => e.type)
        .with({ type: "DatabaseError" }, (e) => e.type)
        .with({ type: "StorageError" }, (e) => e.type)
        .with({ type: "ExternalError" }, (e) => e.type)
        .exhaustive(),
    ).toBe(type);
  });

  it("元の例外を cause に, 画面が分岐に使う識別子を code に持つ", () => {
    const cause = new Error("connection reset");
    expect(new DatabaseError("x", cause).cause).toBe(cause);
    expect(new StorageError("x", cause).cause).toBe(cause);
    expect(new ExternalError("x", cause).cause).toBe(cause);
    expect(new ForbiddenError("x", "SESSION_NOT_FRESH").code).toBe(
      "SESSION_NOT_FRESH",
    );
  });
});

describe("validationMessage", () => {
  it("自分で作ったエラーは message", () => {
    expect(validationMessage(new ValidationError("形式が違います"))).toBe(
      "形式が違います",
    );
  });

  it("VO のエラーは理由", () => {
    const newName = newVo("Name", v.chain(v.string, v.nonEmpty));
    expect(validationMessage(unwrapErr(newName("")))).toBe(
      "Name: Invalid length: Expected !0 but received 0",
    );
  });
});
