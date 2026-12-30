// TM3 (spec/features/assistant/3-teams-send.md): teams_send against the stand-in. The stand-in refuses every address
// that the tool doesn't declare. The answers are written by hand from Microsoft's documentation.
import { beforeEach, describe, expect, test } from "bun:test";
import {
  type Route, CHANNEL, CHANNEL_MESSAGES, CHAT, CHAT_MESSAGES, ME, TEAMS, at, chat, lib, message, missing, pages, person, range, recorded, routes, run, seen,
  standIn, waits,
} from "./stand-in.ts";

standIn();

const LAUNCH = "Launch: Ana Silva, Ben Roy";
const RAVI = "Ravi Kumar (ravi@example.com)";
const RAVI_MESSAGES = "/chats/19:me_ravi@unq.gbl.spaces/messages";
const POST = "post:team-sales/19:offers@thread.tacv2/1700";
const REPLIES = `${CHANNEL_MESSAGES}/1700/replies`;
const REPLY_NAME = 'Sales > Offers, reply to Ben Roy: "words 1700"';
const NEW_CHAT = "19:me_zoe@unq.gbl.spaces";
const user = (over: Record<string, unknown> = {}) => ({ id: "u-ravi", displayName: "Ravi Kumar", mail: "ravi@example.com", userPrincipalName: "ravi@example.com", ...over });
const mine = (id: string, minute: number, content: string, over: Record<string, unknown> = {}) =>
  message(id, minute, { from: { user: { id: "u-me", displayName: "Mia Member" } }, body: { contentType: "html", content }, ...over });

/** One address that is read and written: what it lists before the send, and what the send gets. */
const place = (before: unknown[], sent: Route = (s) => ({ status: 201, body: mine("new", 0, s.body.body.content, { webUrl: "https://teams/new" }) }), after: unknown[] = before): Route => {
  let posted = false;
  return (s, times) => {
    if (s.method === "GET") return { body: { value: posted ? after : before } };
    posted = true;
    return typeof sent === "function" ? sent(s, times) : sent;
  };
};
const send = (to: string, toName: string, message = "Hello", limits: Record<string, number> = {}) => run("teams_send", { to, toName, message }, limits);
const launch = (words = "Hello", limits: Record<string, number> = {}) => send(CHAT, LAUNCH, words, limits);
const APPROVED = "\nThe member approved these words. If this is sent again, use them as they are:\n";
const wholeFailure = async (sending: Promise<unknown>): Promise<string> => {
  const e = await sending.then((r) => new Error(`it said ${JSON.stringify(r)}`), (x) => x);
  return e.message;
};
/** The text of the failure, without the approved words after it. */
const failed = async (sending: Promise<unknown>) => (await wholeFailure(sending)).split(APPROVED)[0];
const posts = () => seen.filter((s) => s.method === "POST").map((s) => decodeURIComponent(s.path).replace("/v1.0", ""));
const wrong = (name: string) =>
  `Not sent. The name is not right. In Teams it is now: ${name}. Check with the member that this is who they mean, then call again with this name. They get a new card.`;
const unsure = (name: string) =>
  `The outcome is unknown: the message may have gone through. Ask the member to look in Teams at ${name}. Don't send it again before they have looked.`;

beforeEach(() => {
  routes["/chats"] = { body: recorded("chats.json") };
  routes["/users"] = { body: { value: [user()] } };
  Object.assign(routes, TEAMS);
  routes[CHAT_MESSAGES] = place([message("m1", 5)]);
  routes[RAVI_MESSAGES] = place([message("m1", 5)]);
  routes[CHANNEL_MESSAGES] = place([message("1700", 5)]);
  routes[REPLIES] = place([]);
});

