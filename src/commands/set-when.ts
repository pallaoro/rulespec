import { setWhen } from "../writer.js";
import { TRIGGERS, type Trigger, type When } from "../schema.js";

/** Every value given for a flag that may repeat, e.g. --request-starts-with. */
function allValues(args: string[], flag: string): string[] {
  const values: string[] = [];
  for (let i = 0; i < args.length - 1; i++) {
    if (args[i] === flag) values.push(args[++i]);
  }
  return values;
}

export async function setWhenCmd(
  file: string,
  flags: Record<string, string>,
  args: string[],
): Promise<void> {
  if (flags.clear === "true") {
    await setWhen(file, null);
    console.log("Removed when: the rule set applies on every run (always_on)");
    return;
  }

  if (!flags.trigger || !flags.description) {
    console.error(
      `Usage: rulespec set-when --trigger <${TRIGGERS.join("|")}> --description <text> [--request-starts-with <text>]...\n       rulespec set-when --clear`,
    );
    process.exit(1);
  }

  const when: When = {
    trigger: flags.trigger as Trigger,
    description: flags.description,
  };
  const prefixes = allValues(args, "--request-starts-with");
  if (prefixes.length > 0) when.request_starts_with = prefixes;

  await setWhen(file, when);
  console.log(`Set when: trigger ${when.trigger}`);
}
