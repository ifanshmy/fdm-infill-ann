/* Photo-style 3D test rig. Strands are instanced beads whose ends are moved every frame by the fracture result. */
function Stage(canvas) {
  const T = THREE, W = 20, H = 30, ND = 18, LH = Core.LH;
  const r = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  const sharpest = Math.min(devicePixelRatio || 1, 1.25); r.setPixelRatio(sharpest); r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.shadowMap.autoUpdate = false;   // redrawn only when the part changes, not when the camera moves
  const sc = new T.Scene(), cam = new T.PerspectiveCamera(24, 1, 1, 400), rig = new T.Group(); sc.add(rig); rig.position.set(-W / 2, -H / 2, 0);
  // studio light: three soft boxes baked into an environment map
  const es = new T.Scene(), box = (x, y, z, w, h, i, c) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c || "#fff").multiplyScalar(i), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); es.add(m); };
  es.background = new T.Color("#6d7276"); box(-14, 10, 10, 9, 14, 9); box(16, 4, 6, 5, 16, 4, "#dfeaff"); box(0, 18, 2, 16, 8, 5); box(4, -14, 8, 18, 6, .5); box(0, 3, -18, 22, 12, 1.3);
  const pm = new T.PMREMGenerator(r); sc.environment = pm.fromScene(es, .03).texture;
  const key = new T.DirectionalLight("#fff6ea", 2.6); key.position.set(-26, 34, 44); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -24, right: 24, top: 30, bottom: -30, near: 10, far: 120 }); key.shadow.bias = -.0006; key.shadow.normalBias = .03; key.shadow.radius = 5; sc.add(key);
  // brushed steel grips
  const cv = document.createElement("canvas"); cv.width = cv.height = 256; const g = cv.getContext("2d"), rnd = Core.rng(3); g.fillStyle = "#808080"; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 2600; i++) { const v = 96 + rnd() * 70 | 0; g.fillStyle = `rgba(${v},${v},${v},.5)`; g.fillRect(rnd() * 256 - 40, rnd() * 256, 60 + rnd() * 160, 1); }
  const br = new T.CanvasTexture(cv); br.wrapS = br.wrapT = T.RepeatWrapping; br.repeat.set(.06, .06);
  const steel = new T.MeshStandardMaterial({ color: "#a9adb0", metalness: 1, roughness: .34, roughnessMap: br, bumpMap: br, bumpScale: .02 }), dark = new T.MeshStandardMaterial({ color: "#2a2d30", metalness: .7, roughness: .5 });
  const t = ND * LH, NECK = 4, plastic = new T.MeshStandardMaterial({ color: "#f2661f", roughness: .36, envMapIntensity: 1.05 });
  const lc = document.createElement("canvas"); lc.width = lc.height = 128; { const c = lc.getContext("2d"); c.fillStyle = "#fff"; c.fillRect(0, 0, 128, 128); c.strokeStyle = "#333"; c.lineWidth = 7; for (let k = -128; k < 256; k += 32) { c.beginPath(); c.moveTo(k, 0); c.lineTo(k + 128, 128); c.stroke(); } }
  const lt = new T.CanvasTexture(lc); lt.wrapS = lt.wrapT = T.RepeatWrapping; lt.repeat.set(.4, .4); plastic.bumpMap = lt; plastic.bumpScale = .05;
  function grip() {                                 // y = 0 is the end of the gauge length, the jaws start NECK mm further out
    const G = new T.Group(), add = (geo, m, x, y, z) => { const o = new T.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; G.add(o); return o; };
    // solid shoulder and tab, printed in the same 18 layers
    const b = new T.Shape(), w0 = W / 2, w1 = 13.4; b.moveTo(-w0, -.05); b.lineTo(w0, -.05); b.bezierCurveTo(w0, 1.9, w0 + .7, 3.2, w1, NECK - .2); b.lineTo(w1, 15); b.lineTo(-w1, 15); b.lineTo(-w1, NECK - .2); b.bezierCurveTo(-w0 - .7, 3.2, -w0, 1.9, -w0, -.05);
    const slab = new T.ExtrudeGeometry(b, { depth: LH - .1, bevelEnabled: true, bevelSize: .05, bevelThickness: .045, bevelSegments: 2, curveSegments: 14 }), tab = new T.InstancedMesh(slab, plastic, ND), M = new T.Matrix4(); for (let k = 0; k < ND; k++) tab.setMatrixAt(k, M.makeTranslation(0, 0, k * LH + .05)); tab.castShadow = tab.receiveShadow = true; tab.frustumCulled = false; G.add(tab); G.tab = tab; G.jaws = new T.Group(); G.add(G.jaws);
    const sh = new T.Shape(), w = 16, h = 11, c = 1; sh.moveTo(-w + c, 0); sh.lineTo(w - c, 0); sh.lineTo(w, c); sh.lineTo(w, h); sh.lineTo(-w, h); sh.lineTo(-w, c); sh.closePath();
    const jaw = new T.ExtrudeGeometry(sh, { depth: 5, bevelEnabled: true, bevelSize: .2, bevelThickness: .2, bevelSegments: 3 });
    add(jaw, steel, 0, NECK, t + .26); add(jaw, steel, 0, NECK, -5.26);               // faces pressed on the plastic
    const tooth = new T.CylinderGeometry(.34, .34, 31, 3); for (let k = 0; k < 13; k++) for (const [z, r] of [[t + .02, Math.PI], [-.02, 0]]) { const o = add(tooth, dark, 0, NECK + .55 + k * .82, z); o.rotation.set(r, 0, Math.PI / 2); }   // ridges bite about 0.15 mm into the tab
    for (const x of [-11, 11]) { add(new T.CylinderGeometry(1.7, 1.7, 1.1, 6), dark, x, NECK + 6.4, t + 6).rotation.x = Math.PI / 2; add(new T.CylinderGeometry(2.3, 2.3, .4, 40), steel, x, NECK + 6.4, t + 5.6).rotation.x = Math.PI / 2; }
    add(new T.BoxGeometry(24, 14, 15), dark, 0, NECK + 18, t / 2); add(new T.CylinderGeometry(5, 5, 40, 48), steel, 0, NECK + 44, t / 2); return G;
  }
  // print head for the welcome: brass nozzle, heater block, finned cooler
  const head3 = new T.Group(); { const brass = new T.MeshStandardMaterial({ color: "#c99a3a", metalness: 1, roughness: .28 }), add = (g, m, z) => { const o = new T.Mesh(g, m); o.rotation.x = Math.PI / 2; o.position.z = z; o.castShadow = true; head3.add(o); }; add(new T.CylinderGeometry(1.5, .28, 2, 24), brass, 1); add(new T.CylinderGeometry(1.9, 1.9, 1, 6), brass, 2.5); add(new T.BoxGeometry(6, 3.4, 4.6), steel, 4.7); for (let k = 0; k < 7; k++) add(new T.CylinderGeometry(2.9, 2.9, .5, 32), steel, 7.4 + k * 1.05); add(new T.CylinderGeometry(1.2, 1.2, 9, 20), dark, 10.5); head3.visible = false; head3.scale.setScalar(.85); rig.add(head3); }
  const top = grip(), bot = grip(); top.position.set(W / 2, H, 0); bot.position.set(W / 2, 0, t); bot.rotation.x = Math.PI; rig.add(top, bot);
  for (let k = 0; k < ND; k++) bot.tab.setMatrixAt(k, new T.Matrix4().makeTranslation(0, 0, (ND - 1 - k) * LH + .05));   // this grip is upside down, so its layers count from the other face
  // one bead: six sides, tapered ends, 36 triangles
  const seg = 6, pos = [], nor = [], off = [], idx = [], ring = (t, o, rad, na) => { for (let i = 0; i < seg; i++) { const a = i / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), k = Math.sqrt(1 - na * na); pos.push(t, c * rad, s * rad); nor.push(na, c * k, s * k); off.push(o); } };
  ring(0, -.2, .1, -.8); ring(0, 0, 1, 0); ring(1, 0, 1, 0); ring(1, .2, .1, .8);
  for (let k = 0; k < 3; k++) for (let i = 0; i < seg; i++) { const a = k * seg + i, b = k * seg + (i + 1) % seg; idx.push(a, b, a + seg, b, b + seg, a + seg); }
  const base = new T.InstancedBufferGeometry(); base.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); base.setAttribute("normal", new T.Float32BufferAttribute(nor, 3)); base.setAttribute("off", new T.Float32BufferAttribute(off, 1)); base.setIndex(idx);
  const U = { uCut: { value: 99 }, uMode: { value: 0 }, uWhite: { value: 0 }, uPrint: { value: 99 } };
  const head = `uniform float uCut; uniform float uPrint; attribute vec3 iA; attribute vec3 iB; attribute vec4 iP; attribute float off; varying vec4 vP; varying float vO;\n`;
  const body = `vec3 D=iB-iA; float LL=length(D); vec3 dd=LL>1e-5?D/LL:vec3(0.,1.,0.); vec3 nn=vec3(-dd.y,dd.x,0.); float bk=step(.5,iP.y); float tp=1.-bk*(.35+.4*iP.w)*position.x; vP=iP; float yf=clamp(iA.y/30.,0.,1.); vO=iP.z+(mod(iP.z,2.)<.5?yf:1.-yf);`;
  const place = `vec3 transformed = iA + D*position.x*mix(1.,.45+.5*iP.w,bk) + dd*off*tp + nn*position.y*.232*tp + vec3(0.,0.,1.)*position.z*.118*tp; if(iP.z>uCut||vO>uPrint) transformed=vec3(0.);`;   // discard would stop the GPU skipping covered strands
  const patch = depth => sh => { Object.assign(sh.uniforms, U); sh.vertexShader = head + sh.vertexShader; if (depth) sh.vertexShader = sh.vertexShader.replace("#include <begin_vertex>", body + place); else sh.vertexShader = sh.vertexShader.replace("#include <beginnormal_vertex>", body + "vec3 objectNormal = normalize(dd*normal.x + nn*normal.y + vec3(0.,0.,1.)*normal.z);").replace("#include <begin_vertex>", place);
    sh.fragmentShader = "uniform float uCut; uniform float uMode; uniform float uWhite; uniform float uPrint; varying vec4 vP; varying float vO;\nvec3 heat(float t){ t=clamp(t,0.,1.); vec3 a=vec3(.035,.03,.09), b=vec3(.24,.03,.22), c=vec3(.75,.08,.09), d=vec3(1.,.55,.08), e=vec3(1.,.95,.6); return t<.25?mix(a,b,t*4.):t<.5?mix(b,c,t*4.-1.):t<.75?mix(c,d,t*4.-2.):mix(d,e,t*4.-3.); }\n" + sh.fragmentShader;
    sh.fragmentShader = depth ? sh.fragmentShader : sh.fragmentShader.replace("vec4 diffuseColor = vec4( diffuse, opacity );", "float dp=clamp((min(min(uCut,uPrint),17.)-vP.z)/9.,0.,1.); vec3 base=diffuse*(.97+.06*vP.w); float wh=clamp(pow(vP.x,3.)*uWhite,0.,.55)+step(.5,vP.y)*.4; base=mix(base,vec3(.93,.91,.88),wh); base=mix(base,heat(vP.x*.95),uMode); vec4 diffuseColor=vec4(base*(1.-.62*dp),opacity);"); };
  const mat = new T.MeshStandardMaterial({ color: "#f2661f", roughness: .36, envMapIntensity: 1.05 }); mat.onBeforeCompile = patch(false);
  const dep = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }); dep.onBeforeCompile = patch(true);
  const mesh = new T.Mesh(base, mat); mesh.customDepthMaterial = dep; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; mesh.visible = false; rig.add(mesh);
  let L = null, F = null, A, B, P, beads = [], peak = null, yaw = .46, pitch = .08, dist = 134, need = true, open3 = 0, shake = 0, moved = true; const aim = { yaw, pitch, dist };
  function load(lat, f) {
    L = lat; F = f || null; beads = []; const by = Array.from({ length: lat.K }, () => []); for (let e = 0; e < lat.nE; e++) by[lat.Z[lat.el[e][0]]].push(e);
    for (let z = ND - 1; z >= 0; z--) for (const e of by[lat.rep ? z % lat.K : Math.min(lat.K - 1, Math.floor(z * lat.K / ND))]) { const v = lat.vias[e], [m, n] = lat.el[e]; if (v && v.length) { const q = v[v.length >> 1], ox = q[1] - (lat.X[m] + (lat.X[n] - lat.X[m]) * q[0]), oy = q[2] - (lat.Y[m] + (lat.Y[n] - lat.Y[m]) * q[0]); beads.push([e, z, 0, q[0], 0, 0, ox, oy], [e, z, q[0], 1, ox, oy, 0, 0]); } else beads.push([e, z, 0, 1, 0, 0, 0, 0]); }
    mesh.geometry.dispose(); const geo = mesh.geometry = base.clone();   // three.js remembers the strand count and buffers of a geometry it has drawn, so each piece needs its own
    const c = beads.length; for (const [k, n] of [["iA", 3], ["iB", 3], ["iP", 4]]) geo.setAttribute(k, new T.InstancedBufferAttribute(new Float32Array(c * n), n).setUsage(T.DynamicDrawUsage));
    geo.instanceCount = c; A = geo.attributes.iA; B = geo.attributes.iB; P = geo.attributes.iP; const rn = Core.rng(5); for (let i = 0; i < c; i++) { P.array[4 * i + 2] = beads[i][1]; P.array[4 * i + 3] = rn(); } mesh.visible = true;
    if (F) { peak = new Float32Array(F.M); for (const s of F.snaps) for (let e = 0; e < F.M; e++) peak[e] = Math.max(peak[e], Math.min(1, s.s[e] * s.e)); }
    pose(0, 0, 0, 0);
  }
  /* snapshot index, grip travel in mm, load level 0-1, extra opening after separation */
  function pose(si, travel, load, open) {
    if (!L) return; const s = F && F.snaps[Math.min(si, F.snaps.length - 1)], u = s && s.u, a = A.array, b = B.array, p = P.array, last = F && si >= F.snaps.length - 1, d = travel + open, se = s ? s.e || F.end : 0, X = L.X, Y = L.Y;
    for (let i = 0; i < beads.length; i++) { const [e, z, t0, t1, x0, y0, x1, y1] = beads[i], m = L.el[e][0], n = L.el[e][1], zz = (z + .5) * LH, fall = last && F.loose[m] ? open * open * 14 : 0, ax = X[m] + (u ? u[2 * m] * d : 0), ay = Y[m] + (u ? u[2 * m + 1] * d : 0) - fall, bx = X[n] + (u ? u[2 * n] * d : 0), by = Y[n] + (u ? u[2 * n + 1] * d : 0) - fall, gone = F && F.when[e] <= si;
      a[3 * i] = ax + (bx - ax) * t0 + x0; a[3 * i + 1] = ay + (by - ay) * t0 + y0; a[3 * i + 2] = zz; b[3 * i] = ax + (bx - ax) * t1 + x1; b[3 * i + 1] = ay + (by - ay) * t1 + y1; b[3 * i + 2] = zz;
      if (gone) { if (t0 > 0) { a[3 * i] = b[3 * i] = bx; a[3 * i + 1] = b[3 * i + 1] = by; } else { b[3 * i] = ax + (X[n] - X[m]) * .5; b[3 * i + 1] = ay + (Y[n] - Y[m]) * .5; } }   // a torn strand keeps its rest length on one side
      p[4 * i] = !s ? 0 : last ? peak[e] : Math.min(1, s.s[e] * se) * load; p[4 * i + 1] = gone ? 1 : 0; }
    A.needsUpdate = B.needsUpdate = P.needsUpdate = true; lift = d; top.position.y = H + d; rig.position.y = -H / 2 - d / 2; U.uWhite.value = last ? 1 : load; need = moved = true;
  }
  function size() { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; r.setSize(w, h, false); cam.aspect = w / h; if (w > 900) cam.setViewOffset(w, h, 0, -h * .115, w, h); else cam.clearViewOffset(); cam.updateProjectionMatrix(); need = true; }
  new ResizeObserver(size).observe(canvas); size();
  let lift = 0, pace = 9, prev = 0, busy = 0, avg = 16, quality = 1, crisp = true, turnNo = 0;
  const ratio = v => { r.setPixelRatio(v); r.setSize(canvas.clientWidth, canvas.clientHeight, false); };
  function draw() {
    const D = dist * (cam.aspect < .8 ? 1.12 : 1), q = shake * Math.sin(performance.now() * .09); cam.position.set(Math.sin(yaw) * Math.cos(pitch) * D, Math.sin(pitch) * D, Math.cos(yaw) * Math.cos(pitch) * D + 2); cam.lookAt(q * .3, q, 1.5);
    if (moved && (turnNo++ % 4 === 0 || crisp)) { r.shadowMap.needsUpdate = true; moved = false; } r.render(sc, cam);
  }
  /* speeds are per second, so a slow device still finishes on time. Resolution drops while moving if frames run late, then sharpens at rest */
  function frame(now) {
    const dt = Math.min(500, now - prev), k = calm ? 1 : 1 - Math.exp(-pace * dt / 1000), dy = aim.yaw - yaw, dp = aim.pitch - pitch, dd = aim.dist - dist; prev = now;
    if (Math.abs(dy) + Math.abs(dp) + Math.abs(dd) * .01 > 5e-4) { yaw += dy * k; pitch += dp * k; dist += dd * k; need = true; }
    if (shake > .01) { shake *= Math.exp(-dt / 110); need = true; }
    if (!need) { if (now - busy > 220 && (!crisp || moved)) { if (!crisp) { crisp = true; ratio(sharpest); } moved = true; draw(); } return; }
    if (now - busy < 150) { avg += (dt - avg) * .12; if (avg > 24 && quality > .5) { quality *= .84; avg = 16; ratio(sharpest * quality); } } busy = now; need = false;
    if (crisp && quality < 1) ratio(sharpest * quality); crisp = quality === 1; draw();
  }
  const calm = matchMedia("(prefers-reduced-motion:reduce)").matches, near3 = 34, far3 = 150, home = 134;
  const turn = (dx, dy, z) => { pace = 9; aim.yaw = Math.max(-1.35, Math.min(1.35, aim.yaw + dx)); aim.pitch = Math.max(-.5, Math.min(.7, aim.pitch + dy)); aim.dist = Math.max(near3, Math.min(far3, aim.dist * (z || 1))); need = true; };
  /* p = layers laid down so far, 99 = finished */
  function print(p) { U.uPrint.value = p; const on = p < ND; head3.visible = on; for (const g of [top, bot]) { g.tab.count = on ? Math.max(0, Math.floor(p)) : ND; } if (on) { const l = Math.floor(p), f = p - l, y = (l & 1 ? 1 - f : f) * H; head3.position.set(W / 2 + Math.sin(p * 41) * (W / 2 - 1), y, (l + 1) * LH); } need = moved = true; }
  /* 0 = grips out of view, 1 = clamped */
  function clamp3(c) { for (const g of [top, bot]) for (const o of g.children) if (o !== g.tab) { if (o.userData.y === undefined) o.userData.y = o.position.y; o.position.y = o.userData.y + (1 - c) * 46; } need = moved = true; }
  // the wheel never holds the page: it zooms in only at the top of a page at rest, and zooming back out hands over to scrolling
  let rolled = 0; addEventListener("scroll", () => rolled = performance.now(), { passive: true });
  canvas.addEventListener("wheel", e => { const b = canvas.getBoundingClientRect(), half = b.height * 15.5 / (dist * Math.tan(cam.fov * Math.PI / 360) * 2), out = e.deltaY > 0; if (Math.abs(e.clientX - b.x - b.width / 2) > Math.max(half, 90) || (out ? aim.dist >= home - .5 : scrollY > 2 || performance.now() - rolled < 300)) return; e.preventDefault(); if (aim.dist <= near3 && !out) return; turn(0, 0, Math.exp(Math.max(-90, Math.min(90, e.deltaY * (e.deltaMode ? 30 : 1))) * .0024)); if (out && aim.dist > home) aim.dist = home; }, { passive: false });
  const pts = new Map(); let gap = 0;
  canvas.addEventListener("pointerdown", e => { pts.set(e.pointerId, [e.clientX, e.clientY]); gap = 0; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", e => { const q = pts.get(e.pointerId); if (!q) return; const x = q[0], y = q[1]; q[0] = e.clientX; q[1] = e.clientY; if (pts.size > 1) { const [a, b] = [...pts.values()], g = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) turn(0, 0, gap / g); gap = g; } else turn((x - e.clientX) * .006, e.pointerType === "touch" ? 0 : (e.clientY - y) * .005); });
  for (const n of ["pointerup", "pointercancel"]) canvas.addEventListener(n, e => { pts.delete(e.pointerId); gap = 0; });
  return { load, pose, frame, turn, print, clamp: clamp3, kick: v => { shake = calm ? 0 : v; need = true; }, look: (y, p, d) => { pace = 2; yaw = y; pitch = p; dist = d; need = true; }, W, H, ND, color: c => { mat.color.set(c); if (!U.uMode.value) plastic.color.set(c); need = true; }, cut: n => { U.uCut.value = n - .5; need = moved = true; }, mode: m => { U.uMode.value = m; plastic.color.set(m ? "#3a3f45" : mat.color); need = true; }, info: () => ({ n: beads.length, tri: r.info.render.triangles }) };
}
