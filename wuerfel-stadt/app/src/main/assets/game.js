// Würfel-Stadt – eine zerstörbare Voxel-Stadt
'use strict';
(function () {
const W = 192, D = 192, H = 56, CS = 16;
const CX = W / CS, CY = Math.ceil(H / CS), CZ = D / CS;
const vox = new Uint8Array(W * D * H);
const idx = (x, y, z) => x + z * W + y * W * D;
const inB = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < W && y < H && z < D;
function get(x, y, z) { if (y < 0) return 1; if (!inB(x, y, z)) return 0; return vox[idx(x, y, z)]; }
function solid(x, y, z) { return get(Math.floor(x), Math.floor(y), Math.floor(z)) !== 0; }

// Farbpalette
const PAL = [0, 0x2a2a2e, 0x3b3b40, 0xe8e8e0, 0x9a9a92, 0x4f9a3a, 0xa7a49c, 0x9a4b36, 0x8fd3ff, 0x5a5550,
  0x9a0d0d, 0x2346a8, 0xf2f2f2, 0x4a4a4e, 0xf0c020, 0x6b4a2a, 0x3d8a35, 0x8a8f96, 0xd8c8a0, 0x6e5a48,
  0xc02020, 0x3a6ab0, 0x6a3a8a, 0x2a8a8a, 0xd08a30];
const B = { BED: 1, ROAD: 2, LINE: 3, WALK: 4, GRASS: 5, CONC: 6, BRICK: 7, GLASS: 8, ROOF: 9, BLOOD: 10,
  POL: 11, WHITE: 12, RUN: 13, YEL: 14, WOOD: 15, LEAF: 16, METAL: 17, BEIGE: 18, FLOOR: 19, RED: 20 };
const palC = PAL.map(c => new THREE.Color(c));

// ---------- Weltgenerator ----------
let seed = 1234567;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
function set(x, y, z, v) { if (inB(x, y, z)) vox[idx(x, y, z)] = v; }
function box(x0, y0, z0, x1, y1, z1, v) {
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) set(x, y, z, v);
}
const isAirport = (x, z) => x >= 128 && z >= 128;
const roadAt = (x, z) => !isAirport(x, z) && ((x % 32) < 8 || (z % 32) < 8);

function building(x0, z0, x1, z1, h, wall, entrX) {
  const floorH = 5;
  for (let y = 2; y < 2 + h; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const edge = x === x0 || x === x1 || z === z0 || z === z1;
    const ly = (y - 2) % floorH;
    if (ly === 0 && !edge) { set(x, y, z, B.FLOOR); continue; }
    if (!edge) continue;
    const along = (x === x0 || x === x1) ? z : x;
    const corner = (x === x0 || x === x1) && (z === z0 || z === z1);
    if (!corner && ly >= 2 && ly <= 3 && along % 3 !== 0) set(x, y, z, B.GLASS); else set(x, y, z, wall);
  }
  box(x0, 2 + h, z0, x1, 2 + h, z1, B.ROOF);
  box(x0, 3 + h, z0, x1, 3 + h, z0, wall); box(x0, 3 + h, z1, x1, 3 + h, z1, wall);
  box(x0, 3 + h, z0, x0, 3 + h, z1, wall); box(x1, 3 + h, z0, x1, 3 + h, z1, wall);
  // Tür
  const mz = (z0 + z1) >> 1, mx = (x0 + x1) >> 1;
  if (entrX) box(x0, 3, mz - 1, x0, 5, mz + 1, 0); else box(mx - 1, 3, z0, mx + 1, 5, z0, 0);
}
function tree(x, z) { box(x, 2, z, x, 6, z, B.WOOD); box(x - 2, 6, z - 2, x + 2, 9, z + 2, B.LEAF); box(x - 1, 10, z - 1, x + 1, 10, z + 1, B.LEAF); }

function genWorld() {
  box(0, 0, 0, W - 1, 0, D - 1, B.BED);
  for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
    let v = B.WALK;
    if (isAirport(x, z)) v = B.GRASS;
    else if (roadAt(x, z)) {
      v = B.ROAD;
      const lx = x % 32, lz = z % 32;
      if ((lx === 3 || lx === 4) && lz >= 8 && (z % 6) < 3) v = B.LINE;
      if ((lz === 3 || lz === 4) && lx >= 8 && (x % 6) < 3) v = B.LINE;
    }
    set(x, 1, z, v);
  }
  for (let bz = 0; bz < 6; bz++) for (let bx = 0; bx < 6; bx++) {
    const x0 = bx * 32 + 10, z0 = bz * 32 + 10, x1 = x0 + 19, z1 = z0 + 19;
    if (isAirport(x0, z0)) continue;
    if (bx === 1 && bz === 1) { // Park
      box(x0 - 1, 1, z0 - 1, x1 + 1, 1, z1 + 1, B.GRASS);
      for (let i = 0; i < 7; i++) tree(ri(x0 + 2, x1 - 2), ri(z0 + 2, z1 - 2));
      continue;
    }
    if (bx === 2 && bz === 0) { // Polizei
      building(x0, z0, x1, z1, 10, B.POL, true);
      box(x0, 8, z0 - 0, x1, 8, z0, B.WHITE); box(x0, 8, z1, x1, 8, z1, B.WHITE);
      box(x0, 8, z0, x0, 8, z1, B.WHITE); box(x1, 8, z0, x1, 8, z1, B.WHITE);
      continue;
    }
    const centre = Math.hypot(bx - 2, bz - 2) < 1.6;
    if (rnd() < 0.4 && !centre) { // zwei kleine Häuser
      const walls = [B.BRICK, B.BEIGE, B.CONC];
      building(x0, z0, x0 + 8, z1, ri(6, 14), walls[ri(0, 2)], true);
      building(x0 + 11, z0, x1, z1, ri(6, 14), walls[ri(0, 2)], false);
    } else {
      const h = centre ? ri(28, 46) : ri(12, 26);
      building(x0, z0, x1, z1, h, [B.CONC, B.BRICK, B.BEIGE, B.METAL][ri(0, 3)], rnd() < .5);
    }
  }
  // Flughafen
  box(128, 1, 128, W - 1, 1, D - 1, B.GRASS);
  box(130, 1, 168, W - 3, 1, 180, B.RUN);
  for (let x = 134; x < W - 4; x += 8) box(x, 1, 174, x + 3, 1, 174, B.WHITE);
  box(150, 1, 140, 186, 1, 167, B.RUN);
  for (let x = 128; x < 150; x++) for (let z = 128; z < 168; z++) if (z % 32 < 8 || x % 32 < 8) set(x, 1, z, B.ROAD);
  building(156, 132, 186, 146, 10, B.WHITE, false); // Terminal
  box(156, 12, 132, 186, 12, 146, B.GLASS);
  for (let y = 2; y < 30; y++) box(140, y, 150, 142, y, 152, y > 25 ? B.GLASS : B.CONC); // Tower
  box(139, 30, 149, 143, 30, 153, B.ROOF);
  plane(160, 2, 155);
  // Laternen
  for (let i = 0; i < 160; i++) {
    const x = ri(0, 127), z = ri(0, 191);
    if (get(x, 1, z) === B.WALK && get(x, 2, z) === 0 && roadAt(x + 2, z) && !roadAt(x - 3, z) ) box(x, 2, z, x, 7, z, B.METAL);
  }
}
function plane(x, y, z) { // geparkter Flieger (Würfel)
  box(x, y + 2, z, x + 22, y + 4, z + 2, B.WHITE);
  box(x + 22, y + 2, z, x + 24, y + 3, z + 2, B.WHITE);
  box(x + 8, y + 3, z - 10, x + 12, y + 3, z + 12, B.WHITE);
  box(x, y + 5, z + 1, x + 2, y + 9, z + 1, B.RED);
  box(x, y + 5, z - 3, x + 2, y + 5, z + 5, B.WHITE);
  for (let i = 3; i < 21; i += 2) set(x + i, y + 4, z - 0, B.GLASS);
  box(x + 10, y, z + 1, x + 10, y + 1, z + 1, B.BED); box(x + 20, y, z + 1, x + 20, y + 1, z + 1, B.BED);
}
genWorld();

