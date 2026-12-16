// Vectors match buzz-app's src/features/messages/thread-titles.test.ts
// (threads branch, 0069e815), so titles written here and there agree.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { EventTemplate, NostrEvent, RelayWriter } from "../src/host.ts";
import {
  FOREIGN_TITLE_RECORD,
  isTitleRecord,
  normalizeTitle,
  parseTitle,
  planTitle,
  readTitles,
  threadLink,
  TitleConflict,
  threadTitleId,
  titleRevision,
  writeTitle,
} from "../src/titles.ts";

const ROOT = "a".repeat(64);
const ROOT_ID = "0d943738-f875-5089-91fe-135fe16d0f72";
const CHANNEL = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const signal = () => new AbortController().signal;

const event = (
  id: string,
  tags: string[][],
  content = "",
  pubkey = "p",
): NostrEvent => ({ id, pubkey, kind: 45010, created_at: 100, content, tags });
async function titleEvent(
  id: string,
  title: string,
  { root = ROOT, channel = CHANNEL } = {},
) {
  const t = await titleRevision(channel, root, { op: "create" }, title);
  return event(id, t.tags, title);
}

describe("convention", () => {
  it("derives the same d as the SDK, whatever the root's case", async () => {
    assert.equal(await threadTitleId(ROOT), ROOT_ID);
    assert.equal(await threadTitleId(ROOT.toUpperCase()), ROOT_ID);
  });

  it("builds a canonical thread link that opens the thread, lowercasing the root", () => {
    assert.equal(
      threadLink(CHANNEL, ROOT),
      `buzz://message?channel=${CHANNEL}&id=${ROOT}&thread=${ROOT}`,
    );
    assert.equal(
      threadLink(CHANNEL, ROOT.toUpperCase()),
      `buzz://message?channel=${CHANNEL}&id=${ROOT}&thread=${ROOT}`,
    );
  });

  it("trims titles, treats blank as clearing and bounds UTF-8 bytes", () => {
    assert.equal(normalizeTitle("  Spaced  "), "Spaced");
    assert.equal(normalizeTitle("   "), undefined);
    assert.equal(normalizeTitle("é".repeat(256)), "é".repeat(256));
    assert.throws(() => normalizeTitle("é".repeat(257)), /512 bytes/);
    assert.equal(normalizeTitle(" Launch\n\tplan\u202e "), "Launch plan");
    assert.equal(normalizeTitle("\u2066\u200f"), undefined);
  });

  it("plans the SDK's lifecycle", () => {
    const live = { id: "h", deleted: false, title: "x" };
    const gone = { id: "h", deleted: true };
    assert.deepEqual(planTitle(undefined, "x"), { op: "create" });
    assert.deepEqual(planTitle(undefined), { op: "unchanged" });
    assert.deepEqual(planTitle(live, "x"), { op: "unchanged" });
    assert.deepEqual(planTitle(live, "y"), { op: "update", prev: "h" });
    assert.deepEqual(planTitle(live), { op: "delete", prev: "h" });
    assert.deepEqual(planTitle(gone, "y"), { op: "restore", prev: "h" });
    assert.deepEqual(planTitle(gone), { op: "unchanged" });
  });

  it("builds revisions with the SDK's tags and content", async () => {
    const prev = "b".repeat(64);
    const base = [
      ["ar", "1"],
      ["d", ROOT_ID],
      ["h", CHANNEL],
      ["type", "buzz.thread-title"],
    ];
    const created = await titleRevision(
      CHANNEL,
      ROOT.toUpperCase(),
      { op: "create" },
      "Release",
    );
    assert.equal(created.kind, 45010);
    assert.equal(created.content, "Release");
    assert.deepEqual(created.tags, [
      ...base,
      ["op", "create"],
      ["root", ROOT],
      ["title", "Release"],
    ]);
    for (const op of ["update", "restore"] as const) {
      const t = await titleRevision(CHANNEL, ROOT, { op, prev }, "Renamed");
      assert.deepEqual(t.tags, [
        ...base,
        ["op", op],
        ["root", ROOT],
        ["prev", prev],
        ["title", "Renamed"],
      ]);
    }
    const cleared = await titleRevision(CHANNEL, ROOT, { op: "delete", prev });
    assert.equal(cleared.content, "");
    assert.deepEqual(cleared.tags, [
      ...base,
      ["op", "delete"],
      ["root", ROOT],
      ["prev", prev],
    ]);
    await assert.rejects(
      titleRevision(CHANNEL, ROOT, { op: "update", prev }),
      /title is required/,
    );
    assert.equal(parseTitle(event("x", cleared.tags)), undefined);
  });

  it("parses live titles only", async () => {
    assert.deepEqual(parseTitle(await titleEvent("e1", "Release")), {
      title: "Release",
      channel: CHANNEL,
      root: ROOT,
      revision: "e1",
      updatedAt: 100,
    });
    assert.equal(
      parseTitle(
        event("e2", [
          ["type", "buzz.task"],
          ["title", "x"],
          ["h", CHANNEL],
          ["root", ROOT],
        ]),
      ),
      undefined,
    );
  });

  it("makes another writer's title safe to show", async () => {
    const shown = async (title: string) =>
      parseTitle(await titleEvent("e1", title))?.title;
    assert.equal(
      await shown("Launch\r\n\n plan\u0000\u2028done"),
      "Launch plan done",
    );
    assert.equal(await shown("\u202eevil\u202c \u2067x\u2069\u200e\u061c"), "evil x");
    assert.equal(await shown("👩‍💻 plan"), "👩‍💻 plan");
    assert.equal(await shown(`${"a".repeat(511)}😀tail`), "a".repeat(511));
    assert.equal(await shown("é".repeat(300)), "é".repeat(256));
    assert.equal(await shown("\u202e\n\u2066 "), undefined);
  });
});

