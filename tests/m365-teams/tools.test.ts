// TM2 and TM3 (spec/features/assistant/2-teams-read.md, 3-teams-send.md): the m365-teams tools that read, against
// the stand-in. The answers are written by hand from Microsoft's documentation.
import { beforeEach, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { skill, recorded, type Reply, type Route, seen, waits, routes, as, declared, standIn, run, lib, to, ME, person, at, chat, message, system, range, pages, CHAT, CHAT_MESSAGES, CHANNEL, CHANNEL_MESSAGES, TEAMS, missing } from "./stand-in.ts";

standIn();

describe("requests (TM-R101, R102)", () => {
  test("every request is declared", async () => {
    // The stand-in itself refuses what the tool doesn't declare, and `afterEach` looks at it in every test.
    routes["/chats"] = { body: recorded("chats.json") };
    await run("teams_chats", {});
    expect(seen.map((s) => s.path)).toEqual(["/v1.0/me", "/v1.0/chats"]);
    expect(new Set(seen.map((s) => s.auth))).toEqual(new Set(["vamsec_m365_graph"]));
    as("teams_chats");
    expect(declared("GET", "graph.microsoft.com", "/v1.0/users")).toBe(false);
    expect(declared("POST", "graph.microsoft.com", "/v1.0/chats")).toBe(false);
    expect(declared("GET", "example.com", "/v1.0/chats")).toBe(false);
  });

  test("a next page can't lead elsewhere", async () => {
    routes["/chats"] = (s) =>
      s.query.get("$skiptoken")
        ? { body: { value: [chat("19:b@thread.v2", 2)] } }
        : { body: { value: [chat("19:a@thread.v2", 1)], "@odata.nextLink": "https://evil.example/v1.0/me/messages?$skiptoken=x&$top=50" } };
    const out = await run("teams_chats", {});
    expect(out.chats).toHaveLength(2);
    expect(seen.map((s) => s.path)).toEqual(["/v1.0/me", "/v1.0/chats", "/v1.0/chats"]);
    expect(seen[2].query.get("$skiptoken")).toBe("x");
  });

  test("a bad place sends nothing", async () => {
    const bad = [
      "19:a@thread.v2", "team:abc", "chat:", "chat:a/b", "chat:a%2Fb", "chat:..", "chat:.", "chat:-a", "chat:a b", "chat:a?b", "chat:a#b",
      "chat:a$b", "chat:a\\b", `chat:${"a".repeat(513)}`, "person:", "person:a/b", "channel:team", "channel:team/", "channel:/c",
      "channel:a/b/c", "post:a/b", "post:a/b/", "post:a/b/c/d", "Chat:a", " chat:a", "chat:a\n",
    ];
    for (const where of bad) await expect(run("teams_read", { where }), where).rejects.toThrow("'where'");
    await expect(run("teams_read", {})).rejects.toThrow("'where' is required");
    expect(seen).toEqual([]);
  });

  test("bad arguments send nothing", async () => {
    for (const since of ["2026-12-20", "2026-12-20T10:00:00", "yesterday"]) {
      await expect(run("teams_chats", { since })).rejects.toThrow("'since'");
      await expect(run("teams_read", { where: CHAT, since })).rejects.toThrow("'since'");
      await expect(run("teams_search", { query: "x", since })).rejects.toThrow("'since'");
    }
    for (const top of [0, 1.5, "3"]) await expect(run("teams_chats", { top })).rejects.toThrow("'top'");
    await expect(run("teams_chats", { top: 21 })).rejects.toThrow("'top'");
    await expect(run("teams_read", { where: CHAT, top: 26 })).rejects.toThrow("'top'");
    await expect(run("teams_search", { query: "x", top: 26 })).rejects.toThrow("'top'");
    await expect(run("teams_chats", { unreadOnly: "yes" })).rejects.toThrow("'unreadOnly'");
    await expect(run("teams_search", {})).rejects.toThrow("'query'");
    await expect(run("teams_find", { name: "a", kind: "person" })).rejects.toThrow("'name'");
    await expect(run("teams_find", { name: "a".repeat(101), kind: "person" })).rejects.toThrow("'name'");
    await expect(run("teams_find", { name: "Ana", kind: "file" })).rejects.toThrow("'kind'");
    expect(seen).toEqual([]);
  });

  test("each kind of place reaches its address", async () => {
    routes["/chats"] = { body: recorded("chats.json") };
    routes[CHAT_MESSAGES] = { body: { value: [message("1", 1)] } };
    routes["/chats/19:me_ravi@unq.gbl.spaces/messages"] = { body: { value: [message("2", 1)] } };
    routes[CHANNEL_MESSAGES] = { body: { value: [message("3", 1)] } };
    routes[`${CHANNEL_MESSAGES}/1700/replies`] = { body: { value: [message("4", 1)] } };
    Object.assign(routes, TEAMS);
    const words = async (where: string) => (await run("teams_read", { where })).messages.map((m: any) => m.text);
    expect(await words(CHAT)).toEqual(["words 1"]);
    expect(await words("person:u-ravi")).toEqual(["words 2"]);
    expect(await words(CHANNEL)).toEqual(["words 3"]);
    expect(await words("post:team-sales/19:offers@thread.tacv2/1700")).toEqual(["words 4"]);
    // Each part is percent-encoded.
    expect(seen.some((s) => s.path === "/v1.0/chats/19%3Alaunch%40thread.v2/messages")).toBe(true);
    expect(seen.some((s) => s.path === "/v1.0/teams/team-sales/channels/19%3Aoffers%40thread.tacv2/messages/1700/replies")).toBe(true);
  });
});

describe("names (TM-R210)", () => {
  test("names of people, groups and channels", async () => {
    const { chatName, personName, channelName } = await lib("names.ts");
    const group = (members: any[], topic: string | null = null, chatType = "group") => chatName({ chatType, topic, members }, "u-me");
    const many = (n: number) => range(n).map((i) => person(`P${String(i).padStart(2, "0")} X`, `u-${i}`));
    expect(group([ME, person("Ravi Kumar")], null, "oneOnOne")).toBe("Ravi Kumar (ravi@example.com)");
    expect(group([ME, { displayName: "Ravi Kumar", userId: "r", tenantId: "t1" }], null, "oneOnOne")).toBe("Ravi Kumar");
    expect(group([ME, person("Ben Roy"), person("Ana Silva")], "Launch")).toBe("Launch: Ana Silva, Ben Roy");
    expect(group([ME, person("Ben Roy"), person("Ana Silva")])).toBe("Ana Silva, Ben Roy");
    expect(group([ME, person("Ana Silva")], "Weekly review", "meeting")).toBe("Weekly review: Ana Silva");
    expect(group([null, ME, person("Ana Silva"), { userId: "x", tenantId: "t1" }])).toBe("unknown person, Ana Silva");
    expect(group([ME], "Launch")).toBe("Launch");
    expect(group([ME])).toBe("");
    // Everybody is listed, up to the 25 members that Microsoft lists at most.
    expect(group([ME, ...many(6)])).toBe("P00 X, P01 X, P02 X, P03 X, P04 X, P05 X");
    expect(group([ME, ...many(23)], "Launch")).toEndWith("P21 X, P22 X");
    expect(group([ME, ...many(24)], "Launch")).toBe("Launch: 25 or more people, some may be outside your company");
    expect(group(many(25))).toBe("25 or more people, some may be outside your company");

    // Outside: another company, none named, or a guest.
    const outside = [{ tenantId: "t2" }, { tenantId: undefined }, { tenantId: null }, { roles: ["guest"] }];
    for (const over of outside) {
      expect(group([ME, person("Ana Silva"), { ...person("Ben Roy"), ...over }], "Launch")).toBe("Launch: Ana Silva, Ben Roy (outside your company)");
      expect(group([ME, { ...person("Ravi Kumar"), ...over }], null, "oneOnOne")).toBe("Ravi Kumar (ravi@example.com, outside your company)");
      expect(group([ME, { ...person("Ravi Kumar"), email: null, ...over }], null, "oneOnOne")).toBe("Ravi Kumar (outside your company)");
    }
    expect(group([ME, { ...person("Ben Roy"), roles: ["owner"], tenantId: "T1" }])).toBe("Ben Roy");
    // Without the member's own company nobody can be judged by it.
    const unsure = "(can't tell who is outside your company)";
    expect(group([{ ...ME, tenantId: undefined }, person("Ana Silva"), person("Ben Roy")], "Launch")).toBe(`Launch: Ana Silva, Ben Roy ${unsure}`);
    expect(group([person("Ravi Kumar")], null, "oneOnOne")).toBe(`Ravi Kumar (ravi@example.com) ${unsure}`);
    expect(group([{ ...ME, tenantId: "" }, person("Ana Silva"), { ...person("Ben Roy"), roles: ["guest"] }])).toBe(
      `Ana Silva, Ben Roy (outside your company) ${unsure}`,
    );

    expect(personName("Ravi Kumar", "ravi@example.com")).toBe("Ravi Kumar (ravi@example.com)");
    expect(personName("", "ravi@example.com")).toBe("ravi@example.com");
    expect(personName(" Ravi \n Kumar ")).toBe("Ravi Kumar");
    // Signs that turn the direction of text, and control signs, could make a name look like another.
    expect(personName("Ravi\u202e Kumar\u0000\u2066 \u200f", "ravi\u0007@example.com")).toBe("Ravi Kumar (ravi@example.com)");
    expect(group([ME, person("Ana Silva")], "La\u202eunch\u061c")).toBe("Launch: Ana Silva");

    expect(channelName("Sales", { displayName: "Offers", membershipType: "standard" })).toBe("Sales > Offers");
    expect(channelName("Sales", { displayName: "Offers", membershipType: "private" })).toBe("Sales > Offers");
    for (const membershipType of ["shared", "unknownFutureValue"]) {
      expect(channelName("Sales", { displayName: "Offers", membershipType })).toBe("Sales > Offers (shared channel, some may be outside your company)");
    }
  });

  test("all tools name a chat and a channel alike", async () => {
    routes["/chats"] = { body: recorded("chats.json") };
    routes[CHAT_MESSAGES] = { body: { value: [] } };
    routes[CHANNEL_MESSAGES] = { body: { value: [] } };
    routes["/search/query"] = { body: recorded("search.json") };
    Object.assign(routes, TEAMS);
    const inChats = (await run("teams_chats", {})).chats.map((c: any) => c.name);
    expect(inChats).toEqual(["Launch: Ana Silva, Ben Roy", "Ravi Kumar (ravi@example.com)", "Weekly review: Ana Silva"]);
    expect((await run("teams_read", { where: CHAT })).name).toBe(inChats[0]);
    expect((await run("teams_find", { name: "launch", kind: "chat" })).matches).toEqual([{ name: inChats[0], where: CHAT }]);
    const found = (await run("teams_search", { query: "offer" })).messages;
    expect(found[0].chat).toBe(inChats[0]);
    expect(found[1].chat).toBe("Sales > Offers");
    expect((await run("teams_read", { where: CHANNEL })).name).toBe("Sales > Offers");
    expect((await run("teams_find", { name: "offers", kind: "channel" })).matches).toEqual([{ name: "Sales > Offers", where: CHANNEL }]);
    expect((await run("teams_find", { name: "sales", kind: "team" })).matches[0].channels).toContainEqual({ name: "Sales > Offers", where: CHANNEL });
  });
});

describe("teams_chats (TM-R110)", () => {
  test("chats are newest first and stop at since", async () => {
    routes["/chats"] = { body: recorded("chats.json") };
    const all = await run("teams_chats", {});
    expect(all.more).toBe(false);
    expect(all.chats[0]).toEqual({
      where: CHAT,
      name: "Launch: Ana Silva, Ben Roy",
      kind: "group",
      lastFrom: "Ben Roy",
      lastText: "Ready for @Mia Member?",
      lastAt: "2026-12-20T10:00:00.123Z",
      unread: true,
      link: "https://teams.microsoft.com/l/chat/19%3Alaunch%40thread.v2/0",
    });
    expect(all.chats.map((c: any) => c.kind)).toEqual(["group", "person", "meeting"]);
    expect(all.chats[1].lastText).toBe("See you at 5 < 6");
    const q = to("/chats")[0].query;
    expect(q.get("$top")).toBe("50");
    expect(q.get("$expand")!.split(",").sort()).toEqual(["lastMessagePreview", "members"]);
    expect(q.get("$orderby")).toBe("lastMessagePreview/createdDateTime desc");

    // `since` has a zone: 11:00 at +02:00 is 09:00 UTC.
    expect((await run("teams_chats", { since: "2026-12-20T11:00:00+02:00" })).chats).toHaveLength(2);

    // A page that ends before `since` is the last one read.
    seen.length = 0;
    routes["/chats"] = pages([range(50).map((i) => chat(`19:c${i}@thread.v2`, i))], true);
    const part = await run("teams_chats", { since: at(9), top: 20 });
    expect(part.chats).toHaveLength(9);
    expect(part.more).toBe(false);
    expect(to("/chats")).toHaveLength(1);
  });

  test("top, more and the limit of 200 chats", async () => {
    routes["/chats"] = pages([range(50).map((i) => chat(`19:c${i}@thread.v2`, i))], true);
    const ten = await run("teams_chats", {});
    expect(ten.chats).toHaveLength(10);
    expect(ten.more).toBe(true);
    seen.length = 0;
    // Nothing is unread here, so the tool looks through all it may, and says that there may be more.
    const read = { viewpoint: { lastMessageReadDateTime: "2026-12-31T00:00:00Z" } };
    routes["/chats"] = pages([range(50).map((i) => chat(`19:c${i}@thread.v2`, i, read))], true);
    expect(await run("teams_chats", { unreadOnly: true })).toEqual({ chats: [], more: true });
    expect(to("/chats")).toHaveLength(4);
  });

  test("unread is judged by the last message", async () => {
    const last = (over: Record<string, unknown>) => ({ ...chat("19:x@thread.v2", 5).lastMessagePreview, ...over });
    const mine = { user: { id: "u-me", displayName: "Mia Member" } };
    const earlier = { lastMessageReadDateTime: at(10) };
    const later = { lastMessageReadDateTime: at(1) };
    routes["/chats"] = {
      body: {
        value: [
          chat("19:new@thread.v2", 5, { viewpoint: earlier }),
          chat("19:seen@thread.v2", 5, { viewpoint: later }),
          chat("19:same@thread.v2", 5, { viewpoint: { lastMessageReadDateTime: at(5) } }),
          chat("19:never@thread.v2", 5, { viewpoint: {} }),
          chat("19:mine@thread.v2", 5, { viewpoint: earlier, lastMessagePreview: last({ from: mine }) }),
          // Somebody wrote, then somebody joined: the chat must not look read.
          chat("19:joined@thread.v2", 5, { viewpoint: earlier, lastMessagePreview: last({ messageType: "unknownFutureValue", from: null, body: { contentType: "html", content: "<systemEventMessage/>" } }) }),
          chat("19:joinedseen@thread.v2", 5, { viewpoint: later, lastMessagePreview: last({ messageType: "systemEventMessage", from: null }) }),
          chat("19:gone@thread.v2", 5, { viewpoint: earlier, lastMessagePreview: last({ isDeleted: true, from: mine, body: { contentType: "text", content: "" } }) }),
          chat("19:bot@thread.v2", 5, { viewpoint: earlier, lastMessagePreview: last({ from: { application: { id: "a", displayName: "Build bot" } } }) }),
          chat("19:empty@thread.v2", 5, { lastMessagePreview: null }),
        ],
      },
    };
    const out = await run("teams_chats", { top: 20 });
    const unread = Object.fromEntries(out.chats.map((c: any) => [c.where.slice(8).split("@")[0], c.unread]));
    expect(unread).toEqual({ new: true, seen: false, same: false, never: true, mine: false, joined: true, joinedseen: false, gone: true, bot: true });
    const by = (id: string) => out.chats.find((c: any) => c.where.includes(`:${id}@`));
    expect(by("joined")).toMatchObject({ lastText: "[system message]", lastFrom: "" });
    expect(by("gone").lastText).toBe("[deleted]");
    expect(by("bot").lastFrom).toBe("Build bot");
    const only = await run("teams_chats", { top: 20, unreadOnly: true });
    expect(only.chats.every((c: any) => c.unread)).toBe(true);
    expect(only.chats).toHaveLength(5);
  });

  test("the last text is cut at 280 characters", async () => {
    const long = { ...chat("19:x@thread.v2", 5).lastMessagePreview, body: { contentType: "text", content: "a".repeat(500) } };
    routes["/chats"] = { body: { value: [chat("19:x@thread.v2", 5, { lastMessagePreview: long })] } };
    expect((await run("teams_chats", {})).chats[0].lastText).toHaveLength(280);
  });
});

describe("teams_read, a chat (TM-R111, R112)", () => {
  beforeEach(() => {
    routes["/chats"] = { body: recorded("chats.json") };
  });

  test("a chat reads oldest first", async () => {
    routes[CHAT_MESSAGES] = {
      body: {
        value: [
          message("m1", 1, { from: { user: { id: "u-me", displayName: "Mia Member" } } }),
          system("s", 2),
          message("d", 3, { deletedDateTime: at(2) }),
          message("m2", 4),
        ],
      },
    };
    expect(await run("teams_read", { where: CHAT })).toEqual({
      name: "Launch: Ana Silva, Ben Roy",
      messages: [
        { from: "Ben Roy", at: at(4), text: "words m2", mine: false, truncated: false },
        { from: "Mia Member", at: at(1), text: "words m1", mine: true, truncated: false },
      ],
      more: false,
    });
    const q = to(CHAT_MESSAGES)[0].query;
    expect(q.get("$top")).toBe("50");
    expect(q.get("$orderby")).toBe("createdDateTime desc");
  });

  test("only the newest top are given", async () => {
    routes[CHAT_MESSAGES] = pages([range(50).map((i) => message(`m${i}`, i))], true);
    const out = await run("teams_read", { where: CHAT, top: 3 });
    expect(out.messages.map((m: any) => m.text)).toEqual(["words m2", "words m1", "words m0"]);
    expect(out.more).toBe(true);
    expect(to(CHAT_MESSAGES)).toHaveLength(1);
    expect((await run("teams_read", { where: CHAT })).messages).toHaveLength(15);
  });

  test("a page of system messages doesn't end the reading", async () => {
    routes[CHAT_MESSAGES] = pages([range(50).map((i) => system(`s${i}`, i)), [message("m", 60)]]);
    const out = await run("teams_read", { where: CHAT });
    expect(out.messages.map((m: any) => m.text)).toEqual(["words m"]);
    expect(out.more).toBe(false);
    seen.length = 0;
    routes[CHAT_MESSAGES] = pages([range(50).map((i) => system(`s${i}`, i))], true);
    expect(await run("teams_read", { where: CHAT })).toMatchObject({ messages: [], more: true });
    expect(to(CHAT_MESSAGES)).toHaveLength(4);
  });

  test("since is judged by the tool", async () => {
    // Microsoft's answer holds older messages too, as if it had ignored a filter.
    routes[CHAT_MESSAGES] = pages([range(50).map((i) => message(`m${i}`, i)), range(50).map((i) => message(`n${i}`, 50 + i))], true);
    const out = await run("teams_read", { where: CHAT, since: at(4), top: 25 });
    expect(out.messages).toHaveLength(4);
    expect(out.more).toBe(false);
    expect(to(CHAT_MESSAGES)).toHaveLength(2);
    expect((await run("teams_read", { where: CHAT, since: "2026-12-20T13:56:00+02:00", top: 25 })).messages).toHaveLength(4);
  });

  test("a chat's name may be missing", async () => {
    routes["/chats"] = { status: 500, body: { error: { code: "x", message: "y" } } };
    routes[CHAT_MESSAGES] = { body: { value: [message("m", 1)] } };
    expect(await run("teams_read", { where: CHAT })).toMatchObject({ name: "", messages: [{ text: "words m" }] });
  });

  test("a person's chat is found", async () => {
    routes["/chats"] = pages([
      // A group with the same person comes first, and isn't it.
      range(50).map((i) => chat(`19:g${i}@thread.v2`, i, { members: [ME, person("Ravi Kumar"), person("Ben Roy")] })),
      recorded("chats.json").value,
    ]);
    routes["/chats/19:me_ravi@unq.gbl.spaces/messages"] = { body: { value: [message("m", 1)] } };
    const out = await run("teams_read", { where: "person:u-ravi" });
    expect(out).toMatchObject({ name: "Ravi Kumar (ravi@example.com)", messages: [{ text: "words m" }], more: false });
    expect(to("/chats")).toHaveLength(2);
  });

  test("the member themself is not found in the first one-on-one chat", async () => {
    const out = await run("teams_read", { where: "person:u-me" });
    expect(out.messages).toEqual([]);
    expect(out.note).toContain("no one-on-one chat");
  });

  test("no chat with a person is said and none is made", async () => {
    const out = await run("teams_read", { where: "person:u-zoe" });
    expect(out).toMatchObject({ name: "", messages: [], more: false });
    expect(out.note).toContain("no one-on-one chat");
    expect(out.note).toContain("3 chats");
    routes["/chats"] = pages([range(50).map((i) => chat(`19:c${i}@thread.v2`, i))], true);
    const many = await run("teams_read", { where: "person:u-zoe" });
    expect(many.more).toBe(true);
    expect(many.note).toContain("200 newest chats");
    expect(seen.every((s) => s.method === "GET")).toBe(true);
  });
});

describe("teams_read, a channel (TM-R113)", () => {
  beforeEach(() => void Object.assign(routes, TEAMS));
  const POST = "post:team-sales/19:offers@thread.tacv2/1700";

  test("a channel shows posts and says so", async () => {
    // Microsoft sorts posts by their last activity, so the oldest can come first.
    routes[CHANNEL_MESSAGES] = pages([[message("old", 90), system("s", 1)], [message("new", 2), message("d", 1, { deletedDateTime: at(0) })]]);
    const out = await run("teams_read", { where: CHANNEL });
    expect(out.name).toBe("Sales > Offers");
    expect(out.messages).toEqual([
      { from: "Ben Roy", at: at(90), text: "words old", mine: false, truncated: false, where: "post:team-sales/19:offers@thread.tacv2/old", replyName: `${ANSWER} old"` },
      { from: "Ben Roy", at: at(2), text: "words new", mine: false, truncated: false, where: "post:team-sales/19:offers@thread.tacv2/new", replyName: `${ANSWER} new"` },
    ]);
    expect(out.more).toBe(false);
    expect(out.note).toContain("Replies are not shown");
    expect(out.note).toContain("older post may have new replies");
    expect(to(CHANNEL_MESSAGES)[0].query.get("$top")).toBe("50");
  });

  const ANSWER = 'Sales > Offers, reply to Ben Roy: "words';

  test("a post says how to answer it", async () => {
    const long = "Can we move the start to Monday,\n\nor is Tuesday better for everybody?";
    routes[CHANNEL_MESSAGES] = {
      body: { value: [message("1700", 3), message("long", 2, { body: { contentType: "text", content: long } }), message("bare", 1, { from: null })] },
    };
    routes[`${CHANNEL_MESSAGES}/1700/replies`] = { body: { value: [message("r1", 1)] } };
    const { messages } = await run("teams_read", { where: CHANNEL });
    expect(messages.map((m: any) => m.replyName)).toEqual([
      `${ANSWER} 1700"`,
      'Sales > Offers, reply to Ben Roy: "Can we move the start to Monday, or is Tuesday better for ev…"',
      'Sales > Offers, reply to unknown person: "words bare"',
    ]);
    const post = await run("teams_read", { where: POST });
    expect(post.replyName).toBe(messages[0].replyName);
    expect("replyName" in post.messages[0]).toBe(false);
    // A chat has no such thing.
    routes["/chats"] = { body: recorded("chats.json") };
    routes[CHAT_MESSAGES] = { body: { value: [message("m", 1)] } };
    expect(JSON.stringify(await run("teams_read", { where: CHAT }))).not.toContain("replyName");
    // Without the channel's name there is none either.
    routes["/me/joinedTeams"] = { body: { value: [] } };
    expect(JSON.stringify(await run("teams_read", { where: CHANNEL }))).not.toContain("replyName");
  });

  test("an older post still shows its replies", async () => {
    routes[`${CHANNEL_MESSAGES}/1700/replies`] = { body: { value: [message("r1", 1)] } };
    routes[CHANNEL_MESSAGES] = pages([range(50).map((i) => message(`p${i}`, i))], true);
    const old = await run("teams_read", { where: POST });
    expect(old).toMatchObject({ name: "Sales > Offers", messages: [{ text: "words r1" }] });
    expect("replyName" in old).toBe(false);
    expect(to(CHANNEL_MESSAGES)).toHaveLength(4);
    // A deleted post can't be answered.
    for (const route of [{ body: { value: [message("1700", 1, { deletedDateTime: at(0) })] } }, missing(), { status: 500, body: {} }, { delay: 1500, body: { value: [] } }]) {
      routes[CHANNEL_MESSAGES] = route;
      const out = await run("teams_read", { where: POST }, 400);
      expect(out.messages).toHaveLength(1);
      expect("replyName" in out).toBe(false);
    }
  });

  test("a post's title is part of its text", async () => {
    routes[CHANNEL_MESSAGES] = { body: { value: [message("p", 1, { subject: "Spring offer" })] } };
    expect((await run("teams_read", { where: CHANNEL })).messages[0].text).toBe("Spring offer\nwords p");
  });

  test("a post shows its replies", async () => {
    routes[`${CHANNEL_MESSAGES}/1700/replies`] = { body: { value: [message("r2", 1), message("r1", 5), system("s", 3)] } };
    const out = await run("teams_read", { where: POST });
    expect(out.name).toBe("Sales > Offers");
    expect(out.messages.map((m: any) => m.text)).toEqual(["words r1", "words r2"]);
    expect(out.messages[0].where).toBeUndefined();
    expect(out.note).toContain("The post itself is in the channel's list");
    expect(out.more).toBe(false);
  });

  test("since and top in a channel and a post", async () => {
    routes[CHANNEL_MESSAGES] = pages([range(50).map((i) => message(`p${i}`, 50 - i))], true);
    const posts = await run("teams_read", { where: CHANNEL, since: at(7), top: 25 });
    expect(posts.messages.map((m: any) => m.at)).toEqual(range(24).map((i) => at(6 - Math.floor(i / 4))));
    expect(posts.more).toBe(true);
    expect(to(CHANNEL_MESSAGES)).toHaveLength(4);
    routes[`${CHANNEL_MESSAGES}/1700/replies`] = { body: { value: range(50).map((i) => message(`r${i}`, 50 - i)) } };
    const replies = await run("teams_read", { where: POST, since: at(10), top: 2 });
    expect(replies.messages.map((m: any) => m.text)).toEqual(["words r48", "words r49"]);
    expect(replies.more).toBe(true);
    // All fit, but with 50 replies there may be more.
    expect((await run("teams_read", { where: POST, since: at(3) })).more).toBe(true);
  });

  test("a missing channel name doesn't lose the posts", async () => {
    routes[CHANNEL_MESSAGES] = { body: { value: [message("p", 1)] } };
    routes["/me/joinedTeams"] = { body: { value: [] } };
    expect(await run("teams_read", { where: CHANNEL })).toMatchObject({ name: "", messages: [{ text: "words p" }] });
    routes["/me/joinedTeams"] = missing();
    expect(await run("teams_read", { where: CHANNEL })).toMatchObject({ name: "", messages: [{ text: "words p" }] });
  });
});

describe("message text (TM-R114)", () => {
  test("message text", async () => {
    const { messageText } = await lib("words.ts");
    const html = (content: string, attachments: unknown[] = []) => messageText({ body: { contentType: "html", content }, attachments });
    const cases: [string, string][] = [
      ["<p>Hello</p><p>World</p>", "Hello\nWorld"],
      ["<div>a<br>b<br/>c</div>", "a\nb\nc"],
      ["<p>one\n   two</p>\n<p>&nbsp;</p>\n<p>three</p>", "one two\n\nthree"],
      ["<ul><li>x</li><li>y</li></ul>", "- x\n- y"],
      ["<ul><li><p>one</p></li><li><p>two</p></li><li></li><li>x</li></ul>", "- one\n- two\n-\n- x"],
      ['<attachment id="unknown"></attachment>', "[attachment]"],
      ["<at id=\"0\">Ravi Kumar</at> hi", "@Ravi Kumar hi"],
      ["ok <emoji id=\"smile\" alt=\"🙂\" title=\"Smile\"></emoji>", "ok 🙂"],
      ["<img alt=\"😀\" itemtype=\"http://schema.skype.com/Emoji\" src=\"https://x/e.png\">", "😀"],
      ["see <img src=\"https://graph.microsoft.com/v1.0/chats/x/hostedContents/1/$value\" alt=\"image\">", "see [picture]"],
      ["<a href=\"https://example.com/a?b=1&amp;c=2\">the plan</a>", "the plan (https://example.com/a?b=1&c=2)"],
      ["<a href=\"https://example.com\">https://example.com</a>", "https://example.com"],
      ["<a href=\"https://example.com\"></a>", "https://example.com"],
      ["a &lt;b&gt; &amp;amp; &quot;c&quot; &#39;d&#39; &#x1F600;", "a <b> &amp; \"c\" 'd' 😀"],
      ["<pre>if x:\n    y</pre>", "if x:\n    y"],
      ["<table><tr><td>a</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></table>", "a b\nc d"],
      // Broken HTML: nothing is lost and nothing hangs.
      ["a < b and c", "a < b and c"],
      ["<p>open <b>bold", "open bold"],
      ["text <a href=\"https://example.com\">never closed", "text never closed (https://example.com)"],
      ["x <!-- hidden --> y", "x y"],
      ["tail <img src=\"no end", "tail <img src=\"no end"],
      ["&#99999999999; &bogus;", "&#99999999999; &bogus;"],
      ["", ""],
    ];
    for (const [from, want] of cases) expect(html(from), from).toBe(want);

    const quote = {
      id: "q",
      contentType: "messageReference",
      content: JSON.stringify({ messageId: "1", messagePreview: "Can you\nsend it?", messageSender: { user: { id: "u", displayName: "Ana Silva" } } }),
    };
    expect(html('<attachment id="q"></attachment><p>Yes</p>', [quote])).toBe("> Ana Silva: Can you send it?\nYes");
    const file = { id: "f", contentType: "reference", name: "offer.xlsx", contentUrl: "https://x/offer.xlsx" };
    expect(html('<p>Here</p><attachment id="f"></attachment>', [file])).toBe("Here\n[file: offer.xlsx]");
    // A file that the text doesn't name is still told.
    expect(html("<p>Here</p>", [file])).toBe("Here\n[file: offer.xlsx]");
    expect(html('<attachment id="c"></attachment>', [{ id: "c", contentType: "application/vnd.microsoft.card.adaptive", content: "{}" }])).toBe("[card]");
    expect(html('<attachment id="q"></attachment>ok', [{ ...quote, content: "not json" }])).toBe("> ...\nok");

    expect(messageText({ body: { contentType: "text", content: "a <b> &amp; c\n  d" } })).toBe("a <b> &amp; c\n  d");
    expect(messageText({ body: { contentType: "text", content: "x" }, attachments: [file] })).toBe("x\n[file: offer.xlsx]");
    expect(messageText({})).toBe("");
    const start = performance.now();
    html("<a'".repeat(20_000));
    html("<".repeat(60_000));
    expect(performance.now() - start).toBeLessThan(2000);
  });

  test("long answers keep the newest", async () => {
    routes["/chats"] = { body: recorded("chats.json") };
    routes[CHAT_MESSAGES] = {
      body: { value: range(8).map((i) => message(`m${i}`, i, { body: { contentType: "text", content: String(i).repeat(i === 7 ? 10 : 4001) } })) },
    };
    const out = await run("teams_read", { where: CHAT });
    expect(out.messages.map((m: any) => m.text[0])).toEqual(["4", "3", "2", "1", "0"]);
    expect(out.messages.every((m: any) => m.text.length === 4000 && m.truncated)).toBe(true);
    expect(out.more).toBe(true);
  });
});

describe("teams_search (TM-R115)", () => {
  beforeEach(() => {
    routes["/search/query"] = { body: recorded("search.json") };
    routes["/chats"] = { body: recorded("chats.json") };
    Object.assign(routes, TEAMS);
  });
  const asked = () => to("/search/query").at(-1)!.body.requests[0];

  test("search asks for words, sender and day", async () => {
    await run("teams_search", { query: "offer" });
    expect(to("/search/query")[0].method).toBe("POST");
    expect(asked()).toEqual({ entityTypes: ["chatMessage"], query: { queryString: "offer" }, from: 0, size: 25 });
    await run("teams_search", { query: "offer", from: 'Ravi "R" Kumar', since: "2026-12-19T01:00:00+05:30" });
    // 01:00 in India is still the 18th in UTC, and the day before that is asked for.
    expect(asked().query.queryString).toBe('offer from:"Ravi R Kumar" sent>=2026-12-17');
    await run("teams_search", { query: 'offer OR "spring sale"', from: "Ana" });
    expect(asked().query.queryString).toBe('(offer OR "spring sale") from:"Ana"');
    await run("teams_search", { query: 'a "b' });
    expect(asked().query.queryString).toBe("a b");
    await expect(run("teams_search", { query: ' " ' })).rejects.toThrow("'query'");
  });

  test("older matches are left out and top is the newest", async () => {
    const out = await run("teams_search", { query: "offer", since: "2026-12-18T10:00:01Z" });
    expect(out.messages.map((m: any) => m.at)).toEqual(["2026-12-20T10:00:00Z", "2026-12-19T10:00:00Z"]);
    expect(out.more).toBe(false);
    const one = await run("teams_search", { query: "offer", top: 1 });
    expect(one.messages).toHaveLength(1);
    expect(one.more).toBe(true);
  });

  test("a match leads to its chat, post or channel", async () => {
    const out = await run("teams_search", { query: "offer" });
    expect(out.messages[0]).toEqual({
      from: "Ben Roy (ben@example.com)",
      at: "2026-12-20T10:00:00Z",
      text: "The offer is ready & signed…",
      where: CHAT,
      chat: "Launch: Ana Silva, Ben Roy",
      link: recorded("search.json").value[0].hitsContainers[0].hits[0].resource.webLink,
    });
    expect(out.messages[1].where).toBe("post:team-sales/19:offers@thread.tacv2/1700000000002");
    // A reply leads to the first message of its post.
    expect(out.messages[2].where).toBe("post:team-sales/19:offers@thread.tacv2/1700000000000");
    expect(out.messages[2].chat).toBe("Sales > Offers");
    // No team is named, so there is no place to read.
    expect("where" in out.messages[3]).toBe(false);
    expect(out.messages[3].chat).toBe("");
    const { placeOf } = await import(join(skill, "teams_search.ts"));
    expect(placeOf({ channelIdentity: { teamId: "t", channelId: "19:c@thread.tacv2" } })).toBe("channel:t/19:c@thread.tacv2");
    expect(placeOf({ chatId: "a/b" })).toBe("");
    expect(placeOf({ webLink: "not a link" })).toBe("");
  });

  test("a missing name doesn't lose the match", async () => {
    routes["/chats"] = missing();
    routes["/me/joinedTeams"] = { status: 500, body: { error: { code: "x", message: "y" } } };
    const out = await run("teams_search", { query: "offer" });
    expect(out.messages).toHaveLength(4);
    expect(out.messages.every((m: any) => m.chat === "")).toBe(true);
  });

  test("an app's match names the app", async () => {
    const resource = { id: "1", createdDateTime: at(1), from: { application: { displayName: "Build bot" } } };
    routes["/search/query"] = { body: { value: [{ hitsContainers: [{ hits: [{ summary: "done", resource }] }] }] } };
    expect((await run("teams_search", { query: "done" })).messages[0].from).toBe("Build bot");
  });

  test("names are asked for only where a match needs them, for five teams at most", async () => {
    const hit = (i: number) => ({ summary: "x", resource: { id: `${i}`, createdDateTime: at(i), channelIdentity: { teamId: `t${i}`, channelId: "c" } } });
    routes["/search/query"] = { body: { value: [{ hitsContainers: [{ hits: range(7).map(hit), moreResultsAvailable: true }] }] } };
    routes["/me/joinedTeams"] = { body: { value: range(7).map((i) => ({ id: `t${i}`, displayName: `T${i}` })) } };
    for (const i of range(7)) routes[`/teams/t${i}/channels`] = i === 1 ? { status: 404, body: {} } : { body: { value: [{ id: "c", displayName: "General" }] } };
    const out = await run("teams_search", { query: "x" });
    expect(out.messages.map((m: any) => m.chat)).toEqual(["T0 > General", "", "T2 > General", "T3 > General", "T4 > General", "", ""]);
    expect(out.more).toBe(true);
    expect(to("/chats")).toHaveLength(0);
    routes["/search/query"] = { body: { value: [{ hitsContainers: [{ total: 0, moreResultsAvailable: false }] }] } };
    expect(await run("teams_search", { query: "x" })).toEqual({ messages: [], more: false });
  });
});

describe("teams_find (TM-R116)", () => {
  test("a guest is marked and a shared channel too", async () => {
    routes["/users"] = {
      body: { value: [{ id: "u-gil", displayName: "Gil Guest", mail: "gil@x.com", userPrincipalName: "gil_x.com#EXT#@example.onmicrosoft.com" }] },
    };
    expect((await run("teams_find", { name: "gil", kind: "person" })).matches[0].name).toBe("Gil Guest (gil@x.com, outside your company)");
    Object.assign(routes, TEAMS, {
      "/teams/team-sales/channels": { body: { value: [{ id: "19:offers@thread.tacv2", displayName: "Offers", membershipType: "unknownFutureValue" }] } },
    });
    expect((await run("teams_find", { name: "offers", kind: "channel" })).matches[0].name).toBe("Sales > Offers (shared channel, some may be outside your company)");
    // Microsoft is asked for what the mark needs.
    expect(to("/teams/team-sales/channels")[0].query.get("$select")!.split(",")).toContain("membershipType");
  });

  test("a person is found by any part of the name", async () => {
    routes["/users"] = { body: { value: [{ id: "u-ob", displayName: "Pat O'Brien", mail: "pat@example.com" }, { id: "u-2", displayName: "Obi", mail: null, userPrincipalName: "obi@example.com" }] } };
    const out = await run("teams_find", { name: "O'Brien", kind: "person" });
    expect(out).toEqual({
      matches: [
        { name: "Pat O'Brien (pat@example.com)", where: "person:u-ob" },
        { name: "Obi (obi@example.com)", where: "person:u-2" },
      ],
      more: false,
    });
    const filter = to("/users")[0].query.get("$filter")!;
    for (const f of ["displayName", "givenName", "surname", "mail", "userPrincipalName"]) expect(filter).toContain(`startswith(${f},'O''Brien')`);
    routes["/users"] = { body: { value: range(11).map((i) => ({ id: `u${i}`, displayName: `Ana ${i}` })) } };
    const many = await run("teams_find", { name: "Ana", kind: "person" });
    expect(many.matches).toHaveLength(10);
    expect(many.more).toBe(true);
  });

  test("a chat is found by its title or its people", async () => {
    routes["/chats"] = { body: recorded("chats.json") };
    const names = async (name: string) => (await run("teams_find", { name, kind: "chat" })).matches.map((m: any) => m.name);
    expect(await names("weekly")).toEqual(["Weekly review: Ana Silva"]);
    expect(await names("silva ben")).toEqual(["Launch: Ana Silva, Ben Roy"]);
    expect(await names("ravi")).toEqual(["Ravi Kumar (ravi@example.com)"]);
    // The member is in every chat, so their own name finds none.
    expect(await names("mia")).toEqual([]);
  });

  test("a team brings its channels", async () => {
    Object.assign(routes, TEAMS);
    expect(await run("teams_find", { name: "sal", kind: "team" })).toEqual({
      matches: [
        {
          name: "Sales",
          channels: [
            { name: "Sales > General", where: "channel:team-sales/19:general@thread.tacv2" },
            { name: "Sales > Offers", where: CHANNEL },
          ],
        },
      ],
      more: false,
    });
    expect(to("/teams/team-it/channels")).toHaveLength(0);
  });

  test("a channel in many teams", async () => {
    Object.assign(routes, TEAMS);
    const names = async (name: string) => (await run("teams_find", { name, kind: "channel" })).matches.map((m: any) => m.name);
    expect(await names("general")).toEqual(["Sales > General", "IT > General"]);
    seen.length = 0;
    expect(await names("Sales > gen")).toEqual(["Sales > General"]);
    expect(to("/teams/team-it/channels")).toHaveLength(0);
    // At most 20 teams are gone through, and the rest is said.
    routes["/me/joinedTeams"] = { body: { value: range(23).map((i) => ({ id: `t${i}`, displayName: `T${i}` })) } };
    for (const i of range(23)) routes[`/teams/t${i}/channels`] = { body: { value: [{ id: "c", displayName: i === 22 ? "Offers" : "General" }] } };
    seen.length = 0;
    const out = await run("teams_find", { name: "offers", kind: "channel" });
    expect(out.matches).toEqual([]);
    expect(out.more).toBe(true);
    expect(out.note).toContain("20 of 23 teams");
    expect(seen.filter((s) => s.path.endsWith("/channels"))).toHaveLength(20);
  });

  test("teams on a second page are found too", async () => {
    Object.assign(routes, TEAMS, { "/me/joinedTeams": pages([[{ id: "team-it", displayName: "IT" }], [{ id: "team-sales", displayName: "Sales" }]]) });
    expect((await run("teams_find", { name: "offers", kind: "channel" })).matches).toEqual([{ name: "Sales > Offers", where: CHANNEL }]);
  });

  test("a closed team is skipped and named", async () => {
    Object.assign(routes, TEAMS, { "/teams/team-sales/channels": { status: 403, body: { error: { code: "Forbidden", message: "No access" } } } });
    const out = await run("teams_find", { name: "general", kind: "channel" });
    expect(out.matches.map((m: any) => m.name)).toEqual(["IT > General"]);
    expect(out.note).toContain("Sales");
    const team = await run("teams_find", { name: "sales", kind: "team" });
    expect(team.matches).toEqual([{ name: "Sales", channels: [] }]);
    expect(team.note).toContain("Sales");
    // A missing permission is not one closed team.
    routes["/teams/team-sales/channels"] = missing();
    await expect(run("teams_find", { name: "general", kind: "channel" })).rejects.toThrow("Reconnect Microsoft 365");
  });

  test("nothing found says what was looked through", async () => {
    Object.assign(routes, TEAMS);
    routes["/users"] = { body: { value: [] } };
    routes["/chats"] = { body: recorded("chats.json") };
    const find = (kind: string) => run("teams_find", { name: "zzz", kind });
    for (const [kind, words] of [["person", "organization"], ["chat", "3 chats"], ["team", "2 teams"], ["channel", "2 teams"]]) {
      const out = await find(kind);
      expect(out).toMatchObject({ matches: [], more: false });
      expect(out.note, kind).toContain(words);
    }
    routes["/chats"] = pages([range(50).map((i) => chat(`19:c${i}@thread.v2`, i))], true);
    const out = await find("chat");
    expect(out.more).toBe(true);
    expect(out.note).toContain("200 newest chats");
  });
});

describe("failures (TM-R120 to R122)", () => {
  const RECONNECT =
    'Reconnect Microsoft 365 to use Teams. In Squrell, open Marketplace, then Connectors, and press "Sign in again" at Microsoft 365. Mail and calendar go on. If you did that already, ask your admin to approve the Teams permissions. Microsoft said: ';

  test("a missing permission says reconnect", async () => {
    // Any 403 of these four, whatever its words.
    const calls: [string, string, Record<string, unknown>][] = [
      ["/chats", "teams_chats", {}],
      ["/chats", "teams_read", { where: "person:u-ravi" }],
      ["/chats", "teams_find", { name: "Ana", kind: "chat" }],
      ["/me/joinedTeams", "teams_find", { name: "Ana", kind: "team" }],
      ["/users", "teams_find", { name: "Ana", kind: "person" }],
      ["/search/query", "teams_search", { query: "x" }],
    ];
    for (const [path, name, args] of calls) {
      routes[path] = missing("Access denied.");
      await expect(run(name, args), `${name} ${path}`).rejects.toThrow(`${RECONNECT}Access denied.`);
    }
    // Any other address needs the word, in any case.
    routes[CHAT_MESSAGES] = missing("Missing SCOPE permissions. " + "x".repeat(300));
    const e = await run("teams_read", { where: CHAT }).catch((x) => x);
    expect(e.message).toStartWith(RECONNECT);
    expect(e.message).toHaveLength(RECONNECT.length + 200);
    routes[CHANNEL_MESSAGES] = missing();
    await expect(run("teams_read", { where: CHANNEL })).rejects.toThrow(RECONNECT);
    routes["/me"] = missing();
    await expect(run("teams_chats", {})).rejects.toThrow(RECONNECT);
  });

  test("one closed chat is not a missing permission", async () => {
    const closed = "You can't read this chat or channel, or it is gone. Microsoft said: Not a member.";
    for (const status of [403, 404]) {
      const no = { status, body: { error: { code: "Forbidden", message: "Not a member." } } };
      routes[CHAT_MESSAGES] = no;
      routes[CHANNEL_MESSAGES] = no;
      routes[`${CHANNEL_MESSAGES}/1700/replies`] = no;
      for (const where of [CHAT, CHANNEL, "post:team-sales/19:offers@thread.tacv2/1700"]) {
        await expect(run("teams_read", { where }), where).rejects.toThrow(closed);
      }
    }
  });

  test("other failures read as in m365-mail", async () => {
    routes["/chats"] = { status: 500, body: { error: { code: "boom", message: "no" } } };
    await expect(run("teams_chats", {})).rejects.toThrow("Microsoft Graph answered 500 (boom: no)");
    routes["/me"] = { status: 401, body: { error: { code: "InvalidAuthenticationToken", message: "Access token has expired." } } };
    await expect(run("teams_chats", {})).rejects.toThrow("answered 401 (InvalidAuthenticationToken: Access token has expired.)");
  });

  test("an answer that can't be read is not an empty one", async () => {
    const calls: [string, string, Record<string, unknown>][] = [
      ["/me", "teams_chats", {}],
      ["/chats", "teams_chats", {}],
      ["/chats", "teams_read", { where: "person:u-ravi" }],
      [CHAT_MESSAGES, "teams_read", { where: CHAT }],
      ["/search/query", "teams_search", { query: "x" }],
      ["/users", "teams_find", { name: "Ana", kind: "person" }],
      ["/me/joinedTeams", "teams_find", { name: "Ana", kind: "team" }],
    ];
    for (const [path, name, args] of calls) {
      for (const body of ["<html>a proxy's page</html>", "", "{}"]) {
        const before = routes[path];
        routes[path] = { body };
        await expect(run(name, args), `${name} ${path} ${body}`).rejects.toThrow("can't be read");
        routes[path] = before;
      }
    }
  });

  test("VAM's own refusal is not Microsoft's", async () => {
    // VAM refuses with one line of plain text. Signing in again wouldn't help.
    routes["/chats"] = { status: 403, body: "microsoft-365 is not enabled on this node" };
    await expect(run("teams_chats", {})).rejects.toThrow("answered 403 (microsoft-365 is not enabled on this node)");
  });

  test("too many requests waits once", async () => {
    for (const status of [429, 503, 504]) {
      seen.length = 0;
      waits.length = 0;
      routes["/chats"] = (_, times) => (times === 1 ? { status, headers: { "Retry-After": "7" }, body: {} } : { body: recorded("chats.json") });
      expect((await run("teams_chats", {})).chats).toHaveLength(3);
      expect(waits).toEqual([7000]);
    }
    seen.length = 0;
    waits.length = 0;
    routes["/chats"] = (_, times) => (times === 1 ? { status: 429, body: {} } : { body: recorded("chats.json") });
    await run("teams_chats", {});
    expect(waits).toEqual([2000]);
    seen.length = 0;
    waits.length = 0;
    routes["/chats"] = { status: 429, body: {} };
    await expect(run("teams_chats", {})).rejects.toThrow("Teams is busy. Try again in a minute.");
    expect(to("/chats")).toHaveLength(2);
    routes["/chats"] = { status: 429, headers: { "Retry-After": "4" }, body: {} };
    await expect(run("teams_chats", {})).rejects.toThrow("Teams is busy. Try again in 4 seconds.");
  });

  // What VAM really does with an answer over 64 KiB, here with a limit of items.
  const tooLarge: Reply = { status: 502, body: "response too large for the legacy egress channel; use HTTPS_PROXY" };
  const limited = (all: any[], fits: (part: any[]) => boolean): Route => (s) => {
    const from = Number(s.query.get("$skiptoken") ?? 0);
    const top = Number(s.query.get("$top"));
    const part = all.slice(from, from + top);
    const next = from + top < all.length ? { "@odata.nextLink": `https://graph.microsoft.com${s.path}?$top=${top}&$skiptoken=${from + top}` } : {};
    return fits(part) ? { body: { value: part, ...next } } : tooLarge;
  };
  const tops = (path: string) => to(path).map((s) => `${s.query.get("$top")}@${s.query.get("$skiptoken") ?? 0}`);
  const many = Array.from({ length: 30 }, (_, n) => chat(`19:c${n}@thread.v2`, n));

  test("an answer that is too large is asked for in smaller pages", async () => {
    routes["/chats"] = limited(many, (part) => part.length <= 4);
    const out = await run("teams_chats", { top: 10 });
    expect(out.chats.map((c: any) => c.where)).toEqual(many.slice(0, 10).map((c) => `chat:${c.id}`));
    expect(out.more).toBe(true);
    expect(tops("/chats")).toEqual(["50@0", "12@0", "4@0", "4@4", "4@8"]);
    expect(waits).toEqual([]);

    routes[CHAT_MESSAGES] = limited(Array.from({ length: 20 }, (_, n) => message(`m${n}`, n)), (part) => part.length <= 12);
    const read = await run("teams_read", { where: CHAT, top: 15 });
    expect(read.messages).toHaveLength(15);
    expect(read.more).toBe(true);
    // The name comes from small pages of chats too.
    expect(tops(CHAT_MESSAGES)).toEqual(["50@0", "12@0", "12@12"]);
  });

  test("a later page that is too large gives nothing twice", async () => {
    // The fourteenth chat has so many people that it fits only with few others.
    routes["/chats"] = limited(many, (part) => part.length <= (part.includes(many[13]) ? 4 : 12));
    const out = await run("teams_chats", { top: 20 });
    expect(out.chats.map((c: any) => c.where)).toEqual(many.slice(0, 20).map((c) => `chat:${c.id}`));
    expect(tops("/chats").slice(0, 5)).toEqual(["50@0", "12@0", "12@12", "4@0", "4@4"]);
  });

  test("one item that is too large ends the list", async () => {
    routes["/chats"] = limited(many, (part) => part.length <= 12 && !part.includes(many[5]));
    const out = await run("teams_chats", { top: 20 });
    expect(out.chats).toHaveLength(5);
    expect(out.more).toBe(true);
    routes["/chats"] = tooLarge;
    await expect(run("teams_chats", {})).rejects.toThrow("Teams sent more than VAM can hand to this tool at once. Try a search instead.");
  });

  test("replies in small pages are read on, and a too large item is named as the reason", async () => {
    Object.assign(routes, TEAMS);
    const replies = Array.from({ length: 20 }, (_, n) => message(`r${n}`, n));
    routes[CHANNEL_MESSAGES] = { body: { value: [message("1700", 30)] } };
    routes[`${CHANNEL_MESSAGES}/1700/replies`] = limited(replies, (part) => part.length <= 4);
    const out = await run("teams_read", { where: "post:team-sales/19:offers@thread.tacv2/1700", top: 15 });
    expect(out.messages).toHaveLength(15);

    routes["/chats"] = limited(many, (part) => part.length <= 12 && !part.includes(many[5]));
    await expect(run("teams_find", { kind: "chat", name: "nobody" })).rejects.toThrow("Teams sent more than VAM can hand");
  });

  test("a long wait is reported", async () => {
    routes["/chats"] = { status: 429, headers: { "Retry-After": "11" }, body: {} };
    await expect(run("teams_chats", {})).rejects.toThrow("Teams is busy. Try again in 11 seconds.");
    expect(waits).toEqual([]);
    expect(to("/chats")).toHaveLength(1);
  });

  test("a slow Teams gives what it has", async () => {
    const slowSecond = (first: unknown[]): Route => (s) =>
      s.query.get("$skiptoken") ? { delay: 1500, body: { value: [] } } : { body: { value: first, "@odata.nextLink": `https://graph.microsoft.com${s.path}?$skiptoken=1` } };
    routes["/chats"] = slowSecond(recorded("chats.json").value);
    const chats = await run("teams_chats", {}, 400);
    expect(chats.chats).toHaveLength(3);
    expect(chats.more).toBe(true);
    const found = await run("teams_find", { name: "launch", kind: "chat" }, 400);
    expect(found).toMatchObject({ matches: [{ where: CHAT }], more: true });
    expect(found.note).toContain("3 newest chats");
    routes[CHAT_MESSAGES] = slowSecond([message("m", 1)]);
    expect(await run("teams_read", { where: CHAT }, 400)).toMatchObject({ messages: [{ text: "words m" }], more: true });
    routes[CHANNEL_MESSAGES] = slowSecond([message("p", 1)]);
    expect(await run("teams_read", { where: CHANNEL }, 400)).toMatchObject({ name: "", messages: [{ text: "words p" }], more: true });
    // The matches are there, only their names are slow.
    routes["/search/query"] = { body: recorded("search.json") };
    routes["/chats"] = { delay: 1500, body: {} };
    expect(await run("teams_search", { query: "offer" }, 400)).toMatchObject({ messages: [{ chat: "" }, {}, {}, {}], more: true });
    routes["/chats"] = { body: recorded("chats.json") };
    Object.assign(routes, TEAMS, { "/teams/team-sales/channels": { delay: 1500, body: {} } });
    expect(await run("teams_search", { query: "offer" }, 400)).toMatchObject({ messages: [{ chat: "Launch: Ana Silva, Ben Roy" }, { chat: "" }, {}, {}], more: true });
    Object.assign(routes, TEAMS, { "/teams/team-it/channels": { delay: 1500, body: {} } });
    const channels = await run("teams_find", { name: "general", kind: "channel" }, 400);
    expect(channels).toMatchObject({ matches: [{ name: "Sales > General" }], more: true });
    expect(channels.note).toContain("1 of 2 teams");
  });

  test("a slow Teams with nothing says so", async () => {
    const slow = "Teams took too long to answer. Try again, or ask for less.";
    routes["/me"] = { delay: 1500, body: { id: "u-me" } };
    await expect(run("teams_chats", {}, 200)).rejects.toThrow(slow);
    routes["/me"] = { body: { id: "u-me" } };
    for (const [path, name, args] of [
      ["/chats", "teams_chats", {}],
      ["/chats", "teams_read", { where: "person:u-ravi" }],
      ["/chats", "teams_find", { name: "Ana", kind: "chat" }],
      ["/users", "teams_find", { name: "Ana", kind: "person" }],
      ["/me/joinedTeams", "teams_find", { name: "Ana", kind: "channel" }],
      ["/search/query", "teams_search", { query: "x" }],
      [CHAT_MESSAGES, "teams_read", { where: CHAT }],
      [CHANNEL_MESSAGES, "teams_read", { where: CHANNEL }],
    ] as [string, string, Record<string, unknown>][]) {
      routes[path] = { delay: 1500, body: { value: [] } };
      await expect(run(name, args, 200), `${name} ${path}`).rejects.toThrow(slow);
    }
    // A wait that would pass the limit isn't begun.
    routes["/chats"] = { status: 429, headers: { "Retry-After": "9" }, body: {} };
    await expect(run("teams_chats", {}, 5000)).rejects.toThrow(slow);
    expect(waits).toEqual([]);
  });
});

describe("as a process", () => {
  const spawn = async (name: string, args: unknown) => {
    as(name);
    const proc = Bun.spawn(["bun", join(skill, `${name}.ts`)], {
      stdin: new Blob([JSON.stringify(args)]),
      stdout: "pipe",
      stderr: "pipe",
      env: { PATH: process.env.PATH ?? "", VAM_EGRESS_ENDPOINT: process.env.VAM_EGRESS_ENDPOINT ?? "" },
    });
    const [out, err] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
    return { code: await proc.exited, out, err };
  };

  test("each tool reads stdin and prints JSON", async () => {
    routes["/chats"] = { body: recorded("chats.json") };
    routes[CHAT_MESSAGES] = { body: { value: [message("m", 1)] } };
    routes["/search/query"] = { body: recorded("search.json") };
    Object.assign(routes, TEAMS);
    for (const [name, args, key] of [
      ["teams_chats", {}, "chats"],
      ["teams_read", { where: CHAT }, "messages"],
      ["teams_search", { query: "offer" }, "messages"],
      ["teams_find", { name: "launch", kind: "chat" }, "matches"],
      ["teams_send", { to: CHAT, toName: "Launch: Ana Silva, Ben Roy", message: "Hello" }, "message"],
    ] as const) {
      const r = await spawn(name, args);
      expect(r.code, r.err).toBe(0);
      expect(JSON.parse(r.out)[key].length).toBeGreaterThan(0);
    }
  });

  test("a failure exits 1 with the text on stderr", async () => {
    routes["/chats"] = missing();
    const r = await spawn("teams_chats", {});
    expect(r.code).toBe(1);
    expect(r.out).toBe("");
    expect(JSON.parse(r.err).error).toStartWith("Reconnect Microsoft 365");
  });
});
