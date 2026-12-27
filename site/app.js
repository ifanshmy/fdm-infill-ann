{
const $ = i => document.getElementById(i), { P } = Core, ids = Object.keys(P), still = matchMedia("(prefers-reduced-motion:reduce)").matches;
const px = Math.min(2, devicePixelRatio || 1);
let id = "gyroid", dens = 40, fil = "#f2661f", stage = null, sim = null, t = 0, playing = false, si = 0, open = 0, job = 0, seed = 11, lastT = 0, stress = false;
const maxD = i => P[i].full ? 100 : i === "lightning" ? 60 : 90;

/* ---------- flat drawings of a layer ---------- */
let painter = null, gen = 0; const waiting = new Map();
function drawTile(cv, id, d, w, h) {
  const o = { id, d, w, h, px: Math.min(1.5, px), bg: getComputedStyle($("top")).backgroundColor, fil }; if (!painter) return Core.tile(cv, o);
  const key = ++gen; cv.dataset.key = key; waiting.set(key, cv); painter.postMessage({ tile: key, o });
}

/* ---------- pattern picker ---------- */
$("pats").innerHTML = ids.map(i => `<button data-i="${i}"><canvas></canvas>${P[i].n}</button>`).join("");
$("pats").onclick = e => { const b = e.target.closest("button"); if (b) choose(b.dataset.i, dens); };
const FIL = [["Orange", "#f2661f"], ["White", "#e4e2dc"], ["Yellow", "#f9b700"], ["Cyan", "#00a6c8"], ["Magenta", "#e0287d"]];
$("sw").innerHTML = FIL.map((f, i) => `<button style="--c:${f[1]}" aria-label="${f[0]} filament" aria-pressed="${!i}"></button>`).join("");
[...$("sw").children].forEach((b, i) => b.onclick = () => { fil = FIL[i][1]; document.documentElement.style.setProperty("--fil", fil); [...$("sw").children].forEach(c => c.setAttribute("aria-pressed", c === b)); stage?.color(fil); thumbs(); redrawAtlas(); });
const thumbs = () => $("pats").querySelectorAll("button").forEach(b => drawTile(b.firstChild, b.dataset.i, 25, 84, 62));

/* ---------- material curve through the measured points ---------- */
function curveOf(i, d) { const m = Data.strengthAt(i, d); if (!m) return null; const E = m.E, S = m.S, eb = m.e / 100, eu = Math.max(S / E * 1.02, Math.min(eb, 2.6 * S / E)), n = E * eu / S; return { ...m, eb, eu, f: x => x <= eu ? S * (1 - Math.pow(1 - x / eu, n)) : S * (1 - .1 * (x - eu) / Math.max(eb - eu, 1e-9)) }; }
let cur = null;
function choose(i, d) {
  id = i; dens = Math.min(d, maxD(i)); $("dens").max = maxD(i); $("dens").value = dens; $("densO").textContent = dens + "%"; cur = curveOf(id, dens); playing = false; t = 0; si = 0; open = 0; acc = 0; $("pull").textContent = "Pull to failure"; $("scrub").value = 0;
  $("pats").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.i === id)); $("at").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.i === id && +b.dataset.d === dens));
  const m = Data.PAT[id]; $("pn").textContent = P[id].n; $("pd").textContent = Data.NOTE[id];
  $("pm").textContent = m ? `Lab result at 40% infill: ${m[2].toFixed(1)} ± ${m[3]} MPa strength, ${m[0]} MPa stiffness, ${m[4]}% strain at break, ${m[6].toFixed(2)} g.` : "No published tensile result was found for this pattern, so only its geometry and breaking order are shown.";
  $("rank").querySelectorAll("button").forEach(b => b.classList.toggle("sel", b.dataset.i === id)); compute(); drawCurve(); read();
}
let worker = null; const spawn = () => { const s = $("core-src"); return new Worker(s ? URL.createObjectURL(new Blob([s.textContent], { type: "text/javascript" })) : "core.js"); }; try { worker = spawn(); if (window.OffscreenCanvas) { painter = spawn(); painter.onerror = () => { painter = null; thumbs(); redrawAtlas(); }; painter.onmessage = e => { const c = waiting.get(e.data.tile); waiting.delete(e.data.tile); if (!c || +c.dataset.key !== e.data.tile) return e.data.b.close(); c.width = e.data.b.width; c.height = e.data.b.height; c.getContext("2d").drawImage(e.data.b, 0, 0); e.data.b.close(); }; } } catch { }
/* ---------- printing: the welcome, and a quick replay for every new piece ---------- */
let first = true, pr = null; const ease = x => 1 - Math.pow(1 - x, 3), spring = x => 1 - Math.exp(-6 * x) * Math.cos(9 * x);
function shown(lat) { if (!stage) return; stage.load(lat); if (still) { first = false; return; } pr = { warm: 0, ms: first ? 2600 : 850, intro: first }; if (first) { stage.clamp(0); stage.look(-1.15, .3, 78); first = false; } else stage.clamp(1); stage.print(0); }
function printing(now) { if (!pr) return; if (pr.warm < 3) { pr.warm++; pr.t0 = now; }   // let the graphics finish loading before the clock starts
  const x = (now - pr.t0) / pr.ms; stage.print(x >= 1 ? 99 : ease(x) * .35 * 18 + x * .65 * 18); if (pr.intro) { const c = Math.max(0, Math.min(1, (now - pr.t0 - 2100) / 1100)); stage.clamp(spring(c)); if (c > .16 && !pr.hit) { pr.hit = 1; stage.kick(.5); } if (c < 1) return; stage.clamp(1); } if (x >= 1) pr = null; }
