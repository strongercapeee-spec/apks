// Würfel-Stadt – Fahrzeuge: Federung, Reifen, Kettenantrieb, Flug- und Hubschrauberphysik
'use strict';
(function () {
const { VS, B, FLG } = G;
const V3 = THREE.Vector3, Q = THREE.Quaternion;
const UP = new V3(0, 1, 0);
const vehicles = []; G.vehicles = vehicles;
const _a = new V3(), _b = new V3(), _c = new V3(), _d = new V3(), _e = new V3(), _f = new V3(), _r = new V3(), _q = new Q();
const sharedGeo = {};
function rayDown(A, dir, maxLen) {
  for (let t = 0; t <= maxLen; t += 0.04) {
    const x = A.x + dir.x * t, y = A.y + dir.y * t, z = A.z + dir.z * t;
    if (G.solidM(x, y, z)) {
      // genauer: Oberkante des Voxels
      const top = (Math.floor(y / VS) + 1) * VS;
      if (dir.y < -0.7) return Math.max(0, Math.min(t, (A.y - top) / -dir.y));
      return t;
    }
  }
  return -1;
}
const flashGeo = new THREE.BoxGeometry(0.35, 0.15, 0.25);
const flashR = new THREE.MeshBasicMaterial({ color: 0xff2020 }), flashB = new THREE.MeshBasicMaterial({ color: 0x2050ff });
const bladeMat = new THREE.MeshLambertMaterial({ color: 0x222226 });

// Große Modelle zwischenspeichern: Gitter kopieren, Geometrie teilen (bis zur ersten Beschädigung)
const MCACHE = {}, CACHED = { airliner: 1, prop: 1, heli: 1, tank: 1, excavator: 1, firetruck: 1, police: 1 };
function modelFor(type) {
  if (!CACHED[type]) return [G.vehicleModel(type), null];
  let c = MCACHE[type];
  if (!c) { const m = G.vehicleModel(type); const geo = G.meshGrid(m.g.g, m.g.sx, m.g.sy, m.g.sz); geo.shared = true; c = MCACHE[type] = { m, geo }; }
  const m = Object.assign({}, c.m); const g = new G.Grid(c.m.g.sx, c.m.g.sy, c.m.g.sz); g.g.set(c.m.g.g); m.g = g;
  return [m, c.geo];
}
class Vehicle {
  constructor(type, x, y, z, ang) {
    const [m, geo] = modelFor(type); this.m = m; this.type = type;
    const opts = { kind: 'vehicle', mass: m.mass, inertiaScale: m.plane ? 1.6 : (m.bike ? 0.6 : 1.0), breakable: true, sharedGeo: geo };
    const b = this.body = new G.Body(m.g.g, m.g.sx, m.g.sy, m.g.sz, m.vs, Object.assign(opts, {}));
    if (m.airliner) { /* Geometrie teilen, bis beschädigt */ }
    b.vehicle = this; b.friction = 0.55; b.angDamp = m.plane ? 0.8 : 0.5; b.floaty = 0.3;
    b.q.setFromAxisAngle(UP, ang || 0);
    const off = new V3(b.com.x - m.g.sx / 2, b.com.y, b.com.z - m.g.sz / 2).multiplyScalar(m.vs).applyQuaternion(b.q);
    b.pos.set(x, y + 0.05, z).add(off); b.sync();
    this.count0 = b.count;
    this.S = m.plane ? 0.3 : 0.18;
    this.wheels = m.wheels.map(w => ({ ...w, gx: m.g.sx / 2 + w.x, gy: w.y - (m.tracked ? 2 : m.airliner ? 6 : 0), gz: w.z, rM: w.r * m.vs, spin: 0, ext: 0, contact: false }));
    for (const w of this.wheels) if (!w.hidden) { w.mesh = G.wheelMesh(w.r, m.wheelW || (m.plane ? 2 : 3)); b.mesh.add(w.mesh); }
    this.hp = 100; this.dead = false; this.driver = null; this.ai = null;
    this.inp = { thr: 0, steer: 0, brake: 0, hand: 0, pitch: 0, roll: 0, yaw: 0, up: 0 };
    this.throttle = m.plane ? 0 : 0; this.collective = 0.5; this.steerA = 0; this.yawT = 0; this.siren = false; this.t = 0; this.fireT = 0;
    this.rotor = 0;
    if (m.heli) {
      this.rotorG = new THREE.Group(); const bl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 11), bladeMat), bl2 = bl.clone(); bl2.rotation.y = Math.PI / 2; this.rotorG.add(bl, bl2);
      this.tailG = new THREE.Group(); const tb = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 1.6), bladeMat), tb2 = tb.clone(); tb2.rotation.x = Math.PI / 2; this.tailG.add(tb, tb2);
      b.mesh.add(this.rotorG, this.tailG);
    }
    if (m.plane && !m.airliner) { this.propG = new THREE.Group(); const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.0, 0.08), bladeMat); const p2 = p1.clone(); p2.rotation.z = Math.PI / 2; this.propG.add(p1, p2); b.mesh.add(this.propG); }
    if (m.turret) {
      const tg = G.meshGrid(m.turret.g, m.turret.sx, m.turret.sy, m.turret.sz).o; tg.translate(-m.turret.sx / 2, 0, -m.turret.sz / 2);
      this.turret = new THREE.Mesh(tg, G.voxMat(m.vs)); this.turret.scale.setScalar(m.vs); b.mesh.add(this.turret);
      const bg = G.meshGrid(m.barrel.g, m.barrel.sx, m.barrel.sy, m.barrel.sz).o; bg.translate(-1.5, -1.5, 0);
      this.barrel = new THREE.Mesh(bg, G.voxMat(m.vs)); this.barrel.position.set(m.turret.sx / 2 - 9.5, 3.5, 18); this.barrel.position.set(0, 3.5, 16); this.turret.add(this.barrel);
      this.turretYaw = 0; this.barrelP = 0;
    }
    if (m.digger) {
      const mk = (w, h, d, c) => { const mm = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: c })); mm.castShadow = true; return mm; };
      this.boom = mk(0.4, 0.4, 4.2, 0xf0c020); this.stick = mk(0.35, 0.35, 3, 0xf0c020); this.bucket = mk(1.1, 0.7, 0.8, 0x4e545c);
      G.scene.add(this.boom, this.stick, this.bucket); this.digT = 0;
    }
    if (m.police || m.siren) { this.fl1 = new THREE.Mesh(flashGeo, flashR); this.fl2 = new THREE.Mesh(flashGeo, flashB); b.mesh.add(this.fl1, this.fl2); this.fl1.visible = this.fl2.visible = false; }
    b.onHit = (imp, other) => this.onHit(imp, other);
    b.onDamage = () => this.onDamage();
    b.preStep = (h) => this.physics(h);
    b.makeDynamic = () => this.makeDynamic();
    b.onBlast = (f, r) => { this.hp -= f * r * 25; if (this.hp <= 0) this.destroy(); };
    b.onRemove = () => { const i = vehicles.indexOf(this); if (i >= 0) vehicles.splice(i, 1); for (const o of [this.boom, this.stick, this.bucket]) if (o) G.scene.remove(o); };
    vehicles.push(this);
  }
  get pos() { return this.body.pos; }
  local(gx, gy, gz, out) { const b = this.body; return out.set((gx - b.com.x) * b.vs, (gy - b.com.y) * b.vs, (gz - b.com.z) * b.vs); }
  axes() { const q = this.body.q; this.fwd = (this.fwd || new V3()).set(0, 0, 1).applyQuaternion(q); this.up = (this.up || new V3()).set(0, 1, 0).applyQuaternion(q); this.right = (this.right || new V3()).set(1, 0, 0).applyQuaternion(q); }
  speed() { this.axes(); return this.body.v.dot(this.fwd); }
  seatWorld(out) { const m = this.m, b = this.body; const sy = m.plane ? m.g.sy * 0.62 : m.heli ? m.g.sy * 0.55 : m.g.sy * 0.62; const sz = m.plane ? (m.airliner ? m.g.sz * 0.92 : m.g.sz * 0.72) : m.heli ? m.g.sz * 0.78 : m.bike ? m.g.sz * 0.4 : m.g.sz * 0.52; this.local(m.g.sx / 2 - (m.bike || m.plane ? 0 : m.g.sx * 0.15), sy, sz, out); return out.applyQuaternion(b.q).add(b.pos); }
  makeDynamic() {
    const b = this.body;
    if (!b.kin) return;
    b.kin = false; b.recompute(); b.wake();
    if (this.ai && this.ai.onDynamic) this.ai.onDynamic(this);
    this.ai = null;
  }
  physics(h) {
    if (this.dead && !this.m.plane) { this.inp.thr = 0; this.inp.brake = 0.3; }
    const b = this.body, m = this.m, inp = this.inp;
    this.axes();
    const fwd = this.fwd, up = this.up, right = this.right;
    // Lenkung glätten
    const maxSteer = m.bike ? 0.5 : 0.55, spd = Math.abs(b.v.dot(fwd));
    const steerLim = maxSteer / (1 + spd * 0.04);
    this.steerA += (inp.steer * steerLim - this.steerA) * Math.min(1, h * 6);
    const nw = this.wheels.length; let ng = 0, ndrive = 0;
    for (const w of this.wheels) if (w.drive) ndrive++;
    const k = b.mass * G.GRAV / (Math.max(1, nw) * this.S * 0.45), c = 2 * 0.4 * Math.sqrt(k * b.mass / Math.max(1, nw));
    for (const w of this.wheels) {
      this.local(w.gx, w.gy, w.gz, _a); _a.y += this.S; w.attach = w.attach || new V3(); w.attach.copy(_a);
      const A = _b.copy(_a).applyQuaternion(b.q).add(b.pos);
      const maxLen = this.S + w.rM;
      _c.copy(up).negate();
      const t = rayDown(A, _c, maxLen);
      if (t < 0) { w.contact = false; w.ext = maxLen - w.rM; continue; }
      w.contact = true; ng++;
      w.ext = Math.max(0, t - w.rM);
      const comp = maxLen - t;
      _r.copy(A).addScaledVector(_c, t).sub(b.pos);
      const vp = b.pointVel(_r, _d);
      const vUp = vp.dot(up);
      let F = k * comp - c * vUp; if (F < 0) F = 0;
      _e.copy(up).multiplyScalar(F * h); b.applyImpulse(_e, _r);
      // Reifen
      const sa = w.steer ? this.steerA : 0;
      const fw = _e.copy(fwd).multiplyScalar(Math.cos(sa)).addScaledVector(right, Math.sin(sa));
      const side = _f.copy(up).cross(fw).normalize();
      const vLong = vp.dot(fw), vLat = vp.dot(side);
      const share = b.mass / Math.max(1, nw);
      const rear = w.gz < m.g.sz * 0.5;
      const grip = (m.grip || 1) * (inp.hand && rear ? 0.35 : 1) * (G.rainAmount > 0.3 ? 0.8 : 1);
      const maxJ = 1.1 * grip * F * h;
      let jLat = -vLat * share * 0.9;
      let jLong = 0;
      if (w.drive && !m.plane) {
        const thr = this.dead ? 0 : inp.thr;
        if (thr > 0 && vLong < m.maxV) jLong += thr * m.engine / Math.max(1, ndrive) * h * (1 - Math.max(0, vLong) / m.maxV * 0.6);
        if (thr < 0 && vLong > -12) jLong += thr * m.engine * 0.6 / Math.max(1, ndrive) * h;
      }
      if (inp.brake > 0 || (m.plane && this.throttle < 0.05)) jLong += -Math.sign(vLong) * Math.min(Math.abs(vLong) * share, b.mass * 14 / nw * h * Math.max(inp.brake, m.plane ? 0.4 : 0));
      jLong += -vLong * share * (m.plane ? 0.02 : 0.15) * h; // Rollwiderstand
      const tot = Math.hypot(jLat, jLong);
      if (tot > maxJ) { jLat *= maxJ / tot; jLong *= maxJ / tot; }
      _d.copy(side).multiplyScalar(jLat).addScaledVector(fw, jLong);
      // Reifenkräfte nahe der Schwerpunkthöhe angreifen lassen: weniger Wanken/Kippen (wie tiefer Schwerpunkt)
      _r.addScaledVector(up, -_r.dot(up) * (m.bike ? 0.5 : 0.8));
      b.applyImpulse(_d, _r);
      w.spin += vLong / w.rM * h;
    }
    this.grounded = ng > 0;
    if (m.tracked && ng) { const wu = b.w.dot(up), dir = inp.thr < -0.1 ? -1 : 1; const target = inp.steer * 0.9 * dir; b.w.addScaledVector(up, (target - wu) * Math.min(1, h * 6)); }
    if (ng && !m.bike && !m.tracked) { // Stabilisator: Wanken dämpfen, Überschlag bei normaler Fahrt vermeiden
      const wr = b.w.dot(fwd), tilt = right.y;
      b.w.addScaledVector(fwd, (-wr * 0.5 - tilt * 2.5) * Math.min(1, h * 10));
    }
    // Umgekippt und fast still: langsam wieder aufrichten
    if (!m.plane && !m.heli && !this.dead) {
      if (up.y < 0.45 && b.v.length() < 2.5) { this.flipT = (this.flipT || 0) + h; if (this.flipT > 1.5) { _a.copy(up).cross(UP); if (_a.lengthSq() < 1e-4) _a.copy(fwd); _a.normalize(); b.w.copy(_a).multiplyScalar(2.2); b.v.y = Math.max(b.v.y, 1.2); b.wake(); } }
      else this.flipT = 0;
    }
    if (m.bike) {
      const roll = Math.asin(THREE.MathUtils.clamp(right.y, -1, 1));
      const rollT = -inp.steer * 0.45 * Math.min(1, spd / 12);
      const wf = b.w.dot(fwd);
      b.w.addScaledVector(fwd, (-(roll - rollT) * 6 - wf) * Math.min(1, h * 8));
    }
    if (m.plane) this.flight(h);
    if (m.heli) this.heliFlight(h);
    // Wasser: Motor aus
    if (b.wet && !m.plane) inp.thr *= 0.2;
  }
  flight(h) {
    const b = this.body, m = this.m, inp = this.inp, fwd = this.fwd, up = this.up, right = this.right;
    if (this.driver === 'player' && !this.dead) this.throttle = THREE.MathUtils.clamp(this.throttle + inp.up * h * 0.5, 0, 1);
    const v = b.v, vf = v.dot(fwd), vu = v.dot(up), vr = v.dot(right);
    const vC = m.vCruise, liftK = b.mass * G.GRAV / (0.5 * vC * vC);
    const aoa = Math.atan2(-vu, Math.max(1, vf));
    let CL = 0.62 + aoa * 5; CL = THREE.MathUtils.clamp(CL, -0.4, 1.3); if (aoa > 0.35) CL *= 0.4;
    const lift = liftK * CL * Math.max(0, vf) * Math.max(0, vf) * 0.5;
    _a.copy(up).multiplyScalar(lift * h); b.v.addScaledVector(_a, 1 / b.mass);
    const thrust = this.dead ? 0 : m.thrust * this.throttle;
    b.v.addScaledVector(fwd, thrust * h / b.mass);
    const dragK = m.thrust / (m.vMax * m.vMax);
    const sp = v.length(); b.v.addScaledVector(v, -dragK * sp * h / b.mass);
    b.v.addScaledVector(right, -vr * Math.min(1, h * 2));
    b.v.addScaledVector(up, -vu * Math.min(1, h * 0.8) * Math.min(1, vf / vC));
    // Steuerung über Winkelgeschwindigkeit
    const eff = THREE.MathUtils.clamp(vf / (vC * 0.6), 0, 1.2);
    const rate = m.airliner ? 0.6 : 1.4;
    const wt = _b.set(inp.pitch * 1.0 * rate * eff, -inp.yaw * 0.4 * eff, -inp.roll * 1.6 * rate * eff);
    // Kurvenflug: Querneigung erzeugt Gieren
    const bank = Math.asin(THREE.MathUtils.clamp(-right.y, -1, 1));
    wt.y += Math.sin(bank) * 0.5 * eff;
    _c.copy(wt).applyQuaternion(b.q);
    if (!this.grounded || vf > vC * 0.5) b.w.lerp(_c, Math.min(1, h * 3));
    else { const wu = b.w.dot(UP); b.w.addScaledVector(UP, (inp.steer * 0.6 - wu) * Math.min(1, h * 4)); }
    // Nase folgt dem Flugweg
    if (sp > 5 && !this.grounded) { _d.copy(v).normalize(); _e.copy(fwd).cross(_d); b.w.addScaledVector(_e, Math.min(1, h * 2) * 2); }
  }
  heliFlight(h) {
    const b = this.body, inp = this.inp, up = this.up;
    const on = !this.dead && this.driver;
    const col = on ? THREE.MathUtils.clamp(0.5 + inp.up * 0.5, 0, 1) : 0.25;
    this.rotorSpeed = on || this.rotorSpeed > 0 ? Math.min(1, (this.rotorSpeed || 0) + h * (on ? 0.5 : -0.2)) : 0;
    const lift = b.mass * G.GRAV * (0.4 + col * 1.2) * this.rotorSpeed;
    b.v.addScaledVector(up, lift * h / b.mass);
    b.v.multiplyScalar(1 - h * 0.25);
    if (on && this.rotorSpeed > 0.9) b.v.y *= 1 - Math.min(1, h * 1.2); // Höhe halten
    if (!on) return;
    // Lage: Ziel-Neigung aus Steuerknüppel
    this.yawT += -inp.yaw * h * 1.1;
    const tq = _q.setFromEuler(new THREE.Euler(inp.pitch * 0.38, this.yawT, -inp.roll * 0.38, 'YXZ'));
    const dq = tq.clone().multiply(b.q.clone().invert());
    if (dq.w < 0) { dq.x = -dq.x; dq.y = -dq.y; dq.z = -dq.z; dq.w = -dq.w; }
    const ang = 2 * Math.acos(Math.min(1, dq.w)), s = Math.sqrt(1 - dq.w * dq.w);
    _a.set(0, 0, 0); if (s > 1e-4) _a.set(dq.x / s, dq.y / s, dq.z / s).multiplyScalar(ang * 3.5);
    b.w.lerp(_a, Math.min(1, h * 5));
  }
  onHit(imp, other) {
    if (this.body.kin) { if (this.flying) return; if (imp > 2.5) this.makeDynamic(); return; }
    const m = this.m;
    if ((m.plane || m.heli) && imp > (m.airliner ? 9 : 8) && !(this.grounded && imp < 12)) { this.hp = 0; this.destroy(); return; }
    if (imp > 7) { this.hp -= (imp - 7) * 3.5; if (G.sound) G.sound('crash', this.body.pos, Math.min(1, imp / 25)); }
    if (this.driver === 'player' && imp > 12) G.hurtPlayer && G.hurtPlayer((imp - 12) * 2.5, 'crash');
    if (this.hp <= 0) this.destroy();
  }
  onDamage() {
    const b = this.body;
    const frac = b.count / this.count0;
    this.hp = Math.min(this.hp, frac * 140 - 20);
    if (this.hp <= 0) this.destroy();
  }
  destroy() {
    if (this.dead) return;
    this.dead = true; this.hp = 0;
    const b = this.body;
    if (this.ai && this.ai.onDynamic) this.ai.onDynamic(this);
    if (b.kin) { b.kin = false; b.recompute(); }
    this.ai = null;
    const r = this.m.airliner ? 9 : this.m.mass > 6000 ? 5 : 3.5;
    G.explode(b.pos.x, b.pos.y, b.pos.z, r, { vehicle: this });
    if (b.dead) return;
    const g = b.grid; for (let i = 0; i < g.length; i++) if (g[i]) g[i] = (FLG[g[i]] & 1) ? 0 : (Math.random() < 0.7 ? B.BURNT : B.BLACK);
    b.recompute(); if (b.count) b.rebuildMesh(); else b.remove();
    b.v.y += 5; b.w.set(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(2); b.wake();
    this.burnT = 40;
    if (this.driver === 'player' && G.exitVehicle) { G.exitVehicle(true); G.hurtPlayer && G.hurtPlayer(70, 'boom'); }
    if (this.onDestroyed) this.onDestroyed();
  }
  update(dt) {
    const b = this.body, m = this.m;
    this.t += dt;
    if (b.kin) { // KI-Wagen: Räder drehen
      const sp = b.v.length(); for (const w of this.wheels) { w.spin += sp / w.rM * dt; w.ext = 0; }
    }
    for (const w of this.wheels) {
      if (!w.mesh) continue;
      if (!w.attach) { w.attach = new V3(); this.local(w.gx, w.gy, w.gz, w.attach); w.attach.y += this.S; w.ext = this.S * 0.5; }
      w.mesh.position.copy(w.attach); w.mesh.position.y -= w.ext;
      w.mesh.rotation.set(w.spin, w.steer ? this.steerA : 0, 0, 'YXZ');
    }
    if (this.rotorG) {
      const rs = this.rotorSpeed || 0; this.rotor += rs * dt * 28;
      this.local(m.g.sx / 2, m.rotorY + 0.5, m.rotorZ + 1, this.rotorG.position); this.rotorG.rotation.y = this.rotor;
      this.local(m.g.sx / 2 + 1.5, 13, 1.5, this.tailG.position); this.tailG.rotation.x = this.rotor * 1.7;
      if (rs > 0.3 && b.pos.y - G.GY * VS < 12) for (let i = 0; i < 2; i++) { const a = Math.random() * 6.28; G.fx(1, b.pos.x + Math.cos(a) * 5, G.groundY(Math.floor(b.pos.x / VS), Math.floor(b.pos.z / VS), Math.floor(b.pos.y / VS)) * VS + 0.3, b.pos.z + Math.sin(a) * 5, Math.cos(a) * 6, 0.3, Math.sin(a) * 6, 1, 1.2, 0.65, 0.6, 0.52, 0.3); }
    }
    if (this.propG) { this.prop = (this.prop || 0) + this.throttle * dt * 40 + (this.driver ? dt * 6 : 0); this.local(m.g.sx / 2, m.propY + 0.5, m.propZ + 0.3, this.propG.position); this.propG.rotation.z = this.prop; }
    if (this.turret) { this.local(m.g.sx / 2, 11, m.g.sz / 2 + 1, this.turret.position); this.turret.rotation.y = this.turretYaw; this.barrel.rotation.x = -this.barrelP; }
    if (this.fl1) {
      const on = this.siren && !this.dead; this.fl1.visible = this.fl2.visible = on;
      if (on) { const ph = Math.floor(this.t * 6) % 2; this.local(m.g.sx / 2 - 2, m.g.sy + 0.6, m.g.sz * 0.5, this.fl1.position); this.local(m.g.sx / 2 + 2, m.g.sy + 0.6, m.g.sz * 0.5, this.fl2.position); this.fl1.visible = ph === 0; this.fl2.visible = ph === 1; }
    }
    if (this.boom) this.updateArm(dt);
    if (this.burnT > 0) { this.burnT -= dt; if (Math.random() < dt * 20) { G.fx(2, b.pos.x + (Math.random() - .5) * 2, b.pos.y + 1, b.pos.z + (Math.random() - .5) * 2, 0, 2, 0, 1.2, 0.7, 1, .8, .3, 1); G.fx(0, b.pos.x, b.pos.y + 2, b.pos.z, (Math.random() - .5), 2.5, (Math.random() - .5), 1.5, 5, 0.08, 0.08, 0.08, 0.7); } }
    else if (this.hp < 40 && !this.dead && Math.random() < dt * 6) G.fx(0, b.pos.x, b.pos.y + 1, b.pos.z, 0, 2, 0, 0.8, 3, 0.25, 0.25, 0.25, 0.5);
  }
  updateArm(dt) {
    const b = this.body; this.axes();
    const base = this.local(this.m.g.sx / 2 - 5, 13, this.m.g.sz - 6, _a).applyQuaternion(b.q).add(b.pos);
    const p = this.digPitch || 0;
    const tip = _b.copy(base).addScaledVector(this.fwd, 5.5 - p * 1.5).addScaledVector(this.up, -1.2 + p * 4.5);
    const mid = _c.copy(base).lerp(tip, 0.5).addScaledVector(this.up, 2.2);
    this.boom.position.copy(base).lerp(mid, 0.5); this.boom.lookAt(mid);
    this.stick.position.copy(mid).lerp(tip, 0.5); this.stick.lookAt(tip);
    this.bucket.position.copy(tip); this.bucket.quaternion.copy(b.q);
    this.tip = tip.clone();
  }
  dig() {
    if (!this.tip) return;
    const t = this.tip;
    const n = G.destroySphere(t.x, t.y - 0.3, t.z, 1.1, { debris: 30, force: 2 });
    if (n) { G.dust(t.x, t.y, t.z, 3); G.sound && G.sound('crash', t, 0.5); }
    for (const p of G.peds || []) if (p.alive && p.pos.distanceTo(t) < 1.6) G.killPed(p, this.fwd.clone(), true);
  }
}
G.Vehicle = Vehicle;
G.spawnVehicle = (type, x, y, z, ang) => new Vehicle(type, x, y, z, ang);
G.updateVehicles = function (dt) { for (const v of vehicles.slice()) v.update(dt); };

