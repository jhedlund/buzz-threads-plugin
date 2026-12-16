import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { LocalWork, NostrEvent, RelayData } from "../src/host.ts";
import type { TitleStore } from "../src/stores.ts";
import { createTitleWake, deliverWake, relayTitleState, type TitleState } from "../src/titleWake.ts";
import { titleRevision } from "../src/titles.ts";

const ROOT = "a".repeat(64);
const OTHER = "b".repeat(64);
const AGENT = "c".repeat(64);
const CH = "11111111-1111-4111-8111-111111111111";
const NOW = 1_800_000_000;

const rootEvent = (extra: Partial<NostrEvent> = {}): NostrEvent => ({
  id: ROOT,
  pubkey: "owner",
  kind: 9,
  created_at: NOW,
  content: "@Engineer look at this",
  tags: [["h", CH], ["p", AGENT]],
  ...extra,
});
const work = (extra: Partial<LocalWork> = {}): LocalWork => ({
  agent: AGENT,
  channelId: CH,
  messageId: ROOT,
  threadRootId: ROOT,
  thread: true,
  state: "done",
  ...extra,
});

/** Options given as undefined stay undefined, unlike destructured defaults. */
function setup(
  options: { root?: NostrEvent | undefined; title?: TitleState | Error; key?: string | undefined } = {},
) {
  const root = "root" in options ? options.root : rootEvent();
  const title = "title" in options ? options.title : "untitled";
  const key = "key" in options ? options.key : "agent-key";
  const woken: unknown[] = [];
  const titleReads: string[] = [];
  const wake = createTitleWake({
    since: NOW - 600,
    readRoot: async (channel, id) => (channel === CH && id === root?.id ? root : undefined),
    readTitle: async (_channel, id) => {
      titleReads.push(id);
      if (title instanceof Error) throw title;
      return title;
    },
    agentKey: (pubkey) => (pubkey === AGENT ? key : undefined),
    wake: async (agent, channel, id) => void woken.push({ agent, channel, root: id }),
  });
  return { wake, woken, titleReads };
}

describe("title wake", () => {
  it("wakes the agent once when its turn on a new thread ends untitled", async () => {
    const { wake, woken } = setup();
    assert.deepEqual(await wake.observe([work()]), ["woken"]);
    assert.deepEqual(woken, [{ agent: "agent-key", channel: CH, root: ROOT }]);
    assert.deepEqual(await wake.observe([work()]), [], "the same thread is checked once");
    assert.equal(woken.length, 1);
  });

  it("waits for the turn to finish, and skips failed turns and wakes", async () => {
    const { wake, woken } = setup();
    for (const state of ["waiting", "working", "error"])
      assert.deepEqual(await wake.observe([work({ state })]), [], state);
    assert.deepEqual(await wake.observe([work({ syntheticMessage: true })]), [], "a wake turn");
    assert.equal(woken.length, 0);
    assert.deepEqual(await wake.observe([work()]), ["woken"], "the opening turn still counts once done");
  });

  it("leaves replies in a thread and channel-level work alone", async () => {
    const { wake, titleReads } = setup();
    assert.deepEqual(await wake.observe([work({ messageId: OTHER })]), []);
    assert.deepEqual(await wake.observe([work({ thread: undefined })]), []);
    assert.deepEqual(await wake.observe([work({ threadRootId: undefined })]), []);
    assert.equal(titleReads.length, 0);
  });

  it("does nothing when the thread is named or its title can't be read", async () => {
    for (const title of ["titled", undefined, new Error("offline")] as const) {
      const { wake, woken } = setup({ title });
      await wake.observe([work()]);
      assert.equal(woken.length, 0, String(title));
    }
  });

  it("only wakes for a top-level message that mentions the agent, sent since load", async () => {
    const cases: [string, NostrEvent | undefined, string][] = [
      ["missing", undefined, "no root"],
      ["old", rootEvent({ created_at: NOW - 601 }), "old"],
      ["reply", rootEvent({ tags: [["h", CH], ["p", AGENT], ["e", OTHER, "", "reply"]] }), "not top-level"],
      ["unmentioned", rootEvent({ tags: [["h", CH], ["p", OTHER]] }), "not mentioned"],
    ];
    for (const [name, root, outcome] of cases) {
      const { wake, woken } = setup({ root });
      assert.deepEqual(await wake.observe([work()]), [outcome], name);
      assert.equal(woken.length, 0, name);
    }
  });

  it("skips agents this device doesn't run", async () => {
    const { wake, woken } = setup({ key: undefined });
    assert.deepEqual(await wake.observe([work()]), ["not running here"]);
    assert.equal(woken.length, 0);
  });

  it("keeps a failed wake from breaking later checks", async () => {
    let calls = 0;
    const wake = createTitleWake({
      since: 0,
      readRoot: async () => rootEvent(),
      readTitle: async () => "untitled",
      agentKey: () => "k",
      wake: async () => {
        calls++;
        throw new Error("queue full");
      },
    });
    const warn = console.warn;
    console.warn = () => {};
    try {
      assert.deepEqual(await wake.observe([work()]), ["failed"]);
    } finally {
      console.warn = warn;
    }
    assert.equal(calls, 1);
  });
});

