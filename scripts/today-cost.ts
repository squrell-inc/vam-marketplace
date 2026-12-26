#!/usr/bin/env bun
// What a day of the Today trial costs (spec/features/today/0-trial.md, TD-R36).
//
// Reads only: it lists the runs and shows their receipts with the `vam` CLI, signed in as the
// person whose list it is. It takes the runs of the Today workspace and, through their receipts,
// the runs they handed to other agents. A day is a day in India.
//
// Usage: bun scripts/today-cost.ts <space id of the Today workspace, sp_...>

const INDIA_MS = 5.5 * 60 * 60 * 1000;

type Tally = { runs: number; costMicro: number; unpricedCalls: number; noReceipt: number };
export type Day = { day: string; morning: Tally; person: Tally };

const tally = (): Tally => ({ runs: 0, costMicro: 0, unpricedCalls: 0, noReceipt: 0 });

/** `run-1` from `run-1` or `urn:vam:run:<host>/<org>/run-1`. */
const shortId = (id: string) => id.slice(id.lastIndexOf("/") + 1);

function dayOf(seconds: number): string {
  return new Date(seconds * 1000 + INDIA_MS).toISOString().slice(0, 10);
}

/**
 * Cost for each day. `runs` are the statuses of `vam run ls`, `receiptOf` gives the stored receipt
 * document of a run, or null when it has none.
 *
 * A morning run is one that the schedule started, a job it handed over, or the turn that brings
 * that job's report back. Every other run is the person's: one they started, with its own
 * hand-offs and reports. A handed-over job counts on the day of the run that asked for it.
 */
export function costPerDay(spaceId: string, runs: any[], receiptOf: (id: string) => any | null): Day[] {
  const days = new Map<string, Day>();
  const mine = runs
    .filter((r) => r.spaceId === spaceId)
    .map((r) => ({
      id: shortId(r.runId?.urn ?? ""),
      startedAt: Math.floor(Date.parse(r.startedAt ?? "") / 1000) || 0, // such as 2026-12-28T03:15:00Z
      receipt: receiptOf(r.runId?.urn ?? "")?.receipt ?? null,
    }))
    .sort((a, b) => a.startedAt - b.startedAt);

  // The kind of each run that handed over a job, by the job's run id. A report comes after both.
  const kindOfJob = new Map<string, "morning" | "person">();

  const count = (day: string, kind: "morning" | "person", receipt: any | null) => {
    if (!days.has(day)) days.set(day, { day, morning: tally(), person: tally() });
    const t = days.get(day)![kind];
    t.runs += 1;
    if (!receipt) t.noReceipt += 1;
    t.costMicro += receipt?.metering?.costMicro ?? 0;
    t.unpricedCalls += receipt?.metering?.unpricedCalls ?? 0;
  };

  for (const run of mine) {
    if (run.receipt?.requestDelegate) continue; // counted with the run that asked for it
    const reported = (run.receipt?.requestReports ?? []).map((r: any) => kindOfJob.get(shortId(r.childRunId)));
    const kind = run.receipt?.requestTrigger || reported.includes("morning") ? "morning" : "person";
    const day = dayOf(run.receipt?.startedAt ?? run.startedAt);
    count(day, kind, run.receipt);
    for (const job of run.receipt?.delegations ?? []) {
      kindOfJob.set(shortId(job.childRunId), kind);
      if (job.state === "not_started") continue;
      count(day, kind, receiptOf(job.childRunId)?.receipt ?? null);
    }
  }
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
}

const usd = (micro: number) => (micro / 1e6).toFixed(2);
const some = (n: number, one: string, many: string) => (n ? `${n} ${n === 1 ? one : many}` : "");

/** One line for each day, in US dollars. */
export function render(days: Day[]): string {
  const lines = ["day         morning (runs)   you (runs)       total USD"];
  for (const { day, morning, person } of days) {
    const cell = (t: Tally) => `${usd(t.costMicro)} (${t.runs})`.padEnd(17);
    const notes = [
      some(morning.unpricedCalls + person.unpricedCalls, "call without a price", "calls without a price"),
      some(morning.noReceipt + person.noReceipt, "run without a receipt", "runs without a receipt"),
    ].filter(Boolean);
    const total = usd(morning.costMicro + person.costMicro);
    lines.push(`${day}  ${cell(morning)}${cell(person)}${total}${notes.length ? `   ${notes.join(", ")}` : ""}`);
  }
  return lines.join("\n");
}

/** Runs one reading command of the `vam` CLI and gives its JSON. */
function vam(args: string[]): any {
  const run = Bun.spawnSync(["vam", "--json", ...args], { stderr: "pipe" });
  if (run.exitCode !== 0) throw new Error(`vam ${args.join(" ")}: ${run.stderr.toString().trim()}`);
  return JSON.parse(run.stdout.toString());
}

if (import.meta.main) {
  const space = process.argv[2];
  if (!space?.startsWith("sp_")) {
    console.error("usage: bun scripts/today-cost.ts <space id of the Today workspace, sp_...>");
    process.exit(2);
  }
  const { statuses } = vam(["run", "ls", "--all"]);
  const receiptOf = (id: string) => {
    try {
      return vam(["receipt", "show", id]);
    } catch {
      return null; // still running, or none was made: the table counts it
    }
  };
  console.log(render(costPerDay(space, statuses, receiptOf)));
}
