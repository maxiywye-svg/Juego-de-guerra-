/* =====================================================================
 * VANGUARD FIELD v2.0 — PlayerController, HUDManager, MatchManager, UI
 * desarrollado por MaxiDev
 * Concatenated inside a single <script type="module">.
 * NO static import/export statements. Zero innerHTML with user strings.
 * ===================================================================== */

const VF_SETTINGS_KEY = 'vf_settings_v3';
const VF_TOUCH_LAYOUT_KEY = 'vf_touch_layout_v4';

const VF_DEFAULT_SETTINGS = Object.freeze({
  graphics: 'medium',
  fov: 75,
  volume: 80,
  sound: true,
  showFps: true,
  invertY: false,
  aimAssist: 'max',
  autoFps: true,
  crosshair: 'tactical',
  sensitivity: 1.0
});

function vfEl(id) {
  return document.getElementById(id);
}

function vfClamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function vfFormatTime(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
}

function vfClearChildren(node) {
  if (!node) return;
  while (node.firstChild) node.removeChild(node.firstChild);
}

function vfCreateGrenadeSvg(kind, size = 34) {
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

const VF_ARMORY_KEY = 'vf_armory_v1';

class ArmoryManager {
  constructor(game) {
    this.game = game;
    this.coins = 200;
    this.equippedSkin = 'default';
    this.equippedGrenade = 'frag';
    this.grenadeSkin = 'default';
    this.unlockedSkins = new Set(['default']);
    this.equippedOptics = (typeof WEAPON_DEFAULT_OPTICS !== 'undefined') ? WEAPON_DEFAULT_OPTICS.slice() : [];
    this._load();
    if (typeof VF_TEST_UNLOCK_ALL_SKINS !== 'undefined' && VF_TEST_UNLOCK_ALL_SKINS && typeof WEAPON_SKINS !== 'undefined') {
      for (const s of WEAPON_SKINS) this.unlockedSkins.add(s.id);
    }
  }

  _load() {
    try {
      const raw = localStorage.getItem(VF_ARMORY_KEY);
      if (!raw) return;
      const d = JSON.parse(raw);
      if (d && typeof d === 'object') {
        if (Number.isFinite(d.coins) && d.coins >= 0) this.coins = Math.floor(d.coins);
        if (typeof d.equippedSkin === 'string' && d.equippedSkin) this.equippedSkin = d.equippedSkin;
        if (d.equippedGrenade === 'frag' || d.equippedGrenade === 'smoke' || d.equippedGrenade === 'molotov') {
          this.equippedGrenade = d.equippedGrenade;
        }
        if (d.grenadeSkin === 'default' || d.grenadeSkin === 'navidad') {
          this.grenadeSkin = d.grenadeSkin;
        }
        if (Array.isArray(d.unlockedSkins)) {
          for (const id of d.unlockedSkins) {
            if (typeof id === 'string') this.unlockedSkins.add(id);
          }
        }
        if (Array.isArray(d.equippedOptics) && d.equippedOptics.length >= 9) {
          this.equippedOptics = d.equippedOptics.map((id, i) => (typeof id === 'string' && id) ? id : ((typeof WEAPON_DEFAULT_OPTICS !== 'undefined' && WEAPON_DEFAULT_OPTICS[i]) || 'exps3'));
        }
      }
    } catch { /* ignore */ }
  }

  _save() {
    try {
      localStorage.setItem(VF_ARMORY_KEY, JSON.stringify({
        coins: this.coins,
        equippedSkin: this.equippedSkin,
        equippedGrenade: this.equippedGrenade,
        grenadeSkin: this.grenadeSkin,
        unlockedSkins: Array.from(this.unlockedSkins),
        equippedOptics: this.equippedOptics
      }));
    } catch { /* ignore */ }
  }

  equipGrenade(type) {
    const safe = (type === 'smoke' || type === 'molotov') ? type : 'frag';
    this.equippedGrenade = safe;
    this._save();
    this.syncUI();
    if (this.game && this.game.ui && this.game.ui._syncGrenadeSelectors) {
      this.game.ui._syncGrenadeSelectors();
    }
    return safe;
  }

  equipGrenadeSkin(skinId) {
    const safe = skinId === 'navidad' ? 'navidad' : 'default';
    this.grenadeSkin = safe;
    this._save();
    this.syncUI();
    if (this.game && this.game.ui && this.game.ui._syncGrenadeSelectors) {
      this.game.ui._syncGrenadeSelectors();
    }
    return safe;
  }

  getOpticId(weaponIdx) {
    return this.equippedOptics[weaponIdx] || (typeof WEAPON_DEFAULT_OPTICS !== 'undefined' ? WEAPON_DEFAULT_OPTICS[weaponIdx] : 'exps3');
  }

  equipOptic(weaponIdx, opticId) {
    const safeIdx = Math.max(0, Math.min(8, Math.floor(Number(weaponIdx) || 0)));
    const meta = (typeof getOpticMeta === 'function') ? getOpticMeta(opticId) : { id: opticId, name: opticId };
    this.equippedOptics[safeIdx] = meta.id;
    this._save();
    if (this.game && this.game.weapons && typeof this.game.weapons.setWeaponOptic === 'function') {
      this.game.weapons.setWeaponOptic(safeIdx, meta.id);
    }
    return meta;
  }

  getCatalog() {
    return (typeof WEAPON_SKINS !== 'undefined') ? WEAPON_SKINS : [];
  }

  getSkinMeta(id) {
    const cat = this.getCatalog();
    return cat.find((s) => s.id === id) || cat[0] || { id: 'default', name: 'Estándar Militar', price: 0, texKey: null };
  }

  isUnlocked(id) {
    if (typeof VF_TEST_UNLOCK_ALL_SKINS !== 'undefined' && VF_TEST_UNLOCK_ALL_SKINS) return true;
    return this.unlockedSkins.has(id);
  }

  addCoins(amount) {
    const n = Math.max(0, Math.floor(Number(amount) || 0));
    if (!n) return this.coins;
    this.coins += n;
    this._save();
    this.syncUI();
    return this.coins;
  }

  buySkin(id) {
    const skin = this.getSkinMeta(id);
    if (!skin || this.isUnlocked(skin.id)) return true;
    if (this.coins < skin.price) return false;
    this.coins -= skin.price;
    this.unlockedSkins.add(skin.id);
    this._save();
    this.syncUI();
    return true;
  }

  equipSkin(id) {
    const skin = this.getSkinMeta(id);
    if (!skin) return false;
    if (!this.isUnlocked(skin.id)) {
      if (!this.buySkin(skin.id)) return false;
    }
    this.equippedSkin = skin.id;
    this._save();
    if (this.game && this.game.weapons && typeof this.game.weapons.applySkin === 'function') {
      this.game.weapons.applySkin(skin.id);
    }
    this.syncUI();
    const sk = vfEl('skins-screen');
    if (sk && !sk.hidden && this.game && this.game.ui && this.game.ui._renderArmorySkins) {
      this.game.ui._renderArmorySkins();
    }
    return true;
  }

  syncUI() {
    const setTxt = (id, v) => { const el = vfEl(id); if (el) el.textContent = String(v); };
    setTxt('menu-coins-val', this.coins);
    setTxt('armory-coins-val', this.coins);
    setTxt('hud-coins-val', this.coins);
    const chip = vfEl('menu-skin-chip');
    if (chip) chip.textContent = 'SKIN: ' + this.getSkinMeta(this.equippedSkin).name;
    const gType = vfEl('hud-grenade-type');
    if (gType) {
      gType.textContent = this.equippedGrenade === 'smoke'
        ? 'HUMO'
        : (this.equippedGrenade === 'molotov' ? 'MOLOTOV' : (this.grenadeSkin === 'navidad' ? 'FRAG NAV' : 'FRAG'));
    }
    const gBtn = vfEl('btn-touch-grenade');
    if (gBtn) {
      gBtn.classList.toggle('is-smoke', this.equippedGrenade === 'smoke');
      gBtn.classList.toggle('is-molotov', this.equippedGrenade === 'molotov');
      gBtn.classList.toggle('is-xmas', this.equippedGrenade === 'frag' && this.grenadeSkin === 'navidad');
    }
  }
}

/* =====================================================================
 * 1. PLAYER CONTROLLER (FPS Movement, Slide, Crouch, Grenade, Regen)
 * ===================================================================== */
class PlayerController {
  constructor(game) {
    this.game = game;
    this.yaw = 0;
    this.pitch = 0;
    this.roll = 0;
    this.hp = 100;
    this.maxHp = 100;
    this.alive = true;
    this.team = 'blue';
    this.respawnTimer = 0;
    this._deathPos = null;
    this.inOwnSafeZone = false;
    this.spawnProtectionTimer = 0;

    // Movement & physics (eyeY = footY + 1.58m -> eye-to-eye with 1.80m bots!)
    this.eyeOffset = 1.18;
    this.targetEyeOffset = 1.18;
    this.spectating = false;
    this.spectateIdx = 0;
    this._spectateBot = null;
    this._specYaw = 0;
    this._nearbyBoxes = [];
    this.isCrouching = false;
    this.crouchToggle = false;
    this.isSliding = false;
    this.slideTimer = 0;
    this.slideCooldown = 0;
    this.slideDirX = 0;
    this.slideDirZ = -1;
    this.onGround = true;
    this.coyoteTimer = 0;
    this.jumpBuffer = 0;
    this.stepTimer = 0;
    this.lastDamageTime = -99;
    this.isRegenerating = false;

    // Weapons / Utility
    this.grenades = 2;
    this.maxGrenades = 2;
    this.grenadeCooldown = 0;

    // Camera Juice
    this.shakeAmount = 0;
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.bobPhase = 0;

    // Settings
    this.sensitivity = 1.0;
    this.invertY = false;
    this.aimAssistLevel = 'max';
    this.aimAssist = true;
    this._aaActive = false;
    this._aaTargetId = -1;
    this._aaAngDeg = 0;
    this._aaDist = 0;
    this._aaLosTimer = 0;
    this._aaCachedBot = null;
    this._aaCachedLos = false;
    this.pointerLocked = false;

    // Input state
    this.keys = new Set();
    this.firing = false;
    this.aiming = false;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchFiring = false;
    this.touchAiming = false;
    this.touchJumpQueued = false;

    // Kinematic body (fast zero-GC mobile physics, no cannon-es needed)
    this.radius = 0.40;
    this.body = null;
    this._createPhysicsBody();
    this._bindInput();
  }

  _createPhysicsBody() {
    this.body = {
      position: new THREE.Vector3(0, 0.40, -56),
      velocity: new THREE.Vector3(0, 0, 0),
      quaternion: { set: () => {} }
    };
  }

  _bindInput() {
    window.addEventListener('keydown', (e) => {
      const activeTag = (document.activeElement && document.activeElement.tagName) || '';
      const inInput = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';
      if (inInput) return;

      this.keys.add(e.code);

      if (e.code === 'Tab' && this.game.match && this.game.match.state === 'playing') {
        e.preventDefault();
        if (this.game.hud) this.game.hud.setScoreboardVisible(true);
        return;
      }

      if (!this.game.match || this.game.match.state !== 'playing' || !this.alive) return;

      if (e.code === 'Space') {
        this.jumpBuffer = 0.12;
      } else if (e.code === 'KeyR') {
        this.game.weapons && this.game.weapons.reload && this.game.weapons.reload();
      } else if (e.code === 'KeyG') {
        this.throwGrenade();
      } else if (e.code === 'KeyQ') {
        this.game.weapons && this.game.weapons.switchPrev && this.game.weapons.switchPrev();
      } else if (e.code === 'KeyF') {
        this.game.weapons && this.game.weapons.triggerInspect && this.game.weapons.triggerInspect();
      } else if (e.code === 'Digit1') {
        this.game.weapons && this.game.weapons.switchSlot && this.game.weapons.switchSlot(0);
      } else if (e.code === 'Digit2') {
        this.game.weapons && this.game.weapons.switchSlot && this.game.weapons.switchSlot(1);
      } else if (e.code === 'Digit4') {
        this.cycleGrenade();
      } else if (e.code === 'KeyC' || e.code === 'ControlLeft') {
        if (!e.repeat) this._tryStartSlide();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'Tab' && this.game.hud) {
        this.game.hud.setScoreboardVisible(false);
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.pointerLocked || !this.alive || !this.game.match || this.game.match.state !== 'playing') return;
      this.applyLookDelta(e.movementX || 0, e.movementY || 0);
    });

    window.addEventListener('mousedown', (e) => {
      if (!this.game.match || this.game.match.state !== 'playing') return;
      if (e.target && e.target.closest && (e.target.closest('#btn-pause-hud') || e.target.closest('.screen-overlay'))) return;
      if (!this.pointerLocked && this.game.canvas && this.game.canvas.requestPointerLock && !('ontouchstart' in window)) {
        try { this.game.canvas.requestPointerLock(); } catch { /* ignore */ }
      }
      if (e.button === 0) this.firing = true;
      if (e.button === 2) this.aiming = true;
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.firing = false;
      if (e.button === 2) this.aiming = false;
    });

    window.addEventListener('wheel', (e) => {
      if (!this.game.match || this.game.match.state !== 'playing' || !this.alive) return;
      if (!this.game.weapons || !this.game.weapons.cycle) return;
      this.game.weapons.cycle(e.deltaY > 0 ? 1 : -1);
    }, { passive: true });

    window.addEventListener('contextmenu', (e) => {
      if (this.game.match && this.game.match.state === 'playing') e.preventDefault();
    });

    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.game.canvas;
      if (!this.pointerLocked && this.game.match && this.game.match.state === 'playing' && !('ontouchstart' in window)) {
        // Keep game running smoothly; user can click canvas to re-lock or press ESC to pause
      }
    });
  }

  _tryStartSlide() {
    if (!this.onGround || this.isSliding || this.slideCooldown > 0 || !this.body) return false;
    const vx = this.body.velocity.x || 0;
    const vz = this.body.velocity.z || 0;
    const horizSpeed = Math.hypot(vx, vz);

    // Also read current movement input (joystick + keyboard) so slide feels instant
    let moveFwd = 0, moveRight = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveFwd += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveFwd -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveRight += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveRight -= 1;
    moveFwd = vfClamp(moveFwd - this.touchMoveY, -1, 1);
    moveRight = vfClamp(moveRight + this.touchMoveX, -1, 1);
    const inputMag = Math.hypot(moveFwd, moveRight);

    if (horizSpeed > 1.8 || inputMag > 0.35) {
      let dirX, dirZ;
      if (horizSpeed > 1.8) {
        dirX = vx / horizSpeed;
        dirZ = vz / horizSpeed;
      } else {
        const fwdX = -Math.sin(this.yaw);
        const fwdZ = -Math.cos(this.yaw);
        const rightX = Math.cos(this.yaw);
        const rightZ = -Math.sin(this.yaw);
        const wx = fwdX * moveFwd + rightX * moveRight;
        const wz = fwdZ * moveFwd + rightZ * moveRight;
        const wLen = Math.hypot(wx, wz) || 1;
        dirX = wx / wLen;
        dirZ = wz / wLen;
      }
      this.isSliding = true;
      this.slideTimer = 0.62;
      this.slideCooldown = 0.85;
      this.slideDirX = dirX;
      this.slideDirZ = dirZ;
      this.crouchToggle = false;
      if (this.game.audio && this.game.audio.playSlide) {
        this.game.audio.playSlide();
      }
      return true;
    }
    return false;
  }

  toggleCrouchTouch() {
    if (!this.alive) return;
    if (this.isSliding) {
      this.isSliding = false;
      this.slideTimer = 0;
      this.crouchToggle = false;
      return;
    }
    if (!this.crouchToggle && this._tryStartSlide()) {
      return;
    }
    this.crouchToggle = !this.crouchToggle;
  }

  cycleGrenade() {
    const armory = this.game && this.game.armory;
    if (!armory) return 'frag';
    const order = ['frag', 'smoke', 'molotov'];
    const idx = Math.max(0, order.indexOf(armory.equippedGrenade));
    const next = order[(idx + 1) % order.length];
    armory.equipGrenade(next);
    if (this.game.hud && this.game.hud.showToast) {
      const lbl = next === 'smoke' ? 'Humo M18' : (next === 'molotov' ? 'Molotov' : (armory.grenadeSkin === 'navidad' ? 'Frag Navidad' : 'Frag M67'));
      this.game.hud.showToast(`Granada: ${lbl}`, false, 1.4);
    }
    return next;
  }

  throwGrenade() {
    if (!this.alive || this.grenadeCooldown > 0) return false;
    const inf = Boolean(this.game && this.game.adminState && this.game.adminState.infiniteAmmo);
    if (!inf && this.grenades <= 0) return false;
    const armory = this.game && this.game.armory;
    const type = (armory && armory.equippedGrenade) || 'frag';
    const isXmas = Boolean(type === 'frag' && armory && armory.grenadeSkin === 'navidad');
    if (!inf) this.grenades -= 1;
    this.grenadeCooldown = 0.65;
    if (this.game.weapons && typeof this.game.weapons.triggerThrowAnim === 'function') {
      this.game.weapons.triggerThrowAnim(type, isXmas, () => {
        if (this.game.throwPlayerGrenade) this.game.throwPlayerGrenade(type, isXmas);
      });
      return true;
    }
    if (this.game.throwPlayerGrenade) {
      return Boolean(this.game.throwPlayerGrenade(type, isXmas));
    }
    return false;
  }

  refillGrenades() {
    this.grenades = this.maxGrenades;
  }

  applyLookDelta(dx, dy) {
    if (!this.alive) return;
    const adsFactor = (this.game.weapons && this.game.weapons.adsAlpha > 0.3) ? 0.55 : 1.0;
    const swipeMag = Math.hypot(dx, dy);
    const aaLvl = this.aimAssistLevel || (this.aimAssist ? 'max' : 'off');
    let aaFriction = 1.0;
    if (aaLvl === 'max' && this._aaActive && this._aaAngDeg < 8.0 && swipeMag < 26) {
      aaFriction = 0.62;
    } else if (aaLvl === 'medium' && this._aaActive && this._aaAngDeg < 6.0 && swipeMag < 22) {
      aaFriction = 0.78;
    }
    const mult = 0.0022 * this.sensitivity * adsFactor * aaFriction;
    this.yaw -= dx * mult;
    const ySign = this.invertY ? 1 : -1;
    this.pitch = vfClamp(this.pitch + dy * mult * ySign, -1.48, 1.48);
  }

  addCameraShake(amount) {
    this.shakeAmount = Math.min(0.45, this.shakeAmount + Math.max(0, Number(amount) || 0));
  }

  addRecoil(pitchKick, yawKick = 0, climbRatio = 0.28, shake = 0) {
    const pk = Number(pitchKick) || 0;
    const yk = Number(yawKick) || 0;
    this.pitch = vfClamp(this.pitch + pk * climbRatio, -1.48, 1.48);
    this.recoilPitch = Math.min(0.28, this.recoilPitch + pk * (1 - climbRatio));
    this.recoilYaw = vfClamp(this.recoilYaw + yk, -0.14, 0.14);
    if (shake > 0) this.addCameraShake(shake);
  }

  clearInputs() {
    this.firing = false;
    this.aiming = false;
    this.touchFiring = false;
    this.touchAiming = false;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchJumpQueued = false;
    this.jumpBuffer = 0;
    this.isSliding = false;
    this.slideTimer = 0;
    this.slideCooldown = 0;
    this.crouchToggle = false;
    this.isCrouching = false;
    if (this.keys && this.keys.clear) this.keys.clear();
    const knob = vfEl('touch-stick-knob');
    if (knob) knob.style.transform = 'translate(0px, 0px)';
    document.querySelectorAll('#touch-controls .touch-btn.is-active').forEach((b) => b.classList.remove('is-active'));
  }

  freezeDeadBody() {
    if (!this.body) return;
    if (this.body.velocity) {
      if (typeof this.body.velocity.set === 'function') this.body.velocity.set(0, 0, 0);
      else { this.body.velocity.x = 0; this.body.velocity.y = 0; this.body.velocity.z = 0; }
    }
    if (this.body.angularVelocity && typeof this.body.angularVelocity.set === 'function') {
      this.body.angularVelocity.set(0, 0, 0);
    }
    if (this.body.force && typeof this.body.force.set === 'function') {
      this.body.force.set(0, 0, 0);
    }
    if (this._deathPos && this.body.position) {
      if (typeof this.body.position.set === 'function') {
        this.body.position.set(this._deathPos.x, this._deathPos.y, this._deathPos.z);
      } else {
        this.body.position.x = this._deathPos.x;
        this.body.position.y = this._deathPos.y;
        this.body.position.z = this._deathPos.z;
      }
    }
  }

  spawnAt(pos, yaw = 0) {
    const p = pos || { x: 0, y: 0, z: -56 };
    const mapRef0 = this.game.map || this.game.arena;
    const gY = (mapRef0 && mapRef0.getGroundHeight)
      ? mapRef0.getGroundHeight(p.x, p.z, Number.isFinite(p.y) ? p.y + 1.0 : 6.0)
      : (p.y || 0);
    this._deathPos = null;
    this.spectating = false;
    this._spectateBot = null;
    const specBar = vfEl('spectator-bar');
    if (specBar) specBar.hidden = true;
    this.clearInputs();
    if (this.body) {
      this.body.position.x = p.x;
      this.body.position.y = gY + this.radius;
      this.body.position.z = p.z;
      if (this.body.velocity) {
        if (typeof this.body.velocity.set === 'function') this.body.velocity.set(0, 0, 0);
        else { this.body.velocity.x = 0; this.body.velocity.y = 0; this.body.velocity.z = 0; }
      }
      if (this.body.angularVelocity && typeof this.body.angularVelocity.set === 'function') {
        this.body.angularVelocity.set(0, 0, 0);
      }
      if (this.body.force && typeof this.body.force.set === 'function') {
        this.body.force.set(0, 0, 0);
      }
    }
    this.yaw = yaw;
    this.pitch = 0;
    this.roll = 0;
    this.hp = this.maxHp;
    this.alive = true;
    this.respawnTimer = 0;
    this.isRegenerating = false;
    this.lastDamageTime = -99;
    this.refillGrenades();
    const mapRef = this.game.map || this.game.arena;
    const isTdm = this.game.match && this.game.match.mode === 'tdm';
    this.inOwnSafeZone = Boolean(isTdm && mapRef && mapRef.safeZonesActive && mapRef.isInsideSafeZone && mapRef.isInsideSafeZone(p.x, p.z, 'blue'));
    this.spawnProtectionTimer = this.inOwnSafeZone ? 0 : 1.8;
    const tc = vfEl('touch-controls');
    if (tc) tc.classList.remove('is-dead');
  }

  reset() {
    this._deathPos = null;
    this.clearInputs();
    this.shakeAmount = 0;
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.spawnAt({ x: 0, y: 1.8, z: 10 }, 0);
  }

  isFiring() {
    return this.alive && (this.firing || this.touchFiring);
  }

  isAiming() {
    return this.alive && (this.aiming || this.touchAiming);
  }

  heal(amount) {
    if (!this.alive) return false;
    if (this.hp >= this.maxHp) return false;
    this.hp = Math.min(this.maxHp, this.hp + Math.max(0, Number(amount) || 0));
    return true;
  }

  damage(amount, fromPos = null, attackerName = 'Enemigo', weaponName = 'Rifle', isHead = false) {
    if (!this.alive || !this.game.match || this.game.match.state !== 'playing') return;
    if (this.game.adminState && this.game.adminState.godMode) return;
    if (this.inOwnSafeZone || this.spawnProtectionTimer > 0) return;
    const dmg = Math.max(0, Number(amount) || 0);
    if (dmg <= 0) return;
    this.hp = Math.max(0, this.hp - dmg);
    this.lastDamageTime = (this.game.elapsedTime || performance.now() / 1000);
    this.isRegenerating = false;
    this.addCameraShake(Math.min(0.28, dmg * 0.0045));
    if (this.game.audio && this.game.audio.playHit) this.game.audio.playHit(false);
    if (this.game.hud) {
      this.game.hud.flashDamageVignette(Math.min(1, dmg / 42 + 0.25));
      if (fromPos && this.body) {
        this.game.hud.showDamageArc(fromPos, this.body.position, this.yaw);
      }
    }
    if (this.hp <= 0) {
      this.alive = false;
      const isTeamRounds = Boolean(this.game.match && this.game.match.mode === 'tdm');
      this.respawnTimer = isTeamRounds ? 0 : 3.0;
      this.clearInputs();
      this._deathPos = (this.body && this.body.position)
        ? { x: this.body.position.x, y: this.body.position.y, z: this.body.position.z }
        : null;
      this.freezeDeadBody();
      const tc = vfEl('touch-controls');
      if (tc) tc.classList.add('is-dead');
      if (this.game.match) {
        this.game.match.onPlayerDeath(attackerName, weaponName, isHead);
      }
      if (isTeamRounds) {
        if (this.game.hud) this.game.hud.hideDeathOverlay();
        this.startSpectating();
      } else if (this.game.hud) {
        this.game.hud.showDeathOverlay(attackerName, this.respawnTimer);
      }
    }
  }

  takeDamage(amount, fromPos = null, attackerName = 'HOSTIL', weaponName = 'VX-47', isHead = false) {
    return this.damage(amount, fromPos, attackerName, weaponName, isHead);
  }

  get isGrounded() { return this.onGround; }
  get strafeInput() {
    if (!this.alive) return 0;
    let x = this.touchMoveX || 0;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    return vfClamp(x, -1, 1);
  }
  get speedNorm() {
    if (!this.alive || !this.body || !this.body.velocity) return 0;
    return vfClamp(Math.hypot(this.body.velocity.x, this.body.velocity.z) / 5.5, 0, 1.4);
  }

  _getAliveAllies() {
    const bots = this.game && Array.isArray(this.game.bots) ? this.game.bots : [];
    const alive = bots.filter((b) => b && b.alive && b.team === 'ally');
    return alive.length ? alive : bots.filter((b) => b && b.alive);
  }

  startSpectating() {
    this.spectating = true;
    const pool = this._getAliveAllies();
    this.spectateIdx = 0;
    this._spectateBot = pool.length ? pool[0] : null;
    if (this.game.ui && this.game.ui.setTouchGameplayVisible) this.game.ui.setTouchGameplayVisible(false);
    const specBar = vfEl('spectator-bar');
    if (specBar) specBar.hidden = false;
    this._updateSpectatorUI();
  }

  cycleSpectateTarget() {
    if (!this.spectating) return null;
    const pool = this._getAliveAllies();
    if (!pool.length) {
      this._spectateBot = null;
      this._updateSpectatorUI();
      return null;
    }
    this.spectateIdx = (this.spectateIdx + 1) % pool.length;
    this._spectateBot = pool[this.spectateIdx];
    this._updateSpectatorUI();
    return this._spectateBot.name || 'ALIADO';
  }

  _updateSpectatorUI() {
    const nm = vfEl('spec-target-name');
    const al = vfEl('spec-alive-info');
    if (nm) nm.textContent = (this._spectateBot && this._spectateBot.name) ? this._spectateBot.name : 'ESPERANDO...';
    if (al && this.game && Array.isArray(this.game.bots)) {
      let bAlive = this.alive ? 1 : 0, rAlive = 0;
      for (const b of this.game.bots) {
        if (!b || !b.alive) continue;
        if (b.team === 'ally') bAlive++;
        else rAlive++;
      }
      al.textContent = `${bAlive} AZUL · ${rAlive} ROJO`;
    }
  }

  updateSpectatorCamera(dt) {
    const cam = this.game.camera;
    if (!cam) return;
    if (!this._spectateBot || !this._spectateBot.alive) {
      const pool = this._getAliveAllies();
      this._spectateBot = pool.length ? pool[0] : null;
    }
    this._updateSpectatorUI();
    const b = this._spectateBot;
    if (!b) return;
    const bx = b.pos.x, bz = b.pos.z;
    const by = (b.groundY || 0) + 1.55;
    let dYaw = (b.yaw || 0) - this._specYaw;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    this._specYaw += dYaw * Math.min(1, dt * 6);
    const backX = -Math.sin(this._specYaw);
    const backZ = -Math.cos(this._specYaw);
    let dist = 3.2;
    const mapRef = this.game.map;
    if (mapRef && mapRef.solidBoxes && typeof _raySolidBoxesDist === 'function') {
      const hit = _raySolidBoxesDist(bx, by + 0.5, bz, backX, 0.25, backZ, dist, mapRef.solidBoxes);
      dist = Math.max(0.9, hit - 0.35);
    }
    cam.position.set(bx + backX * dist, by + 1.15, bz + backZ * dist);
    cam.lookAt(bx + Math.sin(this._specYaw) * 4, by - 0.1, bz + Math.cos(this._specYaw) * 4);
  }

  update(dt) {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    const nowSec = (this.game.elapsedTime || performance.now() / 1000);
    if (this.grenadeCooldown > 0) this.grenadeCooldown = Math.max(0, this.grenadeCooldown - safeDt);
    if (this.spawnProtectionTimer > 0) this.spawnProtectionTimer = Math.max(0, this.spawnProtectionTimer - safeDt);
    if (this.game.match && (this.game.match.state === 'loadout' || this.game.match.state === 'countdown')) {
      this.syncCamera();
      return;
    }

    if (!this.alive) {
      this.clearInputs();
      this.freezeDeadBody();
      this.shakeAmount = 0;
      this.recoilPitch = 0;
      this.recoilYaw = 0;
      if (this.spectating || (this.game.match && this.game.match.mode === 'tdm')) return;
      this.respawnTimer -= safeDt;
      if (this.game.hud) this.game.hud.updateDeathTimer(Math.max(0, this.respawnTimer));
      if (this.respawnTimer <= 0) {
        const mode = this.game.match ? this.game.match.mode : 'ffa';
        const avoid = [];
        if (Array.isArray(this.game.bots)) {
          for (const b of this.game.bots) {
            if (b && b.alive && (mode !== 'tdm' || b.team !== 'ally')) avoid.push(b.pos);
          }
        }
        const mapRef = this.game.map || this.game.arena;
        const sp = (mapRef && mapRef.pickSpawn)
          ? mapRef.pickSpawn('blue', mode, avoid)
          : { x: 0, y: 1.1, z: 26.2, yaw: 0 };
        this.spawnAt(sp, sp.yaw !== undefined ? sp.yaw : 0);
        if (this.game.hud) this.game.hud.hideDeathOverlay();
        if (this.game.weapons && this.game.weapons.resetAmmo) this.game.weapons.resetAmmo();
      }
      return;
    }

    // Tactical HP Regen: after 4.5s without damage while alive and HP < 60 -> regen to 60
    if (this.hp < 60 && (nowSec - this.lastDamageTime) >= 4.5) {
      this.isRegenerating = true;
      this.hp = Math.min(60, this.hp + 11 * safeDt);
    } else {
      this.isRegenerating = false;
    }

    // Input direction
    let moveFwd = 0;
    let moveRight = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveFwd += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveFwd -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveRight += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveRight -= 1;

    moveFwd = vfClamp(moveFwd - this.touchMoveY, -1, 1);
    moveRight = vfClamp(moveRight + this.touchMoveX, -1, 1);
    const mag = Math.hypot(moveFwd, moveRight);
    if (mag > 1) {
      moveFwd /= mag;
      moveRight /= mag;
    }

    // Crouch / Slide state
    this.slideCooldown = Math.max(0, this.slideCooldown - safeDt);
    const holdCrouch = this.keys.has('KeyC') || this.keys.has('ControlLeft') || this.crouchToggle;
    if (this.isSliding) {
      this.slideTimer -= safeDt;
      if (this.slideTimer <= 0) {
        this.isSliding = false;
      }
    }
    this.isCrouching = this.isSliding || holdCrouch;
    this.targetEyeOffset = this.isSliding ? 0.46 : (this.isCrouching ? 0.74 : 1.18);
    this.eyeOffset += (this.targetEyeOffset - this.eyeOffset) * Math.min(1, safeDt * 14);

    // Subtle ground check
    if (this.body) {
      const mapRef = this.game.map || this.game.arena;
      const curFootY = this.body.position.y - this.radius;
      const groundH = (mapRef && mapRef.getGroundHeight)
        ? mapRef.getGroundHeight(this.body.position.x, this.body.position.z, curFootY)
        : 0;
      const distGround = curFootY - groundH;
      this.onGround = distGround <= 0.22 && this.body.velocity.y <= 1.2;
      if (this.onGround) {
        this.coyoteTimer = 0.12;
      } else {
        this.coyoteTimer = Math.max(0, this.coyoteTimer - safeDt);
      }

      if (this.touchJumpQueued) {
        this.jumpBuffer = 0.12;
        this.touchJumpQueued = false;
      } else {
        this.jumpBuffer = Math.max(0, this.jumpBuffer - safeDt);
      }

      const fwdX = -Math.sin(this.yaw);
      const fwdZ = -Math.cos(this.yaw);
      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);

      let wishX = fwdX * moveFwd + rightX * moveRight;
      let wishZ = fwdZ * moveFwd + rightZ * moveRight;
      const sprinting = !this.isCrouching && !this.isAiming() && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && moveFwd > 0.25;

      const speedMul = (this.game.adminState && this.game.adminState.superSpeed) ? 1.55 : 1.0;
      let targetSpeed = 6.8;
      if (this.isCrouching && !this.isSliding) targetSpeed = 3.9;
      else if (this.isAiming()) targetSpeed = 4.6;
      else if (sprinting) targetSpeed = 9.0;
      targetSpeed *= speedMul;

      if (this.isSliding) {
        const t = vfClamp(this.slideTimer / 0.62, 0, 1);
        const slideSpeed = (4.6 + 6.0 * t) * speedMul; // Burst 10.6 decaying smoothly over 0.62s
        this.body.velocity.x = this.slideDirX * slideSpeed;
        this.body.velocity.z = this.slideDirZ * slideSpeed;
        const targetRoll = -0.068;
        this.roll += (targetRoll - this.roll) * Math.min(1, safeDt * 12);
      } else {
        const accel = this.onGround ? 14 : 4.2;
        const targetVx = wishX * targetSpeed;
        const targetVz = wishZ * targetSpeed;
        // Faster deceleration for crisp counter-strafe feel
        const blend = Math.min(1, safeDt * ((mag < 0.05 && this.onGround) ? 18 : accel));
        this.body.velocity.x += (targetVx - this.body.velocity.x) * blend;
        this.body.velocity.z += (targetVz - this.body.velocity.z) * blend;
        // Subtle strafe tilt
        const targetRoll = -moveRight * 0.02;
        this.roll += (targetRoll - this.roll) * Math.min(1, safeDt * 10);
      }

      // Ramp stickiness
      if (this.onGround && this.body.velocity.y < 0 && this.jumpBuffer <= 0) {
        this.body.velocity.y = Math.max(this.body.velocity.y, -2.5);
      }

      // Jump (coyote + buffer)
      if (this.jumpBuffer > 0 && this.coyoteTimer > 0) {
        this.body.velocity.y = 6.9;
        this.onGround = false;
        this.coyoteTimer = 0;
        this.jumpBuffer = 0;
        this.isSliding = false;
        if (this.game.audio && this.game.audio.playJump) this.game.audio.playJump();
      }

      // Clamp to arena bounds
      const mapRefSz = this.game.map || this.game.arena;
      if (this.inOwnSafeZone && mapRefSz && mapRefSz.safeZonesActive && mapRefSz.safeZones && mapRefSz.safeZones.blue) {
        if (this.body.position.z < mapRefSz.safeZones.blue.exitZ) {
          this.inOwnSafeZone = false;
          if (this.game.hud && this.game.hud.showToast) {
            this.game.hud.showToast('Saliste de la zona segura · Solo salida', false, 2.4);
          }
        }
      }
      // Kinematic integration (gravity + smooth ramp/stair step-up + spatial-grid wall collisions)
      if (!this.onGround) {
        this.body.velocity.y -= 22.0 * safeDt;
      } else if (this.body.velocity.y < 0) {
        this.body.velocity.y = 0;
      }
      this.body.position.x += this.body.velocity.x * safeDt;
      this.body.position.z += this.body.velocity.z * safeDt;
      this.body.position.y += this.body.velocity.y * safeDt;

      const minBX = (mapRefSz && Number.isFinite(mapRefSz.minX)) ? mapRefSz.minX + 0.45 : -66;
      const maxBX = (mapRefSz && Number.isFinite(mapRefSz.maxX)) ? mapRefSz.maxX - 0.45 : 66;
      const minBZ = (mapRefSz && Number.isFinite(mapRefSz.minZ)) ? mapRefSz.minZ + 0.45 : -66;
      const maxBZ = (mapRefSz && Number.isFinite(mapRefSz.maxZ)) ? mapRefSz.maxZ - 0.45 : 67.2;
      this.body.position.x = vfClamp(this.body.position.x, minBX, maxBX);
      this.body.position.z = vfClamp(this.body.position.z, minBZ, maxBZ);

      if (mapRefSz && typeof resolveSolidCollisions === 'function') {
        const halfH = this.isCrouching ? 0.61 : 0.88;
        const feetBefore = this.body.position.y - this.radius;
        const colProxy = {
          position: { x: this.body.position.x, y: feetBefore + halfH, z: this.body.position.z },
          velocity: this.body.velocity
        };
        const nb = mapRefSz.getNearbySolidBoxes
          ? mapRefSz.getNearbySolidBoxes(this.body.position.x, this.body.position.z, 2.2, this._nearbyBoxes)
          : mapRefSz.solidBoxes;
        resolveSolidCollisions(colProxy, this.radius, halfH, nb, 0, null, 0.72);
        this.body.position.x = colProxy.position.x;
        this.body.position.z = colProxy.position.z;
      }

      const newFootY = this.body.position.y - this.radius;
      const newGroundY = (mapRefSz && mapRefSz.getGroundHeight)
        ? mapRefSz.getGroundHeight(this.body.position.x, this.body.position.z, newFootY)
        : 0;
      if (newFootY <= newGroundY) {
        this.body.position.y = newGroundY + this.radius;
        if (this.body.velocity.y < 0) this.body.velocity.y = 0;
        this.onGround = true;
      } else if (this.onGround && newFootY - newGroundY <= 0.48 && this.body.velocity.y <= 0.1) {
        // Snap smoothly while descending ramps & stairs!
        this.body.position.y = newGroundY + this.radius;
      }
      if (mapRefSz && mapRefSz.getCeilingHeight) {
        const ceilY = mapRefSz.getCeilingHeight(this.body.position.x, this.body.position.z, newGroundY);
        const headH = this.isCrouching ? 1.18 : 1.72;
        if (this.body.position.y - this.radius + headH > ceilY) {
          this.body.position.y = ceilY - headH + this.radius;
          if (this.body.velocity.y > 0) this.body.velocity.y = 0;
        }
      }

      // Footsteps
      const speedNow = Math.hypot(this.body.velocity.x, this.body.velocity.z);
      if (this.onGround && !this.isSliding && speedNow > 1.4) {
        this.bobPhase += safeDt * speedNow * 1.45;
        this.stepTimer -= safeDt;
        if (this.stepTimer <= 0) {
          this.stepTimer = sprinting ? 0.30 : (this.isCrouching ? 0.54 : 0.41);
          if (this.game.audio && this.game.audio.playStep) {
            this.game.audio.playStep(sprinting, this.isCrouching);
          }
        }
      } else {
        this.stepTimer = 0.08;
      }
    }

    // Decay recoil & camera shake
    this.shakeAmount = Math.max(0, this.shakeAmount - safeDt * 1.9);
    this.recoilPitch *= Math.pow(0.009, safeDt);
    this.recoilYaw *= Math.pow(0.009, safeDt);

    // Subtle mobile Aim Assist (gentle drift inside small cone, real LoS check)
    this._updateAimAssist(safeDt);

    this.syncCamera();
  }

  _updateAimAssist(dt) {
    const resetAA = () => {
      this._aaActive = false;
      this._aaTargetId = -1;
      this._aaAngDeg = 0;
      this._aaDist = 0;
    };
    const match = this.game && this.game.match;
    const lvl = this.aimAssistLevel || (this.aimAssist ? 'max' : 'off');
    if (lvl === 'off' || !this.alive || this.spectating || !this.body || !match || match.state !== 'playing') {
      resetAA();
      return;
    }
    const bots = this.game.bots;
    if (!bots || !bots.length) { resetAA(); return; }

    const isAds = this.isAiming();
    const isFiring = this.isFiring();
    const isMax = (lvl === 'max');
    const maxDist = isMax ? (isAds ? 68.0 : 48.0) : (isAds ? 52.0 : 34.0);
    const minDist = 1.2;
    const maxCone = isMax
      ? ((isAds || isFiring) ? 0.323 : 0.253) // ~18.5 deg ADS/fire, ~14.5 deg hip
      : ((isAds || isFiring) ? 0.192 : 0.140); // ~11.0 deg ADS/fire, ~8.0 deg hip
    const deadzone = isMax ? 0.004 : 0.008;
    const mode = match.mode;

    const ex = this.body.position.x;
    const ey = this.body.position.y + this.eyeOffset;
    const ez = this.body.position.z;

    let bestBot = null;
    let bestScore = Infinity;
    let bestErr = 0;
    let bestDist = 0;
    let bestDYaw = 0;
    let bestDPitch = 0;

    for (let i = 0; i < bots.length; i++) {
      const b = bots[i];
      if (!b || !b.alive) continue;
      if (mode === 'tdm' && b.team === 'ally') continue;
      if (mode === 'tdm' && b.inOwnSafeZone) continue;

      const tx = b.pos.x;
      const ty = (b.groundY || 0) + (b.isBoss ? 1.58 : 1.28); // Upper torso center
      const tz = b.pos.z;
      const dx = tx - ex;
      const dy = ty - ey;
      const dz = tz - ez;
      const horiz = Math.hypot(dx, dz);
      const dist = Math.hypot(horiz, dy);
      if (dist < minDist || dist > maxDist) continue;

      const wantYaw = Math.atan2(-dx, -dz);
      const wantPitch = Math.atan2(dy, Math.max(0.001, horiz));
      let dYaw = wantYaw - this.yaw;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      const dPitch = wantPitch - this.pitch;
      const angErr = Math.hypot(dYaw, dPitch);
      if (angErr > maxCone) continue;

      // Target hysteresis prevents bouncing between overlapping enemies
      const score = (b === this._aaCachedBot) ? angErr * 0.80 : angErr;
      if (score < bestScore) {
        bestScore = score;
        bestErr = angErr;
        bestBot = b;
        bestDist = dist;
        bestDYaw = dYaw;
        bestDPitch = dPitch;
      }
    }

    if (!bestBot) { resetAA(); return; }

    // Throttled real Line-of-Sight check (zero pull through walls or smoke!)
    this._aaLosTimer -= dt;
    if (this._aaCachedBot !== bestBot || this._aaLosTimer <= 0) {
      this._aaCachedBot = bestBot;
      this._aaLosTimer = 0.06;
      const mapRef = this.game.map;
      const tx = bestBot.pos.x;
      const ty = (bestBot.groundY || 0) + (bestBot.isBoss ? 1.58 : 1.28);
      const tz = bestBot.pos.z;
      const dx = tx - ex, dy = ty - ey, dz = tz - ez;
      const dist = Math.hypot(dx, dy, dz) || 1;
      let clear = true;
      if (typeof _raySolidBoxesDist === 'function' && mapRef && mapRef.solidBoxes) {
        const hitD = _raySolidBoxesDist(ex, ey, ez, dx / dist, dy / dist, dz / dist, Math.max(0.1, dist - 0.35), mapRef.solidBoxes);
        if (hitD < dist - 0.36) clear = false;
      }
      if (clear && this.game.grenades && typeof this.game.grenades.isObscuredBySmoke === 'function') {
        if (this.game.grenades.isObscuredBySmoke(ex, ey, ez, tx, ty, tz)) clear = false;
      }
      this._aaCachedLos = clear;
    }

    if (!this._aaCachedLos) { resetAA(); return; }

    this._aaActive = true;
    this._aaTargetId = bestBot.id;
    this._aaAngDeg = +(bestErr * 180 / Math.PI).toFixed(1);
    this._aaDist = +bestDist.toFixed(1);

    if (bestErr <= deadzone) return;

    // Smooth exponential convergence scaled by level ('medium' vs 'max')
    const falloff = Math.max(0.55, 1.0 - (bestErr / maxCone) * 0.45);
    const pullSpeed = isMax
      ? ((isAds || isFiring) ? 12.0 : 7.5)
      : ((isAds || isFiring) ? 5.2 : 3.2);
    const maxStep = (isMax
      ? ((isAds || isFiring) ? 1.45 : 0.85)
      : ((isAds || isFiring) ? 0.62 : 0.36)) * dt;
    const blend = 1 - Math.exp(-pullSpeed * falloff * dt);
    const step = Math.min(maxStep, bestErr * blend);
    this.yaw += (bestDYaw / bestErr) * step;
    this.pitch = vfClamp(this.pitch + (bestDPitch / bestErr) * step * 0.92, -1.48, 1.48);
  }

  syncCamera() {
    const cam = this.game.camera;
    if (!cam || !this.body) return;
    if (!this.alive) {
      cam.position.set(
        this.body.position.x,
        this.body.position.y + 0.25,
        this.body.position.z
      );
      cam.rotation.order = 'YXZ';
      cam.rotation.y = this.yaw;
      cam.rotation.x = vfClamp(this.pitch, -1.52, 1.52);
      cam.rotation.z = 0.22;
      return;
    }
    const shakeX = (Math.random() - 0.5) * this.shakeAmount * 0.25;
    const shakeY = (Math.random() - 0.5) * this.shakeAmount * 0.25;
    const bobY = this.onGround && !this.isSliding ? Math.sin(this.bobPhase) * 0.025 : 0;

    cam.position.set(
      this.body.position.x + shakeX,
      this.body.position.y + this.eyeOffset + bobY + shakeY,
      this.body.position.z
    );
    cam.rotation.order = 'YXZ';
    cam.rotation.y = this.yaw + this.recoilYaw;
    cam.rotation.x = vfClamp(this.pitch + this.recoilPitch, -1.52, 1.52);
    cam.rotation.z = this.roll;
  }

  getEyePosition() {
    if (!this.body) return { x: 0, y: 2.0, z: 0 };
    return {
      x: this.body.position.x,
      y: this.body.position.y + this.eyeOffset,
      z: this.body.position.z
    };
  }
}

