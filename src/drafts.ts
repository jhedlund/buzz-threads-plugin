// Threads where the viewer has an unsent reply on this device. Plugins get no
// drafts API, so this reads the composer's own saved drafts from the app's
// localStorage, in buzz-app's format (src/shared/view-state.ts):
//   key   `buzz-view.v1:` + JSON [scope, "draft:<channel>:thread:<root>[:subthread:<id>]"]
//   value JSON: a string, or a record with `text`, `document` (an editor
//         snapshot), `forward`, `chatCards` or `gifs`.
// Mentions alone (the composer's prefilled reply-to agent) aren't a draft.
// If a host update changes that format, threads simply show no draft.
// Attachments-only drafts live elsewhere and aren't seen.
import { activityKey } from "./titles.ts";

const PREFIX = "buzz-view.v1:";
const THREAD_DRAFT =
  /^draft:([a-zA-Z0-9][a-zA-Z0-9._-]{0,255}):thread:([0-9a-f]{64})(?::subthread:[0-9a-f]{64})?$/;
/** The host's own cap on a saved draft's size. */
const MAX_VALUE_LENGTH = 1_000_000;

type Storage = Pick<globalThis.Storage, "length" | "key" | "getItem">;

/** Whether an editor snapshot holds any nonblank text. */
function documentHasText(node: unknown, depth = 0): boolean {
  if (!node || typeof node !== "object" || depth > 64) return false;
  const record = node as Record<string, unknown>;
  if (typeof record.text === "string" && record.text.trim()) return true;
  // Atoms carry their text in attrs.source (composer-document.ts). A mention
  // (a token addressed to a recipient, or one still resolving) doesn't count
  // on its own: the composer prefills the agent you're answering, and that
  // alone isn't a reply. Links, other tokens, tables and images do.
  const attrs = record.attrs as Record<string, unknown> | null | undefined;
  if (
    attrs &&
    typeof attrs.source === "string" &&
    attrs.source.trim() &&
    !(record.type === "token" && (attrs.recipient || attrs.pending))
  )
    return true;
  const children = Array.isArray(record.content) ? record.content : [];
  return children.some((child) => documentHasText(child, depth + 1));
}

/** Whether a saved draft value has something unsent in it. */
export function draftHasContent(value: unknown): boolean {
  if (typeof value === "string") return !!value.trim();
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  if (record.forward) return true;
  if (Array.isArray(record.chatCards) && record.chatCards.length) return true;
  if (Array.isArray(record.gifs) && record.gifs.length) return true;
  if (record.document && typeof record.document === "object")
    return documentHasText((record.document as Record<string, unknown>).content);
  if (typeof record.text !== "string") return false;
  // Older drafts: drop the addressed recipients' spans, as the host's
  // addressingOnly does, so a prefilled mention alone isn't a draft.
  let rest = record.text;
  const spans = Array.isArray(record.recipients)
    ? record.recipients.filter(
        (r): r is { start: number; end: number } =>
          !!r && typeof r.start === "number" && typeof r.end === "number",
      )
    : [];
  for (const { start, end } of [...spans].sort((a, b) => b.start - a.start))
    rest = rest.slice(0, start) + rest.slice(end);
  return !!rest.trim();
}

/** activityKeys of threads with an unsent reply in `scope`. */
export function threadDrafts(scope: string, store: Storage | undefined = storage()) {
  const found = new Set<string>();
  if (!store) return found;
  try {
    for (let i = 0; i < store.length; i++) {
      const name = store.key(i);
      if (!name?.startsWith(PREFIX)) continue;
      let pair: unknown;
      try {
        pair = JSON.parse(name.slice(PREFIX.length));
      } catch {
        continue;
      }
      if (!Array.isArray(pair) || pair[0] !== scope || typeof pair[1] !== "string") continue;
      const where = THREAD_DRAFT.exec(pair[1]);
      if (!where?.[1] || !where[2]) continue;
      const key = activityKey(where[1], where[2]);
      if (found.has(key)) continue;
      const raw = store.getItem(name);
      if (!raw || raw.length > MAX_VALUE_LENGTH) continue;
      try {
        if (draftHasContent(JSON.parse(raw))) found.add(key);
      } catch {
        // A malformed draft is no draft.
      }
    }
  } catch {
    // Storage unavailable.
  }
  return found;
}

function storage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

/** Polls while subscribed: the composer's own writes in this window fire no
 * storage event. Other windows' writes, focus and visibility recheck at once. */
export function watchDrafts(scope: string, onChange: (drafts: ReadonlySet<string>) => void, everyMs = 3000) {
  let last = "";
  const check = () => {
    const drafts = threadDrafts(scope);
    const sig = [...drafts].sort().join("|");
    if (sig === last) return;
    last = sig;
    onChange(drafts);
  };
  check();
  const timer = setInterval(check, everyMs);
  const onStorage = (event: StorageEvent) => {
    if (!event.key || event.key.startsWith(PREFIX)) check();
  };
  const target = globalThis as unknown as Partial<Window>;
  target.addEventListener?.("storage", onStorage);
  target.addEventListener?.("focus", check);
  globalThis.document?.addEventListener?.("visibilitychange", check);
  return () => {
    clearInterval(timer);
    target.removeEventListener?.("storage", onStorage);
    target.removeEventListener?.("focus", check);
    globalThis.document?.removeEventListener?.("visibilitychange", check);
  };
}
