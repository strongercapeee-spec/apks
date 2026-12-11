// Würfel-Stadt – Spieler, Werkzeuge, Steuerung, HUD, Ton, Hauptschleife
'use strict';
(function () {
const { VS, GY, B, FLG } = G;
const V3 = THREE.Vector3, Q = THREE.Quaternion;
const $ = (id) => document.getElementById(id);
const mq = (q) => { try { return matchMedia(q).matches; } catch (e) { return false; } };
const touch = mq('(pointer: coarse)') || ((('ontouchstart' in window) || navigator.maxTouchPoints > 0) && !mq('(pointer: fine)'));
G.touch = touch;

// ---------- Spieler ----------
const P = G.player = { pos: new V3(1074 * VS, GY * VS + 0.3, 1144 * VS), vel: new V3(), yaw: Math.PI, pitch: 0, hp: 100, onGround: false, vehicle: null, sprint: false, cam: 0, camYaw: 0, camPitch: -0.25, bob: 0, dead: false };
G.money = 0;
const EYE = 1.62, RAD = 0.28, HGT = 1.8;
function solidAt(x, y, z) { return G.solidM(x, y, z); }
function collides(x, y, z) {
  for (const dy of [0.02, 0.6, 1.2, HGT - 0.05]) for (const dx of [-RAD, RAD]) for (const dz of [-RAD, RAD]) if (solidAt(x + dx, y + dy, z + dz)) return true;
  return false;
}
G.hurtPlayer = function (d, why) {
  if (P.dead) return;
  P.hp -= d; flashRed(Math.min(1, d / 30));
  if (P.hp <= 0) {
    P.dead = true; P.hp = 0;
    if (P.vehicle) G.exitVehicle(true);
    G.killPed({ alive: true, remove() {}, pos: P.pos.clone(), look: G.randomLook(false), yaw: P.yaw, cop: false }, new V3(0, 0.5, 0), false, why === 'boom');
    msg('DU BIST TOT', 3);
    setTimeout(respawn, 3500);
  }
};
function safeSpot(p) { // freie Stelle auf Bodenhöhe suchen
  const x0 = Math.floor(p.x / VS), z0 = Math.floor(p.z / VS);
  for (let r = 0; r < 40; r += 2) for (let a = 0; a < 8; a++) { const x = x0 + Math.round(Math.cos(a * Math.PI / 4) * r), z = z0 + Math.round(Math.sin(a * Math.PI / 4) * r); const gy = G.groundY(x, z, GY + 12); if (gy <= GY + 3) { const y = gy * VS + 0.02; if (!collides(x * VS + 0.125, y, z * VS + 0.125)) { p.x = x * VS + 0.125; p.z = z * VS + 0.125; return y; } } }
  return G.groundY(x0, z0, GY + 40) * VS + 0.05;
}
function respawn() {
  P.dead = false; P.hp = 100; G.wanted = 0; G.money = Math.floor(G.money * 0.8);
  // in der Nähe des Todesorts wieder auftauchen (nicht quer durch die Stadt teleportieren)
  P.pos.y = safeSpot(P.pos); P.vel.set(0, 0, 0); camY = null;
  msg('Wiederbelebt', 2);
  for (const p of G.peds.slice()) if (p.cop) p.remove();
}
let currentElevator = null;
function updatePlayer(dt) {
  if (P.dead || P.vehicle) return;
  const sp = (P.sprint ? 8 : 4.5) * (inWaterP() ? 0.5 : 1);
  const s = Math.sin(P.yaw), c = Math.cos(P.yaw);
  const wx = (-s * inp.fy + c * inp.fx) * sp, wz = (-c * inp.fy - s * inp.fx) * sp;
  const acc = P.onGround ? 14 : 3;
  P.vel.x += (wx - P.vel.x) * Math.min(1, dt * acc); P.vel.z += (wz - P.vel.z) * Math.min(1, dt * acc);
  const water = inWaterP();
  if (water) { const surf = G.WL * VS, tv = P.pos.y + 1.35 < surf ? 1.6 : (inp.jump ? 2.5 : 0); P.vel.y += (tv - P.vel.y) * Math.min(1, dt * 3); }
  else P.vel.y -= G.GRAV * dt;
  if (inp.jump && P.onGround) { P.vel.y = 5.6; P.onGround = false; }
  // horizontal mit Stufen
  for (const ax of ['x', 'z']) {
    const d = P.vel[ax] * dt; if (!d) continue;
    const nx = ax === 'x' ? P.pos.x + d : P.pos.x, nz = ax === 'z' ? P.pos.z + d : P.pos.z;
    if (!collides(nx, P.pos.y, nz)) { P.pos.x = nx; P.pos.z = nz; }
    else if (P.onGround && !collides(nx, P.pos.y + 0.52, nz)) { const up = !collides(nx, P.pos.y + 0.27, nz) ? 0.27 : 0.52; P.pos.x = nx; P.pos.z = nz; P.pos.y += up; }
    else P.vel[ax] = 0;
  }
  const ny = P.pos.y + P.vel.y * dt;
  if (collides(P.pos.x, ny, P.pos.z)) {
    if (P.vel.y < 0) { if (P.vel.y < -15) G.hurtPlayer((-P.vel.y - 15) * 6, 'fall'); P.pos.y = Math.floor(ny / VS + 0.999) * VS; if (collides(P.pos.x, P.pos.y, P.pos.z)) P.pos.y = (Math.floor(ny / VS) + 1) * VS; P.onGround = true; }
    P.vel.y = 0;
  } else {
    // Treppe/Bordstein abwärts: am Boden bleiben statt kurz zu fallen
    let snapped = false;
    if (P.onGround && P.vel.y <= 0 && !water) { for (const dn of [0.25, 0.5]) if (collides(P.pos.x, P.pos.y - dn - 0.01, P.pos.z)) { P.pos.y -= dn; snapped = dn > 0; P.vel.y = 0; break; } }
    if (!snapped) { P.pos.y = ny; P.onGround = false; }
  }
  // auf Körpern stehen / weggedrückt werden
  for (const b of G.bodies) {
    if (b.radius + 1.2 < b.pos.distanceTo(P.pos)) continue;
    const g = b.worldToGrid(new V3(P.pos.x, P.pos.y + 0.05, P.pos.z), new V3());
    if (b.at(Math.floor(g.x), Math.floor(g.y), Math.floor(g.z))) {
      // nur kleine Stufen hochsteigen (max. 0,6 m) – sonst seitlich wegschieben statt hochzuteleportieren
      let k = 0, free = false; const y0 = P.pos.y;
      while (k++ < 24) { P.pos.y += b.vs; if (P.pos.y - y0 > 0.6) break; const g2 = b.worldToGrid(new V3(P.pos.x, P.pos.y + 0.05, P.pos.z), new V3()); if (!b.at(Math.floor(g2.x), Math.floor(g2.y), Math.floor(g2.z))) { free = true; break; } }
      if (free) { P.vel.y = Math.max(0, P.vel.y); P.onGround = true; if (!b.kin) P.pos.addScaledVector(b.v, dt); }
      else { P.pos.y = y0; const aw = P.pos.clone().sub(b.pos); aw.y = 0; if (aw.lengthSq() < 1e-4) aw.set(1, 0, 0); aw.normalize(); const nx = P.pos.x + aw.x * 0.12, nz = P.pos.z + aw.z * 0.12; if (!collides(nx, P.pos.y, nz)) { P.pos.x = nx; P.pos.z = nz; } }
    }
    const gm = b.worldToGrid(new V3(P.pos.x, P.pos.y + 1, P.pos.z), new V3());
    if (b.at(Math.floor(gm.x), Math.floor(gm.y), Math.floor(gm.z))) {
      const bs = b.v.length(); if (!b.kin && bs > 5 && b.mass > 60 && !b.vehicle) G.hurtPlayer(Math.min(100, bs * Math.sqrt(b.mass) * 0.15) * dt * 10, 'crush');
      const away = P.pos.clone().sub(b.pos); away.y = 0; away.normalize();
      if (b.mass < 400 && !b.kin) { b.wake(); b.v.addScaledVector(away, -2); } else P.pos.addScaledVector(away, 0.08);
    }
  }
  // Aufzug
  currentElevator = null;
  for (const e of G.elevators) {
    if (!e.b.near) continue;
    const vx = P.pos.x / VS, vz = P.pos.z / VS;
    if (vx > e.x + 1 && vx < e.x + 7 && vz > e.z + 1 && vz < e.z + 7) {
      currentElevator = e;
      const top = e.y * VS;
      if (P.pos.y < top + 0.05 && P.pos.y > top - 1.5) { P.pos.y = top; P.vel.y = Math.max(0, P.vel.y); P.onGround = true; }
    }
  }
  if (P.pos.y < -10) { P.pos.y = safeSpot(P.pos); P.vel.set(0, 0, 0); }
  P.bob += Math.hypot(P.vel.x, P.vel.z) * dt * 2;
  if (P.pos.distanceTo(lastStep) > 0.1) lastStep.copy(P.pos);
}
const lastStep = new V3();
function inWaterP() { return G.inWater(Math.floor(P.pos.x / VS), Math.floor((P.pos.y + 0.9) / VS), Math.floor(P.pos.z / VS)); }
// Aufzüge bewegen
const elevMesh = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 1.5), new THREE.MeshLambertMaterial({ color: 0x777c84 }));
G.scene.add(elevMesh);
function updateElevators(dt) {
  let shown = false;
  for (const e of G.elevators) {
    if (e.y !== e.target) {
      const d = e.target - e.y, st = Math.sign(d) * Math.min(Math.abs(d), dt * 14);
      e.y += st;
      if (currentElevator === e && !P.vehicle) { P.pos.y = e.y * VS; P.vel.y = 0; }
    }
    if (e.b.near && !shown && Math.abs(e.x * VS - P.pos.x) < 30 && Math.abs(e.z * VS - P.pos.z) < 30) { elevMesh.position.set((e.x + 4) * VS, e.y * VS - 0.05, (e.z + 4) * VS); shown = true; }
  }
  elevMesh.visible = shown;
}
function elevGo(dir) { const e = currentElevator; if (!e) return; const f = Math.round((e.target - GY - 1) / 12) + dir; const nf = Math.max(0, Math.min(e.floors - 1, f)); e.target = GY + 1 + nf * 12; }