describe("reads", () => {
  it("keeps only titles whose d derives from their root, in channels asked for", async () => {
    const good = await titleEvent("e1", "Good");
    const forged = event(
      "e2",
      good.tags.map(([k, v]) => (k === "d" ? ["d", OTHER] : [k ?? "", v ?? ""])),
      "Forged",
    );
    const elsewhere = await titleEvent("e3", "Elsewhere", {
      root: "c".repeat(64),
      channel: OTHER,
    });
    const asked: unknown[] = [];
    const result = await readTitles(
      async (filters) => {
        asked.push(filters[0]);
        return [good, forged, elsewhere];
      },
      [CHANNEL],
      signal(),
    );
    assert.deepEqual(
      result.titles.map((t) => t.revision),
      ["e1"],
    );
    assert.equal(result.partial, false);
    assert.deepEqual((asked[0] as Record<string, unknown>)["#type"], [
      "buzz.thread-title",
    ]);
  });
});

describe("paged reads", () => {
  /** `n` distinct titles in CHANNEL, newest first, as the relay orders them. */
  const many = (n: number) =>
    Promise.all(
      Array.from({ length: n }, (_, i) =>
        titleEvent(`r${i}`, `Title ${i}`, {
          root: i.toString(16).padStart(64, "0"),
        }),
      ),
    );
  /** A reader over `rows` that honours limit and offset, logging each filter. */
  const pager = (rows: readonly NostrEvent[], asked: Record<string, unknown>[]) =>
    async (filters: readonly Record<string, unknown>[]) => {
      const f = filters[0] as { limit: number; offset?: number };
      asked.push(filters[0] as Record<string, unknown>);
      const from = f.offset ?? 0;
      return rows.slice(from, from + f.limit);
    };

  it("reads past the first full page until a short one", async () => {
    const rows = await many(1003);
    const asked: Record<string, unknown>[] = [];
    const result = await readTitles(pager(rows, asked), [CHANNEL], signal());
    assert.equal(result.titles.length, 1003);
    assert.ok(result.titles.some((t) => t.revision === "r1002"));
    assert.equal(result.partial, false);
    assert.deepEqual(
      asked.map((f) => f.offset),
      [undefined, 499, 998],
    );
    assert.ok(asked.every((f) => f.limit === 500));
  });

  it("stops after an exactly full last page with one empty read", async () => {
    const asked: Record<string, unknown>[] = [];
    const result = await readTitles(
      pager(await many(500), asked),
      [CHANNEL],
      signal(),
    );
    assert.equal(result.titles.length, 500);
    assert.equal(result.partial, false);
    assert.equal(asked.length, 2);
  });

  it("keeps a record a shifted page repeats only once", async () => {
    const rows = await many(600);
    let reads = 0;
    const result = await readTitles(
      async (filters) => {
        const f = filters[0] as { limit: number; offset?: number };
        // A title written between reads pushes every row down by one.
        const from = (f.offset ?? 0) - (reads++ ? 1 : 0);
        return rows.slice(from, from + f.limit);
      },
      [CHANNEL],
      signal(),
    );
    assert.equal(result.titles.length, 600);
  });

  it("reports partial when the relay's offset cap stops the read", async () => {
    const full = await many(500);
    const asked: Record<string, unknown>[] = [];
    const result = await readTitles(
      async (filters) => {
        asked.push(filters[0] as Record<string, unknown>);
        return full;
      },
      [CHANNEL],
      signal(),
    );
    assert.equal(result.partial, true);
    assert.equal(asked.at(-1)?.offset, 20 * 499);
    assert.ok(asked.every((f) => ((f.offset as number) ?? 0) <= 10_000));
  });

  it("restarts the batch when a deletion pulls another channel's title past a page", async () => {
    // 500 titles in CHANNEL then one in OTHER, newest first; CHANNEL's
    // newest is cleared after the first page, so OTHER's moves up a row.
    const rows = [
      ...(await many(500)),
      await titleEvent("b", "Other channel", {
        root: "b".repeat(64),
        channel: OTHER,
      }),
    ];
    let live = rows;
    const asked: Record<string, unknown>[] = [];
    const result = await readTitles(
      async (filters) => {
        const f = filters[0] as { limit: number; offset?: number };
        asked.push(filters[0] as Record<string, unknown>);
        const page = live.slice(f.offset ?? 0, (f.offset ?? 0) + f.limit);
        if (asked.length === 1) live = rows.slice(1);
        return page;
      },
      [CHANNEL, OTHER],
      signal(),
    );
    assert.ok(result.titles.some((t) => t.revision === "b"));
    assert.ok(!result.titles.some((t) => t.revision === "r0"));
    assert.equal(result.titles.length, 500);
    assert.equal(result.partial, false);
  });

  it("gives up as partial when the batch never holds still", async () => {
    const rows = await many(1200);
    let reads = 0;
    const result = await readTitles(
      async (filters) => {
        const f = filters[0] as { limit: number; offset?: number };
        // Every read sees one more head deleted from the top.
        const live = rows.slice(reads++);
        return live.slice(f.offset ?? 0, (f.offset ?? 0) + f.limit);
      },
      [CHANNEL],
      signal(),
    );
    assert.equal(result.partial, true);
    assert.ok(reads <= 2 * 4);
  });
});

