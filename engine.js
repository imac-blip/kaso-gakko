// 假想學校 Ver.2.0 — 自律生成エンジン（クライアントサイドのみ／外部API不使用）
import {
  CONCEPTS, KINDS, PREFIXES, PREFIX_EN, MODIFIERS, MODIFIER_EN, DOMAINS,
  PHILOSOPHY, PHILOSOPHY_RAW, PURPOSE, PURPOSE_RAW, ADMISSION, LEARNING, PLACES,
  EVALUATION, GRADUATION, RULES, EXTINCTION, SUBJECT_SUFFIX, SUBJECTS, SLOT_LABELS,
} from './dict.js';

/* ---------- シードベースの乱数 ---------- */
export function hashStr(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  return h1 >>> 0;
}
export class RNG {
  constructor(seed) { this.s = seed >>> 0; }
  next() {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(n) { return Math.floor(this.next() * n); }
  pick(a) { return a[this.int(a.length)]; }
  chance(p) { return this.next() < p; }
  range(a, b) { return a + this.next() * (b - a); }
  weighted(items, w) {
    let sum = 0; for (const x of items) sum += w(x);
    let r = this.next() * sum;
    for (const x of items) { r -= w(x); if (r <= 0) return x; }
    return items[items.length - 1];
  }
}

/* ---------- 遺伝情報 ---------- */
const C = (ref) => (typeof ref === 'number' ? CONCEPTS[ref] : ref);
const clampI = (v, n) => (Number.isInteger(v) && v >= 0 && v < n ? v : 0);

function randomGenes(r) {
  const a = r.int(CONCEPTS.length);
  let b = r.int(CONCEPTS.length); if (b === a) b = (b + 7) % CONCEPTS.length;
  const subj = [];
  subj.push(-1 - r.int(SUBJECT_SUFFIX.length));
  if (r.chance(0.6)) subj.push(-100 - r.int(SUBJECT_SUFFIX.length));
  while (subj.length < 5) { const x = r.int(SUBJECTS.length); if (!subj.includes(x)) subj.push(x); }
  const rules = [];
  while (rules.length < 3) { const x = r.int(RULES.length); if (!rules.includes(x)) rules.push(x); }
  return {
    a, b, kind: r.int(KINDS.length), suf: r.int(4),
    nm: r.weighted([0, 1, 2, 3], (x) => [4, 2, 2, 2][x]),
    pfx: r.int(PREFIXES.length), mod: r.int(MODIFIERS.length),
    phil: r.int(PHILOSOPHY.length), purp: r.int(PURPOSE.length), adm: r.int(ADMISSION.length),
    learn: r.int(LEARNING.length), ev: r.int(EVALUATION.length), grad: r.int(GRADUATION.length),
    place: r.int(PLACES.length), n: 2 + r.int(98), subj, rules, R: null, rp: 0, rq: 0,
  };
}
const cloneG = (g) => ({ ...g, a: typeof g.a === 'object' ? { ...g.a } : g.a, b: typeof g.b === 'object' ? { ...g.b } : g.b, subj: [...g.subj], rules: [...g.rules] });
const sameRef = (x, y) => (typeof x === 'number' ? x === y : typeof y === 'object' && x.s === y.s);

/* ---------- テキスト生成（遺伝情報から決定的に） ---------- */
const cache = new Map();
function fill(tpl, v) { return tpl.replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? '')); }
function shortR(R) { return R.length > 36 ? R.slice(0, 35) + '…' : R; }

