import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runTitleTool, threadRootOf } from "../src/agent.ts";
import type { BuzzClient, EventTemplate, NostrEvent } from "../src/host.ts";
import { parseTitle, titleRevision } from "../src/titles.ts";

const ROOT = "a".repeat(64);
const REPLY = "b".repeat(64);
const CH = "11111111-1111-4111-8111-111111111111";
const AGENT = "c".repeat(64);

const message = (id: string, tags: string[][]): NostrEvent => ({
  id, pubkey: "p", kind: 9, created_at: 1, content: "", tags: [["h", CH], ...tags],
});

/** A client over one channel's messages and one title head, with the relay's
 * create/prev rules. */
function fakeClient(head?: NostrEvent) {
  let n = 0;
  const published: NostrEvent[] = [];
  const messages = [
    message(ROOT, []),
    message(REPLY, [["e", ROOT, "", "root"], ["e", ROOT, "", "reply"]]),
  ];
  const client: BuzzClient = {
    pubkey: AGENT,
    async query(filters) {
      const f = filters[0] as Record<string, unknown>;
      if (f.ids) return messages.filter((m) => (f.ids as string[]).includes(m.id));
      return head ? [head] : [];
    },
    async publish(t: EventTemplate) {
      const op = t.tags.find((x) => x[0] === "op")?.[1];
      const prev = t.tags.find((x) => x[0] === "prev")?.[1];
      if ((op === "create" && head) || (op !== "create" && prev !== head?.id))
        throw new Error("conflict: the relay state changed; reload before writing again");
      head = { ...t, id: `rev${++n}`, pubkey: AGENT };
      published.push(head);
      return head;
    },
  };
  return { client, published, head: () => head };
}
const titled = async (title: string, op: "create" | "delete" = "create") => {
  const t =
    op === "create"
      ? await titleRevision(CH, ROOT, { op: "create" }, title)
      : await titleRevision(CH, ROOT, { op: "delete", prev: "old" });
  return { ...t, id: "h1", pubkey: "owner" } as NostrEvent;
};

describe("threads_title", () => {
  it("resolves a reply to its thread root and channel", async () => {
    assert.equal(threadRootOf(message(REPLY, [["e", ROOT, "", "root"], ["e", ROOT, "", "reply"]])), ROOT);
    assert.equal(threadRootOf(message(ROOT, [["e", REPLY, "", "root"]])), ROOT, "a lone root marker is not a reply");
    const fake = fakeClient();
    await runTitleTool(fake.client, {}, { thread: REPLY, title: "Split-off work" });
    const title = parseTitle(fake.head()!);
    assert.equal(title?.root, ROOT);
    assert.equal(title?.channel, CH);
    assert.equal(fake.head()?.pubkey, AGENT);
  });

  it("defaults to the caller's thread, and refuses without one", async () => {
    const fake = fakeClient();
    await runTitleTool(fake.client, { channel: CH, root: ROOT }, { title: "Here" });
    assert.equal(parseTitle(fake.head()!)?.title, "Here");
    await assert.rejects(runTitleTool(fakeClient().client, { channel: CH }, { title: "x" }), /aren't working in a thread/);
    await assert.rejects(runTitleTool(fakeClient().client, {}, { thread: "nope", title: "x" }), /hex message id/);
  });

  it("reads the title without one", async () => {
    assert.equal(await runTitleTool(fakeClient(await titled("Live")).client, { channel: CH, root: ROOT }, {}), "Live");
    assert.equal(await runTitleTool(fakeClient().client, { channel: CH, root: ROOT }, {}), "No title.");
  });

  it("if_unset creates, leaves an existing title, and restores a cleared one", async () => {
    const fresh = fakeClient();
    await runTitleTool(fresh.client, { channel: CH, root: ROOT }, { title: "First", if_unset: true });
    assert.equal(fresh.published[0]?.tags.find((t) => t[0] === "op")?.[1], "create");

    const taken = fakeClient(await titled("Theirs"));
    assert.match(
      await runTitleTool(taken.client, { channel: CH, root: ROOT }, { title: "Mine", if_unset: true }),
      /Already titled: Theirs/,
    );
    assert.equal(taken.published.length, 0);

    const cleared = fakeClient(await titled("", "delete"));
    await runTitleTool(cleared.client, { channel: CH, root: ROOT }, { title: "Again", if_unset: true });
    const tags = Object.fromEntries(cleared.published[0]!.tags.map((t) => [t[0], t[1]]));
    assert.equal(tags.op, "restore");
    assert.equal(tags.prev, "h1");
  });

  it("neither reads nor writes through a record squatting the thread's slot", async () => {
    const real = await titled("Real");
    const otherRoot = {
      ...real,
      tags: real.tags.map(([k, v]) => (k === "root" ? [k, "d".repeat(64)] : [k ?? "", v ?? ""])),
    };
    const otherType = {
      ...real,
      tags: real.tags.map(([k, v]) => (k === "type" ? [k, "buzz.task"] : [k ?? "", v ?? ""])),
    };
    for (const squatter of [otherRoot, otherType]) {
      const fake = fakeClient(squatter);
      const ctx = { channel: CH, root: ROOT };
      await assert.rejects(runTitleTool(fake.client, ctx, {}), /Another record holds/);
      await assert.rejects(runTitleTool(fake.client, ctx, { title: "Mine" }), /Another record holds/);
      await assert.rejects(
        runTitleTool(fake.client, ctx, { title: "Mine", if_unset: true }),
        /Another record holds/,
      );
      assert.equal(fake.published.length, 0);
    }
  });

  it("renames over the current head with prev", async () => {
    const fake = fakeClient(await titled("Old"));
    await runTitleTool(fake.client, { channel: CH, root: ROOT }, { title: "New" });
    const tags = Object.fromEntries(fake.published[0]!.tags.map((t) => [t[0], t[1]]));
    assert.equal(tags.op, "update");
    assert.equal(tags.prev, "h1");
    assert.match(await runTitleTool(fake.client, { channel: CH, root: ROOT }, { title: "New" }), /Unchanged/);
  });

  it("refuses an empty or oversized title", async () => {
    await assert.rejects(runTitleTool(fakeClient().client, { channel: CH, root: ROOT }, { title: "  " }), /empty/);
    await assert.rejects(runTitleTool(fakeClient().client, { channel: CH, root: ROOT }, { title: "é".repeat(257) }), /512 bytes/);
  });
});
