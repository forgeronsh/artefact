import { describe, expect, it } from "vitest";
import { declares, parseManifest, type ManifestInput } from "./manifest.ts";

const minimal: ManifestInput = { name: "habits", runtime: "1.0" };
const issues = (value: unknown) => {
  const result = parseManifest(value);
  return result.ok ? [] : result.issues;
};

describe("artefact.json", () => {
  it("accepts a minimal manifest and fills the defaults", () => {
    const result = parseManifest(minimal);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.manifest).toMatchObject({
      entry: "index.html",
      inject: true,
      description: "",
      capabilities: {},
      collections: {},
      network: { allow: [] },
      logs: { errors: true },
    });
  });

  it("accepts the habit tracker of sdk.md", () => {
    const result = parseManifest({
      $schema: "/_artefact/schema/app-1.json",
      name: "habits",
      title: "Habits",
      description: "Daily habits and check-ins.",
      runtime: "1.0",
      entry: "index.html",
      capabilities: {
        db: {
          rules: [
            { path: "", read: "view", write: "interact" },
            { path: "settings", read: "view", write: "admin" },
          ],
        },
        user: {},
        room: { topics: { celebrate: "interact" } },
        sample: { modelTier: "quick", images: false },
        notify: {},
        schedule: {},
      },
      collections: {
        habits: {
          description: "One document per habit.",
          schema: { type: "object", required: ["name"] },
        },
        checkins: { indexes: [["date"], ["habit", "date"]] },
      },
      exports: { checkins: { read: "interact", description: "Done check-ins." } },
      imports: { sport: { app: "lifeos-sport", collection: "sessions", mode: "read" } },
      network: { allow: [] },
      pwa: {
        name: "Habits",
        short_name: "Habits",
        icon: "icon.svg",
        theme_color: "#0b0b0c",
        display: "standalone",
      },
    });
    expect(result).toMatchObject({ ok: true });
  });

  it("parses JSON text and reports bad JSON", () => {
    expect(parseManifest(JSON.stringify(minimal)).ok).toBe(true);
    const bad = parseManifest("{ nope");
    expect(bad.ok).toBe(false);
  });

  it("refuses bad, reserved and double-dash names", () => {
    for (const name of [
      "a",
      "Habits",
      "my_app",
      "x".repeat(33),
      "hub",
      "mcp",
      "draft",
      "my--app",
    ]) {
      expect({ name, issues: issues({ ...minimal, name }).length > 0 }).toEqual({
        name,
        issues: true,
      });
    }
    expect(issues({ ...minimal, name: "lifeos-sport" })).toEqual([]);
  });

  it("requires runtime as MAJOR.MINOR", () => {
    expect(issues({ name: "habits" }).length).toBeGreaterThan(0);
    expect(issues({ ...minimal, runtime: "1" }).length).toBeGreaterThan(0);
  });

  it("refuses unknown keys and unknown capabilities", () => {
    expect(issues({ ...minimal, extra: 1 }).length).toBeGreaterThan(0);
    expect(issues({ ...minimal, capabilities: { telepathy: {} } }).length).toBeGreaterThan(0);
  });

  it("lists every error with its path", () => {
    const found = issues({
      name: "Bad",
      runtime: "x",
      capabilities: { db: { rules: [{ path: "a", read: "admin", write: "view" }] } },
    });
    const paths = found.map((i) => i.path);
    expect(paths).toContain("name");
    expect(paths).toContain("runtime");
    expect(paths).toContain("capabilities.db.rules.0");
  });

  it("validates the rules of db", () => {
    expect(
      issues({ ...minimal, capabilities: { db: { rules: [{ path: "a//b", read: "view" }] } } })
        .length,
    ).toBeGreaterThan(0);
  });

  it("never opens a room topic to view", () => {
    expect(
      issues({ ...minimal, capabilities: { room: { topics: { move: "view" } } } }).length,
    ).toBeGreaterThan(0);
  });

  it("checks collections, exports and imports", () => {
    expect(issues({ ...minimal, collections: { "a/b": {} } }).length).toBeGreaterThan(0);
    expect(
      issues({ ...minimal, exports: { "data/users": { read: "view" } } }).length,
    ).toBeGreaterThan(0);
    expect(
      issues({ ...minimal, exports: { "data/users/x/lists": { read: "view" } } }).length,
    ).toBeGreaterThan(0);
    expect(
      issues({ ...minimal, exports: { sessions: { read: "admin", write: "view" } } }).length,
    ).toBeGreaterThan(0);
    expect(
      issues({ ...minimal, imports: { me: { app: "habits", collection: "x" } } }).length,
    ).toBeGreaterThan(0);
    expect(
      issues({ ...minimal, imports: { other: { app: "sport", collection: "a/b" } } }).length,
    ).toBeGreaterThan(0);
  });

  it("accepts a scheduled sample job and refuses a malformed one", () => {
    const job = {
      when: { cron: "0 21 * * *", tz: "Europe/Paris" },
      action: { kind: "sample", prompt: "Summarise the day", write: { doc: "reports/{{date}}" } },
    };
    expect(issues({ ...minimal, jobs: { evening: job } })).toEqual([]);
    expect(issues({ ...minimal, jobs: { evening: { ...job, when: {} } } }).length).toBeGreaterThan(
      0,
    );
    expect(issues({ ...minimal, jobs: { Evening: job } }).length).toBeGreaterThan(0);
  });

  it("refuses an entry that escapes", () => {
    expect(issues({ ...minimal, entry: "../index.html" }).length).toBeGreaterThan(0);
    expect(issues({ ...minimal, entry: "/index.html" }).length).toBeGreaterThan(0);
  });

  it("knows what is declared", () => {
    const result = parseManifest({ ...minimal, capabilities: { db: {}, user: {} } });
    if (!result.ok) throw new Error("expected a valid manifest");
    expect(declares(result.manifest, "db")).toBe(true);
    expect(declares(result.manifest, "sample")).toBe(false);
  });
});
