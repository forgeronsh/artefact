import { describe, expect, it } from "vitest";
import {
  canRead,
  canWrite,
  canWriteInstructions,
  requiredLevels,
  validateRules,
  type Principal,
  type Rule,
} from "./rules.ts";

const owner: Principal = { id: "usr_owner", level: "owner" };
const viewer: Principal = { id: "usr_v", level: "view" };
const member: Principal = { id: "usr_m", level: "interact" };
const admin: Principal = { id: "usr_a", level: "admin" };

describe("rules", () => {
  it("defaults to read view and write interact", () => {
    expect(canRead([], "meals/m1", viewer)).toBe(true);
    expect(canWrite([], "meals/m1", viewer)).toBe(false);
    expect(canWrite([], "meals/m1", member)).toBe(true);
  });

  it("lets a deeper rule override a shallower one, stricter or looser", () => {
    const rules: Rule[] = [
      { path: "", read: "admin", write: "owner" },
      { path: "public", read: "view", write: "interact" },
      { path: "public/secret", read: "owner", write: "owner" },
    ];
    expect(canRead(rules, "meals/m1", viewer)).toBe(false);
    expect(canRead(rules, "public/p1", viewer)).toBe(true);
    expect(canWrite(rules, "public/p1", member)).toBe(true);
    expect(canRead(rules, "public/secret/s1", admin)).toBe(false);
    expect(canRead(rules, "public/secret/s1", owner)).toBe(true);
  });

  it("inherits an unset level from the nearest rule above", () => {
    const rules: Rule[] = [{ path: "settings", write: "admin" }];
    expect(requiredLevels(rules, "settings/theme", "x")).toEqual({ read: "view", write: "admin" });
    expect(canWrite(rules, "settings/theme", member)).toBe(false);
    expect(canWrite(rules, "settings/theme", admin)).toBe(true);
  });

  it("matches rule paths by segments", () => {
    const rules: Rule[] = [{ path: "votes", read: "admin", write: "admin" }];
    expect(canRead(rules, "votes2/x", viewer)).toBe(true);
    expect(canRead(rules, "votes/x", viewer)).toBe(false);
  });

  describe("{self}", () => {
    const rules: Rule[] = [
      { path: "votes", read: "view", write: "owner" },
      { path: "votes/{self}", write: "interact" },
    ];
    it("opens each principal's own subtree only", () => {
      expect(canWrite(rules, "votes/usr_m", member)).toBe(true);
      expect(canWrite(rules, "votes/usr_other", member)).toBe(false);
      expect(canRead(rules, "votes/usr_other", viewer)).toBe(true);
    });
    it("can hide siblings with the self level", () => {
      const closed: Rule[] = [
        { path: "notes", read: "self", write: "self" },
        { path: "notes/{self}", read: "view", write: "interact" },
      ];
      expect(canRead(closed, "notes/usr_m/n1", member)).toBe(true);
      expect(canRead(closed, "notes/usr_other/n1", member)).toBe(false);
      expect(canRead(closed, "notes/usr_other/n1", owner)).toBe(false);
      expect(canRead(closed, "notes", owner)).toBe(false);
    });
  });

  describe("data/users", () => {
    it("is private per principal, even from the owner", () => {
      expect(canRead([], "data/users/usr_m/profile", member)).toBe(true);
      expect(canWrite([], "data/users/usr_m/profile", member)).toBe(true);
      expect(canRead([], "data/users/usr_m/profile", owner)).toBe(false);
      expect(canWrite([], "data/users/usr_m/profile", owner)).toBe(false);
      expect(canRead([], "data/users/usr_owner/profile", owner)).toBe(true);
    });
    it("opens with a rule at data/users", () => {
      const rules: Rule[] = [{ path: "data/users", read: "owner", write: "owner" }];
      expect(canRead(rules, "data/users/usr_m/profile", owner)).toBe(true);
      expect(canRead(rules, "data/users/usr_m/profile", admin)).toBe(false);
    });
  });

  it("refuses writes to reserved collections unless internal", () => {
    expect(canWrite([], "_jobs/j1", owner)).toBe(false);
    expect(canWrite([], "_jobs/j1", owner, { internal: true })).toBe(true);
    expect(canRead([], "_jobs/j1", viewer)).toBe(true);
  });

  it("keeps instructions.md at admin whatever the rules", () => {
    expect(canWriteInstructions("interact")).toBe(false);
    expect(canWriteInstructions("admin")).toBe(true);
  });
});

describe("validateRules", () => {
  const messages = (rules: Rule[]) => validateRules(rules).map((i) => i.message);

  it("accepts the LifeOS rules", () => {
    expect(
      validateRules([
        { path: "", read: "admin", write: "owner" },
        { path: "coach", read: "admin", write: "admin" },
      ]),
    ).toEqual([]);
  });

  it("accepts a self prefix with its {self} rule", () => {
    expect(
      validateRules([
        { path: "signoffs", read: "view", write: "self" },
        { path: "signoffs/{self}", write: "interact" },
      ]),
    ).toEqual([]);
  });

  it("refuses write below read, set or inherited", () => {
    expect(messages([{ path: "a", read: "admin", write: "view" }])[0]).toMatch(/below read/);
    expect(messages([{ path: "a", read: "owner" }])[0]).toMatch(/below read/);
  });

  it("refuses {self} anywhere but last", () => {
    expect(messages([{ path: "{self}/x", read: "view" }])[0]).toMatch(/last segment/);
  });

  it("needs both levels on the prefix of a {self} rule", () => {
    expect(
      messages([
        { path: "votes", read: "view" },
        { path: "votes/{self}", write: "interact" },
      ])[0],
    ).toMatch(/both read and write/);
  });

  it("allows the self level only on such a prefix, and read self only with write self", () => {
    expect(messages([{ path: "a", write: "self" }])[0]).toMatch(/self/);
    expect(
      messages([
        { path: "a", read: "self", write: "view" },
        { path: "a/{self}", read: "view", write: "view" },
      ]).join(),
    ).toMatch(/needs write/);
  });

  it("refuses duplicates, bad paths and more than 64 rules", () => {
    expect(
      messages([
        { path: "a", read: "view" },
        { path: "a", write: "admin" },
      ]).join(),
    ).toMatch(/duplicate/);
    expect(validateRules([{ path: "a//b", read: "view" }]).length).toBe(1);
    const many = Array.from({ length: 65 }, (_, i) => ({ path: `c${i}`, read: "view" as const }));
    expect(messages(many)[0]).toMatch(/at most 64/);
  });
});
