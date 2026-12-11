// Würfel-Stadt – Physik: Voxel-Körper, Statik/Einsturz, Explosionen, Feuer, Seile
'use strict';
(function () {
const { VS, GY, FLG, B, PAL } = G;
const GRAV = 15;
G.GRAV = GRAV;
const V3 = THREE.Vector3, Q = THREE.Quaternion;
const bodies = []; G.bodies = bodies;
const matCache = {};
function voxMat(vs, glass) { const k = vs + (glass ? 'g' : ''); return matCache[k] || (matCache[k] = G.makeVoxMat(vs, { glass })); }
G.voxMat = voxMat;

// ---------- Voxel-Körper ----------
let bodyId = 1;
class Body {
  constructor(grid, sx, sy, sz, vs, opt) {
    opt = opt || {};
    this.id = bodyId++;
    this.grid = grid; this.sx = sx; this.sy = sy; this.sz = sz; this.vs = vs;
    this.kind = opt.kind || 'debris';
    this.pos = new V3(); this.q = new Q(); this.v = new V3(); this.w = new V3();
    this.sleep = false; this.sleepT = 0; this.age = 0; this.kin = !!opt.kin;
    this.friction = opt.friction === undefined ? 0.6 : opt.friction; this.rest = 0.15;
    this.density = opt.density || 1800; this.massOverride = opt.mass || 0; this.inertiaScale = opt.inertiaScale || 1;
    this.mesh = new THREE.Group(); this.inner = new THREE.Group(); this.mesh.add(this.inner);
    this.breakable = opt.breakable !== false; this.lastBreak = 0; this.floaty = opt.floaty || 0.6;
    if (opt.sharedGeo) this.sharedGeo = opt.sharedGeo;
    this.recompute(); this.rebuildMesh();
    G.scene.add(this.mesh);
    bodies.push(this);
  }
  idx(x, y, z) { return x + z * this.sx + y * this.sx * this.sz; }
  at(x, y, z) { if (x < 0 || y < 0 || z < 0 || x >= this.sx || y >= this.sy || z >= this.sz) return 0; return this.grid[x + z * this.sx + y * this.sx * this.sz]; }
  recompute() {
    const { sx, sy, sz, grid } = this;
    let n = 0, cx = 0, cy = 0, cz = 0;
    let mnx = 1e9, mny = 1e9, mnz = 1e9, mxx = -1, mxy = -1, mxz = -1;
    for (let y = 0; y < sy; y++) for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
      if (!grid[x + z * sx + y * sx * sz]) continue;
      n++; cx += x; cy += y; cz += z;
      if (x < mnx) mnx = x; if (y < mny) mny = y; if (z < mnz) mnz = z; if (x > mxx) mxx = x; if (y > mxy) mxy = y; if (z > mxz) mxz = z;
    }
    this.count = n;
    if (!n) return;
    const oldCom = this.com ? this.com.clone() : null;
    this.com = new V3(cx / n + 0.5, cy / n + 0.5, cz / n + 0.5);
    if (oldCom) { // Position so verschieben, dass sich das Objekt nicht bewegt
      const d = this.com.clone().sub(oldCom).multiplyScalar(this.vs).applyQuaternion(this.q);
      this.pos.add(d);
    }
    const vs = this.vs;
    this.mass = this.massOverride || n * vs * vs * vs * this.density;
    const ex = (mxx - mnx + 1) * vs, ey = (mxy - mny + 1) * vs, ez = (mxz - mnz + 1) * vs;
    this.ext = new V3(ex, ey, ez);
    this.radius = 0.5 * Math.sqrt(ex * ex + ey * ey + ez * ez);
    const I = this.mass * (ex * ex + ey * ey + ez * ez) / 12 * this.inertiaScale;
    this.invM = this.kin ? 0 : 1 / this.mass; this.invI = this.kin ? 0 : 1 / Math.max(I, 1e-4);
    // Kontaktpunkte: Ecken der Hülle + Oberflächenvoxel
    const pts = [];
    const surf = [];
    for (let y = mny; y <= mxy; y++) for (let z = mnz; z <= mxz; z++) for (let x = mnx; x <= mxx; x++) {
      if (!grid[x + z * sx + y * sx * sz]) continue;
      if (this.at(x - 1, y, z) && this.at(x + 1, y, z) && this.at(x, y - 1, z) && this.at(x, y + 1, z) && this.at(x, y, z - 1) && this.at(x, y, z + 1)) continue;
      surf.push(x, y, z);
    }
    const ns = surf.length / 3;
    // extreme Punkte in 26 Richtungen
    const dirs = [];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) if (a || b || c) dirs.push([a, b, c]);
    const chosen = new Set();
    for (const d of dirs) {
      let best = -1, bv = -1e9;
      for (let i = 0; i < ns; i++) { const v = surf[i * 3] * d[0] + surf[i * 3 + 1] * d[1] + surf[i * 3 + 2] * d[2]; if (v > bv) { bv = v; best = i; } }
      if (best >= 0) chosen.add(best);
    }
    const maxP = this.kind === 'vehicle' ? 70 : 48;
    const step = Math.max(1, Math.floor(ns / (maxP - chosen.size)));
    for (let i = 0; i < ns && chosen.size < maxP; i += step) chosen.add(i);
    for (const i of chosen) {
      const x = surf[i * 3], y = surf[i * 3 + 1], z = surf[i * 3 + 2];
      // Punkt Richtung Außenseite schieben
      let ox = 0.5, oy = 0.5, oz = 0.5;
      if (!this.at(x - 1, y, z)) ox = 0.1; else if (!this.at(x + 1, y, z)) ox = 0.9;
      if (!this.at(x, y - 1, z)) oy = 0.1; else if (!this.at(x, y + 1, z)) oy = 0.9;
      if (!this.at(x, y, z - 1)) oz = 0.1; else if (!this.at(x, y, z + 1)) oz = 0.9;
      pts.push((x + ox - this.com.x) * vs, (y + oy - this.com.y) * vs, (z + oz - this.com.z) * vs);
    }
    this.pts = new Float32Array(pts); this.npts = pts.length / 3;
    this.bmin = new V3(mnx, mny, mnz); this.bmax = new V3(mxx + 1, mxy + 1, mxz + 1);
  }
  rebuildMesh() {
    for (const c of [...this.inner.children]) { this.inner.remove(c); if (!c.userData.shared) c.geometry.dispose(); }
    if (!this.count) return;
    let r;
    if (this.sharedGeo) { r = this.sharedGeo; this.sharedGeo = null; } else r = G.meshGrid(this.grid, this.sx, this.sy, this.sz);
    for (const [g, gl] of [[r.o, false], [r.g, true]]) {
      if (!g) continue;
      const m = new THREE.Mesh(g, voxMat(this.vs, gl)); m.castShadow = !gl; m.receiveShadow = true;
      if (r.shared) m.userData.shared = true;
      m.userData.glass = gl;
      this.inner.add(m);
    }
    this.inner.scale.setScalar(this.vs);
    this.inner.position.copy(this.com).multiplyScalar(-this.vs);
    this.sync();
  }
  sync() { this.mesh.position.copy(this.pos); this.mesh.quaternion.copy(this.q); }
  wake() { this.sleep = false; this.sleepT = 0; }
  pointVel(r, out) { return out.copy(this.w).cross(r).add(this.v); }
  applyImpulse(j, r) { if (this.kin) return; this.v.addScaledVector(j, this.invM); _t1.copy(r).cross(j).multiplyScalar(this.invI); this.w.add(_t1); }
  worldToGrid(p, out) { out.copy(p).sub(this.pos).applyQuaternion(_qi.copy(this.q).invert()).divideScalar(this.vs).add(this.com); return out; }
  gridToWorld(x, y, z, out) { out.set(x + 0.5, y + 0.5, z + 0.5).sub(this.com).multiplyScalar(this.vs).applyQuaternion(this.q).add(this.pos); return out; }
  remove() { G.scene.remove(this.mesh); for (const c of this.inner.children) if (!c.userData.shared) c.geometry.dispose(); const i = bodies.indexOf(this); if (i >= 0) bodies.splice(i, 1); this.dead = true; if (this.onRemove) this.onRemove(); }
}
G.Body = Body;
const _t1 = new V3(), _t2 = new V3(), _t3 = new V3(), _t4 = new V3(), _qi = new Q(), _n = new V3(), _r = new V3(), _vp = new V3(), _wp = new V3();

