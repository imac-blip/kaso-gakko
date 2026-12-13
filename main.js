// 假想學校 Ver.2.0 — 観測端末
import { Engine, newWorld, render, encodeSchool, decodeSchool, schoolFromSeed, sanitize, MAX_INPUT, SLOT_LABELS } from './engine.js';
import { ORIGINS, PROCESS_STEPS } from './dict.js';
import { Universe } from './universe.js';
import { el, clock, stamp, uptime, span, originLabel, drawEmblem, drawLineage } from './views.js';

const KEY = 'kaso-gakko:v2:world';
const PREF = 'kaso-gakko:v2:prefs';
const BIRTH_MS = 8000;          // 観測中の誕生間隔
const STEP_MS = 860;            // 生成プロセス1段階の表示時間
const OFFLINE_SHORT = 120e3;    // 1時間未満の不在：2分に1校
const OFFLINE_LONG = 20 * 60e3; // 1時間以上の不在：20分に1校
const OFFLINE_CAP = 360;        // 再訪時に計算する誕生数の上限
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

/* ---------- 保存 ---------- */
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
};
const prefs = Object.assign({ nick: '', sound: false, motion: null }, store.get(PREF) || {});
const savePrefs = () => store.set(PREF, prefs);

function loadWorld(now) {
  const w = store.get(KEY);
  if (!w || w.v !== 2 || !Array.isArray(w.schools) || !w.c) return { world: newWorld(now), fresh: true };
  w.seeds = Array.isArray(w.seeds) ? w.seeds : []; w.focus = [];
  for (const s of w.seeds) s.st = Object.assign({ desc: 0, mut: 0, cross: 0, ext: 0, reb: 0, depth: 0 }, s.st || {});
  for (const s of w.schools) { s.hs = s.hs || []; s.p = s.p || []; }
  return { world: w, fresh: false };
}
let saveTimer = null;
function save(now = Date.now()) {
  clearTimeout(saveTimer); saveTimer = null;
  engine.sync(); world.last = now;
  if (!store.set(KEY, world)) { // 容量超過時は絶滅校の記録を整理して再試行（累計値と系譜の起点は維持）
    const keep = new Set(world.seeds.map((s) => s.first));
    world.schools = world.schools.filter((s, i) => s.al || keep.has(s.id) || i > world.schools.length - 300);
    engine.map = new Map(world.schools.map((s) => [s.id, s]));
    store.set(KEY, world);
  }
}
const saveSoon = () => { if (!saveTimer) saveTimer = setTimeout(save, 4000); };

/* ---------- 起動 ---------- */
const boot = Date.now();
const { world, fresh } = loadWorld(boot);
const engine = new Engine(world);
const reduceMQ = matchMedia('(prefers-reduced-motion: reduce)');
let reduced = prefs.motion ?? reduceMQ.matches;
let paused = false, pausedAt = 0, hiddenAt = 0;
let current = null, lastShown = null, lineageFocus = null, forced = null;
const humanQueue = [];
let cycleCount = 0;

const universe = new Universe($('#universe'), {
  reduced,
  onSelect: (id) => openDetail(id),
  onView: (v, n) => { $('#uCoord').textContent = `ZOOM ${v.k.toFixed(2)} · NODES ${n}`; },
});

