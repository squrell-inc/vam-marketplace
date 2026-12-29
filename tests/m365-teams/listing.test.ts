// TM2 and TM3 (spec/features/assistant/2-teams-read.md, 3-teams-send.md): what the Microsoft 365 listing ships. Reads the repository's files
// only, so these tests prove what an agent may do and is told, not what a model does with it.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "../..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const json = (p: string) => JSON.parse(read(p));
const TEAMS = "listings/microsoft-365/skills/m365-teams";
const MAIL = "listings/microsoft-365/skills/m365-mail";
const spec = read("spec/features/assistant/3-teams-send.md");
const agent = () => json("listings/microsoft-365/agents/executive-assistant/agent.json").spec;
const listing = () => json("marketplace.json").listings.find((l: any) => l.id === "microsoft-365");
const version = (v: any) => `${v.major}.${v.minor}.${v.patch}`;
/** The settled text blocks of the spec, by a word each starts with. */
const block = (start: string) => {
  const found = [...spec.matchAll(/```text\n([\s\S]*?)\n```/g)].map((m) => m[1]).find((t) => t.startsWith(start));
  if (!found) throw new Error(`the spec has no block that starts with ${start}`);
  return found;
};

const V = "/v1.0";
const CHANNELS = ["/me/joinedTeams", "/teams/{id}/channels"];
const GETS: Record<string, string[]> = {
  teams_chats: ["/me", "/chats"],
  teams_read: ["/me", "/chats", ...CHANNELS, "/chats/{id}/messages", "/teams/{id}/channels/{id}/messages", "/teams/{id}/channels/{id}/messages/{id}/replies"],
  teams_search: ["/me", "/chats", ...CHANNELS],
  teams_find: ["/me", "/chats", "/users", ...CHANNELS],
  teams_send: ["/me", "/chats", "/users", ...CHANNELS, "/chats/{id}/messages", "/teams/{id}/channels/{id}/messages", "/teams/{id}/channels/{id}/messages/{id}/replies"],
};
const POSTS: Record<string, string[]> = {
  teams_search: ["/search/query"],
  teams_send: ["/chats", "/chats/{id}/messages", "/teams/{id}/channels/{id}/messages", "/teams/{id}/channels/{id}/messages/{id}/replies"],
};
const INPUTS: Record<string, [properties: string[], required: string[]]> = {
  teams_chats: [["since", "unreadOnly", "top"], []],
  teams_read: [["where", "since", "top"], ["where"]],
  teams_search: [["query", "from", "since", "top"], ["query"]],
  teams_find: [["name", "kind"], ["name", "kind"]],
  teams_send: [["to", "toName", "message"], ["to", "toName", "message"]],
};

