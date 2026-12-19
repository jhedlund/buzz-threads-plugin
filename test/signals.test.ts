import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { namedCounts, relativeTime, workingByThread } from "../src/signals.ts";
import { activityKey } from "../src/titles.ts";

// Local midday, clear of time-zone and day-boundary edges.
const NOW = new Date(2026, 11, 2, 12).getTime();
const ago = (s: number) => Math.floor(NOW / 1000) - s;
const at = (y: number, m: number, d: number) => Math.floor(new Date(y, m, d, 12).getTime() / 1000);

describe("namedCounts", () => {
  it("counts only named threads", () => {
    const titles = new Set(["a", "b"]);
    assert.deepEqual(namedCounts(titles, ["a", "x"], ["a", "b", "y"]), { busy: 1, unread: 2 });
  });
  it("is zero while titles load, so the badge can still show background work", () => {
    assert.deepEqual(namedCounts(undefined, ["a"], ["b"]), { busy: 0, unread: 0 });
  });
});

describe("relativeTime", () => {
  it("counts up in short units for the first week", () => {
    assert.equal(relativeTime(ago(30), NOW, "en-US"), "now");
    assert.equal(relativeTime(ago(5 * 60), NOW, "en-US"), "5m");
    assert.equal(relativeTime(ago(6 * 3600), NOW, "en-US"), "6h");
    assert.equal(relativeTime(ago(2 * 86400), NOW, "en-US"), "2d");
    assert.equal(relativeTime(ago(7 * 86400 - 1), NOW, "en-US"), "6d");
  });

  it("treats a future time as now", () => {
    assert.equal(relativeTime(ago(-120), NOW, "en-US"), "now");
  });

  it("shows a month and day after a week, with the year only when it differs", () => {
    assert.equal(relativeTime(at(2026, 10, 20), NOW, "en-US"), "Nov 20");
    assert.equal(relativeTime(at(2025, 11, 20), NOW, "en-US"), "Dec 20, 2025");
  });
});

describe("workingByThread", () => {
  const A = "a".repeat(64);
  const turn = (over: object) => ({ agent: A, channelId: "ch", state: "working", ...over });
  const roots = (snapshot: Parameters<typeof workingByThread>[0]) =>
    [...workingByThread(snapshot).keys()].sort();

  it("files a remote turn under the thread its request names", () => {
    const snapshot = {
      status: "listening",
      turns: [turn({ requests: [{ messageId: "m", threadRootId: "r1" }] })],
      typing: [],
    };
    assert.deepEqual(roots(snapshot), [activityKey("ch", "r1")]);
  });

  it("files a turn under its own root and each request's, once each", () => {
    const snapshot = {
      status: "listening",
      turns: [
        turn({
          threadRootId: "r1",
          requests: [
            { messageId: "m1", threadRootId: "r1" },
            { messageId: "m2", threadRootId: "r2" },
          ],
        }),
      ],
      typing: [],
    };
    assert.deepEqual(roots(snapshot), [activityKey("ch", "r1"), activityKey("ch", "r2")].sort());
    assert.deepEqual(workingByThread(snapshot).get(activityKey("ch", "r1"))?.agents, [A]);
  });

  it("ignores relay turns until the session is listening, and ended turns", () => {
    const requests = [{ messageId: "m", threadRootId: "r1" }];
    assert.deepEqual(roots({ status: "disabled", turns: [turn({ requests })], typing: [] }), []);
    assert.deepEqual(
      roots({ status: "listening", turns: [turn({ requests, state: "ended" })], typing: [] }),
      [],
    );
  });

  it("lets a local row decide that agent's state in that channel", () => {
    const snapshot = {
      status: "listening",
      local: [{ agent: A, channelId: "ch", messageId: "m0", threadRootId: "r1", state: "idle" }],
      turns: [turn({ requests: [{ messageId: "m", threadRootId: "r2" }] })],
      typing: [],
    };
    assert.deepEqual(roots(snapshot), []);
  });

  describe("typing pulses", () => {
    const H = "b".repeat(64);
    const isAgent = (pubkey: string) => pubkey === A;
    const quiet = { status: "disabled", turns: [], typing: [] };

    it("count a known agent's pulse in a thread, never a person's", () => {
      const typing = [
        { channelId: "ch", threadRootId: "r1", pubkey: A },
        { channelId: "ch", threadRootId: "r2", pubkey: H },
      ];
      const working = workingByThread(quiet, typing, isAgent);
      assert.deepEqual([...working.keys()], [activityKey("ch", "r1")]);
      assert.deepEqual(working.get(activityKey("ch", "r1"))?.agents, [A]);
    });

    it("count only with a thread root, and only when told who agents are", () => {
      const typing = [{ channelId: "ch", pubkey: A }];
      assert.deepEqual([...workingByThread(quiet, typing, isAgent).keys()], []);
      const threaded = [{ channelId: "ch", threadRootId: "r1", pubkey: A }];
      assert.deepEqual([...workingByThread(quiet, threaded).keys()], []);
    });

    it("yield to a local row for that agent in the channel", () => {
      const snapshot = {
        ...quiet,
        local: [{ agent: A, channelId: "ch", messageId: "m0", threadRootId: "r1", state: "idle" }],
      };
      const typing = [{ channelId: "ch", threadRootId: "r1", pubkey: A }];
      assert.deepEqual([...workingByThread(snapshot, typing, isAgent).keys()], []);
    });

    it("yield to a relay turn that already decides the agent in that thread", () => {
      const snapshot = {
        status: "listening",
        turns: [turn({ state: "ended", requests: [{ messageId: "m", threadRootId: "r1" }] })],
        typing: [
          { agent: A, channelId: "ch", threadRootId: "r1", startedAt: 5 },
          { agent: A, channelId: "ch", threadRootId: "r3", startedAt: 7 },
        ],
      };
      const typing = [
        { channelId: "ch", threadRootId: "r1", pubkey: A },
        { channelId: "ch", threadRootId: "r2", pubkey: A },
      ];
      const working = workingByThread(snapshot, typing, isAgent);
      assert.deepEqual([...working.keys()].sort(), [activityKey("ch", "r2"), activityKey("ch", "r3")].sort());
      // An activity pulse still carries its start where no turn decides.
      assert.equal(working.get(activityKey("ch", "r3"))?.startedAt, 7);
    });

    it("let an activity pulse time a working turn in the same thread", () => {
      const snapshot = {
        status: "listening",
        turns: [turn({ requests: [{ messageId: "m", threadRootId: "r1" }] })],
        typing: [{ agent: A, channelId: "ch", threadRootId: "r1", startedAt: 7 }],
      };
      assert.deepEqual(workingByThread(snapshot).get(activityKey("ch", "r1")), {
        agents: [A],
        startedAt: 7,
      });
    });
  });
});
