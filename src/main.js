import * as THREE from 'three';
import { VF_APP_VERSION, isTouchDevice } from './config.js';
import { createThrowableModel } from './props_throwables.js';
import { SoundEngine } from './audio.js';
import { GraphicsManager } from './graphics.js';
import { createMilitaryMap, MAP_POOL, MAP_CATALOG } from './map.js';
import { VFXManager } from './vfx.js';
import { WEAPON_SPECS, WeaponSystem } from './weapons.js';
import { SquadDirector, Bot } from './bots.js';
import { GrenadeSystem } from './grenades.js';
import { ArmoryManager } from './armory.js';
import { PlayerController } from './player.js';
import { HUDManager } from './hud.js';
import { MatchManager } from './match.js';
import { SettingsAndMenuUI } from './ui.js';
import { _raySolidBoxesDist, initWasmPhysics, isWasmPhysicsReady } from './physics.js';
import { MultiplayerClient, MP_FEATURE_STATUS, OP_CHAT_MSG } from './net_mp.js';
import { OnlineSessionManager } from './mp_session.js';
import { SocialService } from './social_firebase.js';

// ============================================================================
// NUCLEO DEL JUEGO VANGUARD FIELD V7.2 (TypeScript + Rust WASM + Cloudflare MP)
// ============================================================================
(function bootVanguardField() {
initWasmPhysics().catch(() => {});
const canvas = document.getElementById('game-canvas');
const _lowEndHint = Boolean(
  (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) ||
  (navigator.deviceMemory && navigator.deviceMemory <= 3) ||
  Math.min(window.screen.width || 999, window.screen.height || 999) <= 390
);
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: !_lowEndHint,
  powerPreference: 'high-performance',
  precision: _lowEndHint ? 'mediump' : 'highp',
  alpha: false,
  stencil: false,
  depth: true
});
let _lowGpu = false;
try {
  const gl = renderer.getContext();
  const dbg = gl && gl.getExtension('WEBGL_debug_renderer_info');
  if (dbg) {
    const gpuStr = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
    _lowGpu = /Mali-4|Mali-T|Mali-G5|Adreno.*(3|4|50|51|610)|PowerVR|SwiftShader|llvmpipe/i.test(gpuStr);
  }
} catch (_) { /* ignore */ }
window.__VF_LOW_END__ = Boolean(_lowEndHint || _lowGpu);
const scene = new THREE.Scene();
const vpW = (window.visualViewport && window.visualViewport.width) || window.innerWidth;
const vpH = (window.visualViewport && window.visualViewport.height) || window.innerHeight;
const camera = new THREE.PerspectiveCamera(75, vpW / Math.max(1, vpH), 0.04, 210);
scene.add(camera);

// ============================================================================
// ESCENARIO 3D DE ARMERIA (REUTILIZA EL MISMO RENDERER WEBGL)
// ============================================================================
const armoryScene = new THREE.Scene();
armoryScene.background = new THREE.Color(0x161c15);
const armoryCamera = new THREE.PerspectiveCamera(38, vpW / Math.max(1, vpH), 0.05, 20);
armoryCamera.position.set(0, 0.14, 1.48);
armoryCamera.lookAt(0, -0.02, 0);

const armoryHemi = new THREE.HemisphereLight(0xf6f0df, 0x262e23, 1.6);
armoryScene.add(armoryHemi);
const armoryKey = new THREE.DirectionalLight(0xfff0d0, 2.6);
armoryKey.position.set(1.8, 2.2, 2.4);
armoryScene.add(armoryKey);
const armoryRim = new THREE.DirectionalLight(0x68b8ff, 1.4);
armoryRim.position.set(-2.2, 1.2, -1.8);
armoryScene.add(armoryRim);

const armoryPedestal = new THREE.Mesh(
  new THREE.CylinderGeometry(0.62, 0.72, 0.06, 24),
  new THREE.MeshStandardMaterial({ color: 0x22291f, roughness: 0.65, metalness: 0.42 })
);
armoryPedestal.position.set(0, -0.14, 0);
armoryScene.add(armoryPedestal);

const armoryRing = new THREE.Mesh(
  new THREE.RingGeometry(0.52, 0.56, 32),
  new THREE.MeshBasicMaterial({ color: 0xdfa02c, side: THREE.DoubleSide })
);
armoryRing.rotation.x = -Math.PI * 0.5;
armoryRing.position.set(0, -0.105, 0);
armoryScene.add(armoryRing);

const armoryHolder = new THREE.Group();
armoryHolder.position.set(0, 0.09, 0);
armoryScene.add(armoryHolder);

const world = null;
const staticPhysMat = null;
const playerMat = null;

const shootRay = new THREE.Raycaster();
const tmpShotDir = new THREE.Vector3();
const tmpStart = new THREE.Vector3();
const tmpEnd = new THREE.Vector3();
const tmpBotOrig = new THREE.Vector3();
const tmpBotTarget = new THREE.Vector3();
const tmpBotDir = new THREE.Vector3();
const tmpBotEnd = new THREE.Vector3();
const tmpRight = new THREE.Vector3();
const tmpCamLook = new THREE.Vector3();
const _hitTargets = [];
const _wallHits = [];
const _entityHits = [];

