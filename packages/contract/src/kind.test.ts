import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createKindRegistry, defineKind, type Kind } from "./kind.ts";

const note = (overrides: Partial<Kind<{ text: string }>> = {}) =>
  defineKind<{ text: string }>({
    id: "note",
    name: "Note",
    icon: "file-text",
    kindVersion: 2,
    model: "records",
    contentSchema: z.object({ text: z.string() }),
    validate: (content) => {
      const parsed = z.object({ text: z.string() }).safeParse(content);
      return parsed.success
        ? []
        : parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
    },
    migrate: (content, from) =>
      from < 2
        ? { text: String((content as { body?: string }).body ?? "") }
        : (content as { text: string }),
    toText: (content) => content.text,
    referencesOf: () => [],
    views: [{ name: "page", description: "The note", default: true }],
    agentTools: [
      {
        name: "note_read",
        description: "Read",
        input: z.object({}),
        output: z.object({ text: z.string() }),
        handler: () => ({ text: "" }),
      },
    ],
    ...overrides,
  });

describe("kind interface", () => {
  it("defines a kind and uses its parts", () => {
    const kind = note();
    expect(kind.validate({ text: "hi" })).toEqual([]);
    expect(kind.validate({ text: 1 })).toHaveLength(1);
    expect(kind.migrate({ body: "old" }, 1)).toEqual({ text: "old" });
    expect(kind.toText({ text: "hi" })).toBe("hi");
  });

  it("refuses a malformed kind", () => {
    expect(() => note({ id: "Note" })).toThrow(TypeError);
    expect(() => note({ kindVersion: 0 })).toThrow(TypeError);
    expect(() => note({ views: [] })).toThrow(TypeError);
    expect(() =>
      note({
        views: [
          { name: "a", description: "", default: true },
          { name: "b", description: "", default: true },
        ],
      }),
    ).toThrow(TypeError);
    const tool = note().agentTools[0]!;
    expect(() => note({ agentTools: [tool, tool] })).toThrow(TypeError);
  });
});

describe("kind registry", () => {
  const registry = createKindRegistry([note() as unknown as Kind<never, never>]);

  it("lists and gets kinds", () => {
    expect(registry.has("note")).toBe(true);
    expect(registry.get("note")?.name).toBe("Note");
    expect(registry.list()).toHaveLength(1);
    expect(registry.get("slides")).toBeUndefined();
  });

  it("refuses a kind registered twice", () => {
    const kind = note() as unknown as Kind<never, never>;
    expect(() => createKindRegistry([kind, kind])).toThrow(TypeError);
  });

  it("resolves an artefact to its kind, flagging a migration", () => {
    expect(registry.resolve({ kind: "note", kindVersion: 2 })).toMatchObject({
      status: "installed",
      needsMigration: false,
    });
    expect(registry.resolve({ kind: "note", kindVersion: 1 })).toMatchObject({
      status: "installed",
      needsMigration: true,
    });
  });

  it("degrades gracefully: a missing or too new kind stays listed, read-only", () => {
    expect(registry.resolve({ kind: "slides", kindVersion: 1 })).toEqual({
      status: "unavailable",
      readOnly: true,
      reason: "not-installed",
    });
    expect(registry.resolve({ kind: "note", kindVersion: 3 })).toEqual({
      status: "unavailable",
      readOnly: true,
      reason: "newer-than-installed",
    });
  });
});
