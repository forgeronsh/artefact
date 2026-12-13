import { z } from "zod";
import { LevelSchema, levelRank } from "./levels.ts";
import { isCollectionPath, isWithin, pathError } from "./path.ts";
import { RuleSchema, validateRules } from "./rules.ts";

/**
 * `artefact.json` (sdk.md §4): the one declaration read by the Worker, the runtime, the MCP server
 * and the hub. An invalid manifest refuses the whole write, so the live one is always valid.
 */

/** Names an app may not take: they are hosts of the instance. A name with `--` is reserved too. */
export const RESERVED_APP_NAMES = ["hub", "www", "api", "mcp", "in", "auth", "draft"] as const;

export const AppNameSchema = z
  .string()
  .regex(/^[a-z0-9-]{2,32}$/, "2 to 32 characters among a-z, 0-9 and -")
  .refine((name) => !name.includes("--"), "never contains --")
  .refine((name) => !(RESERVED_APP_NAMES as readonly string[]).includes(name), "reserved name");

const FilePathSchema = z
  .string()
  .max(200)
  .regex(/^[A-Za-z0-9._/-]+$/, "letters, digits and . _ / -")
  .refine(
    (path) => !path.split("/").some((segment) => segment === ".." || segment === ""),
    "no .. and no empty segment",
  );

const ModelTierSchema = z.enum(["quick", "default", "complex"]);

const DbCapabilitySchema = z.strictObject({ rules: z.array(RuleSchema).default([]) });

/** Topics are open to `admin` and up by default; a manifest opens one to a lower level, never `view`. */
const RoomCapabilitySchema = z.strictObject({
  topics: z.record(z.string(), z.enum(["interact", "admin", "owner"])).default({}),
});

const SampleCapabilitySchema = z.strictObject({
  modelTier: ModelTierSchema.default("default"),
  images: z.boolean().default(false),
  dailyTokens: z.number().int().positive().optional(),
});

const EmptyCapabilitySchema = z.strictObject({});

export const CAPABILITY_NAMES = [
  "db",
  "user",
  "room",
  "sample",
  "assets",
  "downloads",
  "dictation",
  "notify",
  "schedule",
] as const;
export type CapabilityName = (typeof CAPABILITY_NAMES)[number];

/** Exhaustive: a capability that is not declared resolves `null` in the page. */
export const CapabilitiesSchema = z.strictObject({
  db: DbCapabilitySchema.optional(),
  user: EmptyCapabilitySchema.optional(),
  room: RoomCapabilitySchema.optional(),
  sample: SampleCapabilitySchema.optional(),
  assets: EmptyCapabilitySchema.optional(),
  downloads: EmptyCapabilitySchema.optional(),
  dictation: EmptyCapabilitySchema.optional(),
  notify: EmptyCapabilitySchema.optional(),
  schedule: EmptyCapabilitySchema.optional(),
});

const JsonObjectSchema = z.record(z.string(), z.unknown());

export const CollectionSchema = z.strictObject({
  description: z.string().optional(),
  /** A subset of JSON Schema 2020-12; the exact subset is an open question (sdk.md §4). */
  schema: JsonObjectSchema.optional(),
  indexes: z.array(z.array(z.string().min(1)).min(1)).optional(),
});

export const ExportSchema = z.strictObject({
  read: LevelSchema,
  write: LevelSchema.nullable().optional(),
  description: z.string().optional(),
});

export const ImportSchema = z.strictObject({
  app: AppNameSchema,
  collection: z.string(),
  mode: z.enum(["read", "readwrite"]).default("read"),
});

const WhenSchema = z.union([
  z.strictObject({ cron: z.string().min(1), tz: z.string().optional() }),
  z.strictObject({ at: z.string().min(1) }),
]);

const FetchActionSchema = z.strictObject({
  kind: z.literal("fetch"),
  url: z.string().min(1),
  method: z.enum(["GET", "POST"]).optional(),
  headers: z.record(z.string(), z.string()).optional(),
  body: z.unknown().optional(),
  into: JsonObjectSchema.optional(),
});

const SampleActionSchema = z.strictObject({
  kind: z.literal("sample"),
  prompt: z.string().min(1),
  context: z
    .array(
      z.strictObject({
        collection: z.string(),
        where: z.array(z.unknown()).optional(),
        orderBy: z.string().optional(),
        limit: z.number().int().positive().optional(),
      }),
    )
    .optional(),
  modelTier: ModelTierSchema.optional(),
  write: z.strictObject({ doc: z.string().min(1), schema: JsonObjectSchema.optional() }),
});

