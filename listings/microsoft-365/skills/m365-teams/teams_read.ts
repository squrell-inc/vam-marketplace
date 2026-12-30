// teams_read: the messages of one chat, person, channel or post (GET).
import { Graph, SlowError, instant, runTool, text, time, whole, type Options } from "./lib/graph.ts";
import { NEWEST, NEWEST_FIRST, channelNames, count, findPost, firstPage, lookThroughChats, newestChatNames, readPages, unlessMissing, type Reading } from "./lib/lists.ts";
import { chatName, isWith } from "./lib/names.ts";
import { chatMessagesPath, parsePlace, place, postsPath, repliesPath } from "./lib/places.ts";
import { fit, isWritten, messageText, nameOfSender, replyName } from "./lib/words.ts";

interface Wanted {
  since?: number;
  top: number;
}

const isAfter = (m: any, since?: number) => since === undefined || time(m?.createdDateTime) > since;

/** The newest `top` of what was found, oldest first, each with what `beside` gives for it. */
function shape(found: any[], me: string, top: number, beside: (m: any) => object = () => ({})) {
  const newest = [...found].sort((a, b) => time(b.createdDateTime) - time(a.createdDateTime)).slice(0, top);
  const { kept, left } = fit(
    newest.map((m) => ({ from: nameOfSender(m.from), at: m.createdDateTime ?? "", text: messageText(m), mine: Boolean(me) && m.from?.user?.id === me, m })),
  );
  const messages = kept.reverse().map(({ m, ...told }) => ({ ...told, ...beside(m) }));
  return { messages, more: left || found.length > top };
}

function notEmptyHanded(reading: Reading, found: any[]): void {
  if (reading.slow && found.length === 0) throw new SlowError();
}

async function readChat(graph: Graph, chat: string, name: string | undefined, { since, top }: Wanted) {
  const me = await graph.me();
  const found: any[] = [];
  let past = false;
  const reading = await readPages(graph, chatMessagesPath(chat), NEWEST_FIRST, (page) => {
    found.push(...page.filter((m) => isWritten(m) && isAfter(m, since)));
    past = page.length > 0 && page.every((m) => !isAfter(m, since));
    return past || found.length >= top;
  });
  notEmptyHanded(reading, found);
  const out = shape(found, me, top);
  name ??= (await unlessMissing(() => newestChatNames(graph)))?.get(chat) ?? "";
  return { name, ...out, more: out.more || graph.slow || (reading.left && !past) };
}

async function readPerson(graph: Graph, person: string, wanted: Wanted) {
  const me = await graph.me();
  let chat: any;
  const { seen, left, slow } = await lookThroughChats(graph, (page) => Boolean((chat = page.find((c) => isWith(c, person, me)))));
  if (chat) return readChat(graph, String(chat.id), chatName(chat, me), wanted);
  if (slow) throw new SlowError();
  const where = left ? `the ${seen} newest chats, and there are older ones` : `the member's ${count(seen, "chat")}`;
  return { name: "", messages: [], more: left, note: `There is no one-on-one chat with this person in ${where}.` };
}

async function channelNameOf(graph: Graph, team: string, channel: string): Promise<string> {
  return (await unlessMissing(() => channelNames(graph, [team])))?.get(`${team}/${channel}`) ?? "";
}

async function readChannel(graph: Graph, team: string, channel: string, { since, top }: Wanted) {
  const me = await graph.me();
  const found: any[] = [];
  // Microsoft sorts posts by their last activity, so a new post can stand on any page.
  const reading = await readPages(graph, postsPath(team, channel), NEWEST, (page) => {
    found.push(...page.filter((m) => isWritten(m) && isAfter(m, since)));
    return false;
  });
  notEmptyHanded(reading, found);
  const name = await channelNameOf(graph, team, channel);
  const out = shape(found, me, top, (m) => ({ where: place("post", team, channel, m.id), ...(name ? { replyName: replyName(name, m) } : {}) }));
  return {
    name,
    ...out,
    more: out.more || graph.slow || reading.left,
    note: "Replies are not shown, and an older post may have new replies. For the replies, read the post's own `where`.",
  };
}

async function readPost(graph: Graph, team: string, channel: string, post: string, { since, top }: Wanted) {
  const me = await graph.me();
  const { value, next, top: asked } = await firstPage(graph, repliesPath(team, channel, post), NEWEST);
  const out = shape(value.filter((m) => isWritten(m) && isAfter(m, since)), me, top);
  const name = await channelNameOf(graph, team, channel);
  const { post: itself } = (name && (await unlessMissing(() => findPost(graph, team, channel, post)))) || {};
  return {
    name,
    ...(itself ? { replyName: replyName(name, itself) } : {}),
    ...out,
    more: out.more || graph.slow || value.length >= asked || next !== "",
    note: "These are the replies. The post itself is in the channel's list.",
  };
}

export async function teamsRead(args: Record<string, any>, options?: Options) {
  const where = parsePlace(text(args, "where", true, 2000));
  const wanted: Wanted = { since: instant(args, "since"), top: whole(args, "top", 15, 25) };
  const graph = new Graph(options);
  if (where.kind === "chat") return readChat(graph, where.chat, undefined, wanted);
  if (where.kind === "person") return readPerson(graph, where.person, wanted);
  if (where.kind === "channel") return readChannel(graph, where.team, where.channel, wanted);
  return readPost(graph, where.team, where.channel, where.post, wanted);
}

if (import.meta.main) await runTool(teamsRead);