export function render(s) {
  const key = s.id;
  const hit = cache.get(key);
  if (hit && hit.g === s.g) return hit.t;
  const g = s.g, A = C(g.a), B = C(g.b), K = KINDS[g.kind];
  const suf = K.suf[g.suf % K.suf.length];
  let name, en;
  const Ae = A.e, Be = B.e, Ke = K.e;
  let nm = g.nm;
  if (nm === 1 && (A.s + B.s).length > 6) nm = 3;
  if (nm === 3 && MODIFIERS[g.mod] === '中心' && A.s.length < 3) nm = 2;
  if (nm === 0) { name = A.s + suf; en = `${Ae} ${Ke}`; }
  else if (nm === 1) { name = A.s + B.s + suf; en = `${Ke} of ${Ae} and ${Be}`; }
  else if (nm === 2) { name = PREFIXES[g.pfx] + A.s + suf; en = `${PREFIX_EN[g.pfx]}${Ae} ${Ke}`; }
  else { name = A.s + MODIFIERS[g.mod] + suf; en = `${Ke} of ${Ae} ${MODIFIER_EN[g.mod]}`; }
  const v = {
    A: A.i, B: B.i, Aa: A.a, Ba: B.a, As: A.s, Bs: B.s, P: PLACES[g.place], N: g.n,
    D: DOMAINS[A.d ?? 0], KA: K.age, R: g.R ? shortR(g.R) : '',
  };
  const subjText = (x) => (x >= 0 ? SUBJECTS[x % SUBJECTS.length]
    : x > -100 ? A.s + SUBJECT_SUFFIX[(-1 - x) % SUBJECT_SUFFIX.length]
      : B.s + SUBJECT_SUFFIX[(-100 - x) % SUBJECT_SUFFIX.length]);
  const t = {
    name, en, kind: K.l,
    phil: g.R && g.rp ? fill(PHILOSOPHY_RAW[g.phil % PHILOSOPHY_RAW.length], v) : fill(PHILOSOPHY[g.phil], v),
    purp: g.R && g.rq ? fill(PURPOSE_RAW[g.purp % PURPOSE_RAW.length], v) : fill(PURPOSE[g.purp], v),
    adm: fill(ADMISSION[g.adm], v), learn: fill(LEARNING[g.learn], v),
    ev: fill(EVALUATION[g.ev], v), grad: fill(GRADUATION[g.grad], v),
    subj: [...new Set(g.subj.map(subjText))], rules: g.rules.map((x) => fill(RULES[x], v)),
    xr: s.xr != null ? fill(EXTINCTION[s.xr], v) : null,
    concepts: [A.s, B.s],
  };
  cache.set(key, { g: s.g, t });
  if (cache.size > 1500) cache.delete(cache.keys().next().value);
  return t;
}
export function slotText(s, slot) {
  const t = render(s);
  return { a: t.concepts[0], b: t.concepts[1], kind: t.kind, pfx: t.name, mod: t.name, phil: t.phil, purp: t.purp, adm: t.adm, learn: t.learn, ev: t.ev, grad: t.grad, subj: t.subj.join('、'), rules: t.rules.join(' / '), place: '' }[slot];
}

/* ---------- 世界 ---------- */
export const ALIVE_CAP = 90;
export const MAX_RECORDS = 800;

export function newWorld(now, seedStr) {
  const seed = hashStr(seedStr || String(now) + Math.random());
  return {
    v: 2, seed, rs: seed, created: now, last: now, seq: 0,
    c: { total: 0, nat: 0, human: 0, mut: 0, cross: 0, ext: 0, reb: 0, share: 0 },
    schools: [], seeds: [], focus: [],
  };
}

export class Engine {
  constructor(world) {
    this.w = world;
    this.r = new RNG(world.rs);
    this.map = new Map();
    this.kids = new Map();
    for (const s of world.schools) this._index(s);
  }
  _index(s) {
    this.map.set(s.id, s);
    for (const p of s.p) { if (!this.kids.has(p)) this.kids.set(p, []); this.kids.get(p).push(s.id); }
  }
  sync() { this.w.rs = this.r.s; }
  get alive() { return this.w.schools.filter((s) => s.al); }
  get extinct() { return this.w.schools.filter((s) => !s.al); }
  generation() { let g = 0; for (const s of this.w.schools) if (s.al && s.gen > g) g = s.gen; return g; }
  children(id) { return this.kids.get(id) || []; }
  get(id) { return this.map.get(id); }

