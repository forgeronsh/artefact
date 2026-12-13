import { describe, expect, it } from "vitest";
import { applyMerge, applySet, documentBodyError, operatorOf } from "./document.ts";

const now = "2026-12-13T18:00:00.000Z";

describe("document bodies", () => {
  it("accepts objects only", () => {
    expect(documentBodyError({ a: 1 })).toBeNull();
    expect(documentBodyError([1])).not.toBeNull();
    expect(documentBodyError("x")).not.toBeNull();
    expect(documentBodyError(null)).not.toBeNull();
  });

  it("caps the serialized size at 256 KiB, in bytes", () => {
    expect(documentBodyError({ s: "a".repeat(256 * 1024 - 8) })).toBeNull();
    expect(documentBodyError({ s: "a".repeat(256 * 1024) })).not.toBeNull();
    expect(documentBodyError({ s: "é".repeat(140_000) })).not.toBeNull();
  });

  it("caps the depth at 32 levels", () => {
    const nest = (n: number): Record<string, unknown> => (n === 1 ? { v: 1 } : { v: nest(n - 1) });
    expect(documentBodyError(nest(32))).toBeNull();
    expect(documentBodyError(nest(33))).not.toBeNull();
  });

  it("refuses a stored operator key but lets a write carry one", () => {
    expect(documentBodyError({ a: { __inc__: 1 } })).not.toBeNull();
    expect(documentBodyError({ a: { __inc__: 1 } }, { allowOperators: true })).toBeNull();
    expect(documentBodyError({ a: [{ __now__: true }] })).not.toBeNull();
  });

  it("recognises an operator only as a lone key", () => {
    expect(operatorOf({ __inc__: 2 })).toBe("__inc__");
    expect(operatorOf({ __inc__: 2, other: 1 })).toBeNull();
    expect(operatorOf({ a: 1 })).toBeNull();
    expect(operatorOf([1])).toBeNull();
  });
});

describe("applying writes", () => {
  it("set replaces, and operators start from an empty object", () => {
    expect(applySet({ ml: { __inc__: 250 }, at: { __now__: true } }, { now })).toEqual({
      ml: 250,
      at: now,
    });
  });

  it("merge deep-merges objects and replaces arrays and scalars", () => {
    const current = { a: { x: 1, y: 2 }, list: [1, 2], n: 1 };
    expect(applyMerge(current, { a: { y: 3, z: 4 }, list: [9], n: 2 }, { now })).toEqual({
      a: { x: 1, y: 3, z: 4 },
      list: [9],
      n: 2,
    });
    expect(current).toEqual({ a: { x: 1, y: 2 }, list: [1, 2], n: 1 });
  });

  it("removes a field with __delete__", () => {
    expect(
      applyMerge(
        { a: 1, b: { c: 2, d: 3 } },
        { a: { __delete__: true }, b: { c: { __delete__: true } } },
        { now },
      ),
    ).toEqual({ b: { d: 3 } });
  });

  it("increments, counting a missing or non-number field as 0", () => {
    expect(applyMerge({ n: 5 }, { n: { __inc__: 2 }, m: { __inc__: 1 } }, { now })).toEqual({
      n: 7,
      m: 1,
    });
    expect(applyMerge({ n: "x" }, { n: { __inc__: 1 } }, { now })).toEqual({ n: 1 });
  });

  it("unions and removes array values by deep equality", () => {
    const current = { tags: ["a", { k: 1 }] };
    expect(applyMerge(current, { tags: { __union__: ["a", { k: 1 }, "b"] } }, { now })).toEqual({
      tags: ["a", { k: 1 }, "b"],
    });
    expect(applyMerge(current, { tags: { __remove__: [{ k: 1 }] } }, { now })).toEqual({
      tags: ["a"],
    });
    expect(applyMerge({}, { tags: { __union__: ["a"] } }, { now })).toEqual({ tags: ["a"] });
  });
});
