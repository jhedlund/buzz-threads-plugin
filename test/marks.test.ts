import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type {
  ChannelSummary,
  EventTemplate,
  NostrEvent,
  RelaySession,
} from "../src/host.ts";
import {
  applyChange,
  encodeMarks,
  isDone,
  MAX_MARKS,
  marksStore,
  NO_MARKS,
  parseMarks,
  partition,
  selectStore,
  STORE_LABEL,
} from "../src/marks.ts";

const A = "a".repeat(64);
const B = "b".repeat(64);
const C = "c".repeat(64);
const CH = "11111111-1111-4111-8111-111111111111";
const STORE_ID = "33333333-3333-4333-8333-333333333333";
const VIEWER = "f".repeat(64);
const pin = (root: string, on: boolean, at = 1000) =>
  ({ kind: "pins", root, channel: CH, on, at }) as const;
const done = (root: string, on: boolean, at = 1000) =>
  ({ kind: "done", root, channel: CH, on, at }) as const;

describe("record", () => {
  it("round-trips and drops malformed entries", () => {
    const marks = applyChange(applyChange(NO_MARKS, pin(A, true)), done(B, true, 5));
    const parsed = parseMarks(encodeMarks(marks));
    assert.deepEqual(parsed, { status: "ok", marks });
    const messy = parseMarks(
      JSON.stringify({
        version: 1,
        pins: { [A]: { channel: CH, at: 1 }, short: { channel: CH, at: 1 }, [B]: { at: 1 } },
        done: [],
      }),
    );
    assert.deepEqual(messy, {
      status: "ok",
      marks: { pins: { [A]: { channel: CH, at: 1 } }, done: {} },
    });
  });

  it("treats no record as no marks", () => {
    assert.deepEqual(parseMarks(undefined), { status: "ok", marks: NO_MARKS });
  });

  it("refuses to read another version or non-JSON", () => {
    assert.equal(parseMarks(JSON.stringify({ version: 2, pins: {} })).status, "unreadable");
    assert.equal(parseMarks("not json").status, "unreadable");
    assert.equal(parseMarks("[]").status, "unreadable");
  });

  it("lowercases roots, removes on off, and bounds each kind by age", () => {
    let marks = applyChange(NO_MARKS, pin(A.toUpperCase(), true));
    assert.ok(marks.pins[A]);
    marks = applyChange(marks, pin(A, false));
    assert.deepEqual(marks.pins, {});
    for (let i = 0; i <= MAX_MARKS; i++)
      marks = applyChange(marks, pin(i.toString(16).padStart(64, "0"), true, i));
    assert.equal(Object.keys(marks.pins).length, MAX_MARKS);
    assert.equal(marks.pins["0".repeat(64)], undefined, "oldest dropped");
  });
});

describe("placement", () => {
  const row = (root: string, activeAt: number) => ({ root, activeAt });

  it("is done only until newer activity", () => {
    assert.equal(isDone({ channel: CH, at: 10_000 }, 10), true);
    assert.equal(isDone({ channel: CH, at: 10_000 }, 11), false);
    assert.equal(isDone(undefined, 0), false);
  });

  it("puts pinned first even when done, resurfaces done with new activity or unread", () => {
    let marks = applyChange(NO_MARKS, pin(A, true));
    marks = applyChange(marks, done(A, true, 50_000));
    marks = applyChange(marks, done(B, true, 50_000));
    marks = applyChange(marks, done(C, true, 50_000));
    const rows = [row(A, 10), row(B, 10), row(C, 60)];
    const groups = partition(rows, marks, () => 0);
    assert.deepEqual(groups.pinned.map((r) => r.root), [A]);
    assert.deepEqual(groups.done.map((r) => r.root), [B]);
    assert.deepEqual(groups.active.map((r) => r.root), [C]);
    const unread = partition(rows, marks, (r) => (r.root === B ? 2 : 0));
    assert.deepEqual(unread.done, []);
  });
});

describe("store channel", () => {
  const channel = (over: Partial<ChannelSummary>): ChannelSummary => ({
    id: "x",
    channelType: "system",
    creator: VIEWER,
    labels: [STORE_LABEL],
    ...over,
  });
  it("uses the first (oldest) live one the viewer created", () => {
    const found = [
      channel({ id: "someone", creator: "e".repeat(64) }),
      channel({ id: "archived", archived: true }),
      channel({ id: "stream", channelType: "stream" }),
      channel({ id: "oldest" }),
      channel({ id: "newer" }),
    ];
    assert.equal(selectStore(found, VIEWER)?.id, "oldest");
    assert.equal(selectStore([], VIEWER), undefined);
  });
});