  _newId() {
    this.w.seq++;
    return 'VS-' + this.w.seq.toString(36).toUpperCase().padStart(5, '0') + '-' + this.r.int(4096).toString(16).toUpperCase().padStart(3, '0');
  }
  _mr(parents) {
    if (!parents.length) return Math.round(this.r.range(0.05, 0.35) * 100) / 100;
    const m = parents.reduce((x, p) => x + p.mr, 0) / parents.length;
    return Math.round(Math.min(0.6, Math.max(0.02, m + this.r.range(-0.05, 0.06))) * 100) / 100;
  }
  _pickParent(exclude) {
    const al = this.alive.filter((s) => s !== exclude);
    if (!al.length) return null;
    const focus = this.w.focus.map((id) => this.map.get(id)).filter((s) => s && s.al && s !== exclude);
    if (focus.length) { this.w.focus = this.w.focus.filter((id) => id !== focus[0].id); return focus[0]; }
    const newest = al.length ? al[al.length - 1].t : 0, oldest = al[0].t;
    const span = Math.max(1, newest - oldest);
    return this.r.weighted(al, (s) => 1 + (s.hs.length ? 1.4 : 0) + (s.sh ? 1.5 : 0) + 1.5 * ((s.t - oldest) / span));
  }
  _mutateSlots(g, count) {
    const slots = ['a', 'b', 'kind', 'nm', 'phil', 'purp', 'adm', 'learn', 'ev', 'grad', 'subj', 'rules', 'place'];
    const changed = [];
    for (let i = 0; i < count; i++) {
      const slot = this.r.pick(slots);
      switch (slot) {
        case 'a': case 'b': {
          let x = this.r.int(CONCEPTS.length);
          if (sameRef(g[slot === 'a' ? 'b' : 'a'], x)) x = (x + 1) % CONCEPTS.length;
          g[slot] = x; break;
        }
        case 'kind': g.kind = this.r.int(KINDS.length); g.suf = this.r.int(4); break;
        case 'nm': g.nm = this.r.int(4); g.pfx = this.r.int(PREFIXES.length); g.mod = this.r.int(MODIFIERS.length); break;
        case 'phil': g.phil = this.r.int(PHILOSOPHY.length); if (g.R && this.r.chance(0.5)) g.rp = g.rp ? 0 : 1; break;
        case 'purp': g.purp = this.r.int(PURPOSE.length); if (g.R && this.r.chance(0.4)) g.rq = g.rq ? 0 : 1; break;
        case 'adm': g.adm = this.r.int(ADMISSION.length); break;
        case 'learn': g.learn = this.r.int(LEARNING.length); break;
        case 'ev': g.ev = this.r.int(EVALUATION.length); break;
        case 'grad': g.grad = this.r.int(GRADUATION.length); break;
        case 'subj': g.subj[this.r.int(g.subj.length)] = this.r.chance(0.3) ? -1 - this.r.int(SUBJECT_SUFFIX.length) : this.r.int(SUBJECTS.length); break;
        case 'rules': g.rules[this.r.int(g.rules.length)] = this.r.int(RULES.length); break;
        case 'place': g.place = this.r.int(PLACES.length); g.n = 2 + this.r.int(98); break;
      }
      changed.push(slot === 'nm' ? 'pfx' : slot);
    }
    return [...new Set(changed)];
  }
  _make(o, g, parents, t, extra = {}) {
    const gen = parents.length ? Math.max(...parents.map((p) => p.gen)) + 1 : 1;
    const hs = [...new Set(parents.flatMap((p) => p.hs))].slice(0, 4);
    return { id: this._newId(), g, o, gen, p: parents.map((p) => p.id), t, al: 1, mr: this._mr(parents), hs, ...extra };
  }

