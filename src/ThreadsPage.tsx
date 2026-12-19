// The Threads page: named threads across joined channels, newest activity
// first, with rename, channel filter, unread and mark read, working agents,
// and pinned and done groups. Ported from buzz-app's ThreadsPage.tsx
// (threads branch) onto host classes and tokens.
import type { Navigation, RelayData, RelaySession } from "./host.ts";
import { capPinned, isDone, partition, PIN_LIMIT } from "./marks.ts";
import { markChange } from "./marksState.ts";
import { anyCounting, type BackgroundMark, countingMarks } from "./background.ts";
import { watchDrafts } from "./drafts.ts";
import { awaitingReview } from "./people.ts";
import { React } from "./react.ts";
import { namedCounts, relativeTime, workingDuration } from "./signals.ts";
import { ChannelFilter } from "./ChannelFilter.tsx";
import { readCache, readUi, writeCache, writeUi } from "./cache.ts";
import { activityStore, type Frontier, newestFrontier, titleStore } from "./stores.ts";
import { activityKey, normalizeTitle, type Row, threadLink, writeTitle } from "./titles.ts";
import {
  AwaitingIcon,
  CaretDownIcon,
  CaretRightIcon,
  CheckCircleFilledIcon,
  CheckCircleIcon,
  CheckIcon,
  ChecksIcon,
  copyText,
  LinkIcon,
  PencilIcon,
  PinFilledIcon,
  PinIcon,
  RefreshIcon,
  WorkingDots,
  XIcon,
  useActivity,
  useActivitySettled,
  useAgentDirectory,
  useBackground,
  useChannelNames,
  useMarks,
  useRelay,
  useThreadSignals,
  useTitles,
} from "./ui.tsx";