// ---------- Requisiten (Kisten, Fässer, Bänke) ----------
const PROPS = {
  crate: () => { const g = new G.Grid(8, 8, 8); for (let y = 0; y < 8; y++) for (let z = 0; z < 8; z++) for (let x = 0; x < 8; x++) { const e = (x === 0 || x === 7) + (y === 0 || y === 7) + (z === 0 || z === 7); if (e) g.set(x, y, z, e >= 2 ? B.TRUNK : B.WOOD); } return { g, density: 400 }; },
  pallet: () => { const g = new G.Grid(9, 2, 9); g.fill(0, 1, 0, 9, 2, 9, B.WOOD); g.fill(0, 0, 0, 2, 1, 9, B.TRUNK); g.fill(7, 0, 0, 9, 1, 9, B.TRUNK); g.fill(0, 2, 0, 0, 2, 0, 0); return { g, density: 500 }; },
  barrel: () => { const g = new G.Grid(5, 7, 5); for (let y = 0; y < 7; y++) for (let z = 0; z < 5; z++) for (let x = 0; x < 5; x++) if ((x - 2) ** 2 + (z - 2) ** 2 <= 5) g.set(x, y, z, y === 1 || y === 5 ? B.METALD : B.FUEL); return { g, density: 900, explosive: true }; },
  bench: () => { const g = new G.Grid(14, 6, 4); g.fill(0, 2, 0, 14, 3, 4, B.WOOD); g.fill(0, 3, 0, 14, 6, 1, B.WOOD); for (const x of [1, 12]) g.fill(x, 0, 0, x + 1, 2, 4, B.METALD); return { g, density: 500 }; },
  dumpster: () => { const g = new G.Grid(16, 10, 10); for (let y = 0; y < 10; y++) for (let z = 0; z < 10; z++) for (let x = 0; x < 16; x++) { const e = x === 0 || x === 15 || z === 0 || z === 9 || y === 0 || y === 9; if (e) g.set(x, y, z, y === 9 ? B.BLACK : B.GREEN); } return { g, density: 300 }; },
  cone: () => { const g = new G.Grid(3, 5, 3); g.fill(0, 0, 0, 3, 1, 3, B.ORNG); g.fill(1, 1, 1, 2, 5, 2, B.ORNG); g.set(1, 3, 1, B.WHITE); return { g, density: 200 }; },
};
G.spawnProp = function (type, x, y, z, ang) {
  const p = PROPS[type](); const g = p.g;
  const b = new G.Body(g.g, g.sx, g.sy, g.sz, 0.125, { kind: 'prop', density: p.density });
  b.q.setFromAxisAngle(UP, ang || 0);
  b.pos.set(x, y + b.com.y * 0.125 + 0.02, z); b.sync(); b.sleep = true;
  if (p.explosive) { b.explosive = true; b.onHit = (imp) => { if (imp > 11) boomProp(b); }; b.onBlast = (f) => { if (f > 0.15) setTimeout(() => boomProp(b), 150 + Math.random() * 300); }; }
  return b;
};
function boomProp(b) { if (b.dead) return; const p = b.pos.clone(); b.remove(); G.explode(p.x, p.y, p.z, 3, {}); }
G.boomProp = boomProp;
G.onColumnGen = function (col) {
  const list = G.colProps.get(col); if (!list) return;
  G.colProps.delete(col);
  G.pendingProps = (G.pendingProps || []).concat(list);
};
G.updateProps = function () {
  if (!G.pendingProps || !G.pendingProps.length) return;
  const list = G.pendingProps; G.pendingProps = [];
  for (const p of list) G.spawnProp(p.type, (p.x + .5) * VS, p.y * VS + 0.25, (p.z + .5) * VS, p.ang);
};
})();
