// Threads: named threads for Buzz, as an installed plugin.
import { INSTRUCTIONS, runTitleTool, TOOL_DESCRIPTION, TOOL_NAME, TOOL_SCHEMA } from "./agent.ts";
import { NameThread, TitleChip } from "./channel.tsx";
import type { Context } from "./host.ts";
import { bindReact, React } from "./react.ts";
import { disposeStores, titleStore } from "./stores.ts";
import { ThreadsBadge, ThreadsPage } from "./ThreadsPage.tsx";
import { SCOPED_CSS, TagIcon } from "./ui.tsx";

const PLUGIN_ID = "jhedlund.threads";

export const inject = ["react", "pages", "relay", "navigation", "shortcuts", "conversation", "agents"];

export function apply(ctx: Context) {
  bindReact(ctx.react);
  const { relay, navigation } = ctx;

  // Stores and the scoped stylesheet belong to this revision of the plugin.
  ctx.effect(() => disposeStores);
  ctx.effect(() => {
    const style = document.createElement("style");
    style.dataset.plugin = PLUGIN_ID;
    style.textContent = SCOPED_CSS;
    document.head.append(style);
    return () => style.remove();
  });

  ctx.pages.register({
    id: "threads",
    title: "Threads",
    primary: true,
    badge: () => <ThreadsBadge relay={relay} />,
    component: () => <ThreadsPage relay={relay} navigation={navigation} />,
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

  // Thread tabs show the shared title on hosts that let plugins name them.
  ctx.conversation.registerThreadLabel?.({
    id: "thread-title",
    title: "Thread name",
    label: (session, channelId, rootId) => titleStore(session).get(channelId, rootId)?.title,
    subscribe: (session, listener) => titleStore(session).subscribe(listener),
  });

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
  ctx.agents.addInstructions({ id: "name-threads", text: INSTRUCTIONS });
}
