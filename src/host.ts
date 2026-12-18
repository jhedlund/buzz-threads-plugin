// The parts of the Buzz plugin API (v1) this plugin uses, declared here
// because upstream's type-only `@buzz/author` package is generated inside a
// buzz-app checkout and isn't published. Each shape follows
// buzz-app `src/plugins/author.ts` and the files it re-exports; keep them in
// step when the host changes. Runtime values all come from the injected ctx.
import type * as ReactTypes from "react";

export type NostrEvent = Readonly<{
  id: string;
  pubkey: string;
  kind: number;
  created_at: number;
  content: string;
  tags: readonly (readonly string[])[];
  sig?: string;
}>;
export type EventTemplate = Readonly<{
  kind: number;
  created_at: number;
  content: string;
  tags: string[][];
}>;
export type ReadFilter = Readonly<Record<string, unknown>>;

/** features/agents/agent-config-artifacts.ts `SnapshotRead`: the relay's own
 * verified answer, never merged with live or local events. */
export type SnapshotRead = (
  filters: readonly ReadFilter[],
  options: { signal?: AbortSignal | undefined },
) => Promise<readonly NostrEvent[]>;

/** features/relay/transport.ts `RelayWriter` (kind-45010 config artifacts). */
export type RelayWriter = Readonly<{
  sign(template: EventTemplate, signal: AbortSignal): Promise<NostrEvent>;
  publish(event: NostrEvent, signal: AbortSignal): Promise<unknown>;
}>;

export type ChannelSummary = Readonly<{
  id: string;
  name?: string;
  labels?: readonly string[];
  visibility?: string;
  /** NIP-CL channel type: "stream", "forum", "system", … */
  channelType?: string;
  creator?: string;
  archived?: boolean;
}>;
export type ChannelList = Readonly<{
  status: "idle" | "loading" | "ready" | "error";
  channels: readonly ChannelSummary[];
  error?: string;
}>;

export type ThreadActivityItem = Readonly<{
  channelId: string;
  rootId: string;
  latestMessageId: string;
  /** Unix seconds of the thread's newest message. */
  createdAt: number;
  unreadCount: number;
}>;
export type ThreadActivitySnapshot = Readonly<{
  items: readonly ThreadActivityItem[] | null;
}>;

export type LocalWork = Readonly<{
  /** The agent's pubkey. */
  agent: string;
  channelId: string;
  /** The message the turn answers, or a wake's own request ID. */
  messageId?: string;
  threadRootId?: string;
  thread?: boolean;
  syntheticMessage?: boolean;
  state: string;
  startedAt?: number;
}>;
export type AgentActivitySnapshot = Readonly<{
  status: string;
  local?: readonly LocalWork[];
  turns: readonly Readonly<{
    agent: string;
    /** Stable per turn; absent on older hosts. */
    turnId?: string;
    channelId?: string;
    threadRootId?: string;
    state: string;
  }>[];
  typing: readonly Readonly<{
    agent: string;
    channelId: string;
    threadRootId?: string;
    startedAt?: number;
  }>[];
}>;

export type RelaySession = Readonly<{
  viewer?: string;
  snapshotRead?: SnapshotRead;
  configArtifactWriter?: RelayWriter;
  read(
    filters: readonly ReadFilter[],
    options?: { signal?: AbortSignal },
  ): Promise<readonly NostrEvent[]>;
  subscribeLive(
    listener: (frame: { events: readonly NostrEvent[] }) => void,
    options?: { replay?: boolean },
  ): () => void;
  artifacts: Readonly<{
    follow(
      channels: readonly string[],
      listener: (events: readonly NostrEvent[]) => void,
    ): () => void;
  }>;
  channels: Readonly<{
    list(): ChannelList;
    ensureList(): void;
    subscribeList(listener: () => void): () => void;
    findLabeled?(
      query: { creator: string; label: string },
      options?: { consistency?: "strong"; signal?: AbortSignal },
    ): Promise<readonly ChannelSummary[]>;
  }>;
  channelCreation: Readonly<{
    create(input: {
      name: string;
      visibility: "open" | "private";
      labels?: readonly string[];
      system?: true;
    }): Promise<string>;
  }>;
  unread: Readonly<{
    activity(channelId: string): ThreadActivitySnapshot;
    subscribeActivity(channelId: string, listener: () => void): () => void;
    prepareThreadRead(channelId: string, rootId: string): () => Promise<unknown>;
  }>;
  agentActivity: Readonly<{
    snapshot(): AgentActivitySnapshot;
    subscribe(listener: () => void): () => void;
  }>;
}>;

export type RelaySnapshot = Readonly<{
  status: "disconnected" | "connecting" | "ready" | "error";
  generation: number;
  scope?: string;
  session: RelaySession;
  viewer?: string;
}>;
export type RelayData = Readonly<{
  snapshot(): RelaySnapshot;
  subscribe(listener: () => void): () => void;
}>;

export type ChannelMessage = Readonly<{
  id: string;
  channelId: string;
  threadRootId?: string;
}>;

export type OpenTarget = Readonly<Record<string, unknown>>;
export type Navigation = Readonly<{
  open(target: OpenTarget): Promise<{ status: string }>;
}>;

