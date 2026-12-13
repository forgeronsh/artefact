import { z } from "zod";
import { atLeast, levelRank, type Level, type RuleLevel, RuleLevelSchema } from "./levels.ts";
import { LIMITS } from "./limits.ts";
import { isReservedPath, segmentError, segmentsOf } from "./path.ts";

/**
 * Access rules of `db`, copied from artifacts (data-model.md, "Access rules"; sdk.md §5.8).
 *
 * A rule `{ path, read?, write? }` sets the minimum level to read and write at `path` and below. A
 * deeper rule overrides a shallower one, and an unset level inherits from the nearest rule above.
 * `{self}` as the last segment names each principal's own subtree.
 */
export const SELF = "{self}";

export type Rule = { path: string; read?: RuleLevel; write?: RuleLevel };

export const RuleSchema = z.strictObject({
  path: z.string(),
  read: RuleLevelSchema.optional(),
  write: RuleLevelSchema.optional(),
});

/** Defaults at the root when no rule says otherwise. */
export const ROOT_DEFAULT: { read: RuleLevel; write: RuleLevel } = {
  read: "view",
  write: "interact",
};

/** Private per principal, even from the owner, until a rule at `data/users` opens it. */
export const IMPLICIT_RULES: readonly Rule[] = [
  { path: "data/users", read: "self", write: "self" },
  { path: `data/users/${SELF}`, read: "view", write: "interact" },
];

/** The principal an access check is for: `id` is what `{self}` resolves to. */
export type Principal = { id: string; level: Level };

export type RuleIssue = { index: number; path: string; message: string };

function selfPrefix(rulePath: string): string | null {
  const segments = segmentsOf(rulePath);
  return segments.at(-1) === SELF ? segments.slice(0, -1).join("/") : null;
}

function rulePathError(path: string): string | null {
  if (path === "") return null;
  const segments = path.split("/");
  if (segments.length > LIMITS.pathSegments)
    return `path has more than ${LIMITS.pathSegments} segments`;
  for (const [i, segment] of segments.entries()) {
    if (segment === SELF) {
      if (i !== segments.length - 1) return "{self} must be the last segment";
      continue;
    }
    const error = segmentError(segment);
    if (error !== null) return error;
  }
  return null;
}

type Resolved = { read: RuleLevel; write: RuleLevel };

/** The rules in force: the implicit ones, each replaced by an explicit rule at the same path. */
function withImplicit(rules: readonly Rule[]): Rule[] {
  const explicit = new Set(rules.map((rule) => rule.path));
  return [...IMPLICIT_RULES.filter((rule) => !explicit.has(rule.path)), ...rules];
}

function resolve(rules: readonly Rule[], segments: readonly string[], selfId: string): Resolved {
  type Match = { depth: number; isSelf: boolean; rule: Rule };
  const matches: Match[] = [];
  for (const rule of rules) {
    const ruleSegments = segmentsOf(rule.path);
    const isSelf = ruleSegments.at(-1) === SELF;
    if (isSelf) {
      const prefix = ruleSegments.slice(0, -1);
      if (segments.length <= prefix.length) continue;
      if (!prefix.every((segment, i) => segments[i] === segment)) continue;
      if (segments[prefix.length] !== selfId) continue;
    } else if (
      ruleSegments.length > segments.length ||
      !ruleSegments.every((segment, i) => segments[i] === segment)
    ) {
      continue;
    }
    matches.push({ depth: ruleSegments.length, isSelf, rule });
  }
  matches.sort((a, b) => a.depth - b.depth || Number(a.isSelf) - Number(b.isSelf));
  const out: Resolved = { ...ROOT_DEFAULT };
  for (const { rule } of matches) {
    if (rule.read !== undefined) out.read = rule.read;
    if (rule.write !== undefined) out.write = rule.write;
  }
  return out;
}

/** The levels required to read and to write `path` for a principal whose id is `selfId`. */
export function requiredLevels(rules: readonly Rule[], path: string, selfId: string): Resolved {
  return resolve(withImplicit(rules), segmentsOf(path), selfId);
}

export function canRead(rules: readonly Rule[], path: string, principal: Principal): boolean {
  return atLeast(principal.level, requiredLevels(rules, path, principal.id).read);
}

/**
 * Can the principal write at `path`? Top-level `_` collections belong to the instance and refuse
 * every page, agent and token write; pass `internal` for the instance's own writes.
 */
export function canWrite(
  rules: readonly Rule[],
  path: string,
  principal: Principal,
  options: { internal?: boolean } = {},
): boolean {
  if (options.internal !== true && isReservedPath(path)) return false;
  return atLeast(principal.level, requiredLevels(rules, path, principal.id).write);
}

/** Validates the rules of a manifest. An empty list means valid. */
export function validateRules(rules: readonly Rule[]): RuleIssue[] {
  const issues: RuleIssue[] = [];
  const add = (index: number, path: string, message: string) =>
    issues.push({ index, path, message });

  if (rules.length > LIMITS.rules) {
    add(-1, "", `at most ${LIMITS.rules} rules, got ${rules.length}`);
  }

  const selfPrefixes = new Set<string>();
  for (const rule of rules) {
    const prefix = selfPrefix(rule.path);
    if (prefix !== null) selfPrefixes.add(prefix);
  }

  const seen = new Set<string>();
  for (const [index, rule] of rules.entries()) {
    const error = rulePathError(rule.path);
    if (error !== null) {
      add(index, rule.path, error);
      continue;
    }
    if (seen.has(rule.path)) add(index, rule.path, "duplicate rule for this path");
    seen.add(rule.path);

    const isPrefixOfSelf = selfPrefixes.has(rule.path);
    if (isPrefixOfSelf && (rule.read === undefined || rule.write === undefined)) {
      add(index, rule.path, "a rule at the prefix of a {self} rule must set both read and write");
    }
    if ((rule.read === "self" || rule.write === "self") && !isPrefixOfSelf) {
      add(index, rule.path, 'the level "self" is only for the rule at the prefix of a {self} rule');
    }
    if (rule.read === "self" && rule.write !== "self") {
      add(index, rule.path, 'read: "self" needs write: "self"');
    }
  }

  // Writing implies reading, whatever is inherited.
  const inForce = withImplicit(rules);
  for (const [index, rule] of rules.entries()) {
    if (rulePathError(rule.path) !== null) continue;
    const resolved = resolve(inForce, segmentsOf(rule.path), SELF);
    if (
      levelRank(resolved.write) < levelRank(resolved.read) &&
      !issues.some((i) => i.index === index)
    ) {
      add(index, rule.path, `write (${resolved.write}) is below read (${resolved.read})`);
    }
  }
  return issues;
}

/** `instructions.md` is the file agents trust most: writable at `admin` and up, whatever the rules. */
export const INSTRUCTIONS_FILE = "instructions.md";

export function canWriteInstructions(level: Level): boolean {
  return atLeast(level, "admin");
}
