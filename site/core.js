/* Pure functions, no DOM: infill toolpaths, beam-lattice fracture, neural network. Runs in the page, a worker and node.
   The toolpath formulas are adapted from Bambu Studio (github.com/bambulab/BambuStudio), licence AGPL-3.0, and this file is shared under the same licence. */
(function (root) {
"use strict";
const LW = 0.45, LH = 0.2, SP = LW - LH * (1 - Math.PI / 4), TZ = 3.6;   // bead width, layer height, slicer line spacing (Flow::spacing), part thickness, mm
function rng(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* ---------- toolpaths, ported from Bambu Studio src/libslic3r/Fill (default infill direction 45 degrees) ---------- */
function clipSeg(a, b, W, H) {                   // Liang-Barsky against [0,W]x[0,H]
  let t0 = 0, t1 = 1; const dx = b[0] - a[0], dy = b[1] - a[1];
  for (const [p, q] of [[-dx, a[0]], [dx, W - a[0]], [-dy, a[1]], [dy, H - a[1]]]) {
    if (Math.abs(p) < 1e-12) { if (q < 0) return null; } else { const r = q / p; if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; } }
  }
  return [[a[0] + t0 * dx, a[1] + t0 * dy], [a[0] + t1 * dx, a[1] + t1 * dy]];
}
function clip(paths, W, H) {
  const out = [];
  for (const p of paths) {
    let cur = null;
    for (let i = 1; i < p.length; i++) {
      const c = clipSeg(p[i - 1], p[i], W, H);
      if (!c || Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]) < 1e-6) { if (cur && !c) { out.push(cur); cur = null; } continue; }
      const l = cur && cur[cur.length - 1];
      if (l && Math.hypot(l[0] - c[0][0], l[1] - c[0][1]) < 1e-6) cur.push(c[1]); else { if (cur) out.push(cur); cur = [c[0], c[1]]; }
    }
    if (cur) out.push(cur);
  }
  return out.filter(p => plen(p) > .8 * SP);     // the slicer drops scraps shorter than 0.8 line widths
}
const plen = p => { let L = 0; for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return L; };
/* pattern built around the origin, then turned by deg about the part centre */
const turn = (ps, deg, W, H) => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return ps.map(p => p.map(q => [W / 2 + q[0] * c - q[1] * s, H / 2 + q[0] * s + q[1] * c])); };
/* vertical lines with a given spacing and shift */
const vert = (sp, sh, R) => { const o = []; sh = ((sh % sp) + sp) % sp; for (let k = -Math.ceil(R / sp) - 1; k * sp + sh <= R; k++) { const x = k * sp + sh; if (x >= -R) o.push([[x, -R], [x, R]]); } return o; };
const sweep = (D, W, H, list) => { const R = Math.hypot(W, H) / 2 + 1; return list.flatMap(([deg, sh]) => turn(vert(D * list.length, sh, R), 45 + deg, W, H)); };   // fill_surface_by_multilines
function joined(paths, W, H, reach) {            // neighbouring lines linked along the wall into one zig-zag
  const a = clip(paths, W, H), out = []; let p = [];
  a.forEach((l, k) => { const q = k & 1 ? [l[1], l[0]] : l, e = p[p.length - 1]; if (e && Math.hypot(e[0] - q[0][0], e[1] - q[0][1]) > reach) { out.push(p); p = []; } p.push(...q); }); if (p.length) out.push(p); return out;
}
function gyroid(d, W, H, z) {                    // FillGyroid.cpp: density adjust 2.44, correction angle -45
  const k = SP / (d * 2.44), Z = z / k, zs = Math.sin(Z), zc = Math.cos(Z), v = Math.abs(zs) <= Math.abs(zc), w = (v ? H : W) / k + 1, h = (v ? W : H) / k + 1, PI = Math.PI, out = [];
  const f = (x, flip) => { if (v) { const o = (zc < 0 ? PI : 0) + PI, a = Math.sin(x + o), r = Math.hypot(a, zc); return Math.asin(a / r) + Math.asin(zs * Math.cos(x + o + (flip ? PI : 0)) / r) + PI; } const o = zs < 0 ? PI : 0, a = Math.cos(x + o), r = Math.hypot(a, zs); return Math.asin(a / r) + Math.asin(zc * Math.sin(x + o + (flip ? 0 : PI)) / r) + PI / 2; };
  let flip = !v; for (let y0 = (v ? -PI : 0) - 2 * PI; y0 < h + PI; y0 += PI, flip = !flip) { const p = []; for (let x = 0; x <= w + .2; x += PI / 10) { const y = f(x, flip) + y0; p.push(v ? [y * k, x * k] : [x * k, y * k]); } out.push(p); }
  return out;
}
function honeycomb(d, W, H, i) {                 // FillHoneycomb.cpp: shared vertical walls are printed twice, turned 60 degrees each layer
  const D = SP / d, side = D / (Math.sqrt(3) / 2), ys = D * Math.sqrt(3) / 3, xo = SP / 2, yo = xo * Math.sqrt(3) / 3, st = 2 * (ys + side), R = Math.hypot(W, H) / 2, out = [];
  for (let x = -Math.ceil(R / D / 2 + 1) * 2 * D; x < R + D; x += 2 * D) for (const [a0, a1] of [[x + xo, x + D - xo], [x + 2 * D - xo, x + D + xo]]) { const p = []; for (let y = -Math.ceil(R / st + 1) * st; y < R + st; y += st) p.push([a1, y + yo], [a0, y + ys - yo], [a0, y + ys + side + yo], [a1, y + ys + side + ys - yo], [a1, y + 2 * ys + 2 * side + yo]); out.push(p); }
  return turn(out.map(p => p.map(q => [q[0] - D, q[1] - side])), 45 + 60 * (i % 3), W, H);   // turned about a cell centre, so the cells line up through the layers
}
function honeycomb3d(d, W, H, z) {               // Fill3DHoneycomb.cpp
  let zs = Math.SQRT2, g = SP * ((zs + 1) / 2) / d, m;
  if (d > .42) { m = 2; g = SP * 1.1 / d; zs = g; } else { m = Math.max(2, Math.floor(g * 2 / zs + .05)); zs = g * 2 / m; g = SP * ((zs + 1) / 2) / d; m = Math.max(2, Math.floor(g * 2 / zs + .05)); zs = g * 2 / m; }
  const Z = z * zs, tri = p => { let t = p / (g * 2) + .25; t -= Math.floor(t); return (1 - Math.abs(t * 8 - 4)) * (g / 4) + g / 4; }, tro = p => { const o = tri(Z) / 2, y = tri(p); return Math.abs(y) > Math.abs(o) ? Math.sign(y) * o : y * Math.sign(o); };
  const n = Math.abs(tri(Z) / 2) / g, cr = n > 0 ? [0, n, 1 - n, 1 + n, 2 - n].map(v => v * g) : [0], zc = ((Z + g / 2) % (g * 2)) / (g * 2), up = zc < .5, R = Math.hypot(W, H) / 2 + g * 2, N = Math.ceil(R / g / 2) * 2, out = [];
  for (let k = -N; k <= N; k++) { const s = (k & 1 ? 1 : -1) * (up ? 1 : -1), p = []; for (let c = -N; c < N; c += 2) for (const q of cr) { const a = c * g + q, b = k * g + tro(q) * s; p.push(up ? [b, a] : [a, b]); } out.push(p); }
  return turn(out, 45, W, H);
}
function crosshatch(d, W, H, z) {                // FillCrossHatch.cpp
  const g = SP / d * (d < .999 ? 1.08 : 1), rr = d < .3 ? Math.min(1, Math.max(.2, 1 - Math.exp(-5 * d))) : 1, tr = g * .4, rp = g * rr, P = tr + rp, zz = z + rp / 2, rem = zz % P, dir = zz % (2 * P) <= P ? -1 : 1, R = Math.hypot(W, H) / 2 + 2 * g, N = Math.ceil(R / g / 2) * 2;
  let out = [];
  if (rem < rp) { for (let k = -N; k <= N; k++) out.push([[-R, k * g], [R, k * g]]); if (dir < 0) out = out.map(p => p.map(q => [q[1], q[0]])); }
  else { const pr = (rem - rp) / tr, f = pr < .5, o = (f ? (pr + .1) * 2 : (1.1 - pr) * 2) / 8 * 2 * g, G = 2 * g, D = f ? dir : -dir; for (let k = -N; k <= N; k++) { const p = [], x0 = k & 1 ? -G / 2 : 0; for (let c = -N / 2 - 1; c <= N / 2 + 1; c++) { const x = x0 + c * G; p.push([x + .25 * G - o, k * g + o], [x + .25 * G + o, k * g + o], [x + .75 * G - o, k * g - o], [x + .75 * G + o, k * g - o]); } out.push(D < 0 ? p.map(q => [q[1], q[0]]) : p); } }
  return turn(out, 45, W, H);
}
const OCT = (() => { const c = Math.cos, s = Math.sin, a = 5 * Math.PI / 4, b = 215.264 * Math.PI / 180, g = Math.PI / 6, m = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((t, v, k) => t + v * B[k][j], 0))); return m(m([[c(g), -s(g), 0], [s(g), c(g), 0], [0, 0, 1]], [[c(b), 0, s(b)], [0, 1, 0], [-s(b), 0, c(b)]]), [[1, 0, 0], [0, c(a), -s(a)], [0, s(a), c(a)]]); })();
function octree(d, W, H, z, T, topOnly) {        // FillAdaptive.cpp: cubes split only where they touch the surface (support cubic: only the top)
  const sp = 3 * LW / d, mid = [W / 2, H / 2, T / 2], half = [W / 2, H, T / 2], E = []; for (let e = sp * 2; ; e *= 2) { E.push(e); if (e > Math.max(W, 2 * H, T)) break; }
  const seg = [new Map(), new Map(), new Map()], rad = OCT.map(r => (Math.abs(r[0]) + Math.abs(r[1]) + Math.abs(r[2])) / 2);
  const hits = (c, e) => { const near = [0, 1, 2].map(k => Math.abs(c[k] - mid[k]) - half[k] <= rad[k] * e); if (!(near[0] && near[1] && near[2])) return false; if (topOnly) return Math.abs(c[2] - T) <= rad[2] * e; return [0, 1, 2].some(k => Math.abs(Math.abs(c[k] - mid[k]) - half[k]) <= rad[k] * e); };
  (function go(o, n) {
    const e = E[n], c = OCT.map((r, k) => r[0] * o[0] + r[1] * o[1] + r[2] * o[2] + mid[k]), zd = z - c[2], az = Math.abs(zd); if (az > e * Math.sqrt(3) / 2) return;
    const lz = e / Math.sqrt(3); if (az < lz) { const x = .5 * e * Math.SQRT2 * (lz - az) / lz, y = e / Math.sqrt(6) - (lz + zd) / Math.SQRT2; for (let q = 0; q < 3; q++) { const a = q * 2 * Math.PI / 3, C = Math.cos(a), S = Math.sin(a), u = c[0] * C + c[1] * S, v = -c[0] * S + c[1] * C + y, k = Math.round(v * 50); let L = seg[q].get(k); if (!L) seg[q].set(k, L = { v, r: [] }); L.r.push([u - x, u + x]); } }
    if (n) for (let i = 0; i < 8; i++) { const h = e / 4, p = [o[0] + (i & 1 ? h : -h), o[1] + (i & 2 ? h : -h), o[2] + (i & 4 ? h : -h)], w = OCT.map((r, k) => r[0] * p[0] + r[1] * p[1] + r[2] * p[2] + mid[k]); if (hits(w, e / 2)) go(p, n - 1); }
  })([0, 0, 0], E.length - 1);
  const out = []; seg.forEach((m, q) => { const a = q * 2 * Math.PI / 3, C = Math.cos(a), S = Math.sin(a); for (const { v, r } of m.values()) { r.sort((x, y) => x[0] - y[0]); let c = null; const put = () => out.push([[c[0] * C - v * S, c[0] * S + v * C], [c[1] * C - v * S, c[1] * S + v * C]]); for (const s of r) if (c && s[0] <= c[1] + .02) c[1] = Math.max(c[1], s[1]); else { if (c) put(); c = [...s]; } put(); } }); return out;
}
const near = (p, W, H) => Math.min(p[0], W - p[0]);
function band(paths, W, H, lim, inside) {        // part of each path within (or beyond) a distance from the side walls
  const out = [];
  for (const p of clip(paths, W, H)) for (let i = 1; i < p.length; i++) { const n = Math.max(1, Math.ceil(Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]) / .2)); let c = null; for (let k = 0; k <= n; k++) { const q = [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * k / n, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * k / n]; if ((near(q, W, H) < lim) === inside) c ? c[1] = q : c = [q, q]; else if (c) { if (c[0] !== c[1]) out.push(c); c = null; } } if (c && c[0] !== c[1]) out.push(c); }
  return out;
}
let tree = { key: "" };
function lightning(s, W, H, depth) {             // branches from the walls, pruned below the top. Simplified from the slicer's tree generator
  const key = [s, W, H].join(); if (tree.key !== key) {
    const p = s * 1.55, r = rng(7), pts = [], nodes = [], grid = new Map(), nr = q => Math.min(q[0], q[1], W - q[0], H - q[1]), at = (x, y) => x * 4096 + y;
    for (let y = p / 2; y < H; y += p) for (let x = p / 2; x < W; x += p) pts.push([x + (r() - .5) * p * .7, y + (r() - .5) * p * .7]);
    pts.sort((a, b) => nr(a) - nr(b));
    for (const q of pts) {
      const w = [[0, q[1]], [W, q[1]], [q[0], 0], [q[0], H]].reduce((a, b) => Math.hypot(a[0] - q[0], a[1] - q[1]) <= Math.hypot(b[0] - q[0], b[1] - q[1]) ? a : b), gx = Math.floor(q[0] / p) + 9, gy = Math.floor(q[1] / p) + 9;
      let best = { p: w, par: null }, bd = Math.hypot(w[0] - q[0], w[1] - q[1]) * .9;
      for (let a = -2; a < 3; a++) for (let b = -2; b < 3; b++) for (const n of grid.get(at(gx + a, gy + b)) || []) { const d = Math.hypot(n.p[0] - q[0], n.p[1] - q[1]); if (d < bd) { bd = d; best = n; } }   // points sit one step apart, so the nearest is within two cells
      const n = { p: q, par: best, h: 0 }, k = at(gx, gy); nodes.push(n); (grid.get(k) || grid.set(k, []).get(k)).push(n);
      for (let a = n.par, h = 1; a && a.h !== undefined && a.h < h; a = a.par, h++) a.h = h;
    }
    tree = { key, nodes };
  }
  const out = []; for (const n of tree.nodes) if (n.h >= depth) { const a = n.par.p, b = n.p, m = [(a[0] + b[0]) / 2 - (b[1] - a[1]) * .13, (a[1] + b[1]) / 2 + (b[0] - a[0]) * .13]; out.push(s > .9 ? [a, m, b] : [a, b]); }
  return out;
}
const plane = (d, W, H, gen) => turn([gen(Math.hypot(W, H) * d / SP * .75 + 3).map(q => [q[0] * SP / d, q[1] * SP / d])], 45, W, H);   // FillPlanePath.cpp, unit spacing
const archi = R => { const p = [[0, 0], [1, 0]]; let t = 0, r = 1; while (r < R) { t += 2 * Math.acos(1 - .012 / r); r = 1 + t / (2 * Math.PI); p.push([r * Math.cos(t), r * Math.sin(t)]); } return p; };
const octa = R => { const p = [[0, 0]], I = Math.SQRT2; for (let r = I; r < R * 1.1; r += I) { const x = r / I, q = r + x; p.push([r, 0], [q, x], [x, x], [x, q], [0, r], [-x, q], [-x, x], [-q, x], [-r, 0], [-q, -x], [-x, -x], [-x, -q], [0, -r], [x, -q], [x, -x], [q + I, -x]); } return p; };
const hilb = R => { let n = 2; while (n < 2 * R * .8) n *= 2; const p = []; for (let i = 0; i < n * n; i++) { let t = i, x = 0, y = 0; for (let q = 1; q < n; q *= 2) { const rx = 1 & t / 2, ry = 1 & (t ^ rx); if (!ry) { if (rx) { x = q - 1 - x; y = q - 1 - y; } [x, y] = [y, x]; } x += q * rx; y += q * ry; t = Math.floor(t / 4); } p.push([x - n / 2 + .5, y - n / 2 + .5]); } return p; };
/* k = distinct layers solved. rep: the k layers repeat up the part. Otherwise they are k equal steps through its thickness. full = offered at 100% */
const rect = (d, W, H, deg, sh) => joined(turn(vert(SP / d, sh || 0, Math.hypot(W, H) / 2 + 1), deg, W, H), W, H, SP / d * 2.3);
const P = {
  concentric: { n: "Concentric", k: 1, rep: 1, full: 1, f(d, W, H, z, i, g) { const s = SP / d, e = g ? W * 2 : 0, out = []; for (let o = SP / 2; o < W / 2; o += s) out.push([[o, o - e], [W - o, o - e], [W - o, H - o + e], [o, H - o + e], [o, o - e]]); return out; } },
  rectilinear: { n: "Rectilinear", k: 2, rep: 1, full: 1, f: (d, W, H, z, i) => rect(d, W, H, i & 1 ? 135 : 45) },
  aligned: { n: "Aligned rectilinear", k: 1, rep: 1, full: 1, f: (d, W, H) => rect(d, W, H, 45) },
  grid: { n: "Grid", k: 1, rep: 1, f: (d, W, H) => sweep(SP / d, W, H, [[0, 0], [90, 0]]) },
  line: { n: "Line", k: 2, rep: 1, f(d, W, H, z, i) { const s = SP / d, o = s - SP, R = Math.hypot(W, H) / 2 + s, out = []; for (let k = -Math.ceil(R / s); k * s <= R; k++) { const q = k & 1 ? o : 0; out.push([[k * s - q, -R], [k * s + q, R]]); } return turn(out, i & 1 ? 135 : 45, W, H); } },
  cubic: { n: "Cubic", k: 9, f: (d, W, H, z) => { const q = Math.SQRT1_2 * z; return sweep(SP / d, W, H, [[0, q], [60, -q], [120, q]]); } },
  triangles: { n: "Triangles", k: 1, rep: 1, f: (d, W, H) => sweep(SP / d, W, H, [[0, 0], [60, 0], [120, 0]]) },
  trihex: { n: "Tri-hexagon", k: 1, rep: 1, f: (d, W, H) => sweep(SP / d, W, H, [[0, 0], [60, 0], [120, 1.5 * SP / d]]) },
  gyroid: { n: "Gyroid", k: 9, f: gyroid },
  honeycomb: { n: "Honeycomb", k: 3, rep: 1, f: (d, W, H, z, i) => honeycomb(d, W, H, i) },
  adaptivecubic: { n: "Adaptive cubic", k: 9, f: (d, W, H, z, i, g, T) => octree(d, W, H, z, T, false) },
  honeycomb3d: { n: "3D honeycomb", k: 9, f: honeycomb3d },
  hilbert: { n: "Hilbert curve", k: 1, rep: 1, full: 1, f: (d, W, H) => plane(d, W, H, hilb) },
  archimedean: { n: "Archimedean chords", k: 1, rep: 1, full: 1, f: (d, W, H) => plane(d, W, H, archi) },
  octagram: { n: "Octagram spiral", k: 1, rep: 1, full: 1, f: (d, W, H) => plane(d, W, H, octa) },
  supportcubic: { n: "Support cubic", k: 9, f: (d, W, H, z, i, g, T) => octree(d, W, H, z, T, true) },
  lightning: { n: "Lightning", k: 4, cal: 1, f: (d, W, H, z, i, g, T, s) => lightning(s, W, H, Math.round((1 - z / T) * 3)) },
  zigzag: { n: "Zig zag", k: 2, rep: 1, f: (d, W, H, z, i) => rect(d, W, H, i & 1 ? 135 : 45) },
  crosshatch: { n: "Cross hatch", k: 9, f: crosshatch },
  crosszag: { n: "Cross zag", k: 6, rep: 1, f: (d, W, H, z, i) => rect(d, W, H, i & 1 ? 135 : 45, (i & 1 ? .4 : -.4) * (i >> 1)) },
  lockedzag: { n: "Locked zag", k: 2, rep: 1, f(d, W, H, z, i) { const a = i & 1 ? 135 : 45, R = Math.hypot(W, H) / 2 + 1, s = SP / d; return [...band(turn(vert(s, 0, R), a, W, H), W, H, 2, true), ...band(turn(vert(s, s / 2, R), a, W, H), W, H, 1, false)]; } },
  lattice2d: { n: "2D lattice", k: 9, f: (d, W, H, z) => sweep(SP / d, W, H, [[90, -z], [90, z]]) }
};
const cache = new Map();
/* n layers of clipped paths. gauge: middle of a long test piece, TZ thick. Otherwise a 20 mm thick block seen part-way up */
function infill(id, dens, W, H, n, gauge) {
  const key = [id, dens, W, H, n, !!gauge].join(); if (cache.has(key)) return cache.get(key);
  const pat = P[id], d = dens / 100, T = gauge ? TZ : 20, z0 = gauge ? 0 : id === "adaptivecubic" ? 9 : id === "supportcubic" ? 18 : 0, step = gauge && !pat.rep ? TZ / n : LH;
  const layer = (i, s) => { const z = pat.cal ? (i + 1) / n * T : z0 + (i + .5) * step; return clip(pat.f(d, W, H, z, i, gauge, T, s), W, H); }, make = s => Array.from({ length: n }, (_, i) => layer(i, s));
  let s; if (pat.cal) { s = SP / d; for (let it = 0; it < 8; it++) { const r = share([layer(n - 1, s)], W, H); if (Math.abs(r / d - 1) < .02) break; s = Math.max(.3, s * Math.max(.6, Math.min(1.6, Math.pow(r / d, .85)))); } }   // only the top layer sets the density
  const L = make(s);
  if (cache.size > 200) cache.clear(); cache.set(key, L); return L;
}
/* share of the area that is really plastic */
const share = (L, W, H) => L.reduce((a, l) => a + l.reduce((b, p) => b + plen(p), 0), 0) * SP / (W * H * L.length);
const density = share;

