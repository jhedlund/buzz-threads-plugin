// Shared thread titles: NIP-AR artifacts (kind 45010) in the thread's channel,
// on the `buzz.thread-title` convention, so any client that follows it
// shares the same names:
// - `type` = TITLE_TYPE; `d` = UUIDv5(TITLE_NAMESPACE, "<type>:<lowercase
//   root hex>"), so a thread has at most one title.
// - tags `h` = channel, `root` = thread root, `title`; `content` = the title.
// - Clearing is a soft `delete`; setting a cleared title is a `restore`.
// The relay orders revisions by `prev` and refuses a stale one with
// `conflict:`, which is what makes a rename a compare-and-set.
import type {
  EventTemplate,
  NostrEvent,
  RelayWriter,
  SnapshotRead,
} from "./host.ts";

export const ARTIFACT_KIND = 45010;
export const TITLE_TYPE = "buzz.thread-title";
export const TITLE_NAMESPACE = "2039f9bf-c754-483e-a7cf-56f1ec0e4abe";
export const MAX_TITLE_BYTES = 512;
/** Channels or roots named by one read; the relay caps artifact predicates at 256. */
const BATCH = 100;
/** The session reader's page cap. */
const PAGE = 500;
/** The relay refuses an artifact read's `offset` above this. */
const MAX_OFFSET = 10_000;
/** Stream and forum reply kinds; edits and diffs are not new activity. */
export const REPLY_KINDS = [9, 40002, 45003];

