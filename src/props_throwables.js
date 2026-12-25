import * as THREE from 'three';

/* =====================================================================
 * VANGUARD FIELD V5.0 — Optimized 3D Props & Throwables Module
 * Sources: recurso_3d_caja_madera.zip, recursos_3d_municion_botiquin.zip,
 *          recursos_3d_arrojadizos.zip, recurso_3d_granada_hielo_navidad.zip
 * Mobile-optimized: shared textures/materials, per-material geometry merge,
 * zero per-projectile PointLights. NO static import/export.
 * ===================================================================== */

export const THROWABLE_TYPES = Object.freeze([
  { id: 'frag', name: 'Frag M67', short: 'FRAG', desc: 'Explosión radial con metralla' },
  { id: 'smoke', name: 'Humo M18', short: 'HUMO', desc: 'Cortina táctica bloquea visión IA' },
  { id: 'molotov', name: 'Molotov', short: 'MOLOTOV', desc: 'Se rompe al impactar y quema en área' }
]);

export const GRENADE_SKINS = Object.freeze([
  { id: 'default', name: 'Militar M67', price: 0, desc: 'Acabado táctico verde oliva' },
  { id: 'navidad', name: 'Hielo Navidad', price: 350, desc: 'Cristales de hielo, nieve y cuchara caramelo' }
]);

export function getThrowableMeta(id) {
  return THROWABLE_TYPES.find((t) => t.id === id) || THROWABLE_TYPES[0];
}

export function getGrenadeSkinMeta(id) {
  return GRENADE_SKINS.find((s) => s.id === id) || GRENADE_SKINS[0];
}

// ---------------------------------------------------------------------
// Shared lightweight cache + safe BufferGeometry merge by material
// ---------------------------------------------------------------------
const _PT_CACHE = {
  tex: {},
  mat: {},
  crateTemplate: null
};

function _ptRoundedRectShape(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function _ptMergeGeos(geos) {
  if (!geos || geos.length === 0) return null;
  const normalized = [];
  let totalVerts = 0;

  for (let i = 0; i < geos.length; i++) {
    const src = geos[i];
    if (!src || !src.attributes || !src.attributes.position) continue;
    const g = src.index ? src.toNonIndexed() : src.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    const count = g.attributes.position.count;
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    normalized.push(g);
    totalVerts += count;
  }
  if (normalized.length === 0 || totalVerts === 0) return null;

  const posOut = new Float32Array(totalVerts * 3);
  const normOut = new Float32Array(totalVerts * 3);
  const uvOut = new Float32Array(totalVerts * 2);
  let off3 = 0;
  let off2 = 0;

  for (let i = 0; i < normalized.length; i++) {
    const g = normalized[i];
    const p = g.attributes.position.array;
    const n = g.attributes.normal.array;
    const u = g.attributes.uv.array;
    posOut.set(p, off3);
    normOut.set(n, off3);
    uvOut.set(u, off2);
    off3 += p.length;
    off2 += u.length;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(posOut, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normOut, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvOut, 2));
  merged.computeBoundingSphere();
  return merged;
}

// Merge direct mesh children of `container` grouped by material + vertex-color batching
let _ptVcMat = null;
function _mergeDirectMeshesByMaterial(container, skipSet = null) {
  const buckets = new Map();
  const vcMeshes = [];
  const toRemove = [];
  for (let i = 0; i < container.children.length; i++) {
    const ch = container.children[i];
    if (!ch.isMesh) continue;
    if (skipSet && skipSet.has(ch)) continue;
    if (ch.userData && ch.userData.noMerge) continue;
    const mat = ch.material;
    const isSolidVc = Boolean(
      mat && !mat.map && !mat.transparent &&
      (!mat.emissive || mat.emissive.getHex() === 0) &&
      (mat.isMeshStandardMaterial || mat.isMeshLambertMaterial) &&
      mat.color
    );
    if (isSolidVc) {
      vcMeshes.push(ch);
    } else {
      if (!buckets.has(mat)) buckets.set(mat, []);
      buckets.get(mat).push(ch);
    }
    toRemove.push(ch);
  }
  if (toRemove.length <= 1) return;

  const localMat = new THREE.Matrix4();
  if (vcMeshes.length >= 2) {
    if (!_ptVcMat) _ptVcMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    let totalVerts = 0;
    const geos = [];
    const cols = [];
    for (let i = 0; i < vcMeshes.length; i++) {
      const m = vcMeshes[i];
      m.updateMatrix();
      localMat.copy(m.matrix);
      const src = m.geometry;
      if (!src || !src.attributes || !src.attributes.position) continue;
      const g = src.index ? src.toNonIndexed() : src.clone();
      g.applyMatrix4(localMat);
      if (!g.attributes.normal) g.computeVertexNormals();
      const cnt = g.attributes.position.count;
      if (!g.attributes.uv) {
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(cnt * 2), 2));
      }
      totalVerts += cnt;
      geos.push(g);
      cols.push(m.material.color);
    }
    if (totalVerts > 0) {
      const posOut = new Float32Array(totalVerts * 3);
      const normOut = new Float32Array(totalVerts * 3);
      const uvOut = new Float32Array(totalVerts * 2);
      const colOut = new Float32Array(totalVerts * 3);
      let off3 = 0, off2 = 0;
      for (let i = 0; i < geos.length; i++) {
        const g = geos[i];
        const p = g.attributes.position.array;
        const n = g.attributes.normal.array;
        const u = g.attributes.uv.array;
        posOut.set(p, off3);
        normOut.set(n, off3);
        uvOut.set(u, off2);
        const c = cols[i];
        const r = c.r, gr = c.g, b = c.b;
        const end = off3 + p.length;
        for (let k = off3; k < end; k += 3) {
          colOut[k] = r;
          colOut[k + 1] = gr;
          colOut[k + 2] = b;
        }
        off3 = end;
        off2 += u.length;
        g.dispose();
      }
      const merged = new THREE.BufferGeometry();
      merged.setAttribute('position', new THREE.BufferAttribute(posOut, 3));
      merged.setAttribute('normal', new THREE.BufferAttribute(normOut, 3));
      merged.setAttribute('uv', new THREE.BufferAttribute(uvOut, 2));
      merged.setAttribute('color', new THREE.BufferAttribute(colOut, 3));
      merged.computeBoundingSphere();

      const out = new THREE.Mesh(merged, _ptVcMat);
      out.renderOrder = vcMeshes[0].renderOrder || 0;
      out.userData._ptMerged = true;
      for (let i = 0; i < vcMeshes.length; i++) container.remove(vcMeshes[i]);
      container.add(out);
    }
  }

  buckets.forEach((meshes, mat) => {
    if (meshes.length <= 1) return;
    const geos = [];
    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i];
      m.updateMatrix();
      localMat.copy(m.matrix);
      const clone = m.geometry.clone();
      clone.applyMatrix4(localMat);
      geos.push(clone);
    }
    const merged = _ptMergeGeos(geos);
    for (let i = 0; i < geos.length; i++) geos[i].dispose();
    if (!merged) return;

    const first = meshes[0];
    const out = new THREE.Mesh(merged, mat);
    out.renderOrder = first.renderOrder || 0;
    out.userData._ptMerged = true;
    for (let i = 0; i < meshes.length; i++) {
      container.remove(meshes[i]);
    }
    container.add(out);
  });
}

