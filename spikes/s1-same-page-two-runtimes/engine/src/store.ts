import { DurableObject } from "cloudflare:workers";

/** One ArtefactStore per artefact: files (draft and live), documents, change feed, sockets. */

export type Op = { op: "set" | "merge" | "update" | "delete"; path: string; data?: Record<string, unknown>; ifVersion?: number };
export type WriteResult = { seq: number; results: Array<{ path: string; version: number; updatedAt: string }> };
type DocRow = { path: string; collection: string; doc_id: string; data: string; version: number; updated_at: number };
type Attachment = { conn: string; principal: string };
type Spec = { doc?: string; collection?: string };

export class StoreError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }

}

const SEGMENT = /^[A-Za-z0-9_\-.~:@+]{1,200}$/;
export function checkPath(path: string, kind: "doc" | "collection"): string[] {
  const segs = path.split("/");
  if (!segs.every((s) => SEGMENT.test(s) && s !== "." && s !== "..")) throw new StoreError("invalid_argument", `bad path: ${path}`);
  const even = segs.length % 2 === 0;
  if ((kind === "doc") !== even) throw new StoreError("invalid_argument", `${path} is not a ${kind} path`);
  return segs;
}

function deepMerge(base: Record<string, unknown>, patch: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    if (v && typeof v === "object" && !Array.isArray(v) && (v as { __delete__?: unknown }).__delete__ === true) delete out[k];
    else if (v && typeof v === "object" && !Array.isArray(v) && out[k] && typeof out[k] === "object" && !Array.isArray(out[k]))
      out[k] = deepMerge(out[k] as Record<string, unknown>, v as Record<string, unknown>);
    else out[k] = v;
  }
  return out;
}

const wireDoc = (r: DocRow) => ({ id: r.doc_id, path: r.path, version: r.version, data: JSON.parse(r.data), updatedAt: new Date(r.updated_at).toISOString() });

