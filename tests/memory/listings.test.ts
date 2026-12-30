// ME2 (spec/features/memory/2-all-listings-may-remember.md): all eight listings may search and save memory.
// Reads the repository files only (no network, no model), so these tests prove what an agent may do
// and is told, not what a model does with it. Each test names the requirement it proves.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "../..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const json = (p: string) => JSON.parse(read(p));

// Each listing's agent, and the version that was on `main` before this phase (a3a172d).
const EIGHT: [listing: string, agent: string, before: string][] = [
  ["microsoft-365", "executive-assistant", "microsoft-365-v1.0.3"],
  ["notion", "notion-assistant", "notion-v1.0.1"],
  ["wetrack", "wetrack-assistant", "wetrack-v1.0.1"],
  ["welead", "welead-assistant", "welead-v1.1.1"],
  ["cornerstone", "cornerstone-assistant", "cornerstone-v1.0.3"],
  ["box", "box-assistant", "box-v1.0.1"],
  ["monday", "monday-assistant", "monday-v1.0.2"],
  ["squrell-pa", "pa", "squrell-pa-v1.7.0"],
];
// Listings added after that phase. Their agents get the same two rules and the same text, so that the
// README stays true (ME-R203). They had no earlier version, so ME-R206 doesn't apply to them.
const LATER: [listing: string, agent: string, before: string | null][] = [
  ["cloudflare", "cloudflare-assistant", null],
];
const ALL = [...EIGHT, ...LATER];
const TEXT =
  "Saving to your own memory is allowed and needs no question first: if you have the remember tool, keep a preference or a correction that the member states. VAM shows a card when one is needed.";

const agent = (listing: string, name: string) => json(`listings/${listing}/agents/${name}/agent.json`).spec;
const listings = () => json("marketplace.json").listings;

/** "x-v1.2.3" as [1, 2, 3]. */
const version = (ref: string) => ref.match(/-v(\d+)\.(\d+)\.(\d+)$/)!.slice(1).map(Number);

describe("memory in all eight listings", () => {
  test("the eight and the later ones are all the agents of the marketplace", () => {
    const paths = listings().flatMap((l: any) => l.artifacts.filter((a: any) => a.kind === "agent").map((a: any) => a.path));
    expect(paths.sort()).toEqual(ALL.map(([l, a]) => `listings/${l}/agents/${a}`).sort());
  });

  for (const [listing, name, before] of ALL) {
    describe(listing, () => {
      test("all eight agents may search and save (ME-R200)", () => {
        const rules = agent(listing, name).permissions.tools.rules;
        for (const target of ["builtin:memory", "builtin:remember"]) {
          expect(rules.filter((r: any) => r.target === target)).toEqual([{ target, decision: "allow" }]);
        }
      });

      test("the default stays deny (ME-R201)", () => {
        expect(agent(listing, name).permissions.tools.default).toBe("deny");
      });

      test("saving needs no question first (ME-R202)", () => {
        const text: string = agent(listing, name).systemInstructions;
        expect(text.split(TEXT)).toHaveLength(2);
        // Squrell PA ends its work with task_complete, so that sentence stays the last one.
        expect(text).toEndWith(listing === "squrell-pa" ? ` ${TEXT} Finish with task_complete.` : ` ${TEXT}`);
      });

      if (before === null) return;
      test("every listing has a new version (ME-R206)", () => {
        const ref: string = listings().find((l: any) => l.id === listing).ref;
        expect(ref).toStartWith(`${listing}-v`);
        const [now, old] = [version(ref), version(before)];
        const at = now.findIndex((n, i) => n !== old[i]);
        expect(at, `${ref} is ${before}`).toBeGreaterThanOrEqual(0);
        expect(now[at]).toBeGreaterThan(old[at]);
      });
    });
  }

  test("the text is the one the owner approved (ME-R202)", () => {
    expect(read("spec/features/memory/2-all-listings-may-remember.md")).toContain(`> ${TEXT}\n`);
  });

  test("the README says what memory needs (ME-R203)", () => {
    const part = read("README.md").match(/\n## Memory\n([\s\S]*?)\n## /)?.[1].replace(/\s+/g, " ") ?? "";
    for (const w of [
      "All listed agents may search and save memory",
      "only on a node with the memory service",
      "`vam node init --broker memory`",
      "Without it the agents work as before",
    ]) {
      expect(part).toContain(w);
    }
  });
});
