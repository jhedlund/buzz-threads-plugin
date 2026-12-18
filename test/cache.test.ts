import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readCache, readUi, writeCache, writeUi } from "../src/cache.ts";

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

describe("UI prefs", () => {
  it("defaults to folded pins and no channel filter when nothing is stored", () => {
    assert.deepEqual(readUi("s", fakeStore()), { pinsExpanded: false, channels: [], awaiting: false });
  });

  it("round-trips pins and the channel filter per scope", () => {
    const store = fakeStore();
    writeUi("s1", { pinsExpanded: true, channels: ["a", "b"], awaiting: false }, store);
    assert.deepEqual(readUi("s1", store), { pinsExpanded: true, channels: ["a", "b"], awaiting: false });
    assert.deepEqual(readUi("s2", store), { pinsExpanded: false, channels: [], awaiting: false }, "another account or community");
    writeUi("s1", { pinsExpanded: false, channels: [], awaiting: false }, store);
    assert.deepEqual(readUi("s1", store), { pinsExpanded: false, channels: [], awaiting: false });
  });

  it("round-trips the awaiting-review filter and reads only a true boolean as on", () => {
    const store = fakeStore();
    writeUi("s", { pinsExpanded: false, channels: ["a"], awaiting: true }, store);
    assert.deepEqual(readUi("s", store), { pinsExpanded: false, channels: ["a"], awaiting: true });
    store.setItem("jhedlund.threads.ui.v1:s", JSON.stringify({ awaiting: "yes" }));
    assert.equal(readUi("s", store).awaiting, false);
  });

  it("keeps an older pins-only record and defaults its missing channel filter", () => {
    const store = fakeStore();
    store.setItem("jhedlund.threads.ui.v1:s", JSON.stringify({ pinsExpanded: true }));
    assert.deepEqual(readUi("s", store), { pinsExpanded: true, channels: [], awaiting: false });
  });

  it("drops non-string channel ids and reads each field on its own", () => {
    const store = fakeStore();
    store.setItem("jhedlund.threads.ui.v1:s", JSON.stringify({ pinsExpanded: "yes", channels: ["a", 2, null, "b"] }));
    assert.deepEqual(readUi("s", store), { pinsExpanded: false, channels: ["a", "b"], awaiting: false });
  });

  it("returns the default for bad JSON or a non-object", () => {
    const store = fakeStore();
    for (const raw of ["{not json", '"true"', "true", "null", "42"]) {
      store.setItem("jhedlund.threads.ui.v1:s", raw);
      assert.deepEqual(readUi("s", store), { pinsExpanded: false, channels: [], awaiting: false }, raw);
    }
  });

  it("survives a store that throws", () => {
    const throwing = {
      getItem: () => { throw new Error("blocked"); },
      setItem: () => { throw new Error("quota"); },
    };
    assert.doesNotThrow(() => writeUi("s", { pinsExpanded: true, channels: ["a"], awaiting: false }, throwing));
    assert.deepEqual(readUi("s", throwing), { pinsExpanded: false, channels: [], awaiting: false });
  });
});