function skipPrint() { if (pr) { pr = null; stage.print(99); stage.clamp(1); } }
function got(r) { sim = r; stage?.load(r.lat, r.f); $("stat").textContent = "Ready"; paint(); }
let wait = 0;
function compute() { const j = ++job; sim = null; $("stat").textContent = "Solving the forces"; clearTimeout(wait); wait = setTimeout(() => { const a = { id, dens, W: 20, H: 30, seed, job: j }; const local = () => setTimeout(() => { if (j !== job) return; const lat = Core.buildLattice(id, dens, 20, 30, seed); shown(lat); setTimeout(() => { if (j === job) got({ lat, f: Core.fracture(lat) }); }, 60); }, 30); if (!worker) return local(); if (busy) { worker.terminate(); worker = spawn(); } busy = true; worker.onmessage = e => { const m = e.data; if (m.f) busy = false; if (m.job !== job) return; if (m.f) got({ lat: m.lat, f: m.f }); else if (m.lat) shown(m.lat); else $("stat").textContent = `Solving the forces, step ${m.step + 1}`; }; worker.onerror = () => { worker = null; local(); }; worker.postMessage(a); }, 120); }
let busy = false;

/* ---------- the pull ---------- */
const eps = () => (cur ? cur.eb : .05) * Math.min(t, 1);
function target() { if (!sim) return 0; const s = sim.f.snaps, lam = t * sim.f.end; if (t >= 1) return s.length - 1; let k = 0; while (k + 1 < s.length && s[k].e < lam) k++; return k; }
function paint() { if (stage && sim) stage.pose(si, eps() * 30, sim.f.snaps[si].e ? Math.min(1, t * sim.f.end / sim.f.snaps[si].e) : t, open); read(); }
function read() {
  $("legT").textContent = sim && si >= sim.f.snaps.length - 1 ? "Highest stress each strand reached before the break" : "Stress in each strand now";
  const e = eps(), done = sim && si >= sim.f.snaps.length - 1, s = cur ? done ? 0 : cur.f(e) : null; $("sig").textContent = cur ? s.toFixed(1) + " MPa" : done ? "Broken" : "No lab value"; $("strn").textContent = cur ? (e * 100).toFixed(2) + "% strain" : "Breaking order only"; $("scrubO").textContent = cur ? (e * 30).toFixed(2) + " mm over 30 mm" : Math.round(Math.min(t, 1) * 100) + "%";
  if (sim) { let n = 0; for (let k = 0; k < sim.f.M; k++) if (sim.f.when[k] <= si) n++; $("stat").textContent = !t ? "Ready" : done ? `Broken${cur ? ` at ${cur.S.toFixed(1)} MPa` : ""}` : n ? `${n} ${n > 1 ? "joints and strands" : "strand or joint"} broken` : "Stretching, nothing broken yet"; }
  $("kind").textContent = !cur ? "" : { measured: "Strength measured in the lab at this setting.", scaled: "Lab strength at 40%, scaled with a published density curve.", extrapolated: "Outside the tested 20 to 80% range. Treat as a rough guide." }[cur.kind]; mark();
}
function tick(now) {
  const dt = Math.min(120, now - lastT); lastT = now;
  if (playing && sim) { const near = si > 0 && si < sim.f.snaps.length - 1; if (t < 1) t = Math.min(1, t + dt / (near ? 15000 : 7500)); const k = target(); if (si < k) { acc += dt; while (si < k && acc > 55) { si++; acc -= 55; } } if (t >= 1 && si >= sim.f.snaps.length - 1) { if (!open) stage?.kick(1.1); open = Math.min(2.2, open + dt * .012); if (open >= 2.2) { playing = false; $("pull").textContent = "Pull again"; } } $("scrub").value = t * 1000; paint(); }
  if (stage && vis) { printing(now); stage.frame(now); } requestAnimationFrame(tick);
}
let acc = 0, vis = true; new IntersectionObserver(e => vis = e[0].isIntersecting).observe($("stage"));
$("pull").onclick = () => { if (!sim) return; skipPrint(); if (open >= 2.2) { t = 0; si = 0; open = 0; acc = 0; } if (still) { t = 1; si = sim.f.snaps.length - 1; open = 2.2; $("scrub").value = 1000; return paint(); } playing = !playing; $("pull").textContent = playing ? "Pause" : "Continue"; };
$("scrub").oninput = e => { skipPrint(); playing = false; t = e.target.value / 1000; $("pull").textContent = t >= 1 ? "Pull again" : t ? "Continue" : "Pull to failure"; si = target(); open = t >= 1 ? 2.2 : 0; paint(); };
$("reset").onclick = () => { seed++; choose(id, dens); };
$("dens").oninput = e => choose(id, +e.target.value);
const cut = () => { $("cutO").textContent = $("cut").value + " of 18"; stage?.cut(+$("cut").value); }; $("cut").oninput = cut;
$("view").onclick = () => { stress = !stress; $("view").classList.add("used"); $("view").setAttribute("aria-pressed", stress); $("view").textContent = stress ? "Show plastic" : "Show stress"; stage?.mode(+stress); $("leg").hidden = !stress; };
$("rl").onclick = () => stage?.turn(-.25, 0); $("rr").onclick = () => stage?.turn(.25, 0); $("zi").onclick = () => stage?.turn(0, 0, .85); $("zo").onclick = () => stage?.turn(0, 0, 1.18);