/* =====================================================================
 * 2. HUD MANAGER (Zero innerHTML with user strings, 20Hz Map Radar)
 * ===================================================================== */
class HUDManager {
  constructor(game) {
    this.game = game;
    this.root = vfEl('hud-root');
    this.fpsEl = vfEl('fps-counter');
    this.scoreBlueEl = vfEl('hud-score-blue');
    this.scoreRedEl = vfEl('hud-score-red');
    this.modeTagEl = vfEl('hud-mode-tag');
    this.timerEl = vfEl('hud-timer');
    this.hpValEl = vfEl('hud-hp-val');
    this.hpFillEl = vfEl('hud-hp-fill');
    this.stanceEl = vfEl('hud-stance-badge');
    this.regenNoteEl = vfEl('hud-regen-note');
    this.weaponNameEl = vfEl('hud-weapon-name');
    this.ammoCurEl = vfEl('hud-ammo-cur');
    this.ammoResEl = vfEl('hud-ammo-res');
    this.grenadeCountEl = vfEl('hud-grenade-count');
    this.reloadHintEl = vfEl('hud-reload-hint');
    this.crosshairEl = vfEl('crosshair');
    this.hitmarkerEl = vfEl('hitmarker');
    this.vignetteEl = vfEl('damage-vignette');
    this.scopeEl = vfEl('sniper-scope');
    this.killFeedEl = vfEl('kill-feed');
    this.streakBannerEl = vfEl('killstreak-banner');
    this.countdownEl = vfEl('countdown-overlay');
    this.countdownTextEl = vfEl('countdown-text');
    this.deathEl = vfEl('death-overlay');
    this.deathSubEl = vfEl('death-sub');
    this.scoreboardEl = vfEl('scoreboard-overlay');
    this.scoreboardBodyEl = vfEl('scoreboard-body');
    this.toastEl = vfEl('mp-status-toast');
    this.radarCanvas = vfEl('radar-canvas');
    this.radarCtx = this.radarCanvas ? this.radarCanvas.getContext('2d') : null;
    this.slotEls = Array.from(document.querySelectorAll('#hud-weapon-slots .weapon-slot'));
    this.safeZoneBadgeEl = vfEl('hud-safezone-badge');
    this.coinsValEl = vfEl('hud-coins-val');
    this.grenadeTypeEl = vfEl('hud-grenade-type');
    this.grenadeRowEl = vfEl('hud-grenade-row');
    this.touchGrenadeBtn = vfEl('btn-touch-grenade');
    this.adminBtnEl = vfEl('btn-hud-admin');
    this.adminPanelEl = vfEl('admin-panel');
    this.smokeVeilEl = vfEl('smoke-screen-veil');

    this.showFps = true;
    this._radarTimer = 0;
    this._fpsFrames = 0;
    this._fpsAccum = 0;
    this._lastFpsText = '60 FPS';
    this._vignetteAlpha = 0;
    this._hitTimer = 0;
    this._streakTimer = 0;
    this._toastTimer = 0;
    this._sbTimer = 0;
    this._hudCache = {};
    this._radarBase = null;
    this._radarBaseMap = null;
  }

