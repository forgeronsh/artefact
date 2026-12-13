import { describe, expect, it } from "vitest";
import {
  assertCollectionPath,
  assertDocumentPath,
  isCollectionPath,
  isDocumentPath,
  isReservedPath,
  isWithin,
  joinPath,
  lastSegment,
  parentOf,
  pathError,
  pathKind,
  userDataPath,
} from "./path.ts";

describe("path grammar", () => {
  it("tells documents from collections by parity", () => {
    expect(pathKind("meals")).toBe("collection");
    expect(pathKind("meals/m_01")).toBe("document");
    expect(pathKind("boards/b1/columns")).toBe("collection");
    expect(pathKind("boards/b1/columns/c2")).toBe("document");
    expect(pathKind("")).toBe("root");
    expect(isDocumentPath("meals/m_01")).toBe(true);
    expect(isCollectionPath("meals/m_01")).toBe(false);
  });

  it("accepts letters, digits and _ - . ~ : @ +", () => {
    expect(pathError("a_b-c.d~e:f@g+h/1")).toBeNull();
    expect(pathError("data/users/usr_01J/profile")).toBeNull();
  });

  it("refuses bad segments", () => {
    for (const bad of ["a//b", "/a", "a/", ".", "a/..", "a/b c", "a/é", "a/b?", "a/{self}"]) {
      expect({ bad, error: pathError(bad) !== null }).toEqual({ bad, error: true });
    }
  });

  it("allows . and .. inside a longer segment", () => {
    expect(pathError("v1.2/..a")).toBeNull();
  });

  it("limits segment bytes, path bytes and segment count", () => {
    expect(pathError("a".repeat(200))).toBeNull();
    expect(pathError("a".repeat(201))).not.toBeNull();
    expect(pathError(Array(16).fill("a").join("/"))).toBeNull();
    expect(pathError(Array(17).fill("a").join("/"))).not.toBeNull();
    const long = Array(10).fill("a".repeat(100)).join("/");
    expect(long.length).toBeGreaterThan(1000);
    expect(pathError(long)).not.toBeNull();
  });

  it("throws a TypeError for a malformed path or the wrong parity", () => {
    expect(() => pathKind("a//b")).toThrow(TypeError);
    expect(() => assertDocumentPath("meals")).toThrow(TypeError);
    expect(() => assertCollectionPath("meals/m_01")).toThrow(TypeError);
    expect(() => assertDocumentPath("meals/m_01")).not.toThrow();
  });

  it("navigates", () => {
    expect(parentOf("boards/b1/columns/c2")).toBe("boards/b1/columns");
    expect(parentOf("meals")).toBe("");
    expect(lastSegment("meals/m_01")).toBe("m_01");
    expect(joinPath("a", "", "b")).toBe("a/b");
    expect(userDataPath("usr_1")).toBe("data/users/usr_1");
  });

  it("is within by segments, not by characters", () => {
    expect(isWithin("votes/x", "votes")).toBe(true);
    expect(isWithin("votes", "votes")).toBe(true);
    expect(isWithin("votes2/x", "votes")).toBe(false);
    expect(isWithin("anything", "")).toBe(true);
  });

  it("reserves top-level names starting with _", () => {
    expect(isReservedPath("_jobs/j1")).toBe(true);
    expect(isReservedPath("meals/_x")).toBe(false);
  });
});
