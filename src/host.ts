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
    /** Requests this turn answers; how the host files a turn under a thread
     * when the turn itself carries no root. */
    requests?: readonly Readonly<{ messageId: string; threadRootId: string }>[];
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
    /** Demand for relay agent telemetry; without a holder, remote agents'
     * turns never arrive. Returns the release. */
    activate?(): () => void;
  }>;
  /** Public typing pulses, people and agents alike. */
  typing?: Readonly<{
    snapshot(): readonly Readonly<{ channelId: string; threadRootId?: string; pubkey: string }>[];
    subscribe(listener: () => void): () => void;
  }>;
  /** The agents this account can see, as the host's thread indicator knows
   * them. */
  agentChoices?: Readonly<{
    snapshot(): Readonly<{ identities: readonly Readonly<{ pubkey: string }>[] }>;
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
  pages: Readonly<{
    register(page: {
      id: string;
      title: string;
      primary?: boolean;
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