/** Records squatting ROOT's title slot in CHANNEL: its `d`, but not a
 * title of ROOT there. */
async function squatters() {
  const good = await titleEvent("s0", "Real");
  const swap = (key: string, value: string) =>
    event(
      `s-${key}`,
      good.tags.map(([k, v]) => (k === key ? [k, value] : [k ?? "", v ?? ""])),
      "Squatter",
    );
  return [
    swap("type", "buzz.task"),
    swap("root", "c".repeat(64)),
    swap("h", OTHER),
    swap("d", OTHER),
    { ...good, id: "s-kind", kind: 9 },
  ];
}

describe("identity", () => {
  it("accepts a canonical title record, whatever the root's case", async () => {
    const good = await titleEvent("e1", "Good");
    assert.equal(await isTitleRecord(good, CHANNEL, ROOT), true);
    assert.equal(await isTitleRecord(good, CHANNEL, ROOT.toUpperCase()), true);
  });

  it("rejects a record with the wrong kind, type, channel, root or d", async () => {
    for (const record of await squatters())
      assert.equal(await isTitleRecord(record, CHANNEL, ROOT), false, record.id);
  });

  it("won't write over a record squatting the thread's slot", async () => {
    // A record under another `d` isn't in the slot; the `#d` read drops it.
    for (const record of (await squatters()).filter((r) => r.id !== "s-d")) {
      const relay = fakeRelay(record);
      await assert.rejects(
        writeTitle(relay.read, relay.writer, { channel: CHANNEL, root: ROOT }, "Mine", signal()),
        (error: Error) =>
          !(error instanceof TitleConflict) && error.message === FOREIGN_TITLE_RECORD,
        record.id,
      );
      assert.equal(relay.published.length, 0, record.id);
    }
  });
});