// ---------------------------------------------------------------------
// Cached procedural canvas textures (compact 256px for mobile VRAM)
// ---------------------------------------------------------------------
function _getWoodTex(key, baseHex, seed) {
  if (_PT_CACHE.tex[key]) return _PT_CACHE.tex[key];
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  const planks = 5;
  const plankH = 256 / planks;
  for (let p = 0; p < planks; p++) {
    const y0 = p * plankH;
    const shade = ((p * 17 + seed * 7) % 19) - 9;
    ctx.fillStyle = shade >= 0
      ? `rgba(255, 225, 185, ${shade * 0.008})`
      : `rgba(20, 10, 4, ${-shade * 0.011})`;
    ctx.fillRect(0, y0, 256, plankH);

    for (let g = 0; g < 26; g++) {
      const gy = y0 + ((g * 9.3 + p * 17) % plankH);
      const alpha = 0.05 + ((g * 7 + p) % 5) * 0.02;
      ctx.fillStyle = g % 3 === 0
        ? `rgba(32, 18, 8, ${alpha})`
        : `rgba(185, 140, 92, ${alpha * 0.65})`;
      ctx.fillRect(0, gy, 256, 1 + (g % 2));
    }
    if (p === 1 || p === 3) {
      const kx = 45 + ((p * 91 + seed * 29) % 165);
      const ky = y0 + plankH * 0.5;
      ctx.fillStyle = 'rgba(38, 22, 10, 0.36)';
      ctx.beginPath(); ctx.ellipse(kx, ky, 9, 4, 0.08, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(24, 13, 6, 0.45)';
      ctx.beginPath(); ctx.ellipse(kx, ky, 4, 2, 0.08, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(18, 10, 4, 0.62)';
    ctx.fillRect(0, y0, 256, 2);
    ctx.fillStyle = 'rgba(220, 175, 120, 0.14)';
    ctx.fillRect(0, y0 + 2, 256, 1.5);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  _PT_CACHE.tex[key] = tex;
  return tex;
}

function _getCrateStencilTex() {
  if (_PT_CACHE.tex.crateStencil) return _PT_CACHE.tex.crateStencil;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);
  ctx.fillStyle = 'rgba(28, 22, 16, 0.78)';
  ctx.strokeStyle = 'rgba(28, 22, 16, 0.78)';
  ctx.lineWidth = 3;
  ctx.strokeRect(36, 58, 184, 140);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 22px monospace';
  ctx.fillText('CARGO 04-B', 128, 100);
  ctx.font = '700 14px monospace';
  ctx.fillText('HEAVY // 68 KG', 128, 134);
  ctx.font = '700 12px monospace';
  ctx.fillText('HANDLE WITH CARE', 128, 166);
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 65; i++) {
    const rx = Math.abs((Math.sin(i * 17.3) * 43758.5) % 1) * 256;
    const ry = Math.abs((Math.sin(i * 53.9) * 29183.1) % 1) * 256;
    ctx.beginPath(); ctx.arc(rx, ry, 0.9 + (i % 3) * 0.7, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  _PT_CACHE.tex.crateStencil = tex;
  return tex;
}

function _getMedLabelTex() {
  if (_PT_CACHE.tex.medLabel) return _PT_CACHE.tex.medLabel;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 80;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#22262b';
  ctx.fillRect(8, 8, 240, 64);
  ctx.fillStyle = '#b92b27';
  ctx.fillRect(8, 8, 8, 64);
  ctx.fillStyle = '#edf1f3';
  ctx.font = '700 19px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('FIRST AID KIT', 27, 32);
  ctx.fillStyle = '#aeb6be';
  ctx.font = '600 10px monospace';
  ctx.fillText('TRAUMA TYPE-II // STERILE', 27, 55);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  _PT_CACHE.tex.medLabel = tex;
  return tex;
}

function _getAmmoStencilTex() {
  if (_PT_CACHE.tex.ammoStencil) return _PT_CACHE.tex.ammoStencil;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 128);
  ctx.fillStyle = '#d8b654';
  ctx.strokeStyle = '#d8b654';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(12, 12, 232, 104);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 22px monospace';
  ctx.fillText('5.56 MM NATO', 128, 44);
  ctx.font = '700 15px monospace';
  ctx.fillText('840 RDS M855', 128, 71);
  ctx.font = '600 11px monospace';
  ctx.fillText('LOT LC-26-04 LINKED', 128, 96);
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 65; i++) {
    const rx = Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1) * 256;
    const ry = Math.abs((Math.sin(i * 78.233) * 43758.5453) % 1) * 128;
    ctx.beginPath(); ctx.arc(rx, ry, 0.8 + (i % 3) * 0.6, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  _PT_CACHE.tex.ammoStencil = tex;
  return tex;
}

function _getSmokeStencilTex() {
  if (_PT_CACHE.tex.smokeStencil) return _PT_CACHE.tex.smokeStencil;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 128);
  ctx.fillStyle = '#dec052';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 23px monospace';
  ctx.fillText('M18 SMOKE', 128, 38);
  ctx.font = '700 13px monospace';
  ctx.fillText('GRENADE HAND', 128, 66);
  ctx.font = '600 10px monospace';
  ctx.fillText('GREEN HC // LOT 26-09', 128, 92);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  _PT_CACHE.tex.smokeStencil = tex;
  return tex;
}

function _getMolotovLabelTex() {
  if (_PT_CACHE.tex.molotovLabel) return _PT_CACHE.tex.molotovLabel;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#c8be9d';
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = '#7c2b1e';
  ctx.fillRect(0, 9, 256, 7);
  ctx.fillRect(0, 112, 256, 7);
  ctx.strokeStyle = '#332c24';
  ctx.lineWidth = 2;
  ctx.strokeRect(10, 22, 236, 84);
  ctx.fillStyle = '#2a241d';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 21px serif';
  ctx.fillText('RESERVA 750', 128, 54);
  ctx.font = '600 10px monospace';
  ctx.fillStyle = '#5a4d3c';
  ctx.fillText('ALCOHOL 96% // INFLAMABLE', 128, 82);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  _PT_CACHE.tex.molotovLabel = tex;
  return tex;
}

function _getCandyCaneTex() {
  if (_PT_CACHE.tex.candyCane) return _PT_CACHE.tex.candyCane;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#eef4f8';
  ctx.fillRect(0, 0, 64, 128);
  ctx.fillStyle = '#b51b24';
  for (let y = -64; y < 192; y += 18) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(64, y + 32);
    ctx.lineTo(64, y + 41);
    ctx.lineTo(0, y + 9);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  _PT_CACHE.tex.candyCane = tex;
  return tex;
}

// ---------------------------------------------------------------------
// 1. WOODEN CRATE (recurso_3d_caja_madera.zip) — shared merged template
// ---------------------------------------------------------------------
function _buildWoodCrateTemplate() {
  if (_PT_CACHE.crateTemplate) return _PT_CACHE.crateTemplate;
  const raw = new THREE.Group();
  const matPlank = new THREE.MeshStandardMaterial({ map: _getWoodTex('woodMain', '#7d5633', 1), roughness: 0.84, metalness: 0.04 });
  const matFrame = new THREE.MeshStandardMaterial({ map: _getWoodTex('woodFrame', '#664324', 3), roughness: 0.88, metalness: 0.04 });
  const matInner = new THREE.MeshStandardMaterial({ color: 0x261a10, roughness: 0.95, metalness: 0.0 });
  const matSteel = new THREE.MeshStandardMaterial({ color: 0x34393f, roughness: 0.42, metalness: 0.78 });
  const matNail = new THREE.MeshStandardMaterial({ color: 0x676f78, roughness: 0.36, metalness: 0.85 });
  const matStencil = new THREE.MeshStandardMaterial({
    map: _getCrateStencilTex(),
    transparent: true,
    roughness: 0.85,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1
  });

  const add = (parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    if (rx || ry || rz) mesh.rotation.set(rx, ry, rz);
    parent.add(mesh);
    return mesh;
  };

  const S = 1.24;
  const skidH = 0.08;
  const bodyY = skidH + S / 2;
  const coreS = S - 0.12;
  const beamT = 0.11;
  const beamD = 0.07;
  const half = S / 2;
  const edgeOffset = half - beamT / 2;

  for (const sx of [-S * 0.34, S * 0.34]) {
    add(raw, new THREE.BoxGeometry(0.16, skidH, S - 0.04), matFrame, sx, skidH / 2, 0);
  }
  add(raw, new THREE.BoxGeometry(coreS, coreS, coreS), matPlank, 0, bodyY, 0);
  add(raw, new THREE.BoxGeometry(coreS - 0.08, 0.02, coreS - 0.08), matInner, 0, bodyY + coreS / 2 + 0.002, 0);

  const pillarGeo = new THREE.BoxGeometry(beamT, S, beamT);
  for (const px of [-edgeOffset, edgeOffset]) {
    for (const pz of [-edgeOffset, edgeOffset]) {
      add(raw, pillarGeo, matFrame, px, bodyY, pz);
    }
  }
  const railXGeo = new THREE.BoxGeometry(S - beamT * 2, beamT, beamD);
  const railZGeo = new THREE.BoxGeometry(beamD, beamT, S - beamT * 2);
  for (const py of [-edgeOffset, edgeOffset]) {
    for (const pz of [-half + beamD / 2, half - beamD / 2]) add(raw, railXGeo, matFrame, 0, bodyY + py, pz);
    for (const px of [-half + beamD / 2, half - beamD / 2]) add(raw, railZGeo, matFrame, px, bodyY + py, 0);
  }

  const diagLen = Math.sqrt(2) * (S - beamT * 2.05);
  const diagGeo = new THREE.BoxGeometry(diagLen, 0.115, 0.048);
  const faceZ = coreS / 2 + 0.022;
  add(raw, diagGeo, matFrame, 0, bodyY, faceZ, 0, 0, Math.PI / 4);
  add(raw, diagGeo, matFrame, 0, bodyY, -faceZ, 0, 0, -Math.PI / 4);
  add(raw, diagGeo, matFrame, -faceZ, bodyY, 0, 0, Math.PI / 2, Math.PI / 4);
  add(raw, diagGeo, matFrame, faceZ, bodyY, 0, 0, Math.PI / 2, -Math.PI / 4);

  const slatCount = 4;
  const slatSpan = S - beamT * 2.1;
  const slatW = slatSpan / slatCount - 0.016;
  const slatGeo = new THREE.BoxGeometry(slatSpan, 0.036, slatW);
  for (let i = 0; i < slatCount; i++) {
    const sz = -slatSpan / 2 + (i + 0.5) * (slatSpan / slatCount);
    add(raw, slatGeo, matPlank, 0, bodyY + coreS / 2 + 0.026, sz);
  }

  const bracketArm = 0.19, bracketThick = 0.018, bracketW = 0.095;
  const bGeoX = new THREE.BoxGeometry(bracketArm, bracketW, bracketThick);
  const bGeoZ = new THREE.BoxGeometry(bracketThick, bracketW, bracketArm);
  const bGeoY = new THREE.BoxGeometry(bracketW, bracketArm, bracketThick);
  const nailGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.028, 6);
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cx = sx * (half + 0.004);
        const cy = bodyY + sy * (half + 0.004);
        const cz = sz * (half + 0.004);
        add(raw, bGeoX, matSteel, cx - sx * bracketArm / 2, cy - sy * bracketW / 2, cz);
        add(raw, bGeoZ, matSteel, cx, cy - sy * bracketW / 2, cz - sz * bracketArm / 2);
        add(raw, bGeoY, matSteel, cx - sx * bracketW / 2, cy - sy * bracketArm / 2, cz);
        add(raw, nailGeo, matNail, cx - sx * 0.13, cy - sy * 0.048, cz + sz * 0.006, Math.PI / 2, 0, 0);
        add(raw, nailGeo, matNail, cx + sx * 0.006, cy - sy * 0.048, cz - sz * 0.13, 0, 0, Math.PI / 2);
      }
    }
  }

  const stencilGeo = new THREE.PlaneGeometry(0.76, 0.76);
  add(raw, stencilGeo, matStencil, 0, bodyY, coreS / 2 + 0.004);
  add(raw, stencilGeo, matStencil, 0, bodyY, -coreS / 2 - 0.004, 0, Math.PI, 0);
  add(raw, stencilGeo, matStencil, coreS / 2 + 0.004, bodyY, 0, 0, Math.PI / 2, 0);
  add(raw, stencilGeo, matStencil, -coreS / 2 - 0.004, bodyY, 0, 0, -Math.PI / 2, 0);

  _mergeDirectMeshesByMaterial(raw);
  const parts = [];
  raw.children.forEach((ch) => {
    if (ch.isMesh) parts.push({ geometry: ch.geometry, material: ch.material });
  });
  _PT_CACHE.crateTemplate = { parts, baseSize: S, totalHeight: skidH + S + 0.04 };
  return _PT_CACHE.crateTemplate;
}

