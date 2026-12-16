// An agent asked into a new thread sometimes answers without naming it,
// though its instructions say to. When such a turn on this device ends and
// the thread is still untitled, the agent is woken once in the thread to name
// it. Works for any agent type this copy of Buzz runs; anything this can't
// decide leaves the thread alone.
import { threadRootOf } from "./agent.ts";
import type { Context, LocalWork, NostrEvent, RelayData } from "./host.ts";
import type { TitleStore } from "./stores.ts";
import { ARTIFACT_KIND, isTitleRecord, tag, threadTitleId } from "./titles.ts";

export const WAKE_TEXT =
  "This thread has no title yet. Name it now: call `threads_title` with `if_unset: true` and a 3–7 word title saying what the thread is about. Don't post a message about it.";

/** Agent/thread pairs remembered at once; the oldest is forgotten first. */
const MAX_SEEN = 500;

export type TitleState = "titled" | "untitled" | undefined;

export type TitleWakeDeps = Readonly<{
  /** Unix seconds: threads started before this are left alone, so loading
   * the plugin doesn't reach back into old untitled threads. */
  since: number;
  readRoot(channel: string, id: string): Promise<NostrEvent | undefined>;
  readTitle(channel: string, root: string): Promise<TitleState>;
  /** The membership key of an agent this device runs, by pubkey. */
  agentKey(pubkey: string): string | undefined;
  wake(agent: string, channel: string, root: string): Promise<unknown>;
}>;

/** A finished turn that answered a thread's opening message, not a wake. */
function finishedOpening(work: LocalWork) {
  const root = work.threadRootId?.toLowerCase();
  return work.state === "done" &&
    work.thread &&
    !work.syntheticMessage &&
    root &&
    work.messageId?.toLowerCase() === root
    ? root
    : undefined;
}

export function createTitleWake(deps: TitleWakeDeps) {
  const seen = new Set<string>();

  async function check(work: LocalWork, root: string) {
    const event = await deps.readRoot(work.channelId, root);
    if (!event || event.id.toLowerCase() !== root) return "no root";
    if (event.created_at < deps.since) return "old";
    if (threadRootOf(event) !== root) return "not top-level";
    if (!event.tags.some(([name, value]) => name === "p" && value?.toLowerCase() === work.agent.toLowerCase()))
      return "not mentioned";
    if ((await deps.readTitle(work.channelId, root)) !== "untitled") return "titled or unknown";
    const key = deps.agentKey(work.agent);
    if (!key) return "not running here";
    await deps.wake(key, work.channelId, root);
    return "woken";
  }

  return {
    /** Each agent/thread pair is checked once, when its opening turn ends. */
    observe(work: readonly LocalWork[]) {
      const checks: Promise<string>[] = [];
      for (const item of work) {
        const root = finishedOpening(item);
        if (!root) continue;
        const id = `${item.agent.toLowerCase()}:${root}`;
        if (seen.has(id)) continue;
        seen.add(id);
        for (const old of seen) {
          if (seen.size <= MAX_SEEN) break;
          seen.delete(old);
        }
        checks.push(
          check(item, root).catch((error: unknown) => {
            console.warn("Threads: couldn't check a new thread's title", error);
            return "failed";
          }),
        );
      }
      return Promise.all(checks);
    },
  };
}

/** Reads the title as the person running Buzz, in channels they see on the
 * relay they are connected to; any other channel is left undecided. */
export function relayTitleState(relay: RelayData, timeout = 5000) {
  return async (channel: string, root: string): Promise<TitleState> => {
    const snapshot = relay.snapshot();
    const read = snapshot.session.snapshotRead;
    if (snapshot.status !== "ready" || !read) return undefined;
    if (!snapshot.session.channels.list().channels.some((item) => item.id === channel))
      return undefined;
    const d = await threadTitleId(root);
    const events = await read(
      [{ kinds: [ARTIFACT_KIND], "#h": [channel], "#d": [d], limit: 1, consistency: "strong" }],
      { signal: AbortSignal.timeout(timeout) },
    );
    if (events.length === 0) return "untitled";
    const [head] = events;
    if (events.length !== 1 || !head || tag(head, "d") !== d) return undefined;
    // Another record in the thread's slot: no title can be set, so no wake.
    if (!(await isTitleRecord(head, channel, root))) return undefined;
    return tag(head, "op") === "delete" || !tag(head, "title") ? "untitled" : "titled";
  };
}

/** The thread's opening message, if it is in `channel`. */
export function relayRoot(relay: RelayData, timeout = 5000) {
  return async (channel: string, id: string) => {
    const snapshot = relay.snapshot();
    if (snapshot.status !== "ready") return undefined;
    const [event] = await snapshot.session.read([{ ids: [id], limit: 1 }], {
      signal: AbortSignal.timeout(timeout),
    });
    return event && tag(event, "h") === channel ? event : undefined;
  };
}

type Wake = Readonly<{ channel: string; root: string; text: string }>;

/** Wakes `agent` with `request`. On hosts with guarded wakes, the wake is
 * dropped if the thread is named before delivery: `titles` is kept following
 * the relay until then, and while it hasn't loaded, the strong read that
 * found the thread untitled stands. */
export async function deliverWake(
  agents: Pick<Context["agents"], "wake" | "supportsGuardedWake">,
  titles: TitleStore,
  agent: string,
  request: Wake,
) {
  if (!agents.wake) return;
  if (agents.supportsGuardedWake !== true) return agents.wake(agent, request);
  const stop = titles.subscribe(() => {});
  try {
    // Before the store loads, get() finds nothing and the strong read stands.
    return await agents.wake(agent, request, {
      current: () => !titles.get(request.channel, request.root)?.title,
    });
  } finally {
    stop();
  }
}
