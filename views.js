// 假想學校 Ver.2.0 — 校章・系譜図・表示用ヘルパー（DOMはすべてtextContentで構築）
import { render, hashStr } from './engine.js';
import { ORIGINS } from './dict.js';

const NS = 'http://www.w3.org/2000/svg';
export function el(tag, attrs = {}, text) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (v != null) e.setAttribute(k, v); }
  if (text != null) e.textContent = text;
  return e;
}
function sv(tag, attrs = {}, text) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text != null) e.textContent = text;
  return e;
}
export const pad2 = (n) => String(n).padStart(2, '0');
export function clock(t) { const d = new Date(t); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`; }
export function stamp(t) { const d = new Date(t); return `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())} ${clock(t)}`; }
export function uptime(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 86400)}:${pad2(Math.floor(s / 3600) % 24)}:${pad2(Math.floor(s / 60) % 60)}:${pad2(s % 60)}`;
}
export function span(ms) {
  const h = ms / 3.6e6;
  if (h < 1) return `${Math.max(1, Math.round(ms / 60000))}分`;
  if (h < 100) return `${Math.floor(h)}時間`;
  return `${Math.floor(h / 24)}日`;
}
export const originLabel = (o) => `${ORIGINS[o].en}｜${ORIGINS[o].ja}`;

