// What the page last showed, kept on this device per account and community
// (`scope`), so the next open draws at once in the last known order instead
// of waiting for the relay and then re-sorting as reply times land. The relay
// stays the authority: every value here is replaced as live reads arrive.
import type { Marks } from "./marks.ts";
import type { Frontier } from "./stores.ts";
import type { ThreadTitle } from "./titles.ts";

const PREFIX = "jhedlund.threads.cache.v1:";
/** Rows kept; more titles than this still load, just not from the cache. */
const MAX_ROWS = 500;

export type PageCache = Readonly<{
  titles: readonly ThreadTitle[];
  /** By activityKey. */
  activity: Readonly<Record<string, Frontier>>;
  marks?: Readonly<{ channel?: string; marks: Marks }>;
}>;

type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;
const storage = (): Storage | undefined => {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
};

const isTitle = (t: unknown): t is ThreadTitle => {
  const v = t as Record<string, unknown> | null;
  return (
    !!v &&
    typeof v.title === "string" &&
    typeof v.channel === "string" &&
    typeof v.root === "string" &&
    typeof v.revision === "string" &&
    typeof v.updatedAt === "number"
  );
};

export function readCache(scope: string, store = storage()): PageCache | undefined {
  try {
    const raw = store?.getItem(PREFIX + scope);
    if (!raw) return undefined;
    const value = JSON.parse(raw) as Partial<PageCache> | null;
    if (!value || !Array.isArray(value.titles)) return undefined;
    const activity: Record<string, Frontier> = {};
    for (const [key, f] of Object.entries(value.activity ?? {}))
      if (f && typeof f.at === "number" && Array.isArray(f.ids))
        activity[key] = { at: f.at, ids: f.ids.filter((id) => typeof id === "string") };
    const marks = value.marks;
    return {
      titles: value.titles.filter(isTitle),
      activity,
      ...(marks &&
        typeof marks === "object" &&
        marks.marks &&
        typeof marks.marks.pins === "object" &&
        typeof marks.marks.done === "object" && {
          marks: {
            ...(typeof marks.channel === "string" && { channel: marks.channel }),
            marks: marks.marks,
          },
        }),
    };
  } catch {
    return undefined;
  }
}

const UI_PREFIX = "jhedlund.threads.ui.v1:";

/** Page display choices, kept on this device per account and community.
 * `channels` is the chosen channel filter (empty = every channel); an empty
 * list means no filter. `awaiting` shows only threads awaiting review. Never
 * synced. */
export type UiPrefs = Readonly<{
  pinsExpanded: boolean;
  channels: readonly string[];
  awaiting: boolean;
}>;
const UI_DEFAULT: UiPrefs = { pinsExpanded: false, channels: [], awaiting: false };

export function readUi(scope: string, store = storage()): UiPrefs {
  try {
    const raw = store?.getItem(UI_PREFIX + scope);
    const value: unknown = raw ? JSON.parse(raw) : undefined;
    if (!value || typeof value !== "object") return UI_DEFAULT;
    // Read each field on its own so an older record (pins only, no channels)
    // keeps its pins choice instead of resetting to the default.
    const v = value as { pinsExpanded?: unknown; channels?: unknown; awaiting?: unknown };
    return {
      pinsExpanded: typeof v.pinsExpanded === "boolean" ? v.pinsExpanded : false,
      channels: Array.isArray(v.channels)
        ? v.channels.filter((c): c is string => typeof c === "string")
        : [],
      awaiting: v.awaiting === true,
    };
  } catch {
    return UI_DEFAULT;
  }
}

export function writeUi(scope: string, prefs: UiPrefs, store = storage()) {
  try {
    store?.setItem(
      UI_PREFIX + scope,
      JSON.stringify({
        pinsExpanded: prefs.pinsExpanded,
        channels: [...prefs.channels],
        awaiting: prefs.awaiting,
      }),
    );
  } catch {
    // Quota or privacy mode: the choice lasts until the page closes.
  }
}

/** Keeps the newest MAX_ROWS rows; a full or blocked store is skipped. */
export function writeCache(scope: string, cache: PageCache, store = storage()) {
  try {
    const titles = [...cache.titles]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, MAX_ROWS);
    const keep = new Set(titles.map((t) => `${t.channel} ${t.root}`));
    const activity = Object.fromEntries(
      Object.entries(cache.activity).filter(([key]) => keep.has(key)),
    );
    store?.setItem(PREFIX + scope, JSON.stringify({ ...cache, titles, activity }));
  } catch {
    // Quota or privacy mode: the page still works, just without a warm start.
  }
}
