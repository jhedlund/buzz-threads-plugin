import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { INSTRUCTIONS, runBackgroundTool } from "../src/agent.ts";
import {
  backgroundRevision,
  cleanNote,
  markActive,
  noteTurnStarts,
  parseBackground,
  planBackground,
  type BackgroundMark,
} from "../src/background.ts";
import type { AgentActivitySnapshot, BuzzClient, EventTemplate, NostrEvent } from "../src/host.ts";
import { activityKey } from "../src/titles.ts";

const ROOT = "a".repeat(64);
const CH = "11111111-1111-4111-8111-111111111111";
const AGENT = "c".repeat(64);
const PERSON = "d".repeat(64);
const NOW = 1_800_000_000_000;

const signed = (t: EventTemplate, pubkey = AGENT, id = "rev1"): NostrEvent => ({ ...t, id, pubkey });

describe("background records", () => {
  it("round-trips a mark, with its expiry and a cleaned note", async () => {
    const t = await backgroundRevision(AGENT, CH, ROOT.toUpperCase(), { op: "create" }, " waiting\non   CI ", 2, NOW);
    const mark = await parseBackground(signed(t));
    assert.deepEqual(mark, {
      agent: AGENT, channel: CH, root: ROOT, note: "waiting on CI",
      at: NOW / 1000, until: NOW / 1000 + 7200, deleted: false, revision: "rev1",
    });
  });

  it("reads a deletion as finished", async () => {
    const t = await backgroundRevision(AGENT, CH, ROOT, { op: "delete", prev: "rev1" }, "x", 2, NOW);
    assert.equal(t.content, "");
    assert.equal(t.tags.some((x) => x[0] === "until"), false);
    assert.equal((await parseBackground(signed(t)))?.deleted, true);
  });

  it("refuses a record whose slot isn't its own author's, or another type", async () => {
    const t = await backgroundRevision(AGENT, CH, ROOT, { op: "create" }, "", 1, NOW);
    assert.equal(await parseBackground(signed(t, PERSON)), undefined, "someone else can't speak for the agent");
    const typed = { ...t, tags: t.tags.map((x) => (x[0] === "type" ? ["type", "buzz.thread-title"] : x)) };
    assert.equal(await parseBackground(signed(typed)), undefined);
    const noUntil = { ...t, tags: t.tags.filter((x) => x[0] !== "until") };
    assert.equal(await parseBackground(signed(noUntil)), undefined);
  });

  it("plans writes from the head", () => {
    assert.deepEqual(planBackground(undefined, false), { op: "create" });
    assert.deepEqual(planBackground({ id: "h", deleted: false }, false), { op: "update", prev: "h" });
    assert.deepEqual(planBackground({ id: "h", deleted: true }, false), { op: "restore", prev: "h" });
    assert.deepEqual(planBackground({ id: "h", deleted: false }, true), { op: "delete", prev: "h" });
    assert.deepEqual(planBackground({ id: "h", deleted: true }, true), { op: "unchanged" });
    assert.deepEqual(planBackground(undefined, true), { op: "unchanged" });
  });

  it("cuts a note to 200 characters", () => {
    assert.equal([...cleanNote("é".repeat(300))].length, 200);
  });
});

describe("markActive", () => {
  const mark: BackgroundMark = {
    agent: AGENT, channel: CH, root: ROOT, note: "", at: 1000, until: 5000, deleted: false, revision: "r",
  };
  it("holds through the agent's own later messages", () => {
    assert.equal(markActive(mark, 2000, { at: 1001, authors: [AGENT] }, undefined), true);
    assert.equal(markActive(mark, 2000, undefined, 999_000), true, "the turn that set it started before it");
  });
  it("lapses on expiry, deletion, another author's reply, or the agent's next turn", () => {
    assert.equal(markActive(mark, 5000, undefined, undefined), false);
    assert.equal(markActive({ ...mark, deleted: true }, 2000, undefined, undefined), false);
    assert.equal(markActive(mark, 2000, { at: 1001, authors: [PERSON] }, undefined), false);
    assert.equal(markActive(mark, 2000, { at: 1000, authors: [PERSON] }, undefined), true, "a reply in the same second isn't after it");
    assert.equal(markActive(mark, 2000, undefined, 1_001_000), false);
    assert.equal(markActive(undefined, 2000, undefined, undefined), false);
  });
});

