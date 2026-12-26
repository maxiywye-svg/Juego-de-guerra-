/**
 * Vanguard Field — Cliente Multijugador TypeScript (protocolo binario para Rust + Cloudflare DO).
 * Estado actual: 'live' (cliente online listo; endpoint servido por /api/mp-config).
 */

export const MP_FEATURE_STATUS = 'live' as const;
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

export const MAX_CHAT_LEN = 96;

export const FLAG_ALIVE = 1 << 0;
export const FLAG_CROUCH = 1 << 1;
export const FLAG_SLIDE = 1 << 2;
export const FLAG_ADS = 1 << 3;
export const FLAG_FIRING = 1 << 4;
export const FLAG_DOWNED = 1 << 5;
export const FLAG_JUMP = 1 << 6;

export interface RemotePlayerState {
  id: number;
  team: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  hp: number;
  weaponId: number;
  flags: number;
  kills: number;
  deaths: number;
  updatedAt: number;
  prevX: number;
  prevY: number;
  prevZ: number;
  prevYaw: number;
}

export interface DecodedServerMsg {
  op: number;
  [k: string]: unknown;
}

function quantPos(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(-32767, Math.min(32767, Math.round(v * 100)));
}

function quantAng(rad: number): number {
  if (!Number.isFinite(rad)) return 0;
  return Math.max(-32767, Math.min(32767, Math.round(rad * 1000)));
}

export function encodeJoin(primaryWeapon: number, secondaryWeapon: number, skinId: number, name: string): Uint8Array<ArrayBuffer> {
  const clean = name.replace(/[^\x20-\x7E]/g, '').slice(0, 16) || 'OPERADOR';
  const nameBytes = new TextEncoder().encode(clean);
  const out = new Uint8Array(new ArrayBuffer(5 + nameBytes.length));
  out[0] = OP_JOIN;
  out[1] = primaryWeapon & 0xff;
  out[2] = secondaryWeapon & 0xff;
  out[3] = skinId & 0xff;
  out[4] = nameBytes.length;
  out.set(nameBytes, 5);
  return out;
}

export function encodeState(
  seq: number,
  x: number,
  y: number,
  z: number,
  yaw: number,
  pitch: number,
  weaponId: number,
  flags: number,
  clientMs: number
): Uint8Array<ArrayBuffer> {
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

export function encodeHitClaim(targetId: number, weaponId: number, isHeadshot: boolean, distM: number, seq: number): Uint8Array<ArrayBuffer> {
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

export function encodeRespawnReq(): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(1));
  out[0] = OP_RESPAWN_REQ;
  return out;
}

export function encodePing(clientMs: number): Uint8Array<ArrayBuffer> {
  const buf = new ArrayBuffer(5);
  const dv = new DataView(buf);
  dv.setUint8(0, OP_PING);
  dv.setUint32(1, clientMs >>> 0, true);
  return new Uint8Array(buf);
}

export function encodeLoadout(primary: number, secondary: number, skinId: number, grenadeType: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(5));
  out[0] = OP_LOADOUT;
  out[1] = primary & 0xff;
  out[2] = secondary & 0xff;
  out[3] = skinId & 0xff;
  out[4] = grenadeType & 0xff;
  return out;
}

export function encodeChat(text: string): Uint8Array<ArrayBuffer> {
  const clean = String(text || '').replace(/[\x00-\x1F\x7F]/g, '').trim();
  const full = new TextEncoder().encode(clean);
  const len = Math.min(MAX_CHAT_LEN, full.byteLength);
  const out = new Uint8Array(new ArrayBuffer(2 + len));
  out[0] = OP_CHAT;
  out[1] = len;
  out.set(full.subarray(0, len), 2);
  return out;
}

