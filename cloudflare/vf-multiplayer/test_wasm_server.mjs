import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const __dir = path.dirname(fileURLToPath(import.meta.url));
const wasmBytes = fs.readFileSync(path.join(__dir, 'src/vf_mp_server.wasm'));
const { instance } = await WebAssembly.instantiate(wasmBytes, {});
const ex = instance.exports;
const mem = ex.memory;

const inPtr = ex.mp_get_in_buf_ptr();
const outPtr = ex.mp_get_out_buf_ptr();
const statePtr = ex.mp_get_state_buf_ptr();

function send(pid, bytes, nowMs) {
  new Uint8Array(mem.buffer, inPtr, bytes.length).set(bytes);
  const len = ex.mp_handle_message(pid, bytes.length, nowMs);
  return parseEnvelopes(len);
}

function parseEnvelopes(outLen) {
  const out = new Uint8Array(mem.buffer, outPtr, outLen);
  const frames = [];
  let off = 0;
  while (off + 4 <= outLen) {
    const targetMode = out[off];
    const targetPid = out[off + 1];
    const plen = out[off + 2] | (out[off + 3] << 8);
    off += 4;
    frames.push({
      targetMode,
      targetPid,
      payload: out.slice(off, off + plen)
    });
    off += plen;
  }
  return frames;
}

function encodeJoin(w1, w2, name, skin = 0) {
  const nb = new TextEncoder().encode(name);
  const b = new Uint8Array(5 + nb.length);
  b[0] = 0x01; b[1] = w1; b[2] = w2; b[3] = skin; b[4] = nb.length;
  b.set(nb, 5);
  return b;
}

function encodeState(seq, x, y, z, yaw, pitch, w, flags, ms) {
  const buf = new ArrayBuffer(19);
  const dv = new DataView(buf);
  dv.setUint8(0, 0x02);
  dv.setUint16(1, seq, true);
  dv.setInt16(3, Math.round(x * 100), true);
  dv.setInt16(5, Math.round(y * 100), true);
  dv.setInt16(7, Math.round(z * 100), true);
  dv.setInt16(9, Math.round(yaw * 1000), true);
  dv.setInt16(11, Math.round(pitch * 1000), true);
  dv.setUint8(13, w);
  dv.setUint8(14, flags);
  dv.setUint32(15, ms, true);
  return new Uint8Array(buf);
}

function encodeHit(target, weapon, hs, distM, seq) {
  const buf = new ArrayBuffer(8);
  const dv = new DataView(buf);
  dv.setUint8(0, 0x03);
  dv.setUint8(1, target);
  dv.setUint8(2, weapon);
  dv.setUint8(3, hs ? 1 : 0);
  dv.setUint16(4, Math.round(distM * 100), true);
  dv.setUint16(6, seq, true);
  return new Uint8Array(buf);
}

// 1. Init TDM room on de_polvo (mapId = 0)
ex.mp_init_room(1, 0, 1000);
const p0 = ex.mp_connect_slot(0, 1000);
const p1 = ex.mp_connect_slot(0, 1000);
const sp = ex.mp_connect_slot(1, 1000);
assert.equal(p0, 0);
assert.equal(p1, 1);
assert.ok(sp >= 8, `Expected spectator slot >= 8, got ${sp}`);
assert.equal(ex.mp_player_count(), 2);
assert.equal(ex.mp_spectator_count(), 1);

// 2. Join combatants & spectator; verify OP_WELCOME + OP_PLAYER_INFO
const f0 = send(p0, encodeJoin(0, 1, 'MaxiDev', 4), 1050);
assert.ok(f0.some((f) => f.targetMode === 1 && f.targetPid === p0 && f.payload[0] === 0x81), 'Expected S2C_WELCOME for p0');
assert.ok(f0.some((f) => f.targetMode === 0 && f.payload[0] === 0x8A), 'Expected OP_PLAYER_INFO broadcast');

const f1 = send(p1, encodeJoin(3, 7, 'Rival', 7), 1100);
assert.ok(f1.some((f) => f.payload[0] === 0x81), 'Expected S2C_WELCOME for p1');
assert.ok(f1.some((f) => f.payload[0] === 0x86 && f.payload[1] === 2), 'Expected match phase PLAYING (2)');
assert.ok(f1.some((f) => f.targetMode === 1 && f.targetPid === p1 && f.payload[0] === 0x8A && f.payload[1] === p0), 'Expected existing OP_PLAYER_INFO sent to p1');

const fSp = send(sp, encodeJoin(0, 1, 'Watcher', 0), 1150);
const wSp = fSp.find((f) => f.payload[0] === 0x81);
assert.ok(wSp && wSp.payload[2] === 255, 'Expected spectator team=255');
assert.ok(fSp.some((f) => f.payload[0] === 0x82), 'Expected immediate snapshot for spectator');

