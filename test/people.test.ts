import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";
import type { NostrEvent } from "../src/host.ts";
import {
  agentsAmong,
  awaitingReview,
  createDirectory,
  profileIsAgent,
  setLocalAgents,
} from "../src/people.ts";

const AGENT = "a".repeat(64);
const PERSON = "b".repeat(64);
const OWNER = "c".repeat(64);
const VIEWER = "d".repeat(64);
const profile = (
  pubkey: string,
  at: number,
  extra: Partial<NostrEvent> = {},
): NostrEvent => ({
  id: `${pubkey.slice(0, 4)}${at}`,
  pubkey,
  kind: 0,
  created_at: at,
  content: "{}",
  tags: [],
  ...extra,
});
const attested = (pubkey: string, at: number) =>
  profile(pubkey, at, { tags: [["auth", OWNER, "conditions", "e".repeat(128)]] });
const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

describe("profileIsAgent", () => {
  it("takes an owner attestation or an is_agent flag, as the host does", () => {
    assert.equal(profileIsAgent(attested(AGENT, 1)), true);
    assert.equal(profileIsAgent(profile(AGENT, 1, { content: '{"is_agent":true}' })), true);
    assert.equal(profileIsAgent(profile(AGENT, 1, { content: '{"isAgent":true}' })), true);
  });

  it("is false for a plain profile, a malformed auth tag or bad JSON", () => {
    assert.equal(profileIsAgent(profile(PERSON, 1, { content: '{"name":"Jeff"}' })), false);
    assert.equal(profileIsAgent(profile(PERSON, 1, { tags: [["auth", OWNER, "x", "short"]] })), false);
    assert.equal(profileIsAgent(profile(PERSON, 1, { tags: [["auth", OWNER, "x"]] })), false);
    assert.equal(profileIsAgent(profile(PERSON, 1, { content: '{"is_agent":"true"}' })), false);
    assert.equal(profileIsAgent(profile(PERSON, 1, { content: "{nope" })), false);
  });
});

describe("agentsAmong", () => {
  it("decides by each author's newest profile; no profile is a person", () => {
    const found = agentsAmong(
      [AGENT, PERSON, OWNER],
      [profile(AGENT, 1), attested(AGENT, 5), attested(PERSON, 1), profile(PERSON, 9)],
    );
    assert.deepEqual(Object.fromEntries(found), { [AGENT]: true, [PERSON]: false, [OWNER]: false });
  });
});

describe("awaitingReview", () => {
  const isAgent = (p: string) => (p === AGENT ? true : p === PERSON ? false : undefined);
  it("is on when only agents wrote the newest second", () => {
    assert.equal(awaitingReview([AGENT], VIEWER, isAgent), true);
  });
  it("is off once a person, or the viewer, shares that second", () => {
    assert.equal(awaitingReview([AGENT, PERSON], VIEWER, isAgent), false);
    assert.equal(awaitingReview([AGENT, VIEWER], VIEWER, () => true), false, "the viewer is never an agent");
  });
  it("decides nothing with no authors or an author not known yet", () => {
    assert.equal(awaitingReview(undefined, VIEWER, isAgent), false);
    assert.equal(awaitingReview([], VIEWER, isAgent), false);
    assert.equal(awaitingReview([AGENT, OWNER], VIEWER, isAgent), false);
  });
});

describe("agent directory", () => {
  it("reads unknown authors once, in one batched read, and answers after", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    const filters: unknown[] = [];
    const directory = createDirectory({
      read: async (f) => {
        filters.push(f);
        return [attested(AGENT, 1), profile(PERSON, 1)];
      },
    });
    try {
      let changes = 0;
      directory.subscribe(() => changes++);
      directory.want([AGENT, PERSON]);
      directory.want([AGENT]);
      assert.equal(directory.isAgent(AGENT), undefined, "unknown until read");
      mock.timers.tick(100);
      await flush();
      assert.equal(filters.length, 1);
      assert.deepEqual((filters[0] as { authors: string[] }[])[0]!.authors, [AGENT, PERSON]);
      assert.equal(directory.isAgent(AGENT), true);
      assert.equal(directory.isAgent(PERSON), false);
      assert.equal(changes, 1);
      directory.want([AGENT, PERSON]);
      mock.timers.tick(100);
      await flush();
      assert.equal(filters.length, 1, "known authors are not read again");
    } finally {
      directory.dispose();
      mock.timers.reset();
    }
  });

  it("retries a failed read on its own while subscribed, without another want", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    let reads = 0;
    const directory = createDirectory(
      {
        read: async () => {
          reads++;
          if (reads === 1) throw new Error("timeout");
          return [attested(AGENT, 1)];
        },
      },
      () => 0.5,
    );
    const warn = mock.method(console, "warn", () => {});
    try {
      let changes = 0;
      directory.subscribe(() => changes++);
      directory.want([AGENT]);
      mock.timers.tick(100);
      await flush();
      assert.equal(directory.isAgent(AGENT), undefined);
      directory.want([AGENT]);
      mock.timers.tick(100);
      await flush();
      assert.equal(reads, 1, "a want while the retry is pending doesn't read early");
      mock.timers.tick(5_000);
      await flush();
      assert.equal(reads, 2, "the retry fires by itself");
      assert.equal(directory.isAgent(AGENT), true);
      assert.equal(changes, 1);
    } finally {
      warn.mock.restore();
      directory.dispose();
      mock.timers.reset();
    }
  });

  it("leaves a failed author for the next want when no one is listening", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    let reads = 0;
    const directory = createDirectory(
      {
        read: async () => {
          reads++;
          if (reads === 1) throw new Error("timeout");
          return [attested(AGENT, 1)];
        },
      },
      () => 0.5,
    );
    const warn = mock.method(console, "warn", () => {});
    try {
      directory.want([AGENT]);
      mock.timers.tick(100);
      await flush();
      mock.timers.tick(60_000);
      await flush();
      assert.equal(reads, 1, "no listener, no retry");
      directory.want([AGENT]);
      mock.timers.tick(100);
      await flush();
      assert.equal(reads, 2);
      assert.equal(directory.isAgent(AGENT), true);
    } finally {
      warn.mock.restore();
      directory.dispose();
      mock.timers.reset();
    }
  });

  it("counts this app's own agents without reading their profiles", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    let reads = 0;
    setLocalAgents(() => [AGENT]);
    const directory = createDirectory({
      read: async () => {
        reads++;
        return [];
      },
    });
    try {
      assert.equal(directory.isAgent(AGENT), true);
      directory.want([AGENT]);
      mock.timers.tick(100);
      await flush();
      assert.equal(reads, 0);
    } finally {
      setLocalAgents(() => []);
      directory.dispose();
      mock.timers.reset();
    }
  });
});