// ---------- Kontakt mit der Welt ----------
const contacts = [];
function worldContacts(b) {
  contacts.length = 0;
  const pts = b.pts, n = b.npts;
  for (let i = 0; i < n; i++) {
    _wp.set(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]).applyQuaternion(b.q).add(b.pos);
    const gx = Math.floor(_wp.x / VS), gy = Math.floor(_wp.y / VS), gz = Math.floor(_wp.z / VS);
    if (!G.get(gx, gy, gz)) continue;
    const s = (x, y, z) => G.get(x, y, z) ? 1 : 0;
    let nx = s(gx - 1, gy, gz) - s(gx + 1, gy, gz), ny = s(gx, gy - 1, gz) - s(gx, gy + 1, gz), nz = s(gx, gy, gz - 1) - s(gx, gy, gz + 1);
    if (!nx && !ny && !nz) { ny = 1; }
    let depth;
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    if (ay >= ax && ay >= az) depth = ny > 0 ? (gy + 1) * VS - _wp.y : _wp.y - gy * VS, nx = 0, nz = 0, ny = Math.sign(ny);
    else if (ax >= az) depth = nx > 0 ? (gx + 1) * VS - _wp.x : _wp.x - gx * VS, ny = 0, nz = 0, nx = Math.sign(nx);
    else depth = nz > 0 ? (gz + 1) * VS - _wp.z : _wp.z - gz * VS, nx = 0, ny = 0, nz = Math.sign(nz);
    contacts.push(_wp.x - b.pos.x, _wp.y - b.pos.y, _wp.z - b.pos.z, nx, ny, nz, Math.min(depth, VS));
  }
  return contacts.length / 7;
}
function solve(b, nc, dt) {
  let maxImp = 0, cpx = 0, cpy = 0, cpz = 0;
  for (let it = 0; it < 3; it++) {
    for (let c = 0; c < nc; c++) {
      const o = c * 7;
      _r.set(contacts[o], contacts[o + 1], contacts[o + 2]); _n.set(contacts[o + 3], contacts[o + 4], contacts[o + 5]);
      b.pointVel(_r, _vp);
      const vn = _vp.dot(_n);
      if (vn >= 0) continue;
      if (it === 0 && -vn > maxImp) { maxImp = -vn; cpx = _r.x; cpy = _r.y; cpz = _r.z; }
      _t2.copy(_r).cross(_n);
      const den = b.invM + b.invI * _t2.lengthSq();
      const e = -vn > 2 ? b.rest : 0;
      const j = -(1 + e) * vn / den / (it === 0 ? Math.max(1, nc * 0.5) : nc);
      _t3.copy(_n).multiplyScalar(j); b.applyImpulse(_t3, _r);
      // Reibung
      b.pointVel(_r, _vp);
      _t4.copy(_vp).addScaledVector(_n, -_vp.dot(_n));
      const vt = _t4.length();
      if (vt > 1e-4) {
        _t4.divideScalar(vt);
        _t2.copy(_r).cross(_t4);
        const dent = b.invM + b.invI * _t2.lengthSq();
        const jt = Math.min(vt / dent / nc, b.friction * Math.abs(j));
        _t3.copy(_t4).multiplyScalar(-jt); b.applyImpulse(_t3, _r);
      }
    }
  }
  // Positionskorrektur
  let xp = 0, xn = 0, yp = 0, yn = 0, zp = 0, zn = 0;
  for (let c = 0; c < nc; c++) {
    const o = c * 7, d = contacts[o + 6], ax = contacts[o + 3] * d, ay = contacts[o + 4] * d, az = contacts[o + 5] * d;
    if (ax > xp) xp = ax; if (ax < xn) xn = ax; if (ay > yp) yp = ay; if (ay < yn) yn = ay; if (az > zp) zp = az; if (az < zn) zn = az;
  }
  b.pos.x += (xp + xn) * 0.8; b.pos.y += (yp + yn) * 0.8; b.pos.z += (zp + zn) * 0.8;
  return { imp: maxImp, cp: _t1.set(cpx, cpy, cpz).clone() };
}

