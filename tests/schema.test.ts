import { describe, it, expect } from "vitest";
import { validate } from "../src/schema.js";

const validBase = {
  schema: "rulespec/v1",
  domain: "test",
  rules: [
    {
      id: "test-rule",
      rule: "Do the thing",
      context: "When needed",
      intent: "inform",
    },
  ],
};

describe("validate sources", () => {
  it("accepts valid sources", () => {
    const result = validate({
      ...validBase,
      sources: [
        {
          id: "invoice",
          type: "document",
          format: "pdf",
          description: "An invoice",
        },
      ],
    });
    expect(result.ok).toBe(true);
  });

  it("accepts sources with schema", () => {
    const result = validate({
      ...validBase,
      sources: [
        {
          id: "invoice",
          type: "document",
          description: "An invoice",
          schema: { number: "string" },
        },
      ],
    });
    expect(result.ok).toBe(true);
  });

  it("rejects invalid source type", () => {
    const result = validate({
      ...validBase,
      sources: [
        { id: "invoice", type: "invalid", description: "An invoice" },
      ],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0].path).toBe("sources[0].type");
    }
  });

  it("rejects duplicate source ids", () => {
    const result = validate({
      ...validBase,
      sources: [
        { id: "invoice", type: "document", description: "First" },
        { id: "invoice", type: "api", description: "Second" },
      ],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0].message).toContain("Duplicate");
    }
  });

  it("rejects empty source description", () => {
    const result = validate({
      ...validBase,
      sources: [{ id: "invoice", type: "document", description: "" }],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0].path).toBe("sources[0].description");
    }
  });

  it("allows file without sources", () => {
    const result = validate(validBase);
    expect(result.ok).toBe(true);
  });
});

describe("validate global examples", () => {
  it("accepts valid examples", () => {
    const result = validate({
      ...validBase,
      examples: [
        {
          input: { invoice: { number: "INV-1" } },
          output: { action: "approve" },
        },
      ],
    });
    expect(result.ok).toBe(true);
  });

  it("accepts examples with note", () => {
    const result = validate({
      ...validBase,
      examples: [
        {
          note: "Simple case",
          input: { x: 1 },
          output: { y: 2 },
        },
      ],
    });
    expect(result.ok).toBe(true);
  });

  it("rejects example with missing input", () => {
    const result = validate({
      ...validBase,
      examples: [{ output: { y: 2 } }],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0].path).toBe("examples[0].input");
    }
  });

  it("rejects example with missing output", () => {
    const result = validate({
      ...validBase,
      examples: [{ input: { x: 1 } }],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0].path).toBe("examples[0].output");
    }
  });

  it("allows file without examples", () => {
    const result = validate(validBase);
    expect(result.ok).toBe(true);
  });
});

describe("validate per-rule examples", () => {
  it("accepts rules with examples", () => {
    const result = validate({
      ...validBase,
      rules: [
        {
          ...validBase.rules[0],
          examples: [
            { input: { amount: 100 }, output: { approved: true } },
          ],
        },
      ],
    });
    expect(result.ok).toBe(true);
  });

  it("rejects per-rule example with non-object input", () => {
    const result = validate({
      ...validBase,
      rules: [
        {
          ...validBase.rules[0],
          examples: [{ input: "bad", output: { y: 1 } }],
        },
      ],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0].path).toBe("rules[0].examples[0].input");
    }
  });
});

