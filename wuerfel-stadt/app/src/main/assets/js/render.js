// Würfel-Stadt – Grafik: Mesher, Chunks, LOD, Himmel, Wasser, Wetter, Partikel
'use strict';
(function () {
const { VS, CS, WX, WZ, H, NCX, NCZ, NCY, GY, WL, PAL, FLG, B } = G;

// ---------- Renderer ----------
const renderer = new THREE.WebGLRenderer({ antialias: !matchMedia('(pointer: coarse)').matches, powerPreference: 'high-performance' });
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 2200);
scene.fog = new THREE.Fog(0xa8c8e8, 200, 900);
const hemi = new THREE.HemisphereLight(0xdfefff, 0x5a5044, 0.6); scene.add(hemi);
const shDir = new THREE.Vector3(); const sun = new THREE.DirectionalLight(0xfff2dd, 1.0); scene.add(sun); scene.add(sun.target);
sun.shadow.camera.left = -70; sun.shadow.camera.right = 70; sun.shadow.camera.top = 70; sun.shadow.camera.bottom = -70; sun.shadow.camera.near = 1; sun.shadow.camera.far = 500;
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06;
const flash = new THREE.PointLight(0xffaa55, 0, 60, 1.6); scene.add(flash);
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });
Object.assign(G, { renderer, scene, camera, hemi, sun, flash });

const PALF = new Float32Array(256 * 3);
for (let i = 0; i < 256; i++) { const c = new THREE.Color(PAL[i]); PALF[i * 3] = c.r; PALF[i * 3 + 1] = c.g; PALF[i * 3 + 2] = c.b; }
G.PALF = PALF;