  setVisible(vis) {
    if (this.root) this.root.hidden = !vis;
    if (!vis && this.scopeEl) this.scopeEl.hidden = true;
    if (!vis && this.scoreboardEl) this.scoreboardEl.hidden = true;
    if (!vis && this.smokeVeilEl) this.smokeVeilEl.hidden = true;
    if (!vis && this.adminPanelEl) this.adminPanelEl.hidden = true;
    if (!vis && this.adminBtnEl) this.adminBtnEl.hidden = true;
    if (!vis) {
      const sb = vfEl('spectator-bar'); if (sb) sb.hidden = true;
      const rb = vfEl('round-banner'); if (rb) rb.hidden = true;
    }
  }

  setCrosshairStyle(style) {
    if (!this.crosshairEl) return;
    this.crosshairEl.classList.remove('style-tactical', 'style-dot', 'style-open');
    const safe = (style === 'dot' || style === 'open') ? style : 'tactical';
    this.crosshairEl.classList.add('style-' + safe);
  }

  setShowFps(flag) {
    this.showFps = Boolean(flag);
    if (this.fpsEl) this.fpsEl.hidden = !this.showFps;
  }

  showToast(msg, isError = false, durationSec = 3.6) {
    if (!this.toastEl) return;
    this.toastEl.textContent = String(msg || '').slice(0, 180);
    this.toastEl.classList.toggle('is-error', Boolean(isError));
    this.toastEl.hidden = false;
    this._toastTimer = durationSec;
  }

  flashDamageVignette(strength = 0.6) {
    this._vignetteAlpha = Math.max(this._vignetteAlpha, vfClamp(strength, 0.15, 1));
    if (this.vignetteEl) this.vignetteEl.style.opacity = String(this._vignetteAlpha);
  }

  showHitmarker(kind = 'normal') {
    if (!this.hitmarkerEl) return;
    this.hitmarkerEl.classList.remove('is-head', 'is-kill');
    if (kind === 'head') this.hitmarkerEl.classList.add('is-head');
    if (kind === 'kill') this.hitmarkerEl.classList.add('is-kill');
    this.hitmarkerEl.classList.add('is-visible');
    this._hitTimer = 0.16;
  }

  showDamageArc(fromPos, playerPos, playerYaw) {
    if (!fromPos || !playerPos) return;
    const dx = fromPos.x - playerPos.x;
    const dz = fromPos.z - playerPos.z;
    const angWorld = Math.atan2(-dx, -dz);
    let rel = angWorld - playerYaw;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;

    let id = 'dmg-arc-top';
    if (Math.abs(rel) > 2.3) id = 'dmg-arc-bottom';
    else if (rel > 0.75) id = 'dmg-arc-left';
    else if (rel < -0.75) id = 'dmg-arc-right';

    const arc = vfEl(id);
    if (!arc) return;
    arc.classList.add('is-hit');
    setTimeout(() => arc.classList.remove('is-hit'), 260);
  }

  showKillstreakBanner(streak) {
    if (!this.streakBannerEl) return;
    let label = '';
    if (streak === 2) label = 'DOBLE BAJA';
    else if (streak === 3) label = 'RACHA x3';
    else if (streak === 5) label = 'IMPARABLE x5';
    else if (streak >= 7) label = `DOMINACIÓN x${streak}`;
    if (!label) return;
    this.streakBannerEl.textContent = label;
    this.streakBannerEl.classList.add('is-visible');
    this._streakTimer = 2.0;
  }

  pushKillFeed(killer, victim, weapon, isHead = false) {
    if (!this.killFeedEl) return;
    const item = document.createElement('div');
    item.className = 'kill-item' + (isHead ? ' is-head' : '');
    const kText = String(killer || 'Soldado').slice(0, 18);
    const vText = String(victim || 'Enemigo').slice(0, 18);
    const wText = String(weapon || 'VX-47').slice(0, 12);
    item.textContent = `${kText} [${wText}${isHead ? ' HS' : ''}] ${vText}`;
    this.killFeedEl.prepend(item);
    while (this.killFeedEl.children.length > 5) {
      this.killFeedEl.removeChild(this.killFeedEl.lastChild);
    }
    setTimeout(() => {
      item.style.opacity = '0';
      setTimeout(() => {
        if (item.parentNode === this.killFeedEl) this.killFeedEl.removeChild(item);
      }, 360);
    }, 4200);
  }

  setCountdown(val) {
    if (!this.countdownEl || !this.countdownTextEl) return;
    if (val === null || val === undefined || val === '') {
      this.countdownEl.hidden = true;
      return;
    }
    this.countdownEl.hidden = false;
    this.countdownTextEl.textContent = String(val);
  }

  showDeathOverlay(attackerName, sec) {
    if (!this.deathEl) return;
    this.deathEl.hidden = false;
    if (this.deathSubEl) {
      this.deathSubEl.textContent = `Eliminado por ${String(attackerName || 'Enemigo').slice(0, 18)} · Reapareciendo en ${Math.ceil(sec)}s...`;
    }
  }

  updateDeathTimer(sec) {
    if (this.deathSubEl && this.deathEl && !this.deathEl.hidden) {
      this.deathSubEl.textContent = `Reapareciendo en ${Math.max(1, Math.ceil(sec))}s...`;
    }
  }

  hideDeathOverlay() {
    if (this.deathEl) this.deathEl.hidden = true;
  }