const Game = {
  scene,
  camera,
  renderer,
  world,
  staticPhysMat,
  playerMat,
  isTouch: isTouchDevice,
  bots: [],
  botRespawns: [],
  elapsedTime: 0,
  adminState: {
    godMode: false,
    infiniteAmmo: false,
    noRecoil: false,
    superSpeed: false
  },
  adminPlaceKind: 'crate',
  armoryPreview: {
    active: false,
    weaponIdx: -1,
    isGrenade: false,
    grenadeModel: null,
    grenadeType: 'frag',
    grenadeSkin: 'default',
    yaw: 0.65,
    pitch: 0.08
  },

  audio: new SoundEngine(),
  gfx: new GraphicsManager(renderer, scene, camera),
  vfx: new VFXManager(scene),
  hud: new HUDManager(null),
  mpClient: new MultiplayerClient(),
  social: new SocialService(),

  applyGraphicsQuality(level) {
    this.gfx.setQuality(level);
    const preset = GraphicsManager.PRESETS[this.gfx.quality] || GraphicsManager.PRESETS.medium;
    const dynLights = preset.dynamicLights !== false;
    if (this.weapons && typeof this.weapons.setDynamicLights === 'function') {
      this.weapons.setDynamicLights(dynLights);
    }
    if (this.vfx && typeof this.vfx.setDynamicLights === 'function') {
      this.vfx.setDynamicLights(dynLights);
    }
    if (this.map && typeof this.map.setLowMode === 'function') {
      this.map.setLowMode(this.gfx.quality === 'low');
    }
  },

  setAutoFps(enabled) {
    if (this.gfx && typeof this.gfx.setAutoFps === 'function') {
      this.gfx.setAutoFps(enabled);
    }
  },

  openArmoryGrenadePreview(type = 'frag', skinId = 'default') {
    this.closeArmoryPreview();
    if (typeof createThrowableModel !== 'function') return;
    const safeType = (type === 'smoke' || type === 'molotov') ? type : 'frag';
    const safeSkin = (safeType === 'frag' && skinId === 'navidad') ? 'navidad' : 'default';
    const mdl = createThrowableModel(safeType, safeSkin, 1.0);
    if (mdl.userData && typeof mdl.userData.setArmed === 'function') {
      mdl.userData.setArmed(1);
    }
    while (armoryHolder.children.length > 0) armoryHolder.remove(armoryHolder.children[0]);
    armoryHolder.rotation.set(0, 0, 0);
    mdl.position.set(0, 0, 0);
    mdl.rotation.set(0, 0, 0);
    mdl.scale.set(1, 1, 1);
    armoryHolder.add(mdl);
    armoryHolder.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(mdl);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.25);
    const scale = 0.36 / maxDim;
    mdl.scale.setScalar(scale);
    mdl.position.set(-center.x * scale, -(center.y - armoryHolder.position.y) * scale - 0.04, -center.z * scale);
    armoryHolder.rotation.set(0.14, 0.55, 0);
    this.armoryPreview.active = true;
    this.armoryPreview.weaponIdx = -1;
    this.armoryPreview.isGrenade = true;
    this.armoryPreview.grenadeModel = mdl;
    this.armoryPreview.grenadeType = safeType;
    this.armoryPreview.grenadeSkin = safeSkin;
    this.armoryPreview.yaw = 0.55;
    this.armoryPreview.pitch = 0.14;
  },

  openArmoryPreview(idx) {
    const safeIdx = Math.max(0, Math.min(WEAPON_SPECS.length - 1, Math.floor(Number(idx) || 0)));
    if (this.armoryPreview.active && !this.armoryPreview.isGrenade && this.armoryPreview.weaponIdx === safeIdx) return;
    if (this.armoryPreview.grenadeModel) {
      armoryHolder.remove(this.armoryPreview.grenadeModel);
      this.armoryPreview.grenadeModel = null;
      this.armoryPreview.isGrenade = false;
    }
    if (this.armoryPreview.weaponIdx >= 0) {
      this.weapons.restoreModelFromPreview(this.armoryPreview.weaponIdx);
    }
    const mdl = this.weapons.detachModelForPreview(safeIdx);
    while (armoryHolder.children.length > 0) armoryHolder.remove(armoryHolder.children[0]);
    armoryHolder.rotation.set(0, 0, 0);
    mdl.position.set(0, 0, 0);
    mdl.rotation.set(0, 0, 0);
    mdl.scale.set(1, 1, 1);
    armoryHolder.add(mdl);
    armoryHolder.updateMatrixWorld(true);
    // Compute bounding box only from visible weapon meshes (ignoring hidden hands & muzzle flash)
    const box = new THREE.Box3();
    const tmpBox = new THREE.Box3();
    mdl.traverse((ch) => {
      if (!ch.isMesh || !ch.visible) return;
      let cur = ch;
      while (cur && cur !== mdl) {
        if (!cur.visible) return;
        cur = cur.parent;
      }
      tmpBox.setFromObject(ch);
      if (!tmpBox.isEmpty()) box.union(tmpBox);
    });
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const scale = Math.min(0.92 / Math.max(size.x, size.z, 0.32), 0.32 / Math.max(size.y, 0.14));
    mdl.scale.setScalar(scale);
    mdl.position.set(-center.x * scale, -(center.y - armoryHolder.position.y) * scale, -center.z * scale);
    // Rotate sideways so player sees the full iconic weapon silhouette
    armoryHolder.rotation.set(0.08, -1.18, 0);

    this.armoryPreview.active = true;
    this.armoryPreview.weaponIdx = safeIdx;
    this.armoryPreview.yaw = -1.18;
    this.armoryPreview.pitch = 0.08;
    if (this.armory) this.weapons.applySkin(this.armory.equippedSkin);
  },

  reframeArmoryPreview() {
    if (!this.armoryPreview.active || this.armoryPreview.weaponIdx < 0) return;
    const mdl = armoryHolder.children[0];
    if (!mdl) return;
    const prevYaw = this.armoryPreview.yaw;
    const prevPitch = this.armoryPreview.pitch;
    armoryHolder.rotation.set(0, 0, 0);
    mdl.position.set(0, 0, 0);
    mdl.rotation.set(0, 0, 0);
    mdl.scale.set(1, 1, 1);
    armoryHolder.updateMatrixWorld(true);
    const box = new THREE.Box3();
    const tmpBox = new THREE.Box3();
    mdl.traverse((ch) => {
      if (!ch.isMesh || !ch.visible) return;
      let cur = ch;
      while (cur && cur !== mdl) {
        if (!cur.visible) return;
        cur = cur.parent;
      }
      tmpBox.setFromObject(ch);
      if (!tmpBox.isEmpty()) box.union(tmpBox);
    });
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const scale = Math.min(0.92 / Math.max(size.x, size.z, 0.32), 0.32 / Math.max(size.y, 0.14));
    mdl.scale.setScalar(scale);
    mdl.position.set(-center.x * scale, -(center.y - armoryHolder.position.y) * scale, -center.z * scale);
    armoryHolder.rotation.set(prevPitch, prevYaw, 0);
  },

  measureAimRange() {
    tmpShotDir.set(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
    shootRay.set(camera.position, tmpShotDir);
    shootRay.near = 0.2;
    shootRay.far = 120;
    _wallHits.length = 0;
    if (this.map && this.map.wallMeshes) {
      shootRay.intersectObjects(this.map.wallMeshes, true, _wallHits);
    }
    let minD = _wallHits.length ? _wallHits[0].distance : 0;
    if (this.bots && this.bots.length) {
      _hitTargets.length = 0;
      for (let i = 0; i < this.bots.length; i++) {
        const b = this.bots[i];
        if (b && b.alive) {
          for (let j = 0; j < b.hitMeshes.length; j++) _hitTargets.push(b.hitMeshes[j]);
        }
      }
      _entityHits.length = 0;
      if (_hitTargets.length) shootRay.intersectObjects(_hitTargets, false, _entityHits);
      if (_entityHits.length && (minD === 0 || _entityHits[0].distance < minD)) minD = _entityHits[0].distance;
    }
    return minD;
  },

  closeArmoryPreview() {
    if (!this.armoryPreview.active && this.armoryPreview.weaponIdx < 0 && !this.armoryPreview.grenadeModel) return;
    while (armoryHolder.children.length > 0) armoryHolder.remove(armoryHolder.children[0]);
    if (this.armoryPreview.grenadeModel) {
      this.armoryPreview.grenadeModel = null;
      this.armoryPreview.isGrenade = false;
    }
    if (this.armoryPreview.weaponIdx >= 0) {
      this.weapons.restoreModelFromPreview(this.armoryPreview.weaponIdx);
    }
    this.armoryPreview.active = false;
    this.armoryPreview.weaponIdx = -1;
  },

  clearBots() {
    for (let i = 0; i < this.bots.length; i++) {
      this.bots[i].dispose();
    }
    this.bots.length = 0;
    this.botRespawns.length = 0;
  },

  spawnBots(count, difficulty, mode, opts = {}) {
    this.clearBots();
    const n = Math.max(0, Math.min(8, Math.floor(Number(count) || 0)));
    if (n <= 0) return;
    const allyPool = this.map.allySpawns;
    const enemyPool = mode === 'tdm' ? this.map.enemySpawns : this.map.ffaSafeSpawns;

    const pickClass = (i, isBoss) => {
      if (isBoss) return 'breacher';
      const r = i % 4;
      if (r === 1) return 'breacher';
      if (r === 3) return 'sniper';
      return 'assault';
    };

    if (mode === 'tdm') {
      const allies = Math.max(1, Math.floor(n / 2));
      const enemies = Math.max(2, n - allies + 1);
      for (let i = 0; i < allies; i++) {
        const sp = allyPool[(i + 1) % allyPool.length];
        const b = new Bot(this, i + 1, 'ally', difficulty, sp, pickClass(i, false), false);
        b.reset(sp);
        this.bots.push(b);
      }
      for (let i = 0; i < enemies; i++) {
        const sp = enemyPool[i % enemyPool.length];
        const b = new Bot(this, allies + i + 1, 'enemy', difficulty, sp, pickClass(i, false), false);
        b.reset(sp);
        this.bots.push(b);
      }
    } else if (mode === 'waves') {
      const bossWave = Boolean(opts.bossWave);
      for (let i = 0; i < n; i++) {
        const isBoss = bossWave && i === 0;
        const sp = enemyPool[i % enemyPool.length];
        const b = new Bot(this, i + 1, 'enemy', difficulty, sp, pickClass(i, isBoss), isBoss);
        b.reset(sp);
        this.bots.push(b);
      }
    } else {
      for (let i = 0; i < n; i++) {
        const sp = enemyPool[i % enemyPool.length];
        const b = new Bot(this, i + 1, 'enemy', difficulty, sp, pickClass(i, false), false);
        b.reset(sp);
        this.bots.push(b);
      }
    }
  },

  scheduleBotRespawn(bot, delaySec = 2.5) {
    if (!bot) return;
    this.botRespawns.push({ bot, timer: delaySec });
  },

  getPlayerGrenadeThrowParams() {
    if (!this.player) return null;
    camera.getWorldDirection(tmpCamLook);
    const origin = this.player.getEyePosition();
    // Right-hand release point: keeps the predictive arc visible as a curve
    const rLen = Math.hypot(tmpCamLook.x, tmpCamLook.z) || 1;
    const rightX = -tmpCamLook.z / rLen;
    const rightZ = tmpCamLook.x / rLen;
    origin.x += tmpCamLook.x * 0.48 + rightX * 0.24;
    origin.y += tmpCamLook.y * 0.48 - 0.2;
    origin.z += tmpCamLook.z * 0.48 + rightZ * 0.24;
    const dir = { x: tmpCamLook.x, y: Math.min(0.88, tmpCamLook.y + 0.14), z: tmpCamLook.z };
    return { origin, dir, speed: 17.5 };
  },

  updatePlayerGrenadePreview() {
    if (!this.grenades || !this.grenades.updateTrajectoryPreview) return false;
    const tp = this.getPlayerGrenadeThrowParams();
    if (!tp) return false;
    return this.grenades.updateTrajectoryPreview(tp.origin, tp.dir, tp.speed);
  },

  detonatePlayerHeldGrenade(type, isXmas) {
    if (!this.player || !this.grenades || !this.grenades.detonateInHand) return false;
    const tp = this.getPlayerGrenadeThrowParams();
    const origin = tp ? tp.origin : this.player.getEyePosition();
    this.grenades.detonateInHand(origin, this.player, type, isXmas);
    return true;
  },

  throwPlayerGrenade(type, isXmas, fuseOverride = null) {
    if (!this.player || !this.player.alive || !this.grenades) return false;
    const armory = this.armory;
    const safeType = (type === 'smoke' || type === 'molotov' || type === 'frag')
      ? type
      : ((armory && armory.equippedGrenade) || 'frag');
    const useXmas = (typeof isXmas === 'boolean')
      ? isXmas
      : Boolean(safeType === 'frag' && armory && armory.grenadeSkin === 'navidad');
    const safeSkin = (safeType === 'frag' && useXmas) ? 'navidad' : 'default';
    const tp = this.getPlayerGrenadeThrowParams();
    if (!tp) return false;
    this.grenades.throwGrenade(tp.origin, tp.dir, tp.speed, this.player, false, safeType, safeSkin, fuseOverride);
    return true;
  },

  clearDynamicProps() {
    if (this.map && typeof this.map.clearDynamicProps === 'function') {
      this.map.clearDynamicProps();
    }
    if (this.grenades && typeof this.grenades.clear === 'function') {
      this.grenades.clear();
    }
  },

  adminQuickPlace() {
    return this.adminSpawn(this.adminPlaceKind || 'crate');
  },

  adminSpawn(kind) {
    if (!this.player || !this.player.body || !this.map) return false;
    camera.getWorldDirection(tmpCamLook);
    const lenXZ = Math.hypot(tmpCamLook.x, tmpCamLook.z) || 1;
    const fx = tmpCamLook.x / lenXZ;
    const fz = tmpCamLook.z / lenXZ;
    const maxB = (this.map.bounds || 29) - 1.6;
    const px = this.player.body.position.x;
    const pz = this.player.body.position.z;
    const sx = Math.max(-maxB, Math.min(maxB, px + fx * 4.2));
    const sz = Math.max(-maxB, Math.min(maxB, pz + fz * 4.2));
    const pFootY = this.player.body.position.y - (this.player.radius || 0.40);
    const gy = this.map.getGroundHeight ? this.map.getGroundHeight(sx, sz, pFootY + 0.5) : 0;

    if (kind === 'crate') {
      if (this.map.spawnDynamicCrate) {
        this.map.spawnDynamicCrate(sx, gy, sz, 1.0);
        return true;
      }
      return false;
    }
    if (kind === 'medkit' || kind === 'ammo') {
      if (this.map.spawnDynamicPickup) {
        this.map.spawnDynamicPickup(kind, sx, gy, sz);
        return true;
      }
      return false;
    }

    if (kind === 'dummy' || kind === 'enemy' || kind === 'boss' || kind === 'ally') {
      const nextId = this.bots.reduce((m, b) => Math.max(m, (b && b.id) || 0), 0) + 1;
      const isBoss = kind === 'boss';
      const team = kind === 'ally' ? 'ally' : 'enemy';
      const diff = (this.match && this.match.difficulty) || 'normal';
      const cls = isBoss ? 'breacher' : (kind === 'dummy' ? 'assault' : (nextId % 3 === 0 ? 'sniper' : 'assault'));
      const sp = new THREE.Vector3(sx, gy + 0.9, sz);
      const b = new Bot(this, nextId, team, diff, sp, cls, isBoss);
      b.reset(sp);
      if (kind === 'dummy') {
        b.isDummy = true;
        b.name = 'DIANA #' + nextId;
        b.yaw = Math.atan2(px - sx, pz - sz);
        if (b.visual && b.visual.root) b.visual.root.rotation.y = b.yaw;
      } else {
        b.isDummy = false;
      }
      this.bots.push(b);
      return true;
    }
    return false;
  },

  currentMapId: 'de_polvo',

  pickRandomMapId() {
    return MAP_POOL[Math.floor(Math.random() * MAP_POOL.length)];
  },

  loadMap(mapId) {
    const safeId = MAP_POOL.includes(mapId) ? mapId : 'de_polvo';
    if (this.map && this.map.name === safeId) {
      if (this.gfx && this.gfx.applyMapTheme) this.gfx.applyMapTheme(this.map.theme || 'desert');
      return this.map;
    }
    if (this.clearBots) this.clearBots();
    if (this.clearDynamicProps) this.clearDynamicProps();
    if (this.map && typeof this.map.dispose === 'function') {
      this.map.dispose();
    }
    const nextMap = createMilitaryMap(scene, world, renderer, staticPhysMat, isTouchDevice, safeId);
    this.map = nextMap;
    this.arena = nextMap;
    this.currentMapId = safeId;
    if (this.gfx && this.gfx.applyMapTheme) {
      this.gfx.applyMapTheme(nextMap.theme || 'desert');
    }
    if (typeof nextMap.setLowMode === 'function' && this.gfx) {
      nextMap.setLowMode(this.gfx.quality === 'low');
    }
    if (this.hud) {
      this.hud._radarBase = null;
      this.hud._radarBaseMap = null;
    }
    if (renderer.shadowMap && renderer.shadowMap.enabled) {
      renderer.shadowMap.needsUpdate = true;
    }
    if (this.audio && this.audio.setWindForMap && this.match && this.match.state !== 'menu' && this.match.state !== 'loading') {
      this.audio.setWindForMap(nextMap.theme || 'desert');
    }
    return nextMap;
  },

  _classifyImpactSurface(mesh) {
    if (!mesh) return 'concrete';
    const ud = mesh.userData || {};
    if (ud.surface === 'metal' || ud.surface === 'wood' || ud.surface === 'concrete') return ud.surface;
    if (ud.isCrate || ud.isWood) return 'wood';
    const name = String(mesh.name || (mesh.parent && mesh.parent.name) || '').toLowerCase();
    if (name.includes('crate') || name.includes('wood') || name.includes('madera') || name.includes('caja')) return 'wood';
    if (name.includes('metal') || name.includes('car') || name.includes('auto') || name.includes('veh') || name.includes('container') || name.includes('barrel') || name.includes('door')) return 'metal';
    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (mat && typeof mat.metalness === 'number' && mat.metalness >= 0.42) return 'metal';
    return 'concrete';
  },

  firePlayerWeapon(spec, adsAlpha) {
    if (this.squadDirector && this.player && this.player.body) {
      this.squadDirector.notifyGunfire('ally', this.player.body.position, true);
    }
    const spread = spec.spread + (spec.adsSpread - spec.spread) * adsAlpha;
    const crouchMul = this.player.isCrouching ? 0.72 : 1.0;
    const effSpread = spread * crouchMul;

    _hitTargets.length = 0;
    const isTdm = this.match.mode === 'tdm';
    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i];
      if (!b.alive) continue;
      if (isTdm && (b.team === 'ally' || b.inOwnSafeZone)) continue;
      for (let j = 0; j < b.hitMeshes.length; j++) _hitTargets.push(b.hitMeshes[j]);
    }
    if (this.match.isOnline && this.online && typeof this.online.getRemoteHitMeshes === 'function') {
      this.online.getRemoteHitMeshes(_hitTargets);
    }

    let hitAny = false;
    let hitHead = false;
    let killedAny = false;
    let wallSoundPlayed = false;

    for (let p = 0; p < spec.pellets; p++) {
      tmpShotDir.set(0, 0, -1).applyQuaternion(camera.quaternion);
      tmpShotDir.x += (Math.random() - 0.5) * effSpread * 2;
      tmpShotDir.y += (Math.random() - 0.5) * effSpread * 2;
      tmpShotDir.z += (Math.random() - 0.5) * effSpread * 2;
      tmpShotDir.normalize();

      shootRay.set(camera.position, tmpShotDir);
      shootRay.near = 0.1;
      shootRay.far = 110;

      _wallHits.length = 0;
      shootRay.intersectObjects(this.map.wallMeshes, true, _wallHits);
      const wallDist = _wallHits.length ? _wallHits[0].distance : 110;

      _entityHits.length = 0;
      if (_hitTargets.length > 0) {
        shootRay.intersectObjects(_hitTargets, false, _entityHits);
      }

      tmpRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
      tmpStart.copy(camera.position)
        .addScaledVector(tmpShotDir, 0.72)
        .addScaledVector(tmpRight, adsAlpha > 0.6 ? 0.0 : 0.14);
      tmpStart.y -= adsAlpha > 0.6 ? 0.06 : 0.10;

      if (_entityHits.length && _entityHits[0].distance < wallDist) {
        const hit = _entityHits[0];
        const ud = hit.object.userData || {};
        const isHead = ud.hitZone === 'head';
        if (ud.isRemotePlayer && this.online) {
          this.online.notifyHit(ud.remotePlayerId, this.weapons.activeIdx, isHead, hit.distance);
          hitAny = true;
          if (isHead) hitHead = true;
        } else {
          const dmg = spec.damage * (isHead ? (spec.headshotMul || 2.0) : 1.0);
          const bot = ud.bot;
          if (bot) {
            const killed = bot.takeDamage(dmg, this.player, isHead);
            hitAny = true;
            if (isHead) hitHead = true;
            if (killed) killedAny = true;
          }
        }
        const nrm = hit.face ? hit.face.normal : null;
        this.vfx.spawnImpact(hit.point, true, this.gfx.vfxScale, nrm);
        this.vfx.spawnTracer(tmpStart, hit.point, isHead ? 0xffd166 : 0xf4cf84);
        if (this.squadDirector && this.squadDirector.recordSuppression) {
          this.squadDirector.recordSuppression('ally', hit.point);
        }
      } else if (_wallHits.length) {
        const wHit = _wallHits[0];
        const nrm = wHit.face ? wHit.face.normal : null;
        this.vfx.spawnImpact(wHit.point, false, this.gfx.vfxScale, nrm);
        this.vfx.spawnTracer(tmpStart, wHit.point, 0xf4cf84);
        if (!wallSoundPlayed && this.audio && this.audio.playImpact) {
          wallSoundPlayed = true;
          const surf = this._classifyImpactSurface(wHit.object);
          this.audio.playImpact(surf, wHit.point, { volume: 0.72, ricochet: Math.random() < 0.42 });
        }
        if (this.squadDirector && this.squadDirector.recordSuppression) {
          this.squadDirector.recordSuppression('ally', wHit.point);
        }
      } else {
        tmpEnd.copy(camera.position).addScaledVector(tmpShotDir, 60);
        this.vfx.spawnTracer(tmpStart, tmpEnd, 0xf4cf84);
      }
    }

    if (hitAny) {
      if (killedAny) {
        this.audio.playKill(hitHead);
        this.hud.showHitmarker('kill');
      } else {
        this.audio.playHit(hitHead);
        this.hud.showHitmarker(hitHead ? 'head' : 'normal');
      }
    }
  },

  fireBotWeapon(bot, target) {
    if (this.squadDirector) {
      this.squadDirector.notifyGunfire(bot.team, bot.pos, false);
    }
    const botEyeY = (bot.groundY || 0) + (bot.isSliding ? 0.72 : (bot.isBoss ? 1.88 : 1.52)) + (bot.jumpOffsetY || 0);
    tmpBotOrig.set(bot.pos.x, botEyeY, bot.pos.z);

    let tY;
    if (target.isPlayer) {
      const pEye = (this.player && this.player.eyeOffset) ? this.player.eyeOffset : 1.18;
      tY = (this.player && this.player.downed) ? (target.pos.y + 0.25) : (target.pos.y + pEye - 0.14);
    } else {
      const ent = target.ent;
      tY = ((ent && ent.groundY) || 0) + ((ent && ent.downed) ? 0.36 : ((ent && ent.isSliding) ? 0.65 : 1.35)) + ((ent && ent.jumpOffsetY) || 0);
    }
    tmpBotTarget.set(target.pos.x, tY, target.pos.z);

    // Record incoming bullet suppression near the target area
    if (this.squadDirector && this.squadDirector.recordSuppression) {
      this.squadDirector.recordSuppression(bot.team, tmpBotTarget);
    }

    const solidBoxes = (this.map && this.map.solidBoxes) || [];
    const directDist = tmpBotOrig.distanceTo(tmpBotTarget);
    if (directDist < 0.05) return;

    // 1. Strict direct line wall occlusion check (NEVER allow bot bullets through walls!)
    tmpBotDir.copy(tmpBotTarget).sub(tmpBotOrig).multiplyScalar(1 / directDist);
    const directWall = _raySolidBoxesDist(
      tmpBotOrig.x, tmpBotOrig.y, tmpBotOrig.z,
      tmpBotDir.x, tmpBotDir.y, tmpBotDir.z,
      directDist,
      solidBoxes
    );
    if (directWall < directDist - 0.16) {
      tmpBotEnd.copy(tmpBotOrig).addScaledVector(tmpBotDir, directWall);
      this.vfx.spawnTracer(tmpBotOrig, tmpBotEnd, bot.isBoss ? 0xff7b54 : 0xe9c46a);
      this.vfx.spawnImpact(tmpBotEnd, false, this.gfx.vfxScale, null);
      if (this.audio && this.audio.playImpact) {
        this.audio.playImpact('concrete', tmpBotEnd, { volume: 0.48, ricochet: false });
      }
      return;
    }

    // 2. Apply weapon spread and check spread ray against solid walls too
    const sp = bot.cfg.spread;
    tmpBotDir.x += (Math.random() - 0.5) * sp * 2;
    tmpBotDir.y += (Math.random() - 0.5) * sp * 1.4;
    tmpBotDir.z += (Math.random() - 0.5) * sp * 2;
    tmpBotDir.normalize();

    const spreadWall = _raySolidBoxesDist(
      tmpBotOrig.x, tmpBotOrig.y, tmpBotOrig.z,
      tmpBotDir.x, tmpBotDir.y, tmpBotDir.z,
      directDist,
      solidBoxes
    );
    if (spreadWall < directDist - 0.16) {
      tmpBotEnd.copy(tmpBotOrig).addScaledVector(tmpBotDir, spreadWall);
      this.vfx.spawnTracer(tmpBotOrig, tmpBotEnd, bot.isBoss ? 0xff7b54 : 0xe9c46a);
      this.vfx.spawnImpact(tmpBotEnd, false, this.gfx.vfxScale, null);
      if (this.audio && this.audio.playImpact) {
        this.audio.playImpact('concrete', tmpBotEnd, { volume: 0.48, ricochet: false });
      }
      return;
    }

    const rawHit = Math.max(0.14, (1 - directDist * 0.016 - sp * 4.0) * (bot.cfg.hitScale || 1.0));
    const slideEvade = target.isPlayer
      ? ((this.player && this.player.isSliding) ? 0.20 : 0)
      : ((target.ent && target.ent.isSliding) ? 0.20 : 0);
    const jumpEvade = target.isPlayer
      ? ((this.player && !this.player.onGround) ? 0.10 : 0)
      : ((target.ent && target.ent.isJumping) ? 0.12 : 0);
    const hitChance = Math.max(0.08, Math.min(0.95, rawHit - slideEvade - jumpEvade));
    tmpBotEnd.copy(tmpBotOrig).addScaledVector(tmpBotDir, directDist);
    this.vfx.spawnTracer(tmpBotOrig, tmpBotEnd, bot.isBoss ? 0xff7b54 : 0xe9c46a);

    if (Math.random() < hitChance) {
      if (target.isPlayer) {
        this.player.damage(bot.cfg.dmg, bot.pos, bot.name, bot.weaponId || 'VX-47', false);
      } else if (target.ent && typeof target.ent.takeDamage === 'function') {
        target.ent.takeDamage(bot.cfg.dmg, bot, false);
      }
    }
  }
};