describe("relayTitleState", () => {
  const relay = (events: readonly NostrEvent[] | Error, channels = [CH], status = "ready") =>
    ({
      snapshot: () => ({
        status,
        generation: 1,
        session: {
          snapshotRead: async () => {
            if (events instanceof Error) throw events;
            return events;
          },
          channels: { list: () => ({ status: "ready", channels: channels.map((id) => ({ id })) }) },
        },
      }),
      subscribe: () => () => {},
    }) as unknown as RelayData;
  const head = async (op: "create" | "delete") =>
    ({
      ...(op === "create"
        ? await titleRevision(CH, ROOT, { op: "create" }, "Some title")
        : await titleRevision(CH, ROOT, { op: "delete", prev: "x" })),
      id: "h",
      pubkey: "p",
    }) as NostrEvent;

  it("reads titled, untitled and cleared heads", async () => {
    assert.equal(await relayTitleState(relay([await head("create")]))(CH, ROOT), "titled");
    assert.equal(await relayTitleState(relay([]))(CH, ROOT), "untitled");
    assert.equal(await relayTitleState(relay([await head("delete")]))(CH, ROOT), "untitled");
  });

  it("decides nothing when another record squats the thread's slot", async () => {
    const real = await head("create");
    const squatter = {
      ...real,
      tags: real.tags.map(([k, v]) => (k === "type" ? [k, "buzz.task"] : [k ?? "", v ?? ""])),
    };
    assert.equal(await relayTitleState(relay([squatter]))(CH, ROOT), undefined);
  });

  it("decides nothing outside the person's channels or before the relay is ready", async () => {
    assert.equal(await relayTitleState(relay([], ["other"]))(CH, ROOT), undefined);
    assert.equal(await relayTitleState(relay([], [CH], "connecting"))(CH, ROOT), undefined);
    await assert.rejects(relayTitleState(relay(new Error("down")))(CH, ROOT));
  });
});

describe("deliverWake", () => {
  const request = { channel: CH, root: ROOT, text: "name it" };
  /** A title store whose contents the test changes while a wake is queued. */
  function store() {
    let titles: Map<string, { title: string }> | undefined;
    let subscribers = 0;
    const titleStore = {
      snapshot: () => ({ titles }),
      subscribe: () => {
        subscribers++;
        return () => void subscribers--;
      },
      get: () => titles?.get("t"),
    } as unknown as TitleStore;
    return {
      titleStore,
      subscribers: () => subscribers,
      load: (title?: string) => void (titles = new Map(title ? [["t", { title }]] : [])),
    };
  }
  /** A host whose guarded wake runs `during` while queued, then asks `current`. */
  const host = (during: () => void) => {
    const calls: unknown[] = [];
    return {
      calls,
      agents: {
        supportsGuardedWake: true as const,
        async wake(agent: string, wake: unknown, options?: { current: () => boolean }) {
          calls.push({ agent, wake });
          during();
          return options!.current()
            ? { status: "delivered" }
            : { status: "dropped", reason: "stale" };
        },
      },
    };
  };

  it("drops the wake when the thread is named while it is queued", async () => {
    const titles = store();
    const { agents } = host(() => {
      assert.equal(titles.subscribers(), 1, "titles are followed until delivery");
      titles.load("Named meanwhile");
    });
    assert.deepEqual(await deliverWake(agents, titles.titleStore, "k", request), {
      status: "dropped",
      reason: "stale",
    });
    assert.equal(titles.subscribers(), 0, "and no longer after");
  });

  it("delivers while the thread stays untitled or the titles haven't loaded", async () => {
    for (const loaded of [true, false]) {
      const titles = store();
      const { agents, calls } = host(() => loaded && titles.load());
      assert.deepEqual(await deliverWake(agents, titles.titleStore, "k", request), {
        status: "delivered",
      });
      assert.deepEqual(calls, [{ agent: "k", wake: request }]);
    }
  });

  it("stops following titles when the wake fails", async () => {
    const titles = store();
    const agents = {
      supportsGuardedWake: true as const,
      wake: async () => {
        throw new Error("queue full");
      },
    };
    await assert.rejects(deliverWake(agents, titles.titleStore, "k", request));
    assert.equal(titles.subscribers(), 0);
  });

  it("wakes without a guard on older hosts", async () => {
    const titles = store();
    const calls: unknown[][] = [];
    await deliverWake({ wake: (...args: unknown[]) => void calls.push(args) }, titles.titleStore, "k", request);
    assert.deepEqual(calls, [["k", request]]);
    assert.equal(titles.subscribers(), 0);
  });
});