// ---------- Materialien ----------
const U = { uGlow: { value: 0 }, uPow: { value: new Array(16).fill(1) }, uTime: { value: 0 }, uFlash: { value: 0 } };
G.U = U;
const vsHead = `
attribute float emi; varying float vEmi; varying vec3 vWP; varying vec3 vWN; varying float vPow;
uniform float uPow[16];
`;
const vsBody = `
#ifdef USE_INSTANCING
 vWP = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
#else
 vWP = (modelMatrix * vec4(transformed, 1.0)).xyz;
#endif
 vWN = normalize(mat3(modelMatrix) * objectNormal);
 vEmi = emi;
 int di = int(clamp(floor(vWP.x / 192.0), 0.0, 3.0)) + 4 * int(clamp(floor(vWP.z / 192.0), 0.0, 3.0));
 vPow = 1.0;
 for (int i = 0; i < 16; i++) { if (i == di) vPow = uPow[i]; }
`;
const fsHead = `
varying float vEmi; varying vec3 vWP; varying vec3 vWN; varying float vPow;
uniform float uVS; uniform float uGlow; uniform float uTime; uniform float uEdge;
float h3(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
`;
function makeVoxMat(vs, opts) {
  opts = opts || {};
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: !!opts.glass, opacity: opts.glass ? 0.5 : 1, depthWrite: !opts.glass, side: opts.side || THREE.FrontSide });
  m.extensions = { derivatives: true };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uVS = { value: vs }; sh.uniforms.uGlow = U.uGlow; sh.uniforms.uPow = U.uPow; sh.uniforms.uTime = U.uTime; sh.uniforms.uEdge = { value: opts.edge === undefined ? 1 : opts.edge };
    sh.vertexShader = vsHead + sh.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\n' + vsBody);
    sh.fragmentShader = fsHead + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 vp = vWP / uVS;
        vec3 cell = floor(vp - vWN * 0.5);
        float hh = h3(cell);
        // Details ausblenden, wenn ein Würfel kleiner als ~3 Pixel ist (verhindert Flimmern/Moiré in der Ferne)
        vec3 fw3 = fwidth(vp); float dfade = clamp(1.6 - max(max(fw3.x, fw3.y), fw3.z) * 3.0, 0.0, 1.0);
        diffuseColor.rgb *= 0.9 + 0.2 * mix(0.5, hh, dfade);
        vec3 fr = fract(vp); vec3 an = abs(vWN);
        vec2 uv = an.x > 0.5 ? fr.yz : (an.y > 0.5 ? fr.xz : fr.xy);
        vec2 ee = min(uv, 1.0 - uv);
        diffuseColor.rgb *= mix(1.0, mix(0.8, 1.0, smoothstep(0.0, 0.09, min(ee.x, ee.y))), uEdge * dfade);
        ${opts.glass ? `
        vec3 wc = floor(vWP / vec3(2.5, 3.0, 2.5));
        float lit = step(0.55, h3(wc)) * uGlow * vPow;
        diffuseColor.a = mix(diffuseColor.a, 0.9, lit);
        ` : ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float flick = (vEmi > 0.5 && hh < 0.05) ? step(0.5, fract(sin(floor(uTime * 7.0) + hh * 99.0) * 43758.5)) : 1.0;
        totalEmissiveRadiance += diffuseColor.rgb * vEmi * uGlow * vPow * flick * 1.4;
        ${opts.glass ? 'totalEmissiveRadiance += vec3(1.0, 0.8, 0.5) * lit * 0.9;' : ''}`);
  };
  m.customProgramCacheKey = () => 'vox' + (opts.glass ? 'g' : '') + (opts.edge === 0 ? 'n' : '');
  return m;
}
G.makeVoxMat = makeVoxMat;
const chunkMat = makeVoxMat(VS), glassMat = makeVoxMat(VS, { glass: true });
G.chunkMat = chunkMat; G.glassMat = glassMat;

// ---------- Greedy-Mesher mit AO ----------
const AOF = [0.42, 0.62, 0.82, 1.0];
class Scratch {
  constructor(n) { this.alloc(n); }
  alloc(n) { this.cap = n; this.pos = new Float32Array(n * 3); this.nor = new Int8Array(n * 3); this.col = new Uint8Array(n * 3); this.emi = new Uint8Array(n); this.idx = new Uint32Array(n * 1.5); this.nv = 0; this.ni = 0; }
  reset() { this.nv = 0; this.ni = 0; }
  grow() { const o = this; const n = new Scratch(o.cap * 2); n.pos.set(o.pos); n.nor.set(o.nor); n.col.set(o.col); n.emi.set(o.emi); n.idx.set(o.idx); n.nv = o.nv; n.ni = o.ni; Object.assign(this, n); }
}
const SO = new Scratch(60000), SG = new Scratch(20000);
let maskBuf = new Int32Array(64 * 64);
const tmpA = [0, 0, 0], tmpV = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
function meshPadded(P, sx, sy, sz, gl) {
  SO.reset(); SG.reset();
  const PX = sx + 2, PZ = sz + 2, PXZ = PX * PZ;
  const dims = [sx, sy, sz], stride = [1, PXZ, PX];
  const need = Math.max(sx * sy, sy * sz, sx * sz); if (maskBuf.length < need) maskBuf = new Int32Array(need);
  const mask = maskBuf, base = 1 + PX + PXZ;
  for (let a = 0; a < 3; a++) {
    const u = (a + 1) % 3, v = (a + 2) % 3, du = dims[u], dv = dims[v], da = dims[a], sa = stride[a], su = stride[u], sv = stride[v];
    for (let s = -1; s <= 1; s += 2) {
      for (let d = 0; d < da; d++) {
        let n = 0, any = false;
        for (let j = 0; j < dv; j++) {
          let p = base + d * sa + j * sv;
          for (let i = 0; i < du; i++, n++, p += su) {
            const id = P[p];
            if (!id) { mask[n] = 0; continue; }
            const q = p + s * sa, nid = P[q];
            if (nid && (!(FLG[nid] & 1) || (FLG[id] & 1))) { mask[n] = 0; continue; }
            let t;
            const a1 = (t = P[q - su]) && !(FLG[t] & 1) ? 1 : 0, a2 = (t = P[q + su]) && !(FLG[t] & 1) ? 1 : 0;
            const b1 = (t = P[q - sv]) && !(FLG[t] & 1) ? 1 : 0, b2 = (t = P[q + sv]) && !(FLG[t] & 1) ? 1 : 0;
            const c00 = (t = P[q - su - sv]) && !(FLG[t] & 1) ? 1 : 0, c10 = (t = P[q + su - sv]) && !(FLG[t] & 1) ? 1 : 0;
            const c11 = (t = P[q + su + sv]) && !(FLG[t] & 1) ? 1 : 0, c01 = (t = P[q - su + sv]) && !(FLG[t] & 1) ? 1 : 0;
            const o00 = (a1 && b1) ? 0 : 3 - (a1 + b1 + c00), o10 = (a2 && b1) ? 0 : 3 - (a2 + b1 + c10);
            const o11 = (a2 && b2) ? 0 : 3 - (a2 + b2 + c11), o01 = (a1 && b2) ? 0 : 3 - (a1 + b2 + c01);
            mask[n] = id | (o00 << 8) | (o10 << 10) | (o11 << 12) | (o01 << 14);
            any = true;
          }
        }
        if (!any) continue;
        for (let j = 0; j < dv; j++) for (let i = 0; i < du;) {
          const key = mask[j * du + i]; if (!key) { i++; continue; }
          let w = 1; while (i + w < du && mask[j * du + i + w] === key) w++;
          let h = 1;
          outer: while (j + h < dv) { const r = (j + h) * du + i; for (let k = 0; k < w; k++) if (mask[r + k] !== key) break outer; h++; }
          for (let jj = 0; jj < h; jj++) { const r = (j + jj) * du + i; for (let k = 0; k < w; k++) mask[r + k] = 0; }
          const id = key & 255, S = (FLG[id] & 1) ? SG : SO;
          if (S.nv + 4 > S.cap) S.grow();
          const ao = [(key >> 8) & 3, (key >> 10) & 3, (key >> 12) & 3, (key >> 14) & 3];
          const off = d + (s > 0 ? 1 : 0);
          const cu = [i, i + w, i + w, i], cv = [j, j, j + h, j + h];
          const order = s > 0 ? [0, 1, 2, 3] : [0, 3, 2, 1];
          const nv0 = S.nv, cr = PALF[id * 3], cg = PALF[id * 3 + 1], cb = PALF[id * 3 + 2], em = (FLG[id] & 2) ? 255 : 0;
          for (let c = 0; c < 4; c++) {
            const o = order[c], vi = S.nv * 3;
            tmpA[a] = off; tmpA[u] = cu[o]; tmpA[v] = cv[o];
            S.pos[vi] = tmpA[0]; S.pos[vi + 1] = tmpA[1]; S.pos[vi + 2] = tmpA[2];
            S.nor[vi] = a === 0 ? s * 127 : 0; S.nor[vi + 1] = a === 1 ? s * 127 : 0; S.nor[vi + 2] = a === 2 ? s * 127 : 0;
            const f = AOF[ao[o]] * 255;
            S.col[vi] = cr * f; S.col[vi + 1] = cg * f; S.col[vi + 2] = cb * f; S.emi[S.nv] = em;
            S.nv++;
          }
          const A0 = ao[order[0]], A1 = ao[order[1]], A2 = ao[order[2]], A3 = ao[order[3]];
          if (A0 + A2 < A1 + A3) { S.idx[S.ni++] = nv0; S.idx[S.ni++] = nv0 + 1; S.idx[S.ni++] = nv0 + 3; S.idx[S.ni++] = nv0 + 1; S.idx[S.ni++] = nv0 + 2; S.idx[S.ni++] = nv0 + 3; }
          else { S.idx[S.ni++] = nv0; S.idx[S.ni++] = nv0 + 1; S.idx[S.ni++] = nv0 + 2; S.idx[S.ni++] = nv0; S.idx[S.ni++] = nv0 + 2; S.idx[S.ni++] = nv0 + 3; }
          i += w;
        }
      }
    }
  }
  return { o: SO.nv ? toGeo(SO) : null, g: SG.nv ? toGeo(SG) : null };
}
function toGeo(S) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(S.pos.slice(0, S.nv * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(S.nor.slice(0, S.nv * 3), 3, true));
  g.setAttribute('color', new THREE.BufferAttribute(S.col.slice(0, S.nv * 3), 3, true));
  g.setAttribute('emi', new THREE.BufferAttribute(S.emi.slice(0, S.nv), 1, true));
  g.setIndex(new THREE.BufferAttribute(S.nv > 65535 ? S.idx.slice(0, S.ni) : new Uint16Array(S.idx.subarray(0, S.ni)), 1));
  g.computeBoundingSphere();
  return g;
}
G.meshPadded = meshPadded;
// Gitter (x + z*sx + y*sx*sz) -> Geometrien
G.meshGrid = function (grid, sx, sy, sz) {
  const PX = sx + 2, PY = sy + 2, PZ = sz + 2, P = new Uint8Array(PX * PY * PZ);
  for (let y = 0; y < sy; y++) for (let z = 0; z < sz; z++) { const src = z * sx + y * sx * sz; P.set(grid.subarray(src, src + sx), 1 + (z + 1) * PX + (y + 1) * PX * PZ); }
  return meshPadded(P, sx, sy, sz);
};

// ---------- Chunk-Verwaltung ----------
const NCH = NCX * NCZ * NCY;
const meshes = new Array(NCH);
const colState = new Uint8Array(NCX * NCZ); // 0 nichts, 1 Warteschlange, 2 fertig
const colPin = new Uint8Array(NCX * NCZ);
G.colState = colState; G.colPin = colPin;
const PAD = new Uint8Array(34 * 34 * 34);
let padFar = false;
const farBuilt = new Set(), DETAIL_R = 26; // m: innerhalb dieses Abstands werden Möbel gemeshed
function chunkFar(k) { const cx = k % NCX, cz = ((k / NCX) | 0) % NCZ, cy = (k / (NCX * NCZ)) | 0, p = G.player ? G.player.pos : null; if (!p) return false; const dx = Math.max(0, Math.abs((cx + 0.5) * CS * VS - p.x) - 4), dz = Math.max(0, Math.abs((cz + 0.5) * CS * VS - p.z) - 4), dy = Math.max(0, Math.abs((cy + 0.5) * CS * VS - p.y) - 4); return dx * dx + dz * dz + dy * dy > DETAIL_R * DETAIL_R; }
function fillPad(k) {
  const cx = k % NCX, cz = ((k / NCX) | 0) % NCZ, cy = (k / (NCX * NCZ)) | 0;
  const X0 = cx * CS, Y0 = cy * CS, Z0 = cz * CS;
  const data = G.CH[k];
  for (let y = -1; y <= CS; y++) for (let z = -1; z <= CS; z++) {
    const o = (z + 1) * 34 + (y + 1) * 1156;
    if (y >= 0 && y < CS && z >= 0 && z < CS) {
      if (data) PAD.set(data.subarray((z << 5) + (y << 10), (z << 5) + (y << 10) + 32), o + 1); else PAD.fill(0, o + 1, o + 33);
      if (padFar && data) for (let i = o + 1; i < o + 33; i++) if (FLG[PAD[i]] & 128) PAD[i] = 0;
      PAD[o] = G.get(X0 - 1, Y0 + y, Z0 + z); PAD[o + 33] = G.get(X0 + CS, Y0 + y, Z0 + z);
    } else for (let x = -1; x <= CS; x++) PAD[o + x + 1] = G.get(X0 + x, Y0 + y, Z0 + z);
  }
}
// Chunks werden pro Säule (cx,cz) zu je einem Mesh (opak + Glas) zusammengefügt: wenige Draw-Calls
const colMesh = new Array(NCX * NCZ), colDirty = new Set();
function buildChunk(k) {
  const old = meshes[k];
  if (old) { if (old.o) old.o.dispose(); if (old.g) old.g.dispose(); meshes[k] = null; }
  const c = k % (NCX * NCZ); if (colState[c] === 2) colDirty.add(c); // beim ersten Laden erst zusammenfügen, wenn die Säule fertig ist
  let data = G.CH[k]; if (data === undefined) data = G.genChunk(k);
  if (!data) return;
  padFar = chunkFar(k); if (padFar) farBuilt.add(k); else farBuilt.delete(k);
  fillPad(k); padFar = false;
  const r = meshPadded(PAD, CS, CS, CS);
  meshes[k] = (r.o || r.g) ? r : null;
}
function mergeParts(parts) { // [geo, yOffset]
  let nv = 0, ni = 0; for (const [g] of parts) { nv += g.attributes.position.count; ni += g.index.count; }
  const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 3), col = new Uint8Array(nv * 3), emi = new Uint8Array(nv), idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let v = 0, i = 0;
  for (const [g, yo] of parts) {
    const P = g.attributes.position.array, n = g.attributes.position.count;
    pos.set(P, v * 3); if (yo) for (let j = 1; j < n * 3; j += 3) pos[v * 3 + j] += yo;
    nor.set(g.attributes.normal.array, v * 3); col.set(g.attributes.color.array, v * 3); emi.set(g.attributes.emi.array, v);
    const I = g.index.array; for (let j = 0; j < I.length; j++) idx[i + j] = I[j] + v;
    v += n; i += I.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3, true));
  g.setAttribute('emi', new THREE.BufferAttribute(emi, 1, true));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return g;
}
function rebuildColumn(c) {
  const cx = c % NCX, cz = (c / NCX) | 0;
  let cm = colMesh[c];
  if (cm) { for (const m of cm) { scene.remove(m); m.geometry.dispose(); } colMesh[c] = null; }
  const po = [], pg = [];
  for (let cy = 0; cy < NCY; cy++) { const r = meshes[c + cy * NCX * NCZ]; if (!r) continue; if (r.o) po.push([r.o, cy * CS]); if (r.g) pg.push([r.g, cy * CS]); }
  const list = [];
  for (const [parts, mat] of [[po, chunkMat], [pg, glassMat]]) {
    if (!parts.length) continue;
    const m = new THREE.Mesh(mergeParts(parts), mat);
    m.position.set(cx * CS * VS, 0, cz * CS * VS); m.scale.setScalar(VS);
    m.castShadow = mat === chunkMat; m.receiveShadow = true;
    m.matrixAutoUpdate = false; m.updateMatrix();
    scene.add(m); list.push(m);
  }
  colMesh[c] = list.length ? list : null;
}
function freeColumn(c) {
  for (let cy = 0; cy < NCY; cy++) {
    const k = c + cy * NCX * NCZ, old = meshes[k];
    if (old) { if (old.o) old.o.dispose(); if (old.g) old.g.dispose(); meshes[k] = null; }
    if (!G.MOD[k]) G.CH[k] = undefined;
  }
  colDirty.add(c);
  colState[c] = 0;
}
const queue = []; let qDirty = false;
const CM = { R: 90, budget: 7 };
G.CM = CM;
let lastPC = -1, scanT = 0;
G.onSet = (x, y, z) => {
  const c = (x >> 5) + (z >> 5) * NCX;
  if (!colPin[c]) {
    colPin[c] = 1;
    pinLoad.push(c);
    for (const s of G.colS[c]) if (s.b && !s.b.damaged) { s.b.damaged = true; for (let cz = s.b.z0 >> 5; cz <= (s.b.z0 + s.b.d) >> 5; cz++) for (let cx = s.b.x0 >> 5; cx <= (s.b.x0 + s.b.w) >> 5; cx++) { colPin[cx + cz * NCX] = 1; pinLoad.push(cx + cz * NCX); } }
    scanT = 0; // beschädigte Gebäude vollständig laden (sonst schweben Teile ohne LOD-Box)
  }
};
const pinLoad = [];
function scan(px, pz) {
  const R = CM.R / VS, rc = Math.ceil(R / CS) + 1;
  const pcx = Math.floor(px / VS / CS), pcz = Math.floor(pz / VS / CS);
  const want = [];
  const consider = (cx, cz) => {
    if (cx < 0 || cz < 0 || cx >= NCX || cz >= NCZ) return;
    const c = cx + cz * NCX; if (colState[c]) return;
    colState[c] = 1; want.push(c);
  };
  while (pinLoad.length) { const c = pinLoad.pop(); consider(c % NCX, (c / NCX) | 0); }
  for (let dz = -rc; dz <= rc; dz++) for (let dx = -rc; dx <= rc; dx++) {
    const cx = pcx + dx, cz = pcz + dz;
    const ddx = Math.max(0, Math.abs(dx) - 0.5) * CS, ddz = Math.max(0, Math.abs(dz) - 0.5) * CS;
    if (ddx * ddx + ddz * ddz > R * R) continue;
    consider(cx, cz);
  }
  // nahe Gebäude komplett laden
  for (const b of G.buildings) {
    const dx = Math.max(b.x0 - px / VS, 0, px / VS - (b.x0 + b.w)), dz = Math.max(b.z0 - pz / VS, 0, pz / VS - (b.z0 + b.d));
    if (dx * dx + dz * dz < R * R) { b.near = true; for (let cz = b.z0 >> 5; cz <= (b.z0 + b.d) >> 5; cz++) for (let cx = b.x0 >> 5; cx <= (b.x0 + b.w) >> 5; cx++) consider(cx, cz); }
    else b.near = false;
  }
  for (const c of want) for (let cy = 0; cy < NCY; cy++) { if (cy * CS >= G.colTop[c] + 2 && cy > 0) break; queue.push(c + cy * NCX * NCZ); }
  if (want.length) qDirty = true;
  // entladen
  const keep = (R + 3 * CS) * VS;
  for (let c = 0; c < NCX * NCZ; c++) {
    if (colState[c] !== 2 || colPin[c]) continue;
    const cx = c % NCX, cz = (c / NCX) | 0;
    const dx = (cx + 0.5) * CS * VS - px, dz = (cz + 0.5) * CS * VS - pz;
    if (dx * dx + dz * dz > keep * keep) {
      let inB = false; for (const s of G.colS[c]) if (s.b && s.b.near) { inB = true; break; }
      if (!inB) freeColumn(c);
    }
  }
}
function colDone(c) { for (let cy = 0; cy < NCY; cy++) { const k = c + cy * NCX * NCZ; if (queue.includes(k)) return false; } return true; }
G.updateChunks = function (px, pz, dt) {
  scanT -= dt;
  const pc = Math.floor(px / VS / CS) + Math.floor(pz / VS / CS) * NCX;
  if (pc !== lastPC || scanT <= 0) { scan(px, pz); lastPC = pc; scanT = 1; for (const k of farBuilt) if (!meshes[k]) farBuilt.delete(k); else if (!chunkFar(k)) G.dirty.add(k); }
  const t0 = performance.now();
  // zuerst geänderte Chunks
  if (G.dirty.size) {
    const arr = [...G.dirty];
    arr.sort((a, b) => cd(a) - cd(b));
    for (const k of arr) {
      G.dirty.delete(k);
      const c = k % (NCX * NCZ);
      if (colState[c] === 2 || colPin[c]) { buildChunk(k); colDirty.add(c); }
      if (performance.now() - t0 > CM.budget) break;
    }
  }
  if (qDirty) { queue.sort((a, b) => cd(b) - cd(a)); qDirty = false; }
  const touched = new Set();
  while (queue.length && performance.now() - t0 < CM.budget) {
    const k = queue.pop(); buildChunk(k); touched.add(k % (NCX * NCZ));
  }
  for (const c of touched) if (colDone(c)) { colState[c] = 2; colDirty.add(c); }
  // Säulen zusammenfügen, aber das Zeitbudget beachten (Rest im nächsten Bild)
  if (colDirty.size) { const tm = performance.now(); let n = 0; for (const c of colDirty) { colDirty.delete(c); rebuildColumn(c); n++; if (performance.now() - tm > CM.budget * 0.6 && n >= 1) break; } }
  function cd(k) { const c = k % (NCX * NCZ), cx = c % NCX, cz = (c / NCX) | 0, cy = (k / (NCX * NCZ)) | 0; const dx = (cx + .5) * 8 - px, dz = (cz + .5) * 8 - pz, dy = (cy + .5) * 8 - (G.player ? G.player.pos.y : 4); return dx * dx + dz * dz + dy * dy * 0.3; }
  return queue.length;
};
G.chunkQueueLen = () => queue.length;
G.chunksNear = function (px, pz, r) { let n = 0; const rr = (r / VS / CS) ** 2; for (const k of queue) { const c = k % (NCX * NCZ), dx = (c % NCX) + 0.5 - px / VS / CS, dz = ((c / NCX) | 0) + 0.5 - pz / VS / CS; if (dx * dx + dz * dz < rr) n++; } return n; };

// ---------- LOD: entfernte Gebäude ----------
const lodGeo = new THREE.BoxGeometry(1, 1, 1); lodGeo.translate(0, 0.5, 0);
lodGeo.setAttribute('emi', new THREE.BufferAttribute(new Float32Array(lodGeo.attributes.position.count), 1));
const lodMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
lodMat.extensions = { derivatives: true };
lodMat.onBeforeCompile = (sh) => {
  sh.uniforms.uGlow = U.uGlow; sh.uniforms.uPow = U.uPow; sh.uniforms.uTime = U.uTime;
  sh.vertexShader = vsHead + sh.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\n' + vsBody);
  sh.fragmentShader = `varying float vEmi; varying vec3 vWP; varying vec3 vWN; varying float vPow; uniform float uGlow;
   float h3(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }\n` + sh.fragmentShader
    .replace('#include <color_fragment>', `#include <color_fragment>
      float win = 0.0; float lit = 0.0;
      if (abs(vWN.y) < 0.5) {
        float al = abs(vWN.x) > 0.5 ? vWP.z : vWP.x;
        float fy = fract(vWP.y / 3.0), fa = fract(al / 2.0);
        win = step(0.3, fy) * step(fy, 0.8) * step(0.2, fa);
        float wf = clamp(max(fwidth(al / 2.0), fwidth(vWP.y / 3.0)) * 3.0 - 0.6, 0.0, 1.0); win = mix(win, 0.4, wf);
        lit = step(0.55, h3(floor(vec3(al / 2.0, vWP.y / 3.0, abs(vWN.x) > 0.5 ? vWP.x : vWP.z)))) * uGlow * vPow * win;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32, 0.42, 0.52), win * 0.85);
      } else diffuseColor.rgb *= 0.7;`)
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(1.0, 0.8, 0.5) * lit * 0.8;');
};
let lodMesh = null; const lodList = [];
function buildLOD() {
  for (const b of G.buildings) {
    const tiers = b.tiers || [{ h: 0, ins: 0 }];
    const top = b.kind === 'house' ? b.floors * 11 + (b.d >> 2) : b.h + (b.arch || 0) * 0.6;
    for (let i = 0; i < tiers.length; i++) {
      const t = tiers[i], h1 = i + 1 < tiers.length ? tiers[i + 1].h : top;
      if (h1 <= t.h) continue;
      lodList.push({ b, x: (b.x0 + t.ins) * VS, z: (b.z0 + t.ins) * VS, w: (b.w - 2 * t.ins) * VS, d: (b.d - 2 * t.ins) * VS, y: (GY + t.h) * VS, h: (h1 - t.h) * VS, c: PAL[b.wall || B.CONC] });
    }
  }
  lodMesh = new THREE.InstancedMesh(lodGeo, lodMat, lodList.length);
  const m = new THREE.Matrix4(), col = new THREE.Color();
  lodList.forEach((l, i) => { m.makeScale(l.w, l.h, l.d); m.setPosition(l.x + l.w / 2, l.y, l.z + l.d / 2); lodMesh.setMatrixAt(i, m); lodMesh.setColorAt(i, col.setHex(l.c)); l.vis = true; });
  lodMesh.frustumCulled = false; scene.add(lodMesh);
}
buildLOD();
let lodT = 0;
G.updateLOD = function (dt) {
  lodT -= dt; if (lodT > 0) return; lodT = 0.4;
  const m = new THREE.Matrix4(); let ch = false;
  for (let i = 0; i < lodList.length; i++) {
    const l = lodList[i], b = l.b;
    let hide = b.damaged;
    if (!hide && b.near) { hide = true; for (let cz = b.z0 >> 5; cz <= (b.z0 + b.d - 1) >> 5 && hide; cz++) for (let cx = b.x0 >> 5; cx <= (b.x0 + b.w - 1) >> 5; cx++) if (colState[cx + cz * NCX] !== 2) { hide = false; break; } }
    if (hide === !l.vis) continue;
    l.vis = !hide; ch = true;
    if (hide) m.makeScale(0, 0, 0); else { m.makeScale(l.w, l.h, l.d); m.setPosition(l.x + l.w / 2, l.y, l.z + l.d / 2); }
    lodMesh.setMatrixAt(i, m);
  }
  if (ch) lodMesh.instanceMatrix.needsUpdate = true;
};

// ---------- Ferner Boden ----------
const mapCan = document.createElement('canvas'); mapCan.width = 768; mapCan.height = 768;
{
  const cx = mapCan.getContext('2d'), img = cx.createImageData(768, 768);
  const TC = { 0: [78, 143, 54], 1: [58, 58, 63], 2: [168, 166, 158], 3: [40, 80, 110], 4: [70, 70, 74], 5: [180, 176, 168], 6: [143, 138, 128], 7: [125, 123, 118], 8: [216, 200, 144], 9: [125, 123, 118] };
  for (let z = 0; z < 768; z++) for (let x = 0; x < 768; x++) {
    const t = G.TER[x * 4 + 2 + (z * 4 + 2) * WX], c = TC[t] || [255, 0, 255], i = (x + z * 768) * 4;
    img.data[i] = c[0]; img.data[i + 1] = c[1]; img.data[i + 2] = c[2]; img.data[i + 3] = t === 3 ? 0 : 255;
  }
  cx.putImageData(img, 0, 0);
}
G.mapCan = mapCan;
const groundTex = new THREE.CanvasTexture(mapCan); groundTex.magFilter = THREE.NearestFilter;
const groundMat = new THREE.MeshLambertMaterial({ map: groundTex, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4 });
const UG = { uC: { value: new THREE.Vector2() }, uR: { value: 60 } };
groundMat.onBeforeCompile = (sh) => {
  sh.uniforms.uC = UG.uC; sh.uniforms.uR = UG.uR;
  sh.vertexShader = 'varying vec3 vW;\n' + sh.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\n vW = (modelMatrix * vec4(transformed,1.0)).xyz;');
  sh.fragmentShader = 'varying vec3 vW; uniform vec2 uC; uniform float uR;\n' + sh.fragmentShader.replace('void main() {', 'void main() {\n if (distance(vW.xz, uC) < uR) discard;');
};
const ground = new THREE.Mesh(new THREE.PlaneGeometry(WX * VS * 3, WZ * VS * 3), groundMat);
ground.rotation.x = -Math.PI / 2; ground.position.set(WX * VS / 2, GY * VS - 0.03, WZ * VS / 2);
groundTex.wrapS = groundTex.wrapT = THREE.ClampToEdgeWrapping;
{ const uv = ground.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) { uv.setXY(i, uv.getX(i) * 3 - 1, uv.getY(i) * 3 - 1); } }
// außerhalb der Karte: Grasland
const outer = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshLambertMaterial({ color: 0x4a8434 }));
outer.rotation.x = -Math.PI / 2; outer.position.set(WX * VS / 2, GY * VS - 0.2, WZ * VS / 2);
scene.add(outer);
ground.renderOrder = -1; scene.add(ground);

// ---------- Himmel ----------
const skyU = { sunDir: { value: new THREE.Vector3(0, 1, 0) }, day: { value: 1 }, cloud: { value: 0.3 }, time: { value: 0 }, flash: { value: 0 }, dark: { value: 0 } };
const sky = new THREE.Mesh(new THREE.SphereGeometry(2000, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
  vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }',
  fragmentShader: `varying vec3 vD; uniform vec3 sunDir; uniform float day, cloud, time, flash, dark;
  float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
  float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
  float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<5;i++){ v+=a*n(p); p*=2.03; a*=0.5; } return v; }
  void main(){
    vec3 d = normalize(vD); float y = max(d.y, 0.0);
    float sd = max(dot(d, sunDir), 0.0);
    float dusk = clamp(1.0 - abs(sunDir.y) * 4.0, 0.0, 1.0);
    vec3 zen = mix(vec3(0.01,0.02,0.06), vec3(0.18,0.42,0.85), day);
    vec3 hor = mix(vec3(0.04,0.06,0.12), vec3(0.68,0.82,0.95), day);
    hor = mix(hor, vec3(1.0,0.55,0.3), dusk * 0.7 * pow(sd, 2.0) + dusk * 0.25);
    vec3 col = mix(hor, zen, pow(y, 0.5));
    col = mix(col, vec3(0.45,0.48,0.52) * (0.25 + day * 0.75), dark);
    col += vec3(1.0, 0.85, 0.6) * pow(sd, 600.0) * 4.0 * (1.0 - dark) * step(-0.05, sunDir.y);
    col += vec3(1.0, 0.7, 0.4) * pow(sd, 8.0) * 0.35 * (1.0 - dark);
    if (day < 0.5 && d.y > 0.0) { vec2 sp = d.xz / (d.y + 0.2) * 300.0; float st = step(0.996, h(floor(sp))); col += st * (0.5 - day) * 1.6 * (1.0 - dark); }
    if (d.y > 0.0) {
      vec2 cp = d.xz / (d.y + 0.1) * 2.0 + vec2(time * 0.01, time * 0.004);
      float c = smoothstep(1.0 - cloud - 0.25, 1.0 - cloud + 0.35, fbm(cp));
      vec3 cc = mix(vec3(0.15,0.16,0.2), vec3(1.0,0.98,0.95), day) * (1.0 - dark * 0.5);
      cc = mix(cc, vec3(1.0,0.6,0.4), dusk * 0.4);
      col = mix(col, cc, c * smoothstep(0.0, 0.15, d.y) * 0.9);
    }
    col += flash * vec3(0.8, 0.85, 1.0);
    gl_FragColor = vec4(col, 1.0);
  }`
}));
sky.renderOrder = -2; sky.frustumCulled = false; scene.add(sky);

// ---------- Wasser ----------
const waterU = { time: U.uTime, sunDir: skyU.sunDir, day: skyU.day, fogC: { value: new THREE.Color() }, fogN: { value: 100 }, fogF: { value: 800 }, rough: { value: 0.3 } };
const waterMat = new THREE.ShaderMaterial({
  transparent: true, uniforms: waterU,
  vertexShader: `uniform float time; varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0);
    w.y += sin(w.x*0.6+time*1.3)*0.05 + sin(w.z*0.8-time*1.1)*0.05; vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: `uniform float time, day, fogN, fogF, rough; uniform vec3 sunDir; uniform vec3 fogC; varying vec3 vW;
   void main(){
    vec3 n = normalize(vec3(cos(vW.x*0.6+time*1.3)*0.06 + cos(vW.x*2.3+vW.z*1.7+time*2.1)*0.04*rough*3.0, 1.0, cos(vW.z*0.8-time*1.1)*0.06 + sin(vW.z*2.9-vW.x*1.3+time*1.7)*0.04*rough*3.0));
    vec3 v = normalize(cameraPosition - vW);
    float fr = pow(1.0 - max(dot(n, v), 0.0), 3.0) * 0.85 + 0.1;
    vec3 deep = mix(vec3(0.01,0.03,0.05), vec3(0.05,0.22,0.28), day);
    vec3 skyc = mix(vec3(0.03,0.05,0.1), vec3(0.6,0.78,0.92), day);
    vec3 col = mix(deep, skyc, fr);
    vec3 r = reflect(-v, n); col += vec3(1.0,0.9,0.7) * pow(max(dot(r, sunDir), 0.0), 200.0) * 3.0 * day;
    float fd = smoothstep(fogN, fogF, length(cameraPosition - vW));
    gl_FragColor = vec4(mix(col, fogC, fd), 0.88);
   }`
});
for (const r of G.waterRects) {
  const w = (r.x1 - r.x0) * VS, d = (r.z1 - r.z0) * VS;
  const g = new THREE.PlaneGeometry(w, d, Math.max(1, Math.min(200, w / 2 | 0)), Math.max(1, Math.min(200, d / 2 | 0))); g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, waterMat); m.position.set((r.x0 * VS + r.x1 * VS) / 2, WL * VS - 0.1, (r.z0 * VS + r.z1 * VS) / 2); scene.add(m);
}

