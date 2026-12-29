// A stand-in for VAM and Microsoft Graph, for the tests of the m365-teams tools. It reads the skill's own manifest
// and refuses every request that the calling tool doesn't declare there, in every test.
import { afterAll, afterEach, beforeAll, beforeEach, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const skill = join(import.meta.dir, "../../listings/microsoft-365/skills/m365-teams");
export const recorded = (name: string) => JSON.parse(readFileSync(join(import.meta.dir, "recorded", name), "utf8"));

export type Seen = { method: string; path: string; query: URLSearchParams; auth: string; body: any };
export type Reply = { status?: number; body?: unknown; headers?: Record<string, string>; delay?: number; cut?: boolean };
export type Route = Reply | ((s: Seen, times: number) => Reply);

export const seen: Seen[] = [];
/** The waits that a tool asked for. They are noted and not slept. */
export const waits: number[] = [];
export const routes: Record<string, Route> = {};
/** What the tool sent without having declared it. */
export const refused: string[] = [];
let tool = "";
/** The tool whose addresses count from now on. */
export const as = (name: string) => void (tool = name);
let server: ReturnType<typeof Bun.serve>;

export const SLOT = /^[A-Za-z0-9][A-Za-z0-9\-_.~:@=]{0,511}$/;

/** Whether the manifest lets this tool send this request, by TM1's rules for exact addresses and slots. */
export function declared(method: string, host: string, pathname: string): boolean {
  const manifest = JSON.parse(readFileSync(join(skill, "manifest.json"), "utf8"));
  const egress = manifest.tools.find((t: any) => t.name === tool)?.egress ?? [];
  const parts = pathname.split("/");
  return egress.some(
    (e: any) =>
      e.host === host &&
      e.methods.includes(method) &&
      e.paths.some((p: string) => {
        const want = p.split("/");
        return want.length === parts.length && want.every((w, i) => (w === "{id}" ? SLOT.test(decodeURIComponent(parts[i])) : w === parts[i]));
      }),
  );
}

/** Starts the stand-in for the tests of one file. */
export function standIn(): void {
  beforeAll(() => {
    server = Bun.serve({
      port: 0,
      async fetch(req) {
        const target = req.headers.get("x-target-url") ?? "";
        const [, host, pathname, query] = target.match(/^https:\/\/([^/]+)(\/[^?]*)\??(.*)$/) ?? [];
        const text = await req.text();
        const s: Seen = {
          method: req.method,
          path: pathname ?? "",
          query: new URLSearchParams(query ?? ""),
          auth: req.headers.get("authorization") ?? "",
          body: text ? JSON.parse(text) : null,
        };
        seen.push(s);
        if (!host || !declared(req.method, host, pathname) || s.auth !== "vamsec_m365_graph") {
          refused.push(`${tool}: ${req.method} ${target}`);
          return new Response("the tool did not declare this request", { status: 403 });
        }
        const key = decodeURIComponent(pathname).replace("/v1.0", "");
        const route = routes[key];
        if (!route) return Response.json({ error: { code: "NotFound", message: `no route ${key}` } }, { status: 404 });
        const r = typeof route === "function" ? route(s, seen.filter((x) => x.path === s.path).length) : route;
        if (r.delay) await Bun.sleep(r.delay);
        if (r.cut) {
          // The status arrives and the rest never does.
          const begun = new ReadableStream({ start: (c) => c.enqueue(new TextEncoder().encode('{"id":')) });
          return new Response(begun, { status: r.status ?? 200 });
        }
        return new Response(typeof r.body === "string" ? r.body : JSON.stringify(r.body ?? {}), {
          status: r.status ?? 200,
          headers: { "Content-Type": "application/json", ...r.headers },
        });
      },
    });
    process.env.VAM_EGRESS_ENDPOINT = `http://127.0.0.1:${server.port}`;
  });
  afterAll(() => server.stop(true));

  beforeEach(() => {
    for (const list of [seen, waits, refused]) list.length = 0;
    for (const key of Object.keys(routes)) delete routes[key];
    routes["/me"] = { body: { id: "u-me" } };
  });
  // TM-R101: no test may leave a request that the manifest doesn't declare.
  afterEach(() => expect(refused).toEqual([]));
}

export const FUNCTIONS: Record<string, string> = {
  teams_chats: "teamsChats",
  teams_read: "teamsRead",
  teams_search: "teamsSearch",
  teams_find: "teamsFind",
  teams_send: "teamsSend",
};
/** Runs one tool, with a shorter time for the reading if `limits` is a number. */
export async function run(name: string, args: Record<string, unknown>, limits: number | Record<string, number> = {}): Promise<any> {
  as(name);
  const m = await import(join(skill, `${name}.ts`));
  return m[FUNCTIONS[name]](args, { ...(typeof limits === "number" ? { limitMs: limits } : limits), sleep: async (ms: number) => void waits.push(ms) });
}
export const lib = (name: string) => import(join(skill, "lib", name));
export const to = (path: string) => seen.filter((s) => decodeURIComponent(s.path) === `/v1.0${path}`);

// ---- builders ------------------------------------------------------------------------------

export const ME = { displayName: "Mia Member", userId: "u-me", email: "mia@example.com", tenantId: "t1" };
export const person = (name: string, id = `u-${name.split(" ")[0].toLowerCase()}`) => ({
  displayName: name,
  userId: id,
  email: `${name.split(" ")[0].toLowerCase()}@example.com`,
  tenantId: "t1",
});
export const at = (minute: number) => new Date(Date.parse("2026-12-20T12:00:00Z") - minute * 60_000).toISOString();
export const chat = (id: string, minute: number, over: Record<string, unknown> = {}) => ({
  id,
  topic: null,
  chatType: "group",
  webUrl: `https://teams.microsoft.com/l/chat/${id}/0`,
  viewpoint: { lastMessageReadDateTime: "2026-12-01T00:00:00Z" },
  lastMessagePreview: {
    createdDateTime: at(minute),
    isDeleted: false,
    messageType: "message",
    body: { contentType: "text", content: `last of ${id}` },
    from: { user: { id: "u-ben", displayName: "Ben Roy" } },
  },
  members: [ME, person("Ben Roy")],
  ...over,
});
export const message = (id: string, minute: number, over: Record<string, unknown> = {}) => ({
  id,
  messageType: "message",
  createdDateTime: at(minute),
  deletedDateTime: null,
  subject: null,
  from: { user: { id: "u-ben", displayName: "Ben Roy" } },
  body: { contentType: "text", content: `words ${id}` },
  attachments: [],
  ...over,
});
export const system = (id: string, minute: number) =>
  message(id, minute, { messageType: "unknownFutureValue", from: null, body: { contentType: "html", content: "<systemEventMessage/>" } });
export const range = (n: number) => Array.from({ length: n }, (_, i) => i);
/** Pages of a list, each naming the next one as Microsoft does. */
export const pages = (all: unknown[][], endless = false): Route => (s) => {
  const n = Number(s.query.get("$skiptoken") ?? 0);
  const more = endless || n + 1 < all.length;
  return {
    body: {
      value: all[Math.min(n, all.length - 1)],
      ...(more ? { "@odata.nextLink": `https://graph.microsoft.com${s.path}?$top=50&$skiptoken=${n + 1}` } : {}),
    },
  };
};
export const CHAT = "chat:19:launch@thread.v2";
export const CHAT_MESSAGES = "/chats/19:launch@thread.v2/messages";
export const CHANNEL = "channel:team-sales/19:offers@thread.tacv2";
export const CHANNEL_MESSAGES = "/teams/team-sales/channels/19:offers@thread.tacv2/messages";
export const TEAMS = {
  "/me/joinedTeams": { body: { value: [{ id: "team-sales", displayName: "Sales" }, { id: "team-it", displayName: "IT" }] } },
  "/teams/team-sales/channels": {
    body: { value: [{ id: "19:general@thread.tacv2", displayName: "General", membershipType: "standard" }, { id: "19:offers@thread.tacv2", displayName: "Offers", membershipType: "standard" }] },
  },
  "/teams/team-it/channels": { body: { value: [{ id: "19:itgeneral@thread.tacv2", displayName: "General" }] } },
};
export const missing = (message = "Missing scope permissions on the request.") => ({ status: 403, body: { error: { code: "Forbidden", message } } });