  /* --- 6つの生命活動 --- */
  natural(t) {
    const s = this._make('N', randomGenes(this.r), [], t);
    return { type: 'N', school: s, parents: [] };
  }
  mutation(t, parent) {
    parent = parent || this._pickParent();
    if (!parent) return this.natural(t);
    const g = cloneG(parent.g);
    const nameSlot = this.r.pick(['a', 'b', 'nm']);
    const before = {};
    const pre = { ...parent, g: parent.g };
    const changed = this._mutateSlots(g, 1);
    if (!changed.some((c) => c === 'a' || c === 'b' || c === 'pfx')) {
      if (nameSlot === 'nm') { g.nm = (g.nm + 1 + this.r.int(3)) % 4; g.pfx = this.r.int(PREFIXES.length); g.mod = this.r.int(MODIFIERS.length); changed.push('pfx'); }
      else { g[nameSlot] = this.r.int(CONCEPTS.length); changed.push(nameSlot); }
    }
    const extraCount = (this.r.chance(parent.mr) ? 1 : 0) + (this.r.chance(parent.mr / 2) ? 1 : 0);
    if (extraCount) changed.push(...this._mutateSlots(g, extraCount));
    const s = this._make('M', g, [parent], t);
    const key = changed.find((c) => !['a', 'b', 'pfx', 'mod', 'kind', 'place'].includes(c)) || changed[0];
    before.slot = key; before.from = slotText(pre, key); before.to = slotText(s, key);
    return { type: 'M', school: s, parents: [parent], changed: [...new Set(changed)], diff: before };
  }
  crossover(t, p1, p2) {
    p1 = p1 || this._pickParent();
    p2 = p2 || this._pickParent(p1);
    if (!p1 || !p2) return this.natural(t);
    const g = cloneG(p1.g), h = p2.g;
    g.b = typeof h.a === 'object' ? { ...h.a } : h.a;
    if (sameRef(g.a, g.b)) g.b = typeof h.b === 'object' ? { ...h.b } : h.b;
    for (const k of ['kind', 'phil', 'purp', 'adm', 'learn', 'ev', 'grad', 'place']) if (this.r.chance(0.5)) g[k] = h[k];
    g.nm = this.r.chance(0.55) ? 1 : this.r.int(4);
    g.subj = [...g.subj.slice(0, 3), ...h.subj.slice(0, 2)];
    g.rules = [g.rules[0], h.rules[1], this.r.chance(0.5) ? g.rules[2] : h.rules[2]];
    if (!g.R && h.R) { g.R = h.R; g.rp = h.rp; g.rq = h.rq; }
    if (this.r.chance(0.35)) this._mutateSlots(g, 1);
    const s = this._make('X', g, [p1, p2], t);
    return { type: 'X', school: s, parents: [p1, p2] };
  }
  rebirth(t) {
    const ex = this.extinct;
    if (!ex.length) return this.mutation(t);
    const dead = this.r.pick(ex.slice(-200));
    const other = this._pickParent() || null;
    const g = cloneG(dead.g);
    if (other) { g.b = typeof other.g.a === 'object' ? { ...other.g.a } : other.g.a; g.phil = other.g.phil; g.learn = other.g.learn; }
    else g.b = this.r.int(CONCEPTS.length);
    if (sameRef(g.a, g.b)) g.b = (this.r.int(CONCEPTS.length));
    g.nm = 2; g.pfx = this.r.pick([13, 4, 14, 2]); // 再・新・名もなき・反
    this._mutateSlots(g, 1);
    const parents = other ? [dead, other] : [dead];
    const s = this._make('R', g, parents, t);
    return { type: 'R', school: s, parents, revived: dead };
  }
  extinction(t, target) {
    const al = this.alive;
    if (al.length < 6 && !target) return null;
    const now = t;
    target = target || this.r.weighted(al, (s) => (1 + (now - s.t) / 3.6e6) * (0.5 + s.mr) * (s.hs.length ? 0.45 : 1) * (s.sh ? 0.4 : 1));
    return { type: 'E', school: target, reason: this.r.int(EXTINCTION.length) };
  }