// ---------- Regen ----------
const RN = 4000;
const rainPos = new Float32Array(RN * 6), rainSeed = new Float32Array(RN * 3);
for (let i = 0; i < RN; i++) { rainSeed[i * 3] = Math.random(); rainSeed[i * 3 + 1] = Math.random(); rainSeed[i * 3 + 2] = Math.random(); }
const rainGeo = new THREE.BufferGeometry(); rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xaab8cc, transparent: true, opacity: 0.45 }));
rain.frustumCulled = false; rain.visible = false; scene.add(rain);
let rainT = 0;
function updateRain(dt, cam, amount) {
  rain.visible = amount > 0.01; if (!rain.visible) return;
  rainT += dt;
  const n = Math.floor(RN * amount), A = 50, Hh = 36;
  for (let i = 0; i < n; i++) {
    const sx = rainSeed[i * 3], sy = rainSeed[i * 3 + 1], sz = rainSeed[i * 3 + 2];
    const x = cam.x + ((sx * A - cam.x * 0.0) % A + A) % A - A / 2, z = cam.z + (sz * A) - A / 2;
    const y = cam.y + Hh / 2 - (((sy + rainT * 0.9) % 1) * Hh);
    const o = i * 6; rainPos[o] = x; rainPos[o + 1] = y; rainPos[o + 2] = z; rainPos[o + 3] = x + 0.05; rainPos[o + 4] = y - 0.7; rainPos[o + 5] = z + 0.02;
  }
  rainGeo.setDrawRange(0, n * 2); rainGeo.attributes.position.needsUpdate = true;
}

