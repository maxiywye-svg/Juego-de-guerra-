import * as THREE from 'three';
import { resolveSolidCollisions, _raySolidBoxesDist, _rayWalkWidthClear } from './physics.js';

// ----------------------------------------------------------------------------
// SHARED BOT / TACTICAL SOLDIER ASSETS (from soldados_tacticos_3d.zip, cached)
// ----------------------------------------------------------------------------
const BOT_ASSETS = { ready: false, g: {}, m: {}, mergedParts: new Map() };

function _createSoldierCamoTexture() {
  const size = 64;
  const cell = 4;
  const cols = size / cell;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const palette = ['#6c7a49', '#556238', '#848f58', '#444d2e', '#8c7d56'];
  const weights = [0.34, 0.24, 0.18, 0.12, 0.12];
  let seed = 133791;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const pickColor = () => {
    const r = rand();
    let acc = 0;
    for (let i = 0; i < weights.length; i++) {
      acc += weights[i];
      if (r <= acc) return palette[i];
    }
    return palette[0];
  };

  ctx.fillStyle = palette[0];
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < cols; y++) {
    for (let x = 0; x < cols; x++) {
      ctx.fillStyle = pickColor();
      ctx.fillRect(x * cell, y * cell, cell, cell);
    }
  }
  for (let i = 0; i < 42; i++) {
    const color = pickColor();
    const bx = Math.floor(rand() * cols);
    const by = Math.floor(rand() * cols);
    const bw = 1 + Math.floor(rand() * 3);
    const bh = 1 + Math.floor(rand() * 2);
    ctx.fillStyle = color;
    for (let dy = 0; dy < bh; dy++) {
      for (let dx = 0; dx < bw; dx++) {
        ctx.fillRect(((bx + dx) % cols) * cell, ((by + dy) % cols) * cell, cell, cell);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Merge direct child Meshes inside a pivot/group by material + vertex-color batching
let _botVcMat = null;
function _mergeLocalMeshesByMaterial(container) {
  const byMat = new Map();
  const vcMeshes = [];
  const children = container.children.slice();
  for (let i = 0; i < children.length; i++) {
    const ch = children[i];
    if (!ch.isMesh || !ch.geometry) continue;
    const mat = ch.material;
    const isSolidLambert = Boolean(
      mat && mat.isMeshLambertMaterial && !mat.map && !mat.transparent &&
      (!mat.emissive || mat.emissive.getHex() === 0) && mat.color
    );
    if (isSolidLambert) {
      vcMeshes.push(ch);
    } else {
      let bucket = byMat.get(mat);
      if (!bucket) { bucket = []; byMat.set(mat, bucket); }
      bucket.push(ch);
    }
  }
  const mergeGroup = (meshes, mat, useVertexColors) => {
    if (meshes.length < 2) return;
    let totalVerts = 0;
    const geos = [];
    const cols = [];
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    for (let i = 0; i < meshes.length; i++) {
      const ms = meshes[i];
      const base = ms.geometry.index ? ms.geometry.toNonIndexed() : ms.geometry.clone();
      q.setFromEuler(ms.rotation);
      m4.compose(ms.position, q, ms.scale);
      base.applyMatrix4(m4);
      const posAttr = base.getAttribute('position');
      if (posAttr) {
        totalVerts += posAttr.count;
        geos.push(base);
        if (useVertexColors) cols.push(ms.material.color);
      } else {
        base.dispose();
      }
    }
    if (totalVerts === 0) return;
    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const uvs = new Float32Array(totalVerts * 2);
    const colors = useVertexColors ? new Float32Array(totalVerts * 3) : null;
    let offset = 0;
    for (let i = 0; i < geos.length; i++) {
      const g = geos[i];
      const p = g.getAttribute('position');
      const n = g.getAttribute('normal');
      const u = g.getAttribute('uv');
      positions.set(p.array, offset * 3);
      if (n) normals.set(n.array, offset * 3);
      if (u) uvs.set(u.array, offset * 2);
      if (useVertexColors) {
        const c = cols[i];
        const r = c.r, gr = c.g, b = c.b;
        const start = offset * 3;
        const end = start + p.count * 3;
        for (let k = start; k < end; k += 3) {
          colors[k] = r;
          colors[k + 1] = gr;
          colors[k + 2] = b;
        }
      }
      offset += p.count;
      g.dispose();
    }
    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    if (useVertexColors) {
      merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }
    merged.computeBoundingSphere();

    const anyCast = meshes.some((m) => m.castShadow);
    const out = new THREE.Mesh(merged, mat);
    out.castShadow = anyCast;
    out.receiveShadow = false;
    out.userData._mergedFromBot = true;
    for (let i = 0; i < meshes.length; i++) {
      container.remove(meshes[i]);
      if (meshes[i].geometry) meshes[i].geometry.dispose();
    }
    container.add(out);
  };
  if (vcMeshes.length >= 2) {
    if (!_botVcMat) _botVcMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    mergeGroup(vcMeshes, _botVcMat, true);
  }
  byMat.forEach((meshes, mat) => mergeGroup(meshes, mat, false));
}

function _flattenGroupChildren(parent, childGroup) {
  childGroup.updateMatrix();
  const children = childGroup.children.slice();
  const childM4 = new THREE.Matrix4();
  const outM4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scl = new THREE.Vector3();
  for (let i = 0; i < children.length; i++) {
    const ch = children[i];
    if (ch.isGroup) {
      _flattenGroupChildren(childGroup, ch);
    }
  }
  const leaves = childGroup.children.slice();
  for (let i = 0; i < leaves.length; i++) {
    const ch = leaves[i];
    if (!ch.isMesh) continue;
    ch.updateMatrix();
    childM4.copy(ch.matrix);
    outM4.multiplyMatrices(childGroup.matrix, childM4);
    outM4.decompose(pos, quat, scl);
    ch.position.copy(pos);
    ch.quaternion.copy(quat);
    ch.scale.copy(scl);
    parent.add(ch);
  }
  parent.remove(childGroup);
}

export function getBotAssets() {
  if (BOT_ASSETS.ready) return BOT_ASSETS;
  const g = BOT_ASSETS.g, m = BOT_ASSETS.m;

  // Assault rifle (VX-47)
  g.rifleBody = new THREE.BoxGeometry(0.068, 0.10, 0.36);
  g.rifleBarrel = new THREE.CylinderGeometry(0.015, 0.016, 0.28, 6); g.rifleBarrel.rotateX(Math.PI / 2);
  g.rifleStock = new THREE.BoxGeometry(0.054, 0.092, 0.20);
  g.rifleMag = new THREE.BoxGeometry(0.046, 0.16, 0.065);
  // Shotgun (M8-Breacher)
  g.shotgunBody = new THREE.BoxGeometry(0.086, 0.115, 0.34);
  g.shotgunBarrel = new THREE.CylinderGeometry(0.024, 0.025, 0.26, 7); g.shotgunBarrel.rotateX(Math.PI / 2);
  g.shotgunPump = new THREE.BoxGeometry(0.082, 0.065, 0.14);
  // Sniper (SR-90)
  g.sniperBody = new THREE.BoxGeometry(0.066, 0.095, 0.44);
  g.sniperBarrel = new THREE.CylinderGeometry(0.013, 0.016, 0.56, 6); g.sniperBarrel.rotateX(Math.PI / 2);
  g.sniperScope = new THREE.CylinderGeometry(0.026, 0.024, 0.22, 7); g.sniperScope.rotateX(Math.PI / 2);

  g.flash = new THREE.OctahedronGeometry(0.075, 0);
  g.hpBg = new THREE.PlaneGeometry(0.64, 0.072);
  g.hpFill = new THREE.PlaneGeometry(0.58, 0.042); g.hpFill.translate(0.29, 0, 0);
  g.bossVisor = new THREE.BoxGeometry(0.24, 0.048, 0.036);

  // Shared tactical soldier materials (single camo CanvasTexture, Lambert for low-end mobile GPU speed)
  const camoTex = _createSoldierCamoTexture();
  m.camo = new THREE.MeshLambertMaterial({ map: camoTex });
  m.vest = new THREE.MeshLambertMaterial({ color: 0x9b8459 });
  m.vestDark = new THREE.MeshLambertMaterial({ color: 0x74613f });
  m.strap = new THREE.MeshLambertMaterial({ color: 0x2a2e33 });
  m.cloth = new THREE.MeshLambertMaterial({ color: 0x2d332c });
  m.skin = new THREE.MeshLambertMaterial({ color: 0xd8b290 });
  m.eyeWhite = new THREE.MeshLambertMaterial({ color: 0xf1f5f9 });
  m.eyePupil = new THREE.MeshLambertMaterial({ color: 0x111827 });
  m.boot = new THREE.MeshLambertMaterial({ color: 0x4a4035 });
  m.bootSole = new THREE.MeshLambertMaterial({ color: 0x1d2024 });
  m.glove = new THREE.MeshLambertMaterial({ color: 0x2c3036 });
  m.metal = new THREE.MeshLambertMaterial({ color: 0x5c6674 });
  m.pad = new THREE.MeshLambertMaterial({ color: 0x2f302c });
  m.nvgLens = new THREE.MeshLambertMaterial({ color: 0x4ade80, emissive: 0x166534, emissiveIntensity: 0.85 });
  m.sniperLens = new THREE.MeshBasicMaterial({ color: 0xff5a36 });
  m.sniperLensAlly = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  m.bossArmor = new THREE.MeshLambertMaterial({ color: 0x352e2b });
  m.bossVisor = new THREE.MeshBasicMaterial({ color: 0xff8c1a });
  m.bossVisorEnemy = new THREE.MeshBasicMaterial({ color: 0xff2e2e });

  // Team tape: Sky-blue (#38bdf8) for allies, Red (#ef4444) for enemies
  m.allyTeam = new THREE.MeshLambertMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 0.22 });
  m.enemyTeam = new THREE.MeshLambertMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.22 });

  m.hitFlash = new THREE.MeshBasicMaterial({ color: 0xfff3d4 });
  m.flash = new THREE.MeshBasicMaterial({ color: 0xffc466, transparent: true, opacity: 0.9, depthWrite: false });
  m.hpBg = new THREE.MeshBasicMaterial({ color: 0x1c1f1c, transparent: true, opacity: 0.82, side: THREE.DoubleSide });
  m.enemyHp = new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide });
  m.allyHp = new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide });
  m.bossHp = new THREE.MeshBasicMaterial({ color: 0xff9b21, side: THREE.DoubleSide });
  m.laserMat = new THREE.LineBasicMaterial({ color: 0xff2e2e, transparent: true, opacity: 0.72, depthWrite: false });

  // Grenade shared assets
  g.grenBody = new THREE.CylinderGeometry(0.068, 0.068, 0.145, 9);
  g.grenCap = new THREE.CylinderGeometry(0.042, 0.052, 0.04, 8);
  g.grenRing = new THREE.TorusGeometry(0.028, 0.006, 5, 10);
  g.grenBeacon = new THREE.SphereGeometry(0.024, 6, 5);
  m.grenOlive = new THREE.MeshLambertMaterial({ color: 0x434f38 });
  m.grenMetal = new THREE.MeshLambertMaterial({ color: 0x8b9096 });
  m.grenBeaconOff = new THREE.MeshBasicMaterial({ color: 0x4a0b0b });
  m.grenBeaconOn = new THREE.MeshBasicMaterial({ color: 0xff2828 });

  BOT_ASSETS.ready = true;
  return BOT_ASSETS;
}

