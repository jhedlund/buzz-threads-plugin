// Which reply authors are agents, so the page can tell a thread whose newest
// reply is an agent's (and no person has answered since) from one a person
// has. Decided as buzz-app's profile projection decides it
// (src/features/relay/profiles.ts): a kind-0 profile carrying a NIP-OA owner
// attestation `auth` tag, or `is_agent` / `isAgent` in its content. Agents
// this copy of the app runs count too, profile or not.
import type { NostrEvent, RelaySession } from "./host.ts";
import { retryDelay } from "./stores.ts";

const HEX64 = /^[0-9a-f]{64}$/;
const HEX128 = /^[0-9a-f]{128}$/;
/** Authors per profile read. */
const BATCH = 100;
const DEBOUNCE_MS = 50;

export function profileIsAgent(event: NostrEvent) {
  if (
    event.tags.some(
      (tag) =>
        tag.length === 4 &&
        tag[0] === "auth" &&
        HEX64.test(tag[1] ?? "") &&
        HEX128.test(tag[3] ?? ""),
    )
  )
    return true;
  try {
    const body = JSON.parse(event.content) as { is_agent?: unknown; isAgent?: unknown };
    return body?.is_agent === true || body?.isAgent === true;
  } catch {
    return false;
  }
}

/** Each author's newest profile decides; authors with none are people. */
export function agentsAmong(pubkeys: readonly string[], profiles: readonly NostrEvent[]) {
  const newest = new Map<string, NostrEvent>();
  for (const event of profiles)
    if (event.kind === 0 && (newest.get(event.pubkey)?.created_at ?? -1) < event.created_at)
      newest.set(event.pubkey, event);
  return new Map(
    pubkeys.map((pubkey) => {
      const profile = newest.get(pubkey);
      return [pubkey, !!profile && profileIsAgent(profile)] as const;
    }),
  );
}

export type AgentDirectory = Readonly<{
  /** True or false once known; undefined while the author's profile is unread. */
  isAgent(pubkey: string): boolean | undefined;
  /** Reads the profiles of any of these authors not known yet. */
  want(pubkeys: Iterable<string>): void;
  /** Changes whenever an answer does, for useSyncExternalStore. */
  version(): number;
  subscribe(listener: () => void): () => void;
}>;

let localAgents: () => readonly string[] = () => [];
/** Agents this copy of the app runs: agents whatever their profile says. */
export function setLocalAgents(source: () => readonly string[]) {
  localAgents = source;
}

let directories = new WeakMap<RelaySession, AgentDirectory>();
const disposers = new Set<() => void>();
export function disposeDirectories() {
  for (const dispose of [...disposers]) dispose();
  disposers.clear();
  directories = new WeakMap();
}

export function agentDirectory(session: RelaySession): AgentDirectory {
  let directory = directories.get(session);
  if (!directory) {
    const created = createDirectory(session);
    disposers.add(created.dispose);
    directories.set(session, (directory = created));
  }
  return directory;
}

export function createDirectory(
  session: Pick<RelaySession, "read">,
  random: () => number = Math.random,
): AgentDirectory & { dispose(): void } {
  const known = new Map<string, boolean>();
  /** Asked for and not answered: in flight, or failed and waiting on a retry. */
  const pending = new Map<string, "reading" | "failed">();
  const queue = new Set<string>();
  const listeners = new Set<() => void>();
  const controller = new AbortController();
  let version = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  // Failed authors are read again with backoff while anyone is listening; a
  // retry that finds no one leaves them for the next want().
  const scheduleRetry = () => {
    if (retry !== undefined) return;
    failures++;
    retry = setTimeout(() => {
      retry = undefined;
      if (!listeners.size) return;
      for (const [pubkey, state] of pending)
        if (state === "failed") {
          pending.delete(pubkey);
          queue.add(pubkey);
        }
      if (queue.size && timer === undefined) flush();
    }, retryDelay(failures, random));
  };
  const changed = () => {
    version++;
    for (const listener of [...listeners]) listener();
  };
  const flush = () => {
    timer = undefined;
    const all = [...queue];
    queue.clear();
    for (let at = 0; at < all.length; at += BATCH) {
      const batch = all.slice(at, at + BATCH);
      for (const pubkey of batch) pending.set(pubkey, "reading");
      session
        .read([{ kinds: [0], authors: batch, limit: batch.length * 2 }], {
          signal: controller.signal,
        })
        .then(
          (profiles) => {
            if (controller.signal.aborted) return;
            failures = 0;
            for (const [pubkey, agent] of agentsAmong(batch, profiles)) {
              known.set(pubkey, agent);
              pending.delete(pubkey);
            }
            changed();
          },
          (error) => {
            if (controller.signal.aborted) return;
            for (const pubkey of batch) pending.set(pubkey, "failed");
            console.warn("Profile read failed", error);
            scheduleRetry();
          },
        );
    }
  };
  const local = () => new Set(localAgents());
  const directory = {
    isAgent(pubkey: string) {
      if (local().has(pubkey)) return true;
      return known.get(pubkey);
    },
    want(pubkeys: Iterable<string>) {
      const agents = local();
      for (const pubkey of pubkeys) {
        if (known.has(pubkey) || agents.has(pubkey) || queue.has(pubkey)) continue;
        const state = pending.get(pubkey);
        if (state === "reading" || (state === "failed" && retry !== undefined)) continue;
        pending.delete(pubkey);
        queue.add(pubkey);
      }
      if (queue.size && timer === undefined) timer = setTimeout(flush, DEBOUNCE_MS);
    },
    version: () => version,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose() {
      clearTimeout(timer);
      clearTimeout(retry);
      controller.abort();
      listeners.clear();
    },
  };
  return directory;
}

/** A thread is awaiting review when its newest reply second holds only agents'
 * replies: no person has posted since an agent did. Unknown authors (profile
 * not read yet) decide nothing, so the marker never flashes on and off. */
export function awaitingReview(
  authors: readonly string[] | undefined,
  viewer: string,
  isAgent: (pubkey: string) => boolean | undefined,
) {
  if (!authors?.length) return false;
  return authors.every((pubkey) => pubkey !== viewer && isAgent(pubkey) === true);
}
