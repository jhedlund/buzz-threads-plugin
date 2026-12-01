// The Threads page: named threads across joined channels, newest activity
// first, with rename, channel filter, unread and mark read, working agents,
// and pinned and done groups. Ported from buzz-app's ThreadsPage.tsx
// (threads branch) onto host classes and tokens.
import type { Navigation, RelayData, RelaySession } from "./host.ts";
import {
  applyChange,
  type MarkChange,
  type MarkKind,
  marksStore,
  partition,
  type Saved,
  isDone,
} from "./marks.ts";
import { React } from "./react.ts";
import { relativeTime, workingDuration } from "./signals.ts";
import { readCache, writeCache, type PageCache } from "./cache.ts";
import { activityStore, type Frontier, titleStore } from "./stores.ts";
import { activityKey, normalizeTitle, type Row, writeTitle } from "./titles.ts";
import {
  CaretDownIcon,
  CaretRightIcon,
  CheckCircleFilledIcon,
  CheckCircleIcon,
  ChecksIcon,
  PencilIcon,
  PinFilledIcon,
  PinIcon,
  RefreshIcon,
  WorkingDots,
  useActivity,
  useActivitySettled,
  useChannelNames,
  useRelay,
  useThreadSignals,
  useTitles,
} from "./ui.tsx";

const ALL = "";
/** Longest a first open with nothing cached waits for reply times. */
const COLD_WAIT_MS = 4000;
/** How often an open page looks for a marks store another device created. */
const STORE_LOOKUP_MS = 60_000;
const message = (cause: unknown) =>
  cause instanceof Error ? cause.message : String(cause);

const pad = "var(--space-2) var(--space-panel-inset, 1rem)";
const iconButton: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  width: "1.75rem",
  height: "1.75rem",
  padding: 0,
  border: "none",
  borderRadius: "var(--radius-control, 6px)",
  background: "transparent",
  color: "var(--text-subtle)",
  cursor: "pointer",
};

export function ThreadsPage({
  relay,
  navigation,
  renameHint,
}: {
  relay: RelayData;
  navigation: Navigation;
  renameHint: string;
}) {
  const connection = useRelay(relay);
  const { viewer, scope } = connection;
  const ready =
    connection.status === "ready" && !!viewer && !!scope?.endsWith(`:${viewer}`);
  return (
    <div
      data-jhedlund-threads=""
      style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}
    >
      {ready && viewer && scope ? (
        <ThreadsView
          key={`${scope}:${connection.generation}`}
          session={connection.session}
          viewer={viewer}
          scope={scope}
          communityOrigin={scope.slice(0, -(viewer.length + 1))}
          navigation={navigation}
          renameHint={renameHint}
        />
      ) : (
        <>
          <Header />
          <p className="text-body text-subtle" style={{ margin: 0, padding: pad }}>
            {connection.status === "connecting"
              ? "Connecting…"
              : "Choose a community to see its threads."}
          </p>
        </>
      )}
    </div>
  );
}

function Header({ onRefresh }: { onRefresh?: () => void }) {
  return (
    <header
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "var(--space-2)",
        padding: pad,
        flex: "none",
      }}
    >
      <h1 style={{ margin: 0, fontSize: "1rem" }}>Threads</h1>
      {onRefresh && (
        <button
          type="button"
          style={iconButton}
          aria-label="Refresh threads"
          title="Refresh"
          onClick={onRefresh}
        >
          <RefreshIcon />
        </button>
      )}
    </header>
  );
}

/** Inline rename: Enter or leaving saves (blank clears), Escape cancels. */
function TitleField({
  title,
  onDone,
}: {
  title: string;
  onDone(draft: string | undefined): void;
}) {
  const done = React.useRef(false);
  const finish = (draft: string | undefined) => {
    if (done.current) return;
    done.current = true;
    onDone(draft);
  };
  return (
    <input
      aria-label={`Title for ${title}`}
      defaultValue={title}
      autoFocus
      style={{ width: "100%", boxSizing: "border-box" }}
      onKeyDown={(event) => {
        if (event.key === "Enter") finish(event.currentTarget.value);
        if (event.key === "Escape") finish(undefined);
      }}
      onBlur={(event) => finish(event.currentTarget.value)}
    />
  );
}

/** The marks each session last read or wrote, so a reopened page draws its
 * groups at once and the read on open only refreshes them. */