// ----------------------------------------------------------------------------
// BUILD TACTICAL 3D SOLDIER (from soldados_tacticos_3d.zip, mobile-merged)
// ----------------------------------------------------------------------------
function buildMilitaryBotMesh(isAlly = false, botClass = 'assault', isBoss = false) {
  const { g, m } = getBotAssets();
  const tapeMat = isAlly ? m.allyTeam : m.enemyTeam;
  const vestMat = isBoss ? m.bossArmor : m.vest;
  const nvgMat = botClass === 'sniper' ? (isAlly ? m.sniperLensAlly : m.sniperLens) : m.nvgLens;

  const root = new THREE.Group();
  if (isBoss) root.scale.setScalar(1.24);

  const joints = {};
  const mkJoint = (name, parent, x, y, z) => {
    const grp = new THREE.Group();
    grp.name = name;
    grp.position.set(x, y, z);
    parent.add(grp);
    joints[name] = grp;
    return grp;
  };

  const addBox = (parent, w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0, cast = false) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x || 0, y || 0, z || 0);
    if (rx || ry || rz) mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = cast;
    mesh.receiveShadow = false;
    parent.add(mesh);
    return mesh;
  };
  const addCyl = (parent, rt, rb, h, seg, mat, x, y, z) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    parent.add(mesh);
    return mesh;
  };

  // Rig hierarchy (identical proportions to soldados_tacticos_3d.zip, faces +Z)
  const pelvis = mkJoint('pelvis', root, 0, 0.92, 0);
  const torso = mkJoint('torso', pelvis, 0, 0.06, 0);
  const chest = mkJoint('chest', torso, 0, 0.24, 0);
  const neck = mkJoint('neck', chest, 0, 0.28, 0);
  const head = mkJoint('head', neck, 0, 0.08, 0);

  const armL = mkJoint('armL', chest, 0.26, 0.20, 0);
  const forearmL = mkJoint('forearmL', armL, 0, -0.28, 0);
  const handL = mkJoint('handL', forearmL, 0, -0.26, 0);

  const armR = mkJoint('armR', chest, -0.26, 0.20, 0);
  const forearmR = mkJoint('forearmR', armR, 0, -0.28, 0);
  const handR = mkJoint('handR', forearmR, 0, -0.26, 0);

  const legL = mkJoint('legL', pelvis, 0.11, -0.04, 0);
  const shinL = mkJoint('shinL', legL, 0, -0.42, 0);
  const footL = mkJoint('footL', shinL, 0, -0.38, 0);

  const legR = mkJoint('legR', pelvis, -0.11, -0.04, 0);
  const shinR = mkJoint('shinR', legR, 0, -0.42, 0);
  const footR = mkJoint('footR', shinR, 0, -0.38, 0);

  // ---- Neck & Head with cloth face mask / shemagh (only eyes visible) ----
  addBox(neck, 0.14, 0.10, 0.14, m.cloth, 0, 0.05, 0);
  addBox(neck, 0.165, 0.042, 0.165, m.cloth, 0, 0.032, 0.002, 0, 0, 0.025);
  addBox(neck, 0.158, 0.034, 0.158, m.cloth, 0, 0.074, 0.003, 0, 0, -0.025);

  addBox(head, 0.30, 0.30, 0.30, m.cloth, 0, 0.15, 0, 0, 0, 0, true);
  addBox(head, 0.312, 0.094, 0.312, m.cloth, 0, 0.257, 0.002);
  addBox(head, 0.296, 0.018, 0.296, m.cloth, 0, 0.306, 0);
  addBox(head, 0.312, 0.142, 0.312, m.cloth, 0, 0.071, 0.002);
  addBox(head, 0.312, 0.078, 0.278, m.cloth, 0, 0.175, -0.015);
  addBox(head, 0.038, 0.078, 0.016, m.cloth, -0.137, 0.175, 0.154);
  addBox(head, 0.038, 0.078, 0.016, m.cloth, 0.137, 0.175, 0.154);
  addBox(head, 0.320, 0.028, 0.322, m.cloth, 0, 0.120, 0.005, 0, 0, 0.032);
  addBox(head, 0.326, 0.030, 0.328, m.cloth, 0, 0.082, 0.006, 0, 0, -0.038);
  addBox(head, 0.320, 0.026, 0.320, m.cloth, 0, 0.044, 0.004, 0, 0, 0.026);
  addBox(head, 0.268, 0.022, 0.012, m.cloth, 0, 0.124, 0.168, 0, 0, -0.07);
  addBox(head, 0.272, 0.024, 0.012, m.cloth, 0, 0.088, 0.171, 0, 0, 0.06);
  addBox(head, 0.244, 0.020, 0.010, m.cloth, 0, 0.052, 0.167, 0, 0, -0.04);
  addBox(head, 0.24, 0.075, 0.008, m.skin, 0, 0.175, 0.152);
  for (const s of [-1, 1]) {
    const ex = s * 0.058;
    addBox(head, 0.056, 0.034, 0.006, m.eyeWhite, ex, 0.170, 0.159);
    addBox(head, 0.026, 0.026, 0.006, m.eyePupil, ex, 0.169, 0.163);
    addBox(head, 0.062, 0.011, 0.008, m.eyePupil, ex, 0.197, 0.161, 0, 0, s * 0.09);
  }

  // ---- Blocky Tactical Helmet with NVG mount ----
  const hMat = isBoss ? m.bossArmor : m.camo;
  addBox(head, 0.35, 0.075, 0.355, hMat, 0, 0.2475, -0.005, 0, 0, 0, true);
  addBox(head, 0.33, 0.022, 0.032, hMat, 0, 0.221, 0.174);
  addBox(head, 0.305, 0.055, 0.31, hMat, 0, 0.3125, -0.005);
  addBox(head, 0.235, 0.032, 0.24, hMat, 0, 0.356, -0.005);
  addBox(head, 0.085, 0.008, 0.232, hMat, 0, 0.376, -0.005);
  addBox(head, 0.344, 0.075, 0.16, hMat, 0, 0.1775, -0.10);
  addBox(head, 0.085, 0.078, 0.014, hMat, 0, 0.245, -0.184);
  for (const side of [-1, 1]) {
    addBox(head, 0.044, 0.10, 0.115, hMat, side * 0.175, 0.16, -0.025);
    addBox(head, 0.048, 0.018, 0.12, m.strap, side * 0.175, 0.112, -0.025);
    addBox(head, 0.038, 0.095, 0.016, m.strap, side * 0.177, 0.16, 0.034);
    addBox(head, 0.032, 0.034, 0.098, m.strap, side * 0.176, 0.214, -0.025);
    addBox(head, 0.034, 0.034, 0.185, m.strap, side * 0.164, 0.124, -0.078);
    addBox(head, 0.024, 0.125, 0.026, m.strap, side * 0.162, 0.056, 0.05, -0.36, 0, 0);
    addBox(head, 0.024, 0.024, 0.132, m.strap, side * 0.156, -0.002, 0.112);
    addBox(head, 0.115, 0.024, 0.024, m.strap, side * 0.102, -0.004, 0.168);
  }
  addBox(head, 0.115, 0.092, 0.026, m.strap, 0, 0.285, 0.174);
  addBox(head, 0.014, 0.068, 0.022, m.strap, -0.056, 0.285, 0.182);
  addBox(head, 0.014, 0.068, 0.022, m.strap, 0.056, 0.285, 0.182);
  addBox(head, 0.082, 0.072, 0.034, m.metal, 0, 0.285, 0.185);
  addBox(head, 0.046, 0.046, 0.012, nvgMat, 0, 0.285, 0.201);
  addBox(head, 0.354, 0.036, 0.032, m.strap, 0, 0.124, -0.17);
  addBox(head, 0.082, 0.034, 0.032, m.strap, 0, -0.004, 0.17);
  if (isBoss) {
    addBox(head, 0.24, 0.048, 0.036, isAlly ? m.bossVisor : m.bossVisorEnemy, 0, 0.175, 0.168);
  }

  // ---- Pelvis & Tactical Belt ----
  addBox(pelvis, 0.34, 0.14, 0.22, m.camo, 0, 0, 0, 0, 0, 0, true);
  addBox(pelvis, 0.36, 0.055, 0.24, m.strap, 0, 0.02, 0);
  addBox(pelvis, 0.075, 0.06, 0.022, m.metal, 0, 0.02, 0.122);
  for (const sx of [-1, 1]) {
    for (const pz of [0.06, -0.06]) {
      addBox(pelvis, 0.06, 0.095, 0.085, vestMat, sx * 0.195, 0, pz);
      addBox(pelvis, 0.064, 0.032, 0.09, m.vestDark, sx * 0.195, 0.036, pz);
      addBox(pelvis, 0.012, 0.028, 0.016, m.strap, sx * 0.228, 0.012, pz);
    }
  }

  // ---- Torso, Plate Carrier Vest, Team Patch & Backpack ----
  addBox(torso, 0.36, 0.48, 0.22, m.camo, 0, 0.24, 0, 0, 0, 0, true);
  addBox(chest, 0.34, 0.36, 0.26, vestMat, 0, 0.04, 0);
  addBox(chest, 0.37, 0.09, 0.21, m.vestDark, 0, -0.05, 0);
  const panelZ = 0.138;
  addBox(chest, 0.24, 0.11, 0.016, m.vestDark, 0, 0.125, panelZ);
  for (let r = 0; r < 3; r++) addBox(chest, 0.22, 0.018, 0.01, vestMat, 0, 0.155 - r * 0.03, panelZ + 0.01);
  addBox(chest, 0.055, 0.07, 0.012, tapeMat, 0.08, 0.125, panelZ + 0.012);
  for (const mx of [-0.102, 0, 0.102]) {
    addBox(chest, 0.084, 0.135, 0.068, vestMat, mx, -0.05, 0.16);
    addBox(chest, 0.088, 0.042, 0.074, m.vestDark, mx, 0, 0.162);
    addBox(chest, 0.022, 0.048, 0.014, m.strap, mx, -0.038, 0.198);
  }
  for (const k of [-1, 1]) {
    addBox(chest, 0.068, 0.055, 0.25, m.vestDark, k * 0.125, 0.245, 0);
    addBox(chest, 0.072, 0.045, 0.038, m.strap, k * 0.125, 0.235, 0.115);
    addBox(chest, 0.072, 0.045, 0.038, m.strap, k * 0.125, 0.235, -0.115);
  }
  // Tactical Backpack & Radio Antenna
  addBox(chest, 0.28, 0.34, 0.13, vestMat, 0, 0.03, -0.20);
  addBox(chest, 0.295, 0.045, 0.145, m.vestDark, 0, 0.185, -0.205);
  addBox(chest, 0.29, 0.125, 0.025, m.vestDark, 0, 0.135, -0.270);
  for (const sx of [-0.068, 0.068]) {
    addBox(chest, 0.026, 0.13, 0.014, m.strap, sx, 0.135, -0.284);
    addBox(chest, 0.036, 0.038, 0.020, m.strap, sx, 0.074, -0.286);
  }
  for (const px of [-0.072, 0.072]) {
    addBox(chest, 0.11, 0.135, 0.05, vestMat, px, -0.055, -0.275);
    addBox(chest, 0.116, 0.048, 0.056, m.vestDark, px, -0.004, -0.277);
    addBox(chest, 0.022, 0.032, 0.014, m.strap, px, -0.024, -0.305);
  }
  addBox(chest, 0.056, 0.12, 0.088, m.vestDark, -0.156, 0.135, -0.205);
  addCyl(chest, 0.011, 0.014, 0.026, 8, m.strap, -0.156, 0.205, -0.205);
  addCyl(chest, 0.0045, 0.0065, 0.19, 6, m.strap, -0.156, 0.305, -0.205);

  // ---- Arms, Team Tape Bands & Gloved Hands ----
  const buildArm = (arm, fore, hand, isLeft) => {
    const side = isLeft ? 1 : -1;
    addBox(arm, 0.13, 0.27, 0.13, m.camo, 0, -0.135, 0);
    addBox(arm, 0.148, 0.088, 0.148, tapeMat, 0, -0.11, 0);
    addBox(arm, 0.136, 0.022, 0.136, m.camo, 0, -0.011, 0);

    addBox(fore, 0.115, 0.25, 0.115, m.camo, 0, -0.125, 0);
    addBox(fore, 0.127, 0.048, 0.127, m.strap, 0, -0.016, 0);
    addBox(fore, 0.082, 0.072, 0.03, m.strap, 0, -0.014, -0.058);
    addBox(fore, 0.068, 0.02, 0.012, m.glove, 0, -0.014, -0.072);
    addBox(fore, 0.130, 0.040, 0.130, tapeMat, 0, -0.09, 0);
    addBox(fore, 0.106, 0.024, 0.106, m.strap, 0, -0.242, 0);

    addBox(hand, 0.084, 0.056, 0.064, m.glove, 0, -0.028, 0);
    addBox(hand, 0.086, 0.018, 0.016, m.strap, 0, -0.048, -0.032);
    for (let i = 0; i < 4; i++) {
      const fx = -0.03 + i * 0.02;
      const curl = -0.46 - (i === 1 || i === 2 ? 0.06 : 0);
      const fp = new THREE.Group();
      fp.position.set(fx, -0.055, 0.004);
      fp.rotation.x = curl;
      addBox(fp, 0.018, 0.022, 0.022, m.glove, 0, -0.011, 0);
      const tp = new THREE.Group();
      tp.position.set(0, -0.021, 0);
      tp.rotation.x = -0.42;
      addBox(tp, 0.017, 0.024, 0.02, m.skin, 0, -0.012, 0);
      fp.add(tp);
      hand.add(fp);
    }
    const tPivot = new THREE.Group();
    tPivot.position.set(-side * 0.042, -0.032, 0.016);
    tPivot.rotation.set(-0.34, side * 0.22, -side * 0.36);
    addBox(tPivot, 0.022, 0.026, 0.022, m.glove, 0, -0.013, 0);
    addBox(tPivot, 0.02, 0.022, 0.02, m.skin, 0, -0.033, 0.005, -0.28, 0, 0);
    hand.add(tPivot);
    _flattenGroupChildren(hand, hand);
  };
  buildArm(armL, forearmL, handL, true);
  buildArm(armR, forearmR, handR, false);

  // ---- Legs, Holster, Kneepads & Boots ----
  for (const s of [{ leg: legR, sign: -1, hasHolster: true }, { leg: legL, sign: 1, hasHolster: false }]) {
    addBox(s.leg, 0.16, 0.42, 0.17, m.camo, 0, -0.21, 0, 0, 0, 0, true);
    if (s.hasHolster) {
      addBox(s.leg, 0.052, 0.17, 0.11, vestMat, s.sign * 0.102, -0.17, 0.004);
      addBox(s.leg, 0.056, 0.048, 0.114, m.vestDark, s.sign * 0.104, -0.102, 0.004);
      addBox(s.leg, 0.016, 0.075, 0.052, m.vestDark, s.sign * 0.132, -0.19, 0.01);
      addBox(s.leg, 0.014, 0.17, 0.034, m.strap, s.sign * 0.088, -0.045, 0);
      addBox(s.leg, 0.172, 0.024, 0.184, m.strap, 0, -0.132, 0);
      addBox(s.leg, 0.172, 0.024, 0.184, m.strap, 0, -0.218, 0);
    } else {
      addBox(s.leg, 0.044, 0.12, 0.10, vestMat, s.sign * 0.10, -0.19, 0);
      addBox(s.leg, 0.048, 0.036, 0.104, m.vestDark, s.sign * 0.101, -0.145, 0);
      addBox(s.leg, 0.172, 0.024, 0.184, m.strap, 0, -0.19, 0);
    }
  }
  for (const shin of [shinL, shinR]) {
    addBox(shin, 0.145, 0.36, 0.155, m.camo, 0, -0.18, 0);
    addBox(shin, 0.126, 0.128, 0.032, m.vestDark, 0, -0.04, 0.084);
    addBox(shin, 0.092, 0.09, 0.016, vestMat, 0, -0.04, 0.10);
    addBox(shin, 0.158, 0.026, 0.168, m.strap, 0, -0.04, 0);
  }
  for (const foot of [footL, footR]) {
    addBox(foot, 0.154, 0.032, 0.256, m.bootSole, 0, -0.064, 0.048);
    addBox(foot, 0.156, 0.012, 0.085, m.bootSole, 0, -0.052, -0.038);
    addBox(foot, 0.146, 0.064, 0.214, m.boot, 0, -0.016, 0.034);
    addBox(foot, 0.142, 0.046, 0.064, m.boot, 0, -0.025, 0.138);
    addBox(foot, 0.144, 0.018, 0.052, m.bootSole, 0, -0.039, 0.145);
    addBox(foot, 0.148, 0.115, 0.162, m.boot, 0, 0.068, -0.002);
    addBox(foot, 0.084, 0.012, 0.014, m.strap, 0, 0.085, 0.082);
    addBox(foot, 0.084, 0.012, 0.014, m.strap, 0, 0.055, 0.082);
    addBox(foot, 0.084, 0.012, 0.014, m.strap, 0, 0.025, 0.082);
    addBox(foot, 0.154, 0.02, 0.168, m.vestDark, 0, 0.122, -0.002);
  }

  // Merge each joint's meshes by material so mobile draw calls stay tiny (~24 per bot!)
  Object.values(joints).forEach((j) => _mergeLocalMeshesByMaterial(j));

  // Tag hitZones + track tapeMeshes for setTeam + hit flash
  const hitMeshes = [];
  const tapeMeshes = [];
  let isFlashing = false;
  const tagJoint = (j, zone) => {
    for (let i = 0; i < j.children.length; i++) {
      const ch = j.children[i];
      if (!ch.isMesh) continue;
      ch.userData.hitZone = zone;
      ch.userData._origMat = ch.material;
      if (ch.material === tapeMat) tapeMeshes.push(ch);
      hitMeshes.push(ch);
    }
  };
  tagJoint(head, 'head');
  tagJoint(neck, 'head');
  ['pelvis', 'torso', 'chest', 'armL', 'forearmL', 'handL', 'armR', 'forearmR', 'handR', 'legL', 'shinL', 'footL', 'legR', 'shinR', 'footR'].forEach((k) => tagJoint(joints[k], 'body'));

  // Class-specific weapon held between right trigger hand & left support hand
  const weapon = new THREE.Group();
  weapon.position.set(-0.15, 0.05, 0.34);
  chest.add(weapon);

  let flashZ = 0.50;
  if (botClass === 'breacher') {
    weapon.add(new THREE.Mesh(g.shotgunBody, m.metal));
    const sBarrel = new THREE.Mesh(g.shotgunBarrel, m.metal); sBarrel.position.set(0, 0.02, 0.28); weapon.add(sBarrel);
    const sPump = new THREE.Mesh(g.shotgunPump, m.pad); sPump.position.set(0, -0.04, 0.20); weapon.add(sPump);
    const sStock = new THREE.Mesh(g.rifleStock, m.pad); sStock.position.set(0, -0.015, -0.25); weapon.add(sStock);
    flashZ = 0.44;
  } else if (botClass === 'sniper') {
    weapon.add(new THREE.Mesh(g.sniperBody, m.metal));
    const snBarrel = new THREE.Mesh(g.sniperBarrel, m.metal); snBarrel.position.set(0, 0.015, 0.46); weapon.add(snBarrel);
    const snScope = new THREE.Mesh(g.sniperScope, m.pad); snScope.position.set(0, 0.082, 0.04); weapon.add(snScope);
    const snStock = new THREE.Mesh(g.rifleStock, m.pad); snStock.position.set(0, -0.01, -0.30); weapon.add(snStock);
    const snMag = new THREE.Mesh(g.rifleMag, m.pad); snMag.position.set(0, -0.095, 0.06); weapon.add(snMag);
    flashZ = 0.76;
  } else {
    weapon.add(new THREE.Mesh(g.rifleBody, m.metal));
    const rBarrel = new THREE.Mesh(g.rifleBarrel, m.metal); rBarrel.position.set(0, 0.015, 0.32); weapon.add(rBarrel);
    const rStock = new THREE.Mesh(g.rifleStock, m.pad); rStock.position.set(0, -0.008, -0.26); weapon.add(rStock);
    const rMag = new THREE.Mesh(g.rifleMag, m.pad); rMag.position.set(0, -0.11, 0.08); rMag.rotation.x = -0.14; weapon.add(rMag);
    flashZ = 0.50;
  }

  const muzzleFlash = new THREE.Mesh(g.flash, m.flash);
  muzzleFlash.position.set(0, 0.015, flashZ);
  if (botClass === 'breacher') muzzleFlash.scale.setScalar(1.45);
  else if (botClass === 'sniper') muzzleFlash.scale.setScalar(1.3);
  muzzleFlash.visible = false;
  weapon.add(muzzleFlash);

  const hpBarGroup = new THREE.Group();
  hpBarGroup.position.set(0, isBoss ? 2.18 : 2.08, 0);
  if (isBoss) hpBarGroup.scale.set(1.45, 1.65, 1);
  hpBarGroup.add(new THREE.Mesh(g.hpBg, m.hpBg));
  const hpFill = new THREE.Mesh(g.hpFill, isBoss ? m.bossHp : (isAlly ? m.allyHp : m.enemyHp));
  hpFill.position.set(-0.29, 0, 0.004);
  hpBarGroup.add(hpFill);
  root.add(hpBarGroup);

  // Set initial ready rifle pose so frame 0 looks crisp
  _applySoldierWalkRifle(joints, 0, 0);

  return {
    root,
    hitMeshes,
    muzzleFlash,
    hpBarGroup,
    joints,
    setHealthRatio(r) {
      const c = r < 0 ? 0 : (r > 1 ? 1 : r);
      hpFill.scale.x = c;
      hpFill.visible = c > 0.001;
    },
    setHitFlash(active) {
      const next = Boolean(active);
      if (next === isFlashing) return;
      isFlashing = next;
      for (let i = 0; i < hitMeshes.length; i++) {
        const hm = hitMeshes[i];
        hm.material = isFlashing ? m.hitFlash : hm.userData._origMat;
      }
    },
    setTeam(allyFlag) {
      const nextTape = allyFlag ? m.allyTeam : m.enemyTeam;
      for (let i = 0; i < tapeMeshes.length; i++) {
        tapeMeshes[i].userData._origMat = nextTape;
        if (!isFlashing) tapeMeshes[i].material = nextTape;
      }
      if (!isBoss) hpFill.material = allyFlag ? m.allyHp : m.enemyHp;
    },
    parts: {
      torso,
      headPivot: head,
      leftHip: legL,
      rightHip: legR,
      leftKnee: shinL,
      rightKnee: shinR,
      rArm: armR,
      lArm: armL
    }
  };
}

