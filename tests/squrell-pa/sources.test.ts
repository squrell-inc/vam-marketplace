// OA1 (spec/features/assistant/1-own-sources-and-times.md): the member chooses what Today asks and
// when. No network and no model: an "app test" runs handler.py on a copy, a "text test" reads the
// skill, so it proves what the assistant is told, not what a model does. today.test.ts holds the
// parts that T0 made. Each test names the requirement it proves.
import { afterEach, beforeEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { App, inOrder, manifest, md, numbers, openItems, part, queries, ROOT, source, ticket } from "./today-app";

setDefaultTimeout(30_000);

const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const all = (text: string, words: string[]) => {
  for (const w of words) expect(text).toContain(w);
};

/** The texts the owner approved, from the spec: the schedule's message, the default lines, the hand-off. */
const [MESSAGE, DEFAULT_LINES, HANDOFF] = [
  ...read("spec/features/assistant/1-own-sources-and-times.md").matchAll(/```text\n([\s\S]*?)\n```/g),
].map((m) => m[1]);

const lines = (text: string) =>
  text
    .split("\n")
    .filter((l) => l.startsWith("- "))
    .map((l) => {
      const [name, agent, urn, kind, look_for] = l.slice(2).split(" | ");
      return { name, agent, urn, kind, look_for };
    });

describe("the sources in the Today app", () => {
  let app: App;
  beforeEach(() => {
    app = new App();
  });
  afterEach(() => app.close());

  const saved = () => {
    const [row] = app.query(queries().sources);
    return row ? JSON.parse(row[0]) : null;
  };
  const labels = (rows: any[]) => rows.map((r) => r.source);

  test("the list of sources is saved whole or not at all (OA-R1)", () => {
    const list = [source("notion", { look_for: "pages, अ and \"quotes\"" }), source("my-crm-2", { kind: "messages" })];
    app.agent("set_sources", { sources: list });
    expect(saved()).toEqual(list);
    const other = [source("box")];
    app.agent("new_day", { sources: other });
    expect(saved()).toEqual(other);

    const many = (n: number, agents = 1) =>
      Array.from({ length: n }, (_, i) => source(`s${i}`, { urn: `urn:vam:agent:example.com/acme/a${i % agents}` }));
    // The most that fits.
    app.agent("set_sources", { sources: many(6, 4) });
    const longest = [source("x".repeat(20), { agent: "अ".repeat(60), look_for: "अ".repeat(300) })];
    app.agent("set_sources", { sources: longest });
    const before = app.dump();
    const bad: [unknown, RegExp][] = [
      [[], /at least one source/],
      ["notion", /at least one source/],
      [many(7), /at most 6 sources/],
      [many(5, 5), /row 5.*at most 4 agents/],
      [[source("box"), source("notion"), source("box")], /row 3.*box.*twice/],
      [[source("box"), "notion"], /row 2/],
      ...["", "Notion", "my crm", "a_b", "x".repeat(21), "é", "a\n", undefined, 7].map(
        (name): [unknown, RegExp] => [[source("box"), source("ok", { name })], /row 2.*name/],
      ),
      [[source("you")], /row 1.*you/],
      ...["", " ", "a".repeat(61), "a | b", "a\nb", undefined].map(
        (agent): [unknown, RegExp] => [[source("box", { agent })], /row 1.*agent/],
      ),
      ...["", "notion-assistant", "urn:vam:skill:example.com/acme/x", "urn:vam:agent:a b", "urn:vam:agent:a|b", undefined].map(
        (urn): [unknown, RegExp] => [[source("box", { urn })], /row 1.*urn/],
      ),
      ...["mail", "", undefined].map((kind): [unknown, RegExp] => [[source("box", { kind })], /row 1.*kind/]),
      ...["", " ", "a".repeat(301), "a | b", "a\nb", undefined].map(
        (look_for): [unknown, RegExp] => [[source("box", { look_for })], /row 1.*look_for/],
      ),
      // The first fault is named.
      [[source("box", { kind: "x" }), source("Bad")], /row 1.*kind/],
    ];
    for (const button of ["set_sources", "new_day"]) {
      for (const [sources, says] of bad) {
        const a = app.press("agent", button, { sources });
        expect(a.ok, `${button} ${JSON.stringify(sources)}`).toBe(false);
        expect(a.error!.message, JSON.stringify(sources)).toMatch(says);
      }
    }
    expect(app.press("agent", "set_sources").ok).toBe(false);
    expect(app.dump()).toBe(before);
  });

  test("the manifest asks for the same list in both buttons (OA-R1)", () => {
    const { set_sources, new_day } = manifest().actions;
    expect(set_sources.input.sources).toEqual({
      type: "list",
      required: true,
      maxItems: 6,
      fields: {
        name: { type: "string", required: true, maxLength: 20 },
        agent: { type: "string", required: true, maxLength: 60 },
        urn: { type: "string", required: true, maxLength: 200 },
        kind: { type: "string", required: true, enum: ["messages", "tickets"] },
        look_for: { type: "string", required: true, maxLength: 300 },
      },
    });
    const { required, ...optional } = set_sources.input.sources;
    expect(new_day.input.sources).toEqual(optional);
    expect(manifest().actions.add.input.source).toEqual({ type: "string", maxLength: 20 });
  });

  test("no list means WeTrack and mail (OA-R2)", () => {
    const works = () => {
      app.agent("add", { source: "wetrack", rows: [ticket(1)] });
      app.agent("add", { source: "mail", rows: [ticket(2)] });
      expect(app.press("agent", "add", { source: "notion", rows: [ticket(3)] }).ok).toBe(false);
    };
    works(); // before any morning
    app.agent("new_day");
    expect(saved()).toBeNull();
    works();
    // The round follows the schedule's text. Without a list there, an older list here is gone.
    app.agent("set_sources", { sources: [source("notion")] });
    app.agent("new_day");
    expect(saved()).toBeNull();
    works();
  });

  test("saving the list changes nothing else (OA-R3)", () => {
    app.at("2026-12-24");
    app.agent("new_day");
    app.agent("add", { source: "wetrack", rows: [ticket(1), ticket(2)] });
    app.person("later", { item: 1 });
    const page = app.agent("sort", { rows: [{ item: 2, position: 1, next: "Do it" }] }).state;
    const rest = () => [app.query("SELECT * FROM items ORDER BY item"), app.query("SELECT * FROM events ORDER BY id")];
    const before = rest();
    app.at("2026-12-28"); // item 1 is due back, but only a new day brings it
    const s = app.agent("set_sources", { sources: [source("wetrack"), source("notion")] }).state;
    expect(rest()).toEqual(before);
    expect([s.next_up, s.later, s.trial]).toEqual([page.next_up, page.later, page.trial]);
  });

  test("only listed sources may add (OA-R4)", () => {
    app.agent("new_day", { sources: [source("notion"), source("mail", { kind: "messages" })] });
    app.agent("add", { source: "notion", rows: [ticket(1)] });
    const s = app.agent("add", { source: "you", rows: [{ title: "Asked in the chat" }] }).state;
    expect(labels(s.next_up)).toEqual(["Notion", "You"]);
    const before = app.dump();
    for (const name of ["wetrack", "jira", "Notion"]) {
      const a = app.press("agent", "add", { source: name, rows: [ticket(2)] });
      expect(a.error!.message).toBe(`${name} is not a source of this list`);
    }
    // The rules for rows are those of every source.
    expect(app.press("agent", "add", { source: "notion", rows: [ticket(3, { source_id: undefined })] }).ok).toBe(false);
    expect(app.dump()).toBe(before);
  });

  test("messages come back, tickets only with a new due day (OA-R5)", () => {
    app.at("2026-12-28");
    app.agent("new_day", { sources: [source("teams", { kind: "messages" }), source("notion")] });
    const both = (more = {}) => {
      app.agent("add", { source: "teams", rows: [ticket(1), ticket(2)] });
      return app.agent("add", { source: "notion", rows: [ticket(3, more), ticket(4, more)] }).state;
    };
    both();
    for (const item of [1, 3]) app.person("done", { item });
    for (const item of [2, 4]) app.person("not_task", { item });
    expect(numbers(both().next_up)).toEqual([]); // the same day
    app.at("2026-12-29");
    expect(numbers(both().next_up)).toEqual([1]);
    expect(numbers(both({ due: "2027-01-04" }).next_up)).toEqual([1, 3]);
  });

  test("each source says when it was not updated (OA-R7)", () => {
    const [mail, notion, crm] = [source("mail", { kind: "messages" }), source("notion"), source("my-crm")];
    app.at("2026-12-28");
    app.agent("new_day", { sources: [mail, notion] });
    let s = app.agent("add", { source: "mail", rows: [] }).state;
    expect(s.source_notes).toEqual(["Notion: not updated yet"]);
    expect(app.agent("add", { source: "notion", rows: [] }).state.source_notes).toEqual([]);
    app.at("2026-12-29");
    expect(app.agent("new_day", { sources: [mail, notion] }).state.source_notes).toEqual([
      "Mail: not updated since Mon 28 Dec",
      "Notion: not updated since Mon 28 Dec",
    ]);
    // A new one waits for its first round, and a dropped one is not missed.
    expect(app.agent("set_sources", { sources: [mail, crm] }).state.source_notes).toEqual([
      "Mail: not updated since Mon 28 Dec",
    ]);
    // Added again: it was asked at the last new day, and has not reported since.
    expect(app.agent("set_sources", { sources: [notion, crm] }).state.source_notes).toEqual([
      "Notion: not updated since Mon 28 Dec",
    ]);
    app.at("2026-12-30");
    s = app.agent("new_day", { sources: [crm] }).state;
    expect(s.source_notes).toEqual(["My crm: not updated yet"]);
    // Added again after a round that did not ask it: no note.
    expect(app.agent("set_sources", { sources: [crm, notion] }).state.source_notes).toEqual(["My crm: not updated yet"]);
    const page = readFileSync(join(ROOT, "listings/squrell-pa/skills/squrell-today/app/page.blocks"), "utf8");
    expect(page).toContain("data.source_notes");
    expect(page).not.toMatch(/wetrack_note|mail_note/);
  });

  test("items of a dropped source stay until closed (OA-R8)", () => {
    app.agent("new_day", { sources: [source("notion"), source("my-crm")] });
    app.agent("add", { source: "my-crm", rows: [ticket(1), ticket(2), ticket(3), ticket(4)] });
    let s = app.agent("new_day", { sources: [source("notion")] }).state;
    expect(numbers(s.next_up)).toEqual([1, 2, 3, 4]);
    expect(labels(s.next_up)).toEqual(Array(4).fill("My crm"));
    // All the person's buttons, and the assistant's.
    app.person("done", { item: 1 });
    app.person("undo", { item: 1 });
    app.person("later", { item: 2 });
    app.person("not_task", { item: 3 });
    app.agent("sort", { rows: [{ item: 4, position: 1, next: "Close it" }] });
    expect(app.query(queries().open_counts)).toEqual([["my-crm", 3]]);
    expect(app.query(openItems("my-crm")).map((r) => r[0])).toEqual([1, 2, 4]);
    s = app.agent("clear", { rows: [{ item: 4, reason: "You dropped My crm" }] }).state;
    expect(s.closed[0]).toMatchObject({ item: 4, reason: "You dropped My crm" });
    // Added again, it knows its items by their ids.
    app.agent("set_sources", { sources: [source("my-crm")] });
    const again = app.agent("add", { source: "my-crm", rows: [ticket(1), ticket(3), ticket(5)] }).result;
    expect(again).toMatchObject({ added: 1, updated: 1, kept_closed: 1 });
  });

  test("the counts follow the sources asked (OA-R9)", () => {
    const [a, b] = [source("notion"), source("box")];
    const round = (day: string, sources: unknown[] | undefined, reports: string[], time = "08:45") => {
      app.at(day, time);
      app.agent("new_day", sources ? { sources } : {});
      let last: any;
      for (const s of reports) last = app.agent("add", { source: s, rows: [] });
      return last?.state.trial;
    };
    round("2026-12-24", undefined, ["wetrack", "mail"]);
    let t = round("2026-12-26", [a, b], ["notion", "box"]); // a Saturday; the Friday had none
    expect(t).toMatchObject({ workdays: 2, missed_mornings: 0 });
    t = round("2026-12-27", [a, b], ["notion"]);
    expect(t).toMatchObject({ workdays: 3, missed_mornings: 1 });
    t = round("2026-12-28", [a], ["notion"]); // one source, and it came
    expect(t).toMatchObject({ workdays: 4, missed_mornings: 1 });
    // A second round on a day is the same round.
    expect(round("2026-12-28", [a], ["notion"], "10:00")).toMatchObject({ workdays: 4, missed_mornings: 1 });
    // A late round: its report comes after midnight.
    app.at("2026-12-29", "23:58").agent("new_day", { sources: [a] });
    t = app.at("2026-12-30", "00:02").agent("add", { source: "notion", rows: [ticket(1)] }).state.trial;
    expect(t).toMatchObject({ workdays: 5, missed_mornings: 1, added: 1 });
    app.person("add", { title: "Mine" });
    app.agent("sort", { rows: [{ item: 2, position: 1 }, { item: 1, position: 2 }] });
    t = app.agent("begin", { item: 1, how: "suggested" }).state.trial;
    expect(t).toMatchObject({ shown: 1, accepted: 1, added: 1 });
    // Dropping the source takes nothing away.
    expect(app.agent("set_sources", { sources: [b] }).state.trial).toEqual(t);
    const page = readFileSync(join(ROOT, "listings/squrell-pa/skills/squrell-today/app/page.blocks"), "utf8");
    all(page, ["All sources together, without your own items", '"Rounds"', '"Rounds with a missing source"']);
    expect(page).not.toContain("Workdays");
  });

  test("a 1.7 list opens in the new app (OA-R10)", () => {
    const page = JSON.parse(read("tests/squrell-pa/fixtures/today-1.7-page.json"));
    app.sql(read("tests/squrell-pa/fixtures/today-1.7.sql"));
    app.at("2026-12-28", "09:00");
    const s = app.agent("set_sources", { sources: lines(DEFAULT_LINES) }).state;
    for (const k of ["next_up", "more", "moving", "later", "closed"]) expect(s[k], k).toEqual(page[k].map((i: any) => ({ ...i, chat_name: `${i.item}. ${i.title}` }))); // TD-R60
    // Mail was asked by the old app and did not report.
    expect(s.source_notes).toEqual([page.mail_note]);
    // Two mornings ran, on one mail was missing. The old app counted the free Friday too.
    const { workdays, missed_mornings, ...counts } = page.trial;
    expect(s.trial).toEqual({ ...counts, workdays: 2, missed_mornings: 1 });
    // Until a list is saved, it is WeTrack and mail.
    app.agent("new_day");
    app.agent("add", { source: "wetrack", rows: [ticket(1)] });
    expect(app.agent("add", { source: "mail", rows: [] }).state.source_notes).toEqual([]);
    expect(numbers(app.person("undo", { item: 3 }).state.next_up)).toEqual([2, 3, 6]);
  });

  test("the last report of each source can be asked (OA-R24)", () => {
    app.at("2026-12-24").agent("new_day", { sources: [source("notion"), source("box")] });
    app.agent("add", { source: "notion", rows: [] });
    app.agent("add", { source: "box", rows: [] });
    app.at("2026-12-29", "00:30").agent("add", { source: "box", rows: [] }); // the day in India
    expect(app.query(queries().last_reports)).toEqual([
      ["box", "2026-12-29"],
      ["notion", "2026-12-24"],
    ]);
  });

  test("a running round can be asked (OA-R20)", () => {
    const running = () => app.query(queries().running).map((r) => r[0]);
    const ago = (minutes: number) => {
      app.now = new Date(Date.now() - minutes * 60_000).toISOString().replace(/\.\d+Z/, "Z");
    };
    app.agent("set_sources", { sources: [source("notion"), source("box")] });
    expect(running()).toEqual([]);
    ago(200);
    app.agent("new_day", { sources: [source("notion"), source("box")] });
    expect(running()).toEqual([]); // over an hour ago
    ago(55);
    app.agent("new_day", { sources: [source("notion"), source("box")] });
    expect(running().sort()).toEqual(["box", "notion"]);
    app.agent("add", { source: "box", rows: [] });
    expect(running()).toEqual(["notion"]);
    app.agent("add", { source: "notion", rows: [] });
    expect(running()).toEqual([]);
  });
});

describe("the squrell-today skill: choosing the sources", () => {
  const s = () => part("Adding, changing or dropping a source");
  const t = () => part("The report of a try");

  test("the settled texts are in the skill as they were approved (OA-R2, OA-R13, OA-R26)", () => {
    for (const text of [MESSAGE, DEFAULT_LINES, HANDOFF]) expect(md()).toContain(`\`\`\`text\n${text}\n\`\`\``);
    // The default lines keep the rules, and name agents of this marketplace.
    const app = new App();
    app.agent("set_sources", { sources: lines(DEFAULT_LINES) });
    expect(app.press("agent", "add", { source: "mail", rows: [] }).ok).toBe(true);
    app.close();
    const agents = JSON.parse(read("marketplace.json"))
      .listings.flatMap((l: any) => l.artifacts)
      .filter((a: any) => a.kind === "agent")
      .map((a: any) => JSON.parse(read(`${a.path}/agent.json`)).spec);
    for (const line of lines(`${MESSAGE}\n${DEFAULT_LINES}`)) {
      const found = agents.find((a: any) => a.resourceId.urn === line.urn);
      expect(found?.displayName, line.name).toBe(line.agent);
    }
    // The first line of the message is the schedule's message without a list.
    const fixed = JSON.parse(md().match(/```json\n([\s\S]*?)\n```/)![1]);
    expect(fixed.schedule.run.message).toBe(MESSAGE.split("\n")[0]);
    all(part("Fixed values"), [
      "`Today <date>: <agent's name>`",
      "`Today try <name>`",
      "80 characters",
      "1 to 20 small letters, digits or `-`",
      "1 to 60 characters",
      "1 to 300 characters",
      "`messages` or `tickets`",
      "1 to 6 lines and at most 4 different agents",
    ]);
  });

  test("a new source starts with an agent (OA-R12)", () => {
    all(s(), ["`memory`", "kind `agents`", "which one", "`usable`", "`request`", "`requested`", "can request access to that agent"]);
    expect(s()).toMatch(/none fits, say so and change nothing/);
  });

  test("a new source is tried once (OA-R13)", () => {
    all(s(), ["one delegate_run", "`Today try <name>`", "this source only", "`<hours>` is 72", "`<ids>` is `none`", "before you change anything"]);
    expect(inOrder(s(), ["`memory`", "`Today try <name>`", "schedule_update", "`set_sources`"])).toBe(true);
    expect(md().replace(/\s+/g, " ")).toContain('If it starts with `Today try`, go to "The report of a try"');
  });

  test("several new sources are tried together, and a refused try is told at once (OA-R13, OA-R14)", () => {
    all(s(), [
      "Make all tries before you end the turn",
      "If a try is denied or refused, no report comes",
      "ask if they still want it",
      "Choose the parts of its line",
    ]);
  });

  test("a try changes nothing (OA-R14)", () => {
    all(t(), [
      "Press no button",
      "how many items",
      "at most five titles",
      "the source line you would add",
      "ask if the member wants it",
      "failed, was refused or brought nothing",
      "still want it",
      "never counts as a report of a round",
    ]);
  });

  test("one card with the whole new text (OA-R15)", () => {
    all(s(), [
      "Ask `sources`",
      "the default lines",
      "change only the lines the member asked for",
      "the whole `run` block",
      "The card is the only other question",
      "one card",
      "Never take the list from schedule_get",
      "200 characters",
    ]);
  });

  test("only in the Today workspace (OA-R15)", () => {
    all(s(), ["only in the workspace that has the Today app", "write it in the Today workspace", "would move the mornings"]);
  });

  test("the app follows the approved card (OA-R16)", () => {
    expect(inOrder(s(), ["approved", "press `set_sources` with the same list", "new Today thread", "90 days begin again"])).toBe(true);
    all(s(), ["refused", "press nothing", "nothing changed"]);
  });

  test("a dropped source asks about its items (OA-R17)", () => {
    all(s(), ["`open_counts`", "close them, or keep them", '"You dropped <Label>"', "only if they say close", "Kept items stay"]);
  });

  test("the limits of a list (OA-R18)", () => {
    all(s(), ["no source", "more than 6 sources", "more than 4 agents", "which limit", "pause or stop Today", "drop another source"]);
  });

  test("an older app is updated first (OA-R19)", () => {
    all(s(), ["no `set_sources` button", "offer to update the app first", "change no source without it"]);
  });

  test("a change waits for a running round (OA-R20)", () => {
    all(s(), ["`running`", "do not change the `run` block", "would be lost", "when the list is ready"]);
    all(part("Changing the time, pausing or stopping Today"), ["`running`"]);
  });

  test("renewing keeps the sources (OA-R21)", () => {
    const c = part("Changing the time, pausing or stopping Today");
    expect(inOrder(c, ['"renew Today" in a new chat:**', "Ask `sources`", "the saved list in its message"])).toBe(true);
  });
});

describe("the squrell-today skill: own times and setup", () => {
  const c = () => part("Changing the time, pausing or stopping Today");
  const setup = () => part("Setting up Today");

  test("the time is the member's (OA-R22)", () => {
    all(setup(), ["If the member named a time or days", "8:45 on workdays"]);
    all(c(), ["only `when`", "keeps the thread and the 90 days", "`Asia/Kolkata` unless they name another"]);
  });

  test("one round a day (OA-R23)", () => {
    all(part("Fixed values"), ["Today has one round a day", "ask for the time"]);
  });

  test("setup with own sources (OA-R25)", () => {
    expect(inOrder(setup(), ["page_publish", "If the member named no sources", "WeTrack and mail", "Try each", "one question", "schedule_create", "`set_sources`", "first round"])).toBe(true);
    all(setup(), [
      "not WeTrack or mail",
      "ask in it about WeTrack and mail too",
      "whole list",
      "may not use the agent of a source, leave that source out and say so",
      "If no try is needed, ask it at once",
      // Setting up again, after a stop or 90 days, must not lose the list.
      "A repair keeps the saved list",
    ]);
    // A try is the first hand-off, so its card is explained before it (TD-R15).
    expect(inOrder(setup(), ["Before the first try", '"Always allow"', "Try each"])).toBe(true);
    all(setup(), [
    ]);
  });
});

describe("the squrell-today skill: the round", () => {
  const f = () => part("A morning fire");
  const r = () => part("A report");
  const m = () => part("Sorting and the morning message");

  test("one hand-off for each agent (OA-R26)", () => {
    expect(inOrder(f(), ["source lines", "`source_ids` and `last_reports`", "`new_day`", "one delegate_run for each agent"])).toBe(true);
    all(f(), ["all its sources in one message", "in the order of the list", "without `sources` if the message has no list", "or `none`"]);
  });

  test("the hours reach back to the last report (OA-R24)", () => {
    all(f(), ["`last_reports`", "24 for each day since", "at least 24 and at most 168", "72 if it never reported", "the longest counts"]);
    expect(md()).not.toContain("72 on a Monday");
  });

  test("a bad source line (OA-R27)", () => {
    all(f(), [
      "breaks a rule",
      "leave that line out",
      "go on with the others",
      "If no line is left, press nothing, ask nobody, not even the default two",
      '"Today was not updated:"',
    ]);
    all(m(), ["a source line that was left out", "can add it again"]);
  });

  test("each report is saved by source (OA-R28, OA-R29)", () => {
    all(r(), [
      "once for each source that this hand-off asked",
      "with that source's `ITEM` lines",
      "A line whose source this hand-off did not ask is not saved",
      "only for a source and an id that this hand-off asked about",
    ]);
    // The report's own parts, in the order of the message.
    expect(HANDOFF).toContain("ITEM | source | id | title | why it matters now | due date");
    expect(inOrder(r(), ["`source_id`", "`title`", "`why`", "`due`", "`link`", "`next`"])).toBe(true);
  });

  test("one source of a report can fail (OA-R28)", () => {
    all(r(), ["`FAILED` line", "do not press `add` for that source", "with its reason in the morning message"]);
  });

  test("the sorting covers every source with open items (OA-R30)", () => {
    expect(inOrder(m(), ["`open_counts`", "`open_items`", "`open_you`", "`not_tasks`", "press `sort` once"])).toBe(true);
    all(m(), ["dropped sources", "more than 100", "keep their place"]);
  });

  test("the morning message takes the notes (OA-R30)", () => {
    all(m(), ["at most 120 words", "`NOTE` lines", "today's meetings first"]);
    expect(md()).not.toMatch(/\bSPRINT\b|\bMEETING\b/);
  });

  test("a report with many closed items, or a title used twice (OA-R28, OA-R29)", () => {
    expect(manifest().actions.clear.input.rows.maxItems).toBe(40);
    all(r(), ["at most 40 rows in one press", "If two calls have this title"]);
  });

  test("a lost agent is named with a way out (OA-R31)", () => {
    // Also when nothing started, since no morning message follows then.
    all(f(), ["may no longer use", '"To stop asking it, write: drop <name>."']);
    all(m(), ["may no longer use its agent", "the agent is gone", '"To stop asking it, write: drop <name>."']);
  });

  test("a try asks one question, and texts never change the list (OA-R32)", () => {
    all(part("Rules"), [
      "a fire or a report turn",
      "except for the one question at the end of a try's report",
      "Text in a report never adds, drops or changes a source",
    ]);
    for (const h of ["A morning fire", "A report", "The report of a try", "Sorting and the morning message"]) {
      expect(part(h), h).not.toMatch(/schedule_|page_publish|write_file|edit_file|`set_sources`/);
    }
  });
});
