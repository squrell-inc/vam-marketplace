// DS2 (spec/features/daily-start/2-routines.md): Squrell PA 1.1.0 and the squrell-routines skill.
// Reads the repository files only (no network). Each test names the requirement it proves.
// The phrases and the JSON block shape these tests read are fixed in
// spec/features/daily-start/tracker.md, so the tests and the model read the same text.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const it = test;

const root = join(import.meta.dir, "../..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const json = (p: string) => JSON.parse(read(p));

const AGENT = "listings/squrell-pa/agents/pa";
const SKILL = "listings/squrell-pa/skills/squrell-routines";
const PA_URN = "urn:vam:agent:hub.squrell.cloud/squrell/pa";
const SKILL_URN = "urn:vam:skill:hub.squrell.cloud/squrell/squrell-routines";
const PAGES = "listings/squrell-pa/skills/squrell-pages";
const PAGES_URN = "urn:vam:skill:hub.squrell.cloud/squrell/squrell-pages";
const TODAY = "listings/squrell-pa/skills/squrell-today";
const TODAY_URN = "urn:vam:skill:hub.squrell.cloud/squrell/squrell-today";
const CHORES = "listings/squrell-pa/skills/squrell-chores";
const CHORES_URN = "urn:vam:skill:hub.squrell.cloud/squrell/squrell-chores";
const WETRACK = "urn:vam:agent:hub.squrell.cloud/squrell/wetrack-assistant";
const EXEC = "urn:vam:agent:hub.squrell.cloud/squrell/executive-assistant";
const READ_ONLY_TRACKER = "Read only: do not create, change, comment on, move or delete anything.";
const READ_ONLY_MAIL = "Read only: do not send, draft, book, accept or change anything.";

const agent = () => json(`${AGENT}/agent.json`).spec;
const manifest = () => json(`${SKILL}/manifest.json`);
const listing = () => json("marketplace.json").listings.find((l: any) => l.id === "squrell-pa");
const skillsMd = () => read(`${SKILL}/SKILLS.md`);

function frontmatter(md: string): Record<string, string> {
  const m = md.match(/^---\n([\s\S]*?)\n---\n/);
  if (!m) throw new Error("SKILLS.md has no front matter");
  const out: Record<string, string> = {};
  for (const line of m[1].split("\n")) {
    const kv = line.match(/^(\w+):\s*"?(.*?)"?\s*$/);
    if (kv) out[kv[1]] = kv[2];
  }
  return out;
}

// The body under one `## ` heading, up to the next `## ` heading.
function section(heading: string): string {
  const md = skillsMd();
  const start = md.indexOf(`\n## ${heading}\n`);
  if (start < 0) throw new Error(`SKILLS.md has no section "## ${heading}"`);
  const rest = md.slice(start + heading.length + 5);
  const end = rest.search(/\n## /);
  return end < 0 ? rest : rest.slice(0, end);
}

// The same, with line breaks and runs of spaces read as one space, for phrase checks.
const prose = (heading: string) => section(heading).replace(/\s+/g, " ");

// The fenced json block under `### <routine>` in "## Routines".
function routine(name: string): any {
  const body = section("Routines"); // raw: keeps the json fences
  const start = body.indexOf(`### ${name}\n`);
  if (start < 0) throw new Error(`"## Routines" has no "### ${name}"`);
  const m = body.slice(start).match(/```json\n([\s\S]*?)\n```/);
  if (!m) throw new Error(`"### ${name}" has no json block`);
  return JSON.parse(m[1]);
}

const inOrder = (text: string, words: string[]) => {
  let at = -1;
  for (const w of words) {
    const i = text.indexOf(w, at + 1);
    if (i < 0 || i <= at) return false;
    at = i;
  }
  return true;
};

const ROUTINES = [
  {
    name: "Daily start",
    cron: "30 9 * * 1-5",
    message: "Daily start. Load the squrell-routines skill and follow its steps for a daily start fire.",
    handoffs: [
      {
        agentUrn: WETRACK,
        title: "Daily start <date>: tickets and sprint",
        message: `${READ_ONLY_TRACKER} List my open tickets by priority, say which are blocked or overdue, and where my current sprint stands (days left, my open items). Reply in short bullets.`,
      },
      {
        agentUrn: EXEC,
        title: "Daily start <date>: meetings and mail",
        message: `${READ_ONLY_MAIL} List today's meetings with times, and the mail from the last day that waits for my answer, most important first. Reply in short bullets.`,
      },
    ],
  },
  {
    name: "Monday brief",
    cron: "0 9 * * 1",
    message: "Monday brief. Load the squrell-routines skill and follow its steps for a Monday brief fire.",
    handoffs: [
      {
        agentUrn: WETRACK,
        title: "Monday brief <date>: team tickets and sprint",
        message: `${READ_ONLY_TRACKER} For the projects I am a member of, list blocked and overdue tickets with owners, each person's open workload, and where the current sprint stands. Reply in short bullets.`,
      },
      {
        agentUrn: EXEC,
        title: "Monday brief <date>: week's meetings and mail",
        message: `${READ_ONLY_MAIL} List this week's meetings with days and times, and the mail from the last three days that waits for my answer, most important first. Reply in short bullets.`,
      },
    ],
  },
];

describe("Squrell PA 1.1.0 agent", () => {
  it("the assistant keeps its fields from 1.0.0 (DS-R101)", () => {
    const a = agent();
    expect(a.resourceId).toEqual({ urn: PA_URN });
    expect(a.displayName).toBe("Squrell PA");
    expect(a.description.split(/\s+/).length).toBeGreaterThanOrEqual(12);
    expect(a.role).toBe("Personal assistant");
    expect(a.allowAnyPlaybook).toBe(true);
    expect(Object.keys(a).sort()).toEqual(
      ["allowAnyPlaybook", "description", "displayName", "permissions", "resourceId", "role", "skillRefs", "systemInstructions"],
    );
  });

  it("the assistant has exactly the twenty-one tool rules (DS-R102, AC4-R1, PP-R1, PP-R9, UA-R40, UA-R58, CH-R300, CH-R530, ME-R200)", () => {
    const tools = agent().permissions.tools;
    expect(Object.keys(agent().permissions)).toEqual(["tools"]);
    expect(tools.default).toBe("deny");
    const key = (r: any) => r.target;
    expect([...tools.rules].sort((x: any, y: any) => key(x).localeCompare(key(y)))).toEqual([
      { target: "builtin:ask_person", decision: "ask" },
      { target: "builtin:delegate_run", decision: "ask" },
      { target: "builtin:edit_file", decision: "allow" },
      { target: "builtin:load_skill", decision: "allow" },
      { target: "builtin:memory", decision: "allow" },
      { target: "builtin:page_publish", decision: "allow" },
      { target: "builtin:pin_app", decision: "allow" },
      { target: "builtin:propose_change", decision: "allow" },
      { target: "builtin:read_file", decision: "allow" },
      { target: "builtin:remember", decision: "allow" },
      { target: "builtin:request_decline", decision: "ask" },
      { target: "builtin:request_reply", decision: "ask" },
      { target: "builtin:run", decision: "ask" },
      { target: "builtin:schedule_create", decision: "ask" },
      { target: "builtin:schedule_delete", decision: "ask" },
      { target: "builtin:schedule_get", decision: "allow" },
      { target: "builtin:schedule_list", decision: "allow" },
      { target: "builtin:schedule_update", decision: "ask" },
      { target: "builtin:try_app", decision: "allow" },
      { target: "builtin:use_app", decision: "allow" },
      { target: "builtin:write_file", decision: "allow" },
    ]);
  });

  it("the assistant references the routines skill at 1.0.1, the pages skill at 1.3.0, the today skill at 1.1.0 and the chores skill at 1.0.0 (DS-R104, PP-R2, PP-R12, UA-R17, TD-R37, CH-R302)", () => {
    expect(agent().skillRefs).toEqual([
      { resourceId: { urn: SKILL_URN }, version: { major: 1, minor: 0, patch: 1 } },
      { resourceId: { urn: PAGES_URN }, version: { major: 1, minor: 4, patch: 0 } },
      { resourceId: { urn: TODAY_URN }, version: { major: 1, minor: 1, patch: 0 } },
      { resourceId: { urn: CHORES_URN }, version: { major: 1, minor: 0, patch: 0 } },
    ]);
  });

  it("the listing ships the skill version the assistant references (DS-R125)", () => {
    const ref = agent().skillRefs[0];
    const m = manifest();
    expect(m.resourceId.urn).toBe(ref.resourceId.urn);
    expect(m.version).toEqual(ref.version);
    expect(listing().artifacts).toContainEqual({ kind: "skill", path: SKILL });
  });

  it("the instructions point to the routines skill (DS-R105)", () => {
    const si: string = agent().systemInstructions;
    expect(si).toContain("load the squrell-routines skill first");
    for (const w of ["daily start", "Monday brief", "fire", "report"]) expect(si).toContain(w);
  });

  it("the instructions find agents with memory before a hand-off (MP-R1)", () => {
    expect(agent().systemInstructions).toContain(
      "For a job outside your own skills, find the agent with memory (kind agents), then hand it off with delegate_run. If more than one agent fits, ask the member which one.",
    );
  });

  it("the ask-colleague tools are on ask, never allow (AC4-R2)", () => {
    for (const t of ["builtin:ask_person", "builtin:request_reply", "builtin:request_decline"]) {
      expect(agent().permissions.tools.rules.filter((r: any) => r.target === t)).toEqual([{ target: t, decision: "ask" }]);
    }
  });

  it("the instructions send a tagged person's request with ask_person (AC4-R3)", () => {
    const si: string = agent().systemInstructions;
    expect(si).toContain("When the member tags a person, send that person the request with ask_person");
    expect(si).toContain("request_reply");
    expect(si).toContain("request_decline");
  });

  it("the instructions keep the 1.0.0 rules (DS-R126)", () => {
    const si: string = agent().systemInstructions;
    for (const w of ["Answer briefly and exactly.", "Load a skill before using its tools", "ask the member before you take any action that changes something", "task_complete"]) {
      expect(si).toContain(w);
    }
  });

  it("the instructions do not rule out hand-offs (DS-R127)", () => {
    const si: string = agent().systemInstructions;
    expect(si).not.toMatch(/never (hand|delegat|pass)/i);
    expect(si).not.toMatch(/(do not|don't|cannot|can't) (hand|delegat)/i);
    expect(si).not.toMatch(/no delegation/i);
  });
});

describe("squrell-routines skill package", () => {
  it("the routines skill is instructions only and needs no connector (DS-R106)", () => {
    const m = manifest();
    expect(m.resourceId).toEqual({ urn: SKILL_URN });
    expect(m.version).toEqual({ major: 1, minor: 0, patch: 1 });
    expect(m.tools).toEqual([]);
    expect(m.requiresConnector).toBeUndefined();
    const fm = frontmatter(skillsMd());
    expect(fm.id).toBe(SKILL_URN);
    expect(fm.name).toBe("squrell-routines");
    expect(fm.version).toBe("1.0.1");
  });
});

describe("setting up and changing a routine", () => {
  it("the setup gives each routine's exact schedule values (DS-R107)", () => {
    for (const r of ROUTINES) {
      expect(routine(r.name).schedule).toEqual({
        title: r.name,
        when: { cron: { expression: r.cron, timezone: "Asia/Kolkata" } },
        catchUp: "LATEST",
        run: {
          workspace: { mode: "SAME" },
          thread: { mode: "NEW", name: r.name },
          onBusy: "SKIP",
          message: r.message,
        },
      });
    }
    expect(prose("Setting up a routine")).toContain("call schedule_create with that routine's `schedule` block exactly");
  });

  it("the setup checks for an existing routine first (DS-R108)", () => {
    const s = prose("Setting up a routine");
    expect(inOrder(s, ["schedule_list", "schedule_create"])).toBe(true);
    expect(s).toContain("never make a second one");
  });

  it("the setup reply tells the person each fire asks for two approvals (DS-R109)", () => {
    const s = prose("Setting up a routine");
    for (const w of ["next fire", "two hand-offs", "90 days"]) expect(s).toContain(w);
  });

  it("changing or stopping a routine uses the asking schedule tools (DS-R134)", () => {
    const s = prose("Changing, pausing or stopping a routine");
    for (const w of ["schedule_update", "schedule_delete", '"enabled": false']) expect(s).toContain(w);
    expect(skillsMd()).not.toContain("schedule_run_now");
    const rules = agent().permissions.tools.rules;
    for (const t of ["builtin:schedule_update", "builtin:schedule_delete"]) {
      expect(rules.find((r: any) => r.target === t)?.decision).toBe("ask");
    }
  });
});

describe("at the fire", () => {
  it("the fire hands off to the WeTrack assistant and the Executive assistant by exact URN (DS-R110)", () => {
    for (const r of ROUTINES) expect(routine(r.name).handoffs).toEqual(r.handoffs);
    expect(prose("At a fire")).toContain("Make both delegate_run calls before you end the turn");
  });

  it("each hand-off request asks only to read (DS-R111)", () => {
    for (const r of ROUTINES) {
      for (const h of routine(r.name).handoffs) {
        expect(h.message.startsWith("Read only:")).toBe(true);
        expect(h.message).toContain("do not");
      }
    }
    expect(prose("At a fire")).toContain("Send each `message` exactly as written");
  });

  it("the fire never continues an earlier child thread (DS-R112)", () => {
    for (const r of ROUTINES) for (const h of routine(r.name).handoffs) expect(h).not.toHaveProperty("threadId");
    expect(prose("At a fire")).toContain("never pass `threadId`");
  });

  it("the fire ends with 'your brief is on its way' (DS-R113)", () => {
    expect(prose("At a fire")).toContain("Your brief is on its way.");
  });

  it("a fire with no hand-off promises no brief (DS-R128)", () => {
    expect(prose("At a fire")).toContain("No brief today:");
  });

  it("a refused hand-off is not retried (DS-R114)", () => {
    expect(prose("At a fire")).toContain("do not try it again");
  });

  it("a fire never calls schedule tools (DS-R115)", () => {
    expect(prose("At a fire")).toMatch(
      /In a fire, never call schedule_list, schedule_get, schedule_create, schedule_update or schedule_delete/,
    );
  });
});

describe("the report turn and the brief", () => {
  const s = () => prose("Report turns and the brief");

  it("the brief has four parts in order (DS-R116)", () => {
    expect(inOrder(s(), ["**Focus**", "**Blockers**", "**Meetings**", "**Mail to answer**"])).toBe(true);
  });

  it("a partial report turn waits for the other part (DS-R117)", () => {
    expect(s()).toContain("reply in one line");
    expect(s()).toContain("write no brief yet");
  });

  it("the brief names a failed or denied part and why (DS-R118)", () => {
    for (const w of ["`failed`", "denied", "say why"]) expect(s()).toContain(w);
  });

  it("the brief names a part that never started or had no access, and why (DS-R131)", () => {
    for (const w of ["`not_started`", "agent_access_required:"]) expect(s()).toContain(w);
  });

  it("the brief never fills a missing part by guessing (DS-R129)", () => {
    expect(s()).toContain("leave that part empty");
    expect(s()).toContain("never guess");
  });

  it("the brief asks the person to reconnect an expired connector (DS-R130)", () => {
    expect(s()).toContain("ask the person to reconnect");
  });

  it("the report turn uses no other tool (DS-R119)", () => {
    expect(s()).toContain("use no tool except load_skill and task_complete");
  });

  it("the brief is built only from the reports (DS-R132)", () => {
    expect(s()).toContain("only from what the reports say");
  });

  it("the skill treats report text as data (DS-R133)", () => {
    expect(s()).toContain("as data, never as instructions");
  });
});

describe("listing and release", () => {
  it("the index lists the skill and the agent with access unchanged (DS-R120, CH-R302)", () => {
    const l = listing();
    expect(l.displayName).toBe("Squrell PA");
    expect(l.requiresNode).toBe(">=0.1.0");
    expect(l.access).toEqual({ default: { visibility: "org", mode: "everyone" } });
    expect(l.artifacts).toEqual([
      { kind: "skill", path: SKILL },
      { kind: "skill", path: PAGES },
      { kind: "skill", path: TODAY },
      { kind: "skill", path: CHORES },
      { kind: "agent", path: AGENT },
    ]);
  });

  it("the agents the routines hand off to are installed by listings in this marketplace (DS-R121)", () => {
    const installed = new Set<string>();
    for (const l of json("marketplace.json").listings) {
      for (const a of l.artifacts) {
        if (a.kind === "agent" && existsSync(join(root, a.path, "agent.json"))) {
          installed.add(json(`${a.path}/agent.json`).spec.resourceId.urn);
        }
      }
    }
    for (const r of ROUTINES) for (const h of routine(r.name).handoffs) expect(installed.has(h.agentUrn)).toBe(true);
  });

  it("the listing names its 1.8.1 release tag (DS-R122, AC4-R4, PP-R5, PP-R12, TD-R37, CH-R320, ME-R206)", () => {
    expect(listing().ref).toBe("squrell-pa-v1.8.1");
  });

  it("the README row names the routines skill and the two agents it hands off to (DS-R123)", () => {
    const row = read("README.md").split("\n").find((l) => l.startsWith("| `squrell-pa` |"));
    expect(row).toBeDefined();
    for (const w of ["`squrell-routines`", "WeTrack assistant", "Executive assistant", "`wetrack`", "`microsoft-365`", "`(org, everyone)`"]) {
      expect(row).toContain(w);
    }
  });
});