// ---------- Fahrzeuge betreten ----------
G.exitVehicle = function (force) {
  const v = P.vehicle; if (!v) return;
  v.axes();
  const side = v.m.g.sx * v.m.vs / 2 + 0.7;
  let p = v.body.pos.clone().addScaledVector(v.right, -side);
  if (!force) { for (const s of [-side, side]) { const q = v.body.pos.clone().addScaledVector(v.right, s); const gy = G.groundY(Math.floor(q.x / VS), Math.floor(q.z / VS), Math.floor((q.y + 1) / VS)) * VS; if (!collides(q.x, gy, q.z)) { p = q; p.y = gy; break; } } }
  else { p.copy(v.body.pos); p.y -= 0.5; let k = 0; while (collides(p.x, p.y, p.z) && k++ < 60) p.y += VS; }
  P.pos.copy(p); P.vel.copy(v.body.v).multiplyScalar(0.5);
  v.driver = null; v.inp.thr = 0; v.inp.steer = 0; v.inp.brake = v.m.plane ? 0 : 1; v.siren = false;
  if (v.m.plane) v.throttle = 0;
  for (const c of v.body.inner.children) c.visible = true;
  P.vehicle = null; P.yaw = Math.atan2(-v.fwd.x, -v.fwd.z);
  sfx.engine(0);
};
function enterVehicle(v) {
  if (v.dead) return;
  if (v.ai) { if (v.ai.remove) v.ai.remove(); v.ai = null; }
  if (v.body.kin) { v.makeDynamic(); }
  const was = v.driver;
  v.driver = 'player'; P.vehicle = v; v.body.wake(); v.body.noSleep = true;
  if (v.m.heli) { v.axes(); v.yawT = Math.atan2(v.fwd.x, v.fwd.z); }
  if (was === 'ai' && v.type !== 'police') { const p = v.body.pos.clone(); const ped = G.spawnPed(p.x + 2, p.z, false); if (ped) { ped.panic = 10; ped.from = p; } }
  if (v.type === 'police' || v.type === 'tank') G.addWanted(1); else if (was === 'ai') G.addWanted(0.5);
  P.camYaw = 0; P.camPitch = -0.2; camTgtOK = false;
  msg(v.m.heli ? v.m.name + ': ' + (touch ? '▲/▼ steigen/sinken, Joystick fliegen + drehen' : 'Shift/Strg steigen/sinken, W/S vor/zurück, A/D drehen') : v.m.plane ? v.m.name + ': ' + (touch ? '▲ Schub' : 'Shift Schub') + ', zurückziehen = hoch' : v.m.name, v.m.heli || v.m.plane ? 4 : 1.5);
  updateButtons();
}
const _bg = new V3();
function boxDist(v) { // Abstand Spieler – Fahrzeug-Box
  const b = v.body; b.worldToGrid(_bg.set(P.pos.x, P.pos.y + 1, P.pos.z), _bg);
  const dx = Math.max(0, -_bg.x, _bg.x - b.sx), dy = Math.max(0, -_bg.y, _bg.y - b.sy), dz = Math.max(0, -_bg.z, _bg.z - b.sz);
  return Math.sqrt(dx * dx + dy * dy + dz * dz) * b.vs;
}
function nearestVehicle(maxD) {
  let best = null, bd = maxD;
  for (const v of G.vehicles) {
    if (v.dead) continue; const b = v.body; if (b.pos.distanceTo(P.pos) > b.radius + 6) continue;
    const d = boxDist(v); if (d < bd) { bd = d; best = v; }
  }
  return best;
}
function nearestDoor() {
  const vx = P.pos.x / VS, vy = P.pos.y / VS, vz = P.pos.z / VS; let best = null, bd = 12;
  for (const d of G.doors) { const cx = (d.x0 + d.x1) / 2, cz = (d.z0 + d.z1) / 2; const dd = Math.hypot(cx - vx, cz - vz) + Math.abs(d.y0 - vy) * 0.5; if (dd < bd) { bd = dd; best = d; } }
  return best;
}
function toggleDoor(d) {
  d.open = !d.open;
  for (let y = d.y0; y <= d.y1; y++) for (let z = d.z0; z <= d.z1; z++) for (let x = d.x0; x <= d.x1; x++) {
    const id = G.get(x, y, z);
    if (d.open && id === B.DOOR) G.set(x, y, z, 0);
    else if (!d.open && !id) G.set(x, y, z, B.DOOR);
  }
  G.sound('door', P.pos, 0.5);
}
function useAction() {
  if (P.dead) return;
  if (P.vehicle) { const v = P.vehicle; if (v.m.plane || v.m.heli) { const sp = v.body.v.length(); if (sp > 6 && !v.grounded) { msg('Zum Aussteigen erst landen!', 1.2); return; } } G.exitVehicle(); updateButtons(); return; }
  const v = nearestVehicle(2.2), d = nearestDoor();
  if (v) { enterVehicle(v); return; }
  if (d) { toggleDoor(d); return; }
}
function contextHint() {
  if (P.dead) return '';
  if (P.vehicle) return '';
  const v = nearestVehicle(2.2); if (v) return (touch ? '[E] ' : '[E] ') + v.m.name + ' fahren';
  const d = nearestDoor(); if (d) return '[E] Tür ' + (d.open ? 'schließen' : 'öffnen');
  if (currentElevator) return 'Aufzug: Etage ' + (Math.round((currentElevator.target - GY - 1) / 12)) + ' / ' + (currentElevator.floors - 1);
  return '';
}

