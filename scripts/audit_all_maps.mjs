import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dir = path.dirname(fileURLToPath(import.meta.url));
function loadDataModule(rel, names) {
  const src = fs.readFileSync(path.join(__dir, rel), 'utf8').replace(/\bexport\s+(const|let|var)\b/g, '$1');
  return new Function(`${src}\nreturn { ${names.join(', ')} };`)();
}

const { DE_POLVO_PRIMS, DE_POLVO_MATS } = loadDataModule('../src/de_polvo_data.js', ['DE_POLVO_PRIMS', 'DE_POLVO_MATS']);
const { MAPS_PACK_DATA } = loadDataModule('../src/maps_pack_data.js', ['MAPS_PACK_DATA']);

const MAP_IDS = [
  'de_polvo', 'de_helado', 'de_fabrica', 'de_templo',
  'de_neblina', 'de_puerto', 'de_oasis', 'de_bunker',
  'de_mercado', 'de_estadio', 'de_volcan'
];

const DE_POLVO_ALLY = [[-5.5, -57.0], [-2.8, -55.5], [0.0, -57.0], [2.8, -55.5], [5.5, -57.0]];
const DE_POLVO_ENEMY = [[-8.0, 64.2], [-4.0, 65.0], [0.0, 64.2], [4.0, 65.0], [8.0, 64.2]];
const DE_POLVO_FFA = [
  [-5.5, -57.0], [5.5, -57.0], [-8.0, 64.2], [8.0, 64.2],
  [47.0, -43.0], [-48.0, -42.0], [44.0, 19.0], [-47.0, 12.0],
  [22.0, -12.0], [0.0, -10.0]
];
const DE_POLVO_NAV = [
  [0, -56], [-9, -52], [14, -52], [-10, -41], [0, -40], [24, -48],
  [38, -50], [47, -43], [59, -30], [36, -32], [50, -26], [50, -10],
  [50, 8], [37, 19], [37, 35], [37, 51], [26, -24], [25.5, -10],
  [21, 6], [12, 9], [0, -30], [0, -18], [-4, -8], [0, 14],
  [0, 34], [0, 48], [24, 56], [0, 58], [-24, 56], [-42, 54],
  [-45, 34], [-47, 12], [-53, 0], [-41, 0], [-47, -12], [-28, -12],
  [-47, -26], [-47, -38], [-32, -41], [3.8, -8], [46, -29]
];
const DE_POLVO_EDGES = [
  [0,1],[0,2],[0,4],[2,5],[3,4],[3,38],[4,20],
  [5,6],[6,7],[7,40],[8,10],[8,11],[40,9],[40,10],[9,16],
  [10,11],[11,12],[12,13],[13,14],[14,15],[15,26],
  [16,17],[17,18],[18,19],[19,23],
  [20,21],[21,22],[21,39],[21,35],[22,23],[39,23],[23,24],[24,25],
  [25,26],[25,27],[26,27],[27,28],[28,29],[29,30],
  [30,31],[31,32],[31,33],[32,34],[33,34],[34,35],[34,36],[36,37],[37,38],
  [10,7]
];

function primAABB(t, matName) {
  const typeIdx = t[0];
  const px = t[2], py = t[3], pz = t[4];
  const sx = t[5], sy = t[6], sz = t[7];
  const rx = t[8], ry = t[9], rz = t[10];
  let hx, hy, hz;
  if (typeIdx === 0 || typeIdx === 1) {
    hx = sx * 0.5; hy = sy * 0.5; hz = sz * 0.5;
  } else {
    const r = Math.max(sx, sy);
    hx = r; hy = sz * 0.5; hz = r;
  }
  const cx = Math.cos(rx), sxr = Math.sin(rx);
  const cy = Math.cos(ry), syr = Math.sin(ry);
  const cz = Math.cos(rz), szr = Math.sin(rz);
  const m00 = Math.abs(cy * cz), m01 = Math.abs(-cy * szr), m02 = Math.abs(syr);
  const m10 = Math.abs(cx * szr + sxr * syr * cz), m11 = Math.abs(cx * cz - sxr * syr * szr), m12 = Math.abs(-sxr * cy);
  const m20 = Math.abs(sxr * szr - cx * syr * cz), m21 = Math.abs(sxr * cz + cx * syr * szr), m22 = Math.abs(cx * cy);
  const ex = m00 * hx + m01 * hy + m02 * hz;
  const ey = m10 * hx + m11 * hy + m12 * hz;
  const ez = m20 * hx + m21 * hy + m22 * hz;
  return {
    typeIdx, matName,
    minX: px - ex, maxX: px + ex,
    minY: py - ey, maxY: py + ey,
    minZ: pz - ez, maxZ: pz + ez,
    flags: t[11]
  };
}