  /* --- 人間による介入 --- */
  analyze(text) {
    const norm = sanitize(text);
    const hits = [];
    CONCEPTS.forEach((c, i) => {
      let pos = Infinity;
      for (const k of c.k) { const p = norm.indexOf(k); if (p >= 0 && p < pos) pos = p; }
      if (pos < Infinity) hits.push({ i, pos });
    });
    hits.sort((x, y) => x.pos - y.pos);
    const concepts = hits.slice(0, 3).map((h) => h.i);
    const core = norm
      .replace(/^(こんな|そんな|あんな)/, '')
      .replace(/[。．！!？?…\.〜~]+$/g, '')
      .replace(/(があったらいいな|があったら|がほしい|が欲しい|がいい|があればいい|をつくりたい|を作りたい)$/, '')
      .replace(/(のような|みたいな|という)?(学校|学園|学院|大学|幼稚園|保育園|塾|研究所|学び舎)$/, '')
      .trim() || norm;
    let custom = null;
    if (concepts.length < 2) {
      const kanji = (core.match(/[一-鿿々]{2,}/g) || []).filter((w) => !concepts.some((ci) => CONCEPTS[ci].k.some((k) => w.includes(k) || k.includes(w))));
      const kata = core.match(/[゠-ヿ]{2,}/g) || [];
      const word = (kanji[0] || kata[0] || core.replace(/[^぀-ヿ一-鿿]/g, '').slice(0, 4) || '無題').slice(0, 4);
      const verbish = /[るうくすつぬむぶぐ]$/.test(core) && core.length <= 30;
      custom = { s: word, e: 'the Unwritten', d: 8, i: core.length <= 22 ? `「${core}」という発想` : `「${word}」`, a: verbish ? core : `「${core.slice(0, 24)}」を実践する` };
    }
    return { text: norm, core, concepts, custom };
  }
  prepareHuman(seed, t) {
    const an = this.analyze(seed.text);
    const al = this.alive;
    let partner = null;
    if (al.length) {
      const share = al.filter((s) => an.concepts.some((ci) => sameRef(s.g.a, ci) || sameRef(s.g.b, ci)));
      partner = share.length ? this.r.pick(share) : this._pickParent();
    }
    const g = partner ? cloneG(partner.g) : randomGenes(this.r);
    if (partner) for (const k of ['kind', 'adm', 'ev', 'grad', 'place']) if (this.r.chance(0.5)) g[k] = this.r.int({ kind: KINDS.length, adm: ADMISSION.length, ev: EVALUATION.length, grad: GRADUATION.length, place: PLACES.length }[k]);
    const refs = [...an.concepts];
    if (an.custom) refs.push(an.custom);
    g.a = refs[0];
    g.b = refs[1] ?? (partner ? (typeof partner.g.a === 'object' ? { ...partner.g.a } : partner.g.a) : this.r.int(CONCEPTS.length));
    if (sameRef(g.a, g.b)) g.b = (typeof g.a === 'number' ? (g.a + 11) : 0) % CONCEPTS.length;
    g.R = an.text; g.rp = 1; g.rq = this.r.chance(0.5) ? 1 : 0;
    g.phil = this.r.int(PHILOSOPHY_RAW.length); g.purp = this.r.int(PURPOSE_RAW.length);
    g.nm = this.r.weighted([0, 1, 2, 3], (x) => [3, 3, 2, 2][x]);
    g.subj[0] = -1 - this.r.int(SUBJECT_SUFFIX.length);
    const changed = this._mutateSlots(g, 1).filter((x) => !['a', 'b'].includes(x));
    seed.concepts = refs.map((r) => C(r).s);
    seed.partner = partner ? partner.id : null;
    return { analysis: an, partner, genes: g, changed };
  }
  human(t, seed, prep) {
    const parents = prep.partner && this.map.get(prep.partner.id) ? [prep.partner] : [];
    const s = this._make('H', prep.genes, parents, t);
    s.hs = [seed.id, ...s.hs.filter((x) => x !== seed.id)].slice(0, 4);
    if (seed.nick) s.nk = seed.nick;
    return { type: 'H', school: s, parents, seed };
  }

  /* --- 確定（世界への書き込み） --- */
  commit(ev) {
    const c = this.w.c;
    if (ev.type === 'E') {
      const s = ev.school; if (!s.al) return ev;
      s.al = 0; s.xt = ev.t ?? s.t; s.xr = ev.reason; cache.delete(s.id);
      c.ext++;
      for (const sid of s.hs) { const sd = this._seed(sid); if (sd) sd.st.ext++; }
      return ev;
    }
    const s = ev.school;
    this.w.schools.push(s); this._index(s);
    c.total++;
    if (ev.type === 'N') c.nat++; else if (ev.type === 'H') c.human++; else if (ev.type === 'M') c.mut++;
    else if (ev.type === 'X') c.cross++; else if (ev.type === 'R') c.reb++;
    for (const sid of s.hs) {
      const sd = this._seed(sid); if (!sd) continue;
      if (ev.type === 'H' && sd.id === ev.seed?.id) { sd.first = s.id; sd.g0 = s.gen; sd.st.depth = 1; continue; }
      sd.st.desc++;
      if (ev.type === 'M') sd.st.mut++; else if (ev.type === 'X') sd.st.cross++; else if (ev.type === 'R') sd.st.reb++;
      sd.st.depth = Math.max(sd.st.depth, s.gen - (sd.g0 ?? s.gen) + 1);
    }
    this.prune();
    return ev;
  }
  _seed(id) { return this.w.seeds.find((x) => x.id === id); }