// Articulated rifle walk animation derived from soldados_tacticos_3d.zip
function _applySoldierWalkRifle(joints, t, moveAmp) {
  if (!joints) return;
  const k = Math.max(0, Math.min(1, moveAmp));
  const phase = t * 5.2;
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  const s2 = Math.sin(phase * 2.0);
  const c2 = Math.cos(phase * 2.0);

  if (joints.pelvis) {
    joints.pelvis.position.set(0, 0.90 + Math.abs(c) * 0.032 * k, 0);
    joints.pelvis.rotation.set(0.02 + c2 * 0.015 * k, s * 0.08 * k, c * 0.025 * k);
  }
  if (joints.torso) {
    joints.torso.rotation.set(0.08 + c2 * 0.012 * k, -s * 0.06 * k - 0.08, -c * 0.02 * k);
  }
  if (joints.head) {
    joints.head.rotation.set(-0.06 - c2 * 0.012 * k, -s * 0.02 * k + 0.08, c * 0.01 * k);
  }

  const stride = 0.44 * k;
  const hipBias = -0.06 * k;
  const swingL = -s * stride + hipBias;
  const swingR = s * stride + hipBias;
  const kneeL = Math.max(0.04 * k, (Math.max(0, c) * 0.62 + Math.max(0, -c) * 0.16) * k);
  const kneeR = Math.max(0.04 * k, (Math.max(0, -c) * 0.62 + Math.max(0, c) * 0.16) * k);

  if (joints.legL) joints.legL.rotation.set(swingL, 0.02, -0.015);
  if (joints.legR) joints.legR.rotation.set(swingR, -0.02, 0.015);
  if (joints.shinL) joints.shinL.rotation.set(kneeL, 0, 0);
  if (joints.shinR) joints.shinR.rotation.set(kneeR, 0, 0);
  if (joints.footL) joints.footL.rotation.set(-(swingL + kneeL) * 0.45 + c * 0.12 * k, 0, 0);
  if (joints.footR) joints.footR.rotation.set(-(swingR + kneeR) * 0.45 - c * 0.12 * k, 0, 0);

  const swayX = c2 * 0.028 * k;
  const swayZ = c * 0.016 * k;
  // Right trigger arm tight to right shoulder pocket
  if (joints.armR) joints.armR.rotation.set(-0.68 + swayX * 0.8, 0.05, 0.22 + swayZ * 0.5);
  if (joints.forearmR) joints.forearmR.rotation.set(-1.02 - swayX * 0.5, 0, 0.12);
  if (joints.handR) joints.handR.rotation.set(0.12 + s2 * 0.015 * k, 0, 0.08);
  // Left support arm reaching across to handguard
  if (joints.armL) joints.armL.rotation.set(-1.02 + swayX, -0.10, -0.44 + swayZ * 0.6);
  if (joints.forearmL) joints.forearmL.rotation.set(-0.52 - swayX * 0.6, 0, -0.26);
  if (joints.handL) joints.handL.rotation.set(0.08 + s2 * 0.015 * k, 0.25, -0.18);
}

// 3D Jump pose: tucked knees, balanced leaning torso, weapon held ready
function _applySoldierJumpPose(joints, jumpVelY, t) {
  if (!joints) return;
  const up = Math.max(-1, Math.min(1, jumpVelY / 6.0));
  const wob = Math.sin(t * 8.0) * 0.04;
  if (joints.pelvis) {
    joints.pelvis.position.set(0, 0.94 + Math.max(0, up) * 0.05, 0);
    joints.pelvis.rotation.set(0.14 - up * 0.16, 0, wob * 0.5);
  }
  if (joints.torso) joints.torso.rotation.set(0.18, -0.06, 0);
  if (joints.head) joints.head.rotation.set(-0.14, 0.06, 0);
  if (joints.legL) joints.legL.rotation.set(-0.78 - up * 0.22, 0.05, -0.06);
  if (joints.legR) joints.legR.rotation.set(-0.32 + up * 0.18, -0.05, 0.06);
  if (joints.shinL) joints.shinL.rotation.set(1.12, 0, 0);
  if (joints.shinR) joints.shinR.rotation.set(0.86, 0, 0);
  if (joints.footL) joints.footL.rotation.set(-0.35, 0, 0);
  if (joints.footR) joints.footR.rotation.set(-0.22, 0, 0);
  if (joints.armR) joints.armR.rotation.set(-0.76, 0.06, 0.24);
  if (joints.forearmR) joints.forearmR.rotation.set(-1.08, 0, 0.12);
  if (joints.armL) joints.armL.rotation.set(-1.12, -0.08, -0.42);
  if (joints.forearmL) joints.forearmL.rotation.set(-0.56, 0, -0.24);
}

// 3D Slide pose: low pelvis, torso leaned back, left leg forward, right leg tucked
function _applySoldierSlidePose(joints, t) {
  if (!joints) return;
  const jitter = Math.sin(t * 16.0) * 0.015;
  if (joints.pelvis) {
    joints.pelvis.position.set(0, 0.42 + jitter, 0);
    joints.pelvis.rotation.set(-0.68, 0.10, -0.08);
  }
  if (joints.torso) joints.torso.rotation.set(0.22, -0.10, 0.05);
  if (joints.head) joints.head.rotation.set(0.46, 0.02, 0.02);
  if (joints.legL) joints.legL.rotation.set(-0.88, 0.08, -0.10);
  if (joints.legR) joints.legR.rotation.set(-0.22, -0.18, 0.16);
  if (joints.shinL) joints.shinL.rotation.set(0.16, 0, 0);
  if (joints.shinR) joints.shinR.rotation.set(1.42, 0, 0);
  if (joints.footL) joints.footL.rotation.set(-0.28, 0, 0);
  if (joints.footR) joints.footR.rotation.set(-0.45, 0, 0);
  if (joints.armR) joints.armR.rotation.set(-0.32, 0.05, 0.18);
  if (joints.forearmR) joints.forearmR.rotation.set(-0.98, 0, 0.12);
  if (joints.armL) joints.armL.rotation.set(-0.58, -0.08, -0.36);
  if (joints.forearmL) joints.forearmL.rotation.set(-0.50, 0, -0.22);
}

// 3D Crouch pose: low bent knees, forward tactical lean, steady shouldered rifle
function _applySoldierCrouchPose(joints, t, moveAmp = 0) {
  if (!joints) return;
  const k = Math.max(0, Math.min(1, moveAmp));
  const phase = t * 4.4;
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  if (joints.pelvis) {
    joints.pelvis.position.set(0, 0.62 + Math.abs(c) * 0.022 * k, 0);
    joints.pelvis.rotation.set(0.14 + Math.cos(phase * 2) * 0.012 * k, s * 0.05 * k, c * 0.018 * k);
  }
  if (joints.torso) joints.torso.rotation.set(0.24, -s * 0.04 * k - 0.08, -c * 0.015 * k);
  if (joints.head) joints.head.rotation.set(-0.22, -s * 0.02 * k + 0.08, 0);
  const stride = 0.28 * k;
  const swingL = -0.64 - s * stride;
  const swingR = -0.50 + s * stride;
  const kneeL = 0.88 + Math.max(0, c) * 0.26 * k;
  const kneeR = 0.96 + Math.max(0, -c) * 0.26 * k;
  if (joints.legL) joints.legL.rotation.set(swingL, 0.06, -0.04);
  if (joints.legR) joints.legR.rotation.set(swingR, -0.06, 0.04);
  if (joints.shinL) joints.shinL.rotation.set(kneeL, 0, 0);
  if (joints.shinR) joints.shinR.rotation.set(kneeR, 0, 0);
  if (joints.footL) joints.footL.rotation.set(-(swingL + kneeL) * 0.55, 0, 0);
  if (joints.footR) joints.footR.rotation.set(-(swingR + kneeR) * 0.55, 0, 0);
  if (joints.armR) joints.armR.rotation.set(-0.78, 0.06, 0.22);
  if (joints.forearmR) joints.forearmR.rotation.set(-1.05, 0, 0.12);
  if (joints.handR) joints.handR.rotation.set(0.10, 0, 0.06);
  if (joints.armL) joints.armL.rotation.set(-1.12, -0.10, -0.44);
  if (joints.forearmL) joints.forearmL.rotation.set(-0.54, 0, -0.26);
  if (joints.handL) joints.handL.rotation.set(0.08, 0.25, -0.18);
}

// 3D Downed pose: reclining injured on ground (trailing limbs when dragged!)
function _applySoldierDownedPose(joints, t, beingDragged = false) {
  if (!joints) return;
  const breath = Math.sin(t * 4.5) * 0.03;
  if (joints.pelvis) {
    joints.pelvis.position.set(0, beingDragged ? 0.25 : 0.28, 0);
    joints.pelvis.rotation.set(beingDragged ? -1.42 : -1.22, 0.06, Math.sin(t * 2.2) * 0.04);
  }
  if (joints.torso) joints.torso.rotation.set(0.12 + breath, 0, 0);
  if (joints.head) joints.head.rotation.set(0.35 + breath * 1.4, Math.sin(t * 1.8) * 0.12, 0.08);
  if (joints.legL) joints.legL.rotation.set(beingDragged ? 0.08 : -0.24, 0.12, -0.10);
  if (joints.legR) joints.legR.rotation.set(beingDragged ? 0.04 : -0.14, -0.12, 0.12);
  if (joints.shinL) joints.shinL.rotation.set(beingDragged ? 0.18 : 0.62, 0, 0);
  if (joints.shinR) joints.shinR.rotation.set(beingDragged ? 0.12 : 0.42, 0, 0);
  if (joints.footL) joints.footL.rotation.set(-0.1, 0, 0);
  if (joints.footR) joints.footR.rotation.set(-0.1, 0, 0);
  if (joints.armR) joints.armR.rotation.set(beingDragged ? -1.65 : -0.45, 0.15, 0.25);
  if (joints.forearmR) joints.forearmR.rotation.set(beingDragged ? -0.35 : -0.95, 0, 0.1);
  if (joints.armL) joints.armL.rotation.set(beingDragged ? -1.55 : -0.38, -0.18, -0.28);
  if (joints.forearmL) joints.forearmL.rotation.set(beingDragged ? -0.3 : -0.82, 0, -0.12);
}

// 3D Revive pose: kneeling low leaning forward with rhythmic healing motion
function _applySoldierRevivePose(joints, t) {
  if (!joints) return;
  const pump = Math.sin(t * 8.5) * 0.12;
  if (joints.pelvis) {
    joints.pelvis.position.set(0, 0.52, 0);
    joints.pelvis.rotation.set(0.18, 0, 0);
  }
  if (joints.torso) joints.torso.rotation.set(0.46 + pump * 0.25, 0, 0);
  if (joints.head) joints.head.rotation.set(-0.18, 0, 0);
  if (joints.legL) joints.legL.rotation.set(-1.18, 0.08, -0.06);
  if (joints.legR) joints.legR.rotation.set(-0.42, -0.08, 0.06);
  if (joints.shinL) joints.shinL.rotation.set(1.25, 0, 0);
  if (joints.shinR) joints.shinR.rotation.set(1.58, 0, 0);
  if (joints.footL) joints.footL.rotation.set(-0.1, 0, 0);
  if (joints.footR) joints.footR.rotation.set(-0.6, 0, 0);
  if (joints.armR) joints.armR.rotation.set(-1.18 + pump, 0.12, 0.18);
  if (joints.forearmR) joints.forearmR.rotation.set(-0.42 - pump * 0.5, 0, 0);
  if (joints.armL) joints.armL.rotation.set(-1.14 - pump * 0.6, -0.12, -0.18);
  if (joints.forearmL) joints.forearmL.rotation.set(-0.48 + pump * 0.4, 0, 0);
}

// 3D Drag pose: crouched backward pull gripping wounded teammate's shoulders
function _applySoldierDragPose(joints, t) {
  if (!joints) return;
  const s = Math.sin(t * 7.2);
  const c = Math.cos(t * 7.2);
  if (joints.pelvis) {
    joints.pelvis.position.set(0, 0.68 + Math.abs(c) * 0.03, 0);
    joints.pelvis.rotation.set(-0.12, s * 0.08, c * 0.03);
  }
  if (joints.torso) joints.torso.rotation.set(0.34, -s * 0.06, 0);
  if (joints.head) joints.head.rotation.set(-0.22, 0, 0);
  if (joints.legL) joints.legL.rotation.set(-0.48 + s * 0.36, 0.06, -0.04);
  if (joints.legR) joints.legR.rotation.set(-0.48 - s * 0.36, -0.06, 0.04);
  if (joints.shinL) joints.shinL.rotation.set(0.68 + Math.max(0, c) * 0.25, 0, 0);
  if (joints.shinR) joints.shinR.rotation.set(0.68 + Math.max(0, -c) * 0.25, 0, 0);
  if (joints.footL) joints.footL.rotation.set(-0.18, 0, 0);
  if (joints.footR) joints.footR.rotation.set(-0.18, 0, 0);
  if (joints.armR) joints.armR.rotation.set(-1.35 + c * 0.06, 0.14, 0.20);
  if (joints.forearmR) joints.forearmR.rotation.set(-0.28, 0, 0);
  if (joints.armL) joints.armL.rotation.set(-1.35 - c * 0.06, -0.14, -0.20);
  if (joints.forearmL) joints.forearmL.rotation.set(-0.28, 0, 0);
}

export {
  buildMilitaryBotMesh,
  _applySoldierWalkRifle as applySoldierWalkRifle,
  _applySoldierCrouchPose as applySoldierCrouchPose,
  _applySoldierSlidePose as applySoldierSlidePose,
  _applySoldierJumpPose as applySoldierJumpPose,
  _applySoldierDownedPose as applySoldierDownedPose
};

// ----------------------------------------------------------------------------
// BOT DIFFICULTY PRESETS (tuned strafing, burst control, cover fallback)
// ----------------------------------------------------------------------------
export const BOT_DIFF = {
  easy: {
    speed: 2.6, accel: 9.5, range: 28, react: 0.72, fireInt: 0.44, spread: 0.105,
    dmg: 5, mag: 16, reload: 2.35, burst: 2, burstPause: 0.78, lowHp: 32, turnRate: 5.8,
    hpMult: 0.75, hitScale: 0.62, canSlide: false, canJump: false, canRevive: true, canDrag: false, ignoresSuppression: false
  },
  normal: {
    speed: 3.15, accel: 11.5, range: 34, react: 0.56, fireInt: 0.34, spread: 0.078,
    dmg: 7, mag: 20, reload: 2.0, burst: 2, burstPause: 0.62, lowHp: 38, turnRate: 7.2,
    hpMult: 0.85, hitScale: 0.72, canSlide: false, canJump: false, canRevive: true, canDrag: false, ignoresSuppression: false
  },
  hard: {
    speed: 4.95, accel: 19.5, range: 50, react: 0.15, fireInt: 0.14, spread: 0.022,
    dmg: 13, mag: 30, reload: 1.25, burst: 4, burstPause: 0.25, lowHp: 56, turnRate: 13.5,
    hpMult: 1.15, hitScale: 1.05, canSlide: false, canJump: false, canRevive: true, canDrag: false, ignoresSuppression: false
  },
  extreme: {
    speed: 5.55, accel: 23.0, range: 58, react: 0.08, fireInt: 0.105, spread: 0.013,
    dmg: 16, mag: 36, reload: 1.0, burst: 5, burstPause: 0.16, lowHp: 75, turnRate: 17.5,
    hpMult: 1.65, hitScale: 1.18, canSlide: true, canJump: true, canRevive: true, canDrag: true, ignoresSuppression: true
  }
};