// Complete circular references
armoryScene.environment = scene.environment;
Game.hud.game = Game;
Game.map = createMilitaryMap(scene, world, renderer, staticPhysMat, isTouchDevice, 'de_polvo');
Game.arena = Game.map;
Game.currentMapId = Game.map.name;
if (Game.gfx && Game.gfx.applyMapTheme) Game.gfx.applyMapTheme(Game.map.theme || 'desert');
Game.armory = new ArmoryManager(Game);
Game.grenades = new GrenadeSystem(Game);
Game.squadDirector = new SquadDirector(Game);
Game.match = new MatchManager(Game);
Game.player = new PlayerController(Game);
Game.weapons = new WeaponSystem(camera, Game);
if (Game.armory && Array.isArray(Game.armory.equippedOptics)) {
  for (let i = 0; i < WEAPON_SPECS.length; i++) {
    Game.weapons.setWeaponOptic(i, Game.armory.getOpticId(i));
  }
}
Game.weapons.applySkin(Game.armory.equippedSkin);
Game.online = new OnlineSessionManager(Game);
Game.ui = new SettingsAndMenuUI(Game);
Game.online.loadConfig().catch(() => {});
Game.social.init().catch(() => {});
Game.mpClient.onMessage((msg) => {
  if (Game.online && typeof Game.online.handleServerMessage === 'function') {
    Game.online.handleServerMessage(msg);
  } else if (msg && msg.op === OP_CHAT_MSG && Game.ui && typeof Game.ui.appendChatMessage === 'function') {
    Game.ui.appendChatMessage(msg);
  }
});