/** Longest a first open with nothing cached waits for reply times. */
const COLD_WAIT_MS = 4000;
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
  // Resting colours flow through custom properties so the stylesheet's hover
  // and focus rules (which set these vars) win over this inline style.
  background: "var(--jhedlund-threads-btn-bg, transparent)",
  color: "var(--jhedlund-threads-btn-fg, var(--text-subtle))",
  cursor: "pointer",
};
/** The pin column at the start of every row, when marks can change. */
const GUTTER = "1.75rem";
/** Where titles start in a row with a gutter: the gutter plus the row gap. */
const TITLE_INSET = `calc(${GUTTER} + var(--space-2))`;
const ellipsis: React.CSSProperties = {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
  minWidth: 0,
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

function Header({ onRefresh, filter }: { onRefresh?: () => void; filter?: React.ReactNode }) {
  return (
    <header
      style={{
        display: "flex",
        alignItems: "center",
        gap: "var(--space-2)",
        padding: pad,
        flex: "none",
      }}
    >
      <h1 style={{ margin: 0, fontSize: "1rem", flex: "none" }}>Threads</h1>
      {filter}
      {onRefresh && (
        <button
          type="button"
          data-icon-btn=""
          style={{ ...iconButton, marginInlineStart: "auto" }}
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

/**
 * Inline rename: Enter, the check button or leaving saves (blank clears;
 * an unchanged title writes nothing), Escape or the X button cancels.
 */
function TitleField({
  title,
  onDone,
}: {
  title: string;
  onDone(draft: string | undefined): void;
}) {
  const done = React.useRef(false);
  const field = React.useRef<HTMLDivElement>(null);
  const input = React.useRef<HTMLInputElement>(null);
  const finish = (draft: string | undefined) => {
    if (done.current) return;
    done.current = true;
    onDone(draft);
  };
  // Pressing a button would blur the input first and save; keep focus put.
  const keepFocus = (event: React.MouseEvent) => event.preventDefault();
  return (
    <div
      ref={field}
      style={{ display: "flex", alignItems: "center", gap: "var(--space-1)" }}
      onBlur={(event) => {
        // Tabbing to Save/Cancel stays inside the field.
        if (field.current?.contains(event.relatedTarget as Node | null)) return;
        finish(input.current?.value);
      }}
      // Escape cancels from the buttons too; Enter stays on the input so it
      // still activates a focused button.
      onKeyDown={(event) => {
        if (event.key === "Escape") finish(undefined);
      }}
    >
      <input
        ref={input}
        aria-label={`Title for ${title}`}
        defaultValue={title}
        autoFocus
        style={{ flex: 1, minWidth: 0, boxSizing: "border-box" }}
        onKeyDown={(event) => {
          if (event.key === "Enter") finish(event.currentTarget.value);
        }}
      />
      <button
        type="button"
        data-icon-btn=""
        style={{ ...iconButton, flex: "none" }}
        aria-label="Save title"
        title="Save (Enter)"
        onMouseDown={keepFocus}
        onClick={() => finish(input.current?.value)}
      >
        <CheckIcon size={18} />
      </button>
      <button
        type="button"
        data-icon-btn=""
        style={{ ...iconButton, flex: "none" }}
        aria-label="Cancel rename"
        title="Cancel (Esc)"
        onMouseDown={keepFocus}
        onClick={() => finish(undefined)}
      >
        <XIcon size={18} />
      </button>
    </div>
  );
}

/** The "your turn" filter: a toggle, accent while on, with how many threads
 * have an agent's reply waiting on a person. */
function AwaitingFilter({
  on,
  count,
  onChange,
}: {
  on: boolean;
  count: number;
  onChange(on: boolean): void;
}) {
  const label = `Your turn${count ? ` (${count})` : ""}`;
  return (
    <button
      type="button"
      className="text-body-sm"
      aria-pressed={on}
      title={
        on
          ? "Show every thread"
          : "Show only threads where an agent replied and no one has answered since"
      }
      onClick={() => onChange(!on)}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "var(--space-1)",
        height: "1.75rem",
        padding: "0 var(--space-2)",
        borderRadius: "var(--radius-control, 6px)",
        border: `1px solid ${on ? "var(--affordance-prominent-mark, #4a8cff)" : "var(--border-color-standard, rgba(127,127,127,.3))"}`,
        background: on ? "var(--surface-navigation-selected, rgba(127,127,127,.15))" : "transparent",
        color: on ? "var(--affordance-prominent-mark, #4a8cff)" : "inherit",
        cursor: "pointer",
        whiteSpace: "nowrap",
        flex: "none",
      }}
    >
      <AwaitingIcon size={14} />
      {label}
    </button>
  );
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
  const marksState = useMarks(session, viewer, cache?.marks);
  const { marks } = marksState;
  const [saveError, setSaveError] = React.useState<string>();
  const [selectedChannels, setSelectedChannels] = React.useState<readonly string[]>(
    () => readUi(scope).channels,
  );
  const [editing, setEditing] = React.useState<string>();
  const [saving, setSaving] = React.useState<string>();
  const [copied, setCopied] = React.useState<string>();
  const copyTimer = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  React.useEffect(() => () => clearTimeout(copyTimer.current), []);
  const [showDone, setShowDone] = React.useState(false);
  const [pinsExpanded, setPinsExpanded] = React.useState(() => readUi(scope).pinsExpanded);
  const [awaitingOnly, setAwaitingOnly] = React.useState(() => readUi(scope).awaiting);
  // The display choices live in one stored record, so each writer keeps the
  // others' current values instead of clobbering them.
  const writePrefs = (next: {
    pinsExpanded?: boolean;
    channels?: readonly string[];
    awaiting?: boolean;
  }) =>
    writeUi(scope, {
      pinsExpanded: next.pinsExpanded ?? pinsExpanded,
      channels: next.channels ?? selectedChannels,
      awaiting: next.awaiting ?? awaitingOnly,
    });
  // Threads with an unsent reply in this device's composer.
  const [drafts, setDrafts] = React.useState<ReadonlySet<string>>(() => new Set());
  React.useEffect(() => watchDrafts(scope, setDrafts), [scope]);
  const changeAwaiting = (awaiting: boolean) => {
    setAwaitingOnly(awaiting);
    writePrefs({ awaiting });
  };
  const togglePins = () => {
    const next = !pinsExpanded;
    setPinsExpanded(next);
    writePrefs({ pinsExpanded: next });
  };
  const changeFilter = (channels: readonly string[]) => {
    setSelectedChannels(channels);
    writePrefs({ channels });
  };
  const read = session.snapshotRead;
  const writer = session.configArtifactWriter;
  const error = saveError ?? marksState.error ?? shared.error;

  const refresh = () => {
    setSaveError(undefined);
    activityStore(session).refresh();
    marksState.reload();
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
      const latest = signals.latest.get(key);
      return newestFrontier([
        activity.get(key),
        latest && latest.id !== root ? { at: latest.at, ids: [latest.id] } : undefined,
        activitySettled ? undefined : cache?.activity[key],
      ]);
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

  const unreadOf = (row: Row) => signals.unread.get(activityKey(row.channel, row.root)) ?? 0;
  // The replies in a row's newest second count only when that second is a
  // reply's, not its title's.
  const idsAt = (row: Row) => {
    const frontier = frontierOf(row.channel, row.root);
    return frontier?.at === row.activeAt ? frontier.ids : [];
  };

  // Awaiting review: the newest reply second holds only agents' replies, as
  // the activity store saw it (only it knows authors), or, with no replies at
  // all, an agent wrote the root. Unknown while another source has seen a
  // newer or fuller second than the store has.
  const directory = useAgentDirectory(session);
  const background = useBackground(session);
  const backgroundVersion = background.version();
  // The store publishes root authors with each activity snapshot.
  const rootAuthors = activityStore(session).rootAuthors();
  React.useEffect(() => {
    directory.want(
      new Set([
        ...[...activity.values()].flatMap((f) => f.authors ?? []),
        ...rootAuthors.values(),
        ...[...background.marks().values()].flatMap((marks) => marks.map((m) => m.agent)),
      ]),
    );
  }, [directory, activity, rootAuthors, background, backgroundVersion]);
  // Agents' own word that work they started here is still running after
  // their turn ended; it stands in for the review arrow while it lasts.
  const backgroundOf = (row: Row): readonly BackgroundMark[] => {
    const key = activityKey(row.channel, row.root);
    return countingMarks(background.marks().get(key), Math.floor(Date.now() / 1000), directory.isAgent);
  };
  const awaitingOf = (row: Row) => {
    const key = activityKey(row.channel, row.root);
    if (signals.working.has(key) || backgroundOf(row).length) return false;
    const seen = activity.get(key);
    const newest = frontierOf(row.channel, row.root);
    if (!seen) {
      const author = rootAuthors.get(key);
      return !newest && !!author && awaitingReview([author], viewer, directory.isAgent);
    }
    if (!newest || seen.at < newest.at) return false;
    if (seen.at === newest.at && !newest.ids.every((id) => seen.ids.includes(id))) return false;
    return awaitingReview(seen.authors, viewer, directory.isAgent);
  };

  const chosen = React.useMemo(() => new Set(selectedChannels), [selectedChannels]);
  const inChannels = (rows ?? []).filter((r) => chosen.size === 0 || chosen.has(r.channel));
  const doneOf = (row: Row) =>
    !unreadOf(row) && isDone(marks?.done[row.root], row.activeAt, idsAt(row));
  const awaiting = new Set(inChannels.filter((r) => !doneOf(r) && awaitingOf(r)));
  const sorted = inChannels
    .filter((r) => !awaitingOnly || awaiting.has(r))
    .sort((a, b) => b.activeAt - a.activeAt);
  // Channels to choose among: those with threads here now, plus any still
  // filtered-for even though they have none right now, so the choice can be
  // seen and cleared.
  const filterChannels = [...new Set([...(rows ?? []).map((r) => r.channel), ...selectedChannels])]
    .map((id) => ({ value: id, label: names.get(id) ?? "Conversation" }))
    .sort((a, b) => a.label.localeCompare(b.label));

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

  const copyLink = async (row: Row) => {
    setSaveError(undefined);
    if (!(await copyText(threadLink(row.channel, row.root)))) {
      setSaveError("Couldn't copy the link.");
      return;
    }
    setCopied(row.root);
    clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(undefined), 1500);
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
  const renderRow = (row: Row, compact = false) => {
    const pinned = !!marks?.pins[row.root];
    const unread = unreadOf(row);
    const done = doneOf(row);
    const waiting = awaiting.has(row);
    const drafted = drafts.has(activityKey(row.channel, row.root));
    const behind = done || signals.working.has(activityKey(row.channel, row.root)) ? [] : backgroundOf(row);
    const behindLabel = behind.length
      ? `Working in the background${behind
          .map((m) => m.note)
          .filter(Boolean)
          .map((note) => `: ${note}`)
          .join(";")}`
      : undefined;
    // As in a thread: no done change until this row's replies are read, so a
    // new mark can't miss a reply and a lapsed one isn't cleared blind.
    const repliesRead = activityStore(session).known(row.channel, row.root);
    const work = signals.working.get(activityKey(row.channel, row.root));
    const workLabel =
      work &&
      `${work.agents.length === 1 ? "An agent is" : `${work.agents.length} agents are`} working${work.startedAt === undefined ? "" : ` for ${workingDuration(work.startedAt, now)}`}`;
    const meta = `${names.get(row.channel) ?? "Conversation"} · ${relativeTime(row.activeAt, now)}`;
    return (
      <li key={`${row.channel} ${row.root}`} style={{ listStyle: "none" }}>
        {editing === row.root ? (
          <div
            style={{
              padding: "var(--space-1) var(--space-2)",
              paddingInlineStart: canMark ? TITLE_INSET : "var(--space-2)",
            }}
          >
            <TitleField
              title={row.title}
              onDone={(draft) =>
                draft === undefined ? setEditing(undefined) : void save(row, draft)
              }
            />
          </div>
        ) : (
          // The whole row opens the thread through one button stretched under
          // it; the pin, the rename pencil (trailing the title) and the mark
          // buttons sit above it, re-enabling pointer events over the opener.
          // A compact row's vertical padding lives in SCOPED_CSS, so
          // a narrow pane can turn it back into two lines.
          <div
            data-row=""
            data-compact={compact ? "" : undefined}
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
              ...(!compact && { paddingBlock: "var(--space-1)" }),
              paddingInlineStart: canMark ? 0 : "var(--space-2)",
              paddingInlineEnd: "var(--space-1)",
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
            {canMark && (
              <span
                data-pin-on={pinned ? "" : undefined}
                data-reveal={pinned ? undefined : ""}
                style={{ position: "relative", display: "flex", flex: "none" }}
              >
                <button
                  type="button"
                  data-icon-btn=""
                  style={iconButton}
                  aria-label={`${pinned ? "Unpin" : "Pin"} ${row.title}`}
                  aria-pressed={pinned}
                  title={pinned ? "Unpin" : "Pin"}
                  onClick={() => marksState.mark(markChange("pins", row, !pinned))}
                >
                  {pinned ? <PinFilledIcon /> : <PinIcon />}
                </button>
              </span>
            )}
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
                    ...ellipsis,
                    color: unread ? "var(--text-navigation-unread)" : "var(--text-navigation)",
                    fontWeight: unread ? "var(--type-weight-semibold, 600)" : undefined,
                  }}
                >
                  {row.title}
                </span>
                {waiting && (
                  <span
                    role="img"
                    aria-label="Your turn: an agent replied and no one has answered since"
                    title="Your turn: an agent replied and no one has answered since"
                    style={{
                      flex: "none",
                      display: "inline-flex",
                      color: "var(--affordance-prominent-mark, #4a8cff)",
                      // Auto for the tooltip; a click still opens the thread.
                      pointerEvents: "auto",
                      cursor: "pointer",
                    }}
                    onClick={() => open(row)}
                  >
                    <AwaitingIcon size={14} />
                  </span>
                )}
                {drafted && (
                  <span
                    className="text-caption"
                    title="You have an unsent reply here"
                    aria-label="Unsent reply"
                    style={{
                      flex: "none",
                      fontStyle: "italic",
                      color: "var(--text-subtle)",
                    }}
                  >
                    Draft
                  </span>
                )}
                {behindLabel && (
                  <span
                    role="img"
                    aria-label={behindLabel}
                    title={behindLabel}
                    data-background=""
                    style={{
                      flex: "none",
                      display: "inline-flex",
                      color: "var(--text-subtle)",
                      opacity: 0.6,
                      // Auto for the tooltip; a click still opens the thread.
                      pointerEvents: "auto",
                      cursor: "pointer",
                    }}
                    onClick={() => open(row)}
                  >
                    <WorkingDots />
                  </span>
                )}
                {unread > 0 && (
                  <span
                    className="text-caption"
                    aria-label={`${unread} unread ${unread === 1 ? "reply" : "replies"}`}
                    style={{
                      flex: "none",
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
                {writer && (
                  <span
                    data-reveal=""
                    style={{
                      flex: "none",
                      pointerEvents: "auto",
                      marginInlineStart: "var(--space-2)",
                    }}
                  >
                    <button
                      type="button"
                      data-icon-btn=""
                      style={iconButton}
                      aria-label={`Rename ${row.title}`}
                      title="Rename (or right-click the row)"
                      disabled={!!saving}
                      onClick={() => setEditing(row.root)}
                    >
                      <PencilIcon size={18} />
                    </button>
                  </span>
                )}
              </span>
              <span className="text-caption text-subtle" data-meta-below={compact ? "" : undefined} style={ellipsis}>
                {meta}
              </span>
            </span>
            <span style={{ position: "relative", display: "flex", flex: "none" }}>
              <span data-reveal="">
                <button
                  type="button"
                  data-icon-btn=""
                  style={iconButton}
                  aria-label={copied === row.root ? `Link to ${row.title} copied` : `Copy link to ${row.title}`}
                  title={copied === row.root ? "Link copied" : "Copy link to thread"}
                  onClick={() => void copyLink(row)}
                >
                  {copied === row.root ? <CheckIcon size={18} /> : <LinkIcon size={18} />}
                </button>
              </span>
              {unread > 0 && (
                <span data-reveal="">
                  <button
                    type="button"
                    data-icon-btn=""
                    style={iconButton}
                    aria-label={`Mark ${row.title} read`}
                    title="Mark read"
                    onClick={() => void markRead(row)}
                  >
                    <ChecksIcon size={18} />
                  </button>
                </span>
              )}
              {canMark && (
                <span data-reveal={done ? undefined : ""}>
                  <button
                    type="button"
                    data-icon-btn=""
                    style={repliesRead ? iconButton : { ...iconButton, cursor: "default", opacity: 0.5 }}
                    aria-label={`${done ? "Reopen" : "Mark done"} ${row.title}`}
                    aria-pressed={done}
                    title={repliesRead ? (done ? "Reopen" : "Mark done") : "Loading the thread's replies…"}
                    disabled={!repliesRead}
                    onClick={() =>
                      marksState.mark(markChange("done", row, !done, frontierOf(row.channel, row.root)))
                    }
                  >
                    {done ? <CheckCircleFilledIcon size={18} /> : <CheckCircleIcon size={18} />}
                  </button>
                </span>
              )}
            </span>
            {compact && (
              <span
                className="text-caption text-subtle"
                data-meta-inline=""
                style={{ ...ellipsis, position: "relative", pointerEvents: "none", maxWidth: "45%" }}
              >
                {meta}
              </span>
            )}
            {work && (
              <span
                className="text-caption"
                role="img"
                aria-label={workLabel}
                style={{
                  position: "relative",
                  pointerEvents: "none",
                  flex: "none",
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
  // Pins past the first ten fold away, except any with news or being renamed:
  // TitleField is uncontrolled, so unmounting it would lose the draft.
  const folded = capPinned(
    groups.pinned,
    (r) =>
      r.root === editing ||
      unreadOf(r) > 0 ||
      signals.working.has(activityKey(r.channel, r.root)),
  );
  const pinnedShown = pinsExpanded ? groups.pinned : folded.shown;
  // Expanded, the toggle stays while there are enough pins to fold at all,
  // even if kept rows mean folding would hide nothing right now: otherwise
  // the saved "expanded" choice could lose the control that undoes it.
  const showFold =
    folded.hidden > 0 || (pinsExpanded && groups.pinned.length > PIN_LIMIT + 1);
  const titleInset = canMark ? TITLE_INSET : "var(--space-2)";
  const list = (label: string, items: readonly Row[], compact = false) => (
    <ul aria-label={label} style={{ margin: 0, padding: 0 }}>
      {items.map((row) => renderRow(row, compact))}
    </ul>
  );

  return (
    <>
      <Header
        onRefresh={refresh}
        filter={
          read && (rows?.length || selectedChannels.length) ? (
            <>
              <ChannelFilter
                value={selectedChannels}
                choices={filterChannels}
                onChange={changeFilter}
              />
              {(awaiting.size > 0 || awaitingOnly) && (
                <AwaitingFilter on={awaitingOnly} count={awaiting.size} onChange={changeAwaiting} />
              )}
            </>
          ) : undefined
        }
      />
      {!read ? (
        <p className="text-body text-subtle" style={{ margin: 0, padding: pad }}>
          This community connection can't read thread titles.
        </p>
      ) : (
        <>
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
          <div
            data-threads-list=""
            style={{ flex: 1, minHeight: 0, overflow: "auto", padding: pad }}
            aria-busy={pending || undefined}
          >
            {pending ? (
              <p className="text-body text-subtle" role="status" style={{ margin: 0 }}>
                Loading threads…
              </p>
            ) : !rows ? null : sorted.length === 0 ? (
              <div style={{ textAlign: "center", padding: "var(--space-panel-inset, 1rem)" }}>
                <p className="text-body" style={{ margin: 0 }}>
                  {awaitingOnly && inChannels.length
                    ? "Nothing waiting on you"
                    : rows.length
                      ? "No named threads here"
                      : "No named threads"}
                </p>
                <p className="text-body-sm text-subtle">
                  {awaitingOnly && inChannels.length
                    ? "Every thread an agent answered has a reply since, or is done."
                    : rows.length
                      ? "Choose All channels to see every named thread."
                      : `Threads appear here once someone names them: ${renameHint}, or ask an agent.`}
                </p>
              </div>
            ) : (
              <>
                {groups.pinned.length > 0 && list("Pinned threads", pinnedShown, true)}
                {showFold && (
                  // Lines its caret up with the titles: the Done toggle's own
                  // padding supplies the row gap.
                  <button
                    type="button"
                    className="text-body-sm"
                    aria-expanded={pinsExpanded}
                    onClick={togglePins}
                    style={{
                      ...iconButton,
                      width: "auto",
                      gap: "var(--space-1)",
                      padding: "0 var(--space-2)",
                      marginInlineStart: canMark ? GUTTER : 0,
                    }}
                  >
                    {pinsExpanded ? <CaretDownIcon /> : <CaretRightIcon />}
                    {pinsExpanded ? "Fewer pinned" : `${folded.hidden} more pinned`}
                  </button>
                )}
                {groups.pinned.length > 0 && groups.active.length > 0 && (
                  <hr
                    style={{
                      border: "none",
                      borderTop: "1px solid var(--border-color-standard, rgba(127,127,127,.25))",
                      margin: "var(--space-2) var(--space-2)",
                      marginInlineStart: titleInset,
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
 * still dots while any agent's work runs in the background, and a dot while a
 * thread is unread. Live with the page closed. */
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
  const directory = useAgentDirectory(session);
  const background = useBackground(session);
  const backgroundVersion = background.version();
  React.useEffect(() => {
    directory.want(new Set([...background.marks().values()].flatMap((marks) => marks.map((m) => m.agent))));
  }, [directory, background, backgroundVersion]);
  const pending = anyCounting(background.marks(), Math.floor(Date.now() / 1000), directory.isAgent);
  // Background marks don't wait on titles: a cold start still shows pending
  // work while the title read pages.
  const { busy, unread: unreadThreads } = namedCounts(titles, working.keys(), unread.keys());
  const backgroundDots = pending ? (
    <span data-background="" aria-hidden="true" style={{ display: "inline-flex", opacity: 0.6 }}>
      <WorkingDots />
    </span>
  ) : null;
  const backgroundLabel = pending ? ", work running in the background" : "";
  // Busy dots already say "don't restart yet"; a second, still set beside
  // them would only blur the count, so background work joins the label. A
  // busy entry still carries the unread dot: an agent working somewhere is
  // no reason to hide that a thread has a reply waiting.
  if (busy)
    return (
      <span
        className="text-caption"
        role="img"
        aria-label={
          (unreadThreads
            ? `Agents working in ${busy} named ${busy === 1 ? "thread" : "threads"}, ${unreadThreads} unread`
            : `Agents working in ${busy} named ${busy === 1 ? "thread" : "threads"}`) + backgroundLabel
        }
        style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-1)", color: "var(--text-subtle)" }}
      >
        <WorkingDots />
        {busy}
        {unreadThreads ? <span aria-hidden="true" style={UNREAD_DOT} /> : null}
      </span>
    );
  if (pending)
    return (
      <span
        role="img"
        aria-label={
          unreadThreads
            ? `Work running in the background, ${unreadThreads} unread named ${unreadThreads === 1 ? "thread" : "threads"}`
            : "Work running in the background"
        }
        style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-1)", color: "var(--text-subtle)" }}
      >
        {backgroundDots}
        {unreadThreads ? <span aria-hidden="true" style={UNREAD_DOT} /> : null}
      </span>
    );
  return unreadThreads ? (
    <span
      role="img"
      aria-label={`${unreadThreads} unread named ${unreadThreads === 1 ? "thread" : "threads"}`}
      style={UNREAD_DOT}
    />
  ) : null;
}

/** The sidebar entry's unread dot, shared by the busy and idle marks. */
const UNREAD_DOT: React.CSSProperties = {
  display: "block",
  flex: "none",
  width: "0.375rem",
  height: "0.375rem",
  borderRadius: "50%",
  background: "var(--affordance-prominent-mark)",
};
