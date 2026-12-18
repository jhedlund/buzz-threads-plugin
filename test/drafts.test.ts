import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { draftHasContent, threadDrafts } from "../src/drafts.ts";
import { activityKey } from "../src/titles.ts";

const SCOPE = "wss://relay.example:" + "f".repeat(64);
const CH = "11111111-1111-4111-8111-111111111111";
const ROOT = "a".repeat(64);
const OTHER = "b".repeat(64);

function fakeStore(entries: Record<string, string>) {
  const keys = Object.keys(entries);
  return {
    get length() {
      return keys.length;
    },
    key: (i: number) => keys[i] ?? null,
    getItem: (k: string) => entries[k] ?? null,
  };
}
const viewKey = (scope: string, key: string) => `buzz-view.v1:${JSON.stringify([scope, key])}`;
const doc = (text: string) => ({
  document: { version: 1, content: { type: "doc", content: [{ type: "paragraph", content: text ? [{ type: "text", text }] : [] }] } },
});

describe("draftHasContent", () => {
  it("counts text, a document with text, and attached cards", () => {
    assert.equal(draftHasContent("hi"), true);
    assert.equal(draftHasContent({ text: "hi" }), true);
    assert.equal(draftHasContent(doc("looks good")), true);
    const mention = { type: "token", attrs: { source: "@Engineer", recipient: { pubkey: "f".repeat(64) } } };
    assert.equal(
      draftHasContent({ document: { version: 1, content: { type: "doc", content: [{ type: "paragraph", content: [mention, { type: "text", text: " looks good" }] }] } } }),
      true,
      "a mention plus words is a draft",
    );
    const para = (node: unknown) => ({ document: { version: 1, content: { type: "doc", content: [{ type: "paragraph", content: [node] }] } } });
    assert.equal(
      draftHasContent(para({ type: "token", attrs: { source: "Spec doc", resource: { uri: "https://x", label: "Spec doc" } } })),
      true,
      "a link alone is a reply",
    );
    assert.equal(draftHasContent(para({ type: "token", attrs: { source: "#general", semantic: { kind: "channel" } } })), true);
    assert.equal(draftHasContent(para({ type: "markdown_image", attrs: { source: "![x](y)" } })), true);
    assert.equal(
      draftHasContent(para({ type: "token", attrs: { source: "@Hon", pending: { id: "1", name: "Honey" } } })),
      false,
      "a mention still resolving is a mention",
    );
    assert.equal(draftHasContent({ forward: { id: "x" } }), true);
    assert.equal(draftHasContent({ gifs: [{}] }), true);
  });
  it("ignores blank text, an empty document, and junk", () => {
    assert.equal(draftHasContent("  "), false);
    assert.equal(draftHasContent({ text: " \n" }), false);
    assert.equal(draftHasContent(doc("")), false);
    assert.equal(draftHasContent(doc("   ")), false);
    assert.equal(
      draftHasContent({ document: { version: 1, content: { type: "doc", content: [{ type: "token", attrs: { source: " " } }] } } }),
      false,
    );
    assert.equal(
      draftHasContent({ document: { version: 1, content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "token", attrs: { source: "@Engineer", recipient: { pubkey: "f".repeat(64) } } }, { type: "text", text: " " }] }] } } }),
      false,
      "the prefilled mention alone isn't a draft",
    );
    assert.equal(
      draftHasContent({ text: "@Engineer ", recipients: [{ pubkey: "f".repeat(64), start: 0, end: 9 }] }),
      false,
      "nor is an older draft that only addresses someone",
    );
    assert.equal(
      draftHasContent({ text: "@Engineer ship it", recipients: [{ pubkey: "f".repeat(64), start: 0, end: 9 }] }),
      true,
    );
    assert.equal(draftHasContent(null), false);
    assert.equal(draftHasContent(42), false);
    assert.equal(draftHasContent({ gifs: [], chatCards: [] }), false);
  });
});

describe("threadDrafts", () => {
  it("finds thread and subthread drafts in this scope only", () => {
    const store = fakeStore({
      [viewKey(SCOPE, `draft:${CH}:thread:${ROOT}`)]: JSON.stringify(doc("half a reply")),
      [viewKey(SCOPE, `draft:${CH}:thread:${OTHER}:subthread:${"c".repeat(64)}`)]: JSON.stringify("sub"),
      [viewKey(SCOPE, `draft:${CH}`)]: JSON.stringify("channel-level, not a thread"),
      [viewKey("other-scope", `draft:${CH}:thread:${"d".repeat(64)}`)]: JSON.stringify("elsewhere"),
      [viewKey(SCOPE, `draft:${CH}:thread:${"e".repeat(64)}`)]: JSON.stringify(doc("")),
      [viewKey(SCOPE, `draft:${CH}:thread:${"9".repeat(64)}`)]: "{not json",
      "buzz-view.v1:not json": "x",
      "unrelated": "x",
    });
    assert.deepEqual(
      [...threadDrafts(SCOPE, store)].sort(),
      [activityKey(CH, ROOT), activityKey(CH, OTHER)].sort(),
    );
  });
  it("survives a store that throws", () => {
    const throwing = {
      get length(): number {
        throw new Error("blocked");
      },
      key: () => null,
      getItem: () => null,
    };
    assert.equal(threadDrafts(SCOPE, throwing).size, 0);
    assert.equal(threadDrafts(SCOPE, undefined).size, 0);
  });
});
