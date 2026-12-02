import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ChannelSummary, EventTemplate, NostrEvent, RelaySession } from "../src/host.ts";
import { applyChange, encodeMarks, NO_MARKS, STORE_LABEL } from "../src/marks.ts";
import {
  createMarksState,
  markChange,
  STALE_MS,
  threadMarkState,
  type Timers,
} from "../src/marksState.ts";
import { newestFrontier } from "../src/stores.ts";

const A = "a".repeat(64);
const CH = "11111111-1111-4111-8111-111111111111";
const STORE_ID = "33333333-3333-4333-8333-333333333333";
const VIEWER = "f".repeat(64);

/** A relay holding one marks record in an existing store channel. */
function fakeSession(options: { failWrites?: boolean; failReads?: number } = {}) {
  let failReads = options.failReads ?? 0;
  let head: NostrEvent | undefined = {
    id: "h0",
    pubkey: VIEWER,
    kind: 45010,
    created_at: 1,
    content: encodeMarks(NO_MARKS),
    tags: [["op", "create"]],
  };
  let n = 0;
  const counts = { reads: 0, writes: 0 };
  const followers: ((events: NostrEvent[]) => void)[] = [];
  const channels: ChannelSummary[] = [
    { id: STORE_ID, channelType: "system", creator: VIEWER, labels: [STORE_LABEL] },
  ];
  const session = {
    async snapshotRead(filters: readonly Record<string, unknown>[]) {
      counts.reads++;
      if (failReads > 0) {
        failReads--;
        throw new Error("relay unreachable");
      }
      const d = (filters[0]?.["#d"] as string[])[0]!;
      return head ? [{ ...head, tags: [...head.tags.filter((t) => t[0] !== "d"), ["d", d]] }] : [];
    },
    configArtifactWriter: {
      async sign(t: EventTemplate) {
        return { ...t, id: `rev${++n}`, pubkey: VIEWER };
      },
      async publish(e: NostrEvent) {
        if (options.failWrites) throw new Error("relay said no");
        counts.writes++;
        head = e;
      },
    },
    artifacts: {
      follow(_channels: readonly string[], listener: (events: NostrEvent[]) => void) {
        followers.push(listener);
        return () => followers.splice(followers.indexOf(listener), 1);
      },
    },
    channels: { findLabeled: async () => channels },
    channelCreation: { create: async () => STORE_ID },
  } as unknown as RelaySession;
  /** Another device writes the record. */
  const remote = (content: string) => {
    head = { ...head!, id: `remote${++n}`, content };
    const event = { ...head, tags: [["type", "jhedlund.thread-marks"], ["h", STORE_ID]] };
    for (const f of [...followers]) f([event]);
  };
  return { session, counts, followers, remote };
}

function fakeTimers() {
  let now = 1_000_000;
  const due: { at: number; run: () => void; every?: number }[] = [];
  const timers: Timers = {
    after: (ms, run) => {
      const t = { at: now + ms, run };
      due.push(t);
      return t;
    },
    every: (ms, run) => {
      const t = { at: now + ms, run, every: ms };
      due.push(t);
      return t;
    },
    cancel: (handle) => {
      const i = due.indexOf(handle as (typeof due)[number]);
      if (i >= 0) due.splice(i, 1);
    },
    now: () => now,
  };
  const advance = (ms: number) => {
    now += ms;
    for (const t of [...due])
      if (t.at <= now) {
        if (t.every) t.at += t.every;
        else due.splice(due.indexOf(t), 1);
        t.run();
      }
  };
  return { timers, advance };
}

const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
};

