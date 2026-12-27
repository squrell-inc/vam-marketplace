// The one way to name a person, a chat and a channel. Sending (TM3) will compare these names.

const SHOWN = 5;
/** Microsoft lists at most this many people of a chat here, so with this many there may be more. */
const LISTED = 25;

/** One line, without the spaces and line breaks around and inside a name that could make it look like more. */
export const oneLine = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

export function personName(name: unknown, address?: unknown): string {
  const [n, a] = [oneLine(name), oneLine(address)];
  return n && a ? `${n} (${a})` : n || a;
}

export const channelName = (team: unknown, channel: unknown): string => `${oneLine(team)} > ${oneLine(channel)}`;

const same = (a: unknown, b: unknown) => String(a ?? "").toLowerCase() === String(b ?? "").toLowerCase();

/** The people of a chat without the member, sorted by name. */
export function others(chat: any, me: string): any[] {
  const members = Array.isArray(chat?.members) ? chat.members.filter(Boolean) : [];
  const key = (m: any) => `${personName(m?.displayName)}\n${personName(m?.email)}\n${m?.userId ?? ""}`;
  return members.filter((m: any) => !same(m?.userId, me)).sort((a: any, b: any) => key(a).localeCompare(key(b), "en"));
}

export function chatName(chat: any, me: string): string {
  const people = others(chat, me);
  if (chat?.chatType === "oneOnOne" && people.length > 0) return personName(people[0].displayName, people[0].email);
  // Everyone counts, also someone whose name Microsoft leaves out.
  const names = people.map((m) => oneLine(m?.displayName) || oneLine(m?.email) || "unknown person");
  let list = names.slice(0, SHOWN).join(", ");
  if (chat?.members?.length >= LISTED) list += " and more";
  else if (names.length > SHOWN) list += ` and ${names.length - SHOWN} more`;
  return [oneLine(chat?.topic), list].filter(Boolean).join(": ");
}

/** Whether a one-on-one chat is the one with this person. */
export function isWith(chat: any, person: string, me: string): boolean {
  if (chat?.chatType !== "oneOnOne") return false;
  const people = others(chat, me);
  // The member is in every chat: only a chat with nobody else is "with" the member.
  return same(person, me) ? people.length === 0 : people.some((m) => same(m?.userId, person));
}

/** Letters without case and accents, for looking up a name. */
export const plain = (v: unknown): string => oneLine(v).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Whether every word of the name is somewhere in the texts. */
export function hasWords(name: string, ...texts: unknown[]): boolean {
  const all = texts.map(plain).join(" ");
  return plain(name).split(" ").every((w) => all.includes(w));
}
