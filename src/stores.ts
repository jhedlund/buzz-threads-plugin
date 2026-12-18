// Live titles and their reply activity, one of each per relay session, read
// by the page, its badge and the channel chip. Ported from buzz-app's
// thread-title-store.ts and thread-activity-store.ts (threads branch).
//
// Titles: the relay's current read is the only authority. A live title
// revision only marks its channel stale, and a debounced read of the stale
// channels replaces their titles; NIP-AR orders revisions by `prev`, not by
// time, so live events are never applied as-is. Reads: ceil(joined/100) when
// the first reader subscribes and whenever the joined set changes, then one
// per burst of title changes; a failed read retries with jittered backoff.
//
// Activity: each title gets one `#e` read when it appears; live replies keep
// it current from then on, for the life of the session.
import type { RelaySession } from "./host.ts";
import {
  activityKey,
  noteReplies,
  readActivity,
  readRootAuthors,
  readTitles,
  staleChannels,
  type ThreadTitle,
} from "./titles.ts";

const TITLE_DEBOUNCE_MS = 300;
const RETRY_BASE_MS = 5_000;
const RETRY_CAP_MS = 5 * 60_000;
export const retryDelay = (failures: number, random = Math.random) =>
  Math.min(RETRY_BASE_MS * 2 ** (failures - 1), RETRY_CAP_MS) *
  (0.5 + random());

export type ThreadTitles = Readonly<{
  /** By activityKey(channel, root); undefined until the first read settles. */
  titles: ReadonlyMap<string, ThreadTitle> | undefined;
  /** Some channel batch couldn't be read in full (offset cap, or titles
   * kept changing under the read). */
  partial: boolean;
  error?: string | undefined;
}>;

export type TitleStore = Readonly<{
  snapshot(): ThreadTitles;
  subscribe(listener: () => void): () => void;
  get(channelId: string, rootId: string): ThreadTitle | undefined;
  refresh(): void;
  /** A write this client made, shown before the relay's echo is re-read. */
  apply(channelId: string, rootId: string, title: ThreadTitle | undefined): void;
}>;

// Stores outlive any one page, so the plugin owns their lifetime: its
// ctx.effect cleanup calls disposeStores() on disable, reload or teardown.
let titleStores = new WeakMap<RelaySession, TitleStore>();
let activityStores = new WeakMap<RelaySession, ActivityStore>();
const disposers = new Set<() => void>();
export function disposeStores() {
  for (const dispose of [...disposers]) dispose();
  disposers.clear();
  titleStores = new WeakMap();
  activityStores = new WeakMap();
}

export function titleStore(session: RelaySession): TitleStore {
  let store = titleStores.get(session);
  if (!store) titleStores.set(session, (store = createTitleStore(session)));
  return store;
}

