// The Cloudflare listing: connector, skill, agent, playbook and index entry agree with each other.
// Reads the repository files only (no network).
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "../..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const json = (p: string) => JSON.parse(read(p));

const BASE = "listings/cloudflare";
const CONNECTOR_URN = "urn:vam:connector:hub.squrell.cloud/squrell/cloudflare";
const SKILL_URN = "urn:vam:skill:hub.squrell.cloud/squrell/cloudflare-workspace";
const PLAYBOOK_URN = "urn:vam:playbook:hub.squrell.cloud/squrell/dns-change";
const MCP_HOST = "mcp.cloudflare.com";
const MCP_URL = `https://${MCP_HOST}/mcp`;
const READS = ["search", "docs", "whoami"];

const connector = () => json(`${BASE}/connectors/cloudflare/connector.json`);
const agent = () => json(`${BASE}/agents/cloudflare-assistant/agent.json`).spec;
const playbook = () => json(`${BASE}/playbooks/dns-change/playbook.json`).spec;
const manifest = () => json(`${BASE}/skills/cloudflare-workspace/manifest.json`);
const listing = () => json("marketplace.json").listings.find((l: any) => l.id === "cloudflare");

describe("cloudflare connector", () => {
  test("discovers its own client: no client id, no secret, nothing for the admin to enter", () => {
    const c = connector();
    expect(c.urn).toBe(CONNECTOR_URN);
    expect(c.provider.profile).toBe("discover");
    expect(c.provider.clientSecret).toBe("none");
    expect(c.provider.client).toBeUndefined();
    expect(c.provider.endpoints).toBeUndefined();
    expect(c.connection).toEqual({ holder: "user", multiAccount: false, label: "Cloudflare account" });
    expect(c.mcp.url).toBe(MCP_URL);
  });

  test("reads run freely and execute always asks; submit_feedback is not offered", () => {
    const tools = connector().mcp.tools;
    for (const name of READS) {
      const t = tools.find((x: any) => x.remote === name);
      expect(t?.sideEffect).toBe("READ_ONLY");
      expect(t?.default).toBeUndefined();
    }
    expect(tools.find((x: any) => x.remote === "execute")).toEqual({
      remote: "execute",
      sideEffect: "MUTABLE_EXTERNAL",
      default: "ask",
    });
    expect(tools.map((x: any) => x.remote).sort()).toEqual([...READS, "execute"].sort());
  });

  test("the connector test names the MCP host only", () => {
    expect(json(`${BASE}/tests/connector-test.json`).hosts).toEqual([MCP_HOST]);
  });
});

describe("cloudflare agent", () => {
  test("denies by default, allows the reads and asks for execute", () => {
    const rules = agent().permissions.tools;
    expect(rules.default).toBe("deny");
    const decision = (t: string) => rules.rules.find((r: any) => r.target === t)?.decision;
    for (const name of READS) expect(decision(`mcp:${MCP_HOST}/mcp/${name}`)).toBe("allow");
    expect(decision(`mcp:${MCP_HOST}/mcp/execute`)).toBe("ask");
    const mcpTargets = rules.rules.map((r: any) => r.target).filter((t: string) => t.startsWith("mcp:"));
    expect(mcpTargets).toHaveLength(READS.length + 1);
  });

  test("references the skill at the manifest's version and the dns-change playbook", () => {
    const a = agent();
    const m = manifest();
    expect(a.skillRefs).toEqual([{ resourceId: { urn: SKILL_URN }, version: m.version }]);
    expect(a.allowedPlaybookRefs).toEqual([{ resourceId: { urn: PLAYBOOK_URN } }]);
    expect(a.description.trim().split(/\s+/).length).toBeGreaterThanOrEqual(12);
  });
});

describe("cloudflare skill and playbook", () => {
  test("the skill needs the connector and its front matter matches the manifest", () => {
    const m = manifest();
    expect(m.resourceId.urn).toBe(SKILL_URN);
    expect(m.requiresConnector).toBe(CONNECTOR_URN);
    const md = read(`${BASE}/skills/cloudflare-workspace/SKILLS.md`);
    expect(md).toContain(`id: "${SKILL_URN}"`);
    expect(md).toContain(`version: "${m.version.major}.${m.version.minor}.${m.version.patch}"`);
  });

  test("the playbook reads first, asks at a gate, and changes only after approval", () => {
    const p = playbook();
    expect(p.resourceId.urn).toBe(PLAYBOOK_URN);
    expect(p.requires.skills).toEqual([{ resourceId: { urn: SKILL_URN } }]);
    expect(p.steps.map((s: any) => s.id)).toEqual(["read-current", "plan-change", "approve", "apply-change"]);
    const gate = p.steps.find((s: any) => s.id === "approve");
    expect(gate.kind).toBe("STEP_KIND_GATE");
    const apply = p.steps.find((s: any) => s.id === "apply-change");
    expect(apply.after).toEqual(["approve:approved"]);
    expect(apply.evidence.tool).toBe("cloudflare__execute");
  });
});

describe("cloudflare index entry", () => {
  test("lists the four artifacts and the release tag", () => {
    const l = listing();
    expect(l.connector).toBe(CONNECTOR_URN);
    expect(l.ref).toBe("cloudflare-v1.0.0");
    expect(l.artifacts).toEqual([
      { kind: "connector", path: `${BASE}/connectors/cloudflare` },
      { kind: "skill", path: `${BASE}/skills/cloudflare-workspace` },
      { kind: "playbook", path: `${BASE}/playbooks/dns-change` },
      { kind: "agent", path: `${BASE}/agents/cloudflare-assistant` },
    ]);
  });
});