// ---------- Renderer ----------
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8cc4ff);
scene.fog = new THREE.Fog(0x8cc4ff, 50, 150);
const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.1, 400);
scene.add(new THREE.HemisphereLight(0xeef6ff, 0x665544, 1.0));
const sun = new THREE.DirectionalLight(0xffffff, 0.7); sun.position.set(0.5, 1, 0.3); scene.add(sun);
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });

const worldMat = new THREE.MeshLambertMaterial({ vertexColors: true });
const FACES = [
  [[1, 0, 0], [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]]],
  [[-1, 0, 0], [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]]],
  [[0, 1, 0], [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]]],
  [[0, -1, 0], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]]],
  [[0, 0, 1], [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]]],
  [[0, 0, -1], [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]]]];
const chunks = new Array(CX * CY * CZ).fill(null);
const dirty = new Set();
function hash(x, y, z) { let h = x * 374761393 + y * 668265263 + z * 2147483647; h = (h ^ (h >> 13)) * 1274126177; return ((h ^ (h >> 16)) & 255) / 255; }
function buildChunk(ci) {
  const cx = ci % CX, cz = Math.floor(ci / CX) % CZ, cy = Math.floor(ci / (CX * CZ));
  const pos = [], nor = [], col = [], ind = [];
  let n = 0;
  for (let y = cy * CS; y < Math.min(H, cy * CS + CS); y++) for (let z = cz * CS; z < cz * CS + CS; z++) for (let x = cx * CS; x < cx * CS + CS; x++) {
    const v = vox[idx(x, y, z)]; if (!v) continue;
    const c = palC[v], k = 0.92 + hash(x, y, z) * 0.16;
    for (let f = 0; f < 6; f++) {
      const fn = FACES[f][0];
      const nv = get(x + fn[0], y + fn[1], z + fn[2]);
      if (nv && !(nv === B.GLASS && v !== B.GLASS)) continue;
      if (f === 3 && y === 0) continue;
      for (const p of FACES[f][1]) { pos.push(x + p[0], y + p[1], z + p[2]); nor.push(fn[0], fn[1], fn[2]); col.push(c.r * k, c.g * k, c.b * k); }
      ind.push(n, n + 1, n + 2, n, n + 2, n + 3); n += 4;
    }
  }
  let m = chunks[ci];
  if (m) { scene.remove(m); m.geometry.dispose(); chunks[ci] = null; }
  if (!n) return;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(n > 65000 ? new THREE.Uint32BufferAttribute(ind, 1) : new THREE.Uint16BufferAttribute(ind, 1));
  m = new THREE.Mesh(g, worldMat); m.matrixAutoUpdate = false;
  scene.add(m); chunks[ci] = m;
}
function markDirty(x, y, z) {
  const f = (x, y, z) => { if (inB(x, y, z)) dirty.add(Math.floor(x / CS) + Math.floor(z / CS) * CX + Math.floor(y / CS) * CX * CZ); };
  f(x, y, z); f(x - 1, y, z); f(x + 1, y, z); f(x, y - 1, z); f(x, y + 1, z); f(x, y, z - 1); f(x, y, z + 1);
}
function setV(x, y, z, v) { if (!inB(x, y, z) || y === 0) return; vox[idx(x, y, z)] = v; markDirty(x, y, z); }
for (let i = 0; i < chunks.length; i++) buildChunk(i);

// ---------- Partikel (Trümmer, Blut, Organe) ----------
const MAXP = 2500;
const pMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), MAXP);
pMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
const tmpC = new THREE.Color(); for (let i = 0; i < MAXP; i++) pMesh.setColorAt(i, tmpC);
pMesh.count = 0; pMesh.frustumCulled = false; scene.add(pMesh);
const P = [];
const dummy = new THREE.Object3D();
function spawnP(x, y, z, vx, vy, vz, color, size, opt) {
  if (P.length >= MAXP) P.shift();
  P.push(Object.assign({ x, y, z, vx, vy, vz, color, s: size, life: 12 + Math.random() * 8, rest: false, rx: Math.random() * 6, ry: Math.random() * 6, blood: false, fire: false }, opt || {}));
}
function updateParticles(dt) {
  let n = 0;
  for (let i = P.length - 1; i >= 0; i--) {
    const p = P[i];
    p.life -= dt;
    if (p.life <= 0) { P.splice(i, 1); continue; }
    if (p.fire) { p.vy += 4 * dt; p.s *= 1 - dt * 1.2; }
    else if (!p.rest) p.vy -= 30 * dt;
    if (!p.rest) {
      const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt, nz = p.z + p.vz * dt;
      if (!p.fire && solid(nx, ny, nz)) {
        if (p.blood) { // Blutfleck auf Boden/Wand
          const bx = Math.floor(nx), by = Math.floor(ny), bz = Math.floor(nz);
          const v = get(bx, by, bz);
          if (v && v !== B.GLASS && v !== B.BLOOD) { vox[idx(bx, by, bz)] = B.BLOOD; markDirty(bx, by, bz); }
          P.splice(i, 1); continue;
        }
        if (solid(p.x, ny, p.z)) { if (Math.abs(p.vy) < 3) { p.rest = true; p.y = Math.floor(p.y) + p.s / 2 + 0.001; if (!solid(p.x, p.y - 0.6, p.z)) p.rest = false; } p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; }
        if (solid(nx, p.y, p.z)) p.vx *= -0.4;
        if (solid(p.x, p.y, nz)) p.vz *= -0.4;
      } else { p.x = nx; p.y = ny; p.z = nz; p.rx += dt * p.vx; p.ry += dt * p.vz; }
      if (p.y < 1) { p.y = 1; p.rest = true; }
    } else if (!solid(p.x, p.y - p.s / 2 - 0.05, p.z)) p.rest = false;
    if (n < MAXP) {
      dummy.position.set(p.x, p.y, p.z); dummy.rotation.set(p.rest ? 0 : p.rx, p.ry, 0);
      const s = p.life < 1 ? p.s * p.life : p.s; dummy.scale.set(s, s, s);
      dummy.updateMatrix(); pMesh.setMatrixAt(n, dummy.matrix);
      tmpC.setHex(p.color); pMesh.setColorAt(n, tmpC); n++;
    }
  }
  pMesh.count = n; pMesh.instanceMatrix.needsUpdate = true; if (pMesh.instanceColor) pMesh.instanceColor.needsUpdate = true;
}

// ---------- Ton ----------
let actx = null;
function sound(type) {
  try {
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
    const len = type === 'boom' ? 1.2 : type === 'shot' ? 0.15 : 0.25;
    const buf = actx.createBuffer(1, actx.sampleRate * len, actx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) { const t = i / d.length; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, type === 'boom' ? 2 : 4); }
    const s = actx.createBufferSource(); s.buffer = buf;
    const f = actx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = type === 'boom' ? 500 : type === 'hit' ? 900 : 2500;
    const g = actx.createGain(); g.gain.value = type === 'boom' ? 1 : 0.4;
    s.connect(f); f.connect(g); g.connect(actx.destination); s.start();
  } catch (e) { }
}

