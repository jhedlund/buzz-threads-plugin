// Pinned and done marks as one live state per relay session, shared by the
// Threads page and the controls inside a thread, so a change made in either
// shows in both at once. Reads and writes run one at a time, so a read never
// lands after a later write it doesn't include, and each change shows at once
// while it saves.
import type { RelaySession } from "./host.ts";
import {
  applyChange,
  isDone,
  type MarkChange,
  type Marks,
  marksStore,
  type Saved,
} from "./marks.ts";
import { type Frontier, retryDelay } from "./stores.ts";

/** How often a watched state looks for a marks store another device created. */
export const STORE_LOOKUP_MS = 60_000;
/** A state nobody watched for longer than this reads again when watched. */
export const STALE_MS = 15_000;
const FOLLOW_DEBOUNCE_MS = 300;
const TIMEOUT_MS = 20_000;

export type MarksView = Readonly<{
  saved?: Saved | undefined;
  /** Saved marks with queued changes applied; undefined while unreadable. */
  marks?: Marks | undefined;
  error?: string | undefined;
  /** The first read finished (or a cached record stands in for it). */
  settled: boolean;
  /** Why the saved record can't be changed, when it can't. */
  readOnly?: string | undefined;
}>;

export type MarksState = Readonly<{
  snapshot(): MarksView;
  /** Watching keeps it live: it reads when first watched (or stale), follows
   * the store channel and looks for a store created elsewhere. */
  subscribe(listener: () => void): () => void;
  reload(): void;
  /** Shows `change` at once and queues its write. Resolves with why the
   * write failed (the change is then dropped), or undefined once saved. */
  mark(change: MarkChange): Promise<string | undefined>;
  /** A cached record to show until the first read, when nothing is held. */
  seed(cached: { channel?: string | undefined; marks: Marks } | undefined): void;
  dispose(): void;
}>;

type Session = Parameters<typeof marksStore>[0];
type Handle = unknown;
export type Timers = Readonly<{
  after(ms: number, run: () => void): Handle;
  every(ms: number, run: () => void): Handle;
  cancel(handle: Handle): void;
  now(): number;
}>;
const realTimers: Timers = {
  after: (ms, run) => setTimeout(run, ms),
  every: (ms, run) => setInterval(run, ms),
  cancel: (handle) => {
    clearTimeout(handle as ReturnType<typeof setTimeout>);
    clearInterval(handle as ReturnType<typeof setInterval>);
  },
  now: () => Date.now(),
};

const message = (cause: unknown) =>
  cause instanceof Error ? cause.message : String(cause);

