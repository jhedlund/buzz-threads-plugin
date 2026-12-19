// Shared hooks and icons. Icons are inline SVG in the host's icon style
// (1.5px strokes, currentColor), since plugins can't import the design system.
import type { RelayData, RelaySession } from "./host.ts";
import { React } from "./react.ts";
import type { Marks } from "./marks.ts";
import { marksState } from "./marksState.ts";
import { backgroundStore } from "./background.ts";
import { agentDirectory } from "./people.ts";
import { activityStore, newestFrontier, titleStore } from "./stores.ts";
import { activityKey } from "./titles.ts";
import { latestByThread, workingByThread, unreadByThread, type ThreadWork } from "./signals.ts";

export function useRelay(relay: RelayData) {
  return React.useSyncExternalStore(relay.subscribe, relay.snapshot, relay.snapshot);
}

export function useTitles(session: RelaySession) {
  const store = titleStore(session);
  return React.useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
}

/** One thread's title; a row rerenders only when its own title changes. */
export function useTitle(session: RelaySession, channelId: string, rootId: string) {
  const store = titleStore(session);
  const get = () => (rootId ? store.get(channelId, rootId) : undefined);
  return React.useSyncExternalStore(store.subscribe, get, get);
}

export function useActivity(session: RelaySession) {
  const store = activityStore(session);
  return React.useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
}

/** Whether one thread's replies were read successfully. */
export function useThreadActivityKnown(session: RelaySession, channelId: string, rootId: string) {
  const store = activityStore(session);
  const get = () => store.known(channelId, rootId);
  return React.useSyncExternalStore(store.subscribe, get, get);
}

/** The session's background marks and agents' turn starts. */
export function useBackground(session: RelaySession) {
  const store = backgroundStore(session);
  React.useSyncExternalStore(store.subscribe, store.version, store.version);
  return store;
}

/** The session's agent directory; rerenders when an author's answer lands. */
export function useAgentDirectory(session: RelaySession) {
  const directory = agentDirectory(session);
  React.useSyncExternalStore(directory.subscribe, directory.version, directory.version);
  return directory;
}

export function useActivitySettled(session: RelaySession) {
  const store = activityStore(session);
  return React.useSyncExternalStore(store.subscribe, store.settled, store.settled);
}

/** The session's shared pinned and done marks, seeded from a cached record
 * when nothing is held yet. */
export function useMarks(
  session: RelaySession,
  viewer: string,
  cached?: { channel?: string | undefined; marks: Marks } | undefined,
) {
  const state = marksState(session, viewer);
  React.useMemo(() => state.seed(cached), [state, cached]);
  const view = React.useSyncExternalStore(state.subscribe, state.snapshot, state.snapshot);
  return { ...view, mark: state.mark, reload: state.reload };
}

/** One titled thread's newest activity: replies read or seen live, and the
 * session's thread activity for its channel, newest wins. */
export function useThreadActivity(session: RelaySession, channelId: string, rootId: string) {
  const activity = useActivity(session);
  const signals = useThreadSignals(session, React.useMemo(() => [channelId], [channelId]));
  const key = activityKey(channelId, rootId);
  const latest = signals.latest.get(key);
  const frontier = newestFrontier([
    activity.get(key),
    latest && latest.id !== rootId ? { at: latest.at, ids: [latest.id] } : undefined,
  ]);
  return { frontier, unread: signals.unread.get(key) ?? 0 };
}

export function useChannelNames(session: RelaySession) {
  const subscribe = React.useCallback(
    (listener: () => void) => {
      session.channels.ensureList();
      return session.channels.subscribeList(listener);
    },
    [session],
  );
  const list = React.useSyncExternalStore(
    subscribe,
    session.channels.list,
    session.channels.list,
  );
  return React.useMemo(
    () => new Map(list.channels.map((c) => [c.id, c.name || "Conversation"])),
    [list.channels],
  );
}

export type ThreadSignals = Readonly<{
  unread: ReadonlyMap<string, number>;
  latest: ReadonlyMap<string, { at: number; id: string }>;
  working: ReadonlyMap<string, ThreadWork>;
}>;
const same = (a: ThreadSignals, b: ThreadSignals) =>
  JSON.stringify([[...a.unread], [...a.latest], [...a.working]]) ===
  JSON.stringify([[...b.unread], [...b.latest], [...b.working]]);

const knownAgent = (session: RelaySession) => {
  const agents = new Set(
    (session.agentChoices?.snapshot().identities ?? []).map((agent) => agent.pubkey),
  );
  return (pubkey: string) => agents.has(pubkey);
};

/** Unread and working signals for these channels. The snapshot changes only
 * when a signal does, so frequent agent-activity publishes rerender nothing. */