const lastMarks = new WeakMap<object, Saved>();

/** Saved marks plus queued changes. Reads and writes run one at a time, so a
 * read never lands after a later write it doesn't include, and each change
 * shows at once while it saves. */
function useMarks(
  session: RelaySession,
  viewer: string,
  generation: number,
  cached?: PageCache["marks"],
) {
  const store = React.useMemo(() => marksStore(session, viewer), [session, viewer]);
  const [saved, setSaved] = React.useState<Saved | undefined>(
    () =>
      lastMarks.get(session) ??
      (cached && { channel: cached.channel, parsed: { status: "ok", marks: cached.marks } }),
  );
  const [pending, setPending] = React.useState<readonly MarkChange[]>([]);
  const [error, setError] = React.useState<string>();
  const [settled, setSettled] = React.useState(() => lastMarks.has(session) || !!cached);
  const queue = React.useRef(Promise.resolve());
  const keep = React.useCallback(
    (next: Saved) => {
      lastMarks.set(session, next);
      setSaved(next);
    },
    [session],
  );
  React.useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    queue.current = queue.current.then(() =>
      store
        .load(AbortSignal.any([signal, AbortSignal.timeout(20_000)]))
        .then((next) => {
          if (!signal.aborted) keep(next);
        })
        .catch((cause) => {
          if (!signal.aborted) setError(message(cause));
        })
        .finally(() => {
          if (!signal.aborted) setSettled(true);
        }),
    );
    return () => controller.abort();
  }, [store, keep, generation]);
  // Marks changed on another device reload here, queued with local writes
  // so a reload never lands between a write and its result. Our own writes
  // echo back too; reloading after them is harmless.
  const channel = saved?.channel;
  // Until a store exists there is no channel to follow, and the system
  // channel another device creates never appears in the channel list, so
  // look for it once a minute while the page is open.
  React.useEffect(() => {
    if (channel || !saved || saved.parsed.status !== "ok") return;
    const controller = new AbortController();
    const timer = setInterval(() => {
      queue.current = queue.current.then(() =>
        store
          .load(AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]))
          .then((next) => {
            if (!controller.signal.aborted && next.channel) keep(next);
          })
          .catch(() => {}),
      );
    }, STORE_LOOKUP_MS);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [store, keep, channel, saved]);
  React.useEffect(() => {
    if (!channel) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();
    const stop = store.follow(channel, () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        queue.current = queue.current.then(() =>
          store
            .load(AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]))
            .then((next) => {
              if (!controller.signal.aborted) keep(next);
            })
            .catch(() => {}),
        );
      }, 300);
    });
    return () => {
      clearTimeout(timer);
      controller.abort();
      stop();
    };
  }, [store, keep, channel]);
  const marks = React.useMemo(() => {
    if (saved?.parsed.status !== "ok") return undefined;
    let shown = saved.parsed.marks;
    for (const change of pending) shown = applyChange(shown, change);
    return shown;
  }, [saved, pending]);
  /** `seen` is the thread's activity as shown when the person clicked: a
   * done mark keeps it, so anything newer reopens the thread however long
   * the write waits in the queue. */
  const mark = React.useCallback(
    (kind: MarkKind, row: Row, on: boolean, seen?: Frontier) => {
      setError(undefined);
      const change: MarkChange = {
        kind,
        root: row.root,
        channel: row.channel,
        on,
        at: Date.now(),
        ...(kind === "done" &&
          on && {
            activityAt: row.activeAt,
            activityIds: seen?.at === row.activeAt ? seen.ids : [],
          }),
      };
      setPending((current) => [...current, change]);
      const settle = () => setPending((current) => current.filter((c) => c !== change));
      queue.current = queue.current.then(async () => {
        try {
          keep(await store.write(change, AbortSignal.timeout(20_000)));
        } catch (cause) {
          setError(message(cause));
          await store
            .load(AbortSignal.timeout(20_000))
            .then(keep)
            .catch(() => {});
        } finally {
          settle();
        }
      });
    },
    [store, keep],
  );
  const readOnly =
    saved?.parsed.status === "unreadable" ? saved.parsed.reason : undefined;
  return { marks, mark, error, settled, readOnly, saved };
}

