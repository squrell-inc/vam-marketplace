// Warns (never fails) on a listing agent whose description is missing or under 12 words.
// Usage: bun .github/scripts/description-check.ts [repo root]
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const MIN_WORDS = 12;

export function check(root: string): string[] {
  const warnings: string[] = [];
  const index = JSON.parse(readFileSync(join(root, "marketplace.json"), "utf8"));
  for (const l of index.listings ?? []) {
    for (const a of l.artifacts ?? []) {
      if (a.kind !== "agent") continue;
      const file = `${a.path}/agent.json`;
      if (!existsSync(join(root, file))) continue;
      const d = JSON.parse(readFileSync(join(root, file), "utf8")).spec?.description;
      const words = typeof d === "string" ? d.trim().split(/\s+/).filter(Boolean).length : 0;
      if (words < MIN_WORDS) {
        const what = words === 0 ? "has no description" : `has a description of ${words} words`;
        warnings.push(`::warning file=${file}::listing ${l.id}, agent ${file} ${what}; write at least ${MIN_WORDS} words that say plainly what the agent does`);
      }
    }
  }
  return warnings;
}

if (import.meta.main) {
  for (const w of check(process.argv[2] ?? ".")) console.log(w);
  process.exit(0);
}
