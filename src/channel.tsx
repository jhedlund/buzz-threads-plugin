// In the channel: a named thread's title under its first message, which
// opens the thread, and renaming a thread from its tab.
import type { ChannelMessage, RelaySession } from "./host.ts";
import { React } from "./react.ts";
import { titleStore } from "./stores.ts";
import { normalizeTitle, writeTitle } from "./titles.ts";
import { ThreadIcon, useTitle } from "./ui.tsx";

const rootOf = (message: ChannelMessage) =>
  (message.threadRootId ?? message.id).toLowerCase();

/** A thread root's title on its timeline row. Nothing inside the thread
 * (no openThread there), where its tab already carries the name. */
export function TitleChip({
  session,
  channelId,
  message,
  openThread,
}: {
  session: RelaySession;
  channelId: string;
  message?: ChannelMessage;
  openThread?: () => boolean;
}) {
  const root =
    message && (!message.threadRootId || message.threadRootId === message.id)
      ? message.id
      : "";
  const title = useTitle(session, channelId, root);
  if (!root || !title || !openThread) return null;
  return (
    <button
      type="button"
      aria-label={`Open thread: ${title.title}`}
      title={title.title}
      onClick={() => openThread()}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "var(--space-1)",
        maxWidth: "100%",
        padding: "2px var(--space-2)",
        border: "none",
        borderRadius: "var(--radius-control, 6px)",
        background: "transparent",
        color: "var(--text-subtle)",
        cursor: "pointer",
      }}
    >
      <ThreadIcon size={16} />
      <span
        className="text-body-sm"
        style={{
          maxWidth: "min(60ch, 60vw)",
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {title.title}
      </span>
    </button>
  );
}

/** Names (or, with "", clears) a thread's shared title over the revision
 * this device last saw; a title changed meanwhile is a conflict, refused. */
export async function renameThread(
  session: RelaySession,
  channel: string,
  rootId: string,
  name: string,
) {
  const read = session.snapshotRead;
  const writer = session.configArtifactWriter;
  if (!read || !writer) throw new Error("This community can't name threads.");
  const root = rootId.toLowerCase();
  const store = titleStore(session);
  const current = store.get(channel, root);
  const desired = normalizeTitle(name);
  if (desired === current?.title) return;
  const revision = await writeTitle(
    read,
    writer,
    { channel, root, revision: current?.revision },
    desired,
    AbortSignal.timeout(20_000),
  );
  store.apply(
    channel,
    root,
    desired && revision
      ? { title: desired, channel, root, revision, updatedAt: Math.floor(Date.now() / 1000) }
      : undefined,
  );
}
