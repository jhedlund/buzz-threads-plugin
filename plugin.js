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
function v(e, t, r, i, a, o) {
	let s = !1;
	for (let l of e) {
		let e = c(l, "h");
		if (n.includes(l.kind) && e && t.has(e)) for (let [t, n] of l.tags) {
			if (t !== "e" || !n) continue;
			let c = h(e, n), u = l.created_at, d = i.get(c) ?? 0;
			!r.has(c) || u < d || (u > d ? (i.set(c, u), a?.set(c, /* @__PURE__ */ new Set([l.id])), o?.set(c, /* @__PURE__ */ new Set([l.pubkey])), s = !0) : a && !a.get(c)?.has(l.id) ? (a.set(c, /* @__PURE__ */ new Set([...a.get(c) ?? [], l.id])), o?.set(c, /* @__PURE__ */ new Set([...o.get(c) ?? [], l.pubkey])), s = !0) : o && !o.get(c)?.has(l.pubkey) && (o.set(c, /* @__PURE__ */ new Set([...o.get(c) ?? [], l.pubkey])), s = !0));
		}
	}
	return s;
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
async function x(e, t, n) {
	let r = [], i = !1;
	for (let a = 0; a < t.length; a += 100) {
		let o = await C(e, t.slice(a, a + 100), n);
		r.push(...o.titles), i ||= o.partial;
	}
	return {
		titles: r,
		partial: i
	};
}
var S = 3;
async function C(n, r, i) {
	let a = /* @__PURE__ */ new Map();
	for (let o = 0; o <= S; o++) {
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
var w = 4;
async function T(e, t, r, i, a, o) {
	let s = /* @__PURE__ */ new Map(), c = /* @__PURE__ */ new Map();
	for (let { channel: e, root: n } of t) c.set(e, [...c.get(e) ?? [], n]);
	let l = [];
	for (let [e, t] of c) for (let n = 0; n < t.length; n += 100) l.push([e, t.slice(n, n + 100)]);
	let u = async () => {
		let t = l.shift();
		if (!t) return;
		let [c, d] = t;
		try {
			let t = await e([{
				kinds: n,
				"#e": d,
				"#h": [c],
				limit: 500
			}], { signal: r });
			if (v(t, /* @__PURE__ */ new Set([c]), new Set(d.map((e) => h(c, e))), s, i, o), t.length >= 500) {
				let e = Math.min(...t.map((e) => e.created_at)), n = d.filter((t) => {
					let n = s.get(h(c, t));
					return n === void 0 || !!i && n === e;
				});
				n.length && n.length < d.length && l.push([c, n]);
			}
		} catch (e) {
			r.throwIfAborted();
			for (let e of d) a?.add(h(c, e));
			console.warn("Thread activity read failed", e);
		}
		return u();
	};
	return await Promise.all(Array.from({ length: w }, u)), s;
}
async function E(e, t, n, r) {
	let i = /* @__PURE__ */ new Map(), a = /* @__PURE__ */ new Map();
	for (let { channel: e, root: n } of t) a.set(e, [...a.get(e) ?? [], n]);
	for (let [t, o] of a) for (let a = 0; a < o.length; a += 100) {
		let s = o.slice(a, a + 100);
		try {
			let r = await e([{
				ids: s,
				"#h": [t],
				limit: s.length
			}], { signal: n });
			for (let e of r) s.includes(e.id) && c(e, "h") === t && i.set(h(t, e.id), e.pubkey);
		} catch (e) {
			n.throwIfAborted();
			for (let e of s) r.add(h(t, e));
			console.warn("Thread root read failed", e);
		}
	}
	return i;
}
var D = class extends Error {
	constructor() {
		super("Someone else changed this thread's title. Refresh to see the current one.");
	}
}, O = (e) => /^conflict:|artifact head changed|artifact identity is taken/.test(e), ee = (e) => e?.reason?.toString() ?? (e instanceof Error ? e.message : String(e));
async function te(t, n, r, i) {
	let a = await t([{
		kinds: [e],
		"#h": [n],
		"#d": [r],
		limit: 1,
		consistency: "strong"
	}], { signal: i }), [o] = a;
	return a.length === 1 && o && c(o, "d") === r ? o : void 0;
}
async function k(e, t, n) {
	let r = n.toLowerCase();
	return e.kind === 45010 && c(e, "type") === "buzz.thread-title" && c(e, "h") === t && c(e, "root")?.toLowerCase() === r && c(e, "d") === await s(r);
}
var ne = "Another record holds this thread's title slot, so its title can't be changed here.";
async function A(e, t, n) {
	let r = await e.sign(t, n);
	try {
		await e.publish(r, n);
	} catch (e) {
		let t = ee(e);
		if (/^duplicate:/.test(t)) return r;
		throw O(t) ? new D() : Error(t);
	}
	return r;
}
async function re(e, t, n, r, i) {
	let a = await te(e, n.channel, await s(n.root), i);
	if (a && !await k(a, n.channel, n.root)) throw Error(ne);
	let o = a && {
		id: a.id,
		deleted: c(a, "op") === "delete",
		title: c(a, "title")
	}, l = o && !o.deleted ? o.id : void 0;
	if (l !== n.revision) throw new D();
	let u = y(o, r);
	if (u.op === "unchanged") return l;
	let d = await A(t, await b(n.channel, n.root, u, r), i);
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
}, se = "Named threads (Threads plugin): give threads a short title so people can find them.\n- When a new top-level message names you, call `threads_title` with `if_unset: true` and a 3–7 word title saying what the thread is about, before your first reply.\n- When you start a new thread yourself (for example, splitting off work), call `threads_title` with `thread` set to the new root message's id, `if_unset: true`, and a 3–7 word title.\nDon't rename a thread someone already named unless asked.\n- If the Threads plugin wakes you because a thread has no title, name it as above and end the turn without posting.", ce = /^[0-9a-f]{64}$/i;
function j(e) {
	let t, n;
	for (let [r, i, , a] of e.tags) r === "e" && i && ce.test(i) && (a === "root" && (t = i.toLowerCase()), a === "reply" && (n = i.toLowerCase()));
	return (n ? t ?? n : e.id).toLowerCase();
}
var M = (e) => e?.reason?.toString() ?? (e instanceof Error ? e.message : String(e));
async function le(t, n, r) {
	let i = typeof r.thread == "string" ? r.thread.trim() : "";
	if (i && !ce.test(i)) throw Error("thread must be a 64-character hex message id.");
	let a, o;
	if (i) {
		let [e] = await t.query([{
			ids: [i.toLowerCase()],
			limit: 1
		}]);
		if (!e) throw Error(`Message ${i} wasn't found.`);
		a = c(e, "h"), o = j(e);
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
			if (!await k(n, a, o)) throw Error(ne);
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
			if (!O(M(e))) throw e;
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
			if (!O(M(e))) throw e;
			return `Already titled: ${(await u())?.title ?? ""}`;
		}
	}
	let m = y(await u(), d);
	if (m.op === "unchanged") return `Unchanged: ${d}`;
	try {
		return await p(m);
	} catch (e) {
		throw O(M(e)) ? Error("Someone changed the title at the same moment; read it and try again.") : e;
	}
}
// src/react.ts
var N;
function ue(e) {
	N = e;
}
// src/stores.ts
var P = 300, F = 5e3, I = 3e5, L = (e, t = Math.random) => Math.min(F * 2 ** (e - 1), I) * (.5 + t()), de = /* @__PURE__ */ new WeakMap(), R = /* @__PURE__ */ new WeakMap(), z = /* @__PURE__ */ new Set();
function B() {
	for (let e of [...z]) e();
	z.clear(), de = /* @__PURE__ */ new WeakMap(), R = /* @__PURE__ */ new WeakMap();
}
function V(e) {
	let t = de.get(e);
	return t || de.set(e, t = fe(e)), t;
}
function fe(e) {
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
			m = !0, x(i, e, c).then((i) => {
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
					}, L(p)), r({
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
					l.size && !m && (clearTimeout(d), d = setTimeout(y, P));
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
	return z.add(() => {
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
function pe(e) {
	let t;
	for (let n of e) n && (!t || n.at > t.at ? t = n : n.at === t.at && (t = {
		at: n.at,
		ids: [.../* @__PURE__ */ new Set([...t.ids, ...n.ids])].sort()
	}));
	return t;
}
function H(e) {
	let t = R.get(e);
	return t || R.set(e, t = me(e)), t;
}
function me(e) {
	let t = V(e), n = /* @__PURE__ */ new Set(), r = /* @__PURE__ */ new Map(), i = /* @__PURE__ */ new Map(), a = /* @__PURE__ */ new Map(), o = /* @__PURE__ */ new Map(), s = /* @__PURE__ */ new Map(), c = /* @__PURE__ */ new Set(), l = /* @__PURE__ */ new Set(), u = 0, d, f = /* @__PURE__ */ new Map(), p = new AbortController(), m = !1, g = 0, _ = !1, y = () => {
		f = new Map([...r].map(([e, t]) => [e, {
			at: t,
			ids: [...i.get(e) ?? []].sort(),
			authors: [...a.get(e) ?? []].sort()
		}])), s = new Map(o);
		for (let e of [...n]) e();
	}, b = () => {
		let n = t.snapshot().titles;
		if (!n) return;
		_ || (_ = !0, n.size || y());
		let s = !1;
		for (let e of [...r.keys()]) n.has(e) || (s = r.delete(e) || s, i.delete(e), a.delete(e));
		for (let e of [...c]) n.has(e) || c.delete(e);
		for (let e of [...l]) n.has(e) || l.delete(e);
		for (let e of [...o.keys()]) n.has(e) || (s = o.delete(e) || s);
		s && y();
		let f = [...n].filter(([e]) => !c.has(e));
		if (!f.length) return;
		for (let [e] of f) c.add(e);
		let m = /* @__PURE__ */ new Map(), h = /* @__PURE__ */ new Map(), v = /* @__PURE__ */ new Set(), x = p.signal, S = (t, n) => e.read(t, n), C = /* @__PURE__ */ new Map(), w = /* @__PURE__ */ new Set();
		g++, T(S, f.map(([, e]) => e), x, m, v, h).then(async (e) => {
			let t = f.filter(([t]) => !v.has(t) && !e.has(t) && !r.has(t)).map(([, e]) => e);
			return t.length && (C = await E(S, t, x, w)), e;
		}).then((e) => {
			if (x.aborted) return;
			for (let [e] of f) v.has(e) || l.add(e);
			for (let e of [...v, ...w]) c.delete(e);
			!v.size && !w.size ? u = 0 : d === void 0 && (u++, d = setTimeout(() => {
				d = void 0, x.aborted || b();
			}, L(u)));
			let n = t.snapshot().titles;
			for (let [e, t] of C) n?.has(e) && o.set(e, t);
			for (let [t, o] of e) {
				let e = r.get(t) ?? 0;
				if (!n?.has(t) || o < e) continue;
				let s = m.get(t) ?? /* @__PURE__ */ new Set(), c = h.get(t) ?? /* @__PURE__ */ new Set();
				i.set(t, o > e ? s : /* @__PURE__ */ new Set([...i.get(t) ?? [], ...s])), a.set(t, o > e ? c : /* @__PURE__ */ new Set([...a.get(t) ?? [], ...c])), r.set(t, o);
			}
		}, () => {}).finally(() => {
			g--, y();
		});
	}, x = () => {
		m = !0;
		let o = t.subscribe(b), s = e.subscribeLive(({ events: e }) => {
			let n = t.snapshot().titles;
			n?.size && v(e, new Set([...n.values()].map((e) => e.channel)), new Set(n.keys()), r, i, a) && y();
		}, { replay: !0 });
		z.add(() => {
			clearTimeout(d), p.abort(), n.clear(), o(), s();
		}), b();
	};
	return {
		snapshot: () => f,
		settled: () => _ && g === 0,
		known: (e, t) => l.has(h(e, t)),
		rootAuthors: () => s,
		subscribe(e) {
			return n.add(e), m || x(), () => {
				n.delete(e);
			};
		},
		refresh() {
			p.abort(), p = new AbortController(), clearTimeout(d), d = void 0, u = 0, c.clear(), l.clear(), t.refresh(), b();
		}
	};
}
// src/marks.ts
var he = "jhedlund.threads", U = "Threads marks", W = "jhedlund.thread-marks", G = "Thread marks", ge = /^[0-9a-f]{64}$/, _e = 50, ve = {
	pins: {},
	done: {}
}, K = (e) => typeof e == "number" && Number.isFinite(e) && e >= 0;
function ye(e) {
	let t = {};
	if (!e || typeof e != "object" || Array.isArray(e)) return t;
	for (let [n, r] of Object.entries(e)) {
		let e = r;
		if (!ge.test(n) || !e || typeof e.channel != "string" || !e.channel || !K(e.at)) continue;
		let i = e.activityIds, a = K(e.activityAt) && (i === void 0 || Array.isArray(i) && i.length <= _e && i.every((e) => typeof e == "string"));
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
function be(e) {
	if (e === void 0) return {
		status: "ok",
		marks: ve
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
			pins: ye(r),
			done: ye(i)
		}
	};
}
var xe = (e) => JSON.stringify({
	version: 1,
	pins: e.pins,
	done: e.done
});
function Se(e, t) {
	let n = t.root.toLowerCase(), r = { ...e[t.kind] };
	t.on ? r[n] = {
		channel: t.channel,
		at: t.at,
		...t.kind === "done" && t.activityAt !== void 0 && {
			activityAt: t.activityAt,
			activityIds: [...t.activityIds ?? []].sort().slice(0, _e)
		}
	} : delete r[n];
	let i = Object.entries(r), a = i.length <= 500 ? r : Object.fromEntries(i.sort(([, e], [, t]) => t.at - e.at).slice(0, 500));
	return {
		...e,
		[t.kind]: a
	};
}
function Ce(e, t, n = []) {
	if (!e) return !1;
	if (e.activityAt === void 0) return t * 1e3 <= e.at;
	let r = e.activityIds ?? [];
	return t < e.activityAt || t === e.activityAt && n.every((e) => r.includes(e));
}
function we(e, t, n, r = () => []) {
	let i = [], a = [], o = [];
	for (let s of e) t.pins[s.root] ? i.push(s) : !n(s) && Ce(t.done[s.root], s.activeAt, r(s)) ? o.push(s) : a.push(s);
	return {
		pinned: i,
		active: a,
		done: o
	};
}
function Te(e, t, n = 10) {
	let r = e.filter((e, r) => r < n || t(e)), i = e.length - r.length;
	return i < 2 ? {
		shown: [...e],
		hidden: 0
	} : {
		shown: r,
		hidden: i
	};
}
function q(e, t) {
	return e.find((e) => e.channelType === "system" && e.creator === t && !e.archived && !!e.labels?.includes("jhedlund.threads"));
}
function Ee(t, n) {
	let r = t.snapshotRead, i = t.configArtifactWriter, a = async (e) => {
		let r = t.channels.findLabeled;
		if (!r) throw Error("This community can't store thread marks.");
		return q(await r({
			creator: n,
			label: he
		}, {
			consistency: "strong",
			signal: e
		}), n)?.id;
	}, s = async (e, t) => {
		if (!r) throw Error("This community can't read thread marks.");
		return te(r, e, await o(e, W), t);
	}, l;
	async function u(e) {
		if (l ??= await a(e), !l) return { parsed: {
			status: "ok",
			marks: ve
		} };
		let t = await s(l, e), n = t && c(t, "op") !== "delete" ? t : void 0;
		return {
			channel: l,
			head: n,
			parsed: be(n?.content)
		};
	}
	async function d(n, r) {
		if (!i) throw Error("This community can't save thread marks.");
		if (l ??= await a(r), !l && (await t.channelCreation.create({
			name: U,
			visibility: "private",
			labels: [he],
			system: !0
		}), l = await a(r), !l)) throw Error("The new thread-marks store isn't readable yet. Try again.");
		let u = await o(l, W);
		for (let t = 1;; t++) {
			let a = await s(l, r), o = be((a && c(a, "op") !== "delete" ? a : void 0)?.content);
			if (o.status !== "ok") throw Error(o.reason);
			let d = Se(o.marks, n), f = await i.sign({
				kind: e,
				created_at: Math.floor(Date.now() / 1e3),
				content: xe(d),
				tags: [
					["ar", "1"],
					["d", u],
					["h", l],
					["type", W],
					["title", G],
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
				if (!O(n) || t >= 3) throw Error(O(n) ? "Thread marks kept changing on another device. Try again." : n);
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
var De = 6e4, Oe = 300, ke = 2e4, J = {
	after: (e, t) => setTimeout(t, e),
	every: (e, t) => setInterval(t, e),
	cancel: (e) => {
		clearTimeout(e), clearInterval(e);
	},
	now: () => Date.now()
}, Y = (e) => e instanceof Error ? e.message : String(e);
function Ae(e, t, n = J) {
	let r = Ee(e, t), i = /* @__PURE__ */ new Set(), a, o = [], s, c = !1, l = { settled: c }, u = Promise.resolve(), d = !1, f = new AbortController(), p = -Infinity, m, h = 0, g = !1, _ = !1, v = 0, y, b = () => i.size > 0, x = () => !a || g || n.now() - p > 15e3, S = () => {
		let e;
		if (a?.parsed.status === "ok") {
			e = a.parsed.marks;
			for (let t of o) e = Se(e, t);
		}
		l = {
			saved: a,
			marks: e,
			error: s,
			settled: c,
			readOnly: a?.parsed.status === "unreadable" ? a.parsed.reason : void 0
		};
		for (let e of [...i]) e();
	}, C = (e) => {
		if (d) return;
		let t = e.channel !== a?.channel;
		a = e, p = n.now(), S(), t && m && D();
	}, w = () => AbortSignal.any([f.signal, AbortSignal.timeout(ke)]), T = (e) => {
		u = u.then(() => d ? void 0 : e());
	}, E = (e) => T(() => {
		let t = h;
		return r.load(w()).then((e) => {
			d || (v = 0, h === t && (g = !1), _ && (_ = !1, s = void 0), C(e));
		}).catch((t) => {
			d || (v++, (e || _ || !a) && (s = Y(t), _ = !0, S()), b() && y === void 0 && (y = n.after(L(v), () => {
				y = void 0, b() && E(!1);
			})));
		}).finally(() => {
			!d && !c && (c = !0, S());
		});
	}), D = () => {
		m?.();
		let e = a?.channel;
		if (e) {
			let t, i = r.follow(e, () => {
				h++, g = !0, t !== void 0 && n.cancel(t), t = n.after(Oe, () => E(!1));
			});
			m = () => {
				t !== void 0 && n.cancel(t), i();
			};
		} else {
			let e = n.every(De, () => {
				a && !a.channel && a.parsed.status === "ok" && E(!1);
			});
			m = () => n.cancel(e);
		}
	};
	return {
		snapshot: () => l,
		subscribe(e) {
			return d ? () => {} : (i.add(e), i.size === 1 && (x() && E(!0), D()), () => {
				i.delete(e) && !i.size && (m?.(), m = void 0, y !== void 0 && n.cancel(y), y = void 0, a && !g && !_ && (p = n.now()));
			});
		},
		reload() {
			s = void 0, _ = !1, S(), E(!0);
		},
		mark(e) {
			if (d) return Promise.resolve(void 0);
			s = void 0, _ = !1, o = [...o, e], S();
			let t;
			return T(async () => {
				try {
					C(await r.write(e, w()));
				} catch (e) {
					if (d) return;
					s = t = Y(e), await r.load(w()).then(C).catch(() => {});
				} finally {
					o = o.filter((t) => t !== e), d || S();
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
			}, c = !0, S(), m && D());
		},
		dispose() {
			d = !0, f.abort(), f = new AbortController(), m?.(), m = void 0, i.clear(), y !== void 0 && n.cancel(y), y = void 0;
		}
	};
}
var je = /* @__PURE__ */ new WeakMap(), Me = /* @__PURE__ */ new Set();
function Ne(e, t) {
	let n = je.get(e);
	n || je.set(e, n = /* @__PURE__ */ new Map());
	let r = n.get(t);
	return r || (n.set(t, r = Ae(e, t)), Me.add(r)), r;
}
function Pe() {
	for (let e of Me) e.dispose();
	Me.clear(), je = /* @__PURE__ */ new WeakMap();
}
function X(e, t, n, r, i = Date.now()) {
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
function Fe(e, t, n, r) {
	let i = Math.max(t.titledAt, n?.at ?? 0);
	return {
		pinned: !!e.pins[t.root],
		done: !r && Ce(e.done[t.root], i, n?.at === i ? n.ids : []),
		activeAt: i
	};
}
// src/people.ts
var Ie = /^[0-9a-f]{64}$/, Le = /^[0-9a-f]{128}$/, Re = 100, ze = 50;
function Be(e) {
	if (e.tags.some((e) => e.length === 4 && e[0] === "auth" && Ie.test(e[1] ?? "") && Le.test(e[3] ?? ""))) return !0;
	try {
		let t = JSON.parse(e.content);
		return t?.is_agent === !0 || t?.isAgent === !0;
	} catch {
		return !1;
	}
}
function Ve(e, t) {
	let n = /* @__PURE__ */ new Map();
	for (let e of t) e.kind === 0 && (n.get(e.pubkey)?.created_at ?? -1) < e.created_at && n.set(e.pubkey, e);
	return new Map(e.map((e) => {
		let t = n.get(e);
		return [e, !!t && Be(t)];
	}));
}
var He = () => [];
function Ue(e) {
	He = e;
}
var We = /* @__PURE__ */ new WeakMap(), Ge = /* @__PURE__ */ new Set();
function Ke() {
	for (let e of [...Ge]) e();
	Ge.clear(), We = /* @__PURE__ */ new WeakMap();
}
function qe(e) {
	let t = We.get(e);
	if (!t) {
		let n = Je(e);
		Ge.add(n.dispose), We.set(e, t = n);
	}
	return t;
}
function Je(e, t = Math.random) {
	let n = /* @__PURE__ */ new Map(), r = /* @__PURE__ */ new Map(), i = /* @__PURE__ */ new Set(), a = /* @__PURE__ */ new Set(), o = new AbortController(), s = 0, c, l, u = 0, d = () => {
		l === void 0 && (u++, l = setTimeout(() => {
			if (l = void 0, a.size) {
				for (let [e, t] of r) t === "failed" && (r.delete(e), i.add(e));
				i.size && c === void 0 && p();
			}
		}, L(u, t)));
	}, f = () => {
		s++;
		for (let e of [...a]) e();
	}, p = () => {
		c = void 0;
		let t = [...i];
		i.clear();
		for (let i = 0; i < t.length; i += Re) {
			let a = t.slice(i, i + Re);
			for (let e of a) r.set(e, "reading");
			e.read([{
				kinds: [0],
				authors: a,
				limit: a.length * 2
			}], { signal: o.signal }).then((e) => {
				if (!o.signal.aborted) {
					u = 0;
					for (let [t, i] of Ve(a, e)) n.set(t, i), r.delete(t);
					f();
				}
			}, (e) => {
				if (!o.signal.aborted) {
					for (let e of a) r.set(e, "failed");
					console.warn("Profile read failed", e), d();
				}
			});
		}
	}, m = () => new Set(He());
	return {
		isAgent(e) {
			return m().has(e) ? !0 : n.get(e);
		},
		want(e) {
			let t = m();
			for (let a of e) {
				if (n.has(a) || t.has(a) || i.has(a)) continue;
				let e = r.get(a);
				e === "reading" || e === "failed" && l !== void 0 || (r.delete(a), i.add(a));
			}
			i.size && c === void 0 && (c = setTimeout(p, ze));
		},
		version: () => s,
		subscribe(e) {
			return a.add(e), () => {
				a.delete(e);
			};
		},
		dispose() {
			clearTimeout(c), clearTimeout(l), o.abort(), a.clear();
		}
	};
}
function Ye(e, t, n) {
	return e?.length ? e.every((e) => e !== t && n(e) === !0) : !1;
}
// src/signals.ts
function Xe(e) {
	let t = /* @__PURE__ */ new Map();
	for (let n of e) for (let e of n.items ?? []) e.unreadCount > 0 && t.set(h(e.channelId, e.rootId), e.unreadCount);
	return t;
}
function Ze(e) {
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
var Qe = (e) => e.syntheticMessage && !e.thread ? void 0 : e.threadRootId;
function $e(e) {
	let t = /* @__PURE__ */ new Map(), n = (e, n, r, i) => {
		if (!n) return;
		let a = h(e, n), o = t.get(a) ?? { agents: /* @__PURE__ */ new Set() };
		o.agents.add(r), i !== void 0 && (o.startedAt = Math.min(i, o.startedAt ?? i)), t.set(a, o);
	}, r = /* @__PURE__ */ new Set();
	for (let t of e.local ?? []) r.add(`${t.channelId} ${t.agent}`), (t.state === "waiting" || t.state === "working") && n(t.channelId, Qe(t), t.agent, t.startedAt);
	if (e.status === "listening") {
		for (let t of e.turns) t.state === "working" && t.channelId && !r.has(`${t.channelId} ${t.agent}`) && n(t.channelId, t.threadRootId, t.agent);
		for (let t of e.typing) r.has(`${t.channelId} ${t.agent}`) || n(t.channelId, t.threadRootId, t.agent, t.startedAt);
	}
	return new Map([...t].map(([e, { agents: t, startedAt: n }]) => [e, {
		agents: [...t].sort(),
		...n !== void 0 && { startedAt: n }
	}]));
}
function et(e, t) {
	let n = Math.max(0, Math.floor((t - e) / 1e3));
	if (n < 60) return `${n}s`;
	let r = Math.floor(n / 60);
	return r < 60 ? `${r}m ${n % 60}s` : `${Math.floor(r / 60)}h ${r % 60}m ${n % 60}s`;
}
function tt(e, t, n) {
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
function nt(e) {
	return N.useSyncExternalStore(e.subscribe, e.snapshot, e.snapshot);
}
function rt(e) {
	let t = V(e);
	return N.useSyncExternalStore(t.subscribe, t.snapshot, t.snapshot);
}
function it(e, t, n) {
	let r = V(e), i = () => n ? r.get(t, n) : void 0;
	return N.useSyncExternalStore(r.subscribe, i, i);
}
function at(e) {
	let t = H(e);
	return N.useSyncExternalStore(t.subscribe, t.snapshot, t.snapshot);
}
function ot(e, t, n) {
	let r = H(e), i = () => r.known(t, n);
	return N.useSyncExternalStore(r.subscribe, i, i);
}
function st(e) {
	let t = qe(e);
	return N.useSyncExternalStore(t.subscribe, t.version, t.version), t;
}
function ct(e) {
	let t = H(e);
	return N.useSyncExternalStore(t.subscribe, t.settled, t.settled);
}
function lt(e, t, n) {
	let r = Ne(e, t);
	return N.useMemo(() => r.seed(n), [r, n]), {
		...N.useSyncExternalStore(r.subscribe, r.snapshot, r.snapshot),
		mark: r.mark,
		reload: r.reload
	};
}
function ut(e, t, n) {
	let r = at(e), i = pt(e, N.useMemo(() => [t], [t])), a = h(t, n), o = i.latest.get(a);
	return {
		frontier: pe([r.get(a), o && o.id !== n ? {
			at: o.at,
			ids: [o.id]
		} : void 0]),
		unread: i.unread.get(a) ?? 0
	};
}
function dt(e) {
	let t = N.useCallback((t) => (e.channels.ensureList(), e.channels.subscribeList(t)), [e]), n = N.useSyncExternalStore(t, e.channels.list, e.channels.list);
	return N.useMemo(() => new Map(n.channels.map((e) => [e.id, e.name || "Conversation"])), [n.channels]);
}
var ft = (e, t) => JSON.stringify([
	[...e.unread],
	[...e.latest],
	[...e.working]
]) === JSON.stringify([
	[...t.unread],
	[...t.latest],
	[...t.working]
]);
function pt(e, t) {
	let n = [...new Set(t)].sort().join(","), r = N.useMemo(() => {
		let t = n ? n.split(",") : [], r;
		return {
			read: () => {
				let n = t.map((t) => e.unread.activity(t)), i = {
					unread: Xe(n),
					latest: Ze(n),
					working: $e(e.agentActivity.snapshot())
				};
				return r && ft(r, i) || (r = i), r;
			},
			subscribe(n) {
				let r = [...t.map((t) => e.unread.subscribeActivity(t, n)), e.agentActivity.subscribe(n)];
				return () => {
					for (let e of r) e();
				};
			}
		};
	}, [e, n]);
	return N.useSyncExternalStore(r.subscribe, r.read, r.read);
}
var Z = (e, t = !1) => function(n) {
	let r = n.size ?? 16;
	return /* @__PURE__ */ N.createElement("svg", {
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
	}, e.map((e) => /* @__PURE__ */ N.createElement("path", {
		key: e,
		d: e
	})));
}, mt = Z([
	"M4 5h16v10H9l-5 4z",
	"M8 9h8",
	"M8 12h5"
]), ht = Z(["M3 12V4h8l9 9-8 8z", "M7.5 7.5h.01"]), gt = Z(["M4 20h4L19 9l-4-4L4 16z", "M13.5 6.5l4 4"]), _t = Z(["M9 4h6l-1 6 4 4H6l4-4z", "M12 14v6"]), vt = Z(["M9 4h6l-1 6 4 4H6l4-4z", "M12 14v6"], !0), yt = Z(["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M8 12l3 3 5-6"]), bt = function(e) {
	let t = e.size ?? 16, n = `jhedlund-threads-check-${N.useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
	return /* @__PURE__ */ N.createElement("svg", {
		width: t,
		height: t,
		viewBox: "0 0 24 24",
		"aria-hidden": "true",
		focusable: "false"
	}, /* @__PURE__ */ N.createElement("mask", { id: n }, /* @__PURE__ */ N.createElement("circle", {
		cx: "12",
		cy: "12",
		r: "9.5",
		fill: "white"
	}), /* @__PURE__ */ N.createElement("path", {
		d: "M8 12l3 3 5-6",
		fill: "none",
		stroke: "black",
		strokeWidth: 2.5,
		strokeLinecap: "round",
		strokeLinejoin: "round"
	})), /* @__PURE__ */ N.createElement("circle", {
		cx: "12",
		cy: "12",
		r: "9.5",
		fill: "currentColor",
		mask: `url(#${n})`
	}));
}, xt = Z(["M2 13l4 4 8-9", "M10 15l2 2 8-9"]), St = Z([
	"M20 11a8 8 0 0 0-14-4.5L4 9",
	"M4 4v5h5",
	"M4 13a8 8 0 0 0 14 4.5l2-2.5",
	"M20 20v-5h-5"
]), Ct = Z(["M9 6l6 6-6 6"]), wt = Z(["M6 9l6 6 6-6"]), Tt = Z(["M6 6l12 12", "M18 6L6 18"]), Et = Z(["M5 12l5 5 9-11"]), Dt = Z(["M10 14a3.5 3.5 0 0 0 5 0l3-3a3.5 3.5 0 0 0-5-5l-1.5 1.5", "M14 10a3.5 3.5 0 0 0-5 0l-3 3a3.5 3.5 0 0 0 5 5l1.5-1.5"]), Ot = Z(["M4 5h16l-6 8v6l-4-2v-4z"]), kt = Z(["M10 8L5 12l5 4", "M5 12h9a5 5 0 0 1 5 5v1"]);
async function At(e) {
	try {
		return navigator.clipboard?.writeText ? (await navigator.clipboard.writeText(e), !0) : !1;
	} catch {
		return !1;
	}
}
function jt() {
	return /* @__PURE__ */ N.createElement("span", {
		"data-threads-dots": "",
		"aria-hidden": "true"
	}, /* @__PURE__ */ N.createElement("span", null), /* @__PURE__ */ N.createElement("span", null), /* @__PURE__ */ N.createElement("span", null));
}
var Mt = "\n[data-jhedlund-threads] [data-reveal] { opacity: 0; }\n[data-jhedlund-threads] [data-row]:hover [data-reveal],\n[data-jhedlund-threads] [data-row]:has(:focus-visible) [data-reveal] { opacity: 1; }\n@media (hover: none) { [data-jhedlund-threads] [data-reveal] { opacity: 1; } }\n/* Row-action icons read as buttons: the one under the pointer or keyboard\n   focus takes a highlight and full-strength ink, so the copy-link can't be\n   mistaken for the done check beside it. */\n[data-jhedlund-threads] [data-icon-btn] { transition: background .1s, color .1s; }\n[data-jhedlund-threads] [data-icon-btn]:not(:disabled):hover,\n[data-jhedlund-threads] [data-icon-btn]:focus-visible {\n  --jhedlund-threads-btn-bg: var(--surface-active, rgba(127,127,127,.16));\n  --jhedlund-threads-btn-fg: var(--text-navigation);\n}\n[data-jhedlund-threads] [data-row]:hover { background: var(--surface-hover, rgba(127,127,127,.08)); }\n/* A pinned row's gutter pin: dim at rest, full on hover or focus. */\n[data-jhedlund-threads] [data-pin-on] { opacity: .55; }\n[data-jhedlund-threads] [data-row]:hover [data-pin-on],\n[data-jhedlund-threads] [data-pin-on]:has(:focus-visible) { opacity: 1; }\n/* Compact (pinned) rows: one line with \"channel · age\" on the right, back to\n   two lines with it under the title when the list is too narrow for both. */\n[data-jhedlund-threads] [data-threads-list] { container-type: inline-size; }\n[data-jhedlund-threads] [data-compact] { padding-block: 0; }\n[data-jhedlund-threads] [data-meta-below] { display: none; }\n@container (max-width: 43rem) {\n  [data-jhedlund-threads] [data-compact] { padding-block: var(--space-1); }\n  [data-jhedlund-threads] [data-meta-inline] { display: none; }\n  [data-jhedlund-threads] [data-meta-below] { display: block; }\n}\n/* The in-thread marks bar lines up with the composer below it: the host's\n   composer width and centering, full width in compact density, narrower\n   gutters on small windows. */\n[data-marks-bar] {\n  display: flex; align-items: center; justify-content: flex-end; gap: var(--space-1);\n  box-sizing: border-box;\n  width: min(calc(100% - 2 * var(--space-4)), var(--buzz-message-width, 52rem));\n  margin: 0 auto var(--space-1);\n}\n:where(html[data-message-density=\"compact\"]) [data-marks-bar] { width: calc(100% - 2 * var(--space-4)); }\n@media (max-width: 40.625rem) {\n  [data-marks-bar] { width: min(calc(100% - 2 * var(--space-3)), var(--buzz-message-width, 52rem)); }\n}\ndialog[data-jhedlund-threads]::backdrop { background: rgba(0,0,0,.4); }\n[data-threads-dots] { display: inline-flex; gap: 2px; align-items: center; }\n[data-threads-dots] > span { width: 4px; height: 4px; border-radius: 50%; background: currentColor; animation: jhedlund-threads-dot 1.2s infinite ease-in-out; }\n[data-threads-dots] > span:nth-child(2) { animation-delay: .15s; }\n[data-threads-dots] > span:nth-child(3) { animation-delay: .3s; }\n@keyframes jhedlund-threads-dot { 0%, 80%, 100% { opacity: .25; } 40% { opacity: 1; } }\n@media (prefers-reduced-motion: reduce) { [data-threads-dots] > span { animation: none; opacity: .6; } }\n/* The timeline title chip sits on its message's side, like the host's\n   replies row (right under your own messages), with its pin and done toggles\n   on the outer side so revealing them never moves the title. */\n[data-jhedlund-threads][data-thread-chip] { display: flex; max-width: 100%; align-self: flex-start; }\n[data-viewer-message] [data-jhedlund-threads][data-thread-chip] { align-self: flex-end; margin-inline-end: var(--space-3); }\n[data-jhedlund-threads][data-thread-chip] > [data-row] { display: flex; align-items: center; min-width: 0; max-width: 100%; }\n[data-jhedlund-threads][data-thread-chip] [data-row]:hover { background: none; }\n[data-jhedlund-threads] [data-chip-marks] { display: inline-flex; flex: none; }\n/* Done nearest the title on both sides: reversed on your own messages. */\n[data-viewer-message] [data-jhedlund-threads] [data-chip-marks] { order: -1; flex-direction: row-reverse; }\n[data-jhedlund-threads] [data-chip-error] { padding-inline: var(--space-1); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }\n[data-viewer-message] [data-jhedlund-threads] [data-chip-error] { order: -2; }\n/* Trial: a done thread's title dimmed in the channel (text only; the check\n   stays full strength). .45 is the floor: about 3:1 on a dark theme. */\n[data-jhedlund-threads][data-thread-chip][data-done] [data-chip-title] { opacity: .45; }\n/* A done thread's opening message dims too, back to full while the message\n   itself (not the chip) is hovered or holds focus, so marking it done from\n   the chip shows at once. Its siblings are reached through the chip's parent\n   (the host's message body), so no host class or attribute is named. */\n:has(> [data-jhedlund-threads][data-thread-chip][data-done]) > :not([data-thread-chip]) { opacity: .6; transition: opacity .12s; }\n:has(> [data-jhedlund-threads][data-thread-chip][data-done]):has(> :not([data-thread-chip]):is(:hover, :focus-within)) > :not([data-thread-chip]) { opacity: 1; }\n";
// src/threadMarks.tsx
function Nt({ session: e, channelId: t, threadRootId: n }) {
	let r = e.viewer;
	return !n || !r || !e.configArtifactWriter ? null : /* @__PURE__ */ N.createElement(Ft, {
		session: e,
		viewer: r,
		channel: t,
		root: n.toLowerCase()
	});
}
function Pt(e, t, n, r, i) {
	let { marks: a, mark: o, readOnly: s, error: c } = lt(e, t), { frontier: l, unread: u } = ut(e, n, r), d = ot(e, n, r);
	if (!i || !a || s) return {
		ready: !1,
		pinned: !1,
		done: !1,
		activityReady: d,
		error: c
	};
	let { pinned: f, done: p, activeAt: m } = Fe(a, {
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
		togglePin: () => o(X("pins", g, !f)),
		toggleDone: () => o(X("done", g, !h, l))
	};
}
function Ft({ session: e, viewer: t, channel: n, root: r }) {
	let i = it(e, n, r), a = Pt(e, t, n, r, i);
	if (!i || !a.ready) return null;
	let { pinned: o, done: s, activityReady: c, error: l } = a;
	return /* @__PURE__ */ N.createElement("div", {
		"data-jhedlund-threads": "",
		"data-marks-bar": "",
		role: "group",
		"aria-label": `Thread marks for ${i.title}`
	}, l && /* @__PURE__ */ N.createElement("span", {
		role: "alert",
		className: "text-caption text-subtle",
		style: { marginInlineEnd: "auto" }
	}, l), /* @__PURE__ */ N.createElement(It, {
		on: s,
		label: s ? "Done" : "Mark done",
		hint: c ? s ? "Done — click to reopen" : "Mark this thread done" : "Loading the thread's replies…",
		disabled: !c,
		icon: s ? /* @__PURE__ */ N.createElement(bt, null) : /* @__PURE__ */ N.createElement(yt, null),
		onClick: a.toggleDone
	}), /* @__PURE__ */ N.createElement(It, {
		on: o,
		label: o ? "Pinned" : "Pin",
		hint: o ? "Pinned — click to unpin" : "Pin this thread",
		icon: o ? /* @__PURE__ */ N.createElement(vt, null) : /* @__PURE__ */ N.createElement(_t, null),
		onClick: a.togglePin
	}));
}
function It({ on: e, label: t, hint: n, icon: r, disabled: i, iconOnly: a, onClick: o }) {
	return /* @__PURE__ */ N.createElement("button", {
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
var Lt = (e) => (e.threadRootId ?? e.id).toLowerCase();
function Rt({ session: e, channelId: t, message: n, openThread: r }) {
	let i = n && (!n.threadRootId || n.threadRootId === n.id) ? n.id : "", a = it(e, t, i);
	if (!i || !a || !r) return null;
	let o = e.viewer;
	return o && e.configArtifactWriter ? /* @__PURE__ */ N.createElement(zt, {
		session: e,
		viewer: o,
		channel: t,
		root: i.toLowerCase(),
		title: a,
		openThread: r
	}) : /* @__PURE__ */ N.createElement(Bt, {
		title: a.title,
		openThread: r
	});
}
function zt({ session: e, viewer: t, channel: n, root: r, title: i, openThread: a }) {
	let o = Pt(e, t, n, r, i), [s, c] = N.useState({});
	if (!o.ready) return /* @__PURE__ */ N.createElement(Bt, {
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
	return /* @__PURE__ */ N.createElement(Bt, {
		title: i.title,
		openThread: a,
		pinned: l,
		done: u
	}, /* @__PURE__ */ N.createElement("span", {
		"data-chip-marks": "",
		role: "group",
		"aria-label": `Thread marks for ${i.title}`
	}, /* @__PURE__ */ N.createElement("span", { "data-reveal": u ? void 0 : "" }, /* @__PURE__ */ N.createElement(It, {
		iconOnly: !0,
		on: u,
		label: u ? "Done" : "Mark done",
		hint: d ? u ? "Done — click to reopen" : "Mark this thread done" : "Loading the thread's replies…",
		disabled: !d,
		icon: u ? /* @__PURE__ */ N.createElement(bt, null) : /* @__PURE__ */ N.createElement(yt, null),
		onClick: () => f("done", o.toggleDone)
	})), /* @__PURE__ */ N.createElement("span", { "data-reveal": l ? void 0 : "" }, /* @__PURE__ */ N.createElement(It, {
		iconOnly: !0,
		on: l,
		label: l ? "Pinned" : "Pin",
		hint: l ? "Pinned — click to unpin" : "Pin this thread",
		icon: l ? /* @__PURE__ */ N.createElement(vt, null) : /* @__PURE__ */ N.createElement(_t, null),
		onClick: () => f("pins", o.togglePin)
	}))), p && /* @__PURE__ */ N.createElement("span", {
		role: "alert",
		"data-chip-error": "",
		title: p,
		className: "text-caption text-subtle"
	}, "Couldn't save: ", p));
}
function Bt({ title: e, openThread: t, pinned: n = !1, done: r = !1, children: i }) {
	let a = [n && "pinned", r && "done"].filter(Boolean).join(", ");
	return /* @__PURE__ */ N.createElement("div", {
		"data-jhedlund-threads": "",
		"data-thread-chip": "",
		"data-done": r ? "" : void 0
	}, /* @__PURE__ */ N.createElement("div", { "data-row": "" }, /* @__PURE__ */ N.createElement("button", {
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
	}, /* @__PURE__ */ N.createElement(mt, { size: 16 }), /* @__PURE__ */ N.createElement("span", {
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
async function Vt(e, t, n, r) {
	let i = e.snapshotRead, a = e.configArtifactWriter;
	if (!i || !a) throw Error("This community can't name threads.");
	let o = n.toLowerCase(), s = V(e), c = s.get(t, o), l = f(r);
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
function Ht({ message: e, session: t, close: n }) {
	let r = e.channelId, i = Lt(e), a = V(t), o = it(t, r, i), [s, c] = N.useState(o?.title ?? ""), [l, u] = N.useState(!1), [d, p] = N.useState(), m = t.snapshotRead, h = t.configArtifactWriter, g = N.useRef(o);
	N.useEffect(() => {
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
				p(e instanceof D ? "Someone else just changed this thread's name. Close and try again." : e instanceof Error ? e.message : String(e));
			} finally {
				u(!1);
			}
		}
	}, v = !!m && !!h;
	return /* @__PURE__ */ N.createElement(Ut, {
		title: "Name thread",
		close: n,
		busy: l
	}, v ? /* @__PURE__ */ N.createElement("form", {
		style: {
			display: "flex",
			flexDirection: "column",
			gap: "var(--space-2)"
		},
		onSubmit: (e) => {
			e.preventDefault(), _(s);
		}
	}, /* @__PURE__ */ N.createElement("label", {
		className: "text-body-sm",
		style: {
			display: "flex",
			flexDirection: "column",
			gap: "var(--space-1)"
		}
	}, "Thread name", /* @__PURE__ */ N.createElement("input", {
		value: s,
		autoFocus: !0,
		disabled: l,
		maxLength: 512,
		placeholder: "What is this thread about?",
		onChange: (e) => c(e.currentTarget.value)
	})), /* @__PURE__ */ N.createElement("span", { className: "text-caption text-subtle" }, "Everyone in this channel sees the name."), d && /* @__PURE__ */ N.createElement("p", {
		role: "alert",
		className: "text-body-sm",
		style: { margin: 0 }
	}, d), /* @__PURE__ */ N.createElement("div", { style: {
		display: "flex",
		gap: "var(--space-2)",
		justifyContent: "flex-end"
	} }, o && /* @__PURE__ */ N.createElement("button", {
		type: "button",
		disabled: l,
		onClick: () => void _(void 0)
	}, "Clear name"), /* @__PURE__ */ N.createElement("button", {
		type: "button",
		disabled: l,
		onClick: n
	}, "Cancel"), /* @__PURE__ */ N.createElement("button", {
		type: "submit",
		disabled: l || !s.trim()
	}, "Save"))) : /* @__PURE__ */ N.createElement(N.Fragment, null, /* @__PURE__ */ N.createElement("p", { className: "text-body-sm" }, "This community connection can't name threads."), /* @__PURE__ */ N.createElement("div", { style: {
		display: "flex",
		justifyContent: "flex-end"
	} }, /* @__PURE__ */ N.createElement("button", {
		type: "button",
		onClick: n
	}, "Close"))));
}
function Ut({ title: e, close: t, busy: n, children: r }) {
	let i = N.useRef(null), a = N.useRef(n);
	return a.current = n, N.useEffect(() => {
		let e = i.current;
		if (e) return e.open || e.showModal(), () => {
			e.open && e.close();
		};
	}, []), /* @__PURE__ */ N.createElement("dialog", {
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
	}, /* @__PURE__ */ N.createElement("h2", { style: {
		margin: "0 0 var(--space-2)",
		fontSize: "1rem"
	} }, e), r);
}
// src/icon.ts
var Wt = "data:image/png;base64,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", Gt = Object.freeze({
	version: 1,
	kind: "plugin",
	pluginId: "jhedlund.threads",
	pageId: "threads"
});
function Kt({ relay: e }) {
	return function({ Row: t }) {
		let [n, r] = N.useState(void 0), i = nt(e);
		return /* @__PURE__ */ N.createElement(N.Fragment, null, i.status === "ready" && /* @__PURE__ */ N.createElement(qt, {
			session: i.session,
			onMark: r
		}), /* @__PURE__ */ N.createElement(t, {
			label: "Threads",
			icon: /* @__PURE__ */ N.createElement(mt, null),
			trailing: n,
			destination: Gt
		}));
	};
}
function qt({ session: e, onMark: t }) {
	let { titles: n } = rt(e), { unread: r, working: i } = pt(e, N.useMemo(() => [...new Set([...n?.values() ?? []].map((e) => e.channel))], [n])), a = N.useMemo(() => {
		if (!n) return;
		let e = [...i.keys()].filter((e) => n.has(e)).length, t = [...r.keys()].filter((e) => n.has(e)).length;
		return e ? t ? `${e} working · unread` : `${e} working` : t ? "Unread" : void 0;
	}, [
		n,
		i,
		r
	]);
	return N.useEffect(() => t(a), [a, t]), N.useEffect(() => () => t(void 0), [t]), null;
}
// src/titleWake.ts
var Jt = "This thread has no title yet. Name it now: call `threads_title` with `if_unset: true` and a 3–7 word title saying what the thread is about. Don't post a message about it.", Yt = 500;
function Xt(e) {
	let t = e.threadRootId?.toLowerCase();
	return e.state === "done" && e.thread && !e.syntheticMessage && t && e.messageId?.toLowerCase() === t ? t : void 0;
}
function Zt(e) {
	let t = /* @__PURE__ */ new Set();
	async function n(t, n) {
		let r = await e.readRoot(t.channelId, n);
		if (!r || r.id.toLowerCase() !== n) return "no root";
		if (r.created_at < e.since) return "old";
		if (j(r) !== n) return "not top-level";
		if (!r.tags.some(([e, n]) => e === "p" && n?.toLowerCase() === t.agent.toLowerCase())) return "not mentioned";
		if (await e.readTitle(t.channelId, n) !== "untitled") return "titled or unknown";
		let i = e.agentKey(t.agent);
		return i ? (await e.wake(i, t.channelId, n), "woken") : "not running here";
	}
	return { observe(e) {
		let r = [];
		for (let i of e) {
			let e = Xt(i);
			if (!e) continue;
			let a = `${i.agent.toLowerCase()}:${e}`;
			if (!t.has(a)) {
				t.add(a);
				for (let e of t) {
					if (t.size <= Yt) break;
					t.delete(e);
				}
				r.push(n(i, e).catch((e) => (console.warn("Threads: couldn't check a new thread's title", e), "failed")));
			}
		}
		return Promise.all(r);
	} };
}
function Qt(t, n = 5e3) {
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
		if (u.length === 1 && d && c(d, "d") === l && await k(d, r, i)) return c(d, "op") === "delete" || !c(d, "title") ? "untitled" : "titled";
	};
}
function $t(e, t = 5e3) {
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
async function en(e, t, n, r) {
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
var tn = "";
function nn({ value: e, choices: t, onChange: n }) {
	let [r, i] = N.useState(!1), [a, o] = N.useState(0), s = N.useRef(null), c = N.useRef(null), l = N.useId(), u = N.useMemo(() => new Set(e), [e]), d = e.length > 0, f = N.useMemo(() => [{
		value: tn,
		label: "All channels"
	}, ...t], [t]), p = (t) => t.value === tn ? e.length === 0 : u.has(t.value), m = e.length === 0 ? "All channels" : e.length === 1 ? t.find((t) => t.value === e[0])?.label ?? "1 channel" : `${e.length} channels`;
	N.useEffect(() => {
		if (!r) return;
		let e = (e) => {
			let t = e.target;
			!c.current?.contains(t) && !s.current?.contains(t) && i(!1);
		};
		return document.addEventListener("pointerdown", e, !0), c.current?.focus(), () => document.removeEventListener("pointerdown", e, !0);
	}, [r]), N.useEffect(() => {
		r && c.current?.querySelector(`[id="${l}-${a}"]`)?.scrollIntoView({ block: "nearest" });
	}, [
		r,
		a,
		l
	]);
	let h = () => n([]), g = (t) => {
		t.value === tn ? h() : n(u.has(t.value) ? e.filter((e) => e !== t.value) : [...e, t.value]);
	}, _ = () => {
		let e = f.findIndex(p);
		o(Math.max(0, e)), i(!0);
	};
	return /* @__PURE__ */ N.createElement("span", { style: {
		position: "relative",
		display: "inline-flex"
	} }, /* @__PURE__ */ N.createElement("span", { style: {
		display: "inline-flex",
		alignItems: "center",
		height: "1.75rem",
		borderRadius: "var(--radius-control, 6px)",
		border: `1px solid ${d ? "var(--affordance-prominent-mark, #4a8cff)" : "var(--border-color-standard, rgba(127,127,127,.3))"}`,
		background: d ? "var(--surface-navigation-selected, rgba(127,127,127,.15))" : "transparent",
		color: d ? "var(--affordance-prominent-mark, #4a8cff)" : "inherit",
		maxWidth: "16rem"
	} }, /* @__PURE__ */ N.createElement("button", {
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
	}, d && /* @__PURE__ */ N.createElement(Ot, { size: 14 }), /* @__PURE__ */ N.createElement("span", { style: {
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap"
	} }, m), /* @__PURE__ */ N.createElement(wt, { size: 14 })), d && /* @__PURE__ */ N.createElement("button", {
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
	}, /* @__PURE__ */ N.createElement(Tt, { size: 14 }))), r && /* @__PURE__ */ N.createElement("div", {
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
		return /* @__PURE__ */ N.createElement("div", {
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
		}, /* @__PURE__ */ N.createElement("span", {
			"aria-hidden": "true",
			style: {
				display: "inline-flex",
				flex: "none",
				width: "1rem",
				color: "var(--affordance-prominent-mark, #4a8cff)",
				visibility: n ? "visible" : "hidden"
			}
		}, /* @__PURE__ */ N.createElement(Et, { size: 16 })), /* @__PURE__ */ N.createElement("span", { style: {
			overflow: "hidden",
			textOverflow: "ellipsis",
			whiteSpace: "nowrap"
		} }, e.label));
	})));
}
// src/cache.ts
var rn = "jhedlund.threads.cache.v1:", an = 500, on = () => {
	try {
		return globalThis.localStorage;
	} catch {
		return;
	}
}, sn = (e) => {
	let t = e;
	return !!t && typeof t.title == "string" && typeof t.channel == "string" && typeof t.root == "string" && typeof t.revision == "string" && typeof t.updatedAt == "number";
};
function cn(e, t = on()) {
	try {
		let n = t?.getItem(rn + e);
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
			titles: r.titles.filter(sn),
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
var ln = "jhedlund.threads.ui.v1:", un = {
	pinsExpanded: !1,
	channels: [],
	awaiting: !1
};
function dn(e, t = on()) {
	try {
		let n = t?.getItem(ln + e), r = n ? JSON.parse(n) : void 0;
		if (!r || typeof r != "object") return un;
		let i = r;
		return {
			pinsExpanded: typeof i.pinsExpanded == "boolean" && i.pinsExpanded,
			channels: Array.isArray(i.channels) ? i.channels.filter((e) => typeof e == "string") : [],
			awaiting: i.awaiting === !0
		};
	} catch {
		return un;
	}
}
function fn(e, t, n = on()) {
	try {
		n?.setItem(ln + e, JSON.stringify({
			pinsExpanded: t.pinsExpanded,
			channels: [...t.channels],
			awaiting: t.awaiting
		}));
	} catch {}
}
function pn(e, t, n = on()) {
	try {
		let r = [...t.titles].sort((e, t) => t.updatedAt - e.updatedAt).slice(0, an), i = new Set(r.map((e) => `${e.channel} ${e.root}`)), a = Object.fromEntries(Object.entries(t.activity).filter(([e]) => i.has(e)));
		n?.setItem(rn + e, JSON.stringify({
			...t,
			titles: r,
			activity: a
		}));
	} catch {}
}
// src/ThreadsPage.tsx
var mn = 4e3, hn = (e) => e instanceof Error ? e.message : String(e), Q = "var(--space-2) var(--space-panel-inset, 1rem)", $ = {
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
}, gn = "1.75rem", _n = `calc(${gn} + var(--space-2))`, vn = {
	overflow: "hidden",
	textOverflow: "ellipsis",
	whiteSpace: "nowrap",
	minWidth: 0
};
function yn({ relay: e, navigation: t, renameHint: n }) {
	let r = nt(e), { viewer: i, scope: a } = r, o = r.status === "ready" && !!i && !!a?.endsWith(`:${i}`);
	return /* @__PURE__ */ N.createElement("div", {
		"data-jhedlund-threads": "",
		style: {
			display: "flex",
			flexDirection: "column",
			height: "100%",
			minHeight: 0
		}
	}, o && i && a ? /* @__PURE__ */ N.createElement(Cn, {
		key: `${a}:${r.generation}`,
		session: r.session,
		viewer: i,
		scope: a,
		communityOrigin: a.slice(0, -(i.length + 1)),
		navigation: t,
		renameHint: n
	}) : /* @__PURE__ */ N.createElement(N.Fragment, null, /* @__PURE__ */ N.createElement(bn, null), /* @__PURE__ */ N.createElement("p", {
		className: "text-body text-subtle",
		style: {
			margin: 0,
			padding: Q
		}
	}, r.status === "connecting" ? "Connecting…" : "Choose a community to see its threads.")));
}
function bn({ onRefresh: e, filter: t }) {
	return /* @__PURE__ */ N.createElement("header", { style: {
		display: "flex",
		alignItems: "center",
		gap: "var(--space-2)",
		padding: Q,
		flex: "none"
	} }, /* @__PURE__ */ N.createElement("h1", { style: {
		margin: 0,
		fontSize: "1rem",
		flex: "none"
	} }, "Threads"), t, e && /* @__PURE__ */ N.createElement("button", {
		type: "button",
		"data-icon-btn": "",
		style: {
			...$,
			marginInlineStart: "auto"
		},
		"aria-label": "Refresh threads",
		title: "Refresh",
		onClick: e
	}, /* @__PURE__ */ N.createElement(St, null)));
}
function xn({ title: e, onDone: t }) {
	let n = N.useRef(!1), r = (e) => {
		n.current || (n.current = !0, t(e));
	};
	return /* @__PURE__ */ N.createElement("input", {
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
function Sn({ on: e, count: t, onChange: n }) {
	let r = `Awaiting review${t ? ` (${t})` : ""}`;
	return /* @__PURE__ */ N.createElement("button", {
		type: "button",
		className: "text-body-sm",
		"aria-pressed": e,
		title: e ? "Show every thread" : "Show only threads where an agent replied and no one has answered since",
		onClick: () => n(!e),
		style: {
			display: "inline-flex",
			alignItems: "center",
			gap: "var(--space-1)",
			height: "1.75rem",
			padding: "0 var(--space-2)",
			borderRadius: "var(--radius-control, 6px)",
			border: `1px solid ${e ? "var(--affordance-prominent-mark, #4a8cff)" : "var(--border-color-standard, rgba(127,127,127,.3))"}`,
			background: e ? "var(--surface-navigation-selected, rgba(127,127,127,.15))" : "transparent",
			color: e ? "var(--affordance-prominent-mark, #4a8cff)" : "inherit",
			cursor: "pointer",
			whiteSpace: "nowrap",
			flex: "none"
		}
	}, /* @__PURE__ */ N.createElement(kt, { size: 14 }), r);
}
function Cn({ session: e, viewer: t, scope: n, communityOrigin: r, navigation: i, renameHint: a }) {
	let o = dt(e), s = V(e), c = rt(e), l = N.useMemo(() => cn(n), [n]), u = N.useMemo(() => c.titles ? [...c.titles.values()] : l?.titles, [c.titles, l]), d = at(e), p = ct(e), m = lt(e, t, l?.marks), { marks: _ } = m, [v, y] = N.useState(), [b, x] = N.useState(() => dn(n).channels), [S, C] = N.useState(), [w, T] = N.useState(), [E, D] = N.useState(), O = N.useRef(void 0);
	N.useEffect(() => () => clearTimeout(O.current), []);
	let [ee, te] = N.useState(!1), [k, ne] = N.useState(() => dn(n).pinsExpanded), [A, ie] = N.useState(() => dn(n).awaiting), ae = (e) => fn(n, {
		pinsExpanded: e.pinsExpanded ?? k,
		channels: e.channels ?? b,
		awaiting: e.awaiting ?? A
	}), oe = (e) => {
		ie(e), ae({ awaiting: e });
	}, se = () => {
		let e = !k;
		ne(e), ae({ pinsExpanded: e });
	}, ce = (e) => {
		x(e), ae({ channels: e });
	}, j = e.snapshotRead, M = e.configArtifactWriter, le = v ?? m.error ?? c.error, ue = () => {
		y(void 0), H(e).refresh(), m.reload();
	}, P = pt(e, N.useMemo(() => [...new Set(u?.map((e) => e.channel))], [u])), F = N.useCallback((e, t) => {
		let n = h(e, t), r = P.latest.get(n);
		return pe([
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
	]), I = N.useMemo(() => u?.map((e) => ({
		...e,
		activeAt: Math.max(e.updatedAt, F(e.channel, e.root)?.at ?? 0)
	})), [u, F]), L = m.saved;
	N.useEffect(() => {
		let e = c.titles;
		if (!e) return;
		let t = setTimeout(() => {
			let t = [...e.values()];
			pn(n, {
				titles: t,
				activity: Object.fromEntries(t.flatMap((e) => {
					let t = F(e.channel, e.root);
					return t ? [[h(e.channel, e.root), t]] : [];
				})),
				...L?.parsed.status === "ok" && { marks: {
					...L.channel && { channel: L.channel },
					marks: L.parsed.marks
				} }
			});
		}, 1e3);
		return () => clearTimeout(t);
	}, [
		n,
		c.titles,
		F,
		L
	]);
	let de = async (e, t) => {
		if (C(void 0), j && M) {
			T(e.root), y(void 0);
			try {
				let n = t === void 0 ? void 0 : f(t);
				if (n === e.title) return;
				let r = await re(j, M, e, n, AbortSignal.timeout(2e4));
				s.apply(e.channel, e.root, n && r ? {
					title: n,
					channel: e.channel,
					root: e.root,
					revision: r,
					updatedAt: Math.floor(Date.now() / 1e3)
				} : void 0);
			} catch (e) {
				y(hn(e));
			} finally {
				T(void 0);
			}
		}
	}, R = (e) => P.unread.get(h(e.channel, e.root)) ?? 0, z = (e) => {
		let t = F(e.channel, e.root);
		return t?.at === e.activeAt ? t.ids : [];
	}, B = st(e), fe = H(e).rootAuthors();
	N.useEffect(() => {
		B.want(/* @__PURE__ */ new Set([...[...d.values()].flatMap((e) => e.authors ?? []), ...fe.values()]));
	}, [
		B,
		d,
		fe
	]);
	let me = (e) => {
		let n = h(e.channel, e.root);
		if (P.working.has(n)) return !1;
		let r = d.get(n), i = F(e.channel, e.root);
		if (!r) {
			let e = fe.get(n);
			return !i && !!e && Ye([e], t, B.isAgent);
		}
		return !i || r.at < i.at || r.at === i.at && !i.ids.every((e) => r.ids.includes(e)) ? !1 : Ye(r.authors, t, B.isAgent);
	}, he = N.useMemo(() => new Set(b), [b]), U = (I ?? []).filter((e) => he.size === 0 || he.has(e.channel)), W = (e) => !R(e) && Ce(_?.done[e.root], e.activeAt, z(e)), G = new Set(U.filter((e) => !W(e) && me(e))), ge = U.filter((e) => !A || G.has(e)).sort((e, t) => t.activeAt - e.activeAt), _e = [.../* @__PURE__ */ new Set([...(I ?? []).map((e) => e.channel), ...b])].map((e) => ({
		value: e,
		label: o.get(e) ?? "Conversation"
	})).sort((e, t) => e.label.localeCompare(t.label)), ve = [...P.working.values()].some((e) => e.startedAt !== void 0), [K, ye] = N.useState(Date.now);
	N.useEffect(() => {
		if (!ve) return;
		ye(Date.now());
		let e = setInterval(() => ye(Date.now()), 1e3);
		return () => clearInterval(e);
	}, [ve]);
	let be = async (t) => {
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
			y(hn(e));
		}
	}, xe = async (e) => {
		y(void 0), await At(g(e.channel, e.root)) ? (D(e.root), clearTimeout(O.current), O.current = setTimeout(() => D(void 0), 1500)) : y("Couldn't copy the link.");
	}, Se = (e) => void i.open({
		version: 1,
		kind: "conversation",
		scope: {
			viewer: t,
			communityOrigin: r
		},
		channelId: e.channel,
		messageId: e.root,
		threadRootId: e.root
	}), q = !!_ && !m.readOnly, Ee = (t, n = !1) => {
		let r = !!_?.pins[t.root], i = R(t), a = W(t), s = G.has(t), c = H(e).known(t.channel, t.root), l = P.working.get(h(t.channel, t.root)), u = l && `${l.agents.length === 1 ? "An agent is" : `${l.agents.length} agents are`} working${l.startedAt === void 0 ? "" : ` for ${et(l.startedAt, K)}`}`, d = `${o.get(t.channel) ?? "Conversation"} · ${tt(t.activeAt, K)}`;
		return /* @__PURE__ */ N.createElement("li", {
			key: `${t.channel} ${t.root}`,
			style: { listStyle: "none" }
		}, S === t.root ? /* @__PURE__ */ N.createElement("div", { style: {
			padding: "var(--space-1) var(--space-2)",
			paddingInlineStart: q ? _n : "var(--space-2)"
		} }, /* @__PURE__ */ N.createElement(xn, {
			title: t.title,
			onDone: (e) => e === void 0 ? C(void 0) : void de(t, e)
		})) : /* @__PURE__ */ N.createElement("div", {
			"data-row": "",
			"data-compact": n ? "" : void 0,
			onContextMenu: (e) => {
				M && !w && (e.preventDefault(), C(t.root));
			},
			style: {
				position: "relative",
				display: "flex",
				alignItems: "center",
				gap: "var(--space-2)",
				...!n && { paddingBlock: "var(--space-1)" },
				paddingInlineStart: q ? 0 : "var(--space-2)",
				paddingInlineEnd: "var(--space-1)",
				borderRadius: "var(--radius-control, 6px)"
			}
		}, /* @__PURE__ */ N.createElement("button", {
			type: "button",
			"aria-label": `Open ${t.title}`,
			"aria-busy": w === t.root || void 0,
			onClick: () => Se(t),
			style: {
				position: "absolute",
				inset: 0,
				padding: 0,
				border: "none",
				borderRadius: "inherit",
				background: "transparent",
				cursor: "pointer"
			}
		}), q && /* @__PURE__ */ N.createElement("span", {
			"data-pin-on": r ? "" : void 0,
			"data-reveal": r ? void 0 : "",
			style: {
				position: "relative",
				display: "flex",
				flex: "none"
			}
		}, /* @__PURE__ */ N.createElement("button", {
			type: "button",
			"data-icon-btn": "",
			style: $,
			"aria-label": `${r ? "Unpin" : "Pin"} ${t.title}`,
			"aria-pressed": r,
			title: r ? "Unpin" : "Pin",
			onClick: () => m.mark(X("pins", t, !r))
		}, r ? /* @__PURE__ */ N.createElement(vt, null) : /* @__PURE__ */ N.createElement(_t, null))), /* @__PURE__ */ N.createElement("span", { style: {
			position: "relative",
			display: "flex",
			flexDirection: "column",
			minWidth: 0,
			flex: 1,
			pointerEvents: "none"
		} }, /* @__PURE__ */ N.createElement("span", { style: {
			display: "flex",
			alignItems: "center",
			gap: "var(--space-1)",
			minWidth: 0
		} }, /* @__PURE__ */ N.createElement("span", {
			className: "text-body",
			style: {
				...vn,
				color: i ? "var(--text-navigation-unread)" : "var(--text-navigation)",
				fontWeight: i ? "var(--type-weight-semibold, 600)" : void 0
			}
		}, t.title), s && /* @__PURE__ */ N.createElement("span", {
			role: "img",
			"aria-label": "Awaiting review: an agent replied and no one has answered since",
			title: "Awaiting review: an agent replied and no one has answered since",
			style: {
				flex: "none",
				display: "inline-flex",
				color: "var(--affordance-prominent-mark, #4a8cff)",
				pointerEvents: "auto",
				cursor: "pointer"
			},
			onClick: () => Se(t)
		}, /* @__PURE__ */ N.createElement(kt, { size: 14 })), i > 0 && /* @__PURE__ */ N.createElement("span", {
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
		}, i), M && /* @__PURE__ */ N.createElement("span", {
			"data-reveal": "",
			style: {
				flex: "none",
				pointerEvents: "auto",
				marginInlineStart: "var(--space-2)"
			}
		}, /* @__PURE__ */ N.createElement("button", {
			type: "button",
			"data-icon-btn": "",
			style: $,
			"aria-label": `Rename ${t.title}`,
			title: "Rename (or right-click the row)",
			disabled: !!w,
			onClick: () => C(t.root)
		}, /* @__PURE__ */ N.createElement(gt, { size: 18 })))), /* @__PURE__ */ N.createElement("span", {
			className: "text-caption text-subtle",
			"data-meta-below": n ? "" : void 0,
			style: vn
		}, d)), /* @__PURE__ */ N.createElement("span", { style: {
			position: "relative",
			display: "flex",
			flex: "none"
		} }, /* @__PURE__ */ N.createElement("span", { "data-reveal": "" }, /* @__PURE__ */ N.createElement("button", {
			type: "button",
			"data-icon-btn": "",
			style: $,
			"aria-label": E === t.root ? `Link to ${t.title} copied` : `Copy link to ${t.title}`,
			title: E === t.root ? "Link copied" : "Copy link to thread",
			onClick: () => void xe(t)
		}, E === t.root ? /* @__PURE__ */ N.createElement(Et, { size: 18 }) : /* @__PURE__ */ N.createElement(Dt, { size: 18 }))), i > 0 && /* @__PURE__ */ N.createElement("span", { "data-reveal": "" }, /* @__PURE__ */ N.createElement("button", {
			type: "button",
			"data-icon-btn": "",
			style: $,
			"aria-label": `Mark ${t.title} read`,
			title: "Mark read",
			onClick: () => void be(t)
		}, /* @__PURE__ */ N.createElement(xt, { size: 18 }))), q && /* @__PURE__ */ N.createElement("span", { "data-reveal": a ? void 0 : "" }, /* @__PURE__ */ N.createElement("button", {
			type: "button",
			"data-icon-btn": "",
			style: c ? $ : {
				...$,
				cursor: "default",
				opacity: .5
			},
			"aria-label": `${a ? "Reopen" : "Mark done"} ${t.title}`,
			"aria-pressed": a,
			title: c ? a ? "Reopen" : "Mark done" : "Loading the thread's replies…",
			disabled: !c,
			onClick: () => m.mark(X("done", t, !a, F(t.channel, t.root)))
		}, a ? /* @__PURE__ */ N.createElement(bt, { size: 18 }) : /* @__PURE__ */ N.createElement(yt, { size: 18 })))), n && /* @__PURE__ */ N.createElement("span", {
			className: "text-caption text-subtle",
			"data-meta-inline": "",
			style: {
				...vn,
				position: "relative",
				pointerEvents: "none",
				maxWidth: "45%"
			}
		}, d), l && /* @__PURE__ */ N.createElement("span", {
			className: "text-caption",
			role: "img",
			"aria-label": u,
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
		}, /* @__PURE__ */ N.createElement(jt, null), l.startedAt !== void 0 && et(l.startedAt, K))));
	}, [De, Oe] = N.useState(!l);
	N.useEffect(() => {
		if (!De) return;
		let e = setTimeout(() => Oe(!1), mn);
		return () => clearTimeout(e);
	}, [De]);
	let ke = (!I || !m.settled || De && !p) && !le, J = we(ge, _ ?? {
		pins: {},
		done: {}
	}, R, z), Y = Te(J.pinned, (e) => e.root === S || R(e) > 0 || P.working.has(h(e.channel, e.root))), Ae = k ? J.pinned : Y.shown, je = Y.hidden > 0 || k && J.pinned.length > 11, Me = q ? _n : "var(--space-2)", Ne = (e, t, n = !1) => /* @__PURE__ */ N.createElement("ul", {
		"aria-label": e,
		style: {
			margin: 0,
			padding: 0
		}
	}, t.map((e) => Ee(e, n)));
	return /* @__PURE__ */ N.createElement(N.Fragment, null, /* @__PURE__ */ N.createElement(bn, {
		onRefresh: ue,
		filter: j && (I?.length || b.length) ? /* @__PURE__ */ N.createElement(N.Fragment, null, /* @__PURE__ */ N.createElement(nn, {
			value: b,
			choices: _e,
			onChange: ce
		}), (G.size > 0 || A) && /* @__PURE__ */ N.createElement(Sn, {
			on: A,
			count: G.size,
			onChange: oe
		})) : void 0
	}), j ? /* @__PURE__ */ N.createElement(N.Fragment, null, le && /* @__PURE__ */ N.createElement("p", {
		role: "alert",
		className: "text-body-sm",
		style: {
			margin: 0,
			padding: Q
		}
	}, le), m.readOnly && /* @__PURE__ */ N.createElement("p", {
		className: "text-body-sm text-subtle",
		style: {
			margin: 0,
			padding: Q
		}
	}, m.readOnly, " Pins and done are hidden until then."), /* @__PURE__ */ N.createElement("div", {
		"data-threads-list": "",
		style: {
			flex: 1,
			minHeight: 0,
			overflow: "auto",
			padding: Q
		},
		"aria-busy": ke || void 0
	}, ke ? /* @__PURE__ */ N.createElement("p", {
		className: "text-body text-subtle",
		role: "status",
		style: { margin: 0 }
	}, "Loading threads…") : I ? ge.length === 0 ? /* @__PURE__ */ N.createElement("div", { style: {
		textAlign: "center",
		padding: "var(--space-panel-inset, 1rem)"
	} }, /* @__PURE__ */ N.createElement("p", {
		className: "text-body",
		style: { margin: 0 }
	}, A && U.length ? "Nothing awaiting review" : I.length ? "No named threads here" : "No named threads"), /* @__PURE__ */ N.createElement("p", { className: "text-body-sm text-subtle" }, A && U.length ? "Every thread an agent answered has a reply since, or is done." : I.length ? "Choose All channels to see every named thread." : `Threads appear here once someone names them: ${a}, or ask an agent.`)) : /* @__PURE__ */ N.createElement(N.Fragment, null, J.pinned.length > 0 && Ne("Pinned threads", Ae, !0), je && /* @__PURE__ */ N.createElement("button", {
		type: "button",
		className: "text-body-sm",
		"aria-expanded": k,
		onClick: se,
		style: {
			...$,
			width: "auto",
			gap: "var(--space-1)",
			padding: "0 var(--space-2)",
			marginInlineStart: q ? gn : 0
		}
	}, k ? /* @__PURE__ */ N.createElement(wt, null) : /* @__PURE__ */ N.createElement(Ct, null), k ? "Fewer pinned" : `${Y.hidden} more pinned`), J.pinned.length > 0 && J.active.length > 0 && /* @__PURE__ */ N.createElement("hr", { style: {
		border: "none",
		borderTop: "1px solid var(--border-color-standard, rgba(127,127,127,.25))",
		margin: "var(--space-2) var(--space-2)",
		marginInlineStart: Me
	} }), Ne("Named threads", J.active), J.done.length > 0 && /* @__PURE__ */ N.createElement("section", { "aria-label": "Done threads" }, /* @__PURE__ */ N.createElement("button", {
		type: "button",
		"aria-expanded": ee,
		onClick: () => te((e) => !e),
		style: {
			...$,
			width: "auto",
			gap: "var(--space-1)",
			padding: "0 var(--space-2)"
		}
	}, ee ? /* @__PURE__ */ N.createElement(wt, null) : /* @__PURE__ */ N.createElement(Ct, null), "Done (", J.done.length, ")"), ee && Ne("Done threads", J.done))) : null, c.partial && /* @__PURE__ */ N.createElement("p", {
		className: "text-caption text-subtle",
		style: { margin: 0 }
	}, "Showing the most recently titled threads."))) : /* @__PURE__ */ N.createElement("p", {
		className: "text-body text-subtle",
		style: {
			margin: 0,
			padding: Q
		}
	}, "This community connection can't read thread titles."));
}
function wn({ relay: e }) {
	let t = nt(e);
	return t.status === "ready" ? /* @__PURE__ */ N.createElement(Tn, { session: t.session }) : null;
}
function Tn({ session: e }) {
	let { titles: t } = rt(e), { unread: n, working: r } = pt(e, N.useMemo(() => [...new Set([...t?.values() ?? []].map((e) => e.channel))], [t]));
	if (!t) return null;
	let i = [...r.keys()].filter((e) => t.has(e)).length, a = [...n.keys()].filter((e) => t.has(e)).length;
	return i ? /* @__PURE__ */ N.createElement("span", {
		className: "text-caption",
		role: "img",
		"aria-label": a ? `Agents working in ${i} named ${i === 1 ? "thread" : "threads"}, ${a} unread` : `Agents working in ${i} named ${i === 1 ? "thread" : "threads"}`,
		style: {
			display: "inline-flex",
			alignItems: "center",
			gap: "var(--space-1)",
			color: "var(--text-subtle)"
		}
	}, /* @__PURE__ */ N.createElement(jt, null), i, a ? /* @__PURE__ */ N.createElement("span", {
		"aria-hidden": "true",
		style: En
	}) : null) : a ? /* @__PURE__ */ N.createElement("span", {
		role: "img",
		"aria-label": `${a} unread named ${a === 1 ? "thread" : "threads"}`,
		style: En
	}) : null;
}
var En = {
	display: "block",
	flex: "none",
	width: "0.375rem",
	height: "0.375rem",
	borderRadius: "50%",
	background: "var(--affordance-prominent-mark)"
}, Dn = "jhedlund.threads", On = [
	"react",
	"pages",
	"relay",
	"navigation",
	"shortcuts",
	"conversation",
	"agents"
];
function kn(e) {
	ue(e.react);
	let { relay: t, navigation: n } = e;
	e.effect(() => B), e.effect(() => Pe), e.effect(() => Ke);
	let r = e.agents.snapshot?.bind(e.agents);
	r && (Ue(() => r().agents.map((e) => e.pubkey)), e.effect(() => () => Ue(() => []))), e.effect(() => {
		let e = document.createElement("style");
		return e.dataset.plugin = Dn, e.textContent = Mt, document.head.append(e), () => e.remove();
	});
	let i = e.conversation.registerThreadLabel?.({
		id: "thread-title",
		title: "Thread name",
		label: (e, t, n) => V(e).get(t, n)?.title,
		subscribe: (e, t) => V(e).subscribe(t),
		rename: {
			label: "Rename thread",
			note: "Everyone in this channel sees this name.",
			save: (e, t, n, r) => Vt(e, t, n, r)
		}
	}), a = !!i && i.renames === !0;
	e.pages.register({
		id: "threads",
		title: "Threads",
		primary: !0,
		icon: Wt,
		badge: () => /* @__PURE__ */ N.createElement(wn, { relay: t }),
		component: () => /* @__PURE__ */ N.createElement(yn, {
			relay: t,
			navigation: n,
			renameHint: a ? "right-click a thread's tab and choose Rename thread" : "use Name thread… in a message's menu"
		})
	}), e.reflect.get("sidebarSections")?.registerCard?.({
		id: "threads",
		title: "Threads",
		header: !1,
		component: Kt({ relay: t })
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
				pluginId: Dn,
				pageId: "threads"
			});
		}
	}), e.conversation.registerAccessory({
		id: "thread-title",
		title: "Thread name",
		placement: "message",
		component: Rt
	}), e.conversation.registerAccessory({
		id: "thread-marks",
		title: "Thread pin and done",
		placement: "composer",
		component: Nt
	}), a || e.conversation.registerMessageAction({
		id: "name-thread",
		title: "Name thread…",
		icon: ht,
		matches: (e) => !!e.channelId,
		component: Ht
	}), e.agents.addTool({
		name: ie,
		description: ae,
		inputSchema: oe,
		call: le
	}), e.agents.addInstructions({
		id: "name-threads",
		text: se
	});
	let { agents: o } = e;
	if (o.wake && o.snapshot) {
		let n = o.snapshot.bind(o), r = Zt({
			since: Math.floor(Date.now() / 1e3) - 600,
			readRoot: $t(t),
			readTitle: Qt(t),
			agentKey: (e) => n().agents.find((t) => t.pubkey === e)?.key,
			wake: (e, n, r) => en(o, V(t.snapshot().session), e, {
				channel: n,
				root: r,
				text: Jt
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
export { kn as apply, On as inject };