describe("before a send (TM-R220 to R223)", () => {
  test("a bad input sends nothing", async () => {
    for (const to of ["", "19:a@thread.v2", "team:abc", "chat:a/b", "chat:a?b", "post:a/b", undefined]) {
      expect(await failed(run("teams_send", { to, toName: LAUNCH, message: "x" })), String(to)).toMatch(/^Not sent\. .*'to'/);
    }
    for (const toName of ["", " \n", undefined, 5]) expect(await failed(run("teams_send", { to: CHAT, toName, message: "x" }))).toMatch(/^Not sent\. .*'toName'/);
    for (const message of ["", " \n\t ", undefined, 5, "x".repeat(4001), "x".repeat(9000)]) expect(await failed(run("teams_send", { to: CHAT, toName: LAUNCH, message }))).toMatch(/^Not sent\. .*'message'/);
    expect(seen).toEqual([]);
    // Signs are counted as VAM counts them on the card, so an emoji is one.
    await launch("🙂".repeat(4000));
    expect(posts()).toEqual([CHAT_MESSAGES]);
  });

  test("a large chat is read in smaller pages before and after", async () => {
    const old = range(30).map((n) => message(`m${n}`, n + 5));
    let sentOne: any;
    routes[CHAT_MESSAGES] = (s) => {
      if (s.method === "POST") {
        sentOne = mine("new", 0, s.body.body.content, { webUrl: "https://teams/new" });
        return { status: 502, body: "" };
      }
      const top = Number(s.query.get("$top"));
      if (top > 4) return { status: 502, body: "response too large for the legacy egress channel; use HTTPS_PROXY" };
      const all = [...(sentOne ? [sentOne] : []), ...old];
      const from = Number(s.query.get("$skiptoken") ?? 0);
      const next = from + top < all.length ? { "@odata.nextLink": `https://graph.microsoft.com${s.path}?$top=${top}&$skiptoken=${from + top}` } : {};
      return { body: { value: all.slice(from, from + top), ...next } };
    };
    expect(await launch()).toMatchObject({ sent: true, link: "https://teams/new" });
    expect(posts()).toEqual([CHAT_MESSAGES]);
    expect(seen.filter((s) => s.method === "GET" && s.path.endsWith("/messages")).map((s) => s.query.get("$top"))).toEqual(["50", "12", ...range(8).map(() => "4"), "4"]);
  });

  test("a failure hands on the words that the member approved", async () => {
    // They may have been changed on the card, and the agent still has its own.
    const words = "Changed on the card\n\n<b> & more";
    expect(await wholeFailure(send(CHAT, "Somebody else", words))).toBe(`${wrong(LAUNCH)}${APPROVED}${words}`);
    routes[CHAT_MESSAGES] = place([], { status: 500, body: {} });
    expect(await wholeFailure(launch(words))).toBe(`${unsure(LAUNCH)}${APPROVED}${words}`);
    routes[CHAT_MESSAGES] = place([], { status: 403, body: { error: { code: "Forbidden", message: "no" } } });
    expect(await wholeFailure(launch(words))).toEndWith(`${APPROVED}${words}`);
    expect(await wholeFailure(launch("x".repeat(4001)))).not.toContain(APPROVED);
    expect(await wholeFailure(launch(" "))).not.toContain(APPROVED);
  });

  test("each kind of place is checked", async () => {
    const cases: [to: string, name: string, address: string, where: string][] = [
      [CHAT, LAUNCH, CHAT_MESSAGES, CHAT],
      ["person:u-ravi", RAVI, RAVI_MESSAGES, "chat:19:me_ravi@unq.gbl.spaces"],
      [CHANNEL, "Sales > Offers", CHANNEL_MESSAGES, "post:team-sales/19:offers@thread.tacv2/new"],
      [POST, REPLY_NAME, REPLIES, POST],
    ];
    for (const [to, name, address, where] of cases) {
      seen.length = 0;
      expect(await failed(send(to, "Somebody else")), to).toBe(wrong(name));
      expect(posts()).toEqual([]);
      seen.length = 0;
      expect(await send(to, name), to).toEqual({ sent: true, to: name, message: "Hello", at: at(0), link: "https://teams/new", where });
      expect(posts()).toEqual([address]);
    }
    // The name may come on more than one line, and nothing else may differ.
    expect((await send(CHAT, ` Launch:\nAna  Silva, Ben Roy `)).to).toBe(LAUNCH);
    for (const name of ["launch: Ana Silva, Ben Roy", "Launch: Ana Silva", "Launch", `${LAUNCH}.`]) expect(await failed(send(CHAT, name))).toBe(wrong(LAUNCH));
    // The card shows the name as it came, so a sign that would turn its text around doesn't pass.
    for (const sign of ["\u202e", "\u200f", "\u0000", "\u200b"]) expect(await failed(send(CHAT, `Launch: ${sign}Ana Silva, Ben Roy`))).toBe(wrong(LAUNCH));
    // A person is looked for by id.
    await send("person:u-ravi", RAVI);
    expect(seen.find((s) => s.path === "/v1.0/users")!.query.get("$filter")).toBe("id eq 'u-ravi'");
  });

  test("somebody joined, left or was swapped", async () => {
    const [first, ...rest] = recorded("chats.json").value;
    const now = async (members: unknown[]) => {
      routes["/chats"] = { body: { value: [{ ...first, members }, ...rest] } };
      return failed(launch());
    };
    expect(await now([ME, person("Ana Silva"), person("Ben Roy"), person("Cy Low")])).toBe(wrong("Launch: Ana Silva, Ben Roy, Cy Low"));
    expect(await now([ME, person("Ana Silva")])).toBe(wrong("Launch: Ana Silva"));
    expect(await now([ME, person("Ana Silva"), person("Cy Low")])).toBe(wrong("Launch: Ana Silva, Cy Low"));
    expect(await now([ME, person("Ana Silva"), { ...person("Ben Roy"), tenantId: "t2" }])).toBe(wrong("Launch: Ana Silva, Ben Roy (outside your company)"));
    expect(posts()).toEqual([]);
  });

  test("the sixth person counts too", async () => {
    const people = range(6).map((i) => person(`P${i} X`, `u-${i}`));
    const named = "P0 X, P1 X, P2 X, P3 X, P4 X, P5 X";
    routes["/chats"] = { body: { value: [chat("19:launch@thread.v2", 1, { members: [ME, ...people] })] } };
    expect((await send(CHAT, named)).sent).toBe(true);
    routes["/chats"] = { body: { value: [chat("19:launch@thread.v2", 1, { members: [ME, ...people.slice(0, 5), person("Zed X", "u-zed")] })] } };
    expect(await failed(send(CHAT, named))).toBe(wrong("P0 X, P1 X, P2 X, P3 X, P4 X, Zed X"));
  });

  test("not found is not sent", async () => {
    const lost = (looked: string) => `Not sent. This chat, person or channel was not found (${looked}).`;
    expect(await failed(send("chat:19:gone@thread.v2", LAUNCH))).toBe(lost("the member's 3 chats"));
    routes["/users"] = { body: { value: [] } };
    expect(await failed(send("person:u-zoe", "Zoe"))).toBe(lost("the member's organization"));
    // An answer about somebody else is not this person.
    routes["/users"] = { body: { value: [user()] } };
    expect(await failed(send("person:u-zoe", RAVI))).toBe(lost("the member's organization"));
    expect(await failed(send("channel:team-x/19:offers@thread.tacv2", "Sales > Offers"))).toBe(lost("the member's 2 teams"));
    expect(await failed(send("channel:team-sales/19:x@thread.tacv2", "Sales > Offers"))).toBe(lost("the 2 channels of Sales"));
    routes[CHANNEL_MESSAGES] = pages([range(50).map((i) => message(`p${i}`, i))], true);
    expect(await failed(send(POST, REPLY_NAME))).toBe("Not sent. This post is not among the newest 200 of the channel. The member can answer it in Teams.");
    // Without a list of people the name can't say who gets it.
    for (const members of [undefined, null, [], [null]]) {
      routes["/chats"] = { body: { value: [chat("19:launch@thread.v2", 1, { topic: "Launch", members })] } };
      expect(await failed(send(CHAT, "Launch"))).toStartWith("Not sent. Microsoft Graph answered with something that can't be read.");
    }
    routes["/chats"] = pages([range(50).map((i) => chat(`19:c${i}@thread.v2`, i))], true);
    expect(await failed(launch())).toBe(lost("the 200 newest chats, and there are older ones"));
    expect(posts()).toEqual([]);
  });

  test("a large group without a title", async () => {
    const members = [ME, ...range(24).map((i) => person(`P${i} X`, `u-${i}`))];
    const name = "25 or more people, some may be outside your company";
    routes["/chats"] = { body: { value: [chat("19:launch@thread.v2", 1, { members })] } };
    expect(await failed(send(CHAT, name))).toBe(
      "Not sent. This group has 25 or more people and no title, so the card can't say which group it is. It needs a title in Teams first.",
    );
    routes["/chats"] = { body: { value: [chat("19:launch@thread.v2", 1, { members, topic: "Launch" })] } };
    expect((await send(CHAT, `Launch: ${name}`)).sent).toBe(true);
    expect(posts()).toEqual([CHAT_MESSAGES]);
  });

  test("every failure before the post says not sent", async () => {
    const reads: [to: string, name: string, address: string][] = [
      [CHAT, LAUNCH, "/me"], [CHAT, LAUNCH, "/chats"], [CHAT, LAUNCH, CHAT_MESSAGES], ["person:u-ravi", RAVI, "/users"], ["person:u-ravi", RAVI, "/chats"],
      [CHANNEL, "Sales > Offers", "/me/joinedTeams"], [CHANNEL, "Sales > Offers", "/teams/team-sales/channels"], [CHANNEL, "Sales > Offers", CHANNEL_MESSAGES],
      [POST, REPLY_NAME, CHANNEL_MESSAGES], [POST, REPLY_NAME, REPLIES],
    ];
    const failures: [Route, string][] = [
      [missing(), "Not sent. Reconnect Microsoft 365"],
      [{ status: 429, headers: { "Retry-After": "11" }, body: {} }, "Not sent. Teams is busy. Try again in 11 seconds."],
      [{ status: 503, body: {} }, "Not sent. Teams is busy. Try again in a minute."],
      [{ status: 500, body: { error: { code: "x", message: "y" } } }, "Not sent. Microsoft Graph answered 500 (x: y)"],
      [{ status: 502, body: "Bad Gateway: dns" }, "Not sent. Microsoft Graph answered 502 (Bad Gateway: dns)"],
      [{ body: "<html>" }, "Not sent. Microsoft Graph answered with something that can't be read."],
      [{ delay: 400, body: {} }, "Not sent. Teams took too long to answer."],
    ];
    for (const [to, name, address] of reads) {
      for (const [route, words] of failures) {
        const before = routes[address];
        routes[address] = route;
        const limits: Record<string, number> = "delay" in route ? { limitMs: 200 } : {};
        expect(await failed(send(to, name, "Hello", limits)), `${to} ${address}`).toStartWith(words);
        routes[address] = before;
      }
    }
    expect(posts()).toEqual([]);
  });
});

