// teams_search: words in all chats and channels (POST /v1.0/search/query, a read that Microsoft offers only as POST).
import { Graph, SlowError, ToolError, instant, runTool, text, time, whole, type Options } from "./lib/graph.ts";
import { channelNames, newestChatNames, unlessMissing } from "./lib/lists.ts";
import { personName } from "./lib/names.ts";
import { place } from "./lib/places.ts";
import { fit, plainText } from "./lib/words.ts";

const MATCHES = 25;
const NAMED_TEAMS = 5;
const DAY_MS = 24 * 3600_000;

export function queryString(args: Record<string, any>): string {
  const from = text(args, "from", false, 200).replace(/["\s]+/g, " ").trim();
  const since = instant(args, "since");
  let words = text(args, "query", true, 500).replace(/\s+/g, " ").trim();
  // A quote that isn't closed would take the sender and the day into the words.
  if (words.split('"').length % 2 === 0) words = words.replace(/"/g, " ").replace(/\s+/g, " ").trim();
  if (!words.replace(/["\s]/g, "")) throw new ToolError("'query' needs at least one word.");
  const limits = [];
  if (from) limits.push(`from:"${from}"`);
  // Microsoft knows days only, and not in which zone; the tool looks at the time itself.
  if (since !== undefined) limits.push(`sent>=${new Date(since - DAY_MS).toISOString().slice(0, 10)}`);
  if (limits.length > 0 && /\b(OR|NOT|AND)\b/.test(words)) words = `(${words})`;
  return [words, ...limits].join(" ");
}

/** What the match and its link say about where it was written. */
function origin(resource: any) {
  let link: URL | undefined;
  try {
    link = new URL(resource?.webLink);
  } catch {
    // No link, or one that can't be read.
  }
  const channel = resource?.channelIdentity ?? {};
  return {
    chat: resource?.chatId as string | undefined,
    team: channel.teamId || link?.searchParams.get("groupId"),
    channel: channel.channelId,
    post: resource?.replyToId || link?.searchParams.get("parentMessageId"),
  };
}

/** The `where` of a match, or "" when Microsoft doesn't say enough. */
export function placeOf(resource: any): string {
  const o = origin(resource);
  if (o.chat) return place("chat", o.chat);
  return place("post", o.team, o.channel, o.post) || place("channel", o.team, o.channel);
}

export async function teamsSearch(args: Record<string, any>, options?: Options) {
  const top = whole(args, "top", 10, 25);
  const since = instant(args, "since");
  const request = { entityTypes: ["chatMessage"], query: { queryString: queryString(args) }, from: 0, size: MATCHES };
  const graph = new Graph(options);
  const json = await graph.post("/v1.0/search/query", { requests: [request] });

  const containers: any[] = (json?.value ?? []).flatMap((v: any) => v?.hitsContainers ?? []);
  const found = containers
    .flatMap((c) => c?.hits ?? [])
    .filter((h) => h?.resource && (since === undefined || time(h.resource.createdDateTime) >= since))
    .sort((a, b) => time(b.resource.createdDateTime) - time(a.resource.createdDateTime));
  const { kept, left } = fit(found.slice(0, top).map((h) => ({ text: summary(h.summary), resource: h.resource })));

  const { names, slow } = await namesOf(graph, kept.map((m) => m.resource));
  return {
    messages: kept.map(({ text, resource }) => {
      const where = placeOf(resource);
      const sender = resource.from?.emailAddress;
      return {
        from: personName(sender?.name ?? resource.from?.user?.displayName, sender?.address),
        at: resource.createdDateTime ?? "",
        text,
        ...(where ? { where } : {}),
        chat: names(resource),
        link: resource.webLink ?? "",
      };
    }),
    more: left || slow || found.length > top || containers.some((c) => c?.moreResultsAvailable === true),
  };
}

/** Microsoft marks the words it found with tags, and what it left out with `<ddd/>`. */
const summary = (s: unknown) => plainText(String(s ?? "").replace(/<ddd\s*\/?>/gi, "…"));

/** The names of the chats and channels of these matches. A name that can't be found out is empty. */
async function namesOf(graph: Graph, resources: any[]) {
  let slow = false;
  const ask = (get: () => Promise<Map<string, string>>) =>
    unlessMissing(() =>
      get().catch((e) => {
        slow ||= e instanceof SlowError;
        throw e;
      }),
    );
  const origins = resources.map(origin);
  const chats = origins.some((o) => o.chat) ? await ask(() => newestChatNames(graph)) : undefined;
  const teams = [...new Set(origins.filter((o) => !o.chat && o.team && place("channel", o.team, o.channel)).map((o) => String(o.team)))].slice(0, NAMED_TEAMS);
  const channels = teams.length > 0 ? await ask(() => channelNames(graph, teams)) : undefined;
  const names = (resource: any): string => {
    const o = origin(resource);
    return (o.chat ? chats?.get(o.chat) : channels?.get(`${o.team}/${o.channel}`)) ?? "";
  };
  return { names, slow };
}

if (import.meta.main) await runTool(teamsSearch);
