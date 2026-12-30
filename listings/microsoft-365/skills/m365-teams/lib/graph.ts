// Shared helpers for the m365-teams tools. Runs in the guest under Bun.
//
// The tools hold no token. Every request goes to the in-guest egress proxy with the destination in
// `X-Target-Url` and only the connector's placeholder as the credential; the host swaps in the member's
// access token and enforces each tool's declared addresses.

export const PLACEHOLDER = "vamsec_m365_graph";
export const GRAPH_HOST = "graph.microsoft.com";

/** VAM ends a read tool after 30 seconds and its answer would be lost, so a tool stops earlier. */
const LIMIT_MS = 25_000;
const LONGEST_WAIT_S = 10;
const DEFAULT_WAIT_S = 2;

/** A failure the member or the model can act on. The message never holds a token. */
export class ToolError extends Error {}
/** One chat, channel, post or team that the member can't read, or that is gone. */
export class ClosedError extends ToolError {}
/** Microsoft, or the way to it, failed at this request (502), also when it was asked again. */
export class GatewayError extends ToolError {}
/** The tool's time is up. */
export class SlowError extends ToolError {
  constructor() {
    super("Teams took too long to answer. Try again, or ask for less.");
  }
}

/** A 403 of one of these always means that the sign-in lacks a permission. */
const PERMISSION_PATHS = ["/v1.0/chats", "/v1.0/me/joinedTeams", "/v1.0/users", "/v1.0/search/query"];

export interface Options {
  limitMs?: number;
  sleep?: (ms: number) => Promise<unknown>;
}

export interface Page {
  value: any[];
  /** The query of the next page, or "" when this is the last one. */
  next: string;
}

/** An answer as it came. */
export interface Answer {
  status: number;
  text: string;
  json: any;
  retryAfter?: number;
}

/** One run of a tool: its deadline and the member's own id. */
export class Graph {
  private readonly start = Date.now();
  private deadline: number;
  private readonly sleep: (ms: number) => Promise<unknown>;
  private ownId = "";
  /** A 502 is asked again once in a run, so that there is time left to ask in another way. */
  private askedAgain = false;
  /** The time was up at some point, so the answer may lack something. */
  slow = false;

  constructor(options: Options = {}) {
    this.deadline = this.start + (options.limitMs ?? LIMIT_MS);
    this.sleep = options.sleep ?? ((ms) => Bun.sleep(ms));
  }

  /** Moves the end of the time, counted from the start. */
  runUntil(limitMs: number): void {
    this.deadline = this.start + limitMs;
  }

  checkTime(): void {
    if (Date.now() >= this.deadline) throw this.timeUp();
  }

  wait(ms: number): Promise<unknown> {
    return this.sleep(ms);
  }

  /** The member's own id. */
  async me(): Promise<string> {
    if (!this.ownId) {
      const id = (await this.get("/v1.0/me", "$select=id")).id;
      if (typeof id !== "string" || !id) throw unreadable();
      this.ownId = id;
    }
    return this.ownId;
  }

  get(path: string, query = ""): Promise<any> {
    return this.call("GET", path, query);
  }

  post(path: string, body: unknown): Promise<any> {
    return this.call("POST", path, "", body);
  }

  /** Sends once and gives whatever comes back. Never repeated, because a write could then happen twice. */
  postOnce(path: string, body: unknown): Promise<Answer> {
    return this.send("POST", path, "", body, true);
  }