// ---------- Tag/Nacht + Wetter ----------
const W = G.world = { time: 10.5, timeSpeed: 1, weather: 'klar', fog: 0, cloud: 0.25, rain: 0, storm: false, flashT: 0, nextBolt: 8, wetTarget: null };
const WEATHER = { klar: { cloud: 0.2, rain: 0, fog: 0, dark: 0 }, wolkig: { cloud: 0.6, rain: 0, fog: 0.15, dark: 0.25 }, regen: { cloud: 0.85, rain: 0.7, fog: 0.4, dark: 0.55 }, nebel: { cloud: 0.5, rain: 0, fog: 1, dark: 0.35 }, gewitter: { cloud: 1, rain: 1, fog: 0.5, dark: 0.75 } };
G.WEATHER = WEATHER;
let wcur = { cloud: 0.2, rain: 0, fog: 0, dark: 0 };
G.setWeather = (w) => { W.weather = w; };
const tmpC1 = new THREE.Color(), tmpC2 = new THREE.Color();
G.updateWorld = function (dt) {
  W.time = (W.time + dt * W.timeSpeed / 30) % 24; // 1 Stunde = 30 s
  const tw = WEATHER[W.weather];
  for (const k in wcur) wcur[k] += (tw[k] - wcur[k]) * Math.min(1, dt * 0.3);
  const a = (W.time - 6) / 12 * Math.PI, el = Math.sin(a);
  const sd = skyU.sunDir.value.set(Math.cos(a) * 0.8, el, 0.45).normalize();
  const day = THREE.MathUtils.smoothstep(el, -0.12, 0.25);
  skyU.day.value = day; skyU.cloud.value = wcur.cloud; skyU.time.value += dt; skyU.dark.value = wcur.dark;
  U.uTime.value += dt;
  U.uGlow.value = 1 - THREE.MathUtils.smoothstep(el, -0.05, 0.18) + wcur.dark * 0.3;
  const dusk = Math.max(0, 1 - Math.abs(el) * 4);
  sun.color.setRGB(1, 0.85 - dusk * 0.3, 0.7 - dusk * 0.4);
  sun.intensity = Math.max(0, el > 0 ? (0.25 + 0.85 * Math.min(1, el * 3)) : 0) * (1 - wcur.dark * 0.8);
  // Mondlicht
  if (el <= 0) { sun.intensity = 0.12 * (1 - wcur.dark); sun.color.setRGB(0.6, 0.7, 1.0); sd.set(-Math.cos(a) * 0.8, -el, 0.45).normalize(); }
  G.sunDir = sd;
  hemi.intensity = (0.12 + 0.55 * day) * (1 - wcur.dark * 0.4);
  hemi.color.setRGB(0.85 + 0.1 * day, 0.9, 1.0);
  // Gewitter
  W.flashT = Math.max(0, W.flashT - dt * 3);
  if (W.weather === 'gewitter') {
    W.nextBolt -= dt;
    if (W.nextBolt <= 0) { W.nextBolt = 5 + Math.random() * 12; W.flashT = 1; if (G.onLightning) G.onLightning(); }
  }
  const fl = W.flashT > 0 ? (Math.sin(W.flashT * 40) > 0 ? W.flashT : 0) : 0;
  skyU.flash.value = fl * 0.8; hemi.intensity += fl * 1.5;
  // Nebel / Fog-Farbe
  tmpC1.setRGB(0.68, 0.82, 0.95).multiplyScalar(0.15 + 0.85 * day);
  tmpC2.setRGB(0.5, 0.52, 0.55).multiplyScalar(0.2 + 0.8 * day);
  tmpC1.lerp(tmpC2, wcur.dark);
  if (dusk > 0 && el > -0.1) tmpC1.lerp(tmpC2.setRGB(0.95, 0.6, 0.4), dusk * 0.35);
  scene.fog.color.copy(tmpC1); renderer.setClearColor(tmpC1);
  const far = (CM.R + 650) * (1 - wcur.fog * 0.85);
  scene.fog.near = Math.max(10, far * 0.25 * (1 - wcur.fog * 0.7)); scene.fog.far = far;
  waterU.fogC.value.copy(tmpC1); waterU.fogN.value = scene.fog.near; waterU.fogF.value = scene.fog.far; waterU.rough.value = 0.3 + wcur.rain;
  G.rainAmount = wcur.rain;
  G.night = U.uGlow.value > 0.5;
};
G.updateCameraFX = function (dt) {
  const c = camera.position;
  sky.position.copy(c);
  updateRain(dt, c, wcur.rain);
  if (G.sunDir) {
    const p = G.player ? G.player.pos : c;
    // Schattenkamera nur in groben Schritten bewegen (sonst flimmern die Schatten ständig)
    const tx = Math.round(p.x / 4) * 4, ty = Math.round(p.y / 4) * 4, tz = Math.round(p.z / 4) * 4;
    if (shDir.lengthSq() === 0 || shDir.angleTo(G.sunDir) > 0.02) shDir.copy(G.sunDir);
    sun.target.position.set(tx, ty, tz); sun.position.set(tx + shDir.x * 200, ty + shDir.y * 200, tz + shDir.z * 200);
  }
  UG.uC.value.set(G.player ? G.player.pos.x : c.x, G.player ? G.player.pos.z : c.z); UG.uR.value = Math.max(0, CM.R - 12);
  flash.intensity *= Math.max(0, 1 - dt * 7);
};

