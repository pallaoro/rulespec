export type Intent = "enforce" | "inform" | "suggest";

export type CheckMode = "process" | "pdf_content" | "off";

export type SourceType =
  | "document"
  | "api"
  | "database"
  | "message"
  | "structured";

export interface Source {
  id: string;
  type: SourceType;
  format?: string;
  description: string;
  schema?: Record<string, unknown>;
}

export interface Example {
  input: Record<string, unknown>;
  output: Record<string, unknown>;
  /** Optional wrong/actual output observed in production, for contrastive correction examples. */
  actual?: Record<string, unknown>;
  note?: string;
}

export interface Rule {
  id: string;
  rule: string;
  context: string;
  intent: Intent;
  prompt: string;
  check_mode?: CheckMode;
  examples?: Example[];
}

export type Trigger = "always_on" | "model_decision" | "match" | "manual";

/**
 * When a rule set applies. Absent means always_on.
 * - always_on: the whole set is in the agent's context on every run.
 * - model_decision: only `description` is shown up front; the agent reads the
 *   set when its task fits.
 * - match: the whole set applies to a run whose starting request, after its
 *   leading whitespace, begins with one of `request_starts_with`
 *   (case-sensitive). Decided once per run, not per turn.
 * - manual: only when someone invokes the set by name.
 */
export interface When {
  trigger: Trigger;
  description: string;
  request_starts_with?: string[];
}

export interface RulespecFile {
  schema: string;
  domain: string;
  model?: string;
  when?: When;
  sources?: Source[];
  rules: Rule[];
  examples?: Example[];
}

export interface ValidationError {
  path: string;
  message: string;
}

type ValidationResult =
  | { ok: true; value: RulespecFile }
  | { ok: false; errors: ValidationError[] };

const VALID_INTENTS: Intent[] = ["enforce", "inform", "suggest"];
const VALID_SOURCE_TYPES: SourceType[] = [
  "document",
  "api",
  "database",
  "message",
  "structured",
];
const ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

export const TRIGGERS: Trigger[] = ["always_on", "model_decision", "match", "manual"];
export const CHECK_MODES: CheckMode[] = ["process", "pdf_content", "off"];
const WHEN_KEYS = ["trigger", "description", "request_starts_with"];
/** The Agent Skills spec's limit on a SKILL.md description. */
export const MAX_SKILL_DESCRIPTION = 1024;

/** The SKILL.md description of a rule set that declares `when`. */
export function whenSkillDescription(domain: string, description: string): string {
  return `Business rules for ${domain}. Use when: ${description}`;
}

function validateWhen(when: unknown, domain: unknown, errors: ValidationError[]): void {
  if (typeof when !== "object" || when === null || Array.isArray(when)) {
    errors.push({ path: "when", message: "Expected an object" });
    return;
  }
  const w = when as Record<string, unknown>;

  for (const key of Object.keys(w)) {
    if (!WHEN_KEYS.includes(key)) {
      errors.push({
        path: `when.${key}`,
        message: `Unknown key. Expected only: ${WHEN_KEYS.join(", ")}`,
      });
    }
  }

  if (!TRIGGERS.includes(w.trigger as Trigger)) {
    errors.push({
      path: "when.trigger",
      message: `Expected one of: ${TRIGGERS.join(", ")}. Got ${JSON.stringify(w.trigger)}`,
    });
  }

  if (typeof w.description !== "string" || w.description.trim() === "") {
    errors.push({ path: "when.description", message: "Expected a non-empty string" });
  } else if (/[\r\n]/.test(w.description)) {
    errors.push({ path: "when.description", message: "Must be a single line" });
  } else if (typeof domain === "string") {
    const length = whenSkillDescription(domain, w.description).length;
    if (length > MAX_SKILL_DESCRIPTION) {
      errors.push({
        path: "when.description",
        message: `Too long: the SKILL.md description it becomes ("Business rules for <domain>. Use when: ...") is ${length} characters, over the ${MAX_SKILL_DESCRIPTION} allowed`,
      });
    }
  }

  if (w.trigger === "match") {
    const list = w.request_starts_with;
    if (!Array.isArray(list) || list.length === 0) {
      errors.push({
        path: "when.request_starts_with",
        message: "Expected a non-empty array of strings: trigger match needs at least one prefix",
      });
    } else {
      list.forEach((prefix, i) => {
        const p = `when.request_starts_with[${i}]`;
        if (typeof prefix !== "string" || prefix.trim() === "") {
          errors.push({ path: p, message: "Expected a non-empty string" });
        } else if (prefix !== prefix.trimStart()) {
          errors.push({
            path: p,
            message: "Must not start with whitespace: a request is matched after its leading whitespace is removed",
          });
        }
      });
    }
  } else if (w.request_starts_with !== undefined) {
    errors.push({
      path: "when.request_starts_with",
      message: "Only applies to trigger: match",
    });
  }
}

