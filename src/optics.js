import * as THREE from 'three';

// ============================================================================
// MODULO: 10 MIRAS TACTICAS 3D + RETICULAS (miras_tacticas_3d.zip, mobile-opt)
// Todas orientadas hacia +Z (objetivo +Z, ocular -Z) con base en y = 0.
// ============================================================================

export const OPTIC_CATALOG = [
  { id: 'exps3',   name: 'EXPS3 Holo',     short: 'EXPS3',   mag: '1x',       lengthM: 0.096, centerY: 0.042, adsFov: null, useOverlay: false, reticleColor: '#ff2a2a', scopeTint: 'clear',     compact: false },
  { id: 'compm4',  name: 'CompM4s Dot',    short: 'COMPM4',  mag: '1x',       lengthM: 0.120, centerY: 0.042, adsFov: null, useOverlay: false, reticleColor: '#ff2222', scopeTint: 'clear',     compact: false },
  { id: 'acog',    name: 'ACOG 4x32',      short: 'ACOG 4x', mag: '4x',       lengthM: 0.147, centerY: 0.042, adsFov: 36,   useOverlay: true,  reticleColor: '#ff3b30', scopeTint: 'clear',     compact: false },
  { id: 'lpvo',    name: 'LPVO 1-8x24',    short: 'LPVO',    mag: '1-8x',     lengthM: 0.236, centerY: 0.042, adsFov: 30,   useOverlay: true,  reticleColor: '#ff2a2a', scopeTint: 'clear',     compact: false },
  { id: 'atacr',   name: 'ATACR 5-25x56',  short: 'ATACR',   mag: '5-25x',    lengthM: 0.300, centerY: 0.046, adsFov: 22,   useOverlay: true,  reticleColor: '#ff3030', scopeTint: 'sniper',    compact: false },
  { id: 'rmr',     name: 'Reflex RMR',     short: 'RMR',     mag: '1x',       lengthM: 0.045, centerY: 0.022, adsFov: null, useOverlay: false, reticleColor: '#ff2424', scopeTint: 'clear',     compact: true  },
  { id: 'combo3x', name: 'Combo 3x FTS',   short: 'COMBO 3x',mag: '1x/3x',    lengthM: 0.185, centerY: 0.038, adsFov: 44,   useOverlay: true,  reticleColor: '#ff2a2a', scopeTint: 'clear',     compact: false },
  { id: 'thermal', name: 'Térmica IR-640', short: 'IR-640',  mag: '2.5-20x',  lengthM: 0.205, centerY: 0.044, adsFov: 28,   useOverlay: true,  reticleColor: '#00f0ff', scopeTint: 'thermal',   compact: false },
  { id: 'nvg',     name: 'NVG AN/PVS-30',  short: 'NVG',     mag: '1-4x NVG', lengthM: 0.195, centerY: 0.044, adsFov: 34,   useOverlay: true,  reticleColor: '#44ff66', scopeTint: 'nvg',       compact: false },
  { id: 'xm157',   name: 'XM157 Balística',short: 'XM157',   mag: '1-8x LRF', lengthM: 0.225, centerY: 0.044, adsFov: 30,   useOverlay: true,  reticleColor: '#ff5522', scopeTint: 'ballistic', compact: false }
];

export const WEAPON_DEFAULT_OPTICS = [
  'exps3',   // 0: VX-47
  'compm4',  // 1: M8-Breacher
  'rmr',     // 2: K9-Pulse
  'atacr',   // 3: SR-90
  'combo3x', // 4: M249-Valkyrie
  'lpvo',    // 5: MK14-EBR
  'exps3',   // 6: VKR-Vector
  'rmr',     // 7: G18-Tactical
  'acog'     // 8: SCAR-H
];

export function getOpticMeta(opticId) {
  return OPTIC_CATALOG.find((o) => o.id === opticId) || OPTIC_CATALOG[0];
}