/* ---------- ログ ---------- */
const logEl = $('#log'), tickEl = $('#ticker'), seedLogEl = $('#seedLog');
function log(tag, msg, t = Date.now(), target = 'main') {
  const li = el('li', { class: `fresh k-${tag}` });
  li.append(el('span', { class: 't' }, clock(t)), el('span', { class: 'k' }, `[${tag}]`), el('span', { class: 'm' }, msg));
  const box = target === 'seed' ? seedLogEl : logEl;
  box.prepend(li);
  while (box.children.length > (target === 'seed' ? 40 : 90)) box.lastChild.remove();
  if (target === 'main') {
    const tl = el('li', {}, `${clock(t)} [${tag}] ${msg}`);
    tickEl.prepend(tl); while (tickEl.children.length > 4) tickEl.lastChild.remove();
  }
}
const q = (s) => `「${render(s).name}」`;
function describe(ev) {
  const s = ev.school;
  switch (ev.type) {
    case 'N': return ['GENESIS', `新たな教育機関が発生しました ${q(s)}（${render(s).kind}）`];
    case 'M': return ['MUTATION', `${SLOT_LABELS[ev.diff?.slot] || '教育理念'}に変異を検出 ${q(ev.parents[0])} → ${q(s)}`];
    case 'X': return ['CROSSOVER', `2つの教育思想が融合 ${q(ev.parents[0])} × ${q(ev.parents[1])} → ${q(s)}`];
    case 'R': return ['REBIRTH', `消滅した教育思想が再構築されました ${q(ev.revived)} → ${q(s)}`];
    case 'H': return ['HUMAN', `新たな学校の発生を確認 ${q(s)} ← 「${ev.seed.text.slice(0, 24)}${ev.seed.text.length > 24 ? '…' : ''}」`];
    case 'E': return ['EXTINCTION', `学校の活動停止を確認 ${q(s)}：${render(s).xr}`];
  }
  return ['SYSTEM', ''];
}

/* ---------- 観測データ ---------- */
const statEls = {};
for (const d of $$('[data-stat]')) (statEls[d.dataset.stat] ||= []).push(d);
let lastStats = {};
function updateStats() {
  const c = world.c;
  const vals = {
    total: c.total, active: engine.alive.length, seeds: world.seeds.length, mut: c.mut, cross: c.cross, ext: c.ext, reb: c.reb, gen: engine.generation(),
  };
  for (const [k, v] of Object.entries(vals)) {
    const s = v.toLocaleString('en-US');
    for (const d of statEls[k] || []) {
      if (d.textContent !== s) { d.textContent = s; if (lastStats[k] != null && !reduced) { d.classList.add('bump'); setTimeout(() => d.classList.remove('bump'), 600); } }
    }
  }
  lastStats = vals;
  $('#statusLine').textContent = `SYSTEM ONLINE · GEN ${vals.gen} · ACTIVE ${vals.active}`;
}
function tickUptime() { const u = uptime(Date.now() - world.created); for (const d of statEls.uptime) d.textContent = u; }
setInterval(tickUptime, 1000);

/* ---------- 宇宙への反映 ---------- */
function affinityOf(s) {
  const t = render(s).concepts;
  const out = [];
  for (let i = world.schools.length - 2; i >= 0 && out.length < 2 && i > world.schools.length - 160; i--) {
    const o = world.schools[i]; if (o === s || s.p.includes(o.id)) continue;
    const ot = render(o).concepts; if (ot[0] === t[0] || ot[1] === t[0] || ot[0] === t[1]) out.push(o.id);
  }
  return out;
}
function toUniverse(ev) {
  if (ev.type === 'E') { universe.extinct(ev.school.id); return; }
  universe.add(ev.school, render(ev.school).name, ev.parents || [], affinityOf(ev.school));
}
function populateUniverse() {
  universe.batch = true;
  const recent = world.schools.slice(-universe.cap);
  for (const s of recent) universe.add(s, render(s).name, s.p.map((id) => engine.get(id)).filter(Boolean), []);
  universe.batch = false;
  universe.alpha = 1; for (let i = 0; i < 160; i++) universe._step();
}