/* ---------- small charts ---------- */
function axes(svg, x0, x1, y0, y1, xt, yt, xl, yl) { const w = svg.clientWidth, h = svg.clientHeight, l = 36, b = 38, X = v => l + (v - x0) / (x1 - x0) * (w - l - 10), Y = v => h - b - (v - y0) / (y1 - y0) * (h - b - 20); svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
  return { X, Y, s: yt.map(v => `<line x1="${l}" x2="${w - 10}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${l - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`).join("") + xt.map(v => `<text x="${X(v)}" y="${h - b + 17}" text-anchor="middle">${v}</text>`).join("") + `<text x="${w - 10}" y="${h - 4}" text-anchor="end">${xl}</text>` + (yl ? `<text x="0" y="11">${yl}</text>` : "") }; }
const pathOf = (f, a, b, A) => { let d = ""; for (let i = 0; i <= 60; i++) { const x = a + (b - a) * i / 60; d += (i ? "L" : "M") + A.X(x).toFixed(1) + " " + A.Y(f(x)).toFixed(1); } return d; };
let ax = null;
function drawCurve() { const s = $("curve"); if (!cur) { s.innerHTML = ""; ax = null; return; } const xm = Math.max(4, Math.ceil(cur.e * 1.12)), ym = Math.max(20, Math.ceil(cur.S * 1.15 / 10) * 10); ax = axes(s, 0, xm, 0, ym, [0, xm / 2, xm], [0, ym / 2, ym], "Strain, %", "Stress, MPa"); s.innerHTML = ax.s + `<path d="${pathOf(x => cur.f(x / 100), 0, cur.e, ax)}" fill="none" stroke="var(--ink)" stroke-opacity=".3" stroke-width="2"/><path id="cp" fill="none" stroke="var(--fil)" stroke-width="4"/><circle id="cd" r="6" fill="var(--fil)" stroke="var(--ink)" stroke-width="2"/>`; mark(); }
function mark() { if (!ax || !cur || !$("cp")) return; const e = eps() * 100, done = sim && si >= sim.f.snaps.length - 1; $("cp").setAttribute("d", pathOf(x => cur.f(x / 100), 0, Math.max(e, .001), ax) + (done ? `L${ax.X(cur.e)} ${ax.Y(0)}` : "")); $("cd").setAttribute("cx", ax.X(e)); $("cd").setAttribute("cy", ax.Y(done ? 0 : cur.f(e / 100))); }