  setScoreboardVisible(vis) {
    if (!this.scoreboardEl) return;
    this.scoreboardEl.hidden = !vis;
    if (vis) this.updateScoreboard(this.game);
  }

  updateScoreboard(game) {
    if (!this.scoreboardBodyEl || !game) return;
    vfClearChildren(this.scoreboardBodyEl);

    const rows = [];
    const match = game.match;
    rows.push({
      name: 'Tú',
      team: (game.player && game.player.team) || 'blue',
      kills: (match && match.kills) || 0,
      deaths: (match && match.deaths) || 0,
      alive: game.player ? game.player.alive : true,
      self: true
    });

    if (game.bots && Array.isArray(game.bots.bots || game.bots.list || game.bots)) {
      const botArr = Array.isArray(game.bots) ? game.bots : (game.bots.bots || game.bots.list || []);
      for (const b of botArr) {
        if (!b) continue;
        rows.push({
          name: String(b.name || 'Bot IA').slice(0, 16),
          team: b.team === 'blue' ? 'blue' : 'red',
          kills: Number(b.kills) || 0,
          deaths: Number(b.deaths) || 0,
          alive: b.alive !== false,
          self: false
        });
      }
    }

    rows.sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);

    for (const r of rows) {
      const tr = document.createElement('tr');
      tr.className = (r.self ? 'is-self ' : '') + (r.team === 'blue' ? 'is-blue' : 'is-red');
      const tdName = document.createElement('td');
      tdName.textContent = r.name;
      const tdTeam = document.createElement('td');
      tdTeam.textContent = r.team === 'blue' ? 'AZUL' : 'ROJO';
      const tdK = document.createElement('td');
      tdK.textContent = String(r.kills);
      const tdD = document.createElement('td');
      tdD.textContent = String(r.deaths);
      const tdSt = document.createElement('td');
      tdSt.textContent = r.alive ? 'VIVO' : 'CAÍDO';
      tr.append(tdName, tdTeam, tdK, tdD, tdSt);
      this.scoreboardBodyEl.appendChild(tr);
    }
  }

  update(dt) {
    const safeDt = Math.max(0.0001, dt);

    // Toast decay
    if (this._toastTimer > 0) {
      this._toastTimer -= safeDt;
      if (this._toastTimer <= 0 && this.toastEl) this.toastEl.hidden = true;
    }

    // Vignette & hitmarker decay
    if (this._vignetteAlpha > 0) {
      this._vignetteAlpha = Math.max(0, this._vignetteAlpha - safeDt * 1.9);
      if (this.vignetteEl) this.vignetteEl.style.opacity = String(this._vignetteAlpha);
    }
    if (this._hitTimer > 0) {
      this._hitTimer -= safeDt;
      if (this._hitTimer <= 0 && this.hitmarkerEl) this.hitmarkerEl.classList.remove('is-visible');
    }
    if (this._streakTimer > 0) {
      this._streakTimer -= safeDt;
      if (this._streakTimer <= 0 && this.streakBannerEl) this.streakBannerEl.classList.remove('is-visible');
    }

    // FPS / ms / Ping
    this._fpsFrames += 1;
    this._fpsAccum += safeDt;
    if (this._fpsAccum >= 0.45) {
      const fps = Math.round(this._fpsFrames / this._fpsAccum);
      const ms = ((this._fpsAccum / this._fpsFrames) * 1000).toFixed(1);
      this._lastFpsText = `${fps} FPS · ${ms}ms`;
      this._fpsFrames = 0;
      this._fpsAccum = 0;
      if (this.fpsEl && this.showFps) this.fpsEl.textContent = this._lastFpsText;
    }

    const player = this.game.player;
    const weapons = this.game.weapons;
    const match = this.game.match;

    const hc = this._hudCache;

    if (player) {
      const hpInt = Math.ceil(player.hp);
      const isLow = hpInt <= 30;
      if (this.hpValEl && hc.hpInt !== hpInt) {
        hc.hpInt = hpInt;
        this.hpValEl.textContent = String(hpInt);
        if (hc.hpLow !== isLow) {
          hc.hpLow = isLow;
          this.hpValEl.classList.toggle('is-low', isLow);
        }
      }
      if (this.hpFillEl) {
        const hpRatio = Math.round(vfClamp(player.hp / player.maxHp, 0, 1) * 200) / 200;
        if (hc.hpRatio !== hpRatio) {
          hc.hpRatio = hpRatio;
          this.hpFillEl.style.transform = `scaleX(${hpRatio})`;
        }
        if (hc.hpFillLow !== isLow) {
          hc.hpFillLow = isLow;
          this.hpFillEl.classList.toggle('is-low', isLow);
        }
      }
      if (this.stanceEl) {
        const stTxt = player.isSliding ? 'DESLIZANDO' : (player.isCrouching ? 'AGACHADO' : 'DE PIE');
        if (hc.stTxt !== stTxt) { hc.stTxt = stTxt; this.stanceEl.textContent = stTxt; }
      }
      if (this.regenNoteEl) {
        const hideRegen = !player.isRegenerating;
        if (hc.hideRegen !== hideRegen) { hc.hideRegen = hideRegen; this.regenNoteEl.hidden = hideRegen; }
      }
      if (this.grenadeCountEl) {
        const inf = Boolean(this.game.adminState && this.game.adminState.infiniteAmmo);
        const gTxt = inf ? '∞' : String(player.grenades);
        if (hc.gTxt !== gTxt) { hc.gTxt = gTxt; this.grenadeCountEl.textContent = gTxt; }
      }
      if (this.game.armory && this.grenadeTypeEl) {
        const gt = this.game.armory.equippedGrenade;
        const gs = this.game.armory.grenadeSkin;
        const gKey = gt + '|' + gs;
        if (hc.gKey !== gKey) {
          hc.gKey = gKey;
          this.grenadeTypeEl.textContent = gt === 'smoke' ? 'HUMO' : (gt === 'molotov' ? 'MOLOTOV' : (gs === 'navidad' ? 'FRAG NAV' : 'FRAG'));
          if (this.touchGrenadeBtn) {
            this.touchGrenadeBtn.classList.toggle('is-smoke', gt === 'smoke');
            this.touchGrenadeBtn.classList.toggle('is-molotov', gt === 'molotov');
            this.touchGrenadeBtn.classList.toggle('is-xmas', gt === 'frag' && gs === 'navidad');
          }
        }
      }
      if (this.smokeVeilEl && this.game.grenades && typeof this.game.grenades.isPointInSmoke === 'function' && this.game.camera) {
        const cp = this.game.camera.position;
        const hideSmoke = !this.game.grenades.isPointInSmoke(cp.x, cp.y, cp.z);
        if (hc.hideSmoke !== hideSmoke) { hc.hideSmoke = hideSmoke; this.smokeVeilEl.hidden = hideSmoke; }
      }
    }

    if (weapons) {
      const spec = weapons.spec || (weapons.currentWeapon && weapons.currentWeapon.spec) || null;
      const wName = (spec && (spec.id || spec.name)) || 'VX-47';
      const curAmmo = weapons.currentAmmo ?? (weapons.currentWeapon && weapons.currentWeapon.ammo) ?? 0;
      const curRes = weapons.currentReserve ?? (weapons.currentWeapon && weapons.currentWeapon.reserve) ?? 0;
      if (this.weaponNameEl && hc.wName !== wName) { hc.wName = wName; this.weaponNameEl.textContent = wName; }
      if (this.ammoCurEl) {
        if (hc.curAmmo !== curAmmo) { hc.curAmmo = curAmmo; this.ammoCurEl.textContent = String(curAmmo); }
        const lowMag = spec ? curAmmo <= Math.ceil((spec.magSize || 10) * 0.25) : curAmmo <= 5;
        if (hc.lowMag !== lowMag) { hc.lowMag = lowMag; this.ammoCurEl.classList.toggle('is-low', lowMag); }
      }
      if (this.ammoResEl && hc.curRes !== curRes) { hc.curRes = curRes; this.ammoResEl.textContent = `/ ${curRes}`; }
      if (this.reloadHintEl) {
        const hideRel = !weapons.reloading;
        if (hc.hideRel !== hideRel) { hc.hideRel = hideRel; this.reloadHintEl.hidden = hideRel; }
      }
      // Tactical Optic Scope Overlay (ACOG, LPVO, ATACR, Combo 3x, Thermal IR, NVG, XM157)
      const opticMeta = (weapons.getActiveOpticMeta && weapons.getActiveOpticMeta()) || null;
      const usesOverlay = Boolean((opticMeta && opticMeta.useOverlay) || (spec && spec.hasScopeOverlay));
      const adsNow = weapons.adsAlpha || 0;
      const showScope = Boolean(
        player && player.alive && match && String(match.state).toLowerCase() === 'playing' &&
        usesOverlay && adsNow > 0.72
      );
      if (this.scopeEl) {
        const hideScope = !showScope;
        if (hc.hideScope !== hideScope) { hc.hideScope = hideScope; this.scopeEl.hidden = hideScope; }
        if (showScope && opticMeta) {
          const tint = opticMeta.scopeTint || 'clear';
          if (this._lastScopeTint !== tint) {
            this.scopeEl.classList.remove('scope-tint-nvg', 'scope-tint-thermal', 'scope-tint-ballistic', 'scope-tint-sniper');
            if (tint !== 'clear') this.scopeEl.classList.add('scope-tint-' + tint);
            this._lastScopeTint = tint;
          }
          const lbl = vfEl('scope-label');
          const lblTxt = `${opticMeta.name.toUpperCase()} · ${opticMeta.mag}`;
          if (lbl && hc.scopeLbl !== lblTxt) { hc.scopeLbl = lblTxt; lbl.textContent = lblTxt; }
          const rngEl = vfEl('scope-range');
          let liveRange = this._lastScopeRange || 0;
          if (opticMeta.id === 'xm157' || opticMeta.id === 'thermal') {
            this._lrfTimer = (this._lrfTimer || 0) - safeDt;
            if (this._lrfTimer <= 0 && this.game.measureAimRange) {
              this._lrfTimer = 0.12;
              liveRange = Math.round(this.game.measureAimRange());
              this._lastScopeRange = liveRange;
              this._lastScopeId = ''; // trigger redraw with live range
            }
            if (rngEl) {
              if (hc.hideRng !== false) { hc.hideRng = false; rngEl.hidden = false; }
              const rTxt = liveRange > 0 ? `${liveRange}m` : '--m';
              if (hc.rTxt !== rTxt) { hc.rTxt = rTxt; rngEl.textContent = rTxt; }
            }
          } else if (rngEl && hc.hideRng !== true) {
            hc.hideRng = true;
            rngEl.hidden = true;
          }
          if (this._lastScopeId !== opticMeta.id) {
            const sc = vfEl('optic-scope-canvas');
            if (sc && typeof drawOpticReticle === 'function') {
              const hdg = ((-player.yaw * 180 / Math.PI) % 360 + 360) % 360;
              drawOpticReticle(opticMeta.id, sc.getContext('2d'), sc.width, sc.height, {
                brightness: 1.0,
                rangeM: liveRange || undefined,
                headingDeg: hdg
              });
            }
            this._lastScopeId = opticMeta.id;
          }
        }
      }
      if (this.crosshairEl) {
        const chOp = (showScope || adsNow > 0.62) ? '0' : '1';
        if (hc.chOp !== chOp) { hc.chOp = chOp; this.crosshairEl.style.opacity = chOp; }
        const aaLock = Boolean(player && player._aaActive && player.alive);
        if (hc.aaLock !== aaLock) { hc.aaLock = aaLock; this.crosshairEl.classList.toggle('aa-locked', aaLock); }
      }
      const activeSlot = Number(weapons.loadoutSlot ?? 0);
      if (hc.activeSlot !== activeSlot) {
        hc.activeSlot = activeSlot;
        for (const el of this.slotEls) {
          el.classList.toggle('is-active', Number(el.dataset.slot) === activeSlot);
        }
      }
    }

    if (match) {
      const isAdmin = match.mode === 'admin';
      if (this.scoreBlueEl && hc.sb !== match.scoreBlue) { hc.sb = match.scoreBlue; this.scoreBlueEl.textContent = String(match.scoreBlue); }
      if (this.scoreRedEl && hc.sr !== match.scoreRed) { hc.sr = match.scoreRed; this.scoreRedEl.textContent = String(match.scoreRed); }
      if (this.timerEl) {
        const tTxt = isAdmin ? '∞' : vfFormatTime(match.timeLeft);
        if (hc.tTxt !== tTxt) { hc.tTxt = tTxt; this.timerEl.textContent = tTxt; }
      }
      if (this.modeTagEl) {
        let mTxt;
        if (isAdmin) {
          mTxt = 'ADMIN';
        } else if (match.mode === 'tdm') {
          let bAlive = (player && player.alive) ? 1 : 0, rAlive = 0;
          const bList = Array.isArray(this.game.bots) ? this.game.bots : [];
          for (let i = 0; i < bList.length; i++) {
            if (!bList[i] || !bList[i].alive) continue;
            if (bList[i].team === 'ally') bAlive++;
            else rAlive++;
          }
          mTxt = `R${match.round || 1} · ${bAlive}v${rAlive}`;
        } else {
          mTxt = match.mode === 'waves' ? `OLEADA ${match.wave}` : match.mode.toUpperCase();
        }
        if (hc.mTxt !== mTxt) { hc.mTxt = mTxt; this.modeTagEl.textContent = mTxt; }
      }
      if (this.adminBtnEl && hc.hideAdminBtn !== !isAdmin) { hc.hideAdminBtn = !isAdmin; this.adminBtnEl.hidden = !isAdmin; }
      if (!isAdmin && this.adminPanelEl && !this.adminPanelEl.hidden) this.adminPanelEl.hidden = true;
      if (this.safeZoneBadgeEl) {
        const hideSz = !(player && player.alive && player.inOwnSafeZone && match.mode === 'tdm');
        if (hc.hideSz !== hideSz) { hc.hideSz = hideSz; this.safeZoneBadgeEl.hidden = hideSz; }
      }
      if (this.coinsValEl && this.game.armory && hc.coins !== this.game.armory.coins) {
        hc.coins = this.game.armory.coins;
        this.coinsValEl.textContent = String(hc.coins);
      }
    }

    // Refresh scoreboard periodically if open
    if (this.scoreboardEl && !this.scoreboardEl.hidden) {
      this._sbTimer += safeDt;
      if (this._sbTimer >= 0.4) {
        this._sbTimer = 0;
        this.updateScoreboard(this.game);
      }
    }

    // Radar throttled (12Hz Gama Baja / 15Hz resto)
    const radarInt = (this.game.gfx && this.game.gfx.quality === 'low') ? 0.083 : 0.066;
    this._radarTimer += safeDt;
    if (this._radarTimer >= radarInt) {
      this._radarTimer = 0;
      this._drawRadar();
    }
  }

  _ensureRadarBase(mapRef) {
    if (this._radarBase && this._radarBaseMap === mapRef) return this._radarBase;
    const S = 240;
    const half = S * 0.5;
    const scale = 1.02;
    const c = document.createElement('canvas');
    c.width = S;
    c.height = S;
    const bctx = c.getContext('2d');
    const rPrims = (mapRef && mapRef.radarPrims) || [];
    bctx.fillStyle = 'rgba(182, 152, 108, 0.44)';
    for (let i = 0; i < rPrims.length; i++) {
      const rp = rPrims[i];
      bctx.fillRect(
        half + (rp.x - rp.w * 0.5) * scale,
        half + (rp.z - rp.d * 0.5) * scale,
        rp.w * scale,
        rp.d * scale
      );
    }
    bctx.font = 'bold 9px monospace';
    bctx.textAlign = 'center';
    bctx.textBaseline = 'middle';
    bctx.fillStyle = '#f2bc4f';
    bctx.fillText('A', half + 46 * scale, half - 46 * scale);
    bctx.fillText('B', half - 48 * scale, half - 46 * scale);
    this._radarBase = c;
    this._radarBaseMap = mapRef;
    return c;
  }

  _drawRadar() {
    const ctx = this.radarCtx;
    const player = this.game.player;
    if (!ctx || !player || !player.body) return;
    const W = this.radarCanvas.width;
    const H = this.radarCanvas.height;
    const cx = W * 0.5;
    const cy = H * 0.5;
    const scale = 1.02;
    const px = player.body.position.x;
    const pz = player.body.position.z;
    const cos = Math.cos(player.yaw);
    const sin = Math.sin(player.yaw);

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(22, 20, 16, 0.92)';
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, cx - 2, 0, Math.PI * 2);
    ctx.clip();

    // Range rings
    ctx.strokeStyle = 'rgba(229, 216, 184, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.arc(cx, cy, 46, 0, Math.PI * 2);
    ctx.stroke();

    // Pre-rendered de_polvo radar architecture (1 drawImage call!)
    const mapRef = this.game.map || this.game.arena;
    const base = this._ensureRadarBase(mapRef);
    const baseHalf = base.width * 0.5;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(player.yaw);
    ctx.drawImage(base, -px * scale - baseHalf, -pz * scale - baseHalf);
    ctx.restore();

    // Pickups (inline scalar projection, zero GC allocations)
    const pickups = (this.game.pickups || (this.game.arena && this.game.arena.pickups) || []);
    for (let i = 0; i < pickups.length; i++) {
      const pk = pickups[i];
      if (!pk || pk.active === false) continue;
      const pos = pk.position || (pk.mesh && pk.mesh.position);
      if (!pos) continue;
      const dx = pos.x - px;
      const dz = pos.z - pz;
      const rx = cx + (dx * cos - dz * sin) * scale;
      const ry = cy + (dx * sin + dz * cos) * scale;
      if (pk.type === 'medkit' || pk.type === 'health') {
        ctx.fillStyle = '#7be36f';
        ctx.fillRect(rx - 1, ry - 3, 2, 6);
        ctx.fillRect(rx - 3, ry - 1, 6, 2);
      } else {
        ctx.fillStyle = '#f2bc4f';
        ctx.beginPath();
        ctx.arc(rx, ry, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Bots
    const botArr = Array.isArray(this.game.bots)
      ? this.game.bots
      : ((this.game.bots && (this.game.bots.bots || this.game.bots.list)) || []);
    const isTdm = Boolean(this.game.match && this.game.match.mode === 'tdm');
    for (let i = 0; i < botArr.length; i++) {
      const bot = botArr[i];
      if (!bot || bot.alive === false) continue;
      const pos = bot.position || (bot.group && bot.group.position) || (bot.body && bot.body.position);
      if (!pos) continue;
      const dx = pos.x - px;
      const dz = pos.z - pz;
      const rx = cx + (dx * cos - dz * sin) * scale;
      const ry = cy + (dx * sin + dz * cos) * scale;
      ctx.fillStyle = (bot.team === 'blue' && isTdm) ? '#6eb8ec' : '#ef6351';
      ctx.beginPath();
      ctx.arc(rx, ry, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player Arrow (center, facing up)
    ctx.fillStyle = '#f8d483';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 6);
    ctx.lineTo(cx + 4.5, cy + 5);
    ctx.lineTo(cx, cy + 2.5);
    ctx.lineTo(cx - 4.5, cy + 5);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }
}

/* =====================================================================
 * 3. MATCH MANAGER (Solo FFA/TDM/Waves + Loadout 15s + Zonas Seguras + Monedas)
 * ===================================================================== */
class MatchManager {
  constructor(game) {
    this.game = game;
    this.state = 'loading'; // loading | menu | loadout | countdown | playing | paused | gameover
    this.mode = 'ffa';      // ffa | tdm | waves
    this.difficulty = 'normal';
    this.botCount = 6;

    this.timeLeft = 180;
    this.loadoutTimer = 15.0;
    this.selectedLoadout = [0, 1];
    this.countdownTimer = 0;
    this.scoreBlue = 0;
    this.scoreRed = 0;
    this.round = 1;
    this.maxRoundsToWin = 5;
    this.roundEndTimer = 0;
    this.kills = 0;
    this.deaths = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.headshots = 0;
    this.grenadeKills = 0;
    this.coinsEarned = 0;
    this.wave = 1;
    this.targetScore = 25;
  }

  get isCountdown() {
    return this.state === 'countdown';
  }

  onEntityKilled(attacker, victim, isHead = false) {
    if (this.state !== 'playing') return;
    const isPlayerVictim = victim === this.game.player;
    const isPlayerKiller = attacker === this.game.player;
    const wep = (this.game.weapons && this.game.weapons.spec && this.game.weapons.spec.id) || 'VX-47';
    const atkName = (attacker && attacker.name) || 'HOSTIL';
    const vicName = (victim && victim.name) || 'HOSTIL';
    if (isPlayerVictim) {
      this.onPlayerDeath(atkName, attacker && attacker.weaponId ? attacker.weaponId : 'VX-47', isHead);
    } else if (isPlayerKiller) {
      this.onPlayerKill(vicName, wep, { isHead });
      if (victim && victim.team && this.mode !== 'waves' && this.mode !== 'admin' && this.mode !== 'tdm' && this.game.scheduleBotRespawn) {
        this.game.scheduleBotRespawn(victim, 2.4);
      }
    } else {
      if (this.game.hud) this.game.hud.pushKillFeed(atkName, vicName, (attacker && attacker.weaponId) || 'VX-47', isHead);
      if (victim && this.mode !== 'waves' && this.mode !== 'admin' && this.mode !== 'tdm' && this.game.scheduleBotRespawn) {
        this.game.scheduleBotRespawn(victim, 2.6);
      }
    }
  }

  startMatch({ mode = 'ffa', difficulty = 'normal', botCount = 6 } = {}) {
    this.mode = (mode === 'tdm' || mode === 'waves' || mode === 'admin') ? mode : 'ffa';
    this.difficulty = (difficulty === 'easy' || difficulty === 'hard') ? difficulty : 'normal';
    const isAdmin = this.mode === 'admin';
    this.botCount = isAdmin ? 0 : Math.max(0, Math.min(8, Math.floor(Number(botCount) || 6)));

    if (!isAdmin && this.game.adminState) {
      this.game.adminState.godMode = false;
      this.game.adminState.infiniteAmmo = false;
      this.game.adminState.noRecoil = false;
      this.game.adminState.superSpeed = false;
    }
    if (this.game.ui && this.game.ui._syncAdminToggles) this.game.ui._syncAdminToggles();
    if (this.game.clearDynamicProps) this.game.clearDynamicProps();

    this.kills = 0;
    this.deaths = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.headshots = 0;
    this.grenadeKills = 0;
    this.coinsEarned = 0;
    this.scoreBlue = 0;
    this.scoreRed = 0;
    this.round = 1;
    this.roundEndTimer = 0;
    this.wave = 1;
    this.timeLeft = isAdmin ? 9999 : (this.mode === 'waves' ? 999 : (this.mode === 'tdm' ? 105 : 180));
    this.targetScore = isAdmin ? 9999 : (this.mode === 'tdm' ? 5 : 20);
    const rbHide = vfEl('round-banner'); if (rbHide) rbHide.hidden = true;
    const sbHide = vfEl('spectator-bar'); if (sbHide) sbHide.hidden = true;
    this.loadoutTimer = 15.0;
    this.countdownTimer = 3.0;
    this.state = isAdmin ? 'playing' : 'loadout';

    // Activate one-way safe zones only in TDM
    const mapRef = this.game.map || this.game.arena;
    if (mapRef && mapRef.setSafeZonesActive) {
      mapRef.setSafeZonesActive(this.mode === 'tdm');
    }

    if (isAdmin) {
      if (this.game.clearBots) this.game.clearBots();
    } else if (this.mode === 'waves') {
      this._spawnWave(1);
    } else if (this.game.spawnBots) {
      this.game.spawnBots(this.botCount, this.difficulty, this.mode);
    }

    if (this.game.player) {
      this.game.player.reset();
      const avoid = [];
      if (Array.isArray(this.game.bots)) {
        for (const b of this.game.bots) {
          if (b && b.alive && (this.mode !== 'tdm' || b.team !== 'ally')) avoid.push(b.pos);
        }
      }
      const sp = (isAdmin && mapRef && mapRef.playerStartSpawn)
        ? mapRef.playerStartSpawn
        : ((mapRef && mapRef.pickSpawn) ? mapRef.pickSpawn('blue', isAdmin ? 'ffa' : this.mode, avoid) : { x: 0, y: 1.1, z: 26.2, yaw: 0 });
      this.game.player.spawnAt(sp, sp.yaw !== undefined ? sp.yaw : 0);
      this.game.player.syncCamera();
    }
    if (this.game.weapons && typeof this.game.weapons.resetAll === 'function') {
      this.game.weapons.resetAll();
      if (this.game.armory) this.game.weapons.applySkin(this.game.armory.equippedSkin);
    }
    if (this.game.grenades && typeof this.game.grenades.clear === 'function') this.game.grenades.clear();
    if (this.game.squadDirector && typeof this.game.squadDirector.resetRound === 'function') this.game.squadDirector.resetRound();

    if (isAdmin) {
      if (this.game.ui) {
        this.game.ui.hideAllScreens();
        if (this.game.ui.setTouchGameplayVisible) this.game.ui.setTouchGameplayVisible(true);
      }
      if (this.game.hud) {
        this.game.hud.setVisible(true);
        this.game.hud.hideDeathOverlay();
        this.game.hud.setCountdown(null);
        if (this.game.hud.adminBtnEl) this.game.hud.adminBtnEl.hidden = false;
        this.game.hud.showToast('MODO ADMIN ACTIVO — Toca ADMIN para probar todo', false, 3.2);
      }
      if (this.game.armory) this.game.armory.syncUI();
      return;
    }

    if (this.game.hud) {
      this.game.hud.setVisible(false);
      this.game.hud.hideDeathOverlay();
      if (this.game.hud.adminBtnEl) this.game.hud.adminBtnEl.hidden = true;
    }
    if (this.game.ui && this.game.ui.setTouchGameplayVisible) {
      this.game.ui.setTouchGameplayVisible(false);
    }
    if (this.game.ui && this.game.ui.openLoadoutPicker) {
      this.selectedLoadout = (this.game.weapons && Array.isArray(this.game.weapons.loadout))
        ? this.game.weapons.loadout.slice(0, 2)
        : [0, 1];
      this.game.ui.openLoadoutPicker(this.selectedLoadout, 15);
    } else {
      this.confirmLoadout(this.selectedLoadout);
    }
  }

  confirmLoadout(indices) {
    if (this.state !== 'loadout') return;
    const pick = Array.isArray(indices) && indices.length >= 2 ? indices.slice(0, 2) : this.selectedLoadout.slice(0, 2);
    if (pick.length < 2) {
      const fb = pick.includes(0) ? 1 : 0;
      pick.push(fb);
    }
    this.selectedLoadout = pick;
    if (this.game.weapons && typeof this.game.weapons.setLoadout === 'function') {
      this.game.weapons.setLoadout(pick);
      if (this.game.armory) this.game.weapons.applySkin(this.game.armory.equippedSkin);
    }
    this.state = 'countdown';
    this.countdownTimer = 3.0;
    if (this.game.ui) {
      this.game.ui.hideAllScreens();
      if (this.game.ui.setTouchGameplayVisible) this.game.ui.setTouchGameplayVisible(true);
    }
    if (this.game.hud) {
      this.game.hud.setVisible(true);
      this.game.hud.hideDeathOverlay();
      this.game.hud.setCountdown(3);
    }
  }

  _spawnWave(waveNum) {
    this.wave = waveNum;
    const isBossWave = waveNum % 3 === 0;
    const count = Math.min(8, 3 + waveNum);
    if (this.game.spawnBots) {
      this.game.spawnBots(count, this.difficulty, 'waves', { bossWave: isBossWave, wave: waveNum });
    }
    if (this.game.hud) {
      this.game.hud.showToast(
        isBossWave ? `OLEADA ${waveNum} — ¡JEFE BLINDADO EN ARENA!` : `OLEADA ${waveNum} INICIADA`,
        isBossWave,
        3.2
      );
    }
  }

  onPlayerKill(victimName, weaponName, { isHead = false, isGrenade = false } = {}) {
    this.kills += 1;
    this.streak += 1;
    if (this.streak > this.bestStreak) this.bestStreak = this.streak;
    if (isHead) this.headshots += 1;
    if (isGrenade) this.grenadeKills += 1;
    if (this.mode !== 'tdm') this.scoreBlue += 1;

    const reward = isHead ? 75 : 50;
    this.coinsEarned += reward;
    if (this.game.armory) this.game.armory.addCoins(reward);

    if (this.game.hud) {
      this.game.hud.showHitmarker('kill');
      this.game.hud.pushKillFeed('Tú', victimName, weaponName, isHead);
      this.game.hud.showKillstreakBanner(this.streak);
      this.game.hud.showToast(`+${reward} MONEDAS${isHead ? ' (HEADSHOT)' : ''}`, false, 1.5);
    }

    if (this.mode !== 'waves' && this.mode !== 'tdm' && this.scoreBlue >= this.targetScore) {
      this.endMatch(true);
    }
  }

  onPlayerDeath(attackerName, weaponName, isHead = false) {
    this.deaths += 1;
    this.streak = 0;
    if (this.mode !== 'tdm') this.scoreRed += 1;
    if (this.game.hud) {
      this.game.hud.pushKillFeed(attackerName, 'Tú', weaponName, isHead);
    }
  }

  finishRound(blueWon, reason = '') {
    if (this.mode !== 'tdm' || this.state !== 'playing') return;
    if (blueWon) {
      this.scoreBlue += 1;
      this.coinsEarned += 100;
      if (this.game.armory) this.game.armory.addCoins(100);
    } else {
      this.scoreRed += 1;
    }
    this.state = 'round_end';
    this.roundEndTimer = 2.6;
    const rb = vfEl('round-banner');
    const rt = vfEl('round-banner-title');
    const rs = vfEl('round-banner-sub');
    if (rb && rt && rs) {
      rb.classList.toggle('is-win', blueWon);
      rb.classList.toggle('is-loss', !blueWon);
      rt.textContent = blueWon ? 'RONDA GANADA · AZUL' : 'RONDA PERDIDA · ROJO';
      rs.textContent = `${this.scoreBlue} - ${this.scoreRed} · PRIMERO A ${this.maxRoundsToWin}${blueWon ? ' (+100)' : ''}`;
      rb.hidden = false;
    }
  }

  startNextRound() {
    if (this.scoreBlue >= this.maxRoundsToWin || this.scoreRed >= this.maxRoundsToWin) {
      const rb = vfEl('round-banner'); if (rb) rb.hidden = true;
      const sb = vfEl('spectator-bar'); if (sb) sb.hidden = true;
      this.endMatch(this.scoreBlue >= this.maxRoundsToWin);
      return;
    }
    this.round += 1;
    this.timeLeft = 105;
    const rb = vfEl('round-banner'); if (rb) rb.hidden = true;
    const sb = vfEl('spectator-bar'); if (sb) sb.hidden = true;
    if (this.game.grenades && this.game.grenades.clear) this.game.grenades.clear();
    if (this.game.squadDirector && this.game.squadDirector.resetRound) this.game.squadDirector.resetRound();
    const mapRef = this.game.map || this.game.arena;
    if (this.game.player) {
      const pSp = (mapRef && mapRef.allySpawns && mapRef.allySpawns[0]) || { x: 0, y: 0, z: -56, yaw: Math.PI };
      this.game.player.spawnAt(pSp, pSp.yaw !== undefined ? pSp.yaw : Math.PI);
    }
    if (Array.isArray(this.game.bots)) {
      let ai = 1, ei = 0;
      for (const b of this.game.bots) {
        if (!b) continue;
        const sp = b.team === 'ally'
          ? (mapRef.allySpawns[(ai++) % mapRef.allySpawns.length])
          : (mapRef.enemySpawns[(ei++) % mapRef.enemySpawns.length]);
        b.reset(sp);
      }
    }
    if (this.game.weapons && this.game.weapons.resetAmmo) this.game.weapons.resetAmmo();
    if (this.game.ui && this.game.ui.setTouchGameplayVisible) this.game.ui.setTouchGameplayVisible(true);
    this.state = 'countdown';
    this.countdownTimer = 2.5;
    if (this.game.hud) {
      this.game.hud.hideDeathOverlay();
      this.game.hud.setCountdown(3);
    }
  }

  update(dt) {
    if (this.state === 'loadout') {
      this.loadoutTimer -= dt;
      if (this.game.ui && this.game.ui.updateLoadoutTimer) {
        this.game.ui.updateLoadoutTimer(Math.max(0, this.loadoutTimer), 15.0);
      }
      if (this.loadoutTimer <= 0) {
        this.confirmLoadout(this.selectedLoadout);
      }
      return;
    }

    if (this.state === 'countdown') {
      this.countdownTimer -= dt;
      if (this.countdownTimer > 0) {
        if (this.game.hud) this.game.hud.setCountdown(Math.ceil(this.countdownTimer));
      } else {
        this.state = 'playing';
        if (this.game.hud) {
          this.game.hud.setCountdown('¡YA!');
          setTimeout(() => {
            if (this.game.hud && this.state === 'playing') this.game.hud.setCountdown(null);
          }, 650);
        }
      }
      return;
    }

    if (this.state === 'round_end') {
      this.roundEndTimer -= dt;
      if (this.roundEndTimer <= 0) this.startNextRound();
      return;
    }

    if (this.state !== 'playing') return;

    if (this.mode === 'tdm') {
      this.timeLeft -= dt;
      let blueAlive = (this.game.player && this.game.player.alive) ? 1 : 0;
      let redAlive = 0;
      const bList = Array.isArray(this.game.bots) ? this.game.bots : [];
      for (let i = 0; i < bList.length; i++) {
        if (!bList[i] || !bList[i].alive) continue;
        if (bList[i].team === 'ally') blueAlive++;
        else redAlive++;
      }
      if (redAlive === 0) {
        this.finishRound(true, 'elim');
        return;
      }
      if (blueAlive === 0) {
        this.finishRound(false, 'elim');
        return;
      }
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        this.finishRound(blueAlive >= redAlive, 'time');
        return;
      }
    } else if (this.mode !== 'waves' && this.mode !== 'admin') {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        this.endMatch(this.scoreBlue >= this.scoreRed);
        return;
      }
    } else if (this.mode === 'waves') {
      const botArr = Array.isArray(this.game.bots) ? this.game.bots : [];
      const aliveCount = botArr.filter((b) => b && b.alive !== false).length;
      if (botArr.length > 0 && aliveCount === 0) {
        this._spawnWave(this.wave + 1);
      }
    }
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    if (this.game.player && this.game.player.clearInputs) this.game.player.clearInputs();
    if (this.game.ui && this.game.ui.setTouchGameplayVisible) this.game.ui.setTouchGameplayVisible(false);
    if (this.game.ui) this.game.ui.showScreen('pause-screen');
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    if (this.game.ui) this.game.ui.hideAllScreens();
    if (this.game.ui && this.game.ui.setTouchGameplayVisible) this.game.ui.setTouchGameplayVisible(true);
  }

  endMatch(won) {
    if (this.state === 'gameover') return;
    this.state = 'gameover';
    if (this.game.player && this.game.player.clearInputs) this.game.player.clearInputs();
    if (this.game.ui && this.game.ui.setTouchGameplayVisible) this.game.ui.setTouchGameplayVisible(false);

    if (this.game.ui) {
      this.game.ui.showGameOver({
        won,
        kills: this.kills,
        deaths: this.deaths,
        headshots: this.headshots,
        bestStreak: this.bestStreak,
        grenadeKills: this.grenadeKills
      });
    }

    const syncEl = vfEl('go-sync-status');
    const total = this.game.armory ? this.game.armory.coins : this.coinsEarned;
    if (syncEl) syncEl.textContent = `+${this.coinsEarned} MONEDAS GANADAS · TOTAL: ${total}`;
  }
}