// Reticle drawing (faithful ports of drawReticle from miras_tacticas_3d.zip)
export function drawOpticReticle(opticId, ctx, w, h, opts = {}) {
  const meta = getOpticMeta(opticId);
  const col = opts.color || meta.reticleColor || '#ff2a2a';
  const b = Math.max(0.15, Math.min(1.5, opts.brightness !== undefined ? opts.brightness : 1.0));
  const cx = w * 0.5;
  const cy = h * 0.5;
  const s = Math.min(w, h) / 512;
  const unit = Math.min(w, h) * 0.5;

  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = col;
  ctx.fillStyle = col;
  ctx.shadowColor = col;
  ctx.shadowBlur = Math.max(2, 10 * s * b);
  ctx.globalAlpha = Math.min(1, 0.94 * b);

  if (opticId === 'exps3') {
    // 68 MOA segmented ring + 4 ticks + 1 MOA dot
    const r = 108 * s;
    ctx.lineWidth = Math.max(2, 5.5 * s);
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = Math.max(2, 6 * s);
    [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5].forEach((a) => {
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r - 12 * s), cy + Math.sin(a) * (r - 12 * s));
      ctx.lineTo(cx + Math.cos(a) * (r + 18 * s), cy + Math.sin(a) * (r + 18 * s));
      ctx.stroke();
    });
    ctx.beginPath(); ctx.arc(cx, cy, Math.max(2.5, 6.5 * s), 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff5ee';
    ctx.beginPath(); ctx.arc(cx, cy, Math.max(1.2, 2.8 * s), 0, Math.PI * 2); ctx.fill();
  } else if (opticId === 'compm4') {
    // Crisp 2 MOA Red Dot with faint outer halo
    ctx.globalAlpha = 0.28 * b;
    ctx.beginPath(); ctx.arc(cx, cy, Math.max(6, 20 * s), 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = Math.min(1, 0.98 * b);
    ctx.beginPath(); ctx.arc(cx, cy, Math.max(3, 10 * s), 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff2ee';
    ctx.beginPath(); ctx.arc(cx, cy, Math.max(1.4, 4.2 * s), 0, Math.PI * 2); ctx.fill();
  } else if (opticId === 'acog') {
    // Chevron + BDC 5.56 stadia
    const chW = 28 * s, chH = 34 * s;
    ctx.lineWidth = Math.max(2, 4.2 * s);
    ctx.beginPath();
    ctx.moveTo(cx - chW, cy + chH);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + chW, cy + chH);
    ctx.stroke();
    ctx.lineWidth = Math.max(1.2, 2.6 * s);
    ctx.beginPath();
    ctx.moveTo(cx, cy + 28 * s); ctx.lineTo(cx, cy + 210 * s);
    ctx.moveTo(cx - 210 * s, cy + 56 * s); ctx.lineTo(cx - 32 * s, cy + 56 * s);
    ctx.moveTo(cx + 32 * s, cy + 56 * s); ctx.lineTo(cx + 210 * s, cy + 56 * s);
    ctx.stroke();
    const drops = [[72, 20, '4'], [108, 16, '5'], [146, 14, '6'], [186, 12, '8']];
    ctx.font = `bold ${Math.max(9, Math.round(16 * s))}px monospace`;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    for (const [dy, hw, lbl] of drops) {
      ctx.beginPath();
      ctx.moveTo(cx - hw * s, cy + dy * s);
      ctx.lineTo(cx + hw * s, cy + dy * s);
      ctx.stroke();
      ctx.fillText(lbl, cx + (hw + 8) * s, cy + dy * s);
    }
    ctx.fillStyle = '#fff5ea';
    ctx.beginPath(); ctx.arc(cx, cy + 2 * s, Math.max(1.5, 3 * s), 0, Math.PI * 2); ctx.fill();
  } else if (opticId === 'lpvo') {
    // Horseshoe BDC FFP
    const hsR = unit * 0.145;
    const hsGap = Math.PI * 0.24;
    ctx.lineWidth = Math.max(2, unit * 0.015);
    ctx.beginPath(); ctx.arc(cx, cy, hsR, Math.PI * 0.5 + hsGap, Math.PI * 2.5 - hsGap); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, Math.max(2, unit * 0.018), 0, Math.PI * 2); ctx.fill();
    [-1, 1].forEach((dir) => {
      ctx.lineWidth = Math.max(1.2, unit * 0.008);
      ctx.beginPath(); ctx.moveTo(cx + dir * (hsR + unit * 0.03), cy); ctx.lineTo(cx + dir * unit * 0.54, cy); ctx.stroke();
      ctx.lineWidth = Math.max(2.5, unit * 0.02);
      ctx.beginPath(); ctx.moveTo(cx + dir * unit * 0.54, cy); ctx.lineTo(cx + dir * unit * 0.84, cy); ctx.stroke();
    });
    ctx.lineWidth = Math.max(1.2, unit * 0.008);
    ctx.beginPath(); ctx.moveTo(cx, cy - hsR - unit * 0.03); ctx.lineTo(cx, cy - unit * 0.34); ctx.stroke();
    ctx.lineWidth = Math.max(2.5, unit * 0.018);
    ctx.beginPath(); ctx.moveTo(cx, cy - unit * 0.54); ctx.lineTo(cx, cy - unit * 0.78); ctx.stroke();
    const bdcDrops = [[0.22, 0.048, '3'], [0.30, 0.072, '4'], [0.39, 0.098, '5'], [0.49, 0.128, '6'], [0.60, 0.158, '7'], [0.72, 0.188, '8']];
    ctx.lineWidth = Math.max(1, unit * 0.0075);
    ctx.beginPath(); ctx.moveTo(cx, cy + hsR * 0.68); ctx.lineTo(cx, cy + unit * 0.78); ctx.stroke();
    ctx.font = `600 ${Math.max(9, Math.round(unit * 0.055))}px monospace`;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    for (const [y, hw, label] of bdcDrops) {
      const dy = cy + unit * y, hww = unit * hw;
      ctx.beginPath(); ctx.moveTo(cx - hww, dy); ctx.lineTo(cx + hww, dy); ctx.stroke();
      ctx.fillText(label, cx + hww + unit * 0.02, dy);
    }
  } else if (opticId === 'atacr') {
    // MIL-XT Christmas Tree FFP
    const u = w / 26;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.lineWidth = Math.max(1.1, w * 0.0028);
    ctx.beginPath();
    ctx.moveTo(-11.5 * u, 0); ctx.lineTo(-0.35 * u, 0);
    ctx.moveTo(0.35 * u, 0); ctx.lineTo(11.5 * u, 0);
    ctx.moveTo(0, -0.35 * u); ctx.lineTo(0, -4.5 * u);
    ctx.moveTo(0, 0.35 * u); ctx.lineTo(0, 10.8 * u);
    ctx.stroke();
    ctx.lineWidth = Math.max(2.6, w * 0.0062);
    ctx.beginPath();
    ctx.moveTo(-12.6 * u, 0); ctx.lineTo(-10.4 * u, 0);
    ctx.moveTo(10.4 * u, 0); ctx.lineTo(12.6 * u, 0);
    ctx.moveTo(0, 10.6 * u); ctx.lineTo(0, 12.6 * u);
    ctx.stroke();
    ctx.font = `bold ${Math.max(8, Math.round(u * 0.62))}px monospace`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    for (let i = -10; i <= 10; i++) {
      if (i === 0) continue;
      const tickH = i % 2 === 0 ? u * 0.42 : u * 0.28;
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(i * u, -tickH * 0.5); ctx.lineTo(i * u, tickH * 0.5); ctx.stroke();
      if (i % 2 === 0 && w >= 200) ctx.fillText(String(Math.abs(i)), i * u, -tickH * 0.65);
    }
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    for (let row = 1; row <= 10; row++) {
      const y = row * u;
      const maxCols = Math.min(6, Math.floor(row * 0.65 + 1.0));
      ctx.globalAlpha = row % 2 === 0 ? 0.65 : 0.36;
      ctx.lineWidth = row % 2 === 0 ? 1.1 : 0.75;
      ctx.beginPath(); ctx.moveTo(-maxCols * u, y); ctx.lineTo(maxCols * u, y); ctx.stroke();
      for (let col = -maxCols; col <= maxCols; col++) {
        if (col === 0) continue;
        ctx.beginPath(); ctx.arc(col * u, y, Math.max(0.8, u * 0.08), 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 0.9;
      if (row % 2 === 0 && w >= 200) ctx.fillText(String(row), u * 0.34, y);
    }
    ctx.beginPath(); ctx.arc(0, 0, Math.max(1.8, u * 0.14), 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  } else if (opticId === 'rmr') {
    // Delta triangle + 3.25 MOA dot
    const halfW = 36 * s, topY = cy - 42 * s, botY = cy + 28 * s;
    ctx.lineWidth = Math.max(2, 4.5 * s);
    ctx.beginPath();
    ctx.moveTo(cx, topY);
    ctx.lineTo(cx + halfW, botY);
    ctx.lineTo(cx - halfW, botY);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, Math.max(3, 7.2 * s), 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath(); ctx.arc(cx, cy, Math.max(1.4, 3.0 * s), 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = Math.max(1.5, 2.4 * s);
    ctx.beginPath();
    ctx.moveTo(cx - 86 * s, cy); ctx.lineTo(cx - 60 * s, cy);
    ctx.moveTo(cx + 60 * s, cy); ctx.lineTo(cx + 86 * s, cy);
    ctx.stroke();
  } else if (opticId === 'combo3x') {
    // Segmented CQB ring + 4 cardinal ticks + dual dots
    const ringR = 82 * s;
    ctx.lineWidth = Math.max(2, 4.0 * s);
    const gap = 0.16;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, i * Math.PI * 0.5 + gap, (i + 1) * Math.PI * 0.5 - gap);
      ctx.stroke();
    }
    ctx.lineWidth = Math.max(2, 4.2 * s);
    [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5].forEach((a) => {
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 68 * s, cy + Math.sin(a) * 68 * s);
      ctx.lineTo(cx + Math.cos(a) * 104 * s, cy + Math.sin(a) * 104 * s);
      ctx.stroke();
    });
    ctx.beginPath(); ctx.arc(cx, cy, Math.max(2.4, 5.2 * s), 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx, cy + 28 * s, Math.max(1.8, 3.4 * s), 0, Math.PI * 2); ctx.fill();
  } else if (opticId === 'thermal') {
    // Digital IR cross + center lock box + range stadia
    const outer = 168 * s, inner = 26 * s;
    ctx.lineWidth = Math.max(2, 4.5 * s);
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    const drawCross = () => {
      ctx.beginPath();
      ctx.moveTo(cx - outer, cy); ctx.lineTo(cx - inner, cy);
      ctx.moveTo(cx + inner, cy); ctx.lineTo(cx + outer, cy);
      ctx.moveTo(cx, cy - outer * 0.85); ctx.lineTo(cx, cy - inner);
      ctx.moveTo(cx, cy + inner); ctx.lineTo(cx, cy + outer);
      ctx.stroke();
    };
    drawCross();
    ctx.lineWidth = Math.max(1.5, 2.2 * s);
    ctx.strokeStyle = col;
    drawCross();
    ctx.lineWidth = Math.max(2.5, 5.0 * s);
    ctx.beginPath();
    ctx.moveTo(cx - outer, cy); ctx.lineTo(cx - 110 * s, cy);
    ctx.moveTo(cx + 110 * s, cy); ctx.lineTo(cx + outer, cy);
    ctx.moveTo(cx, cy + 110 * s); ctx.lineTo(cx, cy + outer);
    ctx.stroke();
    for (let i = 1; i <= 4; i++) {
      const d = (28 + i * 21) * s;
      const tick = (i % 2 === 0 ? 11 : 7) * s;
      ctx.lineWidth = Math.max(1.2, 2.0 * s);
      ctx.beginPath();
      ctx.moveTo(cx - d, cy - tick); ctx.lineTo(cx - d, cy + tick);
      ctx.moveTo(cx + d, cy - tick); ctx.lineTo(cx + d, cy + tick);
      ctx.moveTo(cx - tick * 1.15, cy + d); ctx.lineTo(cx + tick * 1.15, cy + d);
      ctx.stroke();
    }
    const box = 11 * s;
    ctx.strokeRect(cx - box, cy - box, box * 2, box * 2);
    ctx.beginPath(); ctx.arc(cx, cy, Math.max(2, 2.8 * s), 0, Math.PI * 2); ctx.fill();
    if (w >= 200) {
      ctx.font = `bold ${Math.round(16 * s)}px monospace`;
      ctx.textAlign = 'left'; ctx.fillText('IR-640 WH', cx - 150 * s, cy - 134 * s);
      ctx.textAlign = 'right'; ctx.fillText(`${opts.rangeM || '--'}m`, cx + 150 * s, cy - 134 * s);
    }
  } else if (opticId === 'nvg') {
    // Green phosphor ring + Mil-Dot cross + tactical HUD labels
    ctx.lineWidth = Math.max(1.5, 2.4 * s);
    ctx.beginPath(); ctx.arc(cx, cy, 195 * s, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = Math.max(1.2, 2.0 * s);
    ctx.beginPath();
    ctx.moveTo(cx - 172 * s, cy); ctx.lineTo(cx + 172 * s, cy);
    ctx.moveTo(cx, cy - 172 * s); ctx.lineTo(cx, cy + 172 * s);
    ctx.stroke();
    for (let i = 1; i <= 4; i++) {
      const d = i * 32 * s, r = 3.6 * s;
      [[cx - d, cy], [cx + d, cy], [cx, cy - d], [cx, cy + d]].forEach(([px, py]) => {
        ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
      });
    }
    if (w >= 200) {
      ctx.font = `bold ${Math.round(18 * s)}px monospace`;
      ctx.textAlign = 'left'; ctx.fillText('GEN-3 NVG', cx - 150 * s, cy - 132 * s);
      ctx.textAlign = 'right'; ctx.fillText('IR / BAT OK', cx + 150 * s, cy - 132 * s);
    }
  } else if (opticId === 'xm157') {
    // Smart Fire Control HUD: compass + ballistic cross + disturbed reticle + live LRF range
    ctx.lineWidth = Math.max(1.2, 2.0 * s);
    ctx.beginPath(); ctx.moveTo(cx - 110 * s, cy - 148 * s); ctx.lineTo(cx + 110 * s, cy - 148 * s); ctx.stroke();
    for (let i = -3; i <= 3; i++) {
      const x = cx + i * 30 * s;
      ctx.beginPath(); ctx.moveTo(x, cy - 148 * s); ctx.lineTo(x, cy - (i === 0 ? 136 : 141) * s); ctx.stroke();
    }
    ctx.lineWidth = Math.max(1.2, 2.0 * s);
    ctx.beginPath();
    ctx.moveTo(cx - 150 * s, cy); ctx.lineTo(cx - 18 * s, cy);
    ctx.moveTo(cx + 18 * s, cy); ctx.lineTo(cx + 150 * s, cy);
    ctx.moveTo(cx, cy - 115 * s); ctx.lineTo(cx, cy - 18 * s);
    ctx.moveTo(cx, cy + 18 * s); ctx.lineTo(cx, cy + 135 * s);
    ctx.stroke();
    const dropX = cx + 8 * s, dropY = cy + (opts.rangeM ? Math.min(48, opts.rangeM * 0.42) : 22) * s;
    ctx.lineWidth = Math.max(1.6, 2.6 * s);
    ctx.beginPath(); ctx.arc(dropX, dropY, 14 * s, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(dropX, dropY, 3.6 * s, 0, Math.PI * 2); ctx.fill();
    if (w >= 200) {
      const hdg = opts.headingDeg !== undefined ? `${Math.round(opts.headingDeg)}°` : '245°';
      const rng = opts.rangeM !== undefined ? `${Math.round(opts.rangeM)}m` : '--m';
      ctx.font = `bold ${Math.round(16 * s)}px monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(hdg, cx, cy - 158 * s);
      ctx.font = `bold ${Math.round(18 * s)}px monospace`;
      ctx.fillText(`${rng}  /  LRF OK`, cx, cy + 166 * s);
    }
  }
  ctx.restore();
}

const _opticReticleMatCache = new Map();
function _getOpticReticleMat(opticId) {
  if (_opticReticleMatCache.has(opticId)) return _opticReticleMatCache.get(opticId);
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  drawOpticReticle(opticId, c.getContext('2d'), 256, 256, { brightness: 1.25 });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.98,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  _opticReticleMatCache.set(opticId, mat);
  return mat;
}

// Shared optic materials — hollow bores use DoubleSide + openEnded cylinders,
// lens glass uses ultra-clear MeshBasicMaterial so it NEVER turns black under shadows.
let _opticSharedMats = null;
function _getOpticMats() {
  if (_opticSharedMats) return _opticSharedMats;
  _opticSharedMats = {
    body:        new THREE.MeshStandardMaterial({ color: 0x22262c, roughness: 0.44, metalness: 0.70 }),
    bodyTan:     new THREE.MeshStandardMaterial({ color: 0x6e6049, roughness: 0.50, metalness: 0.48 }),
    dark:        new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.56, metalness: 0.52 }),
    rubber:      new THREE.MeshStandardMaterial({ color: 0x1c1e21, roughness: 0.86, metalness: 0.04 }),
    steel:       new THREE.MeshStandardMaterial({ color: 0x666e75, roughness: 0.30, metalness: 0.86 }),
    bodyTube:    new THREE.MeshStandardMaterial({ color: 0x22262c, roughness: 0.44, metalness: 0.70, side: THREE.DoubleSide }),
    bodyTanTube: new THREE.MeshStandardMaterial({ color: 0x6e6049, roughness: 0.50, metalness: 0.48, side: THREE.DoubleSide }),
    darkTube:    new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.56, metalness: 0.52, side: THREE.DoubleSide }),
    rubberTube:  new THREE.MeshStandardMaterial({ color: 0x1c1e21, roughness: 0.86, metalness: 0.04, side: THREE.DoubleSide }),
    fiberRed:    new THREE.MeshBasicMaterial({ color: 0xff3b28 }),
    nvgGlow:     new THREE.MeshBasicMaterial({ color: 0x44ff66 }),
    irGlow:      new THREE.MeshBasicMaterial({ color: 0x00e5ff }),
    lens:        new THREE.MeshBasicMaterial({ color: 0x7fd4ff, transparent: true, opacity: 0.11, depthWrite: false, side: THREE.DoubleSide })
  };
  return _opticSharedMats;
}

// Merge direct opaque meshes inside an optic group by material to cut draw calls (~2-5 per optic)
function _mergeOpticStaticMeshes(group) {
  const buckets = new Map();
  for (let i = 0; i < group.children.length; i++) {
    const ch = group.children[i];
    if (!ch.isMesh || (ch.userData && ch.userData.noBatch)) continue;
    if (!ch.material || ch.material.transparent) continue;
    let list = buckets.get(ch.material);
    if (!list) { list = []; buckets.set(ch.material, list); }
    list.push(ch);
  }
  const m4 = new THREE.Matrix4();
  buckets.forEach((meshes, mat) => {
    if (meshes.length < 2) return;
    const pos = [], nrm = [], uv = [];
    const tmpV = new THREE.Vector3();
    const tmpN = new THREE.Vector3();
    const nMat = new THREE.Matrix3();
    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i];
      m.updateMatrix();
      m4.copy(m.matrix);
      nMat.getNormalMatrix(m4);
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
      const pA = g.getAttribute('position');
      const nA = g.getAttribute('normal');
      const uA = g.getAttribute('uv');
      for (let k = 0; k < pA.count; k++) {
        tmpV.fromBufferAttribute(pA, k).applyMatrix4(m4);
        pos.push(tmpV.x, tmpV.y, tmpV.z);
        if (nA) {
          tmpN.fromBufferAttribute(nA, k).applyMatrix3(nMat).normalize();
          nrm.push(tmpN.x, tmpN.y, tmpN.z);
        } else {
          nrm.push(0, 1, 0);
        }
        uv.push(uA ? uA.getX(k) : 0, uA ? uA.getY(k) : 0);
      }
      if (g !== m.geometry) g.dispose();
      group.remove(m);
      m.geometry.dispose();
    }
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    mg.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    mg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const out = new THREE.Mesh(mg, mat);
    out.frustumCulled = false;
    group.add(out);
  });
}

export function buildTacticalOptic(opticId) {
  const meta = getOpticMeta(opticId);
  const om = _getOpticMats();
  const group = new THREE.Group();
  group.name = 'optic_' + meta.id;

  const box = (w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const ms = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    ms.position.set(x, y, z);
    if (rx || ry || rz) ms.rotation.set(rx, ry, rz);
    group.add(ms);
    return ms;
  };
  const cyl = (rt, rb, h, seg, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const ms = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
    ms.position.set(x, y, z);
    if (rx || ry || rz) ms.rotation.set(rx, ry, rz);
    group.add(ms);
    return ms;
  };
  // Hollow open-ended tube so the optical sightline is 100% transparent end-to-end!
  const cylOpen = (rt, rb, h, seg, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const ms = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg, 1, true), mat);
    ms.position.set(x, y, z);
    if (rx || ry || rz) ms.rotation.set(rx, ry, rz);
    group.add(ms);
    return ms;
  };
  const retPlane = (w, h, y, z) => {
    const ms = new THREE.Mesh(new THREE.PlaneGeometry(w, h), _getOpticReticleMat(meta.id));
    ms.position.set(0, y, z);
    ms.renderOrder = 8;
    ms.userData.noBatch = true;
    group.add(ms);
    return ms;
  };
  const lensDisc = (r, y, z) => {
    const ms = new THREE.Mesh(new THREE.CircleGeometry(r, 14), om.lens);
    ms.position.set(0, y, z);
    ms.renderOrder = 4;
    ms.userData.noBatch = true;
    group.add(ms);
    return ms;
  };

  const cY = meta.centerY;

  if (meta.id === 'exps3') {
    // EOTech EXPS3 Holographic: low CR123A pod (well BELOW window) + wide clear hood
    box(0.036, 0.011, 0.074, om.dark, 0, 0.0055, 0);
    box(0.009, 0.010, 0.024, om.steel, -0.022, 0.006, -0.006); // QD lever
    box(0.046, 0.009, 0.064, om.body, 0, 0.0145, -0.002);
    // Low CR123A battery compartment forward (top at y=0.025, window bottom at y=0.026)
    cyl(0.0080, 0.0080, 0.044, 10, om.body, 0, 0.017, 0.032, 0, 0, Math.PI * 0.5);
    cyl(0.0090, 0.0090, 0.004, 10, om.dark, 0.023, 0.017, 0.032, 0, 0, Math.PI * 0.5);
    // Side walls & top protective hood framing open panoramic window (0.038 x 0.030)
    box(0.0045, 0.034, 0.044, om.body, -0.021, cY - 0.001, -0.006);
    box(0.0045, 0.034, 0.044, om.body,  0.021, cY - 0.001, -0.006);
    box(0.0465, 0.0045, 0.046, om.body, 0, cY + 0.0175, -0.006);
    // Outer protective aluminum shroud
    box(0.0032, 0.038, 0.042, om.dark, -0.025, cY + 0.001, -0.006);
    box(0.0032, 0.038, 0.042, om.dark,  0.025, cY + 0.001, -0.006);
    box(0.0532, 0.0035, 0.042, om.dark, 0, cY + 0.0215, -0.006);
    // Side controls
    box(0.004, 0.008, 0.016, om.rubber, -0.025, 0.015, -0.018);
    // Ultra-clear glass + bright glowing reticle
    const gPane = box(0.037, 0.030, 0.0012, om.lens, 0, cY, 0.000);
    gPane.renderOrder = 4;
    gPane.userData.noBatch = true;
    retPlane(0.030, 0.030, cY, -0.003);
  } else if (meta.id === 'compm4') {
    // Aimpoint CompM4s: 100% HOLLOW open-ended tube so you see straight through!
    box(0.030, 0.010, 0.068, om.dark, 0, 0.005, 0);
    box(0.016, 0.020, 0.014, om.dark, 0, 0.016, -0.018);
    box(0.016, 0.020, 0.014, om.dark, 0, 0.016, 0.018);
    cylOpen(0.020, 0.020, 0.112, 16, om.bodyTube, 0, cY, 0, Math.PI * 0.5);
    cylOpen(0.0225, 0.021, 0.016, 16, om.darkTube, 0, cY, 0.052, Math.PI * 0.5);
    cylOpen(0.022, 0.0205, 0.015, 16, om.darkTube, 0, cY, -0.052, Math.PI * 0.5);
    // Lower side AA battery pod (clear of bore!)
    cyl(0.009, 0.009, 0.068, 10, om.body, 0.020, cY - 0.022, 0.012, Math.PI * 0.5);
    cyl(0.008, 0.008, 0.012, 10, om.dark, 0.025, cY + 0.006, -0.014, 0, 0, Math.PI * 0.5);
    cyl(0.0065, 0.0065, 0.010, 10, om.dark, 0, cY + 0.024, 0.002);
    cyl(0.0065, 0.0065, 0.010, 10, om.dark, -0.024, cY, 0.002, 0, 0, Math.PI * 0.5);
    lensDisc(0.0185, cY, 0.056);
    lensDisc(0.0185, cY, -0.056);
    retPlane(0.028, 0.028, cY, 0.0);
  } else if (meta.id === 'acog') {
    // Trijicon ACOG 4x32 hollow optical tube + fiber optic collector
    box(0.028, 0.012, 0.076, om.dark, 0, 0.006, -0.004);
    box(0.020, 0.016, 0.054, om.body, 0, 0.018, -0.004);
    cylOpen(0.018, 0.017, 0.118, 14, om.bodyTube, 0, cY, -0.002, Math.PI * 0.5);
    cylOpen(0.024, 0.0185, 0.036, 14, om.bodyTube, 0, cY, 0.058, Math.PI * 0.5);
    cylOpen(0.025, 0.025, 0.008, 14, om.darkTube, 0, cY, 0.074, Math.PI * 0.5);
    cylOpen(0.021, 0.019, 0.024, 14, om.rubberTube, 0, cY, -0.068, Math.PI * 0.5);
    box(0.010, 0.006, 0.070, om.dark, 0, cY + 0.021, -0.002);
    cyl(0.0032, 0.0032, 0.066, 8, om.fiberRed, 0, cY + 0.026, -0.002, Math.PI * 0.5);
    cyl(0.007, 0.007, 0.011, 10, om.dark, 0, cY + 0.023, 0.026);
    cyl(0.007, 0.007, 0.011, 10, om.dark, 0.022, cY, 0.026, 0, 0, Math.PI * 0.5);
    lensDisc(0.022, cY, 0.076);
    lensDisc(0.017, cY, -0.078);
    retPlane(0.026, 0.026, cY, -0.01);
  } else if (meta.id === 'lpvo') {
    // Razor HD 1-8x24 LPVO (hollow rings & open-ended tube)
    box(0.032, 0.009, 0.098, om.dark, 0, 0.0045, 0.008);
    box(0.022, 0.020, 0.018, om.bodyTan, 0, 0.017, -0.028);
    box(0.022, 0.020, 0.018, om.bodyTan, 0, 0.017, 0.044);
    cylOpen(0.0185, 0.0185, 0.018, 12, om.darkTube, 0, cY, -0.028, Math.PI * 0.5);
    cylOpen(0.0185, 0.0185, 0.018, 12, om.darkTube, 0, cY, 0.044, Math.PI * 0.5);
    cylOpen(0.016, 0.016, 0.165, 14, om.bodyTanTube, 0, cY, 0.002, Math.PI * 0.5);
    cylOpen(0.0215, 0.0165, 0.024, 14, om.bodyTanTube, 0, cY, -0.088, Math.PI * 0.5);
    cylOpen(0.0225, 0.0225, 0.032, 14, om.darkTube, 0, cY, -0.110, Math.PI * 0.5);
    box(0.005, 0.016, 0.006, om.steel, -0.017, cY + 0.019, -0.072, 0, 0, 0.55);
    cylOpen(0.0165, 0.0225, 0.028, 14, om.bodyTanTube, 0, cY, 0.094, Math.PI * 0.5);
    cylOpen(0.0235, 0.0235, 0.020, 14, om.darkTube, 0, cY, 0.114, Math.PI * 0.5);
    cyl(0.009, 0.009, 0.015, 12, om.dark, 0, cY + 0.021, 0.006);
    cyl(0.009, 0.009, 0.015, 12, om.dark, 0.021, cY, 0.006, 0, 0, Math.PI * 0.5);
    cyl(0.008, 0.008, 0.013, 12, om.dark, -0.020, cY, 0.006, 0, 0, Math.PI * 0.5);
    lensDisc(0.021, cY, 0.123);
    lensDisc(0.020, cY, -0.124);
    retPlane(0.026, 0.026, cY, 0.0);
  } else if (meta.id === 'atacr') {
    // Nightforce ATACR 5-25x56 Long-Range Sniper (hollow bore!)
    box(0.036, 0.010, 0.116, om.dark, 0, 0.005, 0.002);
    box(0.028, 0.020, 0.022, om.body, 0, 0.019, -0.038);
    box(0.028, 0.020, 0.022, om.body, 0, 0.019, 0.042);
    cylOpen(0.0205, 0.0205, 0.022, 12, om.darkTube, 0, cY, -0.038, Math.PI * 0.5);
    cylOpen(0.0205, 0.0205, 0.022, 12, om.darkTube, 0, cY, 0.042, Math.PI * 0.5);
    cylOpen(0.0165, 0.0165, 0.185, 14, om.bodyTube, 0, cY, 0.000, Math.PI * 0.5);
    cylOpen(0.022, 0.0165, 0.028, 14, om.bodyTube, 0, cY, -0.104, Math.PI * 0.5);
    cylOpen(0.023, 0.023, 0.032, 14, om.rubberTube, 0, cY, -0.130, Math.PI * 0.5);
    cylOpen(0.0165, 0.0275, 0.040, 16, om.bodyTube, 0, cY, 0.110, Math.PI * 0.5);
    cylOpen(0.0285, 0.0285, 0.068, 16, om.darkTube, 0, cY, 0.160, Math.PI * 0.5);
    cyl(0.0125, 0.0125, 0.022, 12, om.dark, 0, cY + 0.027, 0.004);
    cyl(0.013, 0.013, 0.004, 12, om.fiberRed, 0, cY + 0.034, 0.004);
    cyl(0.011, 0.011, 0.018, 12, om.dark, 0.024, cY, 0.004, 0, 0, Math.PI * 0.5);
    cyl(0.011, 0.011, 0.018, 12, om.dark, -0.024, cY, 0.004, 0, 0, Math.PI * 0.5);
    lensDisc(0.0265, cY, 0.193);
    lensDisc(0.020, cY, -0.145);
    retPlane(0.030, 0.030, cY, 0.0);
  } else if (meta.id === 'rmr') {
    // Trijicon RMR open micro reflex — taller clear window, thin frame
    box(0.026, 0.0045, 0.044, om.dark, 0, 0.0022, 0);
    box(0.026, 0.0055, 0.038, om.body, 0, 0.0068, -0.001);
    box(0.0030, 0.022, 0.016, om.body, -0.0125, cY - 0.001, 0.006);
    box(0.0030, 0.022, 0.016, om.body,  0.0125, cY - 0.001, 0.006);
    box(0.028,  0.0028, 0.016, om.body, 0, cY + 0.011, 0.006);
    const pane = box(0.022, 0.019, 0.0012, om.lens, 0, cY, 0.008);
    pane.renderOrder = 4;
    pane.userData.noBatch = true;
    retPlane(0.018, 0.018, cY, 0.005);
  } else if (meta.id === 'combo3x') {
    // Hybrid open-frame Holo forward + HOLLOW 3x Magnifier behind (NO solid blocking box!)
    box(0.034, 0.010, 0.056, om.dark, 0, 0.005, 0.054);
    box(0.038, 0.008, 0.046, om.body, 0, 0.014, 0.054);
    // Open frame walls & hood for forward holo window
    box(0.0042, 0.034, 0.042, om.body, -0.019, cY, 0.054);
    box(0.0042, 0.034, 0.042, om.body,  0.019, cY, 0.054);
    box(0.042,  0.0042, 0.044, om.dark, 0, cY + 0.018, 0.054);
    const pane = box(0.033, 0.028, 0.0012, om.lens, 0, cY, 0.058);
    pane.renderOrder = 4;
    pane.userData.noBatch = true;
    retPlane(0.026, 0.026, cY, 0.055);
    // Rear FTS 3x hollow magnifier
    box(0.028, 0.010, 0.048, om.dark, 0, 0.005, -0.042);
    box(0.014, 0.014, 0.016, om.steel, 0.012, 0.015, -0.042);
    cylOpen(0.0195, 0.0195, 0.088, 16, om.rubberTube, 0, cY, -0.042, Math.PI * 0.5);
    cylOpen(0.022,  0.0205, 0.016, 16, om.darkTube,   0, cY, -0.082, Math.PI * 0.5);
    cylOpen(0.021,  0.0195, 0.014, 16, om.darkTube,   0, cY, -0.002, Math.PI * 0.5);
    lensDisc(0.0185, cY, -0.090);
    lensDisc(0.0185, cY, 0.006);
  } else if (meta.id === 'thermal') {
    // IR-Hunter 640 Thermal Scope: HOLLOW 4-wall armored housing (NO solid box blocking sight!)
    box(0.032, 0.012, 0.092, om.dark, 0, 0.006, -0.005);
    box(0.046, 0.007, 0.096, om.body, 0, cY - 0.021, -0.004); // bottom wall
    box(0.046, 0.007, 0.096, om.body, 0, cY + 0.021, -0.004); // top wall
    box(0.007, 0.044, 0.096, om.body, -0.021, cY, -0.004);    // left wall
    box(0.007, 0.044, 0.096, om.body,  0.021, cY, -0.004);    // right wall
    box(0.048, 0.008, 0.072, om.dark, 0, cY + 0.026, -0.008);
    // Side battery pod + cyan IR indicator
    cyl(0.010, 0.010, 0.056, 10, om.dark, 0.030, cY - 0.006, 0.004, Math.PI * 0.5);
    box(0.003, 0.006, 0.016, om.irGlow, -0.0255, cY + 0.010, -0.014);
    cylOpen(0.024, 0.022, 0.068, 14, om.darkTube, 0, cY, 0.072, Math.PI * 0.5);
    cylOpen(0.027, 0.025, 0.012, 14, om.steel,    0, cY, 0.104, Math.PI * 0.5);
    cylOpen(0.021, 0.023, 0.044, 14, om.rubberTube, 0, cY, -0.074, Math.PI * 0.5);
    lensDisc(0.022, cY, 0.110);
    lensDisc(0.019, cY, -0.096);
    retPlane(0.028, 0.028, cY, -0.094);
  } else if (meta.id === 'nvg') {
    // AN/PVS-30 Night Vision Scope (hollow tube!)
    box(0.032, 0.012, 0.092, om.dark, 0, 0.006, 0);
    cylOpen(0.023, 0.023, 0.120, 14, om.bodyTube, 0, cY, 0.004, Math.PI * 0.5);
    cylOpen(0.026, 0.026, 0.012, 14, om.darkTube, 0, cY, -0.028, Math.PI * 0.5);
    cylOpen(0.026, 0.026, 0.012, 14, om.darkTube, 0, cY, 0.034, Math.PI * 0.5);
    cylOpen(0.029, 0.024, 0.048, 14, om.darkTube, 0, cY, 0.082, Math.PI * 0.5);
    cyl(0.009, 0.009, 0.056, 10, om.dark, 0, cY + 0.031, 0.008, Math.PI * 0.5);
    box(0.006, 0.006, 0.004, om.nvgGlow, 0, cY + 0.031, 0.037);
    cylOpen(0.021, 0.023, 0.036, 14, om.rubberTube, 0, cY, -0.072, Math.PI * 0.5);
    lensDisc(0.026, cY, 0.106);
    lensDisc(0.019, cY, -0.090);
    retPlane(0.028, 0.028, cY, -0.088);
  } else if (meta.id === 'xm157') {
    // XM157 Next-Gen Smart Fire Control Optic (hollow tube + top ballistic pod)
    box(0.034, 0.012, 0.118, om.dark, 0, 0.006, 0);
    cylOpen(0.020, 0.020, 0.195, 14, om.bodyTanTube, 0, cY, 0.004, Math.PI * 0.5);
    cylOpen(0.025, 0.021, 0.032, 14, om.darkTube,    0, cY, 0.098, Math.PI * 0.5);
    cylOpen(0.023, 0.021, 0.028, 14, om.rubberTube,  0, cY, -0.092, Math.PI * 0.5);
    box(0.044, 0.024, 0.108, om.bodyTan, 0, cY + 0.028, 0.014);
    box(0.036, 0.016, 0.004, om.dark, 0, cY + 0.028, 0.069);
    cyl(0.006, 0.006, 0.006, 10, om.irGlow, -0.010, cY + 0.028, 0.070, Math.PI * 0.5);
    cyl(0.006, 0.006, 0.006, 10, om.fiberRed, 0.010, cY + 0.028, 0.070, Math.PI * 0.5);
    box(0.008, 0.018, 0.042, om.dark, -0.024, cY + 0.018, -0.012);
    lensDisc(0.022, cY, 0.114);
    lensDisc(0.019, cY, -0.106);
    retPlane(0.028, 0.028, cY, -0.104);
  }

  _mergeOpticStaticMeshes(group);
  return { group, centerY: cY, lengthM: meta.lengthM, meta };
}