  /* --- 一回の生命サイクル（誕生1件 ＋ 確率的な絶滅） --- */
  planBirth(t, forcedType) {
    const al = this.alive.length, ex = this.extinct.length;
    let type = forcedType;
    if (!type) {
      if (al < 4) type = 'N';
      else type = this.r.weighted(['N', 'M', 'X', 'R'], (x) => ({ N: 0.4, M: 0.27, X: 0.22, R: ex > 3 ? 0.08 : 0 })[x]);
    }
    const ev = type === 'M' ? this.mutation(t) : type === 'X' ? this.crossover(t) : type === 'R' ? this.rebirth(t) : this.natural(t);
    ev.t = t;
    return ev;
  }
  planExtinctions(t) {
    const al = this.alive.length;
    const out = [];
    const p = 0.1 + 0.75 * Math.pow(al / ALIVE_CAP, 3);
    if (this.r.chance(Math.min(0.95, p))) { const e = this.extinction(t); if (e) { e.t = t; out.push(e); } }
    if (al > ALIVE_CAP * 1.15) { const e = this.extinction(t); if (e && !out.some((x) => x.school === e.school)) { e.t = t; out.push(e); } }
    return out;
  }

  /* --- 記録の整理（系譜と累計は維持） --- */
  prune() {
    const sc = this.w.schools;
    if (sc.length <= MAX_RECORDS) return [];
    const protectedIds = new Set(this.w.seeds.map((s) => s.first).filter(Boolean));
    const removed = [];
    const isLeaf = (s) => !(this.kids.get(s.id) || []).some((k) => this.map.has(k));
    let over = sc.length - MAX_RECORDS + 40;
    for (const pass of [0, 1]) {
      for (let i = 0; i < sc.length && over > 0; i++) {
        const s = sc[i];
        if (s.al || protectedIds.has(s.id)) continue;
        if (pass === 0 && (!isLeaf(s) || s.hs.length)) continue;
        removed.push(s.id); over--;
      }
    }
    const rm = new Set(removed);
    this.w.schools = sc.filter((s) => !rm.has(s.id));
    for (const id of rm) { this.map.delete(id); cache.delete(id); }
    return removed;
  }

  /* --- 不在期間のシミュレーション（計算量に上限） --- */
  simulate(from, to, interval, cap) {
    const span = to - from;
    let n = Math.floor(span / interval);
    const compressed = n > cap;
    n = Math.min(n, cap);
    const sum = { births: 0, N: 0, M: 0, X: 0, R: 0, E: 0, compressed, span, log: [] };
    for (let i = 0; i < n; i++) {
      const t = Math.round(from + ((i + 1) / (n + 1)) * span);
      const ev = this.commit(this.planBirth(t));
      sum.births++; sum[ev.type]++;
      for (const e of this.planExtinctions(t)) { this.commit(e); sum.E++; if (sum.log.length < 400) sum.log.push(e); }
      if (sum.log.length < 400) sum.log.push(ev);
    }
    this.sync();
    return sum;
  }

  /* --- 共有から届いた学校の受け入れ --- */
  adopt(rec) {
    if (this.map.has(rec.id)) return this.map.get(rec.id);
    const s = { ...rec, al: 1, sh: 1, hs: [], t: rec.t || Date.now() };
    s.p = s.p.filter((id) => this.map.has(id));
    this.w.schools.push(s); this._index(s);
    this.w.c.share++;
    this.w.focus.push(s.id, s.id);
    return s;
  }
}