describe("the skill", () => {
  test("the five tools have these addresses and the mark (TM-R200)", () => {
    const m = json(`${TEAMS}/manifest.json`);
    expect(m.resourceId.urn).toBe("urn:vam:skill:hub.squrell.cloud/squrell/m365-teams");
    expect(version(m.version)).toBe("1.1.0");
    expect(m.requiresConnector).toBe("urn:vam:connector:hub.squrell.cloud/squrell/microsoft-365");
    expect(m.tools.map((t: any) => t.name)).toEqual(Object.keys(GETS));
    for (const t of m.tools) {
      const sends = t.name === "teams_send";
      expect(t.sideEffect).toBe(sends ? "SIDE_EFFECT_CLASS_MUTABLE_EXTERNAL" : "SIDE_EFFECT_CLASS_READ_ONLY");
      expect(t.approvalRequired).toBe(sends ? true : undefined);
      expect(t.ui).toEqual(sends ? { ask: "send_approval" } : undefined);
      expect(t.effect).toBeUndefined();
      expect(t.bringsOutsideWords).toBe(true);
      expect(existsSync(join(root, TEAMS, t.localExec.entrypoint))).toBe(true);
      const allowed: string[] = [];
      for (const e of t.egress) {
        expect([e.binding, e.host]).toEqual(["graph", "graph.microsoft.com"]);
        expect(e.pathPrefixes).toBeUndefined();
        for (const method of e.methods) for (const p of e.paths) allowed.push(`${method} ${p}`);
      }
      const want = [...GETS[t.name].map((p) => `GET ${V}${p}`), ...(POSTS[t.name] ?? []).map((p) => `POST ${V}${p}`)];
      expect(allowed.sort()).toEqual(want.sort());
      const input = JSON.parse(t.inputSchemaJson);
      expect([Object.keys(input.properties), input.required ?? []]).toEqual(INPUTS[t.name]);
      expect(() => JSON.parse(t.outputSchemaJson)).not.toThrow();
    }
    expect(readdirSync(join(root, TEAMS, "jigs"))).toEqual(["send_approval.json"]);
    expect(readdirSync(join(root, TEAMS)).filter((f) => f.endsWith(".ts")).sort()).toEqual(Object.keys(GETS).map((n) => `${n}.ts`).sort());
  });

  test("only the words can change on the card (TM-R202)", () => {
    const card = json(`${TEAMS}/jigs/send_approval.json`);
    const actions = Object.values<any>(card.nodes).flatMap((n) => (n.props?.action ? [n.props.action] : []));
    expect(actions).toEqual([
      { event: "submit", with: ["message"], set: { decision: "approve" } },
      { event: "submit", with: [], set: { decision: "deny" } },
    ]);
    // `message` is the only thing bound to what a person types.
    expect(card.state).toEqual({ message: "" });
    // From top to bottom: who gets it, the words, the line about channels, and the two buttons.
    const drawn = (id: string): any[] => [card.nodes[id], ...(card.nodes[id].children ?? []).flatMap(drawn)];
    const parts = drawn(card.root).filter((n) => n.type !== "Stack").map((n) => [n.type, n.props.label ?? n.props.text, n.props.value]);
    expect(parts).toEqual([
      ["KeyValue", "To", { $data: "/toName" }],
      ["TextArea", "Message", { $state: "message" }],
      ["Text", "In a channel, everybody who can open it can read this, guests too.", undefined],
      ["Button", "Send", undefined],
      ["Button", "Deny", undefined],
    ]);
    const message = JSON.parse(json(`${TEAMS}/manifest.json`).tools.at(-1).inputSchemaJson).properties.message;
    expect(message).toMatchObject({ type: "string", minLength: 1, maxLength: 4000 });
  });

  test("the skill's text is the approved one", () => {
    const [, head, body] = read(`${TEAMS}/SKILLS.md`).match(/^---\n([\s\S]*?)\n---\n\n# m365-teams\n\n([\s\S]*)$/)!;
    expect(head).toContain('version: "1.1.0"');
    expect(body.trim()).toBe(block("Read the member's own Teams"));
  });

  test("the skill doesn't borrow from another skill", () => {
    for (const f of readdirSync(join(root, TEAMS), { recursive: true }) as string[]) {
      if (f.endsWith(".ts")) expect(read(`${TEAMS}/${f}`)).not.toContain("m365-mail/");
    }
  });
});

describe("the mark on mail (TM-R130)", () => {
  test("only the mail and calendar reads have the mark", () => {
    const m = json(`${MAIL}/manifest.json`);
    expect(version(m.version)).toBe("1.1.0");
    expect(read(`${MAIL}/SKILLS.md`)).toContain('version: "1.1.0"');
    expect(m.tools.filter((t: any) => t.bringsOutsideWords === true).map((t: any) => t.name)).toEqual(["mail_search", "mail_read", "calendar_list"]);
    expect(m.tools.filter((t: any) => "bringsOutsideWords" in t)).toHaveLength(3);
  });
});

describe("the Executive assistant (TM-R201, R230)", () => {
  test("the assistant reads freely and asks every time before it sends", () => {
    const a = agent();
    expect(a.skillRefs.map((r: any) => [r.resourceId.urn.split("/").at(-1), version(r.version)])).toEqual([["m365-mail", "1.1.0"], ["m365-teams", "1.1.0"]]);
    expect(a.permissions.tools.default).toBe("deny");
    const rules = a.permissions.tools.rules.map((r: any) => `${r.decision} ${r.target}`);
    expect(rules.filter((r: string) => r.includes("m365-teams"))).toEqual(
      Object.keys(GETS).map((n) => `${n === "teams_send" ? "askEveryTime" : "allow"} skill:m365-teams/${n}`),
    );
    expect(rules.filter((r: string) => !r.includes("m365-teams"))).toEqual([
      "allow builtin:load_skill", "allow builtin:step_complete", "allow builtin:start_playbook", "allow builtin:memory", "allow builtin:remember",
      "allow skill:m365-mail/mail_search", "allow skill:m365-mail/mail_read", "allow skill:m365-mail/calendar_list",
      "allow skill:m365-mail/calendar_find_slots", "allow skill:m365-mail/mail_draft", "ask skill:m365-mail/mail_send",
      "ask skill:m365-mail/calendar_create_event", "allow builtin:schedule_list", "allow builtin:schedule_get", "ask builtin:schedule_create",
      "ask builtin:schedule_update", "ask builtin:schedule_delete",
    ]);
  });

  test("the assistant's text is the approved one", () => {
    const a = agent();
    expect(spec).toContain(`Description: "${a.description}"`);
    const start = read("spec/features/assistant/2-teams-read.md").match(/Its text begins "([^"]+)"/)![1];
    expect(a.systemInstructions).toStartWith(`${start} Read freely; draft when the wording matters;`);
    expect(a.systemInstructions).toContain(` ${block("Send in Teams only when")} Saving to your own memory is allowed`);
  });
});

