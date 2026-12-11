// Würfel-Stadt – Leben: Verkehr, Ampeln, Fußgänger, Polizei, Flugverkehr
'use strict';
(function () {
const { VS, GY, B } = G;
const V3 = THREE.Vector3;
const UP = new V3(0, 1, 0);
const M = (v) => v * VS;

// ---------- Straßennetz ----------
const nodeOK = (i, j) => i >= 0 && j >= 0 && i <= 10 && j <= 11 && G.rowExists(j, i * 256 + 24) && G.colExists(i, j * 256 + 24);
function edgeOK(i, j, di, dj) {
  const a = i + di, b = j + dj;
  if (!nodeOK(i, j) || !nodeOK(a, b)) return false;
  if (dj === 0) { if (j === 2 && Math.min(i, a) === 0) return false; for (let x = Math.min(i, a) * 256; x <= Math.max(i, a) * 256 + 48; x += 16) if (!G.rowExists(j, x)) return false; return true; }
  for (let z = Math.min(j, b) * 256; z <= Math.max(j, b) * 256 + 48; z += 16) if (!G.colExists(i, z)) return false;
  return true;
}
G.edgeOK = edgeOK;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
// Spurlage (Rechtsverkehr) in Metern
function laneOff(di, dj) { if (di === 1) return [0, 36]; if (di === -1) return [0, 12]; if (dj === 1) return [12, 0]; return [36, 0]; }
function nodeC(i, j) { return [i * 256 + 24, j * 256 + 24]; }
function laneLine(i, j, di, dj) { const [ox, oz] = laneOff(di, dj); return di ? [null, M(j * 256 + oz)] : [M(i * 256 + ox), null]; }
function pointOn(i, j, di, dj, along) { // Punkt auf Spur relativ zur Kreuzungsmitte (along in Voxeln)
  const [ox, oz] = laneOff(di, dj);
  if (di) return new V3(M(i * 256 + 24 + di * along), 0, M(j * 256 + oz));
  return new V3(M(i * 256 + ox), 0, M(j * 256 + 24 + dj * along));
}

// ---------- Ampeln ----------
const tlState = (node, t) => { const p = (t + node * 3.7) % 24; return p < 10 ? [1, 0] : p < 12 ? [2, 0] : p < 22 ? [0, 1] : [0, 2]; }; // [achse0(x), achse1(z)] 1=grün 2=gelb 0=rot
function districtOfM(x, z) { return Math.min(3, Math.max(0, Math.floor(x / 192))) + 4 * Math.min(3, Math.max(0, Math.floor(z / 192))); }
G.powerAt = (x, z) => G.U.uPow.value[districtOfM(x, z)] > 0.5;
function greenFor(i, j, di, dj) {
  const cx = M(i * 256 + 24), cz = M(j * 256 + 24);
  if (!G.powerAt(cx, cz)) return 'off';
  const s = tlState(i + j * 12, G.U.uTime.value);
  return (di ? s[0] : s[1]);
}
const tlGeo = new THREE.BoxGeometry(0.28, 0.28, 0.28);
const tlMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
const tlMesh = new THREE.InstancedMesh(tlGeo, tlMat, G.tlights.length * 3); tlMesh.frustumCulled = false; G.scene.add(tlMesh);
{ const m = new THREE.Matrix4(), c = new THREE.Color(); G.tlights.forEach((l, i) => { for (let k = 0; k < 3; k++) { m.makeTranslation(M(l.x + 0.5), M(l.y - 1 + k * 2) + 0.1, M(l.z + 0.5)); tlMesh.setMatrixAt(i * 3 + k, m); tlMesh.setColorAt(i * 3 + k, c.setHex(0x111111)); } l.ok = true; }); }
let tlT = 0;
function updateLights(dt) {
  tlT -= dt; if (tlT > 0) return; tlT = 0.25;
  const c = new THREE.Color(), m = new THREE.Matrix4(), t = G.U.uTime.value, pp = G.player.pos; let ch = false;
  G.tlights.forEach((l, i) => {
    if (Math.abs(M(l.x) - pp.x) > 150 || Math.abs(M(l.z) - pp.z) > 150) return;
    if (l.ok && !G.get(l.x, l.y, l.z)) { l.ok = false; m.makeScale(0, 0, 0); for (let k = 0; k < 3; k++) tlMesh.setMatrixAt(i * 3 + k, m); ch = true; }
    if (!l.ok) return;
    const on = G.powerAt(M(l.x), M(l.z));
    const s = tlState(l.node, t)[l.axis];
    const cols = !on ? [0x111111, (Math.floor(t * 2) % 2) ? 0xffaa00 : 0x111111, 0x111111] : [s === 0 ? 0xff2020 : 0x2a0808, s === 2 ? 0xffb000 : 0x2a2008, s === 1 ? 0x20ff40 : 0x082a10];
    for (let k = 0; k < 3; k++) tlMesh.setColorAt(i * 3 + k, c.setHex(cols[2 - k]));
    ch = true;
  });
  if (ch) { tlMesh.instanceColor.needsUpdate = true; tlMesh.instanceMatrix.needsUpdate = true; }
}

// ---------- KI-Verkehr ----------
const traffic = []; G.traffic = traffic;
const CAR_TYPES = ['sedan', 'sedan', 'suv', 'sports', 'van', 'sedan', 'truck', 'bus', 'suv', 'police', 'van', 'sedan'];
class Driver {
  constructor(v, i, j, di, dj, along) {
    this.v = v; this.i = i; this.j = j; this.di = di; this.dj = dj; this.along = along; this.phase = 'seg'; this.spd = 8; this.stuck = 0; this.t = 0;
    v.ai = this; v.body.kin = true; v.body.recompute(); v.driver = 'ai';
    traffic.push(this);
  }
  segLen() { return 256 - 30 - 36; }
  chooseNext() {
    const ni = this.i + this.di, nj = this.j + this.dj; // Kreuzung, auf die wir zufahren
    const opts = [];
    for (const [a, b] of DIRS) { if (a === -this.di && b === -this.dj) continue; if (edgeOK(ni, nj, a, b)) opts.push([a, b]); }
    if (!opts.length) opts.push([-this.di, -this.dj]);
    const o = opts[Math.floor(Math.random() * opts.length)];
    this.next = o;
    const stop = pointOn(ni, nj, -this.di, -this.dj, 36); // Haltelinie: von der Kreuzung aus rückwärts
    const [lo] = [0];
    const exit = pointOn(ni, nj, o[0], o[1], 30);
    // Haltepunkt liegt auf unserer Spur
    const st = pointOn(this.i, this.j, this.di, this.dj, 256 - 36);
    let ctrl;
    if (o[0] === this.di && o[1] === this.dj) ctrl = st.clone().lerp(exit, 0.5);
    else if (o[0] === -this.di && o[1] === -this.dj) ctrl = new V3(M(ni * 256 + 24), 0, M(nj * 256 + 24));
    else ctrl = this.di ? new V3(exit.x, 0, st.z) : new V3(st.x, 0, exit.z);
    this.curve = [st, ctrl, exit]; this.cLen = st.distanceTo(ctrl) + ctrl.distanceTo(exit);
  }
  pos2D() {
    if (this.phase === 'seg') return pointOn(this.i, this.j, this.di, this.dj, this.along);
    const [a, c, b] = this.curve, t = this.ct, u = 1 - t;
    return new V3(u * u * a.x + 2 * u * t * c.x + t * t * b.x, 0, u * u * a.z + 2 * u * t * c.z + t * t * b.z);
  }
  update(dt) {
    const v = this.v, b = v.body;
    if (v.dead || !b.kin) { this.remove(); return; }
    this.t += dt;
    // Zielgeschwindigkeit
    let target = this.phase === 'turn' ? 7 : (v.type === 'sports' ? 15 : v.type === 'bus' || v.type === 'truck' ? 10 : 12.5);
    const p = this.pos2D();
    const ahead = new V3(Math.sin(this.yaw || 0), 0, Math.cos(this.yaw || 0));
    // Ampel
    if (this.phase === 'seg') {
      const toStop = (256 - 36) - this.along;
      if (toStop < 30) {
        if (!this.next) this.chooseNext();
        const g = greenFor(this.i + this.di, this.j + this.dj, this.di, this.dj);
        if (g === 0 || (g === 2 && toStop > 8)) target = Math.min(target, Math.max(0, (toStop - 2) * 0.35));
        if (g === 'off') target = Math.min(target, 4);
      }
    }
    // Abstand zu anderen
    let minD = 99;
    for (const o of G.vehicles) {
      if (o === v) continue;
      const d = o.body.pos.clone().sub(b.pos); d.y = 0;
      const f = d.dot(ahead), lat = Math.abs(d.x * ahead.z - d.z * ahead.x);
      if (f > 0 && f < 18 && lat < 2.2) minD = Math.min(minD, f);
    }
    const pl = G.player.pos.clone().sub(b.pos); pl.y = 0;
    { const f = pl.dot(ahead), lat = Math.abs(pl.x * ahead.z - pl.z * ahead.x); if (f > 0 && f < 12 && lat < 1.8 && !G.player.vehicle) minD = Math.min(minD, f); }
    for (const pd of G.peds) { if (!pd.alive) continue; const d = pd.pos.clone().sub(b.pos); const f = d.x * ahead.x + d.z * ahead.z, lat = Math.abs(d.x * ahead.z - d.z * ahead.x); if (f > 0 && f < 10 && lat < 1.6) minD = Math.min(minD, f); }
    const half = v.m.g.sz * v.m.vs * 0.5;
    if (minD < 99) target = Math.min(target, Math.max(0, (minD - half - 4) * 0.8));
    // Hindernis aus Würfeln (Trümmer)
    const probe = b.pos.clone().addScaledVector(ahead, half + 1.5);
    const gy = Math.floor((p.y || b.pos.y) / VS);
    if (G.solidM(probe.x, b.pos.y + 0.3, probe.z) && G.solidM(probe.x, b.pos.y + 0.8, probe.z)) { target = 0; this.stuck += dt; } else this.stuck = Math.max(0, this.stuck - dt);
    if (this.stuck > 8) { this.remove(true); return; }
    this.spd += Math.max(-8 * dt, Math.min(3 * dt, target - this.spd));
    if (this.spd < 0) this.spd = 0;
    const step = this.spd * dt / VS;
    if (this.phase === 'seg') {
      this.along += step;
      if (this.along >= 256 - 36) { if (!this.next) this.chooseNext(); this.phase = 'turn'; this.ct = 0; }
    } else {
      this.ct += this.spd * dt / Math.max(1, this.cLen);
      if (this.ct >= 1) { this.i += this.di; this.j += this.dj; [this.di, this.dj] = this.next; this.next = null; this.phase = 'seg'; this.along = 30; }
    }
    const np = this.pos2D();
    const mv = np.clone().sub(p);
    if (mv.lengthSq() > 1e-6) { const ty = Math.atan2(mv.x, mv.z); if (this.yaw === undefined) this.yaw = ty; let d = ty - this.yaw; while (d > Math.PI) d -= 6.283; while (d < -Math.PI) d += 6.283; this.yaw += d * Math.min(1, dt * 8); }
    // Höhe: Boden unter dem Fahrzeug
    const gyv = G.groundY(Math.floor(np.x / VS), Math.floor(np.z / VS), Math.floor((b.pos.y + 1.2) / VS));
    const groundM = gyv * VS;
    const q = new THREE.Quaternion().setFromAxisAngle(UP, this.yaw || 0);
    const off = new V3(b.com.x - v.m.g.sx / 2, b.com.y, b.com.z - v.m.g.sz / 2).multiplyScalar(v.m.vs).applyQuaternion(q);
    const newPos = new V3(np.x, groundM + v.S * 0.5, np.z).add(off);
    b.v.copy(newPos).sub(b.pos).divideScalar(Math.max(dt, 1e-3));
    if (b.v.length() > 40) b.v.set(0, 0, 0);
    b.pos.copy(newPos); b.q.copy(q); b.sync();
    v.inp.steer = 0;
  }
  onDynamic(v) { // Wagen wurde gerammt/getroffen: Fahrer steigt aus und flieht
    const i = traffic.indexOf(this); if (i >= 0) traffic.splice(i, 1);
    v.driver = null;
    if (!v.dead && Math.random() < 0.85) { v.axes(); const p = v.body.pos.clone().addScaledVector(v.right, -(v.m.g.sx * v.m.vs / 2 + 0.6)); const ped = spawnPed(p.x, p.z, v.type === 'police'); if (ped) { ped.panic = 10; ped.from = G.player.pos.clone(); if (ped.cop) ped.hostile = true; } }
  }
  remove(despawn) { const i = traffic.indexOf(this); if (i >= 0) traffic.splice(i, 1); if (despawn !== false && this.v.body.kin) this.v.body.remove(); }
}
function spawnTraffic() {
  const pp = G.player.pos;
  const pi = Math.round((pp.x / VS - 24) / 256), pj = Math.round((pp.z / VS - 24) / 256);
  for (let tries = 0; tries < 12; tries++) {
    const i = pi + Math.floor(Math.random() * 7) - 3, j = pj + Math.floor(Math.random() * 7) - 3;
    const [di, dj] = DIRS[Math.floor(Math.random() * 4)];
    if (!edgeOK(i, j, di, dj)) continue;
    const along = 40 + Math.random() * 140;
    const p = pointOn(i, j, di, dj, along);
    const d = Math.hypot(p.x - pp.x, p.z - pp.z);
    if (d < 45 || d > 170) continue;
    if (G.vehicles.some(o => o.body.pos.distanceTo(p) < 12)) continue;
    const gy = G.groundY(Math.floor(p.x / VS), Math.floor(p.z / VS), GY + 4);
    if (gy > GY + 2) continue;
    const type = CAR_TYPES[Math.floor(Math.random() * CAR_TYPES.length)];
    const v = new G.Vehicle(type, p.x, gy * VS, p.z, Math.atan2(di, dj));
    new Driver(v, i, j, di, dj, along);
    return v;
  }
}

// ---------- geparkte Fahrzeuge ----------
function updateParked() {
  const pp = G.player.pos; let spawnLeft = 2; // pro Durchlauf nur wenige erzeugen (sonst Ruckler)
  for (const pv of G.parkedVeh) {
    const x = M(pv.x), z = M(pv.z), d = Math.hypot(x - pp.x, z - pp.z);
    if (!pv.spawned && d < 140 && spawnLeft > 0) {
      pv.spawned = true; spawnLeft--;
      const gy = G.groundY(pv.x, pv.z, GY + 20);
      const v = new G.Vehicle(pv.type, x, gy * VS, z, pv.ang);
      v.parked = pv; v.body.sleep = true; pv.v = v;
      v.body.onRemove = ((old) => () => { old(); })(v.body.onRemove);
    } else if (pv.spawned && pv.v && d > 220 && !pv.v.dead && pv.v.body.sleep && G.player.vehicle !== pv.v && pv.v.hp >= 100 && !pv.v.flying) {
      pv.v.body.remove(); pv.spawned = false; pv.v = null;
    }
  }
}

// ---------- Fußgänger ----------
const peds = []; G.peds = peds;
const pedGroup = new THREE.Group(); G.scene.add(pedGroup);
function ringCorner(bx, bz, c) { const x0 = bx * 256 + 54, x1 = bx * 256 + 250, z0 = bz * 256 + 54, z1 = bz * 256 + 250; return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]][c]; }
const blockOK = (bx, bz) => bx >= 0 && bz >= 0 && bx < 12 && bz < 12 && !['airport', 'harbor'].includes(G.DIST[bx + bz * 12]);
class Ped {
  constructor(x, z, cop) {
    this.look = G.randomLook(cop); this.cop = !!cop;
    const P = G.personParts(this.look), mat = G.voxMat(G.PV);
    const g = this.g = new THREE.Group();
    const mk = (geo, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.setScalar(G.PV); m.castShadow = true; g.add(m); return m; };
    const pv = G.PV;
    this.legL = mk(P.gLeg, -1.5 * pv, 13 * pv, 0); this.legR = mk(P.gLeg, 1.5 * pv, 13 * pv, 0);
    this.torso = mk(P.gTorso, 0, 13 * pv, 0);
    this.armL = mk(P.gArm, -5 * pv, 22.5 * pv, 0); this.armR = mk(P.gArm, 5 * pv, 22.5 * pv, 0);
    this.head = mk(P.gHead, 0, 23 * pv, 0);
    if (cop) { const gun = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.22), new THREE.MeshLambertMaterial({ color: 0x111111 })); gun.position.set(0, -0.55, 0.1); this.armR.add(gun); }
    pedGroup.add(g);
    this.pos = new V3(x, 0, z); this.vel = new V3(); this.yaw = Math.random() * 6.28; this.speed = 1.2 + Math.random() * 0.5; this.t = Math.random() * 10;
    this.alive = true; this.hp = cop ? 3 : 1; this.panic = 0; this.shootT = 1 + Math.random() * 2; this.vy = 0;
    const gy = G.groundY(Math.floor(x / VS), Math.floor(z / VS), GY + 6); this.pos.y = gy * VS;
    // nächste Ring-Ecke
    this.bx = Math.floor(x / M(256)); this.bz = Math.floor(z / M(256)); this.corner = Math.floor(Math.random() * 4); this.dirC = Math.random() < 0.5 ? 1 : 3;
    this.target = null;
    peds.push(this);
  }
  pickTarget() {
    if (!blockOK(this.bx, this.bz)) { this.target = null; return; }
    if (Math.random() < 0.25 && this.prevCorner !== undefined) { // Straße überqueren
      const c = this.corner, nb = [[0, -1, -1], [1, 1, -1], [2, 1, 1], [3, -1, 1]][c];
      const opts = [];
      if (blockOK(this.bx + nb[1], this.bz)) opts.push([this.bx + nb[1], this.bz, c === 0 ? 1 : c === 1 ? 0 : c === 2 ? 3 : 2]);
      if (blockOK(this.bx, this.bz + nb[2])) opts.push([this.bx, this.bz + nb[2], c === 0 ? 3 : c === 3 ? 0 : c === 1 ? 2 : 1]);
      if (opts.length) { const o = opts[Math.floor(Math.random() * opts.length)]; this.bx = o[0]; this.bz = o[1]; this.corner = o[2]; const [x, z] = ringCorner(this.bx, this.bz, this.corner); this.target = new V3(M(x), 0, M(z)); this.prevCorner = undefined; return; }
    }
    this.prevCorner = this.corner;
    this.corner = (this.corner + this.dirC) % 4;
    const [x, z] = ringCorner(this.bx, this.bz, this.corner); this.target = new V3(M(x), 0, M(z));
  }
  update(dt) {
    if (!this.alive) return;
    this.t += dt;
    const pp = G.player.pos;
    let spd = this.speed, wantYaw = this.yaw;
    if (this.cop && G.wanted >= 1) this.hostile = true;
    if (this.hostile) {
      const tgt = G.player.vehicle ? G.player.vehicle.body.pos : pp;
      const d = Math.hypot(tgt.x - this.pos.x, tgt.z - this.pos.z);
      wantYaw = Math.atan2(tgt.x - this.pos.x, tgt.z - this.pos.z);
      spd = d > 14 ? 4.5 : 0;
      this.shootT -= dt;
      if (d < 50 && this.shootT <= 0) { this.shootT = 0.8 + Math.random() * 1.2; this.shoot(tgt); }
      if (G.wanted < 0.5 && this.cop) this.hostile = false;
    } else if (this.panic > 0) {
      this.panic -= dt; spd = 5;
      const f = this.from || pp; wantYaw = Math.atan2(this.pos.x - f.x, this.pos.z - f.z) + Math.sin(this.t * 1.3) * 0.4;
      if (this.panic <= 0) this.target = null;
    } else {
      if (!this.target) this.pickTarget();
      if (this.target) { const dx = this.target.x - this.pos.x, dz = this.target.z - this.pos.z; if (dx * dx + dz * dz < 1) this.pickTarget(); else wantYaw = Math.atan2(dx, dz); }
    }
    let dy = wantYaw - this.yaw; while (dy > Math.PI) dy -= 6.283; while (dy < -Math.PI) dy += 6.283; this.yaw += dy * Math.min(1, dt * 6);
    // Bewegung mit Kollision
    if (spd > 0) {
      const nx = this.pos.x + Math.sin(this.yaw) * spd * dt, nz = this.pos.z + Math.cos(this.yaw) * spd * dt;
      const gy = G.groundY(Math.floor(nx / VS), Math.floor(nz / VS), Math.floor(this.pos.y / VS) + 2) * VS;
      const free = !G.solidM(nx, gy + 0.6, nz) && !G.solidM(nx, gy + 1.5, nz);
      if (gy - this.pos.y <= 0.55 && free) { this.pos.x = nx; this.pos.z = nz; }
      else { this.yaw += 1.6 + Math.random(); this.target = null; if (this.panic <= 0 && !this.hostile) { this.dirC = this.dirC === 1 ? 3 : 1; } }
    }
    // Schwerkraft
    const g = G.groundY(Math.floor(this.pos.x / VS), Math.floor(this.pos.z / VS), Math.floor(this.pos.y / VS) + 2) * VS;
    if (g < this.pos.y - 0.05) { this.vy -= G.GRAV * dt; this.pos.y = Math.max(g, this.pos.y + this.vy * dt); if (this.pos.y === g) { if (this.vy < -14) { G.killPed(this, new V3(0, 1, 0), false); return; } this.vy = 0; } }
    else { this.pos.y = g; this.vy = 0; }
    if (G.inWater(Math.floor(this.pos.x / VS), Math.floor(this.pos.y / VS), Math.floor(this.pos.z / VS))) { this.pos.y = G.WL * VS - 1.4; }
    if (G.solidM(this.pos.x, this.pos.y + 1.2, this.pos.z) && G.solidM(this.pos.x, this.pos.y + 1.7, this.pos.z)) { G.killPed(this, new V3(0, -1, 0), false); return; }
    // Animation
    this.g.position.copy(this.pos); this.g.rotation.y = this.yaw;
    const sw = spd > 0 ? Math.sin(this.t * spd * 3.2) * Math.min(1, spd / 2.5) * 0.8 : 0;
    this.legL.rotation.x = sw; this.legR.rotation.x = -sw; this.armL.rotation.x = -sw * 0.8;
    this.armR.rotation.x = this.hostile ? -1.5 : sw * 0.8;
    if (this.panic > 0) { this.armL.rotation.z = -2.6; this.armR.rotation.z = 2.6; } else { this.armL.rotation.z = 0; this.armR.rotation.z = 0; }
  }
  shoot(tgt) {
    const o = new V3(this.pos.x, this.pos.y + 1.4, this.pos.z);
    const aim = tgt.clone(); aim.y += G.player.vehicle ? 0.8 : 1.2;
    const d = aim.sub(o); const L = d.length(); d.normalize();
    d.x += (Math.random() - .5) * 0.06; d.y += (Math.random() - .5) * 0.04; d.z += (Math.random() - .5) * 0.06; d.normalize();
    G.fireBullet(o, d, 120, { dmg: 8, from: this, hole: 0.3 });
    G.sound && G.sound('shot', o, 0.6);
  }
  remove() { pedGroup.remove(this.g); const i = peds.indexOf(this); if (i >= 0) peds.splice(i, 1); }
}
G.Ped = Ped;
function spawnPed(x, z, cop) { if (x < 1 || z < 1 || x > M(G.WX) - 1 || z > M(G.WZ) - 1) return null; return new Ped(x, z, cop); }
G.spawnPed = spawnPed;
function spawnCivilian() {
  const pp = G.player.pos;
  for (let k = 0; k < 10; k++) {
    const a = Math.random() * 6.283, r = 25 + Math.random() * 55;
    const x = pp.x + Math.cos(a) * r, z = pp.z + Math.sin(a) * r;
    const vx = Math.floor(x / VS), vz = Math.floor(z / VS);
    if (vx < 0 || vz < 0 || vx >= G.WX || vz >= G.WZ) continue;
    if (G.TER[vx + vz * G.WX] !== G.T.WALK) continue;
    if (G.get(vx, GY + 2, vz) || G.get(vx, GY + 5, vz)) continue;
    return spawnPed(x, z, false);
  }
}
// Tod: Leiche (physikalisch) oder Zerfetzen
G.killPed = function (p, dir, byPlayer, gib) {
  if (!p.alive) return;
  p.alive = false; p.remove();
  dir = dir || new V3(0, 0.3, 0);
  G.sound && G.sound('hit', p.pos, 0.8);
  const P = G.personParts(p.look), pv = G.PV;
  const bx = p.pos.x, by = p.pos.y, bz = p.pos.z;
  // Blut
  for (let i = 0; i < (gib ? 120 : 50); i++) G.debris(bx + (Math.random() - .5) * 0.4, by + 0.8 + Math.random() * 0.8, bz + (Math.random() - .5) * 0.4, dir.x * 4 + (Math.random() - .5) * 6, Math.random() * 5 + 1, dir.z * 4 + (Math.random() - .5) * 6, [0x9a0000, 0xc01010, 0x700000][i % 3], 0.05 + Math.random() * 0.06, 1);
  const yaw = p.yaw, q = new THREE.Quaternion().setFromAxisAngle(UP, yaw);
  if (gib) {
    const parts = [[P.head, 0, 23, 0], [P.torso, 0, 13, 0], [P.arm, -5, 13.5, 0], [P.arm, 5, 13.5, 0], [P.leg, -1.5, 0, 0], [P.leg, 1.5, 0, 0]];
    for (const [gr, ox, oy, oz] of parts) {
      const g2 = new Uint8Array(gr.g); for (let i = 0; i < g2.length; i++) if (g2[i] && Math.random() < 0.12) g2[i] = B.BLOOD;
      const b = new G.Body(g2, gr.sx, gr.sy, gr.sz, pv, { kind: 'gib', density: 1000, breakable: false });
      b.q.copy(q); b.pos.set(ox * pv, oy * pv, oz * pv).add(b.com.clone().multiplyScalar(pv).sub(new V3(gr.sx / 2 * pv, 0, gr.sz / 2 * pv))).applyQuaternion(q).add(p.pos);
      b.v.copy(dir).multiplyScalar(6 + Math.random() * 6).add(new V3((Math.random() - .5) * 6, 4 + Math.random() * 5, (Math.random() - .5) * 6));
      b.w.set(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(12); b.sync(); b.bleed = 4;
    }
    const org = [[B.ORGAN, 0.16], [B.ORGAN, 0.13], [B.RED, 0.12], [0x6b1020, 0.15], [B.BONE, 0.1], [B.BONE, 0.08], [0xd77a8a, 0.14], [0xa01020, 0.1]];
    for (const [c, s] of org) G.debris(bx, by + 1.1, bz, dir.x * 5 + (Math.random() - .5) * 7, Math.random() * 7 + 2, dir.z * 5 + (Math.random() - .5) * 7, typeof c === 'number' && c > 255 ? c : G.PAL[c], s, 0);
  } else {
    // ganze Leiche fällt um
    const W = 8, H = 29, D = 4, g = new Uint8Array(W * H * D);
    const put = (gr, ox, oy, oz) => { for (let y = 0; y < gr.sy; y++) for (let z = 0; z < gr.sz; z++) for (let x = 0; x < gr.sx; x++) { const v = gr.g[x + z * gr.sx + y * gr.sx * gr.sz]; if (!v) continue; const X = x + ox, Y = y + oy, Z = z + oz; if (X >= 0 && Y >= 0 && Z >= 0 && X < W && Y < H && Z < D) g[X + Z * W + Y * W * D] = v; } };
    put(P.leg, 1, 0, 0); put(P.leg, 4, 0, 0); put(P.torso, 0, 13, 0); put(P.head, 1, 23, -1);
    const b = new G.Body(g, W, H, D, pv, { kind: 'corpse', density: 1000, breakable: false });
    b.q.copy(q); b.pos.set(-W / 2 * pv, 0, -D / 2 * pv).add(b.com.clone().multiplyScalar(pv)).applyQuaternion(q).add(p.pos);
    b.v.copy(dir).multiplyScalar(3); b.v.y += 1; b.w.set(Math.cos(yaw) * 2.5 * (Math.random() < .5 ? 1 : -1), 0, Math.sin(yaw) * 2.5); b.sync(); b.bleed = 8;
  }
  if (byPlayer) { G.addWanted && G.addWanted(p.cop ? 1.5 : 0.8); G.money = (G.money || 0) + (p.cop ? 50 : 10); }
  // Umstehende fliehen
  for (const o of peds) if (!o.cop && o.pos.distanceTo(p.pos) < 35) { o.panic = 10; o.from = p.pos.clone(); }
};
G.hitPed = function (p, dmg, dir, byPlayer, gib) {
  p.hp -= dmg;
  for (let i = 0; i < 10; i++) G.debris(p.pos.x, p.pos.y + 1.2, p.pos.z, dir.x * 3 + (Math.random() - .5) * 3, Math.random() * 3, dir.z * 3 + (Math.random() - .5) * 3, 0xa00000, 0.06, 1);
  if (p.hp <= 0) G.killPed(p, dir, byPlayer, gib);
  else { p.panic = 10; p.from = G.player.pos.clone(); if (p.cop && byPlayer) { p.hostile = true; G.addWanted && G.addWanted(0.5); } }
};
G.panicAt = function (pos, r) { for (const o of peds) if (o.pos.distanceTo(pos) < r) { if (o.cop) { if (G.wanted >= 1) o.hostile = true; } else { o.panic = 10; o.from = pos.clone(); } } };
// Leichen bluten
function updateCorpses(dt) {
  for (const b of G.bodies) if (b.bleed > 0) { b.bleed -= dt; if (Math.random() < dt * 12) G.debris(b.pos.x, b.pos.y + 0.1, b.pos.z, (Math.random() - .5) * 0.6, -0.5, (Math.random() - .5) * 0.6, 0x8a0000, 0.06, 1); }
}

// ---------- Polizei ----------
G.wanted = 0; let wantedCalm = 0, copT = 0;
G.addWanted = (a) => { G.wanted = Math.min(5, G.wanted + a); wantedCalm = 0; };
const chasers = [];
class Chaser { // Polizeiauto mit echter Fahrphysik
  constructor(v) { this.v = v; v.driver = 'ai'; v.siren = true; v.ai = this; chasers.push(this); this.t = 0; this.out = false; }
  update(dt) {
    const v = this.v, b = v.body;
    if (v.dead || b.dead) { this.remove(); return; }
    this.t += dt;
    const tgt = G.player.vehicle ? G.player.vehicle.body.pos : G.player.pos;
    v.axes();
    const to = tgt.clone().sub(b.pos); to.y = 0; const d = to.length(); to.normalize();
    const f = v.fwd.clone(); f.y = 0; f.normalize();
    const cross = f.x * to.z - f.z * to.x, dot = f.dot(to);
    v.inp.steer = THREE.MathUtils.clamp(-cross * 2.5, -1, 1) * (dot < 0 ? -1 : 1);
    v.inp.thr = d > 12 ? (dot > -0.3 ? 1 : -0.6) : 0; v.inp.brake = d < 12 ? 1 : 0;
    if (dot < -0.3 && d > 12) v.inp.steer = -Math.sign(cross || 1);
    if (b.v.length() < 1 && v.inp.thr > 0) { this.stuckT = (this.stuckT || 0) + dt; if (this.stuckT > 2) { v.inp.thr = -1; v.inp.steer *= -1; if (this.stuckT > 3.5) this.stuckT = 0; } } else this.stuckT = 0;
    b.wake();
    if (d < 16 && !this.out && b.v.length() < 3) { this.out = true; v.axes(); for (const s of [-1, 1]) { const p = b.pos.clone().addScaledVector(v.right, s * 2.2); const c = spawnPed(p.x, p.z, true); if (c) c.hostile = true; } }
    if (G.wanted < 0.5) { v.siren = false; v.inp.thr = 0; v.inp.brake = 1; v.driver = null; this.remove(); }
  }
  remove() { const i = chasers.indexOf(this); if (i >= 0) chasers.splice(i, 1); }
}
function spawnChaser(type) {
  const pp = G.player.pos;
  for (let k = 0; k < 10; k++) {
    const i = Math.round((pp.x / VS - 24) / 256) + Math.floor(Math.random() * 5) - 2, j = Math.round((pp.z / VS - 24) / 256) + Math.floor(Math.random() * 5) - 2;
    if (!nodeOK(i, j)) continue;
    const x = M(i * 256 + 24), z = M(j * 256 + 24), d = Math.hypot(x - pp.x, z - pp.z);
    if (d < 50 || d > 140) continue;
    const gy = G.groundY(i * 256 + 24, j * 256 + 24, GY + 4);
    const v = new G.Vehicle(type || 'police', x, gy * VS, z, Math.atan2(pp.x - x, pp.z - z));
    return new Chaser(v);
  }
}
function updatePolice(dt) {
  wantedCalm += dt;
  if (G.wanted > 0 && wantedCalm > 35) G.wanted = Math.max(0, G.wanted - dt * 0.08);
  copT -= dt;
  if (copT <= 0) {
    copT = 4;
    const w = Math.floor(G.wanted);
    if (w >= 1) {
      const cops = peds.filter(p => p.cop && p.hostile).length;
      if (cops < w * 2) { const a = Math.random() * 6.28, p = G.player.pos; const c = spawnPed(p.x + Math.cos(a) * 45, p.z + Math.sin(a) * 45, true); if (c) { c.hostile = true; const gy = G.groundY(Math.floor(c.pos.x / VS), Math.floor(c.pos.z / VS), G.H - 1); c.pos.y = gy * VS; if (gy > GY + 8) c.remove(); } }
      if (chasers.length < Math.min(4, w)) spawnChaser(w >= 5 && !chasers.some(c => c.v.type === 'tank') ? 'tank' : 'police');
      if (w >= 3 && !heliCop) spawnCopHeli();
    }
  }
  for (const c of chasers.slice()) c.update(dt);
  if (G.wanted < 0.5) for (const p of peds.slice()) if (p.cop && p.pos.distanceTo(G.player.pos) > 70) p.remove();
}

// ---------- Flugverkehr ----------
const flyers = []; G.flyers = flyers;
let heliCop = null;
class Flyer { // KI-Flugzeuge und Hubschrauber, kinematisch gesteuert bis zum Absturz
  constructor(v, kind) {
    this.v = v; this.kind = kind; v.ai = this; v.driver = 'ai'; v.flying = true;
    v.body.kin = true; v.body.recompute();
    this.vel = new V3(); this.state = 'park'; this.timer = 5 + Math.random() * 30; this.wp = []; this.speed = 0;
    this.home = v.body.pos.clone(); this.homeYaw = this.yaw = Math.atan2(v.fwd ? v.fwd.x : 0, v.fwd ? v.fwd.z : 1);
    v.axes(); this.yaw = Math.atan2(v.fwd.x, v.fwd.z); this.pitch = 0; this.roll = 0;
    if (kind === 'heli' || kind === 'prop') { this.state = 'fly'; this.timer = 0; }
    v.rotorSpeed = kind === 'heli' ? 1 : 0; v.throttle = 0.8;
    flyers.push(this);
  }
  safeAlt(x, z) { let h = GY; const cx = Math.floor(x / 4), cz = Math.floor(z / 4); for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) { const i = Math.min(191, Math.max(0, cx + dx)) + Math.min(191, Math.max(0, cz + dz)) * 192; if (G.HMAP[i] > h) h = G.HMAP[i]; } return h * VS; }
  newRoute() {
    this.wp = [];
    const n = 4 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const x = -150 + Math.random() * 1068, z = -150 + Math.random() * 1068;
      const alt = this.kind === 'airliner' ? 150 + Math.random() * 80 : this.kind === 'prop' ? 125 + Math.random() * 40 : 0;
      this.wp.push(new V3(x, alt, z));
    }
  }
  update(dt) {
    const v = this.v, b = v.body;
    if (v.dead || !b.kin) { this.remove(); return; }
    if (G.player.vehicle === v) { this.remove(); return; }
    const pp = G.player.pos;
    let target = null, tSpeed = 0;
    if (this.kind === 'airliner') {
      // Zustände: park -> taxi -> start -> fly -> approach -> land -> taxiBack
      if (this.state === 'park') { this.timer -= dt; tSpeed = 0; if (this.timer <= 0) { this.state = 'taxi'; this.path = [new V3(b.pos.x, 0, 140), new V3(552, 0, 140), new V3(552, 0, 107.5), new V3(560, 0, 107.5)]; } }
      if (this.state === 'taxi' || this.state === 'taxiBack') {
        target = this.path[0]; tSpeed = 8;
        if (target && Math.hypot(target.x - b.pos.x, target.z - b.pos.z) < 4) { this.path.shift(); target = this.path[0]; }
        if (!target) { if (this.state === 'taxi') { this.state = 'roll'; } else { this.state = 'park'; this.timer = 40 + Math.random() * 40; } }
      }
      if (this.state === 'roll') { target = new V3(1000, 0, 107.5); tSpeed = 80; if (this.speed > 62) { this.state = 'climb'; } }
      if (this.state === 'climb') { // geradeaus nach Osten steigen (über freiem Land)
        target = new V3(1400, 170, 107.5); tSpeed = 70;
        if (b.pos.x > 1050 || b.pos.y > 140) { this.state = 'fly'; this.newRoute(); this.wpT = 0; }
      }
      if (this.state === 'fly') {
        target = this.wp[0]; tSpeed = 70;
        this.wpT = (this.wpT || 0) + dt;
        if (target && (b.pos.distanceTo(target) < 160 || this.wpT > 45)) { this.wp.shift(); target = this.wp[0]; this.wpT = 0; }
        if (!target) { this.state = 'approach'; this.wpT = 0; }
      }
      if (this.state === 'approach') { // zum Anflugpunkt weit im Osten, in sicherer Höhe
        target = new V3(1550, 160, 107.5); tSpeed = 70; this.wpT = (this.wpT || 0) + dt;
        if (Math.hypot(b.pos.x - 1550, b.pos.z - 107.5) < 220 || this.wpT > 90) { this.state = 'final'; }
      }
      if (this.state === 'final') { // Endanflug: auf Pistenachse ausrichten, Gleitpfad 3-4 Grad
        tSpeed = 60;
        target = new V3(b.pos.x - 400, 0, 107.5);
        const gs = 8.2 + Math.max(0, b.pos.x - 752) * 0.07;
        this.glide = Math.min(b.pos.y, gs);
        if (b.pos.x < 755 && Math.abs(b.pos.z - 107.5) < 8) { this.state = 'land'; }
        else if (b.pos.x < 700) { this.state = 'climb'; } // Durchstarten
      }
      if (this.state === 'land') { target = new V3(0, 0, 107.5); tSpeed = 0; if (this.speed < 10) { this.state = 'taxiBack'; this.path = [new V3(b.pos.x - 15, 0, 125), new V3(b.pos.x - 15, 0, 140), new V3(this.home.x, 0, 140), new V3(this.home.x, 0, this.home.z)]; } }
    } else if (this.kind === 'prop') {
      if (!this.wp.length) this.newRoute();
      target = this.wp[0]; tSpeed = 42;
      this.wpT = (this.wpT || 0) + dt; if (target && (b.pos.distanceTo(target) < 60 || this.wpT > 40)) { this.wp.shift(); this.wpT = 0; }
    } else { // Hubschrauber
      if (this === heliCop && G.wanted >= 3) { const t = G.player.vehicle ? G.player.vehicle.body.pos : pp; target = new V3(t.x + Math.sin(this.t * 0.3 || 0) * 20, 0, t.z + 25); tSpeed = 25; this.shootT = (this.shootT || 2) - dt; if (this.shootT <= 0 && b.pos.distanceTo(t) < 80) { this.shootT = 0.15; const d = t.clone().add(new V3(0, 1, 0)).sub(b.pos).normalize(); d.x += (Math.random() - .5) * 0.08; d.z += (Math.random() - .5) * 0.08; G.fireBullet(b.pos.clone().addScaledVector(d, 4), d.normalize(), 150, { dmg: 6, hole: 0.4 }); G.sound && G.sound('rifle', b.pos, 0.5); } }
      else { if (!this.wp.length) this.newRoute(); target = this.wp[0]; tSpeed = 22; if (target && Math.hypot(target.x - b.pos.x, target.z - b.pos.z) < 30) this.wp.shift(); }
      if (this === heliCop && G.wanted < 1) { heliCop = null; }
      if (target) target.y = this.safeAlt(target.x, target.z) + (this === heliCop ? 22 : 35);
    }
    this.t = (this.t || 0) + dt;
    // Bewegung
    this.speed += Math.max(-12 * dt, Math.min((this.kind === 'airliner' ? (this.state === 'roll' ? 11 : 4) : 6) * dt, tSpeed - this.speed));
    const onGround = this.kind === 'airliner' && ['park', 'taxi', 'taxiBack', 'roll', 'land'].includes(this.state);
    if (target) {
      const to = target.clone().sub(b.pos);
      const wantYaw = Math.atan2(to.x, to.z);
      let dy = wantYaw - this.yaw; while (dy > Math.PI) dy -= 6.283; while (dy < -Math.PI) dy += 6.283;
      const turn = this.kind === 'airliner' ? (onGround ? 0.6 : 0.22) : this.kind === 'prop' ? 0.5 : 0.8;
      const yr = THREE.MathUtils.clamp(dy * 1.5, -turn, turn);
      this.yaw += yr * dt;
      this.roll += ((onGround ? 0 : -yr * (this.kind === 'heli' ? 0.4 : 1.6)) - this.roll) * Math.min(1, dt * 2);
      if (!onGround && this.state !== 'final' && this.state !== 'climb') { // nie unter die Dächer auf dem Weg sinken
        let sa = this.safeAlt(target.x, target.z); for (const k of [0, 1, 2, 3.5]) sa = Math.max(sa, this.safeAlt(b.pos.x + this.vel.x * k, b.pos.z + this.vel.z * k));
        const minY = sa + (this.kind === 'heli' ? 30 : 35);
        if (target.y < minY) { target = target.clone(); target.y = minY; to.y = minY - b.pos.y; }
        if (b.pos.y < minY - 6) this.speed *= 1 - Math.min(1, dt * 1.5); // erst steigen, dann weiterfliegen
      }
      if (!onGround) {
        const hd = Math.hypot(to.x, to.z);
        const vy = THREE.MathUtils.clamp((target.y - b.pos.y) * 0.5, -this.speed * 0.25, this.speed * (this.kind === 'heli' ? 0.5 : 0.18));
        this.vel.y += (vy - this.vel.y) * Math.min(1, dt * 1.5);
        if (this.kind === 'heli' && hd < 30) this.speed *= 1 - dt;
      } else this.vel.y = 0;
    }
    this.vel.x = Math.sin(this.yaw) * this.speed; this.vel.z = Math.cos(this.yaw) * this.speed;
    if (this.kind === 'airliner' && this.state === 'climb') this.vel.y = Math.max(this.vel.y, b.pos.y < 150 ? 6 : 0);
    const pitchT = this.kind === 'heli' ? this.speed * 0.012 : Math.atan2(this.vel.y, Math.max(10, this.speed));
    this.pitch += (pitchT - this.pitch) * Math.min(1, dt * 2);
    b.pos.addScaledVector(this.vel, dt);
    if (this.state === 'final') { b.pos.z += (107.5 - b.pos.z) * Math.min(1, dt * 0.35); b.pos.y += (this.glide - b.pos.y) * Math.min(1, dt * 0.8); this.vel.y = 0; let dy = -Math.PI / 2 - this.yaw; while (dy > Math.PI) dy -= 6.283; while (dy < -Math.PI) dy += 6.283; this.yaw += THREE.MathUtils.clamp(dy, -0.35 * dt, 0.35 * dt); }
    if (onGround) { const gy = G.groundY(Math.floor(b.pos.x / VS), Math.floor(b.pos.z / VS), GY + 4) * VS; const lift = (b.com.y) * v.m.vs + v.S * 0.4; b.pos.y = gy + lift; this.vel.y = 0; }
    b.q.setFromEuler(new THREE.Euler(this.kind === 'heli' ? this.pitch : -this.pitch, this.yaw, this.roll, 'YXZ'));
    b.v.copy(this.vel); b.sync();
    // Kollision mit Gebäuden
    if (!onGround) {
      v.axes();
      const L = v.m.g.sz * v.m.vs * 0.5, Wd = v.m.g.sx * v.m.vs * 0.45;
      for (const p of [v.fwd.clone().multiplyScalar(L), v.right.clone().multiplyScalar(Wd), v.right.clone().multiplyScalar(-Wd), v.fwd.clone().multiplyScalar(-L * 0.8)]) {
        const w = p.add(b.pos);
        if (G.solidM(w.x, w.y, w.z)) { this.crash(); return; }
      }
    }
    // Wolken-Effekte / Kondens
    if (this.smoking) { G.fx(0, b.pos.x, b.pos.y, b.pos.z, 0, 1, 0, 3, 6, 0.1, 0.1, 0.1, 0.8); G.fx(2, b.pos.x, b.pos.y, b.pos.z, 0, 0, 0, 2, 0.4, 1, .8, .3, 1); }
  }
  crash() {
    const v = this.v, b = v.body;
    this.remove();
    v.makeDynamic(); b.v.copy(this.vel); b.w.set((Math.random() - .5), (Math.random() - .5), (Math.random() - .5)).multiplyScalar(1.5);
    v.hp = 1; v.flying = false;
    if (G.solidM(b.pos.x, b.pos.y, b.pos.z) || this.vel.length() > 20) v.destroy();
  }
  shotDown() { this.smoking = true; this.state = 'fall'; this.crash(); this.v.burnT = 60; }
  remove() { const i = flyers.indexOf(this); if (i >= 0) flyers.splice(i, 1); if (this === heliCop) heliCop = null; this.v.flying = false; if (this.v.ai === this) this.v.ai = null; if (this.v.driver === 'ai') this.v.driver = null; }
}
G.Flyer = Flyer;
function spawnCopHeli() {
  const p = G.player.pos;
  const v = new G.Vehicle('heli', p.x + 150, 150, p.z + 150, 0);
  v.body.pos.y = 150; heliCop = new Flyer(v, 'heli'); heliCop.speed = 20;
  const g = v.body.grid; for (let i = 0; i < g.length; i++) if (g[i] === B.C2 || g[i] === B.RED) g[i] = B.BLUE; v.body.rebuildMesh();
}
function initAir() {
  for (const pv of G.parkedVeh) if (pv.type === 'airliner' || pv.type === 'prop') {
    pv.spawned = true;
    const v = new G.Vehicle(pv.type, M(pv.x), GY * VS, M(pv.z), pv.ang); pv.v = v;
    if (pv.type === 'airliner') { const f = new Flyer(v, 'airliner'); f.timer = 10 + Math.random() * 60; f.home = v.body.pos.clone(); }
  }
  // zusätzliche Flugzeuge in der Luft
  for (let i = 0; i < 2; i++) { const v = new G.Vehicle('airliner', 200 + i * 300, 170, -100 - i * 200, 0.5); v.body.pos.y = 170 + i * 30; const f = new Flyer(v, 'airliner'); f.state = 'fly'; f.speed = 70; f.newRoute(); f.home = new V3(650 - i * 40, 4, 175); }
  for (let i = 0; i < 2; i++) { const v = new G.Vehicle('prop', 100 + i * 400, 130, 300 + i * 200, i); v.body.pos.y = 130; const f = new Flyer(v, 'prop'); f.speed = 42; }
  for (let i = 0; i < 2; i++) { const v = new G.Vehicle('heli', 300 + i * 250, 150, 400 - i * 150, i); v.body.pos.y = 150; const f = new Flyer(v, 'heli'); f.speed = 20; }
}
G.initLife = function () { initAir(); };

