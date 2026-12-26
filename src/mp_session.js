import * as THREE from 'three';
import {
  OP_WELCOME,
  OP_SNAPSHOT,
  OP_DAMAGE,
  OP_KILL,
  OP_PLAYER_EVENT,
  OP_ROUND_STATE,
  OP_ERROR,
  OP_CHAT_MSG,
  OP_PLAYER_INFO,
  TEAM_SPECTATOR,
  EV_RESPAWN,
  EV_LEFT,
  FLAG_ALIVE,
  FLAG_CROUCH,
  FLAG_SLIDE,
  FLAG_ADS,
  FLAG_FIRING,
  FLAG_DOWNED,
  FLAG_JUMP
} from './net_mp.js';
import {
  buildMilitaryBotMesh,
  applySoldierWalkRifle,
  applySoldierCrouchPose,
  applySoldierSlidePose,
  applySoldierJumpPose,
  applySoldierDownedPose
} from './bots.js';
import { MAP_POOL } from './map.js';
import { WEAPON_SPECS } from './weapons.js';
import { vfEl } from './utils.js';

const LS_MP_ENDPOINT_KEY = 'vf_mp_endpoint_v1';

const ERR_MESSAGES = {
  1: 'Demasiados mensajes seguidos. Espera un momento.',
  2: 'Paquete inválido.',
  3: 'Sala llena (máx. 8 jugadores).',
  4: 'Acción no permitida en esta fase.',
  5: 'Sala vacía.'
};

function _makeNameSprite(name, isAlly) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 48;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 48);
  const label = String(name || 'Operador').slice(0, 16);
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const textW = Math.min(238, Math.max(72, ctx.measureText(label).width + 24));
  const x0 = (256 - textW) * 0.5;
  ctx.fillStyle = 'rgba(14, 18, 14, 0.78)';
  ctx.fillRect(x0, 8, textW, 32);
  ctx.fillStyle = isAlly ? '#38bdf8' : '#ef4444';
  ctx.fillRect(x0, 37, textW, 3);
  ctx.fillStyle = '#f4efe0';
  ctx.fillText(label, 128, 23);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.55, 0.29, 1);
  sprite.position.set(0, 2.34, 0);
  sprite.renderOrder = 10;
  return { sprite, tex, mat };
}

function _classFromWeaponId(weaponId) {
  if (weaponId === 1) return 'breacher';
  if (weaponId === 3 || weaponId === 5) return 'sniper';
  return 'assault';
}

/**
 * OnlineSessionManager — Gestiona la conexión WebSocket con el servidor Rust WASM,
 * los avatares 3D tácticos con animaciones reales, modo espectador, impactos PvP,
 * reaparición autoritativa y sincronización de mapa/modo.
 */
export class OnlineSessionManager {
  constructor(game) {
    this.game = game;
    this.roomCode = '';
    this.mode = 'tdm';
    this.mapId = 'de_polvo';
    this.myTeam = 0;
    this.isSpectator = false;
    this._preferredSpectateName = '';
    this.status = 'idle'; // idle | connecting | connected | disconnected | error
    this._configLoaded = false;
    this._serverConfigured = false;
    this._respawnTimer = null;
    this._avatars = new Map(); // id -> { id, team, botClass, name, visual, group, nameTag, hitMeshes, alive, hp, pos, yaw, animT, hitFlashTimer, fireSoundCooldown }
    this._statusListeners = new Set();

    if (this.game && this.game.mpClient && typeof this.game.mpClient.onStatus === 'function') {
      this.game.mpClient.onStatus((st, detail) => {
        this.status = st;
        this._emitStatus(st, detail);
        if (st === 'connected' && this.game.hud && this.game.hud.showToast) {
          const role = this.isSpectator ? 'Espectando' : 'Online conectado';
          this.game.hud.showToast(`${role} · Sala ${this.roomCode || 'PUBLIC-1'}`, false, 2.2);
        } else if (st === 'error' && this.game.hud && this.game.hud.showToast) {
          this.game.hud.showToast('No se pudo conectar al servidor online.', true, 3.0);
        }
      });
    }
  }

  onStatus(cb) {
    if (typeof cb !== 'function') return () => {};
    this._statusListeners.add(cb);
    return () => this._statusListeners.delete(cb);
  }

