import { z } from "zod";
import { ErrorCodeSchema, ErrorDetailsSchema } from "./errors.ts";
import { LIMITS } from "./limits.ts";
import { LevelSchema } from "./levels.ts";
import { QuerySchema } from "./query.ts";

/**
 * The WebSocket protocol between a page and its `ArtefactStore` (realtime.md, "Wire protocol"):
 * JSON text frames, one message per frame. `v` of `hello` versions the protocol.
 */
export const PROTOCOL_VERSION = 1;

const DataSchema = z.record(z.string(), z.unknown());
const VersionSchema = z.number().int().nonnegative();
const IdSchema = z.number().int().nonnegative();

/** One write op. `merge` is for MCP and the API; `ifVersion` and `ifAbsent` are optional on a page. */
export const WriteOpSchema = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("set"),
    path: z.string(),
    data: DataSchema,
    ifVersion: VersionSchema.optional(),
    ifAbsent: z.literal(true).optional(),
  }),
  z.strictObject({
    op: z.literal("merge"),
    path: z.string(),
    data: DataSchema,
    ifVersion: VersionSchema.optional(),
  }),
  z.strictObject({
    op: z.literal("update"),
    path: z.string(),
    data: DataSchema,
    ifVersion: VersionSchema.optional(),
  }),
  z.strictObject({
    op: z.literal("delete"),
    path: z.string(),
    ifVersion: VersionSchema.optional(),
  }),
]);
export type WriteOp = z.infer<typeof WriteOpSchema>;

export const IdempotencyKeySchema = z
  .string()
  .min(LIMITS.idempotencyKeyMin)
  .max(LIMITS.idempotencyKeyMax);

export const WireDocSchema = z.strictObject({
  id: z.string(),
  version: VersionSchema,
  data: DataSchema,
});
export type WireDoc = z.infer<typeof WireDocSchema>;

export const ChangeOpSchema = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("put"),
    id: z.string(),
    version: VersionSchema,
    data: DataSchema,
  }),
  z.strictObject({
    op: z.literal("remove"),
    id: z.string(),
    reason: z.enum(["deleted", "left", "hidden"]),
  }),
]);
export type ChangeOp = z.infer<typeof ChangeOpSchema>;

export const PeerSchema = z.strictObject({
  conn: z.string(),
  user: z.string().nullable(),
  state: DataSchema,
  you: z.boolean(),
  kind: z.enum(["person", "agent"]),
});
export type Peer = z.infer<typeof PeerSchema>;

const RoomName = z.string().min(1).max(64);

/** Messages a page sends. */
export const ClientMessageSchema = z.discriminatedUnion("type", [
  z
    .strictObject({
      type: z.literal("sub"),
      id: IdSchema,
      doc: z.string().optional(),
      query: QuerySchema.optional(),
      since: z.number().int().nonnegative().optional(),
    })
    .refine(
      (m) => (m.doc === undefined) !== (m.query === undefined),
      "exactly one of doc and query",
    ),
  z.strictObject({ type: z.literal("unsub"), id: IdSchema }),
  z.strictObject({
    type: z.literal("write"),
    req: IdSchema,
    ops: z.array(WriteOpSchema).min(1).max(LIMITS.opsPerWrite),
    idempotencyKey: IdempotencyKeySchema.optional(),
  }),
  z.strictObject({ type: z.literal("room.join"), room: RoomName }),
  z.strictObject({ type: z.literal("room.leave"), room: RoomName }),
  z.strictObject({ type: z.literal("room.presence"), room: RoomName, state: DataSchema }),
  z.strictObject({
    type: z.literal("room.emit"),
    room: RoomName,
    topic: z.string().min(1).max(128),
    data: z.unknown(),
  }),
  z.strictObject({ type: z.literal("ping") }),
]);
export type ClientMessage = z.infer<typeof ClientMessageSchema>;

export const LimitsSchema = z.strictObject({
  documentBytes: z.number().int().positive(),
  opsPerWrite: z.number().int().positive(),
  subscriptions: z.number().int().positive(),
});
export type WireLimits = z.infer<typeof LimitsSchema>;

/** Messages the store sends. */
export const ServerMessageSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("hello"),
    v: z.number().int().positive(),
    conn: z.string(),
    seq: z.number().int().nonnegative(),
    principal: z.strictObject({ id: z.string(), level: LevelSchema }),
    limits: LimitsSchema,
  }),
  z.strictObject({
    type: z.literal("snapshot"),
    sub: IdSchema,
    seq: z.number().int().nonnegative(),
    docs: z.array(WireDocSchema),
    /** `false` while more chunks of the same snapshot follow. */
    complete: z.boolean(),
  }),
  z.strictObject({
    type: z.literal("changes"),
    sub: IdSchema,
    seq: z.number().int().nonnegative(),
    ops: z.array(ChangeOpSchema),
  }),
  z
    .strictObject({
      type: z.literal("ack"),
      req: IdSchema,
      seq: z.number().int().nonnegative().optional(),
      /** Version of each written path; `0` for a delete. */
      versions: z.record(z.string(), VersionSchema).optional(),
      error: z
        .strictObject({
          code: ErrorCodeSchema,
          message: z.string(),
          op: z.number().int().nonnegative().optional(),
          details: ErrorDetailsSchema.optional(),
        })
        .optional(),
    })
    .refine(
      (m) => (m.error === undefined) !== (m.versions === undefined),
      "exactly one of versions and error",
    ),
  z.strictObject({ type: z.literal("error"), sub: IdSchema, code: ErrorCodeSchema }),
  z.strictObject({ type: z.literal("room.peers"), room: RoomName, peers: z.array(PeerSchema) }),
  z.strictObject({
    type: z.literal("room.msg"),
    room: RoomName,
    topic: z.string(),
    data: z.unknown(),
    from: z.string(),
  }),
  z.strictObject({
    type: z.literal("room.error"),
    room: RoomName,
    code: ErrorCodeSchema,
    topic: z.string().optional(),
  }),
  /** The artefact's files changed; `change` is the new head. */
  z.strictObject({ type: z.literal("files"), change: z.string() }),
  z.strictObject({ type: z.literal("pong") }),
]);
export type ServerMessage = z.infer<typeof ServerMessageSchema>;

export type ParsedMessage<T> = { ok: true; message: T } | { ok: false; message: string };

function parseWith<T>(schema: z.ZodType<T>, frame: string): ParsedMessage<T> {
  let value: unknown;
  try {
    value = JSON.parse(frame);
  } catch {
    return { ok: false, message: "frame is not JSON" };
  }
  const result = schema.safeParse(value);
  return result.success
    ? { ok: true, message: result.data }
    : {
        ok: false,
        message: result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
      };
}

export function parseClientMessage(frame: string): ParsedMessage<ClientMessage> {
  return parseWith(ClientMessageSchema, frame);
}

export function parseServerMessage(frame: string): ParsedMessage<ServerMessage> {
  return parseWith(ServerMessageSchema, frame);
}

export function encodeMessage(message: ClientMessage | ServerMessage): string {
  return JSON.stringify(message);
}