// ----------------------------------------------------------------------------
// SQUAD DIRECTOR — Coordinacion tactica por equipo (dispersion, flanqueo,
// reagrupacion y caza activa de otros bots SIN mejorar punteria ni dano)
// ----------------------------------------------------------------------------
export class SquadDirector {
  constructor(game) {
    this.game = game;
    this._tickTimer = 0;
    this.playbooks = { ally: 'DEFEND_SPLIT', enemy: 'SPLIT_A' };
    this.intel = {
      ally: { active: false, x: 0, y: 0, z: 0, nodeId: -1, timer: 0, priority: 0, reporterId: -1 },
      enemy: { active: false, x: 0, y: 0, z: 0, nodeId: -1, timer: 0, priority: 0, reporterId: -1 }
    };
    this.noContactTimer = { ally: 0, enemy: 0 };
    this._suppEvents = [];
    this.resetRound();
  }

  recordSuppression(shooterTeam, pos) {
    if (!pos) return;
    const now = (this.game && this.game.elapsedTime) || performance.now() * 0.001;
    this._suppEvents.push({
      team: shooterTeam === 'ally' ? 'ally' : 'enemy',
      x: pos.x,
      z: pos.z,
      t: now
    });
    if (this._suppEvents.length > 48) {
      this._suppEvents.shift();
    }
  }

  getSuppressionAt(x, z, friendlyTeam, radius = 9.5) {
    const now = (this.game && this.game.elapsedTime) || performance.now() * 0.001;
    const rSq = radius * radius;
    const foe = friendlyTeam === 'ally' ? 'enemy' : 'ally';
    let count = 0;
    for (let i = this._suppEvents.length - 1; i >= 0; i--) {
      const e = this._suppEvents[i];
      if (now - e.t > 2.2) continue;
      if (e.team !== foe) continue;
      const dx = e.x - x, dz = e.z - z;
      if (dx * dx + dz * dz <= rSq) count++;
    }
    return count;
  }

  resetRound() {
    const allyBooks = ['DEFEND_SPLIT', 'AGGRO_MID', 'PUSH_A', 'PUSH_B'];
    const enemyBooks = ['SPLIT_A', 'SPLIT_B', 'DEFAULT_SPREAD', 'MID_TO_SITE'];
    this.playbooks.ally = allyBooks[Math.floor(Math.random() * allyBooks.length)];
    this.playbooks.enemy = enemyBooks[Math.floor(Math.random() * enemyBooks.length)];
    this.intel.ally.active = false; this.intel.ally.timer = 0; this.intel.ally.priority = 0; this.intel.ally.nodeId = -1;
    this.intel.enemy.active = false; this.intel.enemy.timer = 0; this.intel.enemy.priority = 0; this.intel.enemy.nodeId = -1;
    this.noContactTimer.ally = 0;
    this.noContactTimer.enemy = 0;
    this._suppEvents.length = 0;
    this._tickTimer = 0;
  }

  reportIntel(team, pos, reporterId = -1, priority = 1) {
    if (!pos) return;
    const key = team === 'ally' ? 'ally' : 'enemy';
    const rec = this.intel[key];
    const ng = this.game.map && this.game.map.navGraph;
    if (!rec.active || priority >= rec.priority || rec.timer < 2.2) {
      rec.active = true;
      rec.x = pos.x;
      rec.y = pos.y || 0;
      rec.z = pos.z;
      rec.nodeId = ng ? ng.nearestNode(pos.x, pos.z, pos.y || 0) : -1;
      rec.timer = priority >= 2 ? 7.5 : 4.8;
      rec.priority = priority;
      rec.reporterId = reporterId;
      if (priority >= 2) this.noContactTimer[key] = 0;
    }
  }

  notifyGunfire(shooterTeam, pos, isPlayer = false) {
    if (!pos || !this.game.bots) return;
    const bots = this.game.bots;
    const shooterKey = isPlayer ? 'ally' : (shooterTeam === 'ally' ? 'ally' : 'enemy');
    const mode = this.game.match ? this.game.match.mode : 'ffa';
    for (let i = 0; i < bots.length; i++) {
      const b = bots[i];
      if (!b || !b.alive || b.isDummy) continue;
      if ((mode === 'tdm' || mode === 'waves') && b.team === shooterKey) continue;
      const d = Math.hypot(pos.x - b.pos.x, pos.z - b.pos.z);
      if (d > 34.0) continue;
      const fuzz = 2.6;
      const hx = pos.x + (Math.random() - 0.5) * fuzz * 2;
      const hz = pos.z + (Math.random() - 0.5) * fuzz * 2;
      b.heardPos.set(hx, pos.y || 0, hz);
      b.heardTimer = 4.6;
      if (mode === 'tdm') {
        this.reportIntel(b.team, b.heardPos, b.id, 1);
      }
    }
  }

  _pickPlaybookPlan(teamKey, playbook, idx, total) {
    const mapRef = this.game.map || this.game.arena;
    if (mapRef && mapRef.name !== 'de_polvo' && mapRef.navGraph) {
      const ng = mapRef.navGraph;
      const laneA = ng.getLaneNodes('A');
      const laneB = ng.getLaneNodes('B');
      const laneM = ng.getLaneNodes('MID');
      const pick = (arr, k) => (arr && arr.length ? arr[k % arr.length] : 0);
      if (playbook === 'PUSH_A' || playbook === 'SPLIT_A') {
        const list = [
          { role: 'entry',   lane: 'A',   node: pick(laneA, 2) },
          { role: 'flank',   lane: 'MID', node: pick(laneM, 1) },
          { role: 'support', lane: 'A',   node: pick(laneA, 1) },
          { role: 'hold',    lane: 'B',   node: pick(laneB, 2) }
        ];
        return list[idx % list.length];
      }
      if (playbook === 'PUSH_B' || playbook === 'SPLIT_B') {
        const list = [
          { role: 'entry',   lane: 'B',   node: pick(laneB, 2) },
          { role: 'flank',   lane: 'MID', node: pick(laneM, 1) },
          { role: 'support', lane: 'B',   node: pick(laneB, 1) },
          { role: 'hold',    lane: 'A',   node: pick(laneA, 2) }
        ];
        return list[idx % list.length];
      }
      const list = [
        { role: 'entry',   lane: 'MID', node: pick(laneM, 1) },
        { role: 'entry',   lane: 'A',   node: pick(laneA, 2) },
        { role: 'flank',   lane: 'B',   node: pick(laneB, 2) },
        { role: 'support', lane: 'MID', node: pick(laneM, 0) }
      ];
      return list[idx % list.length];
    }
    // Verified node IDs on de_polvo navGraph (41 nodes):
    // A: 7(site_a_center), 10(site_a_long), 11(long_a_mid), 16(short_a_arch), 17(catwalk_deck)
    // MID: 20(mid_doors_s), 21(lower_mid), 22(mid_west), 23(top_mid), 35(lower_b_tun)
    // B: 31(b_tun_south), 34(b_tun_north), 36(b_tun_exit), 37(site_b_center), 38(b_doors_in)
    if (teamKey === 'ally') {
      if (playbook === 'AGGRO_MID') {
        const list = [
          { role: 'entry', lane: 'MID', node: 22 },
          { role: 'flank', lane: 'A', node: 17 },
          { role: 'hold',  lane: 'B', node: 37 },
          { role: 'support', lane: 'MID', node: 21 }
        ];
        return list[idx % list.length];
      }
      if (playbook === 'PUSH_A') {
        const list = [
          { role: 'entry', lane: 'A', node: 11 },
          { role: 'flank', lane: 'A', node: 17 },
          { role: 'hold',  lane: 'B', node: 36 },
          { role: 'support', lane: 'MID', node: 20 }
        ];
        return list[idx % list.length];
      }
      if (playbook === 'PUSH_B') {
        const list = [
          { role: 'entry', lane: 'B', node: 34 },
          { role: 'flank', lane: 'B', node: 35 },
          { role: 'hold',  lane: 'A', node: 7 },
          { role: 'support', lane: 'MID', node: 22 }
        ];
        return list[idx % list.length];
      }
      // DEFEND_SPLIT
      const list = [
        { role: 'hold', lane: 'A', node: 40 },
        { role: 'hold', lane: 'MID', node: 20 },
        { role: 'hold', lane: 'B', node: 37 },
        { role: 'support', lane: 'A', node: 16 }
      ];
      return list[idx % list.length];
    }
    // Enemy (T Spawn) playbooks
    if (playbook === 'SPLIT_B') {
      const list = [
        { role: 'entry', lane: 'B', node: 34 },
        { role: 'support', lane: 'B', node: 36 },
        { role: 'flank', lane: 'MID', node: 35 },
        { role: 'flank', lane: 'MID', node: 21 }
      ];
      return list[idx % list.length];
    }
    if (playbook === 'MID_TO_SITE') {
      const list = [
        { role: 'entry', lane: 'MID', node: 22 },
        { role: 'support', lane: 'MID', node: 23 },
        { role: 'flank', lane: 'A', node: 17 },
        { role: 'flank', lane: 'B', node: 35 }
      ];
      return list[idx % list.length];
    }
    if (playbook === 'DEFAULT_SPREAD') {
      const list = [
        { role: 'entry', lane: 'A', node: 12 },
        { role: 'entry', lane: 'MID', node: 23 },
        { role: 'entry', lane: 'B', node: 31 },
        { role: 'flank', lane: 'A', node: 18 }
      ];
      return list[idx % list.length];
    }
    // SPLIT_A
    const list = [
      { role: 'entry', lane: 'A', node: 11 },
      { role: 'support', lane: 'A', node: 12 },
      { role: 'flank', lane: 'A', node: 17 },
      { role: 'flank', lane: 'MID', node: 21 }
    ];
    return list[idx % list.length];
  }

  _pickFlankNode(targetNodeId, ng) {
    if (!ng || targetNodeId < 0) return -1;
    const target = ng.nodes[targetNodeId];
    if (!target) return -1;
    const mapRef = this.game.map || this.game.arena;
    if (mapRef && mapRef.name !== 'de_polvo') {
      const lane = target.lane === 'MID' ? (target.z < 0 ? 'A' : 'B') : 'MID';
      const nodes = ng.getLaneNodes(lane);
      return (nodes && nodes.length) ? nodes[Math.floor(nodes.length * 0.5)] : targetNodeId;
    }
    // Choose a flanking node in an adjacent lane near the contact node
    if (target.lane === 'A') return 16; // short_a_arch
    if (target.lane === 'B') return 35; // lower_b_tun
    return target.z < 0 ? 17 : 31; // catwalk_deck or b_tun_south
  }

