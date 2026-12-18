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
async function ee(e, t, r, i, a, o) {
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
async function T(e, t, n, r) {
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
var E = class extends Error {
	constructor() {
		super("Someone else changed this thread's title. Refresh to see the current one.");
	}
}, D = (e) => /^conflict:|artifact head changed|artifact identity is taken/.test(e), te = (e) => e?.reason?.toString() ?? (e instanceof Error ? e.message : String(e));
async function ne(t, n, r, i) {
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
var re = "Another record holds this thread's title slot, so its title can't be changed here.";
async function k(e, t, n) {
	let r = await e.sign(t, n);
	try {
		await e.publish(r, n);
	} catch (e) {
		let t = te(e);
		if (/^duplicate:/.test(t)) return r;
		throw D(t) ? new E() : Error(t);
	}
	return r;
}
async function ie(e, t, n, r, i) {
	let a = await ne(e, n.channel, await s(n.root), i);
	if (a && !await O(a, n.channel, n.root)) throw Error(re);
	let o = a && {
		id: a.id,
		deleted: c(a, "op") === "delete",
		title: c(a, "title")
	}, l = o && !o.deleted ? o.id : void 0;
	if (l !== n.revision) throw new E();
	let u = y(o, r);
	if (u.op === "unchanged") return l;
	let d = await k(t, await b(n.channel, n.root, u, r), i);
	return r === void 0 ? void 0 : d.id;
}
// src/background.ts
var ae = "jhedlund.thread-background", oe = "c3ce95d1-c476-4fa8-8394-1e8f725efa50", se = "Working in the background", ce = 100, le = 500, ue = 3e4, de = (e, t) => o(oe, `${ae}:${e.toLowerCase()}:${t.toLowerCase()}`);
async function A(e) {
	let t = c(e, "h"), n = c(e, "root")?.toLowerCase(), r = Number(c(e, "until"));
	if (e.kind !== 45010 || c(e, "type") !== "jhedlund.thread-background" || !t || !n || !/^[0-9a-f]{64}$/.test(n) || c(e, "d") !== await de(e.pubkey, n)) return;
	let i = c(e, "op") === "delete";
	if (i || Number.isFinite(r)) return {
		agent: e.pubkey.toLowerCase(),
		channel: t,
		root: n,
		note: j(e.content),
		at: e.created_at,
		until: i ? 0 : Math.min(r, e.created_at + 86400),
		deleted: i,
		revision: e.id
	};
}
function j(e) {
	return [...e.replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, "").replace(/[\p{Cc}\u2028\u2029]/gu, " ").replace(/\s+/g, " ").trim()].slice(0, 200).join("");
}
function fe(e, t) {
	return t ? !e || e.deleted ? { op: "unchanged" } : {
		op: "delete",
		prev: e.id
	} : e ? {
		op: e.deleted ? "restore" : "update",
		prev: e.id
	} : { op: "create" };
}
async function pe(t, n, r, i, a, o, s = Date.now()) {
	let c = Math.floor(s / 1e3), l = r.toLowerCase();
	return {
		kind: e,
		created_at: c,
		content: i.op === "delete" ? "" : j(a),
		tags: [
			["ar", "1"],
			["d", await de(t, l)],
			["h", n],
			["type", ae],
			["op", i.op],
			["root", l],
			..."prev" in i ? [["prev", i.prev]] : [],
			["title", se],
			...i.op === "delete" ? [] : [["until", String(c + Math.round(o * 3600))]]
		]
	};
}
var M = 3, N = 1e4;
async function P(e, t, n, r = Math.floor(Date.now() / 1e3)) {
	let i = r - 86400, a = [];
	for (let r = 0; r < t.length; r += ce) {
		let o = t.slice(r, r + ce);
		a.push(...await F(e, o, n, i));
	}
	return a;
}
async function F(t, n, r, i) {
	let a = /* @__PURE__ */ new Map();
	restarts: for (let o = 0; o <= M; o++) {
		a = /* @__PURE__ */ new Map();
		let o;
		for (let s = 0;; s += 499) {
			let c = await t([{
				kinds: [e],
				"#h": n,
				"#type": [ae],
				artifact: "current",
				limit: le,
				...s && { offset: s }
			}], { signal: r });
			if (o !== void 0 && !c.some((e) => e.id === o)) continue restarts;
			for (let e of c) {
				let t = await A(e);
				t && n.includes(t.channel) && a.set(t.revision, t);
			}
			if (c.length < le || s + le - 1 > N || c.every((e) => e.created_at < i)) return [...a.values()];
			o = c.at(-1)?.id;
		}
	}
	return [...a.values()];
}
function me(e, t, n, r) {
	let i = /* @__PURE__ */ new Set(), a = /* @__PURE__ */ new Map(), o = (e, t) => a.set(e, Math.max(t, a.get(e) ?? -1));
	for (let t of e.local ?? []) i.add(`${t.channelId} ${t.agent}`), t.threadRootId && t.startedAt !== void 0 && o(`${h(t.channelId, t.threadRootId)} ${t.agent.toLowerCase()}`, t.startedAt);
	if (e.status === "listening") {
		let t = /* @__PURE__ */ new Set();
		for (let a of e.turns) {
			if (!a.channelId || !a.threadRootId || i.has(`${a.channelId} ${a.agent}`)) continue;
			let e = `${h(a.channelId, a.threadRootId)} ${a.agent.toLowerCase()}`;
			if (a.turnId) {
				let t = `${a.agent.toLowerCase()} ${a.turnId}`;
				if (n.seen.has(t)) continue;
				n.seen.add(t), a.state === "working" && r !== void 0 && o(e, r);
			} else a.state === "working" && (t.add(e), !n.working.has(e) && r !== void 0 && o(e, r));
		}
		n.working.clear();
		for (let e of t) n.working.add(e);
	}
	let s = !1;
	for (let [e, n] of a) n > (t.get(e) ?? -1) && (t.set(e, n), s = !0);
	return s;
}
function I(e, t, n, r) {
	return !(!e || e.deleted || e.until <= t || r !== void 0 && Math.floor(r / 1e3) > e.at || n && n.at > e.at && n.authors?.some((t) => t.toLowerCase() !== e.agent));
}
function he(e, t, n, r, i) {
	return (e ?? []).filter((e) => i(e.agent) === !0 && I(e, t, n, r(e.agent)));
}
var L = /* @__PURE__ */ new WeakMap(), R = /* @__PURE__ */ new Set();
function z() {
	for (let e of [...R]) e();
	R.clear(), L = /* @__PURE__ */ new WeakMap();
}
function ge(e) {
	let t = L.get(e);
	return t || L.set(e, t = _e(e)), t;
}
function _e(e) {
	let t = /* @__PURE__ */ new Set(), n = /* @__PURE__ */ new Map(), r = /* @__PURE__ */ new Map(), i = /* @__PURE__ */ new Map(), a = {
		seen: /* @__PURE__ */ new Set(),
		working: /* @__PURE__ */ new Set()
	}, o = 0, s = !1, c, l, u, d = () => {
		let e = Math.floor(Date.now() / 1e3), i = /* @__PURE__ */ new Map(), a = Infinity;
		for (let t of n.values()) {
			if (t.deleted || t.until <= e) continue;
			let n = h(t.channel, t.root);
			i.set(n, [...i.get(n) ?? [], t]), a = Math.min(a, t.until);
		}
		r = i, o++, clearTimeout(u), a < Infinity && (u = setTimeout(d, Math.min((a - e) * 1e3 + 500, 2 ** 31 - 1)));
		for (let e of [...t]) e();
	}, f = (e) => {
		let t = `${h(e.channel, e.root)} ${e.agent}`, r = n.get(t);
		return r && r.at > e.at ? !1 : (n.set(t, e), !0);
	}, p = (t) => {
		l?.();
		let r = new AbortController(), { signal: i } = r, a, o = new Set(t);
		for (let [e, t] of n) o.has(t.channel) || n.delete(e);
		let s = () => P((t, n) => e.read(t, n), t, i).then((e) => {
			if (!i.aborted) {
				for (let t of e) f(t);
				d();
			}
		}, (e) => {
			i.aborted || (console.warn("Threads: background marks read failed", e), a = setTimeout(s, ue));
		}), c = t.length ? e.artifacts.follow(t, (e) => {
			Promise.all(e.map(A)).then((e) => {
				if (i.aborted) return;
				let t = !1;
				for (let n of e) n && o.has(n.channel) && (t = f(n) || t);
				t && d();
			});
		}) : () => {};
		t.length ? s() : d(), l = () => {
			r.abort(), clearTimeout(a), c();
		};
	}, m = () => {
		let t = e.channels.list();
		if (t.status !== "ready" && !t.channels.length) return;
		let n = [...new Set(t.channels.map((e) => e.id))].sort(), r = n.join(",");
		r !== c && (c = r, p(n));
	}, g, _ = () => {
		let n = e.agentActivity.snapshot(), r = Date.now();
		n.status === "listening" ? g ??= r : g = void 0;
		let s = g !== void 0 && r - g >= 1e4 ? r : void 0;
		if (me(n, i, a, s)) {
			o++;
			for (let e of [...t]) e();
		}
	}, v = () => {
		s = !0, e.channels.ensureList();
		let n = e.channels.subscribeList(m), r = e.agentActivity.subscribe(_);
		_(), m(), R.add(() => {
			t.clear(), clearTimeout(u), n(), r(), l?.();
		});
	};
	return {
		marks: () => r,
		startedAt: (e, t) => i.get(`${e} ${t.toLowerCase()}`),
		version: () => o,
		subscribe(e) {
			return t.add(e), s || v(), () => {
				t.delete(e);
			};
		}
	};
}
// src/agent.ts
var ve = "threads_title", ye = "A thread's shared title, shown to everyone in the channel. thread: any message id in the thread (default: the thread you are working in). Without title, reads it; with title, sets it. if_unset: true names the thread only if nobody has.", be = {
	type: "object",
	properties: {
		title: { type: "string" },
		thread: { type: "string" },
		if_unset: { type: "boolean" }
	}
}, B = "Named threads (Threads plugin): give threads a short title so people can find them.\n- When a new top-level message names you, call `threads_title` with `if_unset: true` and a 3–7 word title saying what the thread is about, before your first reply.\n- When you start a new thread yourself (for example, splitting off work), call `threads_title` with `thread` set to the new root message's id, `if_unset: true`, and a 3–7 word title.\nDon't rename a thread someone already named unless asked.\n- If the Threads plugin wakes you because a thread has no title, name it as above and end the turn without posting.\nBackground work: if you end a turn while work you started for a thread keeps running without you (a build, CI, a subagent, a timer or watch you will wake on), call `threads_background` with a short `note` before your last message, so the Threads page doesn't ask for a review of an unfinished answer. When you come back to report the result, call it with `done: true`.", xe = /^[0-9a-f]{64}$/i;
function V(e) {
	let t, n;
	for (let [r, i, , a] of e.tags) r === "e" && i && xe.test(i) && (a === "root" && (t = i.toLowerCase()), a === "reply" && (n = i.toLowerCase()));
	return (n ? t ?? n : e.id).toLowerCase();
}
async function Se(e, t, n, r) {
	let i = typeof n.thread == "string" ? n.thread.trim() : "";
	if (i && !xe.test(i)) throw Error("thread must be a 64-character hex message id.");
	let a, o;
	if (i) {
		let [t] = await e.query([{
			ids: [i.toLowerCase()],
			limit: 1
		}]);
		if (!t) throw Error(`Message ${i} wasn't found.`);
		a = c(t, "h"), o = V(t);
	} else {
		if (!t.root || !t.channel) throw Error(`You aren't working in a thread here; pass thread with a message id from the thread to ${r}.`);
		a = t.channel, o = t.root.toLowerCase();
	}
	if (!a) throw Error("That message isn't in a channel.");
	return {
		channel: a,
		root: o
	};
}
var H = (e) => e?.reason?.toString() ?? (e instanceof Error ? e.message : String(e));
async function Ce(t, n, r) {
	let { channel: i, root: a } = await Se(t, n, r, "name"), o = await s(a), l = async () => {
		let [n] = await t.query([{
			kinds: [e],
			"#h": [i],
			"#d": [o],
			limit: 1,
			consistency: "strong"
		}]);
		if (n && c(n, "d") === o) {
			if (!await O(n, i, a)) throw Error(re);
			return {
				id: n.id,
				deleted: c(n, "op") === "delete",
				title: c(n, "title")
			};
		}
	};
	if (r.title === void 0) {
		let e = await l();
		return e && !e.deleted && e.title ? e.title : "No title.";
	}
	if (typeof r.title != "string") throw Error("title must be a string.");
	let u = f(r.title);
	if (!u) throw Error("title is empty.");
	let d = async (e) => (t.signal?.throwIfAborted(), await t.publish(await b(i, a, e, u)), `Titled the thread ${a}: ${u}`);
	if (r.if_unset === !0) {
		try {
			return await d({ op: "create" });
		} catch (e) {
			if (!D(H(e))) throw e;
		}
		let e = await l();
		if (e && !e.deleted) return `Already titled: ${e.title ?? ""}`;
		if (!e) throw Error("The thread's title changed meanwhile; try again.");
		try {
			return await d({
				op: "restore",
				prev: e.id
			});
		} catch (e) {
			if (!D(H(e))) throw e;
			return `Already titled: ${(await l())?.title ?? ""}`;
		}
	}
	let p = y(await l(), u);
	if (p.op === "unchanged") return `Unchanged: ${u}`;
	try {
		return await d(p);
	} catch (e) {
		throw D(H(e)) ? Error("Someone changed the title at the same moment; read it and try again.") : e;
	}
}
var we = "threads_background", Te = "Marks that work you started for a thread keeps running after your turn ends (a build, CI, a subagent, a timer you'll wake on), so the Threads page shows it as working in the background instead of awaiting review. note: what you're waiting on, one short line. hours: how long the mark may last (default 4, max 24). done: true clears it. thread: any message id in the thread (default: the thread you are working in). The mark also lapses when you start another turn in the thread or someone else replies.", Ee = {
	type: "object",
	properties: {
		note: { type: "string" },
		hours: { type: "number" },
		done: { type: "boolean" },
		thread: { type: "string" }
	}
};
async function De(t, n, r) {
	let i = r.done === !0, a = typeof r.note == "string" ? j(r.note) : "";
	if (r.note !== void 0 && typeof r.note != "string") throw Error("note must be a string.");
	let o = 4;
	if (r.hours !== void 0) {
		if (typeof r.hours != "number" || !Number.isFinite(r.hours) || r.hours <= 0) throw Error("hours must be a positive number.");
		o = Math.min(r.hours, 24);
	}
	let { channel: s, root: l } = await Se(t, n, r, "mark"), u = await de(t.pubkey, l), d = async () => {
		let [n] = await t.query([{
			kinds: [e],
			"#h": [s],
			"#d": [u],
			limit: 1,
			consistency: "strong"
		}]);
		if (n && c(n, "d") === u) {
			if (n.pubkey.toLowerCase() !== t.pubkey.toLowerCase() || c(n, "type") !== "jhedlund.thread-background") throw Error("Another record holds this thread's background slot.");
			return {
				id: n.id,
				deleted: c(n, "op") === "delete"
			};
		}
	};
	for (let e = 0;; e++) {
		let n = fe(await d(), i);
		if (n.op === "unchanged") return "No background mark to clear.";
		t.signal?.throwIfAborted();
		try {
			return await t.publish(await pe(t.pubkey, s, l, n, a, o)), i ? `Cleared the background mark on thread ${l}.` : `Marked thread ${l} as working in the background for up to ${o} h${a ? `: ${a}` : ""}.`;
		} catch (t) {
			if (e > 0 || !D(H(t))) throw t;
		}
	}
}
// src/react.ts
var U;
function Oe(e) {
	U = e;
}
// src/stores.ts
var W = 300, ke = 5e3, Ae = 3e5, G = (e, t = Math.random) => Math.min(ke * 2 ** (e - 1), Ae) * (.5 + t()), K = /* @__PURE__ */ new WeakMap(), q = /* @__PURE__ */ new WeakMap(), J = /* @__PURE__ */ new Set();
function je() {
	for (let e of [...J]) e();
	J.clear(), K = /* @__PURE__ */ new WeakMap(), q = /* @__PURE__ */ new WeakMap();
}
function Y(e) {
	let t = K.get(e);
	return t || K.set(e, t = Me(e)), t;
}
function Me(e) {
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
					}, G(p)), r({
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
					l.size && !m && (clearTimeout(d), d = setTimeout(y, W));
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
	return J.add(() => {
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
function Ne(e) {
	let t;
	for (let n of e) n && (!t || n.at > t.at ? t = n : n.at === t.at && (t = {
		at: n.at,
		ids: [.../* @__PURE__ */ new Set([...t.ids, ...n.ids])].sort()
	}));
	return t;
}
function X(e) {
	let t = q.get(e);
	return t || q.set(e, t = Pe(e)), t;
}
function Pe(e) {
	let t = Y(e), n = /* @__PURE__ */ new Set(), r = /* @__PURE__ */ new Map(), i = /* @__PURE__ */ new Map(), a = /* @__PURE__ */ new Map(), o = /* @__PURE__ */ new Map(), s = /* @__PURE__ */ new Map(), c = /* @__PURE__ */ new Set(), l = /* @__PURE__ */ new Set(), u = 0, d, f = /* @__PURE__ */ new Map(), p = new AbortController(), m = !1, g = 0, _ = !1, y = () => {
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
		g++, ee(S, f.map(([, e]) => e), x, m, v, h).then(async (e) => {
			let t = f.filter(([t]) => !v.has(t) && !e.has(t) && !r.has(t)).map(([, e]) => e);
			return t.length && (C = await T(S, t, x, w)), e;
		}).then((e) => {
			if (x.aborted) return;
			for (let [e] of f) v.has(e) || l.add(e);
			for (let e of [...v, ...w]) c.delete(e);
			!v.size && !w.size ? u = 0 : d === void 0 && (u++, d = setTimeout(() => {
				d = void 0, x.aborted || b();
			}, G(u)));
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
		J.add(() => {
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
var Fe = "jhedlund.threads", Ie = "Threads marks", Le = "jhedlund.thread-marks", Re = "Thread marks", ze = /^[0-9a-f]{64}$/, Be = 50, Ve = {
	pins: {},
	done: {}
}, He = (e) => typeof e == "number" && Number.isFinite(e) && e >= 0;
function Ue(e) {
	let t = {};
	if (!e || typeof e != "object" || Array.isArray(e)) return t;
	for (let [n, r] of Object.entries(e)) {
		let e = r;
		if (!ze.test(n) || !e || typeof e.channel != "string" || !e.channel || !He(e.at)) continue;
		let i = e.activityIds, a = He(e.activityAt) && (i === void 0 || Array.isArray(i) && i.length <= Be && i.every((e) => typeof e == "string"));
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
function We(e) {
	if (e === void 0) return {
		status: "ok",
		marks: Ve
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
			pins: Ue(r),
			done: Ue(i)
		}
	};
}
var Ge = (e) => JSON.stringify({
	version: 1,
	pins: e.pins,
	done: e.done
});
function Ke(e, t) {
	let n = t.root.toLowerCase(), r = { ...e[t.kind] };
	t.on ? r[n] = {
		channel: t.channel,
		at: t.at,
		...t.kind === "done" && t.activityAt !== void 0 && {
			activityAt: t.activityAt,
			activityIds: [...t.activityIds ?? []].sort().slice(0, Be)
		}
	} : delete r[n];
	let i = Object.entries(r), a = i.length <= 500 ? r : Object.fromEntries(i.sort(([, e], [, t]) => t.at - e.at).slice(0, 500));
	return {
		...e,
		[t.kind]: a
	};
}
function qe(e, t, n = []) {
	if (!e) return !1;
	if (e.activityAt === void 0) return t * 1e3 <= e.at;
	let r = e.activityIds ?? [];
	return t < e.activityAt || t === e.activityAt && n.every((e) => r.includes(e));
}
function Je(e, t, n, r = () => []) {
	let i = [], a = [], o = [];
	for (let s of e) t.pins[s.root] ? i.push(s) : !n(s) && qe(t.done[s.root], s.activeAt, r(s)) ? o.push(s) : a.push(s);
	return {
		pinned: i,
		active: a,
		done: o
	};
}
function Ye(e, t, n = 10) {
	let r = e.filter((e, r) => r < n || t(e)), i = e.length - r.length;
	return i < 2 ? {
		shown: [...e],
		hidden: 0
	} : {
		shown: r,
		hidden: i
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
			label: Fe
		}, {
			consistency: "strong",
			signal: e
		}), n)?.id;
	}, s = async (e, t) => {
		if (!r) throw Error("This community can't read thread marks.");
		return ne(r, e, await o(e, Le), t);
	}, l;
	async function u(e) {
		if (l ??= await a(e), !l) return { parsed: {
			status: "ok",
			marks: Ve
		} };
		let t = await s(l, e), n = t && c(t, "op") !== "delete" ? t : void 0;
		return {
			channel: l,
			head: n,
			parsed: We(n?.content)
		};
	}
	async function d(n, r) {
		if (!i) throw Error("This community can't save thread marks.");
		if (l ??= await a(r), !l && (await t.channelCreation.create({
			name: Ie,
			visibility: "private",
			labels: [Fe],
			system: !0
		}), l = await a(r), !l)) throw Error("The new thread-marks store isn't readable yet. Try again.");
		let u = await o(l, Le);
		for (let t = 1;; t++) {
			let a = await s(l, r), o = We((a && c(a, "op") !== "delete" ? a : void 0)?.content);
			if (o.status !== "ok") throw Error(o.reason);
			let d = Ke(o.marks, n), f = await i.sign({
				kind: e,
				created_at: Math.floor(Date.now() / 1e3),
				content: Ge(d),
				tags: [
					["ar", "1"],
					["d", u],
					["h", l],
					["type", Le],
					["title", Re],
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
				if (!D(n) || t >= 3) throw Error(D(n) ? "Thread marks kept changing on another device. Try again." : n);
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
var Qe = 6e4, $e = 300, et = 2e4, tt = {
	after: (e, t) => setTimeout(t, e),
	every: (e, t) => setInterval(t, e),
	cancel: (e) => {
		clearTimeout(e), clearInterval(e);
	},
	now: () => Date.now()
}, nt = (e) => e instanceof Error ? e.message : String(e);
function rt(e, t, n = tt) {
	let r = Ze(e, t), i = /* @__PURE__ */ new Set(), a, o = [], s, c = !1, l = { settled: c }, u = Promise.resolve(), d = !1, f = new AbortController(), p = -Infinity, m, h = 0, g = !1, _ = !1, v = 0, y, b = () => i.size > 0, x = () => !a || g || n.now() - p > 15e3, S = () => {
		let e;
		if (a?.parsed.status === "ok") {
			e = a.parsed.marks;
			for (let t of o) e = Ke(e, t);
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
		a = e, p = n.now(), S(), t && m && E();
	}, w = () => AbortSignal.any([f.signal, AbortSignal.timeout(et)]), ee = (e) => {
		u = u.then(() => d ? void 0 : e());
	}, T = (e) => ee(() => {
		let t = h;
		return r.load(w()).then((e) => {
			d || (v = 0, h === t && (g = !1), _ && (_ = !1, s = void 0), C(e));
		}).catch((t) => {
			d || (v++, (e || _ || !a) && (s = nt(t), _ = !0, S()), b() && y === void 0 && (y = n.after(G(v), () => {
				y = void 0, b() && T(!1);
			})));
		}).finally(() => {
			!d && !c && (c = !0, S());
		});
	}), E = () => {
		m?.();
		let e = a?.channel;
		if (e) {
			let t, i = r.follow(e, () => {
				h++, g = !0, t !== void 0 && n.cancel(t), t = n.after($e, () => T(!1));
			});
			m = () => {
				t !== void 0 && n.cancel(t), i();
			};
		} else {
			let e = n.every(Qe, () => {
				a && !a.channel && a.parsed.status === "ok" && T(!1);
			});
			m = () => n.cancel(e);
		}
	};
	return {
		snapshot: () => l,
		subscribe(e) {
			return d ? () => {} : (i.add(e), i.size === 1 && (x() && T(!0), E()), () => {
				i.delete(e) && !i.size && (m?.(), m = void 0, y !== void 0 && n.cancel(y), y = void 0, a && !g && !_ && (p = n.now()));
			});
		},
		reload() {
			s = void 0, _ = !1, S(), T(!0);
		},
		mark(e) {
			if (d) return Promise.resolve(void 0);
			s = void 0, _ = !1, o = [...o, e], S();
			let t;
			return ee(async () => {
				try {
					C(await r.write(e, w()));
				} catch (e) {
					if (d) return;
					s = t = nt(e), await r.load(w()).then(C).catch(() => {});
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
			}, c = !0, S(), m && E());
		},
		dispose() {
			d = !0, f.abort(), f = new AbortController(), m?.(), m = void 0, i.clear(), y !== void 0 && n.cancel(y), y = void 0;
		}
	};
}
var it = /* @__PURE__ */ new WeakMap(), at = /* @__PURE__ */ new Set();
function ot(e, t) {
	let n = it.get(e);
	n || it.set(e, n = /* @__PURE__ */ new Map());
	let r = n.get(t);
	return r || (n.set(t, r = rt(e, t)), at.add(r)), r;
}
function st() {
	for (let e of at) e.dispose();
	at.clear(), it = /* @__PURE__ */ new WeakMap();
}
function ct(e, t, n, r, i = Date.now()) {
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
function lt(e, t, n, r) {
	let i = Math.max(t.titledAt, n?.at ?? 0);
	return {
		pinned: !!e.pins[t.root],
		done: !r && qe(e.done[t.root], i, n?.at === i ? n.ids : []),
		activeAt: i
	};
}
// src/people.ts
var ut = /^[0-9a-f]{64}$/, dt = /^[0-9a-f]{128}$/, ft = 100, pt = 50;
function mt(e) {
	if (e.tags.some((e) => e.length === 4 && e[0] === "auth" && ut.test(e[1] ?? "") && dt.test(e[3] ?? ""))) return !0;
	try {
		let t = JSON.parse(e.content);
		return t?.is_agent === !0 || t?.isAgent === !0;
	} catch {
		return !1;
	}
}
function ht(e, t) {
	let n = /* @__PURE__ */ new Map();
	for (let e of t) e.kind === 0 && (n.get(e.pubkey)?.created_at ?? -1) < e.created_at && n.set(e.pubkey, e);
	return new Map(e.map((e) => {
		let t = n.get(e);
		return [e, !!t && mt(t)];
	}));
}
var gt = () => [];
function _t(e) {
	gt = e;
}
var vt = /* @__PURE__ */ new WeakMap(), yt = /* @__PURE__ */ new Set();
function bt() {
	for (let e of [...yt]) e();
	yt.clear(), vt = /* @__PURE__ */ new WeakMap();
}
function xt(e) {
	let t = vt.get(e);
	if (!t) {
		let n = St(e);
		yt.add(n.dispose), vt.set(e, t = n);
	}
	return t;
}
function St(e, t = Math.random) {
	let n = /* @__PURE__ */ new Map(), r = /* @__PURE__ */ new Map(), i = /* @__PURE__ */ new Set(), a = /* @__PURE__ */ new Set(), o = new AbortController(), s = 0, c, l, u = 0, d = () => {
		l === void 0 && (u++, l = setTimeout(() => {
			if (l = void 0, a.size) {
				for (let [e, t] of r) t === "failed" && (r.delete(e), i.add(e));
				i.size && c === void 0 && p();
			}
		}, G(u, t)));
	}, f = () => {
		s++;
		for (let e of [...a]) e();
	}, p = () => {
		c = void 0;
		let t = [...i];
		i.clear();
		for (let i = 0; i < t.length; i += ft) {
			let a = t.slice(i, i + ft);
			for (let e of a) r.set(e, "reading");
			e.read([{
				kinds: [0],
				authors: a,
				limit: a.length * 2
			}], { signal: o.signal }).then((e) => {
				if (!o.signal.aborted) {
					u = 0;
					for (let [t, i] of ht(a, e)) n.set(t, i), r.delete(t);
					f();
				}
			}, (e) => {
				if (!o.signal.aborted) {
					for (let e of a) r.set(e, "failed");
					console.warn("Profile read failed", e), d();
				}
			});
		}
	}, m = () => new Set(gt());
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
			i.size && c === void 0 && (c = setTimeout(p, pt));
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
function Ct(e, t, n) {
	return e?.length ? e.every((e) => e !== t && n(e) === !0) : !1;
}
// src/signals.ts
function wt(e) {
	let t = /* @__PURE__ */ new Map();
	for (let n of e) for (let e of n.items ?? []) e.unreadCount > 0 && t.set(h(e.channelId, e.rootId), e.unreadCount);
	return t;
}
function Tt(e) {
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
var Et = (e) => e.syntheticMessage && !e.thread ? void 0 : e.threadRootId;
function Dt(e) {
	let t = /* @__PURE__ */ new Map(), n = (e, n, r, i) => {
		if (!n) return;
		let a = h(e, n), o = t.get(a) ?? { agents: /* @__PURE__ */ new Set() };
		o.agents.add(r), i !== void 0 && (o.startedAt = Math.min(i, o.startedAt ?? i)), t.set(a, o);
	}, r = /* @__PURE__ */ new Set();
	for (let t of e.local ?? []) r.add(`${t.channelId} ${t.agent}`), (t.state === "waiting" || t.state === "working") && n(t.channelId, Et(t), t.agent, t.startedAt);
	if (e.status === "listening") {
		for (let t of e.turns) t.state === "working" && t.channelId && !r.has(`${t.channelId} ${t.agent}`) && n(t.channelId, t.threadRootId, t.agent);
		for (let t of e.typing) r.has(`${t.channelId} ${t.agent}`) || n(t.channelId, t.threadRootId, t.agent, t.startedAt);
	}
	return new Map([...t].map(([e, { agents: t, startedAt: n }]) => [e, {
		agents: [...t].sort(),
		...n !== void 0 && { startedAt: n }
	}]));
}
function Ot(e, t) {
	let n = Math.max(0, Math.floor((t - e) / 1e3));
	if (n < 60) return `${n}s`;
	let r = Math.floor(n / 60);
	return r < 60 ? `${r}m ${n % 60}s` : `${Math.floor(r / 60)}h ${r % 60}m ${n % 60}s`;
}
function kt(e, t, n) {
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
function At(e) {
	return U.useSyncExternalStore(e.subscribe, e.snapshot, e.snapshot);
}
function jt(e) {
	let t = Y(e);
	return U.useSyncExternalStore(t.subscribe, t.snapshot, t.snapshot);
}
function Mt(e, t, n) {
	let r = Y(e), i = () => n ? r.get(t, n) : void 0;
	return U.useSyncExternalStore(r.subscribe, i, i);
}
function Nt(e) {
	let t = X(e);
	return U.useSyncExternalStore(t.subscribe, t.snapshot, t.snapshot);
}
function Pt(e, t, n) {
	let r = X(e), i = () => r.known(t, n);
	return U.useSyncExternalStore(r.subscribe, i, i);
}
function Ft(e) {
	let t = ge(e);
	return U.useSyncExternalStore(t.subscribe, t.version, t.version), t;
}
function It(e) {
	let t = xt(e);
	return U.useSyncExternalStore(t.subscribe, t.version, t.version), t;
}
function Lt(e) {
	let t = X(e);
	return U.useSyncExternalStore(t.subscribe, t.settled, t.settled);
}
function Rt(e, t, n) {
	let r = ot(e, t);
	return U.useMemo(() => r.seed(n), [r, n]), {
		...U.useSyncExternalStore(r.subscribe, r.snapshot, r.snapshot),
		mark: r.mark,
		reload: r.reload
	};
}
function zt(e, t, n) {
	let r = Nt(e), i = Ht(e, U.useMemo(() => [t], [t])), a = h(t, n), o = i.latest.get(a);
	return {
		frontier: Ne([r.get(a), o && o.id !== n ? {
			at: o.at,
			ids: [o.id]
		} : void 0]),
		unread: i.unread.get(a) ?? 0
	};
}
function Bt(e) {
	let t = U.useCallback((t) => (e.channels.ensureList(), e.channels.subscribeList(t)), [e]), n = U.useSyncExternalStore(t, e.channels.list, e.channels.list);
	return U.useMemo(() => new Map(n.channels.map((e) => [e.id, e.name || "Conversation"])), [n.channels]);
}
var Vt = (e, t) => JSON.stringify([
	[...e.unread],
	[...e.latest],
	[...e.working]
]) === JSON.stringify([
	[...t.unread],
	[...t.latest],
	[...t.working]
]);
function Ht(e, t) {
	let n = [...new Set(t)].sort().join(","), r = U.useMemo(() => {
		let t = n ? n.split(",") : [], r;
		return {
			read: () => {
				let n = t.map((t) => e.unread.activity(t)), i = {
					unread: wt(n),
					latest: Tt(n),
					working: Dt(e.agentActivity.snapshot())
				};
				return r && Vt(r, i) || (r = i), r;
			},
			subscribe(n) {
				let r = [...t.map((t) => e.unread.subscribeActivity(t, n)), e.agentActivity.subscribe(n)];
				return () => {
					for (let e of r) e();
				};
			}
		};
	}, [e, n]);
	return U.useSyncExternalStore(r.subscribe, r.read, r.read);
}
var Z = (e, t = !1) => function(n) {
	let r = n.size ?? 16;
	return /* @__PURE__ */ U.createElement("svg", {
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
	}, e.map((e) => /* @__PURE__ */ U.createElement("path", {
		key: e,
		d: e
	})));
}, Ut = Z([
	"M4 5h16v10H9l-5 4z",
	"M8 9h8",
	"M8 12h5"
]), Wt = Z(["M3 12V4h8l9 9-8 8z", "M7.5 7.5h.01"]), Gt = Z(["M4 20h4L19 9l-4-4L4 16z", "M13.5 6.5l4 4"]), Kt = Z(["M9 4h6l-1 6 4 4H6l4-4z", "M12 14v6"]), qt = Z(["M9 4h6l-1 6 4 4H6l4-4z", "M12 14v6"], !0), Jt = Z(["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M8 12l3 3 5-6"]), Yt = function(e) {
	let t = e.size ?? 16, n = `jhedlund-threads-check-${U.useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
	return /* @__PURE__ */ U.createElement("svg", {
		width: t,
		height: t,
		viewBox: "0 0 24 24",
		"aria-hidden": "true",
		focusable: "false"
	}, /* @__PURE__ */ U.createElement("mask", { id: n }, /* @__PURE__ */ U.createElement("circle", {
		cx: "12",
		cy: "12",
		r: "9.5",
		fill: "white"
	}), /* @__PURE__ */ U.createElement("path", {
		d: "M8 12l3 3 5-6",
		fill: "none",
		stroke: "black",
		strokeWidth: 2.5,
		strokeLinecap: "round",
		strokeLinejoin: "round"
	})), /* @__PURE__ */ U.createElement("circle", {
		cx: "12",
		cy: "12",
		r: "9.5",
		fill: "currentColor",
		mask: `url(#${n})`
	}));
}, Xt = Z(["M2 13l4 4 8-9", "M10 15l2 2 8-9"]), Zt = Z([
	"M20 11a8 8 0 0 0-14-4.5L4 9",
	"M4 4v5h5",
	"M4 13a8 8 0 0 0 14 4.5l2-2.5",
	"M20 20v-5h-5"
]), Qt = Z(["M9 6l6 6-6 6"]), $t = Z(["M6 9l6 6 6-6"]), en = Z(["M6 6l12 12", "M18 6L6 18"]), tn = Z(["M5 12l5 5 9-11"]), nn = Z(["M10 14a3.5 3.5 0 0 0 5 0l3-3a3.5 3.5 0 0 0-5-5l-1.5 1.5", "M14 10a3.5 3.5 0 0 0-5 0l-3 3a3.5 3.5 0 0 0 5 5l1.5-1.5"]), rn = Z(["M4 5h16l-6 8v6l-4-2v-4z"]), an = Z(["M10 8L5 12l5 4", "M5 12h9a5 5 0 0 1 5 5v1"]);
async function on(e) {
	try {
		return navigator.clipboard?.writeText ? (await navigator.clipboard.writeText(e), !0) : !1;
	} catch {
		return !1;
	}
}
function sn() {
	return /* @__PURE__ */ U.createElement("span", {
		"data-threads-dots": "",
		"aria-hidden": "true"
	}, /* @__PURE__ */ U.createElement("span", null), /* @__PURE__ */ U.createElement("span", null), /* @__PURE__ */ U.createElement("span", null));
}
var cn = "\n[data-jhedlund-threads] [data-reveal] { opacity: 0; }\n[data-jhedlund-threads] [data-row]:hover [data-reveal],\n[data-jhedlund-threads] [data-row]:has(:focus-visible) [data-reveal] { opacity: 1; }\n@media (hover: none) { [data-jhedlund-threads] [data-reveal] { opacity: 1; } }\n/* Row-action icons read as buttons: the one under the pointer or keyboard\n   focus takes a highlight and full-strength ink, so the copy-link can't be\n   mistaken for the done check beside it. */\n[data-jhedlund-threads] [data-icon-btn] { transition: background .1s, color .1s; }\n[data-jhedlund-threads] [data-icon-btn]:not(:disabled):hover,\n[data-jhedlund-threads] [data-icon-btn]:focus-visible {\n  --jhedlund-threads-btn-bg: var(--surface-active, rgba(127,127,127,.16));\n  --jhedlund-threads-btn-fg: var(--text-navigation);\n}\n[data-jhedlund-threads] [data-row]:hover { background: var(--surface-hover, rgba(127,127,127,.08)); }\n/* A pinned row's gutter pin: dim at rest, full on hover or focus. */\n[data-jhedlund-threads] [data-pin-on] { opacity: .55; }\n[data-jhedlund-threads] [data-row]:hover [data-pin-on],\n[data-jhedlund-threads] [data-pin-on]:has(:focus-visible) { opacity: 1; }\n/* Compact (pinned) rows: one line with \"channel · age\" on the right, back to\n   two lines with it under the title when the list is too narrow for both. */\n[data-jhedlund-threads] [data-threads-list] { container-type: inline-size; }\n[data-jhedlund-threads] [data-compact] { padding-block: 0; }\n[data-jhedlund-threads] [data-meta-below] { display: none; }\n@container (max-width: 43rem) {\n  [data-jhedlund-threads] [data-compact] { padding-block: var(--space-1); }\n  [data-jhedlund-threads] [data-meta-inline] { display: none; }\n  [data-jhedlund-threads] [data-meta-below] { display: block; }\n}\n/* The in-thread marks bar lines up with the composer below it: the host's\n   composer width and centering, full width in compact density, narrower\n   gutters on small windows. */\n[data-marks-bar] {\n  display: flex; align-items: center; justify-content: flex-end; gap: var(--space-1);\n  box-sizing: border-box;\n  width: min(calc(100% - 2 * var(--space-4)), var(--buzz-message-width, 52rem));\n  margin: 0 auto var(--space-1);\n}\n:where(html[data-message-density=\"compact\"]) [data-marks-bar] { width: calc(100% - 2 * var(--space-4)); }\n@media (max-width: 40.625rem) {\n  [data-marks-bar] { width: min(calc(100% - 2 * var(--space-3)), var(--buzz-message-width, 52rem)); }\n}\ndialog[data-jhedlund-threads]::backdrop { background: rgba(0,0,0,.4); }\n[data-threads-dots] { display: inline-flex; gap: 2px; align-items: center; }\n[data-threads-dots] > span { width: 4px; height: 4px; border-radius: 50%; background: currentColor; animation: jhedlund-threads-dot 1.2s infinite ease-in-out; }\n[data-threads-dots] > span:nth-child(2) { animation-delay: .15s; }\n[data-threads-dots] > span:nth-child(3) { animation-delay: .3s; }\n@keyframes jhedlund-threads-dot { 0%, 80%, 100% { opacity: .25; } 40% { opacity: 1; } }\n@media (prefers-reduced-motion: reduce) { [data-threads-dots] > span { animation: none; opacity: .6; } }\n/* Background work: the same dots, still, so it doesn't read as a live turn. */\n[data-background] [data-threads-dots] > span { animation: none; }\n/* The timeline title chip sits on its message's side, like the host's\n   replies row (right under your own messages), with its pin and done toggles\n   on the outer side so revealing them never moves the title. */\n[data-jhedlund-threads][data-thread-chip] { display: flex; max-width: 100%; align-self: flex-start; }\n[data-viewer-message] [data-jhedlund-threads][data-thread-chip] { align-self: flex-end; margin-inline-end: var(--space-3); }\n[data-jhedlund-threads][data-thread-chip] > [data-row] { display: flex; align-items: center; min-width: 0; max-width: 100%; }\n[data-jhedlund-threads][data-thread-chip] [data-row]:hover { background: none; }\n[data-jhedlund-threads] [data-chip-marks] { display: inline-flex; flex: none; }\n/* Done nearest the title on both sides: reversed on your own messages. */\n[data-viewer-message] [data-jhedlund-threads] [data-chip-marks] { order: -1; flex-direction: row-reverse; }\n[data-jhedlund-threads] [data-chip-error] { padding-inline: var(--space-1); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }\n[data-viewer-message] [data-jhedlund-threads] [data-chip-error] { order: -2; }\n/* Trial: a done thread's title dimmed in the channel (text only; the check\n   stays full strength). .45 is the floor: about 3:1 on a dark theme. */\n[data-jhedlund-threads][data-thread-chip][data-done] [data-chip-title] { opacity: .45; }\n/* A done thread's opening message dims too, back to full while the message\n   itself (not the chip) is hovered or holds focus, so marking it done from\n   the chip shows at once. Its siblings are reached through the chip's parent\n   (the host's message body), so no host class or attribute is named. */\n:has(> [data-jhedlund-threads][data-thread-chip][data-done]) > :not([data-thread-chip]) { opacity: .6; transition: opacity .12s; }\n:has(> [data-jhedlund-threads][data-thread-chip][data-done]):has(> :not([data-thread-chip]):is(:hover, :focus-within)) > :not([data-thread-chip]) { opacity: 1; }\n";
// src/threadMarks.tsx
function ln({ session: e, channelId: t, threadRootId: n }) {
	let r = e.viewer;
	return !n || !r || !e.configArtifactWriter ? null : /* @__PURE__ */ U.createElement(dn, {
		session: e,
		viewer: r,
		channel: t,
		root: n.toLowerCase()
	});
}
function un(e, t, n, r, i) {
	let { marks: a, mark: o, readOnly: s, error: c } = Rt(e, t), { frontier: l, unread: u } = zt(e, n, r), d = Pt(e, n, r);
	if (!i || !a || s) return {
		ready: !1,
		pinned: !1,
		done: !1,
		activityReady: d,
		error: c
	};
	let { pinned: f, done: p, activeAt: m } = lt(a, {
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
		togglePin: () => o(ct("pins", g, !f)),
		toggleDone: () => o(ct("done", g, !h, l))
	};
}
function dn({ session: e, viewer: t, channel: n, root: r }) {
	let i = Mt(e, n, r), a = un(e, t, n, r, i);
	if (!i || !a.ready) return null;
	let { pinned: o, done: s, activityReady: c, error: l } = a;
	return /* @__PURE__ */ U.createElement("div", {
		"data-jhedlund-threads": "",
		"data-marks-bar": "",
		role: "group",
		"aria-label": `Thread marks for ${i.title}`
	}, l && /* @__PURE__ */ U.createElement("span", {
		role: "alert",
		className: "text-caption text-subtle",
		style: { marginInlineEnd: "auto" }
	}, l), /* @__PURE__ */ U.createElement(fn, {
		on: s,
		label: s ? "Done" : "Mark done",
		hint: c ? s ? "Done — click to reopen" : "Mark this thread done" : "Loading the thread's replies…",
		disabled: !c,
		icon: s ? /* @__PURE__ */ U.createElement(Yt, null) : /* @__PURE__ */ U.createElement(Jt, null),
		onClick: a.toggleDone
	}), /* @__PURE__ */ U.createElement(fn, {
		on: o,
		label: o ? "Pinned" : "Pin",
		hint: o ? "Pinned — click to unpin" : "Pin this thread",
		icon: o ? /* @__PURE__ */ U.createElement(qt, null) : /* @__PURE__ */ U.createElement(Kt, null),
		onClick: a.togglePin
	}));
}
function fn({ on: e, label: t, hint: n, icon: r, disabled: i, iconOnly: a, onClick: o }) {
	return /* @__PURE__ */ U.createElement("button", {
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
var pn = (e) => (e.threadRootId ?? e.id).toLowerCase();
function mn({ session: e, channelId: t, message: n, openThread: r }) {
	let i = n && (!n.threadRootId || n.threadRootId === n.id) ? n.id : "", a = Mt(e, t, i);
	if (!i || !a || !r) return null;
	let o = e.viewer;
	return o && e.configArtifactWriter ? /* @__PURE__ */ U.createElement(hn, {
		session: e,
		viewer: o,
		channel: t,
		root: i.toLowerCase(),
		title: a,
		openThread: r
	}) : /* @__PURE__ */ U.createElement(gn, {
		title: a.title,
		openThread: r
	});
}
function hn({ session: e, viewer: t, channel: n, root: r, title: i, openThread: a }) {
	let o = un(e, t, n, r, i), [s, c] = U.useState({});
	if (!o.ready) return /* @__PURE__ */ U.createElement(gn, {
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
	return /* @__PURE__ */ U.createElement(gn, {
		title: i.title,
		openThread: a,
		pinned: l,
		done: u
	}, /* @__PURE__ */ U.createElement("span", {
		"data-chip-marks": "",
		role: "group",
		"aria-label": `Thread marks for ${i.title}`
	}, /* @__PURE__ */ U.createElement("span", { "data-reveal": u ? void 0 : "" }, /* @__PURE__ */ U.createElement(fn, {
		iconOnly: !0,
		on: u,
		label: u ? "Done" : "Mark done",
		hint: d ? u ? "Done — click to reopen" : "Mark this thread done" : "Loading the thread's replies…",
		disabled: !d,
		icon: u ? /* @__PURE__ */ U.createElement(Yt, null) : /* @__PURE__ */ U.createElement(Jt, null),
		onClick: () => f("done", o.toggleDone)
	})), /* @__PURE__ */ U.createElement("span", { "data-reveal": l ? void 0 : "" }, /* @__PURE__ */ U.createElement(fn, {
		iconOnly: !0,
		on: l,
		label: l ? "Pinned" : "Pin",
		hint: l ? "Pinned — click to unpin" : "Pin this thread",
		icon: l ? /* @__PURE__ */ U.createElement(qt, null) : /* @__PURE__ */ U.createElement(Kt, null),
		onClick: () => f("pins", o.togglePin)
	}))), p && /* @__PURE__ */ U.createElement("span", {
		role: "alert",
		"data-chip-error": "",
		title: p,
		className: "text-caption text-subtle"
	}, "Couldn't save: ", p));
}
function gn({ title: e, openThread: t, pinned: n = !1, done: r = !1, children: i }) {
	let a = [n && "pinned", r && "done"].filter(Boolean).join(", ");
	return /* @__PURE__ */ U.createElement("div", {
		"data-jhedlund-threads": "",
		"data-thread-chip": "",
		"data-done": r ? "" : void 0
	}, /* @__PURE__ */ U.createElement("div", { "data-row": "" }, /* @__PURE__ */ U.createElement("button", {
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
	}, /* @__PURE__ */ U.createElement(Ut, { size: 16 }), /* @__PURE__ */ U.createElement("span", {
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
async function _n(e, t, n, r) {
	let i = e.snapshotRead, a = e.configArtifactWriter;
	if (!i || !a) throw Error("This community can't name threads.");
	let o = n.toLowerCase(), s = Y(e), c = s.get(t, o), l = f(r);
	if (l === c?.title) return;
	let u = await ie(i, a, {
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
function vn({ message: e, session: t, close: n }) {
	let r = e.channelId, i = pn(e), a = Y(t), o = Mt(t, r, i), [s, c] = U.useState(o?.title ?? ""), [l, u] = U.useState(!1), [d, p] = U.useState(), m = t.snapshotRead, h = t.configArtifactWriter, g = U.useRef(o);
	U.useEffect(() => {
		!g.current && o && !s && c(o.title), g.current ??= o;
	}, [o, s]);
	let _ = async (e) => {
		if (m && h) {
			u(!0), p(void 0);
			try {
				let t = e === void 0 ? void 0 : f(e), s = await ie(m, h, {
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
				p(e instanceof E ? "Someone else just changed this thread's name. Close and try again." : e instanceof Error ? e.message : String(e));
			} finally {
				u(!1);
			}
		}
	}, v = !!m && !!h;
	return /* @__PURE__ */ U.createElement(yn, {
		title: "Name thread",
		close: n,
		busy: l
	}, v ? /* @__PURE__ */ U.createElement("form", {
		style: {
			display: "flex",
			flexDirection: "column",
			gap: "var(--space-2)"
		},
		onSubmit: (e) => {
			e.preventDefault(), _(s);
		}
	}, /* @__PURE__ */ U.createElement("label", {
		className: "text-body-sm",
		style: {
			display: "flex",
			flexDirection: "column",
			gap: "var(--space-1)"
		}
	}, "Thread name", /* @__PURE__ */ U.createElement("input", {
		value: s,
		autoFocus: !0,
		disabled: l,
		maxLength: 512,
		placeholder: "What is this thread about?",
		onChange: (e) => c(e.currentTarget.value)
	})), /* @__PURE__ */ U.createElement("span", { className: "text-caption text-subtle" }, "Everyone in this channel sees the name."), d && /* @__PURE__ */ U.createElement("p", {
		role: "alert",
		className: "text-body-sm",
		style: { margin: 0 }
	}, d), /* @__PURE__ */ U.createElement("div", { style: {
		display: "flex",
		gap: "var(--space-2)",
		justifyContent: "flex-end"
	} }, o && /* @__PURE__ */ U.createElement("button", {
		type: "button",
		disabled: l,
		onClick: () => void _(void 0)
	}, "Clear name"), /* @__PURE__ */ U.createElement("button", {
		type: "button",
		disabled: l,
		onClick: n
	}, "Cancel"), /* @__PURE__ */ U.createElement("button", {
		type: "submit",
		disabled: l || !s.trim()
	}, "Save"))) : /* @__PURE__ */ U.createElement(U.Fragment, null, /* @__PURE__ */ U.createElement("p", { className: "text-body-sm" }, "This community connection can't name threads."), /* @__PURE__ */ U.createElement("div", { style: {
		display: "flex",
		justifyContent: "flex-end"
	} }, /* @__PURE__ */ U.createElement("button", {
		type: "button",
		onClick: n
	}, "Close"))));
}
function yn({ title: e, close: t, busy: n, children: r }) {
	let i = U.useRef(null), a = U.useRef(n);
	return a.current = n, U.useEffect(() => {
		let e = i.current;
		if (e) return e.open || e.showModal(), () => {
			e.open && e.close();
		};
	}, []), /* @__PURE__ */ U.createElement("dialog", {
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
	}, /* @__PURE__ */ U.createElement("h2", { style: {
		margin: "0 0 var(--space-2)",
		fontSize: "1rem"
	} }, e), r);
}
// src/icon.ts
var bn = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAYAAADimHc4AAAROklEQVR42u1de4xc51X/ne+7dx778NqOncRxiJvm0dZ1kjo2hSRQ1oSkD6igSm0eJRWqVKlUCEJpK0SBtZFCJahaUVSCFBSEkKi0SwgokAhSscsjRG0TEpo4zaNxEjsP27ve58zcmXu/7/z44955ep16d2cfjubYn3atmblz7znnO+d3Xp+BHvWoRz3qUY961KMe9ahHPepRj3rUox71qEc96lGPVp3k7fQwJJf1PCLCnioskdEkzTgZkLQjpOnCNQ1JOz7OgF243ttyB2QabkTEL/b6OBkML+Oyi12v8V2AYhV3iFxAzLd1RpGUN4C98LhFFTc4h10QDFHRBy7t6elBAmVVTBvBSwr8rwMe3T0kL9TfNjpKe+jQ4kJfKQUXgtYfBkRE/Msz3Dy4GXee8vikT3BjsQCjFrAG8B4ggCWrqgGMAUQAYwFVoFRC9Nw0H/XEX41+HWOHDolfLSHIBme+EREFgCny11TxB4HBO6MEKJcBengREICQkGU9DQERkKnkqISIgS0WAQUQRfi2xvi9PTvk3+tOvptOWzY684/PcmtxCPdY4FCpCkQVeEnvW1rvn+zmd4MklAAKfbC1mHBOvrxnO74kIiQp3RKCbGTmvxnxHUEBD1jgfaenU8YbgSGbDCeWY3faNsAiTGHjNSq9J82mzVZmZ/X+cmzuvPlHUGWXdsKG8wEjGfNPkpcAeEiB95w5A2cMAjC10WxoPBfhIJeti1w8RrAG4PyMd0Nb7B1+2ttR2I+PjQEgV4yQZKM53DHAvBMwOzweDi1uPXMGzhoEda1nxv2GjnJFG+D8mCHp96oy6R+y4fRU/NX9V+R/Z5S0h2RljtlssA1gDon47Qm+WMiYbwwCKkCtC4Atq3vMb5icxRbruwFhed67Yl/uc985Uf3wIUnR0dtiB2TRJ4/VatcEyD8Z17TgEwhgpGnz2YQrXMWbl8WtGkGoUsN8YBZK8XMng6l9H73ssmglyGjD7ICxFOtT1H4hn0efS4wihRxna31qh9r/UOHVwfkuLOegqg2TV/+2jNGmWk38pqHcuy9Jtn0iY7y5oJ3wyAjNIRF/vMydsddDc7MgqJaUFibwnJBHVVGpxnAqEOnOvrBG0ZcPYIygE+paEagHCf318XH+NQB/QfuA4cPpfcTe/1yxz2xyiSog0nS8bAih0z4DQJw4xN5AbA5iwq4shwCJGkgW6XXEGbYWJQgCe0P/VZW9WWxgLlwBpEEnnMrt3oMihq2oh3X1O5eXhIEY226WWj+/jAUCNkwFkN5duykC4PsHQqNefgYAJiaWx8tgI0BPEdGHXmCeqnuqVYiqGkBaIOe54Q4BBIFFLk1bnqdj/uHvyueBvjxQi1Jvz5YvzGCAUAEl9gPA8HBdTBeIAOp5lQnAktTnTlZ3OM3t0BhQQgRNyPmW8ZUAIoJCKDBWYMwirF6iWxCkCbok1laNR5sbIsQ7AMSVdSUCKMDS0FCwHvn8DE3UHZcDgP9+NbJ9ZH+rDajb/vNB+wJAnEAkzWy2vtLpl+U8NkMD5kqn5mc/JYvKqVueeANFABUSWCoGCNYQ40vGdJ8FNZhTbo+BbRYozJdx/Vw5Se+/gfW5aIJBOoyQUqDKdGVpaYMscWSyjGd9t0BSPT2PzMVism/GIw2AYArBBoWhnRUskpdGwK0OuNUp9sYelysxRINwoA8o5IK6CslSwlcCUCW8As4RtZioxoparHAOMFZgjUAooDA1EpJqgSztedqEkAUGbv6lE37DCaClguVr5I0EPlNSfCxnsM0AYFZEUQ/QAaqgrAjECywAGwjyATDQZ5EkinJVUa541JwysEaMSWMFaaTf5KxtJW+RNWWLwK0BSE7dfPMVy46GzWoyv0ReWiPvccBjBvh0Ddh2JoKfjuArEdTFIDM/ZwRishta6moUBzL4SAWgQGANhvoDbN+SQ3/RSuIUSaLwqpnJArSe2GNrymERpNtEP5mDEDUGIORFIC1bbogdUGd+lfyIAH9hgV0zMaAeXjJrwI6glitMJHeqaV0gilQYgRFsHgiRz1nMzMWIY0UYWBiDLNJtZtvknHCXDd6nO0BFCUDdtwFg+/blpaZklZh/F4CvRoBEVThDWAikLdBZhUrWuR5O0awjJJ6YnotRSxS50MJIKgSROoI6NyxihsxUSRISOx9Xouh9t1+37fut5dN12QHjZCAirkT+YQ44crqW5rOMIKhre10z2QLt2oKcLjG91V5rBg2tAJ7pbrhoKI+puRpqsUcuNClqMoDJPi1oh0mtNYgM+WiuUDDl2blHb7/uoudGRkaWxfyu7YC65s+Tn+kD7jldhQdhRFI/JyCqCRA7wGlnind1yIogHxD5ENAsqQekAvEKOE9MztbgPJELDYyRdIl0ALHWFHj6u1f1NszZhdL8L/z0u7f+00oKMyveAaMZ8yvkTQp8fSqGUtNdDQKxUxw7I5hcAOIE8Ktpc9rQBREYYls/cfXFBmFg0t2QdVtZA2wZDHF6porYAWFgmm0q7fuokYsiCe/V54pFOzsz+59Tz3zrn0eYZnLXpSCT4XwBUJwFviPE7nIEbzJHq0p8703BmzMKoV9dg7+oPyZiR+wYEty4K9d4XALwnlAA8+UE0/Mx8rkA1gqsMWmf0FkOmPBeCWPovMaJq9104F1bnlqu7e/WDjAi4qfJu/qB3ZMRnBEEXlObe6YMnJpViDootcl/rl3TZWiIk7MeZy6yuHhTgMSzkeuhEv1Fi3JkECceebEQaCN90WKEoKok4HO5fDA3OfX5D96w/anRlm69NRcASRFAT5KXeI/fnvGgoKVlRIAoJpzzMEhx99pm++pOnlBVVBNtc/yNpJsIBvsCnJ6N4RwbHGnNKXnvCYgWB4rB1OTMVz54w/ZvsAvMX5EAJgALEWfJO/ssLjoTwVuTYfwMfQzkAdBDmWodufZd4KoKATGYN1C2p5YlM/WFnEEuECROIWKyilj6mlelGCs2CO3U5Ozdt+3Z+vup2YFi3XpDSRkGPMngpMMnIgMaacf4zgNDRYN3XGTw/Mm4vY1trZjPVPt3X5bDUL+F0xazwmYqgEZQzBtENQdrAZHMDVNpglCcc5VypfTZ2/Zs+5uM+Vxq2rmrAmCa2dTXatxjBNdFVQgAi45Ayytw7Y4QgwXgjRmHKFZ4XRvmWwMUQoOdW3O4bEsOfhHmtwYOhZyBCOGVMClvKWLgnJYr0cLHPnT9pY+Mj6exDta7O3oiVRyF4Ja+EHa+BieSNU+1pXHTBsudW0NctjVMk2+r2k/S1BBjBNakka3zXLRxji0RW2ANApO+1xpCCO3r77MzM3P/+qHrL33k8ccZ7t8vCTZCe/pwnb2KvVy8WtRWwkt8PR8vsCKrwnG2mrjMHLo0CX6O7GY7JDMCWAtUEyIMmjkfG9gcADy4DxtqPkBTB4crXWpypFUI7EyOkanmrxbiFGl0L5xPkMNOhUEjXUHvPZXGGBhTrcaw1g4/eqyy6xbg+AhpjqwA83dFAPXWbJLm1Qq2eZ8JQDoqSFnuxHuPchRDuXp2x1jBQCHX1sOzjJZ0hLlQglwo3sfeCIx67weHigOzc5XfgMgX3rsKs2MrCcREPWwd3pPtWlU3CbXYIVYLa1ev+JYokaigGMj5xRsd90mSYd6KKcdPLyxE05dcsu2n6GMQTquREwPzqcde4lduEjnVzdmAFRdk2OHMOgPdtGUkQBAEzWRXl5cYQT5nMTAg5xVkkx1ZnvQfGgQGuRDHfumW7Qfm5+Z+M0ncm4W+vjCOE+kfKGyuJpVfSft/Juy67oCWCRH/4gxLHeXSs4QRhhZDOYGxgKxSG1gYAPRpfuf80ttsu896I5cnqgD48/s2//k/PjF5vynJF63gUwObMDg/7z8K4GuTk5NcdxM0NgYDwKvgNWPxY5qWFNt3ADtGH3zKpNWgWoxGpvOHcb+tEldv9KXUQ/VXAMr4+Cv5A/u2vwHgrn87Wv3G5Mnol53zzwLA0aMH118AjfIb8SyAO95yYKWlMLLeA89cpOWFIJSUJAHo5VlAODzMhKSMjcHc/l55EcAf1a9x5Mg6o6CsDa8eBzxWrQGqMNa0wk+2C6K1w20FHJa3sGFLuTpb7Gb6V2ypFCVG9LtoDm8TgB8hzfAEzPAwVLoMQZddD6gjgWeOc6sp4vuFPC72CWhMWvdtZYd6j1JUy2DoirpOUMwFyOeCldQvzvqpSm9zoZmbW3hq/67BHwWga3l2hFnu4Rajo7R7rpBpAv+SK6apn04lFwDVDIbS5EGTW/ZSCVH1dsm9f2chNaKjvOghFuI9/l5EfLdRzurB0IP1XDnuLZeUSpjm5EozKWeDAEEQNqLV5S4jBgP9BmFY78k8/zbzxmxBy5hTWrFTQqyZm6ksmHzwtwAwMTysaymAZe/nQyI+K8c99vRJ/9DQEH62UqK3Rmyr9uUCizAUSLB8aRPpMQL5AKhWlt4A2+pw0TL04RW+0B8GpXL1vh/ftenE6OjKpx7XpTMuEfelctnHYgy81vdBcxkQRusNOktfogAToFxK08XnnGZcbDXaSdg2ZelVVay1szOVU4R8maQcPXp4zStGZoVJMB0dpb3xkvz/RVW9uzAAq0rPDjugTJtmV7qWc95A63Bf8wwChRIq1koS1z5301WDp8bGxsyRI0cUF9qJWfUO6DEA15xMHtyyOfxwed67wErQ0qHfnRoA8ZYdEGfne85GPSThnHd9g8Xg9OnZe265ZstnuzFwva5zwvVpl6ePYzPy/lsDg/bGaMH5IDB2sQEJEl1vj1jsmp2wU1XhlUnfYCE8M7XwYDA9eMexY9CDB9cWeq5Kb2i9P+Z/ni/vHNgUPlzsC6+Lq6qBFdMqgGaTU3eF0B5+8KxhCu+9KoTF/rydmS4/EOT7f3XfTolAruuZcaaLRREdHaW9+V39r1cWko9Ua/pqmDdCiKLRjS8ZCmk2ui56/MCSVstn0fxdNR3edt7Tee9MkDfGhnZ6auFrD1/Z//H9O6VyeGRE1vvAvq5XSeq106dP8fNbtuJPy/NpvbiRE8pmiN5q8nG5JclGHTpFYqpK2CC0Yd5iYT76Qa1W+92fuHbL/SCFG+S0xK5XSRb2gSTNiwuYsbZRMWxqq3aedEKkTXOkAFzq8S/SYn6UKiSMCQLJ5QLrFSiXotfLJXdvtOD/7MDeLbOjo7SHsH42f9UFMJw+nL4S8VYRwJhmElK9b9rl1ClSSRWxNpfPiVl6pqE946pAteoQRbWpSrX6XfX8h3Jt/oHbdl9+BkgbidcL7azVgIYRET1BXq41HPUOm3wCkhDnPFS1jkaoShVrbS4fYna2VCHxNIgTFFbaplbO5xFUK0rMGJETQnmegqM3XTV4qrV9HhtI61dtB2Tj+gqPT/bnsWm6ol6MsS7x8Jn2q6onxBb6CnZutjxTKkd/KeR9N1+z+Qfo8gEghw+nk0qywbR+tWCoCIDXgWJcw/cMcFUtgrrEG+c8SHqnaop9RVlYqNScd/fFsf7JgfdseQWN8zlH7cGDBzG2jLzgxMSEAMDk5DDXE9evG42TAQC85viLp0g+N03/7GnPJ1+L/BPHK/6ZKfLxEzU+9nJpbOKFmb2Nz42PByNreFTw29YETWTNWonDp42A3nlfqyUMcgVrCCwsVP7DJcndP3nt5kfqDvHo4cM8cOCAA3qnp3fF+b5S5W4lHq+UNHQOQRAaLCyUn0m8++MPXL35my3HFmA1ynsXIpkuOl9ENbx/oICiVxNUoujlufnSb514c/r9H7h68zdJyugorYhoj/ldNkETE6n5KVfxX5Vycm+5VHmyNq9/d9v+rXOdxxb0WI61PfF8uf+pQs8HrPA8oI0a+PSoRz3qUY961KMe9ahHPepRj3rUox71qEc96lGP1oP+H4hv1THXilmcAAAAAElFTkSuQmCC";
// src/navigation.ts
function xn(e, t) {
	return e?.registerCard ? (e.registerCard(t), {
		primary: !1,
		conversationNavigation: !0
	}) : { primary: !0 };
}
// src/sidebar.tsx
var Sn = Object.freeze({
	version: 1,
	kind: "plugin",
	pluginId: "jhedlund.threads",
	pageId: "threads"
});
function Cn({ relay: e }) {
	return function({ Row: t }) {
		let [n, r] = U.useState(void 0), i = At(e);
		return /* @__PURE__ */ U.createElement(U.Fragment, null, i.status === "ready" && /* @__PURE__ */ U.createElement(wn, {
			session: i.session,
			onMark: r
		}), /* @__PURE__ */ U.createElement(t, {
			label: "Threads",
			icon: /* @__PURE__ */ U.createElement(Ut, null),
			trailing: n,
			destination: Sn
		}));
	};
}
function wn({ session: e, onMark: t }) {
	let { titles: n } = jt(e), { unread: r, working: i } = Ht(e, U.useMemo(() => [...new Set([...n?.values() ?? []].map((e) => e.channel))], [n])), a = U.useMemo(() => {
		if (!n) return;
		let e = [...i.keys()].filter((e) => n.has(e)).length, t = [...r.keys()].filter((e) => n.has(e)).length;
		return e ? t ? `${e} working · unread` : `${e} working` : t ? "Unread" : void 0;
	}, [
		n,
		i,
		r
	]);
	return U.useEffect(() => t(a), [a, t]), U.useEffect(() => () => t(void 0), [t]), null;
}
// src/titleWake.ts
var Tn = "This thread has no title yet. Name it now: call `threads_title` with `if_unset: true` and a 3–7 word title saying what the thread is about. Don't post a message about it.", En = 500;
function Dn(e) {
	let t = e.threadRootId?.toLowerCase();
	return e.state === "done" && e.thread && !e.syntheticMessage && t && e.messageId?.toLowerCase() === t ? t : void 0;
}
function On(e) {
	let t = /* @__PURE__ */ new Set();
	async function n(t, n) {
		let r = await e.readRoot(t.channelId, n);
		if (!r || r.id.toLowerCase() !== n) return "no root";
		if (r.created_at < e.since) return "old";
		if (V(r) !== n) return "not top-level";
		if (!r.tags.some(([e, n]) => e === "p" && n?.toLowerCase() === t.agent.toLowerCase())) return "not mentioned";
		if (await e.readTitle(t.channelId, n) !== "untitled") return "titled or unknown";
		let i = e.agentKey(t.agent);
		return i ? (await e.wake(i, t.channelId, n), "woken") : "not running here";
	}
	return { observe(e) {
		let r = [];
		for (let i of e) {
			let e = Dn(i);
			if (!e) continue;
			let a = `${i.agent.toLowerCase()}:${e}`;
			if (!t.has(a)) {
				t.add(a);
				for (let e of t) {
					if (t.size <= En) break;
					t.delete(e);
				}
				r.push(n(i, e).catch((e) => (console.warn("Threads: couldn't check a new thread's title", e), "failed")));
			}
		}
		return Promise.all(r);
	} };
}
function kn(t, n = 5e3) {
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
function An(e, t = 5e3) {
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
async function jn(e, t, n, r) {
	if (!e.wake) return;
	if (e.supportsGuardedWake !== !0) return e.wake(n, r);
	let i = t.subscribe(() => {});
	try {
		return await e.wake(n, r, { current: () => !t.get(r.channel, r.root)?.title });
	} finally {
		i();
	}
}
// src/drafts.ts
var Mn = "buzz-view.v1:", Nn = /^draft:([a-zA-Z0-9][a-zA-Z0-9._-]{0,255}):thread:([0-9a-f]{64})(?::subthread:[0-9a-f]{64})?$/, Pn = 1e6;
function Fn(e, t = 0) {
	if (!e || typeof e != "object" || t > 64) return !1;
	let n = e;
	if (typeof n.text == "string" && n.text.trim()) return !0;
	let r = n.attrs;
	return r && typeof r.source == "string" && r.source.trim() && (n.type !== "token" || !r.recipient && !r.pending) ? !0 : (Array.isArray(n.content) ? n.content : []).some((e) => Fn(e, t + 1));
}
function In(e) {
	if (typeof e == "string") return !!e.trim();
	if (!e || typeof e != "object") return !1;
	let t = e;
	if (t.forward || Array.isArray(t.chatCards) && t.chatCards.length || Array.isArray(t.gifs) && t.gifs.length) return !0;
	if (t.document && typeof t.document == "object") return Fn(t.document.content);
	if (typeof t.text != "string") return !1;
	let n = t.text, r = Array.isArray(t.recipients) ? t.recipients.filter((e) => !!e && typeof e.start == "number" && typeof e.end == "number") : [];
	for (let { start: e, end: t } of [...r].sort((e, t) => t.start - e.start)) n = n.slice(0, e) + n.slice(t);
	return !!n.trim();
}
function Ln(e, t = Rn()) {
	let n = /* @__PURE__ */ new Set();
	if (!t) return n;
	try {
		for (let r = 0; r < t.length; r++) {
			let i = t.key(r);
			if (!i?.startsWith(Mn)) continue;
			let a;
			try {
				a = JSON.parse(i.slice(13));
			} catch {
				continue;
			}
			if (!Array.isArray(a) || a[0] !== e || typeof a[1] != "string") continue;
			let o = Nn.exec(a[1]);
			if (!o?.[1] || !o[2]) continue;
			let s = h(o[1], o[2]);
			if (n.has(s)) continue;
			let c = t.getItem(i);
			if (!(!c || c.length > Pn)) try {
				In(JSON.parse(c)) && n.add(s);
			} catch {}
		}
	} catch {}
	return n;
}
function Rn() {
	try {
		return globalThis.localStorage;
	} catch {
		return;
	}
}
function zn(e, t, n = 3e3) {
	let r = "", i = () => {
		let n = Ln(e), i = [...n].sort().join("|");
		i !== r && (r = i, t(n));
	};
	i();
	let a = setInterval(i, n), o = (e) => {
		(!e.key || e.key.startsWith(Mn)) && i();
	}, s = globalThis;
	return s.addEventListener?.("storage", o), s.addEventListener?.("focus", i), globalThis.document?.addEventListener?.("visibilitychange", i), () => {
		clearInterval(a), s.removeEventListener?.("storage", o), s.removeEventListener?.("focus", i), globalThis.document?.removeEventListener?.("visibilitychange", i);
	};
}
// src/ChannelFilter.tsx
var Bn = "";
function Vn({ value: e, choices: t, onChange: n }) {
	let [r, i] = U.useState(!1), [a, o] = U.useState(0), s = U.useRef(null), c = U.useRef(null), l = U.useId(), u = U.useMemo(() => new Set(e), [e]), d = e.length > 0, f = U.useMemo(() => [{
		value: Bn,
		label: "All channels"
	}, ...t], [t]), p = (t) => t.value === Bn ? e.length === 0 : u.has(t.value), m = e.length === 0 ? "All channels" : e.length === 1 ? t.find((t) => t.value === e[0])?.label ?? "1 channel" : `${e.length} channels`;
	U.useEffect(() => {
		if (!r) return;
		let e = (e) => {
			let t = e.target;
			!c.current?.contains(t) && !s.current?.contains(t) && i(!1);
		};
		return document.addEventListener("pointerdown", e, !0), c.current?.focus(), () => document.removeEventListener("pointerdown", e, !0);
	}, [r]), U.useEffect(() => {
		r && c.current?.querySelector(`[id="${l}-${a}"]`)?.scrollIntoView({ block: "nearest" });
	}, [
		r,
		a,
		l
	]);
	let h = () => n([]), g = (t) => {
		t.value === Bn ? h() : n(u.has(t.value) ? e.filter((e) => e !== t.value) : [...e, t.value]);
	}, _ = () => {
		let e = f.findIndex(p);
		o(Math.max(0, e)), i(!0);
	};
	return /* @__PURE__ */ U.createElement("span", { style: {
		position: "relative",
		display: "inline-flex"
	} }, /* @__PURE__ */ U.createElement("span", { style: {
		display: "inline-flex",
		alignItems: "center",
		height: "1.75rem",
		borderRadius: "var(--radius-control, 6px)",
		border: `1px solid ${d ? "var(--affordance-prominent-mark, #4a8cff)" : "var(--border-color-standard, rgba(127,127,127,.3))"}`,
		background: d ? "var(--surface-navigation-selected, rgba(127,127,127,.15))" : "transparent",
		color: d ? "var(--affordance-prominent-mark, #4a8cff)" : "inherit",
		maxWidth: "16rem"
	} }, /* @__PURE__ */ U.createElement("button", {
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
	}, d && /* @__PURE__ */ U.createElement(rn, { size: 14 }), /* @__PURE__ */ U.createElement("span", { style: {
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap"
	} }, m), /* @__PURE__ */ U.createElement($t, { size: 14 })), d && /* @__PURE__ */ U.createElement("button", {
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
	}, /* @__PURE__ */ U.createElement(en, { size: 14 }))), r && /* @__PURE__ */ U.createElement("div", {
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
		return /* @__PURE__ */ U.createElement("div", {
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
		}, /* @__PURE__ */ U.createElement("span", {
			"aria-hidden": "true",
			style: {
				display: "inline-flex",
				flex: "none",
				width: "1rem",
				color: "var(--affordance-prominent-mark, #4a8cff)",
				visibility: n ? "visible" : "hidden"
			}
		}, /* @__PURE__ */ U.createElement(tn, { size: 16 })), /* @__PURE__ */ U.createElement("span", { style: {
			overflow: "hidden",
			textOverflow: "ellipsis",
			whiteSpace: "nowrap"
		} }, e.label));
	})));
}
// src/cache.ts
var Hn = "jhedlund.threads.cache.v1:", Un = 500, Wn = () => {
	try {
		return globalThis.localStorage;
	} catch {
		return;
	}
}, Gn = (e) => {
	let t = e;
	return !!t && typeof t.title == "string" && typeof t.channel == "string" && typeof t.root == "string" && typeof t.revision == "string" && typeof t.updatedAt == "number";
};
function Kn(e, t = Wn()) {
	try {
		let n = t?.getItem(Hn + e);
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
			titles: r.titles.filter(Gn),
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
var qn = "jhedlund.threads.ui.v1:", Jn = {
	pinsExpanded: !1,
	channels: [],
	awaiting: !1
};
function Yn(e, t = Wn()) {
	try {
		let n = t?.getItem(qn + e), r = n ? JSON.parse(n) : void 0;
		if (!r || typeof r != "object") return Jn;
		let i = r;
		return {
			pinsExpanded: typeof i.pinsExpanded == "boolean" && i.pinsExpanded,
			channels: Array.isArray(i.channels) ? i.channels.filter((e) => typeof e == "string") : [],
			awaiting: i.awaiting === !0
		};
	} catch {
		return Jn;
	}
}
function Xn(e, t, n = Wn()) {
	try {
		n?.setItem(qn + e, JSON.stringify({
			pinsExpanded: t.pinsExpanded,
			channels: [...t.channels],
			awaiting: t.awaiting
		}));
	} catch {}
}
function Zn(e, t, n = Wn()) {
	try {
		let r = [...t.titles].sort((e, t) => t.updatedAt - e.updatedAt).slice(0, Un), i = new Set(r.map((e) => `${e.channel} ${e.root}`)), a = Object.fromEntries(Object.entries(t.activity).filter(([e]) => i.has(e)));
		n?.setItem(Hn + e, JSON.stringify({
			...t,
			titles: r,
			activity: a
		}));
	} catch {}
}
// src/ThreadsPage.tsx
var Qn = 4e3, $n = (e) => e instanceof Error ? e.message : String(e), Q = "var(--space-2) var(--space-panel-inset, 1rem)", $ = {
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
}, er = "1.75rem", tr = `calc(${er} + var(--space-2))`, nr = {
	overflow: "hidden",
	textOverflow: "ellipsis",
	whiteSpace: "nowrap",
	minWidth: 0
};
function rr({ relay: e, navigation: t, renameHint: n }) {
	let r = At(e), { viewer: i, scope: a } = r, o = r.status === "ready" && !!i && !!a?.endsWith(`:${i}`);
	return /* @__PURE__ */ U.createElement("div", {
		"data-jhedlund-threads": "",
		style: {
			display: "flex",
			flexDirection: "column",
			height: "100%",
			minHeight: 0
		}
	}, o && i && a ? /* @__PURE__ */ U.createElement(sr, {
		key: `${a}:${r.generation}`,
		session: r.session,
		viewer: i,
		scope: a,
		communityOrigin: a.slice(0, -(i.length + 1)),
		navigation: t,
		renameHint: n
	}) : /* @__PURE__ */ U.createElement(U.Fragment, null, /* @__PURE__ */ U.createElement(ir, null), /* @__PURE__ */ U.createElement("p", {
		className: "text-body text-subtle",
		style: {
			margin: 0,
			padding: Q
		}
	}, r.status === "connecting" ? "Connecting…" : "Choose a community to see its threads.")));
}
function ir({ onRefresh: e, filter: t }) {
	return /* @__PURE__ */ U.createElement("header", { style: {
		display: "flex",
		alignItems: "center",
		gap: "var(--space-2)",
		padding: Q,
		flex: "none"
	} }, /* @__PURE__ */ U.createElement("h1", { style: {
		margin: 0,
		fontSize: "1rem",
		flex: "none"
	} }, "Threads"), t, e && /* @__PURE__ */ U.createElement("button", {
		type: "button",
		"data-icon-btn": "",
		style: {
			...$,
			marginInlineStart: "auto"
		},
		"aria-label": "Refresh threads",
		title: "Refresh",
		onClick: e
	}, /* @__PURE__ */ U.createElement(Zt, null)));
}
function ar({ title: e, onDone: t }) {
	let n = U.useRef(!1), r = (e) => {
		n.current || (n.current = !0, t(e));
	};
	return /* @__PURE__ */ U.createElement("input", {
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
function or({ on: e, count: t, onChange: n }) {
	let r = `Your turn${t ? ` (${t})` : ""}`;
	return /* @__PURE__ */ U.createElement("button", {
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
	}, /* @__PURE__ */ U.createElement(an, { size: 14 }), r);
}
function sr({ session: e, viewer: t, scope: n, communityOrigin: r, navigation: i, renameHint: a }) {
	let o = Bt(e), s = Y(e), c = jt(e), l = U.useMemo(() => Kn(n), [n]), u = U.useMemo(() => c.titles ? [...c.titles.values()] : l?.titles, [c.titles, l]), d = Nt(e), p = Lt(e), m = Rt(e, t, l?.marks), { marks: _ } = m, [v, y] = U.useState(), [b, x] = U.useState(() => Yn(n).channels), [S, C] = U.useState(), [w, ee] = U.useState(), [T, E] = U.useState(), D = U.useRef(void 0);
	U.useEffect(() => () => clearTimeout(D.current), []);
	let [te, ne] = U.useState(!1), [O, re] = U.useState(() => Yn(n).pinsExpanded), [k, ae] = U.useState(() => Yn(n).awaiting), oe = (e) => Xn(n, {
		pinsExpanded: e.pinsExpanded ?? O,
		channels: e.channels ?? b,
		awaiting: e.awaiting ?? k
	}), [se, ce] = U.useState(() => /* @__PURE__ */ new Set());
	U.useEffect(() => zn(n, ce), [n]);
	let le = (e) => {
		ae(e), oe({ awaiting: e });
	}, ue = () => {
		let e = !O;
		re(e), oe({ pinsExpanded: e });
	}, de = (e) => {
		x(e), oe({ channels: e });
	}, A = e.snapshotRead, j = e.configArtifactWriter, fe = v ?? m.error ?? c.error, pe = () => {
		y(void 0), X(e).refresh(), m.reload();
	}, M = Ht(e, U.useMemo(() => [...new Set(u?.map((e) => e.channel))], [u])), N = U.useCallback((e, t) => {
		let n = h(e, t), r = M.latest.get(n);
		return Ne([
			d.get(n),
			r && r.id !== t ? {
				at: r.at,
				ids: [r.id]
			} : void 0,
			p ? void 0 : l?.activity[n]
		]);
	}, [
		d,
		M.latest,
		l,
		p
	]), P = U.useMemo(() => u?.map((e) => ({
		...e,
		activeAt: Math.max(e.updatedAt, N(e.channel, e.root)?.at ?? 0)
	})), [u, N]), F = m.saved;
	U.useEffect(() => {
		let e = c.titles;
		if (!e) return;
		let t = setTimeout(() => {
			let t = [...e.values()];
			Zn(n, {
				titles: t,
				activity: Object.fromEntries(t.flatMap((e) => {
					let t = N(e.channel, e.root);
					return t ? [[h(e.channel, e.root), t]] : [];
				})),
				...F?.parsed.status === "ok" && { marks: {
					...F.channel && { channel: F.channel },
					marks: F.parsed.marks
				} }
			});
		}, 1e3);
		return () => clearTimeout(t);
	}, [
		n,
		c.titles,
		N,
		F
	]);
	let me = async (e, t) => {
		if (C(void 0), A && j) {
			ee(e.root), y(void 0);
			try {
				let n = t === void 0 ? void 0 : f(t);
				if (n === e.title) return;
				let r = await ie(A, j, e, n, AbortSignal.timeout(2e4));
				s.apply(e.channel, e.root, n && r ? {
					title: n,
					channel: e.channel,
					root: e.root,
					revision: r,
					updatedAt: Math.floor(Date.now() / 1e3)
				} : void 0);
			} catch (e) {
				y($n(e));
			} finally {
				ee(void 0);
			}
		}
	}, I = (e) => M.unread.get(h(e.channel, e.root)) ?? 0, L = (e) => {
		let t = N(e.channel, e.root);
		return t?.at === e.activeAt ? t.ids : [];
	}, R = It(e), z = Ft(e), ge = z.version(), _e = X(e).rootAuthors();
	U.useEffect(() => {
		R.want(/* @__PURE__ */ new Set([
			...[...d.values()].flatMap((e) => e.authors ?? []),
			..._e.values(),
			...[...z.marks().values()].flatMap((e) => e.map((e) => e.agent))
		]));
	}, [
		R,
		d,
		_e,
		z,
		ge
	]);
	let ve = (e) => {
		let t = h(e.channel, e.root);
		return he(z.marks().get(t), Math.floor(Date.now() / 1e3), d.get(t), (e) => z.startedAt(t, e), R.isAgent);
	}, ye = (e) => {
		let n = h(e.channel, e.root);
		if (M.working.has(n) || ve(e).length) return !1;
		let r = d.get(n), i = N(e.channel, e.root);
		if (!r) {
			let e = _e.get(n);
			return !i && !!e && Ct([e], t, R.isAgent);
		}
		return !i || r.at < i.at || r.at === i.at && !i.ids.every((e) => r.ids.includes(e)) ? !1 : Ct(r.authors, t, R.isAgent);
	}, be = U.useMemo(() => new Set(b), [b]), B = (P ?? []).filter((e) => be.size === 0 || be.has(e.channel)), xe = (e) => !I(e) && qe(_?.done[e.root], e.activeAt, L(e)), V = new Set(B.filter((e) => !xe(e) && ye(e))), Se = B.filter((e) => !k || V.has(e)).sort((e, t) => t.activeAt - e.activeAt), H = [.../* @__PURE__ */ new Set([...(P ?? []).map((e) => e.channel), ...b])].map((e) => ({
		value: e,
		label: o.get(e) ?? "Conversation"
	})).sort((e, t) => e.label.localeCompare(t.label)), Ce = [...M.working.values()].some((e) => e.startedAt !== void 0), [we, Te] = U.useState(Date.now);
	U.useEffect(() => {
		if (!Ce) return;
		Te(Date.now());
		let e = setInterval(() => Te(Date.now()), 1e3);
		return () => clearInterval(e);
	}, [Ce]);
	let Ee = async (t) => {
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
			y($n(e));
		}
	}, De = async (e) => {
		y(void 0), await on(g(e.channel, e.root)) ? (E(e.root), clearTimeout(D.current), D.current = setTimeout(() => E(void 0), 1500)) : y("Couldn't copy the link.");
	}, Oe = (e) => void i.open({
		version: 1,
		kind: "conversation",
		scope: {
			viewer: t,
			communityOrigin: r
		},
		channelId: e.channel,
		messageId: e.root,
		threadRootId: e.root
	}), W = !!_ && !m.readOnly, ke = (t, n = !1) => {
		let r = !!_?.pins[t.root], i = I(t), a = xe(t), s = V.has(t), c = se.has(h(t.channel, t.root)), l = a || M.working.has(h(t.channel, t.root)) ? [] : ve(t), u = l.length ? `Working in the background${l.map((e) => e.note).filter(Boolean).map((e) => `: ${e}`).join(";")}` : void 0, d = X(e).known(t.channel, t.root), f = M.working.get(h(t.channel, t.root)), p = f && `${f.agents.length === 1 ? "An agent is" : `${f.agents.length} agents are`} working${f.startedAt === void 0 ? "" : ` for ${Ot(f.startedAt, we)}`}`, g = `${o.get(t.channel) ?? "Conversation"} · ${kt(t.activeAt, we)}`;
		return /* @__PURE__ */ U.createElement("li", {
			key: `${t.channel} ${t.root}`,
			style: { listStyle: "none" }
		}, S === t.root ? /* @__PURE__ */ U.createElement("div", { style: {
			padding: "var(--space-1) var(--space-2)",
			paddingInlineStart: W ? tr : "var(--space-2)"
		} }, /* @__PURE__ */ U.createElement(ar, {
			title: t.title,
			onDone: (e) => e === void 0 ? C(void 0) : void me(t, e)
		})) : /* @__PURE__ */ U.createElement("div", {
			"data-row": "",
			"data-compact": n ? "" : void 0,
			onContextMenu: (e) => {
				j && !w && (e.preventDefault(), C(t.root));
			},
			style: {
				position: "relative",
				display: "flex",
				alignItems: "center",
				gap: "var(--space-2)",
				...!n && { paddingBlock: "var(--space-1)" },
				paddingInlineStart: W ? 0 : "var(--space-2)",
				paddingInlineEnd: "var(--space-1)",
				borderRadius: "var(--radius-control, 6px)"
			}
		}, /* @__PURE__ */ U.createElement("button", {
			type: "button",
			"aria-label": `Open ${t.title}`,
			"aria-busy": w === t.root || void 0,
			onClick: () => Oe(t),
			style: {
				position: "absolute",
				inset: 0,
				padding: 0,
				border: "none",
				borderRadius: "inherit",
				background: "transparent",
				cursor: "pointer"
			}
		}), W && /* @__PURE__ */ U.createElement("span", {
			"data-pin-on": r ? "" : void 0,
			"data-reveal": r ? void 0 : "",
			style: {
				position: "relative",
				display: "flex",
				flex: "none"
			}
		}, /* @__PURE__ */ U.createElement("button", {
			type: "button",
			"data-icon-btn": "",
			style: $,
			"aria-label": `${r ? "Unpin" : "Pin"} ${t.title}`,
			"aria-pressed": r,
			title: r ? "Unpin" : "Pin",
			onClick: () => m.mark(ct("pins", t, !r))
		}, r ? /* @__PURE__ */ U.createElement(qt, null) : /* @__PURE__ */ U.createElement(Kt, null))), /* @__PURE__ */ U.createElement("span", { style: {
			position: "relative",
			display: "flex",
			flexDirection: "column",
			minWidth: 0,
			flex: 1,
			pointerEvents: "none"
		} }, /* @__PURE__ */ U.createElement("span", { style: {
			display: "flex",
			alignItems: "center",
			gap: "var(--space-1)",
			minWidth: 0
		} }, /* @__PURE__ */ U.createElement("span", {
			className: "text-body",
			style: {
				...nr,
				color: i ? "var(--text-navigation-unread)" : "var(--text-navigation)",
				fontWeight: i ? "var(--type-weight-semibold, 600)" : void 0
			}
		}, t.title), s && /* @__PURE__ */ U.createElement("span", {
			role: "img",
			"aria-label": "Your turn: an agent replied and no one has answered since",
			title: "Your turn: an agent replied and no one has answered since",
			style: {
				flex: "none",
				display: "inline-flex",
				color: "var(--affordance-prominent-mark, #4a8cff)",
				pointerEvents: "auto",
				cursor: "pointer"
			},
			onClick: () => Oe(t)
		}, /* @__PURE__ */ U.createElement(an, { size: 14 })), c && /* @__PURE__ */ U.createElement("span", {
			className: "text-caption",
			title: "You have an unsent reply here",
			"aria-label": "Unsent reply",
			style: {
				flex: "none",
				fontStyle: "italic",
				color: "var(--text-subtle)"
			}
		}, "Draft"), u && /* @__PURE__ */ U.createElement("span", {
			role: "img",
			"aria-label": u,
			title: u,
			"data-background": "",
			style: {
				flex: "none",
				display: "inline-flex",
				color: "var(--text-subtle)",
				opacity: .6,
				pointerEvents: "auto",
				cursor: "pointer"
			},
			onClick: () => Oe(t)
		}, /* @__PURE__ */ U.createElement(sn, null)), i > 0 && /* @__PURE__ */ U.createElement("span", {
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
		}, i), j && /* @__PURE__ */ U.createElement("span", {
			"data-reveal": "",
			style: {
				flex: "none",
				pointerEvents: "auto",
				marginInlineStart: "var(--space-2)"
			}
		}, /* @__PURE__ */ U.createElement("button", {
			type: "button",
			"data-icon-btn": "",
			style: $,
			"aria-label": `Rename ${t.title}`,
			title: "Rename (or right-click the row)",
			disabled: !!w,
			onClick: () => C(t.root)
		}, /* @__PURE__ */ U.createElement(Gt, { size: 18 })))), /* @__PURE__ */ U.createElement("span", {
			className: "text-caption text-subtle",
			"data-meta-below": n ? "" : void 0,
			style: nr
		}, g)), /* @__PURE__ */ U.createElement("span", { style: {
			position: "relative",
			display: "flex",
			flex: "none"
		} }, /* @__PURE__ */ U.createElement("span", { "data-reveal": "" }, /* @__PURE__ */ U.createElement("button", {
			type: "button",
			"data-icon-btn": "",
			style: $,
			"aria-label": T === t.root ? `Link to ${t.title} copied` : `Copy link to ${t.title}`,
			title: T === t.root ? "Link copied" : "Copy link to thread",
			onClick: () => void De(t)
		}, T === t.root ? /* @__PURE__ */ U.createElement(tn, { size: 18 }) : /* @__PURE__ */ U.createElement(nn, { size: 18 }))), i > 0 && /* @__PURE__ */ U.createElement("span", { "data-reveal": "" }, /* @__PURE__ */ U.createElement("button", {
			type: "button",
			"data-icon-btn": "",
			style: $,
			"aria-label": `Mark ${t.title} read`,
			title: "Mark read",
			onClick: () => void Ee(t)
		}, /* @__PURE__ */ U.createElement(Xt, { size: 18 }))), W && /* @__PURE__ */ U.createElement("span", { "data-reveal": a ? void 0 : "" }, /* @__PURE__ */ U.createElement("button", {
			type: "button",
			"data-icon-btn": "",
			style: d ? $ : {
				...$,
				cursor: "default",
				opacity: .5
			},
			"aria-label": `${a ? "Reopen" : "Mark done"} ${t.title}`,
			"aria-pressed": a,
			title: d ? a ? "Reopen" : "Mark done" : "Loading the thread's replies…",
			disabled: !d,
			onClick: () => m.mark(ct("done", t, !a, N(t.channel, t.root)))
		}, a ? /* @__PURE__ */ U.createElement(Yt, { size: 18 }) : /* @__PURE__ */ U.createElement(Jt, { size: 18 })))), n && /* @__PURE__ */ U.createElement("span", {
			className: "text-caption text-subtle",
			"data-meta-inline": "",
			style: {
				...nr,
				position: "relative",
				pointerEvents: "none",
				maxWidth: "45%"
			}
		}, g), f && /* @__PURE__ */ U.createElement("span", {
			className: "text-caption",
			role: "img",
			"aria-label": p,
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
		}, /* @__PURE__ */ U.createElement(sn, null), f.startedAt !== void 0 && Ot(f.startedAt, we))));
	}, [Ae, G] = U.useState(!l);
	U.useEffect(() => {
		if (!Ae) return;
		let e = setTimeout(() => G(!1), Qn);
		return () => clearTimeout(e);
	}, [Ae]);
	let K = (!P || !m.settled || Ae && !p) && !fe, q = Je(Se, _ ?? {
		pins: {},
		done: {}
	}, I, L), J = Ye(q.pinned, (e) => e.root === S || I(e) > 0 || M.working.has(h(e.channel, e.root))), je = O ? q.pinned : J.shown, Me = J.hidden > 0 || O && q.pinned.length > 11, Pe = W ? tr : "var(--space-2)", Fe = (e, t, n = !1) => /* @__PURE__ */ U.createElement("ul", {
		"aria-label": e,
		style: {
			margin: 0,
			padding: 0
		}
	}, t.map((e) => ke(e, n)));
	return /* @__PURE__ */ U.createElement(U.Fragment, null, /* @__PURE__ */ U.createElement(ir, {
		onRefresh: pe,
		filter: A && (P?.length || b.length) ? /* @__PURE__ */ U.createElement(U.Fragment, null, /* @__PURE__ */ U.createElement(Vn, {
			value: b,
			choices: H,
			onChange: de
		}), (V.size > 0 || k) && /* @__PURE__ */ U.createElement(or, {
			on: k,
			count: V.size,
			onChange: le
		})) : void 0
	}), A ? /* @__PURE__ */ U.createElement(U.Fragment, null, fe && /* @__PURE__ */ U.createElement("p", {
		role: "alert",
		className: "text-body-sm",
		style: {
			margin: 0,
			padding: Q
		}
	}, fe), m.readOnly && /* @__PURE__ */ U.createElement("p", {
		className: "text-body-sm text-subtle",
		style: {
			margin: 0,
			padding: Q
		}
	}, m.readOnly, " Pins and done are hidden until then."), /* @__PURE__ */ U.createElement("div", {
		"data-threads-list": "",
		style: {
			flex: 1,
			minHeight: 0,
			overflow: "auto",
			padding: Q
		},
		"aria-busy": K || void 0
	}, K ? /* @__PURE__ */ U.createElement("p", {
		className: "text-body text-subtle",
		role: "status",
		style: { margin: 0 }
	}, "Loading threads…") : P ? Se.length === 0 ? /* @__PURE__ */ U.createElement("div", { style: {
		textAlign: "center",
		padding: "var(--space-panel-inset, 1rem)"
	} }, /* @__PURE__ */ U.createElement("p", {
		className: "text-body",
		style: { margin: 0 }
	}, k && B.length ? "Nothing waiting on you" : P.length ? "No named threads here" : "No named threads"), /* @__PURE__ */ U.createElement("p", { className: "text-body-sm text-subtle" }, k && B.length ? "Every thread an agent answered has a reply since, or is done." : P.length ? "Choose All channels to see every named thread." : `Threads appear here once someone names them: ${a}, or ask an agent.`)) : /* @__PURE__ */ U.createElement(U.Fragment, null, q.pinned.length > 0 && Fe("Pinned threads", je, !0), Me && /* @__PURE__ */ U.createElement("button", {
		type: "button",
		className: "text-body-sm",
		"aria-expanded": O,
		onClick: ue,
		style: {
			...$,
			width: "auto",
			gap: "var(--space-1)",
			padding: "0 var(--space-2)",
			marginInlineStart: W ? er : 0
		}
	}, O ? /* @__PURE__ */ U.createElement($t, null) : /* @__PURE__ */ U.createElement(Qt, null), O ? "Fewer pinned" : `${J.hidden} more pinned`), q.pinned.length > 0 && q.active.length > 0 && /* @__PURE__ */ U.createElement("hr", { style: {
		border: "none",
		borderTop: "1px solid var(--border-color-standard, rgba(127,127,127,.25))",
		margin: "var(--space-2) var(--space-2)",
		marginInlineStart: Pe
	} }), Fe("Named threads", q.active), q.done.length > 0 && /* @__PURE__ */ U.createElement("section", { "aria-label": "Done threads" }, /* @__PURE__ */ U.createElement("button", {
		type: "button",
		"aria-expanded": te,
		onClick: () => ne((e) => !e),
		style: {
			...$,
			width: "auto",
			gap: "var(--space-1)",
			padding: "0 var(--space-2)"
		}
	}, te ? /* @__PURE__ */ U.createElement($t, null) : /* @__PURE__ */ U.createElement(Qt, null), "Done (", q.done.length, ")"), te && Fe("Done threads", q.done))) : null, c.partial && /* @__PURE__ */ U.createElement("p", {
		className: "text-caption text-subtle",
		style: { margin: 0 }
	}, "Showing the most recently titled threads."))) : /* @__PURE__ */ U.createElement("p", {
		className: "text-body text-subtle",
		style: {
			margin: 0,
			padding: Q
		}
	}, "This community connection can't read thread titles."));
}
function cr({ relay: e }) {
	let t = At(e);
	return t.status === "ready" ? /* @__PURE__ */ U.createElement(lr, { session: t.session }) : null;
}
function lr({ session: e }) {
	let { titles: t } = jt(e), { unread: n, working: r } = Ht(e, U.useMemo(() => [...new Set([...t?.values() ?? []].map((e) => e.channel))], [t]));
	if (!t) return null;
	let i = [...r.keys()].filter((e) => t.has(e)).length, a = [...n.keys()].filter((e) => t.has(e)).length;
	return i ? /* @__PURE__ */ U.createElement("span", {
		className: "text-caption",
		role: "img",
		"aria-label": a ? `Agents working in ${i} named ${i === 1 ? "thread" : "threads"}, ${a} unread` : `Agents working in ${i} named ${i === 1 ? "thread" : "threads"}`,
		style: {
			display: "inline-flex",
			alignItems: "center",
			gap: "var(--space-1)",
			color: "var(--text-subtle)"
		}
	}, /* @__PURE__ */ U.createElement(sn, null), i, a ? /* @__PURE__ */ U.createElement("span", {
		"aria-hidden": "true",
		style: ur
	}) : null) : a ? /* @__PURE__ */ U.createElement("span", {
		role: "img",
		"aria-label": `${a} unread named ${a === 1 ? "thread" : "threads"}`,
		style: ur
	}) : null;
}
var ur = {
	display: "block",
	flex: "none",
	width: "0.375rem",
	height: "0.375rem",
	borderRadius: "50%",
	background: "var(--affordance-prominent-mark)"
}, dr = "jhedlund.threads", fr = [
	"react",
	"pages",
	"relay",
	"navigation",
	"shortcuts",
	"conversation",
	"agents"
];
function pr(e) {
	Oe(e.react);
	let { relay: t, navigation: n } = e;
	e.effect(() => je), e.effect(() => st), e.effect(() => bt), e.effect(() => z), e.effect(() => {
		let e, n, r = () => {
			let r = t.snapshot();
			r.status === "ready" && r.session !== e && (n?.(), e = r.session, n = ge(e).subscribe(() => {}));
		}, i = t.subscribe(r);
		return r(), () => {
			i(), n?.();
		};
	});
	let r = e.agents.snapshot?.bind(e.agents);
	r && (_t(() => r().agents.map((e) => e.pubkey)), e.effect(() => () => _t(() => []))), e.effect(() => {
		let e = document.createElement("style");
		return e.dataset.plugin = dr, e.textContent = cn, document.head.append(e), () => e.remove();
	});
	let i = e.conversation.registerThreadLabel?.({
		id: "thread-title",
		title: "Thread name",
		label: (e, t, n) => Y(e).get(t, n)?.title,
		subscribe: (e, t) => Y(e).subscribe(t),
		rename: {
			label: "Rename thread",
			note: "Everyone in this channel sees this name.",
			save: (e, t, n, r) => _n(e, t, n, r)
		}
	}), a = !!i && i.renames === !0, o = xn(e.reflect.get("sidebarSections"), {
		id: "threads",
		title: "Threads",
		header: !1,
		component: Cn({ relay: t })
	});
	e.pages.register({
		id: "threads",
		title: "Threads",
		...o,
		icon: bn,
		badge: () => /* @__PURE__ */ U.createElement(cr, { relay: t }),
		component: () => /* @__PURE__ */ U.createElement(rr, {
			relay: t,
			navigation: n,
			renameHint: a ? "right-click a thread's tab and choose Rename thread" : "use Name thread… in a message's menu"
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
				pluginId: dr,
				pageId: "threads"
			});
		}
	}), e.conversation.registerAccessory({
		id: "thread-title",
		title: "Thread name",
		placement: "message",
		component: mn
	}), e.conversation.registerAccessory({
		id: "thread-marks",
		title: "Thread pin and done",
		placement: "composer",
		component: ln
	}), a || e.conversation.registerMessageAction({
		id: "name-thread",
		title: "Name thread…",
		icon: Wt,
		matches: (e) => !!e.channelId,
		component: vn
	}), e.agents.addTool({
		name: ve,
		description: ye,
		inputSchema: be,
		call: Ce
	}), e.agents.addTool({
		name: we,
		description: Te,
		inputSchema: Ee,
		call: De
	}), e.agents.addInstructions({
		id: "name-threads",
		text: B
	});
	let { agents: s } = e;
	if (s.wake && s.snapshot) {
		let n = s.snapshot.bind(s), r = On({
			since: Math.floor(Date.now() / 1e3) - 600,
			readRoot: An(t),
			readTitle: kn(t),
			agentKey: (e) => n().agents.find((t) => t.pubkey === e)?.key,
			wake: (e, n, r) => jn(s, Y(t.snapshot().session), e, {
				channel: n,
				root: r,
				text: Tn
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
export { pr as apply, fr as inject };
