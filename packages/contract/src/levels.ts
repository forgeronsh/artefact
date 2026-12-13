import { z } from "zod";

/** Access levels, lowest to highest (data-model.md, "Access rules"). */
export const LEVELS = ["view", "interact", "admin", "owner"] as const;
export type Level = (typeof LEVELS)[number];
export const LevelSchema = z.enum(LEVELS);

/** `self` is a level nobody holds, not even the owner: it closes a path to everyone but the
 * owner of a `{self}` subtree. */
export type RuleLevel = Level | "self";
export const RuleLevelSchema = z.enum([...LEVELS, "self"]);

export function levelRank(level: RuleLevel): number {
  return level === "self" ? Number.POSITIVE_INFINITY : LEVELS.indexOf(level);
}

/** Does a principal at `held` reach `required`? Nobody reaches `self`. */
export function atLeast(held: Level, required: RuleLevel): boolean {
  return levelRank(held) >= levelRank(required);
}
