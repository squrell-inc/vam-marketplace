// PP (spec/features/pages/1-squrell-pa-pages.md): Squrell PA 1.4.0 makes pinnable Blocks cards.
// Reads the repository files only (no network). Each test names the requirement it proves.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "../..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const json = (p: string) => JSON.parse(read(p));

const PAGES = "listings/squrell-pa/skills/squrell-pages";
const PAGES_URN = "urn:vam:skill:hub.squrell.cloud/squrell/squrell-pages";
const agent = () => json("listings/squrell-pa/agents/pa/agent.json").spec;
const md = () => read(`${PAGES}/SKILLS.md`);
const prose = () => md().replace(/\s+/g, " ");

describe("Squrell PA pages", () => {
  test("the file tools and page_publish are allowed, and nothing deletes or runs (PP-R1)", () => {
    const rules = agent().permissions.tools.rules;
    for (const t of ["builtin:read_file", "builtin:write_file", "builtin:edit_file", "builtin:page_publish"]) {
      expect(rules.filter((r: any) => r.target === t)).toEqual([{ target: t, decision: "allow" }]);
    }
    for (const t of ["builtin:delete_file", "builtin:run"]) {
      expect(rules.find((r: any) => r.target === t)).toBeUndefined();
    }
    expect(agent().permissions.tools.default).toBe("deny");
  });

  test("the pages skill is instructions only and ships with the listing (PP-R2)", () => {
    const m = json(`${PAGES}/manifest.json`);
    expect(m.resourceId).toEqual({ urn: PAGES_URN });
    expect(m.version).toEqual({ major: 1, minor: 0, patch: 0 });
    expect(m.tools).toEqual([]);
    expect(m.requiresConnector).toBeUndefined();
    expect(md()).toContain(`id: "${PAGES_URN}"`);
    expect(md()).toContain('name: "squrell-pages"');
    expect(md()).toContain('version: "1.0.0"');
  });

  test("the instructions send card asks to the pages skill and rule out component code (PP-R3)", () => {
    const si: string = agent().systemInstructions;
    expect(si).toContain("load the squrell-pages skill first and publish a page with page_publish");
    expect(si).toContain("never answer with React or HTML code");
  });

  test("the skill says how to write, publish and repair a Blocks card and offer Pin (PP-R4)", () => {
    const s = prose();
    for (const w of [
      "Never answer with React, JSX, HTML or other component code",
      "snapshot.json",
      'path: "cards/<name>/page.blocks"',
      'kind: "card"',
      "next** step",
      "page_refused",
      "**Pin**",
      "Never invent numbers",
    ]) expect(s).toContain(w);
  });

  test("the skill carries the Blocks guide from VAM (PP-R4)", () => {
    const s = md();
    expect(s).toContain("## Blocks guide (format blocks/1)");
    for (const c of ["Page(", "Stat(", "Table(", "BarChart(", "LineChart(", "PieChart(", "Form(", "Button("]) {
      expect(s).toContain(c);
    }
  });
});
