// Pinned and done threads: personal triage flags kept in one record, in a
// private system channel only the viewer is in, so they follow the account
// across devices and nobody else can read them.
// - Channel: labelled STORE_LABEL, found by the relay's NIP-CL label lookup
//   and created on the first write (a device that only reads never creates
//   one). Two devices can still each create one; every device then uses the
//   oldest, as the lookup orders them, and ignores the rest.
// - Record: one NIP-AR artifact of type MARKS_TYPE whose content is
//   `{ version: 1, pins: {root: {channel, at}}, done: {root: {channel, at}} }`,
//   `at` in milliseconds. Pins and done share one record so a change to both
//   is one compare-and-set.
// - A record this code can't read (another version, or not JSON) is never
//   written over: the page shows it read-only.
import type { ChannelSummary, NostrEvent, RelaySession } from "./host.ts";
import {
  ARTIFACT_KIND,
  isConflict,
  readHead,
  tag,
  uuidv5,
} from "./titles.ts";

export const STORE_LABEL = "jhedlund.threads";
export const STORE_NAME = "Threads marks";
export const MARKS_TYPE = "jhedlund.thread-marks";
/** The relay requires a nonblank `title` on every artifact revision. */
const MARKS_TITLE = "Thread marks";
export const MARKS_VERSION = 1;
/** Roots kept per kind; the oldest marks go first. */
export const MAX_MARKS = 500;
/** Attempts at one change when other devices keep moving the head. */
export const WRITE_ATTEMPTS = 3;
const ROOT = /^[0-9a-f]{64}$/;

export type MarkKind = "pins" | "done";
export type Mark = Readonly<{
  channel: string;
  /** Milliseconds. */
  at: number;
  /** Done only: the thread's activity frontier when it was marked, the
   * newest reply second and the reply ids in that second. Absent, activity after `at` reopens it. */
  activityAt?: number;
  activityIds?: readonly string[];
}>;
/** Ids kept per frontier; more replies in one second is not plausible. */
const MAX_ACTIVITY_IDS = 50;
export type Marks = Readonly<{
  pins: Readonly<Record<string, Mark>>;
  done: Readonly<Record<string, Mark>>;
}>;
export const NO_MARKS: Marks = { pins: {}, done: {} };

export type Parsed =
  | Readonly<{ status: "ok"; marks: Marks }>
  | Readonly<{ status: "unreadable"; reason: string }>;

const time = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

function entries(value: unknown) {
  const out: Record<string, Mark> = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  for (const [root, raw] of Object.entries(value)) {
    const mark = raw as Partial<Mark> | null;
    if (
      !ROOT.test(root) ||
      !mark ||
      typeof mark.channel !== "string" ||
      !mark.channel ||
      !time(mark.at)
    )
      continue;
    const ids = mark.activityIds;
    const frontier =
      time(mark.activityAt) &&
      (ids === undefined ||
        (Array.isArray(ids) &&
          ids.length <= MAX_ACTIVITY_IDS &&
          ids.every((id) => typeof id === "string")));
    if (mark.activityAt !== undefined && !frontier) continue;
    out[root] = {
      channel: mark.channel,
      at: mark.at,
      ...(frontier && {
        activityAt: mark.activityAt as number,
        ...(ids !== undefined && { activityIds: [...ids] }),
      }),
    };
  }
  return out;
}

/** The record's marks. Malformed entries are dropped; a record of another
 * version, or one that isn't a JSON object, is unreadable as a whole. */
export function parseMarks(content: string | undefined): Parsed {
  if (content === undefined) return { status: "ok", marks: NO_MARKS };
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch {
    return { status: "unreadable", reason: "Saved thread marks aren't JSON." };
  }
  const record = value as { version?: unknown } | null;
  if (!record || typeof record !== "object" || Array.isArray(record))
    return { status: "unreadable", reason: "Saved thread marks aren't a record." };
  if (record.version !== MARKS_VERSION)
    return {
      status: "unreadable",
      reason: `Saved thread marks are version ${String(record.version)}; this plugin reads version ${MARKS_VERSION}. Update it to change them.`,
    };
  const { pins, done } = value as { pins?: unknown; done?: unknown };
  return { status: "ok", marks: { pins: entries(pins), done: entries(done) } };
}

