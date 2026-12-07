import { describe, expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { check } from "../../.github/scripts/description-check";

function repo(descriptions: Record<string, string | undefined>): string {
  const root = mkdtempSync(join(tmpdir(), "desc-"));
  const listings = Object.entries(descriptions).map(([id, d]) => {
    const path = `listings/${id}/agents/a`;
    mkdirSync(join(root, path), { recursive: true });
    writeFileSync(join(root, path, "agent.json"), JSON.stringify({ spec: d === undefined ? {} : { description: d } }));
    return { id, artifacts: [{ kind: "agent", path }] };
  });
  writeFileSync(join(root, "marketplace.json"), JSON.stringify({ listings }));
  return root;
}

describe("description check", () => {
  test("warns on a missing or thin description and passes (MP-R4)", () => {
    const w = check(repo({ none: undefined, thin: "Too short to say much.", ok: "one two three four five six seven eight nine ten eleven twelve" }));
    expect(w).toHaveLength(2);
    expect(w[0]).toStartWith("::warning file=listings/none/agents/a/agent.json::");
    expect(w[1]).toContain("listing thin");
    const r = Bun.spawnSync(["bun", join(import.meta.dir, "../../.github/scripts/description-check.ts"), repo({ none: undefined })]);
    expect(r.exitCode).toBe(0);
    expect(r.stdout.toString()).toContain("::warning file=");
  });

  test("a description of 12 words or more is quiet (MP-R5)", () => {
    expect(check(repo({ a: "one two three four five six seven eight nine ten eleven twelve" }))).toEqual([]);
    expect(check(repo({ a: "one two three four five six seven eight nine ten eleven" }))).toHaveLength(1);
  });

  test("the Squrell PA listing is quiet (MP-R8)", () => {
    const w = check(join(import.meta.dir, "../.."));
    expect(w.filter((x) => x.includes("squrell-pa"))).toEqual([]);
  });
});
