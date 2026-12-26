/**
 * Vanguard Field — Cliente Multijugador TypeScript (protocolo binario para Rust + Cloudflare DO).
 * Estado actual: 'live' (v7.3: nombres reales, espectadores, interpolacion suave, room info).
 */
export const MP_FEATURE_STATUS = 'live';
export const MP_DEFAULT_ENDPOINT = '';
export const MP_TICK_MS = 66; // ~15 Hz optimizado para Cloudflare Free Tier
// C2S opcodes (sincronizado con rust/vf-mp-core/src/protocol.rs)
export const OP_JOIN = 0x01;
export const OP_STATE = 0x02;
export const OP_HIT_CLAIM = 0x03;
export const OP_RESPAWN_REQ = 0x04;
export const OP_PING = 0x05;
export const OP_LOADOUT = 0x06;
export const OP_CHAT = 0x07;
// S2C opcodes
export const OP_WELCOME = 0x81;
export const OP_SNAPSHOT = 0x82;
export const OP_DAMAGE = 0x83;
export const OP_KILL = 0x84;
export const OP_PLAYER_EVENT = 0x85;
export const OP_ROUND_STATE = 0x86;
export const OP_PONG = 0x87;
export const OP_ERROR = 0x88;
export const OP_CHAT_MSG = 0x89;
export const OP_PLAYER_INFO = 0x8A;
export const TEAM_SPECTATOR = 255;
export const EV_JOINED = 1;
export const EV_LEFT = 2;
export const EV_RESPAWN = 3;
export const EV_DOWNED = 4;
export const ERR_RATE_LIMITED = 1;
export const ERR_BAD_PACKET = 2;
export const ERR_ROOM_FULL = 3;
export const ERR_INVALID_ACTION = 4;
export const ERR_ROOM_EMPTY = 5;
export const MAX_CHAT_LEN = 96;
export const FLAG_ALIVE = 1 << 0;
export const FLAG_CROUCH = 1 << 1;
export const FLAG_SLIDE = 1 << 2;
export const FLAG_ADS = 1 << 3;
export const FLAG_FIRING = 1 << 4;
export const FLAG_DOWNED = 1 << 5;
export const FLAG_JUMP = 1 << 6;
function quantPos(v) {
    if (!Number.isFinite(v))
        return 0;
    return Math.max(-32767, Math.min(32767, Math.round(v * 100)));
}
function quantAng(rad) {
    if (!Number.isFinite(rad))
        return 0;
    return Math.max(-32767, Math.min(32767, Math.round(rad * 1000)));
}
function wrapAngleDelta(a, b) {
    let d = a - b;
    while (d > Math.PI)
        d -= Math.PI * 2;
    while (d < -Math.PI)
        d += Math.PI * 2;
    return d;
}
export function encodeJoin(primaryWeapon, secondaryWeapon, skinId, name) {
    const safeStr = String(name || 'OPERADOR')
        .replace(/[\x00-\x1F\x7F]/g, '')
        .trim() || 'OPERADOR';
    const full = new TextEncoder().encode(safeStr);
    const len = Math.min(16, full.byteLength);
    const out = new Uint8Array(new ArrayBuffer(5 + len));
    out[0] = OP_JOIN;
    out[1] = primaryWeapon & 0xff;
    out[2] = secondaryWeapon & 0xff;
    out[3] = skinId & 0xff;
    out[4] = len;
    out.set(full.subarray(0, len), 5);
    return out;
}
export function encodeState(seq, x, y, z, yaw, pitch, weaponId, flags, clientMs) {
    const buf = new ArrayBuffer(19);
    const dv = new DataView(buf);
    dv.setUint8(0, OP_STATE);
    dv.setUint16(1, seq & 0xffff, true);
    dv.setInt16(3, quantPos(x), true);
    dv.setInt16(5, quantPos(y), true);
    dv.setInt16(7, quantPos(z), true);
    dv.setInt16(9, quantAng(yaw), true);
    dv.setInt16(11, quantAng(pitch), true);
    dv.setUint8(13, weaponId & 0xff);
    dv.setUint8(14, flags & 0xff);
    dv.setUint32(15, clientMs >>> 0, true);
    return new Uint8Array(buf);
}
export function encodeHitClaim(targetId, weaponId, isHeadshot, distM, seq) {
    const buf = new ArrayBuffer(8);
    const dv = new DataView(buf);
    dv.setUint8(0, OP_HIT_CLAIM);
    dv.setUint8(1, targetId & 0xff);
    dv.setUint8(2, weaponId & 0xff);
    dv.setUint8(3, isHeadshot ? 1 : 0);
    dv.setUint16(4, Math.max(0, Math.min(65535, Math.round(distM * 100))), true);
    dv.setUint16(6, seq & 0xffff, true);
    return new Uint8Array(buf);
}
export function encodeRespawnReq() {
    const out = new Uint8Array(new ArrayBuffer(1));
    out[0] = OP_RESPAWN_REQ;
    return out;
}
export function encodePing(clientMs) {
    const buf = new ArrayBuffer(5);
    const dv = new DataView(buf);
    dv.setUint8(0, OP_PING);
    dv.setUint32(1, clientMs >>> 0, true);
    return new Uint8Array(buf);
}
export function encodeLoadout(primary, secondary, skinId, grenadeType) {
    const out = new Uint8Array(new ArrayBuffer(5));
    out[0] = OP_LOADOUT;
    out[1] = primary & 0xff;
    out[2] = secondary & 0xff;
    out[3] = skinId & 0xff;
    out[4] = grenadeType & 0xff;
    return out;
}
export function encodeChat(text) {
    const clean = String(text || '').replace(/[\x00-\x1F\x7F]/g, '').trim();
    const full = new TextEncoder().encode(clean);
    const len = Math.min(MAX_CHAT_LEN, full.byteLength);
    const out = new Uint8Array(new ArrayBuffer(2 + len));
    out[0] = OP_CHAT;
    out[1] = len;
    out.set(full.subarray(0, len), 2);
    return out;
}
export function decodeServerMessage(raw) {
    const u8 = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
    if (u8.byteLength < 1)
        return null;
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const op = dv.getUint8(0);
    if (op === OP_WELCOME && u8.byteLength >= 12) {
        return {
            op,
            playerId: dv.getUint8(1),
            team: dv.getUint8(2),
            mapId: dv.getUint8(3),
            mode: dv.getUint8(4),
            round: dv.getUint8(5),
            scoreBlue: dv.getUint8(6),
            scoreRed: dv.getUint8(7),
            spawnX: dv.getInt16(8, true) * 0.01,
            spawnZ: dv.getInt16(10, true) * 0.01
        };
    }
    if (op === OP_SNAPSHOT && u8.byteLength >= 6) {
        const tick = dv.getUint32(1, true);
        const count = dv.getUint8(5);
        const players = [];
        let off = 6;
        for (let i = 0; i < count && off + 17 <= u8.byteLength; i++) {
            players.push({
                id: dv.getUint8(off),
                team: dv.getUint8(off + 1),
                x: dv.getInt16(off + 2, true) * 0.01,
                y: dv.getInt16(off + 4, true) * 0.01,
                z: dv.getInt16(off + 6, true) * 0.01,
                yaw: dv.getInt16(off + 8, true) * 0.001,
                pitch: dv.getInt16(off + 10, true) * 0.001,
                hp: dv.getUint8(off + 12),
                weaponId: dv.getUint8(off + 13),
                flags: dv.getUint8(off + 14),
                kills: dv.getUint8(off + 15),
                deaths: dv.getUint8(off + 16)
            });
            off += 17;
        }
        return { op, tick, players };
    }
    if (op === OP_DAMAGE && u8.byteLength >= 10) {
        return {
            op,
            victimId: dv.getUint8(1),
            attackerId: dv.getUint8(2),
            damage: dv.getUint8(3),
            newHp: dv.getUint8(4),
            headshot: dv.getUint8(5) !== 0,
            attackerX: dv.getInt16(6, true) * 0.01,
            attackerZ: dv.getInt16(8, true) * 0.01
        };
    }
    if (op === OP_KILL && u8.byteLength >= 7) {
        return {
            op,
            victimId: dv.getUint8(1),
            attackerId: dv.getUint8(2),
            weaponId: dv.getUint8(3),
            headshot: dv.getUint8(4) !== 0,
            scoreBlue: dv.getUint8(5),
            scoreRed: dv.getUint8(6)
        };
    }
    if (op === OP_PLAYER_EVENT && u8.byteLength >= 10) {
        return {
            op,
            eventKind: dv.getUint8(1),
            playerId: dv.getUint8(2),
            team: dv.getUint8(3),
            x: dv.getInt16(4, true) * 0.01,
            y: dv.getInt16(6, true) * 0.01,
            z: dv.getInt16(8, true) * 0.01
        };
    }
    if (op === OP_ROUND_STATE && u8.byteLength >= 7) {
        return {
            op,
            phase: dv.getUint8(1),
            round: dv.getUint8(2),
            scoreBlue: dv.getUint8(3),
            scoreRed: dv.getUint8(4),
            mapId: dv.getUint8(5),
            mode: dv.getUint8(6)
        };
    }
    if (op === OP_PONG && u8.byteLength >= 9) {
        return { op, clientMs: dv.getUint32(1, true), serverMs: dv.getUint32(5, true) };
    }
    if (op === OP_ERROR && u8.byteLength >= 2) {
        return { op, code: dv.getUint8(1) };
    }
    if (op === OP_CHAT_MSG && u8.byteLength >= 6) {
        const senderId = dv.getUint8(1);
        const team = dv.getUint8(2);
        const nameLen = dv.getUint8(3);
        if (4 + nameLen + 1 > u8.byteLength)
            return null;
        const dec = new TextDecoder();
        const senderName = dec.decode(u8.subarray(4, 4 + nameLen));
        const msgLenOff = 4 + nameLen;
        const msgLen = dv.getUint8(msgLenOff);
        if (msgLenOff + 1 + msgLen > u8.byteLength)
            return null;
        const text = dec.decode(u8.subarray(msgLenOff + 1, msgLenOff + 1 + msgLen));
        return { op, senderId, team, senderName, text };
    }
    if (op === OP_PLAYER_INFO && u8.byteLength >= 6) {
        const playerId = dv.getUint8(1);
        const team = dv.getUint8(2);
        const skinId = dv.getUint8(3);
        const isSpectator = dv.getUint8(4) !== 0;
        const nameLen = dv.getUint8(5);
        if (6 + nameLen > u8.byteLength)
            return null;
        const name = new TextDecoder().decode(u8.subarray(6, 6 + nameLen));
        return { op, playerId, team, skinId, isSpectator, name };
    }
    return null;
}
export class MultiplayerClient {
    status = MP_FEATURE_STATUS;
    endpoint;
    connected = false;
    playerId = -1;
    team = 0;
    mapId = 0;
    mode = 1;
    isSpectator = false;
    pingMs = 0;
    lastError = 0;
    remotePlayers = new Map();
    playerNames = new Map();
    playerSkins = new Map();
    ws = null;
    seq = 0;
    lastSendMs = 0;
    pingInterval = null;
    onMessageCb = null;
    onStatusCb = null;
    constructor(endpoint = MP_DEFAULT_ENDPOINT) {
        this.endpoint = endpoint;
    }
    setEndpoint(url) {
        const clean = String(url || '').trim().replace(/\/$/, '');
        this.endpoint = (clean.startsWith('ws://') || clean.startsWith('wss://')) ? clean : '';
    }
    getHttpBase() {
        if (!this.endpoint)
            return '';
        return this.endpoint
            .replace(/^wss:\/\//i, 'https://')
            .replace(/^ws:\/\//i, 'http://')
            .replace(/\/$/, '');
    }
    isAvailable() {
        return Boolean(this.endpoint && (this.endpoint.startsWith('ws://') || this.endpoint.startsWith('wss://')));
    }
    async fetchRoomInfo(roomCode) {
        const base = this.getHttpBase();
        if (!base)
            return null;
        const safeRoom = encodeURIComponent(String(roomCode || 'PUBLIC-1').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 16) || 'PUBLIC-1');
        try {
            const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
            const t = ctrl ? window.setTimeout(() => ctrl.abort(), 3500) : null;
            const res = await fetch(`${base}/rooms/${safeRoom}`, { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined });
            if (t !== null)
                clearTimeout(t);
            if (!res.ok)
                return null;
            const data = await res.json();
            if (!data || !data.ok)
                return null;
            return data;
        }
        catch {
            return null;
        }
    }
    onMessage(cb) {
        this.onMessageCb = cb;
    }
    onStatus(cb) {
        this.onStatusCb = cb;
    }
    connect(roomCode, mode, mapId, joinOpts) {
        if (!this.isAvailable())
            return false;
        this.disconnect();
        const safeRoom = encodeURIComponent(roomCode.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 16) || 'PUBLIC-1');
        const spectateQs = joinOpts.spectate ? '&spectate=1' : '';
        const url = `${this.endpoint.replace(/\/$/, '')}/ws/${safeRoom}?mode=${mode}&map=${Math.max(0, Math.min(10, mapId | 0))}${spectateQs}`;
        this.isSpectator = Boolean(joinOpts.spectate);
        if (this.onStatusCb)
            this.onStatusCb('connecting', safeRoom);
        const ws = new WebSocket(url);
        ws.binaryType = 'arraybuffer';
        this.ws = ws;
        ws.addEventListener('open', () => {
            if (this.ws !== ws)
                return;
            this.connected = true;
            ws.send(encodeJoin(joinOpts.primary, joinOpts.secondary, joinOpts.skinId, joinOpts.name));
            this.pingInterval = window.setInterval(() => {
                if (this.ws === ws && ws.readyState === WebSocket.OPEN) {
                    this.sendPing(Date.now());
                }
            }, 2000);
            if (this.onStatusCb)
                this.onStatusCb('connected', safeRoom);
        });
        ws.addEventListener('message', (ev) => {
            if (this.ws !== ws || !(ev.data instanceof ArrayBuffer))
                return;
            const msg = decodeServerMessage(ev.data);
            if (!msg)
                return;
            this._applyInternal(msg);
            if (this.onMessageCb)
                this.onMessageCb(msg);
        });
        ws.addEventListener('close', (ev) => {
            if (this.ws !== ws)
                return;
            this._stopHeartbeat();
            this.connected = false;
            this.ws = null;
            if (this.onStatusCb)
                this.onStatusCb('disconnected', ev.reason || String(ev.code || ''));
        });
        ws.addEventListener('error', () => {
            if (this.ws !== ws)
                return;
            this.lastError = -1;
            if (this.onStatusCb)
                this.onStatusCb('error', 'ws_error');
        });
        return true;
    }
    _stopHeartbeat() {
        if (this.pingInterval !== null) {
            clearInterval(this.pingInterval);
            this.pingInterval = null;
        }
    }
    disconnect() {
        this._stopHeartbeat();
        if (this.ws) {
            const old = this.ws;
            this.ws = null;
            try {
                old.close(1000, 'Client leave');
            }
            catch { /* ignore */ }
        }
        this.connected = false;
        this.isSpectator = false;
        this.playerId = -1;
        this.remotePlayers.clear();
        this.playerNames.clear();
        this.playerSkins.clear();
    }
    sendState(x, y, z, yaw, pitch, weaponId, flags, nowMs = performance.now()) {
        if (this.isSpectator || !this.ws || this.ws.readyState !== WebSocket.OPEN)
            return false;
        if (nowMs - this.lastSendMs < MP_TICK_MS)
            return false;
        this.lastSendMs = nowMs;
        this.seq = (this.seq + 1) & 0xffff;
        this.ws.send(encodeState(this.seq, x, y, z, yaw, pitch, weaponId, flags, Date.now() >>> 0));
        return true;
    }
    sendHitClaim(targetId, weaponId, isHeadshot, distM) {
        if (this.isSpectator || !this.ws || this.ws.readyState !== WebSocket.OPEN)
            return false;
        this.seq = (this.seq + 1) & 0xffff;
        this.ws.send(encodeHitClaim(targetId, weaponId, isHeadshot, distM, this.seq));
        return true;
    }
    sendRespawn() {
        if (this.isSpectator || !this.ws || this.ws.readyState !== WebSocket.OPEN)
            return false;
        this.ws.send(new Uint8Array([OP_RESPAWN_REQ]));
        return true;
    }
    sendLoadout(primary, secondary, skinId, grenadeType = 0) {
        if (this.isSpectator || !this.ws || this.ws.readyState !== WebSocket.OPEN)
            return false;
        this.ws.send(encodeLoadout(primary, secondary, skinId, grenadeType));
        return true;
    }
    sendPing(nowMs = Date.now()) {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN)
            return;
        this.ws.send(encodePing(nowMs >>> 0));
    }
    sendChat(text) {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN)
            return false;
        const pkt = encodeChat(text);
        if (pkt.byteLength < 3)
            return false;
        this.ws.send(pkt);
        return true;
    }
    snapRemotePlayer(playerId, x, y, z) {
        const p = this.remotePlayers.get(playerId);
        if (!p)
            return;
        p.targetX = x;
        p.targetY = y;
        p.targetZ = z;
        p.visX = x;
        p.visY = y;
        p.visZ = z;
        p.vx = 0;
        p.vy = 0;
        p.vz = 0;
    }
    /**
     * Exponential velocity-clamped interpolation: eliminates 4x speed bursts after network stalls/jitter.
     */
    getInterpolatedPlayers(nowMs = performance.now(), frameDtSec = 0) {
        const out = [];
        this.remotePlayers.forEach((p) => {
            if (p.id === this.playerId)
                return;
            const dtRaw = frameDtSec > 0 ? frameDtSec : Math.max(0.001, (nowMs - p.lastFrameMs) * 0.001);
            const dt = Math.min(0.06, Math.max(0.001, dtRaw));
            p.lastFrameMs = nowMs;
            const dx = p.targetX - p.visX;
            const dy = p.targetY - p.visY;
            const dz = p.targetZ - p.visZ;
            const horizDist = Math.hypot(dx, dz);
            if (horizDist > 10.0 || Math.abs(dy) > 8.0) {
                // Respawn or teleport snap
                p.visX = p.targetX;
                p.visY = p.targetY;
                p.visZ = p.targetZ;
                p.visYaw = p.targetYaw;
                p.vx = 0;
                p.vy = 0;
                p.vz = 0;
            }
            else {
                const blend = 1 - Math.exp(-13.5 * dt);
                let stepX = dx * blend;
                let stepZ = dz * blend;
                const stepH = Math.hypot(stepX, stepZ);
                const maxStep = 12.2 * dt; // never visually sprint faster than real max slide speed
                if (stepH > maxStep && stepH > 0.0001) {
                    const s = maxStep / stepH;
                    stepX *= s;
                    stepZ *= s;
                }
                const stepY = dy * Math.min(1, 1 - Math.exp(-16.0 * dt));
                p.visX += stepX;
                p.visY += stepY;
                p.visZ += stepZ;
                const dYaw = wrapAngleDelta(p.targetYaw, p.visYaw);
                p.visYaw += dYaw * Math.min(1, 1 - Math.exp(-15.0 * dt));
                p.vx = stepX / dt;
                p.vy = stepY / dt;
                p.vz = stepZ / dt;
            }
            p.x = p.visX;
            p.y = p.visY;
            p.z = p.visZ;
            p.yaw = p.visYaw;
            p.name = this.playerNames.get(p.id) || `OP-${p.id}`;
            p.skinId = this.playerSkins.get(p.id) || 0;
            out.push(p);
        });
        return out;
    }
    _applyInternal(msg) {
        if (msg.op === OP_WELCOME) {
            this.playerId = msg.playerId;
            this.team = msg.team;
            this.mapId = msg.mapId;
            this.mode = msg.mode;
            this.isSpectator = this.team === TEAM_SPECTATOR;
        }
        else if (msg.op === OP_PONG) {
            const sent = msg.clientMs;
            this.pingMs = Math.max(0, Math.min(999, ((Date.now() >>> 0) - sent) & 0x7fffffff));
        }
        else if (msg.op === OP_ERROR) {
            this.lastError = msg.code;
        }
        else if (msg.op === OP_PLAYER_INFO) {
            const id = msg.playerId;
            const name = String(msg.name || `OP-${id}`).slice(0, 16);
            const skinId = msg.skinId || 0;
            this.playerNames.set(id, name);
            this.playerSkins.set(id, skinId);
            const cur = this.remotePlayers.get(id);
            if (cur) {
                cur.name = name;
                cur.skinId = skinId;
            }
        }
        else if (msg.op === OP_PLAYER_EVENT) {
            const kind = msg.eventKind;
            const id = msg.playerId;
            if (kind === EV_LEFT) {
                this.remotePlayers.delete(id);
                this.playerNames.delete(id);
                this.playerSkins.delete(id);
            }
            else if (kind === EV_RESPAWN) {
                this.snapRemotePlayer(id, msg.x, msg.y, msg.z);
            }
        }
        else if (msg.op === OP_SNAPSHOT) {
            const now = performance.now();
            const list = msg.players;
            const seen = new Set();
            for (const p of list) {
                seen.add(p.id);
                const cur = this.remotePlayers.get(p.id);
                if (cur) {
                    cur.team = p.team;
                    cur.targetX = p.x;
                    cur.targetY = p.y;
                    cur.targetZ = p.z;
                    cur.targetYaw = p.yaw;
                    cur.pitch = p.pitch;
                    cur.hp = p.hp;
                    cur.weaponId = p.weaponId;
                    cur.flags = p.flags;
                    cur.kills = p.kills;
                    cur.deaths = p.deaths;
                    cur.updatedAt = now;
                }
                else {
                    this.remotePlayers.set(p.id, {
                        ...p,
                        name: this.playerNames.get(p.id) || `OP-${p.id}`,
                        skinId: this.playerSkins.get(p.id) || 0,
                        vx: 0, vy: 0, vz: 0,
                        updatedAt: now,
                        targetX: p.x, targetY: p.y, targetZ: p.z, targetYaw: p.yaw,
                        visX: p.x, visY: p.y, visZ: p.z, visYaw: p.yaw,
                        lastFrameMs: now
                    });
                }
            }
            this.remotePlayers.forEach((_, id) => {
                if (!seen.has(id))
                    this.remotePlayers.delete(id);
            });
        }
    }
}
