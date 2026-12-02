import { describe, it, expect } from "vitest";
import { parse } from "yaml";
import { emitRulesMd, emitDirName } from "../src/emitter.js";
import type { RulespecFile } from "../src/schema.js";

const makeFile = (overrides: Partial<RulespecFile> = {}): RulespecFile => ({
  schema: "rulespec/v1",
  domain: "invoice processing",
  rules: [
    {
      id: "duplicate-check",
      rule: "Reject invoices with duplicate invoice numbers",
      context: "Before processing any invoice",
      intent: "enforce",
      prompt:
        "### Duplicate Check\n**You must follow this rule.** Before processing any invoice: Reject invoices with duplicate invoice numbers.",
    },
    {
      id: "approval-threshold",
      rule: "Invoices over $5000 require manager approval",
      context: "After extraction, before posting",
      intent: "enforce",
      prompt:
        "### Approval Threshold\n**You must follow this rule.** After extraction, before posting: Invoices over $5000 require manager approval.",
    },
  ],
  ...overrides,
});

describe("emitDirName", () => {
  it("slugifies domain name", () => {
    expect(emitDirName(makeFile())).toBe("invoice-processing");
  });

  it("handles special characters", () => {
    expect(emitDirName(makeFile({ domain: "E-Commerce Support!" }))).toBe(
      "e-commerce-support",
    );
  });
});

describe("emitRulesMd", () => {
  it("includes YAML frontmatter", () => {
    const md = emitRulesMd(makeFile());
    expect(md).toMatch(/^---\n/);
    expect(md).toContain("name: invoice-processing");
    expect(md).toContain("type: rules");
    expect(md).toContain("schema: rulespec/v1");
    expect(md).toContain("---\n");
  });

  it("includes description with rule names", () => {
    const md = emitRulesMd(makeFile());
    expect(md).toContain("Duplicate Check");
    expect(md).toContain("Approval Threshold");
  });

  it("renders rules with intent tags", () => {
    const md = emitRulesMd(makeFile());
    expect(md).toContain("### Duplicate Check [enforce]");
    expect(md).toContain("### Approval Threshold [enforce]");
  });

  it("includes inform intent tag", () => {
    const md = emitRulesMd(
      makeFile({
        rules: [
          {
            id: "greeting",
            rule: "Be nice",
            context: "Always",
            intent: "inform",
            prompt: "### Greeting\nAlways: Be nice.",
          },
        ],
      }),
    );
    expect(md).toContain("### Greeting [inform]");
  });

  it("renders sources table when present", () => {
    const md = emitRulesMd(
      makeFile({
        sources: [
          {
            id: "invoice",
            type: "document",
            format: "pdf",
            description: "Incoming vendor invoice",
          },
          {
            id: "vendor-lookup",
            type: "api",
            format: "json",
            description: "ERP vendor lookup",
          },
        ],
      }),
    );
    expect(md).toContain("## Sources");
    expect(md).toContain("| invoice | document | pdf | Incoming vendor invoice |");
    expect(md).toContain("| vendor-lookup | api | json | ERP vendor lookup |");
  });

  it("renders source schemas when present", () => {
    const md = emitRulesMd(
      makeFile({
        sources: [
          {
            id: "invoice",
            type: "document",
            format: "pdf",
            description: "Incoming vendor invoice",
            schema: { number: "string", vendor: "string" },
          },
        ],
      }),
    );
    expect(md).toContain("### invoice");
    expect(md).toContain("```yaml");
    expect(md).toContain("number: string");
  });

  it("omits sources section when no sources", () => {
    const md = emitRulesMd(makeFile());
    expect(md).not.toContain("## Sources");
  });

  it("excludes examples by default", () => {
    const md = emitRulesMd(
      makeFile({
        examples: [
          {
            input: { invoice: { number: "INV-1" } },
            output: { action: "approve" },
          },
        ],
      }),
    );
    expect(md).not.toContain("## Expected Behavior");
    expect(md).not.toContain("INV-1");
  });

  it("includes examples when opted in", () => {
    const md = emitRulesMd(
      makeFile({
        examples: [
          {
            note: "Simple approval",
            input: { invoice: { number: "INV-1" } },
            output: { action: "approve" },
          },
        ],
      }),
      { includeExamples: true },
    );
    expect(md).toContain("## Expected Behavior");
    expect(md).toContain("### Example 1: Simple approval");
    expect(md).toContain("**Input:**");
    expect(md).toContain("**Expected output:**");
    expect(md).toContain("INV-1");
  });
});

describe("emitRulesMd frontmatter", () => {
  const frontmatterOf = (md: string) => {
    const m = /^---\n([\s\S]*?)\n---\n/.exec(md);
    if (!m) throw new Error("no frontmatter");
    return { text: m[1], data: parse(m[1]) as Record<string, unknown> };
  };

  it("is valid YAML without when, keeping the rule title description", () => {
    const { data } = frontmatterOf(emitRulesMd(makeFile()));
    expect(data).toEqual({
      name: "invoice-processing",
      description: "Business rules for invoice processing. 2 rules: Duplicate Check, Approval Threshold.",
      type: "rules",
      schema: "rulespec/v1",
    });
  });

  it("writes match as flat keys a line reader can use", () => {
    const md = emitRulesMd(
      makeFile({
        when: {
          trigger: "match",
          description: "Processing an incoming vendor invoice: one mail becomes one record",
          request_starts_with: ["Invoice run:", 'Credit "note" run:'],
        },
      }),
    );
    const { text, data } = frontmatterOf(md);
    expect(data.description).toBe(
      "Business rules for invoice processing. Use when: Processing an incoming vendor invoice: one mail becomes one record",
    );
    expect(data.trigger).toBe("match");
    expect(data.request_starts_with).toEqual(["Invoice run:", 'Credit "note" run:']);
    expect(data["disable-model-invocation"]).toBeUndefined();
    // What a consumer without a YAML parser does.
    expect(text).toMatch(/^type: rules$/m);
    expect(text).toMatch(/^schema: rulespec\/v1$/m);
    expect(text).toMatch(/^trigger: match$/m);
    const line = /^request_starts_with: (.*)$/m.exec(text);
    expect(JSON.parse(line![1])).toEqual(["Invoice run:", 'Credit "note" run:']);
  });

  it("keeps a long description on one line", () => {
    const description = "A situation described at length, ".repeat(10).trim();
    const { text } = frontmatterOf(emitRulesMd(makeFile({ when: { trigger: "model_decision", description } })));
    expect(text.split("\n").filter((l) => l.startsWith("description: "))).toHaveLength(1);
    expect(text).not.toMatch(/^\s/m);
  });

  it("marks manual sets so Claude Code does not load them on its own", () => {
    const { data } = frontmatterOf(
      emitRulesMd(makeFile({ when: { trigger: "manual", description: "Quarterly audit" } })),
    );
    expect(data.trigger).toBe("manual");
    expect(data["disable-model-invocation"]).toBe(true);
    expect(data.request_starts_with).toBeUndefined();
  });

  it("leaves the body unchanged by when", () => {
    const body = (md: string) => md.slice(md.indexOf("\n---\n") + 5);
    expect(body(emitRulesMd(makeFile({ when: { trigger: "always_on", description: "Any invoice" } })))).toBe(
      body(emitRulesMd(makeFile())),
    );
  });
});
