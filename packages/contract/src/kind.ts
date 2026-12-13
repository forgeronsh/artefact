import type { z } from "zod";
import type { CapabilitiesSchema } from "./manifest.ts";
import type { Rule } from "./rules.ts";

/**
 * The kind interface, core half (concept.md §15, DEC-0009). The core (registry, store, auth, MCP
 * host, API, hub shell) knows kinds only through it. No DOM, no React, no `node:*`: it runs in the
 * Worker and in tests. The viewer half is a bundle served on the artefact's origin and is not
 * described here.
 *
 * v1 has one kind, `app`, which implements this interface inside the Worker. It moves to
 * `packages/kind-app` when a second kind arrives.
 */
export type ContentModel = "files" | "records" | "text";

export type KindIssue = { path: string; message: string };

/** A named view with the parameters it takes, such as `?view=board&group=status`. */
export type KindView = {
  name: string;
  description: string;
  params?: z.ZodType;
  /** The view served at `/` of the artefact's origin. */
  default?: boolean;
};

/** What an agent tool is allowed to see of its caller. */
export type ToolContext = { actor: string; onBehalfOf: string | null; session: string | null };

/**
 * An MCP tool of the kind. The handler is written against a narrow port of the content model, which
 * the Worker supplies: the kind never imports the Worker.
 */
export type AgentTool<Port = unknown> = {
  name: string;
  description: string;
  input: z.ZodType;
  output: z.ZodType;
  handler(input: unknown, port: Port, context: ToolContext): unknown | Promise<unknown>;
};

export type Kind<Content = unknown, Port = unknown> = {
  /** Lowercase id, `[a-z][a-z0-9-]*`: `app`, `slides`. */
  id: string;
  name: string;
  /** The name of an icon of the hub's set. */
  icon: string;
  /** Version of the content format; `migrate` brings older content up to it. */
  kindVersion: number;
  model: ContentModel;
  contentSchema: z.ZodType<Content>;
  validate(content: unknown): KindIssue[];
  /** Brings content written at `from` up to `kindVersion`. */
  migrate(content: unknown, from: number): Content;
  /** Plain text for search and for an agent's quick look. */
  toText(content: Content): string;
  /** Ids of the artefacts this content embeds or links to. */
  referencesOf(content: Content): string[];
  defaultRules?: readonly Rule[];
  defaultCapabilities?: z.input<typeof CapabilitiesSchema>;
  views: readonly KindView[];
  agentTools: readonly AgentTool<Port>[];
  /** The kind's `instructions.md` for agents, returned by `artefact_create`. */
  instructions?: string;
};

/** Identity function that checks a kind against the interface where it is written. */
export function defineKind<Content, Port = unknown>(
  kind: Kind<Content, Port>,
): Kind<Content, Port> {
  if (!/^[a-z][a-z0-9-]*$/.test(kind.id)) throw new TypeError(`Invalid kind id "${kind.id}"`);
  if (!Number.isInteger(kind.kindVersion) || kind.kindVersion < 1)
    throw new TypeError(`Kind "${kind.id}": kindVersion is a positive integer`);
  if (kind.views.length === 0) throw new TypeError(`Kind "${kind.id}" declares no view`);
  if (kind.views.filter((view) => view.default === true).length > 1)
    throw new TypeError(`Kind "${kind.id}" has several default views`);
  const names = new Set<string>();
  for (const tool of kind.agentTools) {
    if (names.has(tool.name))
      throw new TypeError(`Kind "${kind.id}": duplicate tool "${tool.name}"`);
    names.add(tool.name);
  }
  return kind;
}

/** What the registry says about a stored artefact. */
export type KindResolution =
  | { status: "installed"; kind: Kind<never, never>; needsMigration: boolean }
  /** Kind not installed, or stored content newer than the installed kind: listed, read-only, raw content exportable. */
  | { status: "unavailable"; readOnly: true; reason: "not-installed" | "newer-than-installed" };

export type KindRegistry = {
  has(id: string): boolean;
  get(id: string): Kind<never, never> | undefined;
  list(): Kind<never, never>[];
  /** Graceful degradation for an artefact whose kind cannot be used. */
  resolve(artefact: { kind: string; kindVersion: number }): KindResolution;
};

export function createKindRegistry(kinds: readonly Kind<never, never>[]): KindRegistry {
  const byId = new Map<string, Kind<never, never>>();
  for (const kind of kinds) {
    if (byId.has(kind.id)) throw new TypeError(`Kind "${kind.id}" is registered twice`);
    byId.set(kind.id, kind);
  }
  return {
    has: (id) => byId.has(id),
    get: (id) => byId.get(id),
    list: () => [...byId.values()],
    resolve({ kind, kindVersion }) {
      const found = byId.get(kind);
      if (found === undefined)
        return { status: "unavailable", readOnly: true, reason: "not-installed" };
      if (kindVersion > found.kindVersion)
        return { status: "unavailable", readOnly: true, reason: "newer-than-installed" };
      return { status: "installed", kind: found, needsMigration: kindVersion < found.kindVersion };
    },
  };
}
