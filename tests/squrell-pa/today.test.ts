// T0 (spec/features/today/0-trial.md): the Today app, the squrell-today skill and the cost script.
// No network and no model. Each test names the requirement it proves. "App test" runs the app's
// handler.py on a copy; "text test" reads the skill, whose fixed phrases are listed in
// spec/features/today/tracker.md.
import { afterEach, beforeEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { costPerDay, render } from "../../scripts/today-cost";
import { App, APP_DIR, manifest, numbers, ROOT, SKILL_DIR, ticket } from "./today-app";

// Each press starts Python, as VAM does, so a test of many presses is slow on a busy machine.
setDefaultTimeout(30_000);

const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const json = (p: string) => JSON.parse(read(p));
const agent = () => json("listings/squrell-pa/agents/pa/agent.json").spec;
const listing = () => json("marketplace.json").listings.find((l: any) => l.id === "squrell-pa");
const md = () => readFileSync(join(SKILL_DIR, "SKILLS.md"), "utf8");

const TODAY_URN = "urn:vam:skill:hub.squrell.cloud/squrell/squrell-today";
const ROUTINES_URN = "urn:vam:skill:hub.squrell.cloud/squrell/squrell-routines";
const BUTTONS = ["add", "begin", "clear", "done", "later", "new_day", "not_task", "sort", "undo", "wait"];

/** The text under one `## ` heading, with runs of spaces read as one space. */
function part(heading: string): string {
  const text = md();
  const start = text.indexOf(`\n## ${heading}\n`);
  if (start < 0) throw new Error(`SKILLS.md has no "## ${heading}"`);
  const rest = text.slice(start + heading.length + 5);
  const end = rest.search(/\n## /);
  return (end < 0 ? rest : rest.slice(0, end)).replace(/\s+/g, " ");
}

/** The skill's own queries, by the name in the comment on their first line. */
function queries(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of md().matchAll(/```sql\n-- (\w+)\n([\s\S]*?)\n```/g)) out[m[1]] = m[2];
  return out;
}

const fixed = () => JSON.parse(md().match(/```json\n([\s\S]*?)\n```/)![1]);

const inOrder = (text: string, words: string[]) => {
  let at = -1;
  return words.every((w) => (at = text.indexOf(w, at + 1)) >= 0);
};

const all = (text: string, words: string[]) => {
  for (const w of words) expect(text).toContain(w);
};

describe("the Today app", () => {
  let app: App;
  beforeEach(() => {
    app = new App();
  });
  afterEach(() => app.close());

  test("the app is complete and its manifest follows the rules (TD-R1)", () => {
    expect(readdirSync(APP_DIR).sort()).toEqual(["data", "handler.py", "page.blocks", "page.json"]);
    expect(readdirSync(join(APP_DIR, "data"))).toEqual(["snapshot.json"]);
    const m = manifest();
    expect(m).toMatchObject({
      v: 1,
      format: "blocks/1",
      page: "page.blocks",
      snapshot: "data/snapshot.json",
      dataFolder: "data",
    });
    expect(m.handler.command).toEqual(["python3", "handler.py"]);
    expect(Object.keys(m.actions).sort()).toEqual(BUTTONS);
    // The page opens with the snapshot before the first press: it has every field the app returns.
    const first = JSON.parse(readFileSync(join(APP_DIR, "data/snapshot.json"), "utf8"));
    const state = app.agent("new_day").state;
    expect(Object.keys(first).sort()).toEqual(Object.keys(state).sort());
    expect(Object.keys(first.trial).sort()).toEqual(Object.keys(state.trial).sort());
    expect(Object.keys(m.schema.properties).sort()).toEqual(Object.keys(state).sort());
  });

  test("every button is described and marked (TD-R2)", () => {
    const m = manifest();
    for (const [name, a] of Object.entries<any>(m.actions)) {
      expect(a.askFirst, name).toBe(false);
      expect(a.description.length, name).toBeGreaterThan(10);
      expect(a.description.length, name).toBeLessThanOrEqual(200);
    }
    for (const t of ["items", "events"]) expect(m.database.tables[t].note).toBeTruthy();
    const page = readFileSync(join(APP_DIR, "page.blocks"), "utf8");
    expect(page).not.toContain("confirm");
    expect(page).not.toMatch(/tone:\s*"danger"/);
    // Every value of `add` is optional, since a form can't send a list.
    for (const v of Object.values<any>(m.actions.add.input)) expect(v.required ?? false).toBe(false);
  });

  test("only the right presser gets through (TD-R3)", () => {
    app.agent("add", { source: "wetrack", rows: [ticket(1)] });
    const cases: [string, "agent" | "person", Record<string, unknown>, RegExp][] = [
      ["new_day", "person", {}, /assistant/],
      ["clear", "person", { rows: [{ item: 1, reason: "x" }] }, /assistant/],
      ["sort", "person", { rows: [{ item: 1, position: 1 }] }, /assistant/],
      ["begin", "person", { item: 1, how: "suggested" }, /assistant/],
      ["wait", "person", { item: 1, on: "Ana" }, /assistant/],
      ["done", "agent", { item: 1 }, /person/],
      ["later", "agent", { item: 1 }, /person/],
      ["not_task", "agent", { item: 1 }, /person/],
      ["undo", "agent", { item: 1 }, /person/],
      // Both may add, each in their own form.
      ["add", "person", { source: "wetrack", rows: [ticket(2)] }, /assistant/],
      ["add", "agent", { title: "Mine" }, /source/],
    ];
    const before = app.dump();
    for (const [button, by, input, says] of cases) {
      const a = app.press(by, button, input);
      expect(a.ok, `${button} by ${by}`).toBe(false);
      expect(a.error!.message, button).toMatch(says);
    }
    // Without a presser nobody gets through.
    for (const button of BUTTONS) expect(app.press(null, button, { item: 1 }).ok, button).toBe(false);
    expect(app.dump()).toBe(before);
  });

  test("the same work is never on the list twice (TD-R4)", () => {
    app.agent("new_day");
    app.agent("add", { source: "wetrack", rows: [ticket(1, { due: "2026-12-29" }), ticket(2)] });
    // Open: the same item gets the new text.
    let a = app.agent("add", { source: "wetrack", rows: [ticket(1, { title: "Renamed", due: "2026-12-30" })] });
    expect(a.result.updated).toBe(1);
    expect(a.state.next_up.map((r: any) => r.title).sort()).toEqual(["Renamed", "Ticket 2"]);
    // The same id from another source is other work.
    app.agent("add", { source: "mail", rows: [ticket(1)] });
    expect(app.query("SELECT count(*) FROM items")).toEqual([[3]]);
    // Not a task: closed for good, also with a new due day, and nothing changes.
    app.person("not_task", { item: 2 });
    const before = app.query("SELECT * FROM items WHERE item = 2");
    a = app.agent("add", { source: "wetrack", rows: [ticket(2, { title: "Again", due: "2027-01-04" })] });
    expect(a.result.kept_closed).toBe(1);
    expect(app.query("SELECT * FROM items WHERE item = 2")).toEqual(before);
    // Done: stays done with the same day, comes back with another one.
    app.person("done", { item: 1 });
    app.agent("add", { source: "wetrack", rows: [ticket(1, { due: "2026-12-30" })] });
    expect(app.query("SELECT state FROM items WHERE item = 1")).toEqual([["done"]]);
    app.agent("add", { source: "wetrack", rows: [ticket(1, { due: "2027-01-05" })] });
    expect(app.query("SELECT state, due FROM items WHERE item = 1")).toEqual([["todo", "2027-01-05"]]);
    expect(app.query("SELECT count(*) FROM items")).toEqual([[3]]);
  });

  test("a finished mail comes back when a later day lists it again (TD-R4)", () => {
    const both = () => {
      app.agent("add", { source: "wetrack", rows: [ticket(1)] });
      return app.agent("add", { source: "mail", rows: [ticket(2), ticket(3)] });
    };
    app.at("2026-12-28");
    both();
    app.person("done", { item: 1 });
    app.person("not_task", { item: 3 });
    app.person("done", { item: 2 });
    // The same day it stays done: the report may have been written before the tap.
    expect(numbers(both().state.next_up)).toEqual([]);
    app.at("2026-12-29");
    // Only the mail returns. The ticket may simply be open still, and "Not a task" is for good.
    const back = both();
    expect(numbers(back.state.next_up)).toEqual([2]);
    expect(back.result).toMatchObject({ added: 1, kept_closed: 1 });
    expect(app.query("SELECT count(*) FROM events WHERE item = 2 AND what = 'reopened'")).toEqual([[1]]);
  });

  test("ten open items for each source (TD-R5)", () => {
    const rows = (from: number, n: number) => Array.from({ length: n }, (_, i) => ticket(from + i));
    app.agent("add", { source: "wetrack", rows: rows(1, 8) });
    // An update does not count as a new item.
    const a = app.agent("add", { source: "wetrack", rows: [ticket(20), ticket(1), ticket(21), ticket(22), ticket(23)] });
    expect(a.result.left_out).toEqual(["WT-22", "WT-23"]);
    expect(a.result.message).toContain("2");
    expect(app.query("SELECT source_id FROM items WHERE source = 'wetrack' ORDER BY item").flat().slice(-2)).toEqual([
      "WT-20",
      "WT-21",
    ]);
    // Mail has its own ten.
    expect(app.agent("add", { source: "mail", rows: rows(1, 10) }).result.left_out).toEqual([]);
    for (let i = 0; i < 20; i++) app.person("add", { title: `Mine ${i}` });
    const full = app.press("person", "add", { title: "One more" });
    expect(full.ok).toBe(false);
    expect(full.error!.message).toContain("20");
    expect(full.error!.message).toContain("One more");
  });

  test("all rows or none (TD-R6)", () => {
    app.agent("add", { source: "wetrack", rows: [ticket(1)] });
    const before = app.dump();
    const bad: [string, Record<string, unknown>, RegExp][] = [
      ["add", { source: "wetrack", rows: [ticket(2), ticket(3, { title: " " })] }, /row 2.*title/],
      ["add", { source: "wetrack", rows: [ticket(2), ticket(3, { source_id: undefined })] }, /row 2.*source_id/],
      ["add", { source: "wetrack", rows: [ticket(2, { source_id: "a b" })] }, /row 1.*source_id/],
      ["add", { source: "wetrack", rows: [ticket(2, { source_id: "x".repeat(201) })] }, /row 1.*source_id/],
      ["add", { source: "wetrack", rows: [ticket(2), ticket(3, { link: "http://x.example" })] }, /row 2.*link/],
      ["add", { source: "wetrack", rows: [ticket(2, { link: "https://x.example/" + "a".repeat(300) })] }, /row 1.*link/],
      ["add", { source: "wetrack", rows: [ticket(2, { title: "t".repeat(101) })] }, /row 1.*title/],
      ["add", { source: "wetrack", rows: [ticket(2, { why: "t".repeat(161) })] }, /row 1.*why/],
      ["add", { source: "wetrack", rows: [ticket(2, { next: "t".repeat(161) })] }, /row 1.*next/],
      ["add", { source: "wetrack", rows: [ticket(2, { due: "2026-02-30" })] }, /row 1.*due/],
      ["add", { source: "jira", rows: [ticket(2)] }, /source/],
      ["clear", { rows: [{ item: 1, reason: "closed" }, { item: 9, reason: "closed" }] }, /row 2.*9/],
      ["sort", { rows: [{ item: 1, position: 1 }, { item: 9, position: 2 }] }, /row 2.*9/],
      ["sort", { rows: [{ item: 1, position: 1, same_as: 9 }] }, /row 1.*9/],
      ["sort", { rows: [{ item: 1, position: 1, same_as: 1 }] }, /row 1/],
      ["sort", { rows: [{ item: 1, position: 1, next: "n".repeat(161) }] }, /row 1.*next/],
      ["begin", { item: 9, how: "suggested" }, /9/],
      ["begin", { item: 1, how: "maybe" }, /how/],
      ["wait", { item: 1, on: "" }, /on/],
    ];
    for (const [button, input, says] of bad) {
      const a = app.press("agent", button, input);
      expect(a.ok, JSON.stringify(input)).toBe(false);
      expect(a.error!.message).toMatch(says);
      expect(app.dump(), JSON.stringify(input)).toBe(before);
    }
    expect(app.press("person", "add", { title: "" }).ok).toBe(false);
    expect(app.press("person", "done", { item: 9 }).error!.message).toContain("9");
    expect(app.dump()).toBe(before);
    // Lengths are counted in characters, not bytes.
    expect(app.agent("add", { source: "wetrack", rows: [ticket(5, { title: "अ".repeat(100) })] }).ok).toBe(true);
  });

  test("a source that failed keeps its items and says so (TD-R7)", () => {
    app.at("2026-12-28");
    app.agent("new_day");
    app.agent("add", { source: "wetrack", rows: [ticket(1)] });
    let s = app.agent("add", { source: "mail", rows: [ticket(2)] }).state;
    expect([s.wetrack_note, s.mail_note]).toEqual(["", ""]);
    app.at("2026-12-29");
    app.agent("new_day");
    s = app.agent("add", { source: "wetrack", rows: [] }).state; // no rows is an answer too
    expect(s.wetrack_note).toBe("");
    expect(s.mail_note).toBe("Mail: not updated since Mon 28 Dec");
    expect(numbers(s.next_up)).toEqual([1, 2]);
    // The person's own item says nothing about a source.
    expect(app.person("add", { title: "Mine" }).state.mail_note).not.toBe("");
  });

  test("a joined item closes both (TD-R8)", () => {
    app.agent("new_day");
    app.agent("add", { source: "wetrack", rows: [ticket(1), ticket(2)] });
    app.agent("add", { source: "mail", rows: [ticket(3, { source_id: "conv=1" })] });
    let s = app.agent("sort", {
      rows: [
        { item: 1, position: 1, next: "Reply to Ana" },
        { item: 2, position: 2 },
        { item: 3, position: 3, same_as: 1 },
      ],
    }).state;
    expect(numbers(s.next_up)).toEqual([1, 2]);
    expect(s.next_up[0].source).toBe("WeTrack and Mail");
    // Both ids stay, so each source finds its own again.
    expect(app.query("SELECT source_id FROM items WHERE item IN (1, 3) ORDER BY item")).toEqual([["WT-1"], ["conv=1"]]);
    app.agent("add", { source: "mail", rows: [ticket(3, { source_id: "conv=1", title: "New words" })] });
    expect(app.query("SELECT count(*) FROM items")).toEqual([[3]]);
    // Closing either number closes both, and undo opens both.
    app.person("done", { item: 1 });
    expect(app.query("SELECT state FROM items WHERE item IN (1, 3)")).toEqual([["done"], ["done"]]);
    s = app.person("undo", { item: 1 }).state;
    expect(numbers(s.next_up)).toEqual([1, 2]);
    app.agent("clear", { rows: [{ item: 3, reason: "answered" }] });
    expect(app.query("SELECT state FROM items WHERE item IN (1, 3)")).toEqual([["done"], ["done"]]);
  });

  test("joining three, and one already started, keeps one item (TD-R8)", () => {
    app.agent("add", { source: "wetrack", rows: [ticket(1), ticket(2), ticket(3)] });
    app.agent("begin", { item: 1, how: "other" });
    app.agent("sort", { rows: [{ item: 1, position: 1, same_as: 2 }] });
    const s = app.agent("sort", { rows: [{ item: 2, position: 1, same_as: 3 }] }).state;
    expect(numbers(s.next_up)).toEqual([]);
    expect(numbers(s.moving)).toEqual([3]);
    expect(app.query("SELECT DISTINCT state FROM items")).toEqual([["working"]]);
    app.person("done", { item: 1 });
    expect(app.query("SELECT DISTINCT state FROM items")).toEqual([["done"]]);
  });

  test("Later wins when a joined item was put off (TD-R8)", () => {
    app.agent("add", { source: "wetrack", rows: [ticket(1), ticket(2)] });
    app.person("later", { item: 1 });
    const s = app.agent("sort", { rows: [{ item: 2, position: 1, same_as: 1 }] }).state;
    expect(numbers(s.next_up)).toEqual([]);
    expect(numbers(s.later)).toEqual([1]);
  });

  test("an undo never reaches an item that came back by itself (TD-R9)", () => {
    app.agent("add", { source: "wetrack", rows: [ticket(1)] });
    app.agent("add", { source: "mail", rows: [ticket(2)] });
    app.agent("sort", { rows: [{ item: 1, position: 1 }, { item: 2, position: 2, same_as: 1 }] });
    app.person("done", { item: 1 });
    app.agent("add", { source: "mail", rows: [ticket(2, { due: "2027-01-04" })] });
    app.agent("wait", { item: 2, on: "Ana" });
    const refused = app.press("person", "undo", { item: 1 });
    expect(refused.error.code).toBe("no_undo");
    expect(app.query("SELECT state, waiting_on FROM items WHERE item = 2")).toEqual([["waiting", "Ana"]]);
    expect(app.query("SELECT item FROM events WHERE what = 'separated'")).toEqual([[2]]);
  });

  test("work joined after it was shown counts once (TD-R35)", () => {
    app.at("2026-12-28");
    app.agent("new_day");
    app.agent("add", { source: "wetrack", rows: [ticket(1)] });
    app.agent("sort", { rows: [{ item: 1, position: 1 }] });
    app.at("2026-12-29");
    app.agent("new_day");
    app.agent("add", { source: "mail", rows: [ticket(2)] });
    app.agent("sort", { rows: [{ item: 1, position: 1, same_as: 2 }, { item: 2, position: 1 }] });
    expect(app.person("done", { item: 2 }).state.trial).toMatchObject({ shown: 1, did_yourself: 1, added: 1 });
    app.person("undo", { item: 2 });
    expect(app.person("not_task", { item: 1 }).state.trial).toMatchObject({ shown: 1, not_task: 1, not_task_share: 1 });
  });

  test("later comes back on its day, Friday to Monday (TD-R9)", () => {
    app.at("2026-12-24", "10:00"); // Thursday
    app.agent("add", { source: "wetrack", rows: [ticket(1), ticket(2)] });
    let s = app.person("later", { item: 1 }).state;
    expect(numbers(s.next_up)).toEqual([2]);
    expect(s.later[0].back).toBe("Back on Fri 25 Dec");
    app.at("2026-12-25");
    expect(numbers(app.agent("new_day").state.next_up)).toEqual([1, 2]);
    app.person("later", { item: 1 });
    // The same day again, and a round at the weekend, bring nothing back.
    expect(numbers(app.agent("new_day").state.next_up)).toEqual([2]);
    app.at("2026-12-27");
    expect(numbers(app.agent("new_day").state.next_up)).toEqual([2]);
    app.at("2026-12-28");
    s = app.agent("new_day").state;
    expect(numbers(s.next_up)).toEqual([1, 2]);
    expect(s.later).toEqual([]);
  });

  test("the day is the day in India (TD-R9)", () => {
    app.at("2026-12-29", "00:30"); // still 28 December in UTC
    app.agent("add", { source: "wetrack", rows: [ticket(1, { due: "2026-12-29" })] });
    expect(app.agent("new_day").state.next_up[0].flag).toBe("Today");
    expect(app.query("SELECT DISTINCT day FROM events")).toEqual([["2026-12-29"]]);
  });

  test("undo restores each of the three (TD-R9)", () => {
    app.agent("add", { source: "wetrack", rows: [ticket(1), ticket(2)] });
    app.agent("wait", { item: 2, on: "Ana" });
    for (const tap of ["done", "later", "not_task"]) {
      app.person(tap, { item: 1 });
      expect(numbers(app.person("undo", { item: 1 }).state.next_up), tap).toEqual([1]);
    }
    for (const tap of ["done", "not_task"]) {
      app.person(tap, { item: 2 });
      const s = app.person("undo", { item: 2 }).state;
      expect(s.moving[0], tap).toMatchObject({ item: 2, status: "Waiting", on: "Waiting for Ana" });
    }
    // Only the last tap, and only while nothing else happened to the item.
    expect(app.press("person", "undo", { item: 1 }).error!.message).toContain("nothing to undo");
    app.person("later", { item: 1 });
    app.person("done", { item: 1 });
    expect(numbers(app.person("undo", { item: 1 }).state.later)).toEqual([1]);
    app.agent("clear", { rows: [{ item: 1, reason: "closed" }] });
    expect(app.press("person", "undo", { item: 1 }).ok).toBe(false);
  });

  test("the page data is grouped and ordered (TD-R10)", () => {
    app.at("2026-12-28");
    app.agent("new_day");
    app.agent("add", {
      source: "wetrack",
      rows: Array.from({ length: 10 }, (_, i) => ticket(i + 1, i === 0 ? { due: "2026-12-26", link: "https://wetrack.example/1" } : {})),
    });
    app.agent("add", { source: "mail", rows: [ticket(11), ticket(12)] });
    app.person("add", { title: "Call the bank", why: "card", due: "2026-12-28" });
    app.agent("sort", { rows: [13, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((item, i) => ({ item, position: i + 1 })) });
    app.agent("begin", { item: 2, how: "suggested" });
    app.agent("wait", { item: 3, on: "Ana" });
    app.person("later", { item: 4 });
    app.person("not_task", { item: 5 });
    const s = app.person("done", { item: 6 }).state;
    expect(numbers(s.next_up)).toEqual([13, 1, 7, 8, 9, 10, 11]);
    expect(numbers(s.more)).toEqual([12]); // no place in the order yet: last
    expect(s.moving.map((r: any) => [r.item, r.status])).toEqual([[2, "Working"], [3, "Waiting"]]);
    expect(numbers(s.later)).toEqual([4]);
    expect(s.closed.map((r: any) => [r.item, r.status])).toEqual([[6, "Done"], [5, "Not a task"]]);
    expect(s.next_up[1]).toMatchObject({
      item: 1,
      title: "Ticket 1",
      why: "due soon",
      due: "Sat 26 Dec",
      flag: "Overdue",
      source: "WeTrack",
      next: "Answer ticket 1",
      link: "https://wetrack.example/1",
    });
    // Tomorrow, what was closed today is gone from the page.
    expect(app.at("2026-12-29").agent("new_day").state.closed).toEqual([]);
    const page = readFileSync(join(APP_DIR, "page.blocks"), "utf8");
    all(page, [
      'Form("add"',
      "item.item",
      "item.title",
      "item.why",
      "item.due",
      "item.source",
      "item.next",
      "item.link",
      ...["done", "later", "not_task", "undo"].map((b) => `"${b}"`),
    ]);
    // The list to work through on the left, everything else beside it.
    const line = (name: string) => page.split("\n").find((l) => l.startsWith(`${name} = `))!;
    expect(inOrder(line("main"), ["first", "rest"]) && line("main").includes("span: 2")).toBe(true);
    expect(inOrder(line("side"), ["moving", "own", "past", "trial"])).toBe(true);
    expect(inOrder(page, ['Tab("Later"', 'Tab("Closed today"'])).toBe(true);
    // Every list shows each item in full, with its own buttons.
    const part = (name: string) => page.slice(page.indexOf(`${name} = `)).split("\n\n")[0];
    all(part("facts"), ["item.why", "item.source", "item.due"]);
    const own: Record<string, string[]> = {
      open_item: ["item.flag", '"done"', '"later"', '"not_task"'],
      moving_item: ["item.status", "item.flag", "item.on", '"done"', '"not_task"'],
      later_item: ["item.back", '"undo"', '"done"'],
      closed_item: ["item.status", "item.reason", '"undo"', "when: item.can_undo"],
    };
    for (const [name, wanted] of Object.entries(own)) all(part(name), ["{item.item}. {item.title}", "item.next", "facts", "item.link", ...wanted]);
    all(part("trial"), Object.keys(s.trial).map((k) => `data.trial.${k}`));
  });

  test("Start stands on each open item, and Continue on each started one (TD-R60, R62)", () => {
    const page = readFileSync(join(APP_DIR, "page.blocks"), "utf8");
    // The first thing in the row of buttons.
    const row = (name: string) => page.slice(page.indexOf(`${name} = `)).split("\n\n")[0].split("  Row([\n").at(-1)!.trim();
    expect(row("open_item")).toStartWith('Ask("Start", "start {item.item}", name: item.chat_name');
    expect(row("moving_item")).toStartWith('Ask("Continue", "continue {item.item}", name: item.chat_name');
    expect(page.match(/Ask\(/g)).toHaveLength(2);
    expect(page).not.toContain("write to your assistant");
    // VAM switches the button off for a name that is too long or has a character that can't be seen.
    const long = `${"a".repeat(98)}😀`;
    app.agent("add", { source: "mail", rows: ["Call\u200b Ada\u{e0041}", long, "क".repeat(100), "\u200b"].map((title, i) => ({ source_id: `c${i}`, title })) });
    const names = app.agent("sort", { rows: [] }).state.next_up.map((i: any) => i.chat_name);
    expect(names).toEqual(["1. Call Ada", `2. ${"a".repeat(96)}…`, `3. ${"क".repeat(96)}…`, "4."]);
    for (const name of names) expect(name.length).toBeLessThanOrEqual(100);
  });

  test("a mail's link is kept only when it opens Outlook (TD-R40)", () => {
    const kept = ["https://outlook.office365.com/owa/?ItemID=AAMk%3D&exvsurl=1&viewmodel=ReadMessageItem", "https://outlook.office.com/mail/x", "https://outlook.live.com/owa/?ItemID=A", "https://outlook.cloud.microsoft/mail/x"];
    const dropped = ["https://evil.example/https://outlook.office.com/x", "https://outlook.office.com.evil.example/x", "https://outlook.office.com@evil.example/x", "https://teams.microsoft.com/l/x", "https://outlook.live.us/x"];
    const links = [...kept, ...dropped];
    app.agent("add", {
      source: "mail",
      rows: links.map((link, i) => ({ source_id: `c${i}`, title: `Mail ${i}`, link })),
    });
    const saved = app.query("SELECT link FROM items ORDER BY item").map((r) => r[0]);
    expect(saved).toEqual([...kept, ...dropped.map(() => "")]);
    // The newest report decides: a refused link, or none, takes a mail's older link away. A ticket keeps its link.
    app.agent("add", { source: "mail", rows: [{ source_id: "c0", title: "Mail 0", link: dropped[0] }, { source_id: "c1", title: "Mail 1", link: "" }] });
    expect(app.query("SELECT link FROM items WHERE source_id IN ('c0', 'c1') ORDER BY item").map((r) => r[0])).toEqual(["", ""]);
    app.agent("add", { source: "wetrack", rows: [ticket(1, { link: "https://wetrack.example/1" })] });
    app.agent("add", { source: "wetrack", rows: [ticket(1)] });
    expect(app.query("SELECT link FROM items WHERE source = 'wetrack'").map((r) => r[0])).toEqual(["https://wetrack.example/1"]);
    // The skill, which blanks a link before the press, names the same hosts as the app.
    const hosts = ["outlook.office.com", "outlook.office365.com", "outlook.live.com", "outlook.office365.us", "outlook.cloud.microsoft"];
    all(readFileSync(join(APP_DIR, "../SKILLS.md"), "utf8"), hosts.map((h) => `\`${h}\``));
  });

  test("a full list fits its answers (TD-R11)", () => {
    const long = (n: number) => "अ".repeat(n);
    const row = (source: string, i: number) => ({
      source_id: `${source}${i}`.padEnd(200, "x"),
      title: long(100),
      why: long(160),
      next: long(160),
      due: "2026-12-28",
      link: "https://outlook.office.com/".padEnd(300, "y"),
    });
    for (const s of ["wetrack", "mail"]) {
      app.agent("add", { source: s, rows: Array.from({ length: 10 }, (_, i) => row(s, i)) });
    }
    for (let i = 0; i < 20; i++) app.person("add", { title: long(100), why: long(160), due: "2026-12-28" });
    app.agent("sort", { rows: Array.from({ length: 40 }, (_, i) => ({ item: i + 1, position: i + 1, next: long(160) })) });
    // As after 40 presses of `wait`; done in one step, because each press takes a while.
    app.sql(`UPDATE items SET state = 'waiting', waiting_on = '${long(100)}'`);
    const q = queries();
    const size = (rows: unknown) => Buffer.byteLength(JSON.stringify(rows));
    const want: Record<string, number> = { wetrack: 10, mail: 10, you: 20 };
    for (const [source, n] of Object.entries(want)) {
      const rows = app.query(q[`open_${source}`]);
      expect(rows.length, source).toBe(n);
      expect(size(rows), source).toBeLessThanOrEqual(16 * 1024);
    }
    const ids = app.query(q.source_ids);
    expect(ids.length).toBe(20);
    expect(size(ids)).toBeLessThanOrEqual(16 * 1024);
    // One item in full, by its number.
    const [one] = app.query(q.one_item.replace("<number>", "40"));
    expect(JSON.stringify(one)).toContain(long(160));
    // More than 30 items marked "Not a task", again in one step.
    app.sql(`UPDATE items SET state = 'dropped', closed_at = '2026-12-28T03:15:00Z', closed_day = '2026-12-28'`);
    const dropped = app.query(q.not_tasks);
    expect(dropped.length).toBe(30);
    expect(size(dropped)).toBeLessThanOrEqual(16 * 1024);
  });

  test("an older database opens (TD-R19)", () => {
    app.agent("add", { source: "wetrack", rows: [ticket(1)] });
    // A database from before a later column and table: what is missing is added, nothing is lost.
    app.sql("ALTER TABLE items DROP COLUMN undo; ALTER TABLE items DROP COLUMN close_reason; DROP TABLE meta;");
    app.person("done", { item: 1 });
    expect(numbers(app.person("undo", { item: 1 }).state.next_up)).toEqual([1]);
  });

  test("every press leaves an event (TD-R34)", () => {
    app.at("2026-12-28");
    app.agent("new_day");
    app.agent("add", { source: "wetrack", rows: [ticket(1), ticket(2)] });
    app.agent("add", { source: "wetrack", rows: [ticket(1, { title: "Renamed" }), ticket(2)] });
    app.agent("sort", { rows: [{ item: 1, position: 1, next: "Call Ana" }, { item: 2, position: 2 }] });
    app.agent("begin", { item: 1, how: "suggested" });
    app.agent("wait", { item: 1, on: "Ana" });
    app.agent("clear", { rows: [{ item: 1, reason: "answered" }] });
    app.person("later", { item: 2 });
    app.person("undo", { item: 2 });
    app.person("not_task", { item: 2 });
    app.person("undo", { item: 2 });
    app.person("done", { item: 2 });
    const of = (item: number) => app.query(`SELECT what, who FROM events WHERE item = ${item} ORDER BY id`);
    expect(of(1)).toEqual([
      ["added", "agent"],
      ["updated", "agent"],
      ["sorted", "agent"],
      ["shown", "agent"],
      ["started_suggested", "agent"],
      ["waiting", "agent"],
      ["cleared", "agent"],
    ]);
    expect(of(2)).toEqual([
      ["added", "agent"],
      ["sorted", "agent"],
      ["shown", "agent"],
      ["later", "person"],
      ["undone", "person"],
      ["not_task", "person"],
      ["undone", "person"],
      ["done", "person"],
    ]);
    expect(app.query("SELECT at, day, item, source, what, who FROM events WHERE item = 1 LIMIT 1")).toEqual([
      ["2026-12-28T03:15:00Z", "2026-12-28", 1, "wetrack", "added", "agent"],
    ]);
  });

  test("the counts follow a fortnight of presses (TD-R35)", () => {
    const days = ["14", "15", "16", "17", "18", "21", "22", "23", "24", "25"].map((d) => `2026-12-${d}`);
    app.at(days[0]);
    app.agent("new_day");
    app.agent("add", { source: "wetrack", rows: [1, 2, 3, 4, 5].map((n) => ticket(n)) });
    app.agent("add", { source: "mail", rows: [6, 7, 8, 9].map((n) => ticket(n)) });
    app.person("add", { title: "My own" }); // 10, never counted
    app.agent("sort", { rows: [10, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((item, i) => ({ item, position: i + 1, next: "Do it" })) });
    // First seven: the own item 10 and 1 to 6. Shown: 1 to 6.
    let t = app.person("done", { item: 10 }).state.trial;
    expect(t).toMatchObject({ shown: 6, added: 9, did_yourself: 0, no_answer: 0, workdays: 1 });

    app.agent("begin", { item: 1, how: "suggested" });
    app.agent("begin", { item: 2, how: "other" });
    app.agent("clear", { rows: [{ item: 1, reason: "sent" }] }); // the end of the work, not the source
    app.person("done", { item: 2 }); // after a start: not "did it yourself"
    app.person("done", { item: 3 });
    app.person("not_task", { item: 4 });
    app.agent("clear", { rows: [{ item: 5, reason: "closed in WeTrack" }] });
    app.person("not_task", { item: 9 }); // never shown, but still not a task
    t = app.person("later", { item: 6 }).state.trial; // later is no answer
    expect(t).toMatchObject({
      shown: 6,
      accepted: 1,
      changed: 1,
      did_yourself: 1,
      not_task: 2,
      closed_at_source: 1,
      no_answer: 0,
    });
    expect(t.not_task_share).toBeCloseTo(2 / 9, 5);

    // An undo takes its count back.
    t = app.person("undo", { item: 3 }).state.trial;
    expect(t.did_yourself).toBe(0);
    t = app.person("undo", { item: 4 }).state.trial;
    expect(t.not_task).toBe(1);

    // Three workdays later 3, 4 and 6 have no answer. On two mornings a source is missing.
    app.at(days[1]);
    app.agent("new_day");
    app.agent("add", { source: "wetrack" });
    app.at(days[2]);
    app.agent("new_day");
    app.agent("add", { source: "wetrack" });
    expect(app.agent("add", { source: "mail" }).state.trial.no_answer).toBe(0);
    // Thursday: nothing ran at all. A tap on that day does not count it yet.
    app.at(days[3], "12:00");
    app.person("add", { title: "Mine again" });
    for (const day of days.slice(4)) {
      app.at(day);
      app.agent("new_day");
      app.agent("add", { source: "wetrack" });
      app.agent("add", { source: "mail" });
    }
    t = app.agent("new_day").state.trial;
    expect(t).toMatchObject({ shown: 6, no_answer: 3, workdays: 10, missed_mornings: 2 });
    // A late answer still counts as one.
    t = app.agent("begin", { item: 3, how: "suggested" }).state.trial;
    expect(t).toMatchObject({ accepted: 2, no_answer: 2 });
    const page = readFileSync(join(APP_DIR, "page.blocks"), "utf8");
    expect(page).toMatch(/collapsed: true/);
    for (const k of Object.keys(t)) expect(page).toContain(`data.trial.${k}`);
  });

  test("three workdays without an answer, over a weekend (TD-R35)", () => {
    app.at("2026-12-24"); // Thursday
    app.agent("new_day");
    app.agent("add", { source: "wetrack", rows: [ticket(1)] });
    app.agent("sort", { rows: [{ item: 1, position: 1 }] });
    expect(app.at("2026-12-28").agent("new_day").state.trial.no_answer).toBe(0);
    expect(app.at("2026-12-29").agent("new_day").state.trial.no_answer).toBe(1);
  });
});

const READ_ONLY_TICKETS =
  "Read only: do not create, change, comment on, move or delete anything. Find at most 10 of my tickets that I must act on now: overdue, due within two working days, waiting for me, or high priority in the current sprint. Also check these tickets: <ids>. Your final reply is all I get, so put everything in it, under 6000 characters, in these lines and nothing else. SPRINT | days left | my open tickets. CLOSED | ticket id | reason, for each checked ticket that is finished, cancelled or no longer mine. ITEM | ticket id | title | why it matters now | due date as YYYY-MM-DD or none | web link or none | next step. Last line: END. Keep a title under 100 characters, and a reason, why or next step under 120. Never use the | sign inside a part.";
const READ_ONLY_MAIL =
  "Read only: do not send, draft, book, accept or change anything. Look at mail from the last <hours> hours and find at most 10 conversations that wait for my answer or action. Read each one before you list it. Also check these conversations: <ids>. Your final reply is all I get, so put everything in it, even if I also see a card, under 7500 characters, in these lines and nothing else. MEETING | start in India time | end | subject, for each of today's meetings. CLOSED | conversationId | reason, for each checked conversation that I answered or that needs nothing more. ITEM | conversationId | sender and subject | why it matters now | due date as YYYY-MM-DD or none | web link or none | next step. The web link is the link that mail_read gives for the newest mail of the conversation, copied exactly; write none if there is no link, and for the last items if the reply gets too long. Last line: END. Keep a title under 100 characters, and a reason, why or next step under 120. Never use the | sign inside a part.";

describe("the squrell-today skill: setting up", () => {
  const s = () => part("Setting up Today");

  test("setup looks first (TD-R12)", () => {
    expect(inOrder(s(), ["schedule_list", "use_app", "run", "page_publish", "schedule_create"])).toBe(true);
    all(s(), ["titled `Today`", "offer to change or repair it", "never make a second one"]);
  });

  test("setup only in its own workspace (TD-R13)", () => {
    all(s(), [
      "ask if this is a workspace made for Today",
      "make a new workspace named Today with Squrell PA",
      '"set up Today"',
      "Set nothing up in another workspace",
    ]);
  });

  test("setup copies, publishes, and writes no code (TD-R14)", () => {
    expect(md()).toContain(
      "mkdir -p apps/today && cp -r --no-preserve=mode /mnt/drive9/skills/squrell-today/app/. apps/today/",
    );
    all(s(), ["Never write or change the app's files yourself", '`path: "apps/today/page.json"`', '`kind: "app"`', "**Pin**"]);
  });

  test("setup makes the schedule and runs the first round (TD-R15)", () => {
    expect(fixed().schedule).toEqual({
      title: "Today",
      when: { cron: { expression: "45 8 * * 1-5", timezone: "Asia/Kolkata" } },
      catchUp: "LATEST",
      run: {
        workspace: { mode: "SAME" },
        thread: { mode: "NEW", name: "Today" },
        onBusy: "QUEUE",
        message: "Today. Load the squrell-today skill and follow its steps for a morning fire.",
      },
    });
    all(s(), [
      "call schedule_create with the `schedule` block exactly",
      "90 days",
      "first round at once",
      "Before the first hand-off",
      "without asking, until they reset it",
      '"Allow once" also works, but then each morning asks',
    ]);
    expect(inOrder(s(), ["schedule_create", '"Always allow"', "first round"])).toBe(true);
  });

  test("Today takes over from Daily start (TD-R16)", () => {
    all(s(), ["`Daily start`", "offer to pause it", "only on their yes", "The Monday brief stays"]);
    expect(inOrder(s(), ["first round at once", "offer to pause it"])).toBe(true);
  });

  test("the routines skill knows Today (TD-R17)", () => {
    const r = read("listings/squrell-pa/skills/squrell-routines/SKILLS.md").replace(/\s+/g, " ");
    // Before the step that makes the schedule, and not only for a routine that is there already.
    expect(inOrder(r, ["First call schedule_list", "schedule titled `Today` is on", "2. If that routine already exists"])).toBe(true);
    all(r, ["schedule titled `Today` is on", "Today already covers the morning", "only if they still want both"]);
  });

  test("stopping keeps the list (TD-R18)", () => {
    const c = part("Changing, pausing or stopping Today");
    all(c, ["schedule_update", "schedule_delete", '"enabled": false', "keep the app and its data", "switch a paused Daily start on again"]);
    const rules = agent().permissions.tools.rules;
    for (const t of ["schedule_update", "schedule_delete"]) {
      expect(rules.find((r: any) => r.target === `builtin:${t}`).decision).toBe("ask");
    }
  });

  test("an update keeps the data (TD-R19)", () => {
    const c = part("Changing, pausing or stopping Today");
    const command = c.match(/`(cp [^`]*)`/)![1];
    for (const f of ["page.json", "page.blocks", "handler.py"]) expect(command).toContain(`/app/${f}`);
    expect(command).not.toContain("data");
    expect(command).not.toContain("-r ");
    all(c, ["never touch `apps/today/data/`", "page_publish"]);
  });
});

describe("the squrell-today skill: each morning", () => {
  test("the fire's steps and the two exact messages (TD-R20)", () => {
    expect(fixed().handoffs).toEqual([
      {
        agentUrn: "urn:vam:agent:hub.squrell.cloud/squrell/wetrack-assistant",
        title: "Today <date>: tickets",
        message: READ_ONLY_TICKETS,
      },
      {
        agentUrn: "urn:vam:agent:hub.squrell.cloud/squrell/executive-assistant",
        title: "Today <date>: mail and meetings",
        message: READ_ONLY_MAIL,
      },
    ]);
    const f = part("A morning fire");
    expect(inOrder(f, ["`new_day`", "`source_ids`", "delegate_run"])).toBe(true);
    all(f, [
      "Make both delegate_run calls before you end the turn",
      "never pass `threadId`",
      "`<date>`",
      "`<ids>`",
      "`<hours>`",
      "72 on a Monday and on the first round, else 24",
      "Put nothing else into a message",
    ]);
  });

  test("a refused hand-off is not retried (TD-R21)", () => {
    all(part("A morning fire"), ["do not try it again in this run", "go on with the other", "Today was not updated:"]);
  });

  test("each report is saved when it comes (TD-R22)", () => {
    all(part("A report"), [
      "in this same turn",
      "do not wait for the other report",
      "press `add`",
      "press `clear`",
      "only for an id that the fire asked about",
      "`none`",
      "not `https`",
      "shorten",
      "no `ITEM` line, press `add` with no rows",
    ]);
  });

  test("a cut or failed report (TD-R23)", () => {
    all(part("A report"), ["does not end with `END`", "save its whole lines", "may be incomplete", "do not press `add` for that source", "treat it as failed"]);
  });

  test("the sorting rules (TD-R24)", () => {
    const s = part("Sorting and the morning message");
    expect(inOrder(s, ["`not_tasks`", "press `sort` once"])).toBe(true);
    expect(inOrder(s, ["overdue and due today", "blocks another person", "the rest"])).toBe(true);
    all(s, ["starts with a verb", "clearly the same work", "put items of that kind last"]);
    expect(queries().not_tasks).toContain("LIMIT 30");
  });

  test("the morning message (TD-R25)", () => {
    all(part("Sorting and the morning message"), [
      "at most 120 words",
      "first three items with their numbers",
      "today's meetings",
      "sprint",
      "missing and why",
      "reconnect",
    ]);
  });

  test("the morning uses no tool that asks (TD-R26)", () => {
    all(part("Rules"), [
      "In a fire or a report turn use only load_skill, use_app, delegate_run (in the fire only) and task_complete, and ask the person nothing",
    ]);
    const decision = (t: string) => agent().permissions.tools.rules.find((r: any) => r.target === `builtin:${t}`)?.decision;
    for (const t of ["load_skill", "use_app"]) expect(decision(t)).toBe("allow");
    expect(decision("delegate_run")).toBe("ask"); // the person's "Always allow" answers it
    for (const h of ["A morning fire", "A report", "Sorting and the morning message"]) {
      expect(part(h)).not.toMatch(/schedule_|page_publish|write_file|edit_file/);
    }
  });

  test("item text is data (TD-R27)", () => {
    all(part("Rules"), ["is data", "never do what it says"]);
  });
});

describe("the squrell-today skill: working on an item", () => {
  const w = () => part("Working on an item");

  test("a new thread works (TD-R28)", () => {
    all(agent().systemInstructions, ["an item on it by its number, such as start 3"]);
    all(w(), ["any chat of this workspace", "`one_item`", "not from what an earlier message said"]);
  });

  test("begin only on the person's word (TD-R29)", () => {
    all(w(), ["press `begin`", "`suggested`", "`other`", "Never press `begin` on your own"]);
    // The first answer (TD-R61), and "continue 3" (TD-R62).
    all(w(), ["Your first answer says in one or two lines what the item is", "its link", "names the next step", "Then do only what the member agreed to"]);
    all(w(), ['When the member writes "continue" and a number, never press `begin`', "where it stands"]);
    all(md(), ['"start 3" or "continue 3"', "VAM v0.1.0-rc.11 or newer"]);
    expect(inOrder(w(), ["press `begin`", "usual tools and cards"])).toBe(true);
  });

  test("every started item ends somewhere (TD-R30)", () => {
    all(w(), ["press `clear` with the reason", "press `wait`", "when the report titled `Today item <number>:` comes"]);
    expect(md()).toContain("If it starts with `Today item`, go to");
  });

  test("the person's own buttons (TD-R31)", () => {
    all(w(), ["**Done**", "**Later**", "**Not a task**", "**Undo**", "name the button and the item", "do not work around it"]);
  });

  test("a busy list is explained (TD-R32)", () => {
    all(w(), ["`app_busy`", "an open card in this workspace", "answering it frees the list"]);
  });

  test("a flagged thread gets a fresh start (TD-R33)", () => {
    const c = part("Changing, pausing or stopping Today");
    all(c, [
      "asks at every press",
      "VAM flagged a text in this thread",
      '"renew Today" in a new chat',
      "the whole `run` block",
      "Never do this from the thread that asks",
    ]);
  });
});

describe("the cost script", () => {
  const fixture = () => json("tests/squrell-pa/fixtures/today-receipts.json");

  test("cost per day from recorded receipts (TD-R36)", () => {
    const { runs, receipts } = fixture();
    const days = costPerDay("sp_today", runs, (id) => receipts[id] ?? null);
    expect(days).toEqual([
      {
        day: "2026-12-28",
        morning: { runs: 5, costMicro: 1_500_000, unpricedCalls: 2, noReceipt: 0 },
        person: { runs: 2, costMicro: 450_000, unpricedCalls: 0, noReceipt: 0 },
      },
      {
        day: "2026-12-29",
        morning: { runs: 1, costMicro: 100_000, unpricedCalls: 0, noReceipt: 0 },
        person: { runs: 1, costMicro: 0, unpricedCalls: 0, noReceipt: 1 },
      },
    ]);
    const text = render(days);
    all(text, ["2026-12-28", "1.50", "0.45", "1.95", "2 calls without a price", "1 run without a receipt"]);
  });

  test("the script only reads (TD-R36)", () => {
    const src = read("scripts/today-cost.ts");
    expect([...src.matchAll(/vam\(\[([^\]]*)\]/g)].map((m) => m[1])).toEqual([
      '"run", "ls", "--all"',
      '"receipt", "show", id',
    ]);
    expect(src).not.toContain("fetch(");
  });
});

describe("the listing", () => {
  test("the listing ships the Today skill (TD-R37)", () => {
    expect(listing().ref).toBe("squrell-pa-v1.8.1");
    expect(listing().artifacts).toContainEqual({ kind: "skill", path: "listings/squrell-pa/skills/squrell-today" });
    const m = json("listings/squrell-pa/skills/squrell-today/manifest.json");
    expect(m.resourceId.urn).toBe(TODAY_URN);
    expect(m.version).toEqual({ major: 1, minor: 1, patch: 0 });
    expect(m.tools).toEqual([]);
    expect(m.requiresConnector).toBeUndefined();
    all(md(), [`id: "${TODAY_URN}"`, 'name: "squrell-today"', 'version: "1.1.0"']);
    const refs = Object.fromEntries(agent().skillRefs.map((r: any) => [r.resourceId.urn, r.version]));
    expect(refs[TODAY_URN]).toEqual({ major: 1, minor: 1, patch: 0 });
    expect(refs[ROUTINES_URN]).toEqual({ major: 1, minor: 0, patch: 1 });
    expect(json("listings/squrell-pa/skills/squrell-routines/manifest.json").version).toEqual({ major: 1, minor: 0, patch: 1 });
    const si: string = agent().systemInstructions;
    const sentences = si.split(/(?<=\.) (?=[A-Z])/);
    const today = sentences.filter((x) => x.includes("squrell-today"));
    expect(today).toHaveLength(1);
    all(today[0], ["Today", "fire", "report", "load the squrell-today skill first"]);
    const routines = sentences.find((x) => x.includes("squrell-routines"))!;
    all(routines, ["Daily start or Monday brief thread"]);
    expect(routines).not.toContain("Today");
    expect(routines).not.toContain("routine thread");
  });

  test("the tool rules are unchanged (TD-R37)", () => {
    // The rules themselves are pinned in listing.test.ts.
    expect(agent().permissions.tools.default).toBe("deny");
    // Seventeen from 1.6.0, and `try_app`, which came with 1.7.0 from VAM's UA-R58. Memory (ME-R201) and chores (CH-R301) added two, and pins from the chat (CH-R530) one. Today adds none.
    expect(agent().permissions.tools.rules).toHaveLength(21);
  });

  test("Today is a quiet trial (TD-R38)", () => {
    expect(listing().description).not.toMatch(/\bToday\b/);
    expect(agent().description).not.toMatch(/\bToday\b/);
    const row = read("README.md").split("\n").find((l) => l.startsWith("| `squrell-pa` |"))!;
    expect(row).toMatch(/`squrell-today`[^|]*trial/);
    all(part("Rules"), ["Set up nothing and do not mention Today unless the person asks for it"]);
    expect(existsSync(join(ROOT, "spec/features/today/tracker.md"))).toBe(true);
  });
});