/* ---------- 誕生中の学校（生成プロセス表示） ---------- */
const em = { name: $('#emName'), en: $('#emEn'), kind: $('#emKind'), phil: $('#emPhil'), id: $('#emId'), origin: $('#emOrigin'), steps: $('#emSteps'), pct: $('#emPct'), bar: $('#emBar'), emblem: $('#emEmblem') };
let typeTimer = null, stepTimers = [];
function clearProcess() { clearInterval(typeTimer); stepTimers.forEach(clearTimeout); stepTimers = []; }
function showEmerging(ev, onDone) {
  clearProcess();
  const s = ev.school, t = render(s), steps = PROCESS_STEPS[ev.type] || PROCESS_STEPS.N;
  em.origin.textContent = originLabel(ev.type);
  em.id.textContent = s.id;
  em.kind.textContent = `${t.kind} · GEN ${s.gen}`;
  em.en.textContent = ''; em.phil.textContent = ''; em.phil.style.opacity = 0;
  em.steps.replaceChildren(...steps.map((x) => el('li', {}, x)));
  drawEmblem(em.emblem, s, 0);
  const fin = () => {
    em.name.textContent = t.name; em.en.textContent = t.en; em.phil.textContent = t.phil; em.phil.style.opacity = 1;
    drawEmblem(em.emblem, s, 1);
    [...em.steps.children].forEach((li) => { li.className = 'on'; });
    em.pct.textContent = '100%'; em.bar.style.width = '100%';
    onDone();
  };
  if (reduced) { fin(); return; }
  em.name.textContent = '';
  const caret = el('span', { class: 'caret' });
  let i = 0;
  const per = Math.max(60, Math.min(220, (STEP_MS * 3.2) / t.name.length));
  typeTimer = setInterval(() => {
    i++; em.name.textContent = t.name.slice(0, i); em.name.append(caret);
    if (i >= t.name.length) { clearInterval(typeTimer); caret.remove(); em.en.textContent = t.en; }
  }, per);
  steps.forEach((_, k) => stepTimers.push(setTimeout(() => {
    [...em.steps.children].forEach((li, j) => { li.className = j < k ? 'on' : j === k ? 'now' : ''; });
    const p = Math.round(((k + 1) / steps.length) * 100);
    em.pct.textContent = String(p).padStart(3, '0') + '%'; em.bar.style.width = p + '%';
    drawEmblem(em.emblem, s, (k + 1) / steps.length);
    if (k === 1) { em.phil.textContent = t.phil; em.phil.style.opacity = 1; }
  }, k * STEP_MS)));
  stepTimers.push(setTimeout(fin, steps.length * STEP_MS));
}

/* ---------- 自律生成サイクル ---------- */
let cycleTimer = null, extTimer = null;
function planNext(now) {
  if (humanQueue.length && humanQueue[0].ready) {
    const h = humanQueue.shift();
    log('HUMAN', 'NEW SCHOOL EMERGING...', now); log('HUMAN', 'NEW SCHOOL EMERGING...', now, 'seed');
    const ev = engine.human(now, h.seed, h.prep); ev.t = now; return ev;
  }
  if (forced) {
    const f = forced; forced = null;
    const p1 = engine.get(f.id);
    if (p1 && p1.al) { const ev = engine.crossover(now, p1); ev.t = now; return ev; }
  }
  return engine.planBirth(now);
}
function finishCurrent() {
  if (!current) return;
  const ev = current; current = null;
  engine.commit(ev);
  toUniverse(ev);
  const [tag, msg] = describe(ev); log(tag, msg, ev.t);
  if (ev.type === 'H') { log('HUMAN', `新たな学校の発生を確認 ${q(ev.school)}`, Date.now(), 'seed'); renderSeeds(); }
  lastShown = ev.school;
  if (!lineageFocus || !engine.get(lineageFocus)) setLineage(ev.school.id, false);
  else if (ev.school.p.includes(lineageFocus) || ev.school.hs.length) setLineage(lineageFocus, false);
  chime(ev.type);
  updateStats(); refreshArchive(); saveSoon();
}
function cycle() {
  clearTimeout(cycleTimer);
  if (paused || document.hidden) return;
  finishCurrent();
  const now = Date.now();
  const ev = planNext(now);
  current = ev;
  showEmerging(ev, () => { if (current === ev) finishCurrent(); });
  // 確率的な絶滅（サイクルの途中で発生）
  clearTimeout(extTimer);
  extTimer = setTimeout(() => {
    if (paused || document.hidden) return;
    for (const e of engine.planExtinctions(Date.now())) { engine.commit(e); toUniverse(e); const [t, m] = describe(e); log(t, m, e.t); }
    updateStats(); saveSoon();
  }, 2200 + Math.random() * 3000);
  cycleCount++;
  if (cycleCount % 7 === 0) setTimeout(() => log('SYSTEM', `自律増殖を継続中 — ACTIVE ${engine.alive.length} / GEN ${engine.generation()} / RECORDS ${world.schools.length}`), 1200);
  cycleTimer = setTimeout(cycle, BIRTH_MS);
}