/* ---------- atlas ---------- */
const DD = [10, 20, 40, 60, 80, 100];
$("at").innerHTML = `<thead><tr><th scope="col">Pattern</th>${DD.map(d => `<th scope="col">${d}%</th>`).join("")}</tr></thead><tbody>${ids.map(i => `<tr data-i="${i}"><th scope="row">${P[i].n}<small>${Data.PAT[i] ? Data.PAT[i][2].toFixed(1) + " MPa at 40%" : "not lab tested"}</small></th>${DD.map(d => `<td>${d > maxD(i) ? `<span class="na">${d === 100 ? "Not offered" : "Not drawn above 60%"}</span>` : `<button data-i="${i}" data-d="${d}" aria-label="${P[i].n} at ${d}%"><canvas></canvas></button>`}</td>`).join("")}</tr>`).join("")}</tbody>`;
$("at").onclick = e => { const b = e.target.closest("button"); if (!b) return; choose(b.dataset.i, +b.dataset.d); $("top").scrollIntoView(); };
const paintRow = r => r.querySelectorAll("button").forEach((c, k) => painter ? drawTile(c.firstChild, c.dataset.i, +c.dataset.d, 150, 150) : setTimeout(() => drawTile(c.firstChild, c.dataset.i, +c.dataset.d, 150, 150), k * 30));
const io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); e.target.dataset.on = 1; paintRow(e.target); } }, { rootMargin: "500px" }); $("at").querySelectorAll("tbody tr").forEach(r => io.observe(r));
function redrawAtlas() { $("at").querySelectorAll("tr[data-on]").forEach(paintRow); }

/* ---------- lab ranking ---------- */
const MET = [["Strength", 2, 3, " MPa", 1], ["Stiffness", 0, 1, " MPa", 0], ["Strain at break", 4, 5, "%", 1], ["Strength per gram", -1, 0, " MPa/g", 1]]; let met = 0;
$("met").innerHTML = MET.map((m, i) => `<button aria-pressed="${!i}">${m[0]}</button>`).join(""); [...$("met").children].forEach((b, i) => b.onclick = () => { met = i; [...$("met").children].forEach((c, j) => c.setAttribute("aria-pressed", j === i)); ranks(); grow(); });
$("rank").className = "bars"; $("rank").onclick = e => { const b = e.target.closest("button"); if (b) { choose(b.dataset.i, 40); $("top").scrollIntoView(); } };
function ranks() { const [, a, s, u, dp] = MET[met], v = Object.entries(Data.PAT).map(([i, m]) => [i, a < 0 ? m[2] / m[6] : m[a], a < 0 ? 0 : m[s]]).sort((x, y) => y[1] - x[1]), mx = Math.max(...v.map(x => x[1] + x[2])); $("rank").innerHTML = v.map(([i, x, sd]) => `<button data-i="${i}" class="${i === id ? "sel" : ""}"><span>${P[i].n}</span><i><em style="width:calc((100% - 7.5em)*${(x / mx).toFixed(4)})"></em><u>${x.toFixed(dp)}${u}</u></i></button>`).join(""); $("rank").querySelectorAll("em").forEach((e, k) => { const w = e.offsetWidth * v[k][2] / v[k][1]; e.parentNode.style.setProperty("--s", w.toFixed(1) + "px"); }); }

/* ---------- trade-off ---------- */
function trade() {
  let s = $("t1"); s.style.height = "300px"; let A = axes(s, 10, 90, 0, 25, [20, 40, 60, 80], [0, 10, 20], "Infill, %"), o = A.s; const st = { linear: "", gyroid: "7 5", cubic: "2 4" }; let k = 0;
  for (const n in Data.DEN.fit) { o += `<path d="${pathOf(x => Data.fitAt(Data.DEN.fit[n], x), 20, 80, A)}" fill="none" stroke="var(--ink)" stroke-width="2" stroke-dasharray="${st[n]}"/>` + Data.DEN.pts[n].map(p => `<circle cx="${A.X(p[0])}" cy="${A.Y(p[1])}" r="5" fill="${n === "cubic" ? "var(--fil)" : "var(--ink)"}"/>`).join("") + `<g transform="translate(${A.X(46)} ${A.Y(8.6 - 2.6 * k++)})"><line x2="30" stroke="var(--ink)" stroke-width="2" stroke-dasharray="${st[n]}"/><text x="38" y="4">${n[0].toUpperCase() + n.slice(1)}</text></g>`; } s.innerHTML = o;
  s = $("t2"); s.style.height = "300px"; A = axes(s, 10, 60, 0, 1.8, [20, 35, 50], [0, .6, 1.2, 1.8], "Infill, %"); const m = [20, 35, 50].map(d => { const r = Data.ABA.filter(q => q[1] === d); return [d, r.reduce((a, q) => a + q[3], 0) / r.length]; });
  s.innerHTML = A.s + `<polyline points="${m.map(p => A.X(p[0]) + "," + A.Y(p[1])).join(" ")}" fill="none" stroke="var(--fil)" stroke-width="4"/>` + Data.ABA.map(p => `<circle cx="${A.X(p[1])}" cy="${A.Y(p[3])}" r="5" fill="var(--ink)" fill-opacity=".55"/>`).join("") + m.map(p => `<text x="${A.X(p[0]) + 12}" y="${A.Y(p[1]) - 12}" font-weight="700" style="font-size:15px">${p[1].toFixed(2)}</text>`).join("");
}

