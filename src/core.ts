// Pure rulespec core: schema validation, YAML parse/serialize, and markdown
// compilation with no filesystem or plugin dependencies. Safe to import in
// Cloudflare Workers, browsers, and any JS runtime.
import { parse, stringify } from "yaml";
import { validate, type RulespecFile } from "./schema.js";

export type {
  CheckMode,
  Example,
  Intent,
  Rule,
  RulespecFile,
  Source,
  SourceType,
  Trigger,
  ValidationError,
  When,
} from "./schema.js";
export type { CompileOptions } from "./compiler.js";
export type { EmitOptions } from "./emitter.js";

export {
  CHECK_MODES,
  MAX_SKILL_DESCRIPTION,
  TRIGGERS,
  validate,
  whenSkillDescription,
} from "./schema.js";
export { compileRule, compileRules } from "./compiler.js";
export { emitDirName, emitRulesBody, emitRulesMd } from "./emitter.js";

/** Parse and validate a rulespec.yaml string without touching the filesystem. */
export function parseRulespecYaml(content: string): RulespecFile {
  const data = parse(content);
  const result = validate(data);
  if (!result.ok) {
    const messages = result.errors
      .map((e) => `  ${e.path}: ${e.message}`)
      .join("\n");
    throw new Error(`Invalid rulespec YAML:\n${messages}`);
  }
  return result.value;
}

/** Serialize a validated RulespecFile to canonical rulespec.yaml text. */
export function serializeRulespecYaml(file: RulespecFile): string {
  return stringify(file);
}