// ---------- Partikel: Trümmerwürfel ----------
const boxG = new THREE.BoxGeometry(1, 1, 1);
const pMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
const MOV = 2500, RES = 7000;
const movMesh = new THREE.InstancedMesh(boxG, pMat, MOV), resMesh = new THREE.InstancedMesh(boxG, pMat, RES);
movMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
const cTmp = new THREE.Color(1, 1, 1);
for (let i = 0; i < MOV; i++) movMesh.setColorAt(i, cTmp);
const zero = new THREE.Matrix4().makeScale(0, 0, 0);
for (let i = 0; i < RES; i++) { resMesh.setColorAt(i, cTmp); resMesh.setMatrixAt(i, zero); }
movMesh.count = 0; movMesh.frustumCulled = false; resMesh.frustumCulled = false;
movMesh.castShadow = true; resMesh.receiveShadow = true;
scene.add(movMesh, resMesh);
const P = { n: 0, x: new Float32Array(MOV), y: new Float32Array(MOV), z: new Float32Array(MOV), vx: new Float32Array(MOV), vy: new Float32Array(MOV), vz: new Float32Array(MOV), rx: new Float32Array(MOV), ry: new Float32Array(MOV), s: new Float32Array(MOV), life: new Float32Array(MOV), c: new Uint32Array(MOV), f: new Uint8Array(MOV) };
const RP = { i: 0, x: new Float32Array(RES), y: new Float32Array(RES), z: new Float32Array(RES), s: new Float32Array(RES) };
// f: 1 Blut, 2 Glas, 4 Funke, 8 bleibt nicht liegen
G.debris = function (x, y, z, vx, vy, vz, color, size, flags) {
  let i = P.n;
  if (i >= MOV) { i = (Math.random() * MOV) | 0; } else P.n++;
  P.x[i] = x; P.y[i] = y; P.z[i] = z; P.vx[i] = vx; P.vy[i] = vy; P.vz[i] = vz; P.rx[i] = Math.random() * 6; P.ry[i] = Math.random() * 6;
  P.s[i] = size; P.life[i] = flags & 4 ? 0.5 + Math.random() * 0.4 : 25; P.c[i] = color; P.f[i] = flags || 0;
};
const dm = new THREE.Object3D();
function restP(i) {
  const k = RP.i; RP.i = (RP.i + 1) % RES;
  RP.x[k] = P.x[i]; RP.y[k] = P.y[i]; RP.z[k] = P.z[i]; RP.s[k] = P.s[i];
  dm.position.set(P.x[i], P.y[i], P.z[i]); dm.rotation.set(0, P.ry[i], 0); dm.scale.setScalar(P.s[i]); dm.updateMatrix();
  resMesh.setMatrixAt(k, dm.matrix); resMesh.setColorAt(k, cTmp.setHex(P.c[i]));
  resMesh.instanceMatrix.needsUpdate = true; resMesh.instanceColor.needsUpdate = true;
}
function killP(i) {
  const j = --P.n;
  if (i !== j) { P.x[i] = P.x[j]; P.y[i] = P.y[j]; P.z[i] = P.z[j]; P.vx[i] = P.vx[j]; P.vy[i] = P.vy[j]; P.vz[i] = P.vz[j]; P.rx[i] = P.rx[j]; P.ry[i] = P.ry[j]; P.s[i] = P.s[j]; P.life[i] = P.life[j]; P.c[i] = P.c[j]; P.f[i] = P.f[j]; }
}
G.clearResting = function (x, y, z, r) { // Meter
  const r2 = r * r; let ch = false;
  for (let k = 0; k < RES; k++) { if (!RP.s[k]) continue; const dx = RP.x[k] - x, dy = RP.y[k] - y, dz = RP.z[k] - z; if (dx * dx + dy * dy + dz * dz < r2) { RP.s[k] = 0; resMesh.setMatrixAt(k, zero); ch = true; } }
  if (ch) resMesh.instanceMatrix.needsUpdate = true;
};
G.updateDebris = function (dt) {
  const g = 14;
  for (let i = P.n - 1; i >= 0; i--) {
    P.life[i] -= dt;
    if (P.life[i] <= 0) { killP(i); continue; }
    const f = P.f[i];
    P.vy[i] -= g * dt;
    const inW = G.inWater((P.x[i] / VS) | 0, (P.y[i] / VS) | 0, (P.z[i] / VS) | 0);
    if (inW) { P.vx[i] *= 0.9; P.vy[i] *= 0.9; P.vz[i] *= 0.9; }
    const nx = P.x[i] + P.vx[i] * dt, ny = P.y[i] + P.vy[i] * dt, nz = P.z[i] + P.vz[i] * dt;
    const gx = Math.floor(nx / VS), gy = Math.floor(ny / VS), gz = Math.floor(nz / VS);
    if (G.get(gx, gy, gz)) {
      if (f & 1) { // Blut färbt die Fläche
        const v = G.get(gx, gy, gz);
        if (v !== B.BLOOD && v !== B.BLOOD2 && !(FLG[v] & 1) && !(FLG[v] & 16)) G.set(gx, gy, gz, Math.random() < 0.5 ? B.BLOOD : B.BLOOD2);
        killP(i); continue;
      }
      if (f & 4) { killP(i); continue; }
      const hitY = G.get(Math.floor(P.x[i] / VS), gy, Math.floor(P.z[i] / VS));
      if (hitY && P.vy[i] < 0) {
        if (P.vy[i] > -2.5 && Math.abs(P.vx[i]) + Math.abs(P.vz[i]) < 2.5) {
          P.y[i] = (gy + 1) * VS + P.s[i] / 2;
          if (!(f & 8)) restP(i);
          killP(i); continue;
        }
        P.vy[i] *= -0.25; P.vx[i] *= 0.6; P.vz[i] *= 0.6;
      } else { if (G.get(gx, Math.floor(P.y[i] / VS), Math.floor(P.z[i] / VS))) P.vx[i] *= -0.35; else P.vz[i] *= -0.35; }
      continue;
    }
    P.x[i] = nx; P.y[i] = ny; P.z[i] = nz; P.rx[i] += dt * P.vx[i] * 2; P.ry[i] += dt * P.vz[i] * 2;
    if (ny < 0) killP(i);
  }
  for (let i = 0; i < P.n; i++) {
    dm.position.set(P.x[i], P.y[i], P.z[i]); dm.rotation.set(P.rx[i], P.ry[i], 0);
    const s = P.f[i] & 4 ? P.s[i] * Math.min(1, P.life[i] * 3) : P.s[i]; dm.scale.setScalar(s); dm.updateMatrix();
    movMesh.setMatrixAt(i, dm.matrix); movMesh.setColorAt(i, cTmp.setHex(P.c[i]));
  }
  movMesh.count = P.n; movMesh.instanceMatrix.needsUpdate = true; if (movMesh.instanceColor) movMesh.instanceColor.needsUpdate = true;
};
G.debrisCount = () => P.n;