export function validate(data: unknown): ValidationResult {
  const errors: ValidationError[] = [];

  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    return { ok: false, errors: [{ path: "", message: "Expected an object" }] };
  }

  const obj = data as Record<string, unknown>;

  if (obj.schema !== "rulespec/v1") {
    errors.push({
      path: "schema",
      message: `Expected "rulespec/v1", got ${JSON.stringify(obj.schema)}`,
    });
  }

  if (typeof obj.domain !== "string" || obj.domain.trim() === "") {
    errors.push({ path: "domain", message: "Expected a non-empty string" });
  }

  if (obj.model !== undefined) {
    if (typeof obj.model !== "string" || !obj.model.includes("/")) {
      errors.push({
        path: "model",
        message: `Expected format "provider/model-name" (e.g. "openai/gpt-4o"). Got ${JSON.stringify(obj.model)}`,
      });
    }
  }

  if (obj.when !== undefined) {
    validateWhen(obj.when, obj.domain, errors);
  }

  if (obj.sources !== undefined) {
    if (!Array.isArray(obj.sources)) {
      errors.push({ path: "sources", message: "Expected an array" });
    } else {
      const seenSourceIds = new Set<string>();
      for (let i = 0; i < obj.sources.length; i++) {
        const s = obj.sources[i] as Record<string, unknown>;
        const prefix = `sources[${i}]`;

        if (typeof s !== "object" || s === null || Array.isArray(s)) {
          errors.push({ path: prefix, message: "Expected an object" });
          continue;
        }

        if (typeof s.id !== "string" || s.id.trim() === "") {
          errors.push({
            path: `${prefix}.id`,
            message: "Expected a non-empty string",
          });
        } else if (!ID_PATTERN.test(s.id)) {
          errors.push({
            path: `${prefix}.id`,
            message: `Must be kebab-case. Got "${s.id}"`,
          });
        } else if (seenSourceIds.has(s.id)) {
          errors.push({
            path: `${prefix}.id`,
            message: `Duplicate source id "${s.id}"`,
          });
        } else {
          seenSourceIds.add(s.id);
        }

        if (!VALID_SOURCE_TYPES.includes(s.type as SourceType)) {
          errors.push({
            path: `${prefix}.type`,
            message: `Expected one of: ${VALID_SOURCE_TYPES.join(", ")}. Got ${JSON.stringify(s.type)}`,
          });
        }

        if (typeof s.description !== "string" || s.description.trim() === "") {
          errors.push({
            path: `${prefix}.description`,
            message: "Expected a non-empty string",
          });
        }

        if (s.format !== undefined && typeof s.format !== "string") {
          errors.push({
            path: `${prefix}.format`,
            message: "Expected a string",
          });
        }

        if (
          s.schema !== undefined &&
          (typeof s.schema !== "object" || s.schema === null || Array.isArray(s.schema))
        ) {
          errors.push({
            path: `${prefix}.schema`,
            message: "Expected an object",
          });
        }
      }
    }
  }

  if (obj.examples !== undefined) {
    if (!Array.isArray(obj.examples)) {
      errors.push({ path: "examples", message: "Expected an array" });
    } else {
      for (let i = 0; i < obj.examples.length; i++) {
        const e = obj.examples[i] as Record<string, unknown>;
        const prefix = `examples[${i}]`;

        if (typeof e !== "object" || e === null || Array.isArray(e)) {
          errors.push({ path: prefix, message: "Expected an object" });
          continue;
        }

        if (
          typeof e.input !== "object" ||
          e.input === null ||
          Array.isArray(e.input)
        ) {
          errors.push({
            path: `${prefix}.input`,
            message: "Expected an object",
          });
        }

        if (
          typeof e.output !== "object" ||
          e.output === null ||
          Array.isArray(e.output)
        ) {
          errors.push({
            path: `${prefix}.output`,
            message: "Expected an object",
          });
        }

        if (
          e.actual !== undefined &&
          (typeof e.actual !== "object" || e.actual === null || Array.isArray(e.actual))
        ) {
          errors.push({
            path: `${prefix}.actual`,
            message: "Expected an object",
          });
        }

        if (e.note !== undefined && typeof e.note !== "string") {
          errors.push({
            path: `${prefix}.note`,
            message: "Expected a string",
          });
        }
      }
    }
  }

  if (!Array.isArray(obj.rules)) {
    errors.push({ path: "rules", message: "Expected an array" });
    return { ok: false, errors };
  }

  if (obj.rules.length === 0) {
    errors.push({ path: "rules", message: "Must contain at least one rule" });
    return { ok: false, errors };
  }

  const seenIds = new Set<string>();

  for (let i = 0; i < obj.rules.length; i++) {
    const r = obj.rules[i] as Record<string, unknown>;
    const prefix = `rules[${i}]`;

    if (typeof r !== "object" || r === null || Array.isArray(r)) {
      errors.push({ path: prefix, message: "Expected an object" });
      continue;
    }

    if (typeof r.id !== "string" || r.id.trim() === "") {
      errors.push({ path: `${prefix}.id`, message: "Expected a non-empty string" });
    } else if (!ID_PATTERN.test(r.id)) {
      errors.push({
        path: `${prefix}.id`,
        message: `Must be kebab-case (lowercase letters, numbers, hyphens). Got "${r.id}"`,
      });
    } else if (seenIds.has(r.id)) {
      errors.push({ path: `${prefix}.id`, message: `Duplicate id "${r.id}"` });
    } else {
      seenIds.add(r.id);
    }

    if (typeof r.rule !== "string" || r.rule.trim() === "") {
      errors.push({ path: `${prefix}.rule`, message: "Expected a non-empty string" });
    }

    if (typeof r.context !== "string" || r.context.trim() === "") {
      errors.push({ path: `${prefix}.context`, message: "Expected a non-empty string" });
    }

    if (!VALID_INTENTS.includes(r.intent as Intent)) {
      errors.push({
        path: `${prefix}.intent`,
        message: `Expected one of: ${VALID_INTENTS.join(", ")}. Got ${JSON.stringify(r.intent)}`,
      });
    }

    if (r.prompt !== undefined && typeof r.prompt !== "string") {
      errors.push({ path: `${prefix}.prompt`, message: "Expected a string" });
    }

    if (r.check_mode !== undefined && !CHECK_MODES.includes(r.check_mode as CheckMode)) {
      errors.push({
        path: `${prefix}.check_mode`,
        message: `Expected one of: ${CHECK_MODES.join(", ")}. Got ${JSON.stringify(r.check_mode)}`,
      });
    }

    if (r.examples !== undefined) {
      if (!Array.isArray(r.examples)) {
        errors.push({
          path: `${prefix}.examples`,
          message: "Expected an array",
        });
      } else {
        for (let j = 0; j < r.examples.length; j++) {
          const ex = r.examples[j] as Record<string, unknown>;
          const ep = `${prefix}.examples[${j}]`;

          if (typeof ex !== "object" || ex === null || Array.isArray(ex)) {
            errors.push({ path: ep, message: "Expected an object" });
            continue;
          }

          if (
            typeof ex.input !== "object" ||
            ex.input === null ||
            Array.isArray(ex.input)
          ) {
            errors.push({
              path: `${ep}.input`,
              message: "Expected an object",
            });
          }

          if (
            typeof ex.output !== "object" ||
            ex.output === null ||
            Array.isArray(ex.output)
          ) {
            errors.push({
              path: `${ep}.output`,
              message: "Expected an object",
            });
          }

          if (
            ex.actual !== undefined &&
            (typeof ex.actual !== "object" || ex.actual === null || Array.isArray(ex.actual))
          ) {
            errors.push({
              path: `${ep}.actual`,
              message: "Expected an object",
            });
          }

          if (ex.note !== undefined && typeof ex.note !== "string") {
            errors.push({
              path: `${ep}.note`,
              message: "Expected a string",
            });
          }
        }
      }
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, value: data as unknown as RulespecFile };
}