// ---------- Haupt-Update ----------
let trafT = 0, pedT = 0;
G.updateLife = function (dt) {
  updateLights(dt);
  for (const d of traffic.slice()) d.update(dt);
  for (const f of flyers.slice()) f.update(dt);
  for (const p of peds.slice()) p.update(dt);
  updateCorpses(dt);
  updatePolice(dt);
  trafT -= dt; pedT -= dt;
  const pp = G.player.pos;
  if (trafT <= 0) {
    trafT = 0.25;
    if (traffic.length < G.trafficTarget) spawnTraffic();
    for (const d of traffic.slice()) if (d.v.body.pos.distanceTo(pp) > 190) d.remove();
    updateParked();
    // dynamische Fahrzeuge weit weg aufräumen
    for (const v of G.vehicles.slice()) if (!v.ai && !v.parked && G.player.vehicle !== v && !v.flying && v.body.pos.distanceTo(pp) > 260) v.body.remove();
  }
  if (pedT <= 0) {
    pedT = 0.3;
    const civ = peds.filter(p => !p.cop).length;
    if (civ < G.pedTarget) spawnCivilian();
    for (const p of peds.slice()) if (p.pos.distanceTo(pp) > 110 && !p.hostile) p.remove();
  }
  // von Trümmern/Fahrzeugen getroffen
  for (const b of G.bodies) {
    if (b.sleep || b.kind === 'corpse' || b.kind === 'gib') continue;
    const sp = b.kin ? b.v.length() : b.v.length();
    if (sp < 4) continue;
    for (const p of peds) {
      if (!p.alive) continue;
      const d = p.pos.clone(); d.y += 0.9; const dist = d.distanceTo(b.pos);
      if (dist > b.radius + 0.5) continue;
      let hit = false;
      for (const oy of [-0.6, 0, 0.7]) { const g = b.worldToGrid(new V3(d.x, d.y + oy, d.z), new V3()); if (b.at(Math.floor(g.x), Math.floor(g.y), Math.floor(g.z))) { hit = true; break; } }
      if (!hit) continue;
      const byP = G.player.vehicle && G.player.vehicle.body === b;
      if (b.kin && b.vehicle && b.vehicle.ai) continue;
      G.killPed(p, b.v.clone().normalize(), byP, sp > 14);
    }
  }
};
G.trafficTarget = 26; G.pedTarget = 45;
})();