/* =====================================================================
 * 4. SETTINGS, CINEMATIC LOADING, AUTH, MP LOBBY, FULLSCREEN & TOUCH EDITOR
 * ===================================================================== */
class SettingsAndMenuUI {
  constructor(game) {
    this.game = game;
    this.settings = Object.assign({}, VF_DEFAULT_SETTINGS);
    this.matchConfig = { mode: 'ffa', difficulty: 'normal', botCount: 6 };
    this.hudEditing = false;
    this._savedTouchLayout = {};
    this._tempTouchLayout = {};
    this._loadingRaf = 0;
    this._armoryWeaponIdx = 0;
    this._loadoutDraft = [0, 1];

    const bannerImg = vfEl('menu-skins-banner-img');
    if (bannerImg && typeof NANO_BANANA_TEXTURES !== 'undefined' && NANO_BANANA_TEXTURES.skinsBanner) {
      bannerImg.src = NANO_BANANA_TEXTURES.skinsBanner;
    }

    this._loadSettings();
    this._loadTouchLayout();
    this._bindMenu();
    this._bindArmory();
    this._bindLoadoutPicker();
    this._bindFullscreen();
    this._bindMatchConfig();
    this._bindSettings();
    this._bindTouchControls();
    this._bindAdminPanel();
    this._bindGlobalKeys();
    this._applySettings();
    this._initRangeFallback();
    if (this.game.armory) this.game.armory.syncUI();
  }

