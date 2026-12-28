// Turns a Teams message into plain text.
import { oneLine } from "./names.ts";

const ONE_MESSAGE = 4000;
const ALL_MESSAGES = 20_000;
const REPLY_WORDS = 60;
/** A tag longer than this is read to its first `>`, whatever its quotes say. */
const LONGEST_TAG = 8192;

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ensp: " ", emsp: " ", thinsp: " ", shy: "", hellip: "…", ndash: "–", mdash: "—",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", laquo: "«", raquo: "»", bull: "•", middot: "·", copy: "©", reg: "®", trade: "™", deg: "°",
  euro: "€", pound: "£", yen: "¥", cent: "¢", sect: "§", times: "×", divide: "÷", plusmn: "±", frac12: "½", rarr: "→", larr: "←",
};
const BLOCKS = new Set(["p", "div", "li", "ul", "ol", "tr", "table", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "pre", "codeblock", "hr"]);

export function decode(text: string): string {
  return text.replace(/&(?:#(\d{1,8})|#[xX]([0-9a-fA-F]{1,6})|([a-zA-Z][a-zA-Z0-9]{1,8}));/g, (all, dec, hex, name) => {
    if (name) return Object.hasOwn(ENTITIES, name) ? ENTITIES[name] : all;
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : all;
  });
}

type Token = { text: string } | { tag: string; close: boolean; attributes: string };

/** Splits HTML into text and tags. What only looks like a tag stays text. */
function* tokens(html: string): Generator<Token> {
  let from = 0;
  let noMoreEnds = false;
  for (let at = html.indexOf("<"); at >= 0; at = html.indexOf("<", at)) {
    if (html.startsWith("<!--", at)) {
      const end = html.indexOf("-->", at + 4);
      if (end < 0) break;
      if (at > from) yield { text: html.slice(from, at) };
      from = at = end + 3;
      continue;
    }
    const name = /^<(\/?)([a-zA-Z][a-zA-Z0-9]*)/.exec(html.slice(at, at + 40));
    let end = name && !noMoreEnds ? tagEnd(html, at + name[0].length) : -1;
    if (name && end < 0 && !noMoreEnds) {
      end = html.indexOf(">", at);
      noMoreEnds = end < 0;
    }
    if (!name || end < 0) {
      at++;
      continue;
    }
    if (at > from) yield { text: html.slice(from, at) };
    yield { tag: name[2].toLowerCase(), close: name[1] === "/", attributes: html.slice(at + name[0].length, end) };
    from = at = end + 1;
  }
  if (from < html.length) yield { text: html.slice(from) };
}

/** The `>` that ends a tag, which isn't one inside quotes; -1 when there is none near. */
function tagEnd(html: string, from: number): number {
  let quote = "";
  for (let i = from; i < html.length && i < from + LONGEST_TAG; i++) {
    const c = html[i];
    if (quote) {
      if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === ">") return i;
  }
  return -1;
}

function attribute(attributes: string, name: string): string {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i").exec(attributes.slice(0, LONGEST_TAG));
  return m ? decode(m[1] ?? m[2] ?? m[3] ?? "") : "";
}

