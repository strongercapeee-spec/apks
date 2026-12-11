// Würfel-Stadt – Voxel-Modelle: Fahrzeuge, Flugzeuge, Menschen
'use strict';
(function () {
const { B } = G;
class Grid {
  constructor(sx, sy, sz) { this.sx = sx; this.sy = sy; this.sz = sz; this.g = new Uint8Array(sx * sy * sz); }
  set(x, y, z, v) { x |= 0; y |= 0; z |= 0; if (x < 0 || y < 0 || z < 0 || x >= this.sx || y >= this.sy || z >= this.sz) return; this.g[x + z * this.sx + y * this.sx * this.sz] = v; }
  get(x, y, z) { if (x < 0 || y < 0 || z < 0 || x >= this.sx || y >= this.sy || z >= this.sz) return 0; return this.g[x + z * this.sx + y * this.sx * this.sz]; }
  fill(x0, y0, z0, x1, y1, z1, v) { for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) this.set(x, y, z, v); }
}
G.Grid = Grid;
const VV = 0.125;

// Pkw-artige Fahrzeuge
function car(o) {
  const L = o.L, W = o.W, H = o.H, yb = o.yb || 3, hb = o.hb, rw = o.rw || 4;
  const g = new Grid(W, H + (o.extraH || 0), L);
  const paint = o.paint, c0 = o.cab0, c1 = o.cab1, cy0 = yb + hb;
  // Unterteil
  for (let y = yb; y < cy0; y++) for (let z = 0; z < L; z++) for (let x = 0; x < W; x++) {
    if ((z < 2 || z > L - 3) && (x === 0 || x === W - 1)) continue;
    if ((z === 0 || z === L - 1) && y === cy0 - 1) continue;
    const shell = x === 0 || x === W - 1 || z === 0 || z === L - 1 || y === yb || y === cy0 - 1;
    if (!shell) continue;
    if (y === cy0 - 1 && z > c0 && z < c1 && x > 0 && x < W - 1) continue;
    let v = paint;
    if (y === yb && (z === 0 || z === L - 1)) v = B.METALD;
    if (z === L - 1 && y >= yb + 1 && y <= yb + 2 && x > 3 && x < W - 4) v = B.BLACK;
    if (z === L - 1 && y === cy0 - 2 && (x <= 2 || x >= W - 3)) v = B.LAMP;
    if (z === 0 && y === cy0 - 2 && (x <= 2 || x >= W - 3)) v = B.RLIGHT;
    if (o.police && (x === 0 || x === W - 1) && z > c0 && z < c1) v = B.WHITE;
    if (o.stripe && y === yb + 2 && (x === 0 || x === W - 1)) v = o.stripe;
    g.set(x, y, z, v);
  }
  // Kabine
  const ch = H - cy0;
  for (let y = cy0; y < H; y++) {
    const t = y - cy0;
    const zf = c1 - Math.floor(t * (o.fs || 1)), zb = c0 + Math.floor(t * (o.bs || 0.6));
    for (let z = zb; z <= zf; z++) for (let x = 1; x < W - 1; x++) {
      const side = x === 1 || x === W - 2, front = z === zf, back = z === zb, roof = y === H - 1;
      if (!(side || front || back || roof)) continue;
      let v = o.roofPaint || paint;
      const winY = y > cy0 && y < H - 1;
      if (winY && (front || back) && !side) v = B.GLASSD;
      if (winY && side && !front && !back && z !== ((zb + zf) >> 1)) v = B.GLASSD;
      if (o.noRearWin && winY && side && z < ((zb + zf) >> 1)) v = o.roofPaint || paint;
      g.set(x, y, z, v);
    }
  }
  // Sitze
  for (let z of [((c0 + c1) >> 1) + 1, ((c0 + c1) >> 1) - 4]) {
    if (z <= c0 + 1) continue;
    g.fill(2, yb + 1, z, (W >> 1) - 1, cy0 + 1, z + 2, B.BLACK); g.fill((W >> 1) + 1, yb + 1, z, W - 2, cy0 + 1, z + 2, B.BLACK);
    g.fill(2, cy0 + 1, z - 1, W - 2, cy0 + 3, z, B.BLACK);
  }
  g.fill(3, cy0, c1 - 2, W - 3, cy0 + 1, c1, B.BLACK); // Armaturenbrett
  // Radkästen
  for (const zc of o.wz) for (let y = 0; y < cy0 + 1; y++) for (let z = zc - rw - 2; z <= zc + rw + 2; z++) for (let x of [0, 1, W - 2, W - 1]) {
    if ((z - zc) ** 2 + (y - rw) ** 2 < (rw + 1.3) ** 2) g.set(x, y, z, 0);
  }
  if (o.spoiler) { g.fill(1, cy0, 1, W - 1, cy0 + 1, 3, B.BLACK); g.fill(2, cy0 - 1, 1, 3, cy0, 2, B.BLACK); g.fill(W - 3, cy0 - 1, 1, W - 2, cy0, 2, B.BLACK); }
  if (o.police) { g.fill((W >> 1) - 4, H, ((c0 + c1) >> 1) - 1, (W >> 1), H + 1, ((c0 + c1) >> 1) + 1, B.RLIGHT); g.fill((W >> 1), H, ((c0 + c1) >> 1) - 1, (W >> 1) + 4, H + 1, ((c0 + c1) >> 1) + 1, B.BLIGHT); }
  return g;
}
function wheelsFor(W, wz, rw, yb, steerFront) {
  const out = [];
  for (let i = 0; i < wz.length; i++) for (const side of [-1, 1]) out.push({ x: side * (W / 2 - 1), y: rw, z: wz[i], r: rw, steer: steerFront && i === wz.length - 1, drive: true, side });
  return out;
}
const MODELS = {};
function def(type, fn) { MODELS[type] = fn; }
function paintRand() { return G.PAINT0 + Math.floor(Math.random() * G.NPAINT); }
def('sedan', () => { const L = 36, W = 15, wz = [8, 28]; const g = car({ L, W, H: 12, hb: 5, cab0: 9, cab1: 26, paint: paintRand(), wz }); return { g, wheels: wheelsFor(W, wz, 4, 3, true), mass: 1300, engine: 9000, maxV: 42, grip: 1.0, name: 'Limousine' }; });
def('sports', () => { const L = 36, W = 15, wz = [8, 28]; const g = car({ L, W, H: 10, hb: 4, cab0: 10, cab1: 23, fs: 2, bs: 1.4, paint: paintRand(), wz, spoiler: true }); return { g, wheels: wheelsFor(W, wz, 4, 3, true), mass: 1200, engine: 15000, maxV: 62, grip: 1.25, name: 'Sportwagen' }; });
def('suv', () => { const L = 38, W = 16, wz = [8, 30]; const g = car({ L, W, H: 15, hb: 6, cab0: 4, cab1: 28, fs: 0.8, bs: 0.2, rw: 5, yb: 4, paint: paintRand(), wz }); g.fill(2, 15, 6, 3, 16, 26, B.METALD); g.fill(W - 3, 15, 6, W - 2, 16, 26, B.METALD); return { g, wheels: wheelsFor(W, wz, 5, 4, true), mass: 2000, engine: 13000, maxV: 45, grip: 1.0, name: 'Geländewagen' }; });
def('van', () => { const L = 40, W = 16, wz = [8, 32]; const g = car({ L, W, H: 17, hb: 6, cab0: 2, cab1: 34, fs: 1, bs: 0, paint: paintRand(), wz, noRearWin: true, rw: 4 }); return { g, wheels: wheelsFor(W, wz, 4, 3, true), mass: 2200, engine: 10000, maxV: 38, grip: 0.95, name: 'Transporter' }; });
def('police', () => { const L = 37, W = 15, wz = [8, 29]; const g = car({ L, W, H: 12, hb: 5, cab0: 9, cab1: 27, paint: G.PAINT0 + 3, roofPaint: B.WHITE, wz, police: true, extraH: 1 }); return { g, wheels: wheelsFor(W, wz, 4, 3, true), mass: 1400, engine: 13000, maxV: 52, grip: 1.1, police: true, name: 'Polizeiwagen' }; });
def('truck', () => {
  const L = 64, W = 18, H = 26, rw = 5, wz = [10, 22, 52];
  const g = new Grid(W, H, L);
  const cargo = B.C1 + Math.floor(Math.random() * 6);
  g.fill(1, 4, 0, W - 1, 6, L, B.METALD);
  for (let y = 6; y < H; y++) for (let z = 0; z < 44; z++) for (let x = 0; x < W; x++) { const e = x === 0 || x === W - 1 || z === 0 || z === 43 || y === 6 || y === H - 1; if (e) g.set(x, y, z, (x === 0 || x === W - 1) && z % 4 === 0 ? B.METALD : cargo); }
  const pc = paintRand();
  for (let y = 6; y < 22; y++) for (let z = 46; z < L; z++) for (let x = 0; x < W; x++) { const e = x === 0 || x === W - 1 || z === 46 || z === L - 1 || y === 6 || y === 21; if (!e) continue; let v = pc; if (y > 13 && y < 20 && (z === L - 1 || ((x === 0 || x === W - 1) && z > 52))) v = B.GLASSD; if (z === L - 1 && y === 8 && (x < 3 || x > W - 4)) v = B.LAMP; g.set(x, y, z, v); }
  g.fill(3, 7, 52, W - 3, 10, 55, B.BLACK);
  for (const zc of wz) for (let y = 0; y < 12; y++) for (let z = zc - 8; z <= zc + 8; z++) for (const x of [0, 1, W - 2, W - 1]) if ((z - zc) ** 2 + (y - rw) ** 2 < 42) g.set(x, y, z, 0);
  return { g, wheels: wheelsFor(W, wz, rw, 4, false).map((w, i) => ({ ...w, steer: w.z === 52 })), mass: 7000, engine: 30000, maxV: 30, grip: 0.9, name: 'LKW' };
});
def('bus', () => {
  const L = 92, W = 20, H = 26, rw = 5, wz = [14, 74];
  const g = new Grid(W, H, L), pc = Math.random() < 0.5 ? B.YEL : B.C2;
  for (let y = 3; y < H; y++) for (let z = 0; z < L; z++) for (let x = 0; x < W; x++) {
    const e = x === 0 || x === W - 1 || z === 0 || z === L - 1 || y === 3 || y === H - 1; if (!e) continue;
    let v = pc; if (y >= 12 && y < 21 && z % 10 !== 0) v = B.GLASSD; if (y >= 4 && y < 7) v = B.WHITE;
    if ((x === W - 1) && y < 21 && ((z > 76 && z < 84) || (z > 40 && z < 48))) v = B.GLASSD;
    if (z === L - 1 && y === 6 && (x < 3 || x > W - 4)) v = B.LAMP; if (z === 0 && y === 6 && (x < 3 || x > W - 4)) v = B.RLIGHT;
    g.set(x, y, z, v);
  }
  for (let z = 6; z < 80; z += 6) { g.fill(2, 4, z, 8, 9, z + 2, B.C2); g.fill(12, 4, z, 18, 9, z + 2, B.C2); }
  for (const zc of wz) for (let y = 0; y < 12; y++) for (let z = zc - 8; z <= zc + 8; z++) for (const x of [0, 1, W - 2, W - 1]) if ((z - zc) ** 2 + (y - rw) ** 2 < 42) g.set(x, y, z, 0);
  return { g, wheels: wheelsFor(W, wz, rw, 3, true), mass: 11000, engine: 40000, maxV: 28, grip: 0.9, name: 'Bus' };
});
def('firetruck', () => {
  const L = 70, W = 19, H = 24, rw = 5, wz = [12, 54];
  const g = new Grid(W, H + 3, L);
  for (let y = 4; y < H; y++) for (let z = 0; z < L; z++) for (let x = 0; x < W; x++) {
    const cab = z >= 50, top = cab ? H - 2 : H - 5;
    if (y > top) continue;
    const e = x === 0 || x === W - 1 || z === 0 || z === L - 1 || y === 4 || y === top || (z === 50 && y > H - 5);
    if (!e) continue;
    let v = B.RED; if (y === 9 || y === 10) v = B.WHITE;
    if (cab && y > 13 && y < top && (z === L - 1 || ((x === 0 || x === W - 1) && z > 54))) v = B.GLASSD;
    if (!cab && (x === 0 || x === W - 1) && y > 11 && y < top - 1 && z % 12 > 1) v = B.METAL;
    if (z === L - 1 && y === 7 && (x < 3 || x > W - 4)) v = B.LAMP;
    g.set(x, y, z, v);
  }
  g.fill(3, H - 4, 2, 5, H - 3, 48, B.STEEL); g.fill(W - 5, H - 4, 2, W - 3, H - 3, 48, B.STEEL);
  for (let z = 3; z < 48; z += 4) g.fill(5, H - 4, z, W - 5, H - 3, z + 1, B.STEEL);
  g.fill(4, H - 1, 58, 8, H, 61, B.RLIGHT); g.fill(W - 8, H - 1, 58, W - 4, H, 61, B.BLIGHT);
  for (const zc of wz) for (let y = 0; y < 12; y++) for (let z = zc - 8; z <= zc + 8; z++) for (const x of [0, 1, W - 2, W - 1]) if ((z - zc) ** 2 + (y - rw) ** 2 < 42) g.set(x, y, z, 0);
  return { g, wheels: wheelsFor(W, wz, rw, 4, true), mass: 9000, engine: 38000, maxV: 34, grip: 0.95, siren: true, hose: true, name: 'Feuerwehr' };
});
def('bike', () => {
  const L = 18, W = 4, H = 9;
  const g = new Grid(W, H, L), pc = paintRand();
  g.fill(1, 3, 3, 3, 5, 15, B.METALD); g.fill(1, 5, 9, 3, 7, 13, pc); g.fill(1, 5, 4, 3, 6, 9, B.BLACK);
  g.fill(1, 5, 14, 3, 8, 15, B.METALD); g.fill(0, 8, 14, 4, 9, 15, B.METALD); g.set(1, 6, 16, B.LAMP); g.set(2, 6, 16, B.LAMP); g.fill(1, 4, 15, 3, 6, 16, B.METALD);
  g.set(1, 4, 1, B.RLIGHT); g.set(2, 4, 1, B.RLIGHT);
  return { g, wheels: [{ x: 0, y: 3, z: 2, r: 3, steer: false, drive: true }, { x: 0, y: 3, z: 16, r: 3, steer: true, drive: false }], mass: 250, engine: 3200, maxV: 55, grip: 1.1, bike: true, name: 'Motorrad', wheelW: 2 };
});
def('tank', () => {
  const L = 60, W = 30, H = 11;
  const g = new Grid(W, H, L);
  for (let y = 0; y < H; y++) for (let z = 0; z < L; z++) for (let x = 0; x < W; x++) {
    const track = x < 6 || x >= W - 6;
    if (track) { if (y > 7) continue; if ((z < 3 && y < 7 - z) || (z > L - 4 && y < 7 - (L - 1 - z))) continue; const e = y === 0 || y === 7 || x === 0 || x === W - 1 || z === 0 || z === L - 1; if (e || y < 2) g.set(x, y, z, ((z + y) % 3 === 0) ? B.METALD : B.TIRE); continue; }
    if (y < 3) continue;
    const e = y === 3 || y === H - 1 || x === 6 || x === W - 7 || z === 0 || z === L - 1; if (e) g.set(x, y, z, z === L - 1 && y === 6 ? B.LAMP : B.C3);
  }
  const t = new Grid(20, 7, 22);
  for (let y = 0; y < 7; y++) for (let z = 0; z < 22; z++) for (let x = 0; x < 20; x++) { const r = Math.max(Math.abs(x - 9.5) / 10, Math.abs(z - 10) / 11); if (r < 1 - y * 0.03) { const e = y === 0 || y === 6 || r > 0.85 - y * 0.03; if (e) t.set(x, y, z, y === 6 && x > 12 && x < 17 && z > 3 && z < 8 ? B.METALD : B.C3); } }
  const br = new Grid(3, 3, 34); br.fill(0, 0, 0, 3, 3, 34, B.METALD); br.fill(0, 0, 30, 3, 3, 34, B.BLACK);
  return { g, wheels: [-1, 1].flatMap(s => [8, 22, 38, 52].map(z => ({ x: s * (W / 2 - 3), y: 3, z, r: 3, steer: false, drive: true, side: s, hidden: true }))), mass: 30000, engine: 260000, maxV: 18, grip: 1.6, tracked: true, turret: t, barrel: br, name: 'Panzer' };
});
def('excavator', () => {
  const L = 34, W = 24, H = 22;
  const g = new Grid(W, H, L);
  for (let y = 0; y < 6; y++) for (let z = 0; z < L; z++) for (let x = 0; x < W; x++) if (x < 6 || x >= W - 6) { if ((z < 2 && y < 5 - z * 2) || (z > L - 3 && y < 5 - (L - 1 - z) * 2)) continue; g.set(x, y, z, (z % 3 === 0) ? B.METALD : B.TIRE); }
  g.fill(6, 3, 4, W - 6, 6, L - 4, B.METALD);
  for (let y = 6; y < H; y++) for (let z = 2; z < L - 2; z++) for (let x = 1; x < W - 1; x++) {
    const cabin = x >= W - 11 && z >= L - 14;
    if (!cabin && y > 13) continue;
    const e = x === 1 || x === W - 2 || z === 2 || z === L - 3 || y === 6 || y === (cabin ? H - 1 : 13);
    if (!e) continue;
    let v = B.YEL; if (cabin && y > 8 && y < H - 1 && !(x === W - 11 && z === L - 14)) v = (z === L - 3 || x === W - 2 || x === W - 11) ? B.GLASSD : B.YEL;
    if (!cabin && z === 2) v = B.BLACK;
    g.set(x, y, z, v);
  }
  g.fill(W - 9, 7, L - 10, W - 5, 10, L - 7, B.BLACK);
  return { g, wheels: [-1, 1].flatMap(s => [6, 17, 28].map(z => ({ x: s * (W / 2 - 3), y: 3, z, r: 3, steer: false, drive: true, side: s, hidden: true }))), mass: 14000, engine: 120000, maxV: 9, grip: 1.6, tracked: true, digger: true, name: 'Bagger' };
});
def('heli', () => {
  const L = 60, W = 14, H = 16;
  const g = new Grid(W, H + 2, L), pc = Math.random() < 0.5 ? B.C2 : B.RED;
  for (let y = 3; y < H; y++) for (let z = 22; z < L; z++) for (let x = 0; x < W; x++) {
    const cy = 9, rr = ((x - 6.5) / 7) ** 2 + ((y - cy) / 6.5) ** 2 + (z > L - 12 ? ((z - (L - 12)) / 12) ** 2 : 0) + (z < 28 ? ((28 - z) / 8) ** 2 : 0);
    if (rr > 1) continue;
    const inner = ((x - 6.5) / 6) ** 2 + ((y - cy) / 5.5) ** 2 + (z > L - 12 ? ((z - (L - 12)) / 11) ** 2 : 0) + (z < 28 ? ((28 - z) / 7) ** 2 : 0) < 1;
    if (inner) continue;
    let v = pc; if (z > L - 16 && y > 7) v = B.GLASSD; if (z > 34 && z < 46 && y > 8 && y < 13) v = B.GLASSD; if (y === 6) v = B.WHITE;
    g.set(x, y, z, v);
  }
  g.fill(5, 8, 0, 9, 11, 24, pc); g.fill(6, 11, 0, 8, 18, 4, pc); g.fill(2, 9, 0, 12, 10, 3, pc);
  g.fill(1, 0, 26, 2, 1, 54, B.METALD); g.fill(W - 2, 0, 26, W - 1, 1, 54, B.METALD);
  for (const z of [32, 48]) { g.fill(1, 1, z, 2, 5, z + 1, B.METALD); g.fill(W - 2, 1, z, W - 1, 5, z + 1, B.METALD); }
  g.fill(6, H, 40, 8, H + 2, 42, B.METALD);
  return { g, wheels: [], mass: 2500, heli: true, rotorY: H + 2, rotorZ: 41, name: 'Hubschrauber' };
});
def('prop', () => {
  const L = 66, W = 88, H = 18, cx = 44;
  const g = new Grid(W, H, L), pc = Math.random() < 0.5 ? B.RED : B.C2;
  for (let y = 0; y < H; y++) for (let z = 0; z < L; z++) for (let x = 0; x < W; x++) {
    const r = Math.max(0.2, Math.min(1, (z + 4) / 30, (L - z + 6) / 14));
    const dx = (x - cx + 0.5) / (5 * r), dy = (y - 8) / (5 * r);
    if (dx * dx + dy * dy <= 1 && (dx * dx + dy * dy > 0.55 || z === 0 || z === L - 1)) { let v = B.WHITE; if (y === 8) v = pc; if (z > 44 && z < 54 && y > 9) v = B.GLASSD; g.set(x, y, z, v); }
  }
  for (let z = 38; z < 50; z++) for (let x = 0; x < W; x++) if (Math.abs(x - cx) < 44 - (z - 38) * 0.3) g.set(x, 10, z, Math.abs(x - cx) > 38 ? pc : B.WHITE);
  for (let z = 0; z < 8; z++) for (let x = cx - 16; x < cx + 16; x++) g.set(x, 9, z, B.WHITE);
  for (let y = 9; y < H; y++) for (let z = 0; z < 10 - (y - 9); z++) g.set(cx, y, z, pc);
  g.fill(cx - 1, 2, 62, cx + 1, 4, 66, B.METALD);
  g.fill(cx - 10, 0, 44, cx - 9, 4, 45, B.METALD); g.fill(cx + 9, 0, 44, cx + 10, 4, 45, B.METALD); g.fill(cx, 0, 8, cx + 1, 3, 9, B.METALD);
  return { g, wheels: [{ x: -10, y: 2, z: 44, r: 2, steer: false, drive: false }, { x: 10, y: 2, z: 44, r: 2, steer: false, drive: false }, { x: 0, y: 2, z: 8, r: 2, steer: true, drive: false }], mass: 1100, plane: true, thrust: 9000, vCruise: 38, vMax: 75, name: 'Propellerflugzeug', propZ: L, propY: 8 };
});
const airGeoCache = {};
def('airliner', () => {
  const VA = 0.25, W = 120, H = 42, L = 144, cx = 60, cy = 14;
  const g = new Grid(W, H, L);
  const liv = Math.random() < 0.5 ? B.C2 : B.RED;
  for (let z = 0; z < L; z++) {
    const nose = Math.min(1, (L - z) / 18), tail = Math.min(1, (z + 2) / 26);
    const R = 8 * Math.sqrt(Math.max(0.05, Math.min(nose, 1))) * (z < 26 ? 0.4 + 0.6 * tail : 1);
    const yc = z < 26 ? cy + (26 - z) * 0.18 : cy;
    for (let y = 0; y < H; y++) for (let x = cx - 10; x < cx + 10; x++) {
      const dx = x - cx + 0.5, dy = y - yc + 0.5, d = Math.sqrt(dx * dx + dy * dy);
      if (d > R || (d < R - 1.6 && z > 1 && z < L - 1)) continue;
      let v = B.WHITE; if (dy < -R * 0.45) v = B.C5; if (Math.abs(dy - 0.5) < 1 && z % 3 === 0 && z > 20 && z < 125) v = B.GLASSD; if (dy > 1 && dy < 2.5) v = liv;
      if (z > L - 9 && dy > 1 && dy < 4 && Math.abs(dx) < 4) v = B.GLASSD;
      g.set(x, y, z, v);
    }
  }
  for (let x = 0; x < W; x++) { const s = Math.abs(x - cx + 0.5); if (s < 6 || s > 60) continue; const zc = 78 - s * 0.55, ch = 22 - s * 0.22; for (let z = Math.floor(zc - ch / 2); z < zc + ch / 2; z++) { g.set(x, 9, z, s > 56 ? liv : B.WHITE); g.set(x, 10, z, B.C6); } }
  for (const ex of [cx - 22, cx + 22]) for (let z = 74; z < 92; z++) for (let y = 2; y < 9; y++) for (let x = ex - 4; x < ex + 4; x++) { const d = Math.hypot(x - ex + 0.5, y - 5.5); if (d < 3.6 && (d > 2.4 || z === 74)) g.set(x, y, z, z === 91 ? B.METALD : B.C6); }
  for (let y = 20; y < H; y++) for (let z = 0; z < 20; z++) { if (z > 20 - (y - 20) * 0.5 || z < (y - 20) * 0.6) continue; g.set(cx, y, z, liv); g.set(cx - 1, y, z, liv); }
  for (let x = cx - 22; x < cx + 22; x++) { const s = Math.abs(x - cx + 0.5); for (let z = Math.floor(s * 0.3); z < 14 - s * 0.2; z++) g.set(x, 21, z, B.WHITE); }
  g.fill(cx - 1, 0, 120, cx + 1, 6, 122, B.METALD);
  g.fill(cx - 9, 0, 70, cx - 7, 6, 72, B.METALD); g.fill(cx + 7, 0, 70, cx + 9, 6, 72, B.METALD);
  return { g, vs: VA, wheels: [{ x: -8, y: 1.5, z: 71, r: 1.5, steer: false, drive: false }, { x: 8, y: 1.5, z: 71, r: 1.5, steer: false, drive: false }, { x: 0, y: 1.5, z: 121, r: 1.5, steer: true, drive: false }], mass: 60000, plane: true, thrust: 330000, vCruise: 65, vMax: 120, name: 'Passagierflugzeug', airliner: true };
});
G.vehicleModel = function (type) { const m = MODELS[type](); m.vs = m.vs || VV; m.type = type; return m; };
G.vehicleTypes = Object.keys(MODELS);

// Räder
const wheelCache = {};
G.wheelMesh = function (r, w) {
  const k = r + ':' + w;
  if (!wheelCache[k]) {
    const R = Math.ceil(r), g = new Grid(w, R * 2, R * 2);
    for (let y = 0; y < R * 2; y++) for (let z = 0; z < R * 2; z++) { const d = Math.hypot(y - R + 0.5, z - R + 0.5); if (d > R) continue; for (let x = 0; x < w; x++) g.set(x, y, z, d > R - 1.3 ? B.TIRE : (d < 1 ? B.METALD : B.METAL)); }
    const geo = G.meshGrid(g.g, w, R * 2, R * 2).o; geo.translate(-w / 2, -R, -R);
    wheelCache[k] = geo;
  }
  const m = new THREE.Mesh(wheelCache[k], G.voxMat(VV)); m.scale.setScalar(VV); m.castShadow = true; return m;
};

// ---------- Menschen ----------
const PV = 1 / 16; G.PV = PV;
const personCache = {};
G.personParts = function (v) {
  const key = [v.skin, v.shirt, v.pants, v.hair, v.cop ? 1 : 0, v.long ? 1 : 0].join(',');
  if (personCache[key]) return personCache[key];
  const head = new Grid(6, 6, 6);
  head.fill(0, 0, 0, 6, 6, 6, v.skin);
  head.fill(0, 5, 0, 6, 6, 6, v.hair); head.fill(0, 3, 0, 6, 6, 1, v.hair); head.fill(0, 4, 0, 1, 6, 5, v.hair); head.fill(5, 4, 0, 6, 6, 5, v.hair);
  head.set(1, 3, 5, B.BLACK); head.set(4, 3, 5, B.BLACK); head.set(2, 1, 5, B.BLOOD2); head.set(3, 1, 5, B.BLOOD2);
  if (v.cop) { head.fill(0, 5, 0, 6, 6, 6, B.BLUE); head.fill(0, 4, 5, 6, 5, 7, B.BLACK); head.set(2, 5, 5, B.YEL); }
  const torso = new Grid(8, 10, 4);
  torso.fill(0, 0, 0, 8, 10, 4, v.shirt); torso.fill(0, 0, 0, 8, 1, 4, B.BLACK); torso.fill(3, 9, 3, 5, 10, 4, v.skin);
  if (v.cop) { torso.set(5, 7, 3, B.YEL); torso.fill(0, 1, 0, 8, 2, 4, B.BLACK); }
  const arm = new Grid(2, 9, 3);
  arm.fill(0, 0, 0, 2, 9, 3, v.long ? v.shirt : v.skin); arm.fill(0, 5, 0, 2, 9, 3, v.shirt); arm.fill(0, 0, 0, 2, 1, 3, v.skin);
  const leg = new Grid(3, 13, 3);
  leg.fill(0, 0, 0, 3, 13, 3, v.pants); leg.fill(0, 0, 0, 3, 2, 3, B.BLACK);
  const geo = (gr, pivot) => { const gg = G.meshGrid(gr.g, gr.sx, gr.sy, gr.sz).o; if (pivot === 'top') gg.translate(-gr.sx / 2, -gr.sy, -gr.sz / 2); else gg.translate(-gr.sx / 2, 0, -gr.sz / 2); return gg; };
  const P = { head, torso, arm, leg, gHead: geo(head, 'bot'), gTorso: geo(torso, 'bot'), gArm: geo(arm, 'top'), gLeg: geo(leg, 'top') };
  personCache[key] = P; return P;
};
G.randomLook = function (cop) {
  const skins = [B.SKIN, B.SKIN2, B.SKIN3, B.SKIN, B.PLAST3];
  return { skin: skins[Math.floor(Math.random() * skins.length)], shirt: cop ? B.BLUE : G.SHIRT0 + Math.floor(Math.random() * G.NSHIRT), pants: cop ? G.PANT0 + 4 : G.PANT0 + Math.floor(Math.random() * G.NPANT), hair: [B.HAIR, B.HAIR2, B.BLACK, B.YEL, B.BRICK2][Math.floor(Math.random() * 5)], cop: !!cop, long: cop || Math.random() < 0.4 };
};
})();
