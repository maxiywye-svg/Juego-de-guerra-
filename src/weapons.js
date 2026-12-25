import * as THREE from 'three';
import { isTouchDevice } from './config.js';
import { NANO_BANANA_TEXTURES, WEAPON_SKINS } from './textures.js';
import { createThrowableModel } from './props_throwables.js';
import { WEAPON_DEFAULT_OPTICS, getOpticMeta, buildTacticalOptic } from './optics.js';
import { loadBlenderWeaponRig } from './weapon_meshes_loader.js';

// ============================================================================
// MODULO 9: ARMAS 3D MILITARES TACTICAS + MANOS ENGUANTADAS + ANIMACIONES
// Sin import/export: se concatena dentro de un unico <script type="module">.
// ============================================================================

export const WEAPON_SPECS = [
  {
    id: 'VX-47',
    shortLabel: 'VX-47',
    label: 'RIFLE',
    stats: { dmg: 62, rof: 72, mob: 76 },
    fireRate: 0.10,
    damage: 26,
    headshotMul: 2.0,
    pellets: 1,
    spread: 0.012,
    adsSpread: 0.0025,
    magSize: 30,
    reserve: 150,
    reloadTime: 1.55,
    adsFov: 52,
    adsSpeed: 18,
    hipPos: [0.22, -0.20, -0.39],
    adsPos: [0.0, -0.140, -0.405],
    kickZ: 0.068,
    kickPitch: 0.062,
    recoilYaw: 0.012,
    stiffness: 185,
    damping: 16,
    auto: true,
    hasScopeOverlay: false,
    shellColor: 0xe8c468,
    shellScale: 1.0,
    smokeCount: 3,
    smokeScale: 1.0,
    fovKick: 1.45,
    camShake: 0.055
  },
  {
    id: 'M8-Breacher',
    shortLabel: 'M8',
    label: 'ESCOPETA',
    stats: { dmg: 92, rof: 28, mob: 70 },
    fireRate: 0.72,
    damage: 16,
    headshotMul: 1.6,
    pellets: 7,
    spread: 0.052,
    adsSpread: 0.032,
    magSize: 8,
    reserve: 40,
    reloadTime: 2.05,
    adsFov: 60,
    adsSpeed: 15,
    hipPos: [0.23, -0.21, -0.40],
    adsPos: [0.0, -0.130, -0.425],
    kickZ: 0.135,
    kickPitch: 0.148,
    recoilYaw: 0.026,
    stiffness: 138,
    damping: 12.5,
    auto: false,
    hasScopeOverlay: false,
    shellColor: 0xd1382c,
    shellScale: 1.35,
    smokeCount: 5,
    smokeScale: 1.45,
    fovKick: 2.9,
    camShake: 0.15
  },
  {
    id: 'K9-Pulse',
    shortLabel: 'K9',
    label: 'SUBFUSIL',
    stats: { dmg: 44, rof: 88, mob: 92 },
    fireRate: 0.068,
    damage: 18,
    headshotMul: 1.85,
    pellets: 1,
    spread: 0.018,
    adsSpread: 0.0055,
    magSize: 38,
    reserve: 190,
    reloadTime: 1.30,
    adsFov: 56,
    adsSpeed: 22,
    hipPos: [0.20, -0.185, -0.34],
    adsPos: [0.0, -0.134, -0.365],
    kickZ: 0.044,
    kickPitch: 0.042,
    recoilYaw: 0.015,
    stiffness: 225,
    damping: 18.5,
    auto: true,
    hasScopeOverlay: false,
    shellColor: 0xe8c468,
    shellScale: 0.85,
    smokeCount: 2,
    smokeScale: 0.72,
    fovKick: 1.15,
    camShake: 0.035
  },
  {
    id: 'SR-90',
    shortLabel: 'SR-90',
    label: 'FRANCOTIR.',
    stats: { dmg: 100, rof: 18, mob: 48 },
    fireRate: 1.15,
    damage: 92,
    headshotMul: 2.15,
    pellets: 1,
    spread: 0.045,
    adsSpread: 0.0005,
    magSize: 5,
    reserve: 25,
    reloadTime: 2.30,
    adsFov: 26,
    adsSpeed: 14,
    hipPos: [0.22, -0.20, -0.42],
    adsPos: [0.0, -0.145, -0.415],
    kickZ: 0.16,
    kickPitch: 0.185,
    recoilYaw: 0.016,
    stiffness: 112,
    damping: 10.5,
    auto: false,
    hasScopeOverlay: true,
    shellColor: 0xf0cf74,
    shellScale: 1.45,
    smokeCount: 4,
    smokeScale: 1.3,
    fovKick: 3.2,
    camShake: 0.18
  },
  {
    id: 'M249-Valkyrie',
    shortLabel: 'M249',
    label: 'AMETRALL.',
    stats: { dmg: 60, rof: 78, mob: 42 },
    fireRate: 0.085,
    damage: 24,
    headshotMul: 1.85,
    pellets: 1,
    spread: 0.022,
    adsSpread: 0.0065,
    magSize: 60,
    reserve: 180,
    reloadTime: 2.35,
    adsFov: 54,
    adsSpeed: 13,
    hipPos: [0.23, -0.21, -0.42],
    adsPos: [0.0, -0.142, -0.435],
    kickZ: 0.072,
    kickPitch: 0.068,
    recoilYaw: 0.020,
    stiffness: 165,
    damping: 14.5,
    auto: true,
    hasScopeOverlay: false,
    shellColor: 0xe8c468,
    shellScale: 1.12,
    smokeCount: 4,
    smokeScale: 1.15,
    fovKick: 1.65,
    camShake: 0.068
  },
  {
    id: 'MK14-EBR',
    shortLabel: 'MK14',
    label: 'TIRADOR',
    stats: { dmg: 84, rof: 44, mob: 60 },
    fireRate: 0.24,
    damage: 54,
    headshotMul: 2.1,
    pellets: 1,
    spread: 0.018,
    adsSpread: 0.0012,
    magSize: 15,
    reserve: 75,
    reloadTime: 1.75,
    adsFov: 38,
    adsSpeed: 16,
    hipPos: [0.22, -0.20, -0.42],
    adsPos: [0.0, -0.136, -0.415],
    kickZ: 0.105,
    kickPitch: 0.102,
    recoilYaw: 0.013,
    stiffness: 155,
    damping: 13.5,
    auto: false,
    hasScopeOverlay: false,
    shellColor: 0xefc96a,
    shellScale: 1.22,
    smokeCount: 3,
    smokeScale: 1.18,
    fovKick: 2.1,
    camShake: 0.095
  },
  {
    id: 'VKR-Vector',
    shortLabel: 'VECTOR',
    label: 'SMG RÁPIDO',
    stats: { dmg: 38, rof: 98, mob: 96 },
    fireRate: 0.052,
    damage: 15,
    headshotMul: 1.75,
    pellets: 1,
    spread: 0.022,
    adsSpread: 0.007,
    magSize: 33,
    reserve: 198,
    reloadTime: 1.35,
    adsFov: 56,
    adsSpeed: 23,
    hipPos: [0.20, -0.185, -0.34],
    adsPos: [0.0, -0.135, -0.355],
    kickZ: 0.032,
    kickPitch: 0.030,
    recoilYaw: 0.016,
    stiffness: 245,
    damping: 20,
    auto: true,
    hasScopeOverlay: false,
    shellColor: 0xe6be58,
    shellScale: 0.80,
    smokeCount: 2,
    smokeScale: 0.65,
    fovKick: 0.92,
    camShake: 0.026
  },
  {
    id: 'G18-Tactical',
    shortLabel: 'G18',
    label: 'PISTOLA AUTO',
    stats: { dmg: 42, rof: 90, mob: 100 },
    fireRate: 0.065,
    damage: 17,
    headshotMul: 1.9,
    pellets: 1,
    spread: 0.026,
    adsSpread: 0.0085,
    magSize: 22,
    reserve: 132,
    reloadTime: 1.15,
    adsFov: 62,
    adsSpeed: 26,
    hipPos: [0.18, -0.185, -0.31],
    adsPos: [0.0, -0.118, -0.340],
    kickZ: 0.048,
    kickPitch: 0.056,
    recoilYaw: 0.019,
    stiffness: 240,
    damping: 18,
    auto: true,
    hasScopeOverlay: false,
    shellColor: 0xe6c366,
    shellScale: 0.72,
    smokeCount: 2,
    smokeScale: 0.60,
    fovKick: 1.0,
    camShake: 0.032
  },
  {
    id: 'SCAR-H',
    shortLabel: 'SCAR-H',
    label: 'RIFLE PESADO',
    stats: { dmg: 76, rof: 58, mob: 68 },
    fireRate: 0.145,
    damage: 38,
    headshotMul: 2.05,
    pellets: 1,
    spread: 0.011,
    adsSpread: 0.0020,
    magSize: 20,
    reserve: 100,
    reloadTime: 1.70,
    adsFov: 48,
    adsSpeed: 16,
    hipPos: [0.22, -0.20, -0.40],
    adsPos: [0.0, -0.138, -0.420],
    kickZ: 0.088,
    kickPitch: 0.082,
    recoilYaw: 0.014,
    stiffness: 170,
    damping: 14.5,
    auto: true,
    hasScopeOverlay: false,
    shellColor: 0xf0ca68,
    shellScale: 1.18,
    smokeCount: 3,
    smokeScale: 1.16,
    fovKick: 1.9,
    camShake: 0.075
  }
];

export class WeaponSystem {
  constructor(camera, game) {
    this.camera = camera;
    this.game = game;
    this.baseFov = 74;

    this.root = new THREE.Group();
    this.pivot = new THREE.Group();
    this.root.add(this.pivot);
    this.camera.add(this.root);

    // Luz dinamica de fogonazo de corto alcance (se desacopla en Gama Baja para 0 PointLights)
    this._useMuzzleLight = true;
    this.muzzleLight = new THREE.PointLight(0xffb85c, 0, 7.5, 2);
    this.muzzleLight.position.set(0, 0.05, -0.7);
    this.pivot.add(this.muzzleLight);

    this.textures = this._createProceduralTextures();
    this.mats = this._createMaterials(this.textures);

    // Temporales pre-alocados (cero GC por frame; necesarios antes de _buildModel)
    this._tmpVecA = new THREE.Vector3();
    this._tmpVecB = new THREE.Vector3();
    this._tmpVecC = new THREE.Vector3();
    this._tmpVecD = new THREE.Vector3();
    this._tmpMat4 = new THREE.Matrix4();
    this._tmpQuat = new THREE.Quaternion();
    this._tmpEuler = new THREE.Euler();
    this._tmpScale = new THREE.Vector3(1, 1, 1);
    this._unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    this._unitCylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);

    this.models = [];
    this.muzzles = [];
    this._ejectPorts = [];
    this._parts = [];
    this._gunScales = [];
    this._adsPosY = [];
    this._adsPosZ = [];
    this.equippedOptics = [];
    this.ammo = [];
    this.reserve = [];

    for (let i = 0; i < WEAPON_SPECS.length; i++) {
      const built = this._buildModel(i);
      built.root.visible = i === 0;
      this.pivot.add(built.root);
      this.models.push(built.root);
      this.muzzles.push(built.muzzle);
      this._ejectPorts.push(built.ejectPort);
      this._parts.push(built.parts);
      this._gunScales.push(built.gunScale || 1.0);
      this._adsPosY.push(WEAPON_SPECS[i].adsPos[1]);
      this._adsPosZ.push(WEAPON_SPECS[i].adsPos[2]);
      this.equippedOptics.push(
        typeof WEAPON_DEFAULT_OPTICS !== 'undefined' ? (WEAPON_DEFAULT_OPTICS[i] || 'exps3') : 'exps3'
      );
      this.ammo.push(WEAPON_SPECS[i].magSize);
      this.reserve.push(WEAPON_SPECS[i].reserve);
    }
    this.blenderLoadedCount = 0;
    this._upgradeToBlenderWeapons();

    // Estado de armas y animaciones
    this._baseMatProps = {
      steel: { color: this.mats.steel.color.getHex(), map: this.mats.steel.map, roughnessMap: this.mats.steel.roughnessMap, roughness: this.mats.steel.roughness, metalness: this.mats.steel.metalness },
      olive: { color: this.mats.olive.color.getHex(), map: this.mats.olive.map, roughnessMap: this.mats.olive.roughnessMap, roughness: this.mats.olive.roughness, metalness: this.mats.olive.metalness },
      sand: { color: this.mats.sand.color.getHex(), map: this.mats.sand.map, roughnessMap: this.mats.sand.roughnessMap, roughness: this.mats.sand.roughness, metalness: this.mats.sand.metalness },
      carbon: { color: this.mats.carbon.color.getHex(), map: this.mats.carbon.map, roughnessMap: this.mats.carbon.roughnessMap, roughness: this.mats.carbon.roughness, metalness: this.mats.carbon.metalness }
    };
    this._skinTextures = new Map();
    if (typeof WEAPON_SKINS !== 'undefined') {
      for (const sk of WEAPON_SKINS) {
        if (sk && sk.texKey) this._getSkinTexture(sk.texKey);
      }
    }
    this._activeSkinId = 'default';
    this._previewIdx = -1;

    this.loadout = [0, 1];
    this.loadoutSlot = 0;
    this.activeIdx = 0;
    this.lastIdx = 0;
    this.cooldown = 0;
    this.reloading = false;
    this.reloadTimer = 0;
    this._reloadDuration = 1.5;
    this._reloadMagOutDone = false;
    this._reloadMagInDone = false;
    this._reloadBoltDone = false;
    this._reloadShellStep = 0;

    this.muzzleTimer = 0;
    this.adsAlpha = 0;
    this.strafeTilt = 0;
    this.landDip = 0;
    this._landDipVel = 0;
    this._recZ = 0;
    this._recZVel = 0;
    this._recPitch = 0;
    this._recPitchVel = 0;
    this._recRoll = 0;
    this._recRollVel = 0;
    this._fovPunch = 0;
    this._fovPunchVel = 0;
    this._bobPhase = 0;
    this._switchDrop = 0;

