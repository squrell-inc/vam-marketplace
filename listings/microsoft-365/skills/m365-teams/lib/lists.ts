// The lists that several tools read: the member's chats, teams and channels.
import { Graph, SlowError, ToolError } from "./graph.ts";
import { channelName, chatName } from "./names.ts";
import { channelsPath, postsPath } from "./places.ts";
import { isWritten } from "./words.ts";

const PAGE = 50;
const PAGES = 4;
const CHATS = `$expand=members,lastMessagePreview&$orderby=${encodeURIComponent("lastMessagePreview/createdDateTime desc")}&$top=${PAGE}`;
export const NEWEST = `$top=${PAGE}`;
/** The messages of a chat can be sorted, those of a channel can't. */
export const NEWEST_FIRST = `$orderby=${encodeURIComponent("createdDateTime desc")}&${NEWEST}`;

/** Where the reading of pages ended. */
export interface Reading {
  seen: number;
  /** There were pages it didn't read. */
  left: boolean;
  /** It ended because the time was up. */
  slow: boolean;
}

/**
 * Reads at most four pages, until `stop` says so. When the time is up it ends and says so, because the caller
 * may have something to give already.
 */
export async function readPages(graph: Graph, path: string, query: string, stop: (page: any[]) => boolean): Promise<Reading> {
  let seen = 0;
  let next = query;
  for (let n = 0; n < PAGES && next; n++) {
    let page;
    try {
      page = await graph.page(path, next);
    } catch (e) {
      if (e instanceof SlowError) return { seen, left: true, slow: true };
      throw e;
    }
    seen += page.value.length;
    next = page.next;
    if (stop(page.value)) break;
  }
  return { seen, left: next !== "", slow: false };
}

/** Looks through the member's chats, newest first, at most 200. */
export const lookThroughChats = (graph: Graph, stop: (page: any[]) => boolean): Promise<Reading> => readPages(graph, "/v1.0/chats", CHATS, stop);

export const count = (n: number, what: string): string => `${n} ${what}${n === 1 ? "" : "s"}`;

/** The names of the 50 newest chats by id. */
export async function newestChatNames(graph: Graph): Promise<Map<string, string>> {
  const me = await graph.me();
  const { value } = await graph.page("/v1.0/chats", CHATS);
  return new Map(value.map((c) => [String(c?.id), chatName(c, me)]));
}

/** A list that is short in practice, with the pages it may still have. */
async function whole(graph: Graph, path: string, query = ""): Promise<any[]> {
  const page = await graph.page(path, query);
  const all = page.value;
  for (let n = 1, next = page.next; n < PAGES && next; n++) {
    const more = await graph.page(path, next);
    all.push(...more.value);
    next = more.next;
  }
  return all;
}

export async function joinedTeams(graph: Graph): Promise<any[]> {
  return whole(graph, "/v1.0/me/joinedTeams");
}

export async function channelsOf(graph: Graph, team: string): Promise<any[]> {
  return whole(graph, channelsPath(team), "$select=id,displayName,membershipType");
}

/** A post among the newest 200 of its channel; undefined when it isn't there or was deleted. */
export async function findPost(graph: Graph, team: string, channel: string, post: string): Promise<{ post?: any; slow: boolean }> {
  let found: any;
  const { slow } = await readPages(graph, postsPath(team, channel), NEWEST, (page) => Boolean((found = page.find((m) => m?.id === post))));
  return { post: found && isWritten(found) ? found : undefined, slow };
}

/** The names of these teams' channels, by `team/channel`. A team that shows none is left out. */
export async function channelNames(graph: Graph, teams: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  const joined = await joinedTeams(graph);
  for (const id of teams) {
    const team = joined.find((t) => t?.id === id);
    if (!team) continue;
    const channels = (await unlessMissing(() => channelsOf(graph, id))) ?? [];
    for (const c of channels) names.set(`${id}/${c?.id}`, channelName(team.displayName, c));
  }
  return names;
}

/** For a name beside the answer itself: undefined when Teams doesn't give it. */
export async function unlessMissing<T>(ask: () => Promise<T>): Promise<T | undefined> {
  try {
    return await ask();
  } catch (e) {
    if (e instanceof ToolError) return undefined;
    throw e;
  }
}
