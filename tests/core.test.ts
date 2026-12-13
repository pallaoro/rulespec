import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CHECK_MODES,
  emitRulesBody,
  emitRulesMd,
  parseRulespecYaml,
  serializeRulespecYaml,
} from "../src/core.js";

describe("rulespec/core", () => {
  it("parses, serializes, and emits body without touching the filesystem", () => {
    const yaml = [
      "schema: rulespec/v1",
      "domain: Order Intake",
      "when:",
      "  trigger: match",
      "  description: New order emails",
      "  request_starts_with:",
      "    - 'Order run:'",
      "rules:",
      "  - id: read-pdf-first",
      "    context: When processing an order",
      "    rule: Verify every line item against the attached PDF",
      "    intent: enforce",
      "    check_mode: pdf_content",
      "  - id: memo-dutch",
      "    context: When writing the memo",
      "    rule: Write in Dutch",
      "    intent: inform",
    ].join("\n");

    const parsed = parseRulespecYaml(yaml);
    expect(parsed.domain).toBe("Order Intake");
    expect(parsed.rules[0].check_mode).toBe("pdf_content");
    expect(CHECK_MODES).toEqual(["process", "pdf_content", "off"]);

    const body = emitRulesBody(parsed);
    expect(body).toContain("## Rules");
    expect(body).toContain("### Read Pdf First [enforce]");
    expect(body).toContain("**You must follow this rule.** When processing an order: Verify every line item against the attached PDF.");
    expect(body).not.toContain("schema: rulespec/v1");

    const full = emitRulesMd(parsed);
    expect(full.endsWith(body)).toBe(true);

    const roundTrip = parseRulespecYaml(serializeRulespecYaml(parsed));
    expect(roundTrip.rules).toHaveLength(2);
    expect(roundTrip.rules[0].check_mode).toBe("pdf_content");
  });

  it("keeps core and its transitive modules free of node:* imports", () => {
    for (const file of ["core.ts", "schema.ts", "compiler.ts", "emitter.ts"]) {
      const src = readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
      expect(src, file).not.toMatch(/from ["']node:/);
    }
  });
});