// ---------- Werkzeuge & Waffen ----------
const TOOLS = [
  { id: 'hammer', name: 'Vorschlaghammer', icon: '🔨', rate: 0.32 },
  { id: 'pistol', name: 'Pistole', icon: '🔫', rate: 0.22 },
  { id: 'rifle', name: 'Sturmgewehr', icon: '⦿', rate: 0.09, auto: true },
  { id: 'shotgun', name: 'Schrotflinte', icon: '⁂', rate: 0.75 },
  { id: 'rocket', name: 'Raketenwerfer', icon: '🚀', rate: 0.9 },
  { id: 'grenade', name: 'Granate', icon: '●', rate: 0.6 },
  { id: 'c4', name: 'Sprengladung', icon: '▣', rate: 0.35 },
  { id: 'mega', name: 'Mega-Bombe', icon: '☢', rate: 2.5 },
  { id: 'flame', name: 'Flammenwerfer', icon: '🔥', rate: 0.06, auto: true },
  { id: 'grab', name: 'Greifer', icon: '✋', rate: 0.3 },
  { id: 'rope', name: 'Seil', icon: '〰', rate: 0.3 },
];
let tool = 1, fireCD = 0;
G.TOOLS = TOOLS;
function eye() { return new V3(P.pos.x, P.pos.y + EYE, P.pos.z); }
function aimDir() { const d = new V3(); G.camera.getWorldDirection(d); return d; }
const tracers = [];
const trMat = new THREE.LineBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.9 });
function tracer(a, b) { const g = new THREE.BufferGeometry().setFromPoints([a, b]); const l = new THREE.Line(g, trMat); G.scene.add(l); tracers.push({ l, t: 0.05 }); }
function rayPeds(o, d, maxT, skip) {
  let best = null;
  for (const p of G.peds) {
    if (!p.alive || p === skip) continue;
    const c = p.pos.clone(); c.y += 0.9;
    const to = c.clone().sub(o), t = to.dot(d); if (t < 0 || t > maxT) continue;
    const cl = o.clone().addScaledVector(d, t); const dx = cl.x - c.x, dz = cl.z - c.z;
    if (dx * dx + dz * dz > 0.12 || Math.abs(cl.y - c.y) > 0.95) continue;
    if (!best || t < best.t) best = { p, t, head: cl.y - p.pos.y > 1.5 };
  }
  return best;
}
G.fireBullet = function (o, d, range, opt) {
  opt = opt || {};
  const w = G.rayVox(o, d, range), bo = G.rayBodies(o, d, range, P.vehicle ? P.vehicle.body : null), pd = rayPeds(o, d, range, opt.from);
  let t = range, kind = null;
  if (w && w.t < t) { t = w.t; kind = 'w'; }
  if (bo && bo.t < t) { t = bo.t; kind = 'b'; }
  if (pd && pd.t < t) { t = pd.t; kind = 'p'; }
  // Spieler als Ziel
  if (opt.from || opt.dmg) {
    if (!P.vehicle) { const c = P.pos.clone(); c.y += 0.9; const to = c.clone().sub(o), tt = to.dot(d); if (tt > 0 && tt < t) { const cl = o.clone().addScaledVector(d, tt); if (Math.hypot(cl.x - c.x, cl.z - c.z) < 0.35 && Math.abs(cl.y - c.y) < 1) { t = tt; kind = 'me'; } } }
  }
  const end = o.clone().addScaledVector(d, t);
  tracer(o.clone().addScaledVector(d, 0.6), end);
  if (kind === 'w') {
    const fl = FLG[w.id], hole = (opt.hole || 0.3) * ((fl & 64) ? 0.6 : (fl & 1) ? 2 : (fl & 32) ? 1.3 : 0.85);
    const hp = end.clone().addScaledVector(d, hole * 0.4);
    G.destroySphere(hp.x, hp.y, hp.z, hole, { debris: 8, force: 3 });
    if (fl & 64) for (let i = 0; i < 6; i++) G.fx(3, end.x, end.y, end.z, (Math.random() - .5) * 8 - d.x * 4, Math.random() * 5, (Math.random() - .5) * 8 - d.z * 4, 0.06, 0.4, 1, .8, .4, 1);
    else G.fx(1, end.x, end.y, end.z, -d.x, 0.3, -d.z, 0.3, 1, G.PALF[w.id * 3], G.PALF[w.id * 3 + 1], G.PALF[w.id * 3 + 2], 0.7);
    if (fl & 8) G.explode(end.x, end.y, end.z, 3, { byPlayer: !opt.from });
  } else if (kind === 'b') {
    const b = bo.body;
    G.carveBody(b, bo.g.x, bo.g.y, bo.g.z, (opt.hole || 0.3) / b.vs, 0.5, false);
    if (!b.dead) { b.wake(); if (b.makeDynamic && !(b.vehicle && b.vehicle.ai instanceof G.Flyer)) { /* KI-Wagen bleibt bis zum Rammen */ } if (!b.kin) b.applyImpulse(d.clone().multiplyScalar(Math.min(60, b.mass * 0.5) * (opt.force || 1)), end.clone().sub(b.pos)); }
    if (b.explosive) G.boomProp(b);
    if (b.vehicle) {
      const v = b.vehicle;
      v.hits = (v.hits || 0) + 1;
      if (v.ai instanceof G.Flyer && v.hits > (v.m.airliner ? 30 : 10)) v.ai.shotDown();
      else if (v.ai && v.hits > 4 && v.body.kin) v.makeDynamic();
      if (v.hits > (v.m.mass > 5000 ? 60 : 25)) v.destroy();
      if (!opt.from && (v.type === 'police' || v.ai)) G.addWanted(0.05);
    }
    G.fx(3, end.x, end.y, end.z, -d.x * 3, 2, -d.z * 3, 0.06, 0.3, 1, .8, .4, 1);
  } else if (kind === 'p') {
    G.hitPed(pd.p, pd.head ? 99 : (opt.dmg ? 1 : 1) * (opt.pd || 1), d, !opt.from, opt.gib || false);
  } else if (kind === 'me') G.hurtPlayer(opt.dmg || 8, 'shot');
  if (!opt.from) G.panicAt(end, 25);
  return end;
};
// Projektile
const projs = [];
const projGeo = { rocket: new THREE.BoxGeometry(0.15, 0.15, 0.7), grenade: new THREE.BoxGeometry(0.14, 0.14, 0.14), c4: new THREE.BoxGeometry(0.25, 0.1, 0.18), mega: new THREE.BoxGeometry(0.4, 0.4, 0.6), shell: new THREE.BoxGeometry(0.15, 0.15, 0.5) };
const projMat = { rocket: new THREE.MeshLambertMaterial({ color: 0x556633 }), grenade: new THREE.MeshLambertMaterial({ color: 0x334422 }), c4: new THREE.MeshLambertMaterial({ color: 0xc8b070, emissive: 0x330000 }), mega: new THREE.MeshLambertMaterial({ color: 0xffcc00, emissive: 0x442200 }), shell: new THREE.MeshLambertMaterial({ color: 0x777755 }) };
function launch(type, o, v, owner) {
  const m = new THREE.Mesh(projGeo[type], projMat[type]); m.position.copy(o); G.scene.add(m);
  projs.push({ type, m, p: o.clone(), v: v.clone(), t: type === 'grenade' ? 2.6 : type === 'mega' ? 3.2 : type === 'c4' ? 1e9 : 8, stuck: null, owner });
}
function detonateC4() { let n = 0; for (const p of projs.slice()) if (p.type === 'c4') { p.t = -1 - n * 0.08; n++; } if (n) G.sound('click', P.pos, 0.6); }
function updateProjs(dt) {
  for (let i = projs.length - 1; i >= 0; i--) {
    const pr = projs[i];
    pr.t -= dt;
    if (pr.stuck) {
      if (pr.stuck.body) { if (pr.stuck.body.dead) { pr.stuck = null; } else pr.p.copy(pr.stuck.local).applyQuaternion(pr.stuck.body.q).add(pr.stuck.body.pos); }
      else if (!G.solidM(pr.stuck.p.x, pr.stuck.p.y, pr.stuck.p.z)) pr.stuck = null;
    } else {
      if (pr.type !== 'rocket') pr.v.y -= G.GRAV * dt * (pr.type === 'shell' ? 0.3 : 1);
      else { G.fx(0, pr.p.x, pr.p.y, pr.p.z, (Math.random() - .5) * .5, 0.5, (Math.random() - .5) * .5, 0.4, 1.5, 0.75, 0.75, 0.75, 0.6); G.fx(2, pr.p.x, pr.p.y, pr.p.z, 0, 0, 0, 0.35, 0.12, 1, .8, .3, 1); }
      const step = pr.v.clone().multiplyScalar(dt), L = step.length(), d = step.clone().divideScalar(L || 1);
      const w = G.rayVox(pr.p, d, L + 0.1), bo = G.rayBodies(pr.p, d, L + 0.1, P.vehicle ? P.vehicle.body : null), pd = rayPeds(pr.p, d, L + 0.1);
      let t = L + 1, kind = null; if (w && w.t < t) { t = w.t; kind = 'w'; } if (bo && bo.t < t && bo.body !== pr.owner) { t = bo.t; kind = 'b'; } if (pd && pd.t < t) { t = pd.t; kind = 'p'; }
      if (kind) {
        const hit = pr.p.clone().addScaledVector(d, Math.max(0, t - 0.05));
        if (pr.type === 'rocket' || pr.type === 'shell') { pr.p.copy(hit); pr.t = -1; }
        else if (pr.type === 'c4') { pr.p.copy(hit); pr.stuck = kind === 'b' ? { body: bo.body, local: hit.clone().sub(bo.body.pos).applyQuaternion(bo.body.q.clone().invert()) } : { p: hit.clone().addScaledVector(d, 0.1) }; pr.v.set(0, 0, 0); G.sound('click', hit, 0.4); }
        else { // abprallen
          pr.p.copy(hit);
          if (kind === 'w') { const n = [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]][w.n]; const nv = new V3(n[0], n[1], n[2]); pr.v.addScaledVector(nv, -1.5 * pr.v.dot(nv)).multiplyScalar(0.5); }
          else pr.v.multiplyScalar(-0.3);
          if (kind === 'p') G.hitPed(pd.p, 1, d, true);
        }
      } else pr.p.add(step);
    }
    pr.m.position.copy(pr.p); if (pr.v.lengthSq() > 0.1) pr.m.lookAt(pr.p.clone().add(pr.v));
    if (pr.t <= 0) {
      G.scene.remove(pr.m); projs.splice(i, 1);
      const r = pr.type === 'mega' ? 11 : pr.type === 'rocket' ? 4.2 : pr.type === 'shell' ? 4 : pr.type === 'c4' ? 3.2 : 3.4;
      G.explode(pr.p.x, pr.p.y, pr.p.z, r, { byPlayer: true });
      if (pr.type === 'mega') for (let k = 0; k < 6; k++) setTimeout(() => G.explode(pr.p.x + (Math.random() - .5) * 18, pr.p.y + Math.random() * 6, pr.p.z + (Math.random() - .5) * 18, 5, { byPlayer: true }), 120 + k * 110);
    }
  }
}
// Greifer
let held = null, ropeA = null;
function grabUpdate(dt) {
  if (!held) return;
  if (held.dead || tool !== 9 || P.vehicle) { if (!held.dead) { held.noSleep = false; } held = null; return; }
  const tgt = eye().addScaledVector(aimDir(), 2.2 + held.radius);
  const dv = tgt.sub(held.pos).multiplyScalar(10);
  held.v.lerp(dv, Math.min(1, dt * 12)); held.w.multiplyScalar(0.85); held.wake();
}
function useTool() {
  const T = TOOLS[tool]; const o = eye(), d = aimDir();
  switch (T.id) {
    case 'hammer': {
      G.sound('swing', o, 0.4);
      const w = G.rayVox(o, d, 3), bo = G.rayBodies(o, d, 3), pd = rayPeds(o, d, 3);
      let t = 3, k = null; if (w && w.t < t) { t = w.t; k = 'w'; } if (bo && bo.t < t) { t = bo.t; k = 'b'; } if (pd && pd.t < t) { t = pd.t; k = 'p'; }
      const hp = o.clone().addScaledVector(d, t + 0.15);
      if (k === 'w') { G.destroySphere(hp.x, hp.y, hp.z, 0.55, { debris: 25, force: 3 }); G.dust(hp.x, hp.y, hp.z, 2); G.sound('crash', hp, 0.6); shakeAmt = Math.max(shakeAmt, 0.05); }
      if (k === 'b') { G.carveBody(bo.body, bo.g.x, bo.g.y, bo.g.z, 0.5 / bo.body.vs, 0.6, false); if (!bo.body.dead && !bo.body.kin) { bo.body.wake(); bo.body.applyImpulse(d.clone().multiplyScalar(Math.min(400, bo.body.mass * 3)), hp.clone().sub(bo.body.pos)); } if (bo.body.vehicle) { bo.body.vehicle.hits = (bo.body.vehicle.hits || 0) + 2; if (bo.body.vehicle.ai && bo.body.kin) bo.body.vehicle.makeDynamic(); } G.sound('crash', hp, 0.6); }
      if (k === 'p') G.hitPed(pd.p, 5, d, true);
      break;
    }
    case 'pistol': G.fireBullet(o, d, 200, { hole: 0.28 }); G.sound('shot', o, 0.8); muzzle(o, d); recoil(0.02); break;
    case 'rifle': { const dd = d.clone().add(new V3((Math.random() - .5) * 0.025, (Math.random() - .5) * 0.025, (Math.random() - .5) * 0.025)).normalize(); G.fireBullet(o, dd, 250, { hole: 0.32 }); G.sound('rifle', o, 0.7); muzzle(o, d); recoil(0.012); break; }
    case 'shotgun': for (let i = 0; i < 9; i++) G.fireBullet(o, d.clone().add(new V3((Math.random() - .5) * 0.12, (Math.random() - .5) * 0.12, (Math.random() - .5) * 0.12)).normalize(), 80, { hole: 0.4, pd: 2, gib: true }); G.sound('shotgun', o, 1); muzzle(o, d); recoil(0.06); break;
    case 'rocket': launch('rocket', o.clone().addScaledVector(d, 1), d.clone().multiplyScalar(60)); G.sound('launch', o, 0.8); recoil(0.04); break;
    case 'grenade': launch('grenade', o.clone().addScaledVector(d, 0.6), d.clone().multiplyScalar(17).add(new V3(0, 3, 0)).add(P.vel)); break;
    case 'c4': launch('c4', o.clone().addScaledVector(d, 0.6), d.clone().multiplyScalar(11).add(new V3(0, 2, 0)).add(P.vel)); break;
    case 'mega': launch('mega', o.clone().addScaledVector(d, 0.8), d.clone().multiplyScalar(16).add(new V3(0, 4, 0))); msg('MEGA-BOMBE! Lauf!', 1.5); break;
    case 'flame': {
      for (let i = 0; i < 3; i++) { const v = d.clone().multiplyScalar(14 + Math.random() * 4).add(new V3((Math.random() - .5) * 2, (Math.random() - .5) * 2, (Math.random() - .5) * 2)); G.fx(2, o.x + d.x * 0.8, o.y - 0.2 + d.y * 0.8, o.z + d.z * 0.8, v.x, v.y, v.z, 0.4 + Math.random() * 0.3, 0.55, 1, .8, .3, 1); }
      const w = G.rayVox(o, d, 8);
      if (w && Math.random() < 0.5) { for (let k = 0; k < 4; k++) G.ignite(w.x + ((Math.random() * 3) | 0) - 1, w.y + ((Math.random() * 3) | 0) - 1, w.z + ((Math.random() * 3) | 0) - 1); }
      for (const p of G.peds) { const to = p.pos.clone().add(new V3(0, 1, 0)).sub(o); const L = to.length(); if (L < 9 && to.normalize().dot(d) > 0.9) { p.burning = 3; p.panic = 10; p.from = P.pos.clone(); } }
      G.panicAt(o, 20);
      break;
    }
    case 'grab': {
      if (held) { held.noSleep = false; held.v.copy(d).multiplyScalar(Math.max(6, 30 * Math.min(1, 600 / held.mass))); held = null; G.sound('swing', o, 0.5); break; }
      const bo = G.rayBodies(o, d, 10);
      if (bo && bo.body.mass < 8000 && !(bo.body.vehicle && bo.body.vehicle.flying)) { held = bo.body; if (held.kin && held.vehicle) held.vehicle.makeDynamic(); held.noSleep = true; held.wake(); }
      else msg('Nichts zum Greifen (max. 8 t)', 1);
      break;
    }
    case 'rope': {
      const w = G.rayVox(o, d, 25), bo = G.rayBodies(o, d, 25);
      let a = null;
      if (bo && (!w || bo.t < w.t)) { const hp = o.clone().addScaledVector(d, bo.t); a = { body: bo.body, local: hp.clone().sub(bo.body.pos).applyQuaternion(bo.body.q.clone().invert()), pos: hp }; if (bo.body.kin && bo.body.vehicle) bo.body.vehicle.makeDynamic(); }
      else if (w) { const hp = o.clone().addScaledVector(d, w.t - 0.02); a = { p: hp, pos: hp }; }
      if (!a) { if (G.ropes.length) { G.ropes[G.ropes.length - 1].remove(); msg('Seil entfernt', 1); } ropeA = null; break; }
      if (!ropeA) { ropeA = a; msg('Seil: zweiten Punkt wählen', 1.5); }
      else { const L = ropeA.pos.distanceTo(a.pos); if (L > 0.5) new G.Rope(ropeA, a, L * 0.98, Math.max(6, Math.min(28, Math.round(L * 1.5)))); ropeA = null; msg('Seil gespannt', 1); }
      break;
    }
  }
}
function muzzle(o, d) { const p = o.clone().addScaledVector(d, 0.7); p.y -= 0.15; G.fx(4, p.x, p.y, p.z, 0, 0, 0, 0.35, 0.05, 1, .85, .5, 1); G.flash.position.copy(p); G.flash.intensity = Math.max(G.flash.intensity, 1.5); G.flash.distance = 8; }
function recoil(a) { P.pitch = Math.min(1.5, P.pitch + a); }
// Fahrzeug-Feuer
let vehCD = 0;
function vehicleFire(dt) {
  const v = P.vehicle; vehCD -= dt;
  if (!inp.fire || vehCD > 0) return;
  const d = aimDir();
  if (v.turret) { vehCD = 1.6; const tip = v.barrel.getWorldPosition(new V3()); const dir = new V3(0, 0, 1).applyQuaternion(v.barrel.getWorldQuaternion(new Q())); launch('shell', tip.addScaledVector(dir, 4.5), dir.multiplyScalar(110), v.body); G.sound('boom', tip, 0.7); v.body.applyImpulse(dir.clone().multiplyScalar(-60000), new V3(0, 1.5, 0)); G.fx(2, tip.x, tip.y, tip.z, dir.x * 5, dir.y * 5, dir.z * 5, 2, 0.2, 1, .8, .3, 1); return; }
  if (v.m.digger) { vehCD = 0.25; v.dig(); return; }
  if (v.m.hose) { vehCD = 0.03; v.axes(); const o = v.body.pos.clone().addScaledVector(v.up, 2.5); for (let i = 0; i < 3; i++) { const vv = d.clone().multiplyScalar(22).add(new V3((Math.random() - .5) * 1.5, (Math.random() - .5) * 1.5, (Math.random() - .5) * 1.5)); G.fx(5, o.x, o.y, o.z, vv.x, vv.y, vv.z, 0.35, 1.2, 0.75, 0.85, 1, 0.7); } const w = G.rayVox(o, d, 25); const hp = w ? o.clone().addScaledVector(d, w.t) : o.clone().addScaledVector(d, 20); G.extinguish(hp.x, hp.y, hp.z, 3); for (const p of G.peds) if (p.pos.distanceTo(hp) < 3) { p.panic = 6; p.from = o.clone(); } for (const b of G.bodies) if (!b.kin && b.mass < 300 && b.pos.distanceTo(hp) < 2.5) { b.wake(); b.v.addScaledVector(d, 1); } return; }
  if (v.m.heli || (v.m.plane && !v.m.airliner)) { vehCD = 0.08; v.axes(); const o = v.body.pos.clone().addScaledVector(v.fwd, v.m.g.sz * v.m.vs * 0.55); const dd = (P.cam === 1 ? d : v.fwd.clone().addScaledVector(v.up, -0.05)).normalize(); G.fireBullet(o, dd, 300, { hole: 0.4 }); G.sound('rifle', o, 0.6); return; }
  if (v.police || v.m.police || v.m.siren) { vehCD = 0.4; v.siren = !v.siren; return; }
  if (tool === 1 || tool === 2 || tool === 3) { vehCD = TOOLS[tool].rate; v.axes(); const o = G.camera.position.clone().addScaledVector(d, P.cam === 1 ? 0.6 : 6); G.fireBullet(o, d, 200, { hole: 0.3 }); G.sound(tool === 2 ? 'rifle' : 'shot', o, 0.7); return; }
  vehCD = 0.6; G.sound('horn', v.body.pos, 0.8);
}