// ---------- Zerstörung + Einsturz ----------
const falling = [];
function destroySphere(cx, cy, cz, r, debris) {
  const r2 = r * r, touched = [];
  for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let z = Math.floor(cz - r); z <= cz + r; z++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
    const dx = x + .5 - cx, dy = y + .5 - cy, dz = z + .5 - cz;
    if (dx * dx + dy * dy + dz * dz > r2 || !inB(x, y, z) || y === 0) continue;
    const v = vox[idx(x, y, z)]; if (!v) continue;
    if (y === 1 && r < 3) continue;
    setV(x, y, z, 0);
    if (Math.random() < debris) {
      const k = 8 / (Math.hypot(dx, dy, dz) + 1);
      spawnP(x + .5, y + .5, z + .5, dx * k + (Math.random() - .5) * 6, dy * k + Math.random() * 8, dz * k + (Math.random() - .5) * 6, PAL[v], .3 + Math.random() * .5);
    }
  }
  const R = Math.ceil(r) + 1;
  for (let y = Math.floor(cy - R); y <= cy + R; y++) for (let z = Math.floor(cz - R); z <= cz + R; z++) for (let x = Math.floor(cx - R); x <= cx + R; x++)
    if (get(x, y, z) && y > 1) touched.push([x, y, z]);
  checkSupport(touched);
}
function checkSupport(seeds) {
  const seen = new Set();
  for (const s of seeds) {
    const k0 = idx(s[0], s[1], s[2]);
    if (seen.has(k0) || !vox[k0]) continue;
    const comp = [], st = [s], local = new Set([k0]);
    let grounded = false;
    while (st.length) {
      const [x, y, z] = st.pop(); comp.push([x, y, z]);
      if (y <= 2) { grounded = true; break; }
      if (comp.length > 40000) { grounded = true; break; }
      for (const d of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const nx = x + d[0], ny = y + d[1], nz = z + d[2];
        if (!inB(nx, ny, nz)) continue; const k = idx(nx, ny, nz);
        if (vox[k] && !local.has(k)) { local.add(k); st.push([nx, ny, nz]); }
      }
    }
    local.forEach(k => seen.add(k));
    if (!grounded) makeFalling(comp);
  }
}
function makeFalling(comp) {
  // Teil ohne Halt: als Block fallen lassen
  const pos = [], col = [], nor = [], ind = []; let n = 0;
  const set = new Set(comp.map(c => idx(c[0], c[1], c[2])));
  const list = [];
  for (const [x, y, z] of comp) {
    const v = vox[idx(x, y, z)]; list.push([x, y, z, v]);
  }
  for (const [x, y, z, v] of list) {
    const c = palC[v];
    for (let f = 0; f < 6; f++) {
      const fn = FACES[f][0];
      if (inB(x + fn[0], y + fn[1], z + fn[2]) && set.has(idx(x + fn[0], y + fn[1], z + fn[2]))) continue;
      for (const p of FACES[f][1]) { pos.push(x + p[0], y + p[1], z + p[2]); nor.push(...fn); col.push(c.r, c.g, c.b); }
      ind.push(n, n + 1, n + 2, n, n + 2, n + 3); n += 4;
    }
  }
  for (const [x, y, z] of list) setV(x, y, z, 0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(new THREE.Uint32BufferAttribute(ind, 1));
  const m = new THREE.Mesh(g, worldMat); scene.add(m);
  falling.push({ mesh: m, list, dy: 0, vy: 0 });
}
function updateFalling(dt) {
  for (let i = falling.length - 1; i >= 0; i--) {
    const f = falling[i];
    f.vy -= 25 * dt; const ndy = f.dy + f.vy * dt;
    const step = Math.floor(ndy);
    let hit = false;
    for (const [x, y, z] of f.list) { const yy = y + step; if (yy < 1 || get(x, yy, z)) { hit = true; break; } }
    if (hit) {
      const fy = Math.floor(f.dy);
      scene.remove(f.mesh); f.mesh.geometry.dispose(); falling.splice(i, 1);
      const speed = Math.abs(f.vy);
      sound('boom');
      for (const [x, y, z, v] of f.list) {
        const yy = y + fy;
        if (speed > 8 && Math.random() < 0.35) { if (Math.random() < .3) spawnP(x + .5, yy + .5, z + .5, (Math.random() - .5) * 10, Math.random() * 8, (Math.random() - .5) * 10, PAL[v], .5); continue; }
        if (inB(x, yy, z) && !get(x, yy, z)) setV(x, yy, z, v);
      }
      const c = f.list[0];
      hurtArea(c[0], c[1] + fy, c[2], 5, 100);
    } else { f.dy = ndy; f.mesh.position.y = f.dy; }
  }
}

// ---------- Figuren aus Pixeln ----------
const matCache = {};
const mat = c => matCache[c] || (matCache[c] = new THREE.MeshLambertMaterial({ color: c }));
const bx = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const GEO = { leg: bx(.4, 1.4, .4), body: bx(1, 1.3, .6), arm: bx(.3, 1.2, .3), head: bx(.8, .8, .8), gun: bx(.15, .2, .7) };
const SKIN = [0xf1c27d, 0xc68642, 0x8d5524, 0xe0ac69, 0xffdbac];
const SHIRT = [0xd03030, 0x30a050, 0x3050d0, 0xe0c030, 0x9040b0, 0xffffff, 0x222222, 0xe07020];
const people = [];
function makePerson(x, z, cop) {
  const g = new THREE.Group();
  const skin = SKIN[ri(0, 4)], shirt = cop ? 0x1d3a8a : SHIRT[ri(0, 7)], pants = cop ? 0x101830 : [0x2a3a6a, 0x333333, 0x6a5a3a][ri(0, 2)];
  const add = (geo, c, x, y, z) => { const m = new THREE.Mesh(geo, mat(c)); m.position.set(x, y, z); g.add(m); return m; };
  const lL = add(GEO.leg, pants, -.22, .7, 0), lR = add(GEO.leg, pants, .22, .7, 0);
  lL.geometry = GEO.leg;
  add(GEO.body, shirt, 0, 2.05, 0);
  const aL = add(GEO.arm, shirt, -.65, 2.1, 0), aR = add(GEO.arm, shirt, .65, 2.1, 0);
  add(GEO.head, skin, 0, 3.1, 0);
  if (cop) { add(bx(.9, .25, .9), 0x101830, 0, 3.55, 0); add(GEO.gun, 0x111111, .65, 1.6, .4); }
  // Pivot der Beine nach oben verschieben
  for (const l of [lL, lR, aL, aR]) { l.geometry = l.geometry.clone(); l.geometry.translate(0, -l.geometry.parameters.height / 2, 0); l.position.y += l.geometry.parameters.height / 2; }
  g.position.set(x, 2, z); scene.add(g);
  const p = { g, x, y: 2, z, dir: rnd() * 6.28, t: rnd() * 10, cop, skin, shirt, pants, legs: [lL, lR], arms: [aL, aR], hp: cop ? 3 : 1, alive: true, shootT: 1 + rnd() * 2, panic: 0, vy: 0 };
  people.push(p); return p;
}
function groundY(x, y, z) { for (let yy = Math.floor(y + 1.5); yy >= 1; yy--) if (solid(x, yy, z)) return yy + 1; return 1; }
function freeAt(x, y, z) { return !solid(x, y + .5, z) && !solid(x, y + 2, z) && !solid(x, y + 3, z); }

function gore(p, dir) {
  const { x, z } = p, y = p.y;
  const dx = dir ? dir.x : 0, dz = dir ? dir.z : 0;
  for (let i = 0; i < 90; i++) spawnP(x, y + 1 + Math.random() * 2, z, dx * 8 + (Math.random() - .5) * 12, Math.random() * 10 + 2, dz * 8 + (Math.random() - .5) * 12, [0x9a0000, 0xc01010, 0x700000][i % 3], .15 + Math.random() * .2, { blood: true });
  const organs = [[0xd77a8a, .45], [0xd77a8a, .4], [0xc86a7a, .5], [0x6b1020, .55], [0xa01020, .4], [0x8a5070, .4], [0xeeeedd, .35], [0xeeeedd, .3], [0xe0b0a0, .35]];
  for (const [c, s] of organs) spawnP(x, y + 2, z, dx * 6 + (Math.random() - .5) * 8, Math.random() * 9 + 3, dz * 6 + (Math.random() - .5) * 8, c, s, { life: 40 });
  const parts = [[p.skin, .8], [p.shirt, .7], [p.shirt, .55], [p.pants, .45], [p.pants, .45], [p.shirt, .35], [p.shirt, .35]];
  for (const [c, s] of parts) spawnP(x, y + 2, z, dx * 7 + (Math.random() - .5) * 10, Math.random() * 10 + 4, dz * 7 + (Math.random() - .5) * 10, c, s, { life: 40 });
  // Blutlache
  for (let i = 0; i < 14; i++) { const bx = Math.floor(x + (Math.random() - .5) * 3), bz = Math.floor(z + (Math.random() - .5) * 3), by = groundY(bx + .5, y, bz + .5) - 1; if (get(bx, by, bz) && by > 0) { vox[idx(bx, by, bz)] = B.BLOOD; markDirty(bx, by, bz); } }
}
function killPerson(p, dir, byPlayer) {
  if (!p.alive) return;
  p.alive = false; scene.remove(p.g); gore(p, dir); sound('hit');
  people.splice(people.indexOf(p), 1);
  if (byPlayer) { addWanted(p.cop ? 1.5 : 0.6); money += p.cop ? 50 : 10; }
}
function hitPerson(p, dmg, dir, byPlayer) { p.hp -= dmg; p.panic = 8; if (p.hp <= 0) killPerson(p, dir, byPlayer); else { for (let i = 0; i < 12; i++) spawnP(p.x, p.y + 2, p.z, (Math.random() - .5) * 6, Math.random() * 5, (Math.random() - .5) * 6, 0xa00000, .18, { blood: true }); if (byPlayer && p.cop) addWanted(.3); } }

function updatePeople(dt) {
  for (const p of people.slice()) {
    p.t += dt;
    let speed = p.panic > 0 ? 7 : 2.2;
    if (p.panic > 0) p.panic -= dt;
    const pd = Math.hypot(player.x - p.x, player.z - p.z);
    if (p.cop && wanted >= 1) {
      p.dir = Math.atan2(player.x - p.x, player.z - p.z);
      speed = pd > 12 ? 6 : 0;
      p.shootT -= dt;
      if (pd < 45 && p.shootT <= 0) {
        p.shootT = 0.9 + Math.random();
        const ex = new THREE.Vector3(p.x, p.y + 2.6, p.z), tgt = new THREE.Vector3(player.x, player.y + (car ? 1 : 2.5), player.z);
        const dv = tgt.clone().sub(ex), dist = dv.length(); dv.normalize();
        const r = rayVox(ex, dv, dist);
        tracer(ex, r ? ex.clone().addScaledVector(dv, r.t) : tgt);
        sound('shot');
        if (!r && Math.random() < .45) damagePlayer(6);
      }
    } else if (p.panic > 0 && pd < 40) p.dir = Math.atan2(p.x - player.x, p.z - player.z) + Math.sin(p.t) * .3;
    else if (Math.random() < dt * .3) p.dir += (Math.random() - .5) * 2;
    const nx = p.x + Math.sin(p.dir) * speed * dt, nz = p.z + Math.cos(p.dir) * speed * dt;
    const onRoad = roadAt(Math.floor(nx), Math.floor(nz)) && get(Math.floor(nx), 1, Math.floor(nz)) === B.ROAD;
    const gy = groundY(nx, p.y, nz);
    if (gy - p.y <= 1.01 && freeAt(nx, gy, nz) && (!onRoad || p.panic > 0 || p.cop) && nx > 1 && nz > 1 && nx < W - 1 && nz < D - 1) { p.x = nx; p.z = nz; }
    else p.dir += 1.5 + Math.random();
    const g = groundY(p.x, p.y, p.z);
    if (g < p.y) { p.vy -= 30 * dt; p.y = Math.max(g, p.y + p.vy * dt); if (p.y === g) { if (p.vy < -22) { killPerson(p, null, false); continue; } p.vy = 0; } } else { p.y = g; p.vy = 0; }
    if (solid(p.x, p.y + 2, p.z)) { killPerson(p, null, false); continue; } // zerquetscht
    p.g.position.set(p.x, p.y, p.z); p.g.rotation.y = p.dir;
    const sw = speed > 0 ? Math.sin(p.t * speed * 2.5) * .7 : 0;
    p.legs[0].rotation.x = sw; p.legs[1].rotation.x = -sw;
    p.arms[0].rotation.x = -sw; p.arms[1].rotation.x = p.cop && wanted >= 1 ? -1.5 : sw;
    if (pd > 110 && !p.cop) { p.x = player.x + (Math.random() - .5) * 120; p.z = player.z + (Math.random() - .5) * 120; p.x = Math.max(2, Math.min(W - 3, p.x)); p.z = Math.max(2, Math.min(D - 3, p.z)); p.y = groundY(p.x, H - 2, p.z); if (!freeAt(p.x, p.y, p.z) || p.y > 3) { p.x = 10; p.z = 10; p.y = 2; } }
  }
}
function spawnCivilian() {
  for (let k = 0; k < 30; k++) {
    const x = ri(2, W - 3) + .5, z = ri(2, D - 3) + .5;
    if (get(Math.floor(x), 1, Math.floor(z)) === B.WALK && freeAt(x, 2, z)) return makePerson(x, z, false);
  }
}
for (let i = 0; i < 70; i++) spawnCivilian();

// ---------- Autos ----------
const cars = [];
const CARCOL = [0xd03030, 0x2050c0, 0xf0f0f0, 0x202020, 0xe0c020, 0x30a050, 0x808890];
function makeCar(x, z, police) {
  const g = new THREE.Group();
  const c = police ? 0xf4f4f4 : CARCOL[ri(0, 6)];
  const add = (w, h, d, col, x, y, z) => { const m = new THREE.Mesh(bx(w, h, d), mat(col)); m.position.set(x, y, z); g.add(m); return m; };
  add(3, 1.2, 6, c, 0, 1.1, 0);
  add(2.6, 1.1, 3, police ? 0x1d3a8a : c, 0, 2.2, -.3);
  add(2.4, .9, .1, 0x88ccff, 0, 2.2, 1.25);
  add(2.4, .9, .1, 0x88ccff, 0, 2.2, -1.85);
  for (const sx of [-1.4, 1.4]) for (const sz of [-1.9, 1.9]) add(.5, 1, 1, 0x111111, sx, .5, sz);
  add(.6, .3, .1, 0xffffaa, -1, 1.2, 3); add(.6, .3, .1, 0xffffaa, 1, 1.2, 3);
  let sirenR, sirenB;
  if (police) { sirenR = add(.7, .35, .5, 0xff0000, -.5, 2.9, -.3); sirenB = add(.7, .35, .5, 0x0044ff, .5, 2.9, -.3); }
  g.position.set(x, 2, z); scene.add(g);
  const car = { g, x, y: 2, z, ang: 0, speed: 0, police, hp: 6, dead: false, node: null, target: null, sirenR, sirenB, color: c, t: 0 };
  cars.push(car); return car;
}
const nodeX = i => i * 32 + 4;
function pickNext(car) {
  const [i, j] = car.node; const opts = [];
  for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const ni = i + di, nj = j + dj;
    if (ni < 0 || nj < 0 || ni > 5 || nj > 5) continue;
    if (isAirport(nodeX(ni), nodeX(nj)) && !(ni === 4 && nj === 4)) continue;
    if (car.prev && car.prev[0] === ni && car.prev[1] === nj && opts.length + 1 < 4) { opts.push([ni, nj, true]); continue; }
    opts.push([ni, nj, false]);
  }
  let o = opts.filter(q => !q[2]); if (!o.length) o = opts;
  if (car.police && wanted >= 1) o.sort((a, b) => Math.hypot(nodeX(a[0]) - player.x, nodeX(a[1]) - player.z) - Math.hypot(nodeX(b[0]) - player.x, nodeX(b[1]) - player.z));
  const n = car.police && wanted >= 1 ? o[0] : o[ri(0, o.length - 1)];
  car.prev = car.node; car.target = [n[0], n[1]];
}
function spawnCar(police, near) {
  for (let k = 0; k < 20; k++) {
    const i = ri(0, 5), j = ri(0, 5);
    if (isAirport(nodeX(i), nodeX(j))) continue;
    if (near && Math.hypot(nodeX(i) - player.x, nodeX(j) - player.z) < 35) continue;
    if (get(nodeX(i), 2, nodeX(j))) continue;
    const c = makeCar(nodeX(i), nodeX(j), police); c.node = [i, j]; pickNext(c); return c;
  }
}
for (let i = 0; i < 14; i++) spawnCar(false);
for (let i = 0; i < 2; i++) { const c = makeCar(80 + i * 4, 14, true); c.ang = 0; c.parked = true; }