export function useThreadSignals(session: RelaySession, channelIds: readonly string[]) {
  const key = [...new Set(channelIds)].sort().join(",");
  const store = React.useMemo(() => {
    const ids = key ? key.split(",") : [];
    let last: ThreadSignals | undefined;
    const read = (): ThreadSignals => {
      const snapshots = ids.map((id) => session.unread.activity(id));
      const next = {
        unread: unreadByThread(snapshots),
        latest: latestByThread(snapshots),
        working: workingByThread(
          session.agentActivity.snapshot(),
          session.typing?.snapshot() ?? [],
          knownAgent(session),
        ),
      };
      if (!last || !same(last, next)) last = next;
      return last;
    };
    return {
      read,
      subscribe(listener: () => void) {
        const stops = [
          ...ids.map((id) => session.unread.subscribeActivity(id, listener)),
          session.agentActivity.subscribe(listener),
          ...(session.typing ? [session.typing.subscribe(listener)] : []),
          ...(session.agentChoices ? [session.agentChoices.subscribe(listener)] : []),
        ];
        return () => {
          for (const stop of stops) stop();
        };
      },
    };
  }, [session, key]);
  return React.useSyncExternalStore(store.subscribe, store.read, store.read);
}

const svg = (paths: string[], filled = false) =>
  function Icon(props: { size?: number }) {
    const size = props.size ?? 16;
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        {paths.map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
    );
  };

export const ThreadIcon = svg([
  "M4 5h16v10H9l-5 4z",
  "M8 9h8",
  "M8 12h5",
]);
export const TagIcon = svg([
  "M3 12V4h8l9 9-8 8z",
  "M7.5 7.5h.01",
]);
export const PencilIcon = svg(["M4 20h4L19 9l-4-4L4 16z", "M13.5 6.5l4 4"]);
export const PinIcon = svg(["M9 4h6l-1 6 4 4H6l4-4z", "M12 14v6"]);
export const PinFilledIcon = svg(["M9 4h6l-1 6 4 4H6l4-4z", "M12 14v6"], true);
export const CheckCircleIcon = svg(["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M8 12l3 3 5-6"]);
/** A filled disc with the check cut out of it, so whatever is behind the
 * icon shows through the check on any theme or surface. */
export const CheckCircleFilledIcon = function Filled(props: { size?: number }) {
  const size = props.size ?? 16;
  // Many render at once: each needs its own mask id, and useId's colons
  // aren't safe inside url(#…).
  const mask = `jhedlund-threads-check-${React.useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <mask id={mask}>
        <circle cx="12" cy="12" r="9.5" fill="white" />
        <path d="M8 12l3 3 5-6" fill="none" stroke="black" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
      </mask>
      <circle cx="12" cy="12" r="9.5" fill="currentColor" mask={`url(#${mask})`} />
    </svg>
  );
};
export const ChecksIcon = svg(["M2 13l4 4 8-9", "M10 15l2 2 8-9"]);
export const RefreshIcon = svg(["M20 11a8 8 0 0 0-14-4.5L4 9", "M4 4v5h5", "M4 13a8 8 0 0 0 14 4.5l2-2.5", "M20 20v-5h-5"]);
export const CaretRightIcon = svg(["M9 6l6 6-6 6"]);
export const CaretDownIcon = svg(["M6 9l6 6 6-6"]);
export const XIcon = svg(["M6 6l12 12", "M18 6L6 18"]);
export const CheckIcon = svg(["M5 12l5 5 9-11"]);
/** A chain-link, for the per-row "copy link". */
export const LinkIcon = svg([
  "M10 14a3.5 3.5 0 0 0 5 0l3-3a3.5 3.5 0 0 0-5-5l-1.5 1.5",
  "M14 10a3.5 3.5 0 0 0-5 0l-3 3a3.5 3.5 0 0 0 5 5l1.5-1.5",
]);
/** A funnel, for the channel filter when it is narrowing the list. */
export const FilterIcon = svg(["M4 5h16l-6 8v6l-4-2v-4z"]);
/** A reply arrow: an agent answered and no person has since. */
export const AwaitingIcon = svg(["M10 8L5 12l5 4", "M5 12h9a5 5 0 0 1 5 5v1"]);

/** Copies plain text to the clipboard, resolving true on success. Plugins
 * can't reach the host's Tauri clipboard command, so this uses the async
 * Clipboard API the webview exposes; a blocked or missing API resolves false
 * instead of throwing, so the caller can show a quiet failure. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** The animated dots the host shows for a working agent, approximated. */
