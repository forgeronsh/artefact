import { describe, expect, it } from "vitest";
import {
  canonicalQuery,
  compareDocs,
  isWindow,
  matchesFilter,
  matchesQuery,
  QuerySchema,
  runQuery,
  validateQuery,
  type Query,
  type QueryDoc,
} from "./query.ts";

const doc = (id: string, data: Record<string, unknown>): QueryDoc => ({ id, data });

describe("matching", () => {
  const d = doc("m1", { kcal: 500, name: "rice", done: true, tags: ["a", "b"], note: null });

  it("compares like with like", () => {
    expect(matchesFilter(d, { field: "kcal", op: "==", value: 500 })).toBe(true);
    expect(matchesFilter(d, { field: "kcal", op: "==", value: "500" })).toBe(false);
    expect(matchesFilter(d, { field: "kcal", op: "!=", value: 400 })).toBe(true);
    expect(matchesFilter(d, { field: "kcal", op: "<", value: 501 })).toBe(true);
    expect(matchesFilter(d, { field: "kcal", op: "<=", value: 500 })).toBe(true);
    expect(matchesFilter(d, { field: "kcal", op: ">", value: 500 })).toBe(false);
    expect(matchesFilter(d, { field: "kcal", op: ">=", value: 500 })).toBe(true);
    expect(matchesFilter(d, { field: "name", op: "<", value: "salt" })).toBe(true);
    expect(matchesFilter(d, { field: "done", op: "==", value: true })).toBe(true);
  });

  it("never matches across types, even with !=", () => {
    expect(matchesFilter(d, { field: "kcal", op: "!=", value: "x" })).toBe(false);
    expect(matchesFilter(d, { field: "kcal", op: "<", value: "9" })).toBe(false);
  });

  it("treats a missing or null field as absent: no filter matches it", () => {
    for (const op of ["==", "!=", "<", ">"] as const) {
      expect(matchesFilter(d, { field: "ghost", op, value: 1 })).toBe(false);
      expect(matchesFilter(d, { field: "note", op, value: 1 })).toBe(false);
    }
    expect(matchesFilter(d, { field: "ghost", op: "not-in", value: [1] })).toBe(false);
  });

  it("supports in, not-in and array-contains", () => {
    expect(matchesFilter(d, { field: "name", op: "in", value: ["rice", "pasta"] })).toBe(true);
    expect(matchesFilter(d, { field: "name", op: "not-in", value: ["pasta"] })).toBe(true);
    expect(matchesFilter(d, { field: "name", op: "not-in", value: ["rice"] })).toBe(false);
    expect(matchesFilter(d, { field: "tags", op: "array-contains", value: "b" })).toBe(true);
    expect(matchesFilter(d, { field: "tags", op: "array-contains", value: "z" })).toBe(false);
    expect(matchesFilter(d, { field: "name", op: "array-contains", value: "rice" })).toBe(false);
    expect(matchesFilter(d, { field: "tags", op: "==", value: "a" })).toBe(false);
  });

  it("ANDs the filters", () => {
    expect(
      matchesQuery(d, {
        where: [
          { field: "kcal", op: ">", value: 100 },
          { field: "name", op: "==", value: "rice" },
        ],
      }),
    ).toBe(true);
    expect(
      matchesQuery(d, {
        where: [
          { field: "kcal", op: ">", value: 100 },
          { field: "name", op: "==", value: "x" },
        ],
      }),
    ).toBe(false);
    expect(matchesQuery(d, {})).toBe(true);
  });
});

describe("order", () => {
  const docs = [
    doc("c", { n: 2 }),
    doc("a", { n: 2 }),
    doc("b", { n: 1 }),
    doc("z", {}),
    doc("y", { n: null }),
  ];

  it("orders by document id by default", () => {
    expect(
      docs
        .slice()
        .sort(compareDocs({}))
        .map((x) => x.id),
    ).toEqual(["a", "b", "c", "y", "z"]);
  });

  it("orders by a field, ties by id, missing last in both directions", () => {
    expect(
      docs
        .slice()
        .sort(compareDocs({ orderBy: { field: "n", dir: "asc" } }))
        .map((x) => x.id),
    ).toEqual(["b", "a", "c", "y", "z"]);
    expect(
      docs
        .slice()
        .sort(compareDocs({ orderBy: { field: "n", dir: "desc" } }))
        .map((x) => x.id),
    ).toEqual(["a", "c", "b", "y", "z"]);
  });

  it("groups mixed types: numbers, then strings, then booleans", () => {
    const mixed = [doc("1", { v: true }), doc("2", { v: "a" }), doc("3", { v: 5 })];
    expect(
      mixed.sort(compareDocs({ orderBy: { field: "v", dir: "asc" } })).map((x) => x.id),
    ).toEqual(["3", "2", "1"]);
  });
});