/** A relay holding one title head, enforcing `prev` as the relay does. */
function fakeRelay(initial?: NostrEvent) {
  let head = initial;
  let n = 0;
  const published: NostrEvent[] = [];
  const read = async () => (head ? [head] : []);
  const writer: RelayWriter = {
    async sign(t: EventTemplate) {
      return { ...t, id: `rev${++n}`, pubkey: "owner" };
    },
    async publish(e: NostrEvent) {
      const prev = e.tags.find((t) => t[0] === "prev")?.[1];
      if (prev !== head?.id)
        throw Object.assign(new Error("rejected"), {
          reason: "conflict: the relay state changed; reload before writing again",
        });
      head = e;
      published.push(e);
    },
  };
  return { read, writer, published, head: () => head };
}

describe("writes", () => {
  it("renames and clears a title another author created", async () => {
    const agentTitle = event(
      "agent1",
      (await titleRevision(CHANNEL, ROOT, { op: "create" }, "By agent")).tags,
      "By agent",
      "agentpubkey",
    );
    const relay = fakeRelay(agentTitle);
    const renamed = await writeTitle(
      relay.read,
      relay.writer,
      { channel: CHANNEL, root: ROOT, revision: "agent1" },
      "By owner",
      signal(),
    );
    assert.equal(relay.head()?.tags.find((t) => t[0] === "prev")?.[1], "agent1");
    assert.equal(relay.head()?.pubkey, "owner");
    assert.equal(parseTitle(relay.head()!)?.title, "By owner");
    const cleared = await writeTitle(
      relay.read,
      relay.writer,
      { channel: CHANNEL, root: ROOT, revision: renamed },
      undefined,
      signal(),
    );
    assert.equal(cleared, undefined);
    assert.equal(relay.head()?.tags.find((t) => t[0] === "op")?.[1], "delete");
  });

  it("restores a cleared title, and creates on an untitled thread", async () => {
    const relay = fakeRelay();
    const first = await writeTitle(
      relay.read,
      relay.writer,
      { channel: CHANNEL, root: ROOT },
      "One",
      signal(),
    );
    await writeTitle(
      relay.read,
      relay.writer,
      { channel: CHANNEL, root: ROOT, revision: first },
      undefined,
      signal(),
    );
    await writeTitle(
      relay.read,
      relay.writer,
      { channel: CHANNEL, root: ROOT },
      "Two",
      signal(),
    );
    assert.deepEqual(
      relay.published.map((e) => e.tags.find((t) => t[0] === "op")?.[1]),
      ["create", "delete", "restore"],
    );
  });

  it("refuses when the head moved since it was seen", async () => {
    const relay = fakeRelay(await titleEvent("newer", "Newer"));
    await assert.rejects(
      writeTitle(
        relay.read,
        relay.writer,
        { channel: CHANNEL, root: ROOT, revision: "older" },
        "Mine",
        signal(),
      ),
      TitleConflict,
    );
    assert.equal(relay.published.length, 0);
  });

  it("turns the relay's conflict refusal into TitleConflict", async () => {
    const relay = fakeRelay();
    // The head moves between the read and the publish: the relay refuses.
    const racing: RelayWriter = {
      sign: relay.writer.sign,
      async publish() {
        throw Object.assign(new Error("rejected"), {
          reason: "conflict: the relay state changed; reload before writing again",
        });
      },
    };
    await assert.rejects(
      writeTitle(relay.read, racing, { channel: CHANNEL, root: ROOT }, "Mine", signal()),
      TitleConflict,
    );
  });

  it("surfaces other refusals as they are", async () => {
    const relay = fakeRelay();
    const refusing: RelayWriter = {
      sign: relay.writer.sign,
      async publish() {
        throw Object.assign(new Error("rejected"), { reason: "restricted: not a member" });
      },
    };
    await assert.rejects(
      writeTitle(relay.read, refusing, { channel: CHANNEL, root: ROOT }, "Mine", signal()),
      (error: Error) => !(error instanceof TitleConflict) && /restricted/.test(error.message),
    );
  });
});