  update(dt, bots, player, mode) {
    if (!bots || !bots.length) return;
    const ng = this.game.map && this.game.map.navGraph;
    if (!ng) return;

    this.intel.ally.timer = Math.max(0, this.intel.ally.timer - dt);
    if (this.intel.ally.timer <= 0) { this.intel.ally.active = false; this.intel.ally.priority = 0; }
    this.intel.enemy.timer = Math.max(0, this.intel.enemy.timer - dt);
    if (this.intel.enemy.timer <= 0) { this.intel.enemy.active = false; this.intel.enemy.priority = 0; }
    this.noContactTimer.ally += dt;
    this.noContactTimer.enemy += dt;

    this._tickTimer -= dt;
    if (this._tickTimer > 0) return;
    this._tickTimer = 0.55;

    const teams = mode === 'tdm' ? ['ally', 'enemy'] : ['enemy'];
    for (let ti = 0; ti < teams.length; ti++) {
      const teamKey = teams[ti];
      const members = [];
      const downedMembers = [];
      const enemies = [];
      for (let i = 0; i < bots.length; i++) {
        const b = bots[i];
        if (!b || !b.alive || b.isDummy) continue;
        if (mode === 'tdm') {
          if (b.team === teamKey) {
            if (b.downed) downedMembers.push(b);
            else members.push(b);
          } else if (!b.downed) {
            enemies.push({ x: b.pos.x, y: b.groundY || 0, z: b.pos.z });
          }
        } else {
          if (!b.downed) members.push(b);
        }
      }
      if (mode === 'tdm' && teamKey === 'ally' && player && player.alive && player.downed) {
        downedMembers.push(player);
      }
      if (mode === 'tdm' && teamKey === 'enemy' && player && player.alive && !player.spectating && !player.downed) {
        enemies.push({ x: player.body.position.x, y: player.body.position.y - player.radius, z: player.body.position.z });
      }
      if (!members.length) continue;

      if (mode !== 'tdm') {
        // FFA / Waves: bots hunt closest other bot or player aggressively
        for (let i = 0; i < members.length; i++) {
          const b = members[i];
          b.rescueTarget = null;
          b.rescuePhase = 'none';
          let bestPos = null, bestD = Infinity;
          for (let j = 0; j < bots.length; j++) {
            const o = bots[j];
            if (!o || !o.alive || o === b || o.isDummy) continue;
            if (mode === 'waves' && o.team === b.team) continue;
            const d = Math.hypot(o.pos.x - b.pos.x, o.pos.z - b.pos.z);
            if (d < bestD) { bestD = d; bestPos = { x: o.pos.x, y: o.groundY || 0, z: o.pos.z }; }
          }
          if (player && player.alive && !player.spectating) {
            const d = Math.hypot(player.body.position.x - b.pos.x, player.body.position.z - b.pos.z);
            if (d < bestD) { bestD = d; bestPos = { x: player.body.position.x, y: player.body.position.y - player.radius, z: player.body.position.z }; }
          }
          if (bestPos) {
            const newGoal = ng.nearestNode(bestPos.x, bestPos.z, bestPos.y);
            const hasCommitted = (
              b.goalNode >= 0 && b.goalCommitTimer > 0 &&
              b.curNode !== b.goalNode && b.goalNode !== b.blockedNodeId
            );
            let shouldSwitch = !hasCommitted;
            if (hasCommitted && newGoal !== b.goalNode && newGoal !== b.blockedNodeId) {
              const curGoalNode = ng.nodes[b.goalNode];
              const curGoalDist = curGoalNode ? Math.hypot(curGoalNode.x - b.pos.x, curGoalNode.z - b.pos.z) : Infinity;
              if (bestD < 11.0 || bestD < curGoalDist * 0.65) {
                shouldSwitch = true;
              }
            }
            if (shouldSwitch) {
              b.role = 'hunter';
              b.tacticState = 'hunt';
              if (newGoal !== b.goalNode) {
                b.goalNode = newGoal;
                b.goalCommitTimer = 2.8 + Math.random() * 1.4;
              }
              b.lane = ng.nodes[b.goalNode] ? ng.nodes[b.goalNode].lane : 'MID';
            }
          }
        }
        continue;
      }

      // --- Rescue Assignment (Allies respect gunfire suppression; Extreme enemies ALWAYS drag to cover + cover fire!) ---
      const assignedRescuerIds = new Set();
      const assignedCoverIds = new Set();
      for (let i = 0; i < members.length; i++) {
        const b = members[i];
        if (b.rescueTarget && (!b.rescueTarget.alive || !b.rescueTarget.downed)) {
          b.rescueTarget = null;
          b.rescuePhase = 'none';
        }
      }
      if (downedMembers.length > 0 && members.length > 0) {
        const dEnt = downedMembers[0];
        const dPos = dEnt.body ? dEnt.body.position : dEnt.pos;
        const isExtremeTeam = members.some((m) => m.cfg && m.cfg.ignoresSuppression);
        const supp = this.getSuppressionAt(dPos.x, dPos.z, teamKey, 10.0);

        if (isExtremeTeam || supp < 2) {
          // Pick closest standing teammate to rescue/drag
          let rescuer = null, bestD = Infinity;
          for (let i = 0; i < members.length; i++) {
            const m = members[i];
            if (m.rescueTarget === dEnt && m.rescuePhase !== 'none') {
              rescuer = m;
              break;
            }
            const dd = Math.hypot(m.pos.x - dPos.x, m.pos.z - dPos.z);
            if (dd < bestD) { bestD = dd; rescuer = m; }
          }
          if (rescuer) {
            if (rescuer.rescueTarget !== dEnt) {
              rescuer.rescueTarget = dEnt;
              rescuer.rescuePhase = 'approach';
              rescuer.dragTimer = 0;
            }
            rescuer.role = 'medic';
            rescuer.tacticState = isExtremeTeam ? 'drag_rescue' : 'revive_rescue';
            assignedRescuerIds.add(rescuer.id);

            // If Extreme and at least 1 other teammate stands (3-bot scenario: 1 downed, 1 dragging, 1+ covering!)
            if (isExtremeTeam && members.length >= 2) {
              let coverer = null, bestCD = Infinity;
              for (let i = 0; i < members.length; i++) {
                const m = members[i];
                if (m.id === rescuer.id) continue;
                const dd = Math.hypot(m.pos.x - dPos.x, m.pos.z - dPos.z);
                if (dd < bestCD) { bestCD = dd; coverer = m; }
              }
              if (coverer) {
                coverer.role = 'cover';
                coverer.tacticState = 'cover_rescue';
                coverer.goalNode = ng.nearestNode(dPos.x, dPos.z, dPos.y || 0);
                coverer.rescueTarget = null;
                coverer.rescuePhase = 'none';
                assignedCoverIds.add(coverer.id);
              }
            }
          }
        } else {
          // Bullets are raining on the downed ally -> non-Extreme bots abort rescue until fire eases!
          for (let i = 0; i < members.length; i++) {
            const m = members[i];
            if (m.rescueTarget === dEnt && m.rescuePhase !== 'revive') {
              m.rescueTarget = null;
              m.rescuePhase = 'none';
            }
          }
        }
      }

      const rec = this.intel[teamKey];
      const forceHunt = this.noContactTimer[teamKey] > 5.5 || (enemies.length > 0 && enemies.length <= 2);

      // Sort members by distance to active intel when regrouping
      let closestIdx = -1, closest2Idx = -1;
      if (rec.active && rec.priority >= 2) {
        let d1 = Infinity, d2 = Infinity;
        for (let i = 0; i < members.length; i++) {
          const b = members[i];
          const d = Math.hypot(rec.x - b.pos.x, rec.z - b.pos.z);
          if (d < d1) { d2 = d1; closest2Idx = closestIdx; d1 = d; closestIdx = i; }
          else if (d < d2) { d2 = d; closest2Idx = i; }
        }
      }

      for (let i = 0; i < members.length; i++) {
        const b = members[i];
        if (assignedRescuerIds.has(b.id) || assignedCoverIds.has(b.id)) continue;
        b.rescueTarget = null;
        b.rescuePhase = 'none';
        if (b.curNode === b.goalNode && b.goalNode >= 0) {
          b.goalCommitTimer = 0;
        }
        const isHighIntel = Boolean(rec.active && rec.priority >= 2 && rec.nodeId >= 0);
        const isCommitted = (
          b.goalNode >= 0 && b.goalCommitTimer > 0 &&
          b.curNode !== b.goalNode && b.goalNode !== b.blockedNodeId
        );
        if (isHighIntel) {
          // 1-2 nearest teammates regroup directly onto contact; others flank via adjacent lane!
          const wantState = (i === closestIdx || i === closest2Idx || members.length <= 2) ? 'regroup' : 'flank';
          if (isCommitted && b.tacticState === wantState && !(wantState === 'regroup' && b.tacticState !== 'regroup')) {
            continue;
          }
          if (wantState === 'regroup') {
            b.role = 'support';
            b.tacticState = 'regroup';
            if (b.goalNode !== rec.nodeId) {
              b.goalNode = rec.nodeId;
              b.goalCommitTimer = 2.6 + Math.random() * 1.2;
            }
            b.lane = ng.nodes[rec.nodeId] ? ng.nodes[rec.nodeId].lane : 'MID';
          } else {
            const flankNode = this._pickFlankNode(rec.nodeId, ng);
            const targetGoal = flankNode >= 0 ? flankNode : rec.nodeId;
            b.role = 'flank';
            b.tacticState = 'flank';
            if (b.goalNode !== targetGoal) {
              b.goalNode = targetGoal;
              b.goalCommitTimer = 2.6 + Math.random() * 1.2;
            }
            b.lane = ng.nodes[b.goalNode] ? ng.nodes[b.goalNode].lane : 'MID';
          }
        } else {
          // Keep current goal committed unless regrouping ended or goal reached/blocked
          if (isCommitted && b.tacticState !== 'regroup') {
            continue;
          }
          if (forceHunt && enemies.length > 0) {
            const ePos = enemies[i % enemies.length];
            const targetGoal = ng.nearestNode(ePos.x, ePos.z, ePos.y);
            b.role = 'hunter';
            b.tacticState = 'hunt';
            if (b.goalNode !== targetGoal) {
              b.goalNode = targetGoal;
              b.goalCommitTimer = 2.6 + Math.random() * 1.2;
            }
            b.lane = ng.nodes[b.goalNode] ? ng.nodes[b.goalNode].lane : 'MID';
          } else {
            const plan = this._pickPlaybookPlan(teamKey, this.playbooks[teamKey], i, members.length);
            b.role = plan.role;
            b.lane = plan.lane;
            b.tacticState = 'spread';
            let targetGoal = plan.node;
            if (b.curNode === plan.node && enemies.length > 0) {
              const ePos = enemies[i % enemies.length];
              b.tacticState = 'hunt';
              targetGoal = ng.nearestNode(ePos.x, ePos.z, ePos.y);
            }
            if (b.goalNode !== targetGoal) {
              b.goalNode = targetGoal;
              b.goalCommitTimer = 2.6 + Math.random() * 1.2;
            }
          }
        }
      }
    }
  }
}

// ----------------------------------------------------------------------------
// TACTICAL AI BOT (classes: assault, breacher, sniper + boss variant)
// ----------------------------------------------------------------------------
export class Bot {
  constructor(game, id, team, difficulty, spawn, botClass = 'assault', isBoss = false) {
    this.game = game;
    this.id = id;
    this.botClass = (botClass === 'breacher' || botClass === 'sniper') ? botClass : 'assault';
    this.isBoss = Boolean(isBoss);
    this.team = team;
    this.difficulty = difficulty || 'normal';

    const prefix = this.isBoss ? 'BOSS-' : (team === 'ally' ? 'ALIADO-' : (this.botClass === 'breacher' ? 'BREACH-' : (this.botClass === 'sniper' ? 'SNIPER-' : 'HOSTIL-')));
    this.name = prefix + id;

    // Clone preset so class/boss overrides never mutate global BOT_DIFF
    const base = BOT_DIFF[difficulty] || BOT_DIFF.normal;
    const hpMult = base.hpMult || 1.0;
    this.cfg = Object.assign({}, base);
    this.weaponId = this.difficulty === 'extreme' ? (id % 2 === 0 ? 'MK-18' : 'K-90') : 'VX-47';
    this.preferredMinDist = 8.5;
    this.preferredMaxDist = 17.5;
    this.maxHp = Math.round(100 * hpMult);
    this.radius = 0.42;
    this.halfHeight = 0.90;
    this.groundY = 0;
    this._nearbyBoxes = [];

    if (this.botClass === 'breacher') {
      this.weaponId = 'M8-Breacher';
      this.maxHp = Math.round(125 * hpMult);
      this.cfg.speed *= 1.16;
      this.cfg.range = Math.min(this.cfg.range, this.difficulty === 'extreme' ? 28 : 21);
      this.cfg.dmg = Math.round(this.cfg.dmg * 1.45);
      this.cfg.spread *= this.difficulty === 'extreme' ? 1.25 : 1.55;
      this.cfg.mag = this.difficulty === 'extreme' ? 12 : 8;
      this.cfg.reload = Math.max(1.1, this.cfg.reload * 1.12);
      this.cfg.burst = this.difficulty === 'extreme' ? 2 : 1;
      this.cfg.burstPause = Math.max(0.45, base.fireInt * 3.4);
      this.preferredMinDist = 3.5;
      this.preferredMaxDist = 9.0;
    } else if (this.botClass === 'sniper') {
      this.weaponId = 'SR-90';
      this.maxHp = Math.round(85 * hpMult);
      this.cfg.speed *= 0.88;
      this.cfg.range = Math.round(this.cfg.range * 1.42);
      this.cfg.dmg = Math.round(this.cfg.dmg * 2.55);
      this.cfg.spread *= 0.34;
      this.cfg.mag = this.difficulty === 'extreme' ? 8 : 5;
      this.cfg.reload = base.reload * 1.25;
      this.cfg.react = Math.max(this.difficulty === 'extreme' ? 0.28 : 0.45, base.react + 0.26);
      this.cfg.burst = 1;
      this.cfg.burstPause = this.difficulty === 'extreme' ? 1.15 : 1.65;
      this.preferredMinDist = 16.0;
      this.preferredMaxDist = 30.0;
    } else if (this.difficulty === 'extreme') {
      // Extreme assault bots wield upgraded heavy rifles (MK-18 / K-90)
      this.cfg.dmg = Math.round(this.cfg.dmg * 1.18);
      this.cfg.mag = 40;
    }

    if (this.isBoss) {
      this.maxHp = this.difficulty === 'extreme' ? 380 : 260;
      this.radius = 0.54;
      this.halfHeight = 1.12;
      this.cfg.dmg = Math.round(this.cfg.dmg * 1.22);
      this.cfg.burst = Math.min(6, this.cfg.burst + 2);
      this.cfg.mag = Math.round(this.cfg.mag * 1.5);
      this.cfg.lowHp = 95;
    }

    this.hp = this.maxHp;
    this.alive = true;
    this.downed = false;
    this.bleedoutTimer = 0;
    this.downedHp = 0;
    this.maxDownedHp = this.difficulty === 'extreme' ? 65 : 55;
    this.reviveProgress = 0;
    this.draggedBy = null;
    this.rescueTarget = null;
    this.rescuePhase = 'none';
    this.rescueCoverPos = new THREE.Vector3();
    this.dragTimer = 0;

    // Jump & Slide physics (active in Extremo + anti-stuck hop)
    this.isSliding = false;
    this.slideTimer = 0;
    this.slideCooldown = 0;
    this.slideDirX = 0;
    this.slideDirZ = 0;
    this.isJumping = false;
    this.jumpVelY = 0;
    this.jumpOffsetY = 0;
    this.jumpCooldown = 0;
    this.stuckCount = 0;

    this.yaw = 0;
    this.stride = Math.random() * 6.28;
    this.ammo = this.cfg.mag;
    this.reloading = false;
    this.reloadTimer = 0;
    this.reactTimer = this.cfg.react;
    this.fireTimer = 0;
    this.burstLeft = this.cfg.burst;
    this.flashTimer = 0;
    this.hitFlashTimer = 0;
    this.strafeDir = Math.random() < 0.5 ? -1 : 1;
    this.strafeTimer = 0.8 + Math.random() * 0.9;
    this.waypoint = null;
    this.lastWaypoint = null;
    const _spVec = (spawn && typeof spawn.clone === 'function')
      ? spawn.clone()
      : new THREE.Vector3(spawn ? spawn.x : 0, spawn ? (spawn.y || 0) : 0, spawn ? spawn.z : 0);
    this.stuckAnchor = _spVec.clone();
    this.stuckTimer = 0;
    this.progressAnchor = _spVec.clone();
    this.progressTimer = 0;
    this.oscillateCount = 0;
    this.unstuckTimer = 0;
    this.unstuckDir = new THREE.Vector3(1, 0, 0);
    this.avoidSide = 0;
    this.avoidTimer = 0;
    this._avoidClearTimer = 0;
    this.goalCommitTimer = 0;
    this.blockedNodeId = -1;
    this.blockedNodeTimer = 0;
    this.inOwnSafeZone = false;

    // Zero-GC combat memory
    this.alertTimer = 0;
    this.lastSeenTimer = 0;
    this.lastSeenPos = new THREE.Vector3();
    this.lastAttacker = null;
    this.attackerTimer = 0;
    this._target = { ent: null, pos: null, isPlayer: false, hasLoS: false, dist: Infinity };
    this._targetScanTimer = Math.random() * 0.08;
    this._losTimer = Math.random() * 0.08;
    this._avoidScanTimer = Math.random() * 0.08;
    this._cachedTurn = 0;

    // Tactical squad & NavGraph state
    this.role = 'entry';
    this.lane = 'MID';
    this.tacticState = 'spread';
    this.goalNode = -1;
    this.curNode = -1;
    this.nextNavNode = -1;
    this.laneOffset = ((id % 3) - 1) * 1.1;
    this.heardTimer = 0;
    this.heardPos = new THREE.Vector3();
    this._intelReportTimer = 0;

    this.vel = new THREE.Vector3();
    this.pos = _spVec.clone();
    this.spawnPos = _spVec.clone();
    this._bodyProxy = { position: this.pos, velocity: this.vel };

    this.visual = buildMilitaryBotMesh(team === 'ally', this.botClass, this.isBoss);
    this.mesh = this.visual.root;
    this.hitMeshes = this.visual.hitMeshes;
    for (let i = 0; i < this.hitMeshes.length; i++) this.hitMeshes[i].userData.bot = this;
    this.mesh.position.set(spawn.x, 0, spawn.z);
    game.scene.add(this.mesh);

    // Sniper laser telegraph line (only allocated for snipers)
    this._laserLine = null;
    this._laserPosAttr = null;
    if (this.botClass === 'sniper') {
      const assets = getBotAssets();
      const geo = new THREE.BufferGeometry();
      const arr = new Float32Array(6);
      this._laserPosAttr = new THREE.BufferAttribute(arr, 3);
      geo.setAttribute('position', this._laserPosAttr);
      this._laserLine = new THREE.Line(geo, assets.m.laserMat);
      this._laserLine.visible = false;
      this._laserLine.frustumCulled = false;
      game.scene.add(this._laserLine);
    }
  }

  reset(spawn) {
    this.spawnPos.copy(spawn);
    const _gY = (this.game.map && this.game.map.getGroundHeight)
      ? this.game.map.getGroundHeight(spawn.x, spawn.z, Number.isFinite(spawn.y) ? spawn.y + 0.8 : 6.0)
      : (spawn.y || 0);
    this.groundY = _gY;
    this.pos.set(spawn.x, _gY + this.halfHeight, spawn.z);
    this.vel.set(0, 0, 0);
    this.hp = this.maxHp;
    this.alive = true;
    this.downed = false;
    this.bleedoutTimer = 0;
    this.downedHp = 0;
    this.reviveProgress = 0;
    this.draggedBy = null;
    this.rescueTarget = null;
    this.rescuePhase = 'none';
    this.dragTimer = 0;
    this.isSliding = false;
    this.slideTimer = 0;
    this.slideCooldown = 0;
    this.isJumping = false;
    this.jumpVelY = 0;
    this.jumpOffsetY = 0;
    this.jumpCooldown = 0;
    this.stuckCount = 0;
    this.ammo = this.cfg.mag;
    const _m = this.game.map;
    const _mode = this.game.match ? this.game.match.mode : 'ffa';
    const _teamKey = this.team === 'ally' ? 'blue' : 'red';
    this.inOwnSafeZone = Boolean(_mode === 'tdm' && _m && _m.safeZonesActive && _m.isInsideSafeZone && _m.isInsideSafeZone(spawn.x, spawn.z, _teamKey));
    this.reloading = false;
    this.reloadTimer = 0;
    this.reactTimer = this.cfg.react;
    this.fireTimer = 0;
    this.burstLeft = this.cfg.burst;
    this.flashTimer = 0;
    this.hitFlashTimer = 0;
    this.visual.muzzleFlash.visible = false;
    this.visual.setHitFlash(false);
    if (this._laserLine) this._laserLine.visible = false;
    this.waypoint = null;
    this.lastWaypoint = null;
    this.unstuckTimer = 0;
    this.avoidSide = 0;
    this.avoidTimer = 0;
    this._avoidClearTimer = 0;
    this.goalCommitTimer = 0;
    this.blockedNodeId = -1;
    this.blockedNodeTimer = 0;
    this.alertTimer = 0;
    this.lastSeenTimer = 0;
    this.lastAttacker = null;
    this.attackerTimer = 0;
    this._target.ent = null;
    this._target.hasLoS = false;
    this._targetScanTimer = Math.random() * 0.08;
    this._losTimer = Math.random() * 0.08;
    this._avoidScanTimer = Math.random() * 0.08;
    this._cachedTurn = 0;
    this.role = 'entry';
    this.lane = 'MID';
    this.tacticState = 'spread';
    this.goalNode = -1;
    this.curNode = -1;
    this.nextNavNode = -1;
    this.heardTimer = 0;
    this._intelReportTimer = 0;
    this.stuckAnchor.copy(this.pos);
    this.stuckTimer = 0;
    this.progressAnchor.copy(this.pos);
    this.progressTimer = 0;
    this.oscillateCount = 0;
    this.mesh.visible = true;
    this.visual.setHealthRatio(1);
    this.yaw = Math.atan2(-spawn.x, -spawn.z);
    this.mesh.position.set(this.pos.x, this.groundY || 0, this.pos.z);
    this.mesh.rotation.y = this.yaw;
  }

