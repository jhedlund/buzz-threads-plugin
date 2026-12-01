// src/titles.ts
var e = 45010, t = "buzz.thread-title", n = [
	9,
	40002,
	45003
], r = new TextEncoder(), i = (e) => r.encode(e).length, a = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
async function o(e, t) {
	if (!a.test(e)) throw Error("Invalid UUID namespace");
	let n = Uint8Array.from(e.replace(/-/g, "").match(/../g) ?? [], (e) => parseInt(e, 16)), i = new Uint8Array([...n, ...r.encode(t)]), o = new Uint8Array(await crypto.subtle.digest("SHA-1", i));
	o[6] = (o[6] ?? 0) & 15 | 80, o[8] = (o[8] ?? 0) & 63 | 128;
	let s = [...o.slice(0, 16)].map((e) => e.toString(16).padStart(2, "0")).join("");
	return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}
var s = (e) => o("2039f9bf-c754-483e-a7cf-56f1ec0e4abe", `${t}:${e.toLowerCase()}`), c = (e, t) => e.tags.find((e) => e[0] === t)?.[1], l = /[\p{Cc}\u2028\u2029]/gu, u = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu;
function d(e) {
	return e.replace(u, "").replace(l, " ").replace(/\s+/g, " ").trim();
}
function f(e) {
	let t = d(e);
	if (t) {
		if (i(t) > 512) throw Error("Titles can be at most 512 bytes.");
		return t;
	}
}
function p(e) {
	let t = d(e);
	if (i(t) <= 512) return t || void 0;
	let n = "", r = 0;
	for (let e of t) {
		if (r += i(e), r > 512) break;
		n += e;
	}
	return n.trimEnd() || void 0;
}
function m(e) {
	let t = c(e, "title"), n = c(e, "h"), r = c(e, "root"), i = t && p(t);
	if (e.kind === 45010 && c(e, "type") === "buzz.thread-title" && c(e, "op") !== "delete" && i && n && r) return {
		title: i,
		channel: n,
		root: r.toLowerCase(),
		revision: e.id,
		updatedAt: e.created_at
	};
}
var h = (e, t) => `${e} ${t.toLowerCase()}`;
async function g(e, t) {
	let n = /* @__PURE__ */ new Set();
	for (let r of e) {
		let e = c(r, "root"), i = c(r, "h");
		r.kind === 45010 && c(r, "type") === "buzz.thread-title" && e && i && t.has(i) && c(r, "d") === await s(e) && n.add(i);
	}
	return n;
}
function _(e, t, r, i, a) {
	let o = !1;
	for (let s of e) {
		let e = c(s, "h");
		if (n.includes(s.kind) && e && t.has(e)) for (let [t, n] of s.tags) {
			if (t !== "e" || !n) continue;
			let c = h(e, n), l = s.created_at, u = i.get(c) ?? 0;
			!r.has(c) || l < u || (l > u ? (i.set(c, l), a?.set(c, /* @__PURE__ */ new Set([s.id])), o = !0) : a && !a.get(c)?.has(s.id) && (a.set(c, /* @__PURE__ */ new Set([...a.get(c) ?? [], s.id])), o = !0));
		}
	}
	return o;
}
function v(e, t) {
	return e ? t === void 0 ? e.deleted ? { op: "unchanged" } : {
		op: "delete",
		prev: e.id
	} : e.deleted ? {
		op: "restore",
		prev: e.id
	} : e.title === t ? { op: "unchanged" } : {
		op: "update",
		prev: e.id
	} : t ? { op: "create" } : { op: "unchanged" };
}
async function y(n, r, i, a, o = Date.now()) {
	let c = r.toLowerCase();
	if (i.op !== "delete" && !a) throw Error("A title is required for this operation");
	let l = i.op === "delete" ? "" : a ?? "";
	return {
		kind: e,
		created_at: Math.floor(o / 1e3),
		content: l,
		tags: [
			["ar", "1"],
			["d", await s(c)],
			["h", n],
			["type", t],
			["op", i.op],
			["root", c],
			..."prev" in i ? [["prev", i.prev]] : [],
			...l ? [["title", l]] : []
		]
	};
}
async function b(n, r, i) {
	let a = [], o = !1;
	for (let l = 0; l < r.length; l += 100) {
		let u = r.slice(l, l + 100), d = await n([{
			kinds: [e],
			"#h": u,
			"#type": [t],
			artifact: "current",
			limit: 500
		}], { signal: i });
		o ||= d.length >= 500;
		for (let e of d) {
			let t = m(e);
			t && u.includes(t.channel) && c(e, "d") === await s(t.root) && a.push(t);
		}
	}
	return {
		titles: a,
		partial: o
	};
}
var x = 4;
async function ee(e, t, r, i) {
	let a = /* @__PURE__ */ new Map(), o = /* @__PURE__ */ new Map();
	for (let { channel: e, root: n } of t) o.set(e, [...o.get(e) ?? [], n]);
	let s = [];
	for (let [e, t] of o) for (let n = 0; n < t.length; n += 100) s.push([e, t.slice(n, n + 100)]);
	let c = async () => {
		let t = s.shift();
		if (!t) return;
		let [o, l] = t;
		try {
			let t = await e([{
				kinds: n,
				"#e": l,
				"#h": [o],
				limit: 500
			}], { signal: r });
			if (_(t, /* @__PURE__ */ new Set([o]), new Set(l.map((e) => h(o, e))), a, i), t.length >= 500) {
				let e = Math.min(...t.map((e) => e.created_at)), n = l.filter((t) => {
					let n = a.get(h(o, t));
					return n === void 0 || !!i && n === e;
				});
				n.length && n.length < l.length && s.push([o, n]);
			}
		} catch (e) {
			r.throwIfAborted(), console.warn("Thread activity read failed", e);
		}
		return c();
	};
	return await Promise.all(Array.from({ length: x }, c)), a;
}
var S = class extends Error {
	constructor() {
		super("Someone else changed this thread's title. Refresh to see the current one.");
	}
}, C = (e) => /^conflict:|artifact head changed|artifact identity is taken/.test(e), w = (e) => e?.reason?.toString() ?? (e instanceof Error ? e.message : String(e));
async function T(t, n, r, i) {
	let a = await t([{
		kinds: [e],
		"#h": [n],
		"#d": [r],
		limit: 1,
		consistency: "strong"
	}], { signal: i }), [o] = a;
	return a.length === 1 && o && c(o, "d") === r ? o : void 0;
}
async function E(e, t, n) {
	let r = await e.sign(t, n);
	try {
		await e.publish(r, n);
	} catch (e) {
		let t = w(e);
		if (/^duplicate:/.test(t)) return r;
		throw C(t) ? new S() : Error(t);
	}
	return r;
}
async function D(e, t, n, r, i) {
	let a = await T(e, n.channel, await s(n.root), i), o = a && {
		id: a.id,
		deleted: c(a, "op") === "delete",
		title: c(a, "title")
	}, l = o && !o.deleted ? o.id : void 0;
	if (l !== n.revision) throw new S();
	let u = v(o, r);
	if (u.op === "unchanged") return l;
	let d = await E(t, await y(n.channel, n.root, u, r), i);
	return r === void 0 ? void 0 : d.id;
}
// src/agent.ts
var te = "threads_title", O = "A thread's shared title, shown to everyone in the channel. thread: any message id in the thread (default: the thread you are working in). Without title, reads it; with title, sets it. if_unset: true names the thread only if nobody has.", k = {
	type: "object",
	properties: {
		title: { type: "string" },
		thread: { type: "string" },
		if_unset: { type: "boolean" }
	}
}, A = "Named threads (Threads plugin): give threads a short title so people can find them.\n- When a new top-level message names you, call `threads_title` with `if_unset: true` and a 3–7 word title saying what the thread is about, before your first reply.\n- When you start a new thread yourself (for example, splitting off work), call `threads_title` with `thread` set to the new root message's id, `if_unset: true`, and a 3–7 word title.\nDon't rename a thread someone already named unless asked.", j = /^[0-9a-f]{64}$/i;
function M(e) {
	let t, n;
	for (let [r, i, , a] of e.tags) r === "e" && i && j.test(i) && (a === "root" && (t = i.toLowerCase()), a === "reply" && (n = i.toLowerCase()));
	return (n ? t ?? n : e.id).toLowerCase();
}
var N = (e) => e?.reason?.toString() ?? (e instanceof Error ? e.message : String(e));
async function P(t, n, r) {
	let i = typeof r.thread == "string" ? r.thread.trim() : "";
	if (i && !j.test(i)) throw Error("thread must be a 64-character hex message id.");
	let a, o;
	if (i) {
		let [e] = await t.query([{
			ids: [i.toLowerCase()],
			limit: 1
		}]);
		if (!e) throw Error(`Message ${i} wasn't found.`);
		a = c(e, "h"), o = M(e);
	} else {
		if (!n.root || !n.channel) throw Error("You aren't working in a thread here; pass thread with a message id from the thread to name.");
		a = n.channel, o = n.root.toLowerCase();
	}
	if (!a) throw Error("That message isn't in a channel.");
	let l = await s(o), u = async () => {
		let [n] = await t.query([{
			kinds: [e],
			"#h": [a],
			"#d": [l],
			limit: 1,
			consistency: "strong"
		}]);
		return n && c(n, "d") === l && c(n, "type") === "buzz.thread-title" ? {
			id: n.id,
			deleted: c(n, "op") === "delete",
			title: c(n, "title")
		} : void 0;
	};
	if (r.title === void 0) {
		let e = await u();
		return e && !e.deleted && e.title ? e.title : "No title.";
	}
	if (typeof r.title != "string") throw Error("title must be a string.");
	let d = f(r.title);
	if (!d) throw Error("title is empty.");
	let p = async (e) => (t.signal?.throwIfAborted(), await t.publish(await y(a, o, e, d)), `Titled the thread ${o}: ${d}`);
	if (r.if_unset === !0) {
		try {
			return await p({ op: "create" });
		} catch (e) {
			if (!C(N(e))) throw e;
		}
		let e = await u();
		if (e && !e.deleted) return `Already titled: ${e.title ?? ""}`;
		if (!e) throw Error("The thread's title changed meanwhile; try again.");
		try {
			return await p({
				op: "restore",
				prev: e.id
			});
		} catch (e) {
			if (!C(N(e))) throw e;
			return `Already titled: ${(await u())?.title ?? ""}`;
		}
	}
	let m = v(await u(), d);
	if (m.op === "unchanged") return `Unchanged: ${d}`;
	try {
		return await p(m);
	} catch (e) {
		throw C(N(e)) ? Error("Someone changed the title at the same moment; read it and try again.") : e;
	}
}
// src/react.ts
var F;
function I(e) {
	F = e;
}
// src/stores.ts
var ne = 300, L = 5e3, re = 3e5, R = (e, t = Math.random) => Math.min(L * 2 ** (e - 1), re) * (.5 + t()), z = /* @__PURE__ */ new WeakMap(), B = /* @__PURE__ */ new WeakMap(), V = /* @__PURE__ */ new Set();
function ie() {
	for (let e of [...V]) e();
	V.clear(), z = /* @__PURE__ */ new WeakMap(), B = /* @__PURE__ */ new WeakMap();
}
function H(e) {
	let t = z.get(e);
	return t || z.set(e, t = ae(e)), t;
}
function ae(e) {
	let t = /* @__PURE__ */ new Set(), n = {
		titles: void 0,
		partial: !1
	}, r = (e) => {
		n = {
			...n,
			...e
		};
		for (let e of [...t]) e();
	}, i, a, o, s = (t) => {
		a?.();
		let i = e.snapshotRead, o = new Set(t);
		if (n.titles && r({ titles: new Map([...n.titles].filter(([, e]) => o.has(e.channel))) }), !i || !t.length) return a = void 0, r({
			titles: /* @__PURE__ */ new Map(),
			partial: !1,
			error: void 0
		});
		let s = new AbortController(), { signal: c } = s, l = /* @__PURE__ */ new Set(), u = /* @__PURE__ */ new Set(), d, f, p = 0, m = !1, _ = /* @__PURE__ */ new Set(), v = (e, t) => {
			m = !0, b(i, e, c).then((i) => {
				if (c.aborted) return;
				let a = new Map(t ? [] : [...n.titles ?? []].filter(([, t]) => !e.includes(t.channel)));
				for (let e of i.titles) a.set(h(e.channel, e.root), e);
				if (_ = new Set(t ? [] : [..._].filter((t) => !e.includes(t))), i.partial) for (let t of e) _.add(t);
				for (let t of e) u.delete(t);
				u.size || (p = 0), r({
					titles: a,
					partial: _.size > 0,
					error: void 0
				});
			}).catch((t) => {
				if (!c.aborted) {
					for (let t of e) u.add(t), l.delete(t);
					p += 1, clearTimeout(f), f = setTimeout(() => {
						for (let e of u) l.add(e);
						u.clear(), y();
					}, R(p)), r({
						...!n.titles && { titles: /* @__PURE__ */ new Map() },
						error: t instanceof Error ? t.message : String(t)
					});
				}
			}).finally(() => {
				m = !1, !c.aborted && l.size && y();
			});
		}, y = () => {
			if (clearTimeout(d), d = void 0, m) return;
			let e = [...l];
			l.clear(), e.length && v(e, !1);
		}, x = e.artifacts.follow(t, (e) => {
			g(e, o).then((e) => {
				if (!c.aborted && e.size) {
					for (let t of e) u.has(t) || l.add(t);
					l.size && !m && (clearTimeout(d), d = setTimeout(y, ne));
				}
			});
		});
		v(t, !0), a = () => {
			s.abort(), clearTimeout(d), clearTimeout(f), x();
		};
	}, c = () => {
		let t = e.channels.list();
		if (t.status === "error") return r({
			...!n.titles && { titles: /* @__PURE__ */ new Map() },
			error: t.error || "Couldn't load your channels."
		});
		if (t.status !== "ready" && !t.channels.length) return;
		let a = [...new Set(t.channels.map((e) => e.id))].sort(), o = a.join(",");
		o !== i && (i = o, s(a));
	}, l = () => {
		if (!e.snapshotRead) return r({ titles: /* @__PURE__ */ new Map() });
		e.channels.ensureList(), o = e.channels.subscribeList(c), c();
	}, u = () => {
		o?.(), a?.(), o = a = i = void 0;
	};
	return V.add(() => {
		t.clear(), u();
	}), {
		snapshot: () => n,
		subscribe(e) {
			return t.add(e), t.size === 1 && l(), () => {
				t.delete(e) && !t.size && u();
			};
		},
		get: (e, t) => n.titles?.get(h(e, t)),
		refresh() {
			t.size && (u(), l());
		},
		apply(e, t, i) {
			let a = new Map(n.titles), o = h(e, t);
			i ? a.set(o, i) : a.delete(o), r({ titles: a });
		}
	};
}
function U(e) {
	let t = B.get(e);
	return t || B.set(e, t = oe(e)), t;
}
function oe(e) {
	let t = H(e), n = /* @__PURE__ */ new Set(), r = /* @__PURE__ */ new Map(), i = /* @__PURE__ */ new Map(), a = /* @__PURE__ */ new Set(), o = /* @__PURE__ */ new Map(), s = new AbortController(), c = !1, l = 0, u = !1, d = () => {
		o = new Map([...r].map(([e, t]) => [e, {
			at: t,
			ids: [...i.get(e) ?? []].sort()
		}]));
		for (let e of [...n]) e();
	}, f = () => {
		let n = t.snapshot().titles;
		if (!n) return;
		u || (u = !0, n.size || d());
		let o = !1;
		for (let e of [...r.keys()]) n.has(e) || (o = r.delete(e) || o, i.delete(e));
		for (let e of [...a]) n.has(e) || a.delete(e);
		o && d();
		let c = [...n].filter(([e]) => !a.has(e));
		if (!c.length) return;
		for (let [e] of c) a.add(e);
		let f = /* @__PURE__ */ new Map();
		l++, ee((t, n) => e.read(t, n), c.map(([, e]) => e), s.signal, f).then((e) => {
			let n = t.snapshot().titles;
			for (let [t, a] of e) {
				let e = r.get(t) ?? 0;
				if (!n?.has(t) || a < e) continue;
				let o = f.get(t) ?? /* @__PURE__ */ new Set();
				i.set(t, a > e ? o : /* @__PURE__ */ new Set([...i.get(t) ?? [], ...o])), r.set(t, a);
			}
		}, () => {}).finally(() => {
			l--, d();
		});
	}, p = () => {
		c = !0;
		let a = t.subscribe(f), o = e.subscribeLive(({ events: e }) => {
			let n = t.snapshot().titles;
			n?.size && _(e, new Set([...n.values()].map((e) => e.channel)), new Set(n.keys()), r, i) && d();
		}, { replay: !0 });
		V.add(() => {
			s.abort(), n.clear(), a(), o();
		}), f();
	};
	return {
		snapshot: () => o,
		settled: () => u && l === 0,
		subscribe(e) {
			return n.add(e), c || p(), () => {
				n.delete(e);
			};
		},
		refresh() {
			s.abort(), s = new AbortController(), a.clear(), t.refresh(), f();
		}
	};
}
// src/signals.ts
function se(e) {
	let t = /* @__PURE__ */ new Map();
	for (let n of e) for (let e of n.items ?? []) e.unreadCount > 0 && t.set(h(e.channelId, e.rootId), e.unreadCount);
	return t;
}
function ce(e) {
	let t = /* @__PURE__ */ new Map();
	for (let n of e) for (let e of n.items ?? []) {
		let n = h(e.channelId, e.rootId);
		(t.get(n)?.at ?? -1) < e.createdAt && t.set(n, {
			at: e.createdAt,
			id: e.latestMessageId
		});
	}
	return t;
}
var W = (e) => e.syntheticMessage && !e.thread ? void 0 : e.threadRootId;
function le(e) {
	let t = /* @__PURE__ */ new Map(), n = (e, n, r, i) => {
		if (!n) return;
		let a = h(e, n), o = t.get(a) ?? { agents: /* @__PURE__ */ new Set() };
		o.agents.add(r), i !== void 0 && (o.startedAt = Math.min(i, o.startedAt ?? i)), t.set(a, o);
	}, r = /* @__PURE__ */ new Set();
	for (let t of e.local ?? []) r.add(`${t.channelId} ${t.agent}`), (t.state === "waiting" || t.state === "working") && n(t.channelId, W(t), t.agent, t.startedAt);
	if (e.status === "listening") {
		for (let t of e.turns) t.state === "working" && t.channelId && !r.has(`${t.channelId} ${t.agent}`) && n(t.channelId, t.threadRootId, t.agent);
		for (let t of e.typing) r.has(`${t.channelId} ${t.agent}`) || n(t.channelId, t.threadRootId, t.agent, t.startedAt);
	}
	return new Map([...t].map(([e, { agents: t, startedAt: n }]) => [e, {
		agents: [...t].sort(),
		...n !== void 0 && { startedAt: n }
	}]));
}
function ue(e, t) {
	let n = Math.max(0, Math.floor((t - e) / 1e3));
	if (n < 60) return `${n}s`;
	let r = Math.floor(n / 60);
	return r < 60 ? `${r}m ${n % 60}s` : `${Math.floor(r / 60)}h ${r % 60}m ${n % 60}s`;
}
function de(e, t) {
	let n = Math.max(0, Math.floor(t / 1e3) - e);
	return n < 60 ? "just now" : n < 3600 ? `${Math.floor(n / 60)}m ago` : n < 86400 ? `${Math.floor(n / 3600)}h ago` : n < 604800 ? `${Math.floor(n / 86400)}d ago` : (/* @__PURE__ */ new Date(e * 1e3)).toLocaleDateString();
}
// src/ui.tsx
function G(e) {
	return F.useSyncExternalStore(e.subscribe, e.snapshot, e.snapshot);
}
function fe(e) {
	let t = H(e);
	return F.useSyncExternalStore(t.subscribe, t.snapshot, t.snapshot);
}
function K(e, t, n) {
	let r = H(e), i = () => n ? r.get(t, n) : void 0;
	return F.useSyncExternalStore(r.subscribe, i, i);
}
function pe(e) {
	let t = U(e);
	return F.useSyncExternalStore(t.subscribe, t.snapshot, t.snapshot);
}
function me(e) {
	let t = U(e);
	return F.useSyncExternalStore(t.subscribe, t.settled, t.settled);
}
function he(e) {
	let t = F.useCallback((t) => (e.channels.ensureList(), e.channels.subscribeList(t)), [e]), n = F.useSyncExternalStore(t, e.channels.list, e.channels.list);
	return F.useMemo(() => new Map(n.channels.map((e) => [e.id, e.name || "Conversation"])), [n.channels]);
}
var q = (e, t) => JSON.stringify([
	[...e.unread],
	[...e.latest],
	[...e.working]
]) === JSON.stringify([
	[...t.unread],
	[...t.latest],
	[...t.working]
]);
function ge(e, t) {
	let n = [...new Set(t)].sort().join(","), r = F.useMemo(() => {
		let t = n ? n.split(",") : [], r;
		return {
			read: () => {
				let n = t.map((t) => e.unread.activity(t)), i = {
					unread: se(n),
					latest: ce(n),
					working: le(e.agentActivity.snapshot())
				};
				return r && q(r, i) || (r = i), r;
			},
			subscribe(n) {
				let r = [...t.map((t) => e.unread.subscribeActivity(t, n)), e.agentActivity.subscribe(n)];
				return () => {
					for (let e of r) e();
				};
			}
		};
	}, [e, n]);
	return F.useSyncExternalStore(r.subscribe, r.read, r.read);
}
var J = (e, t = !1) => function(n) {
	let r = n.size ?? 16;
	return /* @__PURE__ */ F.createElement("svg", {
		width: r,
		height: r,
		viewBox: "0 0 24 24",
		fill: t ? "currentColor" : "none",
		stroke: "currentColor",
		strokeWidth: 1.5,
		strokeLinecap: "round",
		strokeLinejoin: "round",
		"aria-hidden": "true",
		focusable: "false"
	}, e.map((e) => /* @__PURE__ */ F.createElement("path", {
		key: e,
		d: e
	})));
}, _e = J([
	"M4 5h16v10H9l-5 4z",
	"M8 9h8",
	"M8 12h5"
]), ve = J(["M3 12V4h8l9 9-8 8z", "M7.5 7.5h.01"]), ye = J(["M4 20h4L19 9l-4-4L4 16z", "M13.5 6.5l4 4"]), be = J(["M9 4h6l-1 6 4 4H6l4-4z", "M12 14v6"]), xe = J(["M9 4h6l-1 6 4 4H6l4-4z", "M12 14v6"], !0), Se = J(["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M8 12l3 3 5-6"]), Ce = function(e) {
	let t = e.size ?? 16;
	return /* @__PURE__ */ F.createElement("svg", {
		width: t,
		height: t,
		viewBox: "0 0 24 24",
		"aria-hidden": "true",
		focusable: "false"
	}, /* @__PURE__ */ F.createElement("circle", {
		cx: "12",
		cy: "12",
		r: "9.5",
		fill: "currentColor"
	}), /* @__PURE__ */ F.createElement("path", {
		d: "M8 12l3 3 5-6",
		fill: "none",
		stroke: "var(--surface-default, #fff)",
		strokeWidth: 2,
		strokeLinecap: "round",
		strokeLinejoin: "round"
	}));
}, we = J(["M2 13l4 4 8-9", "M10 15l2 2 8-9"]), Te = J([
	"M20 11a8 8 0 0 0-14-4.5L4 9",
	"M4 4v5h5",
	"M4 13a8 8 0 0 0 14 4.5l2-2.5",
	"M20 20v-5h-5"
]), Ee = J(["M9 6l6 6-6 6"]), De = J(["M6 9l6 6 6-6"]);
function Oe() {
	return /* @__PURE__ */ F.createElement("span", {
		"data-threads-dots": "",
		"aria-hidden": "true"
	}, /* @__PURE__ */ F.createElement("span", null), /* @__PURE__ */ F.createElement("span", null), /* @__PURE__ */ F.createElement("span", null));
}
var ke = "\n[data-jhedlund-threads] [data-reveal] { opacity: 0; }\n[data-jhedlund-threads] [data-row]:hover [data-reveal],\n[data-jhedlund-threads] [data-row]:has(:focus-visible) [data-reveal] { opacity: 1; }\n@media (hover: none) { [data-jhedlund-threads] [data-reveal] { opacity: 1; } }\n[data-jhedlund-threads] [data-row]:hover { background: var(--surface-hover, rgba(127,127,127,.08)); }\ndialog[data-jhedlund-threads]::backdrop { background: rgba(0,0,0,.4); }\n[data-threads-dots] { display: inline-flex; gap: 2px; align-items: center; }\n[data-threads-dots] > span { width: 4px; height: 4px; border-radius: 50%; background: currentColor; animation: jhedlund-threads-dot 1.2s infinite ease-in-out; }\n[data-threads-dots] > span:nth-child(2) { animation-delay: .15s; }\n[data-threads-dots] > span:nth-child(3) { animation-delay: .3s; }\n@keyframes jhedlund-threads-dot { 0%, 80%, 100% { opacity: .25; } 40% { opacity: 1; } }\n@media (prefers-reduced-motion: reduce) { [data-threads-dots] > span { animation: none; opacity: .6; } }\n", Ae = (e) => (e.threadRootId ?? e.id).toLowerCase();
function je({ session: e, channelId: t, message: n, openThread: r }) {
	let i = n && (!n.threadRootId || n.threadRootId === n.id) ? n.id : "", a = K(e, t, i);
	return !i || !a || !r ? null : /* @__PURE__ */ F.createElement("button", {
		type: "button",
		"aria-label": `Open thread: ${a.title}`,
		title: a.title,
		onClick: () => r(),
		style: {
			display: "inline-flex",
			alignItems: "center",
			gap: "var(--space-1)",
			maxWidth: "100%",
			padding: "2px var(--space-2)",
			border: "none",
			borderRadius: "var(--radius-control, 6px)",
			background: "transparent",
			color: "var(--text-subtle)",
			cursor: "pointer"
		}
	}, /* @__PURE__ */ F.createElement(_e, { size: 16 }), /* @__PURE__ */ F.createElement("span", {
		className: "text-body-sm",
		style: {
			maxWidth: "min(60ch, 60vw)",
			overflow: "hidden",
			textOverflow: "ellipsis",
			whiteSpace: "nowrap"
		}
	}, a.title));
}
async function Me(e, t, n, r) {
	let i = e.snapshotRead, a = e.configArtifactWriter;
	if (!i || !a) throw Error("This community can't name threads.");
	let o = n.toLowerCase(), s = H(e), c = s.get(t, o), l = f(r);
	if (l === c?.title) return;
	let u = await D(i, a, {
		channel: t,
		root: o,
		revision: c?.revision
	}, l, AbortSignal.timeout(2e4));
	s.apply(t, o, l && u ? {
		title: l,
		channel: t,
		root: o,
		revision: u,
		updatedAt: Math.floor(Date.now() / 1e3)
	} : void 0);
}
function Ne({ message: e, session: t, close: n }) {
	let r = e.channelId, i = Ae(e), a = H(t), o = K(t, r, i), [s, c] = F.useState(o?.title ?? ""), [l, u] = F.useState(!1), [d, p] = F.useState(), m = t.snapshotRead, h = t.configArtifactWriter, g = F.useRef(o);
	F.useEffect(() => {
		!g.current && o && !s && c(o.title), g.current ??= o;
	}, [o, s]);
	let _ = async (e) => {
		if (m && h) {
			u(!0), p(void 0);
			try {
				let t = e === void 0 ? void 0 : f(e), s = await D(m, h, {
					channel: r,
					root: i,
					revision: o?.revision
				}, t, AbortSignal.timeout(2e4));
				a.apply(r, i, t && s ? {
					title: t,
					channel: r,
					root: i,
					revision: s,
					updatedAt: Math.floor(Date.now() / 1e3)
				} : void 0), n();
			} catch (e) {
				p(e instanceof S ? "Someone else just changed this thread's name. Close and try again." : e instanceof Error ? e.message : String(e));
			} finally {
				u(!1);
			}
		}
	}, v = !!m && !!h;
	return /* @__PURE__ */ F.createElement(Pe, {
		title: "Name thread",
		close: n,
		busy: l
	}, v ? /* @__PURE__ */ F.createElement("form", {
		style: {
			display: "flex",
			flexDirection: "column",
			gap: "var(--space-2)"
		},
		onSubmit: (e) => {
			e.preventDefault(), _(s);
		}
	}, /* @__PURE__ */ F.createElement("label", {
		className: "text-body-sm",
		style: {
			display: "flex",
			flexDirection: "column",
			gap: "var(--space-1)"
		}
	}, "Thread name", /* @__PURE__ */ F.createElement("input", {
		value: s,
		autoFocus: !0,
		disabled: l,
		maxLength: 512,
		placeholder: "What is this thread about?",
		onChange: (e) => c(e.currentTarget.value)
	})), /* @__PURE__ */ F.createElement("span", { className: "text-caption text-subtle" }, "Everyone in this channel sees the name."), d && /* @__PURE__ */ F.createElement("p", {
		role: "alert",
		className: "text-body-sm",
		style: { margin: 0 }
	}, d), /* @__PURE__ */ F.createElement("div", { style: {
		display: "flex",
		gap: "var(--space-2)",
		justifyContent: "flex-end"
	} }, o && /* @__PURE__ */ F.createElement("button", {
		type: "button",
		disabled: l,
		onClick: () => void _(void 0)
	}, "Clear name"), /* @__PURE__ */ F.createElement("button", {
		type: "button",
		disabled: l,
		onClick: n
	}, "Cancel"), /* @__PURE__ */ F.createElement("button", {
		type: "submit",
		disabled: l || !s.trim()
	}, "Save"))) : /* @__PURE__ */ F.createElement(F.Fragment, null, /* @__PURE__ */ F.createElement("p", { className: "text-body-sm" }, "This community connection can't name threads."), /* @__PURE__ */ F.createElement("div", { style: {
		display: "flex",
		justifyContent: "flex-end"
	} }, /* @__PURE__ */ F.createElement("button", {
		type: "button",
		onClick: n
	}, "Close"))));
}
function Pe({ title: e, close: t, busy: n, children: r }) {
	let i = F.useRef(null), a = F.useRef(n);
	return a.current = n, F.useEffect(() => {
		let e = i.current;
		if (e) return e.open || e.showModal(), () => {
			e.open && e.close();
		};
	}, []), /* @__PURE__ */ F.createElement("dialog", {
		ref: i,
		"aria-label": e,
		"data-jhedlund-threads": "",
		onCancel: (e) => {
			e.preventDefault(), a.current || t();
		},
		onClick: (e) => {
			e.target === e.currentTarget && !a.current && t();
		},
		style: {
			position: "fixed",
			inset: 0,
			margin: "auto",
			height: "fit-content",
			width: "min(28rem, calc(100vw - 2rem))",
			padding: "var(--space-panel-inset, 1rem)",
			border: "1px solid var(--border-default, rgba(127,127,127,.3))",
			borderRadius: "var(--radius-dialog, 12px)",
			background: "var(--surface-raised, var(--surface-default, Canvas))",
			color: "var(--text-default, CanvasText)",
			boxShadow: "var(--shadow-dialog, 0 12px 40px rgba(0,0,0,.35))"
		}
	}, /* @__PURE__ */ F.createElement("h2", { style: {
		margin: "0 0 var(--space-2)",
		fontSize: "1rem"
	} }, e), r);
}
// src/icon.ts
var Fe = "data:image/png;base64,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", Ie = "jhedlund.threads", Le = "Threads marks", Re = "jhedlund.thread-marks", ze = "Thread marks", Be = /^[0-9a-f]{64}$/, Ve = 50, He = {
	pins: {},
	done: {}
}, Ue = (e) => typeof e == "number" && Number.isFinite(e) && e >= 0;
function We(e) {
	let t = {};
	if (!e || typeof e != "object" || Array.isArray(e)) return t;
	for (let [n, r] of Object.entries(e)) {
		let e = r;
		if (!Be.test(n) || !e || typeof e.channel != "string" || !e.channel || !Ue(e.at)) continue;
		let i = e.activityIds, a = Ue(e.activityAt) && (i === void 0 || Array.isArray(i) && i.length <= Ve && i.every((e) => typeof e == "string"));
		(e.activityAt === void 0 || a) && (t[n] = {
			channel: e.channel,
			at: e.at,
			...a && {
				activityAt: e.activityAt,
				...i !== void 0 && { activityIds: [...i] }
			}
		});
	}
	return t;
}
function Ge(e) {
	if (e === void 0) return {
		status: "ok",
		marks: He
	};
	let t;
	try {
		t = JSON.parse(e);
	} catch {
		return {
			status: "unreadable",
			reason: "Saved thread marks aren't JSON."
		};
	}
	let n = t;
	if (!n || typeof n != "object" || Array.isArray(n)) return {
		status: "unreadable",
		reason: "Saved thread marks aren't a record."
	};
	if (n.version !== 1) return {
		status: "unreadable",
		reason: `Saved thread marks are version ${String(n.version)}; this plugin reads version 1. Update it to change them.`
	};
	let { pins: r, done: i } = t;
	return {
		status: "ok",
		marks: {
			pins: We(r),
			done: We(i)
		}
	};
}
var Ke = (e) => JSON.stringify({
	version: 1,
	pins: e.pins,
	done: e.done
});
function qe(e, t) {
	let n = t.root.toLowerCase(), r = { ...e[t.kind] };
	t.on ? r[n] = {
		channel: t.channel,
		at: t.at,
		...t.kind === "done" && t.activityAt !== void 0 && {
			activityAt: t.activityAt,
			activityIds: [...t.activityIds ?? []].sort().slice(0, Ve)
		}
	} : delete r[n];
	let i = Object.entries(r), a = i.length <= 500 ? r : Object.fromEntries(i.sort(([, e], [, t]) => t.at - e.at).slice(0, 500));
	return {
		...e,
		[t.kind]: a
	};
}
function Je(e, t, n = []) {
	if (!e) return !1;
	if (e.activityAt === void 0) return t * 1e3 <= e.at;
	let r = e.activityIds ?? [];
	return t < e.activityAt || t === e.activityAt && n.every((e) => r.includes(e));
}
function Ye(e, t, n, r = () => []) {
	let i = [], a = [], o = [];
	for (let s of e) t.pins[s.root] ? i.push(s) : !n(s) && Je(t.done[s.root], s.activeAt, r(s)) ? o.push(s) : a.push(s);
	return {
		pinned: i,
		active: a,
		done: o
	};
}
function Xe(e, t) {
	return e.find((e) => e.channelType === "system" && e.creator === t && !e.archived && !!e.labels?.includes("jhedlund.threads"));
}
function Ze(t, n) {
	let r = t.snapshotRead, i = t.configArtifactWriter, a = async (e) => {
		let r = t.channels.findLabeled;
		if (!r) throw Error("This community can't store thread marks.");
		return Xe(await r({
			creator: n,
			label: Ie
		}, {
			consistency: "strong",
			signal: e
		}), n)?.id;
	}, s = async (e, t) => {
		if (!r) throw Error("This community can't read thread marks.");
		return T(r, e, await o(e, Re), t);
	}, l;
	async function u(e) {
		if (l ??= await a(e), !l) return { parsed: {
			status: "ok",
			marks: He
		} };
		let t = await s(l, e), n = t && c(t, "op") !== "delete" ? t : void 0;
		return {
			channel: l,
			head: n,
			parsed: Ge(n?.content)
		};
	}
	async function d(n, r) {
		if (!i) throw Error("This community can't save thread marks.");
		if (l ??= await a(r), !l && (await t.channelCreation.create({
			name: Le,
			visibility: "private",
			labels: [Ie],
			system: !0
		}), l = await a(r), !l)) throw Error("The new thread-marks store isn't readable yet. Try again.");
		let u = await o(l, Re);
		for (let t = 1;; t++) {
			let a = await s(l, r), o = Ge((a && c(a, "op") !== "delete" ? a : void 0)?.content);
			if (o.status !== "ok") throw Error(o.reason);
			let d = qe(o.marks, n), f = await i.sign({
				kind: e,
				created_at: Math.floor(Date.now() / 1e3),
				content: Ke(d),
				tags: [
					["ar", "1"],
					["d", u],
					["h", l],
					["type", Re],
					["title", ze],
					["op", a ? c(a, "op") === "delete" ? "restore" : "update" : "create"],
					...a ? [["prev", a.id]] : []
				]
			}, r);
			try {
				return await i.publish(f, r), {
					channel: l,
					head: f,
					parsed: {
						status: "ok",
						marks: d
					}
				};
			} catch (e) {
				let n = e?.reason?.toString() ?? (e instanceof Error ? e.message : String(e));
				if (/^duplicate:/.test(n)) return {
					channel: l,
					head: f,
					parsed: {
						status: "ok",
						marks: d
					}
				};
				if (!C(n) || t >= 3) throw Error(C(n) ? "Thread marks kept changing on another device. Try again." : n);
			}
		}
	}
	function f(e, n) {
		return t.artifacts.follow([e], (t) => {
			t.some((t) => c(t, "type") === "jhedlund.thread-marks" && c(t, "h") === e) && n();
		});
	}
	return {
		load: u,
		write: d,
		follow: f
	};
}
// src/ChannelFilter.tsx
function Qe({ value: e, choices: t, onChange: n }) {
	let [r, i] = F.useState(!1), [a, o] = F.useState(0), s = F.useRef(null), c = F.useRef(null), l = F.useId(), u = t.find((t) => t.value === e) ?? t[0];
	F.useEffect(() => {
		if (!r) return;
		let e = (e) => {
			let t = e.target;
			!c.current?.contains(t) && !s.current?.contains(t) && i(!1);
		};
		return document.addEventListener("pointerdown", e, !0), c.current?.focus(), () => document.removeEventListener("pointerdown", e, !0);
	}, [r]);
	let d = (e) => {
		i(!1), s.current?.focus(), e && n(e.value);
	};
	F.useEffect(() => {
		r && c.current?.querySelector(`[id="${l}-${a}"]`)?.scrollIntoView({ block: "nearest" });
	}, [
		r,
		a,
		l
	]);
	let f = () => {
		o(Math.max(0, t.findIndex((t) => t.value === e))), i(!0);
	};
	return /* @__PURE__ */ F.createElement("span", { style: {
		position: "relative",
		display: "inline-flex"
	} }, /* @__PURE__ */ F.createElement("button", {
		ref: s,
		type: "button",
		className: "text-body-sm",
		"aria-haspopup": "listbox",
		"aria-expanded": r,
		"aria-controls": r ? l : void 0,
		"aria-label": `Channel: ${u?.label ?? ""}`,
		onClick: () => r ? i(!1) : f(),
		onKeyDown: (e) => {
			(e.key === "ArrowDown" || e.key === "ArrowUp") && (e.preventDefault(), f());
		},
		style: {
			display: "inline-flex",
			alignItems: "center",
			gap: "var(--space-1)",
			height: "1.75rem",
			padding: "0 var(--space-2)",
			border: "1px solid var(--border-color-standard, rgba(127,127,127,.3))",
			borderRadius: "var(--radius-control, 6px)",
			background: "transparent",
			color: "inherit",
			cursor: "pointer",
			maxWidth: "16rem"
		}
	}, /* @__PURE__ */ F.createElement("span", { style: {
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap"
	} }, u?.label), /* @__PURE__ */ F.createElement(De, { size: 14 })), r && /* @__PURE__ */ F.createElement("div", {
		ref: c,
		id: l,
		role: "listbox",
		tabIndex: -1,
		"aria-label": "Channel",
		"aria-activedescendant": `${l}-${a}`,
		onKeyDown: (e) => {
			e.key === "Escape" || e.key === "Tab" ? (e.preventDefault(), d(void 0)) : e.key === "ArrowDown" ? (e.preventDefault(), o((e) => Math.min(t.length - 1, e + 1))) : e.key === "ArrowUp" ? (e.preventDefault(), o((e) => Math.max(0, e - 1))) : e.key === "Home" ? (e.preventDefault(), o(0)) : e.key === "End" ? (e.preventDefault(), o(t.length - 1)) : (e.key === "Enter" || e.key === " ") && (e.preventDefault(), d(t[a]));
		},
		style: {
			position: "absolute",
			top: "calc(100% + 4px)",
			insetInlineStart: 0,
			zIndex: 20,
			minWidth: "12rem",
			maxWidth: "20rem",
			maxHeight: "18rem",
			overflowY: "auto",
			padding: "var(--space-1)",
			borderRadius: "var(--radius-panel, 10px)",
			background: "var(--surface-popover, Canvas)",
			boxShadow: "var(--shadow-panel, 0 8px 24px rgba(0,0,0,.25))",
			outline: "none"
		}
	}, t.map((t, n) => /* @__PURE__ */ F.createElement("div", {
		key: t.value || "all",
		id: `${l}-${n}`,
		role: "option",
		"aria-selected": t.value === e,
		className: "text-body-sm",
		onPointerMove: () => o(n),
		onClick: () => d(t),
		style: {
			display: "flex",
			alignItems: "center",
			justifyContent: "space-between",
			gap: "var(--space-2)",
			padding: "var(--space-1) var(--space-2)",
			borderRadius: "var(--radius-row, 6px)",
			cursor: "pointer",
			background: n === a ? "var(--surface-navigation-selected, rgba(127,127,127,.15))" : "transparent",
			fontWeight: t.value === e ? "var(--type-weight-semibold, 600)" : void 0
		}
	}, /* @__PURE__ */ F.createElement("span", { style: {
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap"
	} }, t.label)))));
}
// src/cache.ts
var $e = "jhedlund.threads.cache.v1:", et = 500, tt = () => {
	try {
		return globalThis.localStorage;
	} catch {
		return;
	}
}, nt = (e) => {
	let t = e;
	return !!t && typeof t.title == "string" && typeof t.channel == "string" && typeof t.root == "string" && typeof t.revision == "string" && typeof t.updatedAt == "number";
};
function rt(e, t = tt()) {
	try {
		let n = t?.getItem($e + e);
		if (!n) return;
		let r = JSON.parse(n);
		if (!r || !Array.isArray(r.titles)) return;
		let i = {};
		for (let [e, t] of Object.entries(r.activity ?? {})) t && typeof t.at == "number" && Array.isArray(t.ids) && (i[e] = {
			at: t.at,
			ids: t.ids.filter((e) => typeof e == "string")
		});
		let a = r.marks;
		return {
			titles: r.titles.filter(nt),
			activity: i,
			...a && typeof a == "object" && a.marks && typeof a.marks.pins == "object" && typeof a.marks.done == "object" && { marks: {
				...typeof a.channel == "string" && { channel: a.channel },
				marks: a.marks
			} }
		};
	} catch {
		return;
	}
}
function it(e, t, n = tt()) {
	try {
		let r = [...t.titles].sort((e, t) => t.updatedAt - e.updatedAt).slice(0, et), i = new Set(r.map((e) => `${e.channel} ${e.root}`)), a = Object.fromEntries(Object.entries(t.activity).filter(([e]) => i.has(e)));
		n?.setItem($e + e, JSON.stringify({
			...t,
			titles: r,
			activity: a
		}));
	} catch {}
}
// src/ThreadsPage.tsx
var Y = "", at = 4e3, ot = 6e4, X = (e) => e instanceof Error ? e.message : String(e), Z = "var(--space-2) var(--space-panel-inset, 1rem)", Q = {
	display: "inline-flex",
	alignItems: "center",
	justifyContent: "center",
	width: "1.75rem",
	height: "1.75rem",
	padding: 0,
	border: "none",
	borderRadius: "var(--radius-control, 6px)",
	background: "transparent",
	color: "var(--text-subtle)",
	cursor: "pointer"
};
function st({ relay: e, navigation: t, renameHint: n }) {
	let r = G(e), { viewer: i, scope: a } = r, o = r.status === "ready" && !!i && !!a?.endsWith(`:${i}`);
	return /* @__PURE__ */ F.createElement("div", {
		"data-jhedlund-threads": "",
		style: {
			display: "flex",
			flexDirection: "column",
			height: "100%",
			minHeight: 0
		}
	}, o && i && a ? /* @__PURE__ */ F.createElement(dt, {
		key: `${a}:${r.generation}`,
		session: r.session,
		viewer: i,
		scope: a,
		communityOrigin: a.slice(0, -(i.length + 1)),
		navigation: t,
		renameHint: n
	}) : /* @__PURE__ */ F.createElement(F.Fragment, null, /* @__PURE__ */ F.createElement(ct, null), /* @__PURE__ */ F.createElement("p", {
		className: "text-body text-subtle",
		style: {
			margin: 0,
			padding: Z
		}
	}, r.status === "connecting" ? "Connecting…" : "Choose a community to see its threads.")));
}
function ct({ onRefresh: e }) {
	return /* @__PURE__ */ F.createElement("header", { style: {
		display: "flex",
		alignItems: "center",
		justifyContent: "space-between",
		gap: "var(--space-2)",
		padding: Z,
		flex: "none"
	} }, /* @__PURE__ */ F.createElement("h1", { style: {
		margin: 0,
		fontSize: "1rem"
	} }, "Threads"), e && /* @__PURE__ */ F.createElement("button", {
		type: "button",
		style: Q,
		"aria-label": "Refresh threads",
		title: "Refresh",
		onClick: e
	}, /* @__PURE__ */ F.createElement(Te, null)));
}
function lt({ title: e, onDone: t }) {
	let n = F.useRef(!1), r = (e) => {
		n.current || (n.current = !0, t(e));
	};
	return /* @__PURE__ */ F.createElement("input", {
		"aria-label": `Title for ${e}`,
		defaultValue: e,
		autoFocus: !0,
		style: {
			width: "100%",
			boxSizing: "border-box"
		},
		onKeyDown: (e) => {
			e.key === "Enter" && r(e.currentTarget.value), e.key === "Escape" && r(void 0);
		},
		onBlur: (e) => r(e.currentTarget.value)
	});
}
var $ = /* @__PURE__ */ new WeakMap();
function ut(e, t, n, r) {
	let i = F.useMemo(() => Ze(e, t), [e, t]), [a, o] = F.useState(() => $.get(e) ?? (r && {
		channel: r.channel,
		parsed: {
			status: "ok",
			marks: r.marks
		}
	})), [s, c] = F.useState([]), [l, u] = F.useState(), [d, f] = F.useState(() => $.has(e) || !!r), p = F.useRef(Promise.resolve()), m = F.useCallback((t) => {
		$.set(e, t), o(t);
	}, [e]);
	F.useEffect(() => {
		let e = new AbortController(), { signal: t } = e;
		return p.current = p.current.then(() => i.load(AbortSignal.any([t, AbortSignal.timeout(2e4)])).then((e) => {
			t.aborted || m(e);
		}).catch((e) => {
			t.aborted || u(X(e));
		}).finally(() => {
			t.aborted || f(!0);
		})), () => e.abort();
	}, [
		i,
		m,
		n
	]);
	let h = a?.channel;
	return F.useEffect(() => {
		if (h || !a || a.parsed.status !== "ok") return;
		let e = new AbortController(), t = setInterval(() => {
			p.current = p.current.then(() => i.load(AbortSignal.any([e.signal, AbortSignal.timeout(2e4)])).then((t) => {
				!e.signal.aborted && t.channel && m(t);
			}).catch(() => {}));
		}, ot);
		return () => {
			clearInterval(t), e.abort();
		};
	}, [
		i,
		m,
		h,
		a
	]), F.useEffect(() => {
		if (!h) return;
		let e, t = new AbortController(), n = i.follow(h, () => {
			clearTimeout(e), e = setTimeout(() => {
				p.current = p.current.then(() => i.load(AbortSignal.any([t.signal, AbortSignal.timeout(2e4)])).then((e) => {
					t.signal.aborted || m(e);
				}).catch(() => {}));
			}, 300);
		});
		return () => {
			clearTimeout(e), t.abort(), n();
		};
	}, [
		i,
		m,
		h
	]), {
		marks: F.useMemo(() => {
			if (a?.parsed.status !== "ok") return;
			let e = a.parsed.marks;
			for (let t of s) e = qe(e, t);
			return e;
		}, [a, s]),
		mark: F.useCallback((e, t, n, r) => {
			u(void 0);
			let a = {
				kind: e,
				root: t.root,
				channel: t.channel,
				on: n,
				at: Date.now(),
				...e === "done" && n && {
					activityAt: t.activeAt,
					activityIds: r?.at === t.activeAt ? r.ids : []
				}
			};
			c((e) => [...e, a]);
			let o = () => c((e) => e.filter((e) => e !== a));
			p.current = p.current.then(async () => {
				try {
					m(await i.write(a, AbortSignal.timeout(2e4)));
				} catch (e) {
					u(X(e)), await i.load(AbortSignal.timeout(2e4)).then(m).catch(() => {});
				} finally {
					o();
				}
			});
		}, [i, m]),
		error: l,
		settled: d,
		readOnly: a?.parsed.status === "unreadable" ? a.parsed.reason : void 0,
		saved: a
	};
}
function dt({ session: e, viewer: t, scope: n, communityOrigin: r, navigation: i, renameHint: a }) {
	let o = he(e), s = H(e), c = fe(e), l = F.useMemo(() => rt(n), [n]), u = F.useMemo(() => c.titles ? [...c.titles.values()] : l?.titles, [c.titles, l]), d = pe(e), p = me(e), [m, g] = F.useState(0), _ = ut(e, t, m, l?.marks), { marks: v } = _, [y, b] = F.useState(), [x, ee] = F.useState(Y), [S, C] = F.useState(), [w, T] = F.useState(), [E, te] = F.useState(!1), O = e.snapshotRead, k = e.configArtifactWriter, A = y ?? _.error ?? c.error, j = () => {
		b(void 0), U(e).refresh(), g((e) => e + 1);
	}, M = ge(e, F.useMemo(() => [...new Set(u?.map((e) => e.channel))], [u])), N = F.useCallback((e, t) => {
		let n = h(e, t), r = [], i = d.get(n);
		i && r.push(i);
		let a = M.latest.get(n);
		a && a.id !== t && r.push({
			at: a.at,
			ids: [a.id]
		});
		let o = l?.activity[n];
		o && !p && r.push(o);
		let s;
		for (let e of r) !s || e.at > s.at ? s = e : e.at === s.at && (s = {
			at: e.at,
			ids: [.../* @__PURE__ */ new Set([...s.ids, ...e.ids])].sort()
		});
		return s;
	}, [
		d,
		M.latest,
		l,
		p
	]), P = F.useMemo(() => u?.map((e) => ({
		...e,
		activeAt: Math.max(e.updatedAt, N(e.channel, e.root)?.at ?? 0)
	})), [u, N]), I = _.saved;
	F.useEffect(() => {
		let e = c.titles;
		if (!e) return;
		let t = setTimeout(() => {
			let t = [...e.values()];
			it(n, {
				titles: t,
				activity: Object.fromEntries(t.flatMap((e) => {
					let t = N(e.channel, e.root);
					return t ? [[h(e.channel, e.root), t]] : [];
				})),
				...I?.parsed.status === "ok" && { marks: {
					...I.channel && { channel: I.channel },
					marks: I.parsed.marks
				} }
			});
		}, 1e3);
		return () => clearTimeout(t);
	}, [
		n,
		c.titles,
		N,
		I
	]);
	let ne = async (e, t) => {
		if (C(void 0), O && k) {
			T(e.root), b(void 0);
			try {
				let n = t === void 0 ? void 0 : f(t);
				if (n === e.title) return;
				let r = await D(O, k, e, n, AbortSignal.timeout(2e4));
				s.apply(e.channel, e.root, n && r ? {
					title: n,
					channel: e.channel,
					root: e.root,
					revision: r,
					updatedAt: Math.floor(Date.now() / 1e3)
				} : void 0);
			} catch (e) {
				b(X(e));
			} finally {
				T(void 0);
			}
		}
	}, L = (P ?? []).filter((e) => x === Y || e.channel === x).sort((e, t) => t.activeAt - e.activeAt), re = [...new Set((P ?? []).map((e) => e.channel))].map((e) => ({
		value: e,
		label: o.get(e) ?? "Conversation"
	})).sort((e, t) => e.label.localeCompare(t.label)), R = (e) => M.unread.get(h(e.channel, e.root)) ?? 0, z = (e) => {
		let t = N(e.channel, e.root);
		return t?.at === e.activeAt ? t.ids : [];
	}, B = [...M.working.values()].some((e) => e.startedAt !== void 0), [V, ie] = F.useState(Date.now);
	F.useEffect(() => {
		if (!B) return;
		ie(Date.now());
		let e = setInterval(() => ie(Date.now()), 1e3);
		return () => clearInterval(e);
	}, [B]);
	let ae = async (t) => {
		b(void 0);
		try {
			let n;
			try {
				n = e.unread.prepareThreadRead(t.channel, t.root);
			} catch {
				await e.read([{
					ids: [t.root],
					"#h": [t.channel],
					limit: 1
				}], { signal: AbortSignal.timeout(2e4) }), n = e.unread.prepareThreadRead(t.channel, t.root);
			}
			await n();
		} catch (e) {
			b(X(e));
		}
	}, oe = (e) => void i.open({
		version: 1,
		kind: "conversation",
		scope: {
			viewer: t,
			communityOrigin: r
		},
		channelId: e.channel,
		messageId: e.root,
		threadRootId: e.root
	}), se = !!v && !_.readOnly, ce = (e) => {
		let t = !!v?.pins[e.root], n = R(e), r = !n && Je(v?.done[e.root], e.activeAt, z(e)), i = M.working.get(h(e.channel, e.root)), a = i && `${i.agents.length === 1 ? "An agent is" : `${i.agents.length} agents are`} working${i.startedAt === void 0 ? "" : ` for ${ue(i.startedAt, V)}`}`;
		return /* @__PURE__ */ F.createElement("li", {
			key: `${e.channel} ${e.root}`,
			style: { listStyle: "none" }
		}, S === e.root ? /* @__PURE__ */ F.createElement("div", { style: { padding: "var(--space-1) var(--space-2)" } }, /* @__PURE__ */ F.createElement(lt, {
			title: e.title,
			onDone: (t) => t === void 0 ? C(void 0) : void ne(e, t)
		})) : /* @__PURE__ */ F.createElement("div", {
			"data-row": "",
			onContextMenu: (t) => {
				k && !w && (t.preventDefault(), C(e.root));
			},
			style: {
				position: "relative",
				display: "flex",
				alignItems: "center",
				gap: "var(--space-2)",
				padding: "var(--space-1) var(--space-1) var(--space-1) var(--space-2)",
				borderRadius: "var(--radius-control, 6px)"
			}
		}, /* @__PURE__ */ F.createElement("button", {
			type: "button",
			"aria-label": `Open ${e.title}`,
			"aria-busy": w === e.root || void 0,
			onClick: () => oe(e),
			style: {
				position: "absolute",
				inset: 0,
				padding: 0,
				border: "none",
				borderRadius: "inherit",
				background: "transparent",
				cursor: "pointer"
			}
		}), /* @__PURE__ */ F.createElement("span", { style: {
			position: "relative",
			display: "flex",
			flexDirection: "column",
			minWidth: 0,
			flex: 1,
			pointerEvents: "none"
		} }, /* @__PURE__ */ F.createElement("span", { style: {
			display: "flex",
			alignItems: "center",
			gap: "var(--space-1)",
			minWidth: 0
		} }, /* @__PURE__ */ F.createElement("span", {
			className: "text-body",
			style: {
				overflow: "hidden",
				textOverflow: "ellipsis",
				whiteSpace: "nowrap",
				minWidth: 0,
				color: n ? "var(--text-navigation-unread)" : "var(--text-navigation)",
				fontWeight: n ? "var(--type-weight-semibold, 600)" : void 0
			}
		}, e.title)), /* @__PURE__ */ F.createElement("span", { className: "text-caption text-subtle" }, o.get(e.channel) ?? "Conversation", " · ", de(e.activeAt, V))), i && /* @__PURE__ */ F.createElement("span", {
			className: "text-caption",
			role: "img",
			"aria-label": a,
			style: {
				position: "relative",
				pointerEvents: "none",
				display: "inline-flex",
				alignItems: "center",
				gap: "var(--space-1)",
				color: "var(--text-subtle)",
				fontVariantNumeric: "tabular-nums"
			}
		}, /* @__PURE__ */ F.createElement(Oe, null), i.startedAt !== void 0 && ue(i.startedAt, V)), n > 0 && /* @__PURE__ */ F.createElement("span", {
			className: "text-caption",
			"aria-label": `${n} unread ${n === 1 ? "reply" : "replies"}`,
			style: {
				position: "relative",
				pointerEvents: "none",
				minWidth: "1.25rem",
				padding: "0 0.375rem",
				borderRadius: "999px",
				textAlign: "center",
				background: "var(--affordance-prominent-mark)",
				color: "var(--text-on-prominent, #fff)"
			}
		}, n), /* @__PURE__ */ F.createElement("span", { style: {
			position: "relative",
			display: "flex",
			flex: "none"
		} }, k && /* @__PURE__ */ F.createElement("span", {
			"data-reveal": "",
			style: { marginInlineEnd: "var(--space-2)" }
		}, /* @__PURE__ */ F.createElement("button", {
			type: "button",
			style: Q,
			"aria-label": `Rename ${e.title}`,
			title: "Rename (or right-click the row)",
			disabled: !!w,
			onClick: () => C(e.root)
		}, /* @__PURE__ */ F.createElement(ye, null))), n > 0 && /* @__PURE__ */ F.createElement("span", { "data-reveal": "" }, /* @__PURE__ */ F.createElement("button", {
			type: "button",
			style: Q,
			"aria-label": `Mark ${e.title} read`,
			title: "Mark read",
			onClick: () => void ae(e)
		}, /* @__PURE__ */ F.createElement(we, null))), se && /* @__PURE__ */ F.createElement(F.Fragment, null, /* @__PURE__ */ F.createElement("span", { "data-reveal": r ? void 0 : "" }, /* @__PURE__ */ F.createElement("button", {
			type: "button",
			style: Q,
			"aria-label": `${r ? "Reopen" : "Mark done"} ${e.title}`,
			"aria-pressed": r,
			title: r ? "Reopen" : "Mark done",
			onClick: () => _.mark("done", e, !r, N(e.channel, e.root))
		}, r ? /* @__PURE__ */ F.createElement(Ce, null) : /* @__PURE__ */ F.createElement(Se, null))), /* @__PURE__ */ F.createElement("span", { "data-reveal": t ? void 0 : "" }, /* @__PURE__ */ F.createElement("button", {
			type: "button",
			style: Q,
			"aria-label": `${t ? "Unpin" : "Pin"} ${e.title}`,
			"aria-pressed": t,
			title: t ? "Unpin" : "Pin",
			onClick: () => _.mark("pins", e, !t)
		}, t ? /* @__PURE__ */ F.createElement(xe, null) : /* @__PURE__ */ F.createElement(be, null)))))));
	}, [W, le] = F.useState(!l);
	F.useEffect(() => {
		if (!W) return;
		let e = setTimeout(() => le(!1), at);
		return () => clearTimeout(e);
	}, [W]);
	let G = (!P || !_.settled || W && !p) && !A, K = Ye(L, v ?? {
		pins: {},
		done: {}
	}, R, z), q = (e, t) => /* @__PURE__ */ F.createElement("ul", {
		"aria-label": e,
		style: {
			margin: 0,
			padding: 0
		}
	}, t.map(ce)), J = (e) => /* @__PURE__ */ F.createElement("h2", {
		className: "text-caption text-subtle",
		style: {
			margin: "var(--space-2) var(--space-2) var(--space-1)",
			fontSize: "inherit"
		}
	}, e);
	return /* @__PURE__ */ F.createElement(F.Fragment, null, /* @__PURE__ */ F.createElement(ct, { onRefresh: j }), O ? /* @__PURE__ */ F.createElement(F.Fragment, null, /* @__PURE__ */ F.createElement("div", { style: {
		display: "flex",
		alignItems: "center",
		gap: "var(--space-1)",
		padding: Z,
		flex: "none"
	} }, /* @__PURE__ */ F.createElement(Qe, {
		value: x,
		choices: [{
			value: Y,
			label: "All channels"
		}, ...re],
		onChange: ee
	})), A && /* @__PURE__ */ F.createElement("p", {
		role: "alert",
		className: "text-body-sm",
		style: {
			margin: 0,
			padding: Z
		}
	}, A), _.readOnly && /* @__PURE__ */ F.createElement("p", {
		className: "text-body-sm text-subtle",
		style: {
			margin: 0,
			padding: Z
		}
	}, _.readOnly, " Pins and done are hidden until then."), /* @__PURE__ */ F.createElement("div", {
		style: {
			flex: 1,
			minHeight: 0,
			overflow: "auto",
			padding: Z
		},
		"aria-busy": G || void 0
	}, G ? /* @__PURE__ */ F.createElement("p", {
		className: "text-body text-subtle",
		role: "status",
		style: { margin: 0 }
	}, "Loading threads…") : P ? L.length === 0 ? /* @__PURE__ */ F.createElement("div", { style: {
		textAlign: "center",
		padding: "var(--space-panel-inset, 1rem)"
	} }, /* @__PURE__ */ F.createElement("p", {
		className: "text-body",
		style: { margin: 0 }
	}, P.length ? "No named threads here" : "No named threads"), /* @__PURE__ */ F.createElement("p", { className: "text-body-sm text-subtle" }, P.length ? "Choose All channels to see every named thread." : `Threads appear here once someone names them: ${a}, or ask an agent.`)) : /* @__PURE__ */ F.createElement(F.Fragment, null, K.pinned.length > 0 && /* @__PURE__ */ F.createElement(F.Fragment, null, J("Pinned"), q("Pinned threads", K.pinned)), K.pinned.length > 0 && K.active.length > 0 && /* @__PURE__ */ F.createElement("hr", { style: {
		border: "none",
		borderTop: "1px solid var(--border-color-standard, rgba(127,127,127,.25))",
		margin: "var(--space-2) var(--space-2)"
	} }), q("Named threads", K.active), K.done.length > 0 && /* @__PURE__ */ F.createElement("section", { "aria-label": "Done threads" }, /* @__PURE__ */ F.createElement("button", {
		type: "button",
		"aria-expanded": E,
		onClick: () => te((e) => !e),
		style: {
			...Q,
			width: "auto",
			gap: "var(--space-1)",
			padding: "0 var(--space-2)"
		}
	}, E ? /* @__PURE__ */ F.createElement(De, null) : /* @__PURE__ */ F.createElement(Ee, null), "Done (", K.done.length, ")"), E && q("Done threads", K.done))) : null, c.partial && /* @__PURE__ */ F.createElement("p", {
		className: "text-caption text-subtle",
		style: { margin: 0 }
	}, "Showing the most recently titled threads."))) : /* @__PURE__ */ F.createElement("p", {
		className: "text-body text-subtle",
		style: {
			margin: 0,
			padding: Z
		}
	}, "This community connection can't read thread titles."));
}
function ft({ relay: e }) {
	let t = G(e);
	return t.status === "ready" ? /* @__PURE__ */ F.createElement(pt, { session: t.session }) : null;
}
function pt({ session: e }) {
	let { titles: t } = fe(e), { unread: n, working: r } = ge(e, F.useMemo(() => [...new Set([...t?.values() ?? []].map((e) => e.channel))], [t]));
	if (!t) return null;
	let i = [...r.keys()].filter((e) => t.has(e)).length;
	if (i) return /* @__PURE__ */ F.createElement("span", {
		className: "text-caption",
		role: "img",
		"aria-label": `Agents working in ${i} named ${i === 1 ? "thread" : "threads"}`,
		style: {
			display: "inline-flex",
			alignItems: "center",
			gap: "var(--space-1)",
			color: "var(--text-subtle)"
		}
	}, /* @__PURE__ */ F.createElement(Oe, null), i);
	let a = [...n.keys()].filter((e) => t.has(e)).length;
	return a ? /* @__PURE__ */ F.createElement("span", {
		role: "img",
		"aria-label": `${a} unread named ${a === 1 ? "thread" : "threads"}`,
		style: {
			display: "block",
			width: "0.375rem",
			height: "0.375rem",
			borderRadius: "50%",
			background: "var(--affordance-prominent-mark)"
		}
	}) : null;
}
// src/index.tsx
var mt = "jhedlund.threads", ht = [
	"react",
	"pages",
	"relay",
	"navigation",
	"shortcuts",
	"conversation",
	"agents"
];
function gt(e) {
	I(e.react);
	let { relay: t, navigation: n } = e;
	e.effect(() => ie), e.effect(() => {
		let e = document.createElement("style");
		return e.dataset.plugin = mt, e.textContent = ke, document.head.append(e), () => e.remove();
	});
	let r = e.conversation.registerThreadLabel?.({
		id: "thread-title",
		title: "Thread name",
		label: (e, t, n) => H(e).get(t, n)?.title,
		subscribe: (e, t) => H(e).subscribe(t),
		rename: {
			label: "Rename thread",
			note: "Everyone in this channel sees this name.",
			save: (e, t, n, r) => Me(e, t, n, r)
		}
	}), i = !!r && r.renames === !0;
	e.pages.register({
		id: "threads",
		title: "Threads",
		primary: !0,
		icon: Fe,
		badge: () => /* @__PURE__ */ F.createElement(ft, { relay: t }),
		component: () => /* @__PURE__ */ F.createElement(st, {
			relay: t,
			navigation: n,
			renameHint: i ? "right-click a thread's tab and choose Rename thread" : "use Name thread… in a message's menu"
		})
	}), e.shortcuts.register({
		id: "open-threads",
		title: "Open Threads",
		binding: {
			key: "h",
			mod: !0,
			shift: !0
		},
		order: 10,
		allowInEditable: !0,
		run: () => {
			n.open({
				version: 1,
				kind: "plugin",
				pluginId: mt,
				pageId: "threads"
			});
		}
	}), e.conversation.registerAccessory({
		id: "thread-title",
		title: "Thread name",
		placement: "message",
		component: je
	}), i || e.conversation.registerMessageAction({
		id: "name-thread",
		title: "Name thread…",
		icon: ve,
		matches: (e) => !!e.channelId,
		component: Ne
	}), e.agents.addTool({
		name: te,
		description: O,
		inputSchema: k,
		call: P
	}), e.agents.addInstructions({
		id: "name-threads",
		text: A
	});
}
export { gt as apply, ht as inject };
