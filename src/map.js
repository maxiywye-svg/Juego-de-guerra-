import * as THREE from 'three';
import { DE_POLVO_MATS, DE_POLVO_CALLOUTS, DE_POLVO_PRIMS } from './de_polvo_data.js';
import { MAPS_PACK_DATA } from './maps_pack_data.js';
import { createWoodCrateModel, createMedkitPickupModel, createAmmoBoxPickupModel } from './props_throwables.js';
import { _raySolidBoxesDist, syncWasmSolidBoxes } from './physics.js';

export const MAP_POOL = [
  'de_polvo', 'de_helado', 'de_fabrica', 'de_templo',
  'de_neblina', 'de_puerto', 'de_oasis', 'de_bunker',
  'de_mercado', 'de_estadio', 'de_volcan'
];
export const MAP_CATALOG = {
  de_polvo:   { id: 'de_polvo',   title: 'Polvo',          shortLabel: 'Polvo',     subtitle: 'Ciudad Desértica Táctica',        theme: 'desert' },
  de_helado:  { id: 'de_helado',  title: 'Estación Polar', shortLabel: 'Polar',     subtitle: 'Estación Polar Ártica',           theme: 'arctic' },
  de_fabrica: { id: 'de_fabrica', title: 'Refinería',      shortLabel: 'Refinería', subtitle: 'Refinería Nocturna y Trenes',     theme: 'dusk' },
  de_templo:  { id: 'de_templo',  title: 'Templo',         shortLabel: 'Templo',    subtitle: 'Ruinas Selváticas Mayas',         theme: 'jungle' },
  de_neblina: { id: 'de_neblina', title: 'Metro',          shortLabel: 'Metro',     subtitle: 'Estación Metro Subterránea',      theme: 'metro' },
  de_puerto:  { id: 'de_puerto',  title: 'Puerto',         shortLabel: 'Puerto',    subtitle: 'Puerto de Contenedores y Muelles',theme: 'noon' },
  de_oasis:   { id: 'de_oasis',   title: 'Oasis',          shortLabel: 'Oasis',     subtitle: 'Ciudadela Oasis del Cañón',       theme: 'desert' },
  de_bunker:  { id: 'de_bunker',  title: 'Búnker',         shortLabel: 'Búnker',    subtitle: 'Silo Nuclear Subterráneo',        theme: 'bunker' },
  de_mercado: { id: 'de_mercado', title: 'Mercado',        shortLabel: 'Mercado',   subtitle: 'Barrio Nocturno de Luces',        theme: 'neon' },
  de_estadio: { id: 'de_estadio', title: 'Estadio',        shortLabel: 'Estadio',   subtitle: 'Arena Estadio Táctico',           theme: 'noon' },
  de_volcan:  { id: 'de_volcan',  title: 'Volcán',         shortLabel: 'Volcán',    subtitle: 'Observatorio Volcánico y Caldera',theme: 'volcano' }
};

let _sharedMatMap = null;