// ---------- Körper gegen Körper ----------
const _l = new V3(), _gn = new V3();
function bodyPair(A, Bd) {
  const pts = A.pts; let hit = 0;
  const qiB = _qi.copy(Bd.q).invert();
  for (let i = 0; i < A.npts; i++) {
    _wp.set(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]).applyQuaternion(A.q).add(A.pos);
    _l.copy(_wp).sub(Bd.pos).applyQuaternion(qiB).divideScalar(Bd.vs).add(Bd.com);
    const ix = Math.floor(_l.x), iy = Math.floor(_l.y), iz = Math.floor(_l.z);
    if (!Bd.at(ix, iy, iz)) continue;
    const s = (x, y, z) => Bd.at(x, y, z) ? 1 : 0;
    _gn.set(s(ix - 1, iy, iz) - s(ix + 1, iy, iz), s(ix, iy - 1, iz) - s(ix, iy + 1, iz), s(ix, iy, iz - 1) - s(ix, iy, iz + 1));
    if (_gn.lengthSq() === 0) _gn.copy(_wp).sub(Bd.pos).applyQuaternion(qiB);
    _gn.normalize().applyQuaternion(Bd.q);
    const rA = _r.copy(_wp).sub(A.pos), rB = _t4.copy(_wp).sub(Bd.pos);
    const vA = A.pointVel(rA, _vp), vB = Bd.pointVel(rB, _t2);
    const vrel = _t3.copy(vA).sub(vB), vn = vrel.dot(_gn);
    const depth = Bd.vs * 0.5;
    if (vn < 0) {
      const cA = _t1.copy(rA).cross(_gn).lengthSq(), cB = new V3().copy(rB).cross(_gn).lengthSq();
      const den = A.invM + Bd.invM + A.invI * cA + Bd.invI * cB;
      if (den <= 0) continue;
      const j = -(1.1) * vn / den / Math.max(1, A.npts * 0.15);
      const J = new V3().copy(_gn).multiplyScalar(j);
      A.applyImpulse(J, rA); Bd.applyImpulse(J.negate(), rB);
      if (-vn > 3) { if (A.onHit) A.onHit(-vn, Bd); if (Bd.onHit) Bd.onHit(-vn, A); }
    }
    const tm = A.invM + Bd.invM;
    if (tm > 0) { A.pos.addScaledVector(_gn, depth * 0.3 * A.invM / tm); Bd.pos.addScaledVector(_gn, -depth * 0.3 * Bd.invM / tm); }
    hit++;
    if (Bd.sleep && !Bd.kin) Bd.wake();
  }
  return hit;
}