/* ---------- size check ---------- */
const LD = [20, 35, 50].map(d => { const r = Data.ABA.filter(q => q[1] === d); return [d, r.reduce((a, q) => a + q[3], 0) / r.length]; });
function check() {
  const d = +$("cD").value, need = +$("cS").value, tol = +$("cT").value, S = Data.fitAt(Data.DEN.fit.linear, d), k = d < 35 ? 0 : 1, dev = LD[k][1] + (LD[k + 1][1] - LD[k][1]) * (d - LD[k][0]) / 15, mm = dev * 1.15, a = S >= need, b = mm <= tol;
  $("cDo").textContent = d + "%"; $("cSo").textContent = need.toFixed(1) + " MPa"; $("cTo").textContent = "\u00b1" + tol.toFixed(2) + " mm"; $("cA").textContent = S.toFixed(1) + " MPa"; $("cAn").textContent = a ? "strong enough" : "too weak"; $("cB").textContent = mm.toFixed(2) + " mm"; $("cBn").textContent = b ? "off in length, within tolerance" : "off in length, out of tolerance";
  $("cV").textContent = a && b ? "Release: both checks pass." : a ? "Scrap: strong enough, but the wrong size." : b ? "Scrap: right size, but too weak." : "Scrap: both checks fail.";
  const s = $("cal"), w = s.clientWidth, H = 230; s.style.height = H + "px"; s.setAttribute("viewBox", `0 0 ${w} ${H}`); const L = w - 90, g = Math.min(L * .32, mm * 40 / 115 * L), y = 96, bone = (x0, x1, h1, h2) => { const m = (x1 - x0) * .24, q = (x1 - x0) * .07; return `M${x0} ${y - h1}H${x0 + m}C${x0 + m + q} ${y - h1} ${x0 + m + q} ${y - h2} ${x0 + m + 2 * q} ${y - h2}H${x1 - m - 2 * q}C${x1 - m - q} ${y - h2} ${x1 - m - q} ${y - h1} ${x1 - m} ${y - h1}H${x1}V${y + h1}H${x1 - m}C${x1 - m - q} ${y + h1} ${x1 - m - q} ${y + h2} ${x1 - m - 2 * q} ${y + h2}H${x0 + m + 2 * q}C${x0 + m + q} ${y + h2} ${x0 + m + q} ${y + h1} ${x0 + m} ${y + h1}H${x0}Z`; };
  const x0 = 10, x1 = 10 + L, xt = x1 - Math.min(L * .32, tol * 40 / 115 * L);
  s.innerHTML = `<path d="${bone(x0, x1, 44, 20)}" fill="none" stroke="var(--ink)" stroke-width="1.5" stroke-dasharray="6 5"/><path d="${bone(x0, x1 - g, 42, 18.5)}" fill="var(--fil)"/><line x1="${xt}" x2="${xt}" y1="30" y2="166" stroke="var(--hot)" stroke-width="2"/><text x="${xt - 6}" y="26" text-anchor="end" style="font-size:14px">Shortest allowed</text><line x1="${x1 - g}" x2="${x1}" y1="182" y2="182" stroke="var(--ink)" stroke-width="2"/><line x1="${x1 - g}" x2="${x1 - g}" y1="150" y2="188" stroke="var(--ink)"/><line x1="${x1}" x2="${x1}" y1="150" y2="188" stroke="var(--ink)"/><text x="${x1}" y="208" text-anchor="end" style="font-size:15px;font-weight:600">${mm.toFixed(2)} mm short</text><text x="${x0}" y="208" style="font-size:14px">Printed: ${(115 - mm).toFixed(2)} mm</text>`;
}
for (const i of ["cD", "cS", "cT"]) $(i).oninput = check;

