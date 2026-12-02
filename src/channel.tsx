// In the channel: a named thread's title under its first message, which
// opens the thread; renaming from the thread's tab, or "Name thread…" in a
// message's menu on hosts that can't rename from the tab.
import type { ChannelMessage, RelaySession } from "./host.ts";
import { React } from "./react.ts";
import { titleStore } from "./stores.ts";
import { MarkButton, useThreadMarkState } from "./threadMarks.tsx";
import { normalizeTitle, type ThreadTitle, TitleConflict, writeTitle } from "./titles.ts";
import {
  CheckCircleFilledIcon,
  CheckCircleIcon,
  PinFilledIcon,
  PinIcon,
  ThreadIcon,
  useTitle,
} from "./ui.tsx";

const rootOf = (message: ChannelMessage) =>
  (message.threadRootId ?? message.id).toLowerCase();

/** A thread root's title on its timeline row, on the side of the message's
 * replies row. Nothing inside the thread (no openThread there), where its
 * tab already carries the name. */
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
  const viewer = session.viewer;
  // Marks hooks run only for a titled root, and only where marks can be set.
  return viewer && session.configArtifactWriter ? (
    <MarkedChip
      session={session}
      viewer={viewer}
      channel={channelId}
      root={root.toLowerCase()}
      title={title}
      openThread={openThread}
    />
  ) : (
    <Chip title={title.title} openThread={openThread} />
  );
}

function MarkedChip({
  session,
  viewer,
  channel,
  root,
  title,
  openThread,
}: {
  session: RelaySession;
  viewer: string;
  channel: string;
  root: string;
  title: ThreadTitle;
  openThread: () => boolean;
}) {
  const state = useThreadMarkState(session, viewer, channel, root, title);
  // This chip's own failed write; the shared marks error would show on
  // every chip at once.
  // Per toggle, so one toggle's success can't clear the other's failure.
  const [failures, setFailures] = React.useState<{ pins?: string; done?: string }>({});
  if (!state.ready) return <Chip title={title.title} openThread={openThread} />;
  const { pinned, activityReady } = state;
  // A done mark can't be trusted before this thread's replies are read: one
  // read on another device may have reopened it.
  const done = state.done && activityReady;
  const run = (kind: "pins" | "done", toggle: () => Promise<string | undefined>) => {
    setFailures((f) => ({ ...f, [kind]: undefined }));
    void toggle().then((failure) => setFailures((f) => ({ ...f, [kind]: failure })));
  };
  const failure = [failures.done, failures.pins].filter(Boolean).join("; ");
  return (
    <Chip title={title.title} openThread={openThread} pinned={pinned} done={done}>
      {/* Beside the title, not in it, so revealing them never moves it. */}
      <span
        data-reveal=""
        data-chip-marks=""
        role="group"
        aria-label={`Thread marks for ${title.title}`}
      >
        <MarkButton
          iconOnly
          on={done}
          label={done ? "Done" : "Mark done"}
          hint={
            !activityReady
              ? "Loading the thread's replies…"
              : done
                ? "Done — click to reopen"
                : "Mark this thread done"
          }
          disabled={!activityReady}
          icon={done ? <CheckCircleFilledIcon /> : <CheckCircleIcon />}
          onClick={() => run("done", state.toggleDone)}
        />
        <MarkButton
          iconOnly
          on={pinned}
          label={pinned ? "Pinned" : "Pin"}
          hint={pinned ? "Pinned — click to unpin" : "Pin this thread"}
          icon={pinned ? <PinFilledIcon /> : <PinIcon />}
          onClick={() => run("pins", state.togglePin)}
        />
      </span>
      {failure && (
        <span role="alert" data-chip-error="" title={failure} className="text-caption text-subtle">
          Couldn't save: {failure}
        </span>
      )}
    </Chip>
  );
}

/** The title row: the button that opens the thread, led by the thread's
 * pinned and done state, then the toggles when there are any. */
function Chip({
  title,
  openThread,
  pinned = false,
  done = false,
  children,
}: {
  title: string;
  openThread: () => boolean;
  pinned?: boolean;
  done?: boolean;
  children?: React.ReactNode;
}) {
  const state = [pinned && "pinned", done && "done"].filter(Boolean).join(", ");
  return (
    <div data-jhedlund-threads="" data-thread-chip="" data-done={done ? "" : undefined}>
      <div data-row="">
        <button
          type="button"
          aria-label={`Open thread: ${title}${state ? `, ${state}` : ""}`}
          title={title}
          onClick={() => openThread()}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "var(--space-1)",
            minWidth: 0,
            maxWidth: "100%",
            padding: "2px var(--space-2)",
            border: "none",
            borderRadius: "var(--radius-control, 6px)",
            background: "transparent",
            color: "var(--text-subtle)",
            cursor: "pointer",
          }}
        >
          {pinned && <PinFilledIcon size={16} />}
          {done && <CheckCircleFilledIcon size={16} />}
          {!pinned && !done && <ThreadIcon size={16} />}
          <span
            data-chip-title=""
            className="text-body-sm"
            style={{
              maxWidth: "min(60ch, 60vw)",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {title}
          </span>
        </button>
        {children}
      </div>
    </div>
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

  const canWrite = !!read && !!writer;
  return (
    <Modal title="Name thread" close={close} busy={busy}>
      {!canWrite ? (
        <>
          <p className="text-body-sm">This community connection can't name threads.</p>
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button type="button" onClick={close}>
              Close
            </button>
          </div>
        </>
      ) : (
        <form
          style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}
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
      )}
    </Modal>
  );
}

/** A modal of the browser's own <dialog>: the host mounts a message action's
 * component in place and expects it to present itself (bundled actions use
 * the design system's Dialog, which plugins can't import). showModal() puts
 * it in the top layer with focus trapping; Escape and a backdrop click close
 * it unless a save is running. */
function Modal({
  title,
  close,
  busy,
  children,
}: {
  title: string;
  close(): void;
  busy: boolean;
  children: React.ReactNode;
}) {
  const ref = React.useRef<HTMLDialogElement>(null);
  const busyRef = React.useRef(busy);
  busyRef.current = busy;
  React.useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      data-jhedlund-threads=""
      onCancel={(event) => {
        event.preventDefault();
        if (!busyRef.current) close();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busyRef.current) close();
      }}
      style={{
        position: "fixed",
        inset: 0,
        margin: "auto",
        height: "fit-content",
        width: "min(28rem, calc(100vw - 2rem))",
        padding: "var(--space-panel-inset, 1rem)",
        border: "1px solid var(--border-default, rgba(127,127,127,.3))",
        borderRadius: "var(--radius-dialog, 12px)",
        background: "var(--surface-raised, var(--surface-default, Canvas))",
        color: "var(--text-default, CanvasText)",
        boxShadow: "var(--shadow-dialog, 0 12px 40px rgba(0,0,0,.35))",
      }}
    >
      <h2 style={{ margin: "0 0 var(--space-2)", fontSize: "1rem" }}>{title}</h2>
      {children}
    </dialog>
  );
}