function createTitleStore(session: RelaySession): TitleStore {
  const listeners = new Set<() => void>();
  let state: ThreadTitles = { titles: undefined, partial: false };
  const set = (next: Partial<ThreadTitles>) => {
    state = { ...state, ...next };
    for (const listener of [...listeners]) listener();
  };
  let channelKey: string | undefined;
  let stopRun: (() => void) | undefined;
  let stopList: (() => void) | undefined;

  const start = (ids: readonly string[]) => {
    stopRun?.();
    const read = session.snapshotRead;
    const joined = new Set(ids);
    if (state.titles)
      set({
        titles: new Map([...state.titles].filter(([, t]) => joined.has(t.channel))),
      });
    if (!read || !ids.length) {
      stopRun = undefined;
      return set({ titles: new Map(), partial: false, error: undefined });
    }
    const controller = new AbortController();
    const { signal } = controller;
    const stale = new Set<string>();
    const failed = new Set<string>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    let reading = false;
    let partial = new Set<string>();
    const run = (channels: readonly string[], first: boolean) => {
      reading = true;
      readTitles(read, channels, signal)
        .then((found) => {
          if (signal.aborted) return;
          const titles = new Map(
            first
              ? []
              : [...(state.titles ?? [])].filter(([, t]) => !channels.includes(t.channel)),
          );
          for (const t of found.titles) titles.set(activityKey(t.channel, t.root), t);
          partial = new Set(first ? [] : [...partial].filter((c) => !channels.includes(c)));
          if (found.partial) for (const c of channels) partial.add(c);
          for (const c of channels) failed.delete(c);
          if (!failed.size) failures = 0;
          set({ titles, partial: partial.size > 0, error: undefined });
        })
        .catch((cause) => {
          if (signal.aborted) return;
          for (const c of channels) {
            failed.add(c);
            stale.delete(c);
          }
          failures += 1;
          clearTimeout(retry);
          retry = setTimeout(() => {
            for (const c of failed) stale.add(c);
            failed.clear();
            flush();
          }, retryDelay(failures));
          set({
            ...(!state.titles && { titles: new Map() }),
            error: cause instanceof Error ? cause.message : String(cause),
          });
        })
        .finally(() => {
          reading = false;
          if (!signal.aborted && stale.size) flush();
        });
    };
    const flush = () => {
      clearTimeout(timer);
      timer = undefined;
      if (reading) return;
      const channels = [...stale];
      stale.clear();
      if (channels.length) run(channels, false);
    };
    const stopFollow = session.artifacts.follow(ids, (events) => {
      void staleChannels(events, joined).then((changed) => {
        if (signal.aborted || !changed.size) return;
        for (const channel of changed) if (!failed.has(channel)) stale.add(channel);
        if (!stale.size || reading) return;
        clearTimeout(timer);
        timer = setTimeout(flush, TITLE_DEBOUNCE_MS);
      });
    });
    run(ids, true);
    stopRun = () => {
      controller.abort();
      clearTimeout(timer);
      clearTimeout(retry);
      stopFollow();
    };
  };

  // Restarts when the joined set changes; a background list refresh with the
  // same channels reads nothing.
  const sync = () => {
    const list = session.channels.list();
    if (list.status === "error")
      return set({
        ...(!state.titles && { titles: new Map() }),
        error: list.error || "Couldn't load your channels.",
      });
    if (list.status !== "ready" && !list.channels.length) return;
    const ids = [...new Set(list.channels.map((c) => c.id))].sort();
    const key = ids.join(",");
    if (key === channelKey) return;
    channelKey = key;
    start(ids);
  };
  const open = () => {
    if (!session.snapshotRead) return set({ titles: new Map() });
    session.channels.ensureList();
    stopList = session.channels.subscribeList(sync);
    sync();
  };
  const close = () => {
    stopList?.();
    stopRun?.();
    stopList = stopRun = channelKey = undefined;
  };
  disposers.add(() => {
    listeners.clear();
    close();
  });

  return {
    snapshot: () => state,
    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1) open();
      return () => {
        if (!listeners.delete(listener) || listeners.size) return;
        close();
      };
    },
    get: (channelId, rootId) => state.titles?.get(activityKey(channelId, rootId)),
    refresh() {
      if (!listeners.size) return;
      close();
      open();
    },
    apply(channelId, rootId, title) {
      const titles = new Map(state.titles);
      const key = activityKey(channelId, rootId);
      if (title) titles.set(key, title);
      else titles.delete(key);
      set({ titles });
    },
  };
}

/** A titled thread's newest reply second, and the ids of its replies in
 * that second (the frontier a done mark compares). The activity store also
 * gives those replies' authors; other views of the frontier leave them out. */
export type Frontier = Readonly<{
  at: number;
  ids: readonly string[];
  authors?: readonly string[];
}>;

/** The newest of several views of one thread's activity; views of the same
 * second pool their reply ids. */
export function newestFrontier(candidates: Iterable<Frontier | undefined>) {
  let best: Frontier | undefined;
  for (const c of candidates) {
    if (!c) continue;
    if (!best || c.at > best.at) best = c;
    else if (c.at === best.at)
      best = { at: c.at, ids: [...new Set([...best.ids, ...c.ids])].sort() };
  }
  return best;
}

export type ActivityStore = Readonly<{
  /** By activityKey; titled threads with a known reply only. */
  snapshot(): ReadonlyMap<string, Frontier>;
  /** True once titles are in and no reply read is in flight: the order the
   * page shows then won't move except for new activity. */
  settled(): boolean;
  /** True once this thread's replies were read successfully; a failed read
   * keeps it false while the read is retried. */
  known(channelId: string, rootId: string): boolean;
  /** By activityKey: the root's author, for titled threads read with no
   * replies. */
  rootAuthors(): ReadonlyMap<string, string>;
  subscribe(listener: () => void): () => void;
  refresh(): void;
}>;

export function activityStore(session: RelaySession): ActivityStore {
  let store = activityStores.get(session);
  if (!store) activityStores.set(session, (store = createActivityStore(session)));
  return store;
}

