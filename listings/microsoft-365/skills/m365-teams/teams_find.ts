// teams_find: a person, team, channel or chat by name (GET).
import { ClosedError, Graph, SlowError, ToolError, runTool, text, type Options } from "./lib/graph.ts";
import { channelsOf, count, joinedTeams, lookThroughChats } from "./lib/lists.ts";
import { channelName, chatName, hasWords, oneLine, others, personName } from "./lib/names.ts";
import { place } from "./lib/places.ts";

const MATCHES = 10;
const TEAMS = 20;

interface Found {
  matches: { name: string; where?: string; channels?: { name: string; where: string }[] }[];
  more: boolean;
  note?: string;
}

const answer = (matches: Found["matches"], left: boolean, notes: string[]): Found => ({
  matches: matches.slice(0, MATCHES),
  more: left || matches.length > MATCHES,
  ...(notes.length > 0 ? { note: notes.join(" ") } : {}),
});

async function findPerson(graph: Graph, name: string): Promise<Found> {
  const value = `'${name.replace(/'/g, "''")}'`;
  const filter = ["displayName", "givenName", "surname", "mail", "userPrincipalName"].map((f) => `startswith(${f},${value})`).join(" or ");
  const page = await graph.page("/v1.0/users", `$filter=${encodeURIComponent(filter)}&$select=id,displayName,mail,userPrincipalName&$top=${MATCHES + 1}`);
  const matches = page.value.map((u) => ({ name: personName(u?.displayName, u?.mail || u?.userPrincipalName), where: place("person", u?.id) }));
  const none = "Nobody in the member's organization has a first, last or full name or an address that starts like this.";
  return answer(matches, page.next !== "", matches.length === 0 ? [none] : []);
}

async function findChat(graph: Graph, name: string): Promise<Found> {
  const me = await graph.me();
  const matches: Found["matches"] = [];
  const { seen, left, slow } = await lookThroughChats(graph, (page) => {
    for (const c of page) {
      const people = others(c, me).flatMap((m) => [m?.displayName, m?.email]);
      if (hasWords(name, c?.topic, ...people)) matches.push({ name: chatName(c, me), where: place("chat", c?.id) });
    }
    return matches.length > MATCHES;
  });
  if (slow && matches.length === 0) throw new SlowError();
  const notes = [];
  if (left) notes.push(`Only the ${seen} newest chats were looked through.`);
  else if (matches.length === 0) notes.push(`None of the member's ${count(seen, "chat")} has this in its title or its people's names.`);
  return answer(matches, left, notes);
}

/** Goes through the channels of these teams. A team that doesn't show them is named and skipped. */
async function goThrough(graph: Graph, teams: any[], visit: (team: any, channels: { name: string; where: string; own: string }[]) => boolean) {
  const closed: string[] = [];
  let seen = 0;
  for (const team of teams) {
    let channels: any[] = [];
    try {
      channels = await channelsOf(graph, String(team.id));
    } catch (e) {
      if (e instanceof SlowError) return { seen, slow: true, closed };
      if (!(e instanceof ClosedError)) throw e;
      closed.push(oneLine(team.displayName));
    }
    seen++;
    const stop = visit(
      team,
      channels.map((c) => ({ name: channelName(team.displayName, c?.displayName), where: place("channel", team.id, c?.id), own: c?.displayName })),
    );
    if (stop) break;
  }
  return { seen, slow: false, closed };
}

const closedNote = (closed: string[]) => (closed.length > 0 ? [`These teams didn't show their channels: ${closed.join(", ")}.`] : []);
/** A team's id stands in an address, so one that couldn't is left out. */
const readable = (teams: any[]) => teams.filter((t) => place("person", t?.id));

async function findTeam(graph: Graph, name: string): Promise<Found> {
  const joined = readable(await joinedTeams(graph));
  const teams = joined.filter((t) => hasWords(name, t.displayName));
  if (teams.length === 0) return answer([], false, [`None of the member's ${count(joined.length, "team")} has this name.`]);
  const matches: Found["matches"] = [];
  const { seen, slow, closed } = await goThrough(graph, teams.slice(0, MATCHES), (team, channels) => {
    matches.push({ name: oneLine(team.displayName), channels: channels.map(({ own, ...c }) => c) });
    return false;
  });
  if (slow && matches.length === 0) throw new SlowError();
  const left = seen < teams.length;
  return answer(matches, left, [...(left ? [`Only ${seen} of ${teams.length} teams with this name are shown.`] : []), ...closedNote(closed)]);
}

async function findChannel(graph: Graph, name: string): Promise<Found> {
  const at = name.indexOf(">");
  const [inTeam, wanted] = at < 0 ? ["", name] : [name.slice(0, at), name.slice(at + 1)];
  if (!wanted.trim()) throw new ToolError("'name' needs the name of a channel, like \"Sales > Offers\" or \"Offers\".");
  const joined = readable(await joinedTeams(graph));
  const teams = joined.filter((t) => hasWords(inTeam, t.displayName));
  if (teams.length === 0) return answer([], false, [`None of the member's ${count(joined.length, "team")} has this name.`]);
  const matches: Found["matches"] = [];
  const { seen, slow, closed } = await goThrough(graph, teams.slice(0, TEAMS), (_, channels) => {
    for (const { own, ...c } of channels) if (hasWords(wanted, own)) matches.push(c);
    return matches.length > MATCHES;
  });
  if (slow && matches.length === 0) throw new SlowError();
  const left = seen < teams.length;
  const notes = [];
  if (left) notes.push(`Only ${seen} of ${teams.length} teams were looked through.`);
  else if (matches.length === 0) notes.push(`No channel in the ${count(teams.length, "team")} looked through has this name.`);
  return answer(matches, left, [...notes, ...closedNote(closed)]);
}

const KINDS: Record<string, (graph: Graph, name: string) => Promise<Found>> = { person: findPerson, team: findTeam, channel: findChannel, chat: findChat };

export async function teamsFind(args: Record<string, any>, options?: Options) {
  const name = oneLine(text(args, "name", true, 100));
  if (name.length < 2) throw new ToolError("'name' needs at least 2 characters.");
  const kind = text(args, "kind", true, 20);
  if (!Object.hasOwn(KINDS, kind)) throw new ToolError("'kind' must be person, team, channel or chat.");
  return KINDS[kind](new Graph(options), name);
}

if (import.meta.main) await runTool(teamsFind);