function ThreadsView({
  session,
  viewer,
  scope,
  communityOrigin,
  navigation,
  renameHint,
}: {
  session: RelaySession;
  viewer: string;
  scope: string;
  communityOrigin: string;
  navigation: Navigation;
  renameHint: string;
}) {
  const names = useChannelNames(session);
  const store = titleStore(session);
  const shared = useTitles(session);
  // The last page drawn on this device: shown until live reads replace it.
  const cache = React.useMemo(() => readCache(scope), [scope]);
  const titles = React.useMemo(
    () => (shared.titles ? [...shared.titles.values()] : cache?.titles),
    [shared.titles, cache],
  );
  const activity = useActivity(session);
  const activitySettled = useActivitySettled(session);
  const [generation, setGeneration] = React.useState(0);
  const marksState = useMarks(session, viewer, generation, cache?.marks);
  const { marks } = marksState;
  const [saveError, setSaveError] = React.useState<string>();
  const [filter, setFilter] = React.useState(ALL);
  const [editing, setEditing] = React.useState<string>();
  const [saving, setSaving] = React.useState<string>();
  const [showDone, setShowDone] = React.useState(false);
  const read = session.snapshotRead;
  const writer = session.configArtifactWriter;
  const error = saveError ?? marksState.error ?? shared.error;

  const refresh = () => {
    setSaveError(undefined);
    activityStore(session).refresh();
    setGeneration((g) => g + 1);
  };

  const signals = useThreadSignals(
    session,
    React.useMemo(() => [...new Set(titles?.map((t) => t.channel))], [titles]),
  );
  // A row's newest activity from three sources, newest wins: replies read or
  // seen live, the session's thread activity, and (until the first reply
  // reads finish) the cached page.
  const frontierOf = React.useCallback(
    (channel: string, root: string): Frontier | undefined => {
      const key = activityKey(channel, root);
      const candidates: Frontier[] = [];
      const live = activity.get(key);
      if (live) candidates.push(live);
      const latest = signals.latest.get(key);
      if (latest && latest.id !== root) candidates.push({ at: latest.at, ids: [latest.id] });
      const cached = cache?.activity[key];
      if (cached && !activitySettled) candidates.push(cached);
      let best: Frontier | undefined;
      for (const c of candidates)
        if (!best || c.at > best.at) best = c;
        else if (c.at === best.at)
          best = { at: c.at, ids: [...new Set([...best.ids, ...c.ids])].sort() };
      return best;
    },
    [activity, signals.latest, cache, activitySettled],
  );
  const rows = React.useMemo(
    () =>
      titles?.map(
        (t): Row => ({
          ...t,
          activeAt: Math.max(t.updatedAt, frontierOf(t.channel, t.root)?.at ?? 0),
        }),
      ),
    [titles, frontierOf],
  );
  // Remember this page for the next open, once live titles are in.
  const savedMarks = marksState.saved;
  React.useEffect(() => {
    const live = shared.titles;
    if (!live) return;
    const timer = setTimeout(() => {
      const all = [...live.values()];
      writeCache(scope, {
        titles: all,
        activity: Object.fromEntries(
          all.flatMap((t) => {
            const f = frontierOf(t.channel, t.root);
            return f ? [[activityKey(t.channel, t.root), f] as const] : [];
          }),
        ),
        ...(savedMarks?.parsed.status === "ok" && {
          marks: {
            ...(savedMarks.channel && { channel: savedMarks.channel }),
            marks: savedMarks.parsed.marks,
          },
        }),
      });
    }, 1000);
    return () => clearTimeout(timer);
  }, [scope, shared.titles, frontierOf, savedMarks]);

  const save = async (row: Row, draft: string | undefined) => {
    setEditing(undefined);
    if (!read || !writer) return;
    setSaving(row.root);
    setSaveError(undefined);
    try {
      const desired = draft === undefined ? undefined : normalizeTitle(draft);
      if (desired === row.title) return;
      const revision = await writeTitle(read, writer, row, desired, AbortSignal.timeout(20_000));
      // A title change is activity: updatedAt moves the row up.
      store.apply(
        row.channel,
        row.root,
        desired && revision
          ? {
              title: desired,
              channel: row.channel,
              root: row.root,
              revision,
              updatedAt: Math.floor(Date.now() / 1000),
            }
          : undefined,
      );
    } catch (cause) {
      setSaveError(message(cause));
    } finally {
      setSaving(undefined);
    }
  };

  const sorted = (rows ?? [])
    .filter((r) => filter === ALL || r.channel === filter)
    .sort((a, b) => b.activeAt - a.activeAt);
  const filterChannels = [...new Set((rows ?? []).map((r) => r.channel))]
    .map((id) => ({ value: id, label: names.get(id) ?? "Conversation" }))
    .sort((a, b) => a.label.localeCompare(b.label));

  const unreadOf = (row: Row) => signals.unread.get(activityKey(row.channel, row.root)) ?? 0;
  // The replies in a row's newest second count only when that second is a
  // reply's, not its title's.
  const idsAt = (row: Row) => {
    const frontier = frontierOf(row.channel, row.root);
    return frontier?.at === row.activeAt ? frontier.ids : [];
  };
  // One tick for the page, only while a working row shows a time.
  const timed = [...signals.working.values()].some((w) => w.startedAt !== undefined);
  const [now, setNow] = React.useState(Date.now);
  React.useEffect(() => {
    if (!timed) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [timed]);

  const markRead = async (row: Row) => {
    setSaveError(undefined);
    try {
      let prepared: () => Promise<unknown>;
      try {
        prepared = session.unread.prepareThreadRead(row.channel, row.root);
      } catch {
        // Unread state has only the roots this session has seen. A verified
        // read of the root lets it prepare the read; a second failure is real.
        await session.read([{ ids: [row.root], "#h": [row.channel], limit: 1 }], {
          signal: AbortSignal.timeout(20_000),
        });
        prepared = session.unread.prepareThreadRead(row.channel, row.root);
      }
      await prepared();
    } catch (cause) {
      setSaveError(message(cause));
    }
  };

  const open = (row: Row) =>
    void navigation.open({
      version: 1,
      kind: "conversation",
      scope: { viewer, communityOrigin },
      channelId: row.channel,
      messageId: row.root,
      threadRootId: row.root,
    });

  const canMark = !!marks && !marksState.readOnly;
  const renderRow = (row: Row) => {
    const pinned = !!marks?.pins[row.root];
    const unread = unreadOf(row);
    const done = !unread && isDone(marks?.done[row.root], row.activeAt, idsAt(row));
    const work = signals.working.get(activityKey(row.channel, row.root));
    const workLabel =
      work &&
      `${work.agents.length === 1 ? "An agent is" : `${work.agents.length} agents are`} working${work.startedAt === undefined ? "" : ` for ${workingDuration(work.startedAt, now)}`}`;
    return (
      <li key={`${row.channel} ${row.root}`} style={{ listStyle: "none" }}>
        {editing === row.root ? (
          <div style={{ padding: "var(--space-1) var(--space-2)" }}>
            <TitleField
              title={row.title}
              onDone={(draft) =>
                draft === undefined ? setEditing(undefined) : void save(row, draft)
              }
            />
          </div>
        ) : (
          // The whole row opens the thread through one button stretched under
          // it; the title's rename pencil and the mark buttons sit above it.
          <div
            data-row=""
            onContextMenu={(event) => {
              if (!writer || saving) return;
              event.preventDefault();
              setEditing(row.root);
            }}
            style={{
              position: "relative",
              display: "flex",
              alignItems: "center",
              gap: "var(--space-2)",
              padding: "var(--space-1) var(--space-1) var(--space-1) var(--space-2)",
              borderRadius: "var(--radius-control, 6px)",
            }}
          >
            <button
              type="button"
              aria-label={`Open ${row.title}`}
              aria-busy={saving === row.root || undefined}
              onClick={() => open(row)}
              style={{
                position: "absolute",
                inset: 0,
                padding: 0,
                border: "none",
                borderRadius: "inherit",
                background: "transparent",
                cursor: "pointer",
              }}
            />
            <span
              style={{
                position: "relative",
                display: "flex",
                flexDirection: "column",
                minWidth: 0,
                flex: 1,
                pointerEvents: "none",
              }}
            >
              <span style={{ display: "flex", alignItems: "center", gap: "var(--space-1)", minWidth: 0 }}>
                <span
                  className="text-body"
                  style={{
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    minWidth: 0,
                    color: unread ? "var(--text-navigation-unread)" : "var(--text-navigation)",
                    fontWeight: unread ? "var(--type-weight-semibold, 600)" : undefined,
                  }}
                >
                  {row.title}
                </span>
              </span>
              <span className="text-caption text-subtle">
                {names.get(row.channel) ?? "Conversation"} · {relativeTime(row.activeAt, now)}
              </span>
            </span>
            {work && (
              <span
                className="text-caption"
                role="img"
                aria-label={workLabel}
                style={{
                  position: "relative",
                  pointerEvents: "none",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "var(--space-1)",
                  color: "var(--text-subtle)",
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                <WorkingDots />
                {work.startedAt !== undefined && workingDuration(work.startedAt, now)}
              </span>
            )}
            {unread > 0 && (
              <span
                className="text-caption"
                aria-label={`${unread} unread ${unread === 1 ? "reply" : "replies"}`}
                style={{
                  position: "relative",
                  pointerEvents: "none",
                  minWidth: "1.25rem",
                  padding: "0 0.375rem",
                  borderRadius: "999px",
                  textAlign: "center",
                  background: "var(--affordance-prominent-mark)",
                  color: "var(--text-on-prominent, #fff)",
                }}
              >
                {unread}
              </span>
            )}
            <span style={{ position: "relative", display: "flex", flex: "none" }}>
              {writer && (
                <span data-reveal="" style={{ marginInlineEnd: "var(--space-2)" }}>
                  <button
                    type="button"
                    style={iconButton}
                    aria-label={`Rename ${row.title}`}
                    title="Rename (or right-click the row)"
                    disabled={!!saving}
                    onClick={() => setEditing(row.root)}
                  >
                    <PencilIcon />
                  </button>
                </span>
              )}
              {unread > 0 && (
                <span data-reveal="">
                  <button
                    type="button"
                    style={iconButton}
                    aria-label={`Mark ${row.title} read`}
                    title="Mark read"
                    onClick={() => void markRead(row)}
                  >
                    <ChecksIcon />
                  </button>
                </span>
              )}
              {canMark && (
                <>
                  <span data-reveal={done ? undefined : ""}>
                    <button
                      type="button"
                      style={iconButton}
                      aria-label={`${done ? "Reopen" : "Mark done"} ${row.title}`}
                      aria-pressed={done}
                      title={done ? "Reopen" : "Mark done"}
                      onClick={() => marksState.mark("done", row, !done, frontierOf(row.channel, row.root))}
                    >
                      {done ? <CheckCircleFilledIcon /> : <CheckCircleIcon />}
                    </button>
                  </span>
                  <span data-reveal={pinned ? undefined : ""}>
                    <button
                      type="button"
                      style={iconButton}
                      aria-label={`${pinned ? "Unpin" : "Pin"} ${row.title}`}
                      aria-pressed={pinned}
                      title={pinned ? "Unpin" : "Pin"}
                      onClick={() => marksState.mark("pins", row, !pinned)}
                    >
                      {pinned ? <PinFilledIcon /> : <PinIcon />}
                    </button>
                  </span>
                </>
              )}
            </span>
          </div>
        )}
      </li>
    );
  };

  // A cold open (nothing cached) waits for marks and the first reply times,
  // up to a few seconds, so rows don't jump into place as they land; a warm
  // open draws the cached page at once and updates it in place.
  const [patience, setPatience] = React.useState(!cache);
  React.useEffect(() => {
    if (!patience) return;
    const timer = setTimeout(() => setPatience(false), COLD_WAIT_MS);
    return () => clearTimeout(timer);
  }, [patience]);
  const pending =
    (!rows || !marksState.settled || (patience && !activitySettled)) && !error;
  const groups = partition(sorted, marks ?? { pins: {}, done: {} }, unreadOf, idsAt);
  const list = (label: string, items: readonly Row[]) => (
    <ul aria-label={label} style={{ margin: 0, padding: 0 }}>
      {items.map(renderRow)}
    </ul>
  );
  const sectionLabel = (text: string) => (
    <h2 className="text-caption text-subtle" style={{ margin: "var(--space-2) var(--space-2) var(--space-1)", fontSize: "inherit" }}>
      {text}
    </h2>
  );

  return (
    <>
      <Header onRefresh={refresh} />
      {!read ? (
        <p className="text-body text-subtle" style={{ margin: 0, padding: pad }}>
          This community connection can't read thread titles.
        </p>
      ) : (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: "var(--space-1)", padding: pad, flex: "none" }}>
            <label className="text-body-sm" style={{ display: "flex", alignItems: "center", gap: "var(--space-1)" }}>
              Channel
              <select value={filter} onChange={(event) => setFilter(event.currentTarget.value)}>
                <option value={ALL}>All channels</option>
                {filterChannels.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {error && (
            <p role="alert" className="text-body-sm" style={{ margin: 0, padding: pad }}>
              {error}
            </p>
          )}
          {marksState.readOnly && (
            <p className="text-body-sm text-subtle" style={{ margin: 0, padding: pad }}>
              {marksState.readOnly} Pins and done are hidden until then.
            </p>
          )}
          <div style={{ flex: 1, minHeight: 0, overflow: "auto", padding: pad }} aria-busy={pending || undefined}>
            {pending ? (
              <p className="text-body text-subtle" role="status" style={{ margin: 0 }}>
                Loading threads…
              </p>
            ) : !rows ? null : sorted.length === 0 ? (
              <div style={{ textAlign: "center", padding: "var(--space-panel-inset, 1rem)" }}>
                <p className="text-body" style={{ margin: 0 }}>
                  {rows.length ? "No named threads here" : "No named threads"}
                </p>
                <p className="text-body-sm text-subtle">
                  {rows.length
                    ? "Choose All channels to see every named thread."
                    : `Threads appear here once someone names them: ${renameHint}, or ask an agent.`}
                </p>
              </div>
            ) : (
              <>
                {groups.pinned.length > 0 && (
                  <>
                    {sectionLabel("Pinned")}
                    {list("Pinned threads", groups.pinned)}
                  </>
                )}
                {groups.pinned.length > 0 && groups.active.length > 0 && (
                  <hr
                    style={{
                      border: "none",
                      borderTop: "1px solid var(--border-color-standard, rgba(127,127,127,.25))",
                      margin: "var(--space-2) var(--space-2)",
                    }}
                  />
                )}
                {list("Named threads", groups.active)}
                {groups.done.length > 0 && (
                  <section aria-label="Done threads">
                    <button
                      type="button"
                      aria-expanded={showDone}
                      onClick={() => setShowDone((shown) => !shown)}
                      style={{ ...iconButton, width: "auto", gap: "var(--space-1)", padding: "0 var(--space-2)" }}
                    >
                      {showDone ? <CaretDownIcon /> : <CaretRightIcon />}
                      Done ({groups.done.length})
                    </button>
                    {showDone && list("Done threads", groups.done)}
                  </section>
                )}
              </>
            )}
            {shared.partial && (
              <p className="text-caption text-subtle" style={{ margin: 0 }}>
                Showing the most recently titled threads.
              </p>
            )}
          </div>
        </>
      )}
    </>
  );
}

/** The sidebar entry's mark: how many named threads have an agent working,
 * else a dot while one is unread. Live with the page closed. */
export function ThreadsBadge({ relay }: { relay: RelayData }) {
  const connection = useRelay(relay);
  return connection.status === "ready" ? <SessionBadge session={connection.session} /> : null;
}

function SessionBadge({ session }: { session: RelaySession }) {
  const { titles } = useTitles(session);
  const channels = React.useMemo(
    () => [...new Set([...(titles?.values() ?? [])].map((t) => t.channel))],
    [titles],
  );
  const { unread, working } = useThreadSignals(session, channels);
  if (!titles) return null;
  const busy = [...working.keys()].filter((key) => titles.has(key)).length;
  if (busy)
    return (
      <span
        className="text-caption"
        role="img"
        aria-label={`Agents working in ${busy} named ${busy === 1 ? "thread" : "threads"}`}
        style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-1)", color: "var(--text-subtle)" }}
      >
        <WorkingDots />
        {busy}
      </span>
    );
  const unreadThreads = [...unread.keys()].filter((key) => titles.has(key)).length;
  return unreadThreads ? (
    <span
      role="img"
      aria-label={`${unreadThreads} unread named ${unreadThreads === 1 ? "thread" : "threads"}`}
      style={{
        display: "block",
        width: "0.375rem",
        height: "0.375rem",
        borderRadius: "50%",
        background: "var(--affordance-prominent-mark)",
      }}
    />
  ) : null;
}