/** HTML as plain text. `attachment` gives the text for an attachment's id. */
export function plainText(html: string, attachment: (id: string) => string = () => ""): string {
  let out = "";
  let pre = 0;
  let link: { href: string; from: number } | null = null;
  const newLine = (opening = false) => {
    // A paragraph that begins a list item stays behind its dash.
    if (opening && /(^|\n)- $/.test(out)) return;
    out = out.replace(/ +$/, "");
    if (out && !out.endsWith("\n")) out += "\n";
  };
  const endLink = () => {
    if (!link) return;
    const words = out.slice(link.from).trim();
    if (!words) out += link.href;
    else if (link.href && words !== link.href) out = `${out.replace(/\s+$/, "")} (${link.href})`;
    link = null;
  };
  let paragraph = "";
  for (const t of tokens(html)) {
    if ("text" in t) {
      let words = pre ? decode(t.text) : t.text.replace(/[ \t\r\n\f]+/g, " ");
      if (!pre) {
        if (/(^|\s)$/.test(out)) words = words.replace(/^ /, "");
        words = decode(words);
      }
      out += words;
      continue;
    }
    const { tag, close, attributes } = t;
    if (tag === "pre" || tag === "codeblock") pre = Math.max(0, pre + (close ? -1 : 1));
    if (tag === "a") {
      endLink();
      if (!close) link = { href: attribute(attributes, "href"), from: out.length };
    } else if (tag === "p") {
      // `<p>&nbsp;</p>` is how Teams writes an empty line.
      if (close && paragraph === "open" && /(^|\n) *$/.test(out) && out.trim()) out = `${out.replace(/ +$/, "")}\n`;
      else newLine(!close);
      paragraph = close ? "" : "open";
    } else if (BLOCKS.has(tag)) {
      newLine(!close && tag !== "li");
      if (tag === "li" && !close) out += "- ";
    } else if (close) {
      if ((tag === "td" || tag === "th") && !/\s$/.test(out)) out += " ";
    } else if (tag === "br") out = `${out.replace(/ +$/, "")}\n`;
    else if (tag === "at") out += "@";
    else if (tag === "emoji" || tag === "customemoji") out += attribute(attributes, "alt");
    else if (tag === "img") out += (/emoji/i.test(attribute(attributes, "itemtype")) && attribute(attributes, "alt")) || "[picture]";
    else if (tag === "attachment") {
      const words = attachment(attribute(attributes, "id"));
      if (words) {
        newLine();
        out += `${words}\n`;
      }
    }
  }
  endLink();
  return out.replace(/ +\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function attachmentText(a: any): string {
  const type = String(a?.contentType ?? "");
  if (/messagereference$/i.test(type)) {
    let quoted: any = {};
    try {
      quoted = JSON.parse(a.content) ?? {};
    } catch {
      // The quote can't be read; the answer still shows that there was one.
    }
    const sender = quoted.messageSender ?? quoted.originalMessageSender;
    const name = nameOfSender(sender);
    const words = oneLine(quoted.messagePreview) || oneLine(plainText(String(quoted.originalMessageContent ?? ""))) || "...";
    return `> ${name ? `${name}: ` : ""}${words}`;
  }
  if (type === "reference") return `[file: ${oneLine(a.name) || "without a name"}]`;
  return type.startsWith("image/") ? "[picture]" : "[card]";
}

/** The name of whoever wrote: a person, or an app. */
export const nameOfSender = (from: any): string => oneLine(from?.user?.displayName) || oneLine(from?.application?.displayName);

/** A person's own words: no system message and no deleted one. */
export const isWritten = (m: any): boolean => (m?.messageType ?? "message") === "message" && !m?.deletedDateTime;

/** The words of a message or of a chat's last-message preview. */
export function messageText(m: any): string {
  const attachments: any[] = Array.isArray(m?.attachments) ? m.attachments : [];
  const told = new Set<any>();
  const byId = (id: string) => {
    const a = attachments.find((x) => x?.id === id);
    if (a) told.add(a);
    // The preview of a chat's last message names an attachment without saying what it is.
    return a ? attachmentText(a) : "[attachment]";
  };
  const content = String(m?.body?.content ?? "");
  const words = m?.body?.contentType === "html" ? plainText(content, byId) : content.trim();
  const rest = attachments.filter((a) => a && !told.has(a)).map(attachmentText);
  return [oneLine(m?.subject), words, ...rest].filter(Boolean).join("\n");
}

/** At most `max` characters, without half a sign at the end. */
export const cut = (text: string, max: number): string => (text.length > max ? text.slice(0, max).replace(/[\uD800-\uDBFF]$/, "") : text);

/** What an answer to a post is called: the channel, who wrote the post and how it begins. */
export function replyName(channel: string, post: any): string {
  const words = oneLine(messageText(post));
  return `${channel}, reply to ${nameOfSender(post?.from) || "unknown person"}: "${words.length > REPLY_WORDS ? `${cut(words, REPLY_WORDS)}…` : words}"`;
}

/** Cuts long messages, and leaves out the oldest when all together are too long. `newestFirst` is kept in order. */
export function fit<T extends { text: string }>(newestFirst: T[]): { kept: (T & { truncated: boolean })[]; left: boolean } {
  const kept: (T & { truncated: boolean })[] = [];
  let total = 0;
  for (const m of newestFirst) {
    const text = cut(m.text, ONE_MESSAGE);
    total += text.length;
    if (total > ALL_MESSAGES) return { kept, left: true };
    kept.push({ ...m, text, truncated: text !== m.text });
  }
  return { kept, left: false };
}