export function createWoodCrateModel(scale = 1.0) {
  const tpl = _buildWoodCrateTemplate();
  const group = new THREE.Group();
  group.name = 'CajaMadera';
  for (let i = 0; i < tpl.parts.length; i++) {
    const p = tpl.parts[i];
    const m = new THREE.Mesh(p.geometry, p.material);
    m.castShadow = false;
    m.receiveShadow = true;
    group.add(m);
  }
  group.scale.setScalar(scale);
  group.userData.sizeXZ = tpl.baseSize * scale;
  group.userData.sizeY = tpl.totalHeight * scale;
  return group;
}

// ---------------------------------------------------------------------
// 2. MEDKIT (recursos_3d_municion_botiquin.zip/assets/botiquin.js)
// ---------------------------------------------------------------------
function _getMedkitMats() {
  if (_PT_CACHE.mat.med) return _PT_CACHE.mat.med;
  _PT_CACHE.mat.med = {
    shell: new THREE.MeshStandardMaterial({ color: 0xd6dcd9, roughness: 0.34, metalness: 0.08 }),
    inner: new THREE.MeshStandardMaterial({ color: 0xd0d7d5, roughness: 0.55, metalness: 0.04 }),
    red: new THREE.MeshStandardMaterial({ color: 0x9b1a16, roughness: 0.36, metalness: 0.12 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x1a1e23, roughness: 0.72, metalness: 0.18 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x7c848c, roughness: 0.28, metalness: 0.85 }),
    gauze: new THREE.MeshStandardMaterial({ color: 0xf4f5f2, roughness: 0.88, metalness: 0.0 }),
    foil: new THREE.MeshStandardMaterial({ color: 0xc2ccd4, roughness: 0.32, metalness: 0.72 }),
    bottle: new THREE.MeshStandardMaterial({ color: 0x3878a8, roughness: 0.22, metalness: 0.1 }),
    orange: new THREE.MeshStandardMaterial({ color: 0xd96b27, roughness: 0.42, metalness: 0.06 }),
    label: new THREE.MeshStandardMaterial({ map: _getMedLabelTex(), roughness: 0.42, metalness: 0.08 })
  };
  return _PT_CACHE.mat.med;
}