/* ---------- 不在期間の追いつき ---------- */
function catchUp(from, to, interval, cap, quiet) {
  const span0 = to - from;
  if (span0 < interval) return null;
  const before = new Set(world.schools.map((s) => s.id));
  const sum = engine.simulate(from, to, interval, cap);
  const removed = [...before].filter((id) => !engine.get(id));
  removed.forEach((id) => universe.remove(id));
  universe.batch = true;
  for (const ev of sum.log) toUniverse(ev);
  universe.batch = false;
  for (const ev of sum.log.slice(-12)) { const [t, m] = describe(ev); log(t, m, ev.t); }
  if (!quiet) log('SYSTEM', `観測の空白 ${span(span0)}：誕生 ${sum.births}／絶滅 ${sum.E}`, to);
  updateStats(); refreshArchive(); renderSeeds(); save(to);
  return sum;
}
function welcome(sum) {
  const box = $('#welcome');
  const depth = Math.max(0, ...world.seeds.map((s) => (s.first ? s.st.depth : 0)));
  const lines = [
    ['mono', 'WELCOME BACK, OBSERVER.'],
    ['', `前回の観測から${span(sum.span)}が経過しました。`],
    ['', `新たに発生した学校：`, `${sum.births}校`],
    ['', `突然変異：`, `${sum.M}件`],
    ['', `思想交配：`, `${sum.X}件`],
    ['', `絶滅：`, `${sum.E}校`],
    ['', `再誕：`, `${sum.R}校`],
  ];
  if (depth) lines.push(['', `あなたが投下した教育思想は、現在、第${depth}世代まで進化しています。`]);
  if (sum.compressed) lines.push(['dim', '（長い不在のため、変化は計算量の上限内で圧縮して再現されています）']);
  lines.push(['mono', 'OBSERVATION RESUMED.']);
  box.replaceChildren();
  lines.forEach(([cls, a, b], i) => {
    const p = el('p', { class: cls }, a);
    if (b) p.append(el('span', { class: 'w-num' }, b));
    if (!reduced) { p.style.opacity = 0; setTimeout(() => { p.style.transition = 'opacity .6s'; p.style.opacity = 1; }, 300 + i * 380); }
    box.append(p);
  });
  const btn = el('button', { type: 'button' }, '観測を続ける');
  btn.addEventListener('click', () => (box.hidden = true));
  box.append(btn); box.hidden = false;
  setTimeout(() => (box.hidden = true), 24000);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenAt = Date.now(); clearTimeout(cycleTimer); clearTimeout(extTimer); clearProcess();
    if (current) finishCurrent();
    save();
  } else if (!paused) {
    if (hiddenAt) catchUp(hiddenAt, Date.now(), BIRTH_MS, 150, false);
    hiddenAt = 0; cycle();
  }
});
addEventListener('pagehide', () => { if (current) finishCurrent(); save(); });

