import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { NostrEvent, RelayData } from "../src/host.ts";
import {
  createTitleNudge,
  newThreadOf,
  NUDGE_REASON,
  relayTitleState,
} from "../src/nudge.ts";
import { titleRevision } from "../src/titles.ts";

const ROOT = "a".repeat(64);
const OTHER = "b".repeat(64);
const CH = "11111111-1111-4111-8111-111111111111";
const ctx = { agent: "agent", session: "s1" };

/** The shape of buzz-app's Claude turn prompt (claude-code/prompt.ts). */
const prompt = ({ root = ROOT, event = ROOT, scope = "thread", mention = true } = {}) =>
  [
    "<context>",
    `Scope: ${scope}`,
    "Session scope: thread",
    `Channel: Buzz Dev (#${CH})`,
    ...(scope === "thread" ? [`Thread root: ${root}`] : []),
    "Use `read` with `channel` for recent messages if needed.",
    "IMPORTANT: This is a new top-level message.",
    "</context>",
    "",
    ...(mention ? ["<mention>", "This turn delivers a mention or DM to you.", "</mention>", ""] : []),
    "<buzz-event>",
    `{"id":"${event}","pubkey":"p","kind":9,"content":"@Engineer look at this"}`,
    "</buzz-event>",
  ].join("\n");

const send = (args: Record<string, unknown> = {}, tool = "mcp__buzz__send") => ({
  session_id: "s1",
  tool_name: tool,
  tool_input: { audience: "everyone", text: "hi", ...args },
});
const denied = (out: unknown) =>
  (out as { hookSpecificOutput?: { permissionDecision?: string } }).hookSpecificOutput
    ?.permissionDecision === "deny";

describe("newThreadOf", () => {
  it("finds a new top-level mention's channel and root", () => {
    assert.deepEqual(newThreadOf(prompt()), { channel: CH, root: ROOT });
  });
  it("ignores replies, channel-scoped turns and wakes without a mention", () => {
    assert.equal(newThreadOf(prompt({ event: OTHER })), undefined, "a reply in an existing thread");
    assert.equal(newThreadOf(prompt({ scope: "channel" })), undefined);
    assert.equal(newThreadOf(prompt({ mention: false })), undefined);
    assert.equal(newThreadOf("just text"), undefined);
  });
});

describe("title nudge", () => {
  const nudge = (state: "titled" | "untitled" | undefined | Error) => {
    const reads: unknown[] = [];
    const hooks = createTitleNudge(async (thread) => {
      reads.push(thread);
      if (state instanceof Error) throw state;
      return state;
    });
    return { hooks, reads };
  };

  it("sends the agent back once to name an untitled new thread", async () => {
    const { hooks, reads } = nudge("untitled");
    hooks.prompt({ session_id: "s1", prompt: prompt() }, ctx);
    const first = await hooks.tool(send(), ctx);
    assert.ok(denied(first));
    assert.match(JSON.stringify(first), /threads_title/);
    assert.equal(
      (first as { hookSpecificOutput: { permissionDecisionReason: string } }).hookSpecificOutput
        .permissionDecisionReason,
      NUDGE_REASON,
    );
    assert.deepEqual(reads, [{ channel: CH, root: ROOT }]);
    assert.deepEqual(await hooks.tool(send(), ctx), {}, "the retry goes through even if still untitled");
    assert.equal(reads.length, 1);
  });

  it("lets the message through when the thread is titled or the title can't be read", async () => {
    for (const state of ["titled", undefined, new Error("offline")] as const) {
      const { hooks } = nudge(state);
      hooks.prompt({ session_id: "s1", prompt: prompt() }, ctx);
      assert.deepEqual(await hooks.tool(send(), ctx), {}, String(state));
    }
  });

  it("covers subthread replies but not other tools or other channels", async () => {
    const { hooks, reads } = nudge("untitled");
    hooks.prompt({ session_id: "s1", prompt: prompt() }, ctx);
    assert.deepEqual(await hooks.tool({ session_id: "s1", tool_name: "Bash", tool_input: {} }, ctx), {});
    assert.deepEqual(await hooks.tool(send({ channel: "elsewhere" }), ctx), {});
    assert.equal(reads.length, 0);
    assert.ok(denied(await hooks.tool(send({ parent: ROOT }, "mcp__buzz__reply_in_subthread"), ctx)));
  });

  it("forgets the thread when the session's next turn isn't a new thread", async () => {
    const { hooks } = nudge("untitled");
    hooks.prompt({ session_id: "s1", prompt: prompt() }, ctx);
    hooks.prompt({ session_id: "s1", prompt: prompt({ event: OTHER }) }, ctx);
    assert.deepEqual(await hooks.tool(send(), ctx), {});
    assert.equal(hooks.pendingCount(), 0);
  });

  it("keeps sessions apart, falling back to the adapter's session id", async () => {
    const { hooks } = nudge("untitled");
    hooks.prompt({ prompt: prompt() }, { agent: "agent", session: "s2" });
    assert.deepEqual(await hooks.tool(send(), ctx), {}, "session s1 never had a new thread");
    assert.ok(denied(await hooks.tool({ ...send(), session_id: "" }, { agent: "agent", session: "s2" })));
  });

  it("remembers a bounded number of sessions", () => {
    const { hooks } = nudge("untitled");
    for (let i = 0; i < 250; i++) hooks.prompt({ session_id: `s${i}`, prompt: prompt() }, ctx);
    assert.equal(hooks.pendingCount(), 200);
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
  const thread = { channel: CH, root: ROOT };

  it("reads titled, untitled and cleared heads", async () => {
    assert.equal(await relayTitleState(relay([await head("create")]))(thread), "titled");
    assert.equal(await relayTitleState(relay([]))(thread), "untitled");
    assert.equal(await relayTitleState(relay([await head("delete")]))(thread), "untitled");
  });

  it("decides nothing outside the person's channels or before the relay is ready", async () => {
    assert.equal(await relayTitleState(relay([], ["other"]))(thread), undefined);
    assert.equal(await relayTitleState(relay([], [CH], "connecting"))(thread), undefined);
    await assert.rejects(relayTitleState(relay(new Error("down")))(thread));
  });
});