function carSmash(car, nx, nz) {
  // Kollision mit Würfeln; bei hohem Tempo werden sie weggeschoben
  const fx = Math.sin(car.ang), fz = Math.cos(car.ang), rx = Math.cos(car.ang), rz = -Math.sin(car.ang);
  let blocked = false;
  for (let s = -1.3; s <= 1.31; s += 1.3) for (let y = 2; y <= 3; y++) {
    const px = nx + fx * 3.1 * Math.sign(car.speed || 1) + rx * s, pz = nz + fz * 3.1 * Math.sign(car.speed || 1) + rz * s;
    const vx = Math.floor(px), vz = Math.floor(pz);
    if (get(vx, y, vz)) {
      if (Math.abs(car.speed) > 14 && y >= 2) { const v = get(vx, y, vz); setV(vx, y, vz, 0); spawnP(vx + .5, y + .5, vz + .5, fx * car.speed * .6 + (Math.random() - .5) * 4, 4 + Math.random() * 4, fz * car.speed * .6, PAL[v], .5); car.speed *= .93; checkSupport([[vx, y + 1, vz]]); }
      else blocked = true;
    }
  }
  return blocked;
}
function updateCars(dt) {
  for (const c of cars.slice()) {
    c.t += dt;
    if (c.sirenR) { const on = Math.floor(c.t * 6) % 2 === 0; c.sirenR.visible = on; c.sirenB.visible = !on; }
    if (c.dead) { if (Math.random() < dt * 8) spawnP(c.x, c.y + 3, c.z, (Math.random() - .5), 3, (Math.random() - .5), Math.random() < .5 ? 0x333333 : 0x555555, .8, { fire: true, life: 2 }); continue; }
    if (c === car) {
      const acc = input.fwd * 30, steer = input.side;
      c.speed += acc * dt; c.speed *= 1 - dt * (input.fwd ? .4 : 1.2);
      c.speed = Math.max(-12, Math.min(38, c.speed));
      c.ang -= steer * dt * 2.2 * Math.max(-1, Math.min(1, c.speed / 8));
    } else if (!c.parked && c.target) {
      const tx = nodeX(c.target[0]), tz = nodeX(c.target[1]);
      const da = Math.atan2(tx - c.x, tz - c.z);
      const lx = Math.cos(da) * -1.8, lz = -Math.sin(da) * -1.8; // rechts fahren
      const want = Math.atan2(tx + lx - c.x, tz + lz - c.z);
      let dA = want - c.ang; while (dA > Math.PI) dA -= 6.283; while (dA < -Math.PI) dA += 6.283;
      c.ang += dA * Math.min(1, dt * 4);
      let maxS = c.police && wanted >= 1 ? 22 : 11;
      if (c.police && wanted >= 1 && Math.hypot(player.x - c.x, player.z - c.z) < 14) { maxS = 0; if (!c.dropped) { c.dropped = true; for (let k = 0; k < 2; k++) { const cp = makePerson(c.x + 3 + k, c.z, true); cp.y = groundY(cp.x, 4, cp.z); } } }
      c.speed += (maxS - c.speed) * dt * 2;
      if (Math.hypot(tx - c.x, tz - c.z) < 3) { c.node = c.target; pickNext(c); }
    } else c.speed *= 1 - dt * 3;
    const nx = c.x + Math.sin(c.ang) * c.speed * dt, nz = c.z + Math.cos(c.ang) * c.speed * dt;
    if (carSmash(c, nx, nz) || nx < 2 || nz < 2 || nx > W - 2 || nz > D - 2) { if (c === car && Math.abs(c.speed) > 15) hurtCar(c, 1); c.speed *= -.3; if (c !== car && c.target) { c.node = c.target; pickNext(c); } }
    else { c.x = nx; c.z = nz; }
    const g = groundY(c.x, c.y + 1, c.z); c.y += (g - c.y) * Math.min(1, dt * 10);
    c.g.position.set(c.x, c.y, c.z); c.g.rotation.y = c.ang;
    // Leute überfahren
    if (Math.abs(c.speed) > 6) for (const p of people.slice()) {
      if (Math.abs(p.y - c.y) < 3 && Math.hypot(p.x - c.x, p.z - c.z) < 2.6) killPerson(p, new THREE.Vector3(Math.sin(c.ang), .5, Math.cos(c.ang)), c === car);
    }
    if (c !== car && Math.abs(c.speed) > 6 && !car && Math.hypot(player.x - c.x, player.z - c.z) < 2.4 && Math.abs(player.y - c.y) < 3) { damagePlayer(25); player.vy = 10; }
    if (Math.hypot(player.x - c.x, player.z - c.z) > 140 && !c.police) { scene.remove(c.g); cars.splice(cars.indexOf(c), 1); spawnCar(false, true); }
  }
}
function hurtCar(c, d) {
  if (c.dead) return; c.hp -= d;
  if (c.hp <= 0) {
    c.dead = true; c.speed = 0;
    c.g.children.forEach(m => m.material = mat(0x2a2a2a));
    explode(c.x, c.y + 1.5, c.z, 4.5, true);
    if (c === car) exitCar();
  }
}

