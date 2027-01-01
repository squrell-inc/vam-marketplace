// PP (spec/features/pages/1-squrell-pa-pages.md): Squrell PA makes pages. From 1.9.0 (VAM FA-R405) it follows VAM's own vam-pages guide.
// Reads the repository files only (no network). Each test names the requirement it proves.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "../..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const json = (p: string) => JSON.parse(read(p));

const agent = () => json("listings/squrell-pa/agents/pa/agent.json").spec;

describe("Squrell PA pages", () => {
  test("the file tools and page_publish are allowed, run asks, and nothing deletes (PP-R1, PP-R9)", () => {
    const rules = agent().permissions.tools.rules;
    for (const t of ["builtin:read_file", "builtin:write_file", "builtin:edit_file", "builtin:page_publish"]) {
      expect(rules.filter((r: any) => r.target === t)).toEqual([{ target: t, decision: "allow" }]);
    }
    expect(rules.find((r: any) => r.target === "builtin:delete_file")).toBeUndefined();
    expect(rules.filter((r: any) => r.target === "builtin:run")).toEqual([{ target: "builtin:run", decision: "ask" }]);
    expect(agent().permissions.tools.default).toBe("deny");
  });

  test("the listing has no pages skill of its own (PP-R13)", () => {
    expect(existsSync(join(root, "listings/squrell-pa/skills/squrell-pages"))).toBe(false);
    expect(read("marketplace.json")).not.toContain("squrell-pages");
    expect(JSON.stringify(agent())).not.toContain("squrell-pages");
  });

  test("the instructions send page asks to VAM's guide and rule out component code (PP-R3, PP-R7)", () => {
    const si: string = agent().systemInstructions;
    for (const w of [
      "dashboard item to pin",
      "a document, report, write-up, note, artifact or deck, load the vam-pages skill first, build it yourself and publish it with page_publish",
      "never answer with React or HTML code",
    ]) expect(si).toContain(w);
  });

  test("an app ask is built by the PA, not handed off, unless the member names the agent (PP-R10)", () => {
    const si: string = agent().systemInstructions;
    expect(si).toContain("an app, tool, tracker, form");
    expect(si).toContain("Pages and apps are your own job: hand one to another agent only when the member names that agent or another system.");
    expect(si).toContain("For a job outside your own skills, find the agent with memory (kind agents), then hand it off with delegate_run.");
  });

  test("the instructions keep what only the old skill said, on dashboards and apps (PP-R10, PP-R13)", () => {
    const si: string = agent().systemInstructions;
    for (const w of ["A card only shows data", "make an app, and never fake one with a document", "press Pin", "on their dashboard"]) {
      expect(si).toContain(w);
    }
  });
});