export function decodeServerMessage(raw: ArrayBuffer | Uint8Array): DecodedServerMsg | null {
  const u8 = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
  if (u8.byteLength < 1) return null;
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
    const players: Array<{
      id: number; team: number; x: number; y: number; z: number;
      yaw: number; pitch: number; hp: number; weaponId: number;
      flags: number; kills: number; deaths: number;
    }> = [];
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
    if (4 + nameLen + 1 > u8.byteLength) return null;
    const dec = new TextDecoder();
    const senderName = dec.decode(u8.subarray(4, 4 + nameLen));
    const msgLenOff = 4 + nameLen;
    const msgLen = dv.getUint8(msgLenOff);
    if (msgLenOff + 1 + msgLen > u8.byteLength) return null;
    const text = dec.decode(u8.subarray(msgLenOff + 1, msgLenOff + 1 + msgLen));
    return { op, senderId, team, senderName, text };
  }
  return null;
}

export class MultiplayerClient {
  public readonly status: typeof MP_FEATURE_STATUS = MP_FEATURE_STATUS;
  public endpoint: string;
  public connected = false;
  public playerId = -1;
  public team = 0;
  public pingMs = 0;
  public lastError = 0;
  public remotePlayers = new Map<number, RemotePlayerState>();
  private ws: WebSocket | null = null;
  private seq = 0;
  private lastSendMs = 0;
  private onMessageCb: ((msg: DecodedServerMsg) => void) | null = null;
  private onStatusCb: ((state: 'connecting' | 'connected' | 'disconnected' | 'error', detail?: string) => void) | null = null;

  constructor(endpoint: string = MP_DEFAULT_ENDPOINT) {
    this.endpoint = endpoint;
  }

  public setEndpoint(url: string): void {
    const clean = String(url || '').trim().replace(/\/$/, '');
    this.endpoint = (clean.startsWith('ws://') || clean.startsWith('wss://')) ? clean : '';
  }

  public isAvailable(): boolean {
    return Boolean(this.endpoint && (this.endpoint.startsWith('ws://') || this.endpoint.startsWith('wss://')));
  }

  public onMessage(cb: (msg: DecodedServerMsg) => void): void {
    this.onMessageCb = cb;
  }

  public onStatus(cb: (state: 'connecting' | 'connected' | 'disconnected' | 'error', detail?: string) => void): void {
    this.onStatusCb = cb;
  }

  public connect(roomCode: string, mode: 'tdm' | 'ffa', mapId: number, joinOpts: { primary: number; secondary: number; skinId: number; name: string }): boolean {
    if (!this.isAvailable()) return false;
    this.disconnect();
    const safeRoom = encodeURIComponent(roomCode.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 16) || 'PUBLIC-1');
    const url = `${this.endpoint.replace(/\/$/, '')}/ws/${safeRoom}?mode=${mode}&map=${Math.max(0, Math.min(10, mapId | 0))}`;
    if (this.onStatusCb) this.onStatusCb('connecting', safeRoom);
    const ws = new WebSocket(url);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;

    ws.addEventListener('open', () => {
      this.connected = true;
      ws.send(encodeJoin(joinOpts.primary, joinOpts.secondary, joinOpts.skinId, joinOpts.name));
      if (this.onStatusCb) this.onStatusCb('connected', safeRoom);
    });

    ws.addEventListener('message', (ev) => {
      if (!(ev.data instanceof ArrayBuffer)) return;
      const msg = decodeServerMessage(ev.data);
      if (!msg) return;
      this._applyInternal(msg);
      if (this.onMessageCb) this.onMessageCb(msg);
    });

    ws.addEventListener('close', (ev) => {
      this.connected = false;
      this.ws = null;
      if (this.onStatusCb) this.onStatusCb('disconnected', ev.reason || String(ev.code || ''));
    });