// ---------- Explosionen / Blitze ----------
G.onExplosion = function (p, r, opt) {
  for (const pd of G.peds.slice()) { const d = pd.pos.clone().add(new V3(0, 0.9, 0)).distanceTo(p); if (d < r * 1.5) G.killPed(pd, pd.pos.clone().sub(p).add(new V3(0, 1, 0)).normalize(), !!opt.byPlayer, d < r * 1.1); }
  if (!P.vehicle) { const d = P.pos.clone().add(new V3(0, 0.9, 0)).distanceTo(p); if (d < r * 2) { G.hurtPlayer((1 - d / (r * 2)) * 130, 'boom'); P.vel.add(P.pos.clone().sub(p).normalize().multiplyScalar((1 - d / (r * 2)) * 12)); } }
  G.panicAt(p, 70);
  if (opt.byPlayer) { let near = 0; for (const pd of G.peds) if (pd.pos.distanceTo(p) < 40) near++; if (near) G.addWanted(0.4); }
};
let shakeAmt = 0, camY = null; const camTgt = new V3(); let camTgtOK = false;
G.shake = (p, r) => { const d = p.distanceTo(G.camera.position); shakeAmt = Math.max(shakeAmt, Math.max(0, 1 - d / (r * 18)) * r * 0.08); };
G.onLightning = function () {
  setTimeout(() => G.sound('thunder', P.pos, 1), 400 + Math.random() * 1500);
  if (Math.random() < 0.45) {
    const x = P.pos.x + (Math.random() - .5) * 300, z = P.pos.z + (Math.random() - .5) * 300;
    const vx = Math.floor(x / VS), vz = Math.floor(z / VS);
    if (vx < 0 || vz < 0 || vx >= G.WX || vz >= G.WZ) return;
    const gy = G.groundY(vx, vz, G.H - 1);
    const y = gy * VS;
    G.explode(x, y, z, 1.6, {}); for (let k = 0; k < 8; k++) G.ignite(vx + ((Math.random() * 5) | 0) - 2, gy - 1 - ((Math.random() * 3) | 0), vz + ((Math.random() * 5) | 0) - 2);
    boltLine(x, y, z);
    if (Math.random() < 0.25) { const di = Math.min(3, Math.max(0, Math.floor(x / 192))) + 4 * Math.min(3, Math.max(0, Math.floor(z / 192))); powerFail(di, 'Blitzeinschlag'); }
  }
};
const boltMat = new THREE.LineBasicMaterial({ color: 0xe8f0ff });
function boltLine(x, y, z) {
  const pts = []; let cx = x, cz = z; for (let h = y + 300; h > y; h -= 15) { pts.push(new V3(cx, h, cz)); cx += (Math.random() - .5) * 10; cz += (Math.random() - .5) * 10; } pts.push(new V3(x, y, z));
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), boltMat); G.scene.add(l); setTimeout(() => { G.scene.remove(l); l.geometry.dispose(); }, 180);
}
// Strom
const outage = new Array(16).fill(0);
function powerFail(di, why) { if (outage[di] > 0) return; outage[di] = 90; G.U.uPow.value[di] = 0; msg('Stromausfall (' + why + ')', 2.5); }
let trafoT = 0;
function updatePower(dt) {
  for (let i = 0; i < 16; i++) if (outage[i] > 0) { outage[i] -= dt; if (outage[i] <= 0) { G.U.uPow.value[i] = 1; for (const t of G.trafos) if (t.dist === i && !t.alive) { repairTrafo(t); } msg('Strom wiederhergestellt', 2); } else if (Math.random() < dt * 0.4) G.U.uPow.value[i] = Math.random() < 0.15 ? 0.6 : 0; }
  trafoT -= dt; if (trafoT > 0) return; trafoT = 1;
  for (const t of G.trafos) {
    if (!t.alive) continue;
    if (Math.abs(t.x * VS - P.pos.x) > 150 || Math.abs(t.z * VS - P.pos.z) > 150) continue;
    let n = 0; for (let y = 0; y < 9; y++) for (let z = 0; z < 5; z++) for (let x = 0; x < 6; x++) if (G.get(t.x + x, t.y + y, t.z + z)) n++;
    if (n < 150) { t.alive = false; powerFail(t.dist, 'Trafo zerstört'); for (let k = 0; k < 30; k++) G.fx(3, (t.x + 3) * VS, (t.y + 5) * VS, (t.z + 2) * VS, (Math.random() - .5) * 10, Math.random() * 8, (Math.random() - .5) * 10, 0.08, 0.8, 0.6, 0.8, 1, 1); }
  }
}
function repairTrafo(t) { for (let y = 0; y < 9; y++) for (let z = 0; z < 5; z++) for (let x = 0; x < 6; x++) if (!G.get(t.x + x, t.y + y, t.z + z)) G.set(t.x + x, t.y + y, t.z + z, y === 5 ? ((x + z) % 2 ? B.YEL : B.BLACK) : B.TRAFO); t.alive = true; }
// brennende Leute
function updateBurning(dt) { for (const p of G.peds.slice()) if (p.burning > 0) { p.burning -= dt; G.fx(2, p.pos.x, p.pos.y + 1 + Math.random(), p.pos.z, 0, 1.5, 0, 0.5, 0.5, 1, .8, .3, 1); if (p.burning <= 0) G.killPed(p, new V3(0, 0.2, 0), true); } }
G.onFireTick = function (x, y, z, dt) { if (!P.vehicle && Math.abs(P.pos.x - x) < 0.7 && Math.abs(P.pos.z - z) < 0.7 && y - P.pos.y > -0.5 && y - P.pos.y < 2) G.hurtPlayer(dt * 15, 'fire'); };