describe("the listing (TM-R231, R232)", () => {
  test("the listing ships both skills at the versions the assistant names", () => {
    const l = listing();
    expect(l.ref).toBe("microsoft-365-v1.3.0");
    expect(l.requiresNode).toBe(">=0.1.0");
    expect(l.description).toContain("Teams");
    const skills = l.artifacts.filter((a: any) => a.kind === "skill").map((a: any) => a.path);
    expect(skills).toEqual([MAIL, TEAMS]);
    const named = Object.fromEntries(agent().skillRefs.map((r: any) => [r.resourceId.urn, version(r.version)]));
    for (const s of skills) {
      const m = json(`${s}/manifest.json`);
      expect(named[m.resourceId.urn]).toBe(version(m.version));
    }
    const row = read("README.md").split("\n").find((r) => r.startsWith("| `microsoft-365` |"))!;
    expect(row).toContain("`m365-teams`");
    expect(row).toContain("Teams");
  });

  test("every description says that it sends", () => {
    const row = read("README.md").split("\n").find((r) => r.startsWith("| `microsoft-365` |"))!;
    const head = read(`${TEAMS}/SKILLS.md`).split("\n---\n")[0];
    for (const text of [listing().description, json(`${TEAMS}/manifest.json`).description, head, row, agent().description]) {
      expect(text).toMatch(/send[^.]*Teams|Teams[^.]*send/);
      expect(text).not.toMatch(/nothing is sent|sends nothing/i);
    }
  });

  test("the workflow accepts these two findings", () => {
    const w = read(".github/workflows/validate.yml");
    const words = "a READ_ONLY tool declares an egress method other than GET or HEAD";
    const list = w.match(/ACCEPTED_FINDINGS: \|\n((?: {4}.*\n)+)/)![1].trim().split("\n").map((s) => s.trim());
    expect(list).toEqual([`tool 'calendar_find_slots': ${words}`, `tool 'teams_search': ${words}`]);
    expect(w).not.toContain("$ACCEPTED_FINDING\"");
    const ci = read("README.md").match(/\n## CI\n([\s\S]*?)\n## /)![1];
    for (const s of ["calendar_find_slots", "teams_search", "two accepted warnings"]) expect(ci.replace(/\s+/g, " ")).toContain(s);
    const pinned = w.match(/VAM_COMMIT: ([0-9a-f]{40})/)![1];
    expect(ci).toContain(`\`${pinned.slice(0, 7)}\``);
    expect(pinned).not.toStartWith("19eb9b0");
  });
});
