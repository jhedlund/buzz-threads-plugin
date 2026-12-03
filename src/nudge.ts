// A Claude agent asked into a new thread sometimes answers without naming it,
// though its instructions say to. These hooks hold back that agent's first
// message there until the thread has a title: the send is refused once, with
// the reason, and the agent names the thread and sends again. Anything this
// can't decide lets the message through.
import { TOOL_NAME } from "./agent.ts";
import type { RelayData } from "./host.ts";
import { ARTIFACT_KIND, tag, threadTitleId } from "./titles.ts";

/** buzz-app's bundled Claude Code agent type. */
export const CLAUDE_HARNESS = "buzz.claude-code/claude-code";

const SEND_TOOLS = new Set(["mcp__buzz__send", "mcp__buzz__reply_in_subthread"]);
const HEX = /^[0-9a-f]{64}$/i;
/** Sessions remembered at once; the oldest is forgotten first. */
const MAX_SESSIONS = 200;

export const NUDGE_REASON = [
  "This thread has no title yet.",
  `Call \`${TOOL_NAME}\` with \`if_unset: true\` and a 3–7 word title saying what the thread is about`,
  `(load \`mcp__buzz__${TOOL_NAME}\` first if it is deferred), then send your message again.`,
].join(" ");

export type NewThread = Readonly<{ channel: string; root: string }>;

/** The thread a turn's prompt opens, when it is a new top-level message that
 * mentions the agent. buzz-app's turn prompt (claude-code/prompt.ts) gives the
 * routing in `<context>`, then the event record in `<buzz-event>`; the event
 * being the thread root is what makes the thread new. */
export function newThreadOf(prompt: string): NewThread | undefined {
  // Sections start on their own line; message text is JSON-escaped onto one
  // line, so it can't open one.
  const context = /^<context>\n([\s\S]*?)\n<\/context>$/m.exec(prompt)?.[1];
  if (!context || !/^Scope: thread$/m.test(context)) return undefined;
  const root = /^Thread root: (\S+)$/m.exec(context)?.[1];
  const channel = /^Channel: (?:.* \(#([^)\s]+)\)|(\S+))$/m.exec(context);
  const id = /^<buzz-event>\n\{"id":"([0-9a-f]{64})"/im.exec(prompt)?.[1];
  if (!root || !HEX.test(root) || !channel || !id || !/^<mention>$/m.test(prompt)) return undefined;
  if (id.toLowerCase() !== root.toLowerCase()) return undefined;
  return { channel: channel[1] ?? channel[2]!, root: root.toLowerCase() };
}

/** "titled", "untitled", or undefined when it can't be known. */
export type ReadTitleState = (thread: NewThread) => Promise<"titled" | "untitled" | undefined>;

type HookContext = Readonly<{ agent: string; session: string }>;
type Input = Readonly<Record<string, unknown>>;

const deny = (reason: string) => ({
  hookSpecificOutput: {
    hookEventName: "PreToolUse",
    permissionDecision: "deny",
    permissionDecisionReason: reason,
  },
});

const field = (args: Input, name: string) => {
  const value = args[name];
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
};

/** Whether a post goes into the thread itself, as buzz-app's `send` and
 * `reply_in_subthread` route it (buzz-mcp/tools.ts): `send` with no channel
 * and no reply, or replying to the root, and a subthread under the root.
 * Anything this can't prove from the arguments counts as elsewhere. */
export function intoThread(tool: string, args: Input, thread: NewThread) {
  if (tool === "mcp__buzz__reply_in_subthread")
    return field(args, "parent")?.toLowerCase() === thread.root;
  const channel = field(args, "channel");
  const reply = field(args, "reply")?.toLowerCase();
  if (channel !== undefined && channel !== thread.channel) return false;
  return reply === undefined ? channel === undefined : reply === thread.root;
}

export function createTitleNudge(readState: ReadTitleState) {
  // Threads awaiting a title, by agent and Claude session.
  const pending = new Map<string, NewThread>();
  // Claude's own session id, which every hook input carries. The adapter's
  // id can still be empty on a fresh launch's first prompt, so it can't stand in.
  const key = (input: Input, context: HookContext) =>
    typeof input.session_id === "string" && input.session_id
      ? `${context.agent}:${input.session_id}`
      : undefined;

  return {
    /** UserPromptSubmit: each turn replaces what its session waits for. */
    prompt(input: Input, context: HookContext) {
      const id = key(input, context);
      if (!id) return {};
      pending.delete(id);
      const thread = typeof input.prompt === "string" ? newThreadOf(input.prompt) : undefined;
      if (!thread) return {};
      pending.set(id, thread);
      for (const old of pending.keys()) {
        if (pending.size <= MAX_SESSIONS) break;
        pending.delete(old);
      }
      return {};
    },

    /** PreToolUse: refuses the first message into the new thread while it is
     * untitled. Only once, so a failing title can't silence the agent. */
    async tool(input: Input, context: HookContext) {
      if (typeof input.tool_name !== "string" || !SEND_TOOLS.has(input.tool_name)) return {};
      const id = key(input, context);
      const thread = id ? pending.get(id) : undefined;
      if (!id || !thread) return {};
      // A post elsewhere neither waits nor uses up the one refusal.
      if (!intoThread(input.tool_name, (input.tool_input ?? {}) as Input, thread)) return {};
      pending.delete(id);
      const state = await readState(thread).catch(() => undefined);
      return state === "untitled" ? deny(NUDGE_REASON) : {};
    },

    pendingCount: () => pending.size,
  };
}

/** Reads the title as the person running Buzz, in channels they see on the
 * relay they are connected to; any other channel is left undecided. */
export function relayTitleState(relay: RelayData, timeout = 5000): ReadTitleState {
  return async ({ channel, root }) => {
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
    return tag(head, "op") === "delete" || !tag(head, "title") ? "untitled" : "titled";
  };
}
