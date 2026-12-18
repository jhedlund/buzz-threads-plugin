// Threads: named threads for Buzz, as an installed plugin.
import {
  BACKGROUND_TOOL_DESCRIPTION,
  BACKGROUND_TOOL_NAME,
  BACKGROUND_TOOL_SCHEMA,
  INSTRUCTIONS,
  runBackgroundTool,
  runTitleTool,
  TOOL_DESCRIPTION,
  TOOL_NAME,
  TOOL_SCHEMA,
} from "./agent.ts";
import { backgroundStore, disposeBackgroundStores } from "./background.ts";
import { NameThread, renameThread, TitleChip } from "./channel.tsx";
import type { Context, RelaySession, SidebarSections } from "./host.ts";
import { bindReact, React } from "./react.ts";
import { THREADS_ICON } from "./icon.ts";
import { ThreadsSidebarCard } from "./sidebar.tsx";
import { disposeMarksStates } from "./marksState.ts";
import { disposeDirectories, setLocalAgents } from "./people.ts";
import { disposeStores, titleStore } from "./stores.ts";
import { createTitleWake, deliverWake, relayRoot, relayTitleState, WAKE_TEXT } from "./titleWake.ts";
import { ThreadMarks } from "./threadMarks.tsx";
import { ThreadsBadge, ThreadsPage } from "./ThreadsPage.tsx";
import { SCOPED_CSS, TagIcon } from "./ui.tsx";

const PLUGIN_ID = "jhedlund.threads";

export const inject = ["react", "pages", "relay", "navigation", "shortcuts", "conversation", "agents"];

export function apply(ctx: Context) {
  bindReact(ctx.react);
  const { relay, navigation } = ctx;

  // Stores and the scoped stylesheet belong to this revision of the plugin.
  ctx.effect(() => disposeStores);
  ctx.effect(() => disposeMarksStates);
  ctx.effect(() => disposeDirectories);
  ctx.effect(() => disposeBackgroundStores);

  // Background marks lapse when their agent starts another turn in the
  // thread, so turn starts are watched from load, not only while the page is
  // open.
  ctx.effect(() => {
    let session: RelaySession | undefined;
    let stop: (() => void) | undefined;
    const follow = () => {
      const snapshot = relay.snapshot();
      if (snapshot.status !== "ready" || snapshot.session === session) return;
      stop?.();
      session = snapshot.session;
      stop = backgroundStore(session).subscribe(() => {});
    };
    const unsubscribe = relay.subscribe(follow);
    follow();
    return () => {
      unsubscribe();
      stop?.();
    };
  });

  // Agents this app runs count as agents on the Threads page even without
  // an agent profile.
  const listAgents = ctx.agents.snapshot?.bind(ctx.agents);
  if (listAgents) {
    setLocalAgents(() => listAgents().agents.map((agent) => agent.pubkey));
    ctx.effect(() => () => setLocalAgents(() => []));
  }
  ctx.effect(() => {
    const style = document.createElement("style");
    style.dataset.plugin = PLUGIN_ID;
    style.textContent = SCOPED_CSS;
    document.head.append(style);
    return () => style.remove();
  });

  // Hosts that take renames from a thread's tab (saying who sees the name)
  // report it; elsewhere "Name thread…" in a message's menu stays.
  const support = ctx.conversation.registerThreadLabel?.({
    id: "thread-title",
    title: "Thread name",
    label: (session, channelId, rootId) => titleStore(session).get(channelId, rootId)?.title,
    subscribe: (session, listener) => titleStore(session).subscribe(listener),
    rename: {
      label: "Rename thread",
      note: "Everyone in this channel sees this name.",
      save: (session, channelId, rootId, name) => renameThread(session, channelId, rootId, name),
    },
  });
  const tabRenames = !!support && (support as { renames?: unknown }).renames === true;

  ctx.pages.register({
    id: "threads",
    title: "Threads",
    primary: true,
    icon: THREADS_ICON,
    badge: () => <ThreadsBadge relay={relay} />,
    component: () => (
      <ThreadsPage
        relay={relay}
        navigation={navigation}
        renameHint={
          tabRenames
            ? "right-click a thread's tab and choose Rename thread"
            : "use Name thread… in a message's menu"
        }
      />
    ),
  });

  // Pin Threads straight into the Messages sidebar. Newer hosts tuck every
  // primary plugin page inside a single Plugins card; this gives Threads its
  // own sidebar row instead. Older hosts without the service keep the page in
  // their own navigation.
  ctx.reflect.get<SidebarSections>("sidebarSections")?.registerCard?.({
    id: "threads",
    title: "Threads",
    header: false,
    component: ThreadsSidebarCard({ relay }),
  });

  // Activity owns Mod+Shift+T (its threads filter).
  ctx.shortcuts.register({
    id: "open-threads",
    title: "Open Threads",
    binding: { key: "h", mod: true, shift: true },
    order: 10,
    allowInEditable: true,
    run: () => {
      void navigation.open({ version: 1, kind: "plugin", pluginId: PLUGIN_ID, pageId: "threads" });
    },
  });

  ctx.conversation.registerAccessory({
    id: "thread-title",
    title: "Thread name",
    placement: "message",
    component: TitleChip,
  });

  // Pin or finish a named thread from inside it.
  ctx.conversation.registerAccessory({
    id: "thread-marks",
    title: "Thread pin and done",
    placement: "composer",
    component: ThreadMarks,
  });

  // Thread tabs show the shared title on hosts that let plugins name them.
  if (!tabRenames)
    ctx.conversation.registerMessageAction({
      id: "name-thread",
      title: "Name thread…",
      icon: TagIcon,
      matches: (message) => !!message.channelId,
      component: NameThread,
    });

  ctx.agents.addTool({
    name: TOOL_NAME,
    description: TOOL_DESCRIPTION,
    inputSchema: TOOL_SCHEMA,
    call: runTitleTool,
  });
  ctx.agents.addTool({
    name: BACKGROUND_TOOL_NAME,
    description: BACKGROUND_TOOL_DESCRIPTION,
    inputSchema: BACKGROUND_TOOL_SCHEMA,
    call: runBackgroundTool,
  });
  ctx.agents.addInstructions({ id: "name-threads", text: INSTRUCTIONS });

  // An agent that answers a new thread without naming it is woken there once
  // to name it. Hosts without plugin wakes keep the instructions alone.
  const { agents } = ctx;
  if (agents.wake && agents.snapshot) {
    const snapshot = agents.snapshot.bind(agents);
    const titleWake = createTitleWake({
      since: Math.floor(Date.now() / 1000) - 600,
      readRoot: relayRoot(relay),
      readTitle: relayTitleState(relay),
      agentKey: (pubkey) => snapshot().agents.find((agent) => agent.pubkey === pubkey)?.key,
      wake: (agent, channel, root) =>
        deliverWake(agents, titleStore(relay.snapshot().session), agent, {
          channel,
          root,
          text: WAKE_TEXT,
        }),
    });
    ctx.effect(() => {
      let session: RelaySession | undefined;
      let stop: (() => void) | undefined;
      const follow = () => {
        const next = relay.snapshot().session;
        if (next === session) return;
        stop?.();
        session = next;
        const activity = next.agentActivity;
        const observe = () => void titleWake.observe(activity.snapshot().local ?? []);
        stop = activity.subscribe(observe);
        observe();
      };
      const unsubscribe = relay.subscribe(follow);
      follow();
      return () => {
        unsubscribe();
        stop?.();
      };
    });
  }
}
