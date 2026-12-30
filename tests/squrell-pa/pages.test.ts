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
  test("the file tools and page_publish are allowed, run asks, and nothing deletes (PP-R1, PP-R9)", () => {
    const rules = agent().permissions.tools.rules;
    for (const t of ["builtin:read_file", "builtin:write_file", "builtin:edit_file", "builtin:page_publish"]) {
      expect(rules.filter((r: any) => r.target === t)).toEqual([{ target: t, decision: "allow" }]);
    }
    expect(rules.find((r: any) => r.target === "builtin:delete_file")).toBeUndefined();
    expect(rules.filter((r: any) => r.target === "builtin:run")).toEqual([{ target: "builtin:run", decision: "ask" }]);
    expect(agent().permissions.tools.default).toBe("deny");
  });

  test("the pages skill is instructions only and ships with the listing (PP-R2, PP-R12)", () => {
    const m = json(`${PAGES}/manifest.json`);
    expect(m.resourceId).toEqual({ urn: PAGES_URN });
    expect(m.version).toEqual({ major: 1, minor: 4, patch: 0 });
    expect(m.tools).toEqual([]);
    expect(m.requiresConnector).toBeUndefined();
    expect(md()).toContain(`id: "${PAGES_URN}"`);
    expect(md()).toContain('name: "squrell-pages"');
    expect(md()).toContain('version: "1.3.0"');
  });

  test("the instructions send card asks to the pages skill and rule out component code (PP-R3)", () => {
    const si: string = agent().systemInstructions;
    expect(si).toContain("load the squrell-pages skill first, build it yourself and publish it with page_publish");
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

  // Word for word as in VAM (crates/vam-orchestrator/skills/vam-pages/SKILLS.head.md).
  test("the skill has the Sizes section and its steps use it (AH-R320)", () => {
    const sizes = `## Sizes

Every card and app has a \`size\` on the person's dashboard: columns by rows.

| \`size\` | Fits |
|---|---|
| \`1x1\` | One number |
| \`2x1\` | A chart, or 3 to 4 lines |
| \`2x2\` | A longer list, a short form, or a table of up to 3 columns |
| \`4x2\` | A table of up to 8 columns, or a small app |
| \`4x3\` | A bigger app. It about fills a laptop screen |

- Pick the size from what the person looks at, not from how much data there is.
- Put the main number and the main button first. A small widget shows only the top.
- Use \`1x1\` for one number only. Never put a table, list, chart or form in it.
- If an app is too big for a dashboard, say so and suggest opening it from the sidebar.
- Never use a size outside this list.

A \`1x1\` can be 155 px wide, and on a phone every other size is about 300 px wide. If \`warnings\` in
the answer says that the page does not fit, change the size or the page and publish once more. An
update without \`size\` keeps the old one, and the person's own choice always stays.

`;
    expect(md()).toContain(`${sizes}## Making a card\n`);
    const s = prose();
    for (const w of [
      "a short `title`, its `size` (see Sizes) and a `refresh` note",
      "publish the same path without `size`.",
      '`kind: "app"`, `title` and `size`.',
    ]) expect(s).toContain(w);
    expect(s).not.toContain("`s`, `m` or `l`");
  });

  test("the skill carries the Blocks guide from VAM (PP-R4)", () => {
    const s = md();
    expect(s).toContain("## Blocks guide (format blocks/1)");
    for (const c of ["Page(", "Stat(", "Table(", "BarChart(", "LineChart(", "PieChart(", "Form(", "Button("]) {
      expect(s).toContain(c);
    }
  });

  test("a document, report or artifact ask is published as a page, not left as a .md file (PP-R7)", () => {
    expect(agent().systemInstructions).toContain("a document, report, write-up, artifact or deck, load the squrell-pages skill first");
    const s = prose();
    for (const w of [
      'publish it with `kind: "document"`, even if they say "file" or "md"',
      "Do not stop at a `.md` file.",
      "never only a Markdown or text file",
      "do not paste its text again or link the file",
    ]) expect(s).toContain(w);
  });

  test("an app ask is built by the PA, not handed off, unless the member names the agent (PP-R10)", () => {
    const si: string = agent().systemInstructions;
    expect(si).toContain("an app, tool, tracker or form");
    expect(si).toContain("Pages and apps are your own job: hand one to another agent only when the member names that agent or another system.");
    expect(si).toContain("For a job outside your own skills, find the agent with memory (kind agents), then hand it off with delegate_run.");
    expect(prose()).toContain("You build all of these yourself. Do not hand a page or an app to another agent unless the member names that agent or another system");
  });

  test("input goes to an app, never a card or a fake document (PP-R10)", () => {
    const s = prose();
    expect(s).toContain("A card only shows data.");
    expect(s).toContain("make an **app**");
    expect(s).toContain("Never fake an app with a document");
  });

  test("the skill gives the app folder, handler contract, test with try_app and publish steps (PP-R11)", () => {
    const s = prose();
    for (const w of [
      "`page.json`", "`handler.py`", "**no internet**",
      '{"ok": true, "result": {"message": "Added"}, "state": {...}}',
      "the snapshot must be inside the data folder",
      "Test on a copy with `try_app`", "press every button",
      'path: "apps/<name>/page.json"', 'kind: "app"', "manifest_invalid",
    ]) expect(s).toContain(w);
  });

  test("the skill deletes no data and tests no app with run (UA-R58)", () => {
    expect(md()).not.toContain("rm -");
    expect(md()).not.toContain("remove the test data");
    expect(prose()).not.toContain("with `run`");
    const rules: any[] = agent().permissions.tools.rules;
    expect(rules.filter((r) => r.target === "builtin:try_app")).toEqual([
      { target: "builtin:try_app", decision: "allow" },
    ]);
  });

  test("the to-do example manifest follows the page.json rules (PP-R11)", () => {
    const m = md().match(/`apps\/todo\/page\.json`\n```json\n([\s\S]*?)```/);
    expect(m).not.toBeNull();
    const pj = JSON.parse(m![1]);
    expect(pj.v).toBe(1);
    expect(pj.format).toBe("blocks/1");
    expect(pj.page).toBe("page.blocks");
    expect(pj.handler.command).toEqual(["python3", "handler.py"]);
    expect(Object.keys(pj.actions).sort()).toEqual(["add", "done"]);
    for (const name of Object.keys(pj.actions)) expect(name).toMatch(/^[a-z][a-z0-9_]{0,39}$/);
    expect(pj.snapshot.startsWith(`${pj.dataFolder}/`)).toBe(true);
    const blocks = md().match(/`apps\/todo\/page\.blocks`\n```\n([\s\S]*?)```/)![1];
    for (const used of blocks.matchAll(/(?:Form|Button)\([^)]*?"([a-z_]+)"/g)) {
      expect(Object.keys(pj.actions)).toContain(used[1]);
    }
  });

  test("the skill presses a button with use_app only where the tool is there (UA-R40)", () => {
    const said = prose().match(/[^.]*`use_app`[^.]*\./g) ?? [];
    expect(said).toHaveLength(1);
    expect(said[0].trim()).toStartWith("If you have `use_app`");
    expect(said[0]).toContain("read the app first");
    expect(said[0]).toContain("never change the app's data by running its handler or editing its files");
  });

  test("every example button says what it does and if an agent asks first (UA-R17)", () => {
    const m = md().match(/`apps\/todo\/page\.json`\n```json\n([\s\S]*?)```/);
    for (const a of Object.values<any>(JSON.parse(m![1]).actions)) {
      expect(a.description.length).toBeGreaterThan(0);
      expect(a.askFirst).toBe(false);
    }
    const s = prose();
    expect(s).toContain("Every entry in `actions` needs a one-sentence `description` and `askFirst`");
    expect(s).toContain("Set `true` when the press deletes, sends, pays, approves, can't be undone or reaches other people");
    expect(s).toContain('when the page asks "Are you sure?"');
    // The notes name a table and a column that the example's handler makes.
    const { tables } = JSON.parse(m![1]).database;
    expect(tables.todos.note.length).toBeGreaterThan(0);
    expect(Object.keys(tables.todos.columns)).toEqual(["done"]);
    expect(md()).toContain("create table if not exists todos (id integer primary key, title text not null, done integer");
    expect(s).toContain("`database` tells agents what the tables hold");
    // Older nodes refuse a list of rows, so it is not taught until they are updated.
    expect(md()).not.toContain('"list"');
    expect(s).not.toContain("`list`");
  });
});
