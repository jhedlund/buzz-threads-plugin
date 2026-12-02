// Inside a named thread, above its composer: pin it or mark it done without
// going back to the Threads page, and see whether it already is.
import type { RelaySession } from "./host.ts";
import { isDone } from "./marks.ts";
import { markChange } from "./marksState.ts";
import { React } from "./react.ts";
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
  const { marks, mark, readOnly, error } = useMarks(session, viewer);
  const { frontier, unread } = useThreadActivity(session, channel, root);
  // A done mark keeps the activity seen when it was set: until this thread's
  // replies are read (a failed read is retried), it could miss a reply and
  // reopen the thread later with nothing new in it.
  const activityReady = useThreadActivityKnown(session, channel, root);
  if (!title || !marks || readOnly) return null;
  // The same rule the page groups by: a title change counts as activity, and
  // replies in the newest second count only when that second is a reply's.
  const activeAt = Math.max(title.updatedAt, frontier?.at ?? 0);
  const thread = { root, channel, activeAt };
  const pinned = !!marks.pins[root];
  const done =
    !unread && isDone(marks.done[root], activeAt, frontier?.at === activeAt ? frontier.ids : []);
  return (
    <div
      data-jhedlund-threads=""
      role="group"
      aria-label={`Thread marks for ${title.title}`}
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "flex-end",
        gap: "var(--space-1)",
        padding: "0 var(--space-3) var(--space-1)",
      }}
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
          done
            ? "Done — click to reopen"
            : activityReady
              ? "Mark this thread done"
              : "Loading the thread's replies…"
        }
        disabled={!done && !activityReady}
        icon={done ? <CheckCircleFilledIcon /> : <CheckCircleIcon />}
        onClick={() => mark(markChange("done", thread, !done, frontier))}
      />
      <MarkButton
        on={pinned}
        label={pinned ? "Pinned" : "Pin"}
        hint={pinned ? "Pinned — click to unpin" : "Pin this thread"}
        icon={pinned ? <PinFilledIcon /> : <PinIcon />}
        onClick={() => mark(markChange("pins", thread, !pinned))}
      />
    </div>
  );
}

function MarkButton({
  on,
  label,
  hint,
  icon,
  disabled,
  onClick,
}: {
  on: boolean;
  label: string;
  hint: string;
  icon: React.ReactNode;
  disabled?: boolean;
  onClick(): void;
}) {
  return (
    <button
      type="button"
      className="text-caption"
      aria-pressed={on}
      title={hint}
      disabled={disabled}
      onClick={onClick}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "var(--space-1)",
        height: "1.5rem",
        padding: "0 var(--space-2)",
        border: "none",
        borderRadius: "var(--radius-control, 6px)",
        background: on ? "var(--surface-selected, rgba(127,127,127,.15))" : "transparent",
        color: on ? "var(--text-default, CanvasText)" : "var(--text-subtle)",
        cursor: disabled ? "default" : "pointer",
        opacity: disabled ? 0.5 : undefined,
      }}
    >
      {icon}
      {label}
    </button>
  );
}