export const encodeMarks = (marks: Marks) =>
  JSON.stringify({ version: MARKS_VERSION, pins: marks.pins, done: marks.done });

export type MarkChange = Readonly<{
  kind: MarkKind;
  root: string;
  channel: string;
  on: boolean;
  /** Milliseconds. */
  at: number;
  /** Done only: what the person saw when they marked it (see Mark). */
  activityAt?: number;
  activityIds?: readonly string[];
}>;

/** One root's mark set or removed, then the kind bounded to MAX_MARKS by
 * dropping the oldest. A done mark's time is what activity is compared with,
 * so marking it again moves it forward. */
export function applyChange(marks: Marks, change: MarkChange): Marks {
  const root = change.root.toLowerCase();
  const kind = { ...marks[change.kind] };
  if (change.on)
    kind[root] = {
      channel: change.channel,
      at: change.at,
      ...(change.kind === "done" &&
        change.activityAt !== undefined && {
          activityAt: change.activityAt,
          activityIds: [...(change.activityIds ?? [])]
            .sort()
            .slice(0, MAX_ACTIVITY_IDS),
        }),
    };
  else delete kind[root];
  const kept = Object.entries(kind);
  const bounded =
    kept.length <= MAX_MARKS
      ? kind
      : Object.fromEntries(
          kept.sort(([, a], [, b]) => b.at - a.at).slice(0, MAX_MARKS),
        );
  return { ...marks, [change.kind]: bounded };
}

/** Done only while nothing has happened since it was marked. With a
 * frontier, activity in a later second, or a reply in its second that the
 * frontier doesn't list, reopens it; without one, activity after the mark
 * does. `activeAt` is in seconds; `ids` are the replies in that second. */
export function isDone(
  mark: Mark | undefined,
  activeAt: number,
  ids: readonly string[] = [],
) {
  if (!mark) return false;
  if (mark.activityAt === undefined) return activeAt * 1000 <= mark.at;
  const frontier = mark.activityIds ?? [];
  return (
    activeAt < mark.activityAt ||
    (activeAt === mark.activityAt && ids.every((id) => frontier.includes(id)))
  );
}

/** The page's three groups, each in the given order. Pinned wins over done
 * for placement; unread replies also reopen a done thread (a view rule only,
 * the saved mark is untouched). */
export function partition<
  R extends Readonly<{ root: string; activeAt: number }>,
>(
  rows: readonly R[],
  marks: Marks,
  unread: (row: R) => number,
  /** Reply ids in each row's `activeAt` second; none when unknown. */
  idsAt: (row: R) => readonly string[] = () => [],
) {
  const pinned: R[] = [];
  const active: R[] = [];
  const done: R[] = [];
  for (const row of rows) {
    if (marks.pins[row.root]) pinned.push(row);
    else if (!unread(row) && isDone(marks.done[row.root], row.activeAt, idsAt(row)))
      done.push(row);
    else active.push(row);
  }
  return { pinned, active, done };
}

/** Pinned rows shown before the "n more pinned" row. */
export const PIN_LIMIT = 10;

/** The pinned rows shown while folded: the first `limit`, plus any later row
 * `keep` says must stay visible, in the given order. Folds only when two or
 * more rows would hide; one hidden row isn't worth a row of its own. */
export function capPinned<R>(
  rows: readonly R[],
  keep: (row: R) => boolean,
  limit = PIN_LIMIT,
): { shown: R[]; hidden: number } {
  const shown = rows.filter((row, i) => i < limit || keep(row));
  const hidden = rows.length - shown.length;
  return hidden < 2 ? { shown: [...rows], hidden: 0 } : { shown, hidden };
}

/** The store channel: the oldest live system channel the viewer created with
 * STORE_LABEL. The lookup returns oldest first and checks the creator. */
export function selectStore(
  channels: readonly ChannelSummary[],
  viewer: string,
) {
  return channels.find(
    (c) =>
      c.channelType === "system" &&
      c.creator === viewer &&
      !c.archived &&
      !!c.labels?.includes(STORE_LABEL),
  );
}

