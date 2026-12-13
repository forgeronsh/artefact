import { describe, expect, it } from "vitest";
import { app } from "./app.ts";

const env = { ENVIRONMENT: "test" };

describe("worker", () => {
  it("answers the health check", async () => {
    const res = await app.request("/health", {}, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, environment: "test" });
  });

  it("greets through the core package", async () => {
    const res = await app.request("/hello/Ada", {}, env);
    expect(await res.text()).toBe("Hello, Ada!");
  });
});