// ---------- Schritt ----------
const breakQ = [];
G.stepBodies = function (dt) {
  const sub = 2, h = dt / sub;
  for (let s = 0; s < sub; s++) {
    for (const b of bodies) {
      if (b.sleep || b.kin || b.held) continue;
      b.age += h;
      b.v.y -= GRAV * h;
      if (b.preStep) b.preStep(h);
      // Wasser
      const wx = Math.floor(b.pos.x / VS), wy = Math.floor(b.pos.y / VS), wz = Math.floor(b.pos.z / VS);
      if (G.inWater(wx, wy, wz)) { b.v.y += GRAV * (1 + b.floaty) * h; b.v.multiplyScalar(1 - h * 1.5); b.w.multiplyScalar(1 - h * 2); if (!b.wet) { b.wet = true; if (Math.abs(b.v.y) > 2) for (let i = 0; i < 12; i++) G.fx(5, b.pos.x, G.WL * VS, b.pos.z, (Math.random() - .5) * 4, 3 + Math.random() * 4, (Math.random() - .5) * 4, 0.4, 0.8, 0.8, 0.9, 1, 0.7); } }
      else b.wet = false;
      b.v.multiplyScalar(1 - h * 0.02); b.w.multiplyScalar(1 - h * (b.angDamp || 0.3));
      // Integration
      b.pos.addScaledVector(b.v, h);
      const wl = b.w.length();
      if (wl > 1e-6) { _qi.setFromAxisAngle(_t1.copy(b.w).divideScalar(wl), wl * h); b.q.premultiply(_qi).normalize(); }
      const nc = worldContacts(b);
      if (nc) {
        const res = solve(b, nc, h);
        if (res.imp > 9 && b.breakable && b.age - b.lastBreak > 0.25 && b.count > 6) { b.lastBreak = b.age; breakQ.push([b, res.cp, res.imp]); }
        if (res.imp > 3 && b.onHit) b.onHit(res.imp, null);
      }
      if (b.pos.y < -20) { b.remove(); continue; }
    }
    // Paare
    for (let i = 0; i < bodies.length; i++) {
      const A = bodies[i];
      for (let j = i + 1; j < bodies.length; j++) {
        const Bd = bodies[j];
        if ((A.sleep || A.kin) && (Bd.sleep || Bd.kin)) continue;
        if (A.held || Bd.held) continue;
        if (A.noPair && A.noPair === Bd || Bd.noPair && Bd.noPair === A) continue;
        const rr = A.radius + Bd.radius;
        if (A.pos.distanceToSquared(Bd.pos) > rr * rr) continue;
        bodyPair(A, Bd); bodyPair(Bd, A);
      }
    }
  }
  for (const b of bodies.slice()) {
    if (b.dead) continue;
    if (!b.sleep && !b.kin) {
      if (b.v.lengthSq() < 0.05 && b.w.lengthSq() < 0.05 && !b.noSleep) { b.sleepT += dt; if (b.sleepT > 0.8) { b.sleep = true; b.v.set(0, 0, 0); b.w.set(0, 0, 0); } }
      else b.sleepT = 0;
    }
    if (b.sleep && b.kind === 'debris') { b.sleepT += dt; if (b.sleepT > 6) bake(b); }
    if (b.kind === 'corpse' || b.kind === 'gib') { if (b.age > 90 || (G.player && b.pos.distanceTo(G.player.pos) > 200)) b.remove(); }
    b.sync();
  }
  // Brüche beim Aufprall (begrenzt pro Bild)
  let nb = 0;
  while (breakQ.length && nb < 3) { const [b, cp, imp] = breakQ.shift(); if (!b.dead) { crumble(b, cp, imp); nb++; } }
  breakQ.length = 0;
  // zu viele Trümmer: älteste schlafende backen
  let debris = 0; for (const b of bodies) if (b.kind === 'debris') debris++;
  if (debris > 90) { for (const b of bodies) if (b.kind === 'debris' && b.sleep) { bake(b); if (--debris <= 90) break; } }
};
function crumble(b, cpLocalWorld, imp) {
  // Teile in der Nähe des Aufprallpunkts abbrechen
  const p = _t3.copy(cpLocalWorld).add(b.pos);
  const g = b.worldToGrid(p, new V3());
  const r = Math.min(6, 1 + imp * 0.15) * (VS / b.vs);
  const removed = carveBody(b, g.x, g.y, g.z, r, 0.5, true);
  if (removed) G.sound && G.sound('crash', p, Math.min(1, imp / 20));
}
// Kugel aus einem Körper entfernen (Gitterkoordinaten)
function carveBody(b, gx, gy, gz, r, debrisP, keepSome) {
  let removed = 0; const r2 = r * r;
  const v = new V3();
  for (let y = Math.max(0, Math.floor(gy - r)); y <= Math.min(b.sy - 1, gy + r); y++)
    for (let z = Math.max(0, Math.floor(gz - r)); z <= Math.min(b.sz - 1, gz + r); z++)
      for (let x = Math.max(0, Math.floor(gx - r)); x <= Math.min(b.sx - 1, gx + r); x++) {
        const dx = x + .5 - gx, dy = y + .5 - gy, dz = z + .5 - gz;
        if (dx * dx + dy * dy + dz * dz > r2) continue;
        const i = x + z * b.sx + y * b.sx * b.sz, id = b.grid[i]; if (!id) continue;
        if (keepSome && Math.random() < 0.3) continue;
        b.grid[i] = 0; removed++;
        if (Math.random() < debrisP) { b.gridToWorld(x, y, z, v); G.debris(v.x, v.y, v.z, b.v.x + (Math.random() - .5) * 4, b.v.y + Math.random() * 3, b.v.z + (Math.random() - .5) * 4, PAL[id], b.vs * (0.6 + Math.random() * 0.5), FLG[id] & 1 ? 2 : 0); }
      }
  if (removed) afterBodyEdit(b);
  return removed;
}
G.carveBody = carveBody;
function afterBodyEdit(b) {
  if (b.kind === 'vehicle' || b.kind === 'plane') { b.recompute(); if (!b.count) { b.remove(); return; } b.rebuildMesh(); if (b.onDamage) b.onDamage(); return; }
  splitBody(b);
}
G.afterBodyEdit = afterBodyEdit;
function splitBody(b) {
  const { sx, sy, sz, grid } = b, N = sx * sy * sz;
  const lab = new Int32Array(N); let nl = 0; const sizes = [];
  const stack = new Int32Array(N);
  for (let i = 0; i < N; i++) {
    if (!grid[i] || lab[i]) continue;
    nl++; let sp = 0, cnt = 0; stack[sp++] = i; lab[i] = nl;
    while (sp) {
      const c = stack[--sp]; cnt++;
      const x = c % sx, z = ((c / sx) | 0) % sz, y = (c / (sx * sz)) | 0;
      const nb = [x > 0 ? c - 1 : -1, x < sx - 1 ? c + 1 : -1, z > 0 ? c - sx : -1, z < sz - 1 ? c + sx : -1, y > 0 ? c - sx * sz : -1, y < sy - 1 ? c + sx * sz : -1];
      for (const k of nb) if (k >= 0 && grid[k] && !lab[k]) { lab[k] = nl; stack[sp++] = k; }
    }
    sizes.push(cnt);
  }
  if (nl <= 1) { b.recompute(); if (!b.count) { b.remove(); return; } b.rebuildMesh(); return; }
  // größtes Teil bleibt, andere werden neue Körper
  let big = 0; for (let i = 1; i < nl; i++) if (sizes[i] > sizes[big]) big = i;
  const parts = [];
  for (let l = 1; l <= nl; l++) {
    if (l - 1 === big) continue;
    let mnx = 1e9, mny = 1e9, mnz = 1e9, mxx = -1, mxy = -1, mxz = -1;
    for (let i = 0; i < N; i++) if (lab[i] === l) { const x = i % sx, z = ((i / sx) | 0) % sz, y = (i / (sx * sz)) | 0; mnx = Math.min(mnx, x); mny = Math.min(mny, y); mnz = Math.min(mnz, z); mxx = Math.max(mxx, x); mxy = Math.max(mxy, y); mxz = Math.max(mxz, z); }
    const nx = mxx - mnx + 1, ny = mxy - mny + 1, nz = mxz - mnz + 1;
    if (sizes[l - 1] < 4) { // Kleinteile zu Partikeln
      for (let i = 0; i < N; i++) if (lab[i] === l) { const x = i % sx, z = ((i / sx) | 0) % sz, y = (i / (sx * sz)) | 0; const v = b.gridToWorld(x, y, z, new V3()); G.debris(v.x, v.y, v.z, b.v.x, b.v.y, b.v.z, PAL[grid[i]], b.vs * 0.9, 0); grid[i] = 0; }
      continue;
    }
    const g = new Uint8Array(nx * ny * nz);
    for (let i = 0; i < N; i++) if (lab[i] === l) { const x = i % sx, z = ((i / sx) | 0) % sz, y = (i / (sx * sz)) | 0; g[(x - mnx) + (z - mnz) * nx + (y - mny) * nx * nz] = grid[i]; grid[i] = 0; }
    parts.push({ g, nx, ny, nz, off: new V3(mnx, mny, mnz) });
  }
  b.recompute(); if (!b.count) b.remove(); else b.rebuildMesh();
  for (const p of parts) {
    const nb = new Body(p.g, p.nx, p.ny, p.nz, b.vs, { kind: b.kind === 'corpse' ? 'gib' : (b.kind === 'prop' ? 'debris' : b.kind) });
    // Weltposition: Schwerpunkt des Teils
    const c = nb.com.clone().add(p.off);
    nb.pos.copy(c).sub(b.com).multiplyScalar(b.vs).applyQuaternion(b.q).add(b.pos);
    nb.q.copy(b.q); nb.v.copy(b.v); nb.w.copy(b.w); nb.sync();
  }
}
// schlafende Trümmer fest in die Welt einbauen
function bake(b) {
  const v = new V3();
  for (let y = 0; y < b.sy; y++) for (let z = 0; z < b.sz; z++) for (let x = 0; x < b.sx; x++) {
    const id = b.grid[x + z * b.sx + y * b.sx * b.sz]; if (!id) continue;
    b.gridToWorld(x, y, z, v);
    const gx = Math.floor(v.x / VS), gy = Math.floor(v.y / VS), gz = Math.floor(v.z / VS);
    if (!G.get(gx, gy, gz)) G.set(gx, gy, gz, id);
  }
  b.remove();
}

