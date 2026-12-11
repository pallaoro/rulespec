import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { emitRulesMd } from "../src/emitter.js";
import { isRulespecGenerated, assertSafeToWrite } from "../src/skill-file.js";
import type { RulespecFile } from "../src/schema.js";

const spec: RulespecFile = {
  schema: "rulespec/v1",
  domain: "prospect outreach",
  rules: [{ id: "r", rule: "x", context: "y", intent: "inform", prompt: "### R\nx" }],
};

let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), "rulespec-")); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

describe("isRulespecGenerated", () => {
  it("recognises emitted output", () => {
    expect(isRulespecGenerated(emitRulesMd(spec))).toBe(true);
  });
  it("rejects a hand-written skill", () => {
    expect(isRulespecGenerated("---\nname: prospect-outreach\ndescription: d\n---\n# Procedure\n")).toBe(false);
  });
  it("ignores a rulespec marker in the body", () => {
    expect(isRulespecGenerated("---\nname: a\n---\nschema: rulespec/v1\n")).toBe(false);
  });
});

describe("assertSafeToWrite", () => {
  it("allows a missing file", async () => {
    await expect(assertSafeToWrite(join(dir, "SKILL.md"), false)).resolves.toBeUndefined();
  });
  it("allows overwriting a rulespec-generated file", async () => {
    const p = join(dir, "SKILL.md");
    await writeFile(p, emitRulesMd(spec));
    await expect(assertSafeToWrite(p, false)).resolves.toBeUndefined();
  });
  it("refuses another skill's SKILL.md", async () => {
    const p = join(dir, "SKILL.md");
    await writeFile(p, "---\nname: prospect-outreach\n---\nhand written\n");
    await expect(assertSafeToWrite(p, false)).rejects.toThrow(/--force/);
  });
  it("overwrites another skill's SKILL.md with force", async () => {
    const p = join(dir, "SKILL.md");
    await writeFile(p, "---\nname: prospect-outreach\n---\nhand written\n");
    await expect(assertSafeToWrite(p, true)).resolves.toBeUndefined();
  });
});
