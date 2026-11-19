// In the channel: a named thread's title under its first message, which
// opens the thread, and "Name thread…" in a message's menu.
import type { ChannelMessage, RelaySession } from "./host.ts";
import { React } from "./react.ts";
import { titleStore } from "./stores.ts";
import { normalizeTitle, TitleConflict, writeTitle } from "./titles.ts";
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

/** Name, rename or clear the thread a message belongs to. */
export function NameThread({
  message,
  session,
  close,
}: {
  message: ChannelMessage;
  session: RelaySession;
  close(): void;
}) {
  const channel = message.channelId;
  const root = rootOf(message);
  const store = titleStore(session);
  // Subscribing keeps the title store live while the form is open.
  const current = useTitle(session, channel, root);
  const [draft, setDraft] = React.useState(current?.title ?? "");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string>();
  const read = session.snapshotRead;
  const writer = session.configArtifactWriter;
  const seen = React.useRef(current);
  React.useEffect(() => {
    // Fill in a title that arrives after the form opened, unless edited.
    if (!seen.current && current && !draft) setDraft(current.title);
    seen.current ??= current;
  }, [current, draft]);

  const submit = async (value: string | undefined) => {
    if (!read || !writer) return;
    setBusy(true);
    setError(undefined);
    try {
      const desired = value === undefined ? undefined : normalizeTitle(value);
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
      close();
    } catch (cause) {
      setError(
        cause instanceof TitleConflict
          ? "Someone else just changed this thread's name. Close and try again."
          : cause instanceof Error
            ? cause.message
            : String(cause),
      );
    } finally {
      setBusy(false);
    }
  };

  if (!read || !writer)
    return (
      <div style={{ padding: "var(--space-2)" }}>
        <p className="text-body-sm">This community connection can't name threads.</p>
        <button type="button" onClick={close}>
          Close
        </button>
      </div>
    );
  return (
    <form
      style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)", padding: "var(--space-2)", minWidth: "min(24rem, 80vw)" }}
      onSubmit={(event) => {
        event.preventDefault();
        void submit(draft);
      }}
    >
      <label className="text-body-sm" style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
        Thread name
        <input
          value={draft}
          autoFocus
          disabled={busy}
          maxLength={512}
          placeholder="What is this thread about?"
          onChange={(event) => setDraft(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") close();
          }}
        />
      </label>
      <span className="text-caption text-subtle">Everyone in this channel sees the name.</span>
      {error && (
        <p role="alert" className="text-body-sm" style={{ margin: 0 }}>
          {error}
        </p>
      )}
      <div style={{ display: "flex", gap: "var(--space-2)", justifyContent: "flex-end" }}>
        {current && (
          <button type="button" disabled={busy} onClick={() => void submit(undefined)}>
            Clear name
          </button>
        )}
        <button type="button" disabled={busy} onClick={close}>
          Cancel
        </button>
        <button type="submit" disabled={busy || !draft.trim()}>
          Save
        </button>
      </div>
    </form>
  );
}