// ---------- Partikel: Rauch, Staub, Feuer, Funken (Sprites) ----------
function makeFX(additive, N) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 4), size = new Float32Array(N);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aCol', new THREE.BufferAttribute(col, 4)); geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { uScale: { value: innerHeight }, fogC: waterU.fogC, fogN: waterU.fogN, fogF: waterU.fogF, light: { value: 1 } },
    vertexShader: `attribute vec4 aCol; attribute float aSize; uniform float uScale; varying vec4 vC; varying float vF; uniform float fogN, fogF;
      void main(){ vC = aCol; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv; gl_PointSize = aSize * uScale / max(0.1, -mv.z); vF = smoothstep(fogN, fogF, -mv.z); }`,
    fragmentShader: `varying vec4 vC; varying float vF; uniform vec3 fogC; uniform float light;
      void main(){ vec2 p = gl_PointCoord - 0.5; float d = length(p); if (d > 0.5) discard; float a = smoothstep(0.5, 0.15, d) * vC.a;
      vec3 c = vC.rgb * ${additive ? '1.0' : 'light'}; ${additive ? 'gl_FragColor = vec4(c * a * (1.0 - vF), 1.0);' : 'gl_FragColor = vec4(mix(c, fogC, vF), a);'} }`
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; scene.add(pts);
  const D = { n: 0, N, pos, col, size, geo, mat, vx: new Float32Array(N), vy: new Float32Array(N), vz: new Float32Array(N), life: new Float32Array(N), max: new Float32Array(N), s0: new Float32Array(N), s1: new Float32Array(N), type: new Uint8Array(N), r: new Float32Array(N), g: new Float32Array(N), b: new Float32Array(N), a: new Float32Array(N) };
  return D;
}
const FXN = makeFX(false, 2500), FXA = makeFX(true, 2000);
addEventListener('resize', () => { FXN.mat.uniforms.uScale.value = innerHeight; FXA.mat.uniforms.uScale.value = innerHeight; });
// type: 0 Rauch, 1 Staub, 2 Feuer, 3 Funke, 4 Mündungsfeuer, 5 Wasser
G.fx = function (type, x, y, z, vx, vy, vz, size, life, r, g, b, a) {
  const D = (type === 2 || type === 3 || type === 4) ? FXA : FXN;
  let i = D.n; if (i >= D.N) i = (Math.random() * D.N) | 0; else D.n++;
  D.pos[i * 3] = x; D.pos[i * 3 + 1] = y; D.pos[i * 3 + 2] = z; D.vx[i] = vx; D.vy[i] = vy; D.vz[i] = vz;
  D.life[i] = life; D.max[i] = life; D.s0[i] = size; D.s1[i] = type === 0 ? size * 4 : type === 1 ? size * 3 : type === 2 ? size * 0.3 : size;
  D.type[i] = type; D.r[i] = r; D.g[i] = g; D.b[i] = b; D.a[i] = a;
};
function updFX(D, dt) {
  for (let i = D.n - 1; i >= 0; i--) {
    D.life[i] -= dt;
    if (D.life[i] <= 0) {
      const j = --D.n;
      if (i !== j) { D.pos[i * 3] = D.pos[j * 3]; D.pos[i * 3 + 1] = D.pos[j * 3 + 1]; D.pos[i * 3 + 2] = D.pos[j * 3 + 2]; D.vx[i] = D.vx[j]; D.vy[i] = D.vy[j]; D.vz[i] = D.vz[j]; D.life[i] = D.life[j]; D.max[i] = D.max[j]; D.s0[i] = D.s0[j]; D.s1[i] = D.s1[j]; D.type[i] = D.type[j]; D.r[i] = D.r[j]; D.g[i] = D.g[j]; D.b[i] = D.b[j]; D.a[i] = D.a[j]; }
      continue;
    }
    const t = 1 - D.life[i] / D.max[i], ty = D.type[i];
    if (ty === 0) { D.vy[i] += 0.8 * dt; D.vx[i] *= 1 - dt * 0.8; D.vz[i] *= 1 - dt * 0.8; D.vy[i] *= 1 - dt * 0.5; }
    else if (ty === 1) { D.vy[i] -= 0.6 * dt; D.vx[i] *= 1 - dt * 1.5; D.vz[i] *= 1 - dt * 1.5; D.vy[i] *= 1 - dt * 1.5; }
    else if (ty === 2) { D.vy[i] += 3 * dt; D.vx[i] *= 1 - dt * 2; D.vz[i] *= 1 - dt * 2; }
    else if (ty === 3 || ty === 5) D.vy[i] -= 12 * dt;
    D.pos[i * 3] += D.vx[i] * dt; D.pos[i * 3 + 1] += D.vy[i] * dt; D.pos[i * 3 + 2] += D.vz[i] * dt;
    D.size[i] = D.s0[i] + (D.s1[i] - D.s0[i]) * t;
    let r = D.r[i], g = D.g[i], b = D.b[i], a = D.a[i];
    if (ty === 2) { r = 1; g = 0.9 - t * 0.7; b = 0.4 - t * 0.4; a = (1 - t) * D.a[i]; if (t > 0.6) { r *= 0.6; g *= 0.4; } }
    else if (ty === 0 || ty === 1) a = D.a[i] * Math.min(1, t * 6) * (1 - t);
    else a = D.a[i] * (1 - t);
    D.col[i * 4] = r; D.col[i * 4 + 1] = g; D.col[i * 4 + 2] = b; D.col[i * 4 + 3] = a;
  }
  D.geo.setDrawRange(0, D.n);
  D.geo.attributes.position.needsUpdate = true; D.geo.attributes.aCol.needsUpdate = true; D.geo.attributes.aSize.needsUpdate = true;
}
G.updateFX = function (dt) {
  FXN.mat.uniforms.light.value = 0.25 + 0.75 * skyU.day.value;
  updFX(FXN, dt); updFX(FXA, dt);
};
G.fxCount = () => FXN.n + FXA.n;

G.setQuality = function (q) {
  G.quality = q;
  const pr = Math.min(devicePixelRatio || 1, 2);
  if (q === 0) { CM.R = 40; renderer.setPixelRatio(Math.min(pr, 1) * 0.75); renderer.shadowMap.enabled = false; CM.budget = 5; }
  if (q === 1) { CM.R = 52; renderer.setPixelRatio(Math.min(pr, 1)); renderer.shadowMap.enabled = false; CM.budget = 6; }
  if (q === 2) { CM.R = 92; renderer.setPixelRatio(Math.min(pr, 1.5)); renderer.shadowMap.enabled = true; sun.shadow.mapSize.set(2048, 2048); CM.budget = 9; }
  sun.castShadow = renderer.shadowMap.enabled;
  if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
  lastPC = -1;
};
})();