describe("a person (TM-R222)", () => {
  const zoe = user({ id: "u-zoe", displayName: "Zoe Zan", mail: "zoe@example.com" });
  const ZOE = "Zoe Zan (zoe@example.com)";
  /** The list of chats, and the making of one. */
  const chats = (made: Route = { status: 201, body: { id: NEW_CHAT, chatType: "oneOnOne" } }): Route => (s, times) =>
    s.method === "GET" ? { body: recorded("chats.json") } : typeof made === "function" ? made(s, times) : made;
  beforeEach(() => {
    routes["/users"] = { body: { value: [zoe] } };
    routes["/chats"] = chats();
    routes[`/chats/${NEW_CHAT}/messages`] = place([]);
  });

  test("an old chat is used", async () => {
    routes["/users"] = { body: { value: [user()] } };
    await send("person:u-ravi", RAVI);
    expect(posts()).toEqual([RAVI_MESSAGES]);
  });

  test("the member's own chat is never made", async () => {
    routes["/users"] = { body: { value: [user({ id: "u-me", displayName: "Mia Member", mail: "mia@example.com" })] } };
    const me = "Mia Member (mia@example.com)";
    expect(await failed(send("person:u-me", me))).toBe("Not sent. This chat, person or channel was not found (the member's 3 chats).");
    routes["/chats"] = { body: { value: [chat("19:launch@thread.v2", 1, { chatType: "oneOnOne", members: null })] } };
    expect(await failed(send("person:u-me", me))).toStartWith("Not sent. This chat, person or channel was not found");
    expect(posts()).toEqual([]);
    routes["/chats"] = { body: { value: [chat("19:launch@thread.v2", 1, { chatType: "oneOnOne", members: [ME] })] } };
    expect((await send("person:u-me", me)).sent).toBe(true);
  });

  test("a first message makes the chat, then sends", async () => {
    expect(await send("person:u-zoe", ZOE)).toMatchObject({ sent: true, to: ZOE, where: `chat:${NEW_CHAT}` });
    expect(posts()).toEqual(["/chats", `/chats/${NEW_CHAT}/messages`]);
    const member = (id: string, role: string) => ({
      "@odata.type": "#microsoft.graph.aadUserConversationMember",
      roles: [role],
      "user@odata.bind": `https://graph.microsoft.com/v1.0/users('${id}')`,
    });
    expect(seen.find((s) => s.method === "POST")!.body).toEqual({ chatType: "oneOnOne", members: [member("u-me", "owner"), member("u-zoe", "owner")] });
  });

  test("a wrong name makes no chat", async () => {
    expect(await failed(send("person:u-zoe", "Zoe Zan"))).toBe(wrong(ZOE));
    expect(posts()).toEqual([]);
  });

  test("a guest gets the guest role", async () => {
    routes["/users"] = { body: { value: [user({ id: "u-zoe", displayName: "Zoe Zan", mail: "zoe@x.com", userPrincipalName: "zoe_x.com#EXT#@example.onmicrosoft.com" })] } };
    await send("person:u-zoe", "Zoe Zan (zoe@x.com, outside your company)");
    expect(seen.find((s) => s.method === "POST")!.body.members.map((m: any) => m.roles)).toEqual([["owner"], ["guest"]]);
  });

  test("a chat that isn't made is not sent, and is asked for once", async () => {
    const cases: [Route, string][] = [
      [missing(), "Not sent. Reconnect Microsoft 365"],
      [{ status: 429, headers: { "Retry-After": "4" }, body: {} }, "Not sent. Teams is busy. Try again in 4 seconds."],
      [{ status: 400, body: { error: { code: "BadRequest", message: "no" } } }, "Not sent. Microsoft Graph answered 400 (BadRequest: no)"],
      [{ status: 502, body: "Bad Gateway: reset" }, "Not sent. Microsoft Graph answered 502"],
      [{ status: 201, body: "{}" }, "Not sent. Microsoft Graph answered with something that can't be read."],
      [{ delay: 500, body: {} }, "Not sent. Teams took too long to answer."],
    ];
    for (const [made, words] of cases) {
      seen.length = 0;
      routes["/chats"] = chats(made);
      expect(await failed(send("person:u-zoe", ZOE, "Hello", { limitMs: 300 }))).toStartWith(words);
      expect(posts()).toEqual(["/chats"]);
    }
  });
});

