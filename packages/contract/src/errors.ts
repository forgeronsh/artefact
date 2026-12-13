import { z } from "zod";

/** Every rejection the runtime, the API and the store use (sdk.md §14). Branch on the code, never the message. */
export const ERROR_CODES = [
  "invalid_argument",
  "conflict",
  "read_only",
  "resource_exhausted",
  "quota_exceeded",
  "rate_limited",
  "unavailable",
  "revoked",
  "not_granted",
  "dismissed",
  "unsupported",
  "unsupported_type",
  "invalid_output",
  "aborted",
  "capability_disabled",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export const ErrorCodeSchema = z.enum(ERROR_CODES);

/** An unknown code is treated as `unavailable` (sdk.md §14). */
export function normalizeErrorCode(code: unknown): ErrorCode {
  return (ERROR_CODES as readonly unknown[]).includes(code) ? (code as ErrorCode) : "unavailable";
}

/** Codes a caller may retry once without changing the call. */
export function isRetryable(code: ErrorCode): boolean {
  return code === "unavailable" || code === "rate_limited";
}

export type ErrorDetails = { path?: string; field?: string; retryAfterMs?: number; op?: number };

export const ErrorDetailsSchema = z.object({
  path: z.string().optional(),
  field: z.string().optional(),
  retryAfterMs: z.number().optional(),
  op: z.number().int().optional(),
});

/** The shape a Durable Object method returns for an expected failure: only an exception's message
 * crosses RPC, so a store never throws for these (spike S1). */
export type ErrorValue = { error: { code: ErrorCode; message: string; details?: ErrorDetails } };

export function errorValue(code: ErrorCode, message: string, details?: ErrorDetails): ErrorValue {
  return { error: details === undefined ? { code, message } : { code, message, details } };
}

export function isErrorValue(value: unknown): value is ErrorValue {
  if (typeof value !== "object" || value === null || !("error" in value)) return false;
  const error = (value as { error: unknown }).error;
  return typeof error === "object" && error !== null && "code" in error && "message" in error;
}

/** A result of `T`, or an error as a value. */
export type Result<T> = T | ErrorValue;

/** The error classes the SDK throws, carrying the code. */
export class ArtefactError extends Error {
  readonly code: ErrorCode;
  readonly details: ErrorDetails | undefined;
  constructor(code: ErrorCode, message: string, details?: ErrorDetails) {
    super(message);
    this.name = "ArtefactError";
    this.code = code;
    this.details = details;
  }
  get retryable(): boolean {
    return isRetryable(this.code);
  }
}
