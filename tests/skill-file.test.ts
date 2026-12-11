import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { emitRulesMd } from "../src/emitter.js";
import { isRulespecGenerated, assertSafeToWrite, assertNoDuplicateTargets } from "../src/skill-file.js";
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
  it("ignores a marker in a file with no frontmatter", () => {
    expect(isRulespecGenerated("note: schema: x\nschema: rulespec/v1\n---\nbody\n")).toBe(false);
  });
  it("recognises the pre-rename marker", () => {
    expect(isRulespecGenerated("---\nname: a\nschema: rulekit/v1\n---\n")).toBe(true);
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

describe("assertNoDuplicateTargets", () => {
  it("rejects two sources emitting to one path", () => {
    expect(() => assertNoDuplicateTargets(["/a/SKILL.md", "/a/SKILL.md"])).toThrow(/Two rulespec files/);
  });
  it("accepts distinct paths", () => {
    expect(() => assertNoDuplicateTargets(["/a/SKILL.md", "/b/SKILL.md"])).not.toThrow();
  });
});

describe("emit command", () => {
  it("writes nothing when one of several targets collides", async () => {
    const { execFileSync } = await import("node:child_process");
    const { mkdir, readFile } = await import("node:fs/promises");
    const { existsSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const cli = resolve(__dirname, "../dist/cli.js");
    for (const d of ["a", "b"]) {
      await mkdir(join(dir, "skills", d), { recursive: true });
      await writeFile(join(dir, "skills", d, "rulespec.yaml"),
        `schema: rulespec/v1\ndomain: ${d}\nrules:\n  - id: r\n    rule: x\n    context: y\n    intent: inform\n    prompt: "### R\\nx"\n`);
    }
    await writeFile(join(dir, "skills", "b", "SKILL.md"), "---\nname: b\n---\nmine\n");
    expect(() => execFileSync("node", [cli, "emit"], { cwd: dir, stdio: "pipe" })).toThrow();
    expect(existsSync(join(dir, "skills", "a", "SKILL.md"))).toBe(false);
    expect(await readFile(join(dir, "skills", "b", "SKILL.md"), "utf-8")).toContain("mine");
  });
});