// ---------- Flugzeug am Himmel ----------
const fly = new THREE.Group();
{ const a = (w, h, d, col, x, y, z) => { const m = new THREE.Mesh(bx(w, h, d), mat(col)); m.position.set(x, y, z); fly.add(m); };
  a(3, 3, 22, 0xf2f2f2, 0, 0, 0); a(24, .6, 4, 0xf2f2f2, 0, 0, 1); a(.6, 4, 3, 0xc02020, 0, 3, -10); a(8, .5, 2.5, 0xf2f2f2, 0, 1, -10);
  a(1.6, 1.6, 3, 0x777777, -6, -1.2, 2); a(1.6, 1.6, 3, 0x777777, 6, -1.2, 2); }
scene.add(fly);
const flyS = { t: 0, crashed: false, vy: 0, hp: 3 };
function updatePlane(dt) {
  if (flyS.crashed) {
    flyS.vy -= 15 * dt; fly.position.y += flyS.vy * dt; fly.rotation.z += dt * 2; fly.position.x += Math.sin(fly.rotation.y) * 25 * dt; fly.position.z += Math.cos(fly.rotation.y) * 25 * dt;
    if (Math.random() < .5) spawnP(fly.position.x, fly.position.y, fly.position.z, 0, 2, 0, 0x444444, 2, { fire: true, life: 3 });
    if (solid(fly.position.x, fly.position.y - 1, fly.position.z) || fly.position.y < 2) {
      explode(fly.position.x, fly.position.y, fly.position.z, 10, false); fly.visible = false;
      flyS.crashed = false; flyS.t = -40;
    }
    return;
  }
  flyS.t += dt;
  const T = flyS.t;
  if (T < 0) { fly.visible = false; return; }
  fly.visible = true;
  // startet auf der Landebahn, steigt und fliegt eine Runde über die Stadt
  if (T < 8) { const k = T / 8; fly.position.set(135 + k * k * 50, 4 + Math.max(0, k - .6) * 20, 174); fly.rotation.set(-Math.max(0, k - .6) * .4, Math.PI / 2, 0); }
  else { const a = (T - 8) * .12; fly.position.set(96 + Math.cos(a - Math.PI / 2) * 90, 12 + Math.min(1, (T - 8) / 6) * 50, 96 + Math.sin(a - Math.PI / 2) * 78 + 0); fly.rotation.set(0, Math.PI / 2 - a, -.3); if (a > Math.PI * 2) flyS.t = -10; }
}