describe("shared marks state", () => {
  it("shows a change at once to every watcher, then keeps the saved record", async () => {
    const fake = fakeSession();
    const state = createMarksState(fake.session, VIEWER, fakeTimers().timers);
    let page = 0;
    let thread = 0;
    state.subscribe(() => page++);
    state.subscribe(() => thread++);
    await settle();
    assert.equal(state.snapshot().settled, true);
    assert.equal(fake.counts.reads, 1, "one read for both watchers");

    const written = state.mark(markChange("pins", { root: A, channel: CH, activeAt: 5 }, true, undefined, 1));
    assert.ok(state.snapshot().marks?.pins[A], "shown before the write lands");
    assert.ok(page > 0 && page === thread);
    await settle();
    assert.equal(await written, undefined, "a saved change reports no failure");
    assert.equal(fake.counts.writes, 1);
    const saved = state.snapshot().saved;
    assert.ok(saved?.parsed.status === "ok" && saved.parsed.marks.pins[A]);
    assert.ok(state.snapshot().marks?.pins[A]);
  });

  it("drops a failed change and says why", async () => {
    const fake = fakeSession({ failWrites: true });
    const state = createMarksState(fake.session, VIEWER, fakeTimers().timers);
    state.subscribe(() => {});
    await settle();
    const failure = state.mark(markChange("pins", { root: A, channel: CH, activeAt: 5 }, true));
    await settle();
    assert.equal(state.snapshot().marks?.pins[A], undefined);
    assert.equal(state.snapshot().error, "relay said no");
    assert.equal(await failure, "relay said no", "the caller learns its own write failed");
  });

  it("reads again on watch only once it has gone stale", async () => {
    const fake = fakeSession();
    const clock = fakeTimers();
    const state = createMarksState(fake.session, VIEWER, clock.timers);
    let stop = state.subscribe(() => {});
    await settle();
    stop();
    clock.advance(1000);
    stop = state.subscribe(() => {});
    await settle();
    assert.equal(fake.counts.reads, 1, "a thread reopened soon after reuses the marks");
    stop();
    clock.advance(STALE_MS + 1);
    state.subscribe(() => {});
    await settle();
    assert.equal(fake.counts.reads, 2);
  });

  it("follows changes from another device while watched, and stops when not", async () => {
    const fake = fakeSession();
    const clock = fakeTimers();
    const state = createMarksState(fake.session, VIEWER, clock.timers);
    const stop = state.subscribe(() => {});
    await settle();
    assert.equal(fake.followers.length, 1);
    fake.remote(encodeMarks(applyChange(NO_MARKS, { kind: "done", root: A, channel: CH, on: true, at: 1 })));
    clock.advance(300);
    await settle();
    assert.ok(state.snapshot().marks?.done[A]);
    stop();
    assert.equal(fake.followers.length, 0);
  });

  it("retries a failed first read while watched, and clears its error", async () => {
    const fake = fakeSession({ failReads: 2 });
    const clock = fakeTimers();
    const state = createMarksState(fake.session, VIEWER, clock.timers);
    state.subscribe(() => {});
    await settle();
    assert.equal(state.snapshot().marks, undefined);
    assert.equal(state.snapshot().error, "relay unreachable");
    clock.advance(30_000);
    await settle();
    clock.advance(30_000);
    await settle();
    assert.equal(fake.counts.reads, 3);
    assert.ok(state.snapshot().marks, "marks arrive once the relay is back");
    assert.equal(state.snapshot().error, undefined);
    clock.advance(10 * 60_000);
    await settle();
    assert.equal(fake.counts.reads, 3, "no retries after a good read");
  });

  it("stops retrying when nobody watches", async () => {
    const fake = fakeSession({ failReads: 5 });
    const clock = fakeTimers();
    const state = createMarksState(fake.session, VIEWER, clock.timers);
    const stop = state.subscribe(() => {});
    await settle();
    stop();
    clock.advance(10 * 60_000);
    await settle();
    assert.equal(fake.counts.reads, 1);
  });

  it("reads on reopen when a live change was cut off by closing", async () => {
    const fake = fakeSession();
    const clock = fakeTimers();
    const state = createMarksState(fake.session, VIEWER, clock.timers);
    const stop = state.subscribe(() => {});
    await settle();
    fake.remote(encodeMarks(applyChange(NO_MARKS, { kind: "pins", root: A, channel: CH, on: true, at: 1 })));
    stop(); // inside the debounce
    clock.advance(1000);
    await settle();
    assert.equal(fake.counts.reads, 1, "the debounced read was cancelled");
    state.subscribe(() => {});
    await settle();
    assert.equal(fake.counts.reads, 2, "reopening soon after still reads");
    assert.ok(state.snapshot().marks?.pins[A]);
  });

  it("seeds from a cache only when it holds nothing", async () => {
    const fake = fakeSession();
    const state = createMarksState(fake.session, VIEWER, fakeTimers().timers);
    const cached = applyChange(NO_MARKS, { kind: "pins", root: A, channel: CH, on: true, at: 1 });
    state.seed({ channel: STORE_ID, marks: cached });
    assert.ok(state.snapshot().marks?.pins[A]);
    assert.equal(state.snapshot().settled, true);
    state.subscribe(() => {});
    await settle();
    assert.equal(state.snapshot().marks?.pins[A], undefined, "the read replaces the cache");
    state.seed({ channel: STORE_ID, marks: cached });
    assert.equal(state.snapshot().marks?.pins[A], undefined);
  });
});