export const JobSchema = z.strictObject({
  when: WhenSchema,
  action: z.discriminatedUnion("kind", [FetchActionSchema, SampleActionSchema]),
  notify: z
    .strictObject({ title: z.string(), body: z.string().optional(), url: z.string().optional() })
    .optional(),
  enabled: z.boolean().default(true),
});
export type Job = z.infer<typeof JobSchema>;

export const PwaSchema = z.strictObject({
  name: z.string().optional(),
  short_name: z.string().optional(),
  description: z.string().optional(),
  icon: FilePathSchema.optional(),
  start_url: z.string().optional(),
  display: z.enum(["standalone", "fullscreen", "minimal-ui"]).optional(),
  orientation: z.string().optional(),
  theme_color: z.string().optional(),
  background_color: z.string().optional(),
  lang: z.string().optional(),
  shortcuts: z.array(z.strictObject({ name: z.string(), url: z.string() })).optional(),
});

const IdSchema = z.string().regex(/^[a-z0-9-]{1,64}$/, "a-z, 0-9 and - only");

export const ManifestSchema = z
  .strictObject({
    $schema: z.string().optional(),
    name: AppNameSchema,
    title: z.string().min(1).max(80).optional(),
    description: z.string().max(500).default(""),
    runtime: z.string().regex(/^\d+\.\d+$/, 'a "MAJOR.MINOR" version'),
    entry: FilePathSchema.default("index.html"),
    inject: z.boolean().default(true),
    capabilities: CapabilitiesSchema.default({}),
    collections: z.record(z.string(), CollectionSchema).default({}),
    exports: z.record(z.string(), ExportSchema).default({}),
    imports: z.record(IdSchema, ImportSchema).default({}),
    /** The mapping of a hook is specified with the ingestion routes (mcp.md §10). */
    hooks: z.record(IdSchema, JsonObjectSchema).default({}),
    jobs: z.record(IdSchema, JobSchema).default({}),
    network: z.strictObject({ allow: z.array(z.string()).default([]) }).default({ allow: [] }),
    logs: z.strictObject({ errors: z.boolean().default(true) }).default({ errors: true }),
    pwa: PwaSchema.optional(),
  })
  .superRefine((manifest, ctx) => {
    const add = (path: (string | number)[], message: string) =>
      ctx.addIssue({ code: "custom", path, message });

    for (const issue of validateRules(manifest.capabilities.db?.rules ?? [])) {
      const path: (string | number)[] = ["capabilities", "db", "rules"];
      if (issue.index >= 0) path.push(issue.index);
      add(path, issue.message);
    }
    for (const collection of Object.keys(manifest.collections)) {
      if (!isCollectionPath(collection)) add(["collections", collection], "not a collection path");
    }
    for (const [collection, exported] of Object.entries(manifest.exports)) {
      if (!isCollectionPath(collection)) add(["exports", collection], "not a collection path");
      else if (isWithin(collection, "data/users"))
        add(["exports", collection], "data/users can never be exported");
      if (exported.write != null && levelRank(exported.write) < levelRank(exported.read)) {
        add(["exports", collection, "write"], "write is below read");
      }
    }
    for (const [alias, imported] of Object.entries(manifest.imports)) {
      if (pathError(imported.collection) !== null || !isCollectionPath(imported.collection)) {
        add(["imports", alias, "collection"], "not a collection path");
      }
      if (imported.app === manifest.name)
        add(["imports", alias, "app"], "an app cannot import from itself");
    }
    if ((manifest.entry as string).startsWith("/")) add(["entry"], "relative path");
  });

export type Manifest = z.output<typeof ManifestSchema>;
export type ManifestInput = z.input<typeof ManifestSchema>;

export type ManifestIssue = { path: string; message: string };

/** Parses `artefact.json` text or a value; on failure lists every error with its path. */
export function parseManifest(
  input: unknown,
): { ok: true; manifest: Manifest } | { ok: false; issues: ManifestIssue[] } {
  let value = input;
  if (typeof input === "string") {
    try {
      value = JSON.parse(input);
    } catch (error) {
      return {
        ok: false,
        issues: [{ path: "", message: `not valid JSON: ${(error as Error).message}` }],
      };
    }
  }
  const result = ManifestSchema.safeParse(value);
  if (result.success) return { ok: true, manifest: result.data };
  return {
    ok: false,
    issues: result.error.issues.map((issue) => ({
      path: issue.path.map(String).join("."),
      message: issue.message,
    })),
  };
}

/** Does the manifest declare this capability? An undeclared one resolves `null` in the page. */
export function declares(manifest: Manifest, name: CapabilityName): boolean {
  return manifest.capabilities[name] !== undefined;
}