    // Estado de retroceso de cerrojo/corredera/inspeccion/calor de canon
    this._boltKick = 0;
    this._actionTimer = 0;
    this._actionDuration = 0;
    this._actionType = 'none'; // 'pump' | 'bolt'
    this._actionShellEjected = true;
    this._barrelHeat = 0;
    this._wispTimer = 0;
    this._inspectTimer = 0;
    this._inspectDuration = 1.65;
    this._wasFiring = false;
    this._crouchBlend = 0;
    this._slideBlend = 0;
    this._throwTimer = 0;
    this._throwDuration = 0.46;
    this._throwReleased = false;
    this._throwCallback = null;
    this._throwDrop = 0;
    this._fpsThrowGroup = null;
    this._fpsThrowModels = null;
    this._activeThrowKey = 'frag';
  }

  // --------------------------------------------------------------------------
  // TEXTURAS PBR PROCEDURALES (CanvasTexture)
  // --------------------------------------------------------------------------
  _makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  _createProceduralTextures() {
    const texList = {};

    // 1. Acero cepillado gunmetal (albedo + bump + roughness)
    const steelAlbedoC = this._makeCanvas(256, 256);
    const steelBumpC = this._makeCanvas(256, 256);
    const steelRoughC = this._makeCanvas(256, 256);
    const sAC = steelAlbedoC.getContext('2d');
    const sBC = steelBumpC.getContext('2d');
    const sRC = steelRoughC.getContext('2d');

    sAC.fillStyle = '#30363c';
    sAC.fillRect(0, 0, 256, 256);
    sBC.fillStyle = '#808080';
    sBC.fillRect(0, 0, 256, 256);
    sRC.fillStyle = '#787878';
    sRC.fillRect(0, 0, 256, 256);

    for (let y = 0; y < 256; y++) {
      const streak = (Math.sin(y * 0.73) * 0.5 + Math.cos(y * 2.11) * 0.5) * 14;
      const g = Math.max(24, Math.min(82, Math.round(49 + streak + (Math.random() - 0.5) * 8)));
      sAC.fillStyle = `rgb(${g - 2},${g + 1},${g + 5})`;
      sAC.fillRect(0, y, 256, 1);

      const bv = Math.max(90, Math.min(165, Math.round(128 + streak * 1.6)));
      sBC.fillStyle = `rgb(${bv},${bv},${bv})`;
      sBC.fillRect(0, y, 256, 1);

      const rv = Math.max(60, Math.min(165, Math.round(115 - streak * 1.4)));
      sRC.fillStyle = `rgb(${rv},${rv},${rv})`;
      sRC.fillRect(0, y, 256, 1);
    }
    // Micro desgaste en bordes, lineas mecanizadas y rayas tacticas
    for (let i = 0; i < 64; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const len = 10 + Math.random() * 44;
      sAC.fillStyle = i % 3 === 0 ? 'rgba(138,148,158,0.20)' : 'rgba(18,20,24,0.24)';
      sAC.fillRect(x, y, len, 1);
      sRC.fillStyle = 'rgba(40,40,40,0.34)';
      sRC.fillRect(x, y, len, 1);
    }
    // Bandas mecanizadas sutiles del receiver
    sAC.fillStyle = 'rgba(165,175,184,0.12)';
    sAC.fillRect(0, 62, 256, 3);
    sAC.fillRect(0, 188, 256, 3);
    sAC.fillStyle = 'rgba(12,14,18,0.22)';
    sAC.fillRect(0, 65, 256, 2);
    sAC.fillRect(0, 191, 256, 2);

    const wrapRepeat = (canvas, isColor = false, rx = 1, ry = 1) => {
      const t = new THREE.CanvasTexture(canvas);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(rx, ry);
      if (isColor) t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
      return t;
    };

    texList.steelAlbedo = wrapRepeat(steelAlbedoC, true, 1, 1);
    texList.steelBump = wrapRepeat(steelBumpC, false, 1, 1);
    texList.steelRough = wrapRepeat(steelRoughC, false, 1, 1);

    // 2. Polimero estriado / knurled grip (bump)
    const gripBumpC = this._makeCanvas(128, 128);
    const gBC = gripBumpC.getContext('2d');
    gBC.fillStyle = '#505050';
    gBC.fillRect(0, 0, 128, 128);
    gBC.strokeStyle = '#d4d4d4';
    gBC.lineWidth = 2;
    for (let i = -128; i < 256; i += 8) {
      gBC.beginPath(); gBC.moveTo(i, 0); gBC.lineTo(i + 128, 128); gBC.stroke();
      gBC.beginPath(); gBC.moveTo(i + 128, 0); gBC.lineTo(i, 128); gBC.stroke();
    }
    texList.gripBump = wrapRepeat(gripBumpC, false, 2, 2);

    // 3. Anodizado oliva tactico
    const oliveC = this._makeCanvas(128, 128);
    const oC = oliveC.getContext('2d');
    oC.fillStyle = '#4e5942';
    oC.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 900; i++) {
      const a = 0.04 + Math.random() * 0.06;
      oC.fillStyle = i % 2 === 0 ? `rgba(120,132,96,${a})` : `rgba(28,32,24,${a})`;
      oC.fillRect(Math.random() * 128, Math.random() * 128, 3, 2);
    }
    texList.oliveAlbedo = wrapRepeat(oliveC, true, 1, 1);

    // 3b. Manga ripstop oliva militar (cuadricula tactica + pliegues + costura)
    const sleeveC = this._makeCanvas(128, 128);
    const slC = sleeveC.getContext('2d');
    slC.fillStyle = '#49533f';
    slC.fillRect(0, 0, 128, 128);
    slC.strokeStyle = 'rgba(28,34,22,0.28)';
    slC.lineWidth = 1;
    for (let i = 0; i < 128; i += 8) {
      slC.beginPath(); slC.moveTo(i, 0); slC.lineTo(i, 128); slC.stroke();
      slC.beginPath(); slC.moveTo(0, i); slC.lineTo(128, i); slC.stroke();
    }
    // Sombras suaves de pliegues
    for (let y = 12; y < 128; y += 22) {
      const fg = slC.createLinearGradient(0, y - 6, 0, y + 6);
      fg.addColorStop(0, 'rgba(0,0,0,0)');
      fg.addColorStop(0.5, 'rgba(18,22,14,0.28)');
      fg.addColorStop(1, 'rgba(0,0,0,0)');
      slC.fillStyle = fg;
      slC.fillRect(0, y - 6, 128, 12);
    }
    slC.strokeStyle = 'rgba(155,168,128,0.22)';
    slC.setLineDash([4, 3]);
    slC.beginPath(); slC.moveTo(0, 114); slC.lineTo(128, 114); slC.stroke();
    slC.setLineDash([]);
    texList.sleeveAlbedo = wrapRepeat(sleeveC, true, 1, 1);

    // 3c. Guante tactico coyote/carbon con textura hex + costuras
    const gloveC = this._makeCanvas(128, 128);
    const glC = gloveC.getContext('2d');
    glC.fillStyle = '#4d4335';
    glC.fillRect(0, 0, 128, 128);
    glC.strokeStyle = 'rgba(24,20,16,0.34)';
    glC.lineWidth = 1.2;
    for (let y = 0; y < 128; y += 12) {
      for (let x = 0; x < 128; x += 12) {
        const ox = (y / 12) % 2 === 0 ? 0 : 6;
        glC.strokeRect(x + ox, y, 8, 8);
      }
    }
    glC.strokeStyle = 'rgba(195,172,132,0.28)';
    glC.lineWidth = 1.5;
    glC.setLineDash([3, 3]);
    glC.beginPath(); glC.moveTo(0, 38); glC.lineTo(128, 38); glC.stroke();
    glC.beginPath(); glC.moveTo(0, 92); glC.lineTo(128, 92); glC.stroke();
    glC.setLineDash([]);
    texList.gloveAlbedo = wrapRepeat(gloveC, true, 1, 1);

    // 3d. Pantalla de reloj tactico militar
    const wdC = this._makeCanvas(64, 64);
    const wCtx = wdC.getContext('2d');
    wCtx.fillStyle = '#0c1412';
    wCtx.fillRect(0, 0, 64, 64);
    wCtx.strokeStyle = '#38c78a';
    wCtx.lineWidth = 2;
    wCtx.beginPath(); wCtx.arc(32, 32, 26, 0, Math.PI * 2); wCtx.stroke();
    wCtx.strokeStyle = 'rgba(242,188,79,0.75)';
    wCtx.lineWidth = 1.5;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      wCtx.beginPath();
      wCtx.moveTo(32 + Math.cos(a) * 20, 32 + Math.sin(a) * 20);
      wCtx.lineTo(32 + Math.cos(a) * 25, 32 + Math.sin(a) * 25);
      wCtx.stroke();
    }
    wCtx.fillStyle = '#5ef2ae';
    wCtx.font = 'bold 14px monospace';
    wCtx.textAlign = 'center';
    wCtx.fillText('06:45', 32, 33);
    wCtx.strokeStyle = '#f2bc4f';
    wCtx.beginPath();
    wCtx.moveTo(14, 44); wCtx.lineTo(22, 44); wCtx.lineTo(26, 38); wCtx.lineTo(30, 49); wCtx.lineTo(34, 44); wCtx.lineTo(50, 44);
    wCtx.stroke();
    texList.watchDial = new THREE.CanvasTexture(wdC);
    texList.watchDial.colorSpace = THREE.SRGBColorSpace;
    texList.watchDial.needsUpdate = true;

    // 4. Arena desierto / FDE para rieles y accesorios
    const sandC = this._makeCanvas(128, 128);
    const saC = sandC.getContext('2d');
    saC.fillStyle = '#a48f6c';
    saC.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 650; i++) {
      saC.fillStyle = i % 2 === 0 ? 'rgba(218,200,164,0.08)' : 'rgba(65,54,38,0.09)';
      saC.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
    }
    texList.sandAlbedo = wrapRepeat(sandC, true, 1, 1);

    // 5. Carbon / tejido oscuro para cerrojos y camisas de supresor
    const carbonC = this._makeCanvas(64, 64);
    const cC = carbonC.getContext('2d');
    cC.fillStyle = '#1e2226';
    cC.fillRect(0, 0, 64, 64);
    for (let y = 0; y < 64; y += 8) {
      for (let x = 0; x < 64; x += 8) {
        cC.fillStyle = ((x + y) / 8) % 2 === 0 ? '#292e34' : '#171a1e';
        cC.fillRect(x, y, 7, 7);
      }
    }
    texList.carbonAlbedo = wrapRepeat(carbonC, true, 3, 3);

    // 6. Reticulas opticas grabadas en cristal
    const makeReticleTex = (kind) => {
      const rc = this._makeCanvas(128, 128);
      const ctx = rc.getContext('2d');
      ctx.clearRect(0, 0, 128, 128);
      if (kind === 'holo') {
        // EOTech ambar
        ctx.strokeStyle = 'rgba(255,172,56,0.92)';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(64, 64, 34, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,196,92,1.0)';
        ctx.beginPath(); ctx.arc(64, 64, 3.8, 0, Math.PI * 2); ctx.fill();
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(64, 18); ctx.lineTo(64, 30);
        ctx.moveTo(64, 98); ctx.lineTo(64, 110);
        ctx.moveTo(18, 64); ctx.lineTo(30, 64);
        ctx.moveTo(98, 64); ctx.lineTo(110, 64);
        ctx.stroke();
      } else if (kind === 'reflex') {
        // Punto reflex esmeralda-menta con corchete
        ctx.strokeStyle = 'rgba(72,244,164,0.82)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(46, 48); ctx.lineTo(38, 48); ctx.lineTo(38, 80); ctx.lineTo(46, 80);
        ctx.moveTo(82, 48); ctx.lineTo(90, 48); ctx.lineTo(90, 80); ctx.lineTo(82, 80);
        ctx.stroke();
        ctx.fillStyle = 'rgba(130,255,198,1.0)';
        ctx.beginPath(); ctx.arc(64, 64, 5.2, 0, Math.PI * 2); ctx.fill();
      } else if (kind === 'scope') {
        // Brillo azulado y lineas mil-dot sutiles en lente exterior
        const grad = ctx.createRadialGradient(54, 48, 4, 64, 64, 62);
        grad.addColorStop(0, 'rgba(140,210,255,0.42)');
        grad.addColorStop(0.65, 'rgba(30,68,96,0.22)');
        grad.addColorStop(1, 'rgba(10,18,24,0.55)');
        ctx.fillStyle = grad;
        ctx.beginPath(); ctx.arc(64, 64, 62, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(10,16,20,0.65)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(8, 64); ctx.lineTo(120, 64);
        ctx.moveTo(64, 8); ctx.lineTo(64, 120);
        ctx.stroke();
      }
      const t = new THREE.CanvasTexture(rc);
      t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
      return t;
    };

    texList.reticleHolo = makeReticleTex('holo');
    texList.reticleReflex = makeReticleTex('reflex');
    texList.reticleScope = makeReticleTex('scope');

    // 7. Textura de fogonazo 3D (estrella radial)
    const mzC = this._makeCanvas(128, 128);
    const mCtx = mzC.getContext('2d');
    mCtx.clearRect(0, 0, 128, 128);
    const mGrad = mCtx.createRadialGradient(64, 64, 2, 64, 64, 60);
    mGrad.addColorStop(0, 'rgba(255,252,225,1)');
    mGrad.addColorStop(0.28, 'rgba(255,198,92,0.92)');
    mGrad.addColorStop(0.65, 'rgba(242,118,34,0.38)');
    mGrad.addColorStop(1, 'rgba(242,118,34,0)');
    mCtx.fillStyle = mGrad;
    mCtx.beginPath(); mCtx.arc(64, 64, 60, 0, Math.PI * 2); mCtx.fill();
    mCtx.fillStyle = 'rgba(255,235,175,0.88)';
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      mCtx.save();
      mCtx.translate(64, 64);
      mCtx.rotate(a);
      mCtx.beginPath();
      mCtx.moveTo(-6, 0); mCtx.lineTo(0, -62); mCtx.lineTo(6, 0);
      mCtx.closePath();
      mCtx.fill();
      mCtx.restore();
    }
    texList.muzzleFlash = new THREE.CanvasTexture(mzC);
    texList.muzzleFlash.colorSpace = THREE.SRGBColorSpace;

    return texList;
  }

  _createMaterials(t) {
    const mobileSafe = (typeof isTouchDevice !== 'undefined' && isTouchDevice);
    return {
      steel: new THREE.MeshStandardMaterial({
        color: 0xd0d6dc,
        map: t.steelAlbedo,
        bumpMap: mobileSafe ? null : t.steelBump,
        bumpScale: 0.003,
        roughnessMap: t.steelRough,
        roughness: 0.42,
        metalness: 0.85
      }),
      steelDark: new THREE.MeshStandardMaterial({
        color: 0x24282e,
        bumpMap: mobileSafe ? null : t.steelBump,
        bumpScale: 0.0025,
        roughness: 0.48,
        metalness: 0.78
      }),
      bolt: new THREE.MeshStandardMaterial({
        color: 0xa4acb4,
        map: t.carbonAlbedo,
        roughness: 0.30,
        metalness: 0.92
      }),
      carbon: new THREE.MeshStandardMaterial({
        color: 0x767c84,
        map: t.carbonAlbedo,
        roughness: 0.46,
        metalness: 0.56
      }),
      olive: new THREE.MeshStandardMaterial({
        color: 0xc8d0bc,
        map: t.oliveAlbedo,
        roughness: 0.68,
        metalness: 0.18
      }),
      sand: new THREE.MeshStandardMaterial({
        color: 0xd8cdb8,
        map: t.sandAlbedo,
        roughness: 0.72,
        metalness: 0.12
      }),
      grip: new THREE.MeshStandardMaterial({
        color: 0x25282c,
        bumpMap: mobileSafe ? null : t.gripBump,
        bumpScale: 0.006,
        roughness: 0.84,
        metalness: 0.08
      }),
      sleeve: new THREE.MeshStandardMaterial({
        color: 0xd6dacb,
        map: t.sleeveAlbedo,
        roughness: 0.88,
        metalness: 0.04
      }),
      glove: new THREE.MeshStandardMaterial({
        color: 0xc8bfa8,
        map: t.gloveAlbedo,
        bumpMap: mobileSafe ? null : t.gripBump,
        bumpScale: 0.003,
        roughness: 0.78,
        metalness: 0.06
      }),
      glovePalm: new THREE.MeshStandardMaterial({
        color: 0x2a2621,
        roughness: 0.88,
        metalness: 0.04
      }),
      knuckle: new THREE.MeshStandardMaterial({
        color: 0x1e2124,
        roughness: 0.40,
        metalness: 0.42
      }),
      skin: new THREE.MeshStandardMaterial({
        color: 0xc99c78,
        roughness: 0.75,
        metalness: 0.02
      }),
      watchBand: new THREE.MeshStandardMaterial({
        color: 0x1b1e22,
        roughness: 0.58,
        metalness: 0.34
      }),
      watchFace: new THREE.MeshBasicMaterial({ map: t.watchDial }),
      fiberRed: new THREE.MeshBasicMaterial({ color: 0xff4636 }),
      laserDot: new THREE.MeshBasicMaterial({ color: 0xff2820 }),
      flashlightLens: new THREE.MeshBasicMaterial({ color: 0xeef8ff }),
      ammoBar: new THREE.MeshBasicMaterial({ color: 0x4ff5a8 }),
      brass: new THREE.MeshStandardMaterial({ color: 0xe6be5c, roughness: 0.28, metalness: 0.88 }),
      accent: new THREE.MeshStandardMaterial({ color: 0xe2a43f, roughness: 0.42, metalness: 0.62 }),
      shellRed: new THREE.MeshStandardMaterial({ color: 0xc83728, roughness: 0.38, metalness: 0.14 }),
      lensGlass: new THREE.MeshStandardMaterial({
        color: 0x70b8d8,
        roughness: 0.08,
        metalness: 0.4,
        transparent: true,
        opacity: 0.24,
        depthWrite: false
      }),
      reticleHolo: new THREE.MeshBasicMaterial({
        map: t.reticleHolo,
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide
      }),
      reticleReflex: new THREE.MeshBasicMaterial({
        map: t.reticleReflex,
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide
      }),
      reticleScope: new THREE.MeshBasicMaterial({
        map: t.reticleScope,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        side: THREE.DoubleSide
      }),
      muzzle: new THREE.MeshBasicMaterial({
        map: t.muzzleFlash,
        transparent: true,
        opacity: 0.94,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide
      }),
      muzzleCore: new THREE.MeshBasicMaterial({
        color: 0xfff3c4,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    };
  }

  _part(parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    if (rx || ry || rz) mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    parent.add(mesh);
    return mesh;
  }

  // Riel Picatinny instanciado (1 unico draw call para todos los dientes)
  _addPicatinnyRail(parent, x, y, zStart, count, spacing, width, mat) {
    const toothGeo = new THREE.BoxGeometry(width, 0.0085, spacing * 0.52);
    const inst = new THREE.InstancedMesh(toothGeo, mat, count);
    inst.frustumCulled = false;
    const m = this._tmpMat4;
    for (let i = 0; i < count; i++) {
      m.makeTranslation(x, y, zStart - i * spacing);
      inst.setMatrixAt(i, m);
    }
    inst.instanceMatrix.needsUpdate = true;
    parent.add(inst);
    return inst;
  }

  // Fogonazo 3D compuesto (planos cruzados + nucleo luminoso)
  _buildMuzzleFlash(parent, x, y, z, scale = 1) {
    const fg = new THREE.Group();
    fg.position.set(x, y, z);
    const planeGeo = new THREE.PlaneGeometry(0.14 * scale, 0.14 * scale);
    this._part(fg, planeGeo, this.mats.muzzle, 0, 0, 0, 0, 0, 0);
    this._part(fg, planeGeo, this.mats.muzzle, 0, 0, 0, 0, Math.PI * 0.5, 0);
    const core = this._part(fg, new THREE.SphereGeometry(0.022 * scale, 6, 6), this.mats.muzzleCore, 0, 0, -0.02 * scale);
    core.scale.set(0.8, 0.8, 2.2);
    fg.visible = false;
    parent.add(fg);
    return fg;
  }

  // Lote instanciado de cajas (reduce draw calls de manos/detalles)
  _addInstancedBoxes(parent, items, mat) {
    const inst = new THREE.InstancedMesh(this._unitBoxGeo, mat, items.length);
    inst.frustumCulled = false;
    for (let i = 0; i < items.length; i++) {
      const [w, h, d, x, y, z, rx = 0, ry = 0, rz = 0] = items[i];
      this._tmpVecA.set(x, y, z);
      this._tmpEuler.set(rx, ry, rz);
      this._tmpQuat.setFromEuler(this._tmpEuler);
      this._tmpScale.set(w, h, d);
      this._tmpMat4.compose(this._tmpVecA, this._tmpQuat, this._tmpScale);
      inst.setMatrixAt(i, this._tmpMat4);
    }
    inst.instanceMatrix.needsUpdate = true;
    parent.add(inst);
    return inst;
  }

  // Lote instanciado de cilindros (reduce draw calls de dedos/brazos/anillos)
  _addInstancedCylinders(parent, items, mat) {
    const inst = new THREE.InstancedMesh(this._unitCylGeo, mat, items.length);
    inst.frustumCulled = false;
    for (let i = 0; i < items.length; i++) {
      const [sx, len, sz, x, y, z, rx = 0, ry = 0, rz = 0] = items[i];
      this._tmpVecA.set(x, y, z);
      this._tmpEuler.set(rx, ry, rz);
      this._tmpQuat.setFromEuler(this._tmpEuler);
      this._tmpScale.set(sx, len, sz);
      this._tmpMat4.compose(this._tmpVecA, this._tmpQuat, this._tmpScale);
      inst.setMatrixAt(i, this._tmpMat4);
    }
    inst.instanceMatrix.needsUpdate = true;
    parent.add(inst);
    return inst;
  }

  // Manos y antebrazos tacticos esculpidos en primera persona (batched en minimos draw calls)
  _buildRightHand(parent, x, y, z, gripPitch = -0.22) {
    const h = new THREE.Group();
    h.position.set(x, y, z);
    const m = this.mats;

    // Antebrazo derecho unido directamente a la muneca (0,0,0 -> hombro der/abajo/atras)
    // En Three.js: rotation.x > 0 lleva +Z hacia ABAJO (-Y); rotation.y > 0 lleva +Z hacia DERECHA (+X)
    const arm = new THREE.Group();
    arm.position.set(0.018, -0.022, 0.032);
    arm.rotation.set(0.34, 0.30, 0.08);
    // CylinderGeometry(rTop=+Y->+Z hombro ancho, rBot=-Y->-Z muneca angosta)
    const sleeveGeo = new THREE.CylinderGeometry(0.042, 0.029, 0.23, 10);
    sleeveGeo.scale(0.90, 1, 1.05);
    this._part(arm, sleeveGeo, m.sleeve, 0, 0, 0.140, Math.PI * 0.5);
    this._addInstancedCylinders(arm, [
      [0.064, 0.024, 0.068, 0, 0, 0.032, Math.PI * 0.5], // puno doblado de la manga
      [0.056, 0.032, 0.060, 0, 0, 0.008, Math.PI * 0.5]  // munequera guante
    ], m.glove);
    this._part(arm, new THREE.CylinderGeometry(0.028, 0.029, 0.016, 10), m.glovePalm, 0, 0, -0.006, Math.PI * 0.5);
    this._part(arm, new THREE.BoxGeometry(0.040, 0.009, 0.015), m.knuckle, 0.004, 0.030, 0.008);
    h.add(arm);

    // Palma anatomica + 5 dedos articulados de 2 segmentos + protectores de nudillos
    const palm = new THREE.Group();
    palm.rotation.set(gripPitch, 0, 0);
    this._addInstancedBoxes(palm, [
      [0.050, 0.064, 0.054, 0.013, -0.010, 0.008, 0, -0.06, -0.08], // dorso/metacarpiano
      [0.032, 0.054, 0.022, -0.008, -0.012, -0.006],                // palma interior
      // Dedo indice extendido hacia disparador (2 segmentos)
      [0.013, 0.014, 0.034, 0.024, 0.022, -0.028, 0.10, 0.04, 0],
      [0.012, 0.013, 0.028, 0.020, 0.024, -0.054, 0.24, 0.16, 0],
      // Dedo medio curvado en empunadura
      [0.013, 0.014, 0.030, 0.022, 0.002, -0.020, 0.05, 0.22, 0],
      [0.012, 0.013, 0.024, 0.004, 0.000, -0.032, 0.05, 1.15, 0],
      // Dedo anular curvado
      [0.0125, 0.0135, 0.028, 0.021, -0.015, -0.018, 0.04, 0.25, 0],
      [0.0115, 0.0125, 0.022, 0.003, -0.017, -0.030, 0.04, 1.18, 0],
      // Dedo menique curvado
      [0.0115, 0.012, 0.025, 0.019, -0.031, -0.015, 0.04, 0.28, 0],
      [0.0105, 0.011, 0.020, 0.002, -0.032, -0.026, 0.04, 1.22, 0],
      // Pulgar izquierdo envolviendo cuello de empunadura (2 segmentos)
      [0.015, 0.016, 0.028, -0.022, 0.016, 0.004, 0.22, -0.28, 0.15],
      [0.013, 0.014, 0.024, -0.024, 0.026, -0.018, 0.10, -0.45, 0.20]
    ], m.glove);
    // Almohadilla antideslizante interior de la palma
    this._part(palm, new THREE.BoxGeometry(0.014, 0.050, 0.044), m.glovePalm, -0.011, -0.012, 0.004);
    // 4 protectores individuales de nudillos moldeados en carbono
    this._addInstancedBoxes(palm, [
      [0.015, 0.014, 0.019, 0.032, 0.022, -0.006, 0, -0.08, 0],
      [0.015, 0.014, 0.019, 0.033, 0.004, -0.005, 0, -0.08, 0],
      [0.014, 0.013, 0.018, 0.032, -0.013, -0.004, 0, -0.08, 0],
      [0.013, 0.012, 0.017, 0.030, -0.029, -0.003, 0, -0.08, 0]
    ], m.knuckle);
    h.add(palm);

    parent.add(h);
    return h;
  }

  _buildLeftHand(parent, x, y, z, angleY = 0.28, withWatch = true) {
    const h = new THREE.Group();
    h.position.set(x, y, z);
    const m = this.mats;

    // Antebrazo izquierdo conectado directamente a la muneca -> hombro izq/abajo/atras
    // En Three.js: rotation.x > 0 lleva +Z hacia ABAJO (-Y); rotation.y < 0 lleva +Z hacia IZQUIERDA (-X)
    const arm = new THREE.Group();
    arm.position.set(-0.018, -0.014, 0.026);
    arm.rotation.set(0.36, -0.44 + angleY * 0.14, -0.16);
    // CylinderGeometry(rTop=+Y->+Z hombro ancho, rBot=-Y->-Z muneca angosta)
    const sleeveGeo = new THREE.CylinderGeometry(0.042, 0.029, 0.28, 10);
    sleeveGeo.scale(0.90, 1, 1.05);
    this._part(arm, sleeveGeo, m.sleeve, 0, 0, 0.196, Math.PI * 0.5);
    this._addInstancedCylinders(arm, [
      [0.064, 0.026, 0.068, 0, 0, 0.062, Math.PI * 0.5], // puno doblado de la manga
      [0.056, 0.036, 0.060, 0, 0, 0.012, Math.PI * 0.5]  // munequera guante
    ], m.glove);
    if (withWatch) {
      // Reloj tactico claramente visible sobre la muneca izquierda
      this._part(arm, new THREE.CylinderGeometry(0.031, 0.031, 0.020, 12), m.watchBand, 0, 0, 0.038, Math.PI * 0.5);
      this._part(arm, new THREE.BoxGeometry(0.036, 0.010, 0.032), m.steelDark, 0, 0.032, 0.038);
      this._part(arm, new THREE.BoxGeometry(0.006, 0.006, 0.012), m.steel, 0.020, 0.033, 0.038);
      this._part(arm, new THREE.BoxGeometry(0.006, 0.006, 0.008), m.steel, -0.020, 0.033, 0.033);
      this._part(arm, new THREE.PlaneGeometry(0.028, 0.024), m.watchFace, 0, 0.0378, 0.038, -Math.PI * 0.5, 0, 0);
    }
    h.add(arm);

    // Mano de apoyo esculpida: palma + 4 dedos curvados + pulgar C-clamp alto + 4 nudillos
    const hand = new THREE.Group();
    hand.rotation.set(0.12, angleY, 0.18);
    this._addInstancedBoxes(hand, [
      [0.056, 0.038, 0.070, -0.008, -0.006, 0.004],                 // palma apoyo
      // 4 dedos envolviendo guardamanos / foregrip / corredera (2 segmentos c/u)
      [0.013, 0.022, 0.014, 0.022, 0.008, -0.022, 0, 0, -0.25],
      [0.012, 0.020, 0.013, 0.026, 0.026, -0.022, 0, 0, 0.18],
      [0.013, 0.024, 0.014, 0.022, 0.008, -0.006, 0, 0, -0.25],
      [0.012, 0.021, 0.013, 0.026, 0.027, -0.006, 0, 0, 0.18],
      [0.0125, 0.023, 0.0135, 0.021, 0.006, 0.010, 0, 0, -0.25],
      [0.0115, 0.020, 0.0125, 0.025, 0.024, 0.010, 0, 0, 0.18],
      [0.0115, 0.020, 0.012, 0.019, 0.004, 0.026, 0, 0, -0.28],
      [0.0105, 0.017, 0.0115, 0.023, 0.020, 0.026, 0, 0, 0.16],
      // Pulgar alto estilo C-clamp sobre riel lateral
      [0.015, 0.016, 0.030, -0.020, 0.018, -0.006, -0.18, 0.25, -0.15],
      [0.013, 0.014, 0.028, -0.012, 0.030, -0.028, -0.08, 0.34, -0.22]
    ], m.glove);
    this._part(hand, new THREE.BoxGeometry(0.048, 0.012, 0.060), m.glovePalm, -0.006, 0.014, 0.004);
    this._addInstancedBoxes(hand, [
      [0.014, 0.013, 0.014, -0.028, 0.004, -0.022],
      [0.014, 0.013, 0.014, -0.029, 0.005, -0.006],
      [0.013, 0.012, 0.014, -0.028, 0.004, 0.010],
      [0.012, 0.011, 0.013, -0.026, 0.002, 0.025]
    ], m.knuckle);
    h.add(hand);

    parent.add(h);
    return h;
  }

  // Normaliza UVs de ExtrudeGeometry usando proyeccion triplanar simple en metros
  // para que las 5 skins Nano Banana se vean nitidas y proporcionadas.
  _normalizeExtrudeUVs(root, uvScale = 4.2) {
    root.traverse((obj) => {
      if (!obj.isMesh || !obj.geometry || obj.geometry.type !== 'ExtrudeGeometry') return;
      const g = obj.geometry;
      const pos = g.getAttribute('position');
      const nrm = g.getAttribute('normal');
      const uv = g.getAttribute('uv');
      if (!pos || !nrm || !uv) return;
      for (let i = 0; i < pos.count; i++) {
        const ax = Math.abs(nrm.getX(i));
        const ay = Math.abs(nrm.getY(i));
        const az = Math.abs(nrm.getZ(i));
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        if (ax >= ay && ax >= az) uv.setXY(i, z * uvScale, y * uvScale);
        else if (ay >= ax && ay >= az) uv.setXY(i, x * uvScale, z * uvScale);
        else uv.setXY(i, x * uvScale, y * uvScale);
      }
      uv.needsUpdate = true;
    });
  }

  _upgradeToBlenderWeapons() {
    const m = this.mats;
    for (let i = 0; i < WEAPON_SPECS.length; i++) {
      const idx = i;
      const isTanWeapon = (idx === 4 || idx === 8);
      const liveMats = {
        receiver: m.steel,
        polymer: isTanWeapon ? m.sand : m.olive,
        gunmetal: m.bolt,
        darkMetal: m.steelDark,
        rubber: m.grip,
        brass: m.brass,
        accent: m.accent,
        lens: m.lensGlass,
        emissive: m.fiberRed
      };
      loadBlenderWeaponRig(idx, liveMats).then((rig) => {
        if (!rig || !rig.root) return;
        const p = this._parts[idx];
        const gunPivot = p && p.gunPivot;
        if (!gunPivot) return;
        const ejectPort = this._ejectPorts[idx];
        const scl = this._gunScales[idx] || 1.0;

        // Remove procedural children (keep ejectPort!)
        for (let k = gunPivot.children.length - 1; k >= 0; k--) {
          const ch = gunPivot.children[k];
          if (ch === ejectPort) continue;
          gunPivot.remove(ch);
        }

        gunPivot.add(rig.root);
        p.bolt = rig.bolt || null;
        p.boltBaseZ = p.bolt ? p.bolt.position.z : 0;
        p.boltHandle = null;
        p.chargeHandle = null;
        p.chargeBaseZ = 0;
        p.topCover = null;
        p.mag = rig.mag || null;
        if (p.mag) p.magBasePos.copy(p.mag.position);
        p.pump = rig.pump || null;
        p.pumpBaseZ = p.pump ? p.pump.position.z : 0;
        p.opticBridgeMount = null;
        p.opticBridgeFrame = null;
        p.opticMount = rig.opticMount;
        p.opticMountY = rig.opticMount ? rig.opticMount.position.y : 0.08;
        p.activeOpticGroup = null;
        p.isBlenderRig = true;

        if (rig.ejectPos && ejectPort) {
          ejectPort.position.set(rig.ejectPos.x, rig.ejectPos.y, rig.ejectPos.z);
        }
        if (rig.muzzlePos && this.muzzles[idx]) {
          this.muzzles[idx].position.set(-rig.muzzlePos.x * scl, rig.muzzlePos.y * scl, -rig.muzzlePos.z * scl);
        }
        if (this.equippedOptics[idx]) {
          this.setWeaponOptic(idx, this.equippedOptics[idx]);
        }
        this.blenderLoadedCount += 1;
      }).catch(() => { /* keep procedural fallback */ });
    }
  }

  _buildModel(idx) {
    const g = new THREE.Group();
    const gunPivot = new THREE.Group();
    gunPivot.rotation.y = Math.PI; // +Z del ZIP -> -Z del motor FPS
    g.add(gunPivot);

    const m = this.mats;
    const isTanWeapon = (idx === 4 || idx === 8);
    const mats = {
      receiver: m.steel,
      polymer: isTanWeapon ? m.sand : m.olive,
      gunmetal: m.bolt,
      darkMetal: m.steelDark,
      rubber: m.grip,
      brass: m.brass,
      accent: m.accent,
      lens: m.lensGlass,
      emissive: m.fiberRed
    };

    const parts = {
      gunPivot,
      bolt: null,
      boltBaseZ: 0,
      boltHandle: null,
      chargeHandle: null,
      chargeBaseZ: 0,
      topCover: null,
      mag: null,
      magBasePos: new THREE.Vector3(),
      pump: null,
      pumpBaseZ: 0,
      reloadShell: null,
      leftHand: null,
      leftHandBasePos: new THREE.Vector3(),
      rightHand: null,
      rightHandBasePos: new THREE.Vector3(),
      ammoBar: null,
      opticMount: null,
      opticBridgeMount: null,
      opticBridgeFrame: null,
      opticMountY: 0.08,
      opticBridgeY: 0.08,
      activeOpticGroup: null
    };

    const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, parent = gunPivot) => {
      const ms = new THREE.Mesh(geo, mat);
      ms.position.set(x || 0, y || 0, z || 0);
      if (rx || ry || rz) ms.rotation.set(rx, ry, rz);
      parent.add(ms);
      return ms;
    };
    const addBox = (w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0, parent = gunPivot) => {
      return add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, rx, ry, rz, parent);
    };
    const addCyl = (rt, rb, h, seg, mat, x, y, z, rx = 0, ry = 0, rz = 0, parent = gunPivot) => {
      return add(new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y, z, rx, ry, rz, parent);
    };
    // Perfil lateral en plano (Z, Y) extruido centrado en X; rotateY(-PI/2) mapea +Xshape -> +Z.
    const makeProfile = (pts, width, bevel = 0, segs = 1) => {
      const s = new THREE.Shape();
      s.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
      s.closePath();
      const geo = new THREE.ExtrudeGeometry(s, {
        depth: width,
        bevelEnabled: bevel > 0,
        bevelThickness: bevel,
        bevelSize: bevel,
        bevelSegments: segs,
        curveSegments: 4
      });
      geo.translate(0, 0, -width * 0.5);
      geo.rotateY(-Math.PI * 0.5);
      return geo;
    };
    const makeOpticMount = (parent, x, y, z) => {
      const grp = new THREE.Group();
      grp.position.set(x, y, z);
      grp.userData.noBatch = true;
      parent.add(grp);
      parts.opticMount = grp;
      parts.opticMountY = y;
      return grp;
    };

    const ejectPort = new THREE.Object3D();
    gunPivot.add(ejectPort);

    let gunScale = 1.05;
    let muzzleLocal = [0, 0.04, 0.58];
    let mzScale = 1.0;

    if (idx === 0) {
      // ==================== 01: VX-47 (arsenal_9_armas_3d.zip) ====================
      gunScale = 1.04;
      const toothGeo = new THREE.BoxGeometry(0.021, 0.004, 0.007);
      const ribGeo = new THREE.BoxGeometry(0.027, 0.004, 0.011);

      add(makeProfile([[-0.042, 0.000], [0.198, 0.000], [0.204, 0.014], [0.204, 0.046], [0.192, 0.050], [-0.038, 0.050], [-0.044, 0.036]], 0.036, 0.0015), mats.receiver, 0, 0, 0);
      addBox(0.033, 0.018, 0.214, mats.receiver, 0, 0.056, 0.071);
      addBox(0.024, 0.007, 0.210, mats.gunmetal, 0, 0.067, 0.072);
      for (let i = 0; i < 4; i++) add(ribGeo.clone(), mats.darkMetal, 0.016, 0.056, 0.005 + i * 0.036, 0, 0, Math.PI * 0.5);

      addBox(0.005, 0.017, 0.072, mats.gunmetal, 0.0172, 0.040, 0.118);
      addBox(0.004, 0.011, 0.042, mats.brass, 0.0145, 0.039, 0.118);
      add(makeProfile([[-0.006, -0.005], [0.068, -0.002], [0.074, 0.005], [0.064, 0.009], [-0.006, 0.005]], 0.003, 0.0005), mats.darkMetal, 0.0205, 0.029, 0.030, -0.08, 0, 0);
      addCyl(0.0045, 0.0045, 0.005, 10, mats.accent, 0.0205, 0.029, 0.030, 0, 0, Math.PI * 0.5);

      const boltGrp = new THREE.Group();
      boltGrp.position.set(0.010, 0.041, 0.118);
      addBox(0.016, 0.014, 0.078, mats.gunmetal, 0, 0, 0, 0, 0, 0, boltGrp);
      addCyl(0.0042, 0.0055, 0.022, 10, mats.darkMetal, 0.015, 0.001, 0.022, 0, 0, Math.PI * 0.5, boltGrp);
      gunPivot.add(boltGrp);
      parts.bolt = boltGrp;
      parts.boltBaseZ = 0.118;

      // Top rail + dynamic optic mount (replaces placeholder holo)
      addBox(0.021, 0.005, 0.192, mats.darkMetal, 0, 0.073, 0.078);
      for (let i = 0; i < 6; i++) add(toothGeo.clone(), mats.darkMetal, 0, 0.0765, -0.004 + i * 0.032);
      makeOpticMount(gunPivot, 0, 0.0785, 0.068);

      // Trigger guard & trigger
      add(makeProfile([[0.016, 0.002], [0.068, 0.002], [0.074, -0.006], [0.070, -0.026], [0.014, -0.026], [0.010, -0.008], [0.016, -0.008], [0.020, -0.020], [0.064, -0.020], [0.066, -0.004]], 0.009, 0.0005), mats.darkMetal, 0, 0, 0);
      add(makeProfile([[-0.004, 0.000], [0.003, 0.000], [0.001, -0.012], [0.006, -0.020], [0.001, -0.022], [-0.005, -0.011]], 0.005, 0.0004), mats.gunmetal, 0, 0.002, 0.044);
      addBox(0.012, 0.020, 0.005, mats.gunmetal, 0, -0.014, 0.082, 0.22, 0, 0);

      // Curved AK magazine grouped for reload animation
      const magGroup = new THREE.Group();
      magGroup.position.set(0, -0.024, 0.130);
      const magAngles = [-0.14, -0.25, -0.36, -0.47];
      const magOffsets = [[0, 0, 0], [0, -0.044, 0.012], [0, -0.087, 0.030], [0, -0.127, 0.054]];
      for (let i = 0; i < 4; i++) addBox(0.025, 0.052, 0.060, mats.polymer, magOffsets[i][0], magOffsets[i][1], magOffsets[i][2], magAngles[i], 0, 0, magGroup);
      addBox(0.029, 0.010, 0.066, mats.darkMetal, 0, -0.151, 0.067, -0.47, 0, 0, magGroup);
      addBox(0.018, 0.007, 0.036, mats.brass, 0, 0.028, -0.002, 0, 0, 0, magGroup);
      gunPivot.add(magGroup);
      parts.mag = magGroup;
      parts.magBasePos.copy(magGroup.position);

      // Handguard, rails, AFG, barrel & muzzle brake
      addBox(0.042, 0.036, 0.182, mats.polymer, 0, 0.024, 0.292);
      addBox(0.036, 0.022, 0.172, mats.polymer, 0, 0.054, 0.288);
      addBox(0.021, 0.005, 0.166, mats.darkMetal, 0, 0.067, 0.288);
      addBox(0.021, 0.005, 0.166, mats.darkMetal, 0, 0.003, 0.290);
      addBox(0.005, 0.014, 0.124, mats.darkMetal, 0.023, 0.028, 0.300);
      addBox(0.005, 0.014, 0.124, mats.darkMetal, -0.023, 0.028, 0.300);
      for (let i = 0; i < 3; i++) add(toothGeo.clone(), mats.darkMetal, 0, 0.0705, 0.224 + i * 0.052);
      for (let i = 0; i < 2; i++) add(toothGeo.clone(), mats.darkMetal, 0, -0.0005, 0.236 + i * 0.095);
      addBox(0.024, 0.012, 0.092, mats.darkMetal, 0, -0.005, 0.302);
      add(makeProfile([[-0.044, 0.000], [0.046, 0.000], [0.040, -0.022], [0.018, -0.032], [-0.038, -0.008]], 0.022, 0.001), mats.polymer, 0, -0.010, 0.302);

      addCyl(0.0082, 0.0092, 0.340, 12, mats.darkMetal, 0, 0.032, 0.370, Math.PI * 0.5);
      addCyl(0.0074, 0.0074, 0.215, 10, mats.gunmetal, 0, 0.059, 0.308, Math.PI * 0.5);
      addBox(0.021, 0.044, 0.030, mats.darkMetal, 0, 0.046, 0.415);
      addCyl(0.0024, 0.0024, 0.290, 8, mats.gunmetal, 0, 0.016, 0.355, Math.PI * 0.5);
      addCyl(0.0125, 0.0115, 0.060, 12, mats.darkMetal, 0, 0.032, 0.570, Math.PI * 0.5);
      addCyl(0.0132, 0.0132, 0.012, 12, mats.accent, 0, 0.032, 0.556, Math.PI * 0.5);

      // Front sight post
      addBox(0.018, 0.026, 0.022, mats.darkMetal, 0, 0.045, 0.506);
      addBox(0.0035, 0.011, 0.014, mats.darkMetal, 0.0082, 0.061, 0.506);
      addBox(0.0035, 0.011, 0.014, mats.darkMetal, -0.0082, 0.061, 0.506);
      addCyl(0.0020, 0.0020, 0.008, 8, mats.emissive, 0, 0.060, 0.506);

      // Grip & Stock
      add(makeProfile([[-0.026, 0.004], [0.014, 0.004], [0.002, -0.042], [-0.014, -0.096], [-0.046, -0.092], [-0.032, -0.040]], 0.027, 0.002), mats.polymer, 0, 0, 0);
      addBox(0.029, 0.068, 0.014, mats.rubber, 0, -0.052, -0.032, -0.26);
      addBox(0.030, 0.034, 0.032, mats.darkMetal, 0, 0.028, -0.056);
      addCyl(0.0135, 0.0135, 0.190, 12, mats.gunmetal, 0, 0.032, -0.158, Math.PI * 0.5);
      add(makeProfile([[-0.265, 0.048], [-0.145, 0.044], [-0.130, 0.016], [-0.195, -0.026], [-0.265, -0.056]], 0.032, 0.0015), mats.polymer, 0, 0, 0);
      addBox(0.016, 0.012, 0.052, mats.darkMetal, 0, -0.014, -0.190, 0.25);
      addBox(0.035, 0.112, 0.016, mats.rubber, 0, -0.004, -0.272);

      parts.rightHand = this._buildRightHand(g, 0.004, -0.042, 0.022, -0.26);
      parts.leftHand = this._buildLeftHand(g, -0.022, -0.014, -0.31, 0.24, true);
      ejectPort.position.set(-0.028, 0.041, 0.118);
      muzzleLocal = [0, 0.032, 0.605];
      mzScale = 1.05;

    } else if (idx === 1) {
      // ==================== 02: M8-BREACHER (REPARADA: rotateY(-PI/2) en perfil y guardamonte) ====================
      gunScale = 1.04;
      const barrelY = 0.046, magY = 0.015;

      // Receiver (FIX: makeProfile uses rotateY(-PI/2) so stock faces -Z, barrel faces +Z!)
      add(makeProfile([[-0.040, 0.002], [0.168, 0.002], [0.172, 0.056], [0.160, 0.068], [-0.028, 0.068], [-0.044, 0.056]], 0.040, 0.003), mats.receiver, 0, 0, 0);
      // Animated bolt inside ejection port
      const boltGrp = new THREE.Group();
      boltGrp.position.set(0.020, 0.043, 0.055);
      addBox(0.008, 0.024, 0.072, mats.darkMetal, 0, 0, 0.003, 0, 0, 0, boltGrp);
      addBox(0.006, 0.020, 0.060, mats.gunmetal, 0.001, 0, 0, 0, 0, 0, boltGrp);
      addBox(0.005, 0.005, 0.022, mats.accent, 0.004, 0.002, 0.019, 0, 0, 0, boltGrp);
      gunPivot.add(boltGrp);
      parts.bolt = boltGrp;
      parts.boltBaseZ = 0.055;

      const pinGeo = new THREE.CylinderGeometry(0.0032, 0.0032, 0.048, 8); pinGeo.rotateZ(Math.PI * 0.5);
      add(pinGeo, mats.darkMetal, 0, 0.018, 0.004);
      add(pinGeo.clone(), mats.darkMetal, 0, 0.020, 0.056);

      // Top rail + optic mount
      addBox(0.021, 0.007, 0.156, mats.darkMetal, 0, 0.073, 0.082);
      const toothGeo = new THREE.BoxGeometry(0.021, 0.0045, 0.011);
      for (let i = 0; i < 6; i++) add(toothGeo.clone(), mats.darkMetal, 0, 0.0785, 0.022 + i * 0.024);
      makeOpticMount(gunPivot, 0, 0.0808, 0.082);

      // Front sight fixed at muzzle (now properly at z = +0.474!)
      add(makeProfile([[0.458, 0.054], [0.486, 0.054], [0.484, 0.068], [0.474, 0.072], [0.464, 0.067]], 0.010, 0.001), mats.darkMetal, 0, 0, 0);
      addCyl(0.0015, 0.0015, 0.008, 8, mats.emissive, 0, 0.069, 0.474, Math.PI * 0.5);

      // Barrel, heat shield & breacher teeth
      addCyl(0.013, 0.014, 0.345, 14, mats.gunmetal, 0, barrelY, 0.332, Math.PI * 0.5);
      addCyl(0.018, 0.018, 0.022, 12, mats.darkMetal, 0, barrelY, 0.175, Math.PI * 0.5);
      const hsShape = new THREE.Shape();
      hsShape.absarc(0, 0, 0.0168, 0.15, Math.PI - 0.15, false);
      hsShape.absarc(0, 0, 0.0142, Math.PI - 0.15, 0.15, true);
      hsShape.closePath();
      const hsGeo = new THREE.ExtrudeGeometry(hsShape, { depth: 0.240, bevelEnabled: false, curveSegments: 10 });
      hsGeo.translate(0, 0, -0.120);
      add(hsGeo, mats.darkMetal, 0, barrelY, 0.305);

      addCyl(0.0165, 0.016, 0.044, 12, mats.darkMetal, 0, barrelY, 0.517, Math.PI * 0.5);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
        addBox(0.005, 0.005, 0.014, mats.gunmetal, Math.cos(a) * 0.014, barrelY + Math.sin(a) * 0.014, 0.543, 0, 0, a);
      }

      // Magazine tube + barrel clamp
      addCyl(0.0122, 0.0122, 0.295, 12, mats.gunmetal, 0, magY, 0.308, Math.PI * 0.5);
      addCyl(0.0145, 0.0145, 0.026, 12, mats.darkMetal, 0, magY, 0.466, Math.PI * 0.5);
      const clampShape = new THREE.Shape();
      clampShape.moveTo(-0.017, 0); clampShape.lineTo(0.017, 0); clampShape.lineTo(0.019, 0.031);
      clampShape.lineTo(0.017, 0.062); clampShape.lineTo(-0.017, 0.062); clampShape.lineTo(-0.019, 0.031); clampShape.closePath();
      const clampGeo = new THREE.ExtrudeGeometry(clampShape, { depth: 0.018, bevelEnabled: false });
      clampGeo.translate(0, 0, -0.009);
      add(clampGeo, mats.darkMetal, 0, 0.001, 0.436);
      addCyl(0.0038, 0.0038, 0.042, 8, mats.gunmetal, 0, 0.031, 0.436, 0, 0, Math.PI * 0.5);

      // Animated Pump Slide
      const pumpGroup = new THREE.Group();
      addCyl(0.022, 0.022, 0.148, 12, mats.polymer, 0, magY, 0.335, Math.PI * 0.5, 0, 0, pumpGroup);
      addCyl(0.024, 0.024, 0.014, 12, mats.darkMetal, 0, magY, 0.408, Math.PI * 0.5, 0, 0, pumpGroup);
      for (let i = 0; i < 4; i++) addCyl(0.0242, 0.0242, 0.012, 12, mats.rubber, 0, magY, 0.282 + i * 0.028, Math.PI * 0.5, 0, 0, pumpGroup);
      addBox(0.0035, 0.0085, 0.130, mats.gunmetal, -0.018, 0.022, 0.212, 0, 0, 0, pumpGroup);
      addBox(0.0035, 0.0085, 0.130, mats.gunmetal, 0.018, 0.022, 0.212, 0, 0, 0, pumpGroup);
      gunPivot.add(pumpGroup);
      parts.pump = pumpGroup;
      parts.pumpBaseZ = 0;

      // Side saddle with 5 red 12ga shells
      addBox(0.007, 0.044, 0.118, mats.polymer, -0.024, 0.036, 0.056);
      for (let i = 0; i < 5; i++) {
        const sz = 0.012 + i * 0.022;
        addCyl(0.0092, 0.0092, 0.048, 10, m.shellRed, -0.034, 0.044, sz);
        addCyl(0.0098, 0.0098, 0.015, 10, mats.brass, -0.034, 0.015, sz);
      }

      // Grip, Guard (FIX: rotateY(-PI/2)!), Trigger & Stock (properly behind at -Z!)
      add(makeProfile([[-0.012, 0.006], [0.014, 0.006], [0.004, -0.052], [-0.012, -0.105], [-0.046, -0.098], [-0.032, -0.042], [-0.040, 0.006]], 0.028, 0.003), mats.rubber, 0, 0, 0);
      const guardShape = new THREE.Shape();
      guardShape.moveTo(0.006, 0.004); guardShape.lineTo(0.068, 0.004); guardShape.lineTo(0.064, -0.028); guardShape.lineTo(0.008, -0.028); guardShape.closePath();
      const guardHole = new THREE.Path();
      guardHole.moveTo(0.014, 0); guardHole.lineTo(0.060, 0); guardHole.lineTo(0.057, -0.021); guardHole.lineTo(0.016, -0.021); guardHole.closePath();
      guardShape.holes.push(guardHole);
      const guardGeo = new THREE.ExtrudeGeometry(guardShape, { depth: 0.014, bevelEnabled: false });
      guardGeo.translate(0, 0, -0.007);
      guardGeo.rotateY(-Math.PI * 0.5);
      add(guardGeo, mats.darkMetal, 0, 0, 0);
      add(makeProfile([[0.030, 0.002], [0.036, 0.002], [0.033, -0.014], [0.026, -0.022], [0.022, -0.020], [0.027, -0.012]], 0.006, 0.0005), mats.accent, 0, 0, 0);
      addCyl(0.0042, 0.0042, 0.028, 8, mats.accent, 0, -0.012, 0.058, 0, 0, Math.PI * 0.5);

      add(makeProfile([[-0.040, 0.054], [-0.040, 0.004], [-0.088, 0.002], [-0.145, -0.014], [-0.258, -0.064], [-0.264, 0.044], [-0.115, 0.050]], 0.032, 0.003), mats.polymer, 0, 0, 0);
      addBox(0.030, 0.012, 0.110, mats.rubber, 0, 0.051, -0.185, 0.04);
      add(makeProfile([[-0.260, -0.068], [-0.288, -0.066], [-0.290, 0.046], [-0.262, 0.046]], 0.038, 0.003), mats.rubber, 0, 0, 0);

      // Reload shell animated in shotgun reload
      const rs = new THREE.Group();
      addCyl(0.011, 0.011, 0.056, 10, m.shellRed, 0, 0, 0, Math.PI * 0.5, 0, 0, rs);
      addCyl(0.0115, 0.0115, 0.016, 10, mats.brass, 0, 0, -0.024, Math.PI * 0.5, 0, 0, rs);
      rs.position.set(0, -0.09, -0.04);
      rs.visible = false;
      rs.userData.noBatch = true;
      g.add(rs);
      parts.reloadShell = rs;

      parts.rightHand = this._buildRightHand(g, 0.004, -0.042, 0.024, -0.26);
      parts.leftHand = this._buildLeftHand(g, -0.022, -0.010, -0.34, 0.22, true);
      ejectPort.position.set(-0.026, 0.043, 0.055);
      muzzleLocal = [0, barrelY, 0.555];
      mzScale = 1.4;

    } else if (idx === 2) {
      // ==================== 03: K9-PULSE (arsenal_9_armas_3d.zip) ====================
      gunScale = 1.08;
      const boreY = 0.048, recRearZ = -0.105, recFrontZ = 0.165;

      add(makeProfile([[recRearZ, 0.008], [recRearZ, 0.068], [-0.088, 0.078], [0.145, 0.078], [recFrontZ, 0.068], [recFrontZ, 0.016], [0.125, 0.008], [0.080, 0.004], [0.040, 0.004], [0.020, 0.008]], 0.036, 0.003), mats.receiver, 0, 0, 0);
      add(makeProfile([[-0.078, 0.010], [-0.068, -0.006], [0.010, -0.006], [0.046, -0.010], [0.098, -0.010], [0.120, 0.010]], 0.030, 0.002), mats.polymer, 0, 0, 0);

      for (const sx of [-1, 1]) {
        addBox(0.005, 0.032, 0.195, mats.darkMetal, sx * 0.0215, 0.044, 0.025);
        addBox(0.006, 0.006, 0.142, mats.accent, sx * 0.023, 0.044, 0.038);
      }
      // Dynamic LED ammo strip on shooter's visible left side (+X in gunPivot -> -X in FPS)
      const ammoBar = addBox(0.004, 0.006, 0.130, m.ammoBar, 0.026, 0.044, 0.038);
      ammoBar.userData.noBatch = true;
      parts.ammoBar = ammoBar;

      // Bolt handle
      const boltGrp = new THREE.Group();
      boltGrp.position.set(-0.021, 0.058, 0.072);
      addBox(0.010, 0.014, 0.048, mats.gunmetal, 0, 0, 0, 0, 0, 0, boltGrp);
      addCyl(0.0045, 0.0045, 0.020, 8, mats.accent, -0.012, 0.001, 0.012, 0, 0, Math.PI * 0.5, boltGrp);
      gunPivot.add(boltGrp);
      parts.bolt = boltGrp;
      parts.boltBaseZ = 0.072;
      addBox(0.006, 0.016, 0.056, mats.gunmetal, 0.020, 0.056, 0.068);

      // Grip, trigger guard & trigger
      add(makeProfile([[-0.066, -0.002], [-0.020, -0.002], [-0.042, -0.098], [-0.088, -0.094]], 0.026, 0.0025), mats.polymer, 0, 0, 0);
      add(makeProfile([[-0.067, -0.018], [-0.032, -0.018], [-0.046, -0.084], [-0.082, -0.081]], 0.0285, 0.0015), mats.rubber, 0, 0, 0);
      add(makeProfile([[-0.028, -0.006], [-0.028, -0.032], [0.036, -0.032], [0.046, -0.008], [0.038, -0.008], [0.031, -0.026], [-0.021, -0.026], [-0.021, -0.006]], 0.010, 0.001), mats.darkMetal, 0, 0, 0);
      addBox(0.006, 0.021, 0.008, mats.accent, 0, -0.015, 0.008, -0.22);

      // Front shroud & integral suppressor
      addBox(0.042, 0.048, 0.128, mats.receiver, 0, 0.046, 0.226);
      for (const sx of [-1, 1]) {
        addBox(0.004, 0.010, 0.034, mats.darkMetal, sx * 0.0205, 0.046, 0.200);
        addBox(0.004, 0.010, 0.034, mats.darkMetal, sx * 0.0205, 0.046, 0.252);
      }
      addCyl(0.022, 0.024, 0.018, 12, mats.darkMetal, 0, boreY, 0.292, Math.PI * 0.5);
      addCyl(0.0175, 0.0175, 0.145, 14, mats.gunmetal, 0, boreY, 0.290, Math.PI * 0.5);
      for (const z of [0.312, 0.326, 0.340]) addCyl(0.0215, 0.0215, 0.006, 12, mats.accent, 0, boreY, z, Math.PI * 0.5);
      addCyl(0.0185, 0.0175, 0.014, 12, mats.darkMetal, 0, boreY, 0.359, Math.PI * 0.5);

      // Top rail + optic mount
      addBox(0.022, 0.006, 0.340, mats.darkMetal, 0, 0.081, 0.095);
      for (let i = 0; i < 10; i++) addBox(0.022, 0.004, 0.008, mats.darkMetal, 0, 0.085, -0.055 + i * 0.033);
      makeOpticMount(gunPivot, 0, 0.0865, 0.048);

      // Angled foregrip + translucent mag
      add(makeProfile([[0.175, 0.022], [0.256, 0.022], [0.244, 0.002], [0.214, -0.010], [0.178, -0.002]], 0.024, 0.0015), mats.polymer, 0, 0, 0);
      addBox(0.026, 0.005, 0.044, mats.rubber, 0, -0.005, 0.212, 0.24);

      const magGroup = new THREE.Group();
      magGroup.position.set(0, -0.006, 0.072);
      magGroup.rotation.x = 0.17;
      addBox(0.023, 0.175, 0.036, mats.polymer, 0, -0.088, 0, 0, 0, 0, magGroup);
      addBox(0.025, 0.072, 0.008, mats.lens, 0, -0.078, 0.005, 0, 0, 0, magGroup);
      addBox(0.018, 0.062, 0.006, mats.brass, 0, -0.078, 0.005, 0, 0, 0, magGroup);
      addBox(0.028, 0.016, 0.044, mats.rubber, 0, -0.176, 0.002, 0, 0, 0, magGroup);
      gunPivot.add(magGroup);
      parts.mag = magGroup;
      parts.magBasePos.copy(magGroup.position);

      // Telescoping PDW stock
      addBox(0.042, 0.062, 0.018, mats.darkMetal, 0, 0.042, -0.112);
      addCyl(0.0045, 0.0045, 0.135, 8, mats.gunmetal, -0.0195, 0.048, -0.178, Math.PI * 0.5);
      addCyl(0.0045, 0.0045, 0.135, 8, mats.gunmetal, 0.0195, 0.048, -0.178, Math.PI * 0.5);
      addBox(0.040, 0.088, 0.014, mats.darkMetal, 0, 0.028, -0.238);
      addBox(0.042, 0.094, 0.016, mats.rubber, 0, 0.028, -0.249);

      parts.rightHand = this._buildRightHand(g, 0.004, -0.046, 0.056, -0.26);
      parts.leftHand = this._buildLeftHand(g, -0.022, -0.012, -0.23, 0.25, true);
      ejectPort.position.set(-0.026, 0.058, 0.072);
      muzzleLocal = [0, boreY, 0.370];
      mzScale = 0.72;

    } else if (idx === 3) {
      // ==================== 04: SR-90 (REPARADA: gripGeo rotateY(-PI/2)) ====================
      gunScale = 1.0;
      const boreY = 0.088;

      addBox(0.044, 0.036, 0.31, mats.receiver, 0, 0.056, 0.055);
      addBox(0.046, 0.028, 0.104, mats.receiver, 0, 0.040, 0.118);
      addCyl(0.022, 0.022, 0.25, 14, mats.gunmetal, 0, boreY, 0.08, Math.PI * 0.5);
      addBox(0.030, 0.026, 0.24, mats.gunmetal, 0, boreY + 0.010, 0.08);
      addBox(0.006, 0.019, 0.095, mats.darkMetal, 0.020, boreY + 0.001, 0.095);
      addCyl(0.024, 0.025, 0.038, 12, mats.darkMetal, 0, boreY, 0.205, Math.PI * 0.5);
      addBox(0.008, 0.012, 0.022, mats.accent, -0.025, 0.068, -0.032);
      addBox(0.008, 0.010, 0.028, mats.darkMetal, 0.024, 0.056, -0.002);

      // FIX: gripGeo rotated -PI/2 so it rakes backward instead of forward into the trigger!
      const gripShape = new THREE.Shape();
      gripShape.moveTo(0.016, 0.044); gripShape.lineTo(-0.018, 0.044); gripShape.lineTo(-0.046, -0.068);
      gripShape.lineTo(-0.014, -0.074); gripShape.lineTo(0.010, -0.010); gripShape.lineTo(0.022, 0.032); gripShape.closePath();
      const gripGeo = new THREE.ExtrudeGeometry(gripShape, { depth: 0.028, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 1 });
      gripGeo.translate(0, 0, -0.014);
      gripGeo.rotateY(-Math.PI * 0.5);
      add(gripGeo, mats.polymer, 0, 0, 0.002);
      addBox(0.036, 0.070, 0.022, mats.rubber, 0, -0.024, -0.020, -0.26);

      addBox(0.016, 0.006, 0.066, mats.darkMetal, 0, 0.012, 0.032);
      addBox(0.016, 0.030, 0.006, mats.darkMetal, 0, 0.026, 0.064);
      addBox(0.006, 0.022, 0.007, mats.darkMetal, 0, 0.028, 0.024, 0.22);

      // Detachable .338 mag
      const magGroup = new THREE.Group();
      magGroup.position.set(0, -0.014, 0.118);
      addBox(0.036, 0.104, 0.092, mats.polymer, 0, 0, 0, 0, 0, 0, magGroup);
      addBox(0.039, 0.014, 0.094, mats.darkMetal, 0, 0.008, 0, 0, 0, 0, magGroup);
      addBox(0.041, 0.010, 0.098, mats.rubber, 0, -0.054, 0, 0, 0, 0, magGroup);
      gunPivot.add(magGroup);
      parts.mag = magGroup;
      parts.magBasePos.copy(magGroup.position);

      // Octagonal M-LOK handguard with bore cutout
      const hgShape = new THREE.Shape();
      hgShape.moveTo(-0.018, 0.026); hgShape.lineTo(0.018, 0.026); hgShape.lineTo(0.027, 0.014); hgShape.lineTo(0.027, -0.018);
      hgShape.lineTo(0.017, -0.029); hgShape.lineTo(-0.017, -0.029); hgShape.lineTo(-0.027, -0.018); hgShape.lineTo(-0.027, 0.014); hgShape.closePath();
      const hgHole = new THREE.Path(); hgHole.absarc(0, 0, 0.0185, 0, Math.PI * 2, true); hgShape.holes.push(hgHole);
      add(new THREE.ExtrudeGeometry(hgShape, { depth: 0.36, bevelEnabled: false }), mats.receiver, 0, boreY, 0.21);
      addBox(0.030, 0.006, 0.35, mats.darkMetal, 0, boreY - 0.030, 0.388);
      for (let i = 0; i < 4; i++) {
        const mz = 0.265 + i * 0.072;
        addBox(0.004, 0.008, 0.036, mats.darkMetal, -0.0275, boreY - 0.002, mz);
        addBox(0.004, 0.008, 0.036, mats.darkMetal, 0.0275, boreY - 0.002, mz);
      }

      // Full top rail + dynamic optic mount (replaces placeholder scope)
      addBox(0.022, 0.007, 0.60, mats.darkMetal, 0, boreY + 0.0285, 0.265);
      for (let i = 0; i < 14; i++) addBox(0.022, 0.005, 0.009, mats.darkMetal, 0, boreY + 0.0335, -0.02 + i * 0.043);
      makeOpticMount(gunPivot, 0, boreY + 0.036, 0.125);

      // Heavy fluted barrel & muzzle brake
      addCyl(0.017, 0.015, 0.11, 12, mats.darkMetal, 0, boreY, 0.255, Math.PI * 0.5);
      addCyl(0.0128, 0.0145, 0.43, 14, mats.gunmetal, 0, boreY, 0.515, Math.PI * 0.5);
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + Math.PI / 4;
        addBox(0.004, 0.004, 0.36, mats.darkMetal, Math.cos(a) * 0.0132, boreY + Math.sin(a) * 0.0132, 0.50, 0, 0, a);
      }
      addCyl(0.018, 0.015, 0.022, 12, mats.darkMetal, 0, boreY, 0.728, Math.PI * 0.5);
      addBox(0.038, 0.008, 0.088, mats.gunmetal, 0, boreY + 0.019, 0.776);
      addBox(0.038, 0.008, 0.088, mats.gunmetal, 0, boreY - 0.019, 0.776);
      for (let i = 0; i < 4; i++) addBox(0.040, 0.034, 0.008, mats.darkMetal, 0, boreY, 0.738 + i * 0.025);

      // Bolt action with pivoting boltHandle
      const boltGroup = new THREE.Group();
      boltGroup.position.set(0, boreY, 0.040);
      addCyl(0.0115, 0.0115, 0.14, 12, mats.gunmetal, 0, 0, 0.010, Math.PI * 0.5, 0, 0, boltGroup);
      addCyl(0.0128, 0.0128, 0.014, 12, mats.brass, 0, 0, 0.068, Math.PI * 0.5, 0, 0, boltGroup);
      addCyl(0.0155, 0.0135, 0.028, 12, mats.darkMetal, 0, 0, -0.062, Math.PI * 0.5, 0, 0, boltGroup);
      const boltHandle = new THREE.Group();
      boltHandle.position.set(0, 0, -0.048);
      addBox(0.044, 0.009, 0.011, mats.darkMetal, 0.028, -0.008, 0, 0, -0.18, -0.45, boltHandle);
      addCyl(0.010, 0.0085, 0.036, 10, mats.polymer, 0.050, -0.022, -0.004, 0, 0, 0.28, boltHandle);
      boltGroup.add(boltHandle);
      gunPivot.add(boltGroup);
      parts.bolt = boltGroup;
      parts.boltBaseZ = 0.040;
      parts.boltHandle = boltHandle;

      // Folding bipod
      addBox(0.042, 0.016, 0.046, mats.darkMetal, 0, boreY - 0.038, 0.505);
      addBox(0.056, 0.014, 0.022, mats.darkMetal, 0, boreY - 0.048, 0.505);
      for (const side of [-1, 1]) {
        const leg = new THREE.Group();
        leg.position.set(side * 0.026, boreY - 0.048, 0.505);
        leg.rotation.set(-0.56, 0, side * 0.30);
        addCyl(0.0065, 0.0065, 0.12, 8, mats.gunmetal, 0, -0.058, 0, 0, 0, 0, leg);
        addCyl(0.0048, 0.0048, 0.11, 8, mats.darkMetal, 0, -0.145, 0, 0, 0, 0, leg);
        addCyl(0.011, 0.014, 0.012, 10, mats.rubber, 0, -0.200, 0, 0.56, 0, -side * 0.30, leg);
        gunPivot.add(leg);
      }

      // Precision adjustable stock + cheek rest + monopod
      addBox(0.042, 0.052, 0.046, mats.darkMetal, 0, 0.062, -0.120);
      addBox(0.028, 0.020, 0.215, mats.receiver, 0, 0.070, -0.242);
      addBox(0.024, 0.016, 0.220, mats.receiver, 0, 0.018, -0.240, 0.22);
      addBox(0.030, 0.106, 0.020, mats.darkMetal, 0, 0.032, -0.344);
      addBox(0.034, 0.116, 0.016, mats.rubber, 0, 0.032, -0.360);
      addCyl(0.0035, 0.0035, 0.026, 8, mats.darkMetal, 0, 0.088, -0.205);
      addCyl(0.0035, 0.0035, 0.026, 8, mats.darkMetal, 0, 0.088, -0.275);
      addBox(0.036, 0.016, 0.118, mats.polymer, 0, 0.104, -0.240);
      addCyl(0.0085, 0.0085, 0.048, 8, mats.darkMetal, 0, -0.024, -0.312);
      addCyl(0.011, 0.013, 0.012, 8, mats.rubber, 0, -0.050, -0.312);

      parts.rightHand = this._buildRightHand(g, 0.004, -0.020, 0.024, -0.26);
      parts.leftHand = this._buildLeftHand(g, -0.024, 0.040, -0.33, 0.24, true);
      ejectPort.position.set(-0.028, boreY + 0.002, 0.095);
      muzzleLocal = [0, boreY, 0.825];
      mzScale = 1.32;

    } else if (idx === 4) {
      // ==================== 05: M249-VALKYRIE (REPARADA: tgGeo rotateY(-PI/2) + heatShield arriba) ====================
      gunScale = 0.96;
      const barrelY = 0.066;

      addBox(0.072, 0.058, 0.320, mats.receiver, 0, 0.049, 0.040);
      addBox(0.048, 0.032, 0.175, mats.darkMetal, 0, 0.006, -0.025);
      addCyl(0.007, 0.007, 0.072, 8, mats.darkMetal, 0, 0.084, 0.164, 0, 0, Math.PI * 0.5);
      addBox(0.042, 0.014, 0.022, mats.accent, 0, 0.088, -0.088);
      addBox(0.008, 0.024, 0.078, mats.darkMetal, 0.038, 0.048, 0.055);

      // Hinged Top Cover (rail + optic move together on reload!)
      const topCover = new THREE.Group();
      topCover.position.set(0, 0.084, 0.164);
      addBox(0.068, 0.018, 0.240, mats.gunmetal, 0, 0.003, -0.124, 0, 0, 0, topCover);
      addBox(0.022, 0.006, 0.215, mats.darkMetal, 0, 0.015, -0.124, 0, 0, 0, topCover);
      for (let i = 0; i < 5; i++) addBox(0.023, 0.004, 0.011, mats.gunmetal, 0, 0.019, -0.212 + i * 0.044, 0, 0, 0, topCover);
      makeOpticMount(topCover, 0, 0.021, -0.130);
      parts.opticMountY = 0.084 + 0.021;
      gunPivot.add(topCover);
      parts.topCover = topCover;

      // FIX: Trigger guard rotated -PI/2 around Y so it surrounds the trigger at +Z!
      const tgShape = new THREE.Shape();
      tgShape.moveTo(-0.012, -0.008); tgShape.lineTo(0.048, -0.008); tgShape.lineTo(0.048, -0.016);
      tgShape.lineTo(0.042, -0.044); tgShape.lineTo(-0.006, -0.044); tgShape.lineTo(-0.012, -0.016); tgShape.closePath();
      const tgHole = new THREE.Path();
      tgHole.moveTo(-0.003, -0.014); tgHole.lineTo(0.037, -0.014); tgHole.lineTo(0.034, -0.037); tgHole.lineTo(0.001, -0.037); tgHole.closePath();
      tgShape.holes.push(tgHole);
      const tgGeo = new THREE.ExtrudeGeometry(tgShape, { depth: 0.012, bevelEnabled: false });
      tgGeo.translate(0, 0, -0.006);
      tgGeo.rotateY(-Math.PI * 0.5);
      add(tgGeo, mats.darkMetal, 0, 0, 0);

      addBox(0.032, 0.102, 0.044, mats.polymer, 0, -0.058, -0.014, 0.24);
      addBox(0.007, 0.024, 0.008, mats.accent, 0, -0.024, 0.024, 0.22);

      const boltGrp = new THREE.Group();
      boltGrp.position.set(0.042, 0.046, 0.035);
      addBox(0.014, 0.014, 0.036, mats.gunmetal, 0, 0, 0, 0, 0, 0, boltGrp);
      addCyl(0.009, 0.009, 0.028, 10, mats.rubber, 0.016, 0, 0, 0, 0, Math.PI * 0.5, boltGrp);
      gunPivot.add(boltGrp);
      parts.bolt = boltGrp;
      parts.boltBaseZ = 0.035;

      // Barrel, gas tube & FIXED top heat shield (rotateX(-PI/2) puts arc ON TOP of barrel!)
      addCyl(0.011, 0.0125, 0.405, 14, mats.gunmetal, 0, barrelY, 0.380, Math.PI * 0.5);
      addCyl(0.020, 0.020, 0.032, 12, mats.darkMetal, 0, barrelY, 0.212, Math.PI * 0.5);
      addCyl(0.0085, 0.0085, 0.255, 10, mats.darkMetal, 0, 0.036, 0.315, Math.PI * 0.5);
      const shieldGeo = new THREE.CylinderGeometry(0.0225, 0.0225, 0.195, 12, 1, true, -Math.PI * 0.62, Math.PI * 1.24);
      shieldGeo.rotateX(-Math.PI * 0.5);
      add(shieldGeo, mats.darkMetal, 0, barrelY + 0.003, 0.315);
      const heatRibGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.012, 12, 1, true, -Math.PI * 0.65, Math.PI * 1.3);
      heatRibGeo.rotateX(-Math.PI * 0.5);
      add(heatRibGeo, mats.gunmetal, 0, barrelY + 0.003, 0.275);
      add(heatRibGeo.clone(), mats.gunmetal, 0, barrelY + 0.003, 0.355);

      addBox(0.026, 0.056, 0.034, mats.darkMetal, 0, 0.056, 0.440);
      addBox(0.018, 0.036, 0.014, mats.gunmetal, 0, 0.100, 0.440);
      addCyl(0.007, 0.007, 0.028, 8, mats.accent, 0, 0.036, 0.464, Math.PI * 0.5);
      addCyl(0.014, 0.013, 0.048, 12, mats.darkMetal, 0, barrelY, 0.602, Math.PI * 0.5);
      addCyl(0.0155, 0.0155, 0.008, 12, mats.gunmetal, 0, barrelY, 0.621, Math.PI * 0.5);
      // Carry handle
      addCyl(0.0045, 0.0045, 0.088, 8, mats.gunmetal, 0.032, 0.104, 0.232, 0, 0, -0.68);
      addCyl(0.011, 0.011, 0.095, 10, mats.polymer, 0.058, 0.132, 0.192, Math.PI * 0.5);

      // Handguard & folded bipod
      addBox(0.056, 0.034, 0.200, mats.polymer, 0, 0.022, 0.295);
      addBox(0.022, 0.008, 0.165, mats.darkMetal, 0, 0.003, 0.295);
      addBox(0.044, 0.018, 0.024, mats.darkMetal, 0, 0.008, 0.392);
      for (const sx of [-0.028, 0.028]) {
        addCyl(0.0055, 0.0055, 0.175, 8, mats.gunmetal, sx, -0.002, 0.298, Math.PI * 0.5);
        addBox(0.018, 0.016, 0.024, mats.rubber, sx, -0.004, 0.204);
      }

      // Ammo box + brass belt grouped for reload animation
      const magGroup = new THREE.Group();
      magGroup.position.set(-0.010, -0.072, 0.112);
      addBox(0.098, 0.120, 0.112, mats.polymer, 0, 0, 0, 0, 0, 0, magGroup);
      addBox(0.104, 0.016, 0.092, mats.accent, 0, -0.018, 0, 0, 0, 0, magGroup);
      addBox(0.052, 0.024, 0.088, mats.darkMetal, 0, 0.070, 0, 0, 0, 0, magGroup);
      for (let i = 0; i < 6; i++) {
        const t = i / 5;
        const cx = -0.046 + Math.sin(t * Math.PI * 0.5) * 0.022;
        const cy = 0.076 + t * 0.068;
        const tiltZ = 0.28 - t * 0.55;
        addCyl(0.0046, 0.0049, 0.044, 8, mats.brass, cx, cy, 0, Math.PI * 0.5, 0, tiltZ, magGroup);
      }
      gunPivot.add(magGroup);
      parts.mag = magGroup;
      parts.magBasePos.copy(magGroup.position);

      // Para skeleton stock
      addBox(0.052, 0.062, 0.024, mats.darkMetal, 0, 0.042, -0.130);
      addCyl(0.0085, 0.0085, 0.195, 10, mats.gunmetal, 0, 0.062, -0.232, Math.PI * 0.5);
      addCyl(0.0085, 0.0085, 0.195, 10, mats.gunmetal, 0, 0.012, -0.232, Math.PI * 0.5);
      addBox(0.028, 0.088, 0.018, mats.darkMetal, 0, 0.034, -0.326);
      addBox(0.036, 0.018, 0.112, mats.polymer, 0, 0.076, -0.228);
      addBox(0.038, 0.106, 0.016, mats.rubber, 0, 0.030, -0.340);

      parts.rightHand = this._buildRightHand(g, 0.004, -0.050, 0.018, -0.26);
      parts.leftHand = this._buildLeftHand(g, -0.028, 0.002, -0.29, 0.24, true);
      ejectPort.position.set(-0.042, 0.048, 0.055);
      muzzleLocal = [0, barrelY, 0.630];
      mzScale = 1.24;

    } else if (idx === 5) {
      // ==================== 06: MK14-EBR (arsenal_9_armas_3d.zip) ====================
      gunScale = 0.98;
      const muzzleY = 0.088;

      add(makeProfile([[-0.088, 0.018], [0.018, 0.018], [0.042, 0.024], [0.095, 0.024], [0.105, 0.012], [0.178, 0.012], [0.190, 0.026], [0.398, 0.026], [0.398, 0.074], [0.210, 0.074], [0.185, 0.070], [0.030, 0.070], [-0.022, 0.078], [-0.088, 0.078]], 0.044, 0.002), mats.receiver, 0, 0, 0);
      addBox(0.050, 0.046, 0.195, mats.gunmetal, 0, 0.053, 0.298);
      addBox(0.054, 0.010, 0.240, mats.darkMetal, 0, 0.045, 0.245);
      addBox(0.046, 0.028, 0.085, mats.darkMetal, 0, 0.025, 0.138);
      addBox(0.038, 0.042, 0.198, mats.gunmetal, 0, 0.092, 0.122);
      addBox(0.020, 0.020, 0.078, mats.darkMetal, 0.014, 0.096, 0.140);
      addBox(0.034, 0.014, 0.032, mats.darkMetal, 0, 0.114, 0.026);
      addCyl(0.003, 0.003, 0.050, 8, mats.brass, 0, 0.040, 0.195, 0, 0, Math.PI * 0.5);
      addCyl(0.003, 0.003, 0.050, 8, mats.brass, 0, 0.058, 0.042, 0, 0, Math.PI * 0.5);

      // Quad rails + dynamic optic mount
      addBox(0.024, 0.008, 0.360, mats.darkMetal, 0, 0.115, 0.212);
      addBox(0.022, 0.008, 0.175, mats.darkMetal, 0, 0.026, 0.305);
      addBox(0.008, 0.024, 0.175, mats.darkMetal, 0.028, 0.056, 0.305);
      addBox(0.008, 0.024, 0.175, mats.darkMetal, -0.028, 0.056, 0.305);
      for (let i = 0; i < 9; i++) addBox(0.022, 0.005, 0.010, mats.gunmetal, 0, 0.120, 0.050 + i * 0.040);
      for (let i = 0; i < 4; i++) {
        const tz = 0.240 + i * 0.042;
        addBox(0.005, 0.020, 0.010, mats.gunmetal, 0.034, 0.056, tz);
        addBox(0.005, 0.020, 0.010, mats.gunmetal, -0.034, 0.056, tz);
      }
      makeOpticMount(gunPivot, 0, 0.1225, 0.150);

      // Grip, guard & trigger
      add(makeProfile([[-0.014, 0.022], [0.018, 0.022], [0.012, -0.018], [-0.014, -0.095], [-0.052, -0.092], [-0.028, -0.010], [-0.032, 0.022]], 0.028, 0.003), mats.rubber, 0, 0, 0);
      addBox(0.028, 0.009, 0.038, mats.polymer, 0, -0.095, -0.033, 0.12);
      add(makeProfile([[0.016, 0.020], [0.072, 0.020], [0.078, -0.018], [0.020, -0.022], [0.012, -0.012], [0.024, -0.012], [0.024, -0.016], [0.070, -0.012], [0.066, 0.012], [0.016, 0.012]], 0.010, 0.001), mats.darkMetal, 0, 0, 0);
      addBox(0.006, 0.026, 0.008, mats.darkMetal, 0, 0.002, 0.040, 0.28);

      // Bolt group
      const boltGrp = new THREE.Group();
      boltGrp.position.set(0.018, 0.093, 0.145);
      addBox(0.012, 0.016, 0.072, mats.gunmetal, 0, 0, 0, 0, 0, 0, boltGrp);
      addBox(0.022, 0.009, 0.012, mats.darkMetal, 0.014, 0.002, 0.022, 0, 0, 0, boltGrp);
      addCyl(0.007, 0.006, 0.016, 10, mats.accent, 0.026, 0.002, 0.022, 0, 0, Math.PI * 0.5, boltGrp);
      addCyl(0.0045, 0.0045, 0.195, 8, mats.gunmetal, 0.006, -0.022, 0.115, Math.PI * 0.5, 0, 0, boltGrp);
      gunPivot.add(boltGrp);
      parts.bolt = boltGrp;
      parts.boltBaseZ = 0.145;

      // 7.62 magazine
      const magGroup = new THREE.Group();
      magGroup.position.set(0, -0.046, 0.142);
      addBox(0.026, 0.132, 0.070, mats.gunmetal, 0, 0, 0, 0, 0, 0, magGroup);
      addBox(0.029, 0.010, 0.074, mats.darkMetal, 0, -0.068, 0, 0, 0, 0, magGroup);
      for (const rz of [-0.018, 0.002, 0.020]) addBox(0.030, 0.098, 0.008, mats.darkMetal, 0, -0.006, rz, 0, 0, 0, magGroup);
      gunPivot.add(magGroup);
      parts.mag = magGroup;
      parts.magBasePos.copy(magGroup.position);

      // Barrel, gas block & slotted flash hider
      addCyl(0.0095, 0.0125, 0.425, 14, mats.darkMetal, 0, muzzleY, 0.402, Math.PI * 0.5);
      addCyl(0.0155, 0.0155, 0.030, 12, mats.gunmetal, 0, muzzleY, 0.215, Math.PI * 0.5);
      addCyl(0.0105, 0.0105, 0.165, 10, mats.gunmetal, 0, 0.058, 0.435, Math.PI * 0.5);
      addBox(0.024, 0.056, 0.034, mats.darkMetal, 0, 0.073, 0.492);
      addCyl(0.008, 0.008, 0.018, 8, mats.brass, 0, 0.058, 0.522, Math.PI * 0.5);
      addBox(0.032, 0.044, 0.024, mats.darkMetal, 0, 0.064, 0.388);
      addCyl(0.0125, 0.0110, 0.018, 12, mats.darkMetal, 0, muzzleY, 0.614, Math.PI * 0.5);
      addCyl(0.0130, 0.0130, 0.008, 12, mats.darkMetal, 0, muzzleY, 0.661, Math.PI * 0.5);
      addCyl(0.0065, 0.0065, 0.048, 10, mats.gunmetal, 0, muzzleY, 0.638, Math.PI * 0.5);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        addBox(0.004, 0.004, 0.048, mats.darkMetal, Math.cos(a) * 0.0105, muzzleY + Math.sin(a) * 0.0105, 0.638, 0, 0, a);
      }

      // EBR adjustable rod stock + cheek rest
      addBox(0.048, 0.058, 0.036, mats.darkMetal, 0, 0.049, -0.094);
      addCyl(0.006, 0.006, 0.245, 8, mats.gunmetal, 0.021, 0.052, -0.215, Math.PI * 0.5);
      addCyl(0.006, 0.006, 0.245, 8, mats.gunmetal, -0.021, 0.052, -0.215, Math.PI * 0.5);
      addBox(0.052, 0.016, 0.120, mats.darkMetal, 0, 0.052, -0.200);
      addCyl(0.005, 0.005, 0.044, 8, mats.gunmetal, 0, 0.076, -0.165);
      addCyl(0.005, 0.005, 0.044, 8, mats.gunmetal, 0, 0.076, -0.235);
      add(makeProfile([[-0.068, 0.088], [0.068, 0.088], [0.060, 0.106], [-0.058, 0.106]], 0.036, 0.003), mats.polymer, 0, 0, -0.200);
      addCyl(0.007, 0.007, 0.010, 8, mats.accent, 0.024, 0.052, -0.200, 0, 0, Math.PI * 0.5);
      addBox(0.044, 0.118, 0.020, mats.receiver, 0, 0.030, -0.333);
      addBox(0.046, 0.126, 0.016, mats.rubber, 0, 0.030, -0.347);

      parts.rightHand = this._buildRightHand(g, 0.004, -0.038, 0.022, -0.26);
      parts.leftHand = this._buildLeftHand(g, -0.024, 0.018, -0.29, 0.24, true);
      ejectPort.position.set(-0.026, 0.093, 0.145);
      muzzleLocal = [0, muzzleY, 0.670];
      mzScale = 1.18;

    } else if (idx === 6) {
      // ==================== 07: VKR-VECTOR (arsenal_9_armas_3d.zip) ====================
      gunScale = 1.08;
      const barrelY = 0.008;

      add(makeProfile([[-0.082, 0.030], [0.215, 0.030], [0.215, 0.068], [0.205, 0.072], [-0.074, 0.072], [-0.082, 0.064]], 0.040, 0.002), mats.receiver, 0, 0, 0);
      addBox(0.004, 0.022, 0.195, mats.polymer, -0.021, 0.052, 0.035);
      addBox(0.004, 0.022, 0.195, mats.polymer, 0.021, 0.052, 0.035);
      addBox(0.004, 0.016, 0.048, mats.darkMetal, 0.0215, 0.051, 0.095);
      addBox(0.0025, 0.011, 0.034, mats.brass, 0.0222, 0.051, 0.095);
      addBox(0.049, 0.008, 0.014, mats.accent, 0, 0.041, 0.012, 0.25);

      add(makeProfile([[-0.038, 0.034], [0.008, 0.034], [-0.002, -0.005], [-0.026, -0.094], [-0.056, -0.094], [-0.046, -0.018]], 0.026, 0.002), mats.polymer, 0, 0, 0);
      addBox(0.024, 0.106, 0.009, mats.rubber, 0, -0.036, -0.046, -0.22);
      add(makeProfile([[-0.004, -0.018], [0.058, -0.020], [0.068, 0.034], [0.058, 0.034], [0.050, -0.012], [-0.002, -0.010]], 0.018, 0.001), mats.polymer, 0, 0, 0);
      addBox(0.007, 0.030, 0.007, mats.darkMetal, 0, 0.010, 0.024, 0.24);

      // Iconic Kriss Super V recoil shroud
      add(makeProfile([[0.054, 0.036], [0.078, -0.088], [0.146, -0.088], [0.194, -0.036], [0.215, -0.012], [0.215, 0.036]], 0.040, 0.002), mats.receiver, 0, 0, 0);
      addBox(0.005, 0.078, 0.068, mats.polymer, -0.0215, -0.018, 0.128, 0.18);
      addBox(0.005, 0.078, 0.068, mats.polymer, 0.0215, -0.018, 0.128, 0.18);
      addBox(0.038, 0.014, 0.070, mats.darkMetal, 0, -0.092, 0.112);
      addCyl(0.006, 0.006, 0.048, 10, mats.accent, 0, 0.012, 0.172, 0, 0, Math.PI * 0.5);
      addBox(0.048, 0.010, 0.010, mats.accent, 0, -0.066, 0.092);

      // Long angled 33-rd mag
      const magGroup = new THREE.Group();
      magGroup.position.set(0, -0.042, 0.114);
      magGroup.rotation.x = 0.20;
      addBox(0.024, 0.206, 0.036, mats.polymer, 0, -0.086, 0, 0, 0, 0, magGroup);
      addBox(0.028, 0.024, 0.042, mats.gunmetal, 0, -0.194, 0, 0, 0, 0, magGroup);
      addBox(0.027, 0.007, 0.041, mats.rubber, 0, -0.209, 0, 0, 0, 0, magGroup);
      addBox(0.0295, 0.005, 0.038, mats.accent, 0, -0.176, 0, 0, 0, 0, magGroup);
      gunPivot.add(magGroup);
      parts.mag = magGroup;
      parts.magBasePos.copy(magGroup.position);

      // Low-bore barrel, suppressor & tactical light
      addBox(0.038, 0.040, 0.074, mats.gunmetal, 0, barrelY, 0.246);
      addCyl(0.0082, 0.0082, 0.048, 10, mats.darkMetal, 0, barrelY, 0.295, Math.PI * 0.5);
      addBox(0.030, 0.030, 0.034, mats.gunmetal, 0, barrelY, 0.325);
      addCyl(0.0062, 0.0062, 0.012, 10, mats.darkMetal, 0, barrelY, 0.338, Math.PI * 0.5);
      addBox(0.008, 0.015, 0.068, mats.darkMetal, 0.022, 0.009, 0.228);
      addBox(0.022, 0.026, 0.056, mats.polymer, 0.034, 0.009, 0.232);
      addCyl(0.0095, 0.0088, 0.020, 10, mats.gunmetal, 0.035, 0.012, 0.264, Math.PI * 0.5);
      addCyl(0.0074, 0.0074, 0.004, 10, m.flashlightLens, 0.035, 0.012, 0.274, Math.PI * 0.5);

      // Top rail + optic mount
      addBox(0.022, 0.008, 0.288, mats.darkMetal, 0, 0.076, 0.068);
      for (let i = 0; i < 12; i++) addBox(0.023, 0.0045, 0.007, mats.darkMetal, 0, 0.081, -0.062 + i * 0.0235);
      makeOpticMount(gunPivot, 0, 0.0832, 0.056);

      // Bolt handle
      const boltGrp = new THREE.Group();
      boltGrp.position.set(-0.023, 0.052, 0.145);
      addBox(0.008, 0.014, 0.026, mats.gunmetal, 0, 0, 0, 0, 0, 0, boltGrp);
      addBox(0.020, 0.008, 0.010, mats.darkMetal, -0.010, 0, -0.004, 0, 0.25, 0, boltGrp);
      gunPivot.add(boltGrp);
      parts.bolt = boltGrp;
      parts.boltBaseZ = 0.145;

      // Folding skeleton stock
      addCyl(0.012, 0.012, 0.044, 10, mats.gunmetal, 0, 0.048, -0.086);
      addBox(0.018, 0.016, 0.194, mats.polymer, 0, 0.051, -0.184, -0.02);
      addBox(0.016, 0.014, 0.198, mats.polymer, 0, 0.000, -0.184, 0.22);
      addBox(0.020, 0.076, 0.016, mats.darkMetal, 0, 0.015, -0.278);
      addBox(0.026, 0.092, 0.018, mats.rubber, 0, 0.012, -0.291);

      parts.rightHand = this._buildRightHand(g, 0.004, -0.040, 0.022, -0.24);
      parts.leftHand = this._buildLeftHand(g, -0.020, -0.042, -0.19, 0.24, true);
      ejectPort.position.set(-0.026, 0.051, 0.095);
      muzzleLocal = [0, barrelY, 0.348];
      mzScale = 0.78;

    } else if (idx === 7) {
      // ==================== 08: G18-TACTICAL (arsenal_9_armas_3d.zip) ====================
      gunScale = 1.24;
      const frameGroup = new THREE.Group(); gunPivot.add(frameGroup);
      addBox(0.0295, 0.020, 0.184, mats.polymer, 0, 0.022, 0.024, 0, 0, 0, frameGroup);
      addBox(0.0275, 0.008, 0.068, mats.polymer, 0, 0.008, 0.082, 0, 0, 0, frameGroup);
      addBox(0.022, 0.0035, 0.010, mats.darkMetal, 0, 0.003, 0.094, 0, 0, 0, frameGroup);
      addBox(0.024, 0.011, 0.024, mats.polymer, 0, 0.017, -0.058, 0.28, 0, 0, frameGroup);
      addCyl(0.0016, 0.0016, 0.0315, 8, mats.gunmetal, 0, 0.021, 0.012, 0, 0, Math.PI * 0.5, frameGroup);
      addCyl(0.0016, 0.0016, 0.0315, 8, mats.gunmetal, 0, 0.018, -0.030, 0, 0, Math.PI * 0.5, frameGroup);
      addBox(0.014, 0.0055, 0.048, mats.polymer, 0, -0.025, 0.021, 0, 0, 0, frameGroup);
      addBox(0.014, 0.038, 0.0055, mats.polymer, 0, -0.007, 0.044, 0, 0, 0, frameGroup);
      addBox(0.0068, 0.024, 0.0085, mats.darkMetal, 0, -0.002, 0.020, 0.26, 0, 0, frameGroup);

      // Grip + detachable 33-rd extended magazine
      const gripGroup = new THREE.Group();
      gripGroup.position.set(0, 0.016, -0.022);
      gripGroup.rotation.x = 0.34;
      addBox(0.0295, 0.114, 0.045, mats.polymer, 0, -0.056, 0, 0, 0, 0, gripGroup);
      addBox(0.0022, 0.088, 0.035, mats.rubber, -0.015, -0.054, -0.001, 0, 0, 0, gripGroup);
      addBox(0.0022, 0.088, 0.035, mats.rubber, 0.015, -0.054, -0.001, 0, 0, 0, gripGroup);
      addBox(0.025, 0.092, 0.0045, mats.rubber, 0, -0.056, -0.0225, 0, 0, 0, gripGroup);
      for (const gy of [-0.040, -0.062, -0.084]) addBox(0.0295, 0.0065, 0.0042, mats.rubber, 0, gy, 0.0225, 0, 0, 0, gripGroup);
      addBox(0.0345, 0.011, 0.051, mats.darkMetal, 0, -0.112, 0, 0, 0, 0, gripGroup);
      gunPivot.add(gripGroup);

      const magGroup = new THREE.Group();
      magGroup.position.set(0, -0.112, 0);
      addBox(0.0225, 0.106, 0.0345, mats.darkMetal, 0, -0.050, 0, 0, 0, 0, magGroup);
      addBox(0.011, 0.084, 0.0025, mats.gunmetal, 0, -0.050, -0.0175, 0, 0, 0, magGroup);
      addBox(0.0275, 0.019, 0.041, mats.polymer, 0, -0.107, 0.001, 0, 0, 0, magGroup);
      addBox(0.0285, 0.0045, 0.042, mats.accent, 0, -0.116, 0.001, 0, 0, 0, magGroup);
      gripGroup.add(magGroup);
      parts.mag = magGroup;
      parts.magBasePos.copy(magGroup.position);

      // Barrel & threaded protector
      addCyl(0.0068, 0.0068, 0.118, 12, mats.gunmetal, 0, 0.049, 0.077, Math.PI * 0.5);
      addCyl(0.0086, 0.0086, 0.014, 12, mats.brass, 0, 0.049, 0.143, Math.PI * 0.5);

      // Under-barrel tactical weapon light
      addBox(0.031, 0.012, 0.038, mats.darkMetal, 0, 0.005, 0.086);
      addBox(0.028, 0.019, 0.056, mats.gunmetal, 0, -0.008, 0.092);
      addCyl(0.0095, 0.0095, 0.012, 12, mats.darkMetal, 0, -0.007, 0.122, Math.PI * 0.5);
      addCyl(0.0076, 0.0076, 0.002, 12, m.flashlightLens, 0, -0.007, 0.128, Math.PI * 0.5);

      // Reciprocating Slide + compact optic mount (replaces placeholder RMR)
      const slideGroup = new THREE.Group();
      const sW = 0.0134, sH = 0.030, ch = 0.0028;
      const slideShape = new THREE.Shape();
      slideShape.moveTo(-sW, 0); slideShape.lineTo(sW, 0); slideShape.lineTo(sW, sH - ch);
      slideShape.lineTo(sW - ch, sH); slideShape.lineTo(-sW + ch, sH); slideShape.lineTo(-sW, sH - ch); slideShape.closePath();
      const slideGeo = new THREE.ExtrudeGeometry(slideShape, { depth: 0.188, bevelEnabled: true, bevelThickness: 0.001, bevelSize: 0.0008, bevelSegments: 1 });
      add(slideGeo, mats.receiver, 0, 0.032, -0.068, 0, 0, 0, slideGroup);
      addBox(0.0245, 0.027, 0.003, mats.darkMetal, 0, 0.047, -0.069, 0, 0, 0, slideGroup);
      for (let i = 0; i < 3; i++) addBox(0.011, 0.0022, 0.008, mats.darkMetal, 0, 0.0622, 0.066 + i * 0.016, 0, 0, 0, slideGroup);
      addBox(0.014, 0.011, 0.026, mats.brass, 0.0055, 0.053, 0.010, 0, 0, 0, slideGroup);
      for (let i = 0; i < 4; i++) {
        const rz = -0.058 + i * 0.0068;
        addBox(0.0018, 0.022, 0.0032, mats.darkMetal, -0.0141, 0.0465, rz, 0, 0, 0, slideGroup);
        addBox(0.0018, 0.022, 0.0032, mats.darkMetal, 0.0141, 0.0465, rz, 0, 0, 0, slideGroup);
      }
      addBox(0.021, 0.0032, 0.0060, mats.darkMetal, 0, 0.0635, -0.061, 0, 0, 0, slideGroup);
      addBox(0.0042, 0.0105, 0.008, mats.darkMetal, 0, 0.0675, 0.111, 0, 0, 0, slideGroup);
      addBox(0.0022, 0.0022, 0.0016, mats.emissive, 0, 0.069, 0.107, 0, 0, 0, slideGroup);
      gunPivot.add(slideGroup);
      parts.bolt = slideGroup;
      parts.boltBaseZ = 0;

      // Primary slide optic mount (compact RMR) + optional frame bridge for rifle optics
      makeOpticMount(slideGroup, 0, 0.0628, -0.036);
      const bridgeFrame = new THREE.Group();
      bridgeFrame.visible = false;
      bridgeFrame.userData.noBatch = true;
      addBox(0.004, 0.072, 0.018, mats.darkMetal, -0.019, 0.040, 0.056, 0, 0, 0, bridgeFrame);
      addBox(0.004, 0.072, 0.018, mats.darkMetal, 0.019, 0.040, 0.056, 0, 0, 0, bridgeFrame);
      addBox(0.042, 0.006, 0.095, mats.darkMetal, 0, 0.074, 0.020, 0, 0, 0, bridgeFrame);
      gunPivot.add(bridgeFrame);
      const bridgeMount = new THREE.Group();
      bridgeMount.position.set(0, 0.077, 0.012);
      bridgeMount.userData.noBatch = true;
      bridgeFrame.add(bridgeMount);
      parts.opticBridgeFrame = bridgeFrame;
      parts.opticBridgeMount = bridgeMount;
      parts.opticBridgeY = 0.077;

      parts.rightHand = this._buildRightHand(g, 0.002, -0.048, 0.042, -0.34);
      parts.leftHand = this._buildLeftHand(g, -0.022, -0.056, 0.028, 0.36, true);
      ejectPort.position.set(-0.022, 0.053, 0.010);
      muzzleLocal = [0, 0.049, 0.158];
      mzScale = 0.65;

    } else {
      // ==================== 09: SCAR-H (REPARADA: gripGeo, stockGeo y padGeo!) ====================
      gunScale = 1.0;

      const upperShape = new THREE.Shape();
      upperShape.moveTo(-0.024, 0.028); upperShape.lineTo(0.024, 0.028); upperShape.lineTo(0.024, 0.088);
      upperShape.lineTo(0.016, 0.104); upperShape.lineTo(-0.016, 0.104); upperShape.lineTo(-0.024, 0.088); upperShape.closePath();
      add(new THREE.ExtrudeGeometry(upperShape, { depth: 0.39, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.0015, bevelSegments: 1 }), mats.receiver, 0, 0, -0.095);

      addBox(0.044, 0.068, 0.014, mats.darkMetal, 0, 0.064, 0.295);
      addBox(0.044, 0.036, 0.212, mats.polymer, 0, 0.012, 0.010);
      addBox(0.048, 0.064, 0.086, mats.polymer, 0, -0.014, 0.073);
      addBox(0.052, 0.010, 0.090, mats.polymer, 0, -0.043, 0.073);
      for (let i = 0; i < 4; i++) addBox(0.050, 0.008, 0.020, mats.darkMetal, 0, 0.083, 0.162 + i * 0.032);

      // Ejection port & deflector
      addBox(0.006, 0.024, 0.076, mats.darkMetal, 0.023, 0.066, 0.064);
      addBox(0.003, 0.018, 0.058, mats.gunmetal, 0.0215, 0.066, 0.064);
      addCyl(0.0045, 0.0045, 0.024, 8, mats.brass, 0.0205, 0.062, 0.064, Math.PI * 0.5);
      addBox(0.014, 0.022, 0.014, mats.darkMetal, 0.025, 0.066, 0.016, 0, -0.35);
      addBox(0.051, 0.009, 0.118, mats.darkMetal, 0, 0.071, 0.094);

      // Reciprocating charging handle
      const boltGrp = new THREE.Group();
      boltGrp.position.set(-0.025, 0.071, 0.120);
      addCyl(0.0045, 0.0045, 0.028, 8, mats.gunmetal, -0.012, 0, 0, 0, 0, Math.PI * 0.5, boltGrp);
      addCyl(0.008, 0.007, 0.018, 10, mats.darkMetal, -0.026, 0, 0, 0, 0, Math.PI * 0.5, boltGrp);
      gunPivot.add(boltGrp);
      parts.bolt = boltGrp;
      parts.boltBaseZ = 0.120;

      // Controls, guard & trigger
      addBox(0.005, 0.009, 0.022, mats.accent, -0.024, 0.012, -0.022, 0.35);
      addBox(0.005, 0.009, 0.022, mats.accent, 0.024, 0.012, -0.022, 0.35);
      addBox(0.016, 0.007, 0.060, mats.polymer, 0, -0.052, 0.006);
      addBox(0.016, 0.036, 0.008, mats.polymer, 0, -0.035, 0.032, -0.25);
      addBox(0.007, 0.028, 0.010, mats.darkMetal, 0, -0.022, 0.008, -0.28);

      // FIX 1: Pistol grip properly rotated -PI/2 around Y (was sideways!)
      const gripGeo = makeProfile([[0.004, 0.004], [0.036, 0.004], [0.018, -0.106], [-0.026, -0.106]], 0.030, 0.002);
      add(gripGeo, mats.polymer, 0, 0, -0.052);
      addBox(0.034, 0.008, 0.048, mats.rubber, 0, -0.109, -0.056);

      // Top & lower Picatinny rails + optic mount (replaces placeholder tube optic)
      addBox(0.021, 0.006, 0.390, mats.darkMetal, 0, 0.107, 0.100);
      for (let z = -0.088; z <= 0.288; z += 0.022) addBox(0.021, 0.0045, 0.009, mats.darkMetal, 0, 0.1115, z);
      makeOpticMount(gunPivot, 0, 0.1138, 0.024);

      addBox(0.006, 0.019, 0.132, mats.darkMetal, -0.027, 0.058, 0.220);
      addBox(0.006, 0.019, 0.132, mats.darkMetal, 0.027, 0.058, 0.220);
      addBox(0.021, 0.006, 0.145, mats.darkMetal, 0, 0.024, 0.214);

      // Vertical foregrip
      addBox(0.028, 0.016, 0.044, mats.darkMetal, 0, 0.012, 0.212);
      addCyl(0.0155, 0.017, 0.068, 12, mats.rubber, 0, -0.028, 0.212);
      addCyl(0.018, 0.014, 0.010, 12, mats.polymer, 0, -0.064, 0.212);

      // Flip-up front sight (folded-low back) & heavy 7.62 barrel + gas block + muzzle brake
      addBox(0.028, 0.006, 0.026, mats.darkMetal, 0, 0.113, 0.278);
      addBox(0.022, 0.005, 0.016, mats.gunmetal, 0, 0.116, 0.272);
      addCyl(0.0105, 0.012, 0.206, 14, mats.gunmetal, 0, 0.068, 0.390, Math.PI * 0.5);
      addBox(0.026, 0.050, 0.048, mats.darkMetal, 0, 0.078, 0.318);
      addCyl(0.0095, 0.0095, 0.020, 10, mats.gunmetal, 0, 0.094, 0.348, Math.PI * 0.5);
      addBox(0.006, 0.022, 0.008, mats.accent, 0, 0.094, 0.354);
      addCyl(0.0125, 0.0125, 0.062, 12, mats.darkMetal, 0, 0.068, 0.517, Math.PI * 0.5);
      for (let i = 0; i < 4; i++) addBox(0.026, 0.026, 0.007, mats.gunmetal, 0, 0.068, 0.491 + i * 0.017);

      // Straight 7.62 magazine
      const magGroup = new THREE.Group();
      magGroup.position.set(0, -0.074, 0.073);
      addBox(0.036, 0.168, 0.074, mats.darkMetal, 0, 0, 0, 0, 0, 0, magGroup);
      addBox(0.039, 0.130, 0.010, mats.gunmetal, 0, -0.014, -0.017, 0, 0, 0, magGroup);
      addBox(0.039, 0.130, 0.010, mats.gunmetal, 0, -0.014, 0.017, 0, 0, 0, magGroup);
      addBox(0.042, 0.014, 0.084, mats.polymer, 0, -0.087, 0, 0, 0, 0, magGroup);
      gunPivot.add(magGroup);
      parts.mag = magGroup;
      parts.magBasePos.copy(magGroup.position);

      // FIX 2 & 3: Iconic SCAR "boot" stock & curved buttpad rotated -PI/2 around Y (faces -Z behind hinge!)
      addBox(0.044, 0.086, 0.026, mats.darkMetal, 0, 0.058, -0.106);
      const stockGeo = makeProfile([[-0.112, 0.018], [-0.320, -0.026], [-0.320, 0.084], [-0.112, 0.094]], 0.034, 0.002);
      add(stockGeo, mats.polymer, 0, 0, 0);
      addBox(0.042, 0.026, 0.132, mats.polymer, 0, 0.102, -0.198);
      addCyl(0.008, 0.008, 0.046, 10, mats.darkMetal, 0, 0.094, -0.175, 0, 0, Math.PI * 0.5);
      addBox(0.040, 0.018, 0.024, mats.darkMetal, 0, 0.016, -0.228);

      const padShape = new THREE.Shape();
      padShape.moveTo(-0.320, -0.032); padShape.lineTo(-0.350, -0.038);
      padShape.quadraticCurveTo(-0.336, 0.028, -0.352, 0.092); padShape.lineTo(-0.320, 0.088); padShape.closePath();
      const padGeo = new THREE.ExtrudeGeometry(padShape, { depth: 0.036, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.0015, bevelSegments: 1 });
      padGeo.translate(0, 0, -0.018);
      padGeo.rotateY(-Math.PI * 0.5);
      add(padGeo, mats.rubber, 0, 0, 0);

      parts.rightHand = this._buildRightHand(g, 0.004, -0.056, 0.068, -0.26);
      parts.leftHand = this._buildLeftHand(g, -0.022, -0.032, -0.22, 0.24, true);
      ejectPort.position.set(-0.026, 0.066, 0.064);
      muzzleLocal = [0, 0.068, 0.552];
      mzScale = 1.24;
    }

    gunPivot.scale.setScalar(gunScale);
    this._normalizeExtrudeUVs(gunPivot, 4.4);
    this._batchStaticMeshes(gunPivot);

    // Muzzle flash positioned directly in outer weapon root space
    const mzX = -muzzleLocal[0] * gunScale;
    const mzY = muzzleLocal[1] * gunScale;
    const mzZ = -muzzleLocal[2] * gunScale;
    const muzzle = this._buildMuzzleFlash(g, mzX, mzY, mzZ, mzScale);

    if (parts.rightHand) parts.rightHandBasePos.copy(parts.rightHand.position);
    if (parts.leftHand) parts.leftHandBasePos.copy(parts.leftHand.position);

    return { root: g, muzzle, ejectPort, parts, gunScale };
  }

  getWeaponOptic(idx) {
    return this.equippedOptics[idx] || (typeof WEAPON_DEFAULT_OPTICS !== 'undefined' ? WEAPON_DEFAULT_OPTICS[idx] : 'exps3');
  }

  getActiveOpticMeta() {
    if (typeof getOpticMeta !== 'function') return null;
    return getOpticMeta(this.getWeaponOptic(this.activeIdx));
  }

  setWeaponOptic(weaponIdx, opticId) {
    const safeIdx = Math.max(0, Math.min(WEAPON_SPECS.length - 1, Math.floor(Number(weaponIdx) || 0)));
    const p = this._parts[safeIdx];
    if (!p || !p.opticMount || typeof buildTacticalOptic !== 'function') return null;

    // Remove previous optic from both primary and bridge mount
    const clearGroup = (grp) => {
      if (!grp) return;
      while (grp.children.length > 0) {
        const ch = grp.children[0];
        grp.remove(ch);
      }
    };
    clearGroup(p.opticMount);
    clearGroup(p.opticBridgeMount);

    const built = buildTacticalOptic(opticId, this.mats);
    const useBridge = Boolean(p.opticBridgeMount && !built.meta.compact);
    if (p.opticBridgeFrame) p.opticBridgeFrame.visible = useBridge;
    const targetMount = useBridge ? p.opticBridgeMount : p.opticMount;
    targetMount.add(built.group);
    p.activeOpticGroup = built.group;
    this.equippedOptics[safeIdx] = built.meta.id;

    // Compute exact ADS vertical alignment so camera looks dead-center through the optic
    const mountY = useBridge ? p.opticBridgeY : p.opticMountY;
    const scl = this._gunScales[safeIdx] || 1.0;
    this._adsPosY[safeIdx] = -(mountY + built.centerY) * scl;
    // Compute exact ADS eye relief: keep ocular lens ~0.18m ahead of camera so stock NEVER pierces chest
    const mountZGun = targetMount.position.z + ((p.topCover && targetMount.parent === p.topCover) ? p.topCover.position.z : 0);
    const rearLen = (built.lengthM || 0.10) * 0.5;
    const camOcularOffset = -(mountZGun - rearLen) * scl; // gunPivot is rotated Y=PI, so gun +Z = camera -Z
    const targetOcularZ = built.meta.compact ? -0.24 : -0.185;
    const baseZ = WEAPON_SPECS[safeIdx].adsPos[2];
    const desiredZ = targetOcularZ - camOcularOffset;
    // Never pull closer than baseZ + 0.02 so weapon buttpad stays strictly ahead of player chest
    this._adsPosZ[safeIdx] = Math.min(baseZ + 0.02, Math.max(-0.56, desiredZ));
    return built.meta;
  }

  // Agrupa cajas Y cilindros estaticos de radio uniforme por material en InstancedMesh (minimos draw calls)
  _batchStaticMeshes(root) {
    const boxGroups = new Map();
    const cylGroups = new Map();
    for (let i = 0; i < root.children.length; i++) {
      const ch = root.children[i];
      if (!ch || !ch.isMesh || ch.isInstancedMesh) continue;
      if (ch.userData && ch.userData.noBatch) continue;
      if (!ch.geometry || !ch.geometry.parameters) continue;
      if (!ch.material || ch.material.transparent) continue;
      const p = ch.geometry.parameters;
      if (ch.geometry.type === 'BoxGeometry') {
        let arr = boxGroups.get(ch.material);
        if (!arr) { arr = []; boxGroups.set(ch.material, arr); }
        arr.push(ch);
      } else if (
        ch.geometry.type === 'CylinderGeometry' &&
        Math.abs(p.radiusTop - p.radiusBottom) < 0.0005 &&
        (p.radialSegments || 8) <= 14
      ) {
        let arr = cylGroups.get(ch.material);
        if (!arr) { arr = []; cylGroups.set(ch.material, arr); }
        arr.push(ch);
      }
    }
    boxGroups.forEach((meshes, mat) => {
      if (meshes.length < 2) return;
      const items = [];
      for (let i = 0; i < meshes.length; i++) {
        const ms = meshes[i];
        const p = ms.geometry.parameters;
        items.push([
          p.width, p.height, p.depth,
          ms.position.x, ms.position.y, ms.position.z,
          ms.rotation.x, ms.rotation.y, ms.rotation.z
        ]);
        root.remove(ms);
        if (ms.geometry && typeof ms.geometry.dispose === 'function') ms.geometry.dispose();
      }
      this._addInstancedBoxes(root, items, mat);
    });
    cylGroups.forEach((meshes, mat) => {
      if (meshes.length < 2) return;
      const items = [];
      for (let i = 0; i < meshes.length; i++) {
        const ms = meshes[i];
        const p = ms.geometry.parameters;
        const d = p.radiusTop * 2;
        items.push([
          d, p.height, d,
          ms.position.x, ms.position.y, ms.position.z,
          ms.rotation.x, ms.rotation.y, ms.rotation.z
        ]);
        root.remove(ms);
        if (ms.geometry && typeof ms.geometry.dispose === 'function') ms.geometry.dispose();
      }
      this._addInstancedCylinders(root, items, mat);
    });
  }

  // --------------------------------------------------------------------------
  // API PUBLICA
  // --------------------------------------------------------------------------
  get spec() { return WEAPON_SPECS[this.activeIdx]; }
  get currentAmmo() { return this.ammo[this.activeIdx]; }
  get currentReserve() { return this.reserve[this.activeIdx]; }

  getSkinId() { return this._activeSkinId; }

  _getSkinTexture(texKey) {
    if (this._skinTextures.has(texKey)) return this._skinTextures.get(texKey);
    const uri = (typeof NANO_BANANA_TEXTURES !== 'undefined' && NANO_BANANA_TEXTURES[texKey]) || '';
    const fb = this._makeCanvas(256, 256);
    const fc = fb.getContext('2d');
    fc.fillStyle = '#383d38';
    fc.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(fb);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1.35, 1.35);
    tex.colorSpace = THREE.SRGBColorSpace;
    if (uri && uri.startsWith('data:image')) {
      const img = new Image();
      img.onload = () => {
        fc.drawImage(img, 0, 0, 256, 256);
        tex.needsUpdate = true;
      };
      img.src = uri;
    }
    this._skinTextures.set(texKey, tex);
    return tex;
  }

  applySkin(skinId) {
    const catalog = (typeof WEAPON_SKINS !== 'undefined') ? WEAPON_SKINS : [];
    const skin = catalog.find((s) => s.id === skinId) || catalog[0] || { id: 'default', texKey: null };
    this._activeSkinId = skin.id;
    const keys = ['steel', 'olive', 'sand', 'carbon'];
    if (!skin.texKey) {
      for (const k of keys) {
        const b = this._baseMatProps[k];
        const mat = this.mats[k];
        if (!mat || !b) continue;
        mat.color.setHex(b.color);
        mat.map = b.map;
        mat.roughnessMap = b.roughnessMap || null;
        mat.roughness = b.roughness;
        mat.metalness = b.metalness;
        mat.emissive.setHex(0x000000);
        mat.emissiveMap = null;
        mat.emissiveIntensity = 0;
        mat.needsUpdate = true;
      }
      return this._activeSkinId;
    }
    const tex = this._getSkinTexture(skin.texKey);
    const isGlow = skin.id === 'ciber_neon' || skin.id === 'magma_volcanico';
    const skinMetal = skin.id === 'tigre_dorado' ? 0.38 : (skin.id === 'esmeralda_tactica' ? 0.32 : 0.16);
    const skinRough = skin.id === 'artico_digital' ? 0.72 : (skin.id === 'tigre_dorado' ? 0.34 : 0.44);
    for (const k of keys) {
      const mat = this.mats[k];
      if (!mat) continue;
      mat.color.setHex(0xffffff);
      mat.map = tex;
      mat.roughnessMap = null;
      mat.roughness = skinRough;
      mat.metalness = skinMetal;
      mat.emissive.setHex(0xffffff);
      mat.emissiveMap = tex;
      mat.emissiveIntensity = isGlow ? 0.58 : 0.24;
      mat.needsUpdate = true;
    }
    return this._activeSkinId;
  }

  setLoadout(indices) {
    const max = WEAPON_SPECS.length;
    const clean = [];
    if (Array.isArray(indices)) {
      for (const raw of indices) {
        const n = Math.floor(Number(raw));
        if (n >= 0 && n < max && !clean.includes(n)) clean.push(n);
        if (clean.length === 2) break;
      }
    }
    while (clean.length < 2) {
      const fallback = clean.includes(0) ? 1 : 0;
      clean.push(fallback);
    }
    this.loadout = clean;
    this.loadoutSlot = 0;
    for (const idx of clean) {
      this.ammo[idx] = WEAPON_SPECS[idx].magSize;
      this.reserve[idx] = WEAPON_SPECS[idx].reserve;
      this._resetModelSubparts(idx);
    }
    this.switchTo(clean[0], true);
    this._syncHudSlotLabels();
  }

  _syncHudSlotLabels() {
    const els = document.querySelectorAll('#hud-weapon-slots .weapon-slot');
    els.forEach((el) => {
      const slot = Number(el.dataset.slot);
      const wIdx = this.loadout[slot];
      const sp = WEAPON_SPECS[wIdx];
      const nameSpan = el.querySelector('.slot-name');
      if (nameSpan && sp) nameSpan.textContent = sp.shortLabel || sp.id;
    });
  }

  switchSlot(slot) {
    const s = slot === 1 ? 1 : 0;
    const idx = this.loadout[s];
    if (idx === undefined) return;
    this.loadoutSlot = s;
    this.switchTo(idx);
  }

  detachModelForPreview(idx) {
    if (this._previewIdx >= 0 && this._previewIdx !== idx) {
      this.restoreModelFromPreview(this._previewIdx);
    }
    const safeIdx = Math.max(0, Math.min(WEAPON_SPECS.length - 1, Math.floor(Number(idx) || 0)));
    this._resetModelSubparts(safeIdx);
    const mdl = this.models[safeIdx];
    const p = this._parts[safeIdx];
    if (p) {
      if (p.leftHand) p.leftHand.visible = false;
      if (p.rightHand) p.rightHand.visible = false;
    }
    if (this.muzzles[safeIdx]) this.muzzles[safeIdx].visible = false;
    mdl.visible = true;
    this._previewIdx = safeIdx;
    return mdl;
  }

  restoreModelFromPreview(idx = this._previewIdx) {
    const safeIdx = (idx !== undefined && idx >= 0 && idx < this.models.length) ? idx : this._previewIdx;
    if (safeIdx < 0) return;
    const mdl = this.models[safeIdx];
    const p = this._parts[safeIdx];
    if (p) {
      if (p.leftHand) p.leftHand.visible = true;
      if (p.rightHand) p.rightHand.visible = true;
    }
    this.pivot.add(mdl);
    mdl.position.set(0, 0, 0);
    mdl.rotation.set(0, 0, 0);
    mdl.scale.set(1, 1, 1);
    mdl.visible = (safeIdx === this.activeIdx);
    if (safeIdx === this._previewIdx) this._previewIdx = -1;
  }

  resetAmmo() {
    for (const idx of this.loadout) {
      this.ammo[idx] = WEAPON_SPECS[idx].magSize;
      this.reserve[idx] = WEAPON_SPECS[idx].reserve;
    }
    this.reloading = false;
    this.reloadTimer = 0;
  }

  resetAll() {
    for (let i = 0; i < WEAPON_SPECS.length; i++) {
      this.ammo[i] = WEAPON_SPECS[i].magSize;
      this.reserve[i] = WEAPON_SPECS[i].reserve;
      this._resetModelSubparts(i);
    }
    this.reloading = false;
    this.reloadTimer = 0;
    this.cooldown = 0;
    this._actionTimer = 0;
    this._actionType = 'none';
    this._inspectTimer = 0;
    this._boltKick = 0;
    this._wasFiring = false;
    this.muzzleLight.intensity = 0;
    this.loadoutSlot = 0;
    this.lastIdx = this.loadout[1] ?? 0;
    this.switchTo(this.loadout[0] ?? 0, true);
    this._syncHudSlotLabels();
  }

  _resetModelSubparts(idx) {
    const p = this._parts[idx];
    if (!p) return;
    if (p.mag) { p.mag.position.copy(p.magBasePos); p.mag.rotation.set(0, 0, 0); p.mag.visible = true; }
    if (p.bolt) { p.bolt.position.z = p.boltBaseZ || 0; }
    if (p.boltHandle) { p.boltHandle.rotation.z = 0; }
    if (p.chargeHandle) {
      p.chargeHandle.position.z = p.chargeBaseZ || 0;
      p.chargeHandle.rotation.z = 0;
    }
    if (p.topCover) { p.topCover.rotation.x = 0; }
    if (p.pump) { p.pump.position.z = p.pumpBaseZ || 0; }
    if (p.reloadShell) { p.reloadShell.visible = false; p.reloadShell.position.set(0, -0.09, -0.04); p.reloadShell.rotation.set(0, 0, 0); }
    if (p.leftHand) { p.leftHand.position.copy(p.leftHandBasePos); p.leftHand.rotation.set(0, 0, 0); }
    if (p.rightHand) { p.rightHand.position.copy(p.rightHandBasePos); p.rightHand.rotation.set(0, 0, 0); }
  }

  switchTo(idx, force = false) {
    if (idx < 0 || idx >= WEAPON_SPECS.length || (!force && idx === this.activeIdx)) return;
    this._resetModelSubparts(this.activeIdx);
    this.models[this.activeIdx].visible = false;
    this.muzzles[this.activeIdx].visible = false;
    this.lastIdx = this.activeIdx;
    this.activeIdx = idx;
    const slotMatch = this.loadout.indexOf(idx);
    if (slotMatch >= 0) this.loadoutSlot = slotMatch;
    this.models[this.activeIdx].visible = true;
    this.reloading = false;
    this.reloadTimer = 0;
    this._actionTimer = 0;
    this._actionType = 'none';
    this._actionShellEjected = true;
    this._reloadShellStep = 0;
    this._inspectTimer = 0;
    this._boltKick = 0;
    this._barrelHeat = 0;
    this.cooldown = 0.14;
    this._switchDrop = 0.12;
    this.muzzleLight.intensity = 0;
  }

  switchPrev() {
    this.cycle();
  }

  cycle() {
    const nextSlot = this.loadoutSlot === 0 ? 1 : 0;
    this.switchSlot(nextSlot);
  }

  setDynamicLights(enabled) {
    this._useMuzzleLight = Boolean(enabled);
    if (!this.muzzleLight) return;
    if (this._useMuzzleLight) {
      if (this.muzzleLight.parent !== this.pivot) this.pivot.add(this.muzzleLight);
    } else {
      this.muzzleLight.intensity = 0;
      if (this.muzzleLight.parent) this.muzzleLight.parent.remove(this.muzzleLight);
    }
  }

  addAmmo(fraction = 0.5) {
    let added = 0;
    for (const i of this.loadout) {
      const sp = WEAPON_SPECS[i];
      const maxRes = Math.round(sp.reserve * 1.5);
      const gain = Math.max(sp.magSize, Math.round(sp.reserve * fraction));
      const before = this.reserve[i];
      this.reserve[i] = Math.min(maxRes, this.reserve[i] + gain);
      added += this.reserve[i] - before;
    }
    return added;
  }

  _emitReloadAudio(phase, id) {
    if (this.game && this.game.audio && typeof this.game.audio.playReload === 'function') {
      try {
        this.game.audio.playReload(phase, id);
      } catch (_) {
        this.game.audio.playReload();
      }
    }
  }

  _ejectCurrentShell() {
    if (!this.game || !this.game.vfx) return;
    const sp = this.spec;
    const port = this._ejectPorts[this.activeIdx];
    port.getWorldPosition(this._tmpVecA);
    this._tmpVecB.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    this._tmpVecC.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
    this._tmpVecD.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    if (typeof this.game.vfx.spawnShell === 'function') {
      this.game.vfx.spawnShell(this._tmpVecA, this._tmpVecB, this._tmpVecC, this._tmpVecD, sp.shellColor, sp.shellScale || 1.0);
    }
    if (typeof this.game.vfx.spawnMuzzleSmoke === 'function') {
      this.game.vfx.spawnMuzzleSmoke(this._tmpVecA, this._tmpVecB, this._tmpVecC, 1, 0.42);
    }
  }

  reload() {
    if (this.reloading) return;
    if (this.ammo[this.activeIdx] >= this.spec.magSize || this.reserve[this.activeIdx] <= 0) return;
    this.reloading = true;
    this._reloadDuration = this.spec.reloadTime;
    this.reloadTimer = this.spec.reloadTime;
    this._reloadMagOutDone = false;
    this._reloadMagInDone = false;
    this._reloadBoltDone = false;
    this._reloadShellStep = 0;
    this._inspectTimer = 0;
    this._actionTimer = 0;
    this._actionType = 'none';
    this._actionShellEjected = true;
    this._emitReloadAudio('mag_out', this.spec.id);
    this._reloadMagOutDone = true;
  }

  triggerInspect() {
    if (this.reloading || this.cooldown > 0.08 || this.adsAlpha > 0.25) return;
    this._inspectTimer = this._inspectDuration;
  }

  triggerLandDip(speed) {
    const s = Math.min(1, Math.max(0.2, speed / 10));
    this._landDipVel += s * 0.42;
  }

  _ensureThrowModels() {
    if (this._fpsThrowGroup || typeof createThrowableModel !== 'function') return;
    const grp = new THREE.Group();
    grp.visible = false;
    // Simple gloved palm holding the grenade
    const handMat = this.mats.glove || new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.85 });
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.056, 0.088), handMat);
    palm.position.set(0.015, -0.048, 0.01);
    grp.add(palm);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.068, 0.22), this.mats.olive || handMat);
    sleeve.position.set(0.032, -0.068, 0.14);
    sleeve.rotation.x = -0.22;
    grp.add(sleeve);

    const models = {
      frag: createThrowableModel('frag', 'default', 0.21),
      frag_xmas: createThrowableModel('frag', 'navidad', 0.21),
      smoke: createThrowableModel('smoke', 'default', 0.20),
      molotov: createThrowableModel('molotov', 'default', 0.20)
    };
    Object.values(models).forEach((m) => {
      m.visible = false;
      m.position.set(0, 0.02, -0.02);
      grp.add(m);
    });
    this.camera.add(grp);
    this._fpsThrowGroup = grp;
    this._fpsThrowModels = models;
  }

  triggerThrowAnim(type = 'frag', isXmas = false, onRelease = null) {
    this._ensureThrowModels();
    const key = type === 'smoke' ? 'smoke' : (type === 'molotov' ? 'molotov' : (isXmas ? 'frag_xmas' : 'frag'));
    this._activeThrowKey = key;
    this._throwTimer = this._throwDuration;
    this._throwReleased = false;
    this._throwCallback = typeof onRelease === 'function' ? onRelease : null;
    this._inspectTimer = 0;
    if (this._fpsThrowModels) {
      Object.entries(this._fpsThrowModels).forEach(([k, m]) => {
        m.visible = k === key;
        if (m.visible && m.userData && m.userData.setArmed) m.userData.setArmed(0);
      });
    }
    if (this._fpsThrowGroup) this._fpsThrowGroup.visible = true;
  }

  setCookingGrenade(active, type = 'frag', isXmas = false) {
    this._cookingGrenade = Boolean(active);
    if (this._cookingGrenade) {
      this._ensureThrowModels();
      const key = type === 'smoke' ? 'smoke' : (type === 'molotov' ? 'molotov' : (isXmas ? 'frag_xmas' : 'frag'));
      this._activeThrowKey = key;
      this._throwTimer = 0;
      this._throwReleased = false;
      this._throwCallback = null;
      this._inspectTimer = 0;
      if (this._fpsThrowModels) {
        Object.entries(this._fpsThrowModels).forEach(([k, m]) => {
          m.visible = k === key;
          if (m.visible && m.userData && m.userData.setArmed) m.userData.setArmed(1);
        });
      }
      if (this._fpsThrowGroup) this._fpsThrowGroup.visible = true;
    } else if (this._throwTimer <= 0 && this._fpsThrowGroup) {
      this._fpsThrowGroup.visible = false;
    }
  }

  triggerCookReleaseAnim() {
    this._cookingGrenade = false;
    this._throwDuration = 0.56;
    this._throwTimer = 0.24;
    this._throwReleased = true;
    this._throwCallback = null;
    if (this._fpsThrowGroup) this._fpsThrowGroup.visible = true;
  }

  tryFire() {
    if (this.game && this.game.match && (this.game.match.isCountdown || String(this.game.match.state || '').toUpperCase() !== 'PLAYING')) return false;
    if (this.reloading || this.cooldown > 0 || this._cookingGrenade || this._throwTimer > 0.14) return false;
    const adm = (this.game && this.game.adminState) || {};
    if (!adm.infiniteAmmo && this.ammo[this.activeIdx] <= 0) {
      this.reload();
      return false;
    }

    const sp = this.spec;
    if (!adm.infiniteAmmo) this.ammo[this.activeIdx]--;
    this.cooldown = sp.fireRate;
    this.muzzleTimer = sp.id === 'K9-Pulse' ? 0.036 : 0.052;
    this._inspectTimer = 0;

    // Fogonazo 3D y luz dinamica
    const mz = this.muzzles[this.activeIdx];
    mz.visible = true;
    mz.rotation.z = Math.random() * Math.PI * 2;
    const ms = 0.88 + Math.random() * 0.36;
    mz.scale.set(ms, ms, ms);
    if (this._useMuzzleLight && this.muzzleLight) {
      this.muzzleLight.position.set(mz.position.x, mz.position.y, mz.position.z - 0.08);
      this.muzzleLight.intensity = sp.id === 'SR-90' ? 5.2 : (sp.id === 'M8-Breacher' ? 4.6 : 3.1);
    }

    // Humo de polvora en boca de canon + calentamiento para estela post-disparo
    if (this.game && this.game.vfx && typeof this.game.vfx.spawnMuzzleSmoke === 'function') {
      mz.getWorldPosition(this._tmpVecA);
      this._tmpVecD.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
      this._tmpVecC.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
      this.game.vfx.spawnMuzzleSmoke(this._tmpVecA, this._tmpVecD, this._tmpVecC, sp.smokeCount || 3, sp.smokeScale || 1.0);
    }
    this._barrelHeat = Math.min(1.0, this._barrelHeat + (sp.id === 'K9-Pulse' ? 0.22 : 0.38));

    // Retroceso de cerrojo y ciclo tactico
    this._boltKick = 1.0;
    if (sp.id === 'M8-Breacher') {
      this._actionType = 'pump';
      this._actionDuration = 0.44;
      this._actionTimer = 0.44;
      this._actionShellEjected = false;
    } else if (sp.id === 'SR-90') {
      this._actionType = 'bolt';
      this._actionDuration = 0.84;
      this._actionTimer = 0.84;
      this._actionShellEjected = false;
    } else {
      // Rifles y subfusiles expulsan el casquillo inmediatamente al disparar
      this._ejectCurrentShell();
    }

    // Spring-damper de retroceso del viewmodel + micro FOV kick
    const adsMul = adm.noRecoil ? 0.12 : (1 - this.adsAlpha * 0.34);
    this._recZVel += sp.kickZ * 24 * adsMul;
    this._recPitchVel += sp.kickPitch * 26 * adsMul;
    this._recRollVel += (Math.random() - 0.5) * sp.recoilYaw * 30 * adsMul;
    this._fovPunchVel += (sp.fovKick || 1.4) * 14 * (1 - this.adsAlpha * 0.42) * (adm.noRecoil ? 0.2 : 1);

    // Retroceso real de camara en PlayerController (climb + spring recovery + shake)
    if (!adm.noRecoil && this.game && this.game.player && typeof this.game.player.addRecoil === 'function') {
      const yawKick = (Math.random() - 0.5) * sp.recoilYaw * adsMul;
      this.game.player.addRecoil(sp.kickPitch * 0.52 * adsMul, yawKick, 0.28, (sp.camShake || 0.05) * adsMul);
    }

    // Audio, HUD y disparo de logica
    if (this.game && this.game.audio && typeof this.game.audio.playShot === 'function') {
      this.game.audio.playShot(sp.id, false);
    }
    if (this.game && this.game.hud && typeof this.game.hud.addCrosshairKick === 'function') {
      this.game.hud.addCrosshairKick(sp.id === 'M8-Breacher' ? 14 : (sp.id === 'SR-90' ? 16 : 6.5));
    }
    if (this.game && typeof this.game.firePlayerWeapon === 'function') {
      this.game.firePlayerWeapon(sp, this.adsAlpha);
    }

    // Si es la ultima bala en escopeta/francotirador, expulsar casquillo antes de recargar
    if (!adm.infiniteAmmo && this.ammo[this.activeIdx] <= 0 && this.reserve[this.activeIdx] > 0) {
      if (!this._actionShellEjected) {
        this._ejectCurrentShell();
        this._actionShellEjected = true;
      }
      this.reload();
    }
    return true;
  }

  update(dt, firing, ads, strafeInput, speedNorm, grounded, isCrouching = false, isSliding = false) {
    const sp = this.spec;
    const p = this._parts[this.activeIdx];
    const smooth = (a, b, x) => {
      const t = Math.max(0, Math.min(1, (x - a) / Math.max(0.0001, b - a)));
      return t * t * (3 - 2 * t);
    };

    if (this.cooldown > 0) this.cooldown -= dt;

    // Estela sutil de humo saliendo del canon caliente tras disparar
    if (this._barrelHeat > 0.14 && !this.reloading) {
      this._barrelHeat = Math.max(0, this._barrelHeat - dt * 0.58);
      this._wispTimer -= dt;
      if (this._wispTimer <= 0 && this.game && this.game.vfx && typeof this.game.vfx.spawnMuzzleSmoke === 'function') {
        this._wispTimer = 0.14 + Math.random() * 0.08;
        const mz = this.muzzles[this.activeIdx];
        mz.getWorldPosition(this._tmpVecA);
        this._tmpVecD.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
        this._tmpVecC.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
        this.game.vfx.spawnMuzzleSmoke(this._tmpVecA, this._tmpVecD, this._tmpVecC, 1, 0.42 * this._barrelHeat);
      }
    } else if (this._barrelHeat > 0) {
      this._barrelHeat = Math.max(0, this._barrelHeat - dt * 0.9);
    }

    // Recarga por fases con ganchos de audio y jolts mecanicos
    let reloadProg = 0;
    if (this.reloading) {
      this.reloadTimer -= dt;
      reloadProg = Math.max(0, Math.min(1, 1 - this.reloadTimer / this._reloadDuration));
      if (sp.id === 'M8-Breacher') {
        // 3 ciclos tacticos de insercion de cartucho + bombeo final
        const shellTimes = [0.30, 0.50, 0.70];
        if (this._reloadShellStep < 3 && reloadProg >= shellTimes[this._reloadShellStep]) {
          this._reloadShellStep++;
          this._emitReloadAudio('mag_in', sp.id);
          this._recPitchVel += 0.45;
          this._recZVel += 0.18;
        }
        if (!this._reloadBoltDone && reloadProg >= 0.80) {
          this._reloadBoltDone = true;
          this._emitReloadAudio('bolt', sp.id);
          this._recRollVel += 0.55;
        }
      } else {
        if (!this._reloadMagInDone && reloadProg >= 0.66) {
          this._reloadMagInDone = true;
          this._emitReloadAudio('mag_in', sp.id);
          this._recPitchVel += 0.55;
          this._recZVel -= 0.16;
        }
        if (!this._reloadBoltDone && reloadProg >= 0.76) {
          this._reloadBoltDone = true;
          this._emitReloadAudio('bolt', sp.id);
          this._recRollVel -= sp.id === 'K9-Pulse' ? 0.95 : 0.55;
        }
      }
      if (this.reloadTimer <= 0) {
        const need = sp.magSize - this.ammo[this.activeIdx];
        const take = Math.min(need, this.reserve[this.activeIdx]);
        this.ammo[this.activeIdx] += take;
        this.reserve[this.activeIdx] -= take;
        this.reloading = false;
        this._resetModelSubparts(this.activeIdx);
      }
    }

    // Disparo automatico vs semi-auto/accion manual
    const allowTrigger = firing && (sp.auto || !this._wasFiring);
    if (allowTrigger && !(this.game && this.game.match && this.game.match.isCountdown)) {
      this.tryFire();
    }
    this._wasFiring = !!firing;

    // Apagado del fogonazo y luz
    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      if (this._useMuzzleLight && this.muzzleLight) {
        this.muzzleLight.intensity *= Math.exp(-30 * dt);
      }
      if (this.muzzleTimer <= 0) {
        this.muzzles[this.activeIdx].visible = false;
        if (this.muzzleLight) this.muzzleLight.intensity = 0;
      }
    }

    // Spring-damper de micro FOV kick + ADS
    this._fovPunchVel += (-210 * this._fovPunch - 18 * this._fovPunchVel) * dt;
    this._fovPunch += this._fovPunchVel * dt;

    const damp = (r) => 1 - Math.exp(-r * dt);
    const targetAds = ads && !this.reloading ? 1 : 0;
    this.adsAlpha += (targetAds - this.adsAlpha) * damp(sp.adsSpeed);

    const targetFov = this.baseFov + (sp.adsFov - this.baseFov) * this.adsAlpha + this._fovPunch;
    if (Math.abs(this.camera.fov - targetFov) > 0.03) {
      this.camera.fov += (targetFov - this.camera.fov) * damp(Math.max(sp.adsSpeed, 24));
      this.camera.updateProjectionMatrix();
    }

    // Ocultar arma 3D al usar cualquier overlay de mira telescopica/magnificada
    const activeModel = this.models[this.activeIdx];
    const opticMeta = this.getActiveOpticMeta ? this.getActiveOpticMeta() : null;
    const usesOverlay = Boolean((opticMeta && opticMeta.useOverlay) || sp.hasScopeOverlay);
    if (usesOverlay) {
      activeModel.visible = !(this.adsAlpha > 0.72 && !this.reloading);
    } else {
      activeModel.visible = true;
    }

    // Tira LED de municion en K9-Pulse
    if (p && p.ammoBar) {
      const ratio = this.ammo[this.activeIdx] / sp.magSize;
      p.ammoBar.scale.z = Math.max(0.05, ratio);
      if (ratio < 0.25) p.ammoBar.material.color.setHex(0xff4a3a);
      else if (ratio < 0.5) p.ammoBar.material.color.setHex(0xffb84a);
      else p.ammoBar.material.color.setHex(0x4ff5a8);
    }

    // Sub-animacion de cerrojo / corredera / cargador / recarga multi-fase
    this._boltKick = Math.max(0, this._boltKick - dt * 11);
    let relX = 0, relY = 0, relZ = 0, relRx = 0, relRy = 0, relRz = 0;

    if (p) {
      if (this._actionTimer > 0) {
        this._actionTimer -= dt;
        const ap = Math.max(0, Math.min(1, 1 - this._actionTimer / this._actionDuration));
        if (this._actionType === 'pump' && p.pump) {
          const s = Math.sin(ap * Math.PI);
          p.pump.position.z = (p.pumpBaseZ || 0) - s * 0.072;
          if (p.bolt) p.bolt.position.z = (p.boltBaseZ || 0) - s * 0.048;
          if (!this._actionShellEjected && ap >= 0.36) {
            this._actionShellEjected = true;
            this._ejectCurrentShell();
          }
        } else if (this._actionType === 'bolt' && p.bolt && p.boltHandle) {
          let lift = 0, back = 0;
          if (ap < 0.22) { lift = ap / 0.22; }
          else if (ap < 0.50) { lift = 1; back = (ap - 0.22) / 0.28; }
          else if (ap < 0.78) { lift = 1; back = 1 - (ap - 0.50) / 0.28; }
          else { lift = 1 - (ap - 0.78) / 0.22; }
          p.boltHandle.rotation.z = lift * 0.90;
          p.bolt.position.z = (p.boltBaseZ || 0) - back * 0.068;
          if (!this._actionShellEjected && ap >= 0.42) {
            this._actionShellEjected = true;
            this._ejectCurrentShell();
          }
          if (p.rightHand) {
            p.rightHand.position.set(
              p.rightHandBasePos.x + lift * 0.032,
              p.rightHandBasePos.y + lift * 0.076,
              p.rightHandBasePos.z - 0.045 + back * 0.066
            );
          }
        }
        if (this._actionTimer <= 0) {
          this._actionType = 'none';
          this._resetModelSubparts(this.activeIdx);
        }
      } else {
        if (p.bolt && sp.id !== 'SR-90') {
          p.bolt.position.z = (p.boltBaseZ || 0) - this._boltKick * (sp.id === 'G18-Tactical' ? 0.034 : 0.048);
        }
        if (this.reloading) {
          const rp = reloadProg;
          if (sp.id === 'M8-Breacher') {
            // ===== Escopeta: voltear, meter 3 cartuchos rojos 1-a-1, bombear corredera =====
            const cant = smooth(0.0, 0.15, rp) * (1 - smooth(0.90, 1.0, rp));
            relX = -0.025 * cant;
            relY = -0.040 * cant;
            relRx = 0.24 * cant;
            relRz = -0.52 * cant;

            if (rp >= 0.15 && rp < 0.76) {
              const phase = ((rp - 0.15) / 0.61) * 3;
              const cyc = phase - Math.floor(phase); // 0..1 por cartucho
              const push = Math.sin(Math.min(1, cyc / 0.85) * Math.PI);
              if (p.reloadShell) {
                p.reloadShell.visible = cyc < 0.88;
                p.reloadShell.position.set(
                  0.012 * (1 - push),
                  -0.135 + push * 0.132,
                  -0.025 - push * 0.028
                );
                p.reloadShell.rotation.x = (1 - push) * 0.45;
              }
              if (p.leftHand) {
                p.leftHand.position.set(
                  p.leftHandBasePos.x + 0.018 * push,
                  p.leftHandBasePos.y - 0.09 + push * 0.08,
                  p.leftHandBasePos.z + 0.285
                );
                p.leftHand.rotation.set(0.28 * push, 0.2, -0.25);
              }
            } else {
              if (p.reloadShell) p.reloadShell.visible = false;
              if (rp >= 0.76 && rp < 0.92 && p.pump) {
                const pp = Math.sin(((rp - 0.76) / 0.16) * Math.PI);
                p.pump.position.z = (p.pumpBaseZ || 0) - pp * 0.072;
                if (p.bolt) p.bolt.position.z = (p.boltBaseZ || 0) - pp * 0.048;
                if (p.leftHand) {
                  p.leftHand.position.copy(p.leftHandBasePos);
                  p.leftHand.rotation.set(0, 0, 0);
                }
                relY -= pp * 0.024;
                relRx -= pp * 0.10;
              } else if (p.leftHand) {
                p.leftHand.position.copy(p.leftHandBasePos);
                p.leftHand.rotation.set(0, 0, 0);
              }
            }
          } else {
            // ===== Cargador tactico multi-fase (VX-47 / K9-Pulse / SR-90) =====
            const cant = smooth(0.0, 0.16, rp) * (1 - smooth(0.88, 1.0, rp));
            relX = -0.028 * cant;
            relY = -0.062 * cant;
            relZ = 0.024 * cant;
            relRx = -0.24 * cant;
            relRy = 0.18 * cant;
            relRz = 0.34 * cant;

            if (p.mag) {
              let drop = 0;
              if (rp < 0.16) drop = 0;
              else if (rp < 0.36) drop = smooth(0.16, 0.36, rp);
              else if (rp < 0.48) drop = 1.0;
              else if (rp < 0.70) drop = 1.0 - smooth(0.48, 0.70, rp);
              else drop = 0;

              p.mag.visible = !(rp >= 0.36 && rp < 0.48);
              p.mag.position.set(
                p.magBasePos.x - drop * 0.020,
                p.magBasePos.y - drop * 0.19,
                p.magBasePos.z + drop * 0.036
              );
              p.mag.rotation.set(drop * 0.36, 0, drop * 0.14);

              if (p.leftHand) {
                if (rp < 0.70) {
                  // Mano izquierda toma cargador, lo baja y encaja el nuevo
                  const reach = smooth(0.0, 0.16, rp) * (1 - smooth(0.64, 0.74, rp));
                  p.leftHand.position.set(
                    p.leftHandBasePos.x + reach * 0.024,
                    p.leftHandBasePos.y - drop * 0.14 - reach * 0.035,
                    p.leftHandBasePos.z + reach * 0.165 + drop * 0.035
                  );
                  p.leftHand.rotation.set(0.26 * drop, 0.15 * reach, -0.22 * reach);
                } else if (sp.id === 'VX-47' && rp < 0.90) {
                  // Mano izquierda sube a la palanca de carga para acerrojar
                  const ck = Math.sin(((rp - 0.70) / 0.20) * Math.PI);
                  p.leftHand.position.set(
                    p.leftHandBasePos.x + ck * 0.015,
                    p.leftHandBasePos.y + ck * 0.072,
                    p.leftHandBasePos.z + ck * 0.34
                  );
                  p.leftHand.rotation.set(-0.22 * ck, 0, 0);
                  if (p.bolt) p.bolt.position.z = ck * 0.062;
                } else if ((sp.id === 'K9-Pulse' || sp.id === 'VKR-Vector') && rp < 0.90) {
                  // HK slap sobre la manija izquierda de carga
                  const sl = Math.sin(((rp - 0.70) / 0.20) * Math.PI);
                  p.leftHand.position.set(
                    p.leftHandBasePos.x - sl * 0.028,
                    p.leftHandBasePos.y + sl * 0.078,
                    p.leftHandBasePos.z + sl * 0.055
                  );
                  p.leftHand.rotation.set(0.32 * sl, 0, -0.35 * sl);
                  if (p.chargeHandle) {
                    p.chargeHandle.rotation.z = -sl * 0.62;
                    p.chargeHandle.position.z = (sp.id === 'VKR-Vector' ? -0.145 : -0.135) + sl * 0.022;
                  }
                  if (p.bolt) p.bolt.position.z = sl * 0.048;
                } else {
                  p.leftHand.position.copy(p.leftHandBasePos);
                  p.leftHand.rotation.set(0, 0, 0);
                }
              }
            }

            // M249-Valkyrie: levantar y cerrar tapa superior de alimentacion
            if (p.topCover) {
              const open = smooth(0.08, 0.22, rp) * (1 - smooth(0.72, 0.86, rp));
              p.topCover.rotation.x = open * 0.92;
            }

            // SR-90: ciclo manual del cerrojo con la mano derecha al final de la recarga
            if (sp.id === 'SR-90' && rp >= 0.70 && rp < 0.92 && p.bolt && p.boltHandle) {
              const bp = (rp - 0.70) / 0.22;
              let lift = 0, back = 0;
              if (bp < 0.25) lift = bp / 0.25;
              else if (bp < 0.55) { lift = 1; back = (bp - 0.25) / 0.30; }
              else if (bp < 0.80) { lift = 1; back = 1 - (bp - 0.55) / 0.25; }
              else lift = 1 - (bp - 0.80) / 0.20;
              p.boltHandle.rotation.z = lift * 0.90;
              p.bolt.position.z = 0.045 + back * 0.072;
              if (p.rightHand) {
                p.rightHand.position.set(
                  p.rightHandBasePos.x + lift * 0.032,
                  p.rightHandBasePos.y + lift * 0.076,
                  p.rightHandBasePos.z - 0.045 + back * 0.066
                );
              }
            } else if (sp.id === 'SR-90' && p.rightHand) {
              p.rightHand.position.copy(p.rightHandBasePos);
            }
          }
        }
      }
    }

    // Spring-dampers de landDip y retroceso
    this._landDipVel += (-140 * this.landDip - 15 * this._landDipVel) * dt;
    this.landDip += this._landDipVel * dt;

    this._recZVel += (-sp.stiffness * this._recZ - sp.damping * this._recZVel) * dt;
    this._recZ += this._recZVel * dt;
    this._recPitchVel += (-sp.stiffness * this._recPitch - sp.damping * this._recPitchVel) * dt;
    this._recPitch += this._recPitchVel * dt;
    this._recRollVel += (-180 * this._recRoll - 15 * this._recRollVel) * dt;
    this._recRoll += this._recRollVel * dt;

    const maxTilt = this.adsAlpha > 0.5 ? 0.020 : 0.068;
    this.strafeTilt += (-strafeInput * maxTilt - this.strafeTilt) * damp(12);
    this._switchDrop += (0 - this._switchDrop) * damp(14);
    this._crouchBlend += ((isCrouching ? 1 : 0) - this._crouchBlend) * damp(10);
    this._slideBlend += ((isSliding ? 1 : 0) - this._slideBlend) * damp(10);

    // Bobbing al caminar / correr
    this._bobPhase += dt * (grounded && speedNorm > 0.08 ? 8.4 + speedNorm * 3.6 : 1.45);
    const bobScale = (1 - this.adsAlpha * 0.78) * (0.09 + speedNorm * 0.91);
    const bx = Math.cos(this._bobPhase) * 0.0072 * bobScale;
    const by = Math.abs(Math.sin(this._bobPhase)) * 0.0086 * bobScale;

    // Animacion de inspeccion tactica (KeyF)
    let inspX = 0, inspY = 0, inspZ = 0, inspRx = 0, inspRy = 0, inspRz = 0;
    if (this._inspectTimer > 0) {
      this._inspectTimer -= dt;
      if (this.adsAlpha > 0.35 || this.reloading) {
        this._inspectTimer = 0;
      } else {
        const t = Math.max(0, Math.min(1, 1 - this._inspectTimer / this._inspectDuration));
        const env = Math.sin(t * Math.PI);
        const phase2 = Math.sin(Math.max(0, t - 0.15) / 0.85 * Math.PI * 2) * env;
        inspX = -0.055 * env;
        inspY = 0.032 * env;
        inspZ = 0.045 * env;
        inspRx = 0.18 * env;
        inspRy = 0.68 * env;
        inspRz = -0.34 * env + 0.12 * phase2;
      }
    }

    // Animacion FPS de lanzamiento / cooking de granada / humo / molotov
    let wantThrowDrop = 0;
    if (this._cookingGrenade) {
      wantThrowDrop = 0.22;
      if (this._fpsThrowGroup) {
        this._fpsThrowGroup.visible = true;
        const p = this.game && this.game.player;
        const urgent = (p && p.cookFuseLeft > 0 && p.cookFuseLeft < 1.0) ? (1.0 - p.cookFuseLeft) : 0;
        const jitter = urgent * 0.008 * Math.sin((this.game.elapsedTime || 0) * 44);
        this._fpsThrowGroup.position.set(0.11 + jitter, -0.09 + Math.abs(jitter) * 0.5, -0.31);
        this._fpsThrowGroup.rotation.set(-0.32, 0.24, -0.18 + jitter * 4);
        const activeM = this._fpsThrowModels && this._fpsThrowModels[this._activeThrowKey];
        if (activeM) {
          activeM.visible = true;
          if (activeM.userData && activeM.userData.update) activeM.userData.update(this.game.elapsedTime || 0);
        }
      }
    } else if (this._throwTimer > 0) {
      this._throwTimer = Math.max(0, this._throwTimer - dt);
      const tp = 1 - this._throwTimer / this._throwDuration;
      wantThrowDrop = Math.sin(tp * Math.PI) * 0.24;
      if (this._fpsThrowGroup) {
        const activeM = this._fpsThrowModels && this._fpsThrowModels[this._activeThrowKey];
        if (tp < 0.45) {
          // Raise from lower right & pull pin
          const u = tp / 0.45;
          this._fpsThrowGroup.position.set(0.18 - u * 0.08, -0.28 + u * 0.20, -0.28 - u * 0.04);
          this._fpsThrowGroup.rotation.set(0.2 - u * 0.55, 0.25, -0.18);
          if (activeM) {
            activeM.visible = true;
            if (activeM.userData && activeM.userData.setArmed) activeM.userData.setArmed(u);
            if (activeM.userData && activeM.userData.update) activeM.userData.update(this.game.elapsedTime || 0);
          }
        } else {
          if (!this._throwReleased) {
            this._throwReleased = true;
            const cb = this._throwCallback;
            this._throwCallback = null;
            if (cb) cb();
          }
          // Whip forward follow-through with empty hand
          const u = (tp - 0.45) / 0.55;
          this._fpsThrowGroup.position.set(0.10 - u * 0.06, -0.08 - u * 0.28, -0.32 - Math.sin(u * Math.PI) * 0.14);
          this._fpsThrowGroup.rotation.set(-0.35 - u * 0.65, 0.2, -0.12);
          if (activeM) activeM.visible = false;
        }
        if (this._throwTimer <= 0) this._fpsThrowGroup.visible = false;
      }
    } else if (this._fpsThrowGroup && this._fpsThrowGroup.visible) {
      this._fpsThrowGroup.visible = false;
    }
    this._throwDrop += (wantThrowDrop - this._throwDrop) * damp(16);

    const a = this.adsAlpha;
    const crouchY = this._crouchBlend * -0.014;
    const slideTilt = this._slideBlend * -0.26;

    const effAdsY = (this._adsPosY && Number.isFinite(this._adsPosY[this.activeIdx])) ? this._adsPosY[this.activeIdx] : sp.adsPos[1];
    const effAdsZ = (this._adsPosZ && Number.isFinite(this._adsPosZ[this.activeIdx])) ? this._adsPosZ[this.activeIdx] : sp.adsPos[2];
    this.pivot.position.set(
      sp.hipPos[0] + (sp.adsPos[0] - sp.hipPos[0]) * a + bx + inspX + relX,
      sp.hipPos[1] + (effAdsY - sp.hipPos[1]) * a - by - this.landDip - this._switchDrop - this._throwDrop + relY + crouchY + inspY,
      sp.hipPos[2] + (effAdsZ - sp.hipPos[2]) * a + this._recZ + inspZ + relZ
    );
    this.pivot.rotation.set(
      this._recPitch - this.landDip * 0.6 + relRx + inspRx,
      inspRy + relRy,
      this.strafeTilt + this._recRoll + relRz + slideTilt * (1 - a * 0.7) + inspRz
    );
  }
}