describe("noteTurnStarts", () => {
  const key = `${activityKey(CH, ROOT)} ${AGENT}`;
  const snapshot = (extra: Partial<AgentActivitySnapshot>): AgentActivitySnapshot => ({
    status: "listening", turns: [], typing: [], ...extra,
  });
  it("takes local starts from any local row, settled ones too", () => {
    const starts = new Map<string, number>();
    const local = [
      { agent: AGENT, channelId: CH, threadRootId: ROOT, state: "done", startedAt: 5 },
      { agent: AGENT, channelId: CH, threadRootId: ROOT, state: "working", startedAt: 9 },
    ];
    assert.equal(noteTurnStarts(snapshot({ local }), starts, new Set(), 100), true);
    assert.equal(starts.get(key), 9);
    assert.equal(noteTurnStarts(snapshot({ local }), starts, new Set(), 100), false, "no change, no news");
  });
  it("times a remote turn from when it was first seen working, not on the first look", () => {
    const starts = new Map<string, number>();
    const working = new Set<string>();
    const turns = [{ agent: AGENT, channelId: CH, threadRootId: ROOT, state: "working" }];
    noteTurnStarts(snapshot({ turns }), starts, working, undefined);
    assert.equal(starts.has(key), false, "already running at first look: maybe the turn that set the mark");
    noteTurnStarts(snapshot({ turns }), starts, working, 200);
    assert.equal(starts.has(key), false, "still the same turn");
    noteTurnStarts(snapshot({}), starts, working, 300);
    noteTurnStarts(snapshot({ turns }), starts, working, 400);
    assert.equal(starts.get(key), 400, "a new turn");
  });
});

/** A client with one background head, with the relay's create/prev rules. */
function fakeClient(head?: NostrEvent, failFirst = false) {
  let n = 0;
  const published: NostrEvent[] = [];
  const client: BuzzClient = {
    pubkey: AGENT,
    async query(filters) {
      const f = filters[0] as Record<string, unknown>;
      if (f.ids) return [{ id: ROOT, pubkey: PERSON, kind: 9, created_at: 1, content: "", tags: [["h", CH]] }];
      return head ? [head] : [];
    },
    async publish(t: EventTemplate) {
      const op = t.tags.find((x) => x[0] === "op")?.[1];
      const prev = t.tags.find((x) => x[0] === "prev")?.[1];
      if (failFirst) {
        failFirst = false;
        head = signed(await backgroundRevision(AGENT, CH, ROOT, { op: "create" }, "raced", 1), AGENT, "raced");
        throw new Error("conflict: the relay state changed");
      }
      if ((op === "create" && head) || (op !== "create" && prev !== head?.id))
        throw new Error("conflict: the relay state changed; reload before writing again");
      head = signed(t, AGENT, `rev${++n}`);
      published.push(head);
      return head;
    },
  };
  return { client, published, head: () => head };
}

