/* =====================================================================
 * VANGUARD FIELD v2.0 — PlayerController, HUDManager, MatchManager, UI
 * desarrollado por MaxiDev
 * Concatenated inside a single <script type="module">.
 * NO static import/export statements. Zero innerHTML with user strings.
 * ===================================================================== */

export const VF_SETTINGS_KEY = 'vf_settings_v3';
export const VF_TOUCH_LAYOUT_KEY = 'vf_touch_layout_v4';

export const VF_DEFAULT_SETTINGS = Object.freeze({
  graphics: 'medium',
  fov: 75,
  volume: 80,
  sound: true,
  showFps: true,
  invertY: false,
  aimAssist: 'max',
  autoFps: true,
  crosshair: 'tactical',
  sensitivity: 1.0,
  adsFire: false
});

export function vfEl(id) {
  return document.getElementById(id);
}

export function vfClamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function vfFormatTime(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
}

export function vfClearChildren(node) {
  if (!node) return;
  while (node.firstChild) node.removeChild(node.firstChild);
}

export function vfCreateGrenadeSvg(kind, size = 34) {
  const NS = 'http://www.w3.org/2000/svg';
  const mk = (tag, attrs) => {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    return el;
  };
  const svg = mk('svg', {
    width: size,
    height: size,
    viewBox: '0 0 36 36',
    'aria-hidden': 'true'
  });

  if (kind === 'frag_xmas') {
    // 6-branch faceted ice snowflake crystal with festive red core accent
    const arms = mk('g', { stroke: '#e0f2fe', 'stroke-width': 2.2, 'stroke-linecap': 'round', fill: 'none' });
    arms.appendChild(mk('path', { d: 'M18 3V33M5 10.5L31 25.5M31 10.5L5 25.5' }));
    arms.appendChild(mk('path', { d: 'M14 7L18 10L22 7M14 29L18 26L22 29' }));
    arms.appendChild(mk('path', { d: 'M7 16L10.5 14L10 10M29 20L25.5 22L26 26' }));
    arms.appendChild(mk('path', { d: 'M29 16L25.5 14L26 10M7 20L10.5 22L10 26' }));
    svg.appendChild(arms);
    svg.appendChild(mk('polygon', { points: '18,11 24,18 18,25 12,18', fill: '#38bdf8', stroke: '#e0f2fe', 'stroke-width': 1.4 }));
    svg.appendChild(mk('polygon', { points: '18,14.5 21,18 18,21.5 15,18', fill: '#ef4444' }));
    return svg;
  }

  if (kind === 'smoke') {
    // M18 tactical canister + volumetric smoke puffs
    svg.appendChild(mk('rect', { x: 8, y: 15, width: 11, height: 16, rx: 2, fill: '#334e3e', stroke: '#a7f3d0', 'stroke-width': 1.5 }));
    svg.appendChild(mk('rect', { x: 8, y: 18.5, width: 11, height: 4, fill: '#34d399' }));
    svg.appendChild(mk('rect', { x: 10.5, y: 11.5, width: 6, height: 3.5, rx: 1, fill: '#94a3b8' }));
    svg.appendChild(mk('circle', { cx: 21.5, cy: 13.5, r: 4.5, fill: '#d1fae5', opacity: 0.92 }));
    svg.appendChild(mk('circle', { cx: 27, cy: 12, r: 5, fill: '#e2e8f0', opacity: 0.88 }));
    svg.appendChild(mk('circle', { cx: 24.5, cy: 8.5, r: 4, fill: '#f1f5f9', opacity: 0.85 }));
    return svg;
  }

  if (kind === 'molotov') {
    // Glass bottle silhouette + cloth wick + layered flame
    svg.appendChild(mk('path', { d: 'M18 3C21.5 7 23.5 9.5 22 12.5C21 14.3 15 14.3 14 12.5C12.5 9.5 14.8 7 18 3Z', fill: '#ef4444' }));
    svg.appendChild(mk('path', { d: 'M18 6C20 8.5 21 10.2 19.8 12C19 13 17 13 16.2 12C15 10.2 16 8.5 18 6Z', fill: '#fb923c' }));
    svg.appendChild(mk('path', { d: 'M18 8.5C19 9.8 19.3 10.8 18.7 11.8C18.3 12.3 17.7 12.3 17.3 11.8C16.7 10.8 17 9.8 18 8.5Z', fill: '#fde047' }));
    svg.appendChild(mk('rect', { x: 15.5, y: 12.5, width: 5, height: 6, rx: 1, fill: '#e2e8f0' }));
    svg.appendChild(mk('path', { d: 'M15 17.5H21L23.5 21.5V31A2 2 0 0 1 21.5 33H14.5A2 2 0 0 1 12.5 31V21.5Z', fill: '#7c2d12', stroke: '#fdba74', 'stroke-width': 1.5 }));
    svg.appendChild(mk('rect', { x: 13.5, y: 24, width: 9, height: 7.5, rx: 1, fill: '#f59e0b', opacity: 0.9 }));
    svg.appendChild(mk('rect', { x: 13.5, y: 22.5, width: 9, height: 3, rx: 0.6, fill: '#fef3c7', opacity: 0.85 }));
    return svg;
  }

  // Default: M67 Frag grenade vector silhouette
  svg.appendChild(mk('rect', { x: 14.5, y: 7, width: 7, height: 4.5, rx: 1, fill: '#d6cfc2' }));
  svg.appendChild(mk('path', { d: 'M21.5 8.5C25.5 8.5 27.5 11 28 16.5', fill: 'none', stroke: '#d6cfc2', 'stroke-width': 2.2, 'stroke-linecap': 'round' }));
  svg.appendChild(mk('circle', { cx: 10.5, cy: 9.5, r: 3, fill: 'none', stroke: '#f2bc4f', 'stroke-width': 2 }));
  svg.appendChild(mk('ellipse', { cx: 18, cy: 21.5, rx: 8.5, ry: 9.5, fill: '#4e5d38', stroke: '#e5d8b8', 'stroke-width': 1.5 }));
  svg.appendChild(mk('path', { d: 'M10.2 18.5H25.8M10.2 24.5H25.8M18 12.3V30.7', fill: 'none', stroke: '#232a1d', 'stroke-width': 1.4 }));
  svg.appendChild(mk('rect', { x: 12.5, y: 19.3, width: 11, height: 2.2, rx: 1, fill: '#f2bc4f' }));
  return svg;
}

export const VF_ARMORY_KEY = 'vf_armory_v1';