// ---------- Spieler ----------
const player = { x: 5, y: 2, z: 44, vy: 0, yaw: Math.PI * .75, pitch: 0, hp: 100, onGround: false };
let car = null, wanted = 0, wantedT = 0, money = 0, msgT = 0;
const WEAPONS = [
  { name: 'Hammer', rate: .35, key: 'hammer' }, { name: 'Pistole', rate: .25, key: 'pistol' }, { name: 'Schrotflinte', rate: .8, key: 'shotgun' },
  { name: 'Minigun', rate: .06, key: 'minigun' }, { name: 'Raketenwerfer', rate: .9, key: 'rocket' }, { name: 'Granate', rate: .8, key: 'grenade' }, { name: 'Mega-Bombe', rate: 3, key: 'mega' }];
let weapon = 1, fireT = 0;
const input = { fwd: 0, side: 0, jump: false, fire: false };
function addWanted(a) { wanted = Math.min(5, wanted + a); wantedT = 0; }
function damagePlayer(d) {
  if (player.hp <= 0) return;
  player.hp -= car ? d * .5 : d;
  document.getElementById('hpbar').parentElement.style.borderColor = '#f00';
  setTimeout(() => document.getElementById('hpbar').parentElement.style.borderColor = '#000', 120);
  if (player.hp <= 0) {
    showMsg('ABGEKRATZT'); gore({ x: player.x, y: player.y, z: player.z, skin: 0xf1c27d, shirt: 0x3060c0, pants: 0x2a3a6a });
    if (car) exitCar();
    setTimeout(() => { player.hp = 100; player.x = 5; player.z = 44; player.y = 2; wanted = 0; money = Math.floor(money / 2); for (const p of people.filter(q => q.cop)) { scene.remove(p.g); people.splice(people.indexOf(p), 1); } }, 2500);
  }
}
function showMsg(t) { document.getElementById('msg').textContent = t; msgT = 2.5; }
function enterExitCar() {
  if (car) return exitCar();
  let best = null, bd = 6;
  for (const c of cars) { const d = Math.hypot(c.x - player.x, c.z - player.z); if (!c.dead && d < bd) { bd = d; best = c; } }
  if (best) { car = best; best.parked = false; best.target = null; if (!best.police) addWanted(.4); showMsg(best.police ? 'POLIZEIAUTO!' : 'AUTO GEKLAUT'); }
}
function exitCar() {
  if (!car) return; const c = car; car = null; c.parked = true; c.speed = 0;
  player.x = c.x + Math.cos(c.ang) * 3; player.z = c.z - Math.sin(c.ang) * 3; player.y = groundY(player.x, c.y + 3, player.z);
}
function collidesP(x, y, z) {
  const r = .35;
  for (const dx of [-r, r]) for (const dz of [-r, r]) for (const dy of [0.05, 1, 2, 3.2]) if (solid(x + dx, y + dy, z + dz)) return true;
  return x < 1 || z < 1 || x > W - 1 || z > D - 1;
}
function updatePlayer(dt) {
  if (player.hp <= 0) return;
  if (car) { player.x = car.x; player.z = car.z; player.y = car.y; return; }
  const sp = 9, s = Math.sin(player.yaw), c = Math.cos(player.yaw);
  const mx = (-s * input.fwd + c * input.side) * sp * dt, mz = (-c * input.fwd - s * input.side) * sp * dt;
  for (const [ax, az] of [[mx, 0], [0, mz]]) {
    const nx = player.x + ax, nz = player.z + az;
    if (!collidesP(nx, player.y, nz)) { player.x = nx; player.z = nz; }
    else if (player.onGround && !collidesP(nx, player.y + 1.05, nz)) { player.x = nx; player.z = nz; player.y += 1.05; }
  }
  player.vy -= 32 * dt;
  if (input.jump && player.onGround) { player.vy = 12; }
  const ny = player.y + player.vy * dt;
  if (collidesP(player.x, ny, player.z)) {
    if (player.vy < 0) { if (player.vy < -28) damagePlayer((-player.vy - 28) * 3); player.y = Math.floor(ny) + 1; player.onGround = true; if (collidesP(player.x, player.y, player.z)) player.y = Math.floor(ny); }
    player.vy = 0;
  } else { player.y = ny; player.onGround = false; }
  if (player.y < 1) { player.y = 2; player.vy = 0; }
  if (collidesP(player.x, player.y, player.z)) player.y += 1; // aus Würfeln herausschieben
}