const handleViewportResize = () => {
  if (Game.gfx && Game.gfx.onResize) Game.gfx.onResize();
  const vv = window.visualViewport;
  const w = Math.max(1, Math.round((vv && vv.width) || window.innerWidth));
  const h = Math.max(1, Math.round((vv && vv.height) || window.innerHeight));
  armoryCamera.aspect = w / h;
  armoryCamera.updateProjectionMatrix();
};
window.addEventListener('resize', handleViewportResize);
window.addEventListener('orientationchange', () => {
  handleViewportResize();
  setTimeout(handleViewportResize, 150);
});
document.addEventListener('fullscreenchange', handleViewportResize);
document.addEventListener('webkitfullscreenchange', handleViewportResize);
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', handleViewportResize);
}

// Lightweight verification hooks
window.__VF_GAME__ = {
  get version() { return VF_APP_VERSION; },
  get mapId() { return Game.map ? Game.map.name : 'de_polvo'; },
  get mapPool() { return MAP_POOL.slice(); },
  get mapCatalog() { return MAP_CATALOG; },
  pickRandomMapId() { return Game.pickRandomMapId(); },
  loadMap(id) {
    const m = Game.loadMap(id);
    if (Game.player && m && m.playerStartSpawn) {
      Game.player.spawnAt(m.playerStartSpawn, m.playerStartSpawn.yaw || 0);
      Game.player.syncCamera();
    }
    return m ? m.name : null;
  },
  get drawCalls() { return renderer.info.render.calls; },
  get triangles() { return renderer.info.render.triangles; },
  get weaponId() { return Game.weapons.spec.id; },
  get matchState() { return Game.match.state; },
  get matchMode() { return Game.match.mode; },
  get playerHp() { return Game.player.hp; },
  get playerAlive() { return Game.player.alive; },
  get playerSpeed() { return Game.player.speedNorm; },
  get playerPos() {
    const p = Game.player.body.position;
    return { x: p.x, y: p.y, z: p.z };
  },
  get inSafeZone() { return Game.player.inOwnSafeZone; },
  get coins() { return Game.armory.coins; },
  get equippedSkin() { return Game.armory.equippedSkin; },
  get loadout() { return Game.weapons.loadout.slice(); },
  get botCount() { return Game.bots.length; },
  get botsInfo() { return Game.bots.map((b) => ({ id: b.id, team: b.team, cls: b.botClass, x: +b.pos.x.toFixed(2), z: +b.pos.z.toFixed(2), alive: b.alive })); },
  switchWeapon(idx) { Game.weapons.switchTo(idx); },
  switchSlot(slot) { Game.weapons.switchSlot(slot); },
  applySkin(id) { return Game.armory.equipSkin(id); },
  equipOptic(wIdx, opticId) {
    const r = Game.armory.equipOptic(wIdx, opticId);
    if (Game.armoryPreview.active && Game.armoryPreview.weaponIdx === wIdx) Game.reframeArmoryPreview();
    if (Game.ui && Game.ui._updateArmoryOpticLabel) Game.ui._updateArmoryOpticLabel();
    return r;
  },
  getWeaponOptic(wIdx) { return Game.weapons.getWeaponOptic(wIdx); },
  setAds(flag) {
    if (Game.player) Game.player.touchAiming = Boolean(flag);
    if (flag && Game.weapons) Game.weapons.adsAlpha = 1.0;
  },
  setArmoryYaw(y) {
    if (Game.armoryPreview) Game.armoryPreview.yaw = Number(y) || 0;
  },
  setPlayerPose(x, z, yaw = 0, pitch = 0, forceY = undefined) {
    if (!Game.player || !Game.player.body) return;
    const gy = Number.isFinite(forceY) ? forceY : (Game.map && Game.map.getGroundHeight ? Game.map.getGroundHeight(x, z, 6.5) : 0);
    Game.player.body.position.set(x, gy + (Game.player.radius || 0.40), z);
    Game.player.body.velocity.set(0, 0, 0);
    Game.player.yaw = yaw;
    Game.player.pitch = pitch;
    Game.player.syncCamera();
  },
  openArmory(idx = 0) {
    Game.ui._armoryWeaponIdx = idx;
    Game.ui.openArmory();
  },
  confirmLoadout(a, b) {
    Game.match.confirmLoadout([a, b]);
  },
  startSolo(mode = 'ffa') {
    Game.ui.hideAllScreens();
    Game.match.startMatch({ mode, difficulty: 'normal', botCount: 6 });
  },
  startAdmin() {
    Game.ui.hideAllScreens();
    Game.match.startMatch({ mode: 'admin', difficulty: 'normal', botCount: 0 });
  },
  equipGrenade(type) {
    return Game.armory ? Game.armory.equipGrenade(type) : null;
  },
  equipGrenadeSkin(skin) {
    return Game.armory ? Game.armory.equipGrenadeSkin(skin) : null;
  },
  throwGrenade() {
    return Game.player ? Game.player.throwGrenade() : false;
  },
  openAdminPanel(flag) {
    const p = document.getElementById('admin-panel');
    if (p) p.hidden = !flag;
    return p ? !p.hidden : false;
  },
  adminSpawn(kind) {
    return Game.adminSpawn(kind);
  },
  adminQuickPlace() {
    return Game.adminQuickPlace();
  },
  get adminPlaceKind() { return Game.adminPlaceKind; },
  set adminPlaceKind(v) { Game.adminPlaceKind = v; },
  get adminState() { return Game.adminState; },
  get wasmReady() { return isWasmPhysicsReady(); },
  get blenderWeaponsLoaded() { return Game.weapons ? (Game.weapons.blenderLoadedCount || 0) : 0; },
  get weaponDesignSet() { return Game.weapons ? (Game.weapons.weaponDesignSet || 'arsenal_v2_pbr') : ''; },
  get mpStatus() { return MP_FEATURE_STATUS; },
  get equippedGrenade() { return Game.armory ? Game.armory.equippedGrenade : 'frag'; },
  get grenadeSkin() { return Game.armory ? Game.armory.grenadeSkin : 'default'; },
  startTeam(botCount = 6, difficulty = 'normal') {
    Game.ui.hideAllScreens();
    Game.match.startMatch({ mode: 'tdm', difficulty, botCount });
  },
  get playerDowned() { return Boolean(Game.player && Game.player.downed); },
  get playerIsReviving() { return Boolean(Game.player && Game.player.isReviving); },
  get playerNearbyDownedAlly() { return Boolean(Game.player && Game.player.nearbyDownedAlly); },
  get solidBoxesCount() { return (Game.map && Game.map.solidBoxes) ? Game.map.solidBoxes.length : 0; },
  getFirstSolidWall() {
    const boxes = (Game.map && Game.map.solidBoxes) || [];
    for (const b of boxes) {
      const w = b.maxX - b.minX;
      const d = b.maxZ - b.minZ;
      const h = b.maxY - b.minY;
      if (h >= 2.2 && Math.max(w, d) >= 3.0 && Math.min(w, d) <= 4.0) {
        return { minX: b.minX, maxX: b.maxX, minY: b.minY, maxY: b.maxY, minZ: b.minZ, maxZ: b.maxZ };
      }
    }
    return boxes.length ? boxes[0] : null;
  },
  botsV63() {
    return (Game.bots || []).map((b) => ({
      id: b.id,
      team: b.team,
      difficulty: b.difficulty,
      weaponId: b.weaponId,
      hp: Math.round(b.hp),
      maxHp: Math.round(b.maxHp),
      alive: b.alive,
      downed: Boolean(b.downed),
      bleedoutTimer: +(b.bleedoutTimer || 0).toFixed(2),
      downedHp: Math.round(b.downedHp || 0),
      reviveProgress: +(b.reviveProgress || 0).toFixed(2),
      rescuePhase: b.rescuePhase || 'none',
      rescueTargetId: b.rescueTarget ? (b.rescueTarget === Game.player ? 'player' : b.rescueTarget.id) : null,
      draggedById: b.draggedBy ? b.draggedBy.id : null,
      isSliding: Boolean(b.isSliding),
      isJumping: Boolean(b.isJumping),
      tacticState: b.tacticState || '',
      x: +b.pos.x.toFixed(2),
      y: +(b.groundY || 0).toFixed(2),
      z: +b.pos.z.toFixed(2)
    }));
  },
  setBotPos(botId, x, z) {
    const b = (Game.bots || []).find((it) => it && it.id === botId);
    if (!b) return false;
    const gy = (Game.map && Game.map.getGroundHeight) ? Game.map.getGroundHeight(x, z, 6.0) : 0;
    b.pos.set(x, gy + 0.9, z);
    b.groundY = gy;
    const mode = Game.match ? Game.match.mode : 'ffa';
    const tKey = b.team === 'ally' ? 'blue' : 'red';
    b.inOwnSafeZone = Boolean(mode === 'tdm' && Game.map && Game.map.safeZonesActive && Game.map.isInsideSafeZone && Game.map.isInsideSafeZone(x, z, tKey));
    if (b.visual && b.visual.root) b.visual.root.position.set(x, gy, z);
    return true;
  },
  fireBotAtPlayer(botId) {
    const b = (Game.bots || []).find((it) => it && it.id === botId);
    if (!b || !Game.player) return false;
    Game.fireBotWeapon(b, { isPlayer: true, pos: Game.player.body.position, ent: Game.player });
    return true;
  },
  downBot(botId) {
    const b = (Game.bots || []).find((it) => it && it.id === botId);
    if (!b || !b.alive) return false;
    b.inOwnSafeZone = false;
    b.takeDamage(b.hp + 50, null, false);
    return Boolean(b.downed);
  },
  downPlayer() {
    if (!Game.player || !Game.player.alive) return false;
    Game.player.inOwnSafeZone = false;
    Game.player.spawnProtectionTimer = 0;
    Game.player.damage(Game.player.hp + 50, null, 'HOSTIL', 'MK-18', false);
    return Boolean(Game.player.downed);
  },
  damageBot(botId, amt) {
    const b = (Game.bots || []).find((it) => it && it.id === botId);
    if (!b || !b.alive) return false;
    b.takeDamage(amt, Game.player, false);
    return { alive: b.alive, downed: Boolean(b.downed), downedHp: Math.round(b.downedHp || 0) };
  },
  recordSuppression(team, x, y, z, count = 3) {
    if (!Game.squadDirector || !Game.squadDirector.recordSuppression) return false;
    for (let i = 0; i < count; i++) {
      Game.squadDirector.recordSuppression(team, { x, y, z });
    }
    return true;
  },
  clearSuppression() {
    if (Game.squadDirector && Game.squadDirector._suppEvents) {
      Game.squadDirector._suppEvents.length = 0;
      return true;
    }
    return false;
  },
  getSuppressionAt(enemyTeam, x, z) {
    if (!Game.squadDirector || !Game.squadDirector.getSuppressionAt) return 0;
    return Game.squadDirector.getSuppressionAt(enemyTeam, { x, z });
  },
  setPlayerTouchRevive(flag) {
    if (!Game.player) return false;
    Game.player.touchReviving = Boolean(flag);
    return true;
  },
  setPlayerTouchFire(flag) {
    if (!Game.player) return false;
    Game.player.touchFiring = Boolean(flag);
    return Boolean(Game.player.isFiring());
  },
  triggerBotPose(botId, kind) {
    const b = (Game.bots || []).find((it) => it && it.id === botId);
    if (!b) return false;
    if (kind === 'slide') {
      b.isSliding = true;
      b.slideTimer = 0.8;
      b.slideCooldown = 1.5;
      b.slideDirX = Math.sin(b.yaw || 0);
      b.slideDirZ = Math.cos(b.yaw || 0);
      return true;
    }
    if (kind === 'jump') {
      b.isJumping = true;
      b.jumpVelY = 6.2;
      b.jumpOffsetY = 0.35;
      return true;
    }
    return false;
  },
  killPlayer() {
    if (Game.player && Game.player.alive) {
      Game.player.damage(999, null, 'HOSTIL', 'SR-90', true);
    }
  },
  cycleSpectate() {
    if (Game.player && Game.player.cycleSpectateTarget) return Game.player.cycleSpectateTarget();
    return null;
  },
  get spectating() { return Boolean(Game.player && Game.player.spectating); },
  get round() { return Game.match ? Game.match.round : 1; },
  get scoreBlue() { return Game.match ? Game.match.scoreBlue : 0; },
  get scoreRed() { return Game.match ? Game.match.scoreRed : 0; },
  get eyeY() { return Game.player && Game.player.body ? +(Game.player.body.position.y + Game.player.eyeOffset).toFixed(2) : 0; },
  get botEyeY() {
    const b = Game.bots && Game.bots.find(x => x && x.alive);
    return b ? +((b.groundY || 0) + (b.isBoss ? 1.88 : 1.52)).toFixed(2) : null;
  },
  get playerFootY() { return Game.player && Game.player.body ? +(Game.player.body.position.y - Game.player.radius).toFixed(2) : 0; },
  forceRoundEnd(blueWon = true) {
    if (Game.match && Game.match.mode === 'tdm' && Game.match.finishRound) {
      Game.match.finishRound(blueWon, 'test');
    }
  },
  botTactics() {
    const sd = Game.squadDirector;
    const ng = Game.map && Game.map.navGraph;
    return {
      playbooks: sd ? { ally: sd.playbooks.ally, enemy: sd.playbooks.enemy } : null,
      intel: sd ? {
        ally: { active: sd.intel.ally.active, nodeId: sd.intel.ally.nodeId, priority: sd.intel.ally.priority, timer: +sd.intel.ally.timer.toFixed(1) },
        enemy: { active: sd.intel.enemy.active, nodeId: sd.intel.enemy.nodeId, priority: sd.intel.enemy.priority, timer: +sd.intel.enemy.timer.toFixed(1) }
      } : null,
      bots: (Game.bots || []).map((b) => ({
        id: b.id, team: b.team, role: b.role, lane: b.lane, tactic: b.tacticState,
        goal: b.goalNode, goalZone: (ng && b.goalNode >= 0 && ng.nodes[b.goalNode]) ? ng.nodes[b.goalNode].zone : null,
        cur: b.curNode, x: +b.pos.x.toFixed(1), z: +b.pos.z.toFixed(1), y: +(b.groundY || 0).toFixed(1),
        alive: b.alive, hp: Math.round(b.hp), hasLoS: Boolean(b._target && b._target.hasLoS),
        targetIsBot: Boolean(b._target && b._target.ent && !b._target.isPlayer),
        heard: +(b.heardTimer || 0).toFixed(1)
      }))
    };
  },
  get aimAssistState() {
    const p = Game.player;
    return p ? {
      enabled: Boolean(p.aimAssist),
      level: p.aimAssistLevel || (p.aimAssist ? 'max' : 'off'),
      active: Boolean(p._aaActive),
      targetId: p._aaTargetId,
      angDeg: p._aaAngDeg,
      dist: p._aaDist,
      yaw: +p.yaw.toFixed(4),
      pitch: +p.pitch.toFixed(4)
    } : null;
  },
  get pickupsInfo() {
    if (!Game.map || !Game.map.pickups) return [];
    return Game.map.pickups.map((pk) => ({
      type: pk.type,
      x: +pk.position.x.toFixed(2),
      y: +pk.position.y.toFixed(2),
      z: +pk.position.z.toFixed(2),
      active: Boolean(pk.active)
    }));
  },
  get playerHp() {
    return Game.player ? Game.player.hp : null;
  },
  get reserveAmmo() {
    if (!Game.weapons) return null;
    const i = Game.weapons.activeIdx;
    return {
      idx: i,
      ammo: Game.weapons.ammo[i],
      reserve: Game.weapons.reserve[i]
    };
  },
  damagePlayer(amt) {
    if (!Game.player) return false;
    Game.player.hp = Math.max(1, Game.player.hp - (Number(amt) || 0));
    return Game.player.hp;
  },
  spendAmmo(n = 30) {
    if (!Game.weapons) return false;
    const i = Game.weapons.activeIdx;
    Game.weapons.reserve[i] = Math.max(0, Game.weapons.reserve[i] - (Number(n) || 0));
    return Game.weapons.reserve[i];
  },
  setAimAssistLevel(lvl) {
    const norm = (lvl === 'off' || lvl === 'medium' || lvl === 'max') ? lvl : 'max';
    if (Game.ui && Game.ui.settings) {
      Game.ui.settings.aimAssist = norm;
      if (Game.ui._saveSettings) Game.ui._saveSettings();
      if (Game.ui._applySettings) Game.ui._applySettings();
    } else if (Game.player) {
      Game.player.aimAssistLevel = norm;
      Game.player.aimAssist = norm !== 'off';
    }
    return norm;
  },
  get audioState() {
    const a = Game.audio;
    return a ? {
      unlocked: Boolean(a.ctx),
      hasShotBus: Boolean(a._shotBus),
      hasSatShaper: Boolean(a._satShaper),
      oversample: a._satShaper ? a._satShaper.oversample : null,
      hasReverb: Boolean(a._reverbSend && a._reverbConv),
      hasBlastBuf: Boolean(a._blastBuf),
      hasPinkBuf: Boolean(a.pinkBuf),
      hasBrownBuf: Boolean(a.brownBuf),
      windRunning: Boolean(a._windRunning),
      windIntensity: +((a._windIntensity || 0).toFixed(2)),
      state: a.ctx ? a.ctx.state : 'uninit'
    } : null;
  },
  get perfState() {
    let pointLights = 0;
    scene.traverse((o) => { if (o.isPointLight) pointLights++; });
    return {
      version: VF_APP_VERSION,
      lowEnd: Boolean(window.__VF_LOW_END__),
      quality: Game.gfx.quality,
      autoFps: Boolean(Game.gfx.autoFps),
      drsScale: Game.gfx._drsScale,
      dpr: +renderer.getPixelRatio().toFixed(3),
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      shadowsEnabled: Boolean(renderer.shadowMap.enabled),
      shadowAutoUpdate: Boolean(renderer.shadowMap.autoUpdate),
      shadowInterval: Game.gfx.shadowInterval,
      hasEnvMap: Boolean(scene.environment),
      pointLights
    };
  },
  unlockAudio() {
    if (Game.audio && Game.audio.unlock) Game.audio.unlock();
    return Boolean(Game.audio && Game.audio.ctx);
  },
  testShotAudio(weaponId = 'VX-47', isBot = false) {
    if (Game.audio && Game.audio.playShot) {
      Game.audio.playShot(weaponId, isBot, isBot ? { x: 18, y: 1.5, z: -40 } : null);
      return true;
    }
    return false;
  },
  testImpactAudio(surface = 'concrete') {
    if (Game.audio && Game.audio.playImpact) {
      Game.audio._lastImpactMs = 0;
      return Boolean(Game.audio.playImpact(surface, null, { volume: 0.72, ricochet: true }));
    }
    return false;
  },
  testMovementAudio(kind = 'walk') {
    if (!Game.audio) return false;
    Game.audio.unlock();
    if (kind === 'walk') { Game.audio.playStep(false, false); return true; }
    if (kind === 'run') { Game.audio.playStep(true, false); return true; }
    if (kind === 'crouch') { Game.audio.playStep(false, true); return true; }
    if (kind === 'slide') { Game.audio.playSlide(0.62); return true; }
    if (kind === 'stopSlide') { Game.audio.stopSlide(); return true; }
    if (kind === 'land') { Game.audio.playLand(0.75); return true; }
    return false;
  },
  get isTouch() { return Boolean(Game.isTouch); },
  get pointerLocked() { return Boolean(Game.player && Game.player.pointerLocked); },
  get adsFire() { return Boolean(Game.player && Game.player.adsFire); },
  setAdsFire(flag) {
    if (Game.ui && Game.ui.settings) {
      Game.ui.settings.adsFire = Boolean(flag);
      if (Game.ui._saveSettings) Game.ui._saveSettings();
      if (Game.ui._applySettings) Game.ui._applySettings();
    } else if (Game.player) {
      Game.player.adsFire = Boolean(flag);
    }
    return Boolean(Game.player && Game.player.adsFire);
  },
  get adsAlpha() { return Game.weapons ? +(Game.weapons.adsAlpha || 0).toFixed(3) : 0; },
  get cameraFov() { return +(camera.fov || 75).toFixed(2); },
  triggerDamageFrom(x, z, amt = 10) {
    if (!Game.player || !Game.player.body) return false;
    Game.player.inOwnSafeZone = false;
    Game.player.spawnProtectionTimer = 0;
    const py = Game.player.body.position.y;
    Game.player.damage(amt, { x, y: py, z }, 'HOSTIL', 'VX-47', false);
    return true;
  },
  activeDamageArcs() {
    if (!Game.hud || !Game.hud._dmgArcPool) return [];
    return Game.hud._dmgArcPool
      .filter((s) => s.active)
      .map((s) => ({ deg: +s.deg.toFixed(1), age: +s.age.toFixed(2), opacity: +(parseFloat(s.el.style.opacity || '0')).toFixed(2) }));
  },
  startGrenadeCook() { return Game.player ? Game.player.startGrenadeCook() : false; },
  releaseGrenadeCook() { return Game.player ? Game.player.releaseGrenadeCook() : false; },
  get cookState() {
    const p = Game.player;
    return p ? {
      cooking: Boolean(p.isCookingGrenade),
      fuseLeft: +(p.cookFuseLeft || 0).toFixed(2),
      fuseMax: p.cookFuseMax || 3.0,
      grenades: p.grenades
    } : null;
  },
  get trajectoryVisible() {
    return Boolean(Game.grenades && Game.grenades._trajLine && Game.grenades._trajLine.visible);
  },
  activeGrenades() {
    if (!Game.grenades || !Game.grenades._active) return [];
    return Game.grenades._active.map((g) => ({
      type: g.type,
      fuse: +(g.fuse || 0).toFixed(2),
      age: +(g.age || 0).toFixed(2)
    }));
  },
  social: Game.social,
  online: Game.online,
  mpClient: Game.mpClient,
  sendChat(txt) {
    return Game.ui && typeof Game.ui.sendChatMessage === 'function' ? Game.ui.sendChatMessage(txt) : false;
  }
};