// 3. Test room info bit-packing
const info = ex.mp_get_room_info() >>> 0;
assert.equal(info & 0xff, 1, 'mode TDM=1');
assert.equal((info >>> 8) & 0xff, 0, 'mapId=0');
assert.equal((info >>> 16) & 0xff, 2, 'phase PLAYING=2');

// 4. Test sustained speed-hack gets clamped by leaky bucket (after 250ms respawn lock)
for (let step = 1; step <= 10; step++) {
  const t = 1400 + step * 66;
  send(p0, encodeState(step, -5.5 + step * 2.0, 0.0, -57.0, 0.0, 0.0, 0, 1 | 2, t), t);
}
const tickFrames = parseEnvelopes(ex.mp_tick(2200));
const snap = tickFrames.find((f) => f.payload[0] === 0x82);
assert.ok(snap, 'Expected S2C_SNAPSHOT at 15 Hz interval');
const dvSnap = new DataView(snap.payload.buffer, snap.payload.byteOffset, snap.payload.byteLength);
const p0x = dvSnap.getInt16(8, true) * 0.01;
assert.ok(p0x < 5.0, `Expected leaky-bucket clamp < 5.0, got ${p0x}`);
const p0Flags = snap.payload[20];
assert.ok((p0Flags & 2) !== 0, 'Expected crouch flag preserved in snapshot');

// 5. Verify ghost pruning
const pruneLen = ex.mp_prune_slots((1 << p0) | (1 << sp), 2500);
assert.ok(pruneLen > 0, 'Expected EV_LEFT from ghost prune');
assert.equal(ex.mp_player_count(), 1);
assert.equal(ex.mp_spectator_count(), 1);

// 6. Verify FFA kill + automatic tick respawn + needs_short_alarm
ex.mp_init_room(0, 1, 5000);
const q0 = ex.mp_connect_slot(0, 5000);
const q1 = ex.mp_connect_slot(0, 5000);
send(q0, encodeJoin(3, 1, 'Alpha'), 5050);
send(q1, encodeJoin(0, 1, 'Bravo'), 5060);
// Walk players close at legal speed (de_helado spawns at z=-45 and z=+48)
for (let step = 1; step <= 130; step++) {
  const t = 5400 + step * 400;
  send(q0, encodeState(step, -4.5, 0.0, Math.min(0.0, -45.0 + step * 0.8), 0.0, 0.0, 3, 1, t), t);
  send(q1, encodeState(step, -4.5, 0.0, Math.max(2.0, 48.0 - step * 0.8), 0.0, 0.0, 0, 1, t), t);
}
const hitFrames = send(q0, encodeHit(q1, 3, true, 2.0, 1), 60000);
assert.ok(hitFrames.some((f) => f.payload[0] === 0x83), 'Expected S2C_DAMAGE');
assert.ok(hitFrames.some((f) => f.payload[0] === 0x84), 'Expected S2C_KILL');
assert.equal(ex.mp_needs_short_alarm(), 1, 'Expected short alarm while FFA player waits respawn');
const autoResp = parseEnvelopes(ex.mp_tick(63200));
assert.ok(autoResp.some((f) => f.payload[0] === 0x85 && f.payload[1] === 3 && f.payload[2] === q1), 'Expected EV_RESPAWN from tick');

// 7. Verify hibernation export / import round-trip (VF73, preserves names + spectators)
const stLen = ex.mp_export_state();
assert.ok(stLen >= 14 + 16 * 38, `Expected VF73 state blob, got ${stLen}`);
const saved = new Uint8Array(mem.buffer, statePtr, stLen).slice();
ex.mp_init_room(1, 9, 80000);
new Uint8Array(mem.buffer, statePtr, saved.byteLength).set(saved);
assert.equal(ex.mp_import_state(saved.byteLength, 80000), 1, 'Expected mp_import_state success');
assert.equal(ex.mp_player_count(), 2, 'Expected 2 restored players');

// 8. Verify UTF-8 Spanish chat broadcast & cooldown
const chatBytes = new TextEncoder().encode('Hola equipo, vamos a sitio A!');
const chatPkt = new Uint8Array(2 + chatBytes.length);
chatPkt[0] = 0x07;
chatPkt[1] = chatBytes.length;
chatPkt.set(chatBytes, 2);
const chatFrames = send(q0, chatPkt, 82000);
const chatMsg = chatFrames.find((f) => f.payload[0] === 0x89);
assert.ok(chatMsg, 'Expected S2C_CHAT_MSG broadcast');
const cNameLen = chatMsg.payload[3];
const cMsgLen = chatMsg.payload[4 + cNameLen];
const cText = new TextDecoder().decode(chatMsg.payload.subarray(5 + cNameLen, 5 + cNameLen + cMsgLen));
assert.equal(cText, 'Hola equipo, vamos a sitio A!', 'Expected exact UTF-8 chat text');

console.log(`WASM_MP_SERVER_V73_TEST_PASS (wasm=${wasmBytes.byteLength}B, stateBlob=${stLen}B)`);
