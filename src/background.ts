// "Working in the background": an agent that ends a turn while work it
// started for a thread keeps running (a build, CI, a timer it will wake on)
// says so with the `threads_background` tool, so the Threads page shows that
// instead of asking a person to review its last reply.
//
// Records are NIP-AR artifacts (kind 45010) in the thread's channel, one per
// agent and thread, written only by that agent:
// - `type` = BACKGROUND_TYPE; `d` = UUIDv5(BACKGROUND_NAMESPACE,
//   "<type>:<lowercase agent hex>:<lowercase root hex>").
// - tags `h` = channel, `root`, `until` (Unix seconds); `content` = a note.
// - Finishing is a soft `delete`.
//
// A mark counts until its agent says the work is done or it expires (at most
// a day): replies and new turns don't end it, since the work may still be
// running then.
import type { EventTemplate, NostrEvent, RelaySession } from "./host.ts";
import { activityKey, ARTIFACT_KIND, tag, uuidv5 } from "./titles.ts";

export const BACKGROUND_TYPE = "jhedlund.thread-background";
export const BACKGROUND_NAMESPACE = "c3ce95d1-c476-4fa8-8394-1e8f725efa50";
export const MAX_NOTE_LENGTH = 200;
export const BACKGROUND_TITLE = "Working in the background";
export const DEFAULT_HOURS = 4;
export const MAX_HOURS = 24;
/** Channels named by one read; the relay caps artifact predicates at 256. */
const BATCH = 100;
/** Newest heads first, so any live mark (at most a day old) is on this page. */
const PAGE = 500;
const RETRY_MS = 30_000;

export const backgroundId = (agent: string, root: string) =>
  uuidv5(BACKGROUND_NAMESPACE, `${BACKGROUND_TYPE}:${agent.toLowerCase()}:${root.toLowerCase()}`);

export type BackgroundMark = Readonly<{
  agent: string;
  channel: string;
  root: string;
  note: string;
  /** Unix seconds. */
  at: number;
  until: number;
  deleted: boolean;
  revision: string;
}>;

/** A record as published, or undefined when it isn't a well-formed one: its
 * `d` must be derived from its own author and root. */
export async function parseBackground(event: NostrEvent): Promise<BackgroundMark | undefined> {
  const channel = tag(event, "h");
  const root = tag(event, "root")?.toLowerCase();
  const until = Number(tag(event, "until"));
  if (
    event.kind !== ARTIFACT_KIND ||
    tag(event, "type") !== BACKGROUND_TYPE ||
    !channel ||
    !root ||
    !/^[0-9a-f]{64}$/.test(root) ||
    tag(event, "d") !== (await backgroundId(event.pubkey, root))
  )
    return undefined;
  const deleted = tag(event, "op") === "delete";
  if (!deleted && !Number.isFinite(until)) return undefined;
  return {
    agent: event.pubkey.toLowerCase(),
    channel,
    root,
    note: cleanNote(event.content),
    at: event.created_at,
    // Nothing lasts past the tool's own cap, whatever the record says.
    until: deleted ? 0 : Math.min(until, event.created_at + MAX_HOURS * 3600),
    deleted,
    revision: event.id,
  };
}

/** One line of plain text, cut to MAX_NOTE_LENGTH characters. */
export function cleanNote(note: string) {
  const line = note
    .replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, "")
    .replace(/[\p{Cc}\u2028\u2029]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return [...line].slice(0, MAX_NOTE_LENGTH).join("");
}

export type BackgroundPlan =
  | Readonly<{ op: "create" }>
  | Readonly<{ op: "update" | "restore" | "delete"; prev: string }>
  | Readonly<{ op: "unchanged" }>;

/** What a write must do given the head; `done` finishes the mark. */
export function planBackground(
  head: Readonly<{ id: string; deleted: boolean }> | undefined,
  done: boolean,
): BackgroundPlan {
  if (done)
    return !head || head.deleted ? { op: "unchanged" } : { op: "delete", prev: head.id };
  if (!head) return { op: "create" };
  return { op: head.deleted ? "restore" : "update", prev: head.id };
}