function getGroundY(floors, x, z, maxY = 5.5) {
  let best = 0;
  for (const f of floors) {
    if (x >= f.minX && x <= f.maxX && z >= f.minZ && z <= f.maxZ && f.topY <= maxY && f.topY > best) {
      best = f.topY;
    }
  }
  return best;
}

let anyFailure = false;
console.log('=== VANGUARD FIELD V7.2 — 11-MAP COLLISION & NAV AUDIT ===');

for (const id of MAP_IDS) {
  const isPolvo = id === 'de_polvo';
  const pack = isPolvo ? null : MAPS_PACK_DATA[id];
  const prims = isPolvo ? DE_POLVO_PRIMS : pack.prims;
  const mats = isPolvo ? DE_POLVO_MATS : pack.mats;
  const playMinX = pack ? pack.minX : -62.5;
  const playMaxX = pack ? pack.maxX : 62.5;
  const playMinZ = pack ? pack.minZ : -61.5;
  const playMaxZ = pack ? pack.maxZ : 66.2;

  const ally = pack ? pack.allySpawns : DE_POLVO_ALLY;
  const enemy = pack ? pack.enemySpawns : DE_POLVO_ENEMY;
  const ffa = pack ? pack.ffaSafeSpawns : DE_POLVO_FFA;
  const start = pack ? [pack.playerStartSpawn] : [[0, -56]];
  const navDefs = pack ? pack.navDefs : DE_POLVO_NAV;
  const navEdges = pack ? pack.navEdges : DE_POLVO_EDGES;

  let nanCount = 0;
  const solids = [];
  const ramps = [];
  const floors = [{ minX: playMinX - 2, maxX: playMaxX + 2, minZ: playMinZ - 2, maxZ: playMaxZ + 2, topY: 0 }];
  let phantomDoorsFixed = 0;
  let rampSlices = 0;

  for (const t of prims) {
    if (!Array.isArray(t) || t.length < 12) { nanCount++; continue; }
    for (let k = 0; k < 12; k++) {
      if (typeof t[k] !== 'number' || !Number.isFinite(t[k])) nanCount++;
    }
    const matName = mats[t[1]] || 'concrete';
    const b = primAABB(t, matName);
    const isCol = (b.flags & 1) !== 0;
    const isPerim = (b.flags & 2) !== 0;
    const isWalk = (b.flags & 4) !== 0;
    const isRoof = (b.flags & 8) !== 0;
    const isGroundPlane = (b.flags & 32) !== 0;
    const forceSolidDoorOrGlass = (matName === 'wood_door' || matName === 'glass_tint') && b.minY < 2.2 && b.maxY > 0.45 && !isPerim && !isGroundPlane;
    if (forceSolidDoorOrGlass && !isCol) phantomDoorsFixed++;

    if (b.typeIdx === 1 && !isPerim) {
      const px = t[2], py = t[3], pz = t[4];
      const sx = t[5], sy = t[6], sz = t[7], ry = t[9];
      const rampBaseY = py - sy * 0.5;
      ramps.push({ px, py, pz, sx, sy, sz, ry, topY: rampBaseY + sy });
      floors.push({ minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ, topY: b.maxY });
      const steps = Math.max(4, Math.min(12, Math.ceil(sy / 0.34)));
      const sliceD = sz / steps;
      const absC = Math.abs(Math.cos(ry)), absS = Math.abs(Math.sin(ry));
      const hx = (sx * absC + sliceD * absS) * 0.5;
      const hz = (sx * absS + sliceD * absC) * 0.5;
      for (let k = 0; k < steps; k++) {
        const lzC = (sz * 0.5) - ((k + 0.5) / steps) * sz;
        const wx = px + lzC * Math.sin(ry), wz = pz + lzC * Math.cos(ry);
        solids.push({
          typeIdx: 1, matName,
          minX: wx - hx, maxX: wx + hx,
          minY: rampBaseY, maxY: rampBaseY + sy * ((k + 1) / steps),
          minZ: wz - hz, maxZ: wz + hz,
          isRamp: true
        });
        rampSlices++;
      }
    } else if (isWalk && !isPerim) {
      floors.push({ minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ, topY: b.maxY });
    }
    const syRaw = t[6];
    const isRoofCollider = isRoof && syRaw <= 2.6 && b.minY >= 3.2;
    if ((isCol || forceSolidDoorOrGlass) && b.typeIdx !== 1 && !isGroundPlane) {
      solids.push(b);
      if (!isWalk && !isPerim && !isRoofCollider && b.maxY > 0.05 && (b.maxX - b.minX) >= 0.35 && (b.maxZ - b.minZ) >= 0.35) {
        floors.push({ minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ, topY: b.maxY });
      }
    }
  }

  // Add the 4 sealed perimeter boxes as map.js does
  const perimBoxes = [
    { minX: playMinX - 4, maxX: playMinX, minY: -6, maxY: 36, minZ: playMinZ - 4, maxZ: playMaxZ + 4 },
    { minX: playMaxX, maxX: playMaxX + 4, minY: -6, maxY: 36, minZ: playMinZ - 4, maxZ: playMaxZ + 4 },
    { minX: playMinX - 4, maxX: playMaxX + 4, minY: -6, maxY: 36, minZ: playMinZ - 4, maxZ: playMinZ },
    { minX: playMinX - 4, maxX: playMaxX + 4, minY: -6, maxY: 36, minZ: playMaxZ, maxZ: playMaxZ + 4 }
  ];
  const totalSolids = solids.length + 4;
  const wasmCapOk = totalSolids < 2048;

  const spawnIssues = [];
  const checkSpawnList = (label, list) => {
    for (let i = 0; i < list.length; i++) {
      const [x, z] = list[i];
      if (!Number.isFinite(x) || !Number.isFinite(z)) {
        spawnIssues.push(`${label}[${i}]: NaN`);
        continue;
      }
      if (x < playMinX + 0.45 || x > playMaxX - 0.45 || z < playMinZ + 0.45 || z > playMaxZ - 0.45) {
        spawnIssues.push(`${label}[${i}](${x},${z}) outside bounds [${playMinX}..${playMaxX}, ${playMinZ}..${playMaxZ}]`);
      }
      const gy = getGroundY(floors, x, z, 5.5);
      const r = 0.42;
      for (const s of solids) {
        if (s.maxY <= gy + 0.55 || s.minY >= gy + 1.55) continue;
        if (s.maxX - s.minX > 18 && s.maxZ - s.minZ > 18 && s.maxY <= gy + 0.8) continue;
        if (x + r > s.minX && x - r < s.maxX && z + r > s.minZ && z - r < s.maxZ) {
          spawnIssues.push(`${label}[${i}](${x},${z},gy=${gy.toFixed(1)}) hits ${s.matName} [${s.minX.toFixed(1)}..${s.maxX.toFixed(1)}, ${s.minY.toFixed(1)}..${s.maxY.toFixed(1)}, ${s.minZ.toFixed(1)}..${s.maxZ.toFixed(1)}]`);
          break;
        }
      }
    }
  };
  checkSpawnList('ally', ally);
  checkSpawnList('enemy', enemy);
  checkSpawnList('ffa', ffa);
  checkSpawnList('start', start);

  // BFS connectivity check
  const n = navDefs.length;
  const adj = Array.from({ length: n }, () => []);
  let badEdge = 0;
  for (const [u, v] of navEdges) {
    if (u < 0 || u >= n || v < 0 || v >= n) { badEdge++; continue; }
    adj[u].push(v);
    adj[v].push(u);
  }
  const vis = new Set([0]);
  const q = [0];
  while (q.length) {
    const u = q.shift();
    for (const v of adj[u]) if (!vis.has(v)) { vis.add(v); q.push(v); }
  }
  const navOk = vis.size === n && badEdge === 0;
  const ok = nanCount === 0 && spawnIssues.length === 0 && navOk && perimBoxes.length === 4 && wasmCapOk;
  if (!ok) anyFailure = true;
  console.log(
    `${ok ? 'PASS' : 'WARN'} | ${id.padEnd(11)} | prims=${String(prims.length).padStart(3)} | solids=${String(totalSolids).padStart(3)}/2048 | ramps=${String(ramps.length).padStart(2)}(+${String(rampSlices).padStart(3)} slices) | nav=${vis.size}/${n} | nan=${nanCount} | spawnIssues=${spawnIssues.length}`
  );
  for (const iss of spawnIssues) console.log('   ->', iss);
  if (badEdge) console.log('   -> badEdges:', badEdge);
  if (vis.size !== n) console.log('   -> unreachable nav nodes:', [...Array(n).keys()].filter(i => !vis.has(i)));
}

console.log(anyFailure ? '\nAUDIT_RESULT: WARNINGS_FOUND' : '\nAUDIT_RESULT: ALL_11_MAPS_CLEAN');
process.exitCode = anyFailure ? 1 : 0;
