// A place is what `where` names: a chat, a person, a channel or a post. A tool takes places only from an answer.
import { ToolError } from "./graph.ts";

export type Place =
  | { kind: "chat"; chat: string }
  | { kind: "person"; person: string }
  | { kind: "channel"; team: string; channel: string }
  | { kind: "post"; team: string; channel: string; post: string };

const PARTS: Record<string, number> = { chat: 1, person: 1, channel: 2, post: 3 };
/** What VAM lets into an open part of an address. */
const PART = /^[A-Za-z0-9][A-Za-z0-9\-_.~:@=]{0,511}$/;

/** `kind:part/part`, or "" when a part is missing or could not stand in an address. */
export function place(kind: Place["kind"], ...parts: unknown[]): string {
  return parts.length === PARTS[kind] && parts.every((p) => typeof p === "string" && isPart(p)) ? `${kind}:${parts.join("/")}` : "";
}

const isPart = (p: string) => PART.test(p) && !p.endsWith("\n");

export function parsePlace(where: string, key = "where"): Place {
  const at = where.indexOf(":");
  const kind = where.slice(0, Math.max(at, 0));
  const parts = where.slice(at + 1).split("/");
  if (!Object.hasOwn(PARTS, kind) || !place(kind as Place["kind"], ...parts)) {
    throw new ToolError(`'${key}' is not a place. Take it from an answer of teams_chats, teams_find, teams_search or teams_read.`);
  }
  const [a, b, c] = parts;
  if (kind === "chat") return { kind, chat: a };
  if (kind === "person") return { kind, person: a };
  return kind === "channel" ? { kind, team: a, channel: b } : { kind: "post", team: a, channel: b, post: c };
}

const part = encodeURIComponent;
export const chatMessagesPath = (chat: string) => `/v1.0/chats/${part(chat)}/messages`;
export const channelsPath = (team: string) => `/v1.0/teams/${part(team)}/channels`;
export const postsPath = (team: string, channel: string) => `${channelsPath(team)}/${part(channel)}/messages`;
export const repliesPath = (team: string, channel: string, post: string) => `${postsPath(team, channel)}/${part(post)}/replies`;
