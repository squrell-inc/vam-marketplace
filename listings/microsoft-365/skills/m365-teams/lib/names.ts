// The one way to name a person, a chat and a channel. teams_send compares these names, so what a name leaves out
// can change without the member seeing it on the card.

/** Microsoft lists at most this many people of a chat here, so with this many there may be more. */
const LISTED = 25;
const OUTSIDE = "outside your company";

/** Control signs, and signs that turn the direction of text. They could make a name look like another. */
const HIDDEN = /[\0-\x08\x0e-\x1f\x7f-\x9f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

/** One line, without the spaces and line breaks around and inside a name that could make it look like more. */
export const oneLine = (v: unknown): string => (typeof v === "string" ? v.replace(HIDDEN, "").replace(/\s+/g, " ").trim() : "");

export function personName(name: unknown, address?: unknown, outside = false): string {
  const [n, a] = [oneLine(name), oneLine(address)];
  const beside = [n && a, outside && OUTSIDE].filter(Boolean).join(", ");
  return beside ? `${n || a} (${beside})` : n || a;
}

/** A guest's account name in the member's company says so. */
export const isGuest = (user: any): boolean => /#EXT#/i.test(String(user?.userPrincipalName ?? ""));

export const userName = (user: any): string => personName(user?.displayName, user?.mail || user?.userPrincipalName, isGuest(user));

export function channelName(team: unknown, channel: any): string {
  const name = `${oneLine(team)} > ${oneLine(channel?.displayName)}`;
  // Microsoft says "unknownFutureValue" for a shared channel unless it is asked in another way.
  const shared = channel?.membershipType === "shared" || channel?.membershipType === "unknownFutureValue";
  return shared ? `${name} (shared channel, some may be ${OUTSIDE})` : name;
}

const same = (a: unknown, b: unknown) => String(a ?? "").toLowerCase() === String(b ?? "").toLowerCase();

/** The people of a chat without the member, sorted by name. */
export function others(chat: any, me: string): any[] {
  const members = Array.isArray(chat?.members) ? chat.members.filter(Boolean) : [];
  const key = (m: any) => `${personName(m?.displayName)}\n${personName(m?.email)}\n${m?.userId ?? ""}`;
  return members.filter((m: any) => !same(m?.userId, me)).sort((a: any, b: any) => key(a).localeCompare(key(b), "en"));
}

/** Whether Microsoft said at all who is in this chat. */
export const hasMembers = (chat: any): boolean => Array.isArray(chat?.members) && chat.members.some(Boolean);

/** Whether Microsoft may have left people of this chat out. */
export const isLarge = (chat: any): boolean => chat?.members?.length >= LISTED;

export function chatName(chat: any, me: string): string {
  const title = oneLine(chat?.topic);
  const titled = (people: string) => [title, people].filter(Boolean).join(": ");
  if (isLarge(chat)) return titled(`${LISTED} or more people, some may be ${OUTSIDE}`);

  const people = others(chat, me);
  const company = chat?.members?.find((m: any) => same(m?.userId, me))?.tenantId;
  const isOutside = (m: any) =>
    (Array.isArray(m?.roles) && m.roles.some((r: unknown) => same(r, "guest"))) || Boolean(company && !same(m?.tenantId, company));
  const unsure = !company && people.length > 0 ? ` (can't tell who is ${OUTSIDE})` : "";
  if (chat?.chatType === "oneOnOne" && people.length > 0) {
    return personName(people[0].displayName, people[0].email, isOutside(people[0])) + unsure;
  }
  // Everyone counts, also someone whose name Microsoft leaves out.
  return titled(people.map((m) => personName(oneLine(m?.displayName) || oneLine(m?.email) || "unknown person", "", isOutside(m))).join(", ")) + unsure;
}

/** Whether a one-on-one chat is the one with this person. */
export function isWith(chat: any, person: string, me: string): boolean {
  if (chat?.chatType !== "oneOnOne") return false;
  const people = others(chat, me);
  // The member is in every chat: only a chat with nobody else is "with" the member.
  return same(person, me) ? hasMembers(chat) && people.length === 0 : people.some((m) => same(m?.userId, person));
}

/** Letters without case and accents, for looking up a name. */
export const plain = (v: unknown): string => oneLine(v).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Whether every word of the name is somewhere in the texts. */
export function hasWords(name: string, ...texts: unknown[]): boolean {
  const all = texts.map(plain).join(" ");
  return plain(name).split(" ").every((w) => all.includes(w));
}
