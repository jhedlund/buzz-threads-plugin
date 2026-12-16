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
var h = (e, t) => `${e} ${t.toLowerCase()}`, g = (e, t) => `buzz://message?channel=${e}&id=${t.toLowerCase()}&thread=${t.toLowerCase()}`;
async function _(e, t) {
	let n = /* @__PURE__ */ new Set();
	for (let r of e) {
		let e = c(r, "root"), i = c(r, "h");
		r.kind === 45010 && c(r, "type") === "buzz.thread-title" && e && i && t.has(i) && c(r, "d") === await s(e) && n.add(i);
	}
	return n;
}
function v(e, t, r, i, a) {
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
function y(e, t) {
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
async function b(n, r, i, a, o = Date.now()) {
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
async function ee(e, t, n) {
	let r = [], i = !1;
	for (let a = 0; a < t.length; a += 100) {
		let o = await S(e, t.slice(a, a + 100), n);
		r.push(...o.titles), i ||= o.partial;
	}
	return {
		titles: r,
		partial: i
	};
}
var x = 3;
async function S(n, r, i) {
	let a = /* @__PURE__ */ new Map();
	for (let o = 0; o <= x; o++) {
		a = /* @__PURE__ */ new Map();
		let o;
		for (let l = 0;; l += 499) {
			let u = await n([{
				kinds: [e],
				"#h": r,
				"#type": [t],
				artifact: "current",
				limit: 500,
				...l && { offset: l }
			}], { signal: i });
			if (o !== void 0 && !u.some((e) => e.id === o)) break;
			for (let e of u) {
				let t = m(e);
				t && r.includes(t.channel) && c(e, "d") === await s(t.root) && a.set(t.revision, t);
			}
			if (u.length < 500 || l + 500 - 1 > 1e4) return {
				titles: [...a.values()],
				partial: u.length >= 500
			};
			o = u.at(-1)?.id;
		}
	}
	return {
		titles: [...a.values()],
		partial: !0
	};
}
var C = 4;
async function w(e, t, r, i, a) {
	let o = /* @__PURE__ */ new Map(), s = /* @__PURE__ */ new Map();
	for (let { channel: e, root: n } of t) s.set(e, [...s.get(e) ?? [], n]);
	let c = [];
	for (let [e, t] of s) for (let n = 0; n < t.length; n += 100) c.push([e, t.slice(n, n + 100)]);
	let l = async () => {
		let t = c.shift();
		if (!t) return;
		let [s, u] = t;
		try {
			let t = await e([{
				kinds: n,
				"#e": u,
				"#h": [s],
				limit: 500
			}], { signal: r });
			if (v(t, /* @__PURE__ */ new Set([s]), new Set(u.map((e) => h(s, e))), o, i), t.length >= 500) {
				let e = Math.min(...t.map((e) => e.created_at)), n = u.filter((t) => {
					let n = o.get(h(s, t));
					return n === void 0 || !!i && n === e;
				});
				n.length && n.length < u.length && c.push([s, n]);
			}
		} catch (e) {
			r.throwIfAborted();
			for (let e of u) a?.add(h(s, e));
			console.warn("Thread activity read failed", e);
		}
		return l();
	};
	return await Promise.all(Array.from({ length: C }, l)), o;
}
var T = class extends Error {
	constructor() {
		super("Someone else changed this thread's title. Refresh to see the current one.");
	}
}, E = (e) => /^conflict:|artifact head changed|artifact identity is taken/.test(e), te = (e) => e?.reason?.toString() ?? (e instanceof Error ? e.message : String(e));
async function D(t, n, r, i) {
	let a = await t([{
		kinds: [e],
		"#h": [n],
		"#d": [r],
		limit: 1,
		consistency: "strong"
	}], { signal: i }), [o] = a;
	return a.length === 1 && o && c(o, "d") === r ? o : void 0;
}
async function O(e, t, n) {
	let r = n.toLowerCase();
	return e.kind === 45010 && c(e, "type") === "buzz.thread-title" && c(e, "h") === t && c(e, "root")?.toLowerCase() === r && c(e, "d") === await s(r);
}
var k = "Another record holds this thread's title slot, so its title can't be changed here.";
async function ne(e, t, n) {
	let r = await e.sign(t, n);
	try {
		await e.publish(r, n);
	} catch (e) {
		let t = te(e);
		if (/^duplicate:/.test(t)) return r;
		throw E(t) ? new T() : Error(t);
	}
	return r;
}
async function re(e, t, n, r, i) {
	let a = await D(e, n.channel, await s(n.root), i);
	if (a && !await O(a, n.channel, n.root)) throw Error(k);
	let o = a && {
		id: a.id,
		deleted: c(a, "op") === "delete",
		title: c(a, "title")
	}, l = o && !o.deleted ? o.id : void 0;
	if (l !== n.revision) throw new T();
	let u = y(o, r);
	if (u.op === "unchanged") return l;
	let d = await ne(t, await b(n.channel, n.root, u, r), i);
	return r === void 0 ? void 0 : d.id;
}
// src/agent.ts
var ie = "threads_title", ae = "A thread's shared title, shown to everyone in the channel. thread: any message id in the thread (default: the thread you are working in). Without title, reads it; with title, sets it. if_unset: true names the thread only if nobody has.", oe = {
	type: "object",
	properties: {
		title: { type: "string" },
		thread: { type: "string" },
		if_unset: { type: "boolean" }
	}
}, A = "Named threads (Threads plugin): give threads a short title so people can find them.\n- When a new top-level message names you, call `threads_title` with `if_unset: true` and a 3–7 word title saying what the thread is about, before your first reply.\n- When you start a new thread yourself (for example, splitting off work), call `threads_title` with `thread` set to the new root message's id, `if_unset: true`, and a 3–7 word title.\nDon't rename a thread someone already named unless asked.\n- If the Threads plugin wakes you because a thread has no title, name it as above and end the turn without posting.", j = /^[0-9a-f]{64}$/i;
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
		if (n && c(n, "d") === l) {
			if (!await O(n, a, o)) throw Error(k);
			return {
				id: n.id,
				deleted: c(n, "op") === "delete",
				title: c(n, "title")
			};
		}
	};
	if (r.title === void 0) {
		let e = await u();
		return e && !e.deleted && e.title ? e.title : "No title.";
	}
	if (typeof r.title != "string") throw Error("title must be a string.");
	let d = f(r.title);
	if (!d) throw Error("title is empty.");
	let p = async (e) => (t.signal?.throwIfAborted(), await t.publish(await b(a, o, e, d)), `Titled the thread ${o}: ${d}`);
	if (r.if_unset === !0) {
		try {
			return await p({ op: "create" });
		} catch (e) {
			if (!E(N(e))) throw e;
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
			if (!E(N(e))) throw e;
			return `Already titled: ${(await u())?.title ?? ""}`;
		}
	}
	let m = y(await u(), d);
	if (m.op === "unchanged") return `Unchanged: ${d}`;
	try {
		return await p(m);
	} catch (e) {
		throw E(N(e)) ? Error("Someone changed the title at the same moment; read it and try again.") : e;
	}
}
// src/react.ts
var F;
function I(e) {
	F = e;
}
// src/stores.ts
var L = 300, R = 5e3, se = 3e5, z = (e, t = Math.random) => Math.min(R * 2 ** (e - 1), se) * (.5 + t()), B = /* @__PURE__ */ new WeakMap(), V = /* @__PURE__ */ new WeakMap(), H = /* @__PURE__ */ new Set();
function ce() {
	for (let e of [...H]) e();
	H.clear(), B = /* @__PURE__ */ new WeakMap(), V = /* @__PURE__ */ new WeakMap();
}
function U(e) {
	let t = B.get(e);
	return t || B.set(e, t = le(e)), t;
}
function le(e) {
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
		let s = new AbortController(), { signal: c } = s, l = /* @__PURE__ */ new Set(), u = /* @__PURE__ */ new Set(), d, f, p = 0, m = !1, g = /* @__PURE__ */ new Set(), v = (e, t) => {
			m = !0, ee(i, e, c).then((i) => {
				if (c.aborted) return;
				let a = new Map(t ? [] : [...n.titles ?? []].filter(([, t]) => !e.includes(t.channel)));
				for (let e of i.titles) a.set(h(e.channel, e.root), e);
				if (g = new Set(t ? [] : [...g].filter((t) => !e.includes(t))), i.partial) for (let t of e) g.add(t);
				for (let t of e) u.delete(t);
				u.size || (p = 0), r({
					titles: a,
					partial: g.size > 0,
					error: void 0
				});
			}).catch((t) => {
				if (!c.aborted) {
					for (let t of e) u.add(t), l.delete(t);
					p += 1, clearTimeout(f), f = setTimeout(() => {
						for (let e of u) l.add(e);
						u.clear(), y();
					}, z(p)), r({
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
		}, b = e.artifacts.follow(t, (e) => {
			_(e, o).then((e) => {
				if (!c.aborted && e.size) {
					for (let t of e) u.has(t) || l.add(t);
					l.size && !m && (clearTimeout(d), d = setTimeout(y, L));
				}
			});
		});
		v(t, !0), a = () => {
			s.abort(), clearTimeout(d), clearTimeout(f), b();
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
	return H.add(() => {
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
function ue(e) {
	let t;
	for (let n of e) n && (!t || n.at > t.at ? t = n : n.at === t.at && (t = {
		at: n.at,
		ids: [.../* @__PURE__ */ new Set([...t.ids, ...n.ids])].sort()
	}));
	return t;
}
function W(e) {
	let t = V.get(e);
	return t || V.set(e, t = G(e)), t;
}
function G(e) {
	let t = U(e), n = /* @__PURE__ */ new Set(), r = /* @__PURE__ */ new Map(), i = /* @__PURE__ */ new Map(), a = /* @__PURE__ */ new Set(), o = /* @__PURE__ */ new Set(), s = 0, c, l = /* @__PURE__ */ new Map(), u = new AbortController(), d = !1, f = 0, p = !1, m = () => {
		l = new Map([...r].map(([e, t]) => [e, {
			at: t,
			ids: [...i.get(e) ?? []].sort()
		}]));
		for (let e of [...n]) e();
	}, g = () => {
		let n = t.snapshot().titles;
		if (!n) return;
		p || (p = !0, n.size || m());
		let l = !1;
		for (let e of [...r.keys()]) n.has(e) || (l = r.delete(e) || l, i.delete(e));
		for (let e of [...a]) n.has(e) || a.delete(e);
		for (let e of [...o]) n.has(e) || o.delete(e);
		l && m();
		let d = [...n].filter(([e]) => !a.has(e));
		if (!d.length) return;
		for (let [e] of d) a.add(e);
		let h = /* @__PURE__ */ new Map(), _ = /* @__PURE__ */ new Set(), v = u.signal;
		f++, w((t, n) => e.read(t, n), d.map(([, e]) => e), v, h, _).then((e) => {
			if (v.aborted) return;
			for (let [e] of d) _.has(e) || o.add(e);
			for (let e of _) a.delete(e);
			_.size ? c === void 0 && (s++, c = setTimeout(() => {
				c = void 0, v.aborted || g();
			}, z(s))) : s = 0;
			let n = t.snapshot().titles;
			for (let [t, a] of e) {
				let e = r.get(t) ?? 0;
				if (!n?.has(t) || a < e) continue;
				let o = h.get(t) ?? /* @__PURE__ */ new Set();
				i.set(t, a > e ? o : /* @__PURE__ */ new Set([...i.get(t) ?? [], ...o])), r.set(t, a);
			}
		}, () => {}).finally(() => {
			f--, m();
		});
	}, _ = () => {
		d = !0;
		let a = t.subscribe(g), o = e.subscribeLive(({ events: e }) => {
			let n = t.snapshot().titles;
			n?.size && v(e, new Set([...n.values()].map((e) => e.channel)), new Set(n.keys()), r, i) && m();
		}, { replay: !0 });
		H.add(() => {
			clearTimeout(c), u.abort(), n.clear(), a(), o();
		}), g();
	};
	return {
		snapshot: () => l,
		settled: () => p && f === 0,
		known: (e, t) => o.has(h(e, t)),
		subscribe(e) {
			return n.add(e), d || _(), () => {
				n.delete(e);
			};
		},
		refresh() {
			u.abort(), u = new AbortController(), clearTimeout(c), c = void 0, s = 0, a.clear(), o.clear(), t.refresh(), g();
		}
	};
}
// src/marks.ts
var K = "jhedlund.threads", de = "Threads marks", q = "jhedlund.thread-marks", fe = "Thread marks", J = /^[0-9a-f]{64}$/, pe = 50, Y = {
	pins: {},
	done: {}
}, me = (e) => typeof e == "number" && Number.isFinite(e) && e >= 0;
function he(e) {
	let t = {};
	if (!e || typeof e != "object" || Array.isArray(e)) return t;
	for (let [n, r] of Object.entries(e)) {
		let e = r;
		if (!J.test(n) || !e || typeof e.channel != "string" || !e.channel || !me(e.at)) continue;
		let i = e.activityIds, a = me(e.activityAt) && (i === void 0 || Array.isArray(i) && i.length <= pe && i.every((e) => typeof e == "string"));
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
function X(e) {
	if (e === void 0) return {
		status: "ok",
		marks: Y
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
			pins: he(r),
			done: he(i)
		}
	};
}
var ge = (e) => JSON.stringify({
	version: 1,
	pins: e.pins,
	done: e.done
});
function _e(e, t) {
	let n = t.root.toLowerCase(), r = { ...e[t.kind] };
	t.on ? r[n] = {
		channel: t.channel,
		at: t.at,
		...t.kind === "done" && t.activityAt !== void 0 && {
			activityAt: t.activityAt,
			activityIds: [...t.activityIds ?? []].sort().slice(0, pe)
		}
	} : delete r[n];
	let i = Object.entries(r), a = i.length <= 500 ? r : Object.fromEntries(i.sort(([, e], [, t]) => t.at - e.at).slice(0, 500));
	return {
		...e,
		[t.kind]: a
	};
}
function ve(e, t, n = []) {
	if (!e) return !1;
	if (e.activityAt === void 0) return t * 1e3 <= e.at;
	let r = e.activityIds ?? [];
	return t < e.activityAt || t === e.activityAt && n.every((e) => r.includes(e));
}
function ye(e, t, n, r = () => []) {
	let i = [], a = [], o = [];
	for (let s of e) t.pins[s.root] ? i.push(s) : !n(s) && ve(t.done[s.root], s.activeAt, r(s)) ? o.push(s) : a.push(s);
	return {
		pinned: i,
		active: a,
		done: o
	};
}
function be(e, t, n = 10) {
	let r = e.filter((e, r) => r < n || t(e)), i = e.length - r.length;
	return i < 2 ? {
		shown: [...e],
		hidden: 0
	} : {
		shown: r,
		hidden: i
	};
}
function xe(e, t) {
	return e.find((e) => e.channelType === "system" && e.creator === t && !e.archived && !!e.labels?.includes("jhedlund.threads"));
}
function Se(t, n) {
	let r = t.snapshotRead, i = t.configArtifactWriter, a = async (e) => {
		let r = t.channels.findLabeled;
		if (!r) throw Error("This community can't store thread marks.");
		return xe(await r({
			creator: n,
			label: K
		}, {
			consistency: "strong",
			signal: e
		}), n)?.id;
	}, s = async (e, t) => {
		if (!r) throw Error("This community can't read thread marks.");
		return D(r, e, await o(e, q), t);
	}, l;
	async function u(e) {
		if (l ??= await a(e), !l) return { parsed: {
			status: "ok",
			marks: Y
		} };
		let t = await s(l, e), n = t && c(t, "op") !== "delete" ? t : void 0;
		return {
			channel: l,
			head: n,
			parsed: X(n?.content)
		};
	}
	async function d(n, r) {
		if (!i) throw Error("This community can't save thread marks.");
		if (l ??= await a(r), !l && (await t.channelCreation.create({
			name: de,
			visibility: "private",
			labels: [K],
			system: !0
		}), l = await a(r), !l)) throw Error("The new thread-marks store isn't readable yet. Try again.");
		let u = await o(l, q);
		for (let t = 1;; t++) {
			let a = await s(l, r), o = X((a && c(a, "op") !== "delete" ? a : void 0)?.content);
			if (o.status !== "ok") throw Error(o.reason);
			let d = _e(o.marks, n), f = await i.sign({
				kind: e,
				created_at: Math.floor(Date.now() / 1e3),
				content: ge(d),
				tags: [
					["ar", "1"],
					["d", u],
					["h", l],
					["type", q],
					["title", fe],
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
				if (!E(n) || t >= 3) throw Error(E(n) ? "Thread marks kept changing on another device. Try again." : n);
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
// src/marksState.ts
var Ce = 6e4, we = 300, Te = 2e4, Ee = {
	after: (e, t) => setTimeout(t, e),
	every: (e, t) => setInterval(t, e),
	cancel: (e) => {
		clearTimeout(e), clearInterval(e);
	},
	now: () => Date.now()
}, De = (e) => e instanceof Error ? e.message : String(e);
function Oe(e, t, n = Ee) {
	let r = Se(e, t), i = /* @__PURE__ */ new Set(), a, o = [], s, c = !1, l = { settled: c }, u = Promise.resolve(), d = !1, f = new AbortController(), p = -Infinity, m, h = 0, g = !1, _ = !1, v = 0, y, b = () => i.size > 0, ee = () => !a || g || n.now() - p > 15e3, x = () => {
		let e;
		if (a?.parsed.status === "ok") {
			e = a.parsed.marks;
			for (let t of o) e = _e(e, t);
		}
		l = {
			saved: a,
			marks: e,
			error: s,
			settled: c,
			readOnly: a?.parsed.status === "unreadable" ? a.parsed.reason : void 0
		};
		for (let e of [...i]) e();
	}, S = (e) => {
		if (d) return;
		let t = e.channel !== a?.channel;
		a = e, p = n.now(), x(), t && m && E();
	}, C = () => AbortSignal.any([f.signal, AbortSignal.timeout(Te)]), w = (e) => {
		u = u.then(() => d ? void 0 : e());
	}, T = (e) => w(() => {
		let t = h;
		return r.load(C()).then((e) => {
			d || (v = 0, h === t && (g = !1), _ && (_ = !1, s = void 0), S(e));
		}).catch((t) => {
			d || (v++, (e || _ || !a) && (s = De(t), _ = !0, x()), b() && y === void 0 && (y = n.after(z(v), () => {
				y = void 0, b() && T(!1);
			})));
		}).finally(() => {
			!d && !c && (c = !0, x());
		});
	}), E = () => {
		m?.();
		let e = a?.channel;
		if (e) {
			let t, i = r.follow(e, () => {
				h++, g = !0, t !== void 0 && n.cancel(t), t = n.after(we, () => T(!1));
			});
			m = () => {
				t !== void 0 && n.cancel(t), i();
			};
		} else {
			let e = n.every(Ce, () => {
				a && !a.channel && a.parsed.status === "ok" && T(!1);
			});
			m = () => n.cancel(e);
		}
	};
	return {
		snapshot: () => l,
		subscribe(e) {
			return d ? () => {} : (i.add(e), i.size === 1 && (ee() && T(!0), E()), () => {
				i.delete(e) && !i.size && (m?.(), m = void 0, y !== void 0 && n.cancel(y), y = void 0, a && !g && !_ && (p = n.now()));
			});
		},
		reload() {
			s = void 0, _ = !1, x(), T(!0);
		},
		mark(e) {
			if (d) return Promise.resolve(void 0);
			s = void 0, _ = !1, o = [...o, e], x();
			let t;
			return w(async () => {
				try {
					S(await r.write(e, C()));
				} catch (e) {
					if (d) return;
					s = t = De(e), await r.load(C()).then(S).catch(() => {});
				} finally {
					o = o.filter((t) => t !== e), d || x();
				}
			}), u.then(() => t);
		},
		seed(e) {
			!a && e && (a = {
				channel: e.channel,
				parsed: {
					status: "ok",
					marks: e.marks
				}
			}, c = !0, x(), m && E());
		},
		dispose() {
			d = !0, f.abort(), f = new AbortController(), m?.(), m = void 0, i.clear(), y !== void 0 && n.cancel(y), y = void 0;
		}
	};
}
var ke = /* @__PURE__ */ new WeakMap(), Ae = /* @__PURE__ */ new Set();
function je(e, t) {
	let n = ke.get(e);
	n || ke.set(e, n = /* @__PURE__ */ new Map());
	let r = n.get(t);
	return r || (n.set(t, r = Oe(e, t)), Ae.add(r)), r;
}
function Me() {
	for (let e of Ae) e.dispose();
	Ae.clear(), ke = /* @__PURE__ */ new WeakMap();
}
function Ne(e, t, n, r, i = Date.now()) {
	return {
		kind: e,
		root: t.root,
		channel: t.channel,
		on: n,
		at: i,
		...e === "done" && n && {
			activityAt: t.activeAt,
			activityIds: r?.at === t.activeAt ? r.ids : []
		}
	};
}
function Pe(e, t, n, r) {
	let i = Math.max(t.titledAt, n?.at ?? 0);
	return {
		pinned: !!e.pins[t.root],
		done: !r && ve(e.done[t.root], i, n?.at === i ? n.ids : []),
		activeAt: i
	};
}
// src/signals.ts
function Fe(e) {
	let t = /* @__PURE__ */ new Map();
	for (let n of e) for (let e of n.items ?? []) e.unreadCount > 0 && t.set(h(e.channelId, e.rootId), e.unreadCount);
	return t;
}
function Ie(e) {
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
var Le = (e) => e.syntheticMessage && !e.thread ? void 0 : e.threadRootId;
function Re(e) {
	let t = /* @__PURE__ */ new Map(), n = (e, n, r, i) => {
		if (!n) return;
		let a = h(e, n), o = t.get(a) ?? { agents: /* @__PURE__ */ new Set() };
		o.agents.add(r), i !== void 0 && (o.startedAt = Math.min(i, o.startedAt ?? i)), t.set(a, o);
	}, r = /* @__PURE__ */ new Set();
	for (let t of e.local ?? []) r.add(`${t.channelId} ${t.agent}`), (t.state === "waiting" || t.state === "working") && n(t.channelId, Le(t), t.agent, t.startedAt);
	if (e.status === "listening") {
		for (let t of e.turns) t.state === "working" && t.channelId && !r.has(`${t.channelId} ${t.agent}`) && n(t.channelId, t.threadRootId, t.agent);
		for (let t of e.typing) r.has(`${t.channelId} ${t.agent}`) || n(t.channelId, t.threadRootId, t.agent, t.startedAt);
	}
	return new Map([...t].map(([e, { agents: t, startedAt: n }]) => [e, {
		agents: [...t].sort(),
		...n !== void 0 && { startedAt: n }
	}]));
}
function ze(e, t) {
	let n = Math.max(0, Math.floor((t - e) / 1e3));
	if (n < 60) return `${n}s`;
	let r = Math.floor(n / 60);
	return r < 60 ? `${r}m ${n % 60}s` : `${Math.floor(r / 60)}h ${r % 60}m ${n % 60}s`;
}
function Be(e, t, n) {
	let r = Math.max(0, Math.floor(t / 1e3) - e);
	if (r < 60) return "now";
	if (r < 3600) return `${Math.floor(r / 60)}m`;
	if (r < 86400) return `${Math.floor(r / 3600)}h`;
	if (r < 604800) return `${Math.floor(r / 86400)}d`;
	let i = /* @__PURE__ */ new Date(e * 1e3);
	return i.toLocaleDateString(n, {
		month: "short",
		day: "numeric",
		...i.getFullYear() !== new Date(t).getFullYear() && { year: "numeric" }
	});
}
// src/ui.tsx
function Ve(e) {
	return F.useSyncExternalStore(e.subscribe, e.snapshot, e.snapshot);
}
function He(e) {
	let t = U(e);
	return F.useSyncExternalStore(t.subscribe, t.snapshot, t.snapshot);
}
function Ue(e, t, n) {
	let r = U(e), i = () => n ? r.get(t, n) : void 0;
	return F.useSyncExternalStore(r.subscribe, i, i);
}
function We(e) {
	let t = W(e);
	return F.useSyncExternalStore(t.subscribe, t.snapshot, t.snapshot);
}
function Ge(e, t, n) {
	let r = W(e), i = () => r.known(t, n);
	return F.useSyncExternalStore(r.subscribe, i, i);
}
function Ke(e) {
	let t = W(e);
	return F.useSyncExternalStore(t.subscribe, t.settled, t.settled);
}
function qe(e, t, n) {
	let r = je(e, t);
	return F.useMemo(() => r.seed(n), [r, n]), {
		...F.useSyncExternalStore(r.subscribe, r.snapshot, r.snapshot),
		mark: r.mark,
		reload: r.reload
	};
}
function Je(e, t, n) {
	let r = We(e), i = Ze(e, F.useMemo(() => [t], [t])), a = h(t, n), o = i.latest.get(a);
	return {
		frontier: ue([r.get(a), o && o.id !== n ? {
			at: o.at,
			ids: [o.id]
		} : void 0]),
		unread: i.unread.get(a) ?? 0
	};
}
function Ye(e) {
	let t = F.useCallback((t) => (e.channels.ensureList(), e.channels.subscribeList(t)), [e]), n = F.useSyncExternalStore(t, e.channels.list, e.channels.list);
	return F.useMemo(() => new Map(n.channels.map((e) => [e.id, e.name || "Conversation"])), [n.channels]);
}
var Xe = (e, t) => JSON.stringify([
	[...e.unread],
	[...e.latest],
	[...e.working]
]) === JSON.stringify([
	[...t.unread],
	[...t.latest],
	[...t.working]
]);
function Ze(e, t) {
	let n = [...new Set(t)].sort().join(","), r = F.useMemo(() => {
		let t = n ? n.split(",") : [], r;
		return {
			read: () => {
				let n = t.map((t) => e.unread.activity(t)), i = {
					unread: Fe(n),
					latest: Ie(n),
					working: Re(e.agentActivity.snapshot())
				};
				return r && Xe(r, i) || (r = i), r;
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
var Z = (e, t = !1) => function(n) {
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
}, Qe = Z([
	"M4 5h16v10H9l-5 4z",
	"M8 9h8",
	"M8 12h5"
]), $e = Z(["M3 12V4h8l9 9-8 8z", "M7.5 7.5h.01"]), et = Z(["M4 20h4L19 9l-4-4L4 16z", "M13.5 6.5l4 4"]), tt = Z(["M9 4h6l-1 6 4 4H6l4-4z", "M12 14v6"]), nt = Z(["M9 4h6l-1 6 4 4H6l4-4z", "M12 14v6"], !0), rt = Z(["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M8 12l3 3 5-6"]), it = function(e) {
	let t = e.size ?? 16, n = `jhedlund-threads-check-${F.useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
	return /* @__PURE__ */ F.createElement("svg", {
		width: t,
		height: t,
		viewBox: "0 0 24 24",
		"aria-hidden": "true",
		focusable: "false"
	}, /* @__PURE__ */ F.createElement("mask", { id: n }, /* @__PURE__ */ F.createElement("circle", {
		cx: "12",
		cy: "12",
		r: "9.5",
		fill: "white"
	}), /* @__PURE__ */ F.createElement("path", {
		d: "M8 12l3 3 5-6",
		fill: "none",
		stroke: "black",
		strokeWidth: 2.5,
		strokeLinecap: "round",
		strokeLinejoin: "round"
	})), /* @__PURE__ */ F.createElement("circle", {
		cx: "12",
		cy: "12",
		r: "9.5",
		fill: "currentColor",
		mask: `url(#${n})`
	}));
}, at = Z(["M2 13l4 4 8-9", "M10 15l2 2 8-9"]), ot = Z([
	"M20 11a8 8 0 0 0-14-4.5L4 9",
	"M4 4v5h5",
	"M4 13a8 8 0 0 0 14 4.5l2-2.5",
	"M20 20v-5h-5"
]), st = Z(["M9 6l6 6-6 6"]), ct = Z(["M6 9l6 6 6-6"]), lt = Z(["M6 6l12 12", "M18 6L6 18"]), ut = Z(["M5 12l5 5 9-11"]), dt = Z(["M10 14a3.5 3.5 0 0 0 5 0l3-3a3.5 3.5 0 0 0-5-5l-1.5 1.5", "M14 10a3.5 3.5 0 0 0-5 0l-3 3a3.5 3.5 0 0 0 5 5l1.5-1.5"]), ft = Z(["M4 5h16l-6 8v6l-4-2v-4z"]);
async function pt(e) {
	try {
		return navigator.clipboard?.writeText ? (await navigator.clipboard.writeText(e), !0) : !1;
	} catch {
		return !1;
	}
}
function mt() {
	return /* @__PURE__ */ F.createElement("span", {
		"data-threads-dots": "",
		"aria-hidden": "true"
	}, /* @__PURE__ */ F.createElement("span", null), /* @__PURE__ */ F.createElement("span", null), /* @__PURE__ */ F.createElement("span", null));
}
var ht = "\n[data-jhedlund-threads] [data-reveal] { opacity: 0; }\n[data-jhedlund-threads] [data-row]:hover [data-reveal],\n[data-jhedlund-threads] [data-row]:has(:focus-visible) [data-reveal] { opacity: 1; }\n@media (hover: none) { [data-jhedlund-threads] [data-reveal] { opacity: 1; } }\n/* Row-action icons read as buttons: the one under the pointer or keyboard\n   focus takes a highlight and full-strength ink, so the copy-link can't be\n   mistaken for the done check beside it. */\n[data-jhedlund-threads] [data-icon-btn] { transition: background .1s, color .1s; }\n[data-jhedlund-threads] [data-icon-btn]:not(:disabled):hover,\n[data-jhedlund-threads] [data-icon-btn]:focus-visible {\n  --jhedlund-threads-btn-bg: var(--surface-active, rgba(127,127,127,.16));\n  --jhedlund-threads-btn-fg: var(--text-navigation);\n}\n[data-jhedlund-threads] [data-row]:hover { background: var(--surface-hover, rgba(127,127,127,.08)); }\n/* A pinned row's gutter pin: dim at rest, full on hover or focus. */\n[data-jhedlund-threads] [data-pin-on] { opacity: .55; }\n[data-jhedlund-threads] [data-row]:hover [data-pin-on],\n[data-jhedlund-threads] [data-pin-on]:has(:focus-visible) { opacity: 1; }\n/* Compact (pinned) rows: one line with \"channel · age\" on the right, back to\n   two lines with it under the title when the list is too narrow for both. */\n[data-jhedlund-threads] [data-threads-list] { container-type: inline-size; }\n[data-jhedlund-threads] [data-compact] { padding-block: 0; }\n[data-jhedlund-threads] [data-meta-below] { display: none; }\n@container (max-width: 43rem) {\n  [data-jhedlund-threads] [data-compact] { padding-block: var(--space-1); }\n  [data-jhedlund-threads] [data-meta-inline] { display: none; }\n  [data-jhedlund-threads] [data-meta-below] { display: block; }\n}\n/* The in-thread marks bar lines up with the composer below it: the host's\n   composer width and centering, full width in compact density, narrower\n   gutters on small windows. */\n[data-marks-bar] {\n  display: flex; align-items: center; justify-content: flex-end; gap: var(--space-1);\n  box-sizing: border-box;\n  width: min(calc(100% - 2 * var(--space-4)), var(--buzz-message-width, 52rem));\n  margin: 0 auto var(--space-1);\n}\n:where(html[data-message-density=\"compact\"]) [data-marks-bar] { width: calc(100% - 2 * var(--space-4)); }\n@media (max-width: 40.625rem) {\n  [data-marks-bar] { width: min(calc(100% - 2 * var(--space-3)), var(--buzz-message-width, 52rem)); }\n}\ndialog[data-jhedlund-threads]::backdrop { background: rgba(0,0,0,.4); }\n[data-threads-dots] { display: inline-flex; gap: 2px; align-items: center; }\n[data-threads-dots] > span { width: 4px; height: 4px; border-radius: 50%; background: currentColor; animation: jhedlund-threads-dot 1.2s infinite ease-in-out; }\n[data-threads-dots] > span:nth-child(2) { animation-delay: .15s; }\n[data-threads-dots] > span:nth-child(3) { animation-delay: .3s; }\n@keyframes jhedlund-threads-dot { 0%, 80%, 100% { opacity: .25; } 40% { opacity: 1; } }\n@media (prefers-reduced-motion: reduce) { [data-threads-dots] > span { animation: none; opacity: .6; } }\n/* The timeline title chip sits on its message's side, like the host's\n   replies row (right under your own messages), with its pin and done toggles\n   on the outer side so revealing them never moves the title. */\n[data-jhedlund-threads][data-thread-chip] { display: flex; max-width: 100%; align-self: flex-start; }\n[data-viewer-message] [data-jhedlund-threads][data-thread-chip] { align-self: flex-end; margin-inline-end: var(--space-3); }\n[data-jhedlund-threads][data-thread-chip] > [data-row] { display: flex; align-items: center; min-width: 0; max-width: 100%; }\n[data-jhedlund-threads][data-thread-chip] [data-row]:hover { background: none; }\n[data-jhedlund-threads] [data-chip-marks] { display: inline-flex; flex: none; }\n/* Done nearest the title on both sides: reversed on your own messages. */\n[data-viewer-message] [data-jhedlund-threads] [data-chip-marks] { order: -1; flex-direction: row-reverse; }\n[data-jhedlund-threads] [data-chip-error] { padding-inline: var(--space-1); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }\n[data-viewer-message] [data-jhedlund-threads] [data-chip-error] { order: -2; }\n/* Trial: a done thread's title dimmed in the channel (text only; the check\n   stays full strength). .45 is the floor: about 3:1 on a dark theme. */\n[data-jhedlund-threads][data-thread-chip][data-done] [data-chip-title] { opacity: .45; }\n/* A done thread's opening message dims too, back to full while the message\n   itself (not the chip) is hovered or holds focus, so marking it done from\n   the chip shows at once. Its siblings are reached through the chip's parent\n   (the host's message body), so no host class or attribute is named. */\n:has(> [data-jhedlund-threads][data-thread-chip][data-done]) > :not([data-thread-chip]) { opacity: .6; transition: opacity .12s; }\n:has(> [data-jhedlund-threads][data-thread-chip][data-done]):has(> :not([data-thread-chip]):is(:hover, :focus-within)) > :not([data-thread-chip]) { opacity: 1; }\n";
// src/threadMarks.tsx
function gt({ session: e, channelId: t, threadRootId: n }) {
	let r = e.viewer;
	return !n || !r || !e.configArtifactWriter ? null : /* @__PURE__ */ F.createElement(vt, {
		session: e,
		viewer: r,
		channel: t,
		root: n.toLowerCase()
	});
}
function _t(e, t, n, r, i) {
	let { marks: a, mark: o, readOnly: s, error: c } = qe(e, t), { frontier: l, unread: u } = Je(e, n, r), d = Ge(e, n, r);
	if (!i || !a || s) return {
		ready: !1,
		pinned: !1,
		done: !1,
		activityReady: d,
		error: c
	};
	let { pinned: f, done: p, activeAt: m } = Pe(a, {
		root: r,
		channel: n,
		titledAt: i.updatedAt
	}, l, u), h = p && d, g = {
		root: r,
		channel: n,
		activeAt: m
	};
	return {
		ready: !0,
		pinned: f,
		done: h,
		activityReady: d,
		error: c,
		togglePin: () => o(Ne("pins", g, !f)),
		toggleDone: () => o(Ne("done", g, !h, l))
	};
}
function vt({ session: e, viewer: t, channel: n, root: r }) {
	let i = Ue(e, n, r), a = _t(e, t, n, r, i);
	if (!i || !a.ready) return null;
	let { pinned: o, done: s, activityReady: c, error: l } = a;
	return /* @__PURE__ */ F.createElement("div", {
		"data-jhedlund-threads": "",
		"data-marks-bar": "",
		role: "group",
		"aria-label": `Thread marks for ${i.title}`
	}, l && /* @__PURE__ */ F.createElement("span", {
		role: "alert",
		className: "text-caption text-subtle",
		style: { marginInlineEnd: "auto" }
	}, l), /* @__PURE__ */ F.createElement(yt, {
		on: s,
		label: s ? "Done" : "Mark done",
		hint: c ? s ? "Done — click to reopen" : "Mark this thread done" : "Loading the thread's replies…",
		disabled: !c,
		icon: s ? /* @__PURE__ */ F.createElement(it, null) : /* @__PURE__ */ F.createElement(rt, null),
		onClick: a.toggleDone
	}), /* @__PURE__ */ F.createElement(yt, {
		on: o,
		label: o ? "Pinned" : "Pin",
		hint: o ? "Pinned — click to unpin" : "Pin this thread",
		icon: o ? /* @__PURE__ */ F.createElement(nt, null) : /* @__PURE__ */ F.createElement(tt, null),
		onClick: a.togglePin
	}));
}
function yt({ on: e, label: t, hint: n, icon: r, disabled: i, iconOnly: a, onClick: o }) {
	return /* @__PURE__ */ F.createElement("button", {
		type: "button",
		className: "text-caption",
		"aria-pressed": e,
		"aria-label": a ? t : void 0,
		title: n,
		disabled: i,
		onClick: o,
		style: {
			display: "inline-flex",
			alignItems: "center",
			gap: "var(--space-1)",
			height: "1.5rem",
			padding: a ? "0 var(--space-1)" : "0 var(--space-2)",
			border: "none",
			borderRadius: "var(--radius-control, 6px)",
			background: e && !a ? "var(--surface-selected, rgba(127,127,127,.15))" : "transparent",
			color: e ? "var(--text-default, CanvasText)" : "var(--text-subtle)",
			cursor: i ? "default" : "pointer",
			opacity: i ? .5 : void 0
		}
	}, r, !a && t);
}
// src/channel.tsx
var bt = (e) => (e.threadRootId ?? e.id).toLowerCase();
function xt({ session: e, channelId: t, message: n, openThread: r }) {
	let i = n && (!n.threadRootId || n.threadRootId === n.id) ? n.id : "", a = Ue(e, t, i);
	if (!i || !a || !r) return null;
	let o = e.viewer;
	return o && e.configArtifactWriter ? /* @__PURE__ */ F.createElement(St, {
		session: e,
		viewer: o,
		channel: t,
		root: i.toLowerCase(),
		title: a,
		openThread: r
	}) : /* @__PURE__ */ F.createElement(Ct, {
		title: a.title,
		openThread: r
	});
}
function St({ session: e, viewer: t, channel: n, root: r, title: i, openThread: a }) {
	let o = _t(e, t, n, r, i), [s, c] = F.useState({});
	if (!o.ready) return /* @__PURE__ */ F.createElement(Ct, {
		title: i.title,
		openThread: a
	});
	let { pinned: l, done: u, activityReady: d } = o, f = (e, t) => {
		c((t) => ({
			...t,
			[e]: void 0
		})), t().then((t) => c((n) => ({
			...n,
			[e]: t
		})));
	}, p = [s.done, s.pins].filter(Boolean).join("; ");
	return /* @__PURE__ */ F.createElement(Ct, {
		title: i.title,
		openThread: a,
		pinned: l,
		done: u
	}, /* @__PURE__ */ F.createElement("span", {
		"data-chip-marks": "",
		role: "group",
		"aria-label": `Thread marks for ${i.title}`
	}, /* @__PURE__ */ F.createElement("span", { "data-reveal": u ? void 0 : "" }, /* @__PURE__ */ F.createElement(yt, {
		iconOnly: !0,
		on: u,
		label: u ? "Done" : "Mark done",
		hint: d ? u ? "Done — click to reopen" : "Mark this thread done" : "Loading the thread's replies…",
		disabled: !d,
		icon: u ? /* @__PURE__ */ F.createElement(it, null) : /* @__PURE__ */ F.createElement(rt, null),
		onClick: () => f("done", o.toggleDone)
	})), /* @__PURE__ */ F.createElement("span", { "data-reveal": l ? void 0 : "" }, /* @__PURE__ */ F.createElement(yt, {
		iconOnly: !0,
		on: l,
		label: l ? "Pinned" : "Pin",
		hint: l ? "Pinned — click to unpin" : "Pin this thread",
		icon: l ? /* @__PURE__ */ F.createElement(nt, null) : /* @__PURE__ */ F.createElement(tt, null),
		onClick: () => f("pins", o.togglePin)
	}))), p && /* @__PURE__ */ F.createElement("span", {
		role: "alert",
		"data-chip-error": "",
		title: p,
		className: "text-caption text-subtle"
	}, "Couldn't save: ", p));
}
function Ct({ title: e, openThread: t, pinned: n = !1, done: r = !1, children: i }) {
	let a = [n && "pinned", r && "done"].filter(Boolean).join(", ");
	return /* @__PURE__ */ F.createElement("div", {
		"data-jhedlund-threads": "",
		"data-thread-chip": "",
		"data-done": r ? "" : void 0
	}, /* @__PURE__ */ F.createElement("div", { "data-row": "" }, /* @__PURE__ */ F.createElement("button", {
		type: "button",
		"aria-label": `Open thread: ${e}${a ? `, ${a}` : ""}`,
		title: e,
		onClick: () => t(),
		style: {
			display: "inline-flex",
			alignItems: "center",
			gap: "var(--space-1)",
			minWidth: 0,
			maxWidth: "100%",
			padding: "2px var(--space-2)",
			border: "none",
			borderRadius: "var(--radius-control, 6px)",
			background: "transparent",
			color: "var(--text-subtle)",
			cursor: "pointer"
		}
	}, /* @__PURE__ */ F.createElement(Qe, { size: 16 }), /* @__PURE__ */ F.createElement("span", {
		"data-chip-title": "",
		className: "text-body-sm",
		style: {
			maxWidth: "min(60ch, 60vw)",
			overflow: "hidden",
			textOverflow: "ellipsis",
			whiteSpace: "nowrap"
		}
	}, e)), i));
}
async function wt(e, t, n, r) {
	let i = e.snapshotRead, a = e.configArtifactWriter;
	if (!i || !a) throw Error("This community can't name threads.");
	let o = n.toLowerCase(), s = U(e), c = s.get(t, o), l = f(r);
	if (l === c?.title) return;
	let u = await re(i, a, {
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
function Tt({ message: e, session: t, close: n }) {
	let r = e.channelId, i = bt(e), a = U(t), o = Ue(t, r, i), [s, c] = F.useState(o?.title ?? ""), [l, u] = F.useState(!1), [d, p] = F.useState(), m = t.snapshotRead, h = t.configArtifactWriter, g = F.useRef(o);
	F.useEffect(() => {
		!g.current && o && !s && c(o.title), g.current ??= o;
	}, [o, s]);
	let _ = async (e) => {
		if (m && h) {
			u(!0), p(void 0);
			try {
				let t = e === void 0 ? void 0 : f(e), s = await re(m, h, {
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
				p(e instanceof T ? "Someone else just changed this thread's name. Close and try again." : e instanceof Error ? e.message : String(e));
			} finally {
				u(!1);
			}
		}
	}, v = !!m && !!h;
	return /* @__PURE__ */ F.createElement(Et, {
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
function Et({ title: e, close: t, busy: n, children: r }) {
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
var Dt = "data:image/png;base64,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", Ot = Object.freeze({
	version: 1,
	kind: "plugin",
	pluginId: "jhedlund.threads",
	pageId: "threads"
});
function kt({ relay: e }) {
	return function({ Row: t }) {
		let [n, r] = F.useState(void 0), i = Ve(e);
		return /* @__PURE__ */ F.createElement(F.Fragment, null, i.status === "ready" && /* @__PURE__ */ F.createElement(At, {
			session: i.session,
			onMark: r
		}), /* @__PURE__ */ F.createElement(t, {
			label: "Threads",
			icon: /* @__PURE__ */ F.createElement(Qe, null),
			trailing: n,
			destination: Ot
		}));
	};
}
function At({ session: e, onMark: t }) {
	let { titles: n } = He(e), { unread: r, working: i } = Ze(e, F.useMemo(() => [...new Set([...n?.values() ?? []].map((e) => e.channel))], [n])), a = F.useMemo(() => {
		if (!n) return;
		let e = [...i.keys()].filter((e) => n.has(e)).length, t = [...r.keys()].filter((e) => n.has(e)).length;
		return e ? t ? `${e} working · unread` : `${e} working` : t ? "Unread" : void 0;
	}, [
		n,
		i,
		r
	]);
	return F.useEffect(() => t(a), [a, t]), F.useEffect(() => () => t(void 0), [t]), null;
}
// src/titleWake.ts
var jt = "This thread has no title yet. Name it now: call `threads_title` with `if_unset: true` and a 3–7 word title saying what the thread is about. Don't post a message about it.", Mt = 500;
function Nt(e) {
	let t = e.threadRootId?.toLowerCase();
	return e.state === "done" && e.thread && !e.syntheticMessage && t && e.messageId?.toLowerCase() === t ? t : void 0;
}
function Pt(e) {
	let t = /* @__PURE__ */ new Set();
	async function n(t, n) {
		let r = await e.readRoot(t.channelId, n);
		if (!r || r.id.toLowerCase() !== n) return "no root";
		if (r.created_at < e.since) return "old";
		if (M(r) !== n) return "not top-level";
		if (!r.tags.some(([e, n]) => e === "p" && n?.toLowerCase() === t.agent.toLowerCase())) return "not mentioned";
		if (await e.readTitle(t.channelId, n) !== "untitled") return "titled or unknown";
		let i = e.agentKey(t.agent);
		return i ? (await e.wake(i, t.channelId, n), "woken") : "not running here";
	}
	return { observe(e) {
		let r = [];
		for (let i of e) {
			let e = Nt(i);
			if (!e) continue;
			let a = `${i.agent.toLowerCase()}:${e}`;
			if (!t.has(a)) {
				t.add(a);
				for (let e of t) {
					if (t.size <= Mt) break;
					t.delete(e);
				}
				r.push(n(i, e).catch((e) => (console.warn("Threads: couldn't check a new thread's title", e), "failed")));
			}
		}
		return Promise.all(r);
	} };
}
function Ft(t, n = 5e3) {
	return async (r, i) => {
		let a = t.snapshot(), o = a.session.snapshotRead;
		if (a.status !== "ready" || !o || !a.session.channels.list().channels.some((e) => e.id === r)) return;
		let l = await s(i), u = await o([{
			kinds: [e],
			"#h": [r],
			"#d": [l],
			limit: 1,
			consistency: "strong"
		}], { signal: AbortSignal.timeout(n) });
		if (u.length === 0) return "untitled";
		let [d] = u;
		if (u.length === 1 && d && c(d, "d") === l && await O(d, r, i)) return c(d, "op") === "delete" || !c(d, "title") ? "untitled" : "titled";
	};
}
function It(e, t = 5e3) {
	return async (n, r) => {
		let i = e.snapshot();
		if (i.status !== "ready") return;
		let [a] = await i.session.read([{
			ids: [r],
			limit: 1
		}], { signal: AbortSignal.timeout(t) });
		return a && c(a, "h") === n ? a : void 0;
	};
}
async function Lt(e, t, n, r) {
	if (!e.wake) return;
	if (e.supportsGuardedWake !== !0) return e.wake(n, r);
	let i = t.subscribe(() => {});
	try {
		return await e.wake(n, r, { current: () => !t.get(r.channel, r.root)?.title });
	} finally {
		i();
	}
}
// src/ChannelFilter.tsx
var Rt = "";
function zt({ value: e, choices: t, onChange: n }) {
	let [r, i] = F.useState(!1), [a, o] = F.useState(0), s = F.useRef(null), c = F.useRef(null), l = F.useId(), u = F.useMemo(() => new Set(e), [e]), d = e.length > 0, f = F.useMemo(() => [{
		value: Rt,
		label: "All channels"
	}, ...t], [t]), p = (t) => t.value === Rt ? e.length === 0 : u.has(t.value), m = e.length === 0 ? "All channels" : e.length === 1 ? t.find((t) => t.value === e[0])?.label ?? "1 channel" : `${e.length} channels`;
	F.useEffect(() => {
		if (!r) return;
		let e = (e) => {
			let t = e.target;
			!c.current?.contains(t) && !s.current?.contains(t) && i(!1);
		};
		return document.addEventListener("pointerdown", e, !0), c.current?.focus(), () => document.removeEventListener("pointerdown", e, !0);
	}, [r]), F.useEffect(() => {
		r && c.current?.querySelector(`[id="${l}-${a}"]`)?.scrollIntoView({ block: "nearest" });
	}, [
		r,
		a,
		l
	]);
	let h = () => n([]), g = (t) => {
		t.value === Rt ? h() : n(u.has(t.value) ? e.filter((e) => e !== t.value) : [...e, t.value]);
	}, _ = () => {
		let e = f.findIndex(p);
		o(Math.max(0, e)), i(!0);
	};
	return /* @__PURE__ */ F.createElement("span", { style: {
		position: "relative",
		display: "inline-flex"
	} }, /* @__PURE__ */ F.createElement("span", { style: {
		display: "inline-flex",
		alignItems: "center",
		height: "1.75rem",
		borderRadius: "var(--radius-control, 6px)",
		border: `1px solid ${d ? "var(--affordance-prominent-mark, #4a8cff)" : "var(--border-color-standard, rgba(127,127,127,.3))"}`,
		background: d ? "var(--surface-navigation-selected, rgba(127,127,127,.15))" : "transparent",
		color: d ? "var(--affordance-prominent-mark, #4a8cff)" : "inherit",
		maxWidth: "16rem"
	} }, /* @__PURE__ */ F.createElement("button", {
		ref: s,
		type: "button",
		className: "text-body-sm",
		"aria-haspopup": "listbox",
		"aria-expanded": r,
		"aria-controls": r ? l : void 0,
		"aria-label": d ? `Channel filter: ${m}` : "Filter by channel",
		onClick: () => r ? i(!1) : _(),
		onKeyDown: (e) => {
			(e.key === "ArrowDown" || e.key === "ArrowUp") && (e.preventDefault(), _());
		},
		style: {
			display: "inline-flex",
			alignItems: "center",
			gap: "var(--space-1)",
			height: "100%",
			padding: "0 var(--space-2)",
			border: "none",
			borderRadius: "inherit",
			background: "transparent",
			color: "inherit",
			cursor: "pointer",
			minWidth: 0
		}
	}, d && /* @__PURE__ */ F.createElement(ft, { size: 14 }), /* @__PURE__ */ F.createElement("span", { style: {
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap"
	} }, m), /* @__PURE__ */ F.createElement(ct, { size: 14 })), d && /* @__PURE__ */ F.createElement("button", {
		type: "button",
		"aria-label": "Clear channel filter",
		title: "Clear filter",
		onClick: (e) => {
			e.stopPropagation(), h(), s.current?.focus();
		},
		style: {
			display: "inline-flex",
			alignItems: "center",
			justifyContent: "center",
			height: "100%",
			padding: "0 var(--space-1)",
			border: "none",
			borderInlineStart: "1px solid var(--affordance-prominent-mark, #4a8cff)",
			borderRadius: 0,
			background: "transparent",
			color: "inherit",
			cursor: "pointer"
		}
	}, /* @__PURE__ */ F.createElement(lt, { size: 14 }))), r && /* @__PURE__ */ F.createElement("div", {
		ref: c,
		id: l,
		role: "listbox",
		"aria-multiselectable": "true",
		tabIndex: -1,
		"aria-label": "Filter by channel",
		"aria-activedescendant": `${l}-${a}`,
		onKeyDown: (e) => {
			if (e.key === "Escape" || e.key === "Tab") e.preventDefault(), i(!1), s.current?.focus();
			else if (e.key === "ArrowDown") e.preventDefault(), o((e) => Math.min(f.length - 1, e + 1));
			else if (e.key === "ArrowUp") e.preventDefault(), o((e) => Math.max(0, e - 1));
			else if (e.key === "Home") e.preventDefault(), o(0);
			else if (e.key === "End") e.preventDefault(), o(f.length - 1);
			else if (e.key === "Enter" || e.key === " ") {
				e.preventDefault();
				let t = f[a];
				t && g(t);
			}
		},
		style: {
			position: "absolute",
			top: "calc(100% + 4px)",
			insetInlineStart: 0,
			zIndex: 20,
			minWidth: "14rem",
			maxWidth: "20rem",
			maxHeight: "18rem",
			overflowY: "auto",
			padding: "var(--space-1)",
			borderRadius: "var(--radius-panel, 10px)",
			background: "var(--surface-popover, Canvas)",
			boxShadow: "var(--shadow-panel, 0 8px 24px rgba(0,0,0,.25))",
			outline: "none"
		}
	}, f.map((e, t) => {
		let n = p(e);
		return /* @__PURE__ */ F.createElement("div", {
			key: e.value || "all",
			id: `${l}-${t}`,
			role: "option",
			"aria-selected": n,
			className: "text-body-sm",
			onPointerMove: () => o(t),
			onClick: () => g(e),
			style: {
				display: "flex",
				alignItems: "center",
				gap: "var(--space-2)",
				padding: "var(--space-1) var(--space-2)",
				borderRadius: "var(--radius-row, 6px)",
				cursor: "pointer",
				background: t === a ? "var(--surface-navigation-selected, rgba(127,127,127,.15))" : "transparent",
				fontWeight: n ? "var(--type-weight-semibold, 600)" : void 0
			}
		}, /* @__PURE__ */ F.createElement("span", {
			"aria-hidden": "true",
			style: {
				display: "inline-flex",
				flex: "none",
				width: "1rem",
				color: "var(--affordance-prominent-mark, #4a8cff)",
				visibility: n ? "visible" : "hidden"
			}
		}, /* @__PURE__ */ F.createElement(ut, { size: 16 })), /* @__PURE__ */ F.createElement("span", { style: {
			overflow: "hidden",
			textOverflow: "ellipsis",
			whiteSpace: "nowrap"
		} }, e.label));
	})));
}
// src/cache.ts
var Bt = "jhedlund.threads.cache.v1:", Vt = 500, Ht = () => {
	try {
		return globalThis.localStorage;
	} catch {
		return;
	}
}, Ut = (e) => {
	let t = e;
	return !!t && typeof t.title == "string" && typeof t.channel == "string" && typeof t.root == "string" && typeof t.revision == "string" && typeof t.updatedAt == "number";
};
function Wt(e, t = Ht()) {
	try {
		let n = t?.getItem(Bt + e);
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
			titles: r.titles.filter(Ut),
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
var Gt = "jhedlund.threads.ui.v1:", Kt = {
	pinsExpanded: !1,
	channels: []
};
function qt(e, t = Ht()) {
	try {
		let n = t?.getItem(Gt + e), r = n ? JSON.parse(n) : void 0;
		if (!r || typeof r != "object") return Kt;
		let i = r;
		return {
			pinsExpanded: typeof i.pinsExpanded == "boolean" && i.pinsExpanded,
			channels: Array.isArray(i.channels) ? i.channels.filter((e) => typeof e == "string") : []
		};
	} catch {
		return Kt;
	}
}
function Jt(e, t, n = Ht()) {
	try {
		n?.setItem(Gt + e, JSON.stringify({
			pinsExpanded: t.pinsExpanded,
			channels: [...t.channels]
		}));
	} catch {}
}
function Yt(e, t, n = Ht()) {
	try {
		let r = [...t.titles].sort((e, t) => t.updatedAt - e.updatedAt).slice(0, Vt), i = new Set(r.map((e) => `${e.channel} ${e.root}`)), a = Object.fromEntries(Object.entries(t.activity).filter(([e]) => i.has(e)));
		n?.setItem(Bt + e, JSON.stringify({
			...t,
			titles: r,
			activity: a
		}));
	} catch {}
}
// src/ThreadsPage.tsx
var Xt = 4e3, Zt = (e) => e instanceof Error ? e.message : String(e), Q = "var(--space-2) var(--space-panel-inset, 1rem)", $ = {
	display: "inline-flex",
	alignItems: "center",
	justifyContent: "center",
	width: "1.75rem",
	height: "1.75rem",
	padding: 0,
	border: "none",
	borderRadius: "var(--radius-control, 6px)",
	background: "var(--jhedlund-threads-btn-bg, transparent)",
	color: "var(--jhedlund-threads-btn-fg, var(--text-subtle))",
	cursor: "pointer"
}, Qt = "1.75rem", $t = `calc(${Qt} + var(--space-2))`, en = {
	overflow: "hidden",
	textOverflow: "ellipsis",
	whiteSpace: "nowrap",
	minWidth: 0
};
function tn({ relay: e, navigation: t, renameHint: n }) {
	let r = Ve(e), { viewer: i, scope: a } = r, o = r.status === "ready" && !!i && !!a?.endsWith(`:${i}`);
	return /* @__PURE__ */ F.createElement("div", {
		"data-jhedlund-threads": "",
		style: {
			display: "flex",
			flexDirection: "column",
			height: "100%",
			minHeight: 0
		}
	}, o && i && a ? /* @__PURE__ */ F.createElement(an, {
		key: `${a}:${r.generation}`,
		session: r.session,
		viewer: i,
		scope: a,
		communityOrigin: a.slice(0, -(i.length + 1)),
		navigation: t,
		renameHint: n
	}) : /* @__PURE__ */ F.createElement(F.Fragment, null, /* @__PURE__ */ F.createElement(nn, null), /* @__PURE__ */ F.createElement("p", {
		className: "text-body text-subtle",
		style: {
			margin: 0,
			padding: Q
		}
	}, r.status === "connecting" ? "Connecting…" : "Choose a community to see its threads.")));
}
function nn({ onRefresh: e, filter: t }) {
	return /* @__PURE__ */ F.createElement("header", { style: {
		display: "flex",
		alignItems: "center",
		gap: "var(--space-2)",
		padding: Q,
		flex: "none"
	} }, /* @__PURE__ */ F.createElement("h1", { style: {
		margin: 0,
		fontSize: "1rem",
		flex: "none"
	} }, "Threads"), t, e && /* @__PURE__ */ F.createElement("button", {
		type: "button",
		"data-icon-btn": "",
		style: {
			...$,
			marginInlineStart: "auto"
		},
		"aria-label": "Refresh threads",
		title: "Refresh",
		onClick: e
	}, /* @__PURE__ */ F.createElement(ot, null)));
}
function rn({ title: e, onDone: t }) {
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
function an({ session: e, viewer: t, scope: n, communityOrigin: r, navigation: i, renameHint: a }) {
	let o = Ye(e), s = U(e), c = He(e), l = F.useMemo(() => Wt(n), [n]), u = F.useMemo(() => c.titles ? [...c.titles.values()] : l?.titles, [c.titles, l]), d = We(e), p = Ke(e), m = qe(e, t, l?.marks), { marks: _ } = m, [v, y] = F.useState(), [b, ee] = F.useState(() => qt(n).channels), [x, S] = F.useState(), [C, w] = F.useState(), [T, E] = F.useState(), te = F.useRef(void 0);
	F.useEffect(() => () => clearTimeout(te.current), []);
	let [D, O] = F.useState(!1), [k, ne] = F.useState(() => qt(n).pinsExpanded), ie = (e) => Jt(n, {
		pinsExpanded: e.pinsExpanded ?? k,
		channels: e.channels ?? b
	}), ae = () => {
		let e = !k;
		ne(e), ie({ pinsExpanded: e });
	}, oe = (e) => {
		ee(e), ie({ channels: e });
	}, A = e.snapshotRead, j = e.configArtifactWriter, M = v ?? m.error ?? c.error, N = () => {
		y(void 0), W(e).refresh(), m.reload();
	}, P = Ze(e, F.useMemo(() => [...new Set(u?.map((e) => e.channel))], [u])), I = F.useCallback((e, t) => {
		let n = h(e, t), r = P.latest.get(n);
		return ue([
			d.get(n),
			r && r.id !== t ? {
				at: r.at,
				ids: [r.id]
			} : void 0,
			p ? void 0 : l?.activity[n]
		]);
	}, [
		d,
		P.latest,
		l,
		p
	]), L = F.useMemo(() => u?.map((e) => ({
		...e,
		activeAt: Math.max(e.updatedAt, I(e.channel, e.root)?.at ?? 0)
	})), [u, I]), R = m.saved;
	F.useEffect(() => {
		let e = c.titles;
		if (!e) return;
		let t = setTimeout(() => {
			let t = [...e.values()];
			Yt(n, {
				titles: t,
				activity: Object.fromEntries(t.flatMap((e) => {
					let t = I(e.channel, e.root);
					return t ? [[h(e.channel, e.root), t]] : [];
				})),
				...R?.parsed.status === "ok" && { marks: {
					...R.channel && { channel: R.channel },
					marks: R.parsed.marks
				} }
			});
		}, 1e3);
		return () => clearTimeout(t);
	}, [
		n,
		c.titles,
		I,
		R
	]);
	let se = async (e, t) => {
		if (S(void 0), A && j) {
			w(e.root), y(void 0);
			try {
				let n = t === void 0 ? void 0 : f(t);
				if (n === e.title) return;
				let r = await re(A, j, e, n, AbortSignal.timeout(2e4));
				s.apply(e.channel, e.root, n && r ? {
					title: n,
					channel: e.channel,
					root: e.root,
					revision: r,
					updatedAt: Math.floor(Date.now() / 1e3)
				} : void 0);
			} catch (e) {
				y(Zt(e));
			} finally {
				w(void 0);
			}
		}
	}, z = F.useMemo(() => new Set(b), [b]), B = (L ?? []).filter((e) => z.size === 0 || z.has(e.channel)).sort((e, t) => t.activeAt - e.activeAt), V = [.../* @__PURE__ */ new Set([...(L ?? []).map((e) => e.channel), ...b])].map((e) => ({
		value: e,
		label: o.get(e) ?? "Conversation"
	})).sort((e, t) => e.label.localeCompare(t.label)), H = (e) => P.unread.get(h(e.channel, e.root)) ?? 0, ce = (e) => {
		let t = I(e.channel, e.root);
		return t?.at === e.activeAt ? t.ids : [];
	}, le = [...P.working.values()].some((e) => e.startedAt !== void 0), [G, K] = F.useState(Date.now);
	F.useEffect(() => {
		if (!le) return;
		K(Date.now());
		let e = setInterval(() => K(Date.now()), 1e3);
		return () => clearInterval(e);
	}, [le]);
	let de = async (t) => {
		y(void 0);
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
			y(Zt(e));
		}
	}, q = async (e) => {
		y(void 0), await pt(g(e.channel, e.root)) ? (E(e.root), clearTimeout(te.current), te.current = setTimeout(() => E(void 0), 1500)) : y("Couldn't copy the link.");
	}, fe = (e) => void i.open({
		version: 1,
		kind: "conversation",
		scope: {
			viewer: t,
			communityOrigin: r
		},
		channelId: e.channel,
		messageId: e.root,
		threadRootId: e.root
	}), J = !!_ && !m.readOnly, pe = (t, n = !1) => {
		let r = !!_?.pins[t.root], i = H(t), a = !i && ve(_?.done[t.root], t.activeAt, ce(t)), s = W(e).known(t.channel, t.root), c = P.working.get(h(t.channel, t.root)), l = c && `${c.agents.length === 1 ? "An agent is" : `${c.agents.length} agents are`} working${c.startedAt === void 0 ? "" : ` for ${ze(c.startedAt, G)}`}`, u = `${o.get(t.channel) ?? "Conversation"} · ${Be(t.activeAt, G)}`;
		return /* @__PURE__ */ F.createElement("li", {
			key: `${t.channel} ${t.root}`,
			style: { listStyle: "none" }
		}, x === t.root ? /* @__PURE__ */ F.createElement("div", { style: {
			padding: "var(--space-1) var(--space-2)",
			paddingInlineStart: J ? $t : "var(--space-2)"
		} }, /* @__PURE__ */ F.createElement(rn, {
			title: t.title,
			onDone: (e) => e === void 0 ? S(void 0) : void se(t, e)
		})) : /* @__PURE__ */ F.createElement("div", {
			"data-row": "",
			"data-compact": n ? "" : void 0,
			onContextMenu: (e) => {
				j && !C && (e.preventDefault(), S(t.root));
			},
			style: {
				position: "relative",
				display: "flex",
				alignItems: "center",
				gap: "var(--space-2)",
				...!n && { paddingBlock: "var(--space-1)" },
				paddingInlineStart: J ? 0 : "var(--space-2)",
				paddingInlineEnd: "var(--space-1)",
				borderRadius: "var(--radius-control, 6px)"
			}
		}, /* @__PURE__ */ F.createElement("button", {
			type: "button",
			"aria-label": `Open ${t.title}`,
			"aria-busy": C === t.root || void 0,
			onClick: () => fe(t),
			style: {
				position: "absolute",
				inset: 0,
				padding: 0,
				border: "none",
				borderRadius: "inherit",
				background: "transparent",
				cursor: "pointer"
			}
		}), J && /* @__PURE__ */ F.createElement("span", {
			"data-pin-on": r ? "" : void 0,
			"data-reveal": r ? void 0 : "",
			style: {
				position: "relative",
				display: "flex",
				flex: "none"
			}
		}, /* @__PURE__ */ F.createElement("button", {
			type: "button",
			"data-icon-btn": "",
			style: $,
			"aria-label": `${r ? "Unpin" : "Pin"} ${t.title}`,
			"aria-pressed": r,
			title: r ? "Unpin" : "Pin",
			onClick: () => m.mark(Ne("pins", t, !r))
		}, r ? /* @__PURE__ */ F.createElement(nt, null) : /* @__PURE__ */ F.createElement(tt, null))), /* @__PURE__ */ F.createElement("span", { style: {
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
				...en,
				color: i ? "var(--text-navigation-unread)" : "var(--text-navigation)",
				fontWeight: i ? "var(--type-weight-semibold, 600)" : void 0
			}
		}, t.title), i > 0 && /* @__PURE__ */ F.createElement("span", {
			className: "text-caption",
			"aria-label": `${i} unread ${i === 1 ? "reply" : "replies"}`,
			style: {
				flex: "none",
				minWidth: "1.25rem",
				padding: "0 0.375rem",
				borderRadius: "999px",
				textAlign: "center",
				background: "var(--affordance-prominent-mark)",
				color: "var(--text-on-prominent, #fff)"
			}
		}, i), j && /* @__PURE__ */ F.createElement("span", {
			"data-reveal": "",
			style: {
				flex: "none",
				pointerEvents: "auto",
				marginInlineStart: "var(--space-2)"
			}
		}, /* @__PURE__ */ F.createElement("button", {
			type: "button",
			"data-icon-btn": "",
			style: $,
			"aria-label": `Rename ${t.title}`,
			title: "Rename (or right-click the row)",
			disabled: !!C,
			onClick: () => S(t.root)
		}, /* @__PURE__ */ F.createElement(et, { size: 18 })))), /* @__PURE__ */ F.createElement("span", {
			className: "text-caption text-subtle",
			"data-meta-below": n ? "" : void 0,
			style: en
		}, u)), /* @__PURE__ */ F.createElement("span", { style: {
			position: "relative",
			display: "flex",
			flex: "none"
		} }, /* @__PURE__ */ F.createElement("span", { "data-reveal": "" }, /* @__PURE__ */ F.createElement("button", {
			type: "button",
			"data-icon-btn": "",
			style: $,
			"aria-label": T === t.root ? `Link to ${t.title} copied` : `Copy link to ${t.title}`,
			title: T === t.root ? "Link copied" : "Copy link to thread",
			onClick: () => void q(t)
		}, T === t.root ? /* @__PURE__ */ F.createElement(ut, { size: 18 }) : /* @__PURE__ */ F.createElement(dt, { size: 18 }))), i > 0 && /* @__PURE__ */ F.createElement("span", { "data-reveal": "" }, /* @__PURE__ */ F.createElement("button", {
			type: "button",
			"data-icon-btn": "",
			style: $,
			"aria-label": `Mark ${t.title} read`,
			title: "Mark read",
			onClick: () => void de(t)
		}, /* @__PURE__ */ F.createElement(at, { size: 18 }))), J && /* @__PURE__ */ F.createElement("span", { "data-reveal": a ? void 0 : "" }, /* @__PURE__ */ F.createElement("button", {
			type: "button",
			"data-icon-btn": "",
			style: s ? $ : {
				...$,
				cursor: "default",
				opacity: .5
			},
			"aria-label": `${a ? "Reopen" : "Mark done"} ${t.title}`,
			"aria-pressed": a,
			title: s ? a ? "Reopen" : "Mark done" : "Loading the thread's replies…",
			disabled: !s,
			onClick: () => m.mark(Ne("done", t, !a, I(t.channel, t.root)))
		}, a ? /* @__PURE__ */ F.createElement(it, { size: 18 }) : /* @__PURE__ */ F.createElement(rt, { size: 18 })))), n && /* @__PURE__ */ F.createElement("span", {
			className: "text-caption text-subtle",
			"data-meta-inline": "",
			style: {
				...en,
				position: "relative",
				pointerEvents: "none",
				maxWidth: "45%"
			}
		}, u), c && /* @__PURE__ */ F.createElement("span", {
			className: "text-caption",
			role: "img",
			"aria-label": l,
			style: {
				position: "relative",
				pointerEvents: "none",
				flex: "none",
				display: "inline-flex",
				alignItems: "center",
				gap: "var(--space-1)",
				color: "var(--text-subtle)",
				fontVariantNumeric: "tabular-nums"
			}
		}, /* @__PURE__ */ F.createElement(mt, null), c.startedAt !== void 0 && ze(c.startedAt, G))));
	}, [Y, me] = F.useState(!l);
	F.useEffect(() => {
		if (!Y) return;
		let e = setTimeout(() => me(!1), Xt);
		return () => clearTimeout(e);
	}, [Y]);
	let he = (!L || !m.settled || Y && !p) && !M, X = ye(B, _ ?? {
		pins: {},
		done: {}
	}, H, ce), ge = be(X.pinned, (e) => e.root === x || H(e) > 0 || P.working.has(h(e.channel, e.root))), _e = k ? X.pinned : ge.shown, xe = ge.hidden > 0 || k && X.pinned.length > 11, Se = J ? $t : "var(--space-2)", Ce = (e, t, n = !1) => /* @__PURE__ */ F.createElement("ul", {
		"aria-label": e,
		style: {
			margin: 0,
			padding: 0
		}
	}, t.map((e) => pe(e, n)));
	return /* @__PURE__ */ F.createElement(F.Fragment, null, /* @__PURE__ */ F.createElement(nn, {
		onRefresh: N,
		filter: A && (L?.length || b.length) ? /* @__PURE__ */ F.createElement(zt, {
			value: b,
			choices: V,
			onChange: oe
		}) : void 0
	}), A ? /* @__PURE__ */ F.createElement(F.Fragment, null, M && /* @__PURE__ */ F.createElement("p", {
		role: "alert",
		className: "text-body-sm",
		style: {
			margin: 0,
			padding: Q
		}
	}, M), m.readOnly && /* @__PURE__ */ F.createElement("p", {
		className: "text-body-sm text-subtle",
		style: {
			margin: 0,
			padding: Q
		}
	}, m.readOnly, " Pins and done are hidden until then."), /* @__PURE__ */ F.createElement("div", {
		"data-threads-list": "",
		style: {
			flex: 1,
			minHeight: 0,
			overflow: "auto",
			padding: Q
		},
		"aria-busy": he || void 0
	}, he ? /* @__PURE__ */ F.createElement("p", {
		className: "text-body text-subtle",
		role: "status",
		style: { margin: 0 }
	}, "Loading threads…") : L ? B.length === 0 ? /* @__PURE__ */ F.createElement("div", { style: {
		textAlign: "center",
		padding: "var(--space-panel-inset, 1rem)"
	} }, /* @__PURE__ */ F.createElement("p", {
		className: "text-body",
		style: { margin: 0 }
	}, L.length ? "No named threads here" : "No named threads"), /* @__PURE__ */ F.createElement("p", { className: "text-body-sm text-subtle" }, L.length ? "Choose All channels to see every named thread." : `Threads appear here once someone names them: ${a}, or ask an agent.`)) : /* @__PURE__ */ F.createElement(F.Fragment, null, X.pinned.length > 0 && Ce("Pinned threads", _e, !0), xe && /* @__PURE__ */ F.createElement("button", {
		type: "button",
		className: "text-body-sm",
		"aria-expanded": k,
		onClick: ae,
		style: {
			...$,
			width: "auto",
			gap: "var(--space-1)",
			padding: "0 var(--space-2)",
			marginInlineStart: J ? Qt : 0
		}
	}, k ? /* @__PURE__ */ F.createElement(ct, null) : /* @__PURE__ */ F.createElement(st, null), k ? "Fewer pinned" : `${ge.hidden} more pinned`), X.pinned.length > 0 && X.active.length > 0 && /* @__PURE__ */ F.createElement("hr", { style: {
		border: "none",
		borderTop: "1px solid var(--border-color-standard, rgba(127,127,127,.25))",
		margin: "var(--space-2) var(--space-2)",
		marginInlineStart: Se
	} }), Ce("Named threads", X.active), X.done.length > 0 && /* @__PURE__ */ F.createElement("section", { "aria-label": "Done threads" }, /* @__PURE__ */ F.createElement("button", {
		type: "button",
		"aria-expanded": D,
		onClick: () => O((e) => !e),
		style: {
			...$,
			width: "auto",
			gap: "var(--space-1)",
			padding: "0 var(--space-2)"
		}
	}, D ? /* @__PURE__ */ F.createElement(ct, null) : /* @__PURE__ */ F.createElement(st, null), "Done (", X.done.length, ")"), D && Ce("Done threads", X.done))) : null, c.partial && /* @__PURE__ */ F.createElement("p", {
		className: "text-caption text-subtle",
		style: { margin: 0 }
	}, "Showing the most recently titled threads."))) : /* @__PURE__ */ F.createElement("p", {
		className: "text-body text-subtle",
		style: {
			margin: 0,
			padding: Q
		}
	}, "This community connection can't read thread titles."));
}
function on({ relay: e }) {
	let t = Ve(e);
	return t.status === "ready" ? /* @__PURE__ */ F.createElement(sn, { session: t.session }) : null;
}
function sn({ session: e }) {
	let { titles: t } = He(e), { unread: n, working: r } = Ze(e, F.useMemo(() => [...new Set([...t?.values() ?? []].map((e) => e.channel))], [t]));
	if (!t) return null;
	let i = [...r.keys()].filter((e) => t.has(e)).length, a = [...n.keys()].filter((e) => t.has(e)).length;
	return i ? /* @__PURE__ */ F.createElement("span", {
		className: "text-caption",
		role: "img",
		"aria-label": a ? `Agents working in ${i} named ${i === 1 ? "thread" : "threads"}, ${a} unread` : `Agents working in ${i} named ${i === 1 ? "thread" : "threads"}`,
		style: {
			display: "inline-flex",
			alignItems: "center",
			gap: "var(--space-1)",
			color: "var(--text-subtle)"
		}
	}, /* @__PURE__ */ F.createElement(mt, null), i, a ? /* @__PURE__ */ F.createElement("span", {
		"aria-hidden": "true",
		style: cn
	}) : null) : a ? /* @__PURE__ */ F.createElement("span", {
		role: "img",
		"aria-label": `${a} unread named ${a === 1 ? "thread" : "threads"}`,
		style: cn
	}) : null;
}
var cn = {
	display: "block",
	flex: "none",
	width: "0.375rem",
	height: "0.375rem",
	borderRadius: "50%",
	background: "var(--affordance-prominent-mark)"
}, ln = "jhedlund.threads", un = [
	"react",
	"pages",
	"relay",
	"navigation",
	"shortcuts",
	"conversation",
	"agents"
];
function dn(e) {
	I(e.react);
	let { relay: t, navigation: n } = e;
	e.effect(() => ce), e.effect(() => Me), e.effect(() => {
		let e = document.createElement("style");
		return e.dataset.plugin = ln, e.textContent = ht, document.head.append(e), () => e.remove();
	});
	let r = e.conversation.registerThreadLabel?.({
		id: "thread-title",
		title: "Thread name",
		label: (e, t, n) => U(e).get(t, n)?.title,
		subscribe: (e, t) => U(e).subscribe(t),
		rename: {
			label: "Rename thread",
			note: "Everyone in this channel sees this name.",
			save: (e, t, n, r) => wt(e, t, n, r)
		}
	}), i = !!r && r.renames === !0;
	e.pages.register({
		id: "threads",
		title: "Threads",
		primary: !0,
		icon: Dt,
		badge: () => /* @__PURE__ */ F.createElement(on, { relay: t }),
		component: () => /* @__PURE__ */ F.createElement(tn, {
			relay: t,
			navigation: n,
			renameHint: i ? "right-click a thread's tab and choose Rename thread" : "use Name thread… in a message's menu"
		})
	}), e.reflect.get("sidebarSections")?.registerCard?.({
		id: "threads",
		title: "Threads",
		header: !1,
		component: kt({ relay: t })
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
				pluginId: ln,
				pageId: "threads"
			});
		}
	}), e.conversation.registerAccessory({
		id: "thread-title",
		title: "Thread name",
		placement: "message",
		component: xt
	}), e.conversation.registerAccessory({
		id: "thread-marks",
		title: "Thread pin and done",
		placement: "composer",
		component: gt
	}), i || e.conversation.registerMessageAction({
		id: "name-thread",
		title: "Name thread…",
		icon: $e,
		matches: (e) => !!e.channelId,
		component: Tt
	}), e.agents.addTool({
		name: ie,
		description: ae,
		inputSchema: oe,
		call: P
	}), e.agents.addInstructions({
		id: "name-threads",
		text: A
	});
	let { agents: a } = e;
	if (a.wake && a.snapshot) {
		let n = a.snapshot.bind(a), r = Pt({
			since: Math.floor(Date.now() / 1e3) - 600,
			readRoot: It(t),
			readTitle: Ft(t),
			agentKey: (e) => n().agents.find((t) => t.pubkey === e)?.key,
			wake: (e, n, r) => Lt(a, U(t.snapshot().session), e, {
				channel: n,
				root: r,
				text: jt
			})
		});
		e.effect(() => {
			let e, n, i = () => {
				let i = t.snapshot().session;
				if (i === e) return;
				n?.(), e = i;
				let a = i.agentActivity, o = () => void r.observe(a.snapshot().local ?? []);
				n = a.subscribe(o), o();
			}, a = t.subscribe(i);
			return i(), () => {
				a(), n?.();
			};
		});
	}
}
export { dn as apply, un as inject };
