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
// A mark counts until it expires, is deleted, someone other than its agent
// replies after it, or its agent starts another turn in the thread after it
// (normally the wake when the background work finishes).
import type { AgentActivitySnapshot, EventTemplate, NostrEvent, RelaySession } from "./host.ts";
import { activityKey, ARTIFACT_KIND, tag, uuidv5 } from "./titles.ts";

export const BACKGROUND_TYPE = "jhedlund.thread-background";
export const BACKGROUND_NAMESPACE = "c3ce95d1-c476-4fa8-8394-1e8f725efa50";
export const MAX_NOTE_LENGTH = 200;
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
    until: deleted ? 0 : until,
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
      ...(plan.op === "delete" ? [] : [["until", String(at + Math.round(hours * 3600))]]),
    ],
  };
}

/** Current background records in `channels`, newest head per `d`. */
export async function readBackground(
  read: (
    filters: readonly Record<string, unknown>[],
    options: { signal: AbortSignal },
  ) => Promise<readonly NostrEvent[]>,
  channels: readonly string[],
  signal: AbortSignal,
) {
  const marks: BackgroundMark[] = [];
  for (let at = 0; at < channels.length; at += BATCH) {
    const batch = channels.slice(at, at + BATCH);
    const events = await read(
      [
        {
          kinds: [ARTIFACT_KIND],
          "#h": batch,
          "#type": [BACKGROUND_TYPE],
          artifact: "current",
          limit: PAGE,
        },
      ],
      { signal },
    );
    for (const event of events) {
      const mark = await parseBackground(event);
      if (mark && batch.includes(mark.channel)) marks.push(mark);
    }
  }
  return marks;
}

/** When each agent last started a turn in each thread, in Unix ms, keyed
 * `<activityKey> <agent>`. Local work carries its start; a relay turn or
 * typing row counts from when it was first seen working, `seenAt`. With no
 * `seenAt` (the first look, when a turn already running may be the one that
 * set a mark), such rows are only noted as working. Updates `starts` and
 * `working` in place; returns whether any start moved. */
export function noteTurnStarts(
  snapshot: AgentActivitySnapshot,
  starts: Map<string, number>,
  working: Set<string>,
  seenAt: number | undefined,
) {
  const current = new Map<string, number | undefined>();
  const local = new Set<string>();
  const localStarts = new Map<string, number>();
  for (const row of snapshot.local ?? []) {
    local.add(`${row.channelId} ${row.agent}`);
    // Settled local rows count too: their starts say a turn ran here even
    // when nothing watched it run.
    if (!row.threadRootId || row.startedAt === undefined) continue;
    const id = `${activityKey(row.channelId, row.threadRootId)} ${row.agent.toLowerCase()}`;
    localStarts.set(id, Math.max(row.startedAt, localStarts.get(id) ?? -1));
  }
  if (snapshot.status === "listening") {
    const remote = [
      ...snapshot.turns.filter((t) => t.state === "working"),
      ...snapshot.typing,
    ];
    for (const row of remote)
      if (row.channelId && row.threadRootId && !local.has(`${row.channelId} ${row.agent}`)) {
        const id = `${activityKey(row.channelId, row.threadRootId)} ${row.agent.toLowerCase()}`;
        if (!current.has(id)) current.set(id, undefined);
      }
  }
  let moved = false;
  for (const [id, start] of localStarts)
    if (start > (starts.get(id) ?? -1)) {
      starts.set(id, start);
      moved = true;
    }
  for (const [id, startedAt] of current) {
    const start = startedAt ?? (working.has(id) ? undefined : seenAt);
    if (start !== undefined && start > (starts.get(id) ?? -1)) {
      starts.set(id, start);
      moved = true;
    }
  }
  working.clear();
  for (const id of current.keys()) working.add(id);
  return moved;
}

/** Whether a mark still counts at `nowSeconds`. `newest` is the thread's
 * newest reply second and its authors; `startedAt` is when its agent last
 * started a turn in the thread (Unix ms). */
export function markActive(
  mark: BackgroundMark | undefined,
  nowSeconds: number,
  newest: Readonly<{ at: number; authors?: readonly string[] | undefined }> | undefined,
  startedAt: number | undefined,
) {
  if (!mark || mark.deleted || mark.until <= nowSeconds) return false;
  if (startedAt !== undefined && Math.floor(startedAt / 1000) > mark.at) return false;
  if (newest && newest.at > mark.at && newest.authors?.some((a) => a.toLowerCase() !== mark.agent))
    return false;
  return true;
}

export type BackgroundStore = Readonly<{
  /** The newest live mark per thread (activityKey), any agent. */
  marks(): ReadonlyMap<string, readonly BackgroundMark[]>;
  /** When `agent` last started a turn in the thread, in Unix ms. */
  startedAt(key: string, agent: string): number | undefined;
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
  const starts = new Map<string, number>();
  const working = new Set<string>();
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
  let looked = false;
  const observe = () => {
    const seenAt = looked ? Date.now() : undefined;
    looked = true;
    if (noteTurnStarts(session.agentActivity.snapshot(), starts, working, seenAt)) {
      version++;
      for (const listener of [...listeners]) listener();
    }
  };
  const open = () => {
    started = true;
    session.channels.ensureList();
    const stopList = session.channels.subscribeList(sync);
    const stopActivity = session.agentActivity.subscribe(observe);
    observe();
    sync();
    disposers.add(() => {
      listeners.clear();
      clearTimeout(expiry);
      stopList();
      stopActivity();
      stopRun?.();
    });
  };

  return {
    marks: () => view,
    startedAt: (key, agent) => starts.get(`${key} ${agent.toLowerCase()}`),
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