export function createMedkitPickupModel(scale = 0.68) {
  const m = _getMedkitMats();
  const group = new THREE.Group();
  group.name = 'Botiquin';
  const add = (parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    if (rx || ry || rz) mesh.rotation.set(rx, ry, rz);
    parent.add(mesh);
    return mesh;
  };

  const W = 1.06, D = 0.76, baseH = 0.24, lidH = 0.18;
  const baseGeo = new THREE.ExtrudeGeometry(_ptRoundedRectShape(W, D, 0.09), {
    depth: baseH, bevelEnabled: true, bevelThickness: 0.024, bevelSize: 0.022, bevelSegments: 2
  });
  baseGeo.rotateX(Math.PI / 2);
  add(group, baseGeo, m.shell, 0, baseH + 0.026, 0);

  const footGeo = new THREE.CylinderGeometry(0.04, 0.045, 0.024, 8);
  for (const fx of [-W / 2 + 0.12, W / 2 - 0.12]) {
    for (const fz of [-D / 2 + 0.12, D / 2 - 0.12]) add(group, footGeo, m.trim, fx, 0.012, fz);
  }

  const trimShape = _ptRoundedRectShape(W + 0.036, D + 0.036, 0.095);
  trimShape.holes.push(_ptRoundedRectShape(W - 0.06, D - 0.06, 0.06));
  const trimGeo = new THREE.ExtrudeGeometry(trimShape, { depth: 0.042, bevelEnabled: false });
  trimGeo.rotateX(Math.PI / 2);
  add(group, trimGeo, m.trim, 0, baseH + 0.056, 0);

  add(group, new THREE.BoxGeometry(W - 0.12, 0.03, D - 0.12), m.inner, 0, baseH + 0.03, 0);
  add(group, new THREE.BoxGeometry(0.024, 0.12, D - 0.14), m.trim, -0.06, baseH + 0.075, 0);
  add(group, new THREE.BoxGeometry(W / 2 - 0.08, 0.11, 0.024), m.trim, 0.21, baseH + 0.07, 0.02);

  // Gauze rolls
  const gzGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.14, 10);
  const gzCoreGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.144, 8);
  for (const gz of [-0.15, 0.02, 0.19]) {
    add(group, gzGeo, m.gauze, -0.28, baseH + 0.095, gz, 0, 0, Math.PI / 2);
    add(group, gzCoreGeo, m.trim, -0.28, baseH + 0.095, gz, 0, 0, Math.PI / 2);
  }
  // Bottles
  for (const bx of [0.14, 0.31]) {
    add(group, new THREE.CylinderGeometry(0.052, 0.054, 0.14, 10), m.bottle, bx, baseH + 0.085, -0.15, Math.PI / 2, 0, 0);
    add(group, new THREE.CylinderGeometry(0.034, 0.036, 0.042, 8), m.shell, bx, baseH + 0.085, -0.06, Math.PI / 2, 0, 0);
    add(group, new THREE.CylinderGeometry(0.055, 0.055, 0.06, 10), m.red, bx, baseH + 0.085, -0.15, Math.PI / 2, 0, 0);
  }
  // Foil pouches + injector
  for (let i = 0; i < 2; i++) {
    add(group, new THREE.BoxGeometry(0.24, 0.032, 0.17), m.foil, 0.22, baseH + 0.055 + i * 0.036, 0.18, 0, i * 0.08, 0);
    add(group, new THREE.BoxGeometry(0.244, 0.008, 0.036), m.red, 0.22, baseH + 0.072 + i * 0.036, 0.18, 0, i * 0.08, 0);
  }
  add(group, new THREE.CylinderGeometry(0.022, 0.022, 0.28, 8), m.shell, 0.22, baseH + 0.065, -0.02, 0, 0, Math.PI / 2);
  add(group, new THREE.CylinderGeometry(0.024, 0.024, 0.06, 8), m.orange, 0.06, baseH + 0.065, -0.02, 0, 0, Math.PI / 2);
  add(group, new THREE.CylinderGeometry(0.023, 0.023, 0.08, 8), m.red, 0.22, baseH + 0.065, -0.02, 0, 0, Math.PI / 2);

  // Front handle
  const hy = baseH / 2 + 0.04, hz = D / 2 + 0.02;
  add(group, new THREE.BoxGeometry(0.055, 0.09, 0.065), m.trim, -0.22, hy, hz);
  add(group, new THREE.BoxGeometry(0.055, 0.09, 0.065), m.trim, 0.22, hy, hz);
  add(group, new THREE.BoxGeometry(0.034, 0.04, 0.095), m.trim, -0.22, hy, hz + 0.05);
  add(group, new THREE.BoxGeometry(0.034, 0.04, 0.095), m.trim, 0.22, hy, hz + 0.05);
  add(group, new THREE.CylinderGeometry(0.026, 0.026, 0.44, 10), m.red, 0, hy, hz + 0.095, 0, 0, Math.PI / 2);

  // Hinged lid
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, baseH + 0.055, -D / 2 - 0.015);
  group.add(lidPivot);
  for (const hx of [-0.32, 0.32]) add(lidPivot, new THREE.CylinderGeometry(0.024, 0.024, 0.14, 8), m.steel, hx, 0, -0.01, 0, 0, Math.PI / 2);

  const lidGeo = new THREE.ExtrudeGeometry(_ptRoundedRectShape(W, D, 0.09), {
    depth: lidH, bevelEnabled: true, bevelThickness: 0.024, bevelSize: 0.022, bevelSegments: 2
  });
  lidGeo.rotateX(Math.PI / 2);
  add(lidPivot, lidGeo, m.shell, 0, lidH + 0.024, D / 2 + 0.015);

  const badgeGeo = new THREE.ExtrudeGeometry(_ptRoundedRectShape(0.44, 0.44, 0.06), {
    depth: 0.018, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 1
  });
  badgeGeo.rotateX(Math.PI / 2);
  add(lidPivot, badgeGeo, m.inner, -0.18, lidH + 0.056, D / 2 + 0.015);
  add(lidPivot, new THREE.BoxGeometry(0.11, 0.024, 0.31), m.red, -0.18, lidH + 0.068, D / 2 + 0.015);
  add(lidPivot, new THREE.BoxGeometry(0.31, 0.024, 0.11), m.red, -0.18, lidH + 0.068, D / 2 + 0.015);
  add(lidPivot, new THREE.PlaneGeometry(0.42, 0.13), m.label, 0.26, lidH + 0.052, D / 2 + 0.015, -Math.PI / 2, 0, 0);
  for (const rx of [-0.36, 0.36]) add(lidPivot, new THREE.BoxGeometry(0.16, 0.022, 0.045), m.trim, rx, lidH + 0.052, 0.14);
  add(lidPivot, new THREE.BoxGeometry(W - 0.24, 0.014, 0.05), m.red, 0, 0.012, D / 2 + 0.015);

  const clasps = [];
  for (const cx of [-0.36, 0.36]) {
    const claspPivot = new THREE.Group();
    claspPivot.position.set(cx, 0.06, D + 0.036);
    add(claspPivot, new THREE.BoxGeometry(0.11, 0.14, 0.038), m.trim, 0, -0.05, 0.012);
    add(claspPivot, new THREE.BoxGeometry(0.08, 0.03, 0.044), m.red, 0, -0.09, 0.015);
    lidPivot.add(claspPivot);
    clasps.push(claspPivot);
  }

  _mergeDirectMeshesByMaterial(group);
  _mergeDirectMeshesByMaterial(lidPivot);
  group.scale.setScalar(scale);

  group.userData.setOpen = function (t) {
    const c = Math.max(0, Math.min(1, t));
    const claspPhase = Math.min(1, c * 2.5);
    const lidPhase = Math.max(0, (c - 0.16) / 0.84);
    for (let i = 0; i < clasps.length; i++) clasps[i].rotation.x = -claspPhase * 0.85;
    lidPivot.rotation.x = -lidPhase * 1.48;
  };
  return group;
}

