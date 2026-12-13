import { z } from "zod";
import { LIMITS } from "./limits.ts";
import { pathError, segmentsOf } from "./path.ts";

/**
 * Queries of `db` (sdk.md §5.6, data-model.md "Collection and document"). One module decides
 * matching and order, so the store (for SQL), the page (latency compensation, offline cache) and
 * the tests agree.
 *
 * Fields are top-level. A field that is missing or `null` is absent, which is what SQL's
 * `json_extract` gives, and an absent field matches no filter. Filter values are strings, numbers
 * or booleans, and a comparison only holds between values of the same type.
 */
export const FILTER_OPS = [
  "==",
  "!=",
  "<",
  "<=",
  ">",
  ">=",
  "in",
  "not-in",
  "array-contains",
] as const;
export type FilterOp = (typeof FILTER_OPS)[number];

export type Scalar = string | number | boolean;

const ScalarSchema = z.union([z.string(), z.number().finite(), z.boolean()]);
const FieldSchema = z.string().min(1).max(LIMITS.segmentBytes);

export const FilterSchema = z.object({
  field: FieldSchema,
  op: z.enum(FILTER_OPS),
  value: z.union([ScalarSchema, z.array(ScalarSchema)]),
});
export type Filter = z.infer<typeof FilterSchema>;

export const OrderBySchema = z.object({
  field: FieldSchema,
  dir: z.enum(["asc", "desc"]).default("asc"),
});
export type OrderBy = z.infer<typeof OrderBySchema>;

/** Continue after a document of the previous page (artefact addition): its id and its order value. */
export const StartAfterSchema = z.object({ id: z.string(), value: ScalarSchema.optional() });
export type StartAfter = z.infer<typeof StartAfterSchema>;

export const QuerySchema = z.object({
  collection: z.string(),
  where: z.array(FilterSchema).optional(),
  orderBy: OrderBySchema.optional(),
  limit: z.number().int().min(1).max(LIMITS.queryLimitMax).optional(),
  startAfter: StartAfterSchema.optional(),
});
export type Query = z.input<typeof QuerySchema>;

/** The part of a stored document a query looks at. */
export type QueryDoc = { id: string; data: Record<string, unknown> };

export type QueryIssue = { message: string; field?: string };

/** Validates a query beyond its shape: collection path, filter limits, value types. */
export function validateQuery(query: Query): QueryIssue[] {
  const issues: QueryIssue[] = [];
  const error = pathError(query.collection);
  if (error !== null || segmentsOf(query.collection).length % 2 !== 1) {
    issues.push({ message: error ?? `"${query.collection}" is not a collection path` });
  }
  const where = query.where ?? [];
  if (where.length > LIMITS.where)
    issues.push({ message: `at most ${LIMITS.where} filters, got ${where.length}` });
  for (const filter of where) {
    const isList = filter.op === "in" || filter.op === "not-in";
    if (isList) {
      if (!Array.isArray(filter.value) || filter.value.length === 0) {
        issues.push({ field: filter.field, message: `"${filter.op}" needs a non-empty array` });
      } else if (filter.value.length > LIMITS.inValues) {
        issues.push({
          field: filter.field,
          message: `"${filter.op}" takes at most ${LIMITS.inValues} values`,
        });
      }
    } else if (Array.isArray(filter.value)) {
      issues.push({ field: filter.field, message: `"${filter.op}" takes one value, not an array` });
    }
  }
  if (
    query.limit !== undefined &&
    (!Number.isInteger(query.limit) || query.limit < 1 || query.limit > LIMITS.queryLimitMax)
  ) {
    issues.push({ message: `limit is from 1 to ${LIMITS.queryLimitMax}` });
  }
  return issues;
}

function fieldValue(doc: QueryDoc, field: string): Scalar | readonly unknown[] | undefined {
  const value = doc.data[field];
  if (value === null || value === undefined) return undefined;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean")
    return value;
  if (Array.isArray(value)) return value;
  return undefined; // objects are not comparable
}