/* flat drawing of a layer, for the page or a worker */
function tile(cv, { id, d, w, h, px, bg, fil }) {
  const W = 20, H = W * h / w; cv.width = w * px; cv.height = h * px; const g = cv.getContext("2d"), k = w * px / W, pat = P[id], deep = pat.k > 1, L = infill(id, d, W, H, deep ? pat.rep ? pat.k : 10 : 1);
  g.lineCap = g.lineJoin = "round"; g.fillStyle = bg; g.fillRect(0, 0, cv.width, cv.height);
  L.forEach((lay, i) => { const f = deep ? .3 + .7 * Math.pow((i + 1) / L.length, 1.6) : 1, path = new Path2D(); for (const p of lay) p.forEach((q, j) => j ? path.lineTo(q[0] * k, q[1] * k) : path.moveTo(q[0] * k, q[1] * k));
    for (const [lw, a, b] of [[.62, "#000", .22 * f], [.47, fil, 1], [.2, "#fff", .2 * f]]) { g.globalAlpha = b; g.strokeStyle = a; g.lineWidth = Math.max(lw * k, .7); g.stroke(path); }
    if (f < 1) { g.globalAlpha = (1 - f) * .34; g.fillStyle = bg; g.fillRect(0, 0, cv.width, cv.height); } });
}

