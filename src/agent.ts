// The agents' side: a `threads_title` tool that reads or sets a thread's
// shared title as the calling agent, and the standing instruction to name
// threads they are asked into or start.
import type { BuzzClient, NostrEvent, ToolContext } from "./host.ts";
import {
  ARTIFACT_KIND,
  FOREIGN_TITLE_RECORD,
  isConflict,
  isTitleRecord,
  normalizeTitle,
  planTitle,
  tag,
  threadTitleId,
  titleRevision,
} from "./titles.ts";

export const TOOL_NAME = "threads_title";

export const TOOL_DESCRIPTION =
  "A thread's shared title, shown to everyone in the channel. thread: any message id in the thread (default: the thread you are working in). Without title, reads it; with title, sets it. if_unset: true names the thread only if nobody has.";

export const TOOL_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    thread: { type: "string" },
    if_unset: { type: "boolean" },
  },
} as const;

export const INSTRUCTIONS = [
  "Named threads (Threads plugin): give threads a short title so people can find them.",
  "- When a new top-level message names you, call `threads_title` with `if_unset: true` and a 3–7 word title saying what the thread is about, before your first reply.",
  "- When you start a new thread yourself (for example, splitting off work), call `threads_title` with `thread` set to the new root message's id, `if_unset: true`, and a 3–7 word title.",
  "Don't rename a thread someone already named unless asked.",
  "- If the Threads plugin wakes you because a thread has no title, name it as above and end the turn without posting.",
].join("\n");

const HEX = /^[0-9a-f]{64}$/i;

/** NIP-10 as relay ingest reads it: the last marked root/reply wins, and a
 * lone root marker is not a reply (buzz-app thread-reference.ts). */
export function threadRootOf(event: NostrEvent) {
  let root: string | undefined;
  let reply: string | undefined;
  for (const [name, value, , marker] of event.tags) {
    if (name !== "e" || !value || !HEX.test(value)) continue;
    if (marker === "root") root = value.toLowerCase();
    if (marker === "reply") reply = value.toLowerCase();
  }
  return (reply ? (root ?? reply) : event.id).toLowerCase();
}

const failure = (error: unknown) =>
  (error as { reason?: unknown })?.reason?.toString() ??
  (error instanceof Error ? error.message : String(error));

/** Reads (no title) or sets the title of the thread `args.thread` belongs
 * to, or the caller's own thread. `if_unset` is a `create` that the relay
 * refuses once any title exists; a cleared title is restored with `prev`,
 * so neither path can overwrite a title set meanwhile. */
export async function runTitleTool(
  client: BuzzClient,
  context: ToolContext,
  args: Record<string, unknown>,
) {
  const given = typeof args.thread === "string" ? args.thread.trim() : "";
  if (given && !HEX.test(given))
    throw new Error("thread must be a 64-character hex message id.");
  let channel: string | undefined;
  let root: string;
  if (given) {
    const [event] = await client.query([{ ids: [given.toLowerCase()], limit: 1 }]);
    if (!event) throw new Error(`Message ${given} wasn't found.`);
    channel = tag(event, "h");
    root = threadRootOf(event);
  } else {
    if (!context.root || !context.channel)
      throw new Error(
        "You aren't working in a thread here; pass thread with a message id from the thread to name.",
      );
    channel = context.channel;
    root = context.root.toLowerCase();
  }
  if (!channel) throw new Error("That message isn't in a channel.");

  const d = await threadTitleId(root);
  const readHead = async () => {
    const [found] = await client.query([
      { kinds: [ARTIFACT_KIND], "#h": [channel], "#d": [d], limit: 1, consistency: "strong" },
    ]);
    if (!found || tag(found, "d") !== d) return undefined;
    if (!(await isTitleRecord(found, channel, root))) throw new Error(FOREIGN_TITLE_RECORD);
    return { id: found.id, deleted: tag(found, "op") === "delete", title: tag(found, "title") };
  };

  if (args.title === undefined) {
    const head = await readHead();
    return head && !head.deleted && head.title ? head.title : "No title.";
  }
  if (typeof args.title !== "string") throw new Error("title must be a string.");
  const desired = normalizeTitle(args.title);
  if (!desired) throw new Error("title is empty.");

  const publish = async (plan: Parameters<typeof titleRevision>[2]) => {
    client.signal?.throwIfAborted();
    await client.publish(await titleRevision(channel, root, plan, desired));
    return `Titled the thread ${root}: ${desired}`;
  };

  if (args.if_unset === true) {
    try {
      return await publish({ op: "create" });
    } catch (error) {
      if (!isConflict(failure(error))) throw error;
    }
    // A title exists, or once did. Only a cleared one may be named again.
    const head = await readHead();
    if (head && !head.deleted) return `Already titled: ${head.title ?? ""}`;
    if (!head) throw new Error("The thread's title changed meanwhile; try again.");
    try {
      return await publish({ op: "restore", prev: head.id });
    } catch (error) {
      if (!isConflict(failure(error))) throw error;
      const now = await readHead();
      return `Already titled: ${now?.title ?? ""}`;
    }
  }

  const head = await readHead();
  const plan = planTitle(head, desired);
  if (plan.op === "unchanged") return `Unchanged: ${desired}`;
  try {
    return await publish(plan);
  } catch (error) {
    if (isConflict(failure(error)))
      throw new Error("Someone changed the title at the same moment; read it and try again.");
    throw error;
  }
}
