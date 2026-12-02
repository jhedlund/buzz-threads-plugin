// Inside a named thread, above its composer: pin it or mark it done without
// going back to the Threads page, and see whether it already is.
import type { RelaySession } from "./host.ts";
import { markChange, threadMarkState } from "./marksState.ts";
import { React } from "./react.ts";
import type { ThreadTitle } from "./titles.ts";
import {
  CheckCircleFilledIcon,
  CheckCircleIcon,
  PinFilledIcon,
  PinIcon,
  useMarks,
  useThreadActivity,
  useThreadActivityKnown,
  useTitle,
} from "./ui.tsx";

/** Composer accessory: draws only in a thread's composer, and only for a
 * named thread, since the Threads page lists named threads alone. */
export function ThreadMarks({
  session,
  channelId,
  threadRootId,
}: {
  session: RelaySession;
  channelId: string;
  threadRootId?: string | undefined;
}) {
  const viewer = session.viewer;
  if (!threadRootId || !viewer || !session.configArtifactWriter) return null;
  return (
    <MarksBar
      session={session}
      viewer={viewer}
      channel={channelId}
      root={threadRootId.toLowerCase()}
    />
  );
}

/** A named thread's pinned and done state for this viewer, and the changes
 * that toggle them. `ready` is false while there are no marks to show (none
 * read yet, or a record this viewer can't change) or the thread is unnamed. */
export function useThreadMarkState(
  session: RelaySession,
  viewer: string,
  channel: string,
  root: string,
  title: ThreadTitle | undefined,
) {
  const { marks, mark, readOnly, error } = useMarks(session, viewer);
  const { frontier, unread } = useThreadActivity(session, channel, root);
  // Until this thread's replies are read (a failed read is retried), done is
  // unknown: a saved mark may have lapsed on a reply read elsewhere, and a
  // new mark could miss a reply and reopen the thread later with nothing new
  // in it. So done reads false, and callers disable its toggle, until then.
  const activityReady = useThreadActivityKnown(session, channel, root);
  if (!title || !marks || readOnly)
    return { ready: false as const, pinned: false, done: false, activityReady, error };
  const { pinned, done: marked, activeAt } = threadMarkState(
    marks,
    { root, channel, titledAt: title.updatedAt },
    frontier,
    unread,
  );
  const done = marked && activityReady;
  const thread = { root, channel, activeAt };
  return {
    ready: true as const,
    pinned,
    done,
    activityReady,
    error,
    togglePin: () => mark(markChange("pins", thread, !pinned)),
    toggleDone: () => mark(markChange("done", thread, !done, frontier)),
  };
}

function MarksBar({
  session,
  viewer,
  channel,
  root,
}: {
  session: RelaySession;
  viewer: string;
  channel: string;
  root: string;
}) {
  const title = useTitle(session, channel, root);
  const state = useThreadMarkState(session, viewer, channel, root, title);
  if (!title || !state.ready) return null;
  const { pinned, done, activityReady, error } = state;
  return (
    <div
      data-jhedlund-threads=""
      data-marks-bar=""
      role="group"
      aria-label={`Thread marks for ${title.title}`}
    >
      {error && (
        <span role="alert" className="text-caption text-subtle" style={{ marginInlineEnd: "auto" }}>
          {error}
        </span>
      )}
      <MarkButton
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
        onClick={state.toggleDone}
      />
      <MarkButton
        on={pinned}
        label={pinned ? "Pinned" : "Pin"}
        hint={pinned ? "Pinned — click to unpin" : "Pin this thread"}
        icon={pinned ? <PinFilledIcon /> : <PinIcon />}
        onClick={state.togglePin}
      />
    </div>
  );
}

/** A pin or done toggle; `iconOnly` keeps the label for screen readers. */
export function MarkButton({
  on,
  label,
  hint,
  icon,
  disabled,
  iconOnly,
  onClick,
}: {
  on: boolean;
  label: string;
  hint: string;
  icon: React.ReactNode;
  disabled?: boolean;
  iconOnly?: boolean;
  onClick(): void;
}) {
  return (
    <button
      type="button"
      className="text-caption"
      aria-pressed={on}
      aria-label={iconOnly ? label : undefined}
      title={hint}
      disabled={disabled}
      onClick={onClick}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "var(--space-1)",
        height: "1.5rem",
        padding: iconOnly ? "0 var(--space-1)" : "0 var(--space-2)",
        border: "none",
        borderRadius: "var(--radius-control, 6px)",
        // Icon-only, the filled icon is the state (as on the Threads page).
        background: on && !iconOnly ? "var(--surface-selected, rgba(127,127,127,.15))" : "transparent",
        color: on ? "var(--text-default, CanvasText)" : "var(--text-subtle)",
        cursor: disabled ? "default" : "pointer",
        opacity: disabled ? 0.5 : undefined,
      }}
    >
      {icon}
      {!iconOnly && label}
    </button>
  );
}
