import * as THREE from 'three';
import { resolveSolidCollisions, _raySolidBoxesDist } from './physics.js';
import { vfEl, vfClamp } from './utils.js';

/* =====================================================================
 * 1. PLAYER CONTROLLER (FPS Movement, Slide, Crouch, Grenade, Regen)
 * ===================================================================== */
export class PlayerController {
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

    // Downed (8s bleedout, finishable) & Player Revive state
    this.downed = false;
    this.bleedoutTimer = 0;
    this.downedHp = 55;
    this.maxDownedHp = 55;
    this.reviveProgress = 0;
    this.isReviving = false;
    this.reviveTarget = null;
    this.nearbyDownedAlly = null;
    this.touchReviving = false;
    this._lastAttackerName = 'HOSTIL';
    this._lastWeaponName = 'VX-47';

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
    this.adsFire = false;
    this.isCookingGrenade = false;
    this.cookFuseMax = 3.0;
    this.cookFuseLeft = 0;
    this.cookType = 'frag';
    this.cookIsXmas = false;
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

      if (!this.game.match || this.game.match.state !== 'playing' || !this.alive || this.downed) return;
      if (this.isReviving) return;

      if (e.code === 'Space') {
        this.jumpBuffer = 0.12;
      } else if (e.code === 'KeyR') {
        this.game.weapons && this.game.weapons.reload && this.game.weapons.reload();
      } else if (e.code === 'KeyG') {
        if (!e.repeat) this.startGrenadeCook();
      } else if (e.code === 'KeyT') {
        if (!e.repeat && this.game.ui && this.game.ui.openChat) {
          e.preventDefault();
          if (document.pointerLockElement && document.exitPointerLock) {
            try { document.exitPointerLock(); } catch { /* ignore */ }
          }
          this.game.ui.openChat(true);
        }
      } else if (e.code === 'KeyB') {
        if (!e.repeat && this.game.match && this.game.match.mode === 'admin' && this.game.adminQuickPlace) {
          const ok = this.game.adminQuickPlace();
          if (this.game.hud && this.game.hud.showToast) {
            const lbl = (document.getElementById('quick-place-lbl')?.textContent) || 'OBJETO';
            this.game.hud.showToast(ok ? `COLOCADO: ${lbl}` : 'No se pudo colocar', !ok, 1.0);
          }
        }
      } else if (e.code === 'KeyQ') {
        this.game.weapons && this.game.weapons.switchPrev && this.game.weapons.switchPrev();
      } else if (e.code === 'KeyF') {
        if (!this.nearbyDownedAlly) {
          this.game.weapons && this.game.weapons.triggerInspect && this.game.weapons.triggerInspect();
        }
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
      if (e.code === 'KeyG') {
        this.releaseGrenadeCook();
      }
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
      if (e.target && e.target.closest && e.target.closest('#btn-pause-hud, #btn-fullscreen-hud, #btn-hud-admin, #btn-quick-place, #admin-panel, #hud-weapon-slots, #hud-grenade-row, #spectator-bar, #touch-controls, .screen-overlay')) return;
      if (!this.pointerLocked && this.game.canvas && this.game.canvas.requestPointerLock && !this.game.isTouch) {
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
      if (!this.pointerLocked && this.game.match && this.game.match.state === 'playing' && !this.game.isTouch) {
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
    if (!this.alive || this.downed || this.isReviving) return;
    if (this.isSliding) {
      this.isSliding = false;
      this.slideTimer = 0;
      this.crouchToggle = false;
      if (this.game.audio && this.game.audio.stopSlide) this.game.audio.stopSlide();
      return;
    }
    if (!this.crouchToggle && this._tryStartSlide()) {
      return;
    }
    this.crouchToggle = !this.crouchToggle;
  }

  cycleGrenade() {
    if (this.downed || this.isReviving) return 'frag';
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

  startGrenadeCook() {
    if (!this.alive || this.downed || this.isReviving || this.isCookingGrenade || this.grenadeCooldown > 0) return false;
    if (!this.game.match || this.game.match.state !== 'playing') return false;
    const inf = Boolean(this.game && this.game.adminState && this.game.adminState.infiniteAmmo);
    if (!inf && this.grenades <= 0) return false;
    const armory = this.game && this.game.armory;
    this.cookType = (armory && armory.equippedGrenade) || 'frag';
    this.cookIsXmas = Boolean(this.cookType === 'frag' && armory && armory.grenadeSkin === 'navidad');
    this.isCookingGrenade = true;
    this.cookFuseMax = 3.0;
    this.cookFuseLeft = 3.0;
    this.firing = false;
    this.touchFiring = false;
    this.aiming = false;
    this.touchAiming = false;
    if (this.game.audio && typeof this.game.audio.playGrenadePin === 'function') {
      this.game.audio.playGrenadePin();
    }
    if (this.game.weapons && typeof this.game.weapons.setCookingGrenade === 'function') {
      this.game.weapons.setCookingGrenade(true, this.cookType, this.cookIsXmas);
    }
    if (this.game.updatePlayerGrenadePreview) {
      this.game.updatePlayerGrenadePreview();
    }
    return true;
  }

  releaseGrenadeCook() {
    if (!this.isCookingGrenade) return false;
    const remFuse = Math.max(0.05, this.cookFuseLeft);
    const type = this.cookType;
    const isXmas = this.cookIsXmas;
    this.isCookingGrenade = false;
    this.cookFuseLeft = 0;
    if (this.game.grenades && typeof this.game.grenades.hideTrajectoryPreview === 'function') {
      this.game.grenades.hideTrajectoryPreview();
    }
    if (this.game.weapons) {
      if (typeof this.game.weapons.setCookingGrenade === 'function') this.game.weapons.setCookingGrenade(false);
      if (typeof this.game.weapons.triggerCookReleaseAnim === 'function') this.game.weapons.triggerCookReleaseAnim();
    }
    const inf = Boolean(this.game && this.game.adminState && this.game.adminState.infiniteAmmo);
    if (!inf && this.grenades > 0) this.grenades -= 1;
    this.grenadeCooldown = 0.55;
    if (this.game.throwPlayerGrenade) {
      return Boolean(this.game.throwPlayerGrenade(type, isXmas, remFuse));
    }
    return false;
  }

  cancelGrenadeCook() {
    if (!this.isCookingGrenade && this.cookFuseLeft === 0) return;
    this.isCookingGrenade = false;
    this.cookFuseLeft = 0;
    if (this.game.grenades && typeof this.game.grenades.hideTrajectoryPreview === 'function') {
      this.game.grenades.hideTrajectoryPreview();
    }
    if (this.game.weapons && typeof this.game.weapons.setCookingGrenade === 'function') {
      this.game.weapons.setCookingGrenade(false);
    }
  }

  throwGrenade() {
    if (!this.alive || this.downed || this.isReviving || this.grenadeCooldown > 0) return false;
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
    const adsFactor = (this.game.weapons && this.game.weapons.adsAlpha > 0.3) ? 0.68 : 1.0;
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
    const invY = (this.game && this.game.ui && this.game.ui.settings)
      ? Boolean(this.game.ui.settings.invertY)
      : Boolean(this.invertY);
    const ySign = invY ? 1 : -1;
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
    this.cancelGrenadeCook();
    this.firing = false;
    this.aiming = false;
    this.touchFiring = false;
    this.touchAiming = false;
    this.touchReviving = false;
    this.isReviving = false;
    this.reviveTarget = null;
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
    this.downed = false;
    this.bleedoutTimer = 0;
    this.downedHp = this.maxDownedHp;
    this.reviveProgress = 0;
    this.isReviving = false;
    this.reviveTarget = null;
    this.nearbyDownedAlly = null;
    this.touchReviving = false;
    const specBar = vfEl('spectator-bar');
    if (specBar) specBar.hidden = true;
    const db = vfEl('downed-banner');
    if (db) db.hidden = true;
    const rb = vfEl('revive-bar');
    if (rb) rb.hidden = true;
    const tr = vfEl('btn-touch-revive');
    if (tr) tr.hidden = true;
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
    return this.alive && !this.downed && !this.isReviving && !this.isCookingGrenade && (this.firing || this.touchFiring);
  }

  isAiming() {
    if (!this.alive || this.downed || this.isReviving || this.isCookingGrenade) return false;
    const firingNow = this.firing || this.touchFiring;
    if (this.adsFire && firingNow) return true;
    return this.aiming || this.touchAiming;
  }

  heal(amount) {
    if (!this.alive || this.downed) return false;
    if (this.hp >= this.maxHp) return false;
    this.hp = Math.min(this.maxHp, this.hp + Math.max(0, Number(amount) || 0));
    return true;
  }

  _hasStandingAlly() {
    const bots = this.game && Array.isArray(this.game.bots) ? this.game.bots : [];
    for (let i = 0; i < bots.length; i++) {
      const b = bots[i];
      if (b && b.alive && !b.downed && b.team === 'ally') return true;
    }
    return false;
  }

  _reviveFromDowned(reviver) {
    if (!this.alive || !this.downed) return;
    this.downed = false;
    this.bleedoutTimer = 0;
    this.downedHp = this.maxDownedHp;
    this.reviveProgress = 0;
    this.hp = 55;
    this.roll = 0;
    this.targetEyeOffset = 1.18;
    this.lastDamageTime = (this.game.elapsedTime || performance.now() / 1000);
    const db = vfEl('downed-banner');
    if (db) db.hidden = true;
    if (this.game.hud && this.game.hud.showToast) {
      const rName = (reviver && reviver.name) ? reviver.name : 'ALIADO';
      this.game.hud.showToast(`REVIVIDO POR ${rName}`, false, 2.2);
    }
  }

  _finalizePlayerDeath(attackerName = 'HOSTIL', weaponName = 'VX-47', isHead = false, wasFinished = false) {
    if (!this.alive) return;
    this.downed = false;
    this.bleedoutTimer = 0;
    this.reviveProgress = 0;
    this.isReviving = false;
    this.reviveTarget = null;
    this.nearbyDownedAlly = null;
    this.alive = false;
    const db = vfEl('downed-banner');
    if (db) db.hidden = true;
    const rb = vfEl('revive-bar');
    if (rb) rb.hidden = true;
    const tr = vfEl('btn-touch-revive');
    if (tr) tr.hidden = true;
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
      this.game.match.onPlayerDeath(attackerName, wasFinished ? `${weaponName} REMATE` : weaponName, isHead);
    }
    if (isTeamRounds) {
      if (this.game.hud) this.game.hud.hideDeathOverlay();
      this.startSpectating();
    } else if (this.game.hud) {
      this.game.hud.showDeathOverlay(attackerName, this.respawnTimer);
    }
  }

  applyOnlineDamage(amount, newHp, fromPos = null) {
    if (!this.alive || !this.game.match || !this.game.match.isOnline) return;
    const dmg = Math.max(0, Number(amount) || 0);
    if (Number.isFinite(newHp)) this.hp = Math.max(0, Math.min(this.maxHp, newHp));
    else this.hp = Math.max(0, this.hp - dmg);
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
  }

  applyOnlineDeath(attackerName = 'HOSTIL', weaponName = 'VX-47', isHead = false, isTeamRounds = false) {
    this.downed = false;
    this.bleedoutTimer = 0;
    this.reviveProgress = 0;
    this.isReviving = false;
    this.reviveTarget = null;
    this.nearbyDownedAlly = null;
    this.hp = 0;
    this.alive = false;
    this.respawnTimer = isTeamRounds ? 0 : 3.0;
    const db = vfEl('downed-banner'); if (db) db.hidden = true;
    const rb = vfEl('revive-bar'); if (rb) rb.hidden = true;
    const tr = vfEl('btn-touch-revive'); if (tr) tr.hidden = true;
    this.clearInputs();
    this._deathPos = (this.body && this.body.position)
      ? { x: this.body.position.x, y: this.body.position.y, z: this.body.position.z }
      : null;
    this.freezeDeadBody();
    const tc = vfEl('touch-controls');
    if (tc) tc.classList.add('is-dead');
    if (isTeamRounds) {
      if (this.game.hud) this.game.hud.hideDeathOverlay();
      this.startOnlineSpectating('');
    } else if (this.game.hud) {
      this.game.hud.showDeathOverlay(attackerName, this.respawnTimer);
    }
  }

  damage(amount, fromPos = null, attackerName = 'Enemigo', weaponName = 'Rifle', isHead = false) {
    if (!this.alive || !this.game.match || this.game.match.state !== 'playing') return;
    if (this.game.match.isOnline) {
      // Online deaths/damage are strictly server-authoritative via applyOnlineDamage/Death
      return;
    }
    if (this.game.adminState && this.game.adminState.godMode) return;
    if (this.inOwnSafeZone || this.spawnProtectionTimer > 0) return;
    const dmg = Math.max(0, Number(amount) || 0);
    if (dmg <= 0) return;

    this._lastAttackerName = attackerName || 'HOSTIL';
    this._lastWeaponName = weaponName || 'VX-47';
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

    if (this.downed) {
      this.downedHp = Math.max(0, this.downedHp - dmg);
      if (this.downedHp <= 0) {
        this._finalizePlayerDeath(attackerName, weaponName, isHead, true);
      }
      return;
    }

    this.hp = Math.max(0, this.hp - dmg);
    if (this.hp <= 0) {
      const mode = this.game.match ? this.game.match.mode : 'ffa';
      if ((mode === 'tdm' || mode === 'admin') && this._hasStandingAlly()) {
        this.downed = true;
        this.bleedoutTimer = 8.0;
        this.downedHp = this.maxDownedHp;
        this.reviveProgress = 0;
        this.hp = 1;
        this.clearInputs();
        if (this.game.hud && this.game.hud.showToast) {
          this.game.hud.showToast('¡HAS CAÍDO! ESPERA A UN ALIADO (8s)', true, 2.8);
        }
        return;
      }
      this._finalizePlayerDeath(attackerName, weaponName, isHead, false);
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
    if (this.game && this.game.match && this.game.match.isOnline && this.game.online && this.game.online.getSpectatablePlayers) {
      const onlineList = this.game.online.getSpectatablePlayers();
      if (this.game.online.isSpectator) return onlineList;
      const myTeamNum = this.game.online.myTeam;
      const mates = onlineList.filter((p) => p.teamNum === myTeamNum);
      return mates.length ? mates : onlineList;
    }
    const bots = this.game && Array.isArray(this.game.bots) ? this.game.bots : [];
    const alive = bots.filter((b) => b && b.alive && b.team === 'ally');
    return alive.length ? alive : bots.filter((b) => b && b.alive);
  }

  startOnlineSpectating(preferredName = '') {
    this.alive = false;
    this.clearInputs();
    this.spectating = true;
    this._preferredSpectateName = String(preferredName || '').toLowerCase();
    const pool = this._getAliveAllies();
    let idx = 0;
    if (this._preferredSpectateName && pool.length) {
      const found = pool.findIndex((p) => String(p.name || '').toLowerCase() === this._preferredSpectateName);
      if (found >= 0) idx = found;
    }
    this.spectateIdx = idx;
    this._spectateBot = pool.length ? pool[idx] : null;
    if (this.game.ui && this.game.ui.setTouchGameplayVisible) this.game.ui.setTouchGameplayVisible(false);
    const specBar = vfEl('spectator-bar');
    if (specBar) specBar.hidden = false;
    this._updateSpectatorUI();
  }

  startSpectating() {
    if (this.game && this.game.match && this.game.match.isOnline) {
      this.startOnlineSpectating('');
      return;
    }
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
    this._preferredSpectateName = '';
    this._updateSpectatorUI();
    return this._spectateBot.name || 'ALIADO';
  }

  _updateSpectatorUI() {
    const nm = vfEl('spec-target-name');
    const al = vfEl('spec-alive-info');
    if (nm) nm.textContent = (this._spectateBot && this._spectateBot.name) ? this._spectateBot.name : 'ESPERANDO JUGADORES...';
    if (al) {
      if (this.game && this.game.match && this.game.match.isOnline && this.game.online && this.game.online.getSpectatablePlayers) {
        const list = this.game.online.getSpectatablePlayers();
        if (this.game.match.mode === 'tdm') {
          let bAlive = 0, rAlive = 0;
          for (const p of list) { if (p.teamNum === 0) bAlive++; else rAlive++; }
          al.textContent = `${bAlive} AZUL · ${rAlive} ROJO`;
        } else {
          al.textContent = `${list.length} EN SALA`;
        }
      } else if (this.game && Array.isArray(this.game.bots)) {
        let bAlive = this.alive ? 1 : 0, rAlive = 0;
        for (const b of this.game.bots) {
          if (!b || !b.alive) continue;
          if (b.team === 'ally') bAlive++;
          else rAlive++;
        }
        al.textContent = `${bAlive} AZUL · ${rAlive} ROJO`;
      }
    }
  }

  updateSpectatorCamera(dt) {
    const cam = this.game.camera;
    if (!cam) return;
    const pool = this._getAliveAllies();
    if (pool.length) {
      if (this._spectateBot) {
        const liveMatch = pool.find((p) => (p.id !== undefined && this._spectateBot.id !== undefined) ? p.id === this._spectateBot.id : p === this._spectateBot);
        this._spectateBot = liveMatch || null;
      }
      if (!this._spectateBot) {
        let pick = pool[0];
        if (this._preferredSpectateName) {
          const found = pool.find((p) => String(p.name || '').toLowerCase() === this._preferredSpectateName);
          if (found) pick = found;
        }
        this._spectateBot = pick;
      }
    } else {
      this._spectateBot = null;
    }
    this._updateSpectatorUI();
    const b = this._spectateBot;
    if (!b) {
      // Smooth panoramic overview when waiting for alive players
      this._specOrbit = (this._specOrbit || 0) + dt * 0.22;
      cam.position.set(Math.sin(this._specOrbit) * 44, 20, Math.cos(this._specOrbit) * 44);
      cam.lookAt(0, 2.0, 0);
      return;
    }
    const bx = b.pos.x, bz = b.pos.z;
    const by = (b.groundY || 0) + 1.55;
    let dYaw = (b.yaw || 0) - this._specYaw;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    this._specYaw += dYaw * Math.min(1, dt * 6);
    const backX = -Math.sin(this._specYaw);
    const backZ = -Math.cos(this._specYaw);
    let dist = 3.6;
    const mapRef = this.game.map;
    if (mapRef && mapRef.solidBoxes && typeof _raySolidBoxesDist === 'function') {
      const hit = _raySolidBoxesDist(bx, by + 0.5, bz, backX, 0.25, backZ, dist, mapRef.solidBoxes);
      dist = Math.max(0.9, hit - 0.35);
    }
    cam.position.set(bx + backX * dist, by + 1.25, bz + backZ * dist);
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

    // Grenade Cooking timer & live 3D trajectory preview
    if (this.alive && !this.downed && this.isCookingGrenade) {
      this.cookFuseLeft -= safeDt;
      if (this.cookFuseLeft <= 0) {
        const type = this.cookType;
        const isXmas = this.cookIsXmas;
        this.cancelGrenadeCook();
        const inf = Boolean(this.game && this.game.adminState && this.game.adminState.infiniteAmmo);
        if (!inf && this.grenades > 0) this.grenades -= 1;
        this.grenadeCooldown = 0.85;
        if (this.game.detonatePlayerHeldGrenade) {
          this.game.detonatePlayerHeldGrenade(type, isXmas);
        }
      } else if (this.game.updatePlayerGrenadePreview) {
        this.game.updatePlayerGrenadePreview();
      }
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
      if (this.game.match && this.game.match.isOnline) {
        // Server handles authoritative respawn via EV_RESPAWN
        return;
      }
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

    // Downed bleedout / pause when actively revived by an ally bot
    if (this.downed) {
      this.isReviving = false;
      this.reviveTarget = null;
      this.nearbyDownedAlly = null;
      this.firing = false;
      this.touchFiring = false;
      this.aiming = false;
      this.touchAiming = false;
      this.isRegenerating = false;
      const bots = this.game && Array.isArray(this.game.bots) ? this.game.bots : [];
      let beingRevived = false;
      for (let i = 0; i < bots.length; i++) {
        const b = bots[i];
        if (b && b.alive && !b.downed && b.team === 'ally' && b.rescueTarget === this && b.rescuePhase === 'revive') {
          beingRevived = true;
          break;
        }
      }
      if (!beingRevived) {
        this.bleedoutTimer -= safeDt;
        if (this.bleedoutTimer <= 0) {
          this._finalizePlayerDeath(this._lastAttackerName, this._lastWeaponName, false, false);
          return;
        }
      }
    } else {
      // Tactical HP Regen: after 4.5s without damage while alive and HP < 60 -> regen to 60
      if (this.hp < 60 && (nowSec - this.lastDamageTime) >= 4.5) {
        this.isRegenerating = true;
        this.hp = Math.min(60, this.hp + 11 * safeDt);
      } else {
        this.isRegenerating = false;
      }

      // Scan for nearest downed ally bot within 2.7m horizontal & handle player revive
      const bots = this.game && Array.isArray(this.game.bots) ? this.game.bots : [];
      const px = this.body ? this.body.position.x : 0;
      const pz = this.body ? this.body.position.z : 0;
      let nearest = null;
      let nearestD = 2.7;
      for (let i = 0; i < bots.length; i++) {
        const b = bots[i];
        if (!b || !b.alive || !b.downed || b.team !== 'ally') continue;
        const d = Math.hypot(b.pos.x - px, b.pos.z - pz);
        if (d <= nearestD) {
          nearestD = d;
          nearest = b;
        }
      }
      this.nearbyDownedAlly = nearest;

      const wantsRevive = Boolean(this.touchReviving || this.keys.has('KeyE') || this.keys.has('KeyF'));
      let rTarget = null;
      if (wantsRevive) {
        if (this.reviveTarget && this.reviveTarget.alive && this.reviveTarget.downed && this.reviveTarget.team === 'ally') {
          if (Math.hypot(this.reviveTarget.pos.x - px, this.reviveTarget.pos.z - pz) <= 3.0) {
            rTarget = this.reviveTarget;
          }
        }
        if (!rTarget && this.nearbyDownedAlly) {
          rTarget = this.nearbyDownedAlly;
        }
      }
      if (rTarget) {
        this.isReviving = true;
        this.reviveTarget = rTarget;
        this.isSliding = false;
        this.firing = false;
        this.touchFiring = false;
        this.aiming = false;
        this.touchAiming = false;
        this.jumpBuffer = 0;
        this.touchJumpQueued = false;
        rTarget.reviveProgress = Math.min(1, (rTarget.reviveProgress || 0) + safeDt / 2.4);
        if (rTarget.reviveProgress >= 1) {
          if (typeof rTarget._reviveFromDowned === 'function') rTarget._reviveFromDowned(this);
          const isAdmin = this.game.match && this.game.match.mode === 'admin';
          if (!isAdmin && this.game.armory && this.game.armory.addCoins) this.game.armory.addCoins(25);
          if (this.game.hud && this.game.hud.showToast) {
            this.game.hud.showToast(isAdmin ? 'ALIADO REVIVIDO' : 'ALIADO REVIVIDO (+25 MONEDAS)', false, 2.0);
          }
          this.isReviving = false;
          this.reviveTarget = null;
          this.nearbyDownedAlly = null;
        }
      } else {
        this.isReviving = false;
        this.reviveTarget = null;
      }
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
    if (this.downed) {
      this.isSliding = false;
      this.slideTimer = 0;
      this.isCrouching = true;
      this.targetEyeOffset = 0.52;
    } else if (this.isReviving) {
      this.isSliding = false;
      this.slideTimer = 0;
      this.isCrouching = true;
      this.targetEyeOffset = 0.78;
    } else {
      if (this.isSliding) {
        this.slideTimer -= safeDt;
        if (this.slideTimer <= 0) {
          this.isSliding = false;
        }
      }
      this.isCrouching = this.isSliding || holdCrouch;
      this.targetEyeOffset = this.isSliding ? 0.46 : (this.isCrouching ? 0.74 : 1.18);
    }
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

      if (this.downed || this.isReviving) {
        this.touchJumpQueued = false;
        this.jumpBuffer = 0;
      } else if (this.touchJumpQueued) {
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
      const sprinting = !this.downed && !this.isReviving && !this.isCrouching && !this.isAiming() && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && moveFwd > 0.25;

      const speedMul = (this.game.adminState && this.game.adminState.superSpeed) ? 1.55 : 1.0;
      let targetSpeed = 6.8;
      if (this.downed) targetSpeed = 1.2;
      else if (this.isReviving) targetSpeed = 2.0;
      else if (this.isCrouching && !this.isSliding) targetSpeed = 3.9;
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
        // Subtle strafe tilt (or dramatic lean while downed)
        const targetRoll = this.downed ? 0.09 : (-moveRight * 0.02);
        this.roll += (targetRoll - this.roll) * Math.min(1, safeDt * 10);
      }

      // Ramp stickiness
      if (this.onGround && this.body.velocity.y < 0 && this.jumpBuffer <= 0) {
        this.body.velocity.y = Math.max(this.body.velocity.y, -2.5);
      }

      // Jump (coyote + buffer)
      if (!this.downed && !this.isReviving && this.jumpBuffer > 0 && this.coyoteTimer > 0) {
        this.body.velocity.y = 6.9;
        this.onGround = false;
        this.coyoteTimer = 0;
        this.jumpBuffer = 0;
        if (this.isSliding && this.game.audio && this.game.audio.stopSlide) this.game.audio.stopSlide();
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
      const wasOnGround = this.onGround;
      const prevVelY = this.body.velocity.y;
      if (!this.onGround) {
        this.body.velocity.y -= 22.0 * safeDt;
      } else if (this.body.velocity.y < 0) {
        this.body.velocity.y = 0;
      }
      const prevPx = this.body.position.x;
      const prevPz = this.body.position.z;
      this.body.position.x += this.body.velocity.x * safeDt;
      this.body.position.z += this.body.velocity.z * safeDt;
      this.body.position.y += this.body.velocity.y * safeDt;

      const minBX = (mapRefSz && Number.isFinite(mapRefSz.minX)) ? mapRefSz.minX : -66;
      const maxBX = (mapRefSz && Number.isFinite(mapRefSz.maxX)) ? mapRefSz.maxX : 66;
      const minBZ = (mapRefSz && Number.isFinite(mapRefSz.minZ)) ? mapRefSz.minZ : -66;
      const maxBZ = (mapRefSz && Number.isFinite(mapRefSz.maxZ)) ? mapRefSz.maxZ : 67.2;

      if (mapRefSz && typeof resolveSolidCollisions === 'function') {
        const halfH = this.isCrouching ? 0.61 : 0.88;
        const feetBefore = this.body.position.y - this.radius;
        const colProxy = {
          position: { x: this.body.position.x, y: feetBefore + halfH, z: this.body.position.z },
          previousPosition: { x: prevPx, y: feetBefore + halfH, z: prevPz },
          velocity: this.body.velocity
        };
        const nb = mapRefSz.getNearbySolidBoxes
          ? mapRefSz.getNearbySolidBoxes(this.body.position.x, this.body.position.z, 2.2, this._nearbyBoxes)
          : mapRefSz.solidBoxes;
        resolveSolidCollisions(
          colProxy,
          this.radius,
          halfH,
          nb,
          0,
          null,
          0.72,
          { minX: minBX, maxX: maxBX, minZ: minBZ, maxZ: maxBZ }
        );
        this.body.position.x = colProxy.position.x;
        this.body.position.z = colProxy.position.z;
      } else {
        this.body.position.x = vfClamp(this.body.position.x, minBX + 0.45, maxBX - 0.45);
        this.body.position.z = vfClamp(this.body.position.z, minBZ + 0.45, maxBZ - 0.45);
      }

      if (this.body.position.y < -2.0) {
        const recY = (mapRefSz && mapRefSz.getGroundHeight)
          ? mapRefSz.getGroundHeight(this.body.position.x, this.body.position.z, 6.0)
          : 0;
        this.body.position.y = recY + this.radius + 0.1;
        this.body.velocity.y = 0;
      }

      const newFootY = this.body.position.y - this.radius;
      const newGroundY = (mapRefSz && mapRefSz.getGroundHeight)
        ? mapRefSz.getGroundHeight(this.body.position.x, this.body.position.z, newFootY)
        : 0;
      if (newFootY <= newGroundY) {
        this.body.position.y = newGroundY + this.radius;
        if (this.body.velocity.y < 0) this.body.velocity.y = 0;
        this.onGround = true;
        if (!wasOnGround && prevVelY < -3.2 && this.game.audio && this.game.audio.playLand) {
          this.game.audio.playLand(Math.min(1, Math.abs(prevVelY) / 12));
        }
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
    if (lvl === 'off' || !this.alive || this.downed || this.isReviving || this.spectating || !this.body || !match || match.state !== 'playing') {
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

