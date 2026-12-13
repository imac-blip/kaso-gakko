// 假想學校 Ver.2.0 — 教育思想の宇宙（Canvas / 外部ライブラリ不使用）
const COL = { abyss: '#FFFFFF', line: '#D4D4D4', btn: '#777777', node: '#111111', sub: '#111111', title: '#111111', text: '#111111', grid: '#E4E4E0' };
const rgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};
const hash01 = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };

export class Universe {
  constructor(canvas, opts = {}) {
    this.cv = canvas; this.ctx = canvas.getContext('2d');
    this.onSelect = opts.onSelect || (() => {});
    this.onView = opts.onView || (() => {});
    this.mobile = matchMedia('(max-width: 700px)').matches || navigator.maxTouchPoints > 1 && innerWidth < 1000;
    this.cap = this.mobile ? 130 : 230;
    this.nodes = new Map(); this.list = []; this.edges = [];
    this.view = { x: 0, y: 0, k: 1 }; this.target = { x: 0, y: 0, k: 1 };
    this.userAt = -1e9; this.hover = null; this.selected = null;
    this.reduced = !!opts.reduced; this.frozen = false; this.visible = true;
    this.effects = []; this.labels = [];
    this.t = 0; this.alpha = 1;
    this.particles = Array.from({ length: this.mobile ? 40 : 80 }, (_, i) => ({ x: hash01('px' + i), y: hash01('py' + i), s: 0.3 + hash01('ps' + i) * 0.9, p: hash01('pp' + i) * 6.28 }));
    this.pointers = new Map();
    this._bind();
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas);
    if ('IntersectionObserver' in window) new IntersectionObserver((e) => { this.visible = e[0].isIntersecting; this._kick(); }).observe(canvas);
    document.addEventListener('visibilitychange', () => this._kick());
    this._raf = null; this._kick();
  }
  setReduced(v) { this.reduced = v; this._kick(); }
  setFrozen(v) { this.frozen = v; this._kick(); }
  resize() {
    const r = this.cv.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, this.mobile ? 1.5 : 2);
    this.w = Math.max(1, r.width); this.h = Math.max(1, r.height); this.dpr = dpr;
    this.cv.width = Math.round(this.w * dpr); this.cv.height = Math.round(this.h * dpr);
    this._draw();
  }

  /* ---------- データ ---------- */
  add(s, label, parents = [], affinity = []) {
    if (this.nodes.has(s.id)) return;
    const ps = parents.map((p) => this.nodes.get(p.id || p)).filter(Boolean);
    let x, y;
    const h = hash01(s.id), a = h * Math.PI * 2;
    if (ps.length === 1) { x = ps[0].x + Math.cos(a) * 2; y = ps[0].y + Math.sin(a) * 2; }
    else if (ps.length > 1) { x = (ps[0].x + ps[1].x) / 2 + Math.cos(a) * 4; y = (ps[0].y + ps[1].y) / 2 + Math.sin(a) * 4; }
    else { const rr = 60 + Math.sqrt(this.list.length + 1) * 18 * (0.5 + hash01(s.id + 'r')); x = Math.cos(a) * rr; y = Math.sin(a) * rr; }
    const n = { id: s.id, x, y, vx: Math.cos(a) * (ps.length === 1 ? 2.2 : 0.4), vy: Math.sin(a) * (ps.length === 1 ? 2.2 : 0.4), o: s.o, al: s.al, sh: !!s.sh, h: s.hs && s.hs.length > 0, born: performance.now(), dead: s.al ? 0 : performance.now() - 9000, label, ph: h * 6.28, deg: 0 };
    this.nodes.set(s.id, n); this.list.push(n);
    const kind = s.o === 'X' ? 'x' : s.o === 'R' ? 'r' : 'p';
    ps.forEach((p, i) => { this.edges.push({ a: p, b: n, k: s.o === 'R' && i === 0 ? 'r' : kind, born: n.born }); p.deg++; n.deg++; });
    for (const id of affinity) { const o = this.nodes.get(id); if (o && o !== n && !ps.includes(o)) this.edges.push({ a: o, b: n, k: 'f', born: n.born }); }
    if (!this.batch) {
      if (s.o === 'M' && ps[0]) this.effects.push({ type: 'split', node: ps[0], t: n.born });
      if (s.o === 'R' && ps[0]) this.effects.push({ type: 'glow', node: ps[0], t: n.born });
      this.effects.push({ type: 'pulse', node: n, t: n.born, big: s.o === 'H' });
      this.labels.unshift(n); this.labels = this.labels.slice(0, this.mobile ? 3 : 5);
    }
    this._trim();
    this.alpha = 1; this._kick();
  }
  extinct(id) {
    const n = this.nodes.get(id); if (!n || !n.al) return;
    n.al = 0; n.dead = performance.now();
    if (!this.batch) this.effects.push({ type: 'fade', node: n, t: n.dead });
    this._kick();
  }
  remove(id) {
    const n = this.nodes.get(id); if (!n) return;
    this.nodes.delete(id); this.list = this.list.filter((x) => x !== n);
    this.edges = this.edges.filter((e) => e.a !== n && e.b !== n);
    this.labels = this.labels.filter((x) => x !== n);
    if (this.selected === n) this.selected = null;
  }
  _trim() {
    while (this.list.length > this.cap) {
      const victim = this.list.find((n) => !n.al && !n.h && n !== this.selected) || this.list.find((n) => !n.al && n !== this.selected) || this.list.find((n) => n !== this.selected && !n.h) || this.list[0];
      this.remove(victim.id);
    }
  }
  ripple(id) {
    const n = id ? this.nodes.get(id) : null;
    this.effects.push({ type: 'ripple', node: n, t: performance.now() });
    this._kick();
  }
  select(id, center) {
    this.selected = id ? this.nodes.get(id) || null : null;
    if (center && this.selected) { this.target.x = this.selected.x; this.target.y = this.selected.y; this.target.k = Math.max(this.view.k, 1.6); this.userAt = performance.now(); }
    this._kick();
  }
  zoom(f, cx = this.w / 2, cy = this.h / 2) {
    const k = Math.min(6, Math.max(0.25, this.target.k * f));
    const wx = (cx - this.w / 2) / this.view.k + this.view.x, wy = (cy - this.h / 2) / this.view.k + this.view.y;
    this.target.x = wx - (cx - this.w / 2) / k; this.target.y = wy - (cy - this.h / 2) / k; this.target.k = k;
    this.userAt = performance.now(); this._kick();
  }
  reset() { this.userAt = -1e9; this._kick(); }

  /* ---------- 入力 ---------- */
  _bind() {
    const cv = this.cv;
    const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    cv.addEventListener('pointerdown', (e) => {
      const p = pos(e); this.pointers.set(e.pointerId, { ...p, sx: p.x, sy: p.y });
      this.moved = false; if (this.pointers.size === 2) this.pinch = this._pinchState();
    });
    cv.addEventListener('pointermove', (e) => {
      const p = pos(e);
      const prev = this.pointers.get(e.pointerId);
      if (!prev) { this.hover = this._hit(p.x, p.y); cv.style.cursor = this.hover ? 'pointer' : ''; if (this.reduced || this.frozen) this._draw(); return; }
      if (this.pointers.size === 1) {
        if (!this.moved && Math.hypot(p.x - prev.sx, p.y - prev.sy) > 5) { this.moved = true; cv.setPointerCapture?.(e.pointerId); cv.classList.add('dragging'); }
        if (this.moved) {
          this.target.x -= (p.x - prev.x) / this.view.k; this.target.y -= (p.y - prev.y) / this.view.k;
          this.view.x = this.target.x; this.view.y = this.target.y; this.userAt = performance.now();
        }
      }
      prev.x = p.x; prev.y = p.y;
      if (this.pointers.size === 2 && this.pinch) {
        const s = this._pinchState();
        this.zoom(s.d / this.pinch.d, s.cx, s.cy); this.view.k = this.target.k;
        this.pinch = s; this.moved = true;
      }
      this._kick();
    });
    const end = (e) => {
      const p = this.pointers.get(e.pointerId);
      if (p && !this.moved && this.pointers.size === 1 && e.type === 'pointerup') {
        const n = this._hit(p.x, p.y);
        if (n) { this.select(n.id); this.onSelect(n.id); }
      }
      this.pointers.delete(e.pointerId); if (this.pointers.size < 2) this.pinch = null;
      cv.classList.remove('dragging');
    };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end); cv.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { this.hover = null; } });
    cv.addEventListener('wheel', (e) => {
      if (!(e.ctrlKey || e.metaKey || document.fullscreenElement)) return;
      e.preventDefault(); const p = pos(e);
      this.zoom(Math.exp(-e.deltaY * 0.0015), p.x, p.y);
    }, { passive: false });
    cv.addEventListener('keydown', (e) => {
      if (e.key === '+' || e.key === '=') this.zoom(1.25); else if (e.key === '-') this.zoom(0.8); else if (e.key === '0') this.reset();
    });
    cv.tabIndex = 0;
  }
  _pinchState() {
    const [a, b] = [...this.pointers.values()];
    return { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
  }
  _hit(sx, sy) {
    let best = null, bd = (this.mobile ? 18 : 12) ** 2;
    for (const n of this.list) {
      const [x, y] = this._toScreen(n.x, n.y);
      const d = (x - sx) ** 2 + (y - sy) ** 2;
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }
  _toScreen(x, y) { return [(x - this.view.x) * this.view.k + this.w / 2, (y - this.view.y) * this.view.k + this.h / 2]; }

  /* ---------- 物理 ---------- */
  _step() {
    const L = this.list, n = L.length;
    const drift = this.reduced ? 0 : 0.012;
    for (let i = 0; i < n; i++) {
      const a = L[i];
      for (let j = i + 1; j < n; j++) {
        const b = L[j];
        let dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy;
        if (d2 > 16000) continue;
        if (d2 < 0.01) { dx = 0.1; dy = 0.1; d2 = 0.02; }
        const f = Math.min(2, 260 / d2) * this.alpha;
        a.vx += dx * f * 0.05; a.vy += dy * f * 0.05; b.vx -= dx * f * 0.05; b.vy -= dy * f * 0.05;
      }
    }
    for (const e of this.edges) {
      const dx = e.b.x - e.a.x, dy = e.b.y - e.a.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
      const len = e.k === 'f' ? 90 : 34, k = (e.k === 'f' ? 0.0015 : 0.012) * this.alpha;
      const f = (d - len) * k / d;
      e.a.vx += dx * f; e.a.vy += dy * f; e.b.vx -= dx * f; e.b.vy -= dy * f;
    }
    const t = this.t * 0.0004;
    for (const a of L) {
      a.vx -= a.x * 0.0009 * this.alpha; a.vy -= a.y * 0.0009 * this.alpha;
      if (drift) { a.vx += Math.cos(t + a.ph + a.y * 0.01) * drift; a.vy += Math.sin(t * 1.3 + a.ph + a.x * 0.01) * drift; }
      a.vx *= 0.82; a.vy *= 0.82; a.x += a.vx; a.y += a.vy;
    }
    this.alpha = Math.max(this.reduced ? 0 : 0.25, this.alpha * 0.995);
  }
  _camera(now) {
    if (now - this.userAt > 14000 && this.list.length) {
      let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
      for (const n of this.list) { if (n.x < minx) minx = n.x; if (n.x > maxx) maxx = n.x; if (n.y < miny) miny = n.y; if (n.y > maxy) maxy = n.y; }
      const pad = 70;
      this.target.x = (minx + maxx) / 2; this.target.y = (miny + maxy) / 2;
      this.target.k = Math.min(2.2, Math.max(0.3, Math.min(this.w / (maxx - minx + pad * 2), this.h / (maxy - miny + pad * 2))));
    }
    const e = this.reduced ? 1 : 0.06;
    this.view.x += (this.target.x - this.view.x) * e; this.view.y += (this.target.y - this.view.y) * e; this.view.k += (this.target.k - this.view.k) * e;
  }

  /* ---------- 描画 ---------- */
  _kick() {
    if (this._raf || !this.visible || document.hidden) return;
    this._raf = requestAnimationFrame((ts) => this._loop(ts));
  }
  _loop(ts) {
    this._raf = null;
    if (!this.visible || document.hidden) return;
    const dt = Math.min(64, ts - (this.last || ts)); this.last = ts;
    if (!this.frozen) {
      this.t += dt;
      const steps = this.reduced ? (this.alpha > 0.02 ? 2 : 0) : 1;
      for (let i = 0; i < steps; i++) this._step();
    }
    this._camera(performance.now());
    this._draw();
    this.onView(this.view, this.list.length);
    const busy = !this.frozen && (!this.reduced || this.alpha > 0.02 || this.effects.length || Math.abs(this.target.k - this.view.k) > 0.001);
    if (busy) this._kick();
  }
  _draw() {
    const c = this.ctx, now = performance.now(), { w, h, dpr } = this;
    if (!w) return;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    // 背景：観測用の罫線グリッド（座標と連動して移動）
    const [ox, oy] = this._toScreen(0, 0);
    let gs = 80 * this.view.k; while (gs < 36) gs *= 2; while (gs > 120) gs /= 2;
    c.strokeStyle = COL.grid; c.lineWidth = 1;
    const gx0 = ((ox % gs) + gs) % gs, gy0 = ((oy % gs) + gs) % gs;
    c.beginPath();
    for (let x = gx0; x < w; x += gs) for (let y = gy0; y < h; y += gs) { c.moveTo(x - 3, y + 0.5); c.lineTo(x + 3, y + 0.5); c.moveTo(x + 0.5, y - 3); c.lineTo(x + 0.5, y + 3); }
    c.stroke();
    c.strokeStyle = COL.node; c.lineWidth = 1;
    c.beginPath(); c.moveTo(ox - 8, oy); c.lineTo(ox + 8, oy); c.moveTo(ox, oy - 8); c.lineTo(ox, oy + 8); c.stroke();

    // 線（種類ごと）
    const k = this.view.k;
    const groups = { p: [], x: [], r: [], f: [] };
    for (const e of this.edges) groups[e.k].push(e);
    const drawEdges = (arr, style, dash, width) => {
      if (!arr.length) return;
      c.setLineDash(dash); c.lineWidth = width;
      for (const e of arr) {
        const [x1, y1] = this._toScreen(e.a.x, e.a.y), [x2, y2] = this._toScreen(e.b.x, e.b.y);
        if ((x1 < -40 && x2 < -40) || (x1 > w + 40 && x2 > w + 40) || (y1 < -40 && y2 < -40) || (y1 > h + 40 && y2 > h + 40)) continue;
        const fresh = Math.max(0, 1 - (now - e.born) / 2500);
        const dead = (!e.a.al && !e.b.al) ? 0.35 : 1;
        const sel = this.selected && (e.a === this.selected || e.b === this.selected) ? 0.5 : 0;
        c.strokeStyle = style(Math.min(1, (0.28 + fresh * 0.6 + sel) * dead));
        const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, bend = (hash01(e.a.id + e.b.id) - 0.5) * 0.5;
        c.beginPath(); c.moveTo(x1, y1); c.quadraticCurveTo(mx - (y2 - y1) * bend, my + (x2 - x1) * bend, x2, y2); c.stroke();
      }
    };
    drawEdges(groups.f, (a) => rgba('#999999', a * 0.8), [1, 4], 0.7);
    drawEdges(groups.p, (a) => rgba(COL.node, a * 0.7), [], 0.9);
    drawEdges(groups.x, (a) => rgba(COL.node, a * 0.75), [4, 3], 0.9);
    drawEdges(groups.r, (a) => rgba(COL.node, a * 0.75), [1, 3], 1.1);
    c.setLineDash([]);

    // 効果
    this.effects = this.effects.filter((f) => now - f.t < (f.type === 'ripple' ? 3600 : f.type === 'fade' ? 5000 : 1800));
    for (const f of this.effects) {
      const p = (now - f.t) / (f.type === 'ripple' ? 3600 : 1800);
      const n = f.node;
      const [x, y] = n ? this._toScreen(n.x, n.y) : [w / 2, h / 2];
      if (f.type === 'pulse' && !this.reduced) {
        c.strokeStyle = rgba(f.big ? COL.title : COL.sub, (1 - p) * 0.6); c.lineWidth = 0.8;
        c.beginPath(); c.arc(x, y, 3 + p * (f.big ? 40 : 22), 0, Math.PI * 2); c.stroke();
      } else if (f.type === 'ripple') {
        for (let i = 0; i < 3; i++) {
          const q = p - i * 0.18; if (q <= 0 || q >= 1) continue;
          c.strokeStyle = rgba(COL.title, (1 - q) * 0.45); c.lineWidth = 0.8;
          c.beginPath(); c.arc(x, y, 6 + q * Math.min(w, h) * 0.45, 0, Math.PI * 2); c.stroke();
        }
      } else if (f.type === 'split' && !this.reduced) {
        const d = 4 + p * 14;
        c.fillStyle = rgba(COL.sub, (1 - p) * 0.8);
        c.fillRect(x - d - 1, y - 1, 2, 2); c.fillRect(x + d - 1, y - 1, 2, 2);
      } else if (f.type === 'glow') {
        c.strokeStyle = rgba(COL.node, (1 - p) * 0.7); c.lineWidth = 1;
        c.strokeRect(x - 7 - p * 5, y - 7 - p * 5, 14 + p * 10, 14 + p * 10);
      }
    }

    // ノード
    for (const n of this.list) {
      const [x, y] = this._toScreen(n.x, n.y);
      if (x < -20 || x > w + 20 || y < -20 || y > h + 20) continue;
      const age = now - n.born;
      const grow = this.reduced ? 1 : Math.min(1, age / 700);
      const r = (2 + Math.min(2.2, n.deg * 0.35)) * Math.max(0.7, Math.min(1.5, k)) * grow;
      if (!n.al) {
        const fa = Math.max(0.32, 1 - (now - n.dead) / 5000);
        c.strokeStyle = rgba(COL.btn, fa); c.lineWidth = 0.9; c.setLineDash([1.5, 1.5]);
        c.beginPath(); c.arc(x, y, r * 0.95, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
        continue;
      }
      if (n.o === 'H' || n.h && n.o === 'H') {
        if (!this.reduced) {
          const q = ((now / 3200 + n.ph) % 1);
          c.strokeStyle = rgba(COL.title, (1 - q) * 0.4); c.lineWidth = 0.7;
          c.beginPath(); c.arc(x, y, r + 2 + q * 12, 0, Math.PI * 2); c.stroke();
        } else { c.strokeStyle = rgba(COL.title, 0.4); c.lineWidth = 0.7; c.beginPath(); c.arc(x, y, r + 4, 0, Math.PI * 2); c.stroke(); }
        c.fillStyle = COL.node; c.beginPath(); c.arc(x, y, r * 1.15, 0, Math.PI * 2); c.fill(); c.fillStyle = '#FFFFFF'; c.beginPath(); c.arc(x, y, r * 0.4, 0, Math.PI * 2); c.fill();
      } else if (n.o === 'M') {
        c.fillStyle = COL.sub; c.beginPath(); c.moveTo(x, y - r * 1.3); c.lineTo(x + r * 1.1, y); c.lineTo(x, y + r * 1.3); c.lineTo(x - r * 1.1, y); c.closePath(); c.fill();
      } else if (n.o === 'X') {
        c.strokeStyle = COL.sub; c.lineWidth = 0.9; c.strokeRect(x - r, y - r, r * 2, r * 2);
        c.fillStyle = COL.sub; c.fillRect(x - 0.8, y - 0.8, 1.6, 1.6);
      } else if (n.o === 'R') {
        c.strokeStyle = COL.title; c.lineWidth = 0.9; c.beginPath(); c.arc(x, y, r * 1.25, 0, Math.PI * 2); c.stroke();
        c.fillStyle = COL.title; c.beginPath(); c.arc(x, y, r * 0.55, 0, Math.PI * 2); c.fill();
      } else {
        c.fillStyle = COL.node; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
      }
      if (n.h && n.o !== 'H') { c.strokeStyle = rgba(COL.title, 0.5); c.lineWidth = 0.6; c.beginPath(); c.arc(x, y, r + 3, 0, Math.PI * 2); c.stroke(); }
      if (n.sh) { c.strokeStyle = rgba(COL.title, 0.6); c.setLineDash([1.5, 2]); c.beginPath(); c.arc(x, y, r + 5, 0, Math.PI * 2); c.stroke(); c.setLineDash([]); }
    }
    // 選択
    if (this.selected) {
      const [x, y] = this._toScreen(this.selected.x, this.selected.y);
      c.strokeStyle = COL.text; c.lineWidth = 0.8;
      const s = 9;
      c.beginPath();
      for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { c.moveTo(x + dx * s, y + dy * (s - 4)); c.lineTo(x + dx * s, y + dy * s); c.lineTo(x + dx * (s - 4), y + dy * s); }
      c.stroke();
    }
    // ラベル
    c.font = `${this.mobile ? 10 : 11}px "Noto Sans JP", sans-serif`; c.textBaseline = 'middle';
    const lab = new Set([...this.labels.filter((n) => now - n.born < 14000)]);
    if (this.hover) lab.add(this.hover);
    if (this.selected) lab.add(this.selected);
    for (const n of lab) {
      if (!this.nodes.has(n.id)) continue;
      const [x, y] = this._toScreen(n.x, n.y);
      if (x < 0 || x > w || y < 0 || y > h) continue;
      const fade = n === this.hover || n === this.selected ? 1 : Math.max(0, Math.min(1, (14000 - (now - n.born)) / 3000));
      const txt = n.label + (n.al ? '' : '（絶滅）');
      const tw = c.measureText(txt).width;
      const lx = x + tw + 14 > w ? x - tw - 10 : x + 10;
      c.fillStyle = rgba('#FFFFFF', 0.9 * fade); c.fillRect(lx - 3, y - 8, tw + 6, 16);
      c.fillStyle = rgba(n.al ? COL.text : COL.btn, fade); c.fillText(txt, lx, y);
    }
  }
}
