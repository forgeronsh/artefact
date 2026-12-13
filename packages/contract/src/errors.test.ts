import { describe, expect, it } from "vitest";
import {
  ArtefactError,
  errorValue,
  isErrorValue,
  isRetryable,
  normalizeErrorCode,
} from "./errors.ts";

describe("errors", () => {
  it("treats an unknown code as unavailable", () => {
    expect(normalizeErrorCode("conflict")).toBe("conflict");
    expect(normalizeErrorCode("permission-denied")).toBe("unavailable");
    expect(normalizeErrorCode(undefined)).toBe("unavailable");
  });

  it("marks only transient codes retryable", () => {
    expect(isRetryable("unavailable")).toBe(true);
    expect(isRetryable("rate_limited")).toBe(true);
    expect(isRetryable("conflict")).toBe(false);
    expect(new ArtefactError("unavailable", "x").retryable).toBe(true);
  });

  it("returns expected failures as values", () => {
    const value = errorValue("conflict", "stale ifVersion", { path: "a/b", op: 2 });
    expect(value).toEqual({
      error: { code: "conflict", message: "stale ifVersion", details: { path: "a/b", op: 2 } },
    });
    expect(isErrorValue(value)).toBe(true);
    expect(isErrorValue({ seq: 1 })).toBe(false);
    expect(isErrorValue(null)).toBe(false);
    expect(errorValue("invalid_argument", "bad").error).not.toHaveProperty("details");
  });
});