// ---------- Statik: freistehende Teile lösen sich ----------
const integQ = [];
G.queueIntegrity = (seeds) => { if (seeds.length) integQ.push(seeds); };
G.integQLen = () => integQ.length; G._bigCheck = (x, y, z) => bigCheck(x, y, z); G._layer = (b, y) => layerCount(b, y);
const KEY = (x, y, z) => x + z * 4096 + y * 16777216;
function checkIntegrity(seeds) {
  const seen = new Set();
  { const b = seeds.length >= 3 ? buildingAt(seeds[0], seeds[2]) : null; const now = performance.now(); if (b && b.layers && !b.collapsed && !(b.lastBig > now - 400)) { b.lastBig = now; bigCheck(seeds[0], seeds[1], seeds[2]); } }
  for (let si = 0; si < seeds.length; si += 3) {
    const sx = seeds[si], sy = seeds[si + 1], sz = seeds[si + 2];
    const k0 = KEY(sx, sy, sz);
    if (seen.has(k0) || !G.get(sx, sy, sz)) continue;
    const vis = new Set([k0]), st = [k0];
    let grounded = false;
    while (st.length) {
      const k = st.pop();
      const y = Math.floor(k / 16777216), r = k - y * 16777216, z = Math.floor(r / 4096), x = r - z * 4096;
      if (y <= GY) { grounded = true; break; }
      if (vis.size > 50000) { grounded = true; bigCheck(sx, sy, sz); break; }
      // Reihenfolge: zuletzt gepusht = zuerst besucht -> nach unten bevorzugen
      const nb = [[x, y + 1, z], [x + 1, y, z], [x - 1, y, z], [x, y, z + 1], [x, y, z - 1], [x, y - 1, z]];
      for (const [a, b2, c] of nb) {
        if (a < 0 || c < 0 || a >= G.WX || c >= G.WZ) continue;
        const kk = KEY(a, b2, c);
        if (vis.has(kk)) continue;
        if (!G.get(a, b2, c)) continue;
        if (seen.has(kk)) { grounded = true; break; }
        vis.add(kk); st.push(kk);
      }
      if (grounded) break;
    }
    for (const k of vis) seen.add(k);
    if (!grounded) detach(vis);
  }
}
// Große Gebäude: Tragfähigkeit über die Grundfläche prüfen (die Voxelsuche wäre zu groß)
function buildingAt(x, z) { for (const b of G.buildings) if (x >= b.x0 && x < b.x0 + b.w && z >= b.z0 && z < b.z0 + b.d) return b; return null; }
function layerCount(b, y) { let n = 0; for (let z = b.z0; z < b.z0 + b.d; z += 2) for (let x = b.x0 + (z & 2 ? 1 : 0); x < b.x0 + b.w; x += 2) if (G.get(x, y, z)) n++; return n; } // Stichprobe (jedes 4. Voxel)
function noteLayers(x0, y0, z0, x1, y1, z1) { // vor der Zerstörung: Querschnitte der betroffenen Gebäudeetagen merken
  for (const b of G.buildings) {
    if (x1 < b.x0 || x0 > b.x0 + b.w || z1 < b.z0 || z0 > b.z0 + b.d) continue;
    if (!b.layers) b.layers = new Map();
    for (let y = Math.max(GY + 2, Math.floor(y0) - 10); y <= Math.min(y1 + 10, GY + 2 + (b.h || 400)); y++) refLayer(b, y);
  }
}
function refLayer(b, y) { if (!b.layers.has(y)) b.layers.set(y, layerCount(b, y)); return b.layers.get(y); }
function bigCheck(sx, sy, sz) {
  const b = buildingAt(sx, sz); if (!b || b.collapsed || !b.layers) return;
  let worst = 1, wy = -1;
  for (let y = Math.max(GY + 2, sy - 10); y <= sy + 10; y++) { const ref = b.layers.get(y); if (!ref || ref < 30) continue; const r = layerCount(b, y) / ref; if (r < worst) { worst = r; wy = y; } }
  if (wy < 0 || worst > 0.45) return;
  b.collapsed = true;
  const list = [];
  for (let y = wy; y < Math.min(G.H, GY + 2 + (b.h || 400) + 60); y++) { let any = false; for (let z = b.z0 - 1; z <= b.z0 + b.d; z++) for (let x = b.x0 - 1; x <= b.x0 + b.w; x++) { const id = G.get(x, y, z); if (id) { list.push(x, y, z, id); any = true; } } if (!any && y > wy + 16) break; }
  detachList(list, 26, true);
}
function detach(vis) {
  const list = [];
  for (const k of vis) { const y = Math.floor(k / 16777216), r = k - y * 16777216, z = Math.floor(r / 4096), x = r - z * 4096; const id = G.get(x, y, z); if (id) list.push(x, y, z, id); }
  detachList(list, 20, false);
}
function detachList(list, cellSize, big) {
  const n = list.length / 4; if (!n) return;
  for (let i = 0; i < n; i++) G.set(list[i * 4], list[i * 4 + 1], list[i * 4 + 2], 0);
  // in Stücke teilen (große Teile zerbrechen realistisch)
  const groups = new Map();
  const cell = n > 2500 ? cellSize : 1e9;
  for (let i = 0; i < n; i++) {
    const x = list[i * 4], y = list[i * 4 + 1], z = list[i * 4 + 2];
    const j = (G.hash3(x >> 3, y >> 3, z >> 3) - 0.5) * 8;
    const key = cell > 1e8 ? 0 : (Math.floor((x + j) / cell) + Math.floor((y + j) / cell) * 1000 + Math.floor((z - j) / cell) * 1000000);
    if (!groups.has(key)) groups.set(key, []); groups.get(key).push(i);
  }
  G.sound && G.sound('collapse', new V3(list[0] * VS, list[1] * VS, list[2] * VS), Math.min(1, n / 3000));
  for (const idxs of groups.values()) {
    if (idxs.length < 3) { for (const i of idxs) G.debris((list[i * 4] + .5) * VS, (list[i * 4 + 1] + .5) * VS, (list[i * 4 + 2] + .5) * VS, 0, 0, 0, PAL[list[i * 4 + 3]], VS * 0.9, 0); continue; }
    let mnx = 1e9, mny = 1e9, mnz = 1e9, mxx = -1e9, mxy = -1e9, mxz = -1e9;
    for (const i of idxs) { const x = list[i * 4], y = list[i * 4 + 1], z = list[i * 4 + 2]; if (x < mnx) mnx = x; if (y < mny) mny = y; if (z < mnz) mnz = z; if (x > mxx) mxx = x; if (y > mxy) mxy = y; if (z > mxz) mxz = z; }
    const sx = mxx - mnx + 1, sy = mxy - mny + 1, sz = mxz - mnz + 1;
    const g = new Uint8Array(sx * sy * sz);
    for (const i of idxs) g[(list[i * 4] - mnx) + (list[i * 4 + 2] - mnz) * sx + (list[i * 4 + 1] - mny) * sx * sz] = list[i * 4 + 3];
    const b = new Body(g, sx, sy, sz, VS, { kind: 'debris' });
    b.pos.set(mnx * VS, mny * VS, mnz * VS).addScaledVector(b.com, VS);
    b.v.set((Math.random() - .5) * 0.3, 0, (Math.random() - .5) * 0.3); b.sync();
  }
  // Partikel, die auf dem Teil lagen
  G.dust && G.dust(list[0] * VS, list[1] * VS, list[2] * VS, Math.min(20, 4 + n / 400));
}
G.updateIntegrity = function () {
  const t0 = performance.now();
  while (integQ.length && performance.now() - t0 < 12) checkIntegrity(integQ.shift());
};
// Körper aufwecken, wenn sich die Welt um sie herum ändert
G.wakeNear = function (x, y, z, r) { for (const b of bodies) if (b.sleep && b.pos.distanceTo(_t1.set(x, y, z)) < r + b.radius) b.wake(); };

