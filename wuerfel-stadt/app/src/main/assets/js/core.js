// Würfel-Stadt – Kern: Palette, Stadtplan, Weltgenerator, Voxel-Zugriff
'use strict';
(function () {
const G = window.G = {};
const VS = 0.25, CS = 32, WX = 3072, WZ = 3072, H = 448, NCX = 96, NCZ = 96, NCY = 14, GY = 16, WL = 13;
Object.assign(G, { VS, CS, WX, WZ, H, NCX, NCZ, NCY, GY, WL });

// ---------- Palette ----------
const PAL = new Array(256).fill(0xff00ff), FLG = new Uint8Array(256);
const F = { GLASS: 1, EMIT: 2, FLAM: 4, EXPL: 8, HARD: 16, SOFT: 32, METAL: 64 };
const B = {}; let nid = 1;
function def(n, c, f) { B[n] = nid; PAL[nid] = c; FLG[nid] = f || 0; nid++; }
def('BED', 0x2b2b2b, F.HARD); def('DIRT', 0x6b5236, F.SOFT); def('MUD', 0x4a4a3a, F.SOFT); def('ASPH', 0x3a3a3f); def('LINEW', 0xe9e9e0); def('LINEY', 0xe6b422);
def('WALK', 0xa8a69e); def('CURB', 0xc8c7bf); def('GRASS', 0x4e8f36, F.SOFT); def('CONC', 0xaaa69d); def('CONCD', 0x7d7b76); def('BRICK', 0x9a4b36); def('BRICK2', 0x7a3a2c);
def('PLAST', 0xddd3bc, F.SOFT); def('PLAST2', 0xbfd0d8, F.SOFT); def('PLAST3', 0xe7c9a0, F.SOFT); def('GLASS', 0xa8dcff, F.GLASS); def('GLASSD', 0x4d7590, F.GLASS); def('GLASSG', 0x6fa89a, F.GLASS);
def('METAL', 0x8a9099, F.METAL); def('METALD', 0x4e545c, F.METAL); def('ROOFT', 0xa23a2a); def('ROOFG', 0x5a5e64); def('WOOD', 0x9a6a3a, F.FLAM | F.SOFT); def('TRUNK', 0x5e3e22, F.FLAM | F.SOFT);
def('LEAF', 0x3f8a32, F.FLAM | F.SOFT); def('LEAF2', 0x2f7028, F.FLAM | F.SOFT); def('FLOOR', 0x8c8070); def('CARPET', 0x5a6a8a, F.FLAM | F.SOFT); def('DRY', 0xe8e6df, F.SOFT); def('LIGHT', 0xfff6d8, F.EMIT);
def('LAMP', 0xffe9a8, F.EMIT); def('BLOOD', 0x7a0a0a); def('BLOOD2', 0x560404); def('RED', 0xc02020); def('BLUE', 0x2346a8); def('WHITE', 0xf0f0f0); def('YEL', 0xf0c020); def('ORNG', 0xe07020); def('GREEN', 0x2a8a3a);
def('SAND', 0xd8c890, F.SOFT); def('RUNW', 0x46464a); def('C1', 0xb83a2a, F.METAL); def('C2', 0x2a5ab0, F.METAL); def('C3', 0x2a8a4a, F.METAL); def('C4', 0xd08a2a, F.METAL); def('C5', 0x8a8a8a, F.METAL); def('C6', 0xe8e8e8, F.METAL);
def('FUEL', 0xd02a2a, F.EXPL | F.METAL); def('TRAFO', 0x5f6e45, F.METAL); def('BURNT', 0x1e1c1a); def('DOOR', 0x6a4a2a, F.FLAM | F.SOFT); def('SOFA', 0x8a3a3a, F.FLAM | F.SOFT); def('SHELF', 0x6e5a48, F.FLAM | F.SOFT);
def('SCREEN', 0x15181c); def('STEEL', 0xb0702a, F.METAL); def('SCAFF', 0xd0b040, F.METAL); def('CHIM', 0x6a5a50); def('PINK', 0xd040a0); def('CYAN', 0x30b0d0); def('TL', 0x1e1e1e, F.METAL); def('TILE', 0xe2e2de);
def('GRAVEL', 0x8f8a80, F.SOFT); def('HELI', 0x3a3a3e); def('BOOK1', 0x8a2a2a, F.FLAM | F.SOFT); def('BOOK2', 0x2a4a8a, F.FLAM | F.SOFT); def('BOOK3', 0x2a6a3a, F.FLAM | F.SOFT); def('BEDW', 0xe0e0f0, F.FLAM | F.SOFT);
def('HULL', 0x30343c, F.METAL); def('HULLR', 0x8a2020, F.METAL); def('PILLAR', 0xb8b5ad); def('BEIGE', 0xd8c8a0); def('SKIN', 0xf1c27d); def('BLACK', 0x15151a); def('TIRE', 0x1a1a1a); def('ORGAN', 0xc86a7a); def('BONE', 0xeeeedd);
def('SKIN2', 0xc68642); def('SKIN3', 0x8d5524); def('HAIR', 0x2a1a10); def('HAIR2', 0x8a5a2a); def('RLIGHT', 0xff2a2a, F.EMIT); def('BLIGHT', 0x2a5aff, F.EMIT);
const PAINTS = [0xc0281e, 0x1e50b4, 0xeeeeee, 0x18181c, 0xf0c020, 0x2a8a3a, 0xa0a6ae, 0xe07020, 0x1a2a5a, 0x6a3a1a, 0x8a1a5a, 0x30b0b0];
const PAINT0 = nid; PAINTS.forEach((c, i) => def('P' + i, c, F.METAL));
const SHIRTS = [0xd03030, 0x30a050, 0x3050d0, 0xe0c030, 0x9040b0, 0xf4f4f4, 0x222226, 0xe07020, 0x40a0c0, 0xc06080];
const SHIRT0 = nid; SHIRTS.forEach((c, i) => def('S' + i, c, F.SOFT | F.FLAM));
const PANTS = [0x2a3a6a, 0x333338, 0x6a5a3a, 0x4a4a52, 0x1d2a50];
const PANT0 = nid; PANTS.forEach((c, i) => def('T' + i, c, F.SOFT | F.FLAM));
Object.assign(G, { PAL, FLG, F, B, PAINT0, NPAINT: PAINTS.length, SHIRT0, NSHIRT: SHIRTS.length, PANT0, NPANT: PANTS.length });

// ---------- Zufall ----------
function hash3(x, y, z) { let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 1274126177)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function rng(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }
G.hash3 = hash3; G.rng = rng;

// ---------- Stadtplan ----------
const T = { GRASS: 0, ROAD: 1, WALK: 2, WATER: 3, APRON: 4, PLAZA: 5, GRAVEL: 6, QUAY: 7, SAND: 8, YARD: 9 };
const TER = new Uint8Array(WX * WZ);
G.T = T; G.TER = TER;
function paint(x0, z0, x1, z1, t) {
  x0 = Math.max(0, x0 | 0); z0 = Math.max(0, z0 | 0); x1 = Math.min(WX, x1 | 0); z1 = Math.min(WZ, z1 | 0);
  for (let z = z0; z < z1; z++) TER.fill(t, z * WX + x0, z * WX + x1);
}
const RIV0 = 1792, RIV1 = 1840;
G.RIV0 = RIV0; G.RIV1 = RIV1;
function rowExists(k, x) { if (k < 0 || k > 11) return false; if (k === 7) return false; if (k <= 3 && x >= 2108) return false; if (k >= 4 && x >= 2620) return false; return true; }
function colExists(k, z) { if (k < 0 || k > 10) return false; if (k * 256 >= 2108 && z < 1012) return false; return true; }
G.rowExists = rowExists; G.colExists = colExists;
function inRoadRow(x, z) { return (z & 255) < 48 && rowExists(z >> 8, x); }
function inRoadCol(x, z) { return (x & 255) < 48 && colExists(x >> 8, z); }
G.inRoadRow = inRoadRow; G.inRoadCol = inRoadCol;

const specials = { '5,2': 'police', '2,5': 'fire', '7,9': 'construction', '3,8': 'park', '6,3': 'park', '8,6': 'mall', '4,3': 'gas', '9,8': 'gas', '1,6': 'park' };
function districtOf(bx, bz) {
  if (bx >= 8 && bz <= 3) return 'airport';
  if (bx >= 10 && bz >= 4) return 'harbor';
  const s = specials[bx + ',' + bz]; if (s) return s;
  const d = Math.hypot(bx - 5, bz - 5);
  if (d < 2.2) return 'downtown';
  if (d < 3.6) return 'office';
  if (bx <= 3 && bz <= 3) return 'industrial';
  if (bz >= 8 || bx <= 1) return 'residential';
  return 'shops';
}
G.districtOf = districtOf;
const DIST = []; for (let bz = 0; bz < 12; bz++) for (let bx = 0; bx < 12; bx++) DIST.push(districtOf(bx, bz));
G.DIST = DIST;

// Strukturen
const colS = new Array(NCX * NCZ); for (let i = 0; i < colS.length; i++) colS[i] = [];
const colTop = new Int16Array(NCX * NCZ).fill(20);
const HMAP = new Int16Array(192 * 192).fill(GY); // Höhenkarte 4 m Raster für Flugzeuge
const colProps = new Map(), colVeh = new Map();
G.colS = colS; G.colTop = colTop; G.HMAP = HMAP;
function addS(s) {
  s.x0 = Math.max(0, s.x0); s.z0 = Math.max(0, s.z0); s.x1 = Math.min(s.x1, WX); s.z1 = Math.min(s.z1, WZ); s.y1 = Math.min(s.y1, H);
  if (s.x1 <= s.x0 || s.z1 <= s.z0) return s;
  for (let cz = s.z0 >> 5; cz <= (s.z1 - 1) >> 5; cz++) for (let cx = s.x0 >> 5; cx <= (s.x1 - 1) >> 5; cx++) {
    const c = cx + cz * NCX; colS[c].push(s); if (s.y1 > colTop[c]) colTop[c] = s.y1;
  }
  if (!s.noHeight) for (let z = s.z0 >> 4; z <= (s.z1 - 1) >> 4; z++) for (let x = s.x0 >> 4; x <= (s.x1 - 1) >> 4; x++) { const i = x + z * 192; if (s.y1 > HMAP[i]) HMAP[i] = s.y1; }
  return s;
}
function addProp(type, x, y, z, ang) { const c = (x >> 5) + (z >> 5) * NCX; if (!colProps.has(c)) colProps.set(c, []); colProps.get(c).push({ type, x, y, z, ang: ang || 0 }); }
function addVeh(type, x, z, ang) { G.parkedVeh.push({ type, x, z, ang, spawned: false }); }
G.parkedVeh = []; G.colProps = colProps;
G.buildings = []; G.doors = []; G.elevators = []; G.trafos = []; G.lamps = []; G.tlights = []; G.helipads = []; G.waterRects = [];

// ---------- Möbel ----------
function furn0(u, v, fy, r, home) {
  switch (r) {
    case 0: case 1: case 2: // Schreibtisch mit Monitor und Stuhl
      if (fy === 3 && u >= 4 && u < 12 && v >= 5 && v < 9) return home ? B.WOOD : (r === 2 ? B.WHITE : B.WOOD);
      if (fy < 3 && (u === 4 || u === 11) && (v === 5 || v === 8)) return B.METALD;
      if ((fy === 4 || fy === 5) && u >= 6 && u < 10 && v === 6) return B.SCREEN;
      if (fy === 2 && u >= 7 && u < 9 && v >= 10 && v < 12) return home ? B.SOFA : B.BLACK;
      if (fy >= 3 && fy <= 5 && u >= 7 && u < 9 && v === 12) return home ? B.SOFA : B.BLACK;
      if (fy === 1 && u === 8 && v === 11) return B.METALD;
      return 0;
    case 3: // Regal mit Büchern
      if (u >= 1 && u < 3 && v >= 2 && v < 14 && fy >= 1 && fy <= 8) { if (fy % 3 === 1) return B.SHELF; return [B.BOOK1, B.BOOK2, B.BOOK3, B.SHELF][(v * 7 + fy) % 4]; }
      return 0;
    case 4: // Sofa mit Tisch
      if (u >= 3 && u < 13 && v >= 2 && v < 5 && fy <= 2) return B.SOFA;
      if (u >= 3 && u < 13 && v === 2 && fy <= 4) return B.SOFA;
      if ((u === 3 || u === 12) && v >= 2 && v < 5 && fy <= 3) return B.SOFA;
      if (u >= 6 && u < 10 && v >= 8 && v < 11 && fy === 2) return B.WOOD;
      if (u >= 6 && u < 10 && v >= 8 && v < 11 && fy === 1 && (u === 6 || u === 9)) return B.WOOD;
      return 0;
    case 5: // Pflanze
      if (u >= 11 && u < 13 && v >= 11 && v < 13 && fy <= 2) return B.TRUNK;
      if (u >= 10 && u < 14 && v >= 10 && v < 14 && fy >= 3 && fy <= 6) return (u + v + fy) % 3 ? B.LEAF : B.LEAF2;
      return 0;
    case 6: // Besprechungstisch / Bett
      if (home) { if (u >= 2 && u < 9 && v >= 3 && v < 13 && fy <= 2) return fy === 2 ? B.BEDW : B.WOOD; if (u >= 2 && u < 9 && v === 3 && fy <= 4) return B.WOOD; return 0; }
      if (fy === 3 && u >= 2 && u < 14 && v >= 5 && v < 11) return B.WOOD;
      if (fy < 3 && u >= 7 && u < 9 && v >= 7 && v < 9) return B.METALD;
      return 0;
    case 7: // Küche
      if (v >= 1 && v < 4 && u >= 1 && u < 15 && fy <= 3) return fy === 3 ? B.CONCD : B.WHITE;
      if (v === 1 && u >= 4 && u < 7 && fy >= 6 && fy <= 8) return B.WHITE;
      return 0;
  }
  return 0;
}

// Möbel bekommen eigene IDs mit FURN-Flag: aus der Ferne werden sie nicht gemeshed (spart Dreiecke)
const FURN = 128, FM = new Uint8Array(256);
for (const n of ['WOOD', 'METALD', 'SCREEN', 'SOFA', 'BLACK', 'SHELF', 'BOOK1', 'BOOK2', 'BOOK3', 'TRUNK', 'LEAF', 'LEAF2', 'BEDW', 'WHITE', 'CONCD']) { def('F_' + n, PAL[B[n]], FLG[B[n]] | FURN); FM[B[n]] = B['F_' + n]; }
F.FURN = FURN;
function furn(u, v, fy, r, home) { return FM[furn0(u, v, fy, r, home)]; }

// ---------- Gebäude ----------
let bid = 0;
function insetAt(b, ly) { let ins = 0; for (const t of b.tiers) if (ly >= t.h) ins = t.ins; return ins; }
function office(b) {
  b.id = bid++; b.kind = b.kind || 'office'; b.wall2 = b.wall2 || b.wall;
  const fh = 12, y0 = GY;
  const shx = b.x0 + (b.w >> 1) - 4, shz = b.z0 + (b.d >> 1) - 4;
  b.shaft = { x: shx, z: shz };
  b.tiers = b.tiers || [{ h: 0, ins: 0 }];
  const front = b.front || 0; // 0:-z 1:+z 2:-x 3:+x
  const bay = b.bay || 8, curtain = !!b.curtain;
  const topIns = insetAt(b, b.h - 1);
  const f = (x, y, z) => {
    const ly = y - y0, lx0 = x - b.x0, lz0 = z - b.z0;
    if (ly < 0) return 0;
    if (ly > b.h) { // Dach
      const r = ly - b.h, ins = topIns, w = b.w - 2 * ins, d = b.d - 2 * ins, lx = lx0 - ins, lz = lz0 - ins;
      if (lx < 0 || lz < 0 || lx >= w || lz >= d) return 0;
      if (r <= 3 && (lx === 0 || lz === 0 || lx === w - 1 || lz === d - 1)) return b.wall2;
      if (b.heli) return 0;
      if (b.antenna && r < b.antenna && Math.abs(lx - (w >> 1)) <= (r < 12 ? 2 : 0) && Math.abs(lz - (d >> 1)) <= (r < 12 ? 2 : 0)) return r > b.antenna - 3 ? B.RLIGHT : B.METAL;
      if (r <= 6) { const cx = (lx >> 4), cz = (lz >> 4), hh = hash3(b.id, cx, cz); if (hh < 0.35 && (lx & 15) > 3 && (lx & 15) < 12 && (lz & 15) > 4 && (lz & 15) < 11 && r <= 4) return r === 4 ? B.METALD : B.METAL; }
      if (x >= shx - 1 && x < shx + 9 && z >= shz - 1 && z < shz + 9 && r <= 10) return (r === 10) ? B.ROOFG : B.CONCD;
      return 0;
    }
    const ins = insetAt(b, Math.min(ly, b.h)), insB = ly > 0 ? insetAt(b, ly - 1) : ins;
    const inside = (i) => lx0 >= i && lx0 < b.w - i && lz0 >= i && lz0 < b.d - i;
    const mn = Math.min(ins, insB);
    if (!inside(mn)) return 0;
    if (!inside(ins)) return ly % fh === 0 ? B.ROOFG : 0;
    const w = b.w - 2 * ins, d = b.d - 2 * ins, lx = lx0 - ins, lz = lz0 - ins;
    if (ly === b.h) { if (b.heli) { const dx = lx - (w >> 1), dz = lz - (d >> 1), rr = Math.hypot(dx, dz); if (rr > 22 && rr < 25) return B.YEL; if (Math.abs(dx) < 8 && Math.abs(dz) < 10 && (Math.abs(dx) > 5 || Math.abs(dz) < 2)) return B.WHITE; if (rr < 30) return B.HELI; } return B.ROOFG; }
    const fl = (ly / fh) | 0, fy = ly % fh;
    // Aufzugsschacht
    if (x >= shx && x < shx + 8 && z >= shz && z < shz + 8) {
      const sx = x - shx, sz = z - shz, wallS = sx === 0 || sx === 7 || sz === 0 || sz === 7;
      if (!wallS) return ly === 0 ? B.METALD : 0;
      if (sz === 0 && sx >= 2 && sx < 6 && fy >= 1 && fy <= 9) return 0;
      return B.CONCD;
    }
    const ex = lx < 2 || lx >= w - 2, ez = lz < 2 || lz >= d - 2;
    if (ex || ez) {
      const outer = lx === 0 || lx === w - 1 || lz === 0 || lz === d - 1;
      if (ex && ez) return b.wall2;
      const along = ex ? lz : lx, len = ex ? d : w;
      // Eingang
      if (fl === 0 && ins === 0 && fy >= 1 && fy <= 9 && Math.abs(along - (len >> 1)) < 6) {
        const side = lz < 2 ? 0 : lz >= d - 2 ? 1 : lx < 2 ? 2 : 3;
        if (side === front) return outer ? B.DOOR : 0;
      }
      if (curtain) {
        if (fy === 0) return b.wall;
        if (along % bay === 0) return b.wall2;
        return outer ? b.glass : 0;
      }
      if (fy === 0 || fy === 11 || fy === 1) return b.wall;
      const m = along % bay;
      if (m >= 2 && fy >= 3 && fy <= 9) return outer ? b.glass : 0;
      return (m === 0 && b.wall2) ? b.wall2 : b.wall;
    }
    if (fy === 0) return fl === 0 ? B.TILE : (b.carpet ? B.CARPET : B.FLOOR);
    if (((lx - 2) % 24) < 2 && ((lz - 2) % 24) < 2 && lx > 6 && lz > 6 && lx < w - 8 && lz < d - 8) return B.CONC;
    if (fy === 11) return (lx % 8 === 4 && lz % 8 === 4) ? B.LIGHT : 0;
    if (fl > 0 && (lx % 32 === 0 || lz % 32 === 0) && hash3(b.id, fl, (lx >> 5) * 7 + (lz >> 5)) < 0.6) {
      const a = lx % 32 === 0 ? lz : lx;
      if ((a % 32) >= 12 && (a % 32) < 18 && fy <= 8) return 0;
      return B.DRY;
    }
    const r = (hash3(b.id * 7 + fl, lx >> 4, lz >> 4) * (fl === 0 ? 12 : 9)) | 0;
    return furn(lx & 15, lz & 15, fy, r, false);
  };
  addS({ x0: b.x0, z0: b.z0, x1: b.x0 + b.w, z1: b.z0 + b.d, y0: GY, y1: GY + b.h + Math.max(12, b.antenna || 0) + 1, f, b });
  G.buildings.push(b);
  // Tür + Aufzug registrieren
  const fr = front, mid = (fr <= 1 ? b.w : b.d) >> 1;
  if (fr === 0) G.doors.push({ x0: b.x0 + mid - 5, x1: b.x0 + mid + 5, z0: b.z0, z1: b.z0, y0: GY + 1, y1: GY + 9, open: false });
  if (fr === 1) G.doors.push({ x0: b.x0 + mid - 5, x1: b.x0 + mid + 5, z0: b.z0 + b.d - 1, z1: b.z0 + b.d - 1, y0: GY + 1, y1: GY + 9, open: false });
  if (fr === 2) G.doors.push({ x0: b.x0, x1: b.x0, z0: b.z0 + mid - 5, z1: b.z0 + mid + 5, y0: GY + 1, y1: GY + 9, open: false });
  if (fr === 3) G.doors.push({ x0: b.x0 + b.w - 1, x1: b.x0 + b.w - 1, z0: b.z0 + mid - 5, z1: b.z0 + mid + 5, y0: GY + 1, y1: GY + 9, open: false });
  if (b.h >= 24) G.elevators.push({ x: shx, z: shz, floors: b.h / fh, y: GY + 1, target: GY + 1, b });
  if (b.heli) G.helipads.push({ x: b.x0 + b.w / 2, z: b.z0 + b.d / 2, y: GY + b.h + 1 });
  return b;
}
function house(b) {
  b.id = bid++; b.kind = 'house';
  const fh = 11, H2 = b.floors * fh, w = b.w, d = b.d;
  const f = (x, y, z) => {
    const lx = x - b.x0, lz = z - b.z0, ly = y - GY;
    if (ly < 0) return 0;
    if (ly >= H2) {
      const r = ly - H2, m = Math.min(lz, d - 1 - lz);
      if (lx >= w - 8 && lx < w - 5 && lz >= 5 && lz < 8 && r <= (d >> 1) + 3) return B.CHIM;
      if (m === r || m === r - 1) return b.roof;
      if (m > r && (lx === 0 || lx === w - 1)) return (lx === 0 && Math.abs(lz - (d >> 1)) < 2 && r > 2 && r < 6) ? B.GLASS : b.wall;
      return 0;
    }
    const fl = (ly / fh) | 0, fy = ly % fh;
    const edge = lx === 0 || lx === w - 1 || lz === 0 || lz === d - 1;
    if (edge) {
      const along = (lx === 0 || lx === w - 1) ? lz : lx;
      if (fl === 0 && lz === 0 && Math.abs(lx - (w >> 1)) < 3 && fy >= 1 && fy <= 8) return B.DOOR;
      if (fy === 0) return b.trim;
      if ((along % 10) >= 3 && (along % 10) <= 6 && fy >= 3 && fy <= 7) return B.GLASS;
      return b.wall;
    }
    if (fy === 0) return fl === 0 ? B.FLOOR : B.CARPET;
    if (fy === 10 && lx % 8 === 4 && lz % 8 === 4) return B.LIGHT;
    if (lx === (w >> 1) && !(lz % 14 >= 5 && lz % 14 < 9) && fy <= 9) return B.DRY;
    const r = (hash3(b.id * 13 + fl, lx >> 4, lz >> 4) * 9) | 0;
    return furn(lx & 15, lz & 15, fy, r === 0 || r === 1 || r === 2 ? (r === 0 ? 6 : r === 1 ? 7 : 4) : r, true);
  };
  addS({ x0: b.x0, z0: b.z0, x1: b.x0 + w, z1: b.z0 + d, y0: GY, y1: GY + H2 + (d >> 1) + 5, f, b });
  G.buildings.push(b);
  G.doors.push({ x0: b.x0 + (w >> 1) - 2, x1: b.x0 + (w >> 1) + 2, z0: b.z0, z1: b.z0, y0: GY + 1, y1: GY + 8, open: false });
  return b;
}
function warehouse(b) {
  b.id = bid++; b.kind = b.kind || 'warehouse';
  const w = b.w, d = b.d, h = b.h;
  const f = (x, y, z) => {
    const lx = x - b.x0, lz = z - b.z0, ly = y - GY;
    if (ly < 0) return 0;
    const arch = b.arch ? Math.floor(Math.sqrt(Math.max(0, 1 - Math.pow((lx - w / 2) / (w / 2), 2))) * b.arch) : 0;
    const top = h + arch;
    if (ly > top) return 0;
    const edge = lx === 0 || lx === w - 1 || lz === 0 || lz === d - 1;
    if (ly === top) return (!b.arch && (lx % 24 >= 10 && lx % 24 < 14) && !edge) ? B.GLASS : B.METALD;
    if (ly === 0) return B.CONCD;
    if (edge) {
      if (lz === 0 && Math.abs(lx - w / 2) < b.door && ly < Math.min(top - 2, b.doorH)) return 0;
      const along = (lx === 0 || lx === w - 1) ? lz : lx;
      if (ly > top - 10 && ly < top - 4 && along % 16 > 3 && along % 16 < 12 && !b.arch) return B.GLASS;
      return along % 4 === 0 ? B.METALD : b.wall;
    }
    // Regale
    if (b.racks && lz > 20 && lz < d - 12 && (lx % 40) >= 8 && (lx % 40) < 14 && lx > 10 && lx < w - 12) {
      if (ly % 12 === 0 && ly <= 36) return B.STEEL;
      if ((lz % 16 === 0 || lz % 16 === 1) && ly <= 36) return B.STEEL;
      if (ly % 12 >= 1 && ly % 12 <= 5 && ly <= 36 && hash3(lx >> 2, ly >> 2, lz >> 2) < 0.5) return B.WOOD;
    }
    return 0;
  };
  addS({ x0: b.x0, z0: b.z0, x1: b.x0 + w, z1: b.z0 + d, y0: GY, y1: GY + h + (b.arch || 0) + 1, f, b });
  G.buildings.push(b);
  return b;
}
function construction(b) {
  b.id = bid++; b.kind = 'construction';
  const w = b.w, d = b.d, h = b.h, done = b.done;
  const f = (x, y, z) => {
    const lx = x - b.x0, lz = z - b.z0, ly = y - GY;
    if (ly < 0) return 0;
    // Gerüst außen
    if ((lx < 0 || lz < 0 || lx >= w || lz >= d)) {
      if (ly > done + 12) return 0;
      const ox = lx < 0 ? -lx : lx >= w ? lx - w + 1 : 0, oz = lz < 0 ? -lz : lz >= d ? lz - d + 1 : 0;
      const o = Math.max(ox, oz); if (o < 3 || o > 5) return 0;
      const along = (ox ? lz : lx);
      if (ly % 12 === 0 && o >= 3) return B.WOOD;
      if ((o === 3 || o === 5) && along % 10 === 0) return B.SCAFF;
      if (o === 5 && (ly % 12 === 6) ) return B.SCAFF;
      return 0;
    }
    if (ly >= h) return 0;
    const col = (lx % 24) < 3 && (lz % 24) < 3;
    if (col) return B.STEEL;
    if (ly % 12 === 0) {
      if (ly <= done) return B.CONC;
      if ((lx % 24) < 2 || (lz % 24) < 2) return B.STEEL;
      return 0;
    }
    if (ly <= done && (lx === 0 || lz === 0 || lx === w - 1 || lz === d - 1) && ly < done - 24) return (lx + lz) % 8 < 5 && ly % 12 > 3 && ly % 12 < 10 ? 0 : B.CONCD;
    return 0;
  };
  addS({ x0: b.x0 - 6, z0: b.z0 - 6, x1: b.x0 + w + 6, z1: b.z0 + d + 6, y0: GY, y1: GY + h + 1, f, b });
  G.buildings.push(b);
}
function towerCrane(x0, z0, hc, jib) {
  const f = (x, y, z) => {
    const lx = x - x0, lz = z - z0, ly = y - GY;
    if (ly < 0) return 0;
    if (lx >= 0 && lx < 6 && lz >= 0 && lz < 6 && ly < hc) {
      const ex = lx === 0 || lx === 5, ez = lz === 0 || lz === 5;
      if (ex && ez) return B.YEL;
      if ((ex || ez) && (ly % 6 === 0 || ((ex ? lz : lx) === (ly % 6)))) return B.YEL;
      return 0;
    }
    if (ly >= hc && ly < hc + 5 && lz >= 1 && lz < 5) {
      if (lx >= 6 && lx < 6 + jib) { const e = ly === hc || (ly === hc + 4 && lz >= 2 && lz < 4); if (e && (lz === 1 || lz === 4 || ly === hc + 4)) return B.YEL; if (lx % 6 === 0 && (lz === 1 || lz === 4)) return B.YEL; return 0; }
      if (lx < 0 && lx >= -36) { if (ly === hc) return B.YEL; if (lx < -26 && ly <= hc + 4) return B.CONCD; return 0; }
    }
    if (lx >= 0 && lx < 6 && lz >= 0 && lz < 6 && ly >= hc && ly < hc + 12) { if (ly >= hc + 5) return (lx > 0 && lx < 5 && lz === 0 && ly < hc + 10 && ly > hc + 6) ? B.GLASS : (ly <= hc + 10 ? B.WHITE : 0); return B.YEL; }
    if (lx >= 2 && lx < 4 && lz >= 2 && lz < 4 && ly >= hc + 5 && ly < hc + 22) return B.YEL;
    return 0;
  };
  addS({ x0: x0 - 36, z0, x1: x0 + 6 + jib, z1: z0 + 6, y0: GY, y1: GY + hc + 23, f });
  G.crane = { x: x0 + 3, z: z0 + 3, y: GY + hc, jib };
}
function tree(x, z, th, r, y0) {
  y0 = y0 || GY;
  const cy = y0 + th, s = hash3(x, 7, z);
  const f = (X, Y, Z) => {
    const lx = X - x, lz = Z - z, ly = Y - y0;
    if (lx >= 0 && lx < 2 && lz >= 0 && lz < 2 && ly >= 0 && ly < th + 2) return B.TRUNK;
    const dx = X - x - 0.5, dy = (Y - cy) * 1.25, dz = Z - z - 0.5, dd = dx * dx + dy * dy + dz * dz;
    if (dd < r * r * (0.7 + 0.3 * hash3(X >> 1, Y >> 1, Z >> 1))) return hash3(X, Y, Z) < 0.5 ? B.LEAF : B.LEAF2;
    return 0;
  };
  addS({ x0: x - r - 1, z0: z - r - 1, x1: x + r + 3, z1: z + r + 3, y0: y0, y1: cy + r + 2, f, noHeight: true });
}
function lamp(x, z, dx, dz) {
  const y0 = GY + 1, hh = 24;
  const f = (X, Y, Z) => {
    const ly = Y - y0, lx = X - x, lz = Z - z;
    if (lx === 0 && lz === 0 && ly >= 0 && ly <= hh) return B.METALD;
    if (ly === hh) { for (let i = 1; i <= 4; i++) if (lx === dx * i && lz === dz * i) return B.METALD; }
    if (ly === hh - 1 && lx === dx * 4 && lz === dz * 4) return B.LAMP;
    if (ly === hh - 1 && lx === dx * 3 && lz === dz * 3) return B.LAMP;
    return 0;
  };
  addS({ x0: Math.min(x, x + dx * 4), z0: Math.min(z, z + dz * 4), x1: Math.max(x, x + dx * 4) + 1, z1: Math.max(z, z + dz * 4) + 1, y0, y1: y0 + hh + 1, f, noHeight: true });
  G.lamps.push({ x: x + dx * 3.5, y: y0 + hh - 1, z: z + dz * 3.5 });
}
function trafficPole(x, z, dx, dz, axis, node) {
  const y0 = GY + 1, hh = 22, arm = 14;
  const f = (X, Y, Z) => {
    const ly = Y - y0, lx = X - x, lz = Z - z;
    if (lx === 0 && lz === 0 && ly >= 0 && ly <= hh) return B.METALD;
    if (ly === hh) { for (let i = 1; i <= arm; i++) if (lx === dx * i && lz === dz * i) return B.METALD; }
    if (ly >= hh - 6 && ly < hh && lx === dx * arm && lz === dz * arm) return B.TL;
    return 0;
  };
  addS({ x0: Math.min(x, x + dx * arm), z0: Math.min(z, z + dz * arm), x1: Math.max(x, x + dx * arm) + 1, z1: Math.max(z, z + dz * arm) + 1, y0, y1: y0 + hh + 1, f, noHeight: true });
  G.tlights.push({ x: x + dx * arm, y: y0 + hh - 3, z: z + dz * arm, axis, node });
}
function box(x0, y0, z0, w, h, d, id, hollow) {
  addS({ x0, z0, x1: x0 + w, z1: z0 + d, y0, y1: y0 + h, f: (x, y, z) => { if (!hollow) return id; const e = x === x0 || x === x0 + w - 1 || z === z0 || z === z0 + d - 1 || y === y0 || y === y0 + h - 1; return e ? id : 0; } });
}
function container(x0, y0, z0, alongX, col) {
  const L = 24, Wd = 10, Hh = 10;
  const w = alongX ? L : Wd, d = alongX ? Wd : L;
  addS({ x0, z0, x1: x0 + w, z1: z0 + d, y0, y1: y0 + Hh, f: (x, y, z) => {
    const lx = x - x0, lz = z - z0, ly = y - y0;
    const e = lx === 0 || lx === w - 1 || lz === 0 || lz === d - 1 || ly === 0 || ly === Hh - 1;
    if (!e) return 0;
    const along = alongX ? lx : lz;
    return (along % 3 === 0 && ly > 0 && ly < Hh - 1) ? B.METALD : col;
  } });
}
function trafo(x0, z0, dist) {
  box(x0, GY + 1, z0, 6, 9, 5, B.TRAFO, false);
  addS({ x0, z0, x1: x0 + 6, z1: z0 + 5, y0: GY + 6, y1: GY + 7, f: (x, y, z) => ((x + z) % 2 ? B.YEL : B.BLACK) });
  G.trafos.push({ x: x0, y: GY + 1, z: z0, dist, alive: true });
}

// ---------- Stadt bauen ----------
function buildCity() {
  const R = rng(20261211);
  const ri = (a, b) => a + Math.floor(R() * (b - a + 1));
  paint(0, 0, WX, WZ, T.GRASS);
  // Blöcke + Gehwege
  for (let bz = 0; bz < 12; bz++) for (let bx = 0; bx < 12; bx++) {
    const di = DIST[bx + bz * 12];
    if (di === 'airport' || di === 'harbor') continue;
    const X = bx * 256 + 48, Z = bz * 256 + 48;
    paint(X, Z, X + 208, Z + 208, T.WALK);
    const lt = (di === 'residential' || di === 'park') ? T.GRASS : (di === 'industrial' || di === 'construction') ? T.YARD : T.PLAZA;
    paint(X + 12, Z + 12, X + 196, Z + 196, lt);
  }
  // Straßen
  for (let k = 0; k < 12; k++) {
    if (k !== 7) { const xe = k <= 3 ? 2108 : 2620; paint(0, k * 256, xe, k * 256 + 48, T.ROAD); }
    if (k <= 10) { const z0 = k * 256 >= 2108 ? 1012 : 0; paint(k * 256, z0, k * 256 + 48, WZ, T.ROAD); }
  }
  // Fluss
  for (let x = 0; x < WX; x++) if (!((x & 255) < 48 && colExists(x >> 8, RIV0))) paint(x, RIV0, x + 1, RIV1, T.WATER);
  // Hafen
  paint(2608, 1024, 2620, WZ, T.WALK);
  paint(2620, 1080, WX, WZ, T.WATER);
  for (const pz of [1250, 2200, 2650]) paint(2620, pz, 2980, pz + 110, T.QUAY);
  paint(2620, 1024, WX, 1080, T.QUAY);
  // Flughafen
  paint(2108, 0, WX, 1012, T.GRASS);
  paint(2160, 380, 3050, 480, T.APRON);
  paint(2200, 520, 3000, 560, T.APRON);
  paint(2200, 470, 2240, 610, T.APRON); paint(2960, 470, 3000, 610, T.APRON);
  paint(2300, 600, 2800, 880, T.APRON);
  paint(2300, 880, 2800, 1024, T.PLAZA);
  G.waterRects.push({ x0: 0, z0: RIV0, x1: WX, z1: RIV1 }, { x0: 2620, z0: 1080, x1: WX, z1: WZ });

  // Blöcke füllen
  for (let bz = 0; bz < 12; bz++) for (let bx = 0; bx < 12; bx++) {
    const di = DIST[bx + bz * 12];
    const L0x = bx * 256 + 60, L0z = bz * 256 + 60, LS = 184;
    if (di === 'airport' || di === 'harbor') continue;
    // Laternen und Bäume am Gehweg
    for (let i = 24; i < 208; i += 64) {
      const X = bx * 256 + 48, Z = bz * 256 + 48;
      lamp(X + i, Z + 2, 0, -1); lamp(X + i, Z + 205, 0, 1); lamp(X + 2, Z + i + 32, -1, 0); lamp(X + 205, Z + i + 32, 1, 0);
      if (di === 'residential' || di === 'shops' || di === 'office') { tree(X + i + 30, Z + 5, 14 + ri(0, 6), 7, GY + 1); tree(X + i + 30, Z + 201, 14 + ri(0, 6), 7, GY + 1); }
    }
    const pick = (a) => a[Math.floor(R() * a.length)];
    if (di === 'downtown') {
      const wallC = [B.CONC, B.CONCD, B.METAL, B.BEIGE, B.PLAST2, B.BRICK2];
      const two = R() < 0.45;
      const parts = two ? [[L0x + 4, 84], [L0x + 96, 84]] : [[L0x + 12, 160]];
      for (const [px, pw] of parts) {
        const h = 12 * ri(14, 33), curtain = R() < 0.55;
        const pd = two ? 150 : 150;
        const b = { x0: px, z0: L0z + 16, w: pw, d: pd, h, wall: pick(wallC), wall2: pick([B.CONCD, B.METALD, B.WHITE, B.BLACK]), glass: curtain ? pick([B.GLASSD, B.GLASSG, B.GLASSD]) : B.GLASS, curtain, bay: curtain ? ri(4, 6) : 8, carpet: true, front: 0, kind: 'tower',
          tiers: R() < 0.6 ? [{ h: 0, ins: 0 }, { h: 12 * ri(6, 10), ins: 8 }, { h: 12 * ri(11, 13), ins: 18 }].filter(t => t.h < h - 24) : [{ h: 0, ins: 0 }],
          antenna: h > 300 && R() < 0.5 ? ri(30, 60) : 0, heli: false };
        if (!b.antenna && h > 220 && R() < 0.5) b.heli = true;
        office(b);
      }
    } else if (di === 'office' || di === 'shops') {
      const n = di === 'office' ? 2 : 3, sz = (LS - (n - 1) * 8) / n | 0;
      for (let j = 0; j < 2; j++) for (let i = 0; i < n; i++) {
        const h = di === 'office' ? 12 * ri(5, 14) : 12 * ri(3, 6);
        office({ x0: L0x + i * (sz + 8), z0: L0z + j * 96, w: sz, d: 88, h, wall: pick([B.CONC, B.BRICK, B.PLAST, B.PLAST3, B.BEIGE, B.PLAST2]), wall2: pick([B.CONCD, B.WHITE, B.BRICK2, 0]), glass: B.GLASS, bay: pick([6, 8, 10]), carpet: R() < 0.5, front: j === 0 ? 0 : 1, kind: di === 'shops' ? 'shop' : 'office' });
      }
    } else if (di === 'residential') {
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
        const x0 = L0x + i * 61, z0 = L0z + j * 61, w = ri(28, 38), d = ri(24, 30);
        const hx = x0 + ((61 - w) >> 1), hz = z0 + 10;
        house({ x0: hx, z0: hz, w, d, floors: R() < 0.4 ? 3 : 2, wall: pick([B.PLAST, B.PLAST2, B.PLAST3, B.BRICK, B.WHITE, B.BEIGE]), roof: pick([B.ROOFT, B.ROOFG, B.BRICK2]), trim: B.CONCD });
        tree(x0 + ri(4, 50), z0 + 46 + ri(0, 8), 12 + ri(0, 8), 6 + ri(0, 3));
        // Zaun
        addS({ x0, z0, x1: x0 + 60, z1: z0 + 60, y0: GY, y1: GY + 4, noHeight: true, f: (x, y, z) => { const lx = x - x0, lz = z - z0; if (!(lx === 0 || lz === 59 || lx === 59)) return 0; if (lz === 0) return 0; return (lx + lz) % 3 === 0 || y === GY + 3 ? B.WOOD : 0; } });
        if (R() < 0.3) addProp('bench', x0 + 30, GY, z0 + 50);
      }
    } else if (di === 'industrial') {
      warehouse({ x0: L0x + 4, z0: L0z + 30, w: 120, d: 100, h: ri(44, 64), wall: pick([B.METAL, B.C5, B.C6, B.CONC]), door: 16, doorH: 30, racks: true });
      box(L0x + 140, GY, L0z + 20, 10, ri(120, 200), 10, B.BRICK2, true);
      for (let i = 0; i < 6; i++) container(L0x + 130 + (i % 2) * 26, GY + 1 + ((i / 2) | 0) * 10, L0z + 140, true, B.C1 + (i % 6));
      for (let i = 0; i < 8; i++) addProp(R() < 0.5 ? 'barrel' : 'crate', L0x + 20 + i * 12, GY, L0z + 150);
      addVeh('truck', L0x + 60, L0z + 160, 0);
    } else if (di === 'police') {
      office({ x0: L0x + 10, z0: L0z + 10, w: 160, d: 96, h: 36, wall: B.WHITE, wall2: B.BLUE, glass: B.GLASS, bay: 8, front: 1, kind: 'police', heli: true });
      for (let i = 0; i < 4; i++) addVeh('police', L0x + 20 + i * 24, L0z + 150, 0);
    } else if (di === 'fire') {
      warehouse({ x0: L0x + 10, z0: L0z + 40, w: 150, d: 90, h: 44, wall: B.BRICK, door: 60, doorH: 30, kind: 'firestation' });
      for (let i = 0; i < 3; i++) addVeh('firetruck', L0x + 40 + i * 32, L0z + 60, Math.PI);
    } else if (di === 'mall') {
      office({ x0: L0x + 4, z0: L0z + 4, w: 176, d: 176, h: 48, wall: B.WHITE, wall2: B.CYAN, glass: B.GLASSG, curtain: true, bay: 12, front: 0, kind: 'mall', carpet: false });
    } else if (di === 'construction') {
      construction({ x0: L0x + 40, z0: L0z + 40, w: 97, d: 97, h: 240, done: 96 });
      towerCrane(L0x + 12, L0z + 150, 300, 150);
      for (let i = 0; i < 10; i++) addProp(i % 3 ? 'crate' : 'pallet', L0x + 150 + (i % 3) * 8, GY, L0z + 20 + i * 10);
      addVeh('excavator', L0x + 30, L0z + 20, 0);
    } else if (di === 'park') {
      paint(L0x + 88, L0z, L0x + 96, L0z + LS, T.GRAVEL); paint(L0x, L0z + 88, L0x + LS, L0z + 96, T.GRAVEL);
      paint(L0x + 110, L0z + 110, L0x + 170, L0z + 165, T.WATER); G.waterRects.push({ x0: L0x + 110, z0: L0z + 110, x1: L0x + 170, z1: L0z + 165 });
      for (let i = 0; i < 26; i++) { const x = L0x + ri(4, 176), z = L0z + ri(4, 176); if (TER[x + z * WX] === T.GRASS && TER[x + 10 + z * WX] !== T.WATER) tree(x, z, 14 + ri(0, 12), 7 + ri(0, 4)); }
      for (let i = 0; i < 6; i++) addProp('bench', L0x + 30 + i * 25, GY, L0z + 84);
    } else if (di === 'gas') {
      addS({ x0: L0x + 20, z0: L0z + 20, x1: L0x + 120, z1: L0z + 80, y0: GY, y1: GY + 24, f: (x, y, z) => {
        const lx = x - L0x - 20, lz = z - L0z - 20, ly = y - GY;
        if (ly >= 20 && ly <= 22) return ly === 21 ? B.RED : B.WHITE;
        if ((lx === 10 || lx === 88) && (lz === 10 || lz === 48) && ly < 20) return B.WHITE;
        if (lz >= 26 && lz < 32 && ((lx >= 30 && lx < 34) || (lx >= 60 && lx < 64)) && ly >= 1 && ly < 8) return ly > 5 ? B.WHITE : B.FUEL;
        return 0; } });
      office({ x0: L0x + 130, z0: L0z + 20, w: 44, d: 36, h: 12, wall: B.WHITE, wall2: B.RED, glass: B.GLASS, front: 2, kind: 'shop' });
      box(L0x + 20, GY - 4, L0z + 110, 40, 4, 20, B.FUEL, false);
      for (let i = 0; i < 6; i++) addProp('barrel', L0x + 140 + (i % 3) * 5, GY, L0z + 120 + ((i / 3) | 0) * 5);
    }
  }
  // Ampeln an Kreuzungen
  for (let kz = 0; kz < 12; kz++) for (let kx = 0; kx < 11; kx++) {
    const x = kx * 256, z = kz * 256;
    if (!rowExists(kz, x + 24) || !colExists(kx, z + 24)) continue;
    const node = kx + kz * 12;
    trafficPole(x - 3, z + 51, 1, 0, 1, node); trafficPole(x + 51, z - 3, 0, 1, 0, node);
    trafficPole(x + 50, z + 50, 0, -1, 0, node); trafficPole(x - 2, z - 2, 0, 0, 1, node);
  }
  // Brücken über den Fluss
  for (let k = 0; k <= 10; k++) {
    if (!colExists(k, RIV0)) continue;
    const x0 = k * 256;
    addS({ x0: x0 - 1, z0: RIV0 - 2, x1: x0 + 49, z1: RIV1 + 2, y0: 2, y1: GY + 5, noHeight: true, f: (x, y, z) => {
      const lx = x - x0, lz = z - RIV0;
      if (lx === -1 || lx === 48) return (y >= GY && y <= GY + 4) ? (y === GY + 4 || lz % 6 === 0 ? B.METALD : 0) : (y >= 12 && y < GY ? B.CONCD : 0);
      if (y >= 12 && y < GY - 1) return B.CONCD;
      if (y < 12 && (lz % 24 < 4) && lx >= 20 && lx < 28 && lz > 4) return B.PILLAR;
      return 0; } });
  }
  // Autobahn (aufgeständert)
  const hzT = 512, hY = 68;
  const deckTop = (x) => x < 300 ? GY + Math.floor((x / 300) * (hY - GY)) : x > 2108 ? GY + Math.floor(Math.max(0, 1 - (x - 2108) / 300) * (hY - GY)) : hY;
  addS({ x0: 0, z0: hzT, x1: 2408, z1: hzT + 48, y0: GY, y1: hY + 6, f: (x, y, z) => {
    const lz = z - hzT, top = deckTop(x);
    if (top <= GY + 1) return 0;
    if (y < top - 3) { if (lz >= 22 && lz < 26 && x % 96 < 4 && x > 100) return B.PILLAR; return 0; }
    if (y < top - 1) return B.CONCD;
    if (y === top - 1) { if (lz === 23 || lz === 24) return B.LINEY; if ((lz === 12 || lz === 35) && x % 24 < 12) return B.LINEW; return B.ASPH; }
    if ((lz <= 1 || lz >= 46) && y < top + 4) return B.CONC;
    return 0; } });
  G.highway = { z0: hzT, z1: hzT + 48, top: deckTop };
  // Flughafen-Gebäude
  office({ x0: 2300, z0: 890, w: 500, d: 100, h: 60, wall: B.WHITE, wall2: B.METAL, glass: B.GLASSG, curtain: true, bay: 10, front: 1, kind: 'terminal', heli: true });
  addS({ x0: 2196, z0: 746, x1: 2212, z1: 762, y0: GY, y1: GY + 170, f: (x, y, z) => { const ly = y - GY, lx = x - 2196, lz = z - 746; if (ly < 140) return (lx >= 5 && lx < 11 && lz >= 5 && lz < 11) ? B.CONC : 0; if (ly < 142 || ly > 160) return ly > 162 ? 0 : B.METALD; return (lx === 0 || lx === 15 || lz === 0 || lz === 15) ? ((lx + lz) % 6 === 0 ? B.METALD : B.GLASSD) : (ly === 142 ? B.FLOOR : 0); } });
  warehouse({ x0: 2860, z0: 620, w: 180, d: 240, h: 40, arch: 50, wall: B.METAL, door: 80, doorH: 70, kind: 'hangar' });
  for (let x = 2170; x < 3045; x += 30) { box(x, GY, 376, 2, 1, 2, B.LAMP); box(x, GY, 482, 2, 1, 2, B.LAMP); }
  // Hafen: Container, Kran, Schiff
  for (const pz of [1250, 2200, 2650]) {
    for (let i = 0; i < 20; i++) { const cx = 2660 + (i % 10) * 28, cz = pz + 20 + ((i / 10) | 0) * 50; const st = ri(1, 3); for (let s = 0; s < st; s++) container(cx, GY + s * 10, cz, false, B.C1 + ri(0, 5)); }
  }
  addS({ x0: 2700, z0: 1240, x1: 2760, z1: 1370, y0: GY, y1: GY + 180, f: (x, y, z) => { const lx = x - 2700, lz = z - 1240, ly = y - GY;
    const leg = (lx < 4 || lx >= 56) && (lz < 4 || (lz >= 100 && lz < 104)); if (leg && ly < 150) return B.C2;
    if (ly >= 150 && ly < 158 && (lx < 4 || lx >= 56 || ly === 150 || ly === 157)) return lz < 104 ? B.C2 : 0;
    if (ly >= 150 && ly < 158 && lz >= 0) return 0; return 0; } });
  addS({ x0: 2650, z0: 2320, x1: 3010, z1: 2400, y0: 2, y1: GY + 100, f: (x, y, z) => {
    const lx = x - 2650, lz = z - 2320, ly = y - 2, L = 360, Wd = 80;
    const taper = Math.min(1, (L - lx) / 70, (lx + 10) / 40), bottom = Math.min(1, (ly + 10) / 22);
    const half = (Wd / 2) * taper * bottom, dz = Math.abs(lz - Wd / 2);
    if (ly < 36) { if (dz > half) return 0; if (dz > half - 2 || ly < 2) return ly < 14 ? B.HULLR : B.HULL; return ly === 34 ? B.CONCD : 0; }
    if (ly === 36) return dz <= half ? B.HULL : 0;
    if (lx >= 10 && lx < 60 && lz >= 12 && lz < 68 && ly < 90) { const e = lx === 10 || lx === 59 || lz === 12 || lz === 67; if (!e) return ly % 12 === 1 ? B.FLOOR : 0; return (ly % 12 > 4 && ly % 12 < 10 && (lx + lz) % 5) ? B.GLASS : B.WHITE; }
    return 0; } });
  for (let i = 0; i < 18; i++) container(2730 + (i % 9) * 28, 39 + ((i / 9) | 0) * 10, 2335, false, B.C1 + ri(0, 5));
  // Trafos (Strom pro Stadtteil 4x4)
  for (let dz = 0; dz < 4; dz++) for (let dx = 0; dx < 4; dx++) {
    const bx = dx * 3 + 1, bz = dz * 3 + 1, di = DIST[bx + bz * 12];
    if (di === 'harbor') { trafo(2560 + 52, bz * 256 + 70, dx + dz * 4); continue; }
    if (di === 'airport') { trafo(2320, 862, dx + dz * 4); continue; }
    trafo(bx * 256 + 50, bz * 256 + 120, dx + dz * 4);
  }
  // parkende Autos am Straßenrand
  for (let i = 0; i < 160; i++) {
    const kz = ri(0, 11), x = ri(0, 2600);
    if (!rowExists(kz, x) || (x & 255) < 60) continue;
    addVeh(pick(['sedan', 'suv', 'sports', 'sedan', 'van']), x, kz * 256 + 44, R() < 0.5 ? Math.PI / 2 : -Math.PI / 2);
  }
  function pick(a) { return a[Math.floor(R() * a.length)]; }
  // Flugzeuge am Flughafen
  addVeh('airliner', 2400, 700, Math.PI); addVeh('airliner', 2560, 700, Math.PI); addVeh('prop', 2900, 700, -Math.PI / 2); addVeh('heli', 2380, 940, 0);
  addVeh('tank', 2700, 830, 0); addVeh('bike', 300, 64, Math.PI / 2); addVeh('bike', 1300, 1600, 0); addVeh('bus', 1500, 1328, Math.PI / 2);
}
buildCity();

// ---------- Chunks ----------
const NCH = NCX * NCZ * NCY;
const CH = new Array(NCH); // undefined = nicht generiert, null = leer
const MOD = new Uint8Array(NCH);
G.CH = CH; G.MOD = MOD;
const roadMark = (x, z) => {
  const rx = x & 255, rz = z & 255, row = rz < 48 && rowExists(z >> 8, x), col = rx < 48 && colExists(x >> 8, z);
  if (row && col) return B.ASPH;
  if (row) {
    if (rz === 23 || rz === 24) return B.LINEY;
    if ((rz === 11 || rz === 36) && (x % 24) < 12) return B.LINEW;
    if ((rx >= 49 && rx < 57) || rx >= 248) return (rz % 6) < 3 && rz > 1 && rz < 46 ? B.LINEW : B.ASPH;
    return B.ASPH;
  }
  if (col) {
    if (rx === 23 || rx === 24) return B.LINEY;
    if ((rx === 11 || rx === 36) && (z % 24) < 12) return B.LINEW;
    if ((rz >= 49 && rz < 57) || rz >= 248) return (rx % 6) < 3 && rx > 1 && rx < 46 ? B.LINEW : B.ASPH;
  }
  return B.ASPH;
};
function terrainCol(data, x, z, lx, lz) {
  const t = TER[x + z * WX];
  let o = lx + (lz << 5);
  data[o] = B.BED;
  if (t === T.WATER) {
    const nb = (a, b) => (a < 0 || b < 0 || a >= WX || b >= WZ) ? T.WATER : TER[a + b * WX];
    const wall = nb(x - 1, z) !== T.WATER || nb(x + 1, z) !== T.WATER || nb(x, z - 1) !== T.WATER || nb(x, z + 1) !== T.WATER;
    if (wall) { for (let y = 1; y < GY; y++) data[o + (y << 10)] = B.CONCD; return; }
    data[o + 1024] = B.MUD; data[o + 2048] = B.MUD; data[o + 3072] = hash3(x, 0, z) < 0.5 ? B.SAND : B.MUD;
    return;
  }
  if (t === T.ROAD && z >= RIV0 && z < RIV1) { data[o + 1024] = B.MUD; data[o + 2048] = B.MUD; data[o + ((GY - 1) << 10)] = roadMark(x, z); return; }
  for (let y = 1; y < GY - 1; y++) data[o + (y << 10)] = B.DIRT;
  let s;
  switch (t) {
    case T.ROAD: s = roadMark(x, z); break;
    case T.WALK: s = B.WALK; break;
    case T.APRON: {
      s = B.RUNW;
      if (z >= 380 && z < 480) { if (z >= 428 && z < 432 && x % 40 < 24) s = B.LINEW; if (z === 384 || z === 475) s = B.LINEW; if ((x < 2220 || x > 2990) && z % 8 < 4 && z > 388 && z < 472) s = B.LINEW; }
      if (z >= 538 && z < 542) s = B.LINEY;
      break; }
    case T.PLAZA: s = ((x >> 3) + (z >> 3)) & 1 ? B.TILE : B.CONC; break;
    case T.GRAVEL: s = B.GRAVEL; break;
    case T.QUAY: s = B.CONCD; break;
    case T.YARD: s = B.CONCD; break;
    default: s = B.GRASS;
  }
  data[o + ((GY - 1) << 10)] = s;
  if (t === T.WALK) {
    const nb = (a, b) => (a < 0 || b < 0 || a >= WX || b >= WZ) ? 0 : TER[a + b * WX];
    const curb = nb(x - 1, z) === T.ROAD || nb(x + 1, z) === T.ROAD || nb(x, z - 1) === T.ROAD || nb(x, z + 1) === T.ROAD;
    data[o + (GY << 10)] = curb ? B.CURB : B.WALK;
  }
}
function genChunk(k) {
  const cx = k % NCX, cz = ((k / NCX) | 0) % NCZ, cy = (k / (NCX * NCZ)) | 0;
  const col = cx + cz * NCX;
  if (cy * CS >= colTop[col] + 2 && cy > 0) { CH[k] = null; return null; }
  const data = new Uint8Array(CS * CS * CS);
  const X0 = cx * CS, Y0 = cy * CS, Z0 = cz * CS;
  if (cy === 0) for (let lz = 0; lz < CS; lz++) for (let lx = 0; lx < CS; lx++) terrainCol(data, X0 + lx, Z0 + lz, lx, lz);
  for (const s of colS[col]) {
    const y0 = Math.max(s.y0, Y0), y1 = Math.min(s.y1, Y0 + CS); if (y1 <= y0) continue;
    const x0 = Math.max(s.x0, X0), x1 = Math.min(s.x1, X0 + CS), z0 = Math.max(s.z0, Z0), z1 = Math.min(s.z1, Z0 + CS);
    const f = s.f;
    for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) { let o = (x0 - X0) + ((z - Z0) << 5) + ((y - Y0) << 10); for (let x = x0; x < x1; x++, o++) { const v = f(x, y, z); if (v) data[o] = v === 255 ? 0 : v; } }
  }
  if (cy > 0) { let any = false; for (let i = 0; i < data.length; i++) if (data[i]) { any = true; break; } if (!any) { CH[k] = null; return null; } }
  CH[k] = data;
  if (cy === 0 && G.onColumnGen) G.onColumnGen(col);
  return data;
}
G.genChunk = genChunk;
function get(x, y, z) {
  if (y < 0) return 1;
  if (y >= H || x < 0 || z < 0 || x >= WX || z >= WZ) return 0;
  const k = (x >> 5) + (z >> 5) * NCX + (y >> 5) * (NCX * NCZ);
  let c = CH[k]; if (c === undefined) c = genChunk(k);
  return c === null ? 0 : c[(x & 31) + ((z & 31) << 5) + ((y & 31) << 10)];
}
G.get = get;
G.solidM = (x, y, z) => get(Math.floor(x / VS), Math.floor(y / VS), Math.floor(z / VS)) !== 0; // Meter
const dirtyS = new Set(); G.dirty = dirtyS;
function markDirty(x, y, z) {
  const add = (x, y, z) => { if (x < 0 || y < 0 || z < 0 || x >= WX || y >= H || z >= WZ) return; dirtyS.add((x >> 5) + (z >> 5) * NCX + (y >> 5) * (NCX * NCZ)); };
  add(x, y, z);
  const lx = x & 31, ly = y & 31, lz = z & 31;
  if (lx === 0) add(x - 1, y, z); if (lx === 31) add(x + 1, y, z);
  if (ly === 0) add(x, y - 1, z); if (ly === 31) add(x, y + 1, z);
  if (lz === 0) add(x, y, z - 1); if (lz === 31) add(x, y, z + 1);
}
function set(x, y, z, v) {
  if (y <= 0 || y >= H || x < 0 || z < 0 || x >= WX || z >= WZ) return;
  const k = (x >> 5) + (z >> 5) * NCX + (y >> 5) * (NCX * NCZ);
  let c = CH[k]; if (c === undefined) c = genChunk(k);
  if (c === null) { if (!v) return; c = CH[k] = new Uint8Array(CS * CS * CS); }
  const i = (x & 31) + ((z & 31) << 5) + ((y & 31) << 10);
  if (c[i] === v) return;
  c[i] = v; MOD[k] = 1; markDirty(x, y, z);
  if (G.onSet) G.onSet(x, y, z, v);
}
G.set = set; G.markDirty = markDirty;
G.inWater = (x, y, z) => { if (x < 0 || z < 0 || x >= WX || z >= WZ) return false; return TER[x + z * WX] === T.WATER && y < WL; }; // Voxel
G.groundY = function (x, z, fromY) { // Voxelhöhe des Bodens (erste freie Zelle über festem Voxel)
  for (let y = Math.min(H - 1, fromY | 0); y >= 0; y--) if (get(x, y, z)) return y + 1;
  return 1;
};
})();