/* ---------- 校章（遺伝情報から決定的に生成される線画） ---------- */
export function drawEmblem(svg, s, progress = 1) {
  svg.replaceChildren();
  if (!s) return;
  const h = hashStr(s.id + JSON.stringify(s.g.a) + s.g.kind);
  const sides = 3 + (h % 6), rot = ((h >> 3) % 360) * Math.PI / 180, rays = [0, 6, 8, 12, 16][(h >> 9) % 5];
  const stroke = s.al === 0 ? '#777777' : '#111111';
  const poly = (r, n, off) => Array.from({ length: n }, (_, i) => { const a = off + (i / n) * Math.PI * 2; return `${(Math.cos(a) * r).toFixed(2)},${(Math.sin(a) * r).toFixed(2)}`; }).join(' ');
  svg.append(sv('circle', { r: 46, fill: 'none', stroke: '#D4D4D4', 'stroke-width': 0.8 }));
  if (progress > 0.15) svg.append(sv('polygon', { points: poly(40, sides, rot), fill: 'none', stroke, 'stroke-width': 1 }));
  if (progress > 0.35 && (h >> 5) % 2) svg.append(sv('polygon', { points: poly(40, sides, rot + Math.PI / sides), fill: 'none', stroke, 'stroke-width': 0.6, opacity: 0.6 }));
  if (progress > 0.5) {
    for (let i = 0; i < rays; i++) {
      const a = rot + (i / rays) * Math.PI * 2;
      svg.append(sv('line', { x1: (Math.cos(a) * 26).toFixed(2), y1: (Math.sin(a) * 26).toFixed(2), x2: (Math.cos(a) * 33).toFixed(2), y2: (Math.sin(a) * 33).toFixed(2), stroke, 'stroke-width': 0.7 }));
    }
    svg.append(sv('circle', { r: 22, fill: 'none', stroke, 'stroke-width': 0.8, 'stroke-dasharray': (h >> 12) % 2 ? '1.5 2.5' : 'none' }));
  }
  if (progress > 0.7) {
    const ch = render(s).name.charAt(0);
    svg.append(sv('text', { x: 0, y: 1, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': 22, 'font-family': 'Noto Sans JP, sans-serif', 'font-weight': 900, fill: s.al === 0 ? '#777777' : '#111111', lang: 'ja' }, ch));
  }
}

/* ---------- 系譜図 ---------- */
export function drawLineage(svg, engine, id, { up = 4, down = 2, colW = 200, rowH = 46, onPick } = {}) {
  svg.replaceChildren();
  const focus = engine.get(id);
  if (!focus) { svg.setAttribute('viewBox', '0 0 400 60'); svg.setAttribute('width', 400); svg.setAttribute('height', 60); svg.append(sv('text', { x: 16, y: 34, fill: '#111111', 'font-size': 12 }, '記録が見つかりません')); return; }
  const cols = new Map(); cols.set(0, [focus.id]);
  const seen = new Set([focus.id]);
  for (let l = 1; l <= up; l++) {
    const next = [];
    for (const cid of cols.get(-(l - 1)) || []) { const s = engine.get(cid); if (!s) continue; for (const p of s.p) if (!seen.has(p) && next.length < 6) { seen.add(p); next.push(p); } }
    if (!next.length) break; cols.set(-l, next);
  }
  for (let l = 1; l <= down; l++) {
    const next = [];
    for (const cid of cols.get(l - 1) || []) for (const k of engine.children(cid)) if (!seen.has(k) && engine.get(k) && next.length < 8) { seen.add(k); next.push(k); }
    if (!next.length) break; cols.set(l, next);
  }
  const levels = [...cols.keys()].sort((a, b) => a - b);
  const minL = levels[0];
  const maxRows = Math.max(...[...cols.values()].map((v) => v.length));
  const W = levels.length * colW + 20, H = Math.max(2, maxRows) * rowH + 50;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('width', W); svg.setAttribute('height', H);
  const pos = new Map();
  for (const l of levels) {
    const ids = cols.get(l);
    ids.forEach((nid, i) => pos.set(nid, { x: 16 + (l - minL) * colW, y: 40 + (H - 50 - ids.length * rowH) / 2 + i * rowH + rowH / 2 }));
    svg.append(sv('text', { x: 16 + (l - minL) * colW, y: 18, fill: '#777777', 'font-size': 9.5, 'font-family': 'IBM Plex Mono, monospace', 'letter-spacing': 1 }, l === 0 ? 'FOCUS' : l < 0 ? `ANCESTOR ${-l}` : `DESCENDANT ${l}`));
  }
  const g = sv('g');
  for (const [nid, p] of pos) {
    const s = engine.get(nid); if (!s) continue;
    for (const pid of s.p) {
      const q = pos.get(pid); if (!q) continue;
      const mx = (q.x + 8 + p.x) / 2;
      g.append(sv('path', { d: `M${q.x + 8},${q.y} C${mx},${q.y} ${mx},${p.y} ${p.x - 6},${p.y}`, fill: 'none', stroke: s.o === 'X' ? '#111111' : s.o === 'R' ? '#111111' : '#111111', 'stroke-width': 0.8, 'stroke-dasharray': s.o === 'X' ? '4 3' : s.o === 'R' ? '1 3' : 'none', opacity: 0.7 }));
    }
  }
  svg.append(g);
  for (const [nid, p] of pos) {
    const s = engine.get(nid);
    const grp = sv('g', { class: 'ln', tabindex: 0, role: 'button' });
    if (!s) {
      grp.append(sv('circle', { cx: p.x, cy: p.y, r: 3, fill: 'none', stroke: '#D4D4D4', 'stroke-dasharray': '1 2' }));
      grp.append(sv('text', { x: p.x + 10, y: p.y - 3, fill: '#777777', 'font-size': 11 }, '記録消失'));
      grp.append(sv('text', { x: p.x + 10, y: p.y + 11, fill: '#D4D4D4', 'font-size': 9, 'font-family': 'IBM Plex Mono, monospace' }, nid));
      svg.append(grp); continue;
    }
    const t = render(s);
    const col = !s.al ? '#777777' : s.o === 'H' ? '#111111' : s.o === 'M' ? '#111111' : '#111111';
    if (s.o === 'M') grp.append(sv('rect', { x: p.x - 3, y: p.y - 3, width: 6, height: 6, transform: `rotate(45 ${p.x} ${p.y})`, fill: s.al ? col : 'none', stroke: col }));
    else if (s.o === 'X') grp.append(sv('rect', { x: p.x - 3.5, y: p.y - 3.5, width: 7, height: 7, fill: 'none', stroke: col }));
    else grp.append(sv('circle', { cx: p.x, cy: p.y, r: nid === id ? 5 : 3.5, fill: s.al ? col : 'none', stroke: col }));
    if (nid === id) grp.append(sv('circle', { cx: p.x, cy: p.y, r: 9, fill: 'none', stroke: '#111111', 'stroke-width': 0.6 }));
    const name = t.name.length > 13 ? t.name.slice(0, 12) + '…' : t.name;
    grp.append(sv('text', { x: p.x + 11, y: p.y - 3, fill: nid === id ? '#111111' : s.al ? '#111111' : '#777777', 'font-size': 12, class: 'nm', 'font-weight': nid === id ? 700 : 400 }, name));
    grp.append(sv('text', { x: p.x + 11, y: p.y + 11, fill: '#111111', 'font-size': 8.5, 'font-family': 'IBM Plex Mono, monospace', opacity: 0.8 }, `${s.o === 'H' ? 'HUMAN' : s.o === 'M' ? 'MUT' : s.o === 'X' ? 'CROSS' : s.o === 'R' ? 'REBIRTH' : 'NAT'} · G${s.gen}${s.al ? '' : ' · EXTINCT'}`));
    const ttl = sv('title', {}, `${t.name}（${s.id}）`); grp.append(ttl);
    if (onPick) { grp.addEventListener('click', () => onPick(nid)); grp.addEventListener('keydown', (e) => { if (e.key === 'Enter') onPick(nid); }); }
    svg.append(grp);
  }
}