/** A session whose relay enforces `prev` on the marks record. */
function fakeSession(options: { conflicts?: number; content?: string } = {}) {
  let head: NostrEvent | undefined = options.content
    ? { id: "h0", pubkey: VIEWER, kind: 45010, created_at: 1, content: options.content, tags: [["op", "create"], ["d", "ignored"]] }
    : undefined;
  let conflicts = options.conflicts ?? 0;
  let n = 0;
  const channels: ChannelSummary[] = [];
  const created: string[] = [];
  const published: NostrEvent[] = [];
  const session = {
    async snapshotRead(filters: readonly Record<string, unknown>[]) {
      const d = (filters[0]?.["#d"] as string[])[0];
      return head ? [{ ...head, tags: head.tags.map((t) => (t[0] === "d" ? ["d", d] : t)) }] : [];
    },
    configArtifactWriter: {
      async sign(t: EventTemplate) {
        return { ...t, id: `rev${++n}`, pubkey: VIEWER };
      },
      async publish(e: NostrEvent) {
        if (conflicts > 0) {
          conflicts--;
          // Another device wrote meanwhile.
          head = { ...(head ?? e), id: `other${conflicts}` };
          throw Object.assign(new Error("x"), { reason: "conflict: the relay state changed; reload before writing again" });
        }
        const prev = e.tags.find((t) => t[0] === "prev")?.[1];
        if (prev !== head?.id) throw Object.assign(new Error("x"), { reason: "conflict: stale" });
        head = e;
        published.push(e);
      },
    },
    channels: {
      async findLabeled() {
        return channels;
      },
    },
    channelCreation: {
      async create(input: { name: string }) {
        created.push(input.name);
        channels.push({ id: STORE_ID, channelType: "system", creator: VIEWER, labels: [STORE_LABEL] });
        return STORE_ID;
      },
    },
  } as unknown as RelaySession;
  return { session, created, published, channels };
}

describe("store writes", () => {
  const sig = () => new AbortController().signal;

  it("reading never creates the store; the first write does", async () => {
    const fake = fakeSession();
    const store = marksStore(fake.session, VIEWER);
    assert.deepEqual((await store.load(sig())).parsed, { status: "ok", marks: NO_MARKS });
    assert.deepEqual(fake.created, []);
    const saved = await store.write(pin(A, true), sig());
    assert.deepEqual(fake.created, ["Threads marks"]);
    assert.equal(saved.channel, STORE_ID);
    const tags = Object.fromEntries(fake.published[0]!.tags.map((t) => [t[0], t[1]]));
    assert.equal(tags.op, "create");
    assert.equal(tags.type, "jhedlund.thread-marks");
    assert.equal(tags.title, "Thread marks");
    assert.equal(tags.h, STORE_ID);
  });

  it("re-reads and re-applies on conflict, up to three attempts", async () => {
    const fake = fakeSession({ conflicts: 2, content: encodeMarks(applyChange(NO_MARKS, done(B, true))) });
    fake.channels.push({ id: STORE_ID, channelType: "system", creator: VIEWER, labels: [STORE_LABEL] });
    const saved = await marksStore(fake.session, VIEWER).write(pin(A, true), sig());
    assert.equal(fake.published.length, 1);
    assert.equal(saved.parsed.status, "ok");
    const marks = parseMarks(fake.published[0]!.content);
    assert.ok(marks.status === "ok" && marks.marks.pins[A] && marks.marks.done[B]);
    assert.equal(fake.published[0]!.tags.find((t) => t[0] === "prev")?.[1], "other0");

    const stuck = fakeSession({ conflicts: 3, content: encodeMarks(NO_MARKS) });
    stuck.channels.push({ id: STORE_ID, channelType: "system", creator: VIEWER, labels: [STORE_LABEL] });
    await assert.rejects(marksStore(stuck.session, VIEWER).write(pin(A, true), sig()), /another device/);
    assert.equal(stuck.published.length, 0);
  });

  it("never writes over a record it can't read", async () => {
    const fake = fakeSession({ content: JSON.stringify({ version: 2 }) });
    fake.channels.push({ id: STORE_ID, channelType: "system", creator: VIEWER, labels: [STORE_LABEL] });
    await assert.rejects(marksStore(fake.session, VIEWER).write(pin(A, true), sig()), /version 2/);
    assert.equal(fake.published.length, 0);
  });
});