/* ---------- learning ---------- */
const NAMES = ["Layer", "Infill", "Bed", "Grid", "Triangles", "Cubic", "Zig zag", "Rectilinear"], EP = 1200, h8 = new Float64Array(8); let net, hist, learning = false;
$("aP").innerHTML = Data.CODES.map(c => `<option value="${c}">${P[c].n}</option>`).join(""); $("aP").value = "cubic";
const input = () => Data.enc($("aP").value, +$("aL").value, +$("aI").value, +$("aB").value), sd = Data.SC;
function errs() { const e = [0, 0], c = [0, 0]; for (const r of Data.ROWS) { const y = Core.forward(net, r.x, h8)[r.o]; e[r.o] += (y - r.y) ** 2; c[r.o]++; } return [e[0] / c[0], e[1] / c[1]]; }
function wipe() { net = Core.Net(8, 8, 1); hist = [errs()]; learning = false; $("train").textContent = "Train"; net2(); }
function net2() {
  const s = $("net"), w = s.clientWidth, n = w < 520, H = n ? 360 : 430; s.style.height = H + "px"; s.setAttribute("viewBox", `0 0 ${w} ${H}`); const xi = n ? 92 : 120, xh = w * .56, xo = w - (n ? 74 : 104), yi = k => 22 + k * (H - 44) / 7, yo = k => H * (k ? .66 : .34), x = input(), y = Core.forward(net, x, h8); let o = "", q = 0;
  const line = (a, b, c, d, v) => `<line x1="${a}" y1="${b}" x2="${c}" y2="${d}" stroke="${v > 0 ? "var(--ink)" : "var(--fil)"}" stroke-width="${Math.min(7, .3 + Math.abs(v) * 5).toFixed(2)}" stroke-opacity="${Math.min(.85, .12 + Math.abs(v)).toFixed(2)}"/>`;
  for (let j = 0; j < 8; j++) { for (let i = 0; i < 8; i++) o += line(xi, yi(i), xh, yi(j), net.w[q + i]); q += 9; } for (let k = 0; k < 2; k++) { for (let j = 0; j < 8; j++) o += line(xh, yi(j), xo, yo(k), net.w[q + j]); q += 9; }
  for (let i = 0; i < 8; i++) { const on = i < 3 || x[i]; o += `<circle cx="${xi}" cy="${yi(i)}" r="9" fill="${on ? "var(--ink)" : "var(--tone)"}" stroke="var(--ink)" stroke-width="2"/><text x="${xi - 16}" y="${yi(i) + 5}" text-anchor="end" style="font-size:14px">${NAMES[i]}</text><circle cx="${xh}" cy="${yi(i)}" r="13" fill="var(--tone)" stroke="var(--ink)" stroke-width="2"/><circle cx="${xh}" cy="${yi(i)}" r="${(11 * Math.abs(h8[i])).toFixed(1)}" fill="${h8[i] > 0 ? "var(--ink)" : "var(--fil)"}"/>`; }
  ["Strength", "Length"].forEach((t, k) => o += `<circle cx="${xo}" cy="${yo(k)}" r="15" fill="var(--ink)"/><text x="${xo + 22}" y="${yo(k) + 5}" style="font-size:14px;font-weight:600">${t}</text>`); s.innerHTML = o;
  $("aS").textContent = net.t ? (y[0] * sd.uSd + sd.uMean).toFixed(1) + " MPa" : "Untrained"; $("aD").textContent = net.t ? Math.max(0, y[1] * sd.lSd + sd.lMean).toFixed(2) + "%" : "Untrained"; $("aLo").textContent = (+$("aL").value).toFixed(2) + " mm"; $("aIo").textContent = $("aI").value + "%"; $("aBo").textContent = $("aB").value + " °C"; $("ep").textContent = `Pass ${net.t} of ${EP}`;
  const l = $("loss"), mx = Math.max(1.2, Math.ceil(Math.max(...hist[0]) * 2) / 2), A = axes(l, 0, EP, 0, mx, [0, 600, 1200], [0, mx], "Passes"); const pl = k => hist.map((e, i) => (i ? "L" : "M") + A.X(Math.min(EP, i * 12)).toFixed(1) + " " + A.Y(Math.min(mx, e[k])).toFixed(1)).join(""); l.innerHTML = A.s + `<path d="${pl(0)}" fill="none" stroke="var(--ink)" stroke-width="2.5"/><path d="${pl(1)}" fill="none" stroke="var(--fil)" stroke-width="2.5"/><text x="${A.X(EP)}" y="12" text-anchor="end">Dark: strength. Colour: length.</text>`;
}
function learn() { if (!learning) return; Core.train(net, Data.ROWS, 12, .01, .05); hist.push(errs()); net2(); if (net.t >= EP) { learning = false; $("train").textContent = "Trained"; } else requestAnimationFrame(learn); }
$("train").onclick = () => { if (net.t >= EP) return; if (still) { while (net.t < EP) { Core.train(net, Data.ROWS, 12, .01, .05); hist.push(errs()); } $("train").textContent = "Trained"; return net2(); } learning = !learning; $("train").textContent = learning ? "Pause" : "Continue"; learn(); }; $("wipe").onclick = wipe; for (const i of ["aP", "aL", "aI", "aB"]) $(i).oninput = net2;
function held() { [["h1", 0, 40, 60, [40, 50, 60]], ["h2", 1, 0, 1.8, [0, .6, 1.2, 1.8]]].forEach(([i, o, a, b, tk]) => { const s = $(i); s.style.height = "300px"; const A = axes(s, a, b, a, b, tk, tk, "Measured", "Predicted"); s.innerHTML = A.s + `<line x1="${A.X(a)}" y1="${A.Y(a)}" x2="${A.X(b)}" y2="${A.Y(b)}" stroke="var(--ink)" stroke-dasharray="4 5"/>` + Data.ROWS.map((r, k) => r.o === o ? `<circle cx="${A.X(r.raw)}" cy="${A.Y(Data.LOO[k])}" r="6" fill="var(--fil)" stroke="var(--ink)" stroke-width="1.5"><title>Measured ${r.raw.toFixed(2)}, predicted ${Data.LOO[k].toFixed(2)}</title></circle>` : "").join(""); }); }