export function WorkingDots() {
  return (
    <span data-threads-dots="" aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}

/** Styles for the plugin's own markup, scoped under its root attribute: row
 * actions that reveal on hover or keyboard focus, and the working dots. */
export const SCOPED_CSS = `
[data-jhedlund-threads] [data-reveal] { opacity: 0; }
[data-jhedlund-threads] [data-row]:hover [data-reveal],
[data-jhedlund-threads] [data-row]:has(:focus-visible) [data-reveal] { opacity: 1; }
@media (hover: none) { [data-jhedlund-threads] [data-reveal] { opacity: 1; } }
/* Row-action icons read as buttons: the one under the pointer or keyboard
   focus takes a highlight and full-strength ink, so the copy-link can't be
   mistaken for the done check beside it. */
[data-jhedlund-threads] [data-icon-btn] { transition: background .1s, color .1s; }
[data-jhedlund-threads] [data-icon-btn]:not(:disabled):hover,
[data-jhedlund-threads] [data-icon-btn]:focus-visible {
  --jhedlund-threads-btn-bg: var(--surface-active, rgba(127,127,127,.16));
  --jhedlund-threads-btn-fg: var(--text-navigation);
}
[data-jhedlund-threads] [data-row]:hover { background: var(--surface-hover, rgba(127,127,127,.08)); }
/* A pinned row's gutter pin: dim at rest, full on hover or focus. */
[data-jhedlund-threads] [data-pin-on] { opacity: .55; }
[data-jhedlund-threads] [data-row]:hover [data-pin-on],
[data-jhedlund-threads] [data-pin-on]:has(:focus-visible) { opacity: 1; }
/* Compact (pinned) rows: one line with "channel · age" on the right, back to
   two lines with it under the title when the list is too narrow for both. */
[data-jhedlund-threads] [data-threads-list] { container-type: inline-size; }
[data-jhedlund-threads] [data-compact] { padding-block: 0; }
[data-jhedlund-threads] [data-meta-below] { display: none; }
@container (max-width: 43rem) {
  [data-jhedlund-threads] [data-compact] { padding-block: var(--space-1); }
  [data-jhedlund-threads] [data-meta-inline] { display: none; }
  [data-jhedlund-threads] [data-meta-below] { display: block; }
}
/* The in-thread marks bar lines up with the composer below it: the host's
   composer width and centering, full width in compact density, narrower
   gutters on small windows. */
[data-marks-bar] {
  display: flex; align-items: center; justify-content: flex-end; gap: var(--space-1);
  box-sizing: border-box;
  width: min(calc(100% - 2 * var(--space-4)), var(--buzz-message-width, 52rem));
  margin: 0 auto var(--space-1);
}
:where(html[data-message-density="compact"]) [data-marks-bar] { width: calc(100% - 2 * var(--space-4)); }
@media (max-width: 40.625rem) {
  [data-marks-bar] { width: min(calc(100% - 2 * var(--space-3)), var(--buzz-message-width, 52rem)); }
}
dialog[data-jhedlund-threads]::backdrop { background: rgba(0,0,0,.4); }
[data-threads-dots] { display: inline-flex; gap: 2px; align-items: center; }
[data-threads-dots] > span { width: 4px; height: 4px; border-radius: 50%; background: currentColor; animation: jhedlund-threads-dot 1.2s infinite ease-in-out; }
[data-threads-dots] > span:nth-child(2) { animation-delay: .15s; }
[data-threads-dots] > span:nth-child(3) { animation-delay: .3s; }
@keyframes jhedlund-threads-dot { 0%, 80%, 100% { opacity: .25; } 40% { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { [data-threads-dots] > span { animation: none; opacity: .6; } }
/* Background work: the same dots, still, so it doesn't read as a live turn. */
[data-background] [data-threads-dots] > span { animation: none; }
/* The timeline title chip sits on its message's side, like the host's
   replies row (right under your own messages), with its pin and done toggles
   on the outer side so revealing them never moves the title. */
[data-jhedlund-threads][data-thread-chip] { display: flex; max-width: 100%; align-self: flex-start; }
[data-viewer-message] [data-jhedlund-threads][data-thread-chip] { align-self: flex-end; margin-inline-end: var(--space-3); }
[data-jhedlund-threads][data-thread-chip] > [data-row] { display: flex; align-items: center; min-width: 0; max-width: 100%; }
[data-jhedlund-threads][data-thread-chip] [data-row]:hover { background: none; }
[data-jhedlund-threads] [data-chip-marks] { display: inline-flex; flex: none; }
/* Done nearest the title on both sides: reversed on your own messages. */
[data-viewer-message] [data-jhedlund-threads] [data-chip-marks] { order: -1; flex-direction: row-reverse; }
[data-jhedlund-threads] [data-chip-error] { padding-inline: var(--space-1); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
[data-viewer-message] [data-jhedlund-threads] [data-chip-error] { order: -2; }
/* Trial: a done thread's title dimmed in the channel (text only; the check
   stays full strength). .45 is the floor: about 3:1 on a dark theme. */
[data-jhedlund-threads][data-thread-chip][data-done] [data-chip-title] { opacity: .45; }
/* A done thread's opening message dims too, back to full while the message
   itself (not the chip) is hovered or holds focus, so marking it done from
   the chip shows at once. Its siblings are reached through the chip's parent
   (the host's message body), so no host class or attribute is named. */
:has(> [data-jhedlund-threads][data-thread-chip][data-done]) > :not([data-thread-chip]) { opacity: .6; transition: opacity .12s; }
:has(> [data-jhedlund-threads][data-thread-chip][data-done]):has(> :not([data-thread-chip]):is(:hover, :focus-within)) > :not([data-thread-chip]) { opacity: 1; }
`;
