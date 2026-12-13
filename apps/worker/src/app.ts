import { greet } from "@quickapp/core";
import { Hono } from "hono";
import type { Env } from "./env.ts";

/** The routes, apart from the entry: tests call it with `app.request`, without workerd. */
export const app = new Hono<{ Bindings: Env }>();

app.get("/health", (c) => c.json({ ok: true, environment: c.env.ENVIRONMENT }));

app.get("/hello/:name", (c) => c.text(greet(c.req.param("name"))));