  /** One page of a list. A next page takes only the query of Microsoft's link, never its host or path. */
  async page(path: string, query = ""): Promise<Page> {
    const json = await this.get(path, query);
    if (!Array.isArray(json.value)) throw unreadable();
    const link = typeof json["@odata.nextLink"] === "string" ? json["@odata.nextLink"] : "";
    const at = link.indexOf("?");
    return { value: json.value.filter(Boolean), next: at < 0 ? "" : link.slice(at + 1).replace(/#.*$/s, "") };
  }

  private async call(method: "GET" | "POST", path: string, query: string, body?: unknown): Promise<any> {
    let answer = await this.send(method, path, query, body);
    const failed = answer.status === GATEWAY && !this.askedAgain;
    if (failed) this.askedAgain = true;
    if (failed || isBusy(answer.status)) {
      const wait = answer.retryAfter ?? DEFAULT_WAIT_S;
      if (wait > LONGEST_WAIT_S) throw busy(answer.retryAfter);
      if (Date.now() + wait * 1000 >= this.deadline) throw this.timeUp();
      await this.sleep(wait * 1000);
      answer = await this.send(method, path, query, body);
      if (isBusy(answer.status)) throw busy(answer.retryAfter);
    }
    return good(path, answer);
  }

  private async send(method: string, path: string, query: string, body?: unknown, statusIsEnough = false): Promise<Answer> {
    const left = this.deadline - Date.now();
    if (left <= 0) throw this.timeUp();
    try {
      const res = await fetch(process.env.VAM_EGRESS_ENDPOINT || "http://127.0.0.1:3128", {
        method,
        // Following one would send a message a second time.
        redirect: "manual",
        headers: {
          "X-Target-Url": `https://${GRAPH_HOST}${path}${query ? `?${query}` : ""}`,
          Authorization: PLACEHOLDER,
          Accept: "application/json",
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(left),
      });
      const text = await res.text().catch((e) => {
        // The status alone says whether a write was taken.
        if (statusIsEnough) return "";
        throw e;
      });
      return { status: res.status, text, json: parse(text), retryAfter: seconds(res.headers.get("retry-after")) };
    } catch (e) {
      if ((e as Error)?.name === "TimeoutError" || Date.now() >= this.deadline) throw this.timeUp();
      throw e;
    }
  }

  timeUp(): SlowError {
    this.slow = true;
    return new SlowError();
  }
}

/** The object that a good answer holds. */
export function good(path: string, answer: Answer): any {
  if (!isGood(answer)) throw failure(path, answer);
  if (!answer.json || typeof answer.json !== "object") throw unreadable();
  return answer.json;
}

export const isGood = ({ status }: Answer): boolean => status >= 200 && status < 300;

function parse(text: string): any {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** `Retry-After` in seconds, given as a number or as a date. */
function seconds(header: string | null): number | undefined {
  if (!header) return undefined;
  if (/^\s*\d+\s*$/.test(header)) return Number(header);
  const at = Date.parse(header);
  return Number.isNaN(at) ? undefined : Math.max(0, Math.ceil((at - Date.now()) / 1000));
}

/** An answer that isn't what was asked for must not look like an empty one. */
export const unreadable = () => new ToolError("Microsoft Graph answered with something that can't be read. Try again.");

const GATEWAY = 502;
const isBusy = (status: number) => status === 429 || status === 503 || status === 504;

const busy = (wait?: number) => new ToolError(`Teams is busy. Try again in ${wait === undefined ? "a minute" : `${wait} seconds`}.`);

export function failure(path: string, { status, text, json, retryAfter }: Answer, doing: "read" | "write in" = "read"): ToolError {
  if (isBusy(status)) return busy(retryAfter);
  const error = json?.error;
  const code = error?.code ? `${error.code}: ` : "";
  const words = String(error?.message || text.slice(0, 300));
  // VAM's own refusal is plain text. Only Microsoft's can mean a permission or a closed chat.
  if (json && (status === 403 || status === 404)) {
    const said = words.slice(0, 200);
    if (status === 403 && (PERMISSION_PATHS.includes(path) || /scope/i.test(code + words))) {
      return new ToolError(
        `Reconnect Microsoft 365 to use Teams. In Squrell, open Marketplace, then Connectors, and press "Sign in again" at Microsoft 365. Mail and calendar go on. If you did that already, ask your admin to approve the Teams permissions. Microsoft said: ${said}`,
      );
    }
    if (/^\/v1\.0\/(chats|teams)\/./.test(path)) {
      return new ClosedError(`You can't ${doing} this chat or channel, or it is gone. Microsoft said: ${said}`);
    }
  }
  const Kind = status === GATEWAY ? GatewayError : ToolError;
  return new Kind(`Microsoft Graph answered ${status} (${code}${words})`);
}

// ---- running a tool ------------------------------------------------------------------------

/** Runs one tool: reads one JSON object on stdin, prints the result, or the failure on stderr with exit 1. */
export async function runTool(tool: (args: Record<string, any>) => Promise<unknown>): Promise<void> {
  try {
    console.log(JSON.stringify(await tool(await readArgs())));
  } catch (e) {
    const message = e instanceof ToolError ? e.message : `Unexpected failure: ${(e as Error)?.message ?? e}`;
    console.error(JSON.stringify({ error: message }));
    process.exit(1);
  }
}

async function readArgs(): Promise<Record<string, any>> {
  const raw = (await Bun.stdin.text()).trim();
  if (!raw) return {};
  const v = parse(raw);
  if (v === null) throw new ToolError("The arguments were not a JSON object.");
  return typeof v === "object" && !Array.isArray(v) ? v : {};
}

// ---- arguments -----------------------------------------------------------------------------

export function text(args: Record<string, any>, key: string, required = false, max = 500): string {
  const v = args[key];
  if (v === undefined || v === null || v === "") {
    if (required) throw new ToolError(`'${key}' is required.`);
    return "";
  }
  if (typeof v !== "string") throw new ToolError(`'${key}' must be text.`);
  if (v.length > max) throw new ToolError(`'${key}' is longer than ${max} characters.`);
  return v;
}

export function whole(args: Record<string, any>, key: string, fallback: number, max: number): number {
  const v = args[key];
  if (v === undefined || v === null) return fallback;
  if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > max) {
    throw new ToolError(`'${key}' must be a whole number from 1 to ${max}.`);
  }
  return v;
}

export function flag(args: Record<string, any>, key: string): boolean {
  const v = args[key];
  if (v === undefined || v === null) return false;
  if (typeof v !== "boolean") throw new ToolError(`'${key}' must be true or false.`);
  return v;
}

/** A date and time with a zone, in milliseconds; undefined when absent. */
export function instant(args: Record<string, any>, key: string): number | undefined {
  const v = text(args, key, false, 40);
  if (!v) return undefined;
  const at = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(v) ? Date.parse(v) : NaN;
  if (Number.isNaN(at)) throw new ToolError(`'${key}' must be a date-time with a zone, like 2026-11-19T00:00:00Z.`);
  return at;
}

/** When something was written, in milliseconds; 0 when Microsoft doesn't say. */
export const time = (iso: unknown): number => (typeof iso === "string" && Date.parse(iso)) || 0;