function compareSameType(a: Scalar, b: Scalar): number | null {
  if (typeof a !== typeof b) return null;
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** Does one filter hold for a document? */
export function matchesFilter(doc: QueryDoc, filter: Filter): boolean {
  const actual = fieldValue(doc, filter.field);
  if (actual === undefined) return false;
  const { op, value } = filter;
  if (op === "array-contains") {
    return Array.isArray(actual) && !Array.isArray(value) && actual.some((item) => item === value);
  }
  if (Array.isArray(actual)) return false;
  const scalar = actual as Scalar;
  if (op === "in" || op === "not-in") {
    if (!Array.isArray(value)) return false;
    const found = value.some((candidate) => compareSameType(scalar, candidate) === 0);
    return op === "in" ? found : !found;
  }
  if (Array.isArray(value)) return false;
  const cmp = compareSameType(scalar, value);
  if (cmp === null) return false;
  switch (op) {
    case "==":
      return cmp === 0;
    case "!=":
      return cmp !== 0;
    case "<":
      return cmp < 0;
    case "<=":
      return cmp <= 0;
    case ">":
      return cmp > 0;
    case ">=":
      return cmp >= 0;
  }
}

/** All filters hold (AND). */
export function matchesQuery(doc: QueryDoc, query: Pick<Query, "where">): boolean {
  return (query.where ?? []).every((filter) => matchesFilter(doc, filter));
}

const TYPE_RANK = { number: 0, string: 1, boolean: 2 } as const;

function compareValues(a: Scalar, b: Scalar): number {
  const ra = TYPE_RANK[typeof a as keyof typeof TYPE_RANK];
  const rb = TYPE_RANK[typeof b as keyof typeof TYPE_RANK];
  if (ra !== rb) return ra - rb;
  return a === b ? 0 : a < b ? -1 : 1;
}

function compareIds(a: string, b: string): number {
  return a === b ? 0 : a < b ? -1 : 1;
}

/**
 * The order of a query. Without `orderBy`, by document id. With it, by that field, a document
 * missing the field last whatever the direction, ties by document id ascending.
 */
export function compareDocs(query: Pick<Query, "orderBy">): (a: QueryDoc, b: QueryDoc) => number {
  const order = query.orderBy;
  if (order === undefined) return (a, b) => compareIds(a.id, b.id);
  const sign = order.dir === "desc" ? -1 : 1;
  return (a, b) => {
    const va = scalarOf(a, order.field);
    const vb = scalarOf(b, order.field);
    if (va === undefined && vb === undefined) return compareIds(a.id, b.id);
    if (va === undefined) return 1;
    if (vb === undefined) return -1;
    return sign * compareValues(va, vb) || compareIds(a.id, b.id);
  };
}

function scalarOf(doc: QueryDoc, field: string): Scalar | undefined {
  const value = fieldValue(doc, field);
  return Array.isArray(value) ? undefined : (value as Scalar | undefined);
}

/** Runs a query over documents already read from one collection: filter, order, `startAfter`, limit. */
export function runQuery<T extends QueryDoc>(docs: readonly T[], query: Query): T[] {
  const compare = compareDocs(query);
  let result = docs.filter((doc) => matchesQuery(doc, query)).sort(compare);
  const after = query.startAfter;
  if (after !== undefined) {
    const cursor: QueryDoc = {
      id: after.id,
      data:
        query.orderBy !== undefined && after.value !== undefined
          ? { [query.orderBy.field]: after.value }
          : {},
    };
    result = result.filter((doc) => compare(doc, cursor) > 0);
  }
  return query.limit === undefined ? result : result.slice(0, query.limit);
}

/** A window (ordered and limited) cannot be resumed from the change feed: the store sends a snapshot. */
export function isWindow(query: Pick<Query, "orderBy" | "limit">): boolean {
  return query.orderBy !== undefined && query.limit !== undefined;
}

/** A stable string for a query: the key of its cached snapshot and of equal subscriptions. */
export function canonicalQuery(query: Query): string {
  const normal = {
    collection: query.collection,
    where: (query.where ?? []).map((f) => [f.field, f.op, f.value]),
    orderBy: query.orderBy === undefined ? null : [query.orderBy.field, query.orderBy.dir ?? "asc"],
    limit: query.limit ?? null,
    startAfter: query.startAfter ?? null,
  };
  return JSON.stringify(normal);
}