export class ArtefactStore extends DurableObject {
  sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env as never);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS documents (path TEXT PRIMARY KEY, collection TEXT NOT NULL, doc_id TEXT NOT NULL,
        data TEXT NOT NULL, version INTEGER NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, updated_by TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS ix_documents_collection ON documents (collection, doc_id);
      CREATE TABLE IF NOT EXISTS tombstones (path TEXT PRIMARY KEY, version INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS changes (seq INTEGER PRIMARY KEY AUTOINCREMENT, path TEXT NOT NULL, collection TEXT NOT NULL,
        op TEXT NOT NULL, version INTEGER NOT NULL, at INTEGER NOT NULL, actor TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS subscriptions (conn_id TEXT NOT NULL, sub_id INTEGER NOT NULL, kind TEXT NOT NULL, target TEXT NOT NULL,
        PRIMARY KEY (conn_id, sub_id));
      CREATE INDEX IF NOT EXISTS ix_subscriptions_target ON subscriptions (kind, target);
      CREATE TABLE IF NOT EXISTS files (stage TEXT NOT NULL, path TEXT NOT NULL, body BLOB NOT NULL, content_type TEXT NOT NULL,
        PRIMARY KEY (stage, path));
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    `);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));
  }

  // ---- files and publish ----------------------------------------------------------------------

  putFile(path: string, body: ArrayBuffer, contentType: string): void {
    this.sql.exec("INSERT OR REPLACE INTO files (stage, path, body, content_type) VALUES ('draft', ?, ?, ?)", path, body, contentType);
  }

  publish(): { version: number } {
    const version = Number(this.meta("version") ?? 0) + 1;
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("DELETE FROM files WHERE stage = 'live'");
      this.sql.exec("INSERT INTO files (stage, path, body, content_type) SELECT 'live', path, body, content_type FROM files WHERE stage = 'draft'");
      this.setMeta("version", String(version));
    });
    this.broadcast({ t: "version", n: version });
    return { version };
  }

  getFile(path: string): { body: ArrayBuffer; contentType: string } | null {
    const row = this.sql.exec<{ body: ArrayBuffer; content_type: string }>("SELECT body, content_type FROM files WHERE stage = 'live' AND path = ?", path).toArray()[0];
    return row ? { body: row.body, contentType: row.content_type } : null;
  }

  /** Stands in for declare_capabilities: the page's use(name) gets null for anything not declared. */
  setCapabilities(caps: Record<string, unknown>): void {
    this.setMeta("capabilities", JSON.stringify(caps));
  }
  capabilities(): Record<string, unknown> {
    return JSON.parse(this.meta("capabilities") ?? "{}");
  }

  // ---- data -----------------------------------------------------------------------------------

  read(path: string) {
    if (path.split("/").length % 2 === 0) {
      checkPath(path, "doc");
      const row = this.sql.exec<DocRow>("SELECT * FROM documents WHERE path = ?", path).toArray()[0];
      return row ? { exists: true, ...wireDoc(row) } : { exists: false, path, id: path.split("/").pop() };
    }
    checkPath(path, "collection");
    return { docs: this.sql.exec<DocRow>("SELECT * FROM documents WHERE collection = ? ORDER BY doc_id", path).toArray().map(wireDoc) };
  }

  /**
   * The one write path. Pages write last-writer-wins (ifVersion optional);
   * the agent API passes requireIfVersion, as Claude's db_write does.
   */
  write(ops: Op[], actor: string, requireIfVersion = false): WriteResult {
    if (!Array.isArray(ops) || ops.length < 1 || ops.length > 50) throw new StoreError("invalid_argument", "1 to 50 ops");
    const now = Date.now();
    const touched: Array<{ path: string; collection: string }> = [];
    const results: WriteResult["results"] = [];
    this.ctx.storage.transactionSync(() => {
      for (const [i, o] of ops.entries()) {
        const segs = checkPath(o.path, "doc");
        const collection = segs.slice(0, -1).join("/");
        const row = this.sql.exec<DocRow>("SELECT * FROM documents WHERE path = ?", o.path).toArray()[0];
        if (row && requireIfVersion && o.ifVersion === undefined) throw new StoreError("conflict", `op ${i}: ${o.path} exists (version ${row.version}); pass ifVersion`);
        if (o.ifVersion !== undefined && row?.version !== o.ifVersion) throw new StoreError("conflict", `op ${i}: ${o.path} is at version ${row?.version ?? "none"}, not ${o.ifVersion}`);
        const prev = row?.version ?? this.sql.exec<{ version: number }>("SELECT version FROM tombstones WHERE path = ?", o.path).toArray()[0]?.version ?? 0;
        const version = prev + 1;
        if (o.op === "delete") {
          if (row) {
            this.sql.exec("DELETE FROM documents WHERE path = ?", o.path);
            this.sql.exec("INSERT OR REPLACE INTO tombstones (path, version) VALUES (?, ?)", o.path, version);
            this.sql.exec("INSERT INTO changes (path, collection, op, version, at, actor) VALUES (?, ?, 'delete', ?, ?, ?)", o.path, collection, version, now, actor);
            touched.push({ path: o.path, collection });
          }
          results.push({ path: o.path, version: 0, updatedAt: new Date(now).toISOString() });
          continue;
        }
        if (!o.data || typeof o.data !== "object" || Array.isArray(o.data)) throw new StoreError("invalid_argument", `op ${i}: data must be an object`);
        if (o.op === "update" && !row) throw new StoreError("invalid_argument", `op ${i}: ${o.path} does not exist`);
        const body = o.op === "set" ? o.data : deepMerge(row ? JSON.parse(row.data) : {}, o.data);
        const json = JSON.stringify(body);
        if (json.length > 256 * 1024) throw new StoreError("invalid_argument", `op ${i}: document over 256 KiB`);
        this.sql.exec(
          `INSERT INTO documents (path, collection, doc_id, data, version, created_at, updated_at, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(path) DO UPDATE SET data = excluded.data, version = excluded.version, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
          o.path, collection, segs[segs.length - 1], json, version, now, now, actor,
        );
        this.sql.exec("INSERT INTO changes (path, collection, op, version, at, actor) VALUES (?, ?, 'put', ?, ?, ?)", o.path, collection, version, now, actor);
        touched.push({ path: o.path, collection });
        results.push({ path: o.path, version, updatedAt: new Date(now).toISOString() });
      }
    });
    const seq = this.seq();
    this.fanOut(touched, seq);
    return { seq, results };
  }

  /** RPC entry points for the HTTP API: errors come back as values, since RPC keeps only an error's message. */
  apiWrite(ops: Op[], actor: string) {
    return this.safe(() => this.write(ops, actor, true));
  }
  apiRead(path: string) {
    return this.safe(() => this.read(path));
  }
  private safe<T>(fn: () => T): T | { error: { code: string; message: string } } {
    try {
      return fn();
    } catch (e) {
      return { error: e instanceof StoreError ? { code: e.code, message: e.message } : { code: "internal", message: String(e) } };
    }
  }

  // ---- sockets --------------------------------------------------------------------------------

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") return new Response("expected websocket", { status: 426 });
    const pair = new WebSocketPair();
    const att: Attachment = { conn: crypto.randomUUID(), principal: request.headers.get("x-principal") ?? "anonymous" };
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment(att);
    pair[1].send(JSON.stringify({ t: "hello", v: 1, conn: att.conn, seq: this.seq(), principal: att.principal }));
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const att = ws.deserializeAttachment() as Attachment;
    let m: { t: string; id?: number; req?: number; doc?: string; collection?: string; path?: string; ops?: Op[] };
    try {
      m = JSON.parse(typeof raw === "string" ? raw : new TextDecoder().decode(raw));
    } catch {
      return;
    }
    try {
      if (m.t === "sub" && m.id !== undefined) {
        const spec: Spec = m.doc ? { doc: m.doc } : { collection: m.collection };
        const target = (spec.doc ?? spec.collection)!;
        checkPath(target, spec.doc ? "doc" : "collection");
        this.sql.exec("INSERT OR REPLACE INTO subscriptions (conn_id, sub_id, kind, target) VALUES (?, ?, ?, ?)", att.conn, m.id, spec.doc ? "doc" : "collection", target);
        ws.send(JSON.stringify({ t: "snapshot", sub: m.id, seq: this.seq(), ...this.snapshotOf(spec) }));
      } else if (m.t === "unsub" && m.id !== undefined) {
        this.sql.exec("DELETE FROM subscriptions WHERE conn_id = ? AND sub_id = ?", att.conn, m.id);
      } else if (m.t === "read" && m.path) {
        ws.send(JSON.stringify({ t: "result", req: m.req, ...this.read(m.path) }));
      } else if (m.t === "write" && m.ops) {
        ws.send(JSON.stringify({ t: "ack", req: m.req, ...this.write(m.ops, att.principal) }));
      }
    } catch (e) {
      const err = e instanceof StoreError ? { code: e.code, message: e.message } : { code: "internal", message: String(e) };
      if (m.t === "sub") ws.send(JSON.stringify({ t: "error", sub: m.id, ...err }));
      else ws.send(JSON.stringify({ t: m.t === "write" ? "ack" : "result", req: m.req, error: err }));
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    const att = ws.deserializeAttachment() as Attachment | null;
    if (att) this.sql.exec("DELETE FROM subscriptions WHERE conn_id = ?", att.conn);
  }

  // ---- internals ------------------------------------------------------------------------------

  private snapshotOf(spec: Spec) {
    if (spec.doc) {
      const row = this.sql.exec<DocRow>("SELECT * FROM documents WHERE path = ?", spec.doc).toArray()[0];
      return { docs: row ? [wireDoc(row)] : [] };
    }
    return { docs: this.sql.exec<DocRow>("SELECT * FROM documents WHERE collection = ? ORDER BY doc_id", spec.collection!).toArray().map(wireDoc) };
  }

  /** One `changes` message per (socket, subscription), read from the subscriptions table so it works after hibernation. */
  private fanOut(touched: Array<{ path: string; collection: string }>, seq: number): void {
    if (!touched.length) return;
    const byConn = new Map<string, Map<number, unknown[]>>();
    const seen = new Set<string>();
    for (const t of touched) {
      if (seen.has(t.path)) continue;
      seen.add(t.path);
      const row = this.sql.exec<DocRow>("SELECT * FROM documents WHERE path = ?", t.path).toArray()[0];
      const op = row ? { op: "put", ...wireDoc(row) } : { op: "remove", id: t.path.split("/").pop(), path: t.path, reason: "deleted" };
      const subs = this.sql
        .exec<{ conn_id: string; sub_id: number }>("SELECT conn_id, sub_id FROM subscriptions WHERE (kind = 'doc' AND target = ?) OR (kind = 'collection' AND target = ?)", t.path, t.collection)
        .toArray();
      for (const s of subs) {
        const m = byConn.get(s.conn_id) ?? new Map<number, unknown[]>();
        byConn.set(s.conn_id, m);
        m.set(s.sub_id, [...(m.get(s.sub_id) ?? []), op]);
      }
    }
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as Attachment | null;
      const subs = att && byConn.get(att.conn);
      if (!subs) continue;
      for (const [sub, ops] of subs) ws.send(JSON.stringify({ t: "changes", sub, seq, ops }));
    }
  }

  private broadcast(msg: unknown): void {
    const s = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) ws.send(s);
  }

  private seq(): number {
    return this.sql.exec<{ s: number | null }>("SELECT MAX(seq) AS s FROM changes").one().s ?? 0;
  }
  private meta(key: string): string | undefined {
    return this.sql.exec<{ value: string }>("SELECT value FROM meta WHERE key = ?", key).toArray()[0]?.value;
  }
  private setMeta(key: string, value: string): void {
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, value);
  }
}
