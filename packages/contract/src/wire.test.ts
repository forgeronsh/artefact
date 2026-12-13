import { describe, expect, it } from "vitest";
import {
  encodeMessage,
  parseClientMessage,
  parseServerMessage,
  PROTOCOL_VERSION,
  type ClientMessage,
  type ServerMessage,
} from "./wire.ts";

const roundTripClient = (message: ClientMessage) => parseClientMessage(encodeMessage(message));
const roundTripServer = (message: ServerMessage) => parseServerMessage(encodeMessage(message));

describe("client messages", () => {
  it("round-trips every message", () => {
    const messages: ClientMessage[] = [
      { type: "sub", id: 1, doc: "profile/main", since: 812 },
      {
        type: "sub",
        id: 4,
        query: {
          collection: "meals",
          where: [{ field: "date", op: "==", value: "2026-12-13" }],
          orderBy: { field: "at", dir: "desc" },
          limit: 50,
        },
      },
      { type: "unsub", id: 4 },
      {
        type: "write",
        req: 9,
        ops: [
          { op: "set", path: "meals/m_77", data: { kcal: 500 } },
          { op: "delete", path: "meals/m_1", ifVersion: 3 },
        ],
        idempotencyKey: "retry-token-0001-test",
      },
      { type: "room.join", room: "main" },
      { type: "room.leave", room: "main" },
      { type: "room.presence", room: "main", state: { cursor: 1 } },
      { type: "room.emit", room: "main", topic: "celebrate", data: { n: 1 } },
      { type: "ping" },
    ];
    for (const message of messages) {
      expect(roundTripClient(message)).toMatchObject({ ok: true, message });
    }
  });

  it("needs exactly one of doc and query in sub", () => {
    expect(parseClientMessage('{"type":"sub","id":1}').ok).toBe(false);
    expect(
      parseClientMessage('{"type":"sub","id":1,"doc":"a/b","query":{"collection":"a"}}').ok,
    ).toBe(false);
  });

  it("bounds a write to 1 to 50 ops and checks the idempotency key", () => {
    const op = { op: "set", path: "a/b", data: {} };
    const write = (ops: unknown[], extra: object = {}) =>
      JSON.stringify({ type: "write", req: 1, ops, ...extra });
    expect(parseClientMessage(write([])).ok).toBe(false);
    expect(parseClientMessage(write(Array(50).fill(op))).ok).toBe(true);
    expect(parseClientMessage(write(Array(51).fill(op))).ok).toBe(false);
    expect(parseClientMessage(write([op], { idempotencyKey: "short" })).ok).toBe(false);
    expect(parseClientMessage(write([op], { idempotencyKey: "x".repeat(129) })).ok).toBe(false);
  });

  it("refuses unknown types, extra fields and non-JSON", () => {
    expect(parseClientMessage('{"type":"nope"}').ok).toBe(false);
    expect(parseClientMessage('{"type":"unsub","id":1,"extra":1}').ok).toBe(false);
    expect(parseClientMessage("not json").ok).toBe(false);
    expect(
      parseClientMessage('{"type":"write","req":1,"ops":[{"op":"set","path":"a/b"}]}').ok,
    ).toBe(false);
  });
});

describe("server messages", () => {
  it("round-trips every message", () => {
    const messages: ServerMessage[] = [
      {
        type: "hello",
        v: PROTOCOL_VERSION,
        conn: "c1",
        seq: 812,
        principal: { id: "usr_1", level: "owner" },
        limits: { documentBytes: 262144, opsPerWrite: 50, subscriptions: 64 },
      },
      {
        type: "snapshot",
        sub: 4,
        seq: 812,
        docs: [{ id: "m1", version: 2, data: { a: 1 } }],
        complete: true,
      },
      {
        type: "changes",
        sub: 4,
        seq: 831,
        ops: [
          { op: "put", id: "m_77", version: 1, data: {} },
          { op: "remove", id: "m_1", reason: "deleted" },
        ],
      },
      { type: "ack", req: 9, seq: 831, versions: { "meals/m_77": 1 } },
      { type: "ack", req: 9, error: { code: "conflict", message: "stale", op: 0 } },
      { type: "error", sub: 4, code: "revoked" },
      {
        type: "room.peers",
        room: "main",
        peers: [{ conn: "c1", user: null, state: {}, you: true, kind: "person" }],
      },
      { type: "room.msg", room: "main", topic: "t", data: 1, from: "c2" },
      { type: "room.error", room: "main", code: "not_granted", topic: "move" },
      { type: "files", change: "chg_01" },
      { type: "pong" },
    ];
    for (const message of messages) {
      expect(roundTripServer(message)).toEqual({ ok: true, message });
    }
  });

  it("makes an ack carry versions or an error, never both or neither", () => {
    expect(parseServerMessage('{"type":"ack","req":1}').ok).toBe(false);
    expect(
      parseServerMessage(
        '{"type":"ack","req":1,"versions":{},"error":{"code":"conflict","message":"x"}}',
      ).ok,
    ).toBe(false);
  });

  it("refuses an unknown error code or remove reason", () => {
    expect(parseServerMessage('{"type":"error","sub":1,"code":"permission-denied"}').ok).toBe(
      false,
    );
    expect(
      parseServerMessage(
        '{"type":"changes","sub":1,"seq":1,"ops":[{"op":"remove","id":"a","reason":"x"}]}',
      ).ok,
    ).toBe(false);
  });
});