function thin(p, d) {                            // chords about d long along curves. The points skipped are kept for drawing
  const o = []; let a = p[0], via = [], run = 0;
  for (let i = 1; i < p.length; i++) { run += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); let cut = i === p.length - 1; if (!cut) { const u = [p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]], v = [p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]]; cut = run >= d || Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])) > .6; } if (cut) { o.push({ a, b: p[i], via }); a = p[i]; via = []; run = 0; } else via.push(p[i]); }
  return o;
}
function buildLattice(id, dens, W, H, seed) {
  const pat = P[id], K = pat.k === 9 ? dens > 60 ? 4 : dens > 40 ? 6 : 9 : pat.k, inset = LW * 1.5, L = infill(id, dens, W - 2 * inset, H, K, true), r = rng(seed || 11);
  const X = [], Y = [], Z = [], el = [], weld = [], vias = [], le = Math.max(1.0, Math.min(1.7, LW / (dens / 100) * .8));
  const node = (x, y, z) => { X.push(x); Y.push(y); Z.push(z); return X.length - 1; };
  L.forEach((lay, z) => {
    const mv = q => [q[0] + inset, q[1]], paths = lay.map(p => thin(p.map(mv), le * .6)).concat([[[LW / 2, 0], [LW / 2, H]], [[W - LW / 2, 0], [W - LW / 2, H]], [[LW * 1.5, 0], [LW * 1.5, H]], [[W - LW * 1.5, 0], [W - LW * 1.5, H]]].map(p => [{ a: p[0], b: p[1], via: [] }]));
    const S = [];
    paths.forEach((p, pi) => { p.forEach((c, i) => S.push({ ...c, pi, i, cut: [] })); });
    // same-layer crossings become shared nodes
    const G = new Map(), cs = 3, put = (k, v) => { (G.get(k) || G.set(k, []).get(k)).push(v); };
    S.forEach((s, si) => { const n = Math.ceil(Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) / 1.5), seen = new Set(); for (let q = 0; q <= n; q++) { const k = Math.floor((s.a[0] + (s.b[0] - s.a[0]) * q / n) / cs) + "," + Math.floor((s.a[1] + (s.b[1] - s.a[1]) * q / n) / cs); if (!seen.has(k)) { seen.add(k); put(k, si); } } });
    const done = new Set(), cross = [];
    for (const g of G.values()) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
      const A = S[g[i]], B = S[g[j]]; if (A.pi === B.pi && Math.abs(A.i - B.i) < 2) continue; const kk = g[i] < g[j] ? g[i] * 1e6 + g[j] : g[j] * 1e6 + g[i]; if (done.has(kk)) continue; done.add(kk);
      const d1 = [A.b[0] - A.a[0], A.b[1] - A.a[1]], d2 = [B.b[0] - B.a[0], B.b[1] - B.a[1]], D = d1[0] * d2[1] - d1[1] * d2[0]; if (Math.abs(D) < 1e-9) continue;
      const w = [B.a[0] - A.a[0], B.a[1] - A.a[1]], t = (w[0] * d2[1] - w[1] * d2[0]) / D, u = (w[0] * d1[1] - w[1] * d1[0]) / D; if (t < -1e-6 || t > 1 + 1e-6 || u < -1e-6 || u > 1 + 1e-6) continue;
      const x = A.a[0] + d1[0] * t, y = A.a[1] + d1[1] * t; let c = cross.find(c => Math.abs(c[0] - x) < .12 && Math.abs(c[1] - y) < .12); if (!c) { c = [x, y, node(x, y, z)]; cross.push(c); } A.cut.push([t, c[2]]); B.cut.push([u, c[2]]);
    }
    const ends = new Map();
    S.forEach(s => {
      const cx = s.b[0] - s.a[0], cy = s.b[1] - s.a[1], cl = cx * cx + cy * cy || 1; s.vt = s.via.map(v => [((v[0] - s.a[0]) * cx + (v[1] - s.a[1]) * cy) / cl, v[0], v[1]]);
      const ek = q => s.pi + ":" + q[0].toFixed(3) + "," + q[1].toFixed(3), end = (q, t) => { const c = s.cut.find(c => Math.abs(c[0] - t) * Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) < .12); if (c) { ends.set(ek(q), c[1]); return c[1]; } const k = ek(q); if (!ends.has(k)) ends.set(k, node(q[0], q[1], z)); return ends.get(k); };
      const pts = [[0, end(s.a, 0)], ...s.cut, [1, end(s.b, 1)]].sort((a, b) => a[0] - b[0]); s.nodes = [];
      for (let i = 1; i < pts.length; i++) { const [t0, n0] = pts[i - 1], [t1, n1] = pts[i]; if (n0 === n1) continue; const len = Math.hypot(X[n1] - X[n0], Y[n1] - Y[n0]); if (len < 1e-4) continue; const m = Math.max(1, Math.round(len / le)); let pv = n0; for (let q = 1; q <= m; q++) { const nn = q === m ? n1 : node(X[n0] + (X[n1] - X[n0]) * q / m, Y[n0] + (Y[n1] - Y[n0]) * q / m, z); el.push([pv, nn]); const lo = t0 + (t1 - t0) * (q - 1) / m, hi = t0 + (t1 - t0) * q / m; vias.push(s.vt.filter(v => v[0] > lo + .04 && v[0] < hi - .04).map(v => [(v[0] - lo) / (hi - lo), v[1], v[2]])); pv = nn; } }
    });
  });
  // points closer than half a road width are one joint: slivers would make the equations ill-conditioned
  { const f = X.map((_, i) => i), find = i => { while (f[i] !== i) i = f[i] = f[f[i]]; return i; }, edge = i => Y[i] < 1e-6 || Y[i] > H - 1e-6;
    for (const [a, b] of el) if (Math.hypot(X[a] - X[b], Y[a] - Y[b]) < LW / 2) { let i = find(a), j = find(b); if (i !== j && !(edge(i) && edge(j))) { if (edge(j)) [i, j] = [j, i]; f[j] = i; } }
    const id = new Map(), nx = [], ny = [], nz = [], get = i => { i = find(i); if (!id.has(i)) { id.set(i, nx.length); nx.push(X[i]); ny.push(Y[i]); nz.push(Z[i]); } return id.get(i); }, k = new Set(), ne = [];
    const nv = []; el.forEach(([a, b], e) => { const i = get(a), j = get(b), q = Math.min(i, j) * 1e6 + Math.max(i, j); if (i !== j && !k.has(q)) { k.add(q); ne.push([i, j]); nv.push(vias[e]); } }); vias.splice(0, vias.length, ...nv);
    X.splice(0, X.length, ...nx); Y.splice(0, Y.length, ...ny); Z.splice(0, Z.length, ...nz); el.splice(0, el.length, ...ne); }
  // roads that touch are fused: same layer side by side, or stacked in neighbouring layers
  const N = X.length, G = new Map(), cs = .8, key = (i, j, z) => (z * 4096 + i) * 4096 + j, own = new Set(el.map(e => Math.min(...e) * 1e6 + Math.max(...e)));
  for (let i = 0; i < N; i++) { const k = key(Math.floor(X[i] / cs), Math.floor(Y[i] / cs), Z[i]); (G.get(k) || G.set(k, []).get(k)).push(i); }
  const seen = new Set();
  for (let i = 0; i < N; i++) for (const [dz, lim] of [[0, LW * 1.12], [1, .62]]) {
    let zz = Z[i] + dz; if (dz) { if (K < 2) continue; if (zz === K) { if (K === 2 || !pat.rep) continue; zz = 0; } }
    const gx = Math.floor(X[i] / cs), gy = Math.floor(Y[i] / cs); let best = -1, bd = lim;
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const j of G.get(key(gx + a, gy + b, zz)) || []) { if (j === i || (!dz && j < i)) continue; const d = Math.hypot(X[i] - X[j], Y[i] - Y[j]); if (!dz && own.has(Math.min(i, j) * 1e6 + Math.max(i, j))) continue; if (d < bd) { bd = d; best = j; } }
    if (best >= 0) { const k = Math.min(i, best) * 1e6 + Math.max(i, best); if (!seen.has(k)) { seen.add(k); weld.push([i, best]); } }
  }
  const nE = el.length, nW = weld.length, M = nE + nW, st = new Float64Array(M);
  for (let i = 0; i < M; i++) st[i] = (i < nE ? 1 : .8) * Math.pow(-Math.log(1 - r() * .999), 1 / 12);   // Weibull scatter, modulus 12; fused joints 80% of a road
  return { X: Float64Array.from(X), Y: Float64Array.from(Y), Z: Uint8Array.from(Z), el: el.concat(weld), nE, st, W, H, K, rep: !!pat.rep, vias, share: share(L, W - 2 * inset, H) };
}
/* 2D frame elements, displacement control, brittle roads. Between breaks the response is linear, so every state is exact. */
function fracture(lat, onStep) {
  const { X, Y, el, nE, st, H } = lat, N = X.length, M = el.length, b = SP, A = b, I = b * b * b / 12;
  const alive = new Uint8Array(M).fill(1), k = new Float64Array(M * 5), fixed = new Uint8Array(N), u = new Float64Array(3 * N);
  for (let i = 0; i < N; i++) { fixed[i] = Y[i] < 1e-6 ? 1 : Y[i] > H - 1e-6 ? 2 : 0; u[3 * i + 1] = Y[i] / H; }     // unit pull
  for (let e = 0; e < M; e++) { const [i, j] = el[e], dx = X[j] - X[i], dy = Y[j] - Y[i], L = Math.max(Math.hypot(dx, dy), 1e-9); if (e < nE) { k[5 * e] = dx / L; k[5 * e + 1] = dy / L; k[5 * e + 2] = L; k[5 * e + 3] = A / L; k[5 * e + 4] = I; } else { k[5 * e + 3] = .7; k[5 * e + 4] = .7 * b * b / 6; } }
  const eps0 = 1e-7;
  function mul(x, y) {
    for (let i = 0; i < 3 * N; i++) y[i] = eps0 * x[i];
    for (let e = 0; e < M; e++) {
      if (!alive[e]) continue; const i = 3 * el[e][0], j = 3 * el[e][1], q = 5 * e;
      if (e >= nE) { const kt = k[q + 3], kr = k[q + 4]; for (let a = 0; a < 3; a++) { const f = (a < 2 ? kt : kr) * (x[i + a] - x[j + a]); y[i + a] += f; y[j + a] -= f; } continue; }
      const c = k[q], s = k[q + 1], L = k[q + 2], EA = k[q + 3], EI = k[q + 4], dx = x[j] - x[i], dy = x[j + 1] - x[i + 1], n = EA * (dx * c + dy * s), v = dy * c - dx * s, t1 = x[i + 2] - v / L, t2 = x[j + 2] - v / L, g = 2 * EI / L, m1 = g * (2 * t1 + t2), m2 = g * (t1 + 2 * t2), V = (m1 + m2) / L;
      y[i] += -n * c - V * s; y[i + 1] += -n * s + V * c; y[i + 2] += m1; y[j] += n * c + V * s; y[j + 1] += n * s - V * c; y[j + 2] += m2;
    }
  }
  const dg = new Float64Array(3 * N), res = new Float64Array(3 * N), z = new Float64Array(3 * N), p = new Float64Array(3 * N), Ap = new Float64Array(3 * N);
  function solve(tol, maxit) {
    dg.fill(eps0);
    for (let e = 0; e < M; e++) { if (!alive[e]) continue; const i = 3 * el[e][0], j = 3 * el[e][1], q = 5 * e; let a, d, r; if (e >= nE) { a = d = k[q + 3]; r = k[q + 4]; } else { const c = k[q], s = k[q + 1], L = k[q + 2], B = 12 * k[q + 4] / (L * L * L); a = k[q + 3] * c * c + B * s * s; d = k[q + 3] * s * s + B * c * c; r = 4 * k[q + 4] / L; } dg[i] += a; dg[j] += a; dg[i + 1] += d; dg[j + 1] += d; dg[i + 2] += r; dg[j + 2] += r; }
    mul(u, Ap); let rz = 0, r0 = 0;
    for (let i = 0; i < N; i++) for (let a = 0; a < 3; a++) { const q = 3 * i + a; res[q] = fixed[i] ? 0 : -Ap[q]; z[q] = res[q] / dg[q]; p[q] = z[q]; rz += res[q] * z[q]; } r0 = rz; if (rz < 1e-16) return 0;
    let it = 0; for (; it < maxit && rz > tol * tol * r0 && rz > 1e-14; it++) { mul(p, Ap); let pap = 0; for (let q = 0; q < 3 * N; q++) pap += p[q] * Ap[q]; const al = rz / pap; let rn = 0; for (let i = 0; i < N; i++) for (let a = 0; a < 3; a++) { const q = 3 * i + a; if (fixed[i]) continue; u[q] += al * p[q]; res[q] -= al * Ap[q]; z[q] = res[q] / dg[q]; rn += res[q] * z[q]; } const be = rn / rz; rz = rn; for (let q = 0; q < 3 * N; q++) p[q] = z[q] + be * p[q]; }
    return it;
  }
  const sig = new Float64Array(M);
  function stress() {
    for (let e = 0; e < M; e++) { if (!alive[e]) { sig[e] = 0; continue; } const i = 3 * el[e][0], j = 3 * el[e][1], q = 5 * e; if (e >= nE) { sig[e] = k[q + 3] * Math.hypot(u[i] - u[j], u[i + 1] - u[j + 1]) / b; continue; } const c = k[q], s = k[q + 1], L = k[q + 2], dx = u[j] - u[i], dy = u[j + 1] - u[i + 1], n = (dx * c + dy * s) / L, v = (dy * c - dx * s) / L, t1 = u[i + 2] - v, t2 = u[j + 2] - v, m = 2 / L * Math.max(Math.abs(2 * t1 + t2), Math.abs(t1 + 2 * t2)); sig[e] = Math.abs(n) + m * b / 2; }
    mul(u, Ap); let F = 0; for (let i = 0; i < N; i++) if (fixed[i] === 2) F += Ap[3 * i + 1]; return F * H;
  }
  const linked = () => {                       // still one piece? pieces that came loose are frozen where they are
    const g = Array.from({ length: N }, () => []); for (let e = 0; e < M; e++) if (alive[e]) { g[el[e][0]].push(el[e][1]); g[el[e][1]].push(el[e][0]); }
    const vis = new Uint8Array(N), q = []; let ok = false;
    for (const side of [1, 2]) { for (let i = 0; i < N; i++) if (fixed[i] === side && !vis[i]) { vis[i] = side; q.push(i); } while (q.length) { const i = q.pop(); if (side === 1 && fixed[i] === 2) ok = true; for (const j of g[i]) if (!vis[j]) { vis[j] = side; q.push(j); } } }
    for (let i = 0; i < N; i++) if (!vis[i]) fixed[i] = 3; return ok;
  };
  const snaps = [], when = new Int16Array(M).fill(9999); let lam = 0, F0 = 0, step = 0, its = 0, whole = linked();
  for (; step < 90; step++) {
    its += solve(step ? 2e-3 : 1e-4, step ? 1500 : 6000); const F = stress(); if (!step) F0 = F;
    let lm = Infinity; for (let e = 0; e < M; e++) if (sig[e] > 1e-9) lm = Math.min(lm, st[e] * H / sig[e] / H);
    const live = whole && F > F0 * .015;
    if (live) lam = Math.max(lam, lm);
    snaps.push({ e: lam, F: F * lam, k: F, u: Float32Array.from({ length: 2 * N }, (_, q) => u[(q >> 1) * 3 + (q & 1)]), s: Float32Array.from(sig) });
    if (onStep) onStep(step); if (!live) break;
    const cap = Math.max(1, Math.ceil(M * (N > 3000 ? .012 : .006))), c = []; for (let e = 0; e < M; e++) if (sig[e] > 1e-9 && st[e] / sig[e] <= lam * 1.02) c.push(e);
    c.sort((a, b) => st[a] / sig[a] - st[b] / sig[b]); for (const e of c.slice(0, cap)) { alive[e] = 0; when[e] = step + 1; } whole = linked();
  }
  const end = snaps[snaps.length - 1].e, peak = Math.max(...snaps.map(s => s.F));
  return { snaps, end, peak, E: F0, steps: step, its, when, M, loose: Uint8Array.from(fixed, v => +(v === 3)) };
}
function simulate(id, dens, W, H, seed, onStep) { const lat = buildLattice(id, dens, W, H, seed), f = fracture(lat, onStep); return { lat, f }; }