// ---------------------------------------------------------------------
// 3. AMMO BOX (recursos_3d_municion_botiquin.zip/assets/caja_municion.js)
// ---------------------------------------------------------------------
function _getAmmoMats() {
  if (_PT_CACHE.mat.ammo) return _PT_CACHE.mat.ammo;
  _PT_CACHE.mat.ammo = {
    olive: new THREE.MeshStandardMaterial({ color: 0x35442b, roughness: 0.56, metalness: 0.42 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x1d2618, roughness: 0.64, metalness: 0.38 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x454a50, roughness: 0.38, metalness: 0.78 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x1a1c1e, roughness: 0.85, metalness: 0.05 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xd4a942, roughness: 0.24, metalness: 0.88 }),
    copper: new THREE.MeshStandardMaterial({ color: 0xc26c38, roughness: 0.28, metalness: 0.84 }),
    stencil: new THREE.MeshStandardMaterial({
      map: _getAmmoStencilTex(), transparent: true, roughness: 0.72, metalness: 0.1,
      polygonOffset: true, polygonOffsetFactor: -1
    })
  };
  return _PT_CACHE.mat.ammo;
}

export function createAmmoBoxPickupModel(scale = 0.64) {
  const m = _getAmmoMats();
  const group = new THREE.Group();
  group.name = 'CajaMunicion';
  const add = (parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    if (rx || ry || rz) mesh.rotation.set(rx, ry, rz);
    parent.add(mesh);
    return mesh;
  };

  const W = 1.24, D = 0.62, wall = 0.04, bodyHeight = 0.61, bodyY = 0.355;
  add(group, new THREE.BoxGeometry(W, 0.05, D), m.dark, 0, 0.025, 0);
  add(group, new THREE.BoxGeometry(W, bodyHeight, wall), m.olive, 0, bodyY, D / 2 - wall / 2);
  add(group, new THREE.BoxGeometry(W, bodyHeight, wall), m.olive, 0, bodyY, -D / 2 + wall / 2);
  add(group, new THREE.BoxGeometry(wall, bodyHeight, D - wall * 2), m.olive, -W / 2 + wall / 2, bodyY, 0);
  add(group, new THREE.BoxGeometry(wall, bodyHeight, D - wall * 2), m.olive, W / 2 - wall / 2, bodyY, 0);
  add(group, new THREE.BoxGeometry(W - wall * 2, 0.03, D - wall * 2), m.dark, 0, 0.065, 0);

  for (const ry of [0.14, 0.63]) add(group, new THREE.BoxGeometry(W + 0.024, 0.04, D + 0.024), m.dark, 0, ry, 0);
  for (const cx of [-W / 2 + 0.015, W / 2 - 0.015]) {
    for (const cz of [-D / 2 + 0.015, D / 2 - 0.015]) {
      add(group, new THREE.BoxGeometry(0.055, bodyHeight + 0.02, 0.055), m.dark, cx, bodyY, cz);
    }
  }
  for (const sz of [-1, 1]) {
    for (const rx of [-0.46, 0.46]) {
      add(group, new THREE.BoxGeometry(0.032, 0.38, 0.018), m.dark, rx, bodyY, sz * (D / 2 + 0.006));
    }
  }
  add(group, new THREE.BoxGeometry(W - 0.02, 0.016, 0.024), m.rubber, 0, 0.658, D / 2 - 0.02);
  add(group, new THREE.BoxGeometry(W - 0.02, 0.016, 0.024), m.rubber, 0, 0.658, -D / 2 + 0.02);
  add(group, new THREE.BoxGeometry(0.024, 0.016, D - 0.04), m.rubber, -W / 2 + 0.02, 0.658, 0);
  add(group, new THREE.BoxGeometry(0.024, 0.016, D - 0.04), m.rubber, W / 2 - 0.02, 0.658, 0);

  add(group, new THREE.PlaneGeometry(0.76, 0.36), m.stencil, 0, bodyY + 0.01, D / 2 + 0.009);
  add(group, new THREE.PlaneGeometry(0.76, 0.36), m.stencil, 0, bodyY + 0.01, -D / 2 - 0.009, 0, Math.PI, 0);

  // Brass/copper cartridges tray (4×8=32 rounds, merged into 3 draw calls total!)
  const casingGeo = new THREE.CylinderGeometry(0.026, 0.029, 0.32, 6);
  const tipGeo = new THREE.ConeGeometry(0.020, 0.11, 6);
  const linkGeo = new THREE.BoxGeometry(0.064, 0.09, 0.052);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 8; c++) {
      const px = -0.455 + c * 0.13;
      const pz = -0.17 + r * 0.113;
      add(group, casingGeo, m.brass, px, 0.24, pz);
      add(group, tipGeo, m.copper, px, 0.455, pz);
      add(group, linkGeo, m.steel, px, 0.30, pz);
    }
  }

  // Side wire handle & latch catch
  add(group, new THREE.BoxGeometry(0.025, 0.07, 0.045), m.steel, -W / 2 - 0.01, 0.42, -0.14);
  add(group, new THREE.BoxGeometry(0.025, 0.07, 0.045), m.steel, -W / 2 - 0.01, 0.42, 0.14);
  add(group, new THREE.CylinderGeometry(0.012, 0.012, 0.28, 6), m.steel, -W / 2 - 0.038, 0.36, 0, Math.PI / 2, 0, 0);
  add(group, new THREE.BoxGeometry(0.04, 0.11, 0.08), m.steel, W / 2 + 0.018, 0.36, 0);

  // Hinged lid
  const lidPivot = new THREE.Group();
  lidPivot.position.set(-W / 2, 0.66, 0);
  group.add(lidPivot);
  add(lidPivot, new THREE.CylinderGeometry(0.028, 0.028, 0.36, 8), m.steel, -0.012, 0, 0, Math.PI / 2, 0, 0);

  const lidGeo = new THREE.ExtrudeGeometry(_ptRoundedRectShape(W + 0.06, D + 0.06, 0.035), {
    depth: 0.085, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.014, bevelSegments: 1
  });
  lidGeo.rotateX(Math.PI / 2);
  add(lidPivot, lidGeo, m.olive, W / 2, 0.095, 0);
  add(lidPivot, new THREE.BoxGeometry(W - 0.18, 0.016, D - 0.16), m.dark, W / 2, 0.112, 0);
  add(lidPivot, new THREE.BoxGeometry(0.05, 0.026, 0.07), m.steel, W / 2 - 0.22, 0.125, 0);
  add(lidPivot, new THREE.BoxGeometry(0.05, 0.026, 0.07), m.steel, W / 2 + 0.22, 0.125, 0);
  add(lidPivot, new THREE.CylinderGeometry(0.012, 0.012, 0.06, 6), m.steel, W / 2 - 0.22, 0.153, 0);
  add(lidPivot, new THREE.CylinderGeometry(0.012, 0.012, 0.06, 6), m.steel, W / 2 + 0.22, 0.153, 0);
  add(lidPivot, new THREE.CylinderGeometry(0.015, 0.015, 0.44, 8), m.steel, W / 2, 0.18, 0, 0, 0, Math.PI / 2);
  add(lidPivot, new THREE.CylinderGeometry(0.022, 0.022, 0.22, 8), m.rubber, W / 2, 0.18, 0, 0, 0, Math.PI / 2);

  const latchPivot = new THREE.Group();
  latchPivot.position.set(W + 0.036, 0.03, 0);
  add(latchPivot, new THREE.BoxGeometry(0.03, 0.26, 0.15), m.steel, 0.01, -0.14, 0);
  add(latchPivot, new THREE.BoxGeometry(0.06, 0.032, 0.16), m.dark, 0.026, -0.26, 0);
  for (const rz of [-0.042, 0.042]) add(latchPivot, new THREE.CylinderGeometry(0.01, 0.01, 0.038, 6), m.brass, 0.014, -0.06, rz, 0, 0, Math.PI / 2);
  lidPivot.add(latchPivot);

  _mergeDirectMeshesByMaterial(group);
  _mergeDirectMeshesByMaterial(lidPivot);
  group.scale.setScalar(scale);

  group.userData.setOpen = function (t) {
    const c = Math.max(0, Math.min(1, t));
    const latchPhase = Math.min(1, c * 2.4);
    const lidPhase = Math.max(0, (c - 0.18) / 0.82);
    latchPivot.rotation.z = latchPhase * 0.72;
    lidPivot.rotation.z = lidPhase * 1.48;
  };
  return group;
}