export async function backgroundRevision(
  agent: string,
  channel: string,
  root: string,
  plan: Exclude<BackgroundPlan, { op: "unchanged" }>,
  note: string,
  hours: number,
  now = Date.now(),
): Promise<EventTemplate> {
  const at = Math.floor(now / 1000);
  const lower = root.toLowerCase();
  return {
    kind: ARTIFACT_KIND,
    created_at: at,
    content: plan.op === "delete" ? "" : cleanNote(note),
    tags: [
      ["ar", "1"],
      ["d", await backgroundId(agent, lower)],
      ["h", channel],
      ["type", BACKGROUND_TYPE],
      ["op", plan.op],
      ["root", lower],
      ...("prev" in plan ? [["prev", plan.prev]] : []),
      // The relay requires a nonblank `title` on every live revision, and
      // none on a delete.
      ...(plan.op === "delete" ? [] : [["title", BACKGROUND_TITLE]]),
      ...(plan.op === "delete" ? [] : [["until", String(at + Math.round(hours * 3600))]]),
    ],
  };
}

/** Restarts of one batch's paging before it gives up on that batch. */
const MAX_RESTARTS = 3;
/** The relay refuses an artifact read's `offset` above this. */
const MAX_OFFSET = 10_000;

/** Current background records in `channels` that may still count at
 * `nowSeconds`. Paged like the title reader: pages overlap by a row, and the
 * previous page's last row missing from the next means rows moved up past
 * the boundary, so the batch restarts. Heads come newest first, so paging
 * stops once a page reaches records older than any mark can last. */
export async function readBackground(
  read: (
    filters: readonly Record<string, unknown>[],
    options: { signal: AbortSignal },
  ) => Promise<readonly NostrEvent[]>,
  channels: readonly string[],
  signal: AbortSignal,
  nowSeconds = Math.floor(Date.now() / 1000),
) {
  const oldest = nowSeconds - MAX_HOURS * 3600;
  const marks: BackgroundMark[] = [];
  for (let at = 0; at < channels.length; at += BATCH) {
    const batch = channels.slice(at, at + BATCH);
    marks.push(...(await readBackgroundBatch(read, batch, signal, oldest)));
  }
  return marks;
}

async function readBackgroundBatch(
  read: Parameters<typeof readBackground>[0],
  batch: readonly string[],
  signal: AbortSignal,
  oldest: number,
) {
  let found = new Map<string, BackgroundMark>();
  restarts: for (let restart = 0; restart <= MAX_RESTARTS; restart++) {
    found = new Map();
    let last: string | undefined;
    for (let offset = 0; ; offset += PAGE - 1) {
      const events = await read(
        [
          {
            kinds: [ARTIFACT_KIND],
            "#h": batch,
            "#type": [BACKGROUND_TYPE],
            artifact: "current",
            limit: PAGE,
            ...(offset && { offset }),
          },
        ],
        { signal },
      );
      if (last !== undefined && !events.some((e) => e.id === last)) continue restarts;
      for (const event of events) {
        const mark = await parseBackground(event);
        if (mark && batch.includes(mark.channel)) found.set(mark.revision, mark);
      }
      if (
        events.length < PAGE ||
        offset + PAGE - 1 > MAX_OFFSET ||
        events.every((e) => e.created_at < oldest)
      )
        return [...found.values()];
      last = events.at(-1)?.id;
    }
  }
  return [...found.values()];
}

/** Whether a mark still counts at `nowSeconds`: until its agent says the
 * work is done, or it expires. Replies and new turns don't end it, since the
 * work may still be running then. */
export function markActive(mark: BackgroundMark | undefined, nowSeconds: number) {
  return !!mark && !mark.deleted && mark.until > nowSeconds;
}

/** The marks on one thread that count now: an agent's, and still active.
 * Anyone can publish a well-formed mark under their own key, so a person's
 * (or an author not known yet) never hides the review arrow. */
export function countingMarks(
  marks: readonly BackgroundMark[] | undefined,
  nowSeconds: number,
  isAgent: (pubkey: string) => boolean | undefined,
) {
  return (marks ?? []).filter((m) => isAgent(m.agent) === true && markActive(m, nowSeconds));
}

/** Whether any thread has a counting mark: background work still pending
 * somewhere, done threads included. */
export function anyCounting(
  marks: ReadonlyMap<string, readonly BackgroundMark[]>,
  nowSeconds: number,
  isAgent: (pubkey: string) => boolean | undefined,
) {
  for (const list of marks.values()) if (countingMarks(list, nowSeconds, isAgent).length) return true;
  return false;
}