export type Saved = Readonly<{
  /** Where the record lives; undefined until the first write creates it. */
  channel?: string | undefined;
  head?: NostrEvent | undefined;
  parsed: Parsed;
}>;

type Session = Pick<
  RelaySession,
  "snapshotRead" | "configArtifactWriter" | "channels" | "channelCreation" | "artifacts"
>;

/** Reads and writes the marks record for one session. */
export function marksStore(session: Session, viewer: string) {
  const read = session.snapshotRead;
  const writer = session.configArtifactWriter;
  const find = async (signal: AbortSignal) => {
    const lookup = session.channels.findLabeled;
    if (!lookup) throw new Error("This community can't store thread marks.");
    const found = await lookup(
      { creator: viewer, label: STORE_LABEL },
      { consistency: "strong", signal },
    );
    return selectStore(found, viewer)?.id;
  };
  const headOf = async (channel: string, signal: AbortSignal) => {
    if (!read) throw new Error("This community can't read thread marks.");
    return readHead(read, channel, await uuidv5(channel, MARKS_TYPE), signal);
  };
  let channel: string | undefined;

  async function load(signal: AbortSignal): Promise<Saved> {
    channel ??= await find(signal);
    if (!channel) return { parsed: { status: "ok", marks: NO_MARKS } };
    const head = await headOf(channel, signal);
    const live = head && tag(head, "op") !== "delete" ? head : undefined;
    return { channel, head: live, parsed: parseMarks(live?.content) };
  }

  /** Applies `change` to the latest record and writes it with `prev`. When
   * another device moved the head, reads again and re-applies, up to
   * WRITE_ATTEMPTS times. Never writes over a record it can't read. */
  async function write(change: MarkChange, signal: AbortSignal) {
    if (!writer) throw new Error("This community can't save thread marks.");
    channel ??= await find(signal);
    if (!channel) {
      await session.channelCreation.create({
        name: STORE_NAME,
        visibility: "private",
        labels: [STORE_LABEL],
        system: true,
      });
      channel = await find(signal);
      if (!channel) throw new Error("The new thread-marks store isn't readable yet. Try again.");
    }
    const d = await uuidv5(channel, MARKS_TYPE);
    for (let attempt = 1; ; attempt++) {
      const head = await headOf(channel, signal);
      const live = head && tag(head, "op") !== "delete" ? head : undefined;
      const parsed = parseMarks(live?.content);
      if (parsed.status !== "ok") throw new Error(parsed.reason);
      const marks = applyChange(parsed.marks, change);
      const signed = await writer.sign(
        {
          kind: ARTIFACT_KIND,
          created_at: Math.floor(Date.now() / 1000),
          content: encodeMarks(marks),
          tags: [
            ["ar", "1"],
            ["d", d],
            ["h", channel],
            ["type", MARKS_TYPE],
            ["title", MARKS_TITLE],
            ["op", head ? (tag(head, "op") === "delete" ? "restore" : "update") : "create"],
            ...(head ? [["prev", head.id]] : []),
          ],
        },
        signal,
      );
      try {
        await writer.publish(signed, signal);
        return { channel, head: signed, parsed: { status: "ok", marks } } as Saved;
      } catch (error) {
        const message =
          (error as { reason?: unknown })?.reason?.toString() ??
          (error instanceof Error ? error.message : String(error));
        if (/^duplicate:/.test(message))
          return { channel, head: signed, parsed: { status: "ok", marks } } as Saved;
        if (!isConflict(message) || attempt >= WRITE_ATTEMPTS)
          throw new Error(
            isConflict(message)
              ? "Thread marks kept changing on another device. Try again."
              : message,
          );
      }
    }
  }

  /** Calls `onChange` when a marks revision arrives in `channel` live. */
  function follow(channel: string, onChange: () => void) {
    return session.artifacts.follow([channel], (events) => {
      if (events.some((e) => tag(e, "type") === MARKS_TYPE && tag(e, "h") === channel))
        onChange();
    });
  }

  return { load, write, follow };
}
