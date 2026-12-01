import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readCache, writeCache } from "../src/cache.ts";

const fakeStore = () => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
};
const title = (root: string, updatedAt: number) => ({
  title: `T ${root}`,
  channel: "ch",
  root,
  revision: `rev-${root}`,
  updatedAt,
});

describe("page cache", () => {
  it("round-trips titles, activity and marks per scope", () => {
    const store = fakeStore();
    const marks = { pins: { a: { channel: "ch", at: 1 } }, done: {} };
    writeCache("s1", { titles: [title("a", 5)], activity: { "ch a": { at: 9, ids: ["r"] } }, marks: { channel: "m", marks } }, store);
    assert.deepEqual(readCache("s1", store), {
      titles: [title("a", 5)],
      activity: { "ch a": { at: 9, ids: ["r"] } },
      marks: { channel: "m", marks },
    });
    assert.equal(readCache("s2", store), undefined, "another account or community sees nothing");
  });

  it("drops activity for rows it no longer keeps, and ignores junk", () => {
    const store = fakeStore();
    writeCache("s", { titles: [title("a", 1)], activity: { "ch a": { at: 2, ids: [] }, "ch gone": { at: 3, ids: [] } } }, store);
    assert.deepEqual(Object.keys(readCache("s", store)!.activity), ["ch a"]);
    store.setItem("jhedlund.threads.cache.v1:bad", "{not json");
    assert.equal(readCache("bad", store), undefined);
    store.setItem("jhedlund.threads.cache.v1:odd", JSON.stringify({ titles: [{ title: 1 }, title("b", 1)] }));
    assert.deepEqual(readCache("odd", store)!.titles, [title("b", 1)]);
  });

  it("survives a store that refuses writes", () => {
    const refusing = { getItem: () => null, setItem: () => { throw new Error("quota"); } };
    assert.doesNotThrow(() => writeCache("s", { titles: [], activity: {} }, refusing));
  });
});