    ws.addEventListener('error', () => {
      this.lastError = -1;
      if (this.onStatusCb) this.onStatusCb('error', 'ws_error');
    });
    return true;
  }

  public disconnect(): void {
    if (this.ws) {
      try { this.ws.close(1000, 'Client leave'); } catch { /* ignore */ }
      this.ws = null;
    }
    this.connected = false;
    this.remotePlayers.clear();
  }

  public sendState(x: number, y: number, z: number, yaw: number, pitch: number, weaponId: number, flags: number, nowMs: number = performance.now()): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    if (nowMs - this.lastSendMs < MP_TICK_MS) return false;
    this.lastSendMs = nowMs;
    this.seq = (this.seq + 1) & 0xffff;
    this.ws.send(encodeState(this.seq, x, y, z, yaw, pitch, weaponId, flags, nowMs));
    return true;
  }

  public sendHitClaim(targetId: number, weaponId: number, isHeadshot: boolean, distM: number): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.seq = (this.seq + 1) & 0xffff;
    this.ws.send(encodeHitClaim(targetId, weaponId, isHeadshot, distM, this.seq));
    return true;
  }

  public sendRespawn(): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(new Uint8Array([OP_RESPAWN_REQ]));
    return true;
  }

  public sendLoadout(primary: number, secondary: number, skinId: number): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(new Uint8Array([OP_LOADOUT, primary & 0xff, secondary & 0xff, skinId & 0xff]));
    return true;
  }

  public sendPing(nowMs: number = Date.now()): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(encodePing(nowMs >>> 0));
  }

  public sendChat(text: string): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    const pkt = encodeChat(text);
    if (pkt.byteLength < 3) return false;
    this.ws.send(pkt);
    return true;
  }

  public getInterpolatedPlayers(nowMs: number = performance.now()): RemotePlayerState[] {
    const out: RemotePlayerState[] = [];
    this.remotePlayers.forEach((p) => {
      if (p.id === this.playerId) return;
      const alpha = Math.max(0, Math.min(1, (nowMs - p.updatedAt) / MP_TICK_MS));
      out.push({
        ...p,
        x: p.prevX + (p.x - p.prevX) * alpha,
        y: p.prevY + (p.y - p.prevY) * alpha,
        z: p.prevZ + (p.z - p.prevZ) * alpha
      });
    });
    return out;
  }

  private _applyInternal(msg: DecodedServerMsg): void {
    if (msg.op === OP_WELCOME) {
      this.playerId = msg.playerId as number;
      this.team = msg.team as number;
    } else if (msg.op === OP_PONG) {
      const sent = msg.clientMs as number;
      this.pingMs = Math.max(0, ((Date.now() >>> 0) - sent) & 0x7fffffff);
    } else if (msg.op === OP_ERROR) {
      this.lastError = msg.code as number;
    } else if (msg.op === OP_SNAPSHOT) {
      const now = performance.now();
      const list = msg.players as Array<{
        id: number; team: number; x: number; y: number; z: number;
        yaw: number; pitch: number; hp: number; weaponId: number;
        flags: number; kills: number; deaths: number;
      }>;
      const seen = new Set<number>();
      for (const p of list) {
        seen.add(p.id);
        const cur = this.remotePlayers.get(p.id);
        if (cur) {
          cur.prevX = cur.x; cur.prevY = cur.y; cur.prevZ = cur.z; cur.prevYaw = cur.yaw;
          cur.team = p.team; cur.x = p.x; cur.y = p.y; cur.z = p.z;
          cur.yaw = p.yaw; cur.pitch = p.pitch; cur.hp = p.hp;
          cur.weaponId = p.weaponId; cur.flags = p.flags;
          cur.kills = p.kills; cur.deaths = p.deaths;
          cur.updatedAt = now;
        } else {
          this.remotePlayers.set(p.id, {
            ...p,
            updatedAt: now,
            prevX: p.x, prevY: p.y, prevZ: p.z, prevYaw: p.yaw
          });
        }
      }
      this.remotePlayers.forEach((_, id) => {
        if (!seen.has(id)) this.remotePlayers.delete(id);
      });
    }
  }
}