// ---------- Zerstörung ----------
const chain = [];
G.destroySphere = function (cx, cy, cz, r, opt) { // Meter
  opt = opt || {};
  const R = r / VS, gx = cx / VS, gy = cy / VS, gz = cz / VS, R2 = R * R;
  const vol = 4.19 * R * R * R, dp = Math.min(1, (opt.debris || 260) / Math.max(1, vol));
  noteLayers(gx - R, gy - R, gz - R, gx + R, gy + R, gz + R);
  let removed = 0;
  for (let y = Math.max(1, Math.floor(gy - R)); y <= gy + R; y++) for (let z = Math.floor(gz - R); z <= gz + R; z++) for (let x = Math.floor(gx - R); x <= gx + R; x++) {
    const dx = x + .5 - gx, dy = y + .5 - gy, dz = z + .5 - gz, d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > R2) continue;
    const id = G.get(x, y, z); if (!id) continue;
    const fl = FLG[id];
    if (fl & 16) continue;
    if (opt.soft && !(fl & (32 | 1)) && d2 > R2 * 0.35 && Math.random() < 0.6) continue; // harte Materialien halten mehr aus
    G.set(x, y, z, 0); removed++;
    if (fl & 8) chain.push([(x + .5) * VS, (y + .5) * VS, (z + .5) * VS, 0.15 + Math.random() * 0.25]);
    if (Math.random() < dp || (fl & 1 && Math.random() < 0.5)) {
      const d = Math.sqrt(d2) + 0.5, k = (opt.force || 6) / d * (R / 3);
      const vx = dx / d * k + (Math.random() - .5) * 3, vy = dy / d * k + Math.random() * 4, vz = dz / d * k + (Math.random() - .5) * 3;
      G.debris((x + .5) * VS, (y + .5) * VS, (z + .5) * VS, vx, vy, vz, PAL[id], fl & 1 ? VS * 0.35 : VS * (0.5 + Math.random() * 0.6), fl & 1 ? 2 : 0);
    }
  }
  if (!removed) return 0;
  // Ränder schwärzen
  if (opt.burn) {
    const R1 = R + 1.5;
    for (let i = 0; i < 300; i++) {
      const a = Math.random() * 6.283, b = Math.acos(2 * Math.random() - 1), rr = R + Math.random() * 1.5;
      const x = Math.floor(gx + Math.sin(b) * Math.cos(a) * rr), y = Math.floor(gy + Math.cos(b) * rr), z = Math.floor(gz + Math.sin(b) * Math.sin(a) * rr);
      const id = G.get(x, y, z);
      if (id && !(FLG[id] & (1 | 16 | 2))) { if (FLG[id] & 4 && Math.random() < 0.4) G.ignite(x, y, z); else G.set(x, y, z, B.BURNT); }
    }
  }
  // Statik prüfen
  const seeds = [], R1 = R + 1.5;
  for (let y = Math.max(GY + 1, Math.floor(gy - R1)); y <= gy + R1; y++) for (let z = Math.floor(gz - R1); z <= gz + R1; z++) for (let x = Math.floor(gx - R1); x <= gx + R1; x++) {
    const dx = x + .5 - gx, dy = y + .5 - gy, dz = z + .5 - gz, d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < R2 || d2 > R1 * R1) continue;
    if (G.get(x, y, z)) seeds.push(x, y, z);
  }
  G.queueIntegrity(seeds);
  G.clearResting(cx, cy, cz, r + 0.3);
  G.wakeNear(cx, cy, cz, r + 1);
  return removed;
};
G.shatterGlass = function (cx, cy, cz, r) {
  const R = Math.min(r, 12) / VS, gx = cx / VS, gy = cy / VS, gz = cz / VS;
  let n = 0;
  for (let y = Math.max(1, Math.floor(gy - R)); y <= gy + R; y++) for (let z = Math.floor(gz - R); z <= gz + R; z++) for (let x = Math.floor(gx - R); x <= gx + R; x++) {
    const id = G.get(x, y, z); if (!id || !(FLG[id] & 1)) continue;
    const dx = x - gx, dy = y - gy, dz = z - gz, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d > R || Math.random() > 1.2 - d / R) continue;
    G.set(x, y, z, 0);
    if (n++ < 400 && Math.random() < 0.5) G.debris((x + .5) * VS, (y + .5) * VS, (z + .5) * VS, dx / d * 6 + (Math.random() - .5) * 2, dy / d * 4 + 2, dz / d * 6, PAL[id], 0.06 + Math.random() * 0.05, 2);
  }
  if (n) G.sound && G.sound('glass', new V3(cx, cy, cz), Math.min(1, n / 60));
};
G.dust = function (x, y, z, n) {
  for (let i = 0; i < n; i++) G.fx(1, x + (Math.random() - .5) * 3, y + Math.random() * 2, z + (Math.random() - .5) * 3, (Math.random() - .5) * 3, Math.random() * 1.5, (Math.random() - .5) * 3, 1.5 + Math.random() * 2, 3 + Math.random() * 3, 0.62, 0.57, 0.5, 0.55);
};
G.explode = function (x, y, z, r, opt) {
  opt = opt || {};
  const p = new V3(x, y, z);
  G.destroySphere(x, y, z, r, { debris: 200 + r * 60, force: 8 + r * 2, burn: true, soft: true });
  G.shatterGlass(x, y, z, r * 2.6);
  // Feuerball, Rauch, Staub, Funken
  const nF = Math.min(70, 12 + r * 8);
  for (let i = 0; i < nF; i++) { const a = new V3(Math.random() - .5, Math.random() - .3, Math.random() - .5).normalize().multiplyScalar(r * (1 + Math.random() * 2)); G.fx(2, x, y, z, a.x, a.y + 1, a.z, r * (0.8 + Math.random() * 0.8), 0.5 + Math.random() * 0.6, 1, 0.8, 0.3, 1); }
  for (let i = 0; i < nF * 0.7; i++) G.fx(0, x + (Math.random() - .5) * r, y + Math.random() * r * 0.5, z + (Math.random() - .5) * r, (Math.random() - .5) * 3, 2 + Math.random() * 3, (Math.random() - .5) * 3, r * 0.7 + Math.random() * r * 0.5, 4 + Math.random() * 6, 0.12, 0.11, 0.1, 0.75);
  for (let i = 0; i < 30; i++) { const a = Math.random() * 6.28; G.fx(1, x + Math.cos(a) * r, y - r * 0.3, z + Math.sin(a) * r, Math.cos(a) * (4 + r), 0.5, Math.sin(a) * (4 + r), 1.5 + r * 0.4, 2 + Math.random() * 2, 0.6, 0.55, 0.48, 0.6); }
  for (let i = 0; i < 25; i++) G.fx(3, x, y, z, (Math.random() - .5) * 25, Math.random() * 18, (Math.random() - .5) * 25, 0.12, 0.6 + Math.random() * 0.6, 1, 0.8, 0.4, 1);
  G.flash.position.set(x, y + 1, z); G.flash.intensity = 6 + r * 2; G.flash.distance = 20 + r * 8;
  // Körper: Druckwelle und Schaden
  for (const b of bodies.slice()) {
    const d = b.pos.distanceTo(p) - b.radius * 0.5;
    if (d > r * 3) continue;
    const f = Math.max(0, 1 - Math.max(0, d) / (r * 3));
    if (d < r) { const g = b.worldToGrid(p, new V3()); carveBody(b, g.x, g.y, g.z, r / b.vs * 0.85, 0.4, false); if (b.dead) continue; }
    const dir = b.pos.clone().sub(p); dir.y += 0.5; dir.normalize();
    const imp = f * (r * 4 + 6) * Math.min(1, Math.sqrt(2500 / Math.max(b.mass, 1)));
    b.wake(); if (b.makeDynamic) b.makeDynamic();
    if (!b.kin) { b.v.addScaledVector(dir, imp); b.w.add(new V3(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(f * 6)); }
    if (b.onBlast) b.onBlast(f, r);
  }
  if (G.onExplosion) G.onExplosion(p, r, opt);
  G.sound && G.sound('boom', p, Math.min(1, 0.4 + r / 10));
  if (G.shake) G.shake(p, r);
};
G.updateChain = function (dt) {
  for (let i = chain.length - 1; i >= 0; i--) { chain[i][3] -= dt; if (chain[i][3] <= 0) { const c = chain.splice(i, 1)[0]; G.explode(c[0], c[1], c[2], 3.5, { chain: true }); } }
};

// ---------- Feuer ----------
const fires = []; const fireSet = new Set(); G.fires = fires;
G.ignite = function (x, y, z) {
  const k = KEY(x, y, z); if (fireSet.has(k) || fires.length > 450) return;
  const id = G.get(x, y, z); if (!id || !(FLG[id] & 4)) return;
  fireSet.add(k); fires.push({ x, y, z, k, t: 5 + Math.random() * 8, e: Math.random() });
};
G.extinguish = function (x, y, z, r) { // Meter
  const R = r / VS, gx = x / VS, gy = y / VS, gz = z / VS;
  for (let i = fires.length - 1; i >= 0; i--) { const f = fires[i]; if ((f.x - gx) ** 2 + (f.y - gy) ** 2 + (f.z - gz) ** 2 < R * R) { fireSet.delete(f.k); fires.splice(i, 1); G.fx(0, (f.x + .5) * VS, (f.y + 1) * VS, (f.z + .5) * VS, 0, 1.5, 0, 0.6, 2, 0.8, 0.8, 0.8, 0.5); } }
};
G.updateFires = function (dt) {
  const pp = G.player ? G.player.pos : new V3();
  const rain = G.rainAmount || 0;
  for (let i = fires.length - 1; i >= 0; i--) {
    const f = fires[i];
    f.t -= dt * (1 + rain);
    const wx = (f.x + .5) * VS, wy = (f.y + .5) * VS, wz = (f.z + .5) * VS;
    const near = Math.abs(wx - pp.x) + Math.abs(wz - pp.z) < 160;
    f.e += dt;
    if (near && f.e > 0.12) { f.e = Math.random() * 0.05; G.fx(2, wx + (Math.random() - .5) * 0.3, wy, wz + (Math.random() - .5) * 0.3, 0, 1 + Math.random(), 0, 0.5 + Math.random() * 0.4, 0.5 + Math.random() * 0.4, 1, .8, .3, 0.9); if (Math.random() < 0.35) G.fx(0, wx, wy + 0.5, wz, (Math.random() - .5), 1.5, (Math.random() - .5), 0.6, 4, 0.1, 0.1, 0.1, 0.45); }
    if (Math.random() < dt * 0.35 * (1 - rain * 0.8)) { const dx = ((Math.random() * 5) | 0) - 2, dy = ((Math.random() * 4) | 0) - 1, dz = ((Math.random() * 5) | 0) - 2; G.ignite(f.x + dx, f.y + dy, f.z + dz); }
    if (f.t <= 0 || !G.get(f.x, f.y, f.z)) {
      fireSet.delete(f.k); fires.splice(i, 1);
      if (G.get(f.x, f.y, f.z)) {
        G.set(f.x, f.y, f.z, Math.random() < 0.6 ? 0 : B.BURNT);
        if (f.y > GY) G.queueIntegrity([f.x, f.y + 1, f.z, f.x + 1, f.y, f.z, f.x - 1, f.y, f.z, f.x, f.y, f.z + 1, f.x, f.y, f.z - 1]);
      }
    }
    if (G.onFireTick) G.onFireTick(wx, wy, wz, dt);
  }
};

// ---------- Seile ----------
const ropes = []; G.ropes = ropes;
const ropeMat = new THREE.LineBasicMaterial({ color: 0x2a2418 });
class Rope {
  constructor(a, b, len, segs) {
    this.a = a; this.b = b; this.n = segs || 16; this.len = len; this.seg = len / (this.n - 1);
    const pa = this.anchor(a), pb = this.anchor(b);
    this.p = []; this.o = [];
    for (let i = 0; i < this.n; i++) { const t = i / (this.n - 1); const v = pa.clone().lerp(pb, t); this.p.push(v); this.o.push(v.clone()); }
    this.geo = new THREE.BufferGeometry(); this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.n * 3), 3));
    this.line = new THREE.Line(this.geo, ropeMat); this.line.frustumCulled = false; G.scene.add(this.line);
    ropes.push(this);
  }
  anchor(a) {
    if (a.body) { if (a.body.dead) return null; return a.local.clone().applyQuaternion(a.body.q).add(a.body.pos); }
    if (a.fn) return a.fn();
    return a.p.clone();
  }
  update(dt) {
    const pa = this.anchor(this.a), pb = this.anchor(this.b);
    if (!pa || !pb) { this.remove(); return; }
    for (let i = 1; i < this.n - 1; i++) { const p = this.p[i], o = this.o[i]; const vx = (p.x - o.x) * 0.99, vy = (p.y - o.y) * 0.99, vz = (p.z - o.z) * 0.99; o.copy(p); p.x += vx; p.y += vy - GRAV * dt * dt; p.z += vz; }
    for (let it = 0; it < 12; it++) {
      this.p[0].copy(pa); this.p[this.n - 1].copy(pb);
      for (let i = 0; i < this.n - 1; i++) {
        const p1 = this.p[i], p2 = this.p[i + 1];
        _t1.copy(p2).sub(p1); const d = _t1.length() || 1e-6, diff = (d - this.seg) / d * 0.5;
        if (i > 0) p1.addScaledVector(_t1, diff); if (i + 1 < this.n - 1) p2.addScaledVector(_t1, -diff);
      }
    }
    // Zug auf Körper
    for (const [end, p, nxt] of [[this.a, pa, this.p[1]], [this.b, pb, this.p[this.n - 2]]]) {
      if (!end.body || end.body.kin) continue;
      const total = this.pathLen(pa, pb);
      const stretch = total - this.len;
      if (stretch > 0) {
        const b = end.body; b.wake();
        const dir = _t2.copy(nxt).sub(p).normalize();
        const r = _t3.copy(p).sub(b.pos);
        const vrel = b.pointVel(r, _t4).dot(dir);
        const other = end === this.a ? this.b : this.a;
        const om = other.body && !other.body.kin ? other.body.mass : 1e9;
        const mEff = Math.min(b.mass, om);
        const j = (stretch * 60 - vrel * 6) * dt * mEff;
        if (j > 0) b.applyImpulse(dir.clone().multiplyScalar(j), r);
      }
    }
    const a = this.geo.attributes.position.array;
    for (let i = 0; i < this.n; i++) { a[i * 3] = this.p[i].x; a[i * 3 + 1] = this.p[i].y; a[i * 3 + 2] = this.p[i].z; }
    this.geo.attributes.position.needsUpdate = true;
  }
  pathLen(pa, pb) { // tatsächliche Länge zwischen Enden, wenn gespannt
    let L = 0; for (let i = 0; i < this.n - 1; i++) L += this.p[i].distanceTo(this.p[i + 1]);
    return Math.max(L, pa.distanceTo(pb));
  }
  remove() { G.scene.remove(this.line); this.geo.dispose(); const i = ropes.indexOf(this); if (i >= 0) ropes.splice(i, 1); }
}
G.Rope = Rope;
G.updateRopes = function (dt) { for (const r of ropes.slice()) r.update(dt); };