// ---------- Strahlen & Waffen ----------
function rayVox(o, d, maxT) {
  let x = Math.floor(o.x), y = Math.floor(o.y), z = Math.floor(o.z);
  const sx = Math.sign(d.x), sy = Math.sign(d.y), sz = Math.sign(d.z);
  const tdx = Math.abs(1 / d.x), tdy = Math.abs(1 / d.y), tdz = Math.abs(1 / d.z);
  let tx = d.x ? (sx > 0 ? x + 1 - o.x : o.x - x) * tdx : 1e9, ty = d.y ? (sy > 0 ? y + 1 - o.y : o.y - y) * tdy : 1e9, tz = d.z ? (sz > 0 ? z + 1 - o.z : o.z - z) * tdz : 1e9;
  let t = 0, n = [0, 0, 0];
  while (t < maxT) {
    if (get(x, y, z) && t > 0) return { x, y, z, t, n };
    if (tx < ty && tx < tz) { x += sx; t = tx; tx += tdx; n = [-sx, 0, 0]; }
    else if (ty < tz) { y += sy; t = ty; ty += tdy; n = [0, -sy, 0]; }
    else { z += sz; t = tz; tz += tdz; n = [0, 0, -sz]; }
  }
  return null;
}
function rayAABB(o, d, mn, mx) {
  let t0 = 0, t1 = 1e9;
  for (const a of ['x', 'y', 'z']) {
    const inv = 1 / d[a]; let ta = (mn[a] - o[a]) * inv, tb = (mx[a] - o[a]) * inv;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 > t1) return -1;
  }
  return t0;
}
function rayHit(o, d, maxT) {
  const v = rayVox(o, d, maxT); let best = v ? v.t : maxT, ent = null, type = null;
  for (const p of people) { const t = rayAABB(o, d, { x: p.x - .6, y: p.y, z: p.z - .6 }, { x: p.x + .6, y: p.y + 3.6, z: p.z + .6 }); if (t >= 0 && t < best) { best = t; ent = p; type = 'p'; } }
  for (const c of cars) { if (c === car) continue; const t = rayAABB(o, d, { x: c.x - 2, y: c.y, z: c.z - 2 }, { x: c.x + 2, y: c.y + 2.8, z: c.z + 2 }); if (t >= 0 && t < best) { best = t; ent = c; type = 'c'; } }
  if (fly.visible) { const q = fly.position; const t = rayAABB(o, d, { x: q.x - 9, y: q.y - 3, z: q.z - 9 }, { x: q.x + 9, y: q.y + 3, z: q.z + 9 }); if (t >= 0 && t < best) { best = t; ent = fly; type = 'f'; } }
  return { t: best, vox: type ? null : v, ent, type };
}
const tracers = [];
function tracer(a, b) {
  const g = new THREE.BufferGeometry().setFromPoints([a, b]);
  const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xffee88 })); scene.add(l); tracers.push({ l, t: .06 });
}
function eye() { return new THREE.Vector3(player.x, player.y + 3, player.z); }
function aimDir() { const d = new THREE.Vector3(); camera.getWorldDirection(d); return d; }
function bullet(o, d, dmg, holeR) {
  const h = rayHit(o, d, 140);
  const end = o.clone().addScaledVector(d, h.t);
  tracer(o.clone().addScaledVector(d, 1).add(new THREE.Vector3(0, -.3, 0)), end);
  if (h.type === 'p') hitPerson(h.ent, dmg, d, true);
  else if (h.type === 'c') { hurtCar(h.ent, dmg * .5); for (let i = 0; i < 4; i++) spawnP(end.x, end.y, end.z, (Math.random() - .5) * 5, Math.random() * 5, (Math.random() - .5) * 5, 0xffdd55, .12, { life: .4 }); }
  else if (h.type === 'f') hitPlane(.4);
  else if (h.vox) {
    const v = h.vox;
    if (v.y > 0) destroySphere(v.x + .5 - v.n[0] * .2, v.y + .5, v.z + .5 - v.n[2] * .2, holeR, 1);
  }
}
const projs = [];
function hitPlane(d) { flyS.hp -= d; if (flyS.hp <= 0 && !flyS.crashed) { flyS.crashed = true; flyS.hp = 3; flyS.vy = 0; explodeFx(fly.position.x, fly.position.y, fly.position.z, 6); addWanted(2); showMsg('FLUGZEUG ABGESCHOSSEN!'); } }
function fire() {
  if (player.hp <= 0) return;
  const w = WEAPONS[weapon], o = eye(), d = aimDir();
  if (car && w.key !== 'pistol' && w.key !== 'minigun' && w.key !== 'rocket') return;
  if (car) o.set(car.x, car.y + 3.5, car.z);
  if (w.key === 'hammer') {
    const h = rayHit(o, d, 5);
    if (h.type === 'p') hitPerson(h.ent, 5, d, true);
    else if (h.type === 'c') hurtCar(h.ent, 1);
    else if (h.vox) { destroySphere(h.vox.x + .5, h.vox.y + .5, h.vox.z + .5, 1.6, 1); sound('hit'); }
    return;
  }
  sound('shot');
  if (w.key === 'pistol') bullet(o, d, 1, .7);
  if (w.key === 'minigun') { const dd = d.clone().add(new THREE.Vector3((Math.random() - .5) * .05, (Math.random() - .5) * .05, (Math.random() - .5) * .05)).normalize(); bullet(o, dd, 1, .8); }
  if (w.key === 'shotgun') for (let i = 0; i < 9; i++) bullet(o, d.clone().add(new THREE.Vector3((Math.random() - .5) * .12, (Math.random() - .5) * .12, (Math.random() - .5) * .12)).normalize(), 2, .9);
  if (w.key === 'rocket' || w.key === 'grenade' || w.key === 'mega') {
    const m = new THREE.Mesh(bx(.5, .5, w.key === 'rocket' ? 1.2 : .5), mat(w.key === 'mega' ? 0xff2020 : w.key === 'rocket' ? 0x445522 : 0x335522));
    const sp = w.key === 'rocket' ? 60 : 24;
    m.position.copy(o).addScaledVector(d, 1.5); scene.add(m);
    projs.push({ m, v: d.clone().multiplyScalar(sp).add(new THREE.Vector3(0, w.key === 'rocket' ? 0 : 6, 0)), key: w.key, t: w.key === 'rocket' ? 6 : 2.5 });
  }
}
function updateProjs(dt) {
  for (let i = projs.length - 1; i >= 0; i--) {
    const p = projs[i], pos = p.m.position;
    p.t -= dt;
    if (p.key !== 'rocket') p.v.y -= 25 * dt;
    else if (Math.random() < .8) spawnP(pos.x, pos.y, pos.z, 0, 1, 0, 0xbbbbbb, .5, { fire: true, life: .8 });
    const step = p.v.clone().multiplyScalar(dt), len = step.length(), dir = step.clone().normalize();
    const h = rayHit(pos, dir, len + .3);
    let boom = p.t <= 0;
    if (h.t < len + .3) {
      if (p.key === 'rocket') boom = true;
      else { // abprallen
        if (h.vox) { const n = h.vox.n; if (n[0]) p.v.x *= -.4; if (n[1]) p.v.y *= -.4; if (n[2]) p.v.z *= -.4; p.v.multiplyScalar(.7); } else boom = true;
      }
    } else pos.add(step);
    p.m.lookAt(pos.clone().add(p.v));
    if (boom) {
      scene.remove(p.m); projs.splice(i, 1);
      if (h.type === 'f') hitPlane(5);
      explode(pos.x, pos.y, pos.z, p.key === 'mega' ? 11 : p.key === 'rocket' ? 5 : 4, true);
    }
  }
}
function explodeFx(x, y, z, r) {
  for (let i = 0; i < 40 + r * 6; i++) spawnP(x, y, z, (Math.random() - .5) * r * 4, (Math.random() - .2) * r * 3, (Math.random() - .5) * r * 4, [0xffcc33, 0xff6611, 0xff3300, 0x555555][i % 4], .6 + Math.random() * r * .2, { fire: true, life: .6 + Math.random() });
  flash.position.set(x, y + 2, z); flash.intensity = 4;
  sound('boom');
  const pd = Math.hypot(player.x - x, player.y - y, player.z - z); shake = Math.max(shake, Math.max(0, 1 - pd / 60) * r * .15);
}
function hurtArea(x, y, z, r, dmg, byPlayer) {
  for (const p of people.slice()) { const d = Math.hypot(p.x - x, p.y + 1.5 - y, p.z - z); if (d < r * 1.4) killPerson(p, new THREE.Vector3(p.x - x, 2, p.z - z).normalize(), byPlayer); }
  for (const c of cars.slice()) { const d = Math.hypot(c.x - x, c.y - y, c.z - z); if (d < r * 1.3) hurtCar(c, 10); }
  const pd = Math.hypot(player.x - x, player.y + 1.5 - y, player.z - z); if (pd < r * 1.5) damagePlayer(dmg * (1 - pd / (r * 1.5)));
}
function explode(x, y, z, r, byPlayer) {
  explodeFx(x, y, z, r);
  destroySphere(x, y, z, r, r > 8 ? .25 : .5);
  hurtArea(x, y, z, r, 70, byPlayer);
  if (byPlayer) addWanted(r > 8 ? 1.5 : .5);
}
const flash = new THREE.PointLight(0xffaa44, 0, 50); scene.add(flash);
let shake = 0;

// ---------- Steuerung ----------
const touch = 'ontouchstart' in window;
document.getElementById('ctrl').innerHTML = touch
  ? 'Links: Joystick laufen/fahren · Rechts wischen: umsehen · FEUER · SPRUNG · AUTO (ein/aussteigen) · WAFFE wechseln'
  : 'WASD laufen/fahren · Maus umsehen · Klick schießen · Leertaste springen · E Auto ein/aus · 1–7 Waffen (Hammer, Pistole, Schrotflinte, Minigun, Rakete, Granate, Mega-Bombe)';
const keys = {};
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (e.code === 'KeyE' || e.code === 'KeyF') enterExitCar();
  const n = parseInt(e.key); if (n >= 1 && n <= WEAPONS.length) weapon = n - 1;
  if (e.code === 'KeyQ') weapon = (weapon + 1) % WEAPONS.length;
});
addEventListener('keyup', e => keys[e.code] = false);
const cv = renderer.domElement;
let mouseDown = false;
cv.addEventListener('mousedown', () => { if (document.pointerLockElement !== cv) cv.requestPointerLock && cv.requestPointerLock(); mouseDown = true; });
addEventListener('mouseup', () => mouseDown = false);
addEventListener('mousemove', e => { if (document.pointerLockElement === cv) { player.yaw -= e.movementX * .0025; player.pitch = Math.max(-1.5, Math.min(1.5, player.pitch - e.movementY * .0025)); } });
addEventListener('wheel', e => { weapon = (weapon + (e.deltaY > 0 ? 1 : WEAPONS.length - 1)) % WEAPONS.length; });