/* ---------- text lists ---------- */
$("qa").innerHTML = [["Why is infill pattern an input?", "At the same 40% infill, lab strength ranged from 13.3 MPa for lightning to 26.4 MPa for concentric. Leaving the pattern out would hide a factor of two."], ["How can a network read a word like gyroid?", "The pattern is one-hot coded. Each of the five patterns gets its own input node, set to 1 when it is used and 0 when it is not. That is why four settings become eight input nodes."], ["Why supervised learning?", "Every printed specimen comes with a measured strength and length, so the correct answer is known. Unsupervised learning would only group prints, and reinforcement learning would break a part for every trial."], ["Why does concentric win?", "Its strands run along the pulling direction in a straight test piece. In a part loaded sideways the same loops would be a weaker choice."], ["Why is lightning so weak?", "It only grows where the top skin needs support, so few strands connect one end of the part to the other."], ["Is stress against stretch the same as stress-strain?", "Almost. Strain is stretch divided by the original length, so both curves have the same shape for one piece. Strain is preferred because it does not depend on how long the piece is."], ["Has the proposed network been trained?", "Not on its own data. The version here learns from published results by two other groups. Their printers and specimens differ, so it demonstrates the method and is not a design tool."]].map(([a, b]) => `<details><summary>${a}</summary><p>${b}</p></details>`).join("");
$("refs").innerHTML = [["Vendittoli, Polini, Walter & Geißelsöder 2024. Using Bayesian regularized artificial neural networks to predict the tensile strength of additively manufactured polylactic acid parts. <i>Applied Sciences</i> 14(8): 3184.", "https://doi.org/10.3390/app14083184", "Training data for strength"], ["Fetecau, Stan & Boazu 2025. Artificial neural network modeling of mechanical properties of 3D-printed polyamide 12 and its fiber-reinforced composites. <i>Polymers</i> 17(5): 677.", "https://doi.org/10.3390/polym17050677", "One network with two outputs"], ["Wu et al. 2025. Optimizing FDM printing parameters via orthogonal experiments and neural networks for enhanced dimensional accuracy and efficiency. <i>Coatings</i> 15(10): 1117.", "https://doi.org/10.3390/coatings15101117", "Neural network for size error"], ["Kadauw 2025. Neural network optimization of mechanical properties of ABS-like photopolymer utilizing stereolithography (SLA) 3D printing. <i>Journal of Manufacturing and Materials Processing</i> 9(4): 116.", "https://doi.org/10.3390/jmmp9040116", "Neural networks for SLA"], ["Sanchaniya et al. 2025. Effect of infill pattern design on tensile strength of fused deposition modelled specimens. <i>Environment. Technology. Resources.</i> 4: 375-382.", "https://doi.org/10.17770/etr2025vol4.8409", "Lab values for 18 patterns"], ["Fekiač et al. 2025. Influence of infill geometry and density on the mechanical properties of 3D-printed polylactic acid structure. <i>Journal of Manufacturing and Materials Processing</i> 9(4): 134.", "https://doi.org/10.3390/jmmp9040134", "Strength against density"], ["Abas et al. 2022. Parametric investigation and optimization to study the effect of process parameters on the dimensional deviation of fused deposition modeling of 3D printed parts. <i>Polymers</i> 14(17): 3667.", "https://doi.org/10.3390/polym14173667", "Training data for length deviation"], ["Bambu Lab. Fill pattern introduction. <i>Bambu Lab Wiki</i>.", "https://wiki.bambulab.com/en/software/bambu-studio/fill-patterns", "Slicer pattern list"], ["Bambu Lab. Bambu Studio source code, folder <i>src/libslic3r/Fill</i>. Licence AGPL-3.0.", "https://github.com/bambulab/BambuStudio", "Formulas for the infill shapes"]].map(([t, u, w]) => `<li><span>${t}</span><span>${w}<small><a href="${u}">${u.replace("https://", "")}</a></small></span></li>`).join("");