  _emitStatus(st, detail = '') {
    this._statusListeners.forEach((fn) => {
      try { fn(st, detail); } catch { /* ignore */ }
    });
  }

  get remoteCount() {
    return this._avatars.size;
  }

  get isServerConfigured() {
    return Boolean(this.game && this.game.mpClient && this.game.mpClient.isAvailable());
  }

  getEndpoint() {
    return (this.game && this.game.mpClient && this.game.mpClient.endpoint) || '';
  }

  async loadConfig() {
    if (this._configLoaded && this.isServerConfigured) return true;
    this._configLoaded = true;
    try {
      const res = await fetch('/api/mp-config', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data && data.configured && data.endpoint) {
          this._serverConfigured = true;
          this.game.mpClient.setEndpoint(data.endpoint);
          this._emitStatus('configured', data.endpoint);
          return true;
        }
      }
    } catch { /* fallback to custom endpoint if stored */ }

    try {
      const saved = String(localStorage.getItem(LS_MP_ENDPOINT_KEY) || '').trim();
      if (saved && (saved.startsWith('ws://') || saved.startsWith('wss://'))) {
        this.game.mpClient.setEndpoint(saved);
        this._emitStatus('configured', saved);
        return true;
      }
    } catch { /* ignore */ }
    return this.isServerConfigured;
  }

  async fetchRoomInfo(roomCode) {
    await this.loadConfig();
    const mp = this.game && this.game.mpClient;
    if (!mp || typeof mp.fetchRoomInfo !== 'function') return null;
    return mp.fetchRoomInfo(roomCode);
  }

  async findPublicRoom(mode = 'tdm') {
    await this.loadConfig();
    const safeMode = mode === 'ffa' ? 'ffa' : 'tdm';
    const prefix = safeMode === 'ffa' ? 'PUB-FFA-' : 'PUB-TDM-';
    let firstEmpty = `${prefix}1`;
    for (let i = 1; i <= 4; i++) {
      const code = `${prefix}${i}`;
      const info = await this.fetchRoomInfo(code);
      if (!info) continue;
      if (info.players > 0 && info.players < (info.maxPlayers || 8)) {
        return { roomCode: code, mode: info.mode || safeMode, mapId: MAP_POOL[info.mapId] || 'de_polvo', players: info.players };
      }
      if (info.players === 0 && !firstEmpty) firstEmpty = code;
    }
    return { roomCode: firstEmpty, mode: safeMode, mapId: 'de_polvo', players: 0 };
  }

  setCustomEndpoint(rawUrl) {
    const clean = String(rawUrl || '').trim().replace(/\/$/, '');
    if (!clean) {
      try { localStorage.removeItem(LS_MP_ENDPOINT_KEY); } catch { /* ignore */ }
      this.game.mpClient.setEndpoint('');
      this._emitStatus('unconfigured', '');
      return { ok: true, message: 'Servidor personalizado eliminado.' };
    }
    if (!clean.startsWith('ws://') && !clean.startsWith('wss://')) {
      return { ok: false, message: 'Usa una URL que empiece con wss:// o ws://.' };
    }
    this.game.mpClient.setEndpoint(clean);
    try { localStorage.setItem(LS_MP_ENDPOINT_KEY, clean); } catch { /* ignore */ }
    this._emitStatus('configured', clean);
    return { ok: true, message: 'Servidor guardado.' };
  }

  connectAndJoin({ roomCode = 'PUB-TDM-1', mode = 'tdm', mapId = 'de_polvo', spectate = false, targetName = '' } = {}) {
    const mp = this.game && this.game.mpClient;
    if (!mp || !mp.isAvailable()) {
      return { ok: false, message: 'Servidor online no configurado todavía.' };
    }
    const cleanRoom = String(roomCode || 'PUB-TDM-1').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 16) || 'PUB-TDM-1';
    const safeMode = mode === 'ffa' ? 'ffa' : 'tdm';
    const poolIdx = Math.max(0, MAP_POOL.indexOf(mapId));
    const safeMapId = MAP_POOL[poolIdx] || 'de_polvo';

    this.roomCode = cleanRoom;
    this.mode = safeMode;
    this.mapId = safeMapId;
    this.isSpectator = Boolean(spectate);
    this._preferredSpectateName = String(targetName || '');
    this._clearAvatars();

    const loadout = (this.game.weapons && Array.isArray(this.game.weapons.loadout)) ? this.game.weapons.loadout : [0, 1];
    const primary = Number.isFinite(loadout[0]) ? loadout[0] : 0;
    const secondary = Number.isFinite(loadout[1]) ? loadout[1] : 1;
    const skinIdx = (this.game.armory && typeof this.game.armory.getSkinIndex === 'function')
      ? this.game.armory.getSkinIndex()
      : 0;
    const name = (this.game.social && this.game.social.user && this.game.social.user.username) || 'Operador';

    const ok = mp.connect(cleanRoom, safeMode, poolIdx, {
      primary,
      secondary,
      skinId: skinIdx,
      name,
      spectate: this.isSpectator
    });
    if (!ok) return { ok: false, message: 'No se pudo iniciar la conexión.' };

    if (this.game.social && !this.isSpectator) {
      this.game.social.activeRoom = cleanRoom;
    }
    return { ok: true, roomCode: cleanRoom, mode: safeMode, mapId: safeMapId, spectate: this.isSpectator };
  }

  disconnect() {
    if (this._respawnTimer) {
      clearTimeout(this._respawnTimer);
      this._respawnTimer = null;
    }
    if (this.game && this.game.mpClient) {
      this.game.mpClient.disconnect();
    }
    this._clearAvatars();
    this.status = 'idle';
    this.isSpectator = false;
    this._preferredSpectateName = '';
    if (this.game && this.game.match) {
      this.game.match.isOnline = false;
      this.game.match.isSpectator = false;
    }
    const rb = vfEl('round-banner');
    if (rb) rb.hidden = true;
    const specExit = vfEl('btn-spec-exit');
    if (specExit) specExit.hidden = true;
  }

  _disposeAvatar(av) {
    if (!av) return;
    if (av.group && this.game && this.game.scene) {
      this.game.scene.remove(av.group);
    }
    // DO NOT dispose shared BOT_ASSETS geometries/materials; only per-avatar nameTag sprite texture/mat
    if (av.nameTag) {
      if (av.nameTag.tex && typeof av.nameTag.tex.dispose === 'function') av.nameTag.tex.dispose();
      if (av.nameTag.mat && typeof av.nameTag.mat.dispose === 'function') av.nameTag.mat.dispose();
    }
  }

  _clearAvatars() {
    this._avatars.forEach((av) => this._disposeAvatar(av));
    this._avatars.clear();
  }

  _isAvatarAlly(team) {
    if (this.isSpectator) return team === 0; // In spectator mode: Blue = 0, Red = 1
    if (this.mode !== 'tdm') return false;
    return team === this.myTeam;
  }

  _ensureRemoteAvatar(id, team, weaponId = 0, name = '') {
    const botClass = _classFromWeaponId(weaponId);
    const isAlly = this._isAvatarAlly(team);
    const safeName = String(name || `OP-${id}`).slice(0, 16);
    const existing = this._avatars.get(id);

    if (existing && existing.team === team && existing.botClass === botClass) {
      existing.weaponId = Number(weaponId) || 0;
      if (existing.name !== safeName) {
        existing.name = safeName;
        if (existing.nameTag) {
          existing.group.remove(existing.nameTag.sprite);
          existing.nameTag.tex.dispose();
          existing.nameTag.mat.dispose();
        }
        const nt = _makeNameSprite(safeName, isAlly);
        existing.group.add(nt.sprite);
        existing.nameTag = nt;
      }
      return existing;
    }

    if (existing) {
      this._disposeAvatar(existing);
      this._avatars.delete(id);
    }

    const visual = buildMilitaryBotMesh(isAlly, botClass, false);
    const group = visual.root;
    const hitMeshes = visual.hitMeshes || [];
    for (let i = 0; i < hitMeshes.length; i++) {
      hitMeshes[i].userData.isRemotePlayer = true;
      hitMeshes[i].userData.remotePlayerId = id;
    }
    const nameTag = _makeNameSprite(safeName, isAlly);
    group.add(nameTag.sprite);
    this.game.scene.add(group);

    const av = {
      id,
      team,
      botClass,
      weaponId: Number(weaponId) || 0,
      name: safeName,
      visual,
      group,
      nameTag,
      hitMeshes,
      alive: true,
      hp: 100,
      pos: { x: 0, y: 0, z: 0 },
      yaw: 0,
      animT: Math.random() * 6,
      hitFlashTimer: 0,
      fireFlashTimer: 0,
      fireSoundCooldown: 0
    };
    this._avatars.set(id, av);
    return av;
  }

  getRemoteHitMeshes(outArr) {
    if (this.isSpectator || !this.game || !this.game.match || !this.game.match.isOnline) return;
    const isTdm = this.game.match.mode === 'tdm';
    this._avatars.forEach((av) => {
      if (!av.alive || !av.group.visible) return;
      if (isTdm && av.team === this.myTeam) return;
      for (let i = 0; i < av.hitMeshes.length; i++) outArr.push(av.hitMeshes[i]);
    });
  }

  getSpectatablePlayers() {
    const out = [];
    this._avatars.forEach((av) => {
      if (!av.alive) return;
      out.push({
        id: av.id,
        name: av.name,
        team: av.team === 0 ? 'ally' : 'enemy',
        teamNum: av.team,
        pos: { x: av.pos.x, y: av.pos.y, z: av.pos.z },
        groundY: av.pos.y,
        yaw: av.yaw + Math.PI,
        alive: av.alive,
        hp: av.hp
      });
    });
    return out;
  }

  notifyHit(remotePlayerId, weaponIdx, isHead, distM) {
    if (this.isSpectator || !this.game || !this.game.mpClient) return false;
    return this.game.mpClient.sendHitClaim(remotePlayerId, weaponIdx, isHead, distM);
  }

  _clearDeathAndRoundUI() {
    if (this._respawnTimer) {
      clearTimeout(this._respawnTimer);
      this._respawnTimer = null;
    }
    if (this.game.hud && this.game.hud.hideDeathOverlay) this.game.hud.hideDeathOverlay();
    const rb = vfEl('round-banner');
    if (rb) rb.hidden = true;
    const db = vfEl('downed-banner');
    if (db) db.hidden = true;
    const sb = vfEl('spectator-bar');
    if (sb && !this.isSpectator) sb.hidden = true;
    const tc = vfEl('touch-controls');
    if (tc) tc.classList.remove('is-dead');
  }

  _applyLocalRespawn(x, z, yawOverride = undefined) {
    if (this.isSpectator || !this.game.player) return;
    this._clearDeathAndRoundUI();
    const mapRef = this.game.map || this.game.arena;
    const gY = (mapRef && mapRef.getGroundHeight) ? mapRef.getGroundHeight(x, z, 6.5) : 0;
    const yaw = yawOverride !== undefined ? yawOverride : (this.myTeam === 1 ? 0 : Math.PI);
    this.game.player.spawnAt({ x, y: gY, z }, yaw);
    this.game.player.inOwnSafeZone = false;
    this.game.player.spawnProtectionTimer = 0; // server authoritative damage
    this.game.player.syncCamera();
    if (this.game.weapons && this.game.weapons.pivot) {
      this.game.weapons.pivot.visible = true;
    }
    if (this.game.weapons && typeof this.game.weapons.resetAmmo === 'function') {
      this.game.weapons.resetAmmo();
    }
    if (this.game.ui && this.game.ui.setTouchGameplayVisible) {
      this.game.ui.setTouchGameplayVisible(true);
    }
  }

  update(dt) {
    const mp = this.game && this.game.mpClient;
    const match = this.game && this.game.match;
    if (!mp || !match || !match.isOnline || !mp.connected) return;
    const safeDt = Math.min(0.05, Math.max(0.001, dt || 0.016));

    // Send local player state (never when spectating)
    const p = this.game.player;
    if (!this.isSpectator && p && p.body && p.alive) {
      let flags = FLAG_ALIVE;
      if (p.isCrouching) flags |= FLAG_CROUCH;
      if (p.isSliding) flags |= FLAG_SLIDE;
      if (p.isAiming && p.isAiming()) flags |= FLAG_ADS;
      if (p.isFiring && p.isFiring()) flags |= FLAG_FIRING;
      if (p.downed) flags |= FLAG_DOWNED;
      if (!p.isGrounded) flags |= FLAG_JUMP;
      const wIdx = (this.game.weapons && this.game.weapons.activeIdx) || 0;
      const footY = p.body.position.y - (p.radius || 0.40);
      mp.sendState(p.body.position.x, footY, p.body.position.z, p.yaw || 0, p.pitch || 0, wIdx, flags);
    }

    // Interpolate & animate all remote soldiers
    const cam = this.game.camera;
    const remoteList = mp.getInterpolatedPlayers(performance.now(), safeDt);
    const seen = new Set();

    for (let i = 0; i < remoteList.length; i++) {
      const rp = remoteList[i];
      seen.add(rp.id);
      const av = this._ensureRemoteAvatar(rp.id, rp.team, rp.weaponId, rp.name);
      av.hp = rp.hp;
      av.alive = (rp.flags & FLAG_ALIVE) !== 0 && rp.hp > 0;
      av.group.visible = av.alive;
      if (!av.alive) continue;

      av.pos.x = rp.x;
      av.pos.y = rp.y;
      av.pos.z = rp.z;
      av.yaw = rp.yaw;
      av.group.position.set(rp.x, rp.y, rp.z);
      av.group.rotation.y = rp.yaw + Math.PI;

      const horizSpeed = Math.hypot(rp.vx || 0, rp.vz || 0);
      const moveAmp = Math.min(1, horizSpeed / 5.8);
      av.animT += safeDt * (0.65 + moveAmp * 0.95);

      const joints = av.visual.joints;
      if ((rp.flags & FLAG_DOWNED) !== 0) {
        applySoldierDownedPose(joints, av.animT, false);
      } else if ((rp.flags & FLAG_SLIDE) !== 0) {
        applySoldierSlidePose(joints, av.animT);
      } else if ((rp.flags & FLAG_JUMP) !== 0) {
        applySoldierJumpPose(joints, rp.vy || 0, av.animT);
      } else if ((rp.flags & FLAG_CROUCH) !== 0) {
        applySoldierCrouchPose(joints, av.animT, moveAmp);
      } else {
        applySoldierWalkRifle(joints, av.animT, moveAmp);
      }

      if (joints && joints.head) {
        joints.head.rotation.x += Math.max(-0.55, Math.min(0.55, -(rp.pitch || 0) * 0.55));
      }

      // Health bar + hit flash
      av.visual.setHealthRatio(Math.max(0, Math.min(1, rp.hp / 100)));
      if (av.hitFlashTimer > 0) {
        av.hitFlashTimer -= safeDt;
        av.visual.setHitFlash(av.hitFlashTimer > 0);
      } else {
        av.visual.setHitFlash(false);
      }

      // Firing muzzle flash + spatial sound
      if (av.fireSoundCooldown > 0) av.fireSoundCooldown -= safeDt;
      const firing = (rp.flags & FLAG_FIRING) !== 0;
      if (firing) {
        av.fireFlashTimer = (av.fireFlashTimer + safeDt) % 0.11;
        av.visual.muzzleFlash.visible = av.fireFlashTimer < 0.055;
        if (av.fireSoundCooldown <= 0 && this.game.audio && this.game.audio.playShot) {
          av.fireSoundCooldown = rp.weaponId === 1 ? 0.62 : (rp.weaponId === 3 ? 0.92 : 0.14);
          const wSpec = WEAPON_SPECS[rp.weaponId] || WEAPON_SPECS[0];
          this.game.audio.playShot((wSpec && wSpec.id) || 'VX-47', true, av.pos);
        }
      } else {
        av.visual.muzzleFlash.visible = false;
      }

      // Billboard HP bar and username sprite toward active camera
      if (cam) {
        av.visual.hpBarGroup.quaternion.copy(av.group.quaternion).invert().multiply(cam.quaternion);
      }
    }

    this._avatars.forEach((av, id) => {
      if (!seen.has(id)) {
        this._disposeAvatar(av);
        this._avatars.delete(id);
      }
    });
  }

  _nameFor(id) {
    const mp = this.game && this.game.mpClient;
    if (mp && id === mp.playerId && !this.isSpectator) return 'TÚ';
    return (mp && mp.playerNames && mp.playerNames.get(id)) || `OP-${id}`;
  }

  handleServerMessage(msg) {
    if (!msg) return;
    const mp = this.game && this.game.mpClient;
    const match = this.game && this.game.match;

    if (msg.op === OP_SNAPSHOT) {
      if (!this.isSpectator && mp && this.game.player && Array.isArray(msg.players)) {
        const me = msg.players.find((pl) => pl && pl.id === mp.playerId);
        if (me) {
          const serverAlive = (me.flags & FLAG_ALIVE) !== 0 && me.hp > 0;
          if (serverAlive && (!this.game.player.alive || this.game.player.spectating)) {
            this._applyLocalRespawn(me.x, me.z);
          } else if (!serverAlive && this.game.player.alive) {
            this.game.player.applyOnlineDeath('HOSTIL', 'VX-47', false, this.mode === 'tdm');
          }
        }
      }
      return;
    }

    if (msg.op === OP_WELCOME) {
      this.myTeam = msg.team;
      this.isSpectator = msg.team === TEAM_SPECTATOR;

      const authMapId = MAP_POOL[msg.mapId] || 'de_polvo';
      const authMode = msg.mode === 0 ? 'ffa' : 'tdm';
      const mapChanged = this.mapId !== authMapId || (this.game.map && this.game.map.name !== authMapId);
      this.mapId = authMapId;
      this.mode = authMode;

      if (match) {
        match.mode = authMode;
        match.round = msg.round || 1;
        match.scoreBlue = msg.scoreBlue || 0;
        match.scoreRed = msg.scoreRed || 0;
        match.isSpectator = this.isSpectator;
      }

      if (mapChanged && typeof this.game.loadMap === 'function') {
        this._clearAvatars();
        this.game.loadMap(authMapId);
      }
      const mapRef = this.game.map || this.game.arena;
      if (mapRef && mapRef.setSafeZonesActive) {
        mapRef.setSafeZonesActive(authMode === 'tdm');
      }

      if (this.isSpectator) {
        if (this.game.player && typeof this.game.player.startOnlineSpectating === 'function') {
          this.game.player.startOnlineSpectating(this._preferredSpectateName);
        }
        const specExit = vfEl('btn-spec-exit');
        if (specExit) specExit.hidden = false;
        if (this.game.hud && this.game.hud.showToast) {
          this.game.hud.showToast(`Espectando sala ${this.roomCode} (${authMapId})`, false, 2.5);
        }
        return;
      }

      const specExit = vfEl('btn-spec-exit');
      if (specExit) specExit.hidden = true;
      this._applyLocalRespawn(msg.spawnX, msg.spawnZ, this.myTeam === 1 ? 0 : Math.PI);

      if (this.game.social && this.game.social.setPresence) {
        this.game.social.setPresence('in_match', {
          mode: authMode,
          mapId: authMapId,
          mapTitle: (mapRef && mapRef.title) || authMapId,
          roomCode: this.roomCode
        });
      }
      return;
    }

    if (msg.op === OP_PLAYER_INFO) {
      if (mp && msg.playerId !== mp.playerId && !msg.isSpectator) {
        const av = this._avatars.get(msg.playerId);
        if (av) this._ensureRemoteAvatar(msg.playerId, msg.team, av.weaponId || 0, msg.name);
      }
      return;
    }

    if (msg.op === OP_DAMAGE) {
      if (!this.isSpectator && mp && msg.victimId === mp.playerId && this.game.player) {
        const py = this.game.player.body ? this.game.player.body.position.y : 1.0;
        if (typeof this.game.player.applyOnlineDamage === 'function') {
          this.game.player.applyOnlineDamage(
            msg.damage || 10,
            msg.newHp,
            { x: msg.attackerX || 0, y: py, z: msg.attackerZ || 0 }
          );
        }
      } else {
        const av = this._avatars.get(msg.victimId);
        if (av) {
          av.hitFlashTimer = 0.12;
          av.hp = msg.newHp;
          av.visual.setHealthRatio(Math.max(0, Math.min(1, msg.newHp / 100)));
        }
      }
      return;
    }

    if (msg.op === OP_KILL) {
      if (match) {
        match.scoreBlue = msg.scoreBlue;
        match.scoreRed = msg.scoreRed;
      }
      const wSpec = WEAPON_SPECS[msg.weaponId] || WEAPON_SPECS[0];
      const wName = (wSpec && wSpec.id) || 'VX-47';
      const atkName = this._nameFor(msg.attackerId);
      const vicName = this._nameFor(msg.victimId);
      if (this.game.hud && this.game.hud.pushKillFeed) {
        this.game.hud.pushKillFeed(atkName, vicName, wName, Boolean(msg.headshot));
      }

      if (!this.isSpectator && mp && msg.attackerId === mp.playerId) {
        if (match) match.kills++;
        if (this.game.armory && typeof this.game.armory.addCoins === 'function') {
          this.game.armory.addCoins(msg.headshot ? 40 : 25);
        }
        if (this.game.audio && this.game.audio.playKill) {
          this.game.audio.playKill(Boolean(msg.headshot));
        }
        if (this.game.hud && this.game.hud.showHitmarker) {
          this.game.hud.showHitmarker('kill');
        }
      }

      const vicAv = this._avatars.get(msg.victimId);
      if (vicAv) {
        vicAv.alive = false;
        vicAv.hp = 0;
        vicAv.group.visible = false;
      }

      if (!this.isSpectator && mp && msg.victimId === mp.playerId) {
        if (match) match.deaths++;
        if (this.game.player && typeof this.game.player.applyOnlineDeath === 'function') {
          this.game.player.applyOnlineDeath(atkName, wName, Boolean(msg.headshot), this.mode === 'tdm');
        }
        if (this.mode === 'ffa') {
          if (this._respawnTimer) clearTimeout(this._respawnTimer);
          const scheduleRetry = (delayMs) => {
            this._respawnTimer = setTimeout(() => {
              this._respawnTimer = null;
              if (!mp.connected || !this.game.player || this.game.player.alive) return;
              mp.sendRespawn();
              scheduleRetry(1500);
            }, delayMs);
          };
          scheduleRetry(3150);
        } else if (this.game.hud && this.game.hud.showToast) {
          this.game.hud.showToast('Eliminado — reaparecerás en la siguiente ronda', false, 2.8);
        }
      }
      return;
    }

    if (msg.op === OP_PLAYER_EVENT) {
      if (msg.eventKind === EV_LEFT) {
        const av = this._avatars.get(msg.playerId);
        if (av) {
          this._disposeAvatar(av);
          this._avatars.delete(msg.playerId);
        }
      } else if (msg.eventKind === EV_RESPAWN) {
        if (!this.isSpectator && mp && msg.playerId === mp.playerId) {
          this._applyLocalRespawn(msg.x, msg.z);
        } else {
          const av = this._avatars.get(msg.playerId);
          if (av) {
            av.alive = true;
            av.hp = 100;
            av.pos.x = msg.x; av.pos.y = msg.y; av.pos.z = msg.z;
            av.group.position.set(msg.x, msg.y, msg.z);
            av.group.visible = true;
          }
        }
      }
      return;
    }

    if (msg.op === OP_ROUND_STATE) {
      if (match) {
        match.round = msg.round || match.round;
        match.scoreBlue = msg.scoreBlue;
        match.scoreRed = msg.scoreRed;
      }
      const rb = vfEl('round-banner');
      const rt = vfEl('round-banner-title');
      const rs = vfEl('round-banner-sub');
      if (rb && rt && rs) {
        if (msg.phase === 3 || msg.phase === 4) {
          const blueLead = msg.scoreBlue >= msg.scoreRed;
          rb.classList.toggle('is-win', blueLead);
          rb.classList.toggle('is-loss', !blueLead);
          rt.textContent = msg.phase === 4 ? 'FIN DE PARTIDA' : `FIN DE RONDA ${msg.round}`;
          rs.textContent = `${msg.scoreBlue} - ${msg.scoreRed} · Siguiente ronda en breve`;
          rb.hidden = false;
        } else {
          rb.hidden = true;
        }
      }
      return;
    }

    if (msg.op === OP_CHAT_MSG) {
      if (this.game.ui && typeof this.game.ui.appendChatMessage === 'function') {
        this.game.ui.appendChatMessage(msg);
      }
      return;
    }

    if (msg.op === OP_ERROR && this.game.hud && this.game.hud.showToast) {
      const errTxt = ERR_MESSAGES[msg.code] || 'Error de sala online.';
      this.game.hud.showToast(errTxt, true, 2.5);
    }
  }
}