// ---------------------------------------------------------------------
// 4. THROWABLES (Frag M67, Navidad Hielo, Humo M18, Molotov)
// ---------------------------------------------------------------------
function _getThrowableMats() {
  if (_PT_CACHE.mat.thr) return _PT_CACHE.mat.thr;
  _PT_CACHE.mat.thr = {
    fragBody: new THREE.MeshStandardMaterial({ color: 0x2f4128, roughness: 0.56, metalness: 0.45 }),
    fragGroove: new THREE.MeshStandardMaterial({ color: 0x182115, roughness: 0.68, metalness: 0.35 }),
    yellowBand: new THREE.MeshStandardMaterial({ color: 0xd4a932, roughness: 0.48, metalness: 0.25 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x626a72, roughness: 0.32, metalness: 0.84 }),
    spoonOlive: new THREE.MeshStandardMaterial({ color: 0x3a4833, roughness: 0.48, metalness: 0.52 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc29e44, roughness: 0.3, metalness: 0.85 }),
    // Christmas Frost Frag
    iceCore: new THREE.MeshStandardMaterial({ color: 0x1f7ec0, emissive: 0x0e4d82, emissiveIntensity: 0.78, roughness: 0.24, metalness: 0.22 }),
    iceBlock: new THREE.MeshStandardMaterial({ color: 0x9ce2fc, emissive: 0x1c5d87, emissiveIntensity: 0.28, roughness: 0.14, metalness: 0.16, transparent: true, opacity: 0.86 }),
    snow: new THREE.MeshStandardMaterial({ color: 0xf2f8fd, roughness: 0.9, metalness: 0.02 }),
    festiveRed: new THREE.MeshStandardMaterial({ color: 0xb81d28, roughness: 0.34, metalness: 0.32 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xdfb442, roughness: 0.25, metalness: 0.86 }),
    holly: new THREE.MeshStandardMaterial({ color: 0x1e6b35, roughness: 0.48, metalness: 0.12 }),
    silver: new THREE.MeshStandardMaterial({ color: 0xaabed0, roughness: 0.28, metalness: 0.84 }),
    candySpoon: new THREE.MeshStandardMaterial({ map: _getCandyCaneTex(), roughness: 0.36, metalness: 0.18 }),
    // Smoke M18
    smokeCan: new THREE.MeshStandardMaterial({ color: 0x3a463f, roughness: 0.46, metalness: 0.52 }),
    smokeBand: new THREE.MeshStandardMaterial({ color: 0x2a8252, roughness: 0.42, metalness: 0.22 }),
    darkHole: new THREE.MeshStandardMaterial({ color: 0x101316, roughness: 0.9, metalness: 0.1 }),
    smokeStencil: new THREE.MeshStandardMaterial({ map: _getSmokeStencilTex(), transparent: true, roughness: 0.65, metalness: 0.1, side: THREE.DoubleSide }),
    // Molotov
    molGlass: new THREE.MeshStandardMaterial({ color: 0x6c441a, roughness: 0.14, metalness: 0.12, transparent: true, opacity: 0.56, depthWrite: false }),
    molFuel: new THREE.MeshStandardMaterial({ color: 0xd97b16, emissive: 0x542104, emissiveIntensity: 0.25, roughness: 0.2, metalness: 0.06, transparent: true, opacity: 0.9 }),
    molLabel: new THREE.MeshStandardMaterial({ map: _getMolotovLabelTex(), roughness: 0.78, metalness: 0.02, side: THREE.DoubleSide }),
    rag: new THREE.MeshStandardMaterial({ color: 0xd2c9b2, roughness: 0.92, metalness: 0.0 }),
    char: new THREE.MeshStandardMaterial({ color: 0x241e1b, roughness: 0.95, metalness: 0.0 }),
    tape: new THREE.MeshStandardMaterial({ color: 0x1e2124, roughness: 0.72, metalness: 0.08 }),
    flameOuter: new THREE.MeshBasicMaterial({ color: 0xff5a14, transparent: true, opacity: 0.8 }),
    flameMid: new THREE.MeshBasicMaterial({ color: 0xffa624, transparent: true, opacity: 0.9 }),
    flameCore: new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.96 })
  };
  return _PT_CACHE.mat.thr;
}