describe("markChange", () => {
  const thread = { root: A, channel: CH, activeAt: 100 };
  it("keeps the seen frontier on a done mark", () => {
    assert.deepEqual(markChange("done", thread, true, { at: 100, ids: ["r1"] }, 7), {
      kind: "done", root: A, channel: CH, on: true, at: 7, activityAt: 100, activityIds: ["r1"],
    });
    // Newest activity is the title's, not a reply's: no reply ids count.
    assert.deepEqual(markChange("done", thread, true, { at: 90, ids: ["r0"] }, 7).activityIds, []);
  });
  it("carries no frontier for pins or for reopening", () => {
    assert.deepEqual(markChange("pins", thread, true, { at: 100, ids: ["r1"] }, 7), {
      kind: "pins", root: A, channel: CH, on: true, at: 7,
    });
    assert.equal(markChange("done", thread, false, { at: 100, ids: ["r1"] }, 7).activityAt, undefined);
  });
});

describe("newestFrontier", () => {
  it("takes the newest second and pools ids within it", () => {
    assert.equal(newestFrontier([undefined]), undefined);
    assert.deepEqual(newestFrontier([{ at: 1, ids: ["x"] }, { at: 2, ids: ["y"] }]), { at: 2, ids: ["y"] });
    assert.deepEqual(newestFrontier([{ at: 2, ids: ["y"] }, undefined, { at: 2, ids: ["x", "y"] }]), {
      at: 2,
      ids: ["x", "y"],
    });
  });
});

describe("threadMarkState", () => {
  const thread = { root: A, channel: CH, titledAt: 100 };
  const frontier = { at: 200, ids: ["r1"] };
  const doneAt = (seen: { at: number; ids: readonly string[] } | undefined) =>
    applyChange(
      NO_MARKS,
      markChange("done", { root: A, channel: CH, activeAt: seen?.at ?? 100 }, true, seen, 300_000),
    );

  it("is done while nothing happened since the mark", () => {
    assert.deepEqual(threadMarkState(doneAt(frontier), thread, frontier, 0), {
      pinned: false,
      done: true,
      activeAt: 200,
    });
  });

  it("reopens on a newer reply, in a later second or the same one", () => {
    const marks = doneAt(frontier);
    assert.equal(threadMarkState(marks, thread, { at: 201, ids: ["r2"] }, 0).done, false);
    assert.equal(threadMarkState(marks, thread, { at: 200, ids: ["r1", "r2"] }, 0).done, false);
  });

  it("reopens on a rename after the mark", () => {
    const marks = doneAt(frontier);
    assert.equal(threadMarkState(marks, { ...thread, titledAt: 250 }, frontier, 0).done, false);
  });

  it("stays open while a reply is unread", () => {
    assert.equal(threadMarkState(doneAt(frontier), thread, frontier, 1).done, false);
  });

  it("reports pins apart from done", () => {
    const marks = applyChange(
      NO_MARKS,
      markChange("pins", { root: A, channel: CH, activeAt: 100 }, true),
    );
    assert.deepEqual(threadMarkState(marks, thread, undefined, 0), {
      pinned: true,
      done: false,
      activeAt: 100,
    });
  });
});