/** Optional `sidebarSections` service (read via `ctx.reflect.get`). A plugin
 * registers its own sidebar card so its page is pinned straight into the
 * Messages sidebar instead of sitting inside the host's Plugins card. */
export type SidebarCardRowProps = Readonly<{
  label: string;
  icon?: ReactTypes.ReactNode;
  /** Short text at the row's end, such as a count or a status. */
  trailing?: string | undefined;
  /** Opened on click; the row shows selected while it is open. */
  destination: OpenTarget;
}>;
export type SidebarCardBodyProps = Readonly<{
  /** What the sidebar has open. */
  target: OpenTarget;
  open(destination: OpenTarget): void;
  /** False once this plugin is disabled or replaced. */
  active(): boolean;
  /** The host's own sidebar row, so a card's rows match every other card's. */
  Row: ReactTypes.ComponentType<SidebarCardRowProps>;
}>;
export type SidebarCardContribution = Readonly<{
  id: string;
  title: string;
  icon?: ReactTypes.ReactNode;
  /** False draws no title row, so the body is the whole card. Absent on
   * older hosts, which draw one. */
  header?: false;
  component: ReactTypes.ComponentType<SidebarCardBodyProps>;
}>;
export type SidebarSections = Readonly<{
  /** Absent on older hosts. */
  registerCard?(card: SidebarCardContribution): void;
}>;

/** buzz-mcp/client.ts `BuzzClient`, the part an added tool uses. */
export type BuzzClient = Readonly<{
  pubkey: string;
  signal?: AbortSignal;
  query(filters: readonly ReadFilter[]): Promise<readonly NostrEvent[]>;
  publish(template: EventTemplate): Promise<NostrEvent>;
}>;
export type ToolContext = Readonly<{ channel?: string; root?: string }>;

export type Context = Readonly<{
  react: typeof ReactTypes;
  relay: RelayData;
  navigation: Navigation;
  effect(start: () => (() => void) | void): void;
  /** Optional services not listed in `inject`; `undefined` on hosts without
   * them. See `SidebarSections` for the one this plugin reads. */
  reflect: Readonly<{ get<T = unknown>(name: string): T | undefined }>;
  pages: Readonly<{
    register(page: {
      id: string;
      title: string;
      primary?: boolean;
      /** Keep the Messages sidebar open while this page is selected. */
      conversationNavigation?: boolean;
      icon?: string;
      badge?: ReactTypes.ComponentType;
      component: ReactTypes.ComponentType;
    }): void;
  }>;
  shortcuts: Readonly<{
    register(shortcut: {
      id: string;
      title: string;
      binding: { key: string; mod?: boolean; shift?: boolean };
      order?: number;
      allowInEditable?: boolean;
      run(): void;
    }): void;
  }>;
  conversation: Readonly<{
    registerAccessory(accessory: {
      id: string;
      title: string;
      /** "composer" sits above a composer, the thread's when threadRootId is set. */
      placement: "message" | "composer";
      component: ReactTypes.ComponentType<{
        session: RelaySession;
        channelId: string;
        threadRootId?: string | undefined;
        message?: ChannelMessage;
        openThread?: () => boolean;
      }>;
    }): void;
    /** Newer hosts only (buzz-app feat/plugin-thread-tab-labels). */
    registerThreadLabel?(labeler: {
      id: string;
      title: string;
      label(session: RelaySession, channelId: string, rootId: string): string | undefined;
      subscribe(session: RelaySession, listener: () => void): () => void;
      rename?: {
        label: string;
        note: string;
        save(session: RelaySession, channelId: string, rootId: string, name: string): Promise<void>;
      };
    }): { renames?: true } | void;
    registerMessageAction(action: {
      id: string;
      title: string;
      icon?: ReactTypes.ComponentType;
      matches(message: ChannelMessage, session: RelaySession): boolean;
      component: ReactTypes.ComponentType<{
        message: ChannelMessage;
        session: RelaySession;
        close(): void;
      }>;
    }): void;
  }>;
  agents: Readonly<{
    addTool(tool: {
      name: string;
      description: string;
      inputSchema: Record<string, unknown>;
      call(
        client: BuzzClient,
        context: ToolContext,
        args: Record<string, unknown>,
      ): Promise<string>;
    }): void;
    addInstructions(instructions: { id: string; text: string }): void;
    /** features/agents/service.ts `AgentsSnapshot`: the selected
     * community's agents, while it is connected. */
    snapshot?(): Readonly<{
      agents: readonly Readonly<{ key: string; pubkey: string }>[];
    }>;
    /** Wakes an agent this copy of the app runs in one of its conversations,
     * with `text` from this plugin. The guarded form rechecks `current`
     * before delivery and drops the wake when it says no. */
    readonly supportsGuardedWake?: true;
    wake?(
      agent: string,
      wake: Readonly<{ channel: string; root?: string; text: string }>,
      options?: Readonly<{ signal?: AbortSignal; current: () => boolean }>,
    ): void | Promise<Readonly<{ status: string; reason?: string }>>;
  }>;
}>;