// ---------- Eingabe ----------
const inp = { fx: 0, fy: 0, jump: false, fire: false, up: 0, lookX: 0, lookY: 0 };
const keys = {};
let locked = false;
const cv = G.renderer.domElement;
addEventListener('keydown', (e) => {
  if (e.repeat) return;
  keys[e.code] = true;
  if (!started) return;
  if (e.code === 'KeyE' || e.code === 'KeyF') useAction();
  if (e.code === 'KeyV') { P.cam = (P.cam + 1) % 2; }
  if (e.code === 'KeyG') detonateC4();
  if (e.code === 'KeyQ') setTool((tool + 1) % TOOLS.length);
  if (e.code === 'KeyM') toggleMap();
  if (e.code === 'KeyR') elevGo(1);
  if (e.code === 'KeyT') elevGo(-1);
  if (e.code === 'Escape' || e.code === 'KeyP') toggleMenu();
  const n = parseInt(e.key); if (!isNaN(n)) setTool(n === 0 ? 9 : n - 1);
  if (e.code === 'Minus') setTool(10);
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
cv.addEventListener('mousedown', (e) => {
  if (!started || menuOpen) return;
  if (!locked && !touch && !noLock) tryLock();
  dragOn = true;
  if (e.button === 0) inp.fire = true;
  if (e.button === 2) { if (tool === 9 && held) useTool(); }
});
addEventListener('mouseup', (e) => { if (e.button === 0) inp.fire = false; });
cv.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === cv; lockT = performance.now(); });
// Im eingebetteten Fenster (z. B. Artefakt) kann der Browser die Mauserfassung verbieten: dann Maus ziehen zum Umsehen
let noLock = false;
document.addEventListener('pointerlockerror', () => { if (!noLock) { noLock = true; msg('Maus gedrückt halten und ziehen zum Umsehen', 3); } });
function tryLock() { try { const r = cv.requestPointerLock(); if (r && r.catch) r.catch(() => { if (!noLock) { noLock = true; msg('Maus gedrückt halten und ziehen zum Umsehen', 3); } }); } catch (er) { noLock = true; } }
let lockT = 0;
addEventListener('mousemove', (e) => {
  if (locked) { if (performance.now() - lockT > 150 && Math.abs(e.movementX) < 250 && Math.abs(e.movementY) < 250) { inp.lookX += e.movementX; inp.lookY += e.movementY; } }
  else if (started && !menuOpen && !touch && e.buttons && dragOn) { inp.lookX += e.movementX * 1.4; inp.lookY += e.movementY * 1.4; }
});
let dragOn = false; addEventListener('mouseup', () => { dragOn = false; });
addEventListener('wheel', (e) => { if (started && !menuOpen) setTool((tool + (e.deltaY > 0 ? 1 : TOOLS.length - 1)) % TOOLS.length); });
// Touch
const joy = { id: null, cx: 0, cy: 0, x: 0, y: 0 }, look = { id: null, x: 0, y: 0 };
function setupTouch() {
  $('touch').style.display = 'block';
  const jz = $('joyZone'), lz = $('lookZone'), knob = $('knob'), base = $('joyBase');
  jz.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; joy.id = t.identifier; joy.cx = t.clientX; joy.cy = t.clientY; base.style.left = (t.clientX - 65) + 'px'; base.style.top = (t.clientY - 65) + 'px'; base.style.opacity = 1; e.preventDefault(); }, { passive: false });
  lz.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; look.id = t.identifier; look.x = t.clientX; look.y = t.clientY; e.preventDefault(); }, { passive: false });
  addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === joy.id) { let dx = t.clientX - joy.cx, dy = t.clientY - joy.cy; const l = Math.hypot(dx, dy); if (l > 55) { dx *= 55 / l; dy *= 55 / l; } joy.x = dx / 55; joy.y = dy / 55; knob.style.transform = `translate(${dx}px,${dy}px)`; }
      if (t.identifier === look.id) { inp.lookX += (t.clientX - look.x) * 1.6; inp.lookY += (t.clientY - look.y) * 1.6; look.x = t.clientX; look.y = t.clientY; }
    }
    if (started) e.preventDefault();
  }, { passive: false });
  const end = (e) => { for (const t of e.changedTouches) { if (t.identifier === joy.id) { joy.id = null; joy.x = joy.y = 0; knob.style.transform = ''; base.style.opacity = 0.45; } if (t.identifier === look.id) look.id = null; } };
  addEventListener('touchend', end); addEventListener('touchcancel', end);
  const hold = (id, on, off) => { const el = $(id); el.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); el.classList.add('on'); on(); }, { passive: false }); el.addEventListener('touchend', (e) => { e.preventDefault(); el.classList.remove('on'); off && off(); }); el.addEventListener('touchcancel', () => { el.classList.remove('on'); off && off(); }); };
  hold('bFire', () => inp.fire = true, () => inp.fire = false);
  hold('bJump', () => inp.jumpT = true, () => inp.jumpT = false);
  hold('bSprint', () => { P.sprint = !P.sprint; $('bSprint').classList.toggle('lit', P.sprint); });
  hold('bUse', useAction);
  hold('bCam', () => { P.cam = (P.cam + 1) % 2; });
  hold('bUp', () => inp.upT = 1, () => inp.upT = 0);
  hold('bDown', () => inp.upT = -1, () => inp.upT = 0);
  hold('bBoom', detonateC4);
  hold('bElUp', () => elevGo(1)); hold('bElDn', () => elevGo(-1));
}
// Werkzeugleiste
function buildToolbar() {
  const tb = $('tools'); tb.innerHTML = '';
  TOOLS.forEach((t, i) => {
    const b = document.createElement('button'); b.className = 'tool'; b.innerHTML = `<span class="ti">${t.icon}</span><span class="tn">${touch ? '' : (i === 9 ? 0 : i === 10 ? '-' : i + 1) + ' '}${t.name}</span>`;
    const f = (e) => { e.preventDefault(); e.stopPropagation(); setTool(i); };
    b.addEventListener('touchstart', f, { passive: false }); b.addEventListener('mousedown', f);
    tb.appendChild(b);
  });
  setTool(tool);
}
function setTool(i) {
  tool = i; ropeA = null;
  [...$('tools').children].forEach((b, k) => b.classList.toggle('sel', k === i));
  const sel = $('tools').children[i]; if (sel && sel.scrollIntoView) sel.scrollIntoView({ inline: 'center', block: 'nearest' });
  updateButtons();
}
function updateButtons() {
  if (!touch) return;
  const v = P.vehicle;
  $('bCam').style.display = v ? 'flex' : 'none';
  $('bUp').style.display = $('bDown').style.display = v && (v.m.plane || v.m.heli) ? 'flex' : 'none';
  $('bJump').textContent = v ? (v.m.plane ? 'RUDER' : v.m.heli ? 'SEIT-\nLICH' : 'HAND-\nBREMSE') : 'SPRUNG';
  $('bFire').textContent = v ? (v.turret ? 'KANONE' : v.m.digger ? 'GRABEN' : v.m.hose ? 'WASSER' : (v.m.heli || (v.m.plane && !v.m.airliner)) ? 'MG' : (v.m.police || v.m.siren) ? 'SIRENE' : (tool >= 1 && tool <= 3 ? 'FEUER' : 'HUPE')) : (TOOLS[tool].id === 'grab' ? (held ? 'WERFEN' : 'GREIFEN') : 'FEUER');
  $('bSprint').style.display = v ? 'none' : 'flex';
}