describe("the send (TM-R224 to R227)", () => {
  test("the words arrive as typed", async () => {
    const typed = "a < b & c > d\n\nTwo  spaces,   three\r\n\tand a tab <b>&nbsp;</b>";
    const out = await launch(typed);
    const body = seen.find((s) => s.method === "POST")!.body;
    expect(body).toEqual({
      body: {
        contentType: "html",
        content:
          "a &lt; b &amp; c &gt; d<br><br>Two &nbsp;spaces, &nbsp;&nbsp;three<br> &nbsp;&nbsp;&nbsp;and a tab &lt;b&gt;&amp;nbsp;&lt;/b&gt;",
      },
    });
    expect(out.message).toBe(typed);
    const { plainText } = await lib("words.ts");
    expect(plainText(body.body.content)).toContain("a < b & c > d\n\nTwo  spaces,   three\n");
  });

  test("a busy Teams gets one post", async () => {
    routes[CHAT_MESSAGES] = place([], { status: 429, headers: { "Retry-After": "3" }, body: {} });
    expect(await failed(launch())).toBe("Not sent. Teams is busy. Try again in 3 seconds.");
    routes[CHAT_MESSAGES] = place([], { status: 429, body: {} });
    expect(await failed(launch())).toBe("Not sent. Teams is busy. Try again in a minute.");
    expect(posts()).toHaveLength(2);
    // These two don't say whether it worked.
    for (const status of [503, 504]) {
      seen.length = 0;
      routes[CHAT_MESSAGES] = place([], { status, headers: { "Retry-After": "1" }, body: {} });
      expect(await failed(launch())).toBe(unsure(LAUNCH));
      expect(posts()).toHaveLength(1);
    }
  });

  test("what each answer means", async () => {
    const graph = (message: string, code = "Forbidden") => ({ error: { code, message } });
    const cases: [Route, string][] = [
      [{ status: 403, body: graph("You were removed. " + "x".repeat(300)) }, `Not sent. You can't write in this chat or channel, or it is gone. Microsoft said: You were removed. ${"x".repeat(182)}`],
      [{ status: 404, body: graph("No thread", "NotFound") }, "Not sent. You can't write in this chat or channel, or it is gone. Microsoft said: No thread"],
      [missing(), "Not sent. Reconnect Microsoft 365 to use Teams."],
      [{ status: 400, body: graph("Bad words", "BadRequest") }, "Not sent. Microsoft Graph answered 400 (BadRequest: Bad words)"],
      [{ status: 401, body: graph("Expired", "InvalidAuthenticationToken") }, "Not sent. Microsoft Graph answered 401"],
      [{ status: 403, body: "microsoft-365 is not enabled on this node" }, "Not sent. Microsoft Graph answered 403 (microsoft-365 is not enabled on this node)"],
      [{ status: 502, body: "Bad Gateway: Connection credential refused: outside the declared shape (x)" }, "Not sent. Microsoft Graph answered 502 (Bad Gateway: Connection credential refused"],
      [{ status: 502, body: "Bad Gateway: effect_journal_unavailable: try later" }, "Not sent. Microsoft Graph answered 502 (Bad Gateway: effect_journal_unavailable"],
      [{ status: 500, body: graph("boom", "x") }, unsure(LAUNCH)],
      [{ status: 502, body: "Bad Gateway: connection closed" }, unsure(LAUNCH)],
      [{ status: 302, headers: { Location: "/elsewhere" }, body: "" }, unsure(LAUNCH)],
      [{ status: 307, headers: { Location: "/elsewhere" }, body: "" }, unsure(LAUNCH)],
    ];
    for (const [answer, words] of cases) {
      seen.length = 0;
      routes[CHAT_MESSAGES] = place([message("m1", 5)], answer);
      expect(await failed(launch())).toStartWith(words);
      expect(posts()).toEqual([CHAT_MESSAGES]);
    }
    routes[CHAT_MESSAGES] = place([], { status: 201, cut: true });
    expect(await launch("Hello", { postMs: 300 })).toMatchObject({ sent: true, at: "" });
    routes[CHAT_MESSAGES] = place([], { status: 400, cut: true });
    expect(await failed(launch("Hello", { postMs: 300 }))).toStartWith("Not sent. Microsoft Graph answered 400");
    // Microsoft took it, whatever else it says.
    for (const body of ["", "<html>", "{}", "null"]) {
      routes[CHAT_MESSAGES] = place([], { status: 201, body });
      expect(await launch()).toEqual({ sent: true, to: LAUNCH, message: "Hello", at: "", link: "", where: CHAT });
      routes[CHANNEL_MESSAGES] = place([], { status: 201, body });
      expect((await send(CHANNEL, "Sales > Offers")).where).toBe(CHANNEL);
    }
  });

  test("a lost answer is looked up", async () => {
    const lost = { status: 502, body: "Bad Gateway: connection closed" };
    const typed = "a < b\n\nTwo  spaces";
    // Teams may write the same words in its own way.
    routes[CHAT_MESSAGES] = place([message("m1", 5)], lost, [mine("m2", 1, "<p>a &lt; b</p><p>&nbsp;</p><p>Two spaces</p>", { webUrl: "https://teams/m2" }), message("m1", 5)]);
    expect(await launch(typed)).toEqual({ sent: true, to: LAUNCH, message: typed, at: at(1), link: "https://teams/m2", where: CHAT });
    expect(waits).toEqual([3000]);
    routes[CHANNEL_MESSAGES] = place([message("1700", 5)], lost, [mine("p2", 1, "Hello"), message("1700", 5)]);
    expect((await send(CHANNEL, "Sales > Offers")).where).toBe("post:team-sales/19:offers@thread.tacv2/p2");
    routes[CHANNEL_MESSAGES] = place([message("1700", 5)]);
    routes[REPLIES] = place([], lost, [mine("r2", 1, "Hello")]);
    expect((await send(POST, REPLY_NAME)).where).toBe(POST);
    expect(posts()).toHaveLength(3);
  });

  test("an older message with the same words is not this one", async () => {
    const lost = { status: 502, body: "Bad Gateway: connection closed" };
    const cases: [before: unknown[], after: unknown[]][] = [
      // It was there before.
      [[mine("m0", 5, "Hello")], [mine("m0", 5, "Hello")]],
      // An old post that a new reply moved up wasn't on the list, but is older than what was.
      [[message("m1", 5)], [mine("old", 90, "Hello"), message("m1", 5)]],
      [[message("m1", 5)], [mine("same", 5, "Hello"), message("m1", 5)]],
      // Somebody else wrote the same, or the member wrote something else, or took it back.
      [[message("m1", 5)], [message("m2", 1, { body: { contentType: "text", content: "Hello" } })]],
      [[message("m1", 5)], [mine("m2", 1, "Hello there")]],
      [[message("m1", 5)], [mine("m2", 1, "Hello", { deletedDateTime: at(0) })]],
    ];
    for (const [before, after] of cases) {
      routes[CHAT_MESSAGES] = place(before, lost, after);
      expect(await failed(launch())).toBe(unsure(LAUNCH));
    }
  });

  test("not found is not sure", async () => {
    routes[CHAT_MESSAGES] = place([message("m1", 5)], { status: 500, body: "" });
    expect(await failed(launch())).toBe(unsure(LAUNCH));
    expect(posts()).toHaveLength(1);
    expect(seen.filter((s) => s.method === "GET" && decodeURIComponent(s.path) === `/v1.0${CHAT_MESSAGES}`)).toHaveLength(2);
  });

  test("a failed look is not sure", async () => {
    for (const answer of [missing(), { status: 500, body: "" }, { status: 429, headers: { "Retry-After": "11" }, body: {} }, { body: "<html>" }]) {
      let posted = false;
      routes[CHAT_MESSAGES] = (s) => {
        if (s.method === "POST") posted = true;
        return s.method === "POST" ? { status: 500, body: "" } : posted ? answer : { body: { value: [] } };
      };
      expect(await failed(launch())).toBe(unsure(LAUNCH));
    }
  });

  test("a slow start sends nothing", async () => {
    routes[CHAT_MESSAGES] = { delay: 400, body: { value: [] } };
    expect(await failed(launch("Hello", { limitMs: 200 }))).toBe("Not sent. Teams took too long to answer. Try again, or ask for less.");
    expect(posts()).toEqual([]);
  });

  test("a slow answer still leaves time to look", async () => {
    routes[CHAT_MESSAGES] = place([], { delay: 900, status: 201, body: {} }, [mine("m2", 1, "Hello")]);
    const start = Date.now();
    expect(await launch("Hello", { limitMs: 300, postMs: 500, endMs: 900 })).toMatchObject({ sent: true, at: at(1) });
    expect(Date.now() - start).toBeLessThan(900);
  });

  test("it ends by second 50", async () => {
    const { TIMES } = await import("../../listings/microsoft-365/skills/m365-teams/teams_send.ts");
    expect(TIMES).toEqual({ limitMs: 25_000, postMs: 40_000, endMs: 50_000 });
    let posted = false;
    routes[CHAT_MESSAGES] = (s) => {
      const slow = posted || s.method === "POST";
      posted ||= s.method === "POST";
      return { delay: slow ? 2000 : 0, body: { value: [] } };
    };
    const start = Date.now();
    expect(await failed(launch("Hello", { limitMs: 200, postMs: 300, endMs: 500 }))).toBe(unsure(LAUNCH));
    expect(Date.now() - start).toBeLessThan(900);
    // A wait that a busy Teams asks for is not begun when it would pass the end.
    posted = false;
    routes[CHAT_MESSAGES] = (s) => {
      if (s.method === "POST") posted = true;
      return s.method === "POST" ? { status: 500, body: "" } : posted ? { status: 429, headers: { "Retry-After": "9" }, body: {} } : { body: { value: [] } };
    };
    waits.length = 0;
    expect(await failed(launch("Hello", { limitMs: 200, postMs: 300, endMs: 500 }))).toBe(unsure(LAUNCH));
    expect(waits).toEqual([3000]);
  });
});