describe("threads_background", () => {
  it("marks the caller's thread, then updates and clears its own mark", async () => {
    const fake = fakeClient();
    const ctx = { channel: CH, root: ROOT };
    assert.match(await runBackgroundTool(fake.client, ctx, { note: "CI", hours: 99 }), /up to 24 h: CI/);
    let mark = await parseBackground(fake.head()!);
    assert.equal(mark?.until! - mark?.at!, 24 * 3600, "hours capped");
    await runBackgroundTool(fake.client, ctx, { note: "deploy" });
    mark = await parseBackground(fake.head()!);
    assert.equal(mark?.note, "deploy");
    assert.equal(mark?.until! - mark?.at!, 4 * 3600, "default hours");
    assert.match(await runBackgroundTool(fake.client, ctx, { done: true }), /Cleared/);
    assert.equal((await parseBackground(fake.head()!))?.deleted, true);
    assert.match(await runBackgroundTool(fake.client, ctx, { done: true }), /No background mark/);
    assert.equal(fake.published.length, 3);
  });

  it("re-reads the head once after a lost race", async () => {
    const fake = fakeClient(undefined, true);
    await runBackgroundTool(fake.client, { channel: CH, root: ROOT }, { note: "x" });
    const mark = await parseBackground(fake.head()!);
    assert.equal(mark?.note, "x");
    assert.equal(fake.published.length, 1);
  });

  it("refuses bad arguments and a slot someone else holds", async () => {
    const fake = fakeClient();
    await assert.rejects(runBackgroundTool(fake.client, {}, {}), /aren't working in a thread/);
    await assert.rejects(runBackgroundTool(fake.client, { channel: CH, root: ROOT }, { hours: -1 }), /positive/);
    await assert.rejects(runBackgroundTool(fake.client, { channel: CH, root: ROOT }, { note: 3 }), /string/);
    const t = await backgroundRevision(AGENT, CH, ROOT, { op: "create" }, "", 1);
    const squatted = fakeClient(signed(t, PERSON, "s"));
    await assert.rejects(runBackgroundTool(squatted.client, { channel: CH, root: ROOT }, {}), /Another record/);
  });

  it("is in the agents' instructions", () => {
    assert.match(INSTRUCTIONS, /threads_background/);
  });
});

describe("background store", () => {
  it("reads marks, follows live revisions, and drops a mark when it lapses", async () => {
    const { backgroundStore, disposeBackgroundStores } = await import("../src/background.ts");
    const { mock } = await import("node:test");
    mock.timers.enable({ apis: ["setTimeout", "Date"], now: NOW });
    let live: ((events: readonly NostrEvent[]) => void) | undefined;
    let activity: AgentActivitySnapshot = { status: "listening", turns: [], typing: [] };
    const activityListeners = new Set<() => void>();
    const created = signed(await backgroundRevision(AGENT, CH, ROOT, { op: "create" }, "CI", 1, NOW));
    const session = {
      channels: {
        list: () => ({ status: "ready", channels: [{ id: CH }] }),
        ensureList() {},
        subscribeList: () => () => {},
      },
      artifacts: {
        follow: (_: readonly string[], listener: typeof live) => {
          live = listener;
          return () => {};
        },
      },
      agentActivity: {
        snapshot: () => activity,
        subscribe: (l: () => void) => (activityListeners.add(l), () => activityListeners.delete(l)),
      },
      read: async () => [created],
    } as unknown as import("../src/host.ts").RelaySession;
    // Record ids hash through crypto.subtle, which settles off the microtask queue.
    const flush = async () => {
      for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
    };
    try {
      const store = backgroundStore(session);
      store.subscribe(() => {});
      await flush();
      const key = activityKey(CH, ROOT);
      assert.equal(store.marks().get(key)?.[0]?.note, "CI");
      // The agent's next turn starts: the store notes it.
      activity = { status: "listening", turns: [], typing: [], local: [
        { agent: AGENT, channelId: CH, threadRootId: ROOT, state: "working", startedAt: NOW + 60_000 },
      ] };
      for (const l of activityListeners) l();
      assert.equal(store.startedAt(key, AGENT), NOW + 60_000);
      // An older revision arriving late changes nothing; a deletion clears.
      live!([signed(await backgroundRevision(AGENT, CH, ROOT, { op: "create" }, "old", 1, NOW - 5000), AGENT, "old")]);
      await flush();
      assert.equal(store.marks().get(key)?.[0]?.note, "CI");
      live!([signed(await backgroundRevision(AGENT, CH, ROOT, { op: "update", prev: "rev1" }, "deploy", 1, NOW + 1000), AGENT, "rev2")]);
      await flush();
      assert.equal(store.marks().get(key)?.[0]?.note, "deploy");
      mock.timers.tick(3600 * 1000 + 2000);
      assert.equal(store.marks().has(key), false, "expired marks leave on their own");
    } finally {
      disposeBackgroundStores();
      mock.timers.reset();
    }
  });
});