// ---------- Kamera ----------
const camQ = new Q();
function updateCamera(dt) {
  const sens = touch ? 0.0045 : 0.0024;
  const lx = inp.lookX * sens, ly = inp.lookY * sens; inp.lookX = inp.lookY = 0;
  const cam = G.camera;
  if (!P.vehicle) {
    P.yaw -= lx; P.pitch = THREE.MathUtils.clamp(P.pitch - ly, -1.5, 1.5);
    const bob = P.onGround ? Math.sin(P.bob * 3) * 0.04 * Math.min(1, Math.hypot(P.vel.x, P.vel.z) / 4) : 0;
    // Stufen/Bodenkorrekturen weich ausgleichen (kein Zittern)
    const ty = P.pos.y + EYE; if (camY === null || Math.abs(ty - camY) > 1.2) camY = ty; else camY += (ty - camY) * Math.min(1, dt * 16);
    cam.position.set(P.pos.x, camY + bob, P.pos.z);
    cam.rotation.set(P.pitch, P.yaw, 0, 'YXZ');
  } else {
    const v = P.vehicle, b = v.body;
    P.camYaw -= lx; P.camPitch = THREE.MathUtils.clamp(P.camPitch - ly, -1.2, 0.9);
    if (v.turret) { v.turretYaw = P.camYaw; v.barrelP = THREE.MathUtils.clamp(-P.camPitch * 0.8, -0.1, 0.4); }
    if (v.m.digger) v.digPitch = THREE.MathUtils.clamp(-P.camPitch, -0.5, 1);
    v.axes();
    const yawV = Math.atan2(v.fwd.x, v.fwd.z);
    for (const c of b.inner.children) if (c.userData.glass) c.visible = P.cam !== 1;
    if (P.cam === 1) {
      const s = v.seatWorld(new V3());
      cam.position.copy(s);
      if (v.m.plane || v.m.heli) { camQ.copy(b.q).multiply(new Q().setFromEuler(new THREE.Euler(-P.camPitch * 0.5, Math.PI + P.camYaw, 0, 'YXZ'))); cam.quaternion.copy(camQ); }
      else cam.rotation.set(-P.camPitch * 0.5 - 0.05, yawV + Math.PI + P.camYaw, 0, 'YXZ');
    } else {
      const size = Math.max(v.m.g.sz, v.m.g.sx) * v.m.vs;
      const dist = 3 + size * 1.25, yaw = yawV + P.camYaw, pitch = P.camPitch;
      const raw = b.pos.clone(); raw.y += size * 0.25 + 0.8;
      if (!camTgtOK || camTgt.distanceTo(raw) > 30) camTgt.copy(raw); else { camTgt.x = raw.x; camTgt.z = raw.z; camTgt.y += (raw.y - camTgt.y) * Math.min(1, dt * 8); }
      camTgtOK = true; const tgt = camTgt.clone();
      const off = new V3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch) - 0.15, Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(-dist);
      let want = tgt.clone().add(off);
      // Kamera nicht in Wände
      const dir = want.clone().sub(tgt), L = dir.length(); dir.normalize();
      const hit = G.rayVox(tgt, dir, L); if (hit) want = tgt.clone().addScaledVector(dir, Math.max(1, hit.t - 0.3));
      // Kamera ist hinter dem Fahrzeug relativ zu dessen Bewegung; schnelle Flieger nicht hinterherhinken lassen
      cam.position.addScaledVector(b.v, dt);
      cam.position.lerp(want, Math.min(1, dt * 8));
      cam.lookAt(tgt);
      if (!touch && !locked) { } // Kamera folgt Fahrzeug
      if (!v.turret && !v.m.digger) P.camYaw *= 1 - Math.min(1, dt * (Math.abs(lx) > 0 ? 0 : 0.6));
    }
  }
  if (shakeAmt > 0.001) { cam.position.x += (Math.random() - .5) * shakeAmt; cam.position.y += (Math.random() - .5) * shakeAmt; cam.position.z += (Math.random() - .5) * shakeAmt; shakeAmt *= Math.max(0, 1 - dt * 6); }
  cam.updateMatrixWorld();
  // Waffe zeichnen
  viewGun.visible = !P.vehicle && !P.dead;
}
// Waffe in der Hand
const gunScene = new THREE.Group();
const viewGun = new THREE.Group(); G.camera.add(viewGun); G.scene.add(G.camera);
const gunMeshes = {};
function mkGun(parts) { const g = new THREE.Group(); for (const [w, h, d, x, y, z, c] of parts) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: c })); m.position.set(x, y, z); g.add(m); } return g; }
gunMeshes.hammer = mkGun([[0.04, 0.04, 0.55, 0, 0, -0.2, 0x6b4a2a], [0.16, 0.09, 0.09, 0, 0.02, -0.48, 0x555a60]]);
gunMeshes.pistol = mkGun([[0.04, 0.06, 0.2, 0, 0, -0.1, 0x1a1a1e], [0.035, 0.1, 0.05, 0, -0.06, -0.02, 0x1a1a1e]]);
gunMeshes.rifle = mkGun([[0.05, 0.07, 0.6, 0, 0, -0.25, 0x23272b], [0.04, 0.12, 0.05, 0, -0.08, -0.15, 0x23272b], [0.04, 0.06, 0.2, 0, -0.01, 0.08, 0x5a4a32]]);
gunMeshes.shotgun = mkGun([[0.05, 0.05, 0.7, 0, 0, -0.3, 0x2a2a2e], [0.05, 0.08, 0.25, 0, -0.03, 0.05, 0x6b4a2a]]);
gunMeshes.rocket = mkGun([[0.12, 0.12, 0.9, 0.02, 0.02, -0.3, 0x4a5a32], [0.04, 0.1, 0.05, 0, -0.1, -0.15, 0x222222]]);
gunMeshes.grenade = mkGun([[0.08, 0.1, 0.08, 0, 0, -0.15, 0x334422]]);
gunMeshes.c4 = mkGun([[0.16, 0.06, 0.12, 0, 0, -0.18, 0xc8b070], [0.03, 0.03, 0.03, 0.05, 0.04, -0.18, 0xff2020]]);
gunMeshes.mega = mkGun([[0.2, 0.2, 0.28, 0, 0, -0.25, 0xffcc00], [0.21, 0.04, 0.29, 0, 0.05, -0.25, 0x111111]]);
gunMeshes.flame = mkGun([[0.07, 0.07, 0.55, 0, 0, -0.25, 0x8a2020], [0.12, 0.2, 0.12, 0, -0.08, 0.05, 0xc03030]]);
gunMeshes.grab = mkGun([[0.1, 0.1, 0.35, 0, 0, -0.18, 0x3a6ab0], [0.16, 0.16, 0.04, 0, 0, -0.38, 0x30b0d0]]);
gunMeshes.rope = mkGun([[0.12, 0.12, 0.12, 0, 0, -0.18, 0x8a6a3a]]);
for (const k in gunMeshes) { gunMeshes[k].position.set(0.22, -0.2, -0.1); gunMeshes[k].visible = false; viewGun.add(gunMeshes[k]); }
let gunKick = 0;
function updateGun(dt) {
  for (const k in gunMeshes) gunMeshes[k].visible = k === TOOLS[tool].id;
  const g = gunMeshes[TOOLS[tool].id];
  gunKick = Math.max(0, gunKick - dt * 6);
  const sw = Math.sin(P.bob * 3) * 0.01;
  g.position.set(0.22 + sw, -0.2 + Math.abs(sw) * 0.5, -0.1 + gunKick * 0.12);
  g.rotation.x = gunKick * 0.4 + (TOOLS[tool].id === 'hammer' ? gunKick * 1.5 : 0);
}

// ---------- HUD ----------
let msgT = 0;
function msg(t, d) { $('msg').textContent = t; $('msg').style.opacity = 1; msgT = d || 2; }
G.msg = msg;
let redT = 0; function flashRed(a) { redT = Math.max(redT, a); }
const mapC = $('mini').getContext('2d');
let mapT = 0, bigMap = false;
function drawMini(dt) {
  mapT -= dt; if (mapT > 0) return; mapT = 0.15;
  const c = mapC, W = c.canvas.width, Hh = c.canvas.height;
  const scale = bigMap ? Math.min(W, Hh) / 768 : 1.1; // px pro Meter
  const cx = bigMap ? 384 : P.pos.x, cz = bigMap ? 384 : P.pos.z;
  c.fillStyle = '#284a5e'; c.fillRect(0, 0, W, Hh);
  c.save(); c.translate(W / 2, Hh / 2); c.scale(scale, scale); c.translate(-cx, -cz);
  c.imageSmoothingEnabled = false; c.drawImage(G.mapCan, 0, 0, 768, 768);
  c.fillStyle = 'rgba(40,40,50,0.55)'; for (const b of G.buildings) { if (!bigMap && (Math.abs(b.x0 * VS - cx) > 140 || Math.abs(b.z0 * VS - cz) > 140)) continue; c.fillRect(b.x0 * VS, b.z0 * VS, b.w * VS, b.d * VS); }
  for (const v of G.vehicles) { c.fillStyle = v.flying ? '#fff' : v.type === 'police' ? '#36f' : v.dead ? '#222' : '#ffd23c'; const s = v.flying ? 4 : 2.5; c.fillRect(v.body.pos.x - s / 2, v.body.pos.z - s / 2, s, s); }
  for (const p of G.peds) if (p.hostile) { c.fillStyle = '#f33'; c.fillRect(p.pos.x - 1.5, p.pos.z - 1.5, 3, 3); }
  for (const t of G.trafos) if (!t.alive) { c.fillStyle = '#f80'; c.fillRect(t.x * VS - 3, t.z * VS - 3, 6, 6); }
  c.restore();
  // Spielerpfeil
  const pp = P.vehicle ? P.vehicle.body.pos : P.pos; const yaw = P.vehicle ? Math.atan2(P.vehicle.fwd.x, P.vehicle.fwd.z) : Math.atan2(-Math.sin(P.yaw), -Math.cos(P.yaw));
  const sx = W / 2 + (pp.x - cx) * scale, sy = Hh / 2 + (pp.z - cz) * scale;
  c.save(); c.translate(sx, sy); c.rotate(-yaw + Math.PI); c.fillStyle = '#ff2a2a'; c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(0, -8); c.lineTo(5.5, 6); c.lineTo(0, 3); c.lineTo(-5.5, 6); c.closePath(); c.fill(); c.stroke(); c.restore();
  if (bigMap) { c.fillStyle = '#fff'; c.font = '14px system-ui'; c.fillText('Tippe auf die Karte zum Teleportieren', 10, 20); }
}
function toggleMap() {
  bigMap = !bigMap; const m = $('mini');
  m.classList.toggle('big', bigMap);
  if (bigMap) { m.width = Math.min(innerWidth, innerHeight) - 40; m.height = m.width; } else { m.width = 150; m.height = 150; }
  mapT = 0;
}
$('mini').addEventListener('click', (e) => {
  if (!bigMap) { toggleMap(); return; }
  const r = e.target.getBoundingClientRect(), W = e.target.width, scale = W / 768;
  const x = (e.clientX - r.left - W / 2) / scale + 384, z = (e.clientY - r.top - W / 2) / scale + 384;
  if (x > 0 && z > 0 && x < 768 && z < 768) { if (P.vehicle) G.exitVehicle(true); const gy = G.groundY(Math.floor(x / VS), Math.floor(z / VS), G.H - 1); P.pos.set(x, gy * VS + 0.1, z); P.vel.set(0, 0, 0); msg('Teleportiert', 1); }
  toggleMap();
});
let fpsA = 60, hudT = 0;
function hud(dt) {
  hudT -= dt;
  if (msgT > 0) { msgT -= dt; if (msgT <= 0) $('msg').style.opacity = 0; }
  redT = Math.max(0, redT - dt * 1.5); $('red').style.opacity = redT;
  if (hudT > 0) return; hudT = 0.12;
  $('hpbar').style.width = Math.max(0, P.hp) + '%';
  $('money').textContent = '$ ' + G.money;
  const w = Math.ceil(G.wanted - 0.05);
  $('stars').innerHTML = '★'.repeat(w).padEnd(5, '☆').split('').map((s, i) => `<span class="${i < w ? 'on' : ''}">★</span>`).join('');
  const t = G.world.time, hh = Math.floor(t), mm = Math.floor((t - hh) * 60);
  $('clock').textContent = String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0') + ' · ' + G.world.weather[0].toUpperCase() + G.world.weather.slice(1);
  $('tname').textContent = P.vehicle ? P.vehicle.m.name : TOOLS[tool].name;
  $('hint').textContent = contextHint();
  const v = P.vehicle;
  if (v) {
    const sp = Math.abs(v.body.v.length() * 3.6) | 0;
    let s = sp + ' km/h';
    if (v.m.plane || v.m.heli) s += ' · Höhe ' + Math.max(0, Math.round(v.body.pos.y - GY * VS)) + ' m' + (v.m.plane ? ' · Schub ' + Math.round(v.throttle * 100) + '%' : '');
    s += ' · ' + Math.max(0, Math.round(v.hp)) + '%';
    $('vhud').textContent = s; $('vhud').style.display = 'block';
  } else $('vhud').style.display = 'none';
  $('elev').style.display = currentElevator && !P.vehicle ? 'flex' : 'none';
  if (currentElevator) $('elevN').textContent = Math.round((currentElevator.target - GY - 1) / 12);
  $('bBoom').style.display = projs.some(p => p.type === 'c4') ? 'flex' : 'none';
  if (showFps) $('fps').textContent = Math.round(fpsA) + ' FPS · ' + G.bodies.length + ' Körper · ' + G.debrisCount() + ' Trümmer · ' + G.fires.length + ' Feuer · Chunks ' + G.chunkQueueLen();
  updateButtons();
}

