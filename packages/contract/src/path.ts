import { LIMITS } from "./limits.ts";

/**
 * The path grammar of `db` (sdk.md §5.1), copied from Claude artifacts: segments of letters, digits
 * and `_ - . ~ : @ +`, never `.` or `..` alone, at most 200 bytes per segment, 1,000 bytes and 16
 * segments per path. An even number of segments is a document, an odd number a collection.
 * The empty string is the root, which only rules use.
 */
const SEGMENT = /^[A-Za-z0-9_\-.~:@+]+$/;

export type PathKind = "root" | "document" | "collection";

/** Splits a path; the root has no segments. Does not validate. */
export function segmentsOf(path: string): string[] {
  return path === "" ? [] : path.split("/");
}

/** Why a segment is invalid, or null. */
export function segmentError(segment: string): string | null {
  if (segment === "") return "empty segment";
  if (segment === "." || segment === "..") return `segment "${segment}" is not allowed`;
  if (segment.length > LIMITS.segmentBytes)
    return `segment longer than ${LIMITS.segmentBytes} bytes`;
  if (!SEGMENT.test(segment))
    return `segment "${segment}" has a character outside letters, digits and _ - . ~ : @ +`;
  return null;
}

/** Why a path is invalid, or null. The root `""` is valid. */
export function pathError(path: string): string | null {
  if (typeof path !== "string") return "path is not a string";
  if (path === "") return null;
  if (path.length > LIMITS.pathBytes) return `path longer than ${LIMITS.pathBytes} bytes`;
  const segments = path.split("/");
  if (segments.length > LIMITS.pathSegments)
    return `path has more than ${LIMITS.pathSegments} segments`;
  for (const segment of segments) {
    const error = segmentError(segment);
    if (error !== null) return error;
  }
  return null;
}

export function isValidPath(path: string): boolean {
  return pathError(path) === null;
}

/** The kind of a valid path; throws `TypeError` for an invalid one, as `db.doc()` does. */
export function pathKind(path: string): PathKind {
  const error = pathError(path);
  if (error !== null) throw new TypeError(`Invalid path "${path}": ${error}`);
  const count = segmentsOf(path).length;
  if (count === 0) return "root";
  return count % 2 === 0 ? "document" : "collection";
}

export function isDocumentPath(path: string): boolean {
  return (
    pathError(path) === null && segmentsOf(path).length > 0 && segmentsOf(path).length % 2 === 0
  );
}

export function isCollectionPath(path: string): boolean {
  return pathError(path) === null && segmentsOf(path).length % 2 === 1;
}

/** Throws `TypeError` unless `path` is a valid document path. */
export function assertDocumentPath(path: string): void {
  if (pathKind(path) !== "document")
    throw new TypeError(`"${path}" is not a document path: it needs an even number of segments`);
}

/** Throws `TypeError` unless `path` is a valid collection path. */
export function assertCollectionPath(path: string): void {
  if (pathKind(path) !== "collection")
    throw new TypeError(`"${path}" is not a collection path: it needs an odd number of segments`);
}

/** The path without its last segment: `meals/m_01` gives `meals`. The parent of a top-level path is the root. */
export function parentOf(path: string): string {
  const segments = segmentsOf(path);
  return segments.slice(0, -1).join("/");
}

/** The last segment (the document id of a document path). */
export function lastSegment(path: string): string {
  return segmentsOf(path).at(-1) ?? "";
}

export function joinPath(...parts: string[]): string {
  return parts.filter((part) => part !== "").join("/");
}

/** Is `ancestor` equal to `path` or one of its segment-wise prefixes? The root is an ancestor of all. */
export function isWithin(path: string, ancestor: string): boolean {
  if (ancestor === "") return true;
  return path === ancestor || path.startsWith(`${ancestor}/`);
}

/** Top-level collections whose name starts with `_` belong to the instance (sdk.md §5.1). */
export function isReservedPath(path: string): boolean {
  return segmentsOf(path)[0]?.startsWith("_") === true;
}

/** The private collection of one principal (`data/users/<id>`). */
export function userDataPath(userId: string): string {
  return joinPath("data", "users", userId);
}