describe("runQuery", () => {
  const docs = Array.from({ length: 10 }, (_, i) => doc(`d${i}`, { n: i, even: i % 2 === 0 }));

  it("filters, orders and limits", () => {
    const out = runQuery(docs, {
      collection: "x",
      where: [{ field: "even", op: "==", value: true }],
      orderBy: { field: "n", dir: "desc" },
      limit: 3,
    });
    expect(out.map((x) => x.id)).toEqual(["d8", "d6", "d4"]);
  });

  it("pages with startAfter", () => {
    const q: Query = { collection: "x", orderBy: { field: "n", dir: "asc" }, limit: 4 };
    const first = runQuery(docs, q);
    expect(first.map((x) => x.id)).toEqual(["d0", "d1", "d2", "d3"]);
    const last = first.at(-1)!;
    const second = runQuery(docs, {
      ...q,
      startAfter: { id: last.id, value: last.data.n as number },
    });
    expect(second.map((x) => x.id)).toEqual(["d4", "d5", "d6", "d7"]);
  });

  it("pages by id without orderBy", () => {
    expect(runQuery(docs, { collection: "x", startAfter: { id: "d7" } }).map((x) => x.id)).toEqual([
      "d8",
      "d9",
    ]);
  });

  it("does not mutate its input", () => {
    const copy = docs.slice();
    runQuery(docs, { collection: "x", orderBy: { field: "n", dir: "desc" } });
    expect(docs).toEqual(copy);
  });
});

describe("validation", () => {
  it("accepts a plain query", () => {
    expect(
      validateQuery({
        collection: "meals",
        where: [{ field: "date", op: "==", value: "2026-12-13" }],
        limit: 10,
      }),
    ).toEqual([]);
  });

  it("needs a collection path", () => {
    expect(validateQuery({ collection: "meals/m1" })).toHaveLength(1);
    expect(validateQuery({ collection: "" })).toHaveLength(1);
  });

  it("limits filters and in values", () => {
    const where = Array.from({ length: 11 }, () => ({ field: "a", op: "==" as const, value: 1 }));
    expect(validateQuery({ collection: "c", where })).toHaveLength(1);
    expect(
      validateQuery({
        collection: "c",
        where: [{ field: "a", op: "in", value: Array.from({ length: 31 }, (_, i) => i) }],
      }),
    ).toHaveLength(1);
    expect(
      validateQuery({ collection: "c", where: [{ field: "a", op: "in", value: [] }] }),
    ).toHaveLength(1);
    expect(
      validateQuery({ collection: "c", where: [{ field: "a", op: "==", value: [1] }] }),
    ).toHaveLength(1);
  });

  it("bounds the limit in the schema", () => {
    expect(QuerySchema.safeParse({ collection: "c", limit: 1000 }).success).toBe(true);
    expect(QuerySchema.safeParse({ collection: "c", limit: 1001 }).success).toBe(false);
    expect(QuerySchema.safeParse({ collection: "c", limit: 0 }).success).toBe(false);
    expect(
      QuerySchema.safeParse({ collection: "c", where: [{ field: "a", op: "==", value: null }] })
        .success,
    ).toBe(false);
  });

  it("knows a window and gives equal queries one key", () => {
    expect(isWindow({ orderBy: { field: "a", dir: "asc" }, limit: 5 })).toBe(true);
    expect(isWindow({ limit: 5 })).toBe(false);
    expect(canonicalQuery({ collection: "c", orderBy: { field: "a", dir: "asc" } })).toBe(
      canonicalQuery({ orderBy: { field: "a", dir: "asc" }, collection: "c", where: [] }),
    );
  });
});
