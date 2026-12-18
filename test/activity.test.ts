import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";
import type { NostrEvent, RelaySession } from "../src/host.ts";
import { activityStore, disposeStores, titleStore } from "../src/stores.ts";
import { awaitingReview } from "../src/people.ts";
import { activityKey, noteReplies, readActivity, readRootAuthors } from "../src/titles.ts";

const A = "a".repeat(64);
const B = "b".repeat(64);
const CH = "11111111-1111-4111-8111-111111111111";
const reply = (root: string, id: string, at: number, pubkey = "f".repeat(64)): NostrEvent => ({
  id, pubkey, kind: 9, created_at: at, content: "", tags: [["h", CH], ["e", root, "", "reply"]],
});

describe("readActivity", () => {
  it("names the roots whose read failed, and only those", async () => {
    const failed = new Set<string>();
    const latest = await readActivity(
      async (filters) => {
        const roots = filters[0]!["#h"] as string[];
        if (roots[0] === "bad") throw new Error("timeout");
        return [reply(A, "r1", 50)];
      },
      [
        { channel: CH, root: A, title: "a", revision: "x", updatedAt: 1 },
        { channel: "bad", root: B, title: "b", revision: "y", updatedAt: 1 },
      ],
      new AbortController().signal,
      undefined,
      failed,
    );
    assert.equal(latest.size, 1);
    assert.deepEqual([...failed], [activityKey("bad", B)]);
  });
});

describe("reply authors", () => {
  const H = "1".repeat(64);
  const G = "2".repeat(64);
  it("readActivity keeps only the newest second's authors", async () => {
    const authors = new Map<string, ReadonlySet<string>>();
    await readActivity(
      async () => [reply(A, "r1", 40, H), reply(A, "r2", 50, G), reply(A, "r3", 50, G)],
      [{ channel: CH, root: A, title: "a", revision: "x", updatedAt: 1 }],
      new AbortController().signal,
      new Map(),
      undefined,
      authors,
    );
    assert.deepEqual([...(authors.get(activityKey(CH, A)) ?? [])], [G]);
  });

  it("noteReplies resets authors when a newer second arrives, pools them within one", () => {
    const key = activityKey(CH, A);
    const latest = new Map<string, number>();
    const ids = new Map<string, ReadonlySet<string>>();
    const authors = new Map<string, ReadonlySet<string>>();
    const note = (e: NostrEvent) =>
      noteReplies([e], new Set([CH]), new Set([key]), latest, ids, authors);
    note(reply(A, "r1", 50, G));
    assert.deepEqual([...authors.get(key)!], [G]);
    note(reply(A, "r2", 60, H));
    assert.deepEqual([...authors.get(key)!], [H], "a person's newer reply replaces the agent's");
    note(reply(A, "r3", 60, G));
    assert.deepEqual([...authors.get(key)!].sort(), [H, G].sort(), "same second pools");
    assert.equal(note(reply(A, "r0", 40, G)), false, "an older reply changes nothing");
    assert.deepEqual([...authors.get(key)!].sort(), [H, G].sort());
  });

  it("the activity store publishes the newest second's authors, live replies included", async () => {
    let live: ((frame: { events: readonly NostrEvent[] }) => void) | undefined;
    const session = {
      channels: {
        list: () => ({ status: "ready", channels: [{ id: CH }] }),
        ensureList() {},
        subscribeList: () => () => {},
      },
      artifacts: { follow: () => () => {} },
      subscribeLive: (listener: typeof live) => {
        live = listener;
        return () => {};
      },
      read: async () => [reply(A, "r1", 50, G)],
    } as unknown as RelaySession;
    try {
      const titles = titleStore(session);
      const store = activityStore(session);
      store.subscribe(() => {});
      titles.apply(CH, A, { channel: CH, root: A, title: "Q1", revision: "x", updatedAt: 10 });
      for (let i = 0; i < 20; i++) await Promise.resolve();
      assert.deepEqual(store.snapshot().get(activityKey(CH, A))?.authors, [G]);
      live!({ events: [reply(A, "r2", 70, H)] });
      assert.deepEqual(store.snapshot().get(activityKey(CH, A))?.authors, [H]);
    } finally {
      disposeStores();
    }
  });
});