// ---------- Menü ----------
let menuOpen = false, showFps = false;
function toggleMenu() {
  menuOpen = !menuOpen; $('menu').style.display = menuOpen ? 'flex' : 'none';
  if (menuOpen) { [...$('mQual').children].forEach((c, k) => c.classList.toggle('sel', k === G.quality)); [...$('mWeather').children].forEach(c => c.classList.toggle('sel', c.textContent.toLowerCase() === G.world.weather)); }
  if (menuOpen && locked) document.exitPointerLock();
}
$('bMenu').addEventListener('click', toggleMenu);
$('mClose').addEventListener('click', toggleMenu);
function buildMenu() {
  const q = $('mQual'); q.innerHTML = '';
  ['Niedrig', 'Mittel', 'Hoch'].forEach((n, i) => { const b = document.createElement('button'); b.textContent = n; b.onclick = () => { G.setQuality(i); autoQ = false; [...q.children].forEach((c, k) => c.classList.toggle('sel', k === i)); }; q.appendChild(b); });
  const w = $('mWeather'); w.innerHTML = '';
  Object.keys(G.WEATHER).forEach((n) => { const b = document.createElement('button'); b.textContent = n[0].toUpperCase() + n.slice(1); b.onclick = () => { G.setWeather(n); [...w.children].forEach(c => c.classList.toggle('sel', c === b)); }; w.appendChild(b); });
  const t = $('mTime'); t.innerHTML = '';
  [['Morgen', 7], ['Mittag', 12.5], ['Abend', 19], ['Nacht', 23]].forEach(([n, h]) => { const b = document.createElement('button'); b.textContent = n; b.onclick = () => { G.world.time = h; }; t.appendChild(b); });
  const ts = document.createElement('button'); ts.textContent = 'Zeit läuft'; ts.className = 'sel'; ts.onclick = () => { G.world.timeSpeed = G.world.timeSpeed ? 0 : 1; ts.textContent = G.world.timeSpeed ? 'Zeit läuft' : 'Zeit angehalten'; ts.classList.toggle('sel', !!G.world.timeSpeed); }; t.appendChild(ts);
  const vs = $('mVeh'); vs.innerHTML = '';
  const names = { sedan: 'Limousine', sports: 'Sportwagen', suv: 'Geländewagen', van: 'Transporter', police: 'Polizei', truck: 'LKW', bus: 'Bus', firetruck: 'Feuerwehr', bike: 'Motorrad', tank: 'Panzer', excavator: 'Bagger', heli: 'Hubschrauber', prop: 'Propellerflugzeug', airliner: 'Passagierjet' };
  G.vehicleTypes.forEach((ty) => { const b = document.createElement('button'); b.textContent = names[ty] || ty; b.onclick = () => spawnHere(ty); vs.appendChild(b); });
  const air = $('mAir'); air.innerHTML = '';
  [['✈ Jet auf Startbahn', 'airliner', false], ['✈ Propellerflugzeug auf Startbahn', 'prop', false], ['✈ Jet in der Luft', 'airliner', true], ['✈ Propeller in der Luft', 'prop', true], ['🚁 Hubschrauber am Flughafen', 'heli', false]].forEach(([n, ty, inAir]) => { const b = document.createElement('button'); b.textContent = n; b.onclick = () => { toggleMenu(); launchAir(ty, inAir); }; air.appendChild(b); });
  const pr = $('mProps'); pr.innerHTML = '';
  [['Kiste', 'crate'], ['Fass (explosiv)', 'barrel'], ['Container', 'dumpster'], ['Bank', 'bench'], ['Pylon', 'cone']].forEach(([n, ty]) => { const b = document.createElement('button'); b.textContent = n; b.onclick = () => { const d = aimDir(); const p = eye().addScaledVector(d, 4); G.spawnProp(ty, p.x, p.y, p.z, P.yaw).wake(); toggleMenu(); }; pr.appendChild(b); });
  $('mFps').onclick = () => { showFps = !showFps; $('fps').style.display = showFps ? 'block' : 'none'; $('mFps').classList.toggle('sel', showFps); };
  $('mHeal').onclick = () => { P.hp = 100; G.wanted = 0; for (const p of G.peds.slice()) if (p.cop) p.remove(); toggleMenu(); };
}
// Flugzeug direkt startklar: auf der Startbahn (Westende, Richtung Osten) oder schon in der Luft
function launchAir(ty, inAir) {
  if (P.vehicle) G.exitVehicle(true);
  const heli = ty === 'heli';
  const x = heli ? 600 : 545, z = heli ? 150 : 107.5;
  // KI-Flieger/Fahrzeuge auf der Startbahn wegräumen
  for (const v of G.vehicles.slice()) if (v.body.pos.distanceTo(new V3(x, v.body.pos.y, z)) < (ty === 'airliner' ? 75 : 40) && !inAir) { if (v.ai && v.ai.remove) v.ai.remove(); v.body.remove(); }
  const gy = G.groundY(Math.floor(x / VS), Math.floor(z / VS), GY + 40) * VS;
  const y = inAir ? gy + 260 : gy + 0.4;
  const v = new G.Vehicle(ty, x, y, z, heli ? 0 : Math.PI / 2);
  P.pos.set(x, y, z);
  enterVehicle(v); v.axes();
  if (inAir) { v.throttle = 0.85; v.body.v.copy(v.fwd).multiplyScalar(ty === 'airliner' ? 72 : 42); if (heli) v.body.v.set(0, 0, 0); }
  else if (v.m.plane) v.throttle = 0;
  P.cam = 0; camTgtOK = false;
  const up = touch ? '▲' : 'Shift', dn = touch ? '▼' : 'Strg';
  msg(heli ? up + ' = steigen, ' + dn + ' = sinken, ' + (touch ? 'Joystick hoch/runter = vor/zurück, links/rechts = drehen' : 'W/S = vor/zurück, A/D = drehen, Leertaste+A/D = seitlich') : inAir ? 'In der Luft! Vor/Zurück = Nase runter/hoch, Links/Rechts = rollen, ' + up + '/' + dn + ' = Schub' : 'Startbahn: ' + up + ' halten = Vollgas, ab ' + (ty === 'airliner' ? '~200' : '~100') + ' km/h ZURÜCK ziehen = abheben', 6);
}
function spawnHere(ty) {
  const d = new V3(-Math.sin(P.yaw), 0, -Math.cos(P.yaw));
  const big = ty === 'airliner' ? 30 : ty === 'prop' ? 12 : ty === 'heli' || ty === 'bus' ? 9 : ty === 'tank' || ty === 'truck' || ty === 'firetruck' || ty === 'excavator' ? 7 : 3.2;
  const p = P.pos.clone().addScaledVector(d, big);
  const gy = G.groundY(Math.floor(p.x / VS), Math.floor(p.z / VS), Math.floor((p.y + 30) / VS));
  const v = new G.Vehicle(ty, p.x, gy * VS + 0.3, p.z, P.yaw + Math.PI / 2);
  for (let i = 0; i < 4; i++) { const dd = boxDist(v) - 1.2; v.body.pos.addScaledVector(d, -dd); }
  v.body.wake(); toggleMenu(); msg(v.m.name + ' erschienen', 1.5);
}