/* ---------- neural network: 8 tanh neurons, 2 linear outputs, each row may know only one output ---------- */
function Net(nIn, nHid, seed) { const r = rng(seed), g = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.283185 * r()), n = nHid * (nIn + 1) + 2 * (nHid + 1), w = new Float64Array(n); for (let i = 0; i < n; i++) w[i] = g() * .35; return { nIn, nHid, w, m: new Float64Array(n), v: new Float64Array(n), t: 0 }; }
function forward(N, x, h) { const { nIn, nHid, w } = N; let q = 0; for (let j = 0; j < nHid; j++) { let a = w[q + nIn]; for (let i = 0; i < nIn; i++) a += w[q + i] * x[i]; h[j] = Math.tanh(a); q += nIn + 1; } const y = [0, 0]; for (let o = 0; o < 2; o++) { let a = w[q + nHid]; for (let j = 0; j < nHid; j++) a += w[q + j] * h[j]; y[o] = a; q += nHid + 1; } return y; }
function train(N, D, epochs, lr, l2) {
  const { nIn, nHid, w, m, v } = N, g = new Float64Array(w.length), h = new Float64Array(nHid), B = nHid * (nIn + 1); let loss = 0; const cnt = [0, 0]; D.forEach(d => cnt[d.o]++);
  for (let ep = 0; ep < epochs; ep++) {
    g.fill(0); loss = 0;
    for (const d of D) { const y = forward(N, d.x, h), e = y[d.o] - d.y, c = 1 / cnt[d.o]; loss += e * e * c; const q = B + d.o * (nHid + 1); for (let j = 0; j < nHid; j++) { const b = 2 * e * c * w[q + j] * (1 - h[j] * h[j]), p = j * (nIn + 1); g[q + j] += 2 * e * c * h[j]; for (let i = 0; i < nIn; i++) g[p + i] += b * d.x[i]; g[p + nIn] += b; } g[q + nHid] += 2 * e * c; }
    N.t++; const b1 = 1 - Math.pow(.9, N.t), b2 = 1 - Math.pow(.999, N.t);
    for (let i = 0; i < w.length; i++) { const G = g[i] + 2 * l2 * w[i]; m[i] = .9 * m[i] + .1 * G; v[i] = .999 * v[i] + .001 * G * G; w[i] -= lr * (m[i] / b1) / (Math.sqrt(v[i] / b2) + 1e-8); }
  }
  return loss;
}
root.Core = { LW, LH, SP, TZ, P, infill, density, tile, buildLattice, fracture, simulate, Net, forward, train, rng };
if (typeof module !== "undefined") module.exports = root.Core;
if (typeof WorkerGlobalScope !== "undefined" && root instanceof WorkerGlobalScope) root.onmessage = e => { if (e.data.tile) { const c = new OffscreenCanvas(1, 1); tile(c, e.data.o); const b = c.transferToImageBitmap(); return root.postMessage({ tile: e.data.tile, b }, [b]); } const { id, dens, W, H, seed, job } = e.data, lat = buildLattice(id, dens, W, H, seed); root.postMessage({ job, lat }); root.postMessage({ job, lat, f: fracture(lat, step => step % 4 || root.postMessage({ job, step })) }); };
})(typeof self !== "undefined" ? self : globalThis);