export type BackgroundStore = Readonly<{
  /** The newest live mark per thread (activityKey), any agent. */
  marks(): ReadonlyMap<string, readonly BackgroundMark[]>;
  version(): number;
  subscribe(listener: () => void): () => void;
}>;

let stores = new WeakMap<RelaySession, BackgroundStore>();
const disposers = new Set<() => void>();
export function disposeBackgroundStores() {
  for (const dispose of [...disposers]) dispose();
  disposers.clear();
  stores = new WeakMap();
}

export function backgroundStore(session: RelaySession): BackgroundStore {
  let store = stores.get(session);
  if (!store) stores.set(session, (store = createBackgroundStore(session)));
  return store;
}

function createBackgroundStore(session: RelaySession): BackgroundStore {
  const listeners = new Set<() => void>();
  /** By `d`-equivalent: `<activityKey> <agent>`. */
  const byAgent = new Map<string, BackgroundMark>();
  let view: ReadonlyMap<string, readonly BackgroundMark[]> = new Map();
  let version = 0;
  let started = false;
  let channelKey: string | undefined;
  let stopRun: (() => void) | undefined;
  let expiry: ReturnType<typeof setTimeout> | undefined;

  const publish = () => {
    const now = Math.floor(Date.now() / 1000);
    const next = new Map<string, BackgroundMark[]>();
    let soonest = Infinity;
    for (const mark of byAgent.values()) {
      if (mark.deleted || mark.until <= now) continue;
      const key = activityKey(mark.channel, mark.root);
      next.set(key, [...(next.get(key) ?? []), mark]);
      soonest = Math.min(soonest, mark.until);
    }
    view = next;
    version++;
    clearTimeout(expiry);
    // Re-publish when the soonest mark lapses, so it stops showing on time.
    if (soonest < Infinity)
      expiry = setTimeout(publish, Math.min((soonest - now) * 1000 + 500, 2 ** 31 - 1));
    for (const listener of [...listeners]) listener();
  };
  const take = (mark: BackgroundMark) => {
    const id = `${activityKey(mark.channel, mark.root)} ${mark.agent}`;
    const was = byAgent.get(id);
    if (was && was.at > mark.at) return false;
    byAgent.set(id, mark);
    return true;
  };

  const start = (ids: readonly string[]) => {
    stopRun?.();
    const controller = new AbortController();
    const { signal } = controller;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const joined = new Set(ids);
    for (const [id, mark] of byAgent) if (!joined.has(mark.channel)) byAgent.delete(id);
    const load = () =>
      readBackground((filters, options) => session.read(filters, options), ids, signal).then(
        (marks) => {
          if (signal.aborted) return;
          for (const mark of marks) take(mark);
          publish();
        },
        (error) => {
          if (signal.aborted) return;
          console.warn("Threads: background marks read failed", error);
          retry = setTimeout(load, RETRY_MS);
        },
      );
    const stopFollow = ids.length
      ? session.artifacts.follow(ids, (events) => {
          void Promise.all(events.map(parseBackground)).then((marks) => {
            if (signal.aborted) return;
            let changed = false;
            for (const mark of marks)
              if (mark && joined.has(mark.channel)) changed = take(mark) || changed;
            if (changed) publish();
          });
        })
      : () => {};
    if (ids.length) void load();
    else publish();
    stopRun = () => {
      controller.abort();
      clearTimeout(retry);
      stopFollow();
    };
  };
  const sync = () => {
    const list = session.channels.list();
    if (list.status !== "ready" && !list.channels.length) return;
    const ids = [...new Set(list.channels.map((c) => c.id))].sort();
    const key = ids.join(",");
    if (key === channelKey) return;
    channelKey = key;
    start(ids);
  };
  const open = () => {
    started = true;
    session.channels.ensureList();
    const stopList = session.channels.subscribeList(sync);
    sync();
    disposers.add(() => {
      listeners.clear();
      clearTimeout(expiry);
      stopList();
      stopRun?.();
    });
  };

  return {
    marks: () => view,
    version: () => version,
    subscribe(listener) {
      listeners.add(listener);
      if (!started) open();
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