describe("root authors", () => {
  const AGENT = "1".repeat(64);
  const PERSON = "2".repeat(64);
  const root = (id: string, pubkey: string, channel = CH): NostrEvent => ({
    id, pubkey, kind: 9, created_at: 5, content: "", tags: [["h", channel]],
  });

  it("readRootAuthors reads roots by id per channel and names a failed batch", async () => {
    const failed = new Set<string>();
    const warn = mock.method(console, "warn", () => {});
    try {
      const found = await readRootAuthors(
        async (filters) => {
          const f = filters[0]!;
          if ((f["#h"] as string[])[0] === "bad") throw new Error("timeout");
          assert.deepEqual(f.ids, [A, B]);
          // A wrong-channel or unasked event is ignored.
          return [root(A, AGENT), root(B, PERSON), root("c".repeat(64), AGENT), root(A, PERSON, "other")];
        },
        [
          { channel: CH, root: A },
          { channel: CH, root: B },
          { channel: "bad", root: A },
        ],
        new AbortController().signal,
        failed,
      );
      assert.deepEqual(Object.fromEntries(found), {
        [activityKey(CH, A)]: AGENT,
        [activityKey(CH, B)]: PERSON,
      });
      assert.deepEqual([...failed], [activityKey("bad", A)]);
    } finally {
      warn.mock.restore();
    }
  });

  it("the store reads root authors only for threads with no replies; agent and human roots", async () => {
    const C = "c".repeat(64);
    const rootReads: unknown[] = [];
    const session = {
      channels: {
        list: () => ({ status: "ready", channels: [{ id: CH }] }),
        ensureList() {},
        subscribeList: () => () => {},
      },
      artifacts: { follow: () => () => {} },
      subscribeLive: () => () => {},
      async read(filters: Record<string, unknown>[]) {
        const f = filters[0]!;
        if (f.ids) {
          rootReads.push(f.ids);
          return [root(A, AGENT), root(B, PERSON)];
        }
        return [reply(C, "r1", 50, AGENT)];
      },
    } as unknown as RelaySession;
    try {
      const titles = titleStore(session);
      const store = activityStore(session);
      store.subscribe(() => {});
      for (const r of [A, B, C])
        titles.apply(CH, r, { channel: CH, root: r, title: r, revision: r, updatedAt: 10 });
      for (let i = 0; i < 40; i++) await Promise.resolve();
      // Each title arrived on its own, so each was read on its own.
      assert.deepEqual((rootReads as string[][]).flat().sort(), [A, B], "a replied thread's root isn't read");
      const roots = store.rootAuthors();
      assert.equal(roots.get(activityKey(CH, A)), AGENT);
      assert.equal(roots.get(activityKey(CH, B)), PERSON);
      assert.equal(roots.has(activityKey(CH, C)), false);
      const isAgent = (p: string) => p === AGENT;
      assert.equal(awaitingReview([roots.get(activityKey(CH, A))!], "f".repeat(64), isAgent), true);
      assert.equal(awaitingReview([roots.get(activityKey(CH, B))!], "f".repeat(64), isAgent), false);
      assert.equal(store.known(CH, A), true);
    } finally {
      disposeStores();
    }
  });

  it("a failed root read keeps the replies known and reads the root again later", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    const warn = mock.method(console, "warn", () => {});
    let rootReads = 0;
    const session = {
      channels: {
        list: () => ({ status: "ready", channels: [{ id: CH }] }),
        ensureList() {},
        subscribeList: () => () => {},
      },
      artifacts: { follow: () => () => {} },
      subscribeLive: () => () => {},
      async read(filters: Record<string, unknown>[]) {
        if (!filters[0]!.ids) return [];
        if (rootReads++ === 0) throw new Error("timeout");
        return [root(A, AGENT)];
      },
    } as unknown as RelaySession;
    try {
      const titles = titleStore(session);
      const store = activityStore(session);
      store.subscribe(() => {});
      titles.apply(CH, A, { channel: CH, root: A, title: "a", revision: "x", updatedAt: 10 });
      for (let i = 0; i < 40; i++) await Promise.resolve();
      assert.equal(store.known(CH, A), true);
      assert.equal(store.rootAuthors().size, 0);
      mock.timers.tick(60_000);
      for (let i = 0; i < 40; i++) await Promise.resolve();
      assert.equal(rootReads, 2);
      assert.equal(store.rootAuthors().get(activityKey(CH, A)), AGENT);
    } finally {
      disposeStores();
      warn.mock.restore();
      mock.timers.reset();
    }
  });
});

describe("activity store", () => {
  it("knows a thread only after its replies were read, retrying a failed read", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      let fail = 1;
      let reads = 0;
      const session = {
        channels: {
          list: () => ({ status: "ready", channels: [{ id: CH }] }),
          ensureList() {},
          subscribeList: () => () => {},
        },
        artifacts: { follow: () => () => {} },
        subscribeLive: () => () => {},
        async read() {
          reads++;
          if (fail-- > 0) throw new Error("relay timeout");
          return [reply(A, "r1", 50)];
        },
      } as unknown as RelaySession;
      const titles = titleStore(session);
      const store = activityStore(session);
      store.subscribe(() => {});
      titles.apply(CH, A, { channel: CH, root: A, title: "Q1", revision: "x", updatedAt: 10 });
      const flush = async () => {
        for (let i = 0; i < 20; i++) await Promise.resolve();
      };
      await flush();
      assert.equal(reads, 1);
      assert.equal(store.known(CH, A), false, "a failed read is not knowledge");
      assert.equal(store.settled(), true, "even though nothing is in flight");
      mock.timers.tick(60_000);
      await flush();
      assert.equal(reads, 2, "the failed root is read again");
      assert.equal(store.known(CH, A), true);
      assert.equal([...store.snapshot().values()][0]?.at, 50);
    } finally {
      disposeStores();
      mock.timers.reset();
    }
  });
});