export function createMarksState(
  session: Session,
  viewer: string,
  timers: Timers = realTimers,
): MarksState {
  const store = marksStore(session, viewer);
  const listeners = new Set<() => void>();
  let saved: Saved | undefined;
  let pending: readonly MarkChange[] = [];
  let error: string | undefined;
  let settled = false;
  let view: MarksView = { settled };
  let queue = Promise.resolve();
  let disposed = false;
  let controller = new AbortController();
  /** When the state was last known current: a read, or watching ending. */
  let syncedAt = -Infinity;
  let stopWatching: (() => void) | undefined;
  /** Live revisions seen; `dirty` while one hasn't been read yet. */
  let revisions = 0;
  let dirty = false;
  /** The shown error came from a read, so the next good read clears it. */
  let loadError = false;
  let failures = 0;
  let retry: Handle;
  const watched = () => listeners.size > 0;
  const needsRead = () => !saved || dirty || timers.now() - syncedAt > STALE_MS;

  const publish = () => {
    let marks: Marks | undefined;
    if (saved?.parsed.status === "ok") {
      marks = saved.parsed.marks;
      for (const change of pending) marks = applyChange(marks, change);
    }
    view = {
      saved,
      marks,
      error,
      settled,
      readOnly: saved?.parsed.status === "unreadable" ? saved.parsed.reason : undefined,
    };
    for (const listener of [...listeners]) listener();
  };
  const keep = (next: Saved) => {
    if (disposed) return;
    const channelChanged = next.channel !== saved?.channel;
    saved = next;
    syncedAt = timers.now();
    publish();
    if (channelChanged && stopWatching) watch();
  };
  const signal = () => AbortSignal.any([controller.signal, AbortSignal.timeout(TIMEOUT_MS)]);
  const enqueue = (task: () => Promise<void>) => {
    queue = queue.then(() => (disposed ? undefined : task()));
  };
  /** Reads the record. A failed read while watched tries again with backoff,
   * so a relay outage at open doesn't leave the marks missing. */
  const load = (reportErrors: boolean) =>
    enqueue(() => {
      const seen = revisions;
      return store
        .load(signal())
        .then((next) => {
          if (disposed) return;
          failures = 0;
          if (revisions === seen) dirty = false;
          if (loadError) {
            loadError = false;
            error = undefined;
          }
          keep(next);
        })
        .catch((cause) => {
          if (disposed) return;
          failures++;
          if (reportErrors || loadError || !saved) {
            error = message(cause);
            loadError = true;
            publish();
          }
          if (watched() && retry === undefined)
            retry = timers.after(retryDelay(failures), () => {
              retry = undefined;
              if (watched()) load(false);
            });
        })
        .finally(() => {
          if (!disposed && !settled) {
            settled = true;
            publish();
          }
        });
    });

  /** Follows the store channel, or looks for one once a minute until it exists. */
  const watch = () => {
    stopWatching?.();
    const channel = saved?.channel;
    if (channel) {
      let timer: Handle;
      const stop = store.follow(channel, () => {
        // Dirty until a read that started after this revision lands, so a
        // view closed during the debounce still reads on its next open.
        revisions++;
        dirty = true;
        if (timer !== undefined) timers.cancel(timer);
        timer = timers.after(FOLLOW_DEBOUNCE_MS, () => load(false));
      });
      stopWatching = () => {
        if (timer !== undefined) timers.cancel(timer);
        stop();
      };
    } else {
      // Until a store exists there is no channel to follow, and the system
      // channel another device creates never appears in the channel list.
      const timer = timers.every(STORE_LOOKUP_MS, () => {
        if (saved && !saved.channel && saved.parsed.status === "ok") load(false);
      });
      stopWatching = () => timers.cancel(timer);
    }
  };

  return {
    snapshot: () => view,
    subscribe(listener) {
      if (disposed) return () => {};
      listeners.add(listener);
      if (listeners.size === 1) {
        if (needsRead()) load(true);
        watch();
      }
      return () => {
        if (!listeners.delete(listener) || listeners.size) return;
        stopWatching?.();
        stopWatching = undefined;
        if (retry !== undefined) timers.cancel(retry);
        retry = undefined;
        if (saved && !dirty && !loadError) syncedAt = timers.now();
      };
    },
    reload() {
      error = undefined;
      loadError = false;
      publish();
      load(true);
    },
    mark(change) {
      if (disposed) return Promise.resolve(undefined);
      error = undefined;
      loadError = false;
      pending = [...pending, change];
      publish();
      let failure: string | undefined;
      enqueue(async () => {
        try {
          keep(await store.write(change, signal()));
        } catch (cause) {
          if (disposed) return;
          error = failure = message(cause);
          await store.load(signal()).then(keep).catch(() => {});
        } finally {
          pending = pending.filter((c) => c !== change);
          if (!disposed) publish();
        }
      });
      return queue.then(() => failure);
    },
    seed(cached) {
      if (saved || !cached) return;
      saved = { channel: cached.channel, parsed: { status: "ok", marks: cached.marks } };
      settled = true;
      publish();
      if (stopWatching) watch();
    },
    dispose() {
      disposed = true;
      controller.abort();
      controller = new AbortController();
      stopWatching?.();
      stopWatching = undefined;
      listeners.clear();
      if (retry !== undefined) timers.cancel(retry);
      retry = undefined;
    },
  };
}

// One state per session and viewer, owned by the plugin revision: index.tsx
// disposes them with the other stores.
let states = new WeakMap<object, Map<string, MarksState>>();
const live = new Set<MarksState>();

export function marksState(session: RelaySession, viewer: string): MarksState {
  let byViewer = states.get(session);
  if (!byViewer) states.set(session, (byViewer = new Map()));
  let state = byViewer.get(viewer);
  if (!state) {
    byViewer.set(viewer, (state = createMarksState(session, viewer)));
    live.add(state);
  }
  return state;
}

export function disposeMarksStates() {
  for (const state of live) state.dispose();
  live.clear();
  states = new WeakMap();
}

/** The change marking a thread pinned or done (or not) now. A done mark
 * keeps the thread's activity as the person saw it (see Mark), so anything
 * newer reopens it. `seen` is that activity's newest second and its replies. */
export function markChange(
  kind: MarkChange["kind"],
  thread: Readonly<{ root: string; channel: string; activeAt: number }>,
  on: boolean,
  seen?: Readonly<{ at: number; ids: readonly string[] }>,
  now = Date.now(),
): MarkChange {
  return {
    kind,
    root: thread.root,
    channel: thread.channel,
    on,
    at: now,
    ...(kind === "done" &&
      on && {
        activityAt: thread.activeAt,
        activityIds: seen?.at === thread.activeAt ? seen.ids : [],
      }),
  };
}

/** One titled thread's marks as the Threads page groups it: a title change
 * counts as activity, and replies in the newest second count only when that
 * second is a reply's; an unread reply keeps it open. */
export function threadMarkState(
  marks: Marks,
  thread: Readonly<{ root: string; channel: string; titledAt: number }>,
  frontier: Frontier | undefined,
  unread: number,
) {
  const activeAt = Math.max(thread.titledAt, frontier?.at ?? 0);
  const pinned = !!marks.pins[thread.root];
  const done =
    !unread &&
    isDone(marks.done[thread.root], activeAt, frontier?.at === activeAt ? frontier.ids : []);
  return { pinned, done, activeAt };
}