// ---------- Ton ----------
let AC = null, master = null;
const bufs = {};
function noiseBuf(len, shape) { const b = AC.createBuffer(1, AC.sampleRate * len, AC.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) { const t = i / d.length; d[i] = (Math.random() * 2 - 1) * shape(t); } return b; }
function initAudio() {
  if (AC) return;
  try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
  master = AC.createGain(); master.gain.value = 0.8; master.connect(AC.destination);
  bufs.shot = noiseBuf(0.25, t => Math.pow(1 - t, 6)); bufs.rifle = noiseBuf(0.15, t => Math.pow(1 - t, 5)); bufs.shotgun = noiseBuf(0.45, t => Math.pow(1 - t, 4));
  bufs.boom = noiseBuf(2.2, t => Math.pow(1 - t, 2.2)); bufs.glass = noiseBuf(0.6, t => Math.pow(1 - t, 3) * (Math.random() < 0.3 ? 1 : 0.2));
  bufs.crash = noiseBuf(0.5, t => Math.pow(1 - t, 3)); bufs.collapse = noiseBuf(3.5, t => Math.pow(1 - t, 1.2) * (0.5 + 0.5 * Math.sin(t * 40)));
  bufs.hit = noiseBuf(0.18, t => Math.pow(1 - t, 3)); bufs.thunder = noiseBuf(4, t => Math.pow(1 - t, 1.5) * (0.4 + 0.6 * Math.abs(Math.sin(t * 9))));
  bufs.swing = noiseBuf(0.2, t => Math.sin(t * Math.PI) * 0.5); bufs.click = noiseBuf(0.05, t => 1 - t); bufs.launch = noiseBuf(0.8, t => Math.pow(1 - t, 2)); bufs.door = noiseBuf(0.3, t => Math.pow(1 - t, 2) * 0.5);
  bufs.rain = noiseBuf(2, () => 0.5);
  // Schleifen
  eng.osc = AC.createOscillator(); eng.osc.type = 'sawtooth'; eng.f = AC.createBiquadFilter(); eng.f.type = 'lowpass'; eng.f.frequency.value = 600; eng.g = AC.createGain(); eng.g.gain.value = 0;
  eng.osc.connect(eng.f); eng.f.connect(eng.g); eng.g.connect(master); eng.osc.start();
  rainS.src = AC.createBufferSource(); rainS.src.buffer = bufs.rain; rainS.src.loop = true; rainS.f = AC.createBiquadFilter(); rainS.f.type = 'highpass'; rainS.f.frequency.value = 1200; rainS.g = AC.createGain(); rainS.g.gain.value = 0; rainS.src.connect(rainS.f); rainS.f.connect(rainS.g); rainS.g.connect(master); rainS.src.start();
  siren.osc = AC.createOscillator(); siren.osc.type = 'square'; siren.g = AC.createGain(); siren.g.gain.value = 0; const sf = AC.createBiquadFilter(); sf.frequency.value = 1500; siren.osc.connect(sf); sf.connect(siren.g); siren.g.connect(master); siren.osc.start();
}
const eng = {}, rainS = {}, siren = {};
const SND = { shot: [2500, 0.7], rifle: [3000, 0.5], shotgun: [1800, 1], boom: [500, 1.3], glass: [8000, 0.5], crash: [900, 0.8], collapse: [300, 1.2], hit: [700, 0.6], thunder: [250, 1.4], swing: [1200, 0.3], click: [3000, 0.3], launch: [1000, 0.7], door: [600, 0.5] };
G.sound = function (type, pos, vol) {
  if (!AC || !bufs[type] && type !== 'horn') return;
  const d = pos ? pos.distanceTo(G.camera.position) : 0;
  const g = (vol || 1) / (1 + d / 18);
  if (g < 0.02) return;
  if (type === 'horn') { const o = AC.createOscillator(), gg = AC.createGain(); o.type = 'square'; o.frequency.value = 330; gg.gain.value = 0.15 * g; o.connect(gg); gg.connect(master); o.start(); o.stop(AC.currentTime + 0.35); return; }
  const s = AC.createBufferSource(); s.buffer = bufs[type]; s.playbackRate.value = 0.85 + Math.random() * 0.3;
  const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = SND[type][0] / (1 + d / 120);
  const gg = AC.createGain(); gg.gain.value = g * SND[type][1];
  let node = gg;
  if (AC.createStereoPanner && pos) { const pn = AC.createStereoPanner(); const rel = pos.clone().sub(G.camera.position); const right = new V3(1, 0, 0).applyQuaternion(G.camera.quaternion); pn.pan.value = THREE.MathUtils.clamp(rel.normalize().dot(right), -1, 1) * 0.7; gg.connect(pn); node = pn; }
  s.connect(f); f.connect(gg); node.connect(master); s.start();
};
const sfx = { engine(v) { if (!AC) return; eng.g.gain.setTargetAtTime(v, AC.currentTime, 0.1); } };
function updateAudio(dt) {
  if (!AC) return;
  const v = P.vehicle;
  if (v) {
    const sp = v.body.v.length();
    if (v.m.heli) { eng.osc.frequency.setTargetAtTime(25 + (v.rotorSpeed || 0) * 18, AC.currentTime, 0.1); eng.f.frequency.value = 300; sfx.engine(0.25 * (v.rotorSpeed || 0)); }
    else if (v.m.plane) { eng.osc.frequency.setTargetAtTime(60 + v.throttle * 120, AC.currentTime, 0.1); eng.f.frequency.value = 900; sfx.engine(0.08 + v.throttle * 0.15); }
    else { const rpm = 40 + (sp % 14) * 9 + Math.abs(v.inp.thr) * 25; eng.osc.frequency.setTargetAtTime(rpm * (v.type === 'tank' ? 0.6 : 1), AC.currentTime, 0.05); eng.f.frequency.value = 500; sfx.engine(v.dead ? 0 : 0.12 + Math.abs(v.inp.thr) * 0.06); }
  } else sfx.engine(0);
  rainS.g.gain.setTargetAtTime((G.rainAmount || 0) * 0.25, AC.currentTime, 0.5);
  // Sirenen in der Nähe
  let sd = 1e9; for (const c of G.vehicles) if (c.siren && !c.dead) sd = Math.min(sd, c.body.pos.distanceTo(G.camera.position));
  siren.g.gain.setTargetAtTime(sd < 150 ? 0.05 / (1 + sd / 30) : 0, AC.currentTime, 0.2);
  siren.osc.frequency.value = 650 + Math.sin(performance.now() / 250) * 200;
}

// ---------- Hauptschleife ----------
let started = false, last = performance.now(), lowT = 0, autoQ = true;
function gatherInput() {
  let fx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + joy.x;
  let fy = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - joy.y;
  inp.fx = THREE.MathUtils.clamp(fx, -1, 1); inp.fy = THREE.MathUtils.clamp(fy, -1, 1);
  inp.jump = !!(keys.Space || inp.jumpT);
  if (!touch) P.sprint = !!(keys.ShiftLeft || keys.ShiftRight);
  inp.up = (keys.ShiftLeft || keys.KeyR ? 1 : 0) - (keys.ControlLeft || keys.KeyC ? 1 : 0) + (inp.upT || 0);
  const v = P.vehicle;
  if (v) {
    const I = v.inp;
    // Fahrzeug-Achsen: lokales +x ist aus Fahrersicht links
    if (v.m.plane) { I.pitch = inp.fy; I.roll = -inp.fx; I.steer = -inp.fx; I.yaw = inp.jump ? -inp.fx : 0; I.up = inp.up; I.brake = 0; I.thr = 0; }
    else if (v.m.heli) { I.pitch = inp.fy; I.yaw = inp.fx; I.roll = inp.jump ? -inp.fx : 0; if (inp.jump) I.yaw = 0; I.up = inp.up; }
    else { I.thr = inp.fy; I.steer = -inp.fx; I.hand = inp.jump ? 1 : 0; I.brake = 0; const sp = v.speed(); if (inp.fy < 0 && sp > 1) { I.brake = 1; I.thr = 0; } if (inp.fy > 0 && sp < -1) { I.brake = 1; I.thr = 0; } }
  }
}
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.066, (now - last) / 1000); last = now;
  fpsA += (1 / Math.max(dt, 1e-3) - fpsA) * 0.05;
  if (started && !menuOpen && G.quality > 0 && autoQ) { lowT = fpsA < 22 ? lowT + dt : 0; if (lowT > 6) { lowT = 0; G.setQuality(G.quality - 1); msg('Grafik automatisch reduziert', 2); } }
  if (!started) { G.updateWorld(dt * 0.2); G.updateCameraFX(dt); G.renderer.render(G.scene, G.camera); return; }
  if (menuOpen) dt = 0;
  gatherInput();
  fireCD -= dt;
  if (!P.vehicle && !P.dead && inp.fire && fireCD <= 0 && !menuOpen) { fireCD = TOOLS[tool].rate; useTool(); gunKick = 1; if (!TOOLS[tool].auto && TOOLS[tool].id !== 'flame') inp.fire = touch ? inp.fire : false; }
  if (P.vehicle && !menuOpen) vehicleFire(dt);
  if (dt > 0) {
    updatePlayer(dt); grabUpdate(dt);
    // Physik in Teilschritten (<= 1/50 s), damit Fahrzeuge auch bei niedriger FPS stabil bleiben
    const nSub = Math.min(3, Math.ceil(dt / 0.021)), hs = dt / nSub;
    for (let i = 0; i < nSub; i++) { G.stepBodies(hs); G.updateVehicles(hs); }
    G.updateLife(dt); updateBurning(dt);
    updateProjs(dt); G.updateRopes(dt); G.updateFires(dt); G.updateChain(dt); G.updateIntegrity(); G.updateProps();
    G.updateDebris(dt); G.updateFX(dt); updateElevators(dt); updatePower(dt);
    for (let i = tracers.length - 1; i >= 0; i--) { tracers[i].t -= dt; if (tracers[i].t <= 0) { G.scene.remove(tracers[i].l); tracers[i].l.geometry.dispose(); tracers.splice(i, 1); } }
    if (P.hp < 100 && !P.dead) P.hp = Math.min(100, P.hp + dt * 1.5);
  }
  if (P.vehicle) { P.pos.copy(P.vehicle.body.pos); }
  const cp = P.vehicle ? P.vehicle.body.pos : P.pos;
  G.updateChunks(cp.x, cp.z, dt); G.updateLOD(dt);
  G.updateWorld(dt);
  updateCamera(dt); updateGun(dt);
  G.updateCameraFX(dt);
  hud(dt); drawMini(dt); updateAudio(dt);
  G.renderer.render(G.scene, G.camera);
}
// ---------- Start ----------
function preload(done) {
  const cp = P.pos; let total = 0;
  const step = () => {
    G.updateChunks(cp.x, cp.z, 0.016); const left = G.chunksNear(cp.x, cp.z, 36);
    total = Math.max(total, left);
    const pct = total ? Math.round(100 * (1 - left / total)) : 100;
    $('load').textContent = 'Stadt wird gebaut … ' + pct + '%';
    G.camera.position.set(cp.x, cp.y + EYE, cp.z); G.camera.rotation.set(0, P.yaw, 0, 'YXZ'); G.updateLOD(1); G.updateWorld(0.016); G.updateCameraFX(0.016);
    G.renderer.render(G.scene, G.camera);
    if (left > 0) requestAnimationFrame(step); else done();
  };
  step();
}
function init() {
  G.setQuality(touch ? 1 : 2);
  if (touch) { G.trafficTarget = 18; G.pedTarget = 30; }
  $('ctrl').innerHTML = touch
    ? 'Links: Joystick · Rechts wischen: umsehen · FEUER · AKTION (einsteigen, Türen) · Werkzeuge unten antippen · ☰ Menü: Wetter, Zeit, Fahrzeuge'
    : 'WASD laufen/fahren · Maus umsehen · Klick: benutzen · Leertaste: springen/Handbremse · Shift: sprinten/Gas (Flugzeug) · Strg: runter · E: einsteigen/Tür · V: Kamera · G: Sprengladung zünden · 1–0: Werkzeuge · M: Karte · R/T: Aufzug · Esc: Menü';
  buildToolbar(); buildMenu();
  if (touch) setupTouch();
  G.CM.budget = 40;
  // Bodenhöhe am Start
  P.pos.y = safeSpot(P.pos);
  requestAnimationFrame(frame);
  preload(() => {
    G.CM.budget = G.quality === 2 ? 9 : 6;
    $('load').textContent = ''; $('go').style.display = 'inline-block';
    G.initLife();
  });
  $('go').onclick = () => {
    initAudio(); if (AC && AC.state === 'suspended') AC.resume();
    $('start').style.display = 'none'; started = true;
    if (!touch) tryLock();
    try { if (touch && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => { }); } catch (e) { }
    msg('Willkommen in Würfel-Stadt', 2.5);
  };
}
G.debugStart = () => { $('start').style.display = 'none'; started = true; };
G.dbg = { launchAir, nearestVehicle, useAction, enterVehicle, setTool };
window.addEventListener('error', (e) => { const el = $('err'); el.style.display = 'block'; el.textContent += (e.message || e) + ' @' + (e.lineno || '') + '\n'; });
init();
})();
