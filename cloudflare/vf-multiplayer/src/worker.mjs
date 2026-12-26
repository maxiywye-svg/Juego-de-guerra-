import { DurableObject } from "cloudflare:workers";
import wasmModule from "./vf_mp_server.wasm";

const MAX_INCOMING_BYTES = 128;
const IDLE_ALARM_MS = 120_000;
const SHORT_ALARM_MS = 3_600;
const ROOM_CODE_RE = /^[A-Z0-9_-]{2,16}$/;

const TARGET_BROADCAST = 0;
const TARGET_UNICAST = 1;
const TARGET_EXCEPT = 2;

function getCorsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowedList = String(env.ALLOWED_ORIGINS || "https://juego-de-guerra.vercel.app")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const isLocal = origin.startsWith("http://localhost:") || origin.startsWith("http://127.0.0.1:");
  const allowOrigin = (allowedList.includes(origin) || isLocal) ? origin : allowedList[0] || "*";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin"
  };
}

function sanitizeRoomCode(raw) {
  const code = String(raw || "PUBLIC-1").toUpperCase().trim();
  return ROOM_CODE_RE.test(code) ? code : null;
}

export class MatchRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
    this.env = env;
    this.wasm = null;
    this.mem = null;
    this.inPtr = 0;
    this.outPtr = 0;
    this.statePtr = 0;
    this.dirty = false;
    this._alarmAtMs = 0;

    this.ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS room_meta (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          mode INTEGER NOT NULL DEFAULT 1,
          map_id INTEGER NOT NULL DEFAULT 0,
          state_blob BLOB,
          updated_at INTEGER NOT NULL DEFAULT 0
        )
      `);
      this._initWasm();
      const row = this.ctx.storage.sql
        .exec("SELECT mode, map_id, state_blob FROM room_meta WHERE id = 1")
        .toArray()[0];
      const now = Date.now() >>> 0;
      if (row && row.state_blob && row.state_blob.byteLength > 0) {
        const blob = new Uint8Array(row.state_blob);
        new Uint8Array(this.mem.buffer, this.statePtr, blob.byteLength).set(blob);
        const ok = this.wasm.mp_import_state(blob.byteLength, now);
        if (!ok) {
          this.wasm.mp_init_room(row.mode ?? 1, row.map_id ?? 0, now);
        }
      } else {
        this.wasm.mp_init_room(1, 0, now);
      }
      // Immediately clear any ghost slots whose WebSocket no longer exists
      this._pruneGhosts(now);
    });
  }

  _initWasm() {
    if (this.wasm) return;
    const inst = new WebAssembly.Instance(wasmModule, {});
    this.wasm = inst.exports;
    this.mem = this.wasm.memory;
    this.inPtr = this.wasm.mp_get_in_buf_ptr();
    this.outPtr = this.wasm.mp_get_out_buf_ptr();
    this.statePtr = this.wasm.mp_get_state_buf_ptr();
  }

  _getRoomInfo() {
    const packed = this.wasm.mp_get_room_info() >>> 0;
    return {
      modeNum: packed & 0xff,
      mapId: (packed >>> 8) & 0xff,
      phase: (packed >>> 16) & 0xff,
      round: (packed >>> 24) & 0xff
    };
  }

  _pruneGhosts(now = Date.now() >>> 0) {
    const sockets = this.ctx.getWebSockets();
    let liveMask = 0;
    for (const ws of sockets) {
      let att;
      try { att = ws.deserializeAttachment(); } catch { continue; }
      const pid = att && typeof att.pid === "number" ? att.pid : -1;
      if (pid >= 0 && pid < 32) {
        liveMask |= (1 << pid);
      }
    }
    const outLen = this.wasm.mp_prune_slots(liveMask >>> 0, now);
    if (outLen > 0) {
      this._dispatchOut(outLen, 255);
      this.dirty = true;
    }
    return sockets.length;
  }

  _persistState() {
    if (!this.dirty || !this.wasm) return;
    const len = this.wasm.mp_export_state();
    if (len <= 0) return;
    const info = this._getRoomInfo();
    const copy = new Uint8Array(this.mem.buffer, this.statePtr, len).slice();
    this.ctx.storage.sql.exec(
      "INSERT OR REPLACE INTO room_meta (id, mode, map_id, state_blob, updated_at) VALUES (1, ?, ?, ?, ?)",
      info.modeNum,
      info.mapId,
      copy,
      Date.now()
    );
    this.dirty = false;
  }

  async _scheduleNextAlarm() {
    const nowMs = Date.now();
    const shortNeeded = this.wasm && this.wasm.mp_needs_short_alarm() === 1;
    const target = nowMs + (shortNeeded ? SHORT_ALARM_MS : IDLE_ALARM_MS);
    if (!this._alarmAtMs || target < this._alarmAtMs - 250 || nowMs >= this._alarmAtMs) {
      this._alarmAtMs = target;
      await this.ctx.storage.setAlarm(target);
    }
  }

  _dispatchOut(outLen, senderPid = 255) {
    if (outLen <= 0) return;
    const outView = new Uint8Array(this.mem.buffer, this.outPtr, outLen);
    const sockets = this.ctx.getWebSockets();
    let off = 0;
    while (off + 4 <= outLen) {
      const targetMode = outView[off];
      const targetPid = outView[off + 1];
      const payloadLen = outView[off + 2] | (outView[off + 3] << 8);
      off += 4;
      if (off + payloadLen > outLen) break;
      const frame = outView.slice(off, off + payloadLen);
      off += payloadLen;

      for (const ws of sockets) {
        let att;
        try { att = ws.deserializeAttachment(); } catch { continue; }
        const pid = att ? att.pid : -1;
        if (pid < 0) continue;
        if (targetMode === TARGET_UNICAST && pid !== targetPid) continue;
        if (targetMode === TARGET_EXCEPT && pid === senderPid) continue;
        try {
          ws.send(frame);
        } catch {
          // Socket already closed; runtime will fire webSocketClose.
        }
      }
    }
  }

  async fetch(request) {
    const url = new URL(request.url);
    const now = Date.now() >>> 0;
    this._pruneGhosts(now);

    if (url.pathname.startsWith("/rooms/")) {
      const info = this._getRoomInfo();
      return Response.json({
        ok: true,
        players: this.wasm.mp_player_count(),
        spectators: this.wasm.mp_spectator_count(),
        maxPlayers: Number(this.env.MAX_PLAYERS_PER_ROOM || 8),
        maxSpectators: 8,
        mode: info.modeNum === 0 ? "ffa" : "tdm",
        mapId: info.mapId,
        phase: info.phase,
        round: info.round,
        tickRateHz: Number(this.env.TICK_RATE_HZ || 15),
        hibernation: true
      });
    }

    const upgrade = request.headers.get("Upgrade");
    if (!upgrade || upgrade.toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket Upgrade", { status: 426 });
    }

    const modeParam = url.searchParams.get("mode") === "ffa" ? 0 : 1;
    const mapParam = Math.max(0, Math.min(10, Number(url.searchParams.get("map") || 0) | 0));
    const isSpectator = url.searchParams.get("spectate") === "1" ? 1 : 0;

    // Reset room config when the first real combatant joins an empty room
    if (this.wasm.mp_player_count() === 0 && !isSpectator) {
      this.wasm.mp_init_room(modeParam, mapParam, now);
    }

    const pid = this.wasm.mp_connect_slot(isSpectator, now);
    if (pid < 0) {
      return new Response(isSpectator ? "Spectator slots full" : "Room full", { status: 429 });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    // WebSocket Hibernation API: keeps connections alive while DO sleeps between bursts.
    this.ctx.acceptWebSocket(server, [isSpectator ? `s:${pid}` : `p:${pid}`]);
    server.serializeAttachment({ pid, isSpectator: Boolean(isSpectator), joinedAt: Date.now() });
    this.dirty = true;
    this._persistState();
    await this._scheduleNextAlarm();

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, message) {
    // Accept compact binary frames only; reject text or oversized payloads early.
    if (typeof message === "string") {
      ws.close(1003, "Binary frames only");
      return;
    }
    const bytes = message instanceof ArrayBuffer
      ? new Uint8Array(message)
      : new Uint8Array(message.buffer || message);

    if (bytes.byteLength === 0 || bytes.byteLength > MAX_INCOMING_BYTES) {
      ws.close(1009, "Invalid payload size");
      return;
    }

    const att = ws.deserializeAttachment();
    if (!att || typeof att.pid !== "number") {
      ws.close(1008, "Missing session attachment");
      return;
    }

    const now = Date.now() >>> 0;
    const op = bytes[0];
    const infoBefore = this._getRoomInfo();
    new Uint8Array(this.mem.buffer, this.inPtr, bytes.byteLength).set(bytes);
    const outLen = this.wasm.mp_handle_message(att.pid, bytes.byteLength, now);
    this._dispatchOut(outLen, att.pid);

    // Piggyback throttled 15 Hz snapshot ticks onto incoming traffic (zero polling timers!).
    const tickLen = this.wasm.mp_tick(now);
    if (tickLen > 0) {
      this._dispatchOut(tickLen, 255);
    }
    const infoAfter = this._getRoomInfo();
    this.dirty = true;
    const criticalOp = op === 0x01 || op === 0x03 || op === 0x04 || op === 0x06;
    if (criticalOp || infoAfter.phase !== infoBefore.phase || infoAfter.round !== infoBefore.round) {
      this._persistState();
    }
    if (this.wasm.mp_needs_short_alarm() === 1) {
      await this._scheduleNextAlarm();
    }
  }

  async webSocketClose(ws) {
    let att = null;
    try { att = ws.deserializeAttachment(); } catch { /* ignore */ }
    const pid = att && typeof att.pid === "number" ? att.pid : -1;
    if (pid >= 0) {
      const outLen = this.wasm.mp_player_disconnect(pid, Date.now() >>> 0);
      this._dispatchOut(outLen, pid);
      this.dirty = true;
      this._persistState();
    }
    try { ws.close(1000, "Closed"); } catch { /* ignore */ }
  }

  async webSocketError(ws) {
    await this.webSocketClose(ws);
  }

  async alarm() {
    this._alarmAtMs = 0;
    const now = Date.now() >>> 0;
    const liveSockets = this._pruneGhosts(now);
    if (liveSockets === 0) {
      this.wasm.mp_init_room(1, 0, now);
      this.ctx.storage.sql.exec("DELETE FROM room_meta WHERE id = 1");
      this.dirty = false;
    } else {
      const tickLen = this.wasm.mp_tick(now);
      if (tickLen > 0) {
        this._dispatchOut(tickLen, 255);
        this.dirty = true;
      }
      this._persistState();
      await this._scheduleNextAlarm();
    }
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = getCorsHeaders(request, env);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    if (url.pathname === "/health") {
      return Response.json(
        {
          ok: true,
          service: "vanguard-field-mp",
          engine: "rust-wasm",
          storage: "sqlite-durable-object-hibernation",
          freeTierOptimized: true,
          maxPlayersPerRoom: Number(env.MAX_PLAYERS_PER_ROOM || 8),
          maxSpectatorsPerRoom: 8,
          tickRateHz: Number(env.TICK_RATE_HZ || 15),
          version: "7.3.1"
        },
        { headers: cors }
      );
    }

    if (url.pathname.startsWith("/rooms/")) {
      const code = sanitizeRoomCode(url.pathname.slice("/rooms/".length));
      if (!code) {
        return Response.json({ ok: false, error: "Invalid room code" }, { status: 400, headers: cors });
      }
      const stub = env.MATCH_ROOMS.getByName(code);
      const res = await stub.fetch(request);
      const headers = new Headers(res.headers);
      for (const [k, v] of Object.entries(cors)) headers.set(k, v);
      return new Response(res.body, { status: res.status, headers });
    }

    if (url.pathname.startsWith("/ws/")) {
      const code = sanitizeRoomCode(url.pathname.slice("/ws/".length));
      if (!code) {
        return new Response("Invalid room code", { status: 400, headers: cors });
      }
      const stub = env.MATCH_ROOMS.getByName(code);
      return stub.fetch(request);
    }

    return Response.json(
      { ok: false, error: "Not found", endpoints: ["/health", "/rooms/:code", "/ws/:code"] },
      { status: 404, headers: cors }
    );
  }
};