const tj = { id: null, x: 0, y: 0, dx: 0, dy: 0 }, tl = { id: null, x: 0, y: 0 };
let tFire = false, tJump = false;
if (touch) {
  document.getElementById('touch').style.display = 'block';
  const joy = document.getElementById('joy'), knob = document.getElementById('knob'), look = document.getElementById('look');
  joy.addEventListener('touchstart', e => { const t = e.changedTouches[0]; tj.id = t.identifier; const r = joy.getBoundingClientRect(); tj.x = r.left + r.width / 2; tj.y = r.top + r.height / 2; e.preventDefault(); }, { passive: false });
  look.addEventListener('touchstart', e => { const t = e.changedTouches[0]; tl.id = t.identifier; tl.x = t.clientX; tl.y = t.clientY; e.preventDefault(); }, { passive: false });
  addEventListener('touchmove', e => {
    for (const t of e.changedTouches) {
      if (t.identifier === tj.id) { let dx = t.clientX - tj.x, dy = t.clientY - tj.y; const l = Math.hypot(dx, dy); if (l > 50) { dx *= 50 / l; dy *= 50 / l; } tj.dx = dx / 50; tj.dy = dy / 50; knob.style.transform = `translate(${dx}px,${dy}px)`; }
      if (t.identifier === tl.id) { player.yaw -= (t.clientX - tl.x) * .006; player.pitch = Math.max(-1.5, Math.min(1.5, player.pitch - (t.clientY - tl.y) * .006)); tl.x = t.clientX; tl.y = t.clientY; }
    }
    e.preventDefault();
  }, { passive: false });
  addEventListener('touchend', e => { for (const t of e.changedTouches) { if (t.identifier === tj.id) { tj.id = null; tj.dx = tj.dy = 0; knob.style.transform = ''; } if (t.identifier === tl.id) tl.id = null; } });
  const btn = (id, down, up) => { const b = document.getElementById(id); b.addEventListener('touchstart', e => { down(); e.preventDefault(); e.stopPropagation(); }, { passive: false }); b.addEventListener('touchend', e => { up && up(); e.preventDefault(); }); };
  btn('bFire', () => tFire = true, () => tFire = false);
  btn('bJump', () => tJump = true, () => tJump = false);
  btn('bCar', enterExitCar);
  btn('bWeap', () => weapon = (weapon + 1) % WEAPONS.length);
}

// ---------- HUD & Karte ----------
const mapC = document.getElementById('map').getContext('2d');
const mapImg = mapC.createImageData(96, 96);
function drawMap() {
  for (let z = 0; z < 96; z++) for (let x = 0; x < 96; x++) {
    let v = 0; for (let y = H - 1; y >= 1; y--) { const q = vox[idx(x * 2, y, z * 2)]; if (q) { v = q; break; } }
    const c = palC[v] || palC[1], i = (z * 96 + x) * 4;
    mapImg.data[i] = c.r * 255; mapImg.data[i + 1] = c.g * 255; mapImg.data[i + 2] = c.b * 255; mapImg.data[i + 3] = 255;
  }
  mapC.putImageData(mapImg, 0, 0);
  for (const p of people) if (p.cop) { mapC.fillStyle = '#36f'; mapC.fillRect(p.x / 2 - 1, p.z / 2 - 1, 2, 2); }
  for (const c of cars) { mapC.fillStyle = c.police ? '#00f' : '#ff0'; mapC.fillRect(c.x / 2 - 1, c.z / 2 - 1, 2, 2); }
  mapC.fillStyle = '#f00'; mapC.fillRect(player.x / 2 - 2, player.z / 2 - 2, 4, 4);
}
let mapT = 0;
function hud(dt) {
  document.getElementById('hpbar').style.width = Math.max(0, player.hp) + '%';
  document.getElementById('money').textContent = money;
  document.getElementById('stars').textContent = '★'.repeat(Math.floor(wanted)) + '☆'.repeat(5 - Math.floor(wanted));
  document.getElementById('weap').textContent = (car ? '🚗 ' : '') + WEAPONS[weapon].name;
  let hint = '';
  if (!car) { for (const c of cars) if (!c.dead && Math.hypot(c.x - player.x, c.z - player.z) < 6) { hint = touch ? 'AUTO drücken zum Einsteigen' : 'E zum Einsteigen'; break; } }
  document.getElementById('hint').textContent = hint;
  if (msgT > 0) { msgT -= dt; if (msgT <= 0) document.getElementById('msg').textContent = ''; }
  mapT -= dt; if (mapT <= 0) { mapT = .5; drawMap(); }
}

// ---------- Hauptschleife ----------
let last = performance.now(), started = false, spawnT = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  if (!started) { renderer.render(scene, camera); return; }
  input.fwd = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - tj.dy;
  input.side = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + tj.dx;
  input.jump = keys.Space || tJump;
  fireT -= dt;
  if ((mouseDown || tFire) && fireT <= 0) { fireT = WEAPONS[weapon].rate; fire(); }

  updatePlayer(dt); updatePeople(dt); updateCars(dt); updateProjs(dt); updateParticles(dt); updateFalling(dt); updatePlane(dt);
  for (let i = tracers.length - 1; i >= 0; i--) { tracers[i].t -= dt; if (tracers[i].t <= 0) { scene.remove(tracers[i].l); tracers[i].l.geometry.dispose(); tracers.splice(i, 1); } }
  flash.intensity *= 1 - dt * 6;

  // Fahndung
  wantedT += dt;
  if (wanted > 0 && wantedT > 25) { wanted = Math.max(0, wanted - dt * .1); }
  spawnT -= dt;
  if (spawnT <= 0) {
    spawnT = 3;
    const cops = people.filter(p => p.cop).length, pcars = cars.filter(c => c.police && !c.parked && !c.dead).length;
    if (wanted >= 1 && cops < Math.floor(wanted) * 3) {
      const a = Math.random() * 6.28, x = Math.max(3, Math.min(W - 4, player.x + Math.cos(a) * 40)), z = Math.max(3, Math.min(D - 4, player.z + Math.sin(a) * 40));
      const y = groundY(x, H - 2, z); if (y <= 3 && freeAt(x, y, z)) { const p = makePerson(x, z, true); p.y = y; }
    }
    if (wanted >= 2 && pcars < Math.floor(wanted)) spawnCar(true, true);
    if (wanted < 1) for (const p of people.filter(p => p.cop)) if (Math.hypot(p.x - player.x, p.z - player.z) > 50) { scene.remove(p.g); people.splice(people.indexOf(p), 1); }
    while (people.filter(p => !p.cop).length < 70) spawnCivilian();
  }

  // Würfel neu bauen (wenige Chunks pro Frame)
  let k = 0; for (const ci of dirty) { buildChunk(ci); dirty.delete(ci); if (++k > 6) break; }

  // Kamera
  if (car) {
    const back = 13, cy = car.y + 6;
    const tx = car.x - Math.sin(car.ang) * back, tz = car.z - Math.cos(car.ang) * back;
    camera.position.lerp(new THREE.Vector3(tx, cy, tz), Math.min(1, dt * 5));
    camera.lookAt(car.x, car.y + 2, car.z);
    player.yaw = car.ang + Math.PI; player.pitch = -.15;
  } else {
    camera.position.set(player.x, player.y + 3.1, player.z);
    camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
  }
  if (shake > 0) { camera.position.x += (Math.random() - .5) * shake; camera.position.y += (Math.random() - .5) * shake; shake *= 1 - dt * 5; }
  sun.position.set(player.x + 50, 100, player.z + 30); sun.target.position.set(player.x, 0, player.z); sun.target.updateMatrixWorld();
  hud(dt);
  renderer.render(scene, camera);
}
requestAnimationFrame(loop);
document.getElementById('go').onclick = () => {
  document.getElementById('start').style.display = 'none'; started = true; sound('hit');
  if (!touch && cv.requestPointerLock) cv.requestPointerLock();
};
// für Tests
window.__game = { player, people, cars, explode, get stats() { return { people: people.length, cars: cars.length, particles: P.length, chunks: chunks.filter(Boolean).length }; } };
})();
