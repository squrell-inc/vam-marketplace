// teams_send: one message to one chat, person, channel or post, as the member. VAM shows a card before it runs. The
// tool then checks that the name on the card is still right, posts once, and says honestly what became of it.
import { Graph, ToolError, failure, good, isGood, runTool, text, time, unreadable, type Answer, type Options } from "./lib/graph.ts";
import { NEWEST, NEWEST_FIRST, channelsOf, count, findPost, firstPage, joinedTeams, lookThroughChats, newest } from "./lib/lists.ts";
import { channelName, chatName, hasMembers, isGuest, isLarge, isWith, oneLine, userName } from "./lib/names.ts";
import { chatMessagesPath, parsePlace, place, postsPath, repliesPath, type Place } from "./lib/places.ts";
import { isWritten, messageText, replyName } from "./lib/words.ts";

/** VAM ends a tool that writes after 60 seconds. All from the start: the reading, the answer to the post, the end. */
export const TIMES = { limitMs: 25_000, postMs: 40_000, endMs: 50_000 };
const BEFORE_LOOKING_MS = 3_000;
const LONGEST_MESSAGE = 4_000;
export const APPROVED_WORDS = "The member approved these words. If this is sent again, use them as they are:";
/** The name of a group has up to 24 people in it. */
const LONGEST_NAME = 10_000;

/** What is in Teams now for a place: its name, and where the message goes. */
interface Target {
  name: string;
  /** The address for the message. For a person without a chat, this makes one. */
  address: () => Promise<string>;
  /** What lists the newest messages there. */
  query: string;
  /** The `where` to read the message, from its id. */
  where: (address: string, id: unknown) => string;
}

const notFound = (looked: string) => new ToolError(`This chat, person or channel was not found (${looked}).`);

/** The first chat for which `fits` holds, or what was looked through. */
async function findChat(graph: Graph, fits: (chat: any) => boolean): Promise<{ chat?: any; looked: string }> {
  let chat: any;
  const { seen, left, slow, why } = await lookThroughChats(graph, (page) => Boolean((chat = page.find(fits))));
  // Not finding a chat because the time is up must not make a new one.
  if (!chat && slow) throw why ?? graph.timeUp();
  return { chat, looked: left ? `the ${seen} newest chats, and there are older ones` : `the member's ${count(seen, "chat")}` };
}

const chatOf = (address: string) => place("chat", decodeURIComponent(address.split("/")[3]));

async function targetOfChat(graph: Graph, id: string): Promise<Target> {
  const me = await graph.me();
  const { chat, looked } = await findChat(graph, (c) => c?.id === id);
  const name = chat ? chatName(chat, me) : "";
  if (!name) throw notFound(looked);
  // A name that can't say who gets the message must not be on a card.
  if (!hasMembers(chat)) throw unreadable();
  if (isLarge(chat) && !oneLine(chat.topic)) {
    throw new ToolError("This group has 25 or more people and no title, so the card can't say which group it is. It needs a title in Teams first.");
  }
  return { name, address: async () => chatMessagesPath(id), query: NEWEST_FIRST, where: chatOf };
}

async function targetOfPerson(graph: Graph, id: string): Promise<Target> {
  const { value } = await graph.page("/v1.0/users", `$filter=${encodeURIComponent(`id eq '${id}'`)}&$select=id,displayName,mail,userPrincipalName`);
  const user = value.find((u) => u?.id === id);
  if (!user) throw notFound("the member's organization");
  const address = async () => {
    const me = await graph.me();
    const { chat, looked } = await findChat(graph, (c) => isWith(c, id, me));
    if (chat) return chatMessagesPath(String(chat.id));
    if (id === me) throw notFound(looked);
    return chatMessagesPath(await makeChat(graph, me, user));
  };
  return { name: userName(user), address, query: NEWEST_FIRST, where: chatOf };
}

/** Microsoft gives the old chat if there is one. */
async function makeChat(graph: Graph, me: string, user: any): Promise<string> {
  const member = (id: string, role: string) => ({
    "@odata.type": "#microsoft.graph.aadUserConversationMember",
    roles: [role],
    "user@odata.bind": `https://graph.microsoft.com/v1.0/users('${id}')`,
  });
  const path = "/v1.0/chats";
  const body = { chatType: "oneOnOne", members: [member(me, "owner"), member(user.id, isGuest(user) ? "guest" : "owner")] };
  const { id } = good(path, await graph.postOnce(path, body));
  if (!place("chat", id)) throw unreadable();
  return id;
}

async function targetOfChannel(graph: Graph, team: string, channel: string): Promise<Target> {
  const teams = await joinedTeams(graph);
  const inTeam = teams.find((t) => t?.id === team);
  if (!inTeam) throw notFound(`the member's ${count(teams.length, "team")}`);
  const channels = await channelsOf(graph, team);
  const found = channels.find((c) => c?.id === channel);
  if (!found) throw notFound(`the ${count(channels.length, "channel")} of ${oneLine(inTeam.displayName)}`);
  return {
    name: channelName(inTeam.displayName, found),
    address: async () => postsPath(team, channel),
    query: NEWEST,
    where: (_, id) => place("post", team, channel, id) || place("channel", team, channel),
  };
}

