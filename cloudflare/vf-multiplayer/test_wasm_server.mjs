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

function encodeJoin(w1, w2, name) {
  const nb = new TextEncoder().encode(name);
  const b = new Uint8Array(5 + nb.length);
  b[0] = 0x01; b[1] = w1; b[2] = w2; b[3] = 0; b[4] = nb.length;
  b.set(nb, 5);
  return b;
}

function encodeState(seq, x, y, z, yaw, pitch, w, ms) {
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
  dv.setUint8(14, 1);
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
const p0 = ex.mp_player_connect(1000);
const p1 = ex.mp_player_connect(1000);
assert.equal(p0, 0);
assert.equal(p1, 1);
assert.equal(ex.mp_player_count(), 2);

// 2. Join both players & verify S2C_WELCOME
const f0 = send(p0, encodeJoin(0, 1, 'MaxiDev'), 1050);
assert.ok(f0.some((f) => f.targetMode === 1 && f.targetPid === p0 && f.payload[0] === 0x81), 'Expected S2C_WELCOME for p0');
const f1 = send(p1, encodeJoin(3, 7, 'Rival'), 1100);
assert.ok(f1.some((f) => f.payload[0] === 0x81), 'Expected S2C_WELCOME for p1');
assert.ok(f1.some((f) => f.payload[0] === 0x86 && f.payload[1] === 2), 'Expected match phase PLAYING (2)');

// 3. Test speed-hack teleport gets clamped by Rust anti-cheat
send(p0, encodeState(1, 90.0, 0.0, -90.0, 0.0, 0.0, 0, 1200), 1200);
const tickFrames = parseEnvelopes(ex.mp_tick(1300));
const snap = tickFrames.find((f) => f.payload[0] === 0x82);
assert.ok(snap, 'Expected S2C_SNAPSHOT at 15 Hz interval');
const dvSnap = new DataView(snap.payload.buffer, snap.payload.byteOffset, snap.payload.byteLength);
const p0x = dvSnap.getInt16(8, true) * 0.01;
const p0z = dvSnap.getInt16(12, true) * 0.01;
assert.ok(Math.abs(p0x) < 62.5 && Math.abs(p0z) < 66.2, `Expected clamped inside de_polvo, got (${p0x}, ${p0z})`);

// 4. Move p0 and p1 close & fire lethal SR-90 headshot (authoritative damage = 198)
send(p0, encodeState(2, 0.0, 0.0, 0.0, 0.0, 0.0, 3, 2500), 2500);
send(p1, encodeState(2, 0.0, 0.0, 0.0, 0.0, 0.0, 0, 2500), 2500);
// Re-init fresh position via multiple legal steps? Wait: distance between spawns is ~120m, so verify state export/import + close combat with fresh room
ex.mp_init_room(1, 1, 5000);
const q0 = ex.mp_player_connect(5000);
const q1 = ex.mp_player_connect(5000);
send(q0, encodeJoin(3, 1, 'Alpha'), 5050);
send(q1, encodeJoin(0, 1, 'Bravo'), 5060);
// Step players toward center at legal speed over simulated timestamps
for (let step = 1; step <= 60; step++) {
  const t = 5100 + step * 1000;
  send(q0, encodeState(step, 0.0, 0.0, Math.min(0.0, -48.2 + step * 1.0), 0.0, 0.0, 3, t), t);
  send(q1, encodeState(step, 0.0, 0.0, Math.max(2.0, 48.2 - step * 1.0), 0.0, 0.0, 0, t), t);
}
const hitFrames = send(q0, encodeHit(q1, 3, true, 2.0, 1), 70000);
assert.ok(hitFrames.some((f) => f.payload[0] === 0x83), 'Expected S2C_DAMAGE');
const killFrame = hitFrames.find((f) => f.payload[0] === 0x84);
assert.ok(killFrame, 'Expected S2C_KILL');
assert.equal(killFrame.payload[5], 1, 'Expected Blue score = 1');

// 5. Verify hibernation export / import round-trip
const stLen = ex.mp_export_state();
assert.ok(stLen >= 174, `Expected compact state blob, got ${stLen}`);
const saved = new Uint8Array(mem.buffer, statePtr, stLen).slice();
ex.mp_init_room(0, 9, 80000);
new Uint8Array(mem.buffer, statePtr, saved.byteLength).set(saved);
assert.equal(ex.mp_import_state(saved.byteLength), 1, 'Expected mp_import_state success');
assert.equal(ex.mp_player_count(), 2, 'Expected 2 restored players');

// 6. Verify UTF-8 Spanish chat broadcast & cooldown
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

console.log(`WASM_MP_SERVER_TEST_PASS (wasm=${wasmBytes.byteLength}B, stateBlob=${stLen}B)`);