/* ---------- 人間による介入 ---------- */
const form = $('#seedForm'), ta = $('#seedText'), nick = $('#seedNick');
nick.value = prefs.nick || '';
ta.addEventListener('input', () => { $('#seedCount').textContent = `${ta.value.length} / ${MAX_INPUT}`; });
$$('.examples button').forEach((b) => b.addEventListener('click', () => { ta.value = b.textContent; ta.dispatchEvent(new Event('input')); ta.focus(); }));
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = sanitize(ta.value);
  if (!text) return;
  if (humanQueue.length >= 3) { log('SYSTEM', '思想の処理待ちが上限に達しています。しばらく観測してください。', Date.now(), 'seed'); return; }
  prefs.nick = sanitize(nick.value).slice(0, 24); savePrefs();
  const now = Date.now();
  const seed = { id: 'HS-' + now.toString(36).toUpperCase(), text, nick: prefs.nick || '', t: now, first: null, st: { desc: 0, mut: 0, cross: 0, ext: 0, reb: 0, depth: 0 }, concepts: [], partner: null };
  world.seeds.push(seed);
  const job = { seed, prep: null, ready: false };
  humanQueue.push(job);
  ta.value = ''; ta.dispatchEvent(new Event('input'));
  const btn = $('#seedSubmit'); btn.disabled = true; setTimeout(() => (btn.disabled = false), 2500);
  universe.ripple();
  updateStats(); renderSeeds(); save();
  const who = seed.nick || 'Anonymous Human';
  const L = (m, both = true) => { log('HUMAN', m, Date.now(), 'seed'); if (both) log('HUMAN', m); };
  const seq = [
    [0, () => { L('HUMAN INPUT DETECTED'); log('HUMAN', `外部から教育思想が投下されました — ${who}`); }],
    [900, () => L('NEW EDUCATIONAL SEED RECEIVED', false)],
    [1800, () => L(`教育思想を受理 「${text}」`, false)],
    [3000, () => {
      L('思想の構造を解析中', false);
      job.prep = engine.prepareHuman(seed, Date.now());
      const an = job.prep.analysis;
      L(`抽出された概念：${seed.concepts.join('／')}${an.concepts.length ? '' : '（辞書外の発想として保持）'}`, false);
    }],
    [4600, () => {
      L('既存の教育思想との接続を試行', false);
      L(job.prep.partner ? `接続先：${q(job.prep.partner)}（${job.prep.partner.id}）` : '接続先なし：単独で発芽します', false);
    }],
    [6200, () => L('思想の交配を開始')],
    [7600, () => {
      const sl = job.prep.changed[0];
      L(`教育理念の変異を確認${sl ? `：${SLOT_LABELS[sl]}` : ''}`);
      job.ready = true;
      L('次の生成サイクルで発生します', false);
    }],
  ];
  seq.forEach(([ms, fn]) => setTimeout(fn, reduced ? ms / 3 : ms));
});

/* ---------- アーカイブ ---------- */
let arcFilter = 'alive', arcLimit = 40, arcVisible = false;
const arcList = $('#arcList');
function refreshArchive(force) {
  if (!arcVisible && !force) return;
  const all = world.schools;
  const f = { alive: (s) => s.al, extinct: (s) => !s.al, human: (s) => s.hs.length > 0 || s.o === 'H', all: () => true }[arcFilter];
  const rows = [];
  for (let i = all.length - 1; i >= 0 && rows.length < arcLimit; i--) if (f(all[i])) rows.push(all[i]);
  const count = all.filter(f).length;
  $('#arcNote').textContent = `${count.toLocaleString()} RECORDS · この端末には最大800件の記録を保存し、古い絶滅校から整理します（累計 ${world.c.total.toLocaleString()} 校の数値と系譜の起点は保持）`;
  arcList.replaceChildren(...rows.map((s) => {
    const t = render(s);
    const li = el('li', { class: s.al ? '' : 'dead' });
    const b = el('button', { type: 'button' });
    const nm = el('span', { class: 'an' }, t.name);
    nm.append(el('small', {}, `${t.kind} · ${ORIGINS[s.o].ja} · 第${s.gen}世代${s.al ? '' : ' · ' + t.xr}`));
    b.append(el('span', { class: 'aid' }, s.id), nm, el('span', { class: 'ao' }, s.al ? 'ACTIVE' : 'EXTINCT'));
    b.addEventListener('click', () => openDetail(s.id));
    li.append(b); return li;
  }));
  $('#arcMore').hidden = count <= arcLimit;
}
$$('.arc-tabs button').forEach((b) => b.addEventListener('click', () => {
  $$('.arc-tabs button').forEach((x) => x.setAttribute('aria-selected', x === b));
  arcFilter = b.dataset.filter; arcLimit = 40; refreshArchive(true);
}));
$('#arcMore').addEventListener('click', () => { arcLimit += 40; refreshArchive(true); });
new IntersectionObserver((e) => { arcVisible = e[0].isIntersecting; if (arcVisible) refreshArchive(true); }).observe($('#archive'));

/* ---------- 系譜 ---------- */
function setLineage(id, scroll) {
  lineageFocus = id;
  drawLineage($('#linSvg'), engine, id, { up: 5, down: 3, onPick: (nid) => (engine.get(nid) ? openDetail(nid) : null) });
  if (scroll) $('#lineage').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
}

