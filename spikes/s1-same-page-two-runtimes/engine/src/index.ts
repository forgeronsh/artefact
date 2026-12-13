import { Hono } from "hono";
import { stream } from "hono/streaming";
import RUNTIME from "./runtime.client.js";
import type { ArtefactStore as Store, Op } from "./store";

export { ArtefactStore } from "./store";

type Env = { STORE: DurableObjectNamespace; ANTHROPIC_API_KEY?: string };
const app = new Hono<{ Bindings: Env }>();
// Typed by hand: the generated RPC stub types recurse too deep for tsc on these return types.
const store = (env: Env, id: string) => env.STORE.get(env.STORE.idFromName(id)) as unknown as Store;

const TYPES: Record<string, string> = { html: "text/html; charset=utf-8", js: "text/javascript", css: "text/css", json: "application/json", svg: "image/svg+xml", png: "image/png", webp: "image/webp" };
const typeOf = (path: string) => TYPES[path.split(".").pop() ?? ""] ?? "application/octet-stream";
const fail = (e: { code: string; message: string }) => Response.json({ error: e }, { status: e.code === "conflict" ? 409 : 400 });

// ---- agent / owner API (stands in for MCP) ------------------------------------------------------

app.put("/api/artefacts/:id/files/*", async (c) => {
  const path = c.req.path.split("/files/")[1];
  await store(c.env, c.req.param("id")).putFile(path, await c.req.arrayBuffer(), c.req.header("content-type") ?? typeOf(path));
  return c.json({ path });
});
app.post("/api/artefacts/:id/publish", async (c) => c.json(await store(c.env, c.req.param("id")).publish()));
app.post("/api/artefacts/:id/capabilities", async (c) => {
  await store(c.env, c.req.param("id")).setCapabilities(await c.req.json());
  return c.json({ ok: true });
});
app.post("/api/artefacts/:id/data", async (c) => {
  const { ops } = await c.req.json<{ ops: Op[] }>();
  const r = await store(c.env, c.req.param("id")).apiWrite(ops, "agent:http");
  return "error" in r ? fail(r.error) : c.json(r);
});
app.get("/api/artefacts/:id/data", async (c) => {
  const r = await store(c.env, c.req.param("id")).apiRead(c.req.query("path") ?? "");
  return r && typeof r === "object" && "error" in r ? fail(r.error as { code: string; message: string }) : c.json(r);
});

// ---- the page's runtime endpoints ----------------------------------------------------------------

app.get("/a/:id/_artefact/runtime.js", (c) => c.body(RUNTIME, 200, { "content-type": "text/javascript", "cache-control": "no-store" }));
app.get("/a/:id/_artefact/caps", async (c) => c.json(await store(c.env, c.req.param("id")).capabilities()));
app.get("/a/:id/_artefact/ws", (c) => {
  if (c.req.header("upgrade") !== "websocket") return c.text("expected websocket", 426);
  const req = new Request(c.req.raw, { headers: { ...Object.fromEntries(c.req.raw.headers), "x-principal": "owner" } });
  return store(c.env, c.req.param("id")).fetch(req);
});

/** Without ANTHROPIC_API_KEY this is a deterministic STUB: no model runs. It exists to drive the page's onText path. */
app.post("/a/:id/_artefact/sample", async (c) => {
  const { input } = await c.req.json<{ input: string | Array<{ content: string }> }>();
  const prompt = typeof input === "string" ? input : input.map((m) => m.content).join("\n");
  if (c.env.ANTHROPIC_API_KEY) return c.text("a real provider is not wired in this spike", 501);
  const items = [...prompt.matchAll(/^- ([^(\n]+)/gm)].map((m) => m[1].trim());
  const pick = (i: number) => items[i % Math.max(items.length, 1)] ?? "ce qui reste";
  const answer =
    `[stub, aucun modèle] 1. Poêlée de ${pick(0)} : une base simple, prête en 15 minutes.\n` +
    `2. Gratin de ${pick(1)} : au four, avec ce qu'il y a dans le frigo.\n` +
    `3. Salade de ${pick(2)} : fraîche, pour le soir.`;
  c.header("content-type", "text/plain; charset=utf-8");
  c.header("x-artefact-model", "stub");
  // A browser sends Accept-Encoding: gzip, and the runtime then gzips text/plain, buffering the whole stream into one chunk.
  c.header("content-encoding", "identity");
  c.header("x-content-type-options", "nosniff");
  return stream(c, async (s) => {
    for (const word of answer.split(/(?<= )/)) {
      await s.write(word);
      await s.sleep(15);
    }
  });
});

// ---- serving the published files -----------------------------------------------------------------

app.get("/a/:id", (c) => c.redirect(`/a/${c.req.param("id")}/`, 301));
app.get("/a/:id/*", async (c) => {
  const id = c.req.param("id");
  const path = c.req.path.slice(`/a/${id}/`.length) || "index.html";
  const file = await store(c.env, id).getFile(path);
  if (!file) return c.text("not found", 404);
  if (path !== "index.html") return c.body(file.body, 200, { "content-type": file.contentType });
  // Inject the runtime first in <head>, so window.claude exists before any script of the page runs.
  const html = new TextDecoder().decode(file.body);
  const tag = `<script src="/a/${id}/_artefact/runtime.js"></script>`;
  const out = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + tag) : tag + html;
  return c.body(out, 200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
});

export default app;
