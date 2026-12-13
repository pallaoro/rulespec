// rulespec — public library entry + OpenClaw plugin default export.
//
// Named exports are the standalone library surface (parseRulespecFile,
// compileRule, loadRules, etc.). The default export is the OpenClaw plugin
// definition — picked up when the package is installed as an OpenClaw plugin
// via `openclaw plugins install rulespec`.
export { default } from "./plugin/index.js";

export type { CheckMode, Intent, Rule, RulespecFile, Source, Example, Trigger, When, ValidationError } from "./schema.js";
export type { CompileOptions } from "./compiler.js";
export type { EmitOptions } from "./emitter.js";
export { compileRule, compileRules } from "./compiler.js";
export { emitRulesBody, emitRulesMd, emitDirName } from "./emitter.js";
export { parseRulespecYaml, serializeRulespecYaml } from "./core.js";
export { generatePrompt } from "./generate.js";
export { parseRulespecFile } from "./parser.js";
export { validate, TRIGGERS, CHECK_MODES } from "./schema.js";
export {
  addRule,
  editRule,
  removeRule,
  addSource,
  removeSource,
  addExample,
  removeExample,
  setDomain,
  setWhen,
  replaceInFile,
  addRuleExample,
  removeRuleExample,
} from "./writer.js";

import { parseRulespecFile } from "./parser.js";
import type { CompileOptions } from "./compiler.js";

export async function loadRules(
  path: string = "rulespec.yaml",
  options?: CompileOptions,
): Promise<string> {
  const file = await parseRulespecFile(path);
  const { includeHeader = true } = options ?? {};
  const parts: string[] = [];

  if (includeHeader) {
    parts.push("## Rules\n");
  }

  parts.push(file.rules.map((r) => r.prompt).join("\n\n"));

  return parts.join("\n");
}