try { stage = Stage($("gl")); } catch (e) { $("gl").hidden = true; $("stat").textContent = "3D view needs WebGL"; console.warn(e); }
/* ---------- motion: everything is visible without it, and it is off when the viewer asks for less ---------- */
function grow() { if (!still) $("rank").querySelectorAll("em").forEach((e, k) => e.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1.03)", offset: .75 }, { transform: "scaleX(1)" }], { duration: 760, delay: k * 28, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" })); }
if (!still) {
  const h = document.querySelector("h1"), words = h.textContent.split(" "); h.setAttribute("aria-label", h.textContent); h.innerHTML = words.map(w => `<span class="w" aria-hidden="true"><span>${w}</span></span>`).join(" ");
  h.querySelectorAll(".w>span").forEach((s, k) => s.animate([{ transform: "translateY(105%) scaleY(1.6)" }, { transform: "translateY(0) scaleY(1.12)", offset: .6 }, { transform: "none" }], { duration: 900, delay: 180 + k * 75, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" }));
  document.querySelector(".lead p").animate([{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }], { duration: 700, delay: 950, easing: "ease-out", fill: "backwards" });
  [[".act", -40], [".cam", -40], [".gauge", 40]].forEach(([q, x]) => document.querySelector(q).animate([{ opacity: 0, transform: `translateX(${x}px)` }, { opacity: 1, transform: "none" }], { duration: 800, delay: 2300, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" }));
  // headings stretch like a pulled strand and snap back
  const pull = e => e.animate([{ transform: "scaleY(1.55)", letterSpacing: "-.05em" }, { transform: "scaleY(.9)", letterSpacing: "-.012em", offset: .45 }, { transform: "scaleY(1.04)", offset: .72 }, { transform: "none" }], { duration: 820, easing: "ease-out" });
  const rise = (e, k) => e.animate([{ opacity: .15, transform: "translateY(34px)" }, { opacity: 1, transform: "none" }], { duration: 650, delay: k * 80, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" });
  const wipe = e => e.animate([{ clipPath: "inset(-20px 100% -20px -20px)" }, { clipPath: "inset(-20px -20px -20px -20px)" }], { duration: 1300, easing: "cubic-bezier(.4,.1,.2,1)" });
  const seen = new IntersectionObserver(es => es.forEach(e => { if (!e.isIntersecting) return; seen.unobserve(e.target); const x = e.target; if (x.tagName === "H2") pull(x); else if (x.id === "rank") grow(); else if (x.tagName === "svg") wipe(x); else [...x.children].forEach(rise); }), { rootMargin: "0px 0px -8% 0px" });
  document.querySelectorAll("main h2,#rank,.fit,.loop,#t1,#t2,#h1,#h2,#cal").forEach(e => { if (e.tagName === "H2") e.style.transformOrigin = "0 100%"; seen.observe(e); });
  // filament laid along the top edge as the page is read, and the part turns as it leaves
  const [strand, nozzle] = $("fila").children, lead = document.querySelector(".lead"); let queued = false, last = -1;
  const onScroll = () => { queued = false; const y = scrollY, m = document.documentElement.scrollHeight - innerHeight, p = m > 0 ? Math.min(1, y / m) : 0; strand.style.transform = `scaleX(${p})`; nozzle.style.transform = `translateX(${p * innerWidth}px)`; nozzle.style.opacity = p > .002 ? 1 : 0; const q = Math.min(1, y / $("stage").offsetHeight), wide = innerWidth > 900; if (q === last) return; last = q; lead.style.transform = wide ? `translateY(${q * 90}px)` : ""; lead.style.opacity = wide ? Math.max(0, 1 - q * 1.3) : ""; };
  addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(onScroll); } }, { passive: true }); onScroll();
}

/* ---------- start ---------- */
ranks(); wipe(); cut(); choose(id, dens); thumbs(); trade(); check(); held(); const ro = new ResizeObserver(() => { drawCurve(); trade(); check(); net2(); held(); ranks(); }); ro.observe(document.querySelector("main")); document.fonts?.ready.then(ranks); requestAnimationFrame(tick);
matchMedia("(prefers-color-scheme:dark)").addEventListener("change", () => { thumbs(); redrawAtlas(); }); new MutationObserver(() => { thumbs(); redrawAtlas(); }).observe(document.documentElement, { attributeFilter: ["data-theme"] });
const hot = window.claude?.hot; hot?.snapshot?.(() => ({ id, dens, fil })); hot?.ready?.(d => { if (d?.id && P[d.id]) { choose(d.id, d.dens); const k = FIL.findIndex(f => f[1] === d.fil); if (k > 0) $("sw").children[k].click(); } });
}
