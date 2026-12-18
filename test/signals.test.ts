import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { namedCounts, relativeTime } from "../src/signals.ts";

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
