// The lists that several tools read: the member's chats, teams and channels.
import { Graph, SlowError, TooLargeError, ToolError, type Page } from "./graph.ts";
import { channelName, chatName } from "./names.ts";
import { channelsPath, postsPath } from "./places.ts";
import { isWritten } from "./words.ts";

const PAGE = 50;
const PAGES = 4;
/** How many items to ask for at once when an answer was too large. */
const SMALLER = [12, 4, 1];
const CHATS = `$expand=members,lastMessagePreview&$orderby=${encodeURIComponent("lastMessagePreview/createdDateTime desc")}&$top=${PAGE}`;
export const NEWEST = `$top=${PAGE}`;
/** The messages of a chat can be sorted, those of a channel can't. */
export const NEWEST_FIRST = `$orderby=${encodeURIComponent("createdDateTime desc")}&${NEWEST}`;

/** Where the reading of pages ended. */
export interface Reading {
  seen: number;
  /** There were pages it didn't read. */
  left: boolean;
  /** It ended early: the time was up, or one item alone was too large. */
  slow: boolean;
  /** What to say of that when nothing was found. */
  why?: ToolError;
}

const withTop = (query: string, top: number) => query.replace(/\$top=\d+/, `$top=${top}`);

/** The first page of a list, with as many items as fit into an answer. */
export async function firstPage(graph: Graph, path: string, query: string): Promise<Page & { top: number }> {
  for (let top = graph.fits.get(path) ?? PAGE; ; ) {
    try {
      return { ...(await graph.page(path, withTop(query, top))), top };
    } catch (e) {
      top = shrink(graph, path, top, e);
    }
  }
}

/** The next smaller number of items after an answer that was too large. Any other failure goes on. */
function shrink(graph: Graph, path: string, top: number, e: unknown): number {
  const less = SMALLER.find((n) => n < top);
  if (!(e instanceof TooLargeError) || !less) throw e;
  graph.fits.set(path, less);
  return less;
}

/**
 * Reads at most four pages of 50, or as many items in smaller pages, until `stop` says so. When a later page is too
 * large it begins again with smaller ones, and `stop` gets only what it didn't have. When the time is up it ends and
 * says so, because the caller may have something to give already.
 */
export async function readPages(graph: Graph, path: string, query: string, stop: (page: any[]) => boolean): Promise<Reading> {
  const given: any[] = [];
  let before = new Set<unknown>();
  let seen = 0;
  let next = "";
  let top = PAGE;
  for (let n = 0; n < Math.ceil((PAGE * PAGES) / top) && (n === 0 || next); n++) {
    let page: Page;
    try {
      if (n > 0) page = await graph.page(path, next);
      else ({ top, ...page } = await firstPage(graph, path, query));
    } catch (e) {
      if (e instanceof SlowError) return { seen, left: true, slow: true, why: e };
      if (!(e instanceof TooLargeError)) throw e;
      if (n > 0 && top > 1) {
        shrink(graph, path, top, e);
        before = new Set(given.map((v) => v.id));
        n = -1;
        continue;
      }
      // One item alone is too large, so the list ends before it.
      if (seen > 0) return { seen, left: true, slow: true, why: e };
      throw e;
    }
    const fresh = page.value.filter((v) => !before.has(v.id));
    given.push(...fresh);
    seen += fresh.length;
    next = page.next;
    if (stop(fresh)) break;
  }
  return { seen, left: next !== "", slow: false };
}

/** The newest 50 items, also when they come only in small pages. All of them, or a failure. */
export async function newest(graph: Graph, path: string, query: string): Promise<{ value: any[]; left: boolean }> {
  const value: any[] = [];
  const { left, slow, why } = await readPages(graph, path, query, (page) => {
    value.push(...page);
    return !graph.fits.has(path) || value.length >= PAGE;
  });
  if (slow) throw why ?? new SlowError();
  return { value, left: left || value.length >= PAGE };
}

/** Looks through the member's chats, newest first, at most 200. */
export const lookThroughChats = (graph: Graph, stop: (page: any[]) => boolean): Promise<Reading> => readPages(graph, "/v1.0/chats", CHATS, stop);

export const count = (n: number, what: string): string => `${n} ${what}${n === 1 ? "" : "s"}`;

/** The names of the 50 newest chats by id. */
export async function newestChatNames(graph: Graph): Promise<Map<string, string>> {
  const me = await graph.me();
  const names = new Map<string, string>();
  const { slow, why } = await lookThroughChats(graph, (page) => {
    for (const c of page) names.set(String(c?.id), chatName(c, me));
    return !graph.fits.has("/v1.0/chats") || names.size >= PAGE;
  });
  if (slow && names.size === 0) throw why ?? new SlowError();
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