export function createThrowableModel(type = 'frag', grenadeSkin = 'default', scale = 0.28) {
  const m = _getThrowableMats();
  const group = new THREE.Group();
  const isXmas = type === 'frag' && grenadeSkin === 'navidad';
  const add = (parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    if (rx || ry || rz) mesh.rotation.set(rx, ry, rz);
    parent.add(mesh);
    return mesh;
  };

  if (type === 'frag') {
    group.name = isXmas ? 'GranadaNavidenaHielo' : 'GranadaFragmentacion';
    const profile = isXmas
      ? [
          new THREE.Vector2(0.0, 0.02), new THREE.Vector2(0.11, 0.02), new THREE.Vector2(0.16, 0.06),
          new THREE.Vector2(0.24, 0.16), new THREE.Vector2(0.285, 0.3), new THREE.Vector2(0.295, 0.44),
          new THREE.Vector2(0.275, 0.58), new THREE.Vector2(0.21, 0.7), new THREE.Vector2(0.14, 0.77), new THREE.Vector2(0.125, 0.81)
        ]
      : [
          new THREE.Vector2(0.0, 0.0), new THREE.Vector2(0.11, 0.0), new THREE.Vector2(0.16, 0.04),
          new THREE.Vector2(0.24, 0.14), new THREE.Vector2(0.285, 0.28), new THREE.Vector2(0.295, 0.42),
          new THREE.Vector2(0.275, 0.56), new THREE.Vector2(0.21, 0.68), new THREE.Vector2(0.14, 0.75), new THREE.Vector2(0.125, 0.79)
        ];
    add(group, new THREE.LatheGeometry(profile, 14), isXmas ? m.iceCore : m.fragGroove, 0, 0, 0);

    const yOff = isXmas ? 0.02 : 0;
    const rowData = [
      { y: 0.15 + yOff, r: 0.238, h: 0.095, count: 8 },
      { y: 0.265 + yOff, r: 0.282, h: 0.102, count: 10 },
      { y: 0.385 + yOff, r: 0.296, h: 0.104, count: 10 },
      { y: 0.505 + yOff, r: 0.282, h: 0.102, count: 10 },
      { y: 0.615 + yOff, r: 0.238, h: 0.092, count: 8 }
    ];
    for (let i = 0; i < rowData.length; i++) {
      const row = rowData[i];
      const segW = (2 * Math.PI * row.r) / row.count * 0.8;
      const segGeo = new THREE.BoxGeometry(segW, row.h, 0.05);
      for (let j = 0; j < row.count; j++) {
        const ang = (j / row.count) * Math.PI * 2;
        add(group, segGeo, isXmas ? m.iceBlock : m.fragBody,
          Math.sin(ang) * (row.r - 0.008), row.y, Math.cos(ang) * (row.r - 0.008), 0, ang, 0);
      }
    }

    if (isXmas) {
      const icicleGeo = new THREE.ConeGeometry(0.024, 0.11, 5);
      for (let k = 0; k < 6; k++) {
        const ang = (k / 6) * Math.PI * 2 + 0.2;
        const ic = add(group, icicleGeo, m.iceBlock, Math.sin(ang) * 0.175, 0.055, Math.cos(ang) * 0.175, Math.PI, 0, 0);
        ic.scale.y = 0.78 + (k % 3) * 0.25;
      }
      const snowGeo = new THREE.SphereGeometry(0.072, 7, 5);
      for (let s = 0; s < 8; s++) {
        const ang = (s / 8) * Math.PI * 2;
        const pf = add(group, snowGeo, m.snow, Math.sin(ang) * 0.185, 0.695 + (s % 2) * 0.014, Math.cos(ang) * 0.185);
        pf.scale.set(1.2, 0.52, 1.0);
      }
      // Holly leaves & berries on front
      const leafGeo = new THREE.BoxGeometry(0.095, 0.016, 0.048);
      add(group, leafGeo, m.holly, -0.048, 0.77, 0.185, 0.35, -0.35, 0.35);
      add(group, leafGeo, m.holly, 0.048, 0.77, 0.185, 0.35, 0.35, -0.35);
      const bGeo = new THREE.SphereGeometry(0.02, 6, 6);
      add(group, bGeo, m.festiveRed, 0, 0.78, 0.203);
      add(group, bGeo, m.festiveRed, -0.022, 0.764, 0.201);
      add(group, bGeo, m.festiveRed, 0.022, 0.764, 0.201);
      add(group, new THREE.TorusGeometry(0.155, 0.012, 6, 16), m.gold, 0, 0.77, 0, Math.PI / 2, 0, 0);
      add(group, new THREE.BoxGeometry(0.17, 0.028, 0.12), m.snow, 0.02, 1.084, 0);
    }

    add(group, new THREE.CylinderGeometry(0.088, 0.098, 0.026, 10), isXmas ? m.gold : m.steel, 0, 0.013, 0);
    add(group, new THREE.CylinderGeometry(0.148, 0.186, 0.054, 14), isXmas ? m.festiveRed : m.yellowBand, 0, 0.725 + yOff, 0);
    add(group, new THREE.CylinderGeometry(0.125, 0.132, 0.075, 10), isXmas ? m.silver : m.steel, 0, 0.805 + yOff, 0);
    add(group, new THREE.CylinderGeometry(0.138, 0.138, 0.042, 6), isXmas ? m.gold : m.steel, 0, 0.86 + yOff, 0);
    add(group, new THREE.CylinderGeometry(0.082, 0.095, 0.11, 10), isXmas ? m.silver : m.steel, 0, 0.935 + yOff, 0);
    add(group, new THREE.BoxGeometry(0.18, 0.095, 0.13), isXmas ? m.festiveRed : m.steel, 0.02, 1.01 + yOff, 0);
    add(group, new THREE.CylinderGeometry(0.022, 0.022, 0.155, 8), isXmas ? m.gold : m.brass, -0.045, 1.02 + yOff, 0, Math.PI / 2, 0, 0);

    // Animated spoon
    const spoonPivot = new THREE.Group();
    spoonPivot.position.set(0.09, 1.03 + yOff, 0);
    const spMat = isXmas ? m.candySpoon : m.spoonOlive;
    add(spoonPivot, new THREE.BoxGeometry(0.19, 0.026, 0.11), spMat, -0.04, 0.028, 0);
    add(spoonPivot, new THREE.BoxGeometry(0.032, 0.22, 0.098), spMat, 0.12, -0.06, 0, 0, 0, 0.62);
    add(spoonPivot, new THREE.BoxGeometry(0.028, 0.44, 0.092), spMat, 0.245, -0.34, 0, 0, 0, 0.16);
    add(spoonPivot, new THREE.BoxGeometry(0.028, 0.16, 0.084), spMat, 0.245, -0.60, 0, 0, 0, -0.24);
    _mergeDirectMeshesByMaterial(spoonPivot);
    group.add(spoonPivot);

    // Animated pull pin
    const pinGroup = new THREE.Group();
    pinGroup.position.set(-0.02, 0.99 + yOff, 0);
    const pMat = isXmas ? m.gold : m.steel;
    add(pinGroup, new THREE.CylinderGeometry(0.011, 0.011, 0.24, 6), pMat, 0, 0, 0, 0, 0, Math.PI / 2);
    add(pinGroup, new THREE.TorusGeometry(0.105, 0.014, 6, 16), pMat, -0.21, -0.02, 0, 0, 0.28, 0);
    _mergeDirectMeshesByMaterial(pinGroup);
    group.add(pinGroup);

    _mergeDirectMeshesByMaterial(group);
    // Center vertically around ~0.48 so spinning in flight feels natural
    group.children.forEach((ch) => { ch.position.y -= 0.48; });
    group.scale.setScalar(scale);

    group.userData.setArmed = function (t) {
      const c = Math.max(0, Math.min(1, t));
      const pinPhase = Math.min(1, c * 1.8);
      const spoonPhase = Math.max(0, (c - 0.35) / 0.65);
      pinGroup.position.x = -0.02 - pinPhase * 0.26;
      pinGroup.position.y = (0.99 + yOff - 0.48) + pinPhase * 0.05;
      pinGroup.rotation.z = pinPhase * 0.35;
      spoonPivot.rotation.z = spoonPhase * 0.85;
    };
    group.userData.update = function () {};
    return group;
  }

  if (type === 'smoke') {
    group.name = 'GranadaHumo';
    const R = 0.235, H = 0.86;
    add(group, new THREE.CylinderGeometry(R, R, H, 16), m.smokeCan, 0, H / 2 + 0.02, 0);
    add(group, new THREE.CylinderGeometry(R + 0.005, R + 0.005, 0.14, 16), m.smokeBand, 0, H - 0.1, 0);
    add(group, new THREE.TorusGeometry(R - 0.005, 0.018, 6, 16), m.steel, 0, 0.022, 0, Math.PI / 2, 0, 0);
    add(group, new THREE.TorusGeometry(R - 0.005, 0.018, 6, 16), m.steel, 0, H + 0.018, 0, Math.PI / 2, 0, 0);
    add(group, new THREE.CylinderGeometry(R - 0.02, R - 0.02, 0.02, 14), m.smokeBand, 0, H + 0.015, 0);
    const ventGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.024, 8);
    for (const [vx, vz] of [[0.125, 0.075], [-0.125, 0.075], [0.125, -0.075], [-0.125, -0.075]]) {
      add(group, ventGeo, m.darkHole, vx, H + 0.018, vz);
    }
    const decal = add(group, new THREE.CylinderGeometry(R + 0.006, R + 0.006, 0.42, 16, 1, true, -1.25, 2.5), m.smokeStencil, 0, 0.41, 0);
    decal.userData.noMerge = true;
    add(group, new THREE.CylinderGeometry(0.072, 0.088, 0.11, 10), m.steel, 0, H + 0.07, 0);
    add(group, new THREE.CylinderGeometry(0.092, 0.092, 0.036, 6), m.steel, 0, H + 0.04, 0);
    add(group, new THREE.BoxGeometry(0.16, 0.088, 0.115), m.steel, 0.015, H + 0.145, 0);
    add(group, new THREE.CylinderGeometry(0.018, 0.018, 0.135, 8), m.brass, -0.04, H + 0.155, 0, Math.PI / 2, 0, 0);

    const spoonPivot = new THREE.Group();
    spoonPivot.position.set(0.08, H + 0.165, 0);
    add(spoonPivot, new THREE.BoxGeometry(0.18, 0.022, 0.095), m.steel, -0.03, 0.025, 0);
    add(spoonPivot, new THREE.BoxGeometry(0.024, 0.16, 0.088), m.steel, 0.12, -0.03, 0, 0, 0, 0.85);
    add(spoonPivot, new THREE.BoxGeometry(0.022, 0.62, 0.082), m.steel, 0.195, -0.37, 0, 0, 0, 0.02);
    _mergeDirectMeshesByMaterial(spoonPivot);
    group.add(spoonPivot);

    const pinGroup = new THREE.Group();
    pinGroup.position.set(-0.02, H + 0.13, 0);
    add(pinGroup, new THREE.CylinderGeometry(0.01, 0.01, 0.22, 6), m.steel, 0, 0, 0, 0, 0, Math.PI / 2);
    add(pinGroup, new THREE.TorusGeometry(0.095, 0.012, 6, 16), m.steel, -0.195, -0.02, 0, 0, 0.25, 0);
    _mergeDirectMeshesByMaterial(pinGroup);
    group.add(pinGroup);

    _mergeDirectMeshesByMaterial(group);
    group.children.forEach((ch) => { ch.position.y -= 0.48; });
    group.scale.setScalar(scale * 0.96);

    group.userData.setArmed = function (t) {
      const c = Math.max(0, Math.min(1, t));
      const pinPhase = Math.min(1, c * 1.8);
      const spoonPhase = Math.max(0, (c - 0.35) / 0.65);
      pinGroup.position.x = -0.02 - pinPhase * 0.24;
      pinGroup.position.y = (H + 0.13 - 0.48) + pinPhase * 0.04;
      pinGroup.rotation.z = pinPhase * 0.32;
      spoonPivot.rotation.z = spoonPhase * 0.78;
    };
    group.userData.update = function () {};
    return group;
  }

  // Molotov
  group.name = 'Molotov';
  const liquidProfile = [
    new THREE.Vector2(0.0, 0.03), new THREE.Vector2(0.215, 0.03), new THREE.Vector2(0.222, 0.08),
    new THREE.Vector2(0.222, 0.56), new THREE.Vector2(0.215, 0.57), new THREE.Vector2(0.0, 0.57)
  ];
  add(group, new THREE.LatheGeometry(liquidProfile, 14), m.molFuel, 0, 0, 0);

  const bottleProfile = [
    new THREE.Vector2(0.0, 0.04), new THREE.Vector2(0.14, 0.025), new THREE.Vector2(0.22, 0.0),
    new THREE.Vector2(0.242, 0.03), new THREE.Vector2(0.245, 0.62), new THREE.Vector2(0.225, 0.72),
    new THREE.Vector2(0.155, 0.82), new THREE.Vector2(0.088, 0.92), new THREE.Vector2(0.082, 1.15),
    new THREE.Vector2(0.095, 1.18), new THREE.Vector2(0.095, 1.22), new THREE.Vector2(0.072, 1.22),
    new THREE.Vector2(0.066, 1.12)
  ];
  const bottleMesh = add(group, new THREE.LatheGeometry(bottleProfile, 16), m.molGlass, 0, 0, 0);
  bottleMesh.renderOrder = 2;

  const label = add(group, new THREE.CylinderGeometry(0.249, 0.249, 0.34, 16, 1, true, -1.35, 2.7), m.molLabel, 0, 0.34, 0);
  label.userData.noMerge = true;
  add(group, new THREE.CylinderGeometry(0.094, 0.094, 0.07, 12), m.tape, 0, 1.07, 0);

  const wickCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.42, 0), new THREE.Vector3(0.015, 0.78, 0.01),
    new THREE.Vector3(0, 1.18, 0), new THREE.Vector3(0.06, 1.32, 0.02),
    new THREE.Vector3(0.17, 1.28, 0.04), new THREE.Vector3(0.24, 1.14, 0.05)
  ]);
  add(group, new THREE.TubeGeometry(wickCurve, 14, 0.036, 7, false), m.rag, 0, 0, 0);
  add(group, new THREE.CylinderGeometry(0.064, 0.058, 0.09, 10), m.rag, 0, 1.22, 0);
  add(group, new THREE.CylinderGeometry(0.022, 0.038, 0.11, 8), m.char, 0.23, 1.13, 0.05, 0, 0, 0.42);

  const flameGroup = new THREE.Group();
  flameGroup.position.set(0.24, 1.15, 0.05);
  const outerCone = add(flameGroup, new THREE.ConeGeometry(0.088, 0.32, 8), m.flameOuter, 0, 0.14, 0);
  const midCone = add(flameGroup, new THREE.ConeGeometry(0.058, 0.23, 7), m.flameMid, 0, 0.10, 0);
  add(flameGroup, new THREE.ConeGeometry(0.034, 0.13, 6), m.flameCore, 0, 0.06, 0);
  flameGroup.visible = true;
  group.add(flameGroup);

  _mergeDirectMeshesByMaterial(group);
  group.children.forEach((ch) => { ch.position.y -= 0.56; });
  group.scale.setScalar(scale * 0.88);

  let armedLevel = 1;
  group.userData.setArmed = function (t) {
    armedLevel = Math.max(0, Math.min(1, t));
    flameGroup.visible = armedLevel > 0.05;
    flameGroup.scale.setScalar(Math.max(0.001, armedLevel));
  };
  group.userData.update = function (time) {
    if (armedLevel <= 0.05) return;
    outerCone.scale.set(1, 1 + Math.sin(time * 16.0) * 0.14 + Math.cos(time * 27.0) * 0.07, 1);
    midCone.scale.set(1, 1 + Math.cos(time * 21.0) * 0.16, 1);
    outerCone.rotation.z = Math.sin(time * 13.0) * 0.14;
    midCone.rotation.x = Math.cos(time * 15.0) * 0.12;
  };
  return group;
}