  _hasStandingTeammate() {
    const bots = this.game && Array.isArray(this.game.bots) ? this.game.bots : [];
    for (let i = 0; i < bots.length; i++) {
      const b = bots[i];
      if (!b || b === this || !b.alive || b.downed || b.isDummy) continue;
      if (b.team === this.team) return true;
    }
    if (this.team === 'ally' && this.game.player && this.game.player.alive && !this.game.player.downed && !this.game.player.spectating) {
      return true;
    }
    return false;
  }

  _reviveFromDowned(reviver) {
    if (!this.alive || !this.downed) return false;
    this.downed = false;
    this.bleedoutTimer = 0;
    this.reviveProgress = 0;
    this.draggedBy = null;
    this.hp = Math.max(25, Math.round(this.maxHp * 0.65));
    this.visual.setHealthRatio(this.hp / this.maxHp);
    if (this.game.hud && this.game.hud.showToast) {
      if (this.team === 'ally') {
        this.game.hud.showToast(`${this.name} REVIVIDO`, false, 1.8);
      } else {
        this.game.hud.showToast(`¡${this.name} FUE REVIVIDO!`, true, 2.0);
      }
    }
    return true;
  }

  _finalizeDeath(attacker, isHead, wasFinished = false) {
    if (!this.alive) return;
    this.alive = false;
    this.downed = false;
    this.draggedBy = null;
    this.rescueTarget = null;
    this.rescuePhase = 'none';
    this.mesh.visible = false;
    this.visual.setHitFlash(false);
    if (this._laserLine) this._laserLine.visible = false;
    if (wasFinished && attacker === this.game.player && this.game.hud && this.game.hud.showToast) {
      this.game.hud.showToast(`¡${this.name} REMATADO!`, false, 1.6);
    }
    if (this.game.match && typeof this.game.match.onEntityKilled === 'function') {
      this.game.match.onEntityKilled(attacker, this, isHead);
    }
  }

  _findSafeCoverSpot(originPos, threatPos) {
    const _m = this.game.map;
    if (!_m || !_m.solidBoxes) return originPos.clone();
    const ox = originPos.x, oz = originPos.z;
    const baseY = (this.groundY || 0) + 1.25;
    let tx = ox, tz = oz;
    if (threatPos) {
      tx = threatPos.x;
      tz = threatPos.z;
    } else if (this.game.player && this.game.player.body) {
      tx = this.game.player.body.position.x;
      tz = this.game.player.body.position.z;
    }
    const maxB = (_m.bounds || 55) - 2.0;
    let bestX = ox, bestZ = oz, bestScore = -1e9;
    const awayA = Math.atan2(ox - tx, oz - tz);
    for (let ring = 0; ring < 2; ring++) {
      const dist = ring === 0 ? 5.5 : 8.5;
      for (let k = 0; k < 10; k++) {
        const a = awayA + (k - 4.5) * 0.55;
        const cx = Math.max(-maxB, Math.min(maxB, ox + Math.sin(a) * dist));
        const cz = Math.max(-maxB, Math.min(maxB, oz + Math.cos(a) * dist));
        const nb = _m.getNearbySolidBoxes ? _m.getNearbySolidBoxes(cx, cz, 1.2, this._nearbyBoxes) : _m.solidBoxes;
        let blocked = false;
        for (let i = 0; i < nb.length; i++) {
          const b = nb[i];
          if (b.maxY < (this.groundY || 0) + 0.6 || b.minY > (this.groundY || 0) + 1.8) continue;
          if (cx + 0.6 > b.minX && cx - 0.6 < b.maxX && cz + 0.6 > b.minZ && cz - 0.6 < b.maxZ) {
            blocked = true;
            break;
          }
        }
        if (blocked) continue;
        const ddx = tx - cx, ddz = tz - cz;
        const dT = Math.hypot(ddx, ddz) || 1;
        const hitD = _raySolidBoxesDist(cx, baseY, cz, ddx / dT, 0, ddz / dT, dT - 0.3, _m.solidBoxes);
        const occluded = hitD < dT - 0.35;
        const sc = (occluded ? 60 : 0) + dT * 0.5 - dist * 0.8;
        if (sc > bestScore) { bestScore = sc; bestX = cx; bestZ = cz; }
      }
    }
    const gy = _m.getGroundHeight ? _m.getGroundHeight(bestX, bestZ, this.groundY || 0) : (this.groundY || 0);
    return new THREE.Vector3(bestX, gy, bestZ);
  }

  takeDamage(amount, attacker, isHead) {
    if (!this.alive || (this.game.match && (this.game.match.isCountdown || this.game.match.state === 'loadout'))) return false;
    if (this.inOwnSafeZone && this.game.match && this.game.match.mode === 'tdm') return false;

    // Brief tactile hit-flash feedback
    this.hitFlashTimer = 0.085;
    this.visual.setHitFlash(true);

    // If already downed: allow finishing off (REMATAR!)
    if (this.downed) {
      this.downedHp = Math.max(0, this.downedHp - amount);
      this.visual.setHealthRatio(this.downedHp / Math.max(1, this.maxDownedHp));
      if (this.downedHp <= 0) {
        this._finalizeDeath(attacker, isHead, true);
        return true;
      }
      return false;
    }

    this.hp = Math.max(0, this.hp - amount);
    this.visual.setHealthRatio(this.hp / this.maxHp);

    // Immediate tactical reaction: dodge & prioritize attacker + alert squad
    this.alertTimer = 4.2;
    this.strafeDir = -this.strafeDir;
    this.strafeTimer = 0.42 + Math.random() * 0.48;
    if (attacker && attacker !== this) {
      this.lastAttacker = attacker;
      this.attackerTimer = 3.8;
      const ap = attacker.body ? attacker.body.position : attacker.pos;
      if (ap) {
        this.lastSeenPos.set(ap.x, ap.y, ap.z);
        this.lastSeenTimer = 4.8;
        if (this.game.squadDirector && this.game.match && this.game.match.mode === 'tdm') {
          this.game.squadDirector.reportIntel(this.team, ap, this.id, 2);
        }
      }
      this._targetScanTimer = 0;
    }

    if (this.hp <= 0) {
      const mode = this.game.match ? this.game.match.mode : 'ffa';
      const canGoDowned = (mode === 'tdm' || mode === 'admin') && !this.isDummy && (
        this.team === 'ally' || this.difficulty === 'extreme'
      ) && this._hasStandingTeammate();

      if (canGoDowned) {
        this.downed = true;
        this.bleedoutTimer = 8.0;
        this.downedHp = this.maxDownedHp;
        this.reviveProgress = 0;
        this.hp = 1;
        this.draggedBy = null;
        this.rescueTarget = null;
        this.rescuePhase = 'none';
        this.isSliding = false;
        this.isJumping = false;
        this.jumpOffsetY = 0;
        this.vel.set(0, 0, 0);
        if (this._laserLine) this._laserLine.visible = false;
        this.visual.setHealthRatio(1);
        if (attacker === this.game.player && this.game.hud && this.game.hud.showToast) {
          this.game.hud.showToast(
            this.team === 'ally' ? '¡ALIADO HERIDO!' : 'BOT HERIDO — ¡REMÁTALO ANTES QUE LO REVIVAN!',
            true,
            2.2
          );
        }
        return false;
      }

      this._finalizeDeath(attacker, isHead, false);
      return true;
    }
    return false;
  }