// Start cinematic loading screen -> Main Menu
Game.ui.runLoadingSequence(() => {
  Game.audio.playBootChime();
});

// Main 60+ FPS render loop (con DRS y 30 FPS en menu inactivo para ahorrar bateria)
let lastTime = performance.now();
let menuOrbit = 0;
let _menuFrame = 0;
let _windWasActive = false;

function animate(now) {
  requestAnimationFrame(animate);
  const rawMs = now - lastTime;
  const dt = Math.min(0.05, Math.max(0.001, rawMs * 0.001));
  lastTime = now;
  const elapsed = now * 0.001;
  Game.elapsedTime = elapsed;

  if (Game.armoryPreview.active) {
    Game.armoryPreview.yaw += dt * (Game.armoryPreview.isGrenade ? 0.65 : 0.42);
    armoryHolder.rotation.set(Game.armoryPreview.pitch, Game.armoryPreview.yaw, 0);
    if (Game.armoryPreview.grenadeModel && Game.armoryPreview.grenadeModel.userData && typeof Game.armoryPreview.grenadeModel.userData.update === 'function') {
      Game.armoryPreview.grenadeModel.userData.update(elapsed);
    }
    renderer.render(armoryScene, armoryCamera);
    return;
  }

  const st = Game.match.state;
  const isActiveMatch = (st === 'playing' || st === 'countdown' || st === 'loadout' || st === 'round_end');
  const shouldWind = (st === 'playing' || st === 'countdown' || st === 'round_end');
  if (Game.audio) {
    if (shouldWind && !_windWasActive && Game.audio.setWindForMap) {
      if (Game.audio.setWindForMap((Game.map && Game.map.theme) || 'desert')) {
        _windWasActive = true;
      }
    } else if (!shouldWind && _windWasActive && Game.audio.stopWind) {
      Game.audio.stopWind();
      _windWasActive = false;
    }
  }

  if (!isActiveMatch) {
    const socialEl = document.getElementById('social-screen');
    const lobbyEl = document.getElementById('mp-lobby-screen');
    if ((socialEl && !socialEl.hidden) || (lobbyEl && !lobbyEl.hidden)) return;
    _menuFrame++;
    if (_menuFrame % 2 === 1) return;
  }

  Game.gfx.trackFrameTime(rawMs, isActiveMatch);
  Game.gfx.update(dt, elapsed);

  if (isActiveMatch) {
    Game.match.update(dt);
    if (Game.player.spectating) {
      if (Game.player.updateSpectatorCamera) Game.player.updateSpectatorCamera(dt);
      if (Game.weapons && Game.weapons.pivot) Game.weapons.pivot.visible = false;
    } else {
      if (Game.weapons && Game.weapons.pivot) Game.weapons.pivot.visible = true;
      Game.player.update(dt);
      if (st === 'playing' && !Game.player.alive && Game.player.freezeDeadBody) {
        Game.player.freezeDeadBody();
      }
      Game.player.syncCamera();
    }

    Game.audio.setListener(Game.player.body.position, Game.player.yaw);

    if (st !== 'loadout' && !Game.player.spectating) {
      Game.weapons.update(
        dt,
        Game.player.isFiring(),
        Game.player.isAiming(),
        Game.player.strafeInput,
        Game.player.speedNorm,
        Game.player.isGrounded,
        Game.player.isCrouching,
        Game.player.isSliding
      );
    }

    if (st === 'playing' && Game.squadDirector) {
      Game.squadDirector.update(dt, Game.bots, Game.player, Game.match.mode);
    }
    for (let i = 0; i < Game.bots.length; i++) {
      Game.bots[i].update(dt, Game.bots);
    }
    for (let i = Game.botRespawns.length - 1; i >= 0; i--) {
      Game.botRespawns[i].timer -= dt;
      if (Game.botRespawns[i].timer <= 0) {
        const b = Game.botRespawns[i].bot;
        const mode = Game.match.mode;
        if (mode !== 'tdm') {
          const sp = Game.map.pickSpawn(b.team === 'ally' ? 'blue' : 'red', mode, [Game.player.body.position]);
          b.reset(sp);
        }
        Game.botRespawns.splice(i, 1);
      }
    }

    Game.grenades.update(dt);
    if (Game.online) Game.online.update(dt);
    Game.map.update(dt, elapsed, st === 'playing' ? Game.player : null, Game.audio, Game.weapons);
    Game.vfx.update(dt, camera);
    if (st !== 'loadout') Game.hud.update(dt, Game);
  } else {
    menuOrbit += dt * 0.10;
    camera.position.set(Math.sin(menuOrbit) * 66.0, 26.0, Math.cos(menuOrbit) * 66.0);
    camera.lookAt(0, 3.0, -4.0);
    if (Game.map && Game.map.update) {
      Game.map.update(dt, elapsed, null, null, null);
    }
  }

  Game.gfx.beforeRender(isActiveMatch);
  renderer.render(scene, camera);
}
requestAnimationFrame(animate);
})();
