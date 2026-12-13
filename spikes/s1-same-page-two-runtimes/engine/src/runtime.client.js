// artefact in-page runtime (spike S1). Served at /a/:id/_artefact/runtime.js and injected before the page's scripts.
// Implements the subset of Claude's artifact contract a page like index.html touches: use("db"), use("sample").
(() => {
  "use strict";
  const base = location.pathname.match(/^\/a\/[^/]+\//)[0];
  const wsUrl = (location.protocol === "https:" ? "wss://" : "ws://") + location.host + base + "_artefact/ws";

  class ArtefactError extends Error {
    constructor(code, message) {
      super(message || code);
      this.code = code;
    }
  }

  const SEGMENT = /^[A-Za-z0-9_\-.~:@+]{1,200}$/;
  function check(path, kind) {
    const segs = String(path).split("/");
    if (!segs.every((s) => SEGMENT.test(s) && s !== "." && s !== "..")) throw new TypeError("Invalid path: " + path);
    if ((segs.length % 2 === 0) !== (kind === "doc")) throw new TypeError(path + " is not a " + kind + " path");
    return segs;
  }

  // ---- socket ------------------------------------------------------------------------------------
  let ws = null, open = false, backoff = 500, nextId = 1;
  const outbox = [], subs = new Map(), pending = new Map();

  function send(msg) {
    if (open) ws.send(JSON.stringify(msg));
    else outbox.push(msg);
  }
  function connect() {
    ws = new WebSocket(wsUrl);
    ws.onmessage = (e) => onMessage(JSON.parse(e.data));
    ws.onclose = () => {
      open = false;
      setTimeout(connect, backoff + Math.random() * 250);
      backoff = Math.min(backoff * 2, 30000);
    };
  }
  function onMessage(m) {
    if (m.t === "hello") {
      open = true;
      backoff = 500;
      // No resume cursor in the spike: every live subscription gets a fresh snapshot.
      for (const [id, s] of subs) ws.send(JSON.stringify({ t: "sub", id, ...s.spec }));
      for (const msg of outbox.splice(0)) ws.send(JSON.stringify(msg));
    } else if (m.t === "snapshot" || m.t === "changes") {
      const s = subs.get(m.sub);
      if (s) s.apply(m);
    } else if (m.t === "error") {
      const s = subs.get(m.sub);
      if (s) {
        subs.delete(m.sub);
        s.error && s.error(new ArtefactError(m.code, m.message));
      }
    } else if (m.t === "ack" || m.t === "result") {
      const p = pending.get(m.req);
      if (!p) return;
      pending.delete(m.req);
      m.error ? p.reject(new ArtefactError(m.error.code, m.error.message)) : p.resolve(m);
    } else if (m.t === "version") {
      window.dispatchEvent(new CustomEvent("artefact:update", { detail: { version: m.n } }));
    }
  }
  function request(msg) {
    const req = nextId++;
    return new Promise((resolve, reject) => {
      pending.set(req, { resolve, reject });
      send({ ...msg, req });
    });
  }

  // ---- snapshots ---------------------------------------------------------------------------------
  const META = Object.freeze({ fromCache: false, hasPendingWrites: false });
  function deepFreeze(o) {
    if (o && typeof o === "object" && !Object.isFrozen(o)) {
      Object.freeze(o);
      for (const v of Object.values(o)) deepFreeze(v);
    }
    return o;
  }
  function docSnap(path, w) {
    const data = w ? deepFreeze(w.data) : undefined;
    return Object.freeze({
      id: path.split("/").pop(),
      path,
      exists: !!w,
      data: () => data,
      version: w ? w.version : undefined,
      updatedAt: w ? w.updatedAt : undefined,
      metadata: META,
    });
  }

  function subscribe(spec, next, error) {
    const id = nextId++;
    const docs = new Map(); // id -> snapshot; an unchanged doc keeps the same object
    let prevOrder = [];
    const s = {
      spec,
      error,
      apply(m) {
        const changes = [];
        if (m.t === "snapshot") {
          const fresh = new Map();
          for (const w of m.docs) {
            const old = docs.get(w.id);
            fresh.set(w.id, old && old.version === w.version ? old : docSnap(w.path, w));
          }
          for (const [k, d] of docs) if (!fresh.has(k)) changes.push({ type: "removed", doc: d });
          for (const [k, d] of fresh) if (docs.get(k) !== d) changes.push({ type: docs.has(k) ? "modified" : "added", doc: d });
          docs.clear();
          for (const [k, d] of fresh) docs.set(k, d);
        } else {
          for (const o of m.ops) {
            if (o.op === "put") {
              const had = docs.has(o.id);
              const d = docSnap(o.path, o);
              docs.set(o.id, d);
              changes.push({ type: had ? "modified" : "added", doc: d });
            } else if (docs.has(o.id)) {
              changes.push({ type: "removed", doc: docs.get(o.id) });
              docs.delete(o.id);
            }
          }
        }
        if (spec.doc) {
          next(docs.get(spec.doc.split("/").pop()) || docSnap(spec.doc, null));
          return;
        }
        const list = [...docs.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
        const order = list.map((d) => d.id);
        const withIdx = changes.map((c) => ({ ...c, oldIndex: prevOrder.indexOf(c.doc.id), newIndex: order.indexOf(c.doc.id) }));
        prevOrder = order;
        next(Object.freeze({ docs: list, size: list.length, empty: list.length === 0, metadata: META, docChanges: () => withIdx }));
      },
    };
    subs.set(id, s);
    if (open) ws.send(JSON.stringify({ t: "sub", id, ...spec })); // otherwise hello sends it
    return () => {
      subs.delete(id);
      if (open) ws.send(JSON.stringify({ t: "unsub", id }));
    };
  }

  // ---- db ----------------------------------------------------------------------------------------
  const randomId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  const write = (op) => request({ t: "write", ops: [op] }).then((a) => a.results[0]);
  const docArgs = (op, path, data, opts) => ({ op, path, ...(data ? { data } : {}), ...(opts && opts.ifVersion !== undefined ? { ifVersion: opts.ifVersion } : {}) });

  function doc(path) {
    check(path, "doc");
    return Object.freeze({
      id: path.split("/").pop(),
      path,
      get: () => request({ t: "read", path }).then((r) => docSnap(path, r.exists ? r : null)),
      onSnapshot: (next, error) => subscribe({ doc: path }, next, error),
      set: (data, opts) => write(docArgs("set", path, data, opts)),
      update: (data, opts) => write(docArgs("update", path, data, opts)),
      delete: (opts) => write(docArgs("delete", path, null, opts)).then(() => undefined),
      collection: (sub) => collection(path + "/" + sub),
    });
  }
  function collection(path) {
    check(path, "collection");
    return Object.freeze({
      path,
      doc: (id) => doc(path + "/" + (id || randomId())),
      add: async (data) => {
        const ref = doc(path + "/" + randomId());
        await ref.set(data);
        return ref;
      },
      get: () =>
        request({ t: "read", path }).then((r) => {
          const docs = r.docs.map((w) => docSnap(w.path, w));
          return Object.freeze({ docs, size: docs.length, empty: !docs.length, metadata: META, docChanges: () => [] });
        }),
      onSnapshot: (next, error) => subscribe({ collection: path }, next, error),
      // where/orderBy/limit are not in the spike: the page does not use them.
    });
  }
  let dbInstance = null;
  function db() {
    if (!dbInstance) {
      connect();
      dbInstance = Object.freeze({ doc, collection });
    }
    return dbInstance;
  }

  // ---- sample ------------------------------------------------------------------------------------
  async function sample(input, opts = {}) {
    const res = await fetch(base + "_artefact/sample", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ input, modelTier: opts.modelTier, system: opts.system }),
      signal: opts.signal,
    });
    if (!res.ok) throw new ArtefactError(res.status === 429 ? "rate_limited" : "unavailable", await res.text());
    const reader = res.body.getReader(), dec = new TextDecoder();
    let text = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const delta = dec.decode(value, { stream: true });
      text += delta;
      opts.onText && opts.onText({ text, delta });
    }
    return { text, truncated: false, modelApplied: res.headers.get("x-artefact-model") || "unknown" };
  }
  sample.json = async (input, opts) => JSON.parse((await sample(input, opts)).text);
  sample.limits = async () => ({ images: false, tools: false, maxInputTokens: 100000, tiers: ["default"] });
  Object.freeze(sample);

  // ---- use ---------------------------------------------------------------------------------------
  const providers = { db, sample: () => sample };
  let caps = null;
  const capsReady = () => (caps ||= fetch(base + "_artefact/caps").then((r) => r.json()).catch(() => ({})));
  const memo = new Map();
  function use(name) {
    if (!memo.has(name)) memo.set(name, capsReady().then((c) => (providers[name] && c[name] ? providers[name]() : null)));
    return memo.get(name);
  }

  const api = Object.freeze({ use });
  Object.defineProperty(window, "artefact", { value: api });
  Object.defineProperty(window, "claude", { value: api }); // the artifact contract's global
})();