describe("validate when", () => {
  const errorsOf = (when: unknown, domain = "test") => {
    const result = validate({ ...validBase, domain, when });
    return result.ok ? [] : result.errors;
  };

  it("accepts a file without when", () => {
    expect(validate(validBase).ok).toBe(true);
  });

  it("accepts each trigger", () => {
    expect(errorsOf({ trigger: "always_on", description: "Any support chat" })).toEqual([]);
    expect(errorsOf({ trigger: "model_decision", description: "Refund questions" })).toEqual([]);
    expect(errorsOf({ trigger: "manual", description: "Quarterly audit" })).toEqual([]);
    expect(
      errorsOf({
        trigger: "match",
        description: "Processing an incoming vendor invoice",
        request_starts_with: ["Invoice run:", "Credit note run:"],
      }),
    ).toEqual([]);
  });

  it("rejects an unknown trigger", () => {
    expect(errorsOf({ trigger: "glob", description: "x" })[0].path).toBe("when.trigger");
  });

  it("requires a one-line description", () => {
    expect(errorsOf({ trigger: "always_on" })[0].path).toBe("when.description");
    expect(errorsOf({ trigger: "always_on", description: "two\nlines" })[0].message).toMatch(/single line/);
  });

  it("rejects a description that makes the SKILL.md description over 1024 characters", () => {
    const errors = errorsOf({ trigger: "always_on", description: "x".repeat(900) }, "d".repeat(200));
    expect(errors[0].path).toBe("when.description");
    expect(errors[0].message).toMatch(/over the 1024/);
  });

  it("requires request_starts_with for match", () => {
    expect(errorsOf({ trigger: "match", description: "x" })[0].path).toBe("when.request_starts_with");
    expect(errorsOf({ trigger: "match", description: "x", request_starts_with: [] })[0].path).toBe(
      "when.request_starts_with",
    );
    expect(errorsOf({ trigger: "match", description: "x", request_starts_with: [""] })[0].path).toBe(
      "when.request_starts_with[0]",
    );
    expect(
      errorsOf({ trigger: "match", description: "x", request_starts_with: [" Invoice run:"] })[0].message,
    ).toMatch(/whitespace/);
  });

  it("refuses request_starts_with on other triggers", () => {
    const errors = errorsOf({ trigger: "always_on", description: "x", request_starts_with: ["Invoice run:"] });
    expect(errors[0].message).toBe("Only applies to trigger: match");
  });

  it("rejects unknown keys inside when", () => {
    const errors = errorsOf({ trigger: "always_on", description: "x", globs: "**/*.ts" });
    expect(errors[0].path).toBe("when.globs");
  });
});

describe("validate check_mode", () => {
  it("accepts omitted check_mode and every supported check_mode value", () => {
    expect(validate(validBase).ok).toBe(true);
    for (const check_mode of ["process", "pdf_content", "off"]) {
      const result = validate({
        ...validBase,
        rules: [{ ...validBase.rules[0], check_mode }],
      });
      expect(result.ok, check_mode).toBe(true);
    }
  });

  it("rejects invalid check_mode values", () => {
    const result = validate({
      ...validBase,
      rules: [{ ...validBase.rules[0], check_mode: "llm_judge" }],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0].path).toBe("rules[0].check_mode");
    }
  });
});

describe("validate example actual and rule-level note", () => {
  it("rejects non-object actual on top-level examples", () => {
    for (const bad of [null, ["a"], "oops"]) {
      const result = validate({
        ...validBase,
        examples: [{ input: { a: 1 }, actual: bad, output: { b: 2 } }],
      });
      expect(result.ok, JSON.stringify(bad)).toBe(false);
      if (!result.ok) {
        expect(result.errors[0].path).toBe("examples[0].actual");
      }
    }
  });

  it("accepts valid rule-level example actual/note and rejects invalid types", () => {
    const ok = validate({
      ...validBase,
      rules: [
        {
          ...validBase.rules[0],
          examples: [{ input: { a: 1 }, actual: { x: 0 }, output: { b: 2 }, note: "Keep x=2" }],
        },
      ],
    });
    expect(ok.ok).toBe(true);

    for (const bad of [null, ["a"], 42]) {
      const badActual = validate({
        ...validBase,
        rules: [
          {
            ...validBase.rules[0],
            examples: [{ input: { a: 1 }, actual: bad, output: { b: 2 } }],
          },
        ],
      });
      expect(badActual.ok, JSON.stringify(bad)).toBe(false);
      if (!badActual.ok) {
        expect(badActual.errors[0].path).toBe("rules[0].examples[0].actual");
      }
    }

    const badNote = validate({
      ...validBase,
      rules: [
        {
          ...validBase.rules[0],
          examples: [{ input: { a: 1 }, output: { b: 2 }, note: 123 }],
        },
      ],
    });
    expect(badNote.ok).toBe(false);
    if (!badNote.ok) {
      expect(badNote.errors[0].path).toBe("rules[0].examples[0].note");
    }
  });
});