const encoder = new TextEncoder();
const bytes = (text: string) => encoder.encode(text).length;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** RFC 4122 UUIDv5 of `name` in `namespace`. */
export async function uuidv5(namespace: string, name: string) {
  if (!UUID.test(namespace)) throw new Error("Invalid UUID namespace");
  const ns = Uint8Array.from(
    namespace.replace(/-/g, "").match(/../g) ?? [],
    (h) => parseInt(h, 16),
  );
  const input = new Uint8Array([...ns, ...encoder.encode(name)]);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-1", input));
  hash[6] = ((hash[6] ?? 0) & 0x0f) | 0x50;
  hash[8] = ((hash[8] ?? 0) & 0x3f) | 0x80;
  const hex = [...hash.slice(0, 16)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export const threadTitleId = (root: string) =>
  uuidv5(TITLE_NAMESPACE, `${TITLE_TYPE}:${root.toLowerCase()}`);

export const tag = (event: NostrEvent, name: string) =>
  event.tags.find((t) => t[0] === name)?.[1];

// A title is one line of plain text shown inside other people's rows: no
// control or line-separator characters, and no bidi formatting characters,
// which could reorder the row's text around it.
const BREAKS = /[\p{Cc}\u2028\u2029]/gu;
const BIDI = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu;

/** One line: breaks and controls become spaces, bidi formatting goes, runs
 * of whitespace collapse, and the ends are trimmed. */
export function cleanTitle(title: string) {
  return title
    .replace(BIDI, "")
    .replace(BREAKS, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Cleaned title, or undefined when blank (clearing is its own operation). */
export function normalizeTitle(title: string) {
  const cleaned = cleanTitle(title);
  if (!cleaned) return undefined;
  if (bytes(cleaned) > MAX_TITLE_BYTES)
    throw new Error(`Titles can be at most ${MAX_TITLE_BYTES} bytes.`);
  return cleaned;
}

/** A title as another client published it, made safe to show: cleaned, and
 * cut to the byte limit at a code point boundary. */
export function displayTitle(title: string) {
  const cleaned = cleanTitle(title);
  if (bytes(cleaned) <= MAX_TITLE_BYTES) return cleaned || undefined;
  let out = "";
  let used = 0;
  for (const char of cleaned) {
    used += bytes(char);
    if (used > MAX_TITLE_BYTES) break;
    out += char;
  }
  return out.trimEnd() || undefined;
}

export type ThreadTitle = Readonly<{
  title: string;
  channel: string;
  root: string;
  /** Current revision id: the next write's `prev`. */
  revision: string;
  updatedAt: number;
}>;

/** A live title, or undefined for other types, deletions or malformed events.
 * Other writers aren't bound by normalizeTitle, so the title is made safe to
 * show here, for every consumer. */
export function parseTitle(event: NostrEvent): ThreadTitle | undefined {
  const raw = tag(event, "title");
  const channel = tag(event, "h");
  const root = tag(event, "root");
  const title = raw && displayTitle(raw);
  if (
    event.kind !== ARTIFACT_KIND ||
    tag(event, "type") !== TITLE_TYPE ||
    tag(event, "op") === "delete" ||
    !title ||
    !channel ||
    !root
  )
    return undefined;
  return {
    title,
    channel,
    root: root.toLowerCase(),
    revision: event.id,
    updatedAt: event.created_at,
  };
}

/** A title row with its newest activity: last reply or title revision. */
export type Row = ThreadTitle & Readonly<{ activeAt: number }>;
/** Activity is per channel and root, so a reply counts only in its channel. */
export const activityKey = (channel: string, root: string) =>
  `${channel} ${root.toLowerCase()}`;

/** The shareable Buzz link that opens a thread, in the host's canonical thread
 * form (`buzz://message?channel=&id=&thread=`); the root is both the message
 * and the thread, so it opens the thread, not just the first message. */
export const threadLink = (channel: string, root: string) =>
  `buzz://message?channel=${channel}&id=${root.toLowerCase()}&thread=${root.toLowerCase()}`;

/** Channels a live title revision may have changed. Only a fresh current
 * read says what changed; NIP-AR orders revisions by `prev`, not by time. */
export async function staleChannels(
  events: readonly NostrEvent[],
  channels: ReadonlySet<string>,
) {
  const stale = new Set<string>();
  for (const event of events) {
    const root = tag(event, "root");
    const channel = tag(event, "h");
    if (
      event.kind === ARTIFACT_KIND &&
      tag(event, "type") === TITLE_TYPE &&
      root &&
      channel &&
      channels.has(channel) &&
      tag(event, "d") === (await threadTitleId(root))
    )
      stale.add(channel);
  }
  return stale;
}

/** Records reply times in place: a titled root (`titled`, keyed by
 * activityKey) keeps its newest reply second in `latest` and, when given,
 * the ids of the replies in that second in `ids` (the activity
 * frontier, which done marks compare) and, when given, those replies'
 * authors in `authors`. Order-independent. Returns whether a titled row's
 * frontier changed. */
export function noteReplies(
  events: readonly NostrEvent[],
  channels: ReadonlySet<string>,
  titled: ReadonlySet<string>,
  latest: Map<string, number>,
  ids?: Map<string, ReadonlySet<string>>,
  authors?: Map<string, ReadonlySet<string>>,
) {
  let advanced = false;
  for (const event of events) {
    const channel = tag(event, "h");
    if (!REPLY_KINDS.includes(event.kind) || !channel || !channels.has(channel))
      continue;
    for (const [name, value] of event.tags) {
      if (name !== "e" || !value) continue;
      const key = activityKey(channel, value);
      const at = event.created_at;
      const was = latest.get(key) ?? 0;
      if (!titled.has(key) || at < was) continue;
      if (at > was) {
        latest.set(key, at);
        ids?.set(key, new Set([event.id]));
        authors?.set(key, new Set([event.pubkey]));
        advanced = true;
      } else if (ids && !ids.get(key)?.has(event.id)) {
        ids.set(key, new Set([...(ids.get(key) ?? []), event.id]));
        authors?.set(key, new Set([...(authors.get(key) ?? []), event.pubkey]));
        advanced = true;
      } else if (authors && !authors.get(key)?.has(event.pubkey)) {
        authors.set(key, new Set([...(authors.get(key) ?? []), event.pubkey]));
        advanced = true;
      }
    }
  }
  return advanced;
}

export type Head = Readonly<{
  id: string;
  deleted: boolean;
  title?: string | undefined;
}>;
export type Plan =
  | Readonly<{ op: "create" }>
  | Readonly<{ op: "update" | "restore" | "delete"; prev: string }>
  | Readonly<{ op: "unchanged" }>;

/** What a write must do given the head; `desired` undefined clears. */
export function planTitle(head: Head | undefined, desired?: string): Plan {
  if (!head) return desired ? { op: "create" } : { op: "unchanged" };
  if (desired === undefined)
    return head.deleted ? { op: "unchanged" } : { op: "delete", prev: head.id };
  if (head.deleted) return { op: "restore", prev: head.id };
  return head.title === desired
    ? { op: "unchanged" }
    : { op: "update", prev: head.id };
}

/** The unsigned revision for `plan`. */
export async function titleRevision(
  channel: string,
  root: string,
  plan: Exclude<Plan, { op: "unchanged" }>,
  title?: string,
  now = Date.now(),
): Promise<EventTemplate> {
  const lower = root.toLowerCase();
  if (plan.op !== "delete" && !title)
    throw new Error("A title is required for this operation");
  const text = plan.op === "delete" ? "" : (title ?? "");
  return {
    kind: ARTIFACT_KIND,
    created_at: Math.floor(now / 1000),
    content: text,
    tags: [
      ["ar", "1"],
      ["d", await threadTitleId(lower)],
      ["h", channel],
      ["type", TITLE_TYPE],
      ["op", plan.op],
      ["root", lower],
      ...("prev" in plan ? [["prev", plan.prev]] : []),
      ...(text ? [["title", text]] : []),
    ],
  };
}

/** Live titles in `channels`. A title counts only when its `d` is derived
 * from its root and its channel is one asked for. Reads page by `offset`
 * until a page comes back short; `partial` means the relay's offset cap
 * stopped it first, or the batch kept changing under the read. */
export async function readTitles(
  read: SnapshotRead,
  channels: readonly string[],
  signal: AbortSignal,
) {
  const titles: ThreadTitle[] = [];
  let partial = false;
  for (let at = 0; at < channels.length; at += BATCH) {
    const batch = channels.slice(at, at + BATCH);
    const found = await readTitleBatch(read, batch, signal);
    titles.push(...found.titles);
    partial ||= found.partial;
  }
  return { titles, partial };
}

/** Restarts of one batch's paging before it settles for partial. */
const MAX_RESTARTS = 3;

/** One batch, paged. Pages overlap by a row: the relay lists heads newest
 * first, so a head written mid-read pushes rows down (the overlap repeats,
 * which keying by revision absorbs), while a head deleted or moved to the
 * top from an earlier page pulls rows up past the boundary. That shows as
 * the previous page's last row missing from the next page, and restarts
 * the batch, since the skipped row can be in any channel of it. */
async function readTitleBatch(
  read: SnapshotRead,
  batch: readonly string[],
  signal: AbortSignal,
) {
  let titles = new Map<string, ThreadTitle>();
  for (let restart = 0; restart <= MAX_RESTARTS; restart++) {
    titles = new Map();
    let last: string | undefined;
    for (let offset = 0; ; offset += PAGE - 1) {
      const events = await read(
        [
          {
            kinds: [ARTIFACT_KIND],
            "#h": batch,
            "#type": [TITLE_TYPE],
            artifact: "current",
            limit: PAGE,
            ...(offset && { offset }),
          },
        ],
        { signal },
      );
      if (last !== undefined && !events.some((e) => e.id === last)) break;
      for (const event of events) {
        const title = parseTitle(event);
        if (
          title &&
          batch.includes(title.channel) &&
          tag(event, "d") === (await threadTitleId(title.root))
        )
          titles.set(title.revision, title);
      }
      if (events.length < PAGE || offset + PAGE - 1 > MAX_OFFSET)
        return { titles: [...titles.values()], partial: events.length >= PAGE };
      last = events.at(-1)?.id;
    }
  }
  return { titles: [...titles.values()], partial: true };
}

/** Activity reads in flight at once. */
const ACTIVITY_CONCURRENCY = 4;

/** Newest reply per channel and root (see activityKey), read by `#e` on the
 * roots in each channel, a few reads at a time. A root a full page left out
 * is read again with the others it left out. Activity only refines the
 * order: a failed read leaves those roots at their title time. */
export async function readActivity(
  read: (
    filters: readonly Record<string, unknown>[],
    options: { signal: AbortSignal },
  ) => Promise<readonly NostrEvent[]>,
  titles: readonly ThreadTitle[],
  signal: AbortSignal,
  /** Filled with each root's newest-second reply ids, when given. */
  ids?: Map<string, ReadonlySet<string>>,
  /** Filled with the activityKey of each root whose read failed, when given. */
  failed?: Set<string>,
  /** Filled with the authors of each root's newest-second replies, when given. */
  authors?: Map<string, ReadonlySet<string>>,
) {
  const latest = new Map<string, number>();
  const roots = new Map<string, string[]>();
  for (const { channel, root } of titles)
    roots.set(channel, [...(roots.get(channel) ?? []), root]);
  const batches: [string, string[]][] = [];
  for (const [channel, all] of roots)
    for (let at = 0; at < all.length; at += BATCH)
      batches.push([channel, all.slice(at, at + BATCH)]);
  const next = async (): Promise<void> => {
    const item = batches.shift();
    if (!item) return;
    const [channel, batch] = item;
    try {
      const replies = await read(
        [{ kinds: REPLY_KINDS, "#e": batch, "#h": [channel], limit: PAGE }],
        { signal },
      );
      noteReplies(
        replies,
        new Set([channel]),
        new Set(batch.map((root) => activityKey(channel, root))),
        latest,
        ids,
        authors,
      );
      // The limit is shared by the batch: a full page may have cut off every
      // reply of a quieter root. Those are read again on their own; each full
      // page names at least one root, so the batch shrinks. With ids, a root
      // whose newest second is the page's last may be missing some of that
      // second's replies, so it is read again too.
      if (replies.length >= PAGE) {
        const last = Math.min(...replies.map((r) => r.created_at));
        const unseen = batch.filter((root) => {
          const at = latest.get(activityKey(channel, root));
          return at === undefined || (!!ids && at === last);
        });
        if (unseen.length && unseen.length < batch.length)
          batches.push([channel, unseen]);
      }
    } catch (error) {
      signal.throwIfAborted();
      for (const root of batch) failed?.add(activityKey(channel, root));
      console.warn("Thread activity read failed", error);
    }
    return next();
  };
  await Promise.all(Array.from({ length: ACTIVITY_CONCURRENCY }, next));
  return latest;
}

/** Each root's author, by activityKey, for roots with no replies: read by id
 * in each channel, a batch at a time. A failed batch's roots go into `failed`
 * and are left out. */
export async function readRootAuthors(
  read: (
    filters: readonly Record<string, unknown>[],
    options: { signal: AbortSignal },
  ) => Promise<readonly NostrEvent[]>,
  roots: readonly Readonly<{ channel: string; root: string }>[],
  signal: AbortSignal,
  failed: Set<string>,
) {
  const found = new Map<string, string>();
  const byChannel = new Map<string, string[]>();
  for (const { channel, root } of roots)
    byChannel.set(channel, [...(byChannel.get(channel) ?? []), root]);
  for (const [channel, all] of byChannel)
    for (let at = 0; at < all.length; at += BATCH) {
      const batch = all.slice(at, at + BATCH);
      try {
        const events = await read(
          [{ ids: batch, "#h": [channel], limit: batch.length }],
          { signal },
        );
        for (const event of events)
          if (batch.includes(event.id) && tag(event, "h") === channel)
            found.set(activityKey(channel, event.id), event.pubkey);
      } catch (error) {
        signal.throwIfAborted();
        for (const root of batch) failed.add(activityKey(channel, root));
        console.warn("Thread root read failed", error);
      }
    }
  return found;
}

export class TitleConflict extends Error {
  constructor() {
    super(
      "Someone else changed this thread's title. Refresh to see the current one.",
    );
  }
}

/** The relay's machine-readable refusal for a stale `prev` or a second
 * `create`: both mean the head moved. */
export const isConflict = (message: string) =>
  /^conflict:|artifact head changed|artifact identity is taken/.test(message);

const reason = (error: unknown) =>
  (error as { reason?: unknown })?.reason?.toString() ??
  (error instanceof Error ? error.message : String(error));

/** The head by `d` in `channel`, including a deletion. Anything but exactly
 * one revision of `d` decides nothing. */
export async function readHead(
  read: SnapshotRead,
  channel: string,
  d: string,
  signal?: AbortSignal,
) {
  const events = await read(
    [
      {
        kinds: [ARTIFACT_KIND],
        "#h": [channel],
        "#d": [d],
        limit: 1,
        consistency: "strong",
      },
    ],
    { signal },
  );
  const [event] = events;
  return events.length === 1 && event && tag(event, "d") === d
    ? event
    : undefined;
}

/** Whether `event` is the title record of `root` in `channel`: the
 * convention's kind, type, channel, root and derived `d`. The relay keeps
 * `d` unique but doesn't tie it to `root` or `type`, so any channel member
 * can publish another record under a thread's `d`; a head read must not
 * take that for the title. */
export async function isTitleRecord(
  event: NostrEvent,
  channel: string,
  root: string,
) {
  const lower = root.toLowerCase();
  return (
    event.kind === ARTIFACT_KIND &&
    tag(event, "type") === TITLE_TYPE &&
    tag(event, "h") === channel &&
    tag(event, "root")?.toLowerCase() === lower &&
    tag(event, "d") === (await threadTitleId(lower))
  );
}

export const FOREIGN_TITLE_RECORD =
  "Another record holds this thread's title slot, so its title can't be changed here.";

/** Signs and sends one revision. Throws TitleConflict when the relay says
 * the head moved, and a plain error for anything else. */
export async function deliver(
  writer: RelayWriter,
  template: EventTemplate,
  signal: AbortSignal,
) {
  const signed = await writer.sign(template, signal);
  try {
    await writer.publish(signed, signal);
  } catch (error) {
    const message = reason(error);
    if (/^duplicate:/.test(message)) return signed;
    if (isConflict(message)) throw new TitleConflict();
    throw new Error(message);
  }
  return signed;
}

/** Where a write goes and the live revision the writer last saw: undefined
 * when the thread had no title. */
export type TitleTarget = Readonly<{
  channel: string;
  root: string;
  revision?: string | undefined;
}>;

/** Names (`desired`) or clears (undefined) a thread's title, provided its
 * live head is still `expected.revision`. A lost race is a conflict, never
 * retried. Resolves to the new live revision, or undefined once cleared. */
export async function writeTitle(
  read: SnapshotRead,
  writer: RelayWriter,
  expected: TitleTarget,
  desired: string | undefined,
  signal: AbortSignal,
) {
  const event = await readHead(
    read,
    expected.channel,
    await threadTitleId(expected.root),
    signal,
  );
  if (event && !(await isTitleRecord(event, expected.channel, expected.root)))
    throw new Error(FOREIGN_TITLE_RECORD);
  const head = event && {
    id: event.id,
    deleted: tag(event, "op") === "delete",
    title: tag(event, "title"),
  };
  const live = head && !head.deleted ? head.id : undefined;
  if (live !== expected.revision) throw new TitleConflict();
  const plan = planTitle(head, desired);
  if (plan.op === "unchanged") return live;
  const signed = await deliver(
    writer,
    await titleRevision(expected.channel, expected.root, plan, desired),
    signal,
  );
  return desired === undefined ? undefined : signed.id;
}
