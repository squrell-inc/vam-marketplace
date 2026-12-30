// teams_chats: the member's chats with their last message, newest first (GET /v1.0/chats).
import { Graph, SlowError, flag, instant, runTool, time, whole, type Options } from "./lib/graph.ts";
import { lookThroughChats } from "./lib/lists.ts";
import { chatName, hasMembers } from "./lib/names.ts";
import { place } from "./lib/places.ts";
import { cut, messageText, nameOfSender } from "./lib/words.ts";

const LAST_TEXT = 280;
const NO_PEOPLE = "(Teams didn't say who is in this chat)";
const KINDS: Record<string, string> = { oneOnOne: "person", meeting: "meeting" };

/** Whether the last message is new to the member, and what to show of it. */
function last(chat: any, me: string) {
  const m = chat.lastMessagePreview;
  const later = time(m.createdDateTime) > time(chat.viewpoint?.lastMessageReadDateTime);
  // A message before a system message or a deleted one could be missed, so there the time alone decides.
  if (m.isDeleted) return { from: nameOfSender(m.from), text: "[deleted]", unread: later };
  if (m.messageType && m.messageType !== "message") return { from: nameOfSender(m.from), text: "[system message]", unread: later };
  return { from: nameOfSender(m.from), text: cut(messageText(m), LAST_TEXT), unread: later && m.from?.user?.id !== me };
}

export async function teamsChats(args: Record<string, any>, options?: Options) {
  const since = instant(args, "since");
  const unreadOnly = flag(args, "unreadOnly");
  const top = whole(args, "top", 10, 20);
  const graph = new Graph(options);
  const me = await graph.me();

  const found: any[] = [];
  let past = false;
  const reading = await lookThroughChats(graph, (page) => {
    for (const c of page) {
      const at = time(c?.lastMessagePreview?.createdDateTime);
      // The list is newest first, and chats without a message come last.
      past = at === 0 || (since !== undefined && at <= since);
      if (!past && (!unreadOnly || last(c, me).unread)) found.push(c);
    }
    return past || found.length > top;
  }, true);
  if (reading.slow && found.length === 0) throw new SlowError();

  found.sort((a, b) => time(b.lastMessagePreview.createdDateTime) - time(a.lastMessagePreview.createdDateTime));
  return {
    chats: found.slice(0, top).map((c) => {
      const { from, text, unread } = last(c, me);
      return {
        where: place("chat", c.id),
        name: chatName(c, me) || (hasMembers(c) ? "" : NO_PEOPLE),
        kind: KINDS[c.chatType] ?? "group",
        lastFrom: from,
        lastText: text,
        lastAt: c.lastMessagePreview.createdDateTime,
        unread,
        link: c.webUrl ?? "",
      };
    }),
    more: found.length > top || (reading.left && !past),
  };
}

if (import.meta.main) await runTool(teamsChats);