  _loadSettings() {
    let hasSaved = false;
    try {
      const raw = localStorage.getItem(VF_SETTINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          this.settings = Object.assign({}, VF_DEFAULT_SETTINGS, parsed);
          hasSaved = true;
        }
      }
    } catch {
      this.settings = Object.assign({}, VF_DEFAULT_SETTINGS);
    }
    if (!hasSaved && window.__VF_LOW_END__) {
      this.settings.graphics = 'low';
    }
  }

  _saveSettings() {
    try {
      localStorage.setItem(VF_SETTINGS_KEY, JSON.stringify(this.settings));
    } catch { /* ignore */ }
  }

  _applySettings() {
    const s = this.settings;
    if (this.game.player) {
      this.game.player.sensitivity = Number(s.sensitivity) || 1.0;
      this.game.player.invertY = Boolean(s.invertY);
      const rawAa = s.aimAssist;
      const aaLvl = (rawAa === 'off' || rawAa === 'medium' || rawAa === 'max') ? rawAa : (rawAa === false ? 'off' : 'max');
      this.game.player.aimAssistLevel = aaLvl;
      this.game.player.aimAssist = aaLvl !== 'off';
    }
    if (this.game.hud) {
      this.game.hud.setShowFps(Boolean(s.showFps));
      this.game.hud.setCrosshairStyle(s.crosshair);
    }
    if (this.game.camera) {
      const fov = vfClamp(Number(s.fov) || 75, 65, 95);
      this.game.camera.fov = fov;
      if (this.game.weapons) this.game.weapons.baseFov = fov;
      if (this.game.camera.updateProjectionMatrix) this.game.camera.updateProjectionMatrix();
    }
    if (this.game.audio) {
      if (typeof this.game.audio.setMuted === 'function') this.game.audio.setMuted(!s.sound);
      const vol = (Number(s.volume) || 0) / 100;
      if (typeof this.game.audio.setMasterVolume === 'function') this.game.audio.setMasterVolume(vol);
      else if (typeof this.game.audio.setVolume === 'function') this.game.audio.setVolume(vol);
    }
    if (this.game.applyGraphicsQuality) {
      this.game.applyGraphicsQuality(s.graphics);
    }
    if (this.game.setAutoFps) {
      this.game.setAutoFps(s.autoFps !== false);
    }
    this._reflectSettingsUI();
  }

  _reflectSettingsUI() {
    const s = this.settings;
    document.querySelectorAll('#settings-screen [data-gfx]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.gfx === s.graphics);
    });
    document.querySelectorAll('#settings-screen [data-crosshair]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.crosshair === s.crosshair);
    });
    const fov = vfEl('set-fov');
    if (fov) { fov.value = String(s.fov); const v = vfEl('set-fov-val'); if (v) v.textContent = s.fov + '°'; }
    const sens = vfEl('set-sens');
    if (sens) { sens.value = String(s.sensitivity); const v = vfEl('set-sens-val'); if (v) v.textContent = Number(s.sensitivity).toFixed(1); }
    const vol = vfEl('set-volume');
    if (vol) { vol.value = String(s.volume); const v = vfEl('set-volume-val'); if (v) v.textContent = s.volume + '%'; }
    const snd = vfEl('set-sound'); if (snd) snd.checked = Boolean(s.sound);
    const fps = vfEl('set-fps'); if (fps) fps.checked = Boolean(s.showFps);
    const inv = vfEl('set-invert-y'); if (inv) inv.checked = Boolean(s.invertY);
    const afps = vfEl('set-auto-fps'); if (afps) afps.checked = s.autoFps !== false;
    const rawAa = s.aimAssist;
    const aaLvl = (rawAa === 'off' || rawAa === 'medium' || rawAa === 'max') ? rawAa : (rawAa === false ? 'off' : 'max');
    document.querySelectorAll('#settings-screen [data-aim-assist]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.aimAssist === aaLvl);
    });
  }

  _initRangeFallback() {
    if (typeof CSS !== 'undefined' && CSS.supports && CSS.supports('accent-color', 'auto')) return;
    document.querySelectorAll('input[type="range"]').forEach((slider) => {
      const update = () => {
        const min = Number(slider.min) || 0;
        const max = Number(slider.max) || 100;
        const pct = ((Number(slider.value) - min) / Math.max(0.001, max - min)) * 100;
        slider.style.setProperty('--progress', pct.toFixed(1) + '%');
      };
      update();
      slider.addEventListener('input', update);
    });
  }

  hideAllScreens() {
    const ids = [
      'loading-screen', 'menu-screen', 'skins-screen', 'loadout-screen',
      'match-config-screen', 'settings-screen', 'pause-screen', 'gameover-screen'
    ];
    for (const id of ids) {
      const el = vfEl(id);
      if (el) el.hidden = true;
    }
    if (this.game && this.game.closeArmoryPreview) {
      this.game.closeArmoryPreview();
    }
  }

  showScreen(id) {
    this.hideAllScreens();
    const target = vfEl(id);
    if (target) target.hidden = false;
    if (id !== 'skins-screen' && this.game.closeArmoryPreview) {
      this.game.closeArmoryPreview();
    }
    if (id === 'menu-screen') {
      if (this.game.match && this.game.match.state !== 'playing') this.game.match.state = 'menu';
      if (this.game.hud) this.game.hud.setVisible(false);
      this.setTouchGameplayVisible(false);
      if (this.game.armory) this.game.armory.syncUI();
      const mapRef = this.game.map || this.game.arena;
      if (mapRef && mapRef.setSafeZonesActive) mapRef.setSafeZonesActive(false);
    }
  }

  /* ----- Cinematic Loading Sequence ----- */
  runLoadingSequence(onComplete) {
    const screen = vfEl('loading-screen');
    const bar = vfEl('loading-bar');
    const pb = vfEl('loading-progressbar');
    const pctEl = vfEl('loading-pct');
    const phaseEl = vfEl('loading-phase');
    const canvas = vfEl('loading-bg-canvas');
    if (screen) screen.hidden = false;

    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const durationMs = reduceMotion ? 750 : 3000;
    const phases = [
      [0.00, 'INICIALIZANDO MOTOR 3D...'],
      [0.24, 'GENERANDO TEXTURAS PBR Y ARENA...'],
      [0.50, 'CALIBRANDO ARMAS Y BALÍSTICA...'],
      [0.72, 'INICIANDO BOTS TÁCTICOS IA...'],
      [0.88, 'CARGANDO ARMERÍA Y SKINS...'],
      [0.98, 'LISTO PARA DESPLIEGUE']
    ];

    const ctx = canvas ? canvas.getContext('2d') : null;
    const particles = [];
    for (let i = 0; i < 42; i++) {
      particles.push({
        x: Math.random(),
        y: Math.random(),
        r: 1 + Math.random() * 2.2,
        vx: (Math.random() - 0.5) * 0.015,
        vy: -0.01 - Math.random() * 0.02,
        a: 0.25 + Math.random() * 0.5
      });
    }

    const startTime = performance.now();
    const renderFrame = (now) => {
      const elapsed = now - startTime;
      const p = vfClamp(elapsed / durationMs, 0, 1);
      const eased = 1 - Math.pow(1 - p, 2.2);

      if (bar) bar.style.transform = `scaleX(${Math.max(0.02, eased)})`;
      const pct = Math.round(eased * 100);
      if (pctEl) pctEl.textContent = pct + '%';
      if (pb) pb.setAttribute('aria-valuenow', String(pct));

      if (phaseEl) {
        let label = phases[0][1];
        for (const [threshold, txt] of phases) {
          if (eased >= threshold) label = txt;
        }
        phaseEl.textContent = label;
      }

      if (ctx && canvas) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = Math.floor(window.innerWidth * dpr);
        const h = Math.floor(window.innerHeight * dpr);
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        ctx.clearRect(0, 0, w, h);
        const cx = w * 0.5;
        const cy = h * 0.48;
        const maxR = Math.min(w, h) * 0.48;

        // Tactical grid
        ctx.strokeStyle = 'rgba(229, 216, 184, 0.045)';
        ctx.lineWidth = Math.max(1, dpr);
        const step = Math.round(48 * dpr);
        ctx.beginPath();
        for (let x = 0; x < w; x += step) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
        for (let y = 0; y < h; y += step) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
        ctx.stroke();

        // Concentric radar rings
        ctx.strokeStyle = 'rgba(242, 188, 79, 0.14)';
        for (let i = 1; i <= 4; i++) {
          ctx.beginPath();
          ctx.arc(cx, cy, (maxR * i) / 4, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Radar sweep wedge
        if (!reduceMotion) {
          const ang = (elapsed * 0.0014) % (Math.PI * 2);
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(ang);
          const grad = ctx.createLinearGradient(0, 0, maxR, 0);
          grad.addColorStop(0, 'rgba(242, 188, 79, 0.22)');
          grad.addColorStop(1, 'rgba(242, 188, 79, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.arc(0, 0, maxR, -0.45, 0.08);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        // Drifting particles
        for (const pt of particles) {
          if (!reduceMotion) {
            pt.x = (pt.x + pt.vx * 0.016 + 1) % 1;
            pt.y = (pt.y + pt.vy * 0.016 + 1) % 1;
          }
          ctx.fillStyle = `rgba(242, 188, 79, ${pt.a})`;
          ctx.beginPath();
          ctx.arc(pt.x * w, pt.y * h, pt.r * dpr, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (p < 1) {
        this._loadingRaf = requestAnimationFrame(renderFrame);
      } else {
        if (screen) screen.classList.add('is-leaving');
        setTimeout(() => {
          if (screen) {
            screen.hidden = true;
            screen.classList.remove('is-leaving');
          }
          this.showScreen('menu-screen');
          if (typeof onComplete === 'function') onComplete();
        }, reduceMotion ? 60 : 420);
      }
    };

    this._loadingRaf = requestAnimationFrame(renderFrame);
  }

  /* ----- Event Bindings ----- */
  _bindMenu() {
    const on = (id, fn) => { const el = vfEl(id); if (el) el.addEventListener('click', fn); };
    on('btn-play-solo', () => this.showScreen('match-config-screen'));
    on('btn-open-skins', () => this.openArmory());
    on('btn-open-settings', () => {
      this._returnScreen = 'menu-screen';
      this.showScreen('settings-screen');
    });
    on('btn-pause-hud', () => this.game.match && this.game.match.pause());
    on('btn-resume', () => this.game.match && this.game.match.resume());
    on('btn-pause-settings', () => {
      this._returnScreen = 'pause-screen';
      this.showScreen('settings-screen');
    });
    on('btn-pause-menu', () => this.showScreen('menu-screen'));
    on('btn-go-rematch', () => {
      this.hideAllScreens();
      if (this.game.match) {
        this.game.match.startMatch({
          mode: this.game.match.mode,
          difficulty: this.game.match.difficulty,
          botCount: this.game.match.botCount
        });
      }
    });
    on('btn-go-menu', () => this.showScreen('menu-screen'));
  }

  openArmory() {
    this.showScreen('skins-screen');
    this._renderArmoryWeaponTabs();
    this._renderArmorySkins();
    this._renderArmoryOptics();
    this._renderArmoryGrenades();
    this._setArmoryTab(this._armoryTab || 'skins');
    if (this._armoryTab !== 'grenades') {
      this._selectArmoryWeapon(this._armoryWeaponIdx);
    }
    if (this.game.armory) this.game.armory.syncUI();
  }

  _setArmoryTab(tab) {
    this._armoryTab = (tab === 'optics' || tab === 'grenades') ? tab : 'skins';
    const bS = vfEl('btn-armory-tab-skins');
    const bO = vfEl('btn-armory-tab-optics');
    const bG = vfEl('btn-armory-tab-grenades');
    const gS = vfEl('armory-skins-grid');
    const gO = vfEl('armory-optics-grid');
    const gG = vfEl('armory-grenades-grid');
    const wTabs = vfEl('armory-weapon-tabs');
    if (bS) { bS.classList.toggle('is-active', this._armoryTab === 'skins'); bS.setAttribute('aria-selected', String(this._armoryTab === 'skins')); }
    if (bO) { bO.classList.toggle('is-active', this._armoryTab === 'optics'); bO.setAttribute('aria-selected', String(this._armoryTab === 'optics')); }
    if (bG) { bG.classList.toggle('is-active', this._armoryTab === 'grenades'); bG.setAttribute('aria-selected', String(this._armoryTab === 'grenades')); }
    if (gS) gS.hidden = this._armoryTab !== 'skins';
    if (gO) gO.hidden = this._armoryTab !== 'optics';
    if (gG) gG.hidden = this._armoryTab !== 'grenades';
    if (wTabs) wTabs.hidden = this._armoryTab === 'grenades';

    if (this._armoryTab === 'grenades') {
      this._renderArmoryGrenades();
      const armory = this.game.armory;
      const gt = (armory && armory.equippedGrenade) || 'frag';
      const gs = (armory && armory.grenadeSkin) || 'default';
      this._previewArmoryGrenade(gt, gt === 'frag' ? gs : 'default');
    } else if (this.game.openArmoryPreview) {
      this._selectArmoryWeapon(this._armoryWeaponIdx);
    }
  }

  _previewArmoryGrenade(type, skinId) {
    const safeType = (type === 'smoke' || type === 'molotov') ? type : 'frag';
    const safeSkin = (safeType === 'frag' && skinId === 'navidad') ? 'navidad' : 'default';
    const nm = vfEl('armory-weapon-name');
    const rl = vfEl('armory-weapon-role');
    const op = vfEl('armory-weapon-optic');
    if (safeType === 'smoke') {
      if (nm) nm.textContent = 'HUMO M18';
      if (rl) rl.textContent = 'ARROJADIZO · CORTINA';
      if (op) op.textContent = 'BLOQUEA VISIÓN 11s';
    } else if (safeType === 'molotov') {
      if (nm) nm.textContent = 'MOLOTOV';
      if (rl) rl.textContent = 'ARROJADIZO · INCENDIARIO';
      if (op) op.textContent = 'FUEGO EN ÁREA 7.5s';
    } else if (safeSkin === 'navidad') {
      if (nm) nm.textContent = 'HIELO NAVIDAD';
      if (rl) rl.textContent = 'SKIN ESPECIAL · FRAG';
      if (op) op.textContent = 'ESTELA Y EXPLOSIÓN GÉLIDA';
    } else {
      if (nm) nm.textContent = 'FRAG M67';
      if (rl) rl.textContent = 'ARROJADIZO · EXPLOSIVO';
      if (op) op.textContent = 'FRAGMENTACIÓN ESTÁNDAR';
    }
    if (this.game.openArmoryGrenadePreview) {
      this.game.openArmoryGrenadePreview(safeType, safeSkin);
    }
  }

  _renderArmoryGrenades() {
    const grid = vfEl('armory-grenades-grid');
    if (!grid || !this.game.armory) return;
    vfClearChildren(grid);
    const armory = this.game.armory;
    const eqType = armory.equippedGrenade || 'frag';
    const eqSkin = armory.grenadeSkin || 'default';
    const cards = [
      { id: 'frag_std', type: 'frag', skin: 'default', name: 'Frag M67', sub: 'EXPLOSIVA', tag: 'ESTÁNDAR', thumbCls: 'gren-thumb-frag', cardCls: '' },
      { id: 'frag_xmas', type: 'frag', skin: 'navidad', name: 'Hielo Navidad', sub: 'SKIN FRAG', tag: 'PRUEBA', thumbCls: 'gren-thumb-xmas', cardCls: ' gren-card-xmas' },
      { id: 'smoke', type: 'smoke', skin: 'default', name: 'Humo M18', sub: 'TÁCTICA', tag: 'CORTINA', thumbCls: 'gren-thumb-smoke', cardCls: '' },
      { id: 'molotov', type: 'molotov', skin: 'default', name: 'Molotov', sub: 'INCENDIARIA', tag: 'FUEGO', thumbCls: 'gren-thumb-molotov', cardCls: '' }
    ];
    for (const c of cards) {
      const isActive = (c.type === 'frag')
        ? (eqType === 'frag' && eqSkin === c.skin)
        : (eqType === c.type);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'optic-card' + c.cardCls + (isActive ? ' is-equipped' : '');
      card.dataset.grenCard = c.id;

      const thumb = document.createElement('div');
      thumb.className = 'gren-thumb-badge ' + c.thumbCls;
      thumb.appendChild(vfCreateGrenadeSvg(c.id, 34));

      const nameEl = document.createElement('div');
      nameEl.className = 'optic-card-name';
      nameEl.textContent = c.name;

      const meta = document.createElement('div');
      meta.className = 'optic-card-meta';
      const subEl = document.createElement('span');
      subEl.textContent = c.sub;
      const stEl = document.createElement('span');
      stEl.textContent = isActive ? 'ACTIVA' : c.tag;
      meta.append(subEl, stEl);

      card.append(thumb, nameEl, meta);
      card.addEventListener('click', () => {
        if (c.type === 'frag') {
          armory.equipGrenadeSkin(c.skin);
        }
        armory.equipGrenade(c.type);
        this._previewArmoryGrenade(c.type, c.skin);
        this._renderArmoryGrenades();
        if (this.game.hud && this.game.hud.showToast) {
          this.game.hud.showToast(`Granada equipada: ${c.name}`, false, 1.8);
        }
      });
      grid.appendChild(card);
    }
  }

  _syncGrenadeSelectors() {
    const armory = this.game && this.game.armory;
    if (!armory) return;
    const gt = armory.equippedGrenade || 'frag';
    const gs = armory.grenadeSkin || 'default';
    document.querySelectorAll('#loadout-grenade-row .loadout-gren-btn[data-gren]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.gren === gt);
    });
    document.querySelectorAll('#admin-gren-grid [data-agren]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.agren === gt);
    });
    const xBtn = vfEl('btn-admin-gren-skin');
    const xLbl = vfEl('admin-gren-skin-lbl');
    if (xBtn) {
      const on = gs === 'navidad';
      xBtn.classList.toggle('is-active', on);
      if (xLbl) {
        xLbl.textContent = on ? 'Granada Navidad: ON' : 'Granada Navidad: OFF';
      }
    }
    const gG = vfEl('armory-grenades-grid');
    if (gG && !gG.hidden) {
      this._renderArmoryGrenades();
    }
  }

  _bindArmory() {
    const closeBtn = vfEl('btn-close-skins');
    if (closeBtn) closeBtn.addEventListener('click', () => this.showScreen('menu-screen'));
    const tabS = vfEl('btn-armory-tab-skins');
    if (tabS) tabS.addEventListener('click', () => this._setArmoryTab('skins'));
    const tabO = vfEl('btn-armory-tab-optics');
    if (tabO) tabO.addEventListener('click', () => { this._setArmoryTab('optics'); this._renderArmoryOptics(); });
    const tabG = vfEl('btn-armory-tab-grenades');
    if (tabG) tabG.addEventListener('click', () => this._setArmoryTab('grenades'));

    const stage = vfEl('armory-stage-touch');
    if (stage) {
      let dragging = false;
      let lastX = 0;
      let lastY = 0;
      stage.addEventListener('pointerdown', (e) => {
        dragging = true;
        lastX = e.clientX;
        lastY = e.clientY;
        stage.setPointerCapture(e.pointerId);
      });
      stage.addEventListener('pointermove', (e) => {
        if (!dragging || !this.game.armoryPreview) return;
        this.game.armoryPreview.yaw += (e.clientX - lastX) * 0.012;
        this.game.armoryPreview.pitch = vfClamp(this.game.armoryPreview.pitch + (e.clientY - lastY) * 0.007, -0.55, 0.55);
        lastX = e.clientX;
        lastY = e.clientY;
      });
      const stop = () => { dragging = false; };
      stage.addEventListener('pointerup', stop);
      stage.addEventListener('pointercancel', stop);
    }
  }

  _selectArmoryWeapon(idx) {
    const specs = (typeof WEAPON_SPECS !== 'undefined') ? WEAPON_SPECS : [];
    const safe = Math.max(0, Math.min(specs.length - 1, Number(idx) || 0));
    this._armoryWeaponIdx = safe;
    document.querySelectorAll('#armory-weapon-tabs .armory-wtab').forEach((b) => {
      b.classList.toggle('is-active', Number(b.dataset.widx) === safe);
    });
    const sp = specs[safe];
    const nm = vfEl('armory-weapon-name');
    const rl = vfEl('armory-weapon-role');
    if (nm && sp) nm.textContent = sp.id;
    if (rl && sp) rl.textContent = sp.label;
    this._updateArmoryOpticLabel();
    this._renderArmoryOptics();
    if (this.game.openArmoryPreview) {
      this.game.openArmoryPreview(safe);
    }
  }

  _updateArmoryOpticLabel() {
    const el = vfEl('armory-weapon-optic');
    if (!el || !this.game.armory || typeof getOpticMeta !== 'function') return;
    const oMeta = getOpticMeta(this.game.armory.getOpticId(this._armoryWeaponIdx));
    el.textContent = `MIRA: ${oMeta.name} (${oMeta.mag})`;
  }

  _renderArmoryOptics() {
    const grid = vfEl('armory-optics-grid');
    if (!grid || typeof OPTIC_CATALOG === 'undefined' || !this.game.armory) return;
    vfClearChildren(grid);
    const curOpticId = this.game.armory.getOpticId(this._armoryWeaponIdx);
    for (const o of OPTIC_CATALOG) {
      const isEq = o.id === curOpticId;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'optic-card' + (isEq ? ' is-equipped' : '');
      card.dataset.opticId = o.id;

      const thumb = document.createElement('canvas');
      thumb.className = 'optic-thumb';
      thumb.width = 104; thumb.height = 56;
      if (typeof drawOpticReticle === 'function') {
        drawOpticReticle(o.id, thumb.getContext('2d'), 104, 56, { brightness: 1.05 });
      }

      const nameEl = document.createElement('div');
      nameEl.className = 'optic-card-name';
      nameEl.textContent = o.name;

      const meta = document.createElement('div');
      meta.className = 'optic-card-meta';
      const magEl = document.createElement('span');
      magEl.textContent = o.mag;
      const stEl = document.createElement('span');
      stEl.textContent = isEq ? 'ACTIVA' : 'EQUIPAR';
      meta.append(magEl, stEl);

      card.append(thumb, nameEl, meta);
      card.addEventListener('click', () => {
        this.game.armory.equipOptic(this._armoryWeaponIdx, o.id);
        this._updateArmoryOpticLabel();
        this._renderArmoryOptics();
        if (this.game.reframeArmoryPreview) this.game.reframeArmoryPreview();
        if (this.game.hud && this.game.hud.showToast) {
          this.game.hud.showToast(`Mira equipada: ${o.name}`, false, 1.8);
        }
      });
      grid.appendChild(card);
    }
  }

  _renderArmoryWeaponTabs() {
    const wrap = vfEl('armory-weapon-tabs');
    if (!wrap) return;
    vfClearChildren(wrap);
    const specs = (typeof WEAPON_SPECS !== 'undefined') ? WEAPON_SPECS : [];
    specs.forEach((sp, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'armory-wtab' + (i === this._armoryWeaponIdx ? ' is-active' : '');
      btn.dataset.widx = String(i);
      btn.textContent = sp.shortLabel || sp.id;
      btn.addEventListener('click', () => this._selectArmoryWeapon(i));
      wrap.appendChild(btn);
    });
  }

  _renderArmorySkins() {
    const grid = vfEl('armory-skins-grid');
    if (!grid || !this.game.armory) return;
    vfClearChildren(grid);
    const cat = this.game.armory.getCatalog();
    const equipped = this.game.armory.equippedSkin;
    const texSrc = (typeof NANO_BANANA_TEXTURES !== 'undefined') ? NANO_BANANA_TEXTURES : {};
    const testUnlocked = (typeof VF_TEST_UNLOCK_ALL_SKINS !== 'undefined') && VF_TEST_UNLOCK_ALL_SKINS;

    for (const sk of cat) {
      const isEq = sk.id === equipped;
      const unlocked = this.game.armory.isUnlocked(sk.id);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'skin-card' + (isEq ? ' is-equipped' : '');
      card.dataset.skinId = sk.id;

      const thumb = document.createElement('div');
      thumb.className = 'skin-thumb';
      if (sk.texKey && texSrc[sk.texKey]) {
        thumb.style.backgroundImage = `url(${texSrc[sk.texKey]})`;
      } else {
        thumb.style.background = 'linear-gradient(135deg, #32393e 0%, #525d44 52%, #b9a47c 100%)';
      }

      const nameEl = document.createElement('div');
      nameEl.className = 'skin-card-name';
      nameEl.textContent = sk.name;

      const meta = document.createElement('div');
      meta.className = 'skin-card-meta';
      const priceEl = document.createElement('span');
      priceEl.textContent = sk.price > 0 ? `${sk.price} MC` : 'GRATIS';
      const tagEl = document.createElement('span');
      tagEl.textContent = sk.price > 0 && testUnlocked ? 'PRUEBA' : (unlocked ? 'OK' : 'BLOQ.');
      meta.append(priceEl, tagEl);

      const st = document.createElement('div');
      st.className = 'skin-card-state';
      st.textContent = isEq ? 'EQUIPADA' : (unlocked ? 'EQUIPAR' : `COMPRAR ${sk.price}`);

      card.append(thumb, nameEl, meta, st);
      card.addEventListener('click', () => {
        if (this.game.armory.equipSkin(sk.id)) {
          this._renderArmorySkins();
          if (this.game.hud && this.game.hud.showToast) {
            this.game.hud.showToast(`Skin equipada: ${sk.name}`, false, 1.8);
          }
        } else if (this.game.hud && this.game.hud.showToast) {
          this.game.hud.showToast('Monedas insuficientes', true, 2.0);
        }
      });
      grid.appendChild(card);
    }
  }

  _bindLoadoutPicker() {
    const confirmBtn = vfEl('btn-loadout-confirm');
    if (confirmBtn) {
      confirmBtn.addEventListener('click', () => {
        if (this.game.match && this.game.match.state === 'loadout') {
          this.game.match.confirmLoadout(this._loadoutDraft);
        }
      });
    }
    document.querySelectorAll('#loadout-grenade-row .loadout-gren-btn[data-gren]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.game.armory && this.game.armory.equipGrenade) {
          this.game.armory.equipGrenade(btn.dataset.gren);
        }
        this._syncGrenadeSelectors();
      });
    });
  }

  openLoadoutPicker(initialSlots = [0, 1], seconds = 15) {
    this._loadoutDraft = Array.isArray(initialSlots) ? initialSlots.slice(0, 2) : [0, 1];
    this.showScreen('loadout-screen');
    this._renderLoadoutGrid();
    this._syncGrenadeSelectors();
    this.updateLoadoutTimer(seconds, seconds);
  }

  updateLoadoutTimer(left, total = 15) {
    const tEl = vfEl('loadout-timer-val');
    if (tEl) tEl.textContent = `${Math.ceil(Math.max(0, left))}s`;
    const bar = vfEl('loadout-timer-bar');
    if (bar) bar.style.transform = `scaleX(${vfClamp(left / Math.max(1, total), 0, 1)})`;
  }

  _renderLoadoutGrid() {
    const grid = vfEl('loadout-weapons-grid');
    const specs = (typeof WEAPON_SPECS !== 'undefined') ? WEAPON_SPECS : [];
    const s0 = vfEl('loadout-slot-0');
    const s1 = vfEl('loadout-slot-1');
    const cBtn = vfEl('btn-loadout-confirm');
    const idx0 = this._loadoutDraft[0];
    const idx1 = this._loadoutDraft[1];
    if (s0) {
      s0.textContent = idx0 !== undefined && specs[idx0] ? `1 · ${specs[idx0].shortLabel}` : '1 · Vacía';
      s0.classList.toggle('is-filled', idx0 !== undefined);
    }
    if (s1) {
      s1.textContent = idx1 !== undefined && specs[idx1] ? `2 · ${specs[idx1].shortLabel}` : '2 · Vacía';
      s1.classList.toggle('is-filled', idx1 !== undefined);
    }
    if (cBtn) {
      cBtn.textContent = `DESPLEGAR (${this._loadoutDraft.length}/2)`;
    }
    if (!grid) return;
    vfClearChildren(grid);

    specs.forEach((sp, i) => {
      const slotPos = this._loadoutDraft.indexOf(i);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'loadout-wcard' + (slotPos >= 0 ? ' is-selected' : '');
      card.dataset.widx = String(i);

      if (slotPos >= 0) {
        const badge = document.createElement('span');
        badge.className = 'loadout-slot-badge';
        badge.textContent = String(slotPos + 1);
        card.appendChild(badge);
      }

      const top = document.createElement('div');
      top.className = 'loadout-wcard-top';
      const nm = document.createElement('span');
      nm.className = 'loadout-wname';
      nm.textContent = sp.id;
      const rl = document.createElement('span');
      rl.className = 'loadout-wrole';
      rl.textContent = sp.label;
      top.append(nm, rl);
      card.appendChild(top);

      const st = sp.stats || { dmg: 50, rof: 50, mob: 50 };
      for (const [lbl, val] of [['DAÑO', st.dmg], ['CAD.', st.rof], ['MOV.', st.mob]]) {
        const row = document.createElement('div');
        row.className = 'loadout-stat-row';
        const lSpan = document.createElement('span');
        lSpan.textContent = lbl;
        const track = document.createElement('div');
        track.className = 'loadout-stat-track';
        const fill = document.createElement('div');
        fill.className = 'loadout-stat-fill';
        fill.style.width = `${vfClamp(val, 10, 100)}%`;
        track.appendChild(fill);
        row.append(lSpan, track);
        card.appendChild(row);
      }

      card.addEventListener('click', () => {
        const pos = this._loadoutDraft.indexOf(i);
        if (pos >= 0) {
          this._loadoutDraft.splice(pos, 1);
        } else if (this._loadoutDraft.length < 2) {
          this._loadoutDraft.push(i);
        } else {
          this._loadoutDraft.shift();
          this._loadoutDraft.push(i);
        }
        if (this.game.match) this.game.match.selectedLoadout = this._loadoutDraft.slice(0, 2);
        this._renderLoadoutGrid();
      });

      grid.appendChild(card);
    });
  }

  _syncMatchConfigUI() {
    const isAdmin = this.matchConfig.mode === 'admin';
    const hint = vfEl('cfg-admin-hint');
    const diff = vfEl('cfg-diff-field');
    const bots = vfEl('cfg-bots-field');
    const start = vfEl('btn-start-match');
    if (hint) hint.hidden = !isAdmin;
    if (diff) diff.hidden = isAdmin;
    if (bots) bots.hidden = isAdmin;
    if (start) start.textContent = isAdmin ? 'ENTRAR AL MODO ADMIN' : 'ELEGIR 2 ARMAS Y DESPLEGAR';
  }

  _bindMatchConfig() {
    const back = vfEl('btn-back-match-config');
    if (back) back.addEventListener('click', () => this.showScreen('menu-screen'));
    document.querySelectorAll('#match-config-screen [data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.matchConfig.mode = btn.dataset.mode;
        document.querySelectorAll('#match-config-screen [data-mode]').forEach((b) => b.classList.toggle('is-active', b === btn));
        this._syncMatchConfigUI();
      });
    });
    this._syncMatchConfigUI();
    document.querySelectorAll('#match-config-screen [data-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.matchConfig.difficulty = btn.dataset.diff;
        document.querySelectorAll('#match-config-screen [data-diff]').forEach((b) => b.classList.toggle('is-active', b === btn));
      });
    });
    const slider = vfEl('cfg-bots-slider');
    const val = vfEl('cfg-bots-val');
    if (slider) {
      slider.addEventListener('input', () => {
        this.matchConfig.botCount = Number(slider.value) || 6;
        if (val) val.textContent = String(this.matchConfig.botCount);
      });
    }
    const start = vfEl('btn-start-match');
    if (start) {
      start.addEventListener('click', () => {
        this.enterFullscreen();
        this.hideAllScreens();
        if (this.game.match) {
          this.game.match.startMatch({
            mode: this.matchConfig.mode,
            difficulty: this.matchConfig.difficulty,
            botCount: this.matchConfig.botCount,
            // offline solo/TDM/waves
          });
        }
      });
    }
  }

  _bindSettings() {
    const close = vfEl('btn-close-settings');
    if (close) close.addEventListener('click', () => this.showScreen(this._returnScreen || 'menu-screen'));

    document.querySelectorAll('#settings-screen [data-gfx]').forEach((b) => {
      b.addEventListener('click', () => {
        this.settings.graphics = b.dataset.gfx;
        this._saveSettings();
        this._applySettings();
      });
    });
    document.querySelectorAll('#settings-screen [data-crosshair]').forEach((b) => {
      b.addEventListener('click', () => {
        this.settings.crosshair = b.dataset.crosshair;
        this._saveSettings();
        this._applySettings();
      });
    });
    document.querySelectorAll('#settings-screen [data-aim-assist]').forEach((b) => {
      b.addEventListener('click', () => {
        this.settings.aimAssist = b.dataset.aimAssist;
        this._saveSettings();
        this._applySettings();
      });
    });
    const bindRange = (id, key) => {
      const el = vfEl(id);
      if (!el) return;
      el.addEventListener('input', () => {
        this.settings[key] = Number(el.value);
        this._saveSettings();
        this._applySettings();
      });
    };
    bindRange('set-fov', 'fov');
    bindRange('set-sens', 'sensitivity');
    bindRange('set-volume', 'volume');

    const bindChk = (id, key) => {
      const el = vfEl(id);
      if (!el) return;
      el.addEventListener('change', () => {
        this.settings[key] = Boolean(el.checked);
        this._saveSettings();
        this._applySettings();
      });
    };
    bindChk('set-sound', 'sound');
    bindChk('set-fps', 'showFps');
    bindChk('set-invert-y', 'invertY');
    bindChk('set-auto-fps', 'autoFps');

    const editTouch = vfEl('btn-edit-touch');
    if (editTouch) editTouch.addEventListener('click', () => this.startTouchEditor());
  }

  _bindFullscreen() {
    const bind = (id) => {
      const el = vfEl(id);
      if (el) el.addEventListener('click', () => this.toggleFullscreen());
    };
    bind('btn-fullscreen-menu');
    bind('btn-fullscreen-hud');
    bind('btn-fullscreen-settings');

    const onChange = () => {
      this._syncFullscreenButtons();
      if (this.game.gfx && this.game.gfx.onResize) {
        this.game.gfx.onResize();
        setTimeout(() => { if (this.game.gfx && this.game.gfx.onResize) this.game.gfx.onResize(); }, 140);
      }
    };
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    this._syncFullscreenButtons();
  }

  _isFullscreenActive() {
    return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  }

  _syncFullscreenButtons() {
    const active = this._isFullscreenActive();
    const label = active ? 'SALIR PANTALLA COMPLETA' : 'PANTALLA COMPLETA';
    const menuBtn = vfEl('btn-fullscreen-menu');
    if (menuBtn) menuBtn.textContent = label;
    const setBtn = vfEl('btn-fullscreen-settings');
    if (setBtn) setBtn.textContent = label;
    const hudBtn = vfEl('btn-fullscreen-hud');
    if (hudBtn) {
      hudBtn.setAttribute('aria-label', label);
      hudBtn.title = label;
      hudBtn.classList.toggle('is-fs', active);
    }
  }

  async enterFullscreen() {
    const root = document.documentElement;
    try {
      if (!this._isFullscreenActive()) {
        if (root.requestFullscreen) {
          await root.requestFullscreen({ navigationUI: 'hide' });
        } else if (root.webkitRequestFullscreen) {
          root.webkitRequestFullscreen();
        } else {
          try { window.scrollTo(0, 1); } catch { /* ignore */ }
          if (this.game.hud) {
            this.game.hud.showToast('En iOS: Compartir → Añadir a pantalla de inicio para pantalla completa', false, 4.0);
          }
          return false;
        }
      }
      if (screen.orientation && screen.orientation.lock) {
        screen.orientation.lock('landscape').catch(() => {});
      }
      return true;
    } catch {
      try { window.scrollTo(0, 1); } catch { /* ignore */ }
      if (/iPad|iPhone|iPod/i.test(navigator.userAgent || '') && this.game.hud) {
        this.game.hud.showToast('En iOS: Compartir → Añadir a pantalla de inicio para pantalla completa', false, 4.0);
      }
      return false;
    }
  }

  async toggleFullscreen() {
    if (this._isFullscreenActive()) {
      try {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      } catch { /* ignore */ }
    } else {
      await this.enterFullscreen();
    }
    this._syncFullscreenButtons();
  }

  setTouchGameplayVisible(show) {
    const tc = vfEl('touch-controls');
    if (!tc || this.hudEditing) return;
    tc.hidden = !show;
  }

  _bindGlobalKeys() {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') {
        if (this.hudEditing) {
          this.cancelTouchEditor();
          return;
        }
        const sk = vfEl('skins-screen');
        if (sk && !sk.hidden) {
          this.showScreen('menu-screen');
          return;
        }
        const ap = vfEl('admin-panel');
        if (ap && !ap.hidden) {
          ap.hidden = true;
          return;
        }
        if (this.game.match) {
          if (this.game.match.state === 'playing') this.game.match.pause();
          else if (this.game.match.state === 'paused') this.game.match.resume();
        }
      }
    });
  }

  /* ----- Touch Controls v2 + Drag-and-Drop Editor (8 controls) ----- */
  _loadTouchLayout() {
    try {
      const raw = localStorage.getItem(VF_TOUCH_LAYOUT_KEY);
      this._savedTouchLayout = raw ? JSON.parse(raw) : {};
    } catch {
      this._savedTouchLayout = {};
    }
    this._applyTouchLayout(this._savedTouchLayout);
  }

  _applyTouchLayout(layout) {
    if (!layout || typeof layout !== 'object') return;
    document.querySelectorAll('#touch-controls .touch-editable').forEach((el) => {
      const key = el.dataset.ctrl;
      const pos = layout[key];
      if (pos && Number.isFinite(pos.left) && Number.isFinite(pos.top)) {
        el.style.left = pos.left + 'px';
        el.style.top = pos.top + 'px';
        el.style.right = 'auto';
        el.style.bottom = 'auto';
      } else {
        el.style.left = '';
        el.style.top = '';
        el.style.right = '';
        el.style.bottom = '';
      }
    });
  }

  startTouchEditor() {
    this.hudEditing = true;
    this._tempTouchLayout = Object.assign({}, this._savedTouchLayout);
    this.hideAllScreens();
    const tc = vfEl('touch-controls'); if (tc) { tc.hidden = false; tc.classList.add('is-hud-editing'); }
    const bar = vfEl('hud-editor-bar'); if (bar) bar.hidden = false;
  }

  saveTouchEditor() {
    this.hudEditing = false;
    this._savedTouchLayout = Object.assign({}, this._tempTouchLayout);
    try { localStorage.setItem(VF_TOUCH_LAYOUT_KEY, JSON.stringify(this._savedTouchLayout)); } catch { /* ignore */ }
    const tc = vfEl('touch-controls'); if (tc) tc.classList.remove('is-hud-editing');
    const bar = vfEl('hud-editor-bar'); if (bar) bar.hidden = true;
    this.showScreen('settings-screen');
  }

  cancelTouchEditor() {
    this.hudEditing = false;
    this._applyTouchLayout(this._savedTouchLayout);
    const tc = vfEl('touch-controls'); if (tc) tc.classList.remove('is-hud-editing');
    const bar = vfEl('hud-editor-bar'); if (bar) bar.hidden = true;
    this.showScreen('settings-screen');
  }

  _bindTouchControls() {
    const tc = vfEl('touch-controls');
    if (tc) tc.hidden = true;

    document.querySelectorAll('#hud-weapon-slots .weapon-slot').forEach((slotEl) => {
      slotEl.addEventListener('click', () => {
        if (!this.game.player || !this.game.player.alive) return;
        if (this.game.weapons && this.game.weapons.switchSlot) {
          this.game.weapons.switchSlot(Number(slotEl.dataset.slot) || 0);
        }
      });
    });

    const specNext = vfEl('btn-spec-next');
    if (specNext) {
      specNext.addEventListener('click', () => {
        if (this.game.player && this.game.player.cycleSpectateTarget) this.game.player.cycleSpectateTarget();
      });
    }

    const grenRow = vfEl('hud-grenade-row');
    if (grenRow) {
      grenRow.addEventListener('click', () => {
        if (this.game.player && this.game.player.alive && this.game.player.cycleGrenade) {
          this.game.player.cycleGrenade();
        }
      });
    }

    const saveBtn = vfEl('btn-hud-save'); if (saveBtn) saveBtn.addEventListener('click', () => this.saveTouchEditor());
    const cancelBtn = vfEl('btn-hud-cancel'); if (cancelBtn) cancelBtn.addEventListener('click', () => this.cancelTouchEditor());
    const resetBtn = vfEl('btn-hud-reset');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        this._tempTouchLayout = {};
        this._applyTouchLayout({});
      });
    }

    // Drag editor for all 8 editable controls
    document.querySelectorAll('#touch-controls .touch-editable').forEach((el) => {
      let dragging = false;
      let startX = 0, startY = 0, origL = 0, origT = 0;
      el.addEventListener('pointerdown', (e) => {
        if (!this.hudEditing) return;
        dragging = true;
        const rect = el.getBoundingClientRect();
        startX = e.clientX; startY = e.clientY;
        origL = rect.left; origT = rect.top;
        el.setPointerCapture(e.pointerId);
        e.stopPropagation();
      });
      el.addEventListener('pointermove', (e) => {
        if (!dragging || !this.hudEditing) return;
        const left = vfClamp(origL + (e.clientX - startX), 4, window.innerWidth - el.offsetWidth - 4);
        const top = vfClamp(origT + (e.clientY - startY), 4, window.innerHeight - el.offsetHeight - 4);
        el.style.left = left + 'px';
        el.style.top = top + 'px';
        el.style.right = 'auto';
        el.style.bottom = 'auto';
        this._tempTouchLayout[el.dataset.ctrl] = { left, top };
      });
      el.addEventListener('pointerup', () => { dragging = false; });
    });

    // Joystick movement
    const joy = vfEl('touch-joystick');
    const knob = vfEl('touch-stick-knob');
    if (joy && knob) {
      let joyId = null;
      joy.addEventListener('pointerdown', (e) => {
        if (this.hudEditing || !this.game.player || !this.game.player.alive) return;
        joyId = e.pointerId;
        joy.setPointerCapture(e.pointerId);
      });
      joy.addEventListener('pointermove', (e) => {
        if (e.pointerId !== joyId || this.hudEditing) return;
        if (!this.game.player || !this.game.player.alive) {
          joyId = null;
          knob.style.transform = 'translate(0px, 0px)';
          if (this.game.player) {
            this.game.player.touchMoveX = 0;
            this.game.player.touchMoveY = 0;
          }
          return;
        }
        const r = joy.getBoundingClientRect();
        const dx = e.clientX - (r.left + r.width * 0.5);
        const dy = e.clientY - (r.top + r.height * 0.5);
        const maxD = r.width * 0.36;
        const dist = Math.hypot(dx, dy);
        const cl = dist > maxD ? maxD / dist : 1;
        knob.style.transform = `translate(${dx * cl}px, ${dy * cl}px)`;
        this.game.player.touchMoveX = vfClamp((dx * cl) / maxD, -1, 1);
        this.game.player.touchMoveY = vfClamp((dy * cl) / maxD, -1, 1);
      });
      const endJoy = (e) => {
        if (e.pointerId !== joyId) return;
        joyId = null;
        knob.style.transform = 'translate(0px, 0px)';
        if (this.game.player) {
          this.game.player.touchMoveX = 0;
          this.game.player.touchMoveY = 0;
        }
      };
      joy.addEventListener('pointerup', endJoy);
      joy.addEventListener('pointercancel', endJoy);
    }

    // Touch look on canvas
    let lookId = null, lx = 0, ly = 0;
    window.addEventListener('touchstart', (e) => {
      if (this.hudEditing || !this.game.match || this.game.match.state !== 'playing' || !this.game.player || !this.game.player.alive) return;
      for (const t of e.changedTouches) {
        if (t.clientX > window.innerWidth * 0.38 && !t.target.closest('#touch-joystick, .touch-btn, .weapon-slot, #btn-pause-hud, #btn-fullscreen-hud, #btn-hud-admin, #admin-panel, #hud-grenade-row, #spectator-bar')) {
          lookId = t.identifier; lx = t.clientX; ly = t.clientY;
        }
      }
    }, { passive: true });
    window.addEventListener('touchmove', (e) => {
      if (lookId === null || this.hudEditing) return;
      if (!this.game.player || !this.game.player.alive) {
        lookId = null;
        return;
      }
      for (const t of e.changedTouches) {
        if (t.identifier === lookId) {
          this.game.player.applyLookDelta((t.clientX - lx) * 1.4, (t.clientY - ly) * 1.4);
          lx = t.clientX; ly = t.clientY;
        }
      }
    }, { passive: true });
    window.addEventListener('touchend', (e) => {
      for (const t of e.changedTouches) if (t.identifier === lookId) lookId = null;
    }, { passive: true });

    // Action buttons
    const holdBtn = (id, onDown, onUp) => {
      const b = vfEl(id);
      if (!b) return;
      b.addEventListener('pointerdown', () => {
        if (!this.hudEditing && this.game.player && this.game.player.alive) {
          b.classList.add('is-active');
          onDown();
        }
      });
      const end = () => { b.classList.remove('is-active'); if (onUp) onUp(); };
      b.addEventListener('pointerup', end);
      b.addEventListener('pointercancel', end);
    };
    holdBtn('btn-touch-fire', () => { if (this.game.player) this.game.player.touchFiring = true; }, () => { if (this.game.player) this.game.player.touchFiring = false; });
    holdBtn('btn-touch-aim', () => { if (this.game.player) this.game.player.touchAiming = !this.game.player.touchAiming; });
    holdBtn('btn-touch-jump', () => { if (this.game.player) this.game.player.touchJumpQueued = true; });
    holdBtn('btn-touch-reload', () => { if (this.game.weapons && this.game.weapons.reload) this.game.weapons.reload(); });
    holdBtn('btn-touch-weapon', () => { if (this.game.weapons && this.game.weapons.cycle) this.game.weapons.cycle(1); });
    holdBtn('btn-touch-crouch', () => { if (this.game.player) this.game.player.toggleCrouchTouch(); });
    holdBtn('btn-touch-grenade', () => { if (this.game.player) this.game.player.throwGrenade(); });
  }

  _syncAdminToggles() {
    const st = (this.game && this.game.adminState) || {};
    document.querySelectorAll('#admin-panel [data-atoggle]').forEach((btn) => {
      btn.classList.toggle('is-active', Boolean(st[btn.dataset.atoggle]));
    });
    this._syncGrenadeSelectors();
  }

  _bindAdminPanel() {
    const panel = vfEl('admin-panel');
    const toggleBtn = vfEl('btn-hud-admin');
    const closeBtn = vfEl('btn-close-admin');
    if (toggleBtn && panel) {
      toggleBtn.addEventListener('click', () => {
        panel.hidden = !panel.hidden;
        if (!panel.hidden) this._syncAdminToggles();
      });
    }
    if (closeBtn && panel) {
      closeBtn.addEventListener('click', () => { panel.hidden = true; });
    }

    const wGrid = vfEl('admin-weapons-grid');
    const specs = (typeof WEAPON_SPECS !== 'undefined') ? WEAPON_SPECS : [];
    if (wGrid) {
      vfClearChildren(wGrid);
      specs.forEach((sp, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'admin-chip';
        b.dataset.awidx = String(i);
        b.textContent = sp.shortLabel || sp.id;
        b.addEventListener('click', () => {
          if (this.game.weapons && this.game.weapons.switchTo) {
            this.game.weapons.switchTo(i);
            if (this.game.armory) this.game.weapons.applySkin(this.game.armory.equippedSkin);
          }
          wGrid.querySelectorAll('.admin-chip').forEach((c) => c.classList.toggle('is-active', Number(c.dataset.awidx) === i));
          if (this.game.hud && this.game.hud.showToast) {
            this.game.hud.showToast(`Arma: ${sp.id}`, false, 1.2);
          }
        });
        wGrid.appendChild(b);
      });
    }

    const oGrid = vfEl('admin-optics-grid');
    const optics = (typeof OPTIC_CATALOG !== 'undefined') ? OPTIC_CATALOG : [];
    if (oGrid) {
      vfClearChildren(oGrid);
      optics.forEach((o) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'admin-chip';
        b.dataset.aoptic = o.id;
        b.textContent = o.name.split(' ')[0];
        b.title = o.name;
        b.addEventListener('click', () => {
          const wIdx = (this.game.weapons && Number.isFinite(this.game.weapons.activeIdx)) ? this.game.weapons.activeIdx : 0;
          if (this.game.armory && this.game.armory.equipOptic) {
            this.game.armory.equipOptic(wIdx, o.id);
          }
          oGrid.querySelectorAll('.admin-chip').forEach((c) => c.classList.toggle('is-active', c === b));
          if (this.game.hud && this.game.hud.showToast) {
            this.game.hud.showToast(`Mira: ${o.name}`, false, 1.2);
          }
        });
        oGrid.appendChild(b);
      });
    }

    const sGrid = vfEl('admin-skins-grid');
    const skins = (typeof WEAPON_SKINS !== 'undefined') ? WEAPON_SKINS : [];
    if (sGrid) {
      vfClearChildren(sGrid);
      skins.forEach((s) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'admin-chip';
        b.dataset.askin = s.id;
        b.textContent = s.name.split(' ')[0];
        b.title = s.name;
        b.addEventListener('click', () => {
          if (this.game.armory && this.game.armory.equipSkin) {
            this.game.armory.equipSkin(s.id);
          }
          sGrid.querySelectorAll('.admin-chip').forEach((c) => c.classList.toggle('is-active', c === b));
          if (this.game.hud && this.game.hud.showToast) {
            this.game.hud.showToast(`Skin: ${s.name}`, false, 1.2);
          }
        });
        sGrid.appendChild(b);
      });
    }

    const grenSkinBtn = vfEl('btn-admin-gren-skin');
    if (grenSkinBtn) {
      grenSkinBtn.addEventListener('click', () => {
        if (!this.game.armory) return;
        const next = this.game.armory.grenadeSkin === 'navidad' ? 'default' : 'navidad';
        this.game.armory.equipGrenadeSkin(next);
        this.game.armory.equipGrenade('frag');
        this._syncGrenadeSelectors();
        if (this.game.hud && this.game.hud.showToast) {
          this.game.hud.showToast(next === 'navidad' ? 'Granada Navidad ACTIVADA' : 'Granada Estándar', false, 1.5);
        }
      });
    }

    document.querySelectorAll('#admin-gren-grid [data-agren]').forEach((b) => {
      b.addEventListener('click', () => {
        if (this.game.armory && this.game.armory.equipGrenade) {
          this.game.armory.equipGrenade(b.dataset.agren);
        }
        this._syncGrenadeSelectors();
      });
    });

    const addGren = vfEl('btn-admin-add-gren');
    if (addGren) {
      addGren.addEventListener('click', () => {
        if (this.game.player) {
          this.game.player.grenades = Math.min(99, (this.game.player.grenades || 0) + 5);
          if (this.game.hud && this.game.hud.showToast) this.game.hud.showToast('+5 Granadas', false, 1.1);
        }
      });
    }

    document.querySelectorAll('#admin-panel [data-atoggle]').forEach((b) => {
      b.addEventListener('click', () => {
        const key = b.dataset.atoggle;
        if (!this.game.adminState || !(key in this.game.adminState)) return;
        this.game.adminState[key] = !this.game.adminState[key];
        this._syncAdminToggles();
        if (this.game.hud && this.game.hud.showToast) {
          this.game.hud.showToast(`${b.textContent}: ${this.game.adminState[key] ? 'ON' : 'OFF'}`, false, 1.1);
        }
      });
    });

    document.querySelectorAll('#admin-panel [data-aact]').forEach((b) => {
      b.addEventListener('click', () => {
        const act = b.dataset.aact;
        if (act === 'heal' && this.game.player) {
          this.game.player.hp = this.game.player.maxHp;
          this.game.player.alive = true;
        } else if (act === 'refill') {
          if (this.game.weapons && this.game.weapons.resetAmmo) this.game.weapons.resetAmmo();
          if (this.game.player && this.game.player.refillGrenades) this.game.player.refillGrenades();
        } else if (act === 'center' && this.game.player) {
          this.game.player.spawnAt({ x: 0, y: 1.5, z: 0 }, 0);
        } else if (act === 'clearBots' && this.game.clearBots) {
          this.game.clearBots();
        } else if (act === 'clearProps' && this.game.clearDynamicProps) {
          this.game.clearDynamicProps();
        }
        if (this.game.hud && this.game.hud.showToast) {
          this.game.hud.showToast(`Acción: ${b.textContent}`, false, 1.1);
        }
      });
    });

    document.querySelectorAll('#admin-panel [data-aspawn]').forEach((b) => {
      b.addEventListener('click', () => {
        const kind = b.dataset.aspawn;
        const ok = this.game.adminSpawn ? this.game.adminSpawn(kind) : false;
        if (this.game.hud && this.game.hud.showToast) {
          this.game.hud.showToast(ok ? `Spawned: ${b.textContent.replace(/^\+\s*/, '')}` : 'No se pudo spawnear', !ok, 1.2);
        }
      });
    });

    this._syncAdminToggles();
  }

  showGameOver({ won, kills, deaths, headshots, bestStreak, grenadeKills }) {
    this.showScreen('gameover-screen');
    const title = vfEl('gameover-title');
    if (title) title.textContent = won ? 'VICTORIA TÁCTICA' : 'OPERACIÓN FALLIDA';
    const sub = vfEl('gameover-subtitle');
    if (sub) sub.textContent = won ? 'Victoria en de_polvo.' : 'El equipo enemigo ganó la serie.';
    const set = (id, v) => { const el = vfEl(id); if (el) el.textContent = String(v); };
    set('go-kills', kills);
    set('go-deaths', deaths);
    set('go-headshots', headshots);
    set('go-streak', bestStreak);
    set('go-grenades', grenadeKills);
    set('go-kd', (kills / Math.max(1, deaths)).toFixed(2));
  }
}
