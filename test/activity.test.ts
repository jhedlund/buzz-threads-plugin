import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";
import type { NostrEvent, RelaySession } from "../src/host.ts";
import { activityStore, disposeStores, titleStore } from "../src/stores.ts";
import { activityKey, readActivity } from "../src/titles.ts";

const A = "a".repeat(64);
const B = "b".repeat(64);
const CH = "11111111-1111-4111-8111-111111111111";
const reply = (root: string, id: string, at: number): NostrEvent => ({
  id, pubkey: "f".repeat(64), kind: 9, created_at: at, content: "", tags: [["h", CH], ["e", root, "", "reply"]],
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