function createActivityStore(session: RelaySession): ActivityStore {
  const titles = titleStore(session);
  const listeners = new Set<() => void>();
  const latest = new Map<string, number>();
  const ids = new Map<string, ReadonlySet<string>>();
  const authors = new Map<string, ReadonlySet<string>>();
  const roots = new Map<string, string>();
  let rootsView: ReadonlyMap<string, string> = new Map();
  const read = new Set<string>();
  /** Roots whose reply read succeeded. */
  const known = new Set<string>();
  let failures = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let snapshot: ReadonlyMap<string, Frontier> = new Map();
  let controller = new AbortController();
  let started = false;
  let inflight = 0;
  let titlesIn = false;
  const publish = () => {
    snapshot = new Map(
      [...latest].map(([key, at]) => [
        key,
        {
          at,
          ids: [...(ids.get(key) ?? [])].sort(),
          authors: [...(authors.get(key) ?? [])].sort(),
        },
      ]),
    );
    rootsView = new Map(roots);
    for (const listener of [...listeners]) listener();
  };
  const onTitles = () => {
    const current = titles.snapshot().titles;
    if (!current) return;
    if (!titlesIn) {
      titlesIn = true;
      if (!current.size) publish();
    }
    let dropped = false;
    for (const key of [...latest.keys()])
      if (!current.has(key)) {
        dropped = latest.delete(key) || dropped;
        ids.delete(key);
        authors.delete(key);
      }
    for (const key of [...read]) if (!current.has(key)) read.delete(key);
    for (const key of [...known]) if (!current.has(key)) known.delete(key);
    for (const key of [...roots.keys()])
      if (!current.has(key)) dropped = roots.delete(key) || dropped;
    if (dropped) publish();
    const fresh = [...current].filter(([key]) => !read.has(key));
    if (!fresh.length) return;
    for (const [key] of fresh) read.add(key);
    const seen = new Map<string, ReadonlySet<string>>();
    const seenAuthors = new Map<string, ReadonlySet<string>>();
    const failed = new Set<string>();
    const signal = controller.signal;
    const relayRead = (
      filters: readonly Record<string, unknown>[],
      options: { signal: AbortSignal },
    ) => session.read(filters, options);
    let rootsFound = new Map<string, string>();
    // A failed root read leaves the replies known; the thread is just read
    // again later, with backoff, as a failed reply read is.
    const rootFailed = new Set<string>();
    inflight++;
    readActivity(
      relayRead,
      fresh.map(([, title]) => title),
      signal,
      seen,
      failed,
      seenAuthors,
    )
      // A thread with no replies yet is still someone's: its root's author
      // decides whether an agent started it and is waiting on a person.
      .then(async (times) => {
        const replyless = fresh
          .filter(([key]) => !failed.has(key) && !times.has(key) && !latest.has(key))
          .map(([, title]) => title);
        if (replyless.length)
          rootsFound = await readRootAuthors(relayRead, replyless, signal, rootFailed);
        return times;
      })
      .then(
        (times) => {
          if (signal.aborted) return;
          for (const [key] of fresh) if (!failed.has(key)) known.add(key);
          // Failed roots are read again later, with backoff.
          for (const key of [...failed, ...rootFailed]) read.delete(key);
          if (!failed.size && !rootFailed.size) failures = 0;
          else if (retry === undefined) {
            failures++;
            retry = setTimeout(() => {
              retry = undefined;
              if (!signal.aborted) onTitles();
            }, retryDelay(failures));
          }
          const now = titles.snapshot().titles;
          for (const [key, pubkey] of rootsFound) if (now?.has(key)) roots.set(key, pubkey);
          for (const [key, at] of times) {
            const was = latest.get(key) ?? 0;
            if (!now?.has(key) || at < was) continue;
            const found = seen.get(key) ?? new Set<string>();
            const by = seenAuthors.get(key) ?? new Set<string>();
            ids.set(key, at > was ? found : new Set([...(ids.get(key) ?? []), ...found]));
            authors.set(key, at > was ? by : new Set([...(authors.get(key) ?? []), ...by]));
            latest.set(key, at);
          }
        },
        () => {},
      )
      .finally(() => {
        inflight--;
        publish();
      });
  };
  const start = () => {
    started = true;
    const stopTitles = titles.subscribe(onTitles);
    // Replay too: a reply that arrived while disconnected comes back in the
    // reconnect replay, and no new #e read would find it for a row already read.
    const stopLive = session.subscribeLive(
      ({ events }) => {
        const current = titles.snapshot().titles;
        if (!current?.size) return;
        const channels = new Set([...current.values()].map((t) => t.channel));
        if (noteReplies(events, channels, new Set(current.keys()), latest, ids, authors))
          publish();
      },
      { replay: true },
    );
    disposers.add(() => {
      clearTimeout(retry);
      controller.abort();
      listeners.clear();
      stopTitles();
      stopLive();
    });
    onTitles();
  };
  return {
    snapshot: () => snapshot,
    settled: () => titlesIn && inflight === 0,
    known: (channelId, rootId) => known.has(activityKey(channelId, rootId)),
    rootAuthors: () => rootsView,
    subscribe(listener) {
      listeners.add(listener);
      if (!started) start();
      return () => {
        listeners.delete(listener);
      };
    },
    refresh() {
      controller.abort();
      controller = new AbortController();
      clearTimeout(retry);
      retry = undefined;
      failures = 0;
      read.clear();
      known.clear();
      titles.refresh();
      onTitles();
    },
  };
}
