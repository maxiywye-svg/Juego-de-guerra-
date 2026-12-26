import * as THREE from 'three';
import {
  OP_WELCOME,
  OP_DAMAGE,
  OP_KILL,
  OP_ROUND_STATE,
  OP_ERROR,
  OP_CHAT_MSG,
  FLAG_ALIVE,
  FLAG_CROUCH,
  FLAG_SLIDE,
  FLAG_ADS,
  FLAG_FIRING,
  FLAG_DOWNED,
  FLAG_JUMP
} from './net_mp.js';
import { MAP_POOL } from './map.js';
import { WEAPON_SPECS } from './weapons.js';

const LS_MP_ENDPOINT_KEY = 'vf_mp_endpoint_v1';

/**
 * OnlineSessionManager — Gestiona la conexión WebSocket con el servidor Rust WASM,
 * los avatares 3D de jugadores remotos, impactos PvP, reaparición y estado de sala.
 */
export class OnlineSessionManager {
  constructor(game) {
    this.game = game;
    this.roomCode = '';
    this.mode = 'tdm';
    this.mapId = 'de_polvo';
    this.myTeam = 0;
    this.status = 'idle'; // idle | connecting | connected | disconnected | error
    this._configLoaded = false;
    this._serverConfigured = false;
    this._respawnTimer = null;
    this._avatars = new Map(); // id -> { group, torso, head, team, hitMeshes }
    this._statusListeners = new Set();

    if (this.game && this.game.mpClient && typeof this.game.mpClient.onStatus === 'function') {
      this.game.mpClient.onStatus((st, detail) => {
        this.status = st;
        this._emitStatus(st, detail);
        if (st === 'connected' && this.game.hud && this.game.hud.showToast) {
          this.game.hud.showToast(`Online conectado · Sala ${this.roomCode || 'PUBLIC-1'}`, false, 2.2);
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
    if (this._configLoaded) return this.isServerConfigured;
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
    return false;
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

  connectAndJoin({ roomCode = 'PUBLIC-1', mode = 'tdm', mapId = 'de_polvo' } = {}) {
    const mp = this.game && this.game.mpClient;
    if (!mp || !mp.isAvailable()) {
      return { ok: false, message: 'Servidor online no configurado todavía.' };
    }
    const cleanRoom = String(roomCode || 'PUBLIC-1').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 16) || 'PUBLIC-1';
    const safeMode = mode === 'ffa' ? 'ffa' : 'tdm';
    const poolIdx = Math.max(0, MAP_POOL.indexOf(mapId));
    const safeMapId = MAP_POOL[poolIdx] || 'de_polvo';

    this.roomCode = cleanRoom;
    this.mode = safeMode;
    this.mapId = safeMapId;

    const loadout = (this.game.weapons && Array.isArray(this.game.weapons.loadout)) ? this.game.weapons.loadout : [0, 1];
    const primary = Number.isFinite(loadout[0]) ? loadout[0] : 0;
    const secondary = Number.isFinite(loadout[1]) ? loadout[1] : 1;
    const skinIdx = (this.game.armory && typeof this.game.armory.getSkinIndex === 'function')
      ? this.game.armory.getSkinIndex()
      : 0;
    const name = (this.game.social && this.game.social.user && this.game.social.user.username) || 'Operador';

    const ok = mp.connect(cleanRoom, safeMode, poolIdx, { primary, secondary, skinId: skinIdx, name });
    if (!ok) return { ok: false, message: 'No se pudo iniciar la conexión.' };

    if (this.game.social) {
      this.game.social.activeRoom = cleanRoom;
    }
    return { ok: true, roomCode: cleanRoom, mode: safeMode, mapId: safeMapId };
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
    if (this.game && this.game.match) {
      this.game.match.isOnline = false;
    }
  }

  _clearAvatars() {
    this._avatars.forEach((av) => {
      if (av.group && this.game && this.game.scene) {
        this.game.scene.remove(av.group);
      }
      if (av.group) {
        av.group.traverse((obj) => {
          if (obj.geometry && typeof obj.geometry.dispose === 'function') obj.geometry.dispose();
          if (obj.material && typeof obj.material.dispose === 'function') obj.material.dispose();
        });
      }
    });
    this._avatars.clear();
  }

  _ensureRemoteAvatar(id, team) {
    const existing = this._avatars.get(id);
    if (existing && existing.team === team) return existing;
    if (existing) {
      this.game.scene.remove(existing.group);
      this._avatars.delete(id);
    }

    const isRed = team === 1;
    const primaryHex = isRed ? 0xd9483b : 0x3b82f6;
    const gearHex = isRed ? 0x5c201b : 0x1e3a5f;

    const group = new THREE.Group();
    const matPrimary = new THREE.MeshStandardMaterial({ color: primaryHex, roughness: 0.65, metalness: 0.15 });
    const matGear = new THREE.MeshStandardMaterial({ color: gearHex, roughness: 0.72, metalness: 0.25 });
    const matDark = new THREE.MeshStandardMaterial({ color: 0x26292d, roughness: 0.5, metalness: 0.6 });
    const matSkin = new THREE.MeshStandardMaterial({ color: 0xcfa482, roughness: 0.85, metalness: 0.0 });

    const legGeo = new THREE.BoxGeometry(0.22, 0.74, 0.24);
    const legL = new THREE.Mesh(legGeo, matGear);
    legL.position.set(-0.15, 0.37, 0);
    const legR = new THREE.Mesh(legGeo, matGear);
    legR.position.set(0.15, 0.37, 0);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.66, 0.30), matPrimary);
    torso.position.set(0, 1.07, 0);
    torso.userData = { isRemotePlayer: true, remotePlayerId: id, hitZone: 'body' };

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.32), matSkin);
    head.position.set(0, 1.58, 0);
    head.userData = { isRemotePlayer: true, remotePlayerId: id, hitZone: 'head' };

    const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.36), matGear);
    helmet.position.set(0, 1.72, 0);

    const armGeo = new THREE.BoxGeometry(0.16, 0.56, 0.16);
    const armL = new THREE.Mesh(armGeo, matPrimary);
    armL.position.set(-0.36, 1.08, 0.06);
    armL.rotation.x = -0.35;
    const armR = new THREE.Mesh(armGeo, matPrimary);
    armR.position.set(0.36, 1.08, 0.18);
    armR.rotation.x = -1.1;

    const gun = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.72), matDark);
    gun.position.set(0.30, 1.18, 0.42);

    group.add(legL, legR, torso, head, helmet, armL, armR, gun);
    this.game.scene.add(group);

    const av = {
      id,
      team,
      group,
      torso,
      head,
      hitMeshes: [torso, head],
      alive: true
    };
    this._avatars.set(id, av);
    return av;
  }

  getRemoteHitMeshes(outArr) {
    if (!this.game || !this.game.match || !this.game.match.isOnline) return;
    const isTdm = this.game.match.mode === 'tdm';
    this._avatars.forEach((av) => {
      if (!av.alive || !av.group.visible) return;
      if (isTdm && av.team === this.myTeam) return;
      for (let i = 0; i < av.hitMeshes.length; i++) outArr.push(av.hitMeshes[i]);
    });
  }

  notifyHit(remotePlayerId, weaponIdx, isHead, distM) {
    if (!this.game || !this.game.mpClient) return false;
    return this.game.mpClient.sendHitClaim(remotePlayerId, weaponIdx, isHead, distM);
  }

  update(_dt) {
    const mp = this.game && this.game.mpClient;
    const match = this.game && this.game.match;
    if (!mp || !match || !match.isOnline || !mp.connected) return;

    const p = this.game.player;
    if (p && p.body) {
      let flags = 0;
      if (p.alive) flags |= FLAG_ALIVE;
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

    const remoteList = mp.getInterpolatedPlayers();
    const seen = new Set();
    for (let i = 0; i < remoteList.length; i++) {
      const rp = remoteList[i];
      seen.add(rp.id);
      const av = this._ensureRemoteAvatar(rp.id, rp.team);
      av.alive = (rp.flags & FLAG_ALIVE) !== 0 && rp.hp > 0;
      av.group.visible = av.alive;
      if (!av.alive) continue;
      av.group.position.set(rp.x, rp.y, rp.z);
      av.group.rotation.y = rp.yaw + Math.PI;
      const crouching = (rp.flags & FLAG_CROUCH) !== 0 || (rp.flags & FLAG_SLIDE) !== 0;
      av.group.scale.y = crouching ? 0.72 : 1.0;
    }

    this._avatars.forEach((av, id) => {
      if (!seen.has(id)) {
        this.game.scene.remove(av.group);
        this._avatars.delete(id);
      }
    });
  }

  handleServerMessage(msg) {
    if (!msg) return;
    const mp = this.game && this.game.mpClient;
    const match = this.game && this.game.match;

    if (msg.op === OP_WELCOME) {
      this.myTeam = msg.team;
      if (this.game.player && this.game.map && this.game.map.pickSpawn) {
        const teamKey = msg.team === 1 ? 'red' : 'blue';
        const sp = this.game.map.pickSpawn(teamKey, this.mode, []);
        this.game.player.spawnAt(sp, sp.yaw !== undefined ? sp.yaw : 0);
        this.game.player.syncCamera();
      }
      return;
    }

    if (msg.op === OP_DAMAGE) {
      if (mp && msg.victimId === mp.playerId && this.game.player && this.game.player.alive) {
        const py = this.game.player.body ? this.game.player.body.position.y : 1.0;
        this.game.player.damage(
          msg.damage || 10,
          { x: msg.attackerX || 0, y: py, z: msg.attackerZ || 0 },
          `OP-${msg.attackerId}`,
          'VX-47',
          Boolean(msg.headshot)
        );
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
      const atkName = mp && msg.attackerId === mp.playerId ? 'TÚ' : `OP-${msg.attackerId}`;
      const vicName = mp && msg.victimId === mp.playerId ? 'TÚ' : `OP-${msg.victimId}`;
      if (this.game.hud && this.game.hud.pushKillFeed) {
        this.game.hud.pushKillFeed(atkName, vicName, wName, Boolean(msg.headshot));
      }
      if (mp && msg.attackerId === mp.playerId) {
        if (match) match.kills++;
        if (this.game.armory && typeof this.game.armory.addCoins === 'function') {
          this.game.armory.addCoins(25);
        }
        if (this.game.audio && this.game.audio.playKillConfirm) {
          this.game.audio.playKillConfirm(Boolean(msg.headshot));
        }
      }
      if (mp && msg.victimId === mp.playerId) {
        if (match) match.deaths++;
        if (this._respawnTimer) clearTimeout(this._respawnTimer);
        this._respawnTimer = setTimeout(() => {
          this._respawnTimer = null;
          if (mp.connected) mp.sendRespawn();
          if (this.game.player && this.game.map && this.game.map.pickSpawn) {
            const sp = this.game.map.pickSpawn(this.myTeam === 1 ? 'red' : 'blue', this.mode, []);
            this.game.player.spawnAt(sp, sp.yaw !== undefined ? sp.yaw : 0);
            this.game.player.hp = 100;
            this.game.player.alive = true;
          }
        }, 2500);
      }
      return;
    }

    if (msg.op === OP_ROUND_STATE && match) {
      match.round = msg.round || match.round;
      match.scoreBlue = msg.scoreBlue;
      match.scoreRed = msg.scoreRed;
      return;
    }

    if (msg.op === OP_CHAT_MSG) {
      if (this.game.ui && typeof this.game.ui.appendChatMessage === 'function') {
        this.game.ui.appendChatMessage(msg);
      }
      return;
    }

    if (msg.op === OP_ERROR && this.game.hud && this.game.hud.showToast) {
      this.game.hud.showToast(msg.code === 1 ? 'Sala llena (máx. 8 jugadores).' : 'Error de sala online.', true, 2.5);
    }
  }
}
