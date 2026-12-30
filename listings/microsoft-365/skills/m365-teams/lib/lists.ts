// The lists that several tools read: the member's chats, teams and channels.
import { GatewayError, Graph, SlowError, ToolError } from "./graph.ts";
import { channelName, chatName } from "./names.ts";
import { channelsPath, postsPath } from "./places.ts";
import { isWritten } from "./words.ts";

const PAGE = 50;
const PAGES = 4;
const SMALL_PAGE = 10;
const chats = (expand: string, top: number) => `$expand=${expand}&$orderby=${encodeURIComponent("lastMessagePreview/createdDateTime desc")}&$top=${top}`;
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
export async function readPages(graph: Graph, path: string, query: string, stop: (page: any[]) => boolean, pages = PAGES): Promise<Reading> {
  let seen = 0;
  let next = query;
  for (let n = 0; n < pages && next; n++) {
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

/**
 * Looks through the member's chats, newest first, at most 200. Microsoft can fail with a 502 at a large page of
 * chats with their people, so then it asks for small pages. `orWithoutPeople` asks without the people at last, for
 * a caller that needs them only for a name.
 */
export async function lookThroughChats(graph: Graph, stop: (page: any[]) => boolean, orWithoutPeople = false): Promise<Reading> {
  const ways = [chats("members,lastMessagePreview", PAGE), chats("members,lastMessagePreview", SMALL_PAGE)];
  if (orWithoutPeople) ways.push(chats("lastMessagePreview", PAGE));
  let failed: unknown;
  for (const way of ways) {
    const pages = way.endsWith(`=${SMALL_PAGE}`) ? (PAGE * PAGES) / SMALL_PAGE : PAGES;
    let seen = 0;
    let begun = false;
    const visit = (page: any[]) => {
      begun = true;
      seen += page.length;
      return stop(page);
    };
    try {
      return await readPages(graph, "/v1.0/chats", way, visit, pages);
    } catch (e) {
      if (!(e instanceof GatewayError)) throw e;
      // The pages before this one were given to the caller already. The rest is missing, as when the time is up.
      if (begun) return { seen, left: true, slow: true };
      failed = e;
    }
  }
  throw failed;
}

export const count = (n: number, what: string): string => `${n} ${what}${n === 1 ? "" : "s"}`;

/** The names of the 50 newest chats by id. */
export async function newestChatNames(graph: Graph): Promise<Map<string, string>> {
  const me = await graph.me();
  const names = new Map<string, string>();
  const { slow } = await lookThroughChats(graph, (page) => {
    for (const c of page) names.set(String(c?.id), chatName(c, me));
    return names.size >= PAGE || page.length > SMALL_PAGE;
  });
  if (slow && names.size === 0) throw new SlowError();
  return names;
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