async function targetOfPost(graph: Graph, team: string, channel: string, id: string): Promise<Target> {
  const { name } = await targetOfChannel(graph, team, channel);
  const { post, slow } = await findPost(graph, team, channel, id);
  if (!post && slow) throw graph.timeUp();
  if (!post) throw new ToolError("This post is not among the newest 200 of the channel. The member can answer it in Teams.");
  return { name: replyName(name, post), address: async () => repliesPath(team, channel, id), query: NEWEST, where: () => place("post", team, channel, id) };
}

function targetOf(graph: Graph, to: Place): Promise<Target> {
  if (to.kind === "chat") return targetOfChat(graph, to.chat);
  if (to.kind === "person") return targetOfPerson(graph, to.person);
  if (to.kind === "channel") return targetOfChannel(graph, to.team, to.channel);
  return targetOfPost(graph, to.team, to.channel, to.post);
}

/** The words as HTML that looks as they were typed. As plain text, Teams is said to drop the line breaks. */
export const asHtml = (words: string): string =>
  words
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\r\n?|\n/g, "<br>")
    .replace(/\t/g, "    ")
    .replace(/ {2,}/g, (spaces) => ` ${"&nbsp;".repeat(spaces.length - 1)}`);

/** VAM refused the request itself, so it never left. The guest sees 502 for that, as for a lost answer. */
const isRefusedByVam = ({ text }: Answer) => /Connection credential refused|effect_journal_unavailable/.test(text);

/** The first message is the member's, has these words, and was written after all that was there before. */
function findOurs(now: any[], before: any[], me: string, content: string): any {
  const words = (m: any) => messageText(m).replace(/\s+/g, " ").trim();
  const ours = words({ body: { contentType: "html", content } });
  const known = new Set(before.map((m) => m.id));
  const last = Math.max(0, ...before.map((m) => time(m.createdDateTime)));
  return now.find((m) => m.from?.user?.id === me && isWritten(m) && !known.has(m.id) && time(m.createdDateTime) > last && words(m) === ours);
}

async function notSent<T>(before: () => Promise<T>): Promise<T> {
  try {
    return await before();
  } catch (e) {
    throw new ToolError(`Not sent. ${e instanceof ToolError ? e.message : `Unexpected failure: ${(e as Error)?.message ?? e}`}`);
  }
}

/** The member may have changed the words on the card. The agent still has its own, so a failure hands on the approved ones. */
export async function teamsSend(args: Record<string, any>, options: Options & Partial<typeof TIMES> = {}) {
  try {
    return await send(args, options);
  } catch (e) {
    const words = args.message;
    if (!(e instanceof ToolError) || typeof words !== "string" || !words.trim() || [...words].length > LONGEST_MESSAGE) throw e;
    throw new ToolError(`${e.message}\n${APPROVED_WORDS}\n${words}`);
  }
}

async function send(args: Record<string, any>, options: Options & Partial<typeof TIMES>) {
  const times = { ...TIMES, ...options };
  const graph = new Graph({ ...options, limitMs: times.limitMs });

  // Until the message is posted, every failure is certain: nothing was sent.
  const { target, message, me, address, before, content } = await notSent(async () => {
    const to = parsePlace(text(args, "to", true, 2000), "to");
    // Only the lines and spaces may differ. The card shows it as it is, so a hidden sign in it must not pass.
    const toName = text(args, "toName", true, LONGEST_NAME).replace(/\s+/g, " ").trim();
    if (!toName) throw new ToolError("'toName' is required.");
    const message = text(args, "message", true, Infinity);
    if (!message.trim()) throw new ToolError("'message' is required.");
    // VAM counts an emoji as one character, and so does this.
    if ([...message].length > LONGEST_MESSAGE) throw new ToolError(`'message' is longer than ${LONGEST_MESSAGE} characters.`);

    const target = await targetOf(graph, to);
    if (target.name !== toName) {
      throw new ToolError(
        `The name is not right. In Teams it is now: ${target.name}. Check with the member that this is who they mean, then call again with this name. They get a new card.`,
      );
    }
    const me = await graph.me();
    const address = await target.address();
    const { value: before } = await newest(graph, address, target.query);
    graph.checkTime();
    graph.runUntil(times.postMs);
    return { target, message, me, address, before, content: asHtml(message) };
  });
  const sent = (m: any) => ({
    sent: true,
    to: target.name,
    message,
    at: m?.createdDateTime ?? "",
    link: m?.webUrl ?? "",
    where: target.where(address, m?.id),
  });

  let answer: Answer | undefined;
  try {
    answer = await graph.postOnce(address, { body: { contentType: "html", content } });
  } catch {
    // No answer: the message may have gone through.
  }
  if (answer && isGood(answer)) return sent(answer.json);
  if (answer && ((answer.status >= 400 && answer.status < 500) || isRefusedByVam(answer))) {
    return notSent(async () => {
      throw failure(address, answer, "write in");
    });
  }

  try {
    graph.runUntil(times.endMs);
    await graph.wait(BEFORE_LOOKING_MS);
    const found = findOurs((await firstPage(graph, address, target.query)).value, before, me, content);
    if (found) return sent(found);
  } catch {
    // The look failed too, so it stays unknown.
  }
  throw new ToolError(
    `The outcome is unknown: the message may have gone through. Ask the member to look in Teams at ${target.name}. Don't send it again before they have looked.`,
  );
}

if (import.meta.main) await runTool(teamsSend);