/* ---------- 人間の思想の記録 ---------- */
function renderSeeds() {
  const list = $('#seedList');
  if (!world.seeds.length) { list.replaceChildren(el('li', { class: 'seed-empty' }, 'まだ思想は投下されていません。この世界は、あなたがいなくても進化を続けます。')); return; }
  list.replaceChildren(...world.seeds.slice().reverse().slice(0, 30).map((sd) => {
    const li = el('li');
    const left = el('div');
    left.append(el('p', { class: 'sq' }, `「${sd.text}」`), el('p', { class: 'sm' }, `${sd.nick || 'Anonymous Human'} · ${stamp(sd.t)} · ${sd.id}`));
    if (sd.concepts?.length) left.append(el('p', { class: 'sm' }, `抽出された概念：${sd.concepts.join('／')}`));
    const dl = el('dl');
    for (const [k, v] of [['派生した学校', sd.st.desc], ['突然変異', sd.st.mut], ['思想交配', sd.st.cross], ['再誕', sd.st.reb], ['絶滅', sd.st.ext], ['現在の世代', sd.first ? `第${sd.st.depth}` : '—']]) {
      const d = el('div'); d.append(el('dt', {}, k), el('dd', {}, String(v))); dl.append(d);
    }
    li.append(left, dl);
    const first = sd.first && engine.get(sd.first);
    const p = el('p', { class: 'first' });
    if (first) {
      p.append(document.createTextNode('最初に誕生した学校：'));
      const b = el('button', { type: 'button' }, render(first).name); b.addEventListener('click', () => openDetail(first.id));
      p.append(b, document.createTextNode(first.al ? '（活動中）' : `（絶滅：${render(first).xr}）`));
      const lb = el('button', { type: 'button' }, '系譜を見る'); lb.style.marginLeft = '1em'; lb.addEventListener('click', () => setLineage(first.id, true));
      p.append(lb);
    } else p.textContent = sd.first ? '最初に誕生した学校の記録は整理されました。' : '発生を待っています……';
    li.append(p);
    return li;
  }));
}

