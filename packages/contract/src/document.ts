import { LIMITS } from "./limits.ts";

/**
 * Document bodies (data-model.md, "Limits"; sdk.md §5.3 and §5.4): a JSON object of at most 256 KiB
 * serialized and 32 levels deep. Field operators are applied by the store, and by the page for
 * latency compensation, so the same code does both.
 */
export type DocumentData = Record<string, unknown>;

/** The wire forms of the field operators (sdk.md §5.4). */
export const OPERATOR_KEYS = [
  "__inc__",
  "__delete__",
  "__now__",
  "__union__",
  "__remove__",
] as const;
export type OperatorKey = (typeof OPERATOR_KEYS)[number];

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The operator a value stands for, if it is exactly one operator object. */
export function operatorOf(value: unknown): OperatorKey | null {
  if (!isPlainObject(value)) return null;
  const keys = Object.keys(value);
  const [only] = keys;
  if (keys.length !== 1 || only === undefined) return null;
  return (OPERATOR_KEYS as readonly string[]).includes(only) ? (only as OperatorKey) : null;
}

/** UTF-8 byte length, without `TextEncoder`: the package assumes neither a DOM nor Node types. */
function utf8Length(text: string): number {
  let bytes = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

/** Levels of nested objects and arrays; a scalar adds none. */
function depthOf(value: unknown): number {
  if (Array.isArray(value))
    return 1 + value.reduce<number>((max, item) => Math.max(max, depthOf(item)), 0);
  if (isPlainObject(value))
    return 1 + Object.values(value).reduce<number>((max, item) => Math.max(max, depthOf(item)), 0);
  return 0;
}

function containsOperator(value: unknown): boolean {
  if (operatorOf(value) !== null) return true;
  if (Array.isArray(value)) return value.some(containsOperator);
  if (isPlainObject(value)) return Object.values(value).some(containsOperator);
  return false;
}

/**
 * Why a body cannot be stored, or null. `allowOperators` is for an incoming write that may carry
 * field operators; a stored body never does ("a literal object with one of these keys cannot be
 * stored as data").
 */
export function documentBodyError(
  data: unknown,
  options: { allowOperators?: boolean } = {},
): string | null {
  if (!isPlainObject(data)) return "a document is a JSON object";
  let json: string;
  try {
    json = JSON.stringify(data);
  } catch {
    return "the body is not JSON";
  }
  if (utf8Length(json) > LIMITS.documentBytes)
    return `the body is larger than ${LIMITS.documentBytes} bytes`;
  if (depthOf(data) > LIMITS.documentDepth)
    return `the body is deeper than ${LIMITS.documentDepth} levels`;
  if (options.allowOperators !== true && containsOperator(data))
    return "a body cannot contain a field operator key (__inc__, __delete__, __now__, __union__, __remove__)";
  return null;
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((item, i) => deepEqual(item, b[i]));
  if (isPlainObject(a) && isPlainObject(b)) {
    const ka = Object.keys(a);
    return (
      ka.length === Object.keys(b).length &&
      ka.every((key) => key in b && deepEqual(a[key], b[key]))
    );
  }
  return false;
}

export type ApplyOptions = { now: string };

function applyValue(
  current: unknown,
  patch: unknown,
  mode: "merge" | "replace",
  options: ApplyOptions,
): unknown {
  const operator = operatorOf(patch);
  if (operator !== null) {
    const arg = (patch as Record<string, unknown>)[operator];
    switch (operator) {
      case "__inc__":
        return (typeof current === "number" ? current : 0) + (typeof arg === "number" ? arg : 0);
      case "__now__":
        return options.now;
      case "__union__": {
        const base = Array.isArray(current) ? [...current] : [];
        for (const item of Array.isArray(arg) ? arg : [])
          if (!base.some((existing) => deepEqual(existing, item))) base.push(item);
        return base;
      }
      case "__remove__": {
        const drop = Array.isArray(arg) ? arg : [];
        return (Array.isArray(current) ? current : []).filter(
          (item) => !drop.some((candidate) => deepEqual(candidate, item)),
        );
      }
      case "__delete__":
        return undefined;
    }
  }
  if (isPlainObject(patch)) {
    const base = mode === "merge" && isPlainObject(current) ? { ...current } : {};
    for (const [key, value] of Object.entries(patch)) {
      const next = applyValue(base[key], value, mode, options);
      if (next === undefined) delete base[key];
      else base[key] = next;
    }
    return base;
  }
  return patch; // scalars and arrays replace
}

/** `set`: the body replaces the document; operators start from an empty object. */
export function applySet(patch: DocumentData, options: ApplyOptions): DocumentData {
  return applyValue({}, patch, "replace", options) as DocumentData;
}

/** `merge` and `update`: nested objects merge, arrays and scalars replace, `{ "__delete__": true }` removes a field. */
export function applyMerge(
  current: DocumentData,
  patch: DocumentData,
  options: ApplyOptions,
): DocumentData {
  return applyValue(current, patch, "merge", options) as DocumentData;
}
