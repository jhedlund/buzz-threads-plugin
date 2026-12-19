// Live per-thread signals, from session state that is already live: unread
// from the session's thread activity (the source of the channel's own thread
// dots), and working agents from agent activity (the source the channel's
// working indicator reads). No relay reads.
import type {
  AgentActivitySnapshot,
  LocalWork,
  ThreadActivitySnapshot,
} from "./host.ts";
import { activityKey } from "./titles.ts";

/** One entry of the session's typing store (buzz-app relay/typing.ts). */
export type TypingPulse = Readonly<{
  channelId: string;
  threadRootId?: string;
  pubkey: string;
}>;

export type ThreadWork = Readonly<{
  agents: readonly string[];
  /** Earliest known start in ms; absent when only a relay turn shows it. */
  startedAt?: number;
}>;

/** Unread replies per thread, by activityKey. Unknown or denied activity
 * (`items: null`) counts as none. */
export function unreadByThread(snapshots: Iterable<ThreadActivitySnapshot>) {
  const unread = new Map<string, number>();
  for (const snapshot of snapshots)
    for (const item of snapshot.items ?? [])
      if (item.unreadCount > 0)
        unread.set(activityKey(item.channelId, item.rootId), item.unreadCount);
  return unread;
}

/** Each thread's newest message as the session's live thread activity
 * already knows it, by activityKey: free, and present before any reply read
 * lands, so recent threads sort right at once. */
export function latestByThread(snapshots: Iterable<ThreadActivitySnapshot>) {
  const latest = new Map<string, { at: number; id: string }>();
  for (const snapshot of snapshots)
    for (const item of snapshot.items ?? []) {
      const key = activityKey(item.channelId, item.rootId);
      if ((latest.get(key)?.at ?? -1) < item.createdAt)
        latest.set(key, { at: item.createdAt, id: item.latestMessageId });
    }
  return latest;
}

/** A local work row's thread, as buzz-app's `localWorkRoot` reads it: a
 * synthetic message outside a thread belongs to the channel. */
const localRoot = (work: LocalWork) =>
  work.syntheticMessage && !work.thread ? undefined : work.threadRootId;

/** Agents working in each thread, by activityKey. Local work wins over the
 * relay's view of the same agent in that channel, as the channel's own
 * indicator rules; work with no thread root belongs to the channel.
 *
 * `typing` is the session's public typing pulses, which arrive even before
 * (or without) relay telemetry; as buzz-app's thread indicator does, a pulse
 * counts only for a known agent (`isAgent`) whose state in that thread no
 * local row or relay turn already decides. */
export function workingByThread(
  snapshot: AgentActivitySnapshot,
  typing: readonly TypingPulse[] = [],
  isAgent: (pubkey: string) => boolean = () => false,
) {
  const work = new Map<string, { agents: Set<string>; startedAt?: number }>();
  const add = (
    channel: string,
    root: string | undefined,
    agent: string,
    startedAt?: number,
  ) => {
    if (!root) return;
    const key = activityKey(channel, root);
    const entry = work.get(key) ?? { agents: new Set<string>() };
    entry.agents.add(agent);
    if (startedAt !== undefined)
      entry.startedAt = Math.min(startedAt, entry.startedAt ?? startedAt);
    work.set(key, entry);
  };
  const local = new Set<string>();
  for (const row of snapshot.local ?? []) {
    // Any local row for an agent in a channel decides its state there.
    local.add(`${row.channelId} ${row.agent}`);
    if (row.state === "waiting" || row.state === "working")
      add(row.channelId, localRoot(row), row.agent, row.startedAt);
  }
  const decided = new Set<string>();
  const turnWorking = new Set<string>();
  if (snapshot.status === "listening") {
    for (const turn of snapshot.turns) {
      if (!turn.channelId || local.has(`${turn.channelId} ${turn.agent}`)) continue;
      for (const root of new Set([
        turn.threadRootId,
        ...(turn.requests ?? []).map((request) => request.threadRootId),
      ])) {
        if (!root) continue;
        const key = `${turn.channelId} ${root} ${turn.agent}`;
        decided.add(key);
        if (turn.state === "working") {
          turnWorking.add(key);
          add(turn.channelId, root, turn.agent);
        }
      }
    }
    // A pulse outlives the turn that sent it; a relay turn already filed
    // under the thread decides the agent there, as for public pulses. When
    // that turn is working, the pulse still lends its start time.
    for (const entry of snapshot.typing) {
      const key = `${entry.channelId} ${entry.threadRootId} ${entry.agent}`;
      if (
        !local.has(`${entry.channelId} ${entry.agent}`) &&
        (!decided.has(key) || turnWorking.has(key))
      )
        add(entry.channelId, entry.threadRootId, entry.agent, entry.startedAt);
    }
  }
  for (const pulse of typing)
    if (
      pulse.threadRootId &&
      isAgent(pulse.pubkey) &&
      !local.has(`${pulse.channelId} ${pulse.pubkey}`) &&
      !decided.has(`${pulse.channelId} ${pulse.threadRootId} ${pulse.pubkey}`)
    )
      add(pulse.channelId, pulse.threadRootId, pulse.pubkey);
  return new Map(
    [...work].map(([key, { agents, startedAt }]): [string, ThreadWork] => [
      key,
      {
        agents: [...agents].sort(),
        ...(startedAt !== undefined && { startedAt }),
      },
    ]),
  );
}

/** The sidebar badge's counts: named threads with an agent working and with
 * unread replies. Zero until titles load, so nothing else waits on them. */
export function namedCounts(
  titles: { has(key: string): boolean } | undefined,
  working: Iterable<string>,
  unread: Iterable<string>,
) {
  const count = (keys: Iterable<string>) => (titles ? [...keys].filter((key) => titles.has(key)).length : 0);
  return { busy: count(working), unread: count(unread) };
}

/** Elapsed working time as the channel's working indicator shows it. */
export function workingDuration(startedAt: number, now: number) {
  const seconds = Math.max(0, Math.floor((now - startedAt) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m ${seconds % 60}s`;
}

/** A row's age from seconds: "now", "5m", "6h", "2d", then "Nov 20", with
 * the year only when it isn't the current one. */
export function relativeTime(seconds: number, nowMs: number, locale?: string) {
  const ago = Math.max(0, Math.floor(nowMs / 1000) - seconds);
  if (ago < 60) return "now";
  if (ago < 3600) return `${Math.floor(ago / 60)}m`;
  if (ago < 86400) return `${Math.floor(ago / 3600)}h`;
  if (ago < 7 * 86400) return `${Math.floor(ago / 86400)}d`;
  const date = new Date(seconds * 1000);
  return date.toLocaleDateString(locale, {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() !== new Date(nowMs).getFullYear() && { year: "numeric" }),
  });
}
