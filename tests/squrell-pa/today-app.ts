// Runs the Today app's handler.py on a copy, the way VAM does: one JSON object on stdin, one on
// stdout. The input is first checked against page.json as far as these tests need it.
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const ROOT = join(import.meta.dir, "../..");
export const SKILL_DIR = join(ROOT, "listings/squrell-pa/skills/squrell-today");
export const APP_DIR = join(SKILL_DIR, "app");
export const manifest = () => JSON.parse(readFileSync(join(APP_DIR, "page.json"), "utf8"));

type By = "agent" | "person";
export type Answer = { ok: boolean; result?: any; error?: { code: string; message: string }; state?: any };

export class App {
  dir = mkdtempSync(join(tmpdir(), "today-"));
  now = "2026-12-28T03:15:00Z"; // Monday 28 December, 8:45 in India

  constructor() {
    cpSync(APP_DIR, this.dir, { recursive: true });
  }

  /** Moves the clock to `time` (India time) of `day`. */
  at(day: string, time = "08:45") {
    this.now = new Date(`${day}T${time}:00+05:30`).toISOString().replace(".000Z", "Z");
    return this;
  }

  press(by: By | null, action: string, input: Record<string, unknown> = {}): Answer {
    const req: any = { v: 1, action, input, callId: "c1", now: this.now };
    if (by) req.by = { kind: by, name: by === "agent" ? "Squrell PA" : "Roshan" };
    const run = Bun.spawnSync(["python3", "handler.py"], {
      cwd: this.dir,
      stdin: Buffer.from(JSON.stringify(req)),
      env: { PATH: process.env.PATH ?? "" },
    });
    if (run.exitCode !== 0) throw new Error(`handler exit ${run.exitCode}: ${run.stderr}`);
    return JSON.parse(run.stdout.toString());
  }

  /** A press that must work. */
  agent(action: string, input: Record<string, unknown> = {}) {
    return this.must(this.press("agent", action, input));
  }
  person(action: string, input: Record<string, unknown> = {}) {
    return this.must(this.press("person", action, input));
  }
  private must(a: Answer) {
    if (!a.ok) throw new Error(`refused: ${a.error?.code} ${a.error?.message}`);
    return a;
  }

  /** One read-only query, as `use_app` with `query` answers it: rows as lists. */
  query(sql: string): any[][] {
    const code =
      "import json,sqlite3,sys\n" +
      "db=sqlite3.connect('file:data/today.db?mode=ro',uri=True)\n" +
      "print(json.dumps([list(r) for r in db.execute(sys.stdin.read())]))";
    const run = Bun.spawnSync(["python3", "-c", code], { cwd: this.dir, stdin: Buffer.from(sql) });
    if (run.exitCode !== 0) throw new Error(run.stderr.toString());
    return JSON.parse(run.stdout.toString());
  }

  /** Changes the database behind the app's back, to stand in for an older version of it. */
  sql(script: string) {
    const code = "import sqlite3,sys\ndb=sqlite3.connect('data/today.db')\ndb.executescript(sys.stdin.read())\ndb.commit()";
    const run = Bun.spawnSync(["python3", "-c", code], { cwd: this.dir, stdin: Buffer.from(script) });
    if (run.exitCode !== 0) throw new Error(run.stderr.toString());
  }

  /** Everything the database holds, to prove that a refused press changed nothing. */
  dump(): string {
    return JSON.stringify([
      this.query("SELECT * FROM items ORDER BY item"),
      this.query("SELECT * FROM events ORDER BY id"),
      this.query("SELECT * FROM meta ORDER BY key"),
    ]);
  }

  close() {
    rmSync(this.dir, { recursive: true, force: true });
  }
}

export const ticket = (n: number, more: Record<string, unknown> = {}) => ({
  source_id: `WT-${n}`,
  title: `Ticket ${n}`,
  why: "due soon",
  next: `Answer ticket ${n}`,
  ...more,
});

/** A line of the list of sources, as `new_day` and `set_sources` take it. */
export const source = (name: string, more: Record<string, unknown> = {}) => ({
  name,
  agent: `${name} agent`,
  urn: `urn:vam:agent:example.com/acme/${name}`,
  kind: "tickets",
  look_for: `what waits for me in ${name}`,
  ...more,
});

/** The numbers of the items in one part of the page. */
export const numbers = (rows: any[]) => rows.map((r) => r.item);

// ---- the skill's text

export const md = () => readFileSync(join(SKILL_DIR, "SKILLS.md"), "utf8");

/** The text under one `## ` heading, with runs of spaces read as one space. */
export function part(heading: string): string {
  const text = md();
  const start = text.indexOf(`\n## ${heading}\n`);
  if (start < 0) throw new Error(`SKILLS.md has no "## ${heading}"`);
  const rest = text.slice(start + heading.length + 5);
  const end = rest.search(/\n## /);
  return (end < 0 ? rest : rest.slice(0, end)).replace(/\s+/g, " ");
}

/** The skill's own queries, by the name in the comment on their first line. */
export function queries(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of md().matchAll(/```sql\n-- (\w+)\n([\s\S]*?)\n```/g)) out[m[1]] = m[2];
  return out;
}

/** The question for the open items of one source. */
export const openItems = (source: string) => queries().open_items.replace("<name>", source);

export const inOrder = (text: string, words: string[]) => {
  let at = -1;
  return words.every((w) => (at = text.indexOf(w, at + 1)) >= 0);
};

/** Bytes of an answer as `use_app` counts them. One holds 16 KiB. */
export const size = (rows: unknown) => Buffer.byteLength(JSON.stringify(rows));
export const ANSWER_BYTES = 16 * 1024;