// ---------- Strahl gegen Welt (DDA, Voxel) ----------
G.rayVox = function (o, d, maxT) { // o, d in Metern
  const ox = o.x / VS, oy = o.y / VS, oz = o.z / VS, mt = maxT / VS;
  let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
  const sx = Math.sign(d.x), sy = Math.sign(d.y), sz = Math.sign(d.z);
  const tdx = d.x ? Math.abs(1 / d.x) : 1e9, tdy = d.y ? Math.abs(1 / d.y) : 1e9, tdz = d.z ? Math.abs(1 / d.z) : 1e9;
  let tx = d.x ? (sx > 0 ? x + 1 - ox : ox - x) * tdx : 1e9, ty = d.y ? (sy > 0 ? y + 1 - oy : oy - y) * tdy : 1e9, tz = d.z ? (sz > 0 ? z + 1 - oz : oz - z) * tdz : 1e9;
  let t = 0, n = 1;
  while (t < mt) {
    const id = G.get(x, y, z);
    if (id) return { x, y, z, t: t * VS, n, id };
    if (tx < ty && tx < tz) { x += sx; t = tx; tx += tdx; n = sx > 0 ? 0 : 1; }
    else if (ty < tz) { y += sy; t = ty; ty += tdy; n = sy > 0 ? 2 : 3; }
    else { z += sz; t = tz; tz += tdz; n = sz > 0 ? 4 : 5; }
    if (y < 0 || y >= G.H) return null;
  }
  return null;
};
// Strahl gegen Körper (grob über Kugel, dann Gitter-Schritte)
G.rayBodies = function (o, d, maxT, skip) {
  let best = null;
  const l = new V3(), dl = new V3(), qi = new Q();
  for (const b of bodies) {
    if (b === skip || b.noRay) continue;
    _t1.copy(b.pos).sub(o); const tc = _t1.dot(d); if (tc < -b.radius || tc > maxT + b.radius) continue;
    const d2 = _t1.lengthSq() - tc * tc; if (d2 > b.radius * b.radius) continue;
    qi.copy(b.q).invert();
    const t0 = Math.max(0, tc - b.radius), t1 = Math.min(maxT, tc + b.radius);
    const st = b.vs * 0.5;
    for (let t = t0; t <= t1; t += st) {
      l.copy(d).multiplyScalar(t).add(o).sub(b.pos).applyQuaternion(qi).divideScalar(b.vs).add(b.com);
      if (b.at(Math.floor(l.x), Math.floor(l.y), Math.floor(l.z))) { if (!best || t < best.t) best = { body: b, t, g: l.clone() }; break; }
    }
  }
  return best;
};
})();
