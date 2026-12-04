// A sidebar card that pins Threads straight into the Messages sidebar. The
// host now groups every primary plugin page inside its Plugins card; this
// card gives Threads its own row there instead, one click from the page.
import type { OpenTarget, RelayData, RelaySession, SidebarCardBodyProps } from "./host.ts";
import { React } from "./react.ts";
import { ThreadIcon, useRelay, useThreadSignals, useTitles } from "./ui.tsx";

const PLUGIN_ID = "jhedlund.threads";
const THREADS_TARGET: OpenTarget = Object.freeze({
  version: 1,
  kind: "plugin",
  pluginId: PLUGIN_ID,
  pageId: "threads",
});

/** The pinned row, with the same working/unread mark the page badge shows,
 * reduced to a string the host's sidebar row can place at its end. */
export function ThreadsSidebarCard({ relay }: { relay: RelayData }) {
  return function ThreadsSidebarBody({ Row }: SidebarCardBodyProps) {
    const [mark, setMark] = React.useState<string | undefined>(undefined);
    const connection = useRelay(relay);
    return (
      <>
        {connection.status === "ready" && (
          <ThreadsMark session={connection.session} onMark={setMark} />
        )}
        <Row
          label="Threads"
          icon={<ThreadIcon />}
          trailing={mark}
          destination={THREADS_TARGET}
        />
      </>
    );
  };
}

/** Watches named-thread signals and reports a trailing mark the sidebar row
 * reads out: "<n> working", else "Unread" while a named thread is unread, else
 * nothing. Renders nothing. */
function ThreadsMark({
  session,
  onMark,
}: {
  session: RelaySession;
  onMark: (mark: string | undefined) => void;
}) {
  const { titles } = useTitles(session);
  const channels = React.useMemo(
    () => [...new Set([...(titles?.values() ?? [])].map((t) => t.channel))],
    [titles],
  );
  const { unread, working } = useThreadSignals(session, channels);
  const mark = React.useMemo(() => {
    if (!titles) return undefined;
    const busy = [...working.keys()].filter((key) => titles.has(key)).length;
    const unreadThreads = [...unread.keys()].filter((key) => titles.has(key)).length;
    // A busy row still has to show unread: an agent working in one thread is no
    // reason to hide a reply waiting in another.
    if (busy) return unreadThreads ? `${busy} working · unread` : `${busy} working`;
    return unreadThreads ? "Unread" : undefined;
  }, [titles, working, unread]);
  React.useEffect(() => onMark(mark), [mark, onMark]);
  React.useEffect(() => () => onMark(undefined), [onMark]);
  return null;
}