/* ---------- 入力の安全な処理 ---------- */
export const MAX_INPUT = 120;
export function sanitize(text) {
  return String(text || '').normalize('NFKC').replace(/[\u0000-\u001F\u007F<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_INPUT);
}

/* ---------- 共有URL ---------- */
function b64e(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = ''; bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64d(str) {
  const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}
export function encodeSchool(s) {
  return '1.' + b64e(JSON.stringify({ i: s.id, g: s.g, o: s.o, n: s.gen, p: s.p.slice(0, 3), t: s.t, m: s.mr, x: s.al ? 0 : 1, r: s.xr ?? null }));
}
function validRef(x) {
  if (typeof x === 'number') return clampI(x, CONCEPTS.length);
  if (x && typeof x === 'object') {
    const str = (v, n) => sanitize(typeof v === 'string' ? v : '').slice(0, n);
    return { s: str(x.s, 4) || '無題', e: 'the Unwritten', d: 8, i: str(x.i, 60) || '名もなき発想', a: str(x.a, 60) || '学ぶ' };
  }
  return 0;
}
export function decodeSchool(code) {
  try {
    if (!code || code.length > 4000 || !code.startsWith('1.')) return null;
    const o = JSON.parse(b64d(code.slice(2)));
    const g0 = o.g || {};
    const arr = (a, n, len, lo) => (Array.isArray(a) ? a.slice(0, len).map((x) => (Number.isInteger(x) && x >= lo && x < n ? x : 0)) : []);
    const g = {
      a: validRef(g0.a), b: validRef(g0.b), kind: clampI(g0.kind, KINDS.length), suf: clampI(g0.suf, 4), nm: clampI(g0.nm, 4),
      pfx: clampI(g0.pfx, PREFIXES.length), mod: clampI(g0.mod, MODIFIERS.length), phil: clampI(g0.phil, PHILOSOPHY.length),
      purp: clampI(g0.purp, PURPOSE.length), adm: clampI(g0.adm, ADMISSION.length), learn: clampI(g0.learn, LEARNING.length),
      ev: clampI(g0.ev, EVALUATION.length), grad: clampI(g0.grad, GRADUATION.length), place: clampI(g0.place, PLACES.length),
      n: Number.isInteger(g0.n) ? Math.min(999, Math.max(1, g0.n)) : 7,
      subj: arr(g0.subj, SUBJECTS.length, 6, -112), rules: arr(g0.rules, RULES.length, 4, 0),
      R: g0.R ? sanitize(g0.R) : null, rp: g0.rp ? 1 : 0, rq: g0.rq ? 1 : 0,
    };
    if (!g.subj.length) g.subj = [0, 1, 2];
    if (!g.rules.length) g.rules = [0, 1, 2];
    const id = /^VS-[0-9A-Z]{1,8}-[0-9A-F]{3}$/.test(o.i) ? o.i : 'VS-EXT00-' + (hashStr(code) & 0xfff).toString(16).toUpperCase().padStart(3, '0');
    return {
      id, g, o: ['N', 'H', 'M', 'X', 'R'].includes(o.o) ? o.o : 'N', gen: Math.min(9999, Math.max(1, o.n | 0)),
      p: Array.isArray(o.p) ? o.p.filter((x) => typeof x === 'string' && /^VS-[0-9A-Z-]{1,16}$/.test(x)).slice(0, 3) : [],
      t: Number.isFinite(o.t) ? o.t : Date.now(), mr: Math.min(0.6, Math.max(0.02, Number(o.m) || 0.1)), hs: [],
    };
  } catch { return null; }
}
// 旧版互換：?seed= の値から同じ学校を再現する
export function schoolFromSeed(seedStr) {
  const r = new RNG(hashStr('legacy:' + seedStr));
  const id = 'VS-SEED-' + (hashStr(seedStr) & 0xfff).toString(16).toUpperCase().padStart(3, '0');
  return { id, g: randomGenes(r), o: 'N', gen: 1, p: [], t: Date.now(), mr: 0.12, hs: [] };
}
export { SLOT_LABELS };