  _hasLOS(targetPos, isPlayer = false) {
    const eyeY = (this.groundY || 0) + (this.isSliding ? 0.72 : (this.isBoss ? 1.88 : 1.52)) + (this.jumpOffsetY || 0);
    const ox = this.pos.x, oz = this.pos.z;
    const pEye = (this.game.player && this.game.player.eyeOffset) ? this.game.player.eyeOffset : 1.18;
    const tx = targetPos.x, ty = isPlayer ? targetPos.y + pEye - 0.14 : ((targetPos.y || 0.9) + 0.45), tz = targetPos.z;
    const dx = tx - ox, dy = ty - eyeY, dz = tz - oz;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > this.cfg.range || dist < 0.1) return false;
    const inv = 1 / dist;
    const hitDist = _raySolidBoxesDist(
      ox, eyeY, oz, dx * inv, dy * inv, dz * inv, dist - 0.14, this.game.map.solidBoxes
    );
    if (hitDist < dist - 0.15) return false;
    if (this.game.grenades && typeof this.game.grenades.isObscuredBySmoke === 'function') {
      if (this.game.grenades.isObscuredBySmoke(ox, eyeY, oz, tx, ty, tz)) return false;
    }
    return true;
  }

  _castWallDist(angle, maxDist) {
    const dx = Math.sin(angle), dz = Math.cos(angle);
    const _nb = (this.game.map.getNearbySolidBoxes) ? this.game.map.getNearbySolidBoxes(this.pos.x, this.pos.z, maxDist + 1.0, this._nearbyBoxes) : this.game.map.solidBoxes;
    return _raySolidBoxesDist(this.pos.x, (this.groundY || 0) + 0.95, this.pos.z, dx, 0, dz, maxDist, _nb);
  }

  _hasClearWalkPath(tx, tz, targetY = null) {
    const gy = this.groundY || 0;
    if (targetY !== null && Math.abs(targetY - gy) > 0.85) return false;
    return _rayWalkWidthClear(this.pos.x, gy, this.pos.z, tx, tz, this.game.map.solidBoxes, 0.42);
  }

  _findTarget() {
    const mode = this.game.match.mode;
    const out = this._target;
    out.ent = null;
    out.pos = null;
    out.isPlayer = false;
    out.hasLoS = false;
    out.dist = Infinity;

    let bestScore = Infinity;

    const evalCandidate = (ent, pos, isPlayer, hp, maxHp, isDowned = false) => {
      const dist = Math.hypot(pos.x - this.pos.x, pos.z - this.pos.z);
      const los = dist <= this.cfg.range && this._hasLOS(pos, isPlayer);

      // Equal weights between opposing bots and player (standing threats prioritized over downed)
      let score = dist + (los ? -60 : 20) + (isDowned ? 18 : 0);
      if (ent === this.lastAttacker && this.attackerTimer > 0) score -= 12;
      if (hp < maxHp * 0.4) score -= 5;

      if (score < bestScore) {
        bestScore = score;
        out.ent = ent;
        out.pos = pos;
        out.isPlayer = isPlayer;
        out.hasLoS = los;
        out.dist = dist;
      }
    };

    const p = this.game.player;
    if (p && p.alive && !(mode === 'tdm' && p.inOwnSafeZone) && (mode !== 'tdm' || this.team !== 'ally')) {
      evalCandidate(p, p.body.position, true, p.hp, p.maxHp, Boolean(p.downed));
    }
    const bots = this.game.bots;
    for (let i = 0; i < bots.length; i++) {
      const b = bots[i];
      if (b === this || !b.alive) continue;
      if ((mode === 'tdm' || mode === 'waves') && b.team === this.team) continue;
      if (mode === 'tdm' && b.inOwnSafeZone) continue;
      evalCandidate(b, b.pos, false, b.hp, b.maxHp, Boolean(b.downed));
    }
    return out.ent ? out : null;
  }

  _findNearestMedkit(onlyTryPickup) {
    const medkits = this.game.map.medkits;
    if (!medkits || !medkits.length) return null;
    let best = null, bestDSq = Infinity;
    for (let i = 0; i < medkits.length; i++) {
      const mk = medkits[i];
      if (!mk.active) continue;
      const dx = mk.pos.x - this.pos.x;
      const dz = mk.pos.z - this.pos.z;
      const dSq = dx * dx + dz * dz;
      if (this.hp < this.maxHp && dSq < 1.65) {
        this.hp = Math.min(this.maxHp, this.hp + mk.heal);
        this.visual.setHealthRatio(this.hp / this.maxHp);
        mk.active = false;
        mk.mesh.visible = false;
        mk.respawnTimer = 18.0;
        continue;
      }
      if (!onlyTryPickup && dSq < bestDSq) {
        bestDSq = dSq;
        best = mk;
      }
    }
    return best;
  }

  _pickNextWaypoint() {
    const wps = this.game.map.waypoints;
    if (!wps || !wps.length) return null;
    let best = wps[0];
    let bestScore = -Infinity;
    for (let i = 0; i < wps.length; i++) {
      const wp = wps[i];
      if (wp === this.lastWaypoint && wps.length > 1) continue;
      const dx = wp.x - this.pos.x, dz = wp.z - this.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 3.0) continue;
      let score = -Math.abs(dist - 12.0) * 0.4 + Math.random() * 6.0;
      if (dist < 22.0 && this._hasLOS(wp, false)) score += 4.5;
      if (score > bestScore) { bestScore = score; best = wp; }
    }
    this.lastWaypoint = this.waypoint;
    return best;
  }

  _pickClearestDirection() {
    let bestA = 0, bestScore = -Infinity;
    const vLen = Math.hypot(this.vel.x, this.vel.z);
    const hasVel = vLen > 0.35;
    const revA = hasVel ? Math.atan2(-this.vel.x, -this.vel.z) : 0;
    for (let i = 0; i < 12; i++) {
      const a = i * (Math.PI / 6) + (Math.random() - 0.5) * 0.12;
      const d = this._castWallDist(a, 7.5);
      let score = d;
      if (hasVel) {
        let diff = Math.abs(a - revA);
        if (diff > Math.PI) diff = Math.PI * 2 - diff;
        // Mild tie-breaker away from reversing straight back into where we came from
        score += (diff / Math.PI) * 1.15;
      }
      if (score > bestScore) { bestScore = score; bestA = a; }
    }
    return bestA;
  }

  _recoverFromStuck(_ng, isOscillating) {
    this.stuckCount += 1;
    if (this.nextNavNode >= 0) {
      this.blockedNodeId = this.nextNavNode;
      this.blockedNodeTimer = 3.5;
    }
    this.strafeDir = -this.strafeDir;
    this.avoidSide = this.avoidSide !== 0 ? -this.avoidSide : (Math.random() < 0.5 ? -1 : 1);
    this.avoidTimer = 1.8;
    this._avoidClearTimer = 0;

    let pickedEscape = false;
    if (_ng && _ng.nodes && _ng.nodes.length) {
      const nodes = _ng.nodes;
      const curGoal = (this.goalNode >= 0 && this.goalNode < nodes.length) ? nodes[this.goalNode] : null;
      let bestEsc = null, bestEscScore = -Infinity;
      const pickFresh = isOscillating || this.stuckCount >= 2;
      for (let i = 0; i < nodes.length; i++) {
        if (i === this.blockedNodeId) continue;
        const n = nodes[i];
        const d = Math.hypot(n.x - this.pos.x, n.z - this.pos.z);
        if (d < 3.2 || d > 24.0) continue;
        if (!this._hasClearWalkPath(n.x, n.z, n.y)) continue;
        let sc = pickFresh ? (d * 0.45 + Math.random() * 5.0) : (Math.random() * 2.5);
        if (!pickFresh && curGoal) {
          sc -= Math.hypot(curGoal.x - n.x, curGoal.z - n.z) * 0.65;
        }
        if (sc > bestEscScore) { bestEscScore = sc; bestEsc = n; }
      }
      if (bestEsc) {
        const ux = bestEsc.x - this.pos.x, uz = bestEsc.z - this.pos.z;
        const ul = Math.hypot(ux, uz) || 1;
        this.unstuckDir.set(ux / ul, 0, uz / ul);
        pickedEscape = true;
      }

      if (pickFresh) {
        let bestNewGoal = -1, bestNGScore = -Infinity;
        for (let i = 0; i < nodes.length; i++) {
          if (i === this.blockedNodeId || i === this.goalNode) continue;
          const n = nodes[i];
          const d = Math.hypot(n.x - this.pos.x, n.z - this.pos.z);
          if (d <= 14.0) continue;
          const sc = d + Math.random() * 12.0;
          if (sc > bestNGScore) { bestNGScore = sc; bestNewGoal = i; }
        }
        if (bestNewGoal >= 0) {
          this.goalNode = bestNewGoal;
          this.goalCommitTimer = 3.6;
        }
      }
    }

    if (!pickedEscape) {
      const a = this._pickClearestDirection();
      this.unstuckDir.set(Math.sin(a), 0, Math.cos(a));
    }

    // Hop to clear low edges / corners!
    if (!this.isJumping && this.jumpCooldown <= 0) {
      this.isJumping = true;
      this.jumpVelY = 5.2;
      this.jumpCooldown = 1.2;
    }

    // Hard corner escape nudge only when the escape ray is genuinely clear
    if (this.stuckCount >= 3) {
      const escA = Math.atan2(this.unstuckDir.x, this.unstuckDir.z);
      if (this._castWallDist(escA, 1.2) > 0.9) {
        this.pos.x += this.unstuckDir.x * 0.45;
        this.pos.z += this.unstuckDir.z * 0.45;
      }
      this.stuckCount = 0;
    }

    this.unstuckTimer = isOscillating ? 1.25 : 0.85;
    this.waypoint = null;
  }

  _updateLaserTelegraph(show, target) {
    if (!this._laserLine) return;
    if (!show || !target || !target.pos) {
      this._laserLine.visible = false;
      return;
    }
    const eyeY = (this.groundY || 0) + (this.isBoss ? 1.82 : 1.46);
    const arr = this._laserPosAttr.array;
    arr[0] = this.pos.x + Math.sin(this.yaw) * 0.55;
    arr[1] = eyeY;
    arr[2] = this.pos.z + Math.cos(this.yaw) * 0.55;
    arr[3] = target.pos.x;
    arr[4] = target.isPlayer ? target.pos.y + 0.30 : 1.32;
    arr[5] = target.pos.z;
    this._laserPosAttr.needsUpdate = true;
    this._laserLine.visible = true;
  }

  update(dt, allBots) {
    if (!this.alive) return;

    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) this.visual.muzzleFlash.visible = false;
    }
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer -= dt;
      if (this.hitFlashTimer <= 0) this.visual.setHitFlash(false);
    }

    this.visual.hpBarGroup.rotation.y = Math.atan2(
      this.game.camera.position.x - this.pos.x,
      this.game.camera.position.z - this.pos.z
    ) - this.yaw;

    // 1. Strict freeze during 15s loadout & 3s countdown
    if (this.isDummy) {
      this.vel.set(0, 0, 0);
      this.mesh.position.set(this.pos.x, this.groundY || 0, this.pos.z);
      this.mesh.rotation.y = this.yaw;
      this.stride += dt * 0.4;
      _applySoldierWalkRifle(this.visual.joints, this.stride, 0.0);
      if (this._laserLine) this._laserLine.visible = false;
      return;
    }

    if (this.game.match.isCountdown || this.game.match.state === 'loadout') {
      this.vel.set(0, 0, 0);
      this.mesh.position.set(this.pos.x, this.groundY || 0, this.pos.z);
      this.mesh.rotation.y = this.yaw;
      this.visual.parts.leftHip.rotation.x = 0;
      this.visual.parts.rightHip.rotation.x = 0;
      if (this._laserLine) this._laserLine.visible = false;
      return;
    }

    // 2. Downed state (8s bleedout, can be dragged by Extreme teammate or finished off)
    if (this.downed) {
      this.vel.set(0, 0, 0);
      if (this._laserLine) this._laserLine.visible = false;
      const isBeingDragged = Boolean(this.draggedBy && this.draggedBy.alive && !this.draggedBy.downed && this.draggedBy.rescuePhase === 'drag');
      if (!isBeingDragged) {
        this.draggedBy = null;
        this.bleedoutTimer -= dt;
      }
      if (this.bleedoutTimer <= 0) {
        this._finalizeDeath(null, false, false);
        return;
      }
      this.visual.setHealthRatio(Math.max(0.05, this.bleedoutTimer / 8.0));
      this.mesh.position.set(this.pos.x, this.groundY || 0, this.pos.z);
      this.mesh.rotation.y = this.yaw;
      this.stride += dt * (isBeingDragged ? 2.6 : 1.0);
      _applySoldierDownedPose(this.visual.joints, this.stride, isBeingDragged);
      return;
    }

    if (this.slideCooldown > 0) this.slideCooldown = Math.max(0, this.slideCooldown - dt);
    if (this.jumpCooldown > 0) this.jumpCooldown = Math.max(0, this.jumpCooldown - dt);
    if (this.isSliding) {
      this.slideTimer -= dt;
      if (this.slideTimer <= 0) this.isSliding = false;
    }
    if (this.isJumping) {
      this.jumpVelY -= 18.5 * dt;
      this.jumpOffsetY += this.jumpVelY * dt;
      if (this.jumpOffsetY <= 0) {
        this.jumpOffsetY = 0;
        this.jumpVelY = 0;
        this.isJumping = false;
      }
    }

    if (this.reloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.reloading = false;
        this.ammo = this.cfg.mag;
        this.burstLeft = this.cfg.burst;
      }
    }

    if (this.alertTimer > 0) this.alertTimer -= dt;
    if (this.lastSeenTimer > 0) this.lastSeenTimer -= dt;
    if (this.heardTimer > 0) this.heardTimer -= dt;
    if (this._intelReportTimer > 0) this._intelReportTimer -= dt;
    if (this.attackerTimer > 0) {
      this.attackerTimer -= dt;
      if (this.attackerTimer <= 0) this.lastAttacker = null;
    }
    if (this.avoidTimer > 0) {
      this.avoidTimer -= dt;
      if (this.avoidTimer <= 0 && this._avoidClearTimer > 0.45) this.avoidSide = 0;
    }
    if (this.goalCommitTimer > 0) this.goalCommitTimer -= dt;
    if (this.blockedNodeTimer > 0) {
      this.blockedNodeTimer -= dt;
      if (this.blockedNodeTimer <= 0) this.blockedNodeId = -1;
    }

    const _mapRef = this.game.map;
    const _ng = _mapRef && _mapRef.navGraph;
    if (_ng) {
      this.curNode = _ng.nearestNode(this.pos.x, this.pos.z, this.groundY || 0, this.curNode);
    }

    this._targetScanTimer -= dt;
    this._losTimer -= dt;
    let target = this._target.ent && this._target.ent.alive ? this._target : null;
    if (this._targetScanTimer <= 0 || !target) {
      this._targetScanTimer = 0.09 + Math.random() * 0.05;
      this._losTimer = 0.07 + Math.random() * 0.04;
      target = this._findTarget();
    } else if (this._losTimer <= 0) {
      this._losTimer = 0.07 + Math.random() * 0.04;
      const tdx = target.pos.x - this.pos.x, tdz = target.pos.z - this.pos.z;
      target.dist = Math.sqrt(tdx * tdx + tdz * tdz);
      target.hasLoS = target.dist <= this.cfg.range && this._hasLOS(target.pos, target.isPlayer);
    }

    const hasLoS = !!(target && target.hasLoS);
    if (hasLoS && target) {
      this.alertTimer = 3.0;
      this.lastSeenTimer = 4.5;
      this.lastSeenPos.set(target.pos.x, target.pos.y, target.pos.z);
      if (this._intelReportTimer <= 0 && this.game.squadDirector && this.game.match && this.game.match.mode === 'tdm') {
        this._intelReportTimer = 0.8;
        this.game.squadDirector.reportIntel(this.team, target.pos, this.id, 2);
      }
    }

    const lowHp = this.hp <= this.cfg.lowHp;
    const medkit = this._findNearestMedkit(!lowHp);
    let dx = 0, dz = 0;
    let speedMul = 1.0;

    // Helper: navigate via precomputed NavGraph with safe walk-width shortcutting
    const steerViaNavNode = (goalId, applyOffset = true) => {
      if (!_ng || goalId < 0 || goalId >= _ng.count) return false;
      const cur = this.curNode >= 0 ? this.curNode : _ng.nearestNode(this.pos.x, this.pos.z, this.groundY || 0, this.curNode);
      const goalN = _ng.nodes[goalId];
      if (!goalN) return false;
      const dGoal = Math.hypot(goalN.x - this.pos.x, goalN.z - this.pos.z);
      if (cur === goalId && dGoal < 2.6) {
        this.goalCommitTimer = 0;
        return false;
      }
      let hopId = _ng.nextNode(cur, goalId);
      if (hopId < 0) hopId = goalId;
      // Direct shortcut to node after next only if full body width is clear at waist height
      let steerId = hopId;
      if (hopId !== goalId) {
        const hopN = _ng.nodes[hopId];
        const next2 = _ng.nextNode(hopId, goalId);
        if (next2 >= 0 && next2 !== hopId) {
          const n2 = _ng.nodes[next2];
          if (n2 && Math.hypot(n2.x - this.pos.x, n2.z - this.pos.z) < 12.0 && this._hasClearWalkPath(n2.x, n2.z, n2.y)) {
            steerId = next2;
          }
        }
        // If already very close to hopN, immediately target next2
        if (hopN && Math.hypot(hopN.x - this.pos.x, hopN.z - this.pos.z) < 2.4 && next2 >= 0) {
          steerId = next2;
        }
      }
      // If steerId was recently blocked, pick an alternate clear neighbor from cur
      if (steerId === this.blockedNodeId && this.blockedNodeTimer > 0 && _ng.nodes[cur] && _ng.nodes[cur].adj) {
        const adj = _ng.nodes[cur].adj;
        let altId = -1, altBest = Infinity;
        for (let ai = 0; ai < adj.length; ai++) {
          const cid = adj[ai];
          if (cid === this.blockedNodeId || cid === cur) continue;
          const cn = _ng.nodes[cid];
          if (!cn || !this._hasClearWalkPath(cn.x, cn.z, cn.y)) continue;
          const score = _ng.dist(cid, goalId);
          if (score < altBest) { altBest = score; altId = cid; }
        }
        if (altId >= 0) steerId = altId;
      }
      this.nextNavNode = steerId;
      const sn = _ng.nodes[steerId];
      if (!sn) return false;
      let tx = sn.x, tz = sn.z;
      const vx = tx - this.pos.x, vz = tz - this.pos.z;
      const vl = Math.hypot(vx, vz) || 1;
      if (applyOffset && vl > 4.5 && this.tacticState !== 'regroup') {
        // Stagger lane position mildly so teammates fan out cleanly
        const px = -vz / vl, pz = vx / vl;
        tx += px * this.laneOffset * 0.65;
        tz += pz * this.laneOffset * 0.65;
      }
      dx = tx - this.pos.x;
      dz = tz - this.pos.z;
      return true;
    };

    const _teamKey = this.team === 'ally' ? 'blue' : 'red';
    if (this.inOwnSafeZone && _mapRef && _mapRef.safeZonesActive) {
      const sz = _mapRef.safeZones[_teamKey];
      const exited = _teamKey === 'blue' ? (this.pos.z < sz.exitZ) : (this.pos.z > sz.exitZ);
      if (exited) {
        this.inOwnSafeZone = false;
      } else {
        // March straight out through the central one-way safe-zone door
        dx = 0 - this.pos.x;
        dz = (_teamKey === 'blue' ? 19.6 : -19.6) - this.pos.z;
        speedMul = 1.18;
      }
    }
    let isActivelyRescuing = false;
    let isActivelyDragging = false;
    let isActivelyReviving = false;

    if (this.inOwnSafeZone && _mapRef && _mapRef.safeZonesActive) {
      // Skip combat detours while exiting bunker
    } else if (this.rescueTarget && this.rescueTarget.alive && this.rescueTarget.downed) {
      const rt = this.rescueTarget;
      const rPos = rt.body ? rt.body.position : rt.pos;
      const rDist = Math.hypot(rPos.x - this.pos.x, rPos.z - this.pos.z);
      const sd = this.game.squadDirector;
      const supp = sd ? sd.getSuppressionAt(rPos.x, rPos.z, this.team, 10.0) : 0;

      // Non-Extreme bots obey suppression rule: abort approach if bullets rain down
      if (!this.cfg.ignoresSuppression && supp >= 2 && this.rescuePhase !== 'revive') {
        this.rescueTarget = null;
        this.rescuePhase = 'none';
      } else {
        isActivelyRescuing = true;
        if (this.rescuePhase === 'approach') {
          if (rDist <= 1.85) {
            if (this.cfg.canDrag && rt !== this.game.player && (supp >= 1 || hasLoS)) {
              const threatPos = (target && target.pos) ? target.pos : null;
              this.rescueCoverPos.copy(this._findSafeCoverSpot(rPos, threatPos));
              const cDist = Math.hypot(this.rescueCoverPos.x - rPos.x, this.rescueCoverPos.z - rPos.z);
              if (cDist > 2.2) {
                this.rescuePhase = 'drag';
                this.dragTimer = 0;
                rt.draggedBy = this;
              } else {
                this.rescuePhase = 'revive';
              }
            } else {
              this.rescuePhase = 'revive';
            }
          } else {
            if (_ng && rDist > 9.5) {
              const rn = _ng.nearestNode(rPos.x, rPos.z, rPos.y || 0);
              if (!steerViaNavNode(rn, false)) {
                dx = rPos.x - this.pos.x;
                dz = rPos.z - this.pos.z;
              }
            } else {
              dx = rPos.x - this.pos.x;
              dz = rPos.z - this.pos.z;
            }
            speedMul = this.cfg.canSlide ? 1.24 : 1.15;
          }
        } else if (this.rescuePhase === 'drag' && rt !== this.game.player) {
          isActivelyDragging = true;
          this.dragTimer += dt;
          rt.draggedBy = this;
          const cx = this.rescueCoverPos.x - this.pos.x;
          const cz = this.rescueCoverPos.z - this.pos.z;
          const cDist = Math.hypot(cx, cz);
          if (cDist < 1.35 || this.dragTimer > 3.2) {
            rt.draggedBy = null;
            this.rescuePhase = 'revive';
          } else {
            dx = cx;
            dz = cz;
            speedMul = 0.62;
          }
        } else {
          // Revive phase (kneel near wounded teammate and hold 2.2s)
          this.rescuePhase = 'revive';
          isActivelyReviving = true;
          rt.draggedBy = null;
          dx = 0;
          dz = 0;
          if (rDist > 2.8) {
            this.rescuePhase = 'approach';
          } else {
            const revDur = rt === this.game.player ? 2.4 : 2.1;
            rt.reviveProgress = Math.min(1, (rt.reviveProgress || 0) + dt / revDur);
            if (rt.reviveProgress >= 1) {
              if (rt === this.game.player && rt._reviveFromDowned) {
                rt._reviveFromDowned(this);
              } else if (rt._reviveFromDowned) {
                rt._reviveFromDowned(this);
              }
              this.rescueTarget = null;
              this.rescuePhase = 'none';
              isActivelyRescuing = false;
              isActivelyReviving = false;
            }
          }
        }
      }
    } else if (this.unstuckTimer > 0) {
      this.unstuckTimer -= dt;
      dx = this.unstuckDir.x;
      dz = this.unstuckDir.z;
      speedMul = 1.08;
    } else if (lowHp && medkit && (!hasLoS || this.hp < this.maxHp * 0.36 || this.reloading)) {
      const md = Math.hypot(medkit.pos.x - this.pos.x, medkit.pos.z - this.pos.z);
      if (_ng && md > 10.0) {
        const mkNode = _ng.nearestNode(medkit.pos.x, medkit.pos.z, medkit.pos.y || 0);
        if (!steerViaNavNode(mkNode, false)) {
          dx = medkit.pos.x - this.pos.x;
          dz = medkit.pos.z - this.pos.z;
        }
      } else {
        dx = medkit.pos.x - this.pos.x;
        dz = medkit.pos.z - this.pos.z;
      }
      speedMul = 1.1;
    } else if (hasLoS && target) {
      this.strafeTimer -= dt;
      if (this.strafeTimer <= 0) {
        this.strafeDir = -this.strafeDir;
        this.strafeTimer = (lowHp || this.reloading ? 0.42 : 0.62) + Math.random() * 0.68;
      }
      const tx = target.pos.x - this.pos.x, tz = target.pos.z - this.pos.z;
      const dist = target.dist || 1;
      const nx = tx / dist, nz = tz / dist;

      // Snipers strafe more gently while telegraphing shot
      const strafeScale = this.botClass === 'sniper' ? 0.45 : 1.0;
      dx = -nz * this.strafeDir * strafeScale;
      dz = nx * this.strafeDir * strafeScale;

      if (this.reloading || lowHp) {
        dx -= nx * 0.95;
        dz -= nz * 0.95;
        speedMul = 1.08;
      } else if (dist < this.preferredMinDist) {
        dx -= nx * 0.82;
        dz -= nz * 0.82;
      } else if (dist > this.preferredMaxDist) {
        dx += nx * (this.botClass === 'breacher' ? 0.95 : 0.74);
        dz += nz * (this.botClass === 'breacher' ? 0.95 : 0.74);
      }

      // Extremo tactical slide & jump maneuvers during active gunfights!
      if (this.cfg.canSlide && !this.isSliding && !this.isJumping && this.slideCooldown <= 0 && Math.random() < dt * 0.85) {
        const sLen = Math.hypot(dx, dz) || 1;
        this.isSliding = true;
        this.slideTimer = 0.56;
        this.slideCooldown = 2.1 + Math.random() * 1.4;
        this.slideDirX = dx / sLen;
        this.slideDirZ = dz / sLen;
      } else if (this.cfg.canJump && !this.isJumping && !this.isSliding && this.jumpCooldown <= 0 && Math.random() < dt * 0.52) {
        this.isJumping = true;
        this.jumpVelY = 6.0;
        this.jumpCooldown = 2.4 + Math.random() * 1.6;
      }
    } else if (this.lastSeenTimer > 0) {
      const lx = this.lastSeenPos.x - this.pos.x;
      const lz = this.lastSeenPos.z - this.pos.z;
      const lDist = Math.hypot(lx, lz);
      if (lDist > 2.2) {
        if (_ng && lDist > 12.0 && !this._hasLOS(this.lastSeenPos, false)) {
          const ln = _ng.nearestNode(this.lastSeenPos.x, this.lastSeenPos.z, this.lastSeenPos.y || 0);
          steerViaNavNode(ln, false);
        } else {
          dx = lx;
          dz = lz;
        }
        speedMul = 1.06;
      } else {
        this.lastSeenTimer = 0;
      }
    } else if (this.heardTimer > 0) {
      const hx = this.heardPos.x - this.pos.x;
      const hz = this.heardPos.z - this.pos.z;
      const hDist = Math.hypot(hx, hz);
      if (hDist > 3.2) {
        if (_ng && hDist > 10.0) {
          const hn = _ng.nearestNode(this.heardPos.x, this.heardPos.z, this.heardPos.y || 0);
          steerViaNavNode(hn, true);
        } else {
          dx = hx;
          dz = hz;
        }
        speedMul = 1.04;
      } else {
        this.heardTimer = 0;
      }
    } else if (_ng && this.goalNode >= 0 && steerViaNavNode(this.goalNode, true)) {
      speedMul = this.tacticState === 'hunt' ? 1.06 : (this.tacticState === 'regroup' ? 1.08 : 1.0);
    } else if (target && target.pos) {
      if (_ng) {
        const tn = _ng.nearestNode(target.pos.x, target.pos.z, target.pos.y || 0);
        if (!steerViaNavNode(tn, false)) {
          dx = target.pos.x - this.pos.x;
          dz = target.pos.z - this.pos.z;
        }
      } else {
        dx = target.pos.x - this.pos.x;
        dz = target.pos.z - this.pos.z;
      }
      speedMul = 1.04;
    } else {
      if (!this.waypoint || Math.hypot(this.waypoint.x - this.pos.x, this.waypoint.z - this.pos.z) < 1.8) {
        this.waypoint = this._pickNextWaypoint();
      }
      if (this.waypoint) {
        dx = this.waypoint.x - this.pos.x;
        dz = this.waypoint.z - this.pos.z;
      }
    }

    // Separation between bots (doorway-safe: sidestep instead of bouncing backward)
    if (!isActivelyReviving) {
      const hLen = Math.hypot(dx, dz);
      const hnx = hLen > 0.1 ? dx / hLen : 0;
      const hnz = hLen > 0.1 ? dz / hLen : 0;
      for (let i = 0; i < allBots.length; i++) {
        const o = allBots[i];
        if (o === this || !o.alive || o === this.rescueTarget) continue;
        const sx = this.pos.x - o.pos.x, sz = this.pos.z - o.pos.z;
        const dSq = sx * sx + sz * sz;
        if (dSq < 3.42 && dSq > 0.001) {
          const d = Math.sqrt(dSq);
          const w = (1.85 - d) * 0.72;
          let px = (sx / d) * w;
          let pz = (sz / d) * w;
          if (hLen > 0.1) {
            const back = px * hnx + pz * hnz;
            if (back < 0) {
              px -= hnx * back;
              pz -= hnz * back;
            }
          }
          dx += px;
          dz += pz;
        } else if (
          this.tacticState === 'regroup' && !hasLoS &&
          o.team === this.team && o.tacticState === 'regroup' &&
          dSq > 30.25 && dSq < 144.0
        ) {
          const d = Math.sqrt(dSq);
          dx -= (sx / d) * 0.24;
          dz -= (sz / d) * 0.24;
        }
      }
    }

    const dLen = Math.hypot(dx, dz);
    if (dLen > 0.01) { dx /= dLen; dz /= dLen; }

    // Throttled zero-GC corner whisker wall avoidance with committed turn side (~12Hz)
    if (dLen > 0.01 && this.unstuckTimer <= 0 && !isActivelyReviving) {
      this._avoidScanTimer -= dt;
      if (this._avoidScanTimer <= 0) {
        this._avoidScanTimer = 0.075 + Math.random() * 0.03;
        const baseA = Math.atan2(dx, dz);
        const dc = this._castWallDist(baseA, 2.8);
        if (dc < 2.45) {
          this._avoidClearTimer = 0;
          if (this.avoidSide === 0) {
            const dl = this._castWallDist(baseA - 0.55, 4.2) + this._castWallDist(baseA - 1.15, 3.2);
            const dr = this._castWallDist(baseA + 0.55, 4.2) + this._castWallDist(baseA + 1.15, 3.2);
            this.avoidSide = dl > dr ? -1 : 1;
            this.avoidTimer = 1.8;
          } else {
            this.avoidTimer = Math.max(this.avoidTimer, 0.9);
          }
          this._cachedTurn = this.avoidSide * (dc < 1.25 ? 1.48 : 0.92);
        } else {
          this._cachedTurn = 0;
          this._avoidClearTimer += 0.09;
          if (this._avoidClearTimer > 0.45 && this.avoidTimer <= 0) {
            this.avoidSide = 0;
          }
        }
      }
      if (this._cachedTurn !== 0) {
        const baseA = Math.atan2(dx, dz);
        dx = Math.sin(baseA + this._cachedTurn);
        dz = Math.cos(baseA + this._cachedTurn);
      }
    }

    if (this.isSliding && !isActivelyRescuing) {
      const slideSpd = this.cfg.speed * 1.48 * (0.45 + 0.55 * (this.slideTimer / 0.56));
      this.vel.x = this.slideDirX * slideSpd;
      this.vel.z = this.slideDirZ * slideSpd;
    } else if (isActivelyReviving) {
      this.vel.set(0, 0, 0);
    } else {
      const targetSpd = this.cfg.speed * speedMul;
      const fac = 1 - Math.exp(-this.cfg.accel * dt);
      this.vel.x += (dx * targetSpd - this.vel.x) * fac;
      this.vel.z += (dz * targetSpd - this.vel.z) * fac;
    }
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;

    const _m = this.game.map;
    const _nb = _m.getNearbySolidBoxes ? _m.getNearbySolidBoxes(this.pos.x, this.pos.z, 2.2, this._nearbyBoxes) : _m.solidBoxes;
    const _gateBoxes = (_m.getBlockedGateBoxes) ? _m.getBlockedGateBoxes(this.team === 'ally' ? 'blue' : 'red', this.inOwnSafeZone) : null;
    const _clampRect = (Number.isFinite(_m.minX) && Number.isFinite(_m.maxX) && Number.isFinite(_m.minZ) && Number.isFinite(_m.maxZ))
      ? { minX: _m.minX, maxX: _m.maxX, minZ: _m.minZ, maxZ: _m.maxZ }
      : null;
    resolveSolidCollisions(this._bodyProxy, this.radius, this.halfHeight, _nb, _m.bounds, _gateBoxes, 0.72, _clampRect);
    if (_m.getGroundHeight) {
      const _tgy = _m.getGroundHeight(this.pos.x, this.pos.z, this.groundY);
      if (_tgy > this.groundY) this.groundY = Math.min(_tgy, this.groundY + dt * 10.5);
      else this.groundY = Math.max(_tgy, this.groundY - dt * 12.0);
      this.pos.y = this.groundY + this.halfHeight;
    }

    // Pull downed teammate smoothly behind rescuer during Extreme drag!
    if (isActivelyDragging && this.rescueTarget && this.rescueTarget.alive && this.rescueTarget.downed) {
      const rt = this.rescueTarget;
      const pullA = Math.atan2(this.vel.x || dx, this.vel.z || dz);
      const backX = this.pos.x - Math.sin(pullA) * 0.95;
      const backZ = this.pos.z - Math.cos(pullA) * 0.95;
      rt.pos.x += (backX - rt.pos.x) * Math.min(1, dt * 10);
      rt.pos.z += (backZ - rt.pos.z) * Math.min(1, dt * 10);
      if (_m.getGroundHeight) {
        rt.groundY = _m.getGroundHeight(rt.pos.x, rt.pos.z, rt.groundY);
        rt.pos.y = rt.groundY + rt.halfHeight;
      }
      rt.yaw = Math.atan2(this.pos.x - rt.pos.x, this.pos.z - rt.pos.z);
    }

    // Two-tier anti-stuck & oscillation watchdog (skips while reviving or actively fighting with LoS)
    if (!isActivelyReviving && !(hasLoS && target)) {
      this.stuckTimer += dt;
      if (this.stuckTimer > 0.50) {
        const sdx = this.pos.x - this.stuckAnchor.x, sdz = this.pos.z - this.stuckAnchor.z;
        const sDistSq = sdx * sdx + sdz * sdz;
        if (sDistSq < 0.1225 && dLen > 0.1) {
          this._recoverFromStuck(_ng, false);
        } else if (sDistSq >= 0.25) {
          this.stuckCount = 0;
        }
        this.stuckAnchor.copy(this.pos);
        this.stuckTimer = 0;
      }

      this.progressTimer += dt;
      if (this.progressTimer >= 2.2) {
        const pdx = this.pos.x - this.progressAnchor.x, pdz = this.pos.z - this.progressAnchor.z;
        if (pdx * pdx + pdz * pdz < 5.76 && dLen > 0.1) {
          this.oscillateCount += 1;
          this._recoverFromStuck(_ng, true);
        } else {
          this.oscillateCount = 0;
        }
        this.progressAnchor.copy(this.pos);
        this.progressTimer = 0;
      }
    } else {
      this.stuckAnchor.copy(this.pos);
      this.stuckTimer = 0;
      this.progressAnchor.copy(this.pos);
      this.progressTimer = 0;
    }

    let wantYaw = this.yaw;
    if (isActivelyReviving && this.rescueTarget) {
      const rp = this.rescueTarget.body ? this.rescueTarget.body.position : this.rescueTarget.pos;
      wantYaw = Math.atan2(rp.x - this.pos.x, rp.z - this.pos.z);
    } else if (isActivelyDragging && this.rescueTarget) {
      wantYaw = Math.atan2(this.rescueTarget.pos.x - this.pos.x, this.rescueTarget.pos.z - this.pos.z);
    } else if (hasLoS && target) {
      wantYaw = Math.atan2(target.pos.x - this.pos.x, target.pos.z - this.pos.z);
    } else if (this.lastSeenTimer > 2.5) {
      wantYaw = Math.atan2(this.lastSeenPos.x - this.pos.x, this.lastSeenPos.z - this.pos.z);
    } else if (this.heardTimer > 2.6) {
      wantYaw = Math.atan2(this.heardPos.x - this.pos.x, this.heardPos.z - this.pos.z);
    } else if (Math.hypot(this.vel.x, this.vel.z) > 0.3) {
      wantYaw = Math.atan2(this.vel.x, this.vel.z);
    }
    let diff = wantYaw - this.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.yaw += diff * Math.min(1, dt * this.cfg.turnRate);

    this.fireTimer = Math.max(0, this.fireTimer - dt);
    let showLaser = false;
    if (!isActivelyDragging && !isActivelyReviving && hasLoS && target && !this.reloading) {
      if (this.reactTimer > 0) {
        this.reactTimer -= dt;
        if (this.botClass === 'sniper' && this.reactTimer < 0.55) {
          showLaser = true;
        }
      } else if (this.fireTimer <= 0 && Math.abs(diff) < 0.55) {
        if (this.ammo <= 0) {
          this.reloading = true;
          this.reloadTimer = this.cfg.reload;
        } else {
          this.ammo--;
          this.burstLeft--;
          if (this.burstLeft <= 0) {
            this.burstLeft = this.cfg.burst;
            this.fireTimer = this.cfg.burstPause;
          } else {
            this.fireTimer = this.cfg.fireInt;
          }
          if (this.botClass === 'sniper') {
            this.reactTimer = Math.max(this.difficulty === 'extreme' ? 0.25 : 0.42, this.cfg.react * 0.72);
          }
          this.visual.muzzleFlash.visible = true;
          this.flashTimer = 0.05;
          if (this.game.audio && typeof this.game.audio.playShot === 'function') {
            this.game.audio.playShot(this.weaponId, true, this.pos);
          }
          if (typeof this.game.fireBotWeapon === 'function') {
            this.game.fireBotWeapon(this, target);
          }
        }
      } else if (this.botClass === 'sniper' && this.fireTimer < 0.45 && Math.abs(diff) < 0.65) {
        showLaser = true;
      }
    } else if (this.alertTimer <= 0) {
      this.reactTimer = Math.min(this.cfg.react, this.reactTimer + dt * 0.5);
    }

    this._updateLaserTelegraph(showLaser, target);

    this.mesh.position.set(this.pos.x, (this.groundY || 0) + (this.jumpOffsetY || 0), this.pos.z);
    this.mesh.rotation.y = this.yaw;
    const spd = Math.hypot(this.vel.x, this.vel.z);
    const moveAmp = Math.min(1.0, spd / 3.8);
    if (moveAmp > 0.04 || isActivelyReviving || this.isSliding || this.isJumping) {
      this.stride += dt * (isActivelyReviving ? 1.2 : (0.65 + spd * 0.28));
    }

    if (isActivelyReviving) {
      _applySoldierRevivePose(this.visual.joints, this.stride);
    } else if (isActivelyDragging) {
      _applySoldierDragPose(this.visual.joints, this.stride);
    } else if (this.isSliding) {
      _applySoldierSlidePose(this.visual.joints, this.stride);
    } else if (this.isJumping) {
      _applySoldierJumpPose(this.visual.joints, this.jumpVelY, this.stride);
    } else {
      _applySoldierWalkRifle(this.visual.joints, this.stride, moveAmp);
    }
  }

  dispose() {
    if (this.mesh) {
      this.mesh.traverse((o) => {
        if (o.isMesh && o.userData && o.userData._mergedFromBot && o.geometry) {
          o.geometry.dispose();
        }
      });
      this.game.scene.remove(this.mesh);
    }
    if (this._laserLine) {
      this.game.scene.remove(this._laserLine);
      this._laserLine.geometry.dispose();
      this._laserLine = null;
    }
  }
}