// ============================================================================
// BUILDER MULTI-MAPA (de_polvo, de_helado, de_fabrica, de_templo)
// Merge por material + cache de texturas compartidas + dispose() GPU seguro
// ============================================================================
export function createMilitaryMap(scene, world, renderer, physMat, touchFlag, mapId = 'de_polvo') {
  const safeId = MAP_POOL.includes(mapId) ? mapId : 'de_polvo';
  const packData = safeId === 'de_polvo' ? null : MAPS_PACK_DATA[safeId];
  const mapMeta = MAP_CATALOG[safeId];
  const mapGroup = new THREE.Group();
  mapGroup.name = safeId;
  scene.add(mapGroup);

  const wallMeshes = [];
  const mergedGeos = [];
  const solidBoxes = [];
  const walkableFloors = [];
  const ramps = [];
  const radarPrims = [];
  const pickups = [];
  const dynamicProps = [];

  // 1. Texturas procedurales 256px compartidas (alto detalle desertico, bajo costo GPU)
  function _hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function _clampByte(v) { return v < 0 ? 0 : (v > 255 ? 255 : (v | 0)); }
  function _shadeHex(rgb, delta) {
    return `rgb(${_clampByte(rgb[0] + delta)},${_clampByte(rgb[1] + delta)},${_clampByte(rgb[2] + delta)})`;
  }

  function makeProceduralTexture(type, baseHex, accentHex) {
    const S = 256;
    const c = document.createElement('canvas');
    c.width = S;
    c.height = S;
    const ctx = c.getContext('2d');
    const bRgb = _hexToRgb(baseHex);
    const aRgb = _hexToRgb(accentHex);

    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, S, S);

    // Seeded pseudo-random for deterministic crisp art
    let seed = (bRgb[0] * 73 + bRgb[1] * 199 + bRgb[2] * 31 + type.length * 131) | 0;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) | 0;
      return ((seed >>> 0) % 10000) / 10000;
    };

    if (type === 'blocks') {
      const rowH = 64, colW = 128;
      for (let y = 0; y < S; y += rowH) {
        const off = ((y / rowH) % 2) * 64;
        for (let x = -64; x < S + 64; x += colW) {
          const d = Math.round((rnd() - 0.5) * 20);
          ctx.fillStyle = _shadeHex(bRgb, d);
          ctx.fillRect(x + off, y, colW, rowH);
          // Subtle sunlit top bevel highlight & lower shadow
          ctx.fillStyle = 'rgba(255,248,225,0.12)';
          ctx.fillRect(x + off + 2, y + 2, colW - 4, 6);
          ctx.fillStyle = 'rgba(30,20,10,0.10)';
          ctx.fillRect(x + off + 2, y + rowH - 6, colW - 4, 4);
        }
      }
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 4;
      for (let y = 0; y < S; y += rowH) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(S, y); ctx.stroke();
        const off = ((y / rowH) % 2) * 64;
        for (let x = off; x < S; x += colW) {
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + rowH); ctx.stroke();
        }
      }
      // Faint bottom mortar shadow
      ctx.fillStyle = 'rgba(25,16,8,0.12)';
      for (let y = 0; y < S; y += rowH) ctx.fillRect(0, y + 2, S, 3);
    } else if (type === 'brick') {
      const rowH = 32, colW = 64;
      for (let y = 0; y < S; y += rowH) {
        const off = ((y / rowH) % 2) * 32;
        for (let x = -32; x < S + 32; x += colW) {
          const d = Math.round((rnd() - 0.5) * 28);
          ctx.fillStyle = _shadeHex(bRgb, d);
          ctx.fillRect(x + off + 2, y + 2, colW - 4, rowH - 4);
          ctx.fillStyle = 'rgba(255,235,210,0.10)';
          ctx.fillRect(x + off + 3, y + 3, colW - 6, 4);
        }
      }
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 3;
      for (let y = 0; y < S; y += rowH) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(S, y); ctx.stroke();
        const off = ((y / rowH) % 2) * 32;
        for (let x = off; x < S; x += colW) {
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + rowH); ctx.stroke();
        }
      }
    } else if (type === 'plaster') {
      // Soft stucco patches
      for (let i = 0; i < 42; i++) {
        const px = rnd() * S, py = rnd() * S;
        const rad = 18 + rnd() * 42;
        const g = ctx.createRadialGradient(px, py, 2, px, py, rad);
        const col = i % 2 === 0 ? 'rgba(255,248,232,0.09)' : 'rgba(110,82,48,0.08)';
        g.addColorStop(0, col);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
      }
      // Subtle lower weathering gradient
      const grad = ctx.createLinearGradient(0, S * 0.55, 0, S);
      grad.addColorStop(0, 'rgba(70,50,30,0)');
      grad.addColorStop(1, 'rgba(70,50,30,0.16)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, S, S);
      // Hairline stucco cracks
      ctx.strokeStyle = _shadeHex(aRgb, -24);
      ctx.globalAlpha = 0.25;
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 4; i++) {
        let cx = rnd() * S, cy = rnd() * S;
        ctx.beginPath(); ctx.moveTo(cx, cy);
        for (let s = 0; s < 5; s++) {
          cx += (rnd() - 0.5) * 28; cy += 10 + rnd() * 18;
          ctx.lineTo(cx, cy);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else if (type === 'sand') {
      // Wind-rippled desert sand waves
      for (let y = 0; y < S; y += 16) {
        ctx.fillStyle = 'rgba(255,244,210,0.10)';
        ctx.beginPath();
        ctx.moveTo(0, y);
        for (let x = 0; x <= S; x += 32) {
          ctx.lineTo(x, y + Math.sin(x * 0.049 + y * 0.12) * 4);
        }
        ctx.lineTo(S, y + 6); ctx.lineTo(0, y + 6); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(105,78,42,0.09)';
        ctx.fillRect(0, y + 8, S, 3);
      }
      // Subtle pebble speckles
      for (let i = 0; i < 900; i++) {
        const x = rnd() * S, y = rnd() * S;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(85,60,30,0.14)' : 'rgba(255,246,216,0.13)';
        ctx.fillRect(x, y, i % 5 === 0 ? 3 : 2, 2);
      }
    } else if (type === 'asphalt') {
      for (let i = 0; i < 1800; i++) {
        const x = rnd() * S, y = rnd() * S;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.14)';
        ctx.fillRect(x, y, 2, 2);
      }
      // Subtle dusty tire wear tracks
      ctx.fillStyle = 'rgba(176,148,104,0.08)';
      ctx.fillRect(0, 48, S, 34);
      ctx.fillRect(0, 174, S, 34);
    } else if (type === 'wood') {
      for (let y = 0; y < S; y += 3) {
        const d = Math.round((rnd() - 0.5) * 18);
        ctx.fillStyle = _shadeHex(bRgb, d);
        ctx.fillRect(0, y, S, 3);
      }
      ctx.strokeStyle = accentHex;
      ctx.globalAlpha = 0.25;
      ctx.lineWidth = 2;
      for (let y = 32; y < S; y += 64) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(S, y); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else if (type === 'metal') {
      const g = ctx.createLinearGradient(0, 0, S, S);
      g.addColorStop(0, _shadeHex(bRgb, 16));
      g.addColorStop(0.5, baseHex);
      g.addColorStop(1, _shadeHex(bRgb, -18));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      for (let y = 0; y < S; y += 6) ctx.fillRect(0, y, S, 2);
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 3;
      ctx.strokeRect(4, 4, S - 8, S - 8);
      // Rivets
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      for (const rx of [16, S - 16]) {
        for (const ry of [16, 85, 170, S - 16]) {
          ctx.beginPath(); ctx.arc(rx, ry, 4, 0, Math.PI * 2); ctx.fill();
        }
      }
    } else if (type === 'crate') {
      // Horizontal wood planks
      for (let y = 0; y < S; y += 32) {
        ctx.fillStyle = _shadeHex(bRgb, Math.round((rnd() - 0.5) * 18));
        ctx.fillRect(0, y, S, 32);
        ctx.fillStyle = 'rgba(0,0,0,0.16)';
        ctx.fillRect(0, y, S, 2);
      }
      // Subtle military stencil band
      ctx.fillStyle = 'rgba(25,18,10,0.18)';
      ctx.fillRect(36, 110, 184, 34);
      ctx.fillStyle = 'rgba(240,215,160,0.42)';
      ctx.font = 'bold 20px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('VF · POLVO', 128, 128);
      // Heavy frame & X-bracing
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 22;
      ctx.strokeRect(11, 11, S - 22, S - 22);
      ctx.lineWidth = 14;
      ctx.beginPath(); ctx.moveTo(16, 16); ctx.lineTo(S - 16, S - 16); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(S - 16, 16); ctx.lineTo(16, S - 16); ctx.stroke();
      // Corner steel brackets + bolts
      ctx.fillStyle = '#383834';
      for (const cx of [0, S - 26]) {
        for (const cy of [0, S - 26]) {
          ctx.fillRect(cx, cy, 26, 26);
          ctx.fillStyle = '#8b8a82';
          ctx.fillRect(cx + 10, cy + 10, 6, 6);
          ctx.fillStyle = '#383834';
        }
      }
    } else if (type === 'door') {
      for (let x = 0; x < S; x += 64) {
        ctx.fillStyle = _shadeHex(bRgb, Math.round((rnd() - 0.5) * 14));
        ctx.fillRect(x, 0, 64, S);
        ctx.strokeStyle = accentHex;
        ctx.lineWidth = 6;
        ctx.strokeRect(x + 6, 8, 52, S - 16);
        ctx.strokeStyle = 'rgba(255,220,175,0.12)';
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 12, 14, 40, S - 28);
      }
      // Heavy dark iron straps + bolts
      ctx.fillStyle = '#2d2926';
      ctx.fillRect(0, 56, S, 18);
      ctx.fillRect(0, 182, S, 18);
      ctx.fillStyle = '#6f6a64';
      for (let x = 16; x < S; x += 32) {
        ctx.fillRect(x, 62, 6, 6);
        ctx.fillRect(x, 188, 6, 6);
      }
    } else if (type === 'awning') {
      for (let x = 0; x < S; x += 64) {
        ctx.fillStyle = accentHex;
        ctx.fillRect(x, 0, 32, S);
        ctx.fillStyle = 'rgba(0,0,0,0.08)';
        ctx.fillRect(x + 31, 0, 2, S);
      }
      // Woven canvas lines
      ctx.fillStyle = 'rgba(0,0,0,0.05)';
      for (let y = 0; y < S; y += 8) ctx.fillRect(0, y, S, 2);
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(0, S - 10, S, 10);
    } else if (type === 'rug') {
      // Ornate desert bazaar woven tapestry
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, S, S);
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 18;
      ctx.strokeRect(9, 9, S - 18, S - 18);
      ctx.strokeStyle = '#efe2c2';
      ctx.lineWidth = 6;
      ctx.strokeRect(24, 24, S - 48, S - 48);
      // Geometric center diamond medallions
      ctx.fillStyle = '#244659';
      ctx.beginPath(); ctx.moveTo(128, 46); ctx.lineTo(208, 128); ctx.lineTo(128, 210); ctx.lineTo(48, 128); ctx.closePath(); ctx.fill();
      ctx.fillStyle = accentHex;
      ctx.beginPath(); ctx.moveTo(128, 72); ctx.lineTo(182, 128); ctx.lineTo(128, 184); ctx.lineTo(74, 128); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#efe2c2';
      ctx.beginPath(); ctx.moveTo(128, 102); ctx.lineTo(154, 128); ctx.lineTo(128, 154); ctx.lineTo(102, 128); ctx.closePath(); ctx.fill();
      // Woven horizontal striations
      ctx.fillStyle = 'rgba(0,0,0,0.07)';
      for (let y = 0; y < S; y += 6) ctx.fillRect(0, y, S, 2);
    } else if (type === 'foliage') {
      // Palm frond ribbing
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, S, S);
      for (let y = 0; y < S; y += 16) {
        ctx.fillStyle = accentHex;
        ctx.fillRect(0, y, S, 6);
        ctx.fillStyle = 'rgba(185,225,115,0.16)';
        ctx.fillRect(0, y + 6, S, 4);
      }
      ctx.fillStyle = accentHex;
      ctx.fillRect(122, 0, 12, S);
    } else if (type === 'site_a' || type === 'site_b') {
      // High-contrast tactical bombsite floor stencil
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 18;
      ctx.strokeRect(14, 14, S - 28, S - 28);
      // Hazard inner dashed corners
      ctx.strokeStyle = 'rgba(255,244,218,0.6)';
      ctx.lineWidth = 5;
      ctx.strokeRect(30, 30, S - 60, S - 60);
      ctx.fillStyle = '#c42b23';
      ctx.font = 'bold 148px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(type === 'site_a' ? 'A' : 'B', 128, 136);
      // Subtle floor scuffing
      for (let i = 0; i < 420; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(180,150,110,0.16)' : 'rgba(40,30,20,0.08)';
        ctx.fillRect(rnd() * S, rnd() * S, 4, 2);
      }
    } else if (type === 'panel') {
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 6;
      ctx.strokeRect(6, 6, S - 12, S - 12);
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(S * 0.5, 0); ctx.lineTo(S * 0.5, S);
      ctx.moveTo(0, S * 0.5); ctx.lineTo(S, S * 0.5);
      ctx.stroke();
      ctx.fillStyle = accentHex;
      for (const rx of [24, S - 28]) {
        for (const ry of [24, S - 28]) ctx.fillRect(rx, ry, 8, 8);
      }
    } else if (type === 'corrugated') {
      ctx.fillStyle = accentHex;
      for (let x = 0; x < S; x += 20) ctx.fillRect(x, 0, 8, S);
    } else if (type === 'moss_blocks') {
      const rowH = 64, colW = 128;
      for (let y = 0; y < S; y += rowH) {
        const off = ((y / rowH) % 2) * 64;
        for (let x = -64; x < S + 64; x += colW) {
          ctx.fillStyle = _shadeHex(bRgb, Math.round((rnd() - 0.5) * 22));
          ctx.fillRect(x + off, y, colW, rowH);
        }
      }
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 5;
      for (let y = 0; y < S; y += rowH) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(S, y); ctx.stroke();
        const off = ((y / rowH) % 2) * 64;
        for (let x = off; x < S; x += colW) {
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + rowH); ctx.stroke();
        }
      }
      ctx.fillStyle = 'rgba(46, 102, 42, 0.34)';
      for (let i = 0; i < 48; i++) {
        ctx.fillRect(rnd() * (S - 20), rnd() * (S - 12), 18 + rnd() * 14, 10 + rnd() * 8);
      }
    } else if (type === 'sign_a' || type === 'sign_b') {
      ctx.fillStyle = '#e2d9c5';
      ctx.fillRect(0, 0, S, S);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 12;
      ctx.strokeRect(10, 10, S - 20, S - 20);
      ctx.fillStyle = '#dc2626';
      ctx.font = 'bold 90px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(type === 'sign_a' ? 'A >' : '< B', 128, 132);
    } else if (type === 'hazard') {
      ctx.fillStyle = '#eab308';
      ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = '#181b20';
      for (let x = -S; x < S * 2; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + 32, 0);
        ctx.lineTo(x - S + 32, S);
        ctx.lineTo(x - S, S);
        ctx.closePath();
        ctx.fill();
      }
    }

    if (type !== 'site_a' && type !== 'site_b' && type !== 'sign_a' && type !== 'sign_b' && type !== 'hazard' && type !== 'asphalt' && type !== 'sand') {
      for (let i = 0; i < 520; i++) {
        const x = rnd() * S, y = rnd() * S;
        ctx.fillStyle = (i % 2 === 0) ? 'rgba(0,0,0,0.055)' : 'rgba(255,248,228,0.045)';
        ctx.fillRect(x, y, 2, 2);
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = window.__VF_LOW_END__ ? 1 : 2;
    return tex;
  }

  if (!_sharedMatMap) {
    _sharedMatMap = {
      sandstone:      new THREE.MeshLambertMaterial({ map: makeProceduralTexture('blocks',  '#d8be92', '#b09162') }),
      sandstone_dark: new THREE.MeshLambertMaterial({ map: makeProceduralTexture('blocks',  '#a88c63', '#7f6541') }),
      plaster_warm:   new THREE.MeshLambertMaterial({ map: makeProceduralTexture('plaster', '#e2caa3', '#c4aa82') }),
      plaster_cream:  new THREE.MeshLambertMaterial({ map: makeProceduralTexture('plaster', '#ede0c7', '#cfc0a3') }),
      terracotta:     new THREE.MeshLambertMaterial({ map: makeProceduralTexture('brick',   '#b86140', '#874026') }),
      brick_desert:   new THREE.MeshLambertMaterial({ map: makeProceduralTexture('brick',   '#b07a5a', '#85563b') }),
      concrete:       new THREE.MeshLambertMaterial({ map: makeProceduralTexture('blocks',  '#9e9c95', '#787771') }),
      concrete_dark:  new THREE.MeshLambertMaterial({ map: makeProceduralTexture('plaster', '#6d6d69', '#4f4f4c') }),
      asphalt:        new THREE.MeshLambertMaterial({ map: makeProceduralTexture('asphalt', '#47494f', '#32343a') }),
      sand_ground:    new THREE.MeshLambertMaterial({ map: makeProceduralTexture('sand',    '#cfb483', '#b39562') }),
      wood_crate:     new THREE.MeshLambertMaterial({ map: makeProceduralTexture('crate',   '#ab804e', '#6f4c27') }),
      wood_dark:      new THREE.MeshLambertMaterial({ map: makeProceduralTexture('wood',    '#614229', '#412b19') }),
      wood_door:      new THREE.MeshLambertMaterial({ map: makeProceduralTexture('door',    '#7a5230', '#4f321a') }),
      wood_plank:     new THREE.MeshLambertMaterial({ map: makeProceduralTexture('wood',    '#8a613b', '#634325') }),
      metal_dark:     new THREE.MeshLambertMaterial({ map: makeProceduralTexture('metal',   '#393d42', '#23262a') }),
      metal_blue:     new THREE.MeshLambertMaterial({ map: makeProceduralTexture('metal',   '#2f5d8c', '#1d3e5f') }),
      metal_red:      new THREE.MeshLambertMaterial({ map: makeProceduralTexture('metal',   '#b02e29', '#7a1b18') }),
      metal_rust:     new THREE.MeshLambertMaterial({ map: makeProceduralTexture('metal',   '#82462c', '#582c1a') }),
      metal_yellow:   new THREE.MeshLambertMaterial({ map: makeProceduralTexture('panel',   '#e5b824', '#b88d12') }),
      steel_blue:     new THREE.MeshLambertMaterial({ map: makeProceduralTexture('panel',   '#35608f', '#224266') }),
      steel_dark:     new THREE.MeshLambertMaterial({ map: makeProceduralTexture('metal',   '#333a44', '#21262d') }),
      red_brick:      new THREE.MeshLambertMaterial({ map: makeProceduralTexture('brick',   '#944333', '#6b2c20') }),
      corrugated_iron:new THREE.MeshLambertMaterial({ map: makeProceduralTexture('corrugated', '#757d85', '#555c63') }),
      snow:           new THREE.MeshLambertMaterial({ map: makeProceduralTexture('plaster', '#e8f0f8', '#cbd8e6') }),
      ice_glow:       new THREE.MeshLambertMaterial({ color: 0x7ad6f5, transparent: true, opacity: 0.84 }),
      arctic_panel:   new THREE.MeshLambertMaterial({ map: makeProceduralTexture('panel',   '#c8d6e5', '#8b9eb3') }),
      moss_stone:     new THREE.MeshLambertMaterial({ map: makeProceduralTexture('moss_blocks', '#6b7a59', '#49543c') }),
      temple_stone:   new THREE.MeshLambertMaterial({ map: makeProceduralTexture('blocks',  '#9e9178', '#786d57') }),
      temple_dark:    new THREE.MeshLambertMaterial({ map: makeProceduralTexture('blocks',  '#5e574a', '#423d33') }),
      jungle_grass:   new THREE.MeshLambertMaterial({ map: makeProceduralTexture('plaster', '#3b6633', '#274721') }),
      water_turquoise:new THREE.MeshLambertMaterial({ color: 0x24ada8, transparent: true, opacity: 0.80 }),
      foliage_pine:   new THREE.MeshLambertMaterial({ map: makeProceduralTexture('foliage', '#244d3d', '#163328') }),
      fabric_tent:    new THREE.MeshLambertMaterial({ map: makeProceduralTexture('wood',    '#c2b08a', '#9e8d6b') }),
      glass_tint:     new THREE.MeshLambertMaterial({ color: 0x35586b, transparent: true, opacity: 0.72 }),
      fabric_awning:  new THREE.MeshLambertMaterial({ map: makeProceduralTexture('awning',  '#c95338', '#f0e6d2') }),
      rug_desert:     new THREE.MeshLambertMaterial({ map: makeProceduralTexture('rug',     '#9c2e28', '#d4a34a') }),
      trim_gold:      new THREE.MeshLambertMaterial({ map: makeProceduralTexture('metal',   '#c99d4a', '#8f6c2c') }),
      site_a_decal:   new THREE.MeshLambertMaterial({ map: makeProceduralTexture('site_a',  '#ccb58b', '#c42b23') }),
      site_b_decal:   new THREE.MeshLambertMaterial({ map: makeProceduralTexture('site_b',  '#ccb58b', '#c42b23') }),
      sign_a:         new THREE.MeshLambertMaterial({ map: makeProceduralTexture('sign_a',  '#e2d9c5', '#334155') }),
      sign_b:         new THREE.MeshLambertMaterial({ map: makeProceduralTexture('sign_b',  '#e2d9c5', '#334155') }),
      hazard_stripe:  new THREE.MeshLambertMaterial({ map: makeProceduralTexture('hazard',  '#eab308', '#181b20') }),
      emissive_lamp:  new THREE.MeshBasicMaterial({ color: 0xffe4a3 }),
      emissive_warm:  new THREE.MeshBasicMaterial({ color: 0xffd675 }),
      emissive_cyan:  new THREE.MeshBasicMaterial({ color: 0x47ebff }),
      emissive_fire:  new THREE.MeshBasicMaterial({ color: 0xff701f }),
      emissive_magenta: new THREE.MeshBasicMaterial({ color: 0xf472b6 }),
      lava_glow:      new THREE.MeshBasicMaterial({ color: 0xff5a1f }),
      asphalt_dark:   new THREE.MeshLambertMaterial({ map: makeProceduralTexture('asphalt', '#2f3238', '#1e2025') }),
      basalt_rock:    new THREE.MeshLambertMaterial({ map: makeProceduralTexture('blocks',  '#3a3432', '#262120') }),
      cobalt_tile:    new THREE.MeshLambertMaterial({ map: makeProceduralTexture('blocks',  '#2a5f9e', '#1a4270') }),
      concrete_metro: new THREE.MeshLambertMaterial({ map: makeProceduralTexture('panel',   '#7e8691', '#5a626c') }),
      metro_tile:     new THREE.MeshLambertMaterial({ map: makeProceduralTexture('blocks',  '#a7afb8', '#7d8690') }),
      container_blue: new THREE.MeshLambertMaterial({ map: makeProceduralTexture('corrugated', '#2563a8', '#1a4475') }),
      container_green:new THREE.MeshLambertMaterial({ map: makeProceduralTexture('corrugated', '#2d7a4f', '#1d5235') }),
      container_orange:new THREE.MeshLambertMaterial({ map: makeProceduralTexture('corrugated', '#d46b24', '#994916') }),
      container_red:  new THREE.MeshLambertMaterial({ map: makeProceduralTexture('corrugated', '#b3302c', '#7d1e1c') }),
      container_yellow:new THREE.MeshLambertMaterial({ map: makeProceduralTexture('corrugated', '#d4a62a', '#997517') }),
      fabric_blue:    new THREE.MeshLambertMaterial({ map: makeProceduralTexture('wood',    '#3a6ea5', '#284d75') }),
      fabric_red:     new THREE.MeshLambertMaterial({ map: makeProceduralTexture('wood',    '#b8423a', '#822b25') }),
      fabric_sand:    new THREE.MeshLambertMaterial({ map: makeProceduralTexture('wood',    '#d4bf96', '#ab966e') }),
      fabric_yellow:  new THREE.MeshLambertMaterial({ map: makeProceduralTexture('wood',    '#e0b93f', '#a88929') }),
      field_line:     new THREE.MeshLambertMaterial({ color: 0xf1f5f9 }),
      stadium_turf:   new THREE.MeshLambertMaterial({ map: makeProceduralTexture('plaster', '#327a3e', '#245c2d') }),
      helipad_h:      new THREE.MeshLambertMaterial({ map: makeProceduralTexture('hazard',  '#e2e8f0', '#334155') }),
      foliage_palm:   new THREE.MeshLambertMaterial({ map: makeProceduralTexture('foliage', '#3b7534', '#264d21') }),
      wood_palm:      new THREE.MeshLambertMaterial({ map: makeProceduralTexture('wood',    '#7d5d3b', '#573f26') }),
      metal_olive:    new THREE.MeshLambertMaterial({ map: makeProceduralTexture('metal',   '#525c42', '#39402d') }),
      road_line:      new THREE.MeshLambertMaterial({ color: 0xeab308 }),
      sand_desert:    new THREE.MeshLambertMaterial({ map: makeProceduralTexture('sand',    '#d6b884', '#b59660') }),
      sandstone_tile: new THREE.MeshLambertMaterial({ map: makeProceduralTexture('blocks',  '#cfb07e', '#ab8b59') }),
      sandstone_warm: new THREE.MeshLambertMaterial({ map: makeProceduralTexture('blocks',  '#d9b682', '#b08b55') }),
      steel_bright:   new THREE.MeshLambertMaterial({ map: makeProceduralTexture('metal',   '#a8b3bf', '#7c8794') }),
      foliage:        new THREE.MeshLambertMaterial({ map: makeProceduralTexture('foliage', '#4b7c38', '#2d4f20') })
    };
  }
  const matMap = _sharedMatMap;

  function createRampGeo(w, h, d) {
    const hw = w * 0.5, hh = h * 0.5, hd = d * 0.5;
    const verts = new Float32Array([
      -hw, -hh,  hd,   hw, -hh,  hd,   hw,  hh, -hd,
      -hw, -hh,  hd,   hw,  hh, -hd,  -hw,  hh, -hd,
      -hw, -hh, -hd,   hw, -hh, -hd,   hw, -hh,  hd,
      -hw, -hh, -hd,   hw, -hh,  hd,  -hw, -hh,  hd,
      -hw, -hh, -hd,  -hw,  hh, -hd,   hw,  hh, -hd,
      -hw, -hh, -hd,   hw,  hh, -hd,   hw, -hh, -hd,
      -hw, -hh,  hd,  -hw,  hh, -hd,  -hw, -hh, -hd,
       hw, -hh,  hd,   hw, -hh, -hd,   hw,  hh, -hd
    ]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    geo.computeVertexNormals();
    const uvs = new Float32Array((verts.length / 3) * 2);
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    return geo;
  }

  function applyWorldBoxUV(geo, tile = 3.2) {
    const pos = geo.getAttribute('position');
    const norm = geo.getAttribute('normal');
    let uv = geo.getAttribute('uv');
    if (!uv || uv.count !== pos.count) {
      uv = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
      geo.setAttribute('uv', uv);
    }
    const inv = 1 / tile;
    for (let i = 0; i < pos.count; i++) {
      const nx = Math.abs(norm.getX(i));
      const ny = Math.abs(norm.getY(i));
      const nz = Math.abs(norm.getZ(i));
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (ny >= nx && ny >= nz) {
        uv.setXY(i, x * inv, z * inv);
      } else if (nx >= nz) {
        uv.setXY(i, z * inv, y * inv);
      } else {
        uv.setXY(i, x * inv, y * inv);
      }
    }
    uv.needsUpdate = true;
  }

  // Merge buckets: key = `${matName}_${isPerim ? 'p' : 'm'}_${castShadow ? 's' : 'n'}`
  // Using 2 groups (playable hitscan vs perimeter decorative) keeps ~26 draw calls total!
  const buckets = new Map();
  const baseBoxGeo = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  const m4 = new THREE.Matrix4();
  const q4 = new THREE.Quaternion();
  const e4 = new THREE.Euler();
  const vPos = new THREE.Vector3();
  const vScl = new THREE.Vector3();

  function pushGeoToBucket(key, matName, geo, isPlayable, castSh) {
    let b = buckets.get(key);
    if (!b) {
      b = { matName, isPlayable, castSh, pos: [], nrm: [], uv: [] };
      buckets.set(key, b);
    }
    const pA = geo.getAttribute('position');
    const nA = geo.getAttribute('normal');
    const uA = geo.getAttribute('uv');
    for (let i = 0; i < pA.count; i++) {
      b.pos.push(pA.getX(i), pA.getY(i), pA.getZ(i));
      b.nrm.push(nA.getX(i), nA.getY(i), nA.getZ(i));
      b.uv.push(uA ? uA.getX(i) : 0, uA ? uA.getY(i) : 0);
    }
  }

  // Build primitives from active map tuples (de_polvo or MAPS_PACK_DATA)
  const activeMats = packData ? packData.mats : DE_POLVO_MATS;
  const activePrims = packData ? packData.prims : DE_POLVO_PRIMS;
  const activeCallouts = packData ? packData.callouts : DE_POLVO_CALLOUTS;

  for (let i = 0; i < activePrims.length; i++) {
    const t = activePrims[i];
    const typeIdx = t[0], matIdx = t[1];
    const px = t[2], py = t[3], pz = t[4];
    const sx = t[5], sy = t[6], sz = t[7];
    const rx = t[8], ry = t[9], rz = t[10];
    const flags = t[11];

    const isCol = (flags & 1) !== 0;
    const isPerim = (flags & 2) !== 0;
    const isWalk = (flags & 4) !== 0;
    const isRoof = (flags & 8) !== 0;
    const isRadar = (flags & 16) !== 0;
    const isGroundPlane = (flags & 32) !== 0;

    const matName = activeMats[matIdx] || 'concrete';
    const isDecal = (matName === 'site_a_decal' || matName === 'site_b_decal');
    const isSign = (matName === 'sign_a' || matName === 'sign_b');
    const isFullUV = isDecal || isSign || matName === 'rug_desert' || matName === 'wood_crate' || matName === 'hazard_stripe';
    const isLamp = (matName === 'emissive_lamp' || matName === 'emissive_warm' || matName === 'emissive_cyan' || matName === 'emissive_fire' || matName === 'emissive_magenta' || matName === 'lava_glow');
    const isGlass = (matName === 'glass_tint' || matName === 'ice_glow' || matName === 'water_turquoise');
    const castSh = (!isPerim && !isGroundPlane && !isDecal && !isLamp && !isGlass);

    let g = null;
    if (typeIdx === 0) {
      g = baseBoxGeo.clone();
      vScl.set(sx, sy, sz);
    } else if (typeIdx === 1) {
      g = createRampGeo(sx, sy, sz);
      vScl.set(1, 1, 1);
    } else {
      const seg = sx >= 1.2 ? 10 : 8;
      g = new THREE.CylinderGeometry(sx, sy, sz, seg).toNonIndexed();
      vScl.set(1, 1, 1);
    }

    e4.set(rx, ry, rz);
    q4.setFromEuler(e4);
    vPos.set(px, py, pz);
    m4.compose(vPos, q4, vScl);
    g.applyMatrix4(m4);
    g.computeBoundingBox();
    const bb = g.boundingBox;

    if (!isFullUV) {
      const tile = (matName === 'wood_door') ? Math.max(1.2, Math.min(2.6, Math.max(sx, sy, sz))) : 3.2;
      applyWorldBoxUV(g, tile);
    }

    const bucketKey = `${matName}_${isPerim ? 'p' : 'm'}_${castSh ? 's' : 'n'}`;
    pushGeoToBucket(bucketKey, matName, g, !isPerim && !isLamp && !isGlass, castSh);

    // Register radar primitive
    if (isRadar) {
      radarPrims.push({ x: px, z: pz, w: sx, d: sz, h: sy, y: py, m: matName });
    }

    // Exact world-space AABB from transformed geometry (fixes rotated boxes & cylinders)
    const minX = bb.min.x, maxX = bb.max.x;
    const minY = bb.min.y, maxY = bb.max.y;
    const minZ = bb.min.z, maxZ = bb.max.z;
    g.dispose();

    const forceSolidDoorOrGlass = (matName === 'wood_door' || matName === 'glass_tint') && minY < 2.2 && maxY > 0.45 && !isPerim && !isGroundPlane;

    if (typeIdx === 1 && !isPerim) {
      const rampBaseY = py - sy * 0.5;
      ramps.push({
        cx: px, cz: pz, w: sx, h: sy, d: sz,
        ry, baseY: rampBaseY,
        cos: Math.cos(-ry), sin: Math.sin(-ry),
        minX, maxX, minZ, maxZ, maxY
      });
      // Stepped solid slices prevent walking/shooting through the sides or back of ramps/stairs
      const steps = Math.max(4, Math.min(14, Math.ceil(sy / 0.30)));
      const sliceD = sz / steps;
      const absC = Math.abs(Math.cos(ry));
      const absS = Math.abs(Math.sin(ry));
      const hx = (sx * absC + sliceD * absS) * 0.5;
      const hz = (sx * absS + sliceD * absC) * 0.5;
      for (let k = 0; k < steps; k++) {
        const lzCenter = (sz * 0.5) - ((k + 0.5) / steps) * sz;
        const wx = px + lzCenter * Math.sin(ry);
        const wz = pz + lzCenter * Math.cos(ry);
        const sliceTopY = rampBaseY + sy * ((k + 0.85) / steps);
        solidBoxes.push({
          minX: wx - hx, maxX: wx + hx,
          minY: rampBaseY, maxY: sliceTopY,
          minZ: wz - hz, maxZ: wz + hz,
          isRamp: false,
          isRampSlice: true,
          isRoof: false
        });
      }
    } else if (isWalk && !isPerim) {
      walkableFloors.push({ minX, maxX, minZ, maxZ, topY: maxY, botY: minY });
    }

    // Solid colliders (walls, crates, pillars, vehicles, player-height doors/glass; skip ramps & flat ground planes)
    const isRoofCollider = isRoof && sy <= 2.6 && minY >= 3.2;
    if ((isCol || forceSolidDoorOrGlass) && typeIdx !== 1 && !isGroundPlane) {
      solidBoxes.push({
        minX, maxX, minY, maxY, minZ, maxZ,
        isRamp: false,
        isRoof: isRoofCollider
      });
      // Ensure top of every solid non-roof box (stairs, bleachers, platforms, blocks) is walkable
      if (!isWalk && !isPerim && !isRoofCollider && maxY > 0.05 && (maxX - minX) >= 0.35 && (maxZ - minZ) >= 0.35) {
        walkableFloors.push({ minX, maxX, minZ, maxZ, topY: maxY, botY: minY });
      }
    } else if (
      !isCol && !isWalk && !isPerim && !isGroundPlane && typeIdx === 0 &&
      !isDecal && !isSign && !isLamp && !isGlass &&
      matName !== 'foliage' && matName !== 'rug_desert' &&
      sy <= 0.55 && maxY > 0.12 && maxY <= 4.5 &&
      (maxX - minX) >= 0.45 && (maxZ - minZ) >= 0.45
    ) {
      // Low decorative step/seat trims should still be walkable
      walkableFloors.push({ minX, maxX, minZ, maxZ, topY: maxY, botY: minY });
    }
  }
  baseBoxGeo.dispose();

  // Guaranteed sealed playable bounds + base safety floor + 4 tall invisible perimeter walls
  const playMinX = packData ? packData.minX : -62.5;
  const playMaxX = packData ? packData.maxX : 62.5;
  const playMinZ = packData ? packData.minZ : -61.5;
  const playMaxZ = packData ? packData.maxZ : 66.2;
  const playBounds = packData ? packData.bounds : 66.2;

  walkableFloors.push({ minX: playMinX - 2, maxX: playMaxX + 2, minZ: playMinZ - 2, maxZ: playMaxZ + 2, topY: 0, botY: -1 });
  solidBoxes.push(
    { minX: playMinX - 4, maxX: playMinX, minY: -6, maxY: 36, minZ: playMinZ - 4, maxZ: playMaxZ + 4, isRamp: false },
    { minX: playMaxX, maxX: playMaxX + 4, minY: -6, maxY: 36, minZ: playMinZ - 4, maxZ: playMaxZ + 4, isRamp: false },
    { minX: playMinX - 4, maxX: playMaxX + 4, minY: -6, maxY: 36, minZ: playMinZ - 4, maxZ: playMinZ, isRamp: false },
    { minX: playMinX - 4, maxX: playMaxX + 4, minY: -6, maxY: 36, minZ: playMaxZ, maxZ: playMaxZ + 4, isRamp: false }
  );
  syncWasmSolidBoxes(solidBoxes);

  // Create final merged meshes (1 draw call per material bucket!)
  buckets.forEach((b) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.nrm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    geo.computeBoundingSphere();
    mergedGeos.push(geo);
    const mat = matMap[b.matName] || matMap.concrete;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = b.castSh;
    mesh.receiveShadow = !(b.matName.startsWith('emissive_'));
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    mapGroup.add(mesh);
    if (b.isPlayable) wallMeshes.push(mesh);
  });

  // 2. Spatial Hash Grid (8m cells) for ultra-fast collision & elevation lookups
  const CELL = 8;
  const _boxGrid = new Map();
  const _floorGrid = new Map();
  const _rampGrid = new Map();
  const _cellKey = (cx, cz) => ((cx + 64) << 8) | (cz + 64);

  function _insertToGrid(grid, minX, maxX, minZ, maxZ, item) {
    const x0 = Math.floor(minX / CELL), x1 = Math.floor(maxX / CELL);
    const z0 = Math.floor(minZ / CELL), z1 = Math.floor(maxZ / CELL);
    for (let gx = x0; gx <= x1; gx++) {
      for (let gz = z0; gz <= z1; gz++) {
        const k = _cellKey(gx, gz);
        let arr = grid.get(k);
        if (!arr) { arr = []; grid.set(k, arr); }
        arr.push(item);
      }
    }
  }

  for (let i = 0; i < solidBoxes.length; i++) {
    const sb = solidBoxes[i];
    _insertToGrid(_boxGrid, sb.minX, sb.maxX, sb.minZ, sb.maxZ, sb);
  }
  for (let i = 0; i < walkableFloors.length; i++) {
    const wf = walkableFloors[i];
    _insertToGrid(_floorGrid, wf.minX - 0.4, wf.maxX + 0.4, wf.minZ - 0.4, wf.maxZ + 0.4, wf);
  }
  for (let i = 0; i < ramps.length; i++) {
    const rp = ramps[i];
    _insertToGrid(_rampGrid, rp.minX - 0.4, rp.maxX + 0.4, rp.minZ - 0.4, rp.maxZ + 0.4, rp);
  }

  const _seenStamp = new WeakMap();
  let _stampSeq = 1;

  function getNearbySolidBoxes(x, z, pad = 1.6, outArr = []) {
    outArr.length = 0;
    const x0 = Math.floor((x - pad) / CELL), x1 = Math.floor((x + pad) / CELL);
    const z0 = Math.floor((z - pad) / CELL), z1 = Math.floor((z + pad) / CELL);
    const stamp = ++_stampSeq;
    for (let gx = x0; gx <= x1; gx++) {
      for (let gz = z0; gz <= z1; gz++) {
        const arr = _boxGrid.get(_cellKey(gx, gz));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const b = arr[i];
          if (_seenStamp.get(b) === stamp) continue;
          _seenStamp.set(b, stamp);
          outArr.push(b);
        }
      }
    }
    return outArr;
  }

  function getGroundHeight(x, z, curFootY) {
    const hasCur = Number.isFinite(curFootY);
    const maxStepY = hasCur ? curFootY + 0.78 : 999;
    let best = -2.0;

    const k = _cellKey(Math.floor(x / CELL), Math.floor(z / CELL));
    const fArr = _floorGrid.get(k);
    if (fArr) {
      for (let i = 0; i < fArr.length; i++) {
        const f = fArr[i];
        if (x >= f.minX - 0.12 && x <= f.maxX + 0.12 && z >= f.minZ - 0.12 && z <= f.maxZ + 0.12) {
          if (f.topY <= maxStepY && f.topY > best) {
            best = f.topY;
          }
        }
      }
    }

    const rArr = _rampGrid.get(k);
    if (rArr) {
      for (let i = 0; i < rArr.length; i++) {
        const r = rArr[i];
        if (x < r.minX - 0.2 || x > r.maxX + 0.2 || z < r.minZ - 0.2 || z > r.maxZ + 0.2) continue;
        const dx = x - r.cx, dz = z - r.cz;
        const lx = dx * r.cos + dz * r.sin;
        const lz = -dx * r.sin + dz * r.cos;
        if (Math.abs(lx) <= r.w * 0.5 + 0.18 && Math.abs(lz) <= r.d * 0.5 + 0.18) {
          const t = Math.max(0, Math.min(1, 0.5 - lz / r.d));
          const ry = r.baseY + t * r.h;
          if (ry <= maxStepY + 0.25 && ry > best) {
            best = ry;
          }
        }
      }
    }

    return best > -1.9 ? best : 0;
  }

  function getCeilingHeight(x, z, curFootY) {
    let minCeil = 999;
    const k = _cellKey(Math.floor(x / CELL), Math.floor(z / CELL));
    const arr = _boxGrid.get(k);
    if (!arr) return minCeil;
    for (let i = 0; i < arr.length; i++) {
      const b = arr[i];
      if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
      if (b.minY > curFootY + 1.1 && b.minY < minCeil) {
        minCeil = b.minY;
      }
    }
    return minCeil;
  }

  // 3. Pickups tacticos (Botiquin y Caja de Municion V5.0)
  function addPickup(type, x, z, isDyn = false) {
    const gy = getGroundHeight(x, z, 6.0);
    let model;
    if (type === 'medkit' && typeof createMedkitPickupModel === 'function') {
      model = createMedkitPickupModel(0.68);
    } else if (type === 'ammo' && typeof createAmmoBoxPickupModel === 'function') {
      model = createAmmoBoxPickupModel(0.64);
    } else {
      model = new THREE.Mesh(
        new THREE.BoxGeometry(0.6, 0.4, 0.6),
        new THREE.MeshBasicMaterial({ color: type === 'medkit' ? 0x6ee7b7 : 0xf2bc4f })
      );
    }
    const baseY = gy + (type === 'medkit' ? 0.26 : 0.24);
    model.position.set(x, baseY, z);
    mapGroup.add(model);
    const posVec = new THREE.Vector3(x, baseY, z);
    const pk = {
      type,
      mesh: model,
      position: posVec,
      pos: posVec,
      heal: type === 'medkit' ? 40 : 0,
      baseY,
      active: true,
      respawnTimer: 0,
      phase: Math.random() * Math.PI * 2,
      isDynamic: isDyn
    };
    pickups.push(pk);
    return pk;
  }

  if (packData && Array.isArray(packData.pickups)) {
    for (let i = 0; i < packData.pickups.length; i++) {
      const pkDef = packData.pickups[i];
      addPickup(pkDef[0], pkDef[1], pkDef[2]);
    }
  } else {
    addPickup('medkit', -14, -54);
    addPickup('ammo', 8, -52);
    addPickup('medkit', 12, 58);
    addPickup('ammo', -12, 58);
    addPickup('medkit', -6, 2);
    addPickup('ammo', 52, -40);
    addPickup('medkit', -52, -40);
    addPickup('ammo', 46, 18);
    addPickup('medkit', 25.5, -10);
    addPickup('medkit', -47, 12);
  }

  // 4. Dynamic sandbox props (Modo Admin)
  function spawnDynamicCrate(x, y, z, scale = 1.0) {
    if (typeof createWoodCrateModel !== 'function') return null;
    const m = createWoodCrateModel(scale);
    const sz = m.userData.sizeXZ || 1.2 * scale;
    const sy = m.userData.sizeY || 1.2 * scale;
    m.position.set(x, y + sy * 0.5, z);
    mapGroup.add(m);
    const half = sz * 0.5;
    const sb = {
      minX: x - half, maxX: x + half,
      minY: y, maxY: y + sy,
      minZ: z - half, maxZ: z + half,
      isRamp: false
    };
    const wf = { minX: sb.minX, maxX: sb.maxX, minZ: sb.minZ, maxZ: sb.maxZ, topY: y + sy, botY: y };
    solidBoxes.push(sb);
    walkableFloors.push(wf);
    _insertToGrid(_boxGrid, sb.minX, sb.maxX, sb.minZ, sb.maxZ, sb);
    _insertToGrid(_floorGrid, wf.minX, wf.maxX, wf.minZ, wf.maxZ, wf);
    syncWasmSolidBoxes(solidBoxes);
    wallMeshes.push(m);
    const dp = { mesh: m, box: sb, floor: wf, kind: 'crate' };
    dynamicProps.push(dp);
    return dp;
  }

  function spawnDynamicPickup(kind, x, y, z) {
    const pk = addPickup(kind === 'ammo' ? 'ammo' : 'medkit', x, z, true);
    pk.baseY = y + (kind === 'ammo' ? 0.24 : 0.26);
    pk.position.y = pk.baseY;
    pk.mesh.position.y = pk.baseY;
    dynamicProps.push({ kind: 'pickup', pickup: pk, mesh: pk.mesh });
    return pk;
  }

  function _removeFromGrid(grid, item) {
    if (!item) return;
    const x0 = Math.floor(item.minX / CELL), x1 = Math.floor(item.maxX / CELL);
    const z0 = Math.floor(item.minZ / CELL), z1 = Math.floor(item.maxZ / CELL);
    for (let gx = x0; gx <= x1; gx++) {
      for (let gz = z0; gz <= z1; gz++) {
        const arr = grid.get(_cellKey(gx, gz));
        if (!arr) continue;
        const idx = arr.indexOf(item);
        if (idx >= 0) arr.splice(idx, 1);
      }
    }
  }

  function clearDynamicProps() {
    for (let i = dynamicProps.length - 1; i >= 0; i--) {
      const dp = dynamicProps[i];
      if (dp.mesh) mapGroup.remove(dp.mesh);
      if (dp.box) {
        const idx = solidBoxes.indexOf(dp.box);
        if (idx >= 0) solidBoxes.splice(idx, 1);
        _removeFromGrid(_boxGrid, dp.box);
      }
      if (dp.floor) {
        const idx = walkableFloors.indexOf(dp.floor);
        if (idx >= 0) walkableFloors.splice(idx, 1);
        _removeFromGrid(_floorGrid, dp.floor);
      }
      if (dp.kind === 'crate' && dp.mesh) {
        const wi = wallMeshes.indexOf(dp.mesh);
        if (wi >= 0) wallMeshes.splice(wi, 1);
      }
      if (dp.pickup) {
        const pi = pickups.indexOf(dp.pickup);
        if (pi >= 0) pickups.splice(pi, 1);
      }
    }
    dynamicProps.length = 0;
    syncWasmSolidBoxes(solidBoxes);
  }

  // 5. Spawns y Waypoints del mapa activo
  const mkSpawn = (x, z, yaw) => {
    const v = new THREE.Vector3(x, getGroundHeight(x, z, 5.5), z);
    v.yaw = yaw;
    return v;
  };
  const allySpawns = packData
    ? packData.allySpawns.map((s) => mkSpawn(s[0], s[1], s[2]))
    : [
      mkSpawn(-5.5, -57.0, Math.PI),
      mkSpawn(-2.8, -55.5, Math.PI),
      mkSpawn(0.0,  -57.0, Math.PI),
      mkSpawn(2.8,  -55.5, Math.PI),
      mkSpawn(5.5,  -57.0, Math.PI)
    ];
  const enemySpawns = packData
    ? packData.enemySpawns.map((s) => mkSpawn(s[0], s[1], s[2]))
    : [
      mkSpawn(-8.0, 64.2, 0),
      mkSpawn(-4.0, 65.0, 0),
      mkSpawn(0.0,  64.2, 0),
      mkSpawn(4.0,  65.0, 0),
      mkSpawn(8.0,  64.2, 0)
    ];
  const ffaSafeSpawns = packData
    ? packData.ffaSafeSpawns.map((s) => mkSpawn(s[0], s[1], s[2]))
    : [
      mkSpawn(-5.5, -57.0, Math.PI),
      mkSpawn(5.5,  -57.0, Math.PI),
      mkSpawn(-8.0,  64.2, 0),
      mkSpawn(8.0,   64.2, 0),
      mkSpawn(47.0, -43.0, 0),
      mkSpawn(-48.0,-42.0, 0),
      mkSpawn(44.0,  19.0, 0),
      mkSpawn(-47.0, 12.0, 0),
      mkSpawn(22.0, -12.0, Math.PI),
      mkSpawn(0.0,  -10.0, 0)
    ];
  const playerStartSpawn = packData
    ? mkSpawn(packData.playerStartSpawn[0], packData.playerStartSpawn[1], packData.playerStartSpawn[2])
    : mkSpawn(0.0, -56.0, Math.PI);

  const waypoints = packData
    ? packData.navDefs.map((d) => new THREE.Vector3(d[0], getGroundHeight(d[0], d[1], 6.0), d[1]))
    : [
      new THREE.Vector3(0, 0, -56),
      new THREE.Vector3(-14, 0, -52),
      new THREE.Vector3(14, 0, -52),
      new THREE.Vector3(0, 4, 58),
      new THREE.Vector3(-16, 4, 54),
      new THREE.Vector3(24, 4, 52),
      new THREE.Vector3(0, 2, 34),
      new THREE.Vector3(0, 2, 16),
      new THREE.Vector3(0, 1.5, -5),
      new THREE.Vector3(0, 1.0, -21),
      new THREE.Vector3(0, 0, -37),
      new THREE.Vector3(37, 2, 36),
      new THREE.Vector3(37, 1, 19),
      new THREE.Vector3(50, 1.5, 6),
      new THREE.Vector3(50, 3.0, -10),
      new THREE.Vector3(50, 4.0, -28),
      new THREE.Vector3(46, 4, -44),
      new THREE.Vector3(36, 4, -48),
      new THREE.Vector3(56, 4, -54),
      new THREE.Vector3(21, 2.2, 6),
      new THREE.Vector3(22, 4, -12),
      new THREE.Vector3(27, 4, -28),
      new THREE.Vector3(-45, 3, 34),
      new THREE.Vector3(-47, 2, 12),
      new THREE.Vector3(-47, 1.5, -10),
      new THREE.Vector3(-48, 1, -38),
      new THREE.Vector3(-34, 1, -44),
      new THREE.Vector3(-54, 2.6, -58)
    ];

  function pickSpawn(team, mode, avoidList) {
    let pool = ffaSafeSpawns;
    if (mode === 'tdm') {
      pool = (team === 'blue' || team === 'ally') ? allySpawns : enemySpawns;
    }
    let best = pool[Math.floor(Math.random() * pool.length)];
    let bestScore = -1;
    for (let i = 0; i < pool.length; i++) {
      const sp = pool[i];
      let minD = 999;
      if (avoidList && avoidList.length) {
        for (let j = 0; j < avoidList.length; j++) {
          const a = avoidList[j];
          if (!a) continue;
          const d = Math.hypot(sp.x - a.x, sp.z - a.z);
          if (d < minD) minD = d;
        }
      }
      const sc = minD + Math.random() * 4.0;
      if (sc > bestScore) { bestScore = sc; best = sp; }
    }
    return best;
  }

  // Particulas atmosfericas por tema (1 solo draw call)
  const _dustCount = 75;
  const _dustPos = new Float32Array(_dustCount * 3);
  const _dustDrift = new Float32Array(_dustCount);
  for (let i = 0; i < _dustCount; i++) {
    _dustPos[i * 3]     = ((i * 73.1) % 116) - 58;
    _dustPos[i * 3 + 1] = 1.0 + ((i * 19.7) % 9.5);
    _dustPos[i * 3 + 2] = ((i * 53.9) % 118) - 58;
    _dustDrift[i] = 0.35 + (i % 7) * 0.08;
  }
  const _dustGeo = new THREE.BufferGeometry();
  const _dustAttr = new THREE.BufferAttribute(_dustPos, 3);
  _dustGeo.setAttribute('position', _dustAttr);
  const _dustColor = mapMeta.theme === 'arctic' ? 0xf2f8ff
    : (mapMeta.theme === 'dusk' ? 0xffb36b : (mapMeta.theme === 'jungle' ? 0xd9f59d : 0xffe8b8));
  const _dustMat = new THREE.PointsMaterial({
    color: _dustColor,
    size: mapMeta.theme === 'arctic' ? 0.19 : 0.14,
    transparent: true,
    opacity: mapMeta.theme === 'arctic' ? 0.56 : 0.34,
    depthWrite: false
  });
  const _dustPoints = new THREE.Points(_dustGeo, _dustMat);
  _dustPoints.frustumCulled = false;
  mapGroup.add(_dustPoints);

  let _dustLowMode = Boolean(window.__VF_LOW_END__);
  let _dustTick = 0;
  _dustPoints.visible = !_dustLowMode;
  function setLowMode(isLow) {
    _dustLowMode = Boolean(isLow);
    _dustPoints.visible = !_dustLowMode;
  }

  function update(dt, elapsed, player, audio, weapons) {
    if (!_dustLowMode) {
      _dustTick++;
      if ((_dustTick & 1) === 0) {
        const d2 = dt * 2;
        for (let i = 0; i < _dustCount; i++) {
          const ix = i * 3;
          _dustPos[ix] += _dustDrift[i] * d2;
          if (_dustPos[ix] > 58) _dustPos[ix] = -58;
          _dustPos[ix + 1] += Math.sin(elapsed * 0.55 + i) * 0.06 * d2;
        }
        _dustAttr.needsUpdate = true;
      }
    }

    const pPos = (player && player.alive && player.body) ? player.body.position : null;
    for (let i = 0; i < pickups.length; i++) {
      const pk = pickups[i];
      if (!pk.active) {
        pk.respawnTimer -= dt;
        if (pk.respawnTimer <= 0) {
          pk.active = true;
          pk.mesh.visible = true;
        }
        continue;
      }
      pk.mesh.rotation.y += dt * 1.15;
      pk.mesh.position.y = pk.baseY + Math.sin(elapsed * 2.4 + pk.phase) * 0.06;
      if (pk.mesh.userData && typeof pk.mesh.userData.setOpen === 'function') {
        pk.mesh.userData.setOpen(0.18 + Math.sin(elapsed * 2.2 + pk.phase) * 0.14);
      }
      if (pPos) {
        const dx = pPos.x - pk.position.x;
        const dy = pPos.y - pk.position.y;
        const dz = pPos.z - pk.position.z;
        if (dx * dx + dz * dz < 2.56 && Math.abs(dy) < 2.0) {
          let consumed = false;
          if (pk.type === 'medkit' && player.heal && player.heal(pk.heal || 40)) {
            consumed = true;
            if (player.game && player.game.hud && player.game.hud.showToast) {
              player.game.hud.showToast('+40 SALUD', false, 1.4);
            }
          } else if (pk.type === 'ammo') {
            const addedAmmo = (weapons && typeof weapons.addAmmo === 'function') ? weapons.addAmmo(0.5) : 0;
            const needsNades = (typeof player.grenades === 'number' && typeof player.maxGrenades === 'number')
              ? (player.grenades < player.maxGrenades)
              : false;
            if (addedAmmo > 0 || needsNades) {
              if (player.refillGrenades) player.refillGrenades();
              consumed = true;
              if (player.game && player.game.hud && player.game.hud.showToast) {
                player.game.hud.showToast('+MUNICIÓN Y GRANADAS', false, 1.4);
              }
            }
          }
          if (consumed) {
            pk.active = false;
            pk.respawnTimer = 18;
            pk.mesh.visible = false;
            if (audio && audio.playPickup) audio.playPickup(pk.type);
          }
        }
      }
    }
  }

  // 6. Grafo tactico de navegacion (Floyd-Warshall O(1) para el mapa activo)
  const _navDefs = packData ? packData.navDefs : [
    [0, -56, 'CT', 'ct_center'],       // 0
    [-9, -52, 'CT', 'ct_west'],        // 1
    [14, -52, 'CT', 'ct_east'],        // 2
    [-10, -41, 'CT', 'ct_mid_w'],      // 3
    [0, -40, 'CT', 'ct_mid_c'],        // 4
    [24, -48, 'CT', 'ct_a_ramp_bot'],  // 5
    [38, -50, 'A', 'a_ramp_top'],      // 6
    [47, -43, 'A', 'site_a_center'],   // 7
    [59, -30, 'A', 'site_a_east'],     // 8
    [36, -32, 'A', 'site_a_short'],    // 9
    [50, -26, 'A', 'site_a_long'],     // 10
    [50, -10, 'A', 'long_a_mid'],      // 11
    [50, 8, 'A', 'long_a_cross'],      // 12
    [37, 19, 'A', 'long_doors_out'],   // 13
    [37, 35, 'A', 'long_doors_in'],    // 14
    [37, 51, 'A', 't_east_court'],     // 15
    [26, -24, 'A', 'short_a_arch'],    // 16
    [25.5, -10, 'A', 'catwalk_deck'],  // 17
    [21, 6, 'A', 'catwalk_bot'],       // 18
    [12, 9, 'MID', 'top_mid_cat'],     // 19
    [0, -30, 'MID', 'mid_doors_s'],    // 20
    [0, -18, 'MID', 'lower_mid'],      // 21
    [-4, -8, 'MID', 'mid_west'],       // 22
    [0, 14, 'MID', 'top_mid'],         // 23
    [0, 34, 'MID', 'suicide_bot'],     // 24
    [0, 48, 'MID', 'suicide_top'],     // 25
    [24, 56, 'T', 't_east'],           // 26
    [0, 58, 'T', 't_center'],          // 27
    [-24, 56, 'T', 't_west'],          // 28
    [-42, 54, 'T', 't_west_court'],    // 29
    [-45, 34, 'B', 'b_ramp_out'],      // 30
    [-47, 12, 'B', 'b_tun_south'],     // 31
    [-53, 0, 'B', 'b_tun_west'],       // 32
    [-41, 0, 'B', 'b_tun_east'],       // 33
    [-47, -12, 'B', 'b_tun_north'],    // 34
    [-28, -12, 'B', 'lower_b_tun'],    // 35
    [-47, -26, 'B', 'b_tun_exit'],     // 36
    [-47, -38, 'B', 'site_b_center'],  // 37
    [-32, -41, 'B', 'b_doors_in'],     // 38
    [3.8, -8, 'MID', 'mid_east'],      // 39
    [46, -29, 'A', 'site_a_front']     // 40
  ];
  const _navNodes = _navDefs.map((d, id) => ({
    id, x: d[0], y: getGroundHeight(d[0], d[1], 6.0), z: d[1], lane: d[2], zone: d[3], adj: []
  }));
  const _navEdges = packData ? packData.navEdges : [
    [0,1],[0,2],[0,4],[2,5],[3,4],[3,38],[4,20],
    [5,6],[6,7],[7,40],[8,10],[8,11],[40,9],[40,10],[9,16],
    [10,11],[11,12],[12,13],[13,14],[14,15],[15,26],
    [16,17],[17,18],[18,19],[19,23],
    [20,21],[21,22],[21,39],[21,35],[22,23],[39,23],[23,24],[24,25],
    [25,26],[25,27],[26,27],[27,28],[28,29],[29,30],
    [30,31],[31,32],[31,33],[32,34],[33,34],[34,35],[34,36],[36,37],[37,38],
    [10,7]
  ];
  const _nCount = _navNodes.length;
  const _distMat = new Float32Array(_nCount * _nCount);
  const _nextHop = new Int8Array(_nCount * _nCount);
  _distMat.fill(1e6);
  _nextHop.fill(-1);
  for (let i = 0; i < _nCount; i++) {
    _distMat[i * _nCount + i] = 0;
    _nextHop[i * _nCount + i] = i;
  }
  for (let i = 0; i < _navEdges.length; i++) {
    const u = _navEdges[i][0], v = _navEdges[i][1];
    const nu = _navNodes[u], nv = _navNodes[v];
    _navNodes[u].adj.push(v);
    _navNodes[v].adj.push(u);
    const w = Math.hypot(nv.x - nu.x, nv.z - nu.z) + Math.abs(nv.y - nu.y) * 1.4;
    _distMat[u * _nCount + v] = w;
    _distMat[v * _nCount + u] = w;
    _nextHop[u * _nCount + v] = v;
    _nextHop[v * _nCount + u] = u;
  }
  for (let k = 0; k < _nCount; k++) {
    for (let i = 0; i < _nCount; i++) {
      const dik = _distMat[i * _nCount + k];
      if (dik > 9e5) continue;
      for (let j = 0; j < _nCount; j++) {
        const alt = dik + _distMat[k * _nCount + j];
        if (alt < _distMat[i * _nCount + j]) {
          _distMat[i * _nCount + j] = alt;
          _nextHop[i * _nCount + j] = _nextHop[i * _nCount + k];
        }
      }
    }
  }
  const _laneMap = { A: [], B: [], MID: [], CT: [], T: [] };
  for (let i = 0; i < _nCount; i++) {
    const ln = _navNodes[i].lane;
    if (_laneMap[ln]) _laneMap[ln].push(i);
  }
  const navGraph = {
    nodes: _navNodes,
    count: _nCount,
    nearestNode(x, z, curY = 0, preferNode = -1) {
      let bestId = 0, bestScore = Infinity;
      const rayY = curY + 0.95;
      for (let i = 0; i < _nCount; i++) {
        const n = _navNodes[i];
        const dx = n.x - x, dz = n.z - z;
        const d = Math.hypot(dx, dz);
        let sc = d + Math.abs(n.y - curY) * 2.5;
        if (i === preferNode && d < 16) sc -= 1.5;
        if (sc >= bestScore) continue;
        if (d > 0.6) {
          const hitDist = _raySolidBoxesDist(x, rayY, z, dx / d, 0, dz / d, d - 0.35, solidBoxes);
          if (hitDist < d - 0.35) sc += 42.0;
        }
        if (sc < bestScore) { bestScore = sc; bestId = i; }
      }
      return bestId;
    },
    nextNode(fromId, toId) {
      if (fromId < 0 || fromId >= _nCount || toId < 0 || toId >= _nCount) return -1;
      return _nextHop[fromId * _nCount + toId];
    },
    dist(fromId, toId) {
      if (fromId < 0 || fromId >= _nCount || toId < 0 || toId >= _nCount) return 1e6;
      return _distMat[fromId * _nCount + toId];
    },
    getLaneNodes(lane) {
      return _laneMap[lane] || _laneMap.MID;
    }
  };

  function dispose() {
    clearDynamicProps();
    for (let i = 0; i < mergedGeos.length; i++) {
      mergedGeos[i].dispose();
    }
    mergedGeos.length = 0;
    _dustGeo.dispose();
    _dustMat.dispose();
    if (mapGroup.parent) mapGroup.parent.remove(mapGroup);
    wallMeshes.length = 0;
    pickups.length = 0;
  }

  return {
    name: safeId,
    title: mapMeta.title,
    shortLabel: mapMeta.shortLabel,
    subtitle: mapMeta.subtitle,
    theme: mapMeta.theme,
    radarMarkers: packData ? packData.radarMarkers : { A: [46, -46], B: [-48, -46], T: [0, 58], CT: [0, -56] },
    group: mapGroup,
    wallMeshes,
    solidBoxes,
    walkableFloors,
    ramps,
    radarPrims,
    callouts: activeCallouts,
    pickups,
    medkits: pickups.filter((p) => p.type === 'medkit'),
    navGraph,
    bounds: playBounds,
    minX: playMinX,
    maxX: playMaxX,
    minZ: playMinZ,
    maxZ: playMaxZ,
    safeZonesActive: false,
    safeZones: null,
    allySpawns,
    enemySpawns,
    ffaSafeSpawns,
    playerStartSpawn,
    waypoints,
    getNearbySolidBoxes,
    getGroundHeight,
    getCeilingHeight,
    pickSpawn,
    setSafeZonesActive() {},
    isInsideSafeZone() { return false; },
    getBlockedGateBoxes() { return null; },
    spawnDynamicCrate,
    spawnDynamicPickup,
    clearDynamicProps,
    setLowMode,
    dispose,
    update
  };
}
