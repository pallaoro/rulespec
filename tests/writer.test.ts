import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { addRule, editRule, removeRule, setWhen } from "../src/writer.js";
import { readFile } from "node:fs/promises";
import { parse } from "yaml";
import { parseRulespecFile } from "../src/parser.js";
import { copyFile, unlink } from "node:fs/promises";
import { resolve } from "node:path";

const TMP = resolve("fixtures", "_tmp.yaml");
const SOURCE = resolve("fixtures", "valid.yaml");

beforeEach(async () => {
  await copyFile(SOURCE, TMP);
});

afterEach(async () => {
  try {
    await unlink(TMP);
  } catch {}
});

describe("addRule", () => {
  it("appends a rule to the file", async () => {
    await addRule(TMP, {
      id: "new-rule",
      rule: "A brand new rule",
      context: "Always",
      intent: "suggest",
      prompt: "",
    });

    const file = await parseRulespecFile(TMP);
    expect(file.rules).toHaveLength(4);
    expect(file.rules[3].id).toBe("new-rule");
  });

  it("auto-generates prompt on add", async () => {
    await addRule(TMP, {
      id: "new-rule",
      rule: "A brand new rule",
      context: "Always",
      intent: "enforce",
      prompt: "",
    });

    const file = await parseRulespecFile(TMP);
    const added = file.rules.find((r) => r.id === "new-rule")!;
    expect(added.prompt).toContain("### New Rule");
    expect(added.prompt).toContain("**You must follow this rule.**");
    expect(added.prompt).toContain("A brand new rule.");
  });

  it("throws on duplicate id", async () => {
    await expect(
      addRule(TMP, {
        id: "refund-window",
        rule: "Duplicate",
        context: "Always",
        intent: "inform",
        prompt: "",
      }),
    ).rejects.toThrow(/already exists/);
  });
});

describe("removeRule", () => {
  it("removes a rule by id", async () => {
    await removeRule(TMP, "greeting-tone");
    const file = await parseRulespecFile(TMP);
    expect(file.rules).toHaveLength(2);
    expect(file.rules.every((r) => r.id !== "greeting-tone")).toBe(true);
  });

  it("throws on non-existent id", async () => {
    await expect(removeRule(TMP, "no-such-rule")).rejects.toThrow(/not found/);
  });
});

describe("setWhen", () => {
  const when = {
    trigger: "match" as const,
    description: "Processing an incoming vendor invoice",
    request_starts_with: ["Invoice run:"],
  };

  it("adds the block right after domain", async () => {
    await setWhen(TMP, when);
    const file = await parseRulespecFile(TMP);
    expect(file.when).toEqual(when);
    const keys = Object.keys(parse(await readFile(TMP, "utf-8")));
    expect(keys.slice(0, 3)).toEqual(["schema", "domain", "when"]);
  });

  it("replaces an earlier block, then removes it", async () => {
    await setWhen(TMP, when);
    await setWhen(TMP, { trigger: "always_on", description: "Any support chat" });
    expect((await parseRulespecFile(TMP)).when).toEqual({ trigger: "always_on", description: "Any support chat" });
    await setWhen(TMP, null);
    expect((await parseRulespecFile(TMP)).when).toBeUndefined();
  });

  it("refuses an invalid block and leaves the file as it was", async () => {
    const before = await readFile(TMP, "utf-8");
    await expect(setWhen(TMP, { trigger: "match", description: "x" })).rejects.toThrow(/request_starts_with/);
    expect(await readFile(TMP, "utf-8")).toBe(before);
  });

  it("survives a rule edit", async () => {
    await setWhen(TMP, when);
    await removeRule(TMP, "greeting-tone");
    expect((await parseRulespecFile(TMP)).when).toEqual(when);
  });
});

describe("editRule", () => {
  it("sets and clears optional check_mode", async () => {
    await editRule(TMP, "refund-window", { check_mode: "pdf_content" });
    let file = await parseRulespecFile(TMP);
    expect(file.rules.find((r) => r.id === "refund-window")?.check_mode).toBe("pdf_content");

    await editRule(TMP, "refund-window", { check_mode: null });
    file = await parseRulespecFile(TMP);
    expect(file.rules.find((r) => r.id === "refund-window")?.check_mode).toBeUndefined();
  });

  it("refuses invalid updates and leaves the file unchanged", async () => {
    const before = await readFile(TMP, "utf-8");
    await expect(
      editRule(TMP, "refund-window", { check_mode: "bogus" as unknown as "process" }),
    ).rejects.toThrow(/check_mode/);
    expect(await readFile(TMP, "utf-8")).toBe(before);
  });
});