/* ---------- 学校の詳細（教育思想の遺伝情報） ---------- */
const dlg = $('#detail');
let detailId = null;
function openDetail(id, focusShare) {
  const s = engine.get(id); if (!s) return;
  detailId = id;
  const t = render(s);
  $('#dOrigin').textContent = `${originLabel(s.o)}${s.sh ? ' · 伝播により受信' : ''}`;
  $('#dName').textContent = t.name; $('#dEn').textContent = t.en;
  drawEmblem($('#dEmblem'), s, 1);
  const dna = $('#dDna'); dna.replaceChildren();
  const row = (en, ja, val, mono) => {
    const dt = el('dt', {}, en); dt.append(el('span', {}, ja));
    const dd = el('dd', mono ? { class: 'mono' } : {});
    if (val instanceof Node) dd.append(val); else dd.textContent = val;
    dna.append(dt, dd);
  };
  const ids = (arr) => {
    const f = document.createDocumentFragment();
    if (!arr.length) { f.append(document.createTextNode('—')); return f; }
    for (const pid of arr) {
      const p = engine.get(pid);
      if (p) { const b = el('button', { type: 'button', title: render(p).name }, pid); b.addEventListener('click', () => openDetail(pid)); f.append(b); }
      else f.append(el('span', { class: 'dim' }, `${pid}（記録消失） `));
    }
    return f;
  };
  const ul = (arr) => { const u = el('ul'); arr.forEach((x) => u.append(el('li', {}, x))); return u; };
  row('SCHOOL ID', '学校ID', s.id, true);
  row('NAME', '学校名', t.name);
  row('ENGLISH NAME', '英文名称', t.en, true);
  row('TYPE', '学校種別', t.kind);
  row('EMERGED', '発生日時', stamp(s.t), true);
  row('ORIGIN', '発生タイプ', originLabel(s.o), true);
  row('GENERATION', '世代番号', `第${s.gen}世代`);
  row('PARENTS', '親となる学校ID', ids(s.p));
  const kids = engine.children(s.id).filter((k) => engine.get(k));
  if (kids.length) row('DESCENDANTS', '派生した学校', ids(kids.slice(-8)));
  if (s.g.R) row('SEED', '起点となった思想', `「${s.g.R}」${s.nk ? ` — ${s.nk}` : ''}`);
  row('PHILOSOPHY', '教育理念', t.phil);
  row('PURPOSE', '学校の設立目的', t.purp);
  row('ADMISSION', '入学条件', t.adm);
  row('LEARNING', '学習形態', t.learn);
  row('EVALUATION', '評価制度', t.ev);
  row('GRADUATION', '卒業制度', t.grad);
  row('CURRICULUM', '主要カリキュラム', ul(t.subj));
  row('RULES', '学校独自の規則', ul(t.rules));
  row('STATUS', '生存状態', s.al ? 'ACTIVE 活動中' : `EXTINCT 絶滅 — ${t.xr}${s.xt ? `（${stamp(s.xt)}）` : ''}`);
  row('MUTATION RATE', '思想の変異率', `${(s.mr * 100).toFixed(0)}%`, true);
  drawLineage($('#dLin'), engine, s.id, { up: 3, down: 2, colW: 160, rowH: 40, onPick: (nid) => openDetail(nid) });
  $('#dCross').disabled = !s.al;
  $('#dCross').textContent = s.al ? 'この思想を起点に交配する' : '絶滅校のため交配できません';
  // 共有
  const url = shareURL(s);
  const text = `「${t.name}」— 假想學校で観測された、架空の教育機関。`;
  $('#dShareWarn').hidden = !s.g.R;
  $('#shX').href = `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
  $('#shFb').href = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
  $('#shLine').href = `https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(url)}`;
  $('#shCopy').textContent = 'URLをコピー';
  universe.select(s.id);
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
  if (focusShare) setTimeout(() => $('#dShare').scrollIntoView({ block: 'start' }), 50);
}
function shareURL(s) { return `${location.origin}${location.pathname}?s=${encodeSchool(s)}`; }
$('#dClose').addEventListener('click', () => dlg.close());
dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
dlg.addEventListener('close', () => universe.select(null));
$('#shCopy').addEventListener('click', async () => {
  const url = shareURL(engine.get(detailId));
  try { await navigator.clipboard.writeText(url); $('#shCopy').textContent = 'コピーしました'; }
  catch { prompt('このURLをコピーしてください', url); }
});
$('#dCross').addEventListener('click', () => {
  const s = engine.get(detailId); if (!s || !s.al) return;
  forced = { id: s.id };
  log('HUMAN', `観測者が思想交配の起点を指定しました ${q(s)} — 次のサイクルで交配します`);
  $('#dCross').textContent = '次のサイクルで交配します';
});
$('#dLineage').addEventListener('click', () => { const id = detailId; dlg.close(); setLineage(id, true); });
$('#emOpen').addEventListener('click', () => { const s = current?.school && engine.get(current.school.id) ? current.school : lastShown; if (s) openDetail(s.id); });

/* ---------- 操作 ---------- */
$('#btnPause').addEventListener('click', (e) => {
  paused = !paused; e.currentTarget.setAttribute('aria-pressed', paused);
  e.currentTarget.textContent = paused ? '観測を再開' : '観測を一時停止';
  universe.setFrozen(paused);
  if (paused) {
    pausedAt = Date.now(); clearTimeout(cycleTimer); clearTimeout(extTimer); clearProcess();
    if (current) finishCurrent();
    log('SYSTEM', '観測を一時停止しました。世界は観測されないまま進化を続けます。');
  } else {
    catchUp(pausedAt, Date.now(), BIRTH_MS, 150, false);
    log('SYSTEM', 'OBSERVATION RESUMED.'); cycle();
  }
});
$('#btnNext').addEventListener('click', () => { if (!paused) { clearProcess(); cycle(); } });
$('#btnFull').addEventListener('click', () => {
  const w = $('#universeWrap');
  if (document.fullscreenElement) document.exitFullscreen(); else w.requestFullscreen?.().catch(() => {});
});
$('#btnShare').addEventListener('click', () => { const s = lastShown || world.schools[world.schools.length - 1]; if (s) openDetail(s.id, true); });
$$('.u-zoom button').forEach((b) => b.addEventListener('click', () => {
  const z = b.dataset.zoom; if (z === 'in') universe.zoom(1.35); else if (z === 'out') universe.zoom(0.74); else universe.reset();
}));
function applyMotion() {
  document.documentElement.classList.toggle('reduce-motion', reduced);
  $('#btnMotion').setAttribute('aria-pressed', reduced);
  $('#btnMotion').textContent = reduced ? '動きを戻す' : '動きを抑える';
  universe.setReduced(reduced);
}
$('#btnMotion').addEventListener('click', () => { reduced = !reduced; prefs.motion = reduced; savePrefs(); applyMotion(); });
reduceMQ.addEventListener?.('change', (e) => { if (prefs.motion == null) { reduced = e.matches; applyMotion(); } });

// 音（既定はOFF。誕生時に小さな正弦波）
let audio = null;
function chime(type) {
  if (!prefs.sound || !audio) return;
  const f = { N: 392, M: 440, X: 330, R: 294, H: 523 }[type] || 392;
  const o = audio.createOscillator(), g = audio.createGain();
  o.type = 'sine'; o.frequency.value = f; g.gain.value = 0;
  o.connect(g).connect(audio.destination);
  const t = audio.currentTime; g.gain.linearRampToValueAtTime(0.05, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
  o.start(t); o.stop(t + 1.7);
}
function applySound() { $('#btnSound').textContent = `音：${prefs.sound ? 'ON' : 'OFF'}`; $('#btnSound').setAttribute('aria-pressed', prefs.sound); }
$('#btnSound').addEventListener('click', () => {
  prefs.sound = !prefs.sound; savePrefs(); applySound();
  if (prefs.sound && !audio) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch { prefs.sound = false; applySound(); } }
});
document.addEventListener('fullscreenchange', () => { $('#btnFull').textContent = document.fullscreenElement ? '全画面を終了' : '全画面'; setTimeout(() => universe.resize(), 60); });

/* ---------- 開始 ---------- */
prefs.sound = false; // 自動再生はしない
applySound(); applyMotion();
let summary = null;
if (fresh) {
  // 作者が与える初期条件：最初の数校
  const n = 14;
  for (let i = 0; i < n; i++) {
    const t = boot - (n - i) * BIRTH_MS;
    const ev = engine.commit(engine.planBirth(t, i < 8 ? 'N' : null));
    if (i >= n - 5) { const [tg, m] = describe(ev); log(tg, m, t); }
  }
  log('SYSTEM', '初期条件を設定しました。以後、作者はこの世界を放置します。', boot);
  engine.sync();
  populateUniverse();
} else {
  populateUniverse();
  const gap = boot - (world.last || boot);
  if (gap > 90e3) {
    summary = catchUp(world.last, boot, gap < 3.6e6 ? OFFLINE_SHORT : OFFLINE_LONG, OFFLINE_CAP, true);
    if (summary) welcome(summary);
  }
  log('SYSTEM', `観測端末に再接続 — 記録 ${world.schools.length} 件 / 累計 ${world.c.total} 校`, boot);
}

// 共有URL / 旧版のシードURLからの受信
const params = new URLSearchParams(location.search);
let incoming = null;
if (params.get('s')) incoming = decodeSchool(params.get('s'));
else if (params.get('seed')) incoming = schoolFromSeed(sanitize(params.get('seed')).slice(0, 64));
if (params.get('s') || params.get('seed')) {
  if (incoming) {
    const existed = !!engine.get(incoming.id);
    const s = engine.adopt(incoming);
    if (!existed) {
      universe.add(s, render(s).name, s.p.map((id) => engine.get(id)).filter(Boolean), affinityOf(s));
      universe.ripple(s.id);
      log('SHARE', `外部から伝播した教育思想を受信 ${q(s)} — この思想は以後の変異・交配の起点になります`);
    }
    history.replaceState(null, '', location.pathname);
    setTimeout(() => openDetail(s.id), reduced ? 0 : 900);
  } else log('SYSTEM', '共有URLを解読できませんでした。');
}

updateStats(); tickUptime(); renderSeeds();
setLineage((world.schools[world.schools.length - 1] || {}).id, false);
save();
cycle();
