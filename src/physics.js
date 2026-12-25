// ============================================================================
// VANGUARD FIELD V7.2 — TypeScript + Rust/WASM Physics & Raycast Bridge
// Zero-GC 4-pass cylinder-vs-AABB solver with substepping and strict bounds.
// ============================================================================
let _wasm = null;
let _wasmReady = false;
let _wasmInitPromise = null;
let _boxBufView = null;
let _outBufView = null;
let _maxWasmBoxes = 0;
let _syncedBoxesRef = null;
let _syncedBoxCount = 0;
function _refreshViews() {
    if (!_wasm)
        return;
    const buf = _wasm.memory.buffer;
    _boxBufView = new Float32Array(buf, _wasm.get_box_buf_ptr(), _maxWasmBoxes * 6);
    _outBufView = new Float32Array(buf, _wasm.get_out_buf_ptr(), 8);
}
export function isWasmPhysicsReady() {
    return _wasmReady && _wasm !== null;
}
export function initWasmPhysics(url = './src/wasm/vf_physics.wasm') {
    if (_wasmInitPromise)
        return _wasmInitPromise;
    _wasmInitPromise = (async () => {
        if (typeof WebAssembly === 'undefined')
            return false;
        try {
            let result = null;
            if (typeof WebAssembly.instantiateStreaming === 'function') {
                try {
                    result = await WebAssembly.instantiateStreaming(fetch(url), {});
                }
                catch {
                    const resp = await fetch(url);
                    if (!resp.ok)
                        return false;
                    const bytes = await resp.arrayBuffer();
                    result = await WebAssembly.instantiate(bytes, {});
                }
            }
            else {
                const resp = await fetch(url);
                if (!resp.ok)
                    return false;
                const bytes = await resp.arrayBuffer();
                result = await WebAssembly.instantiate(bytes, {});
            }
            _wasm = result.instance.exports;
            _maxWasmBoxes = _wasm.get_max_boxes();
            _refreshViews();
            _wasmReady = true;
            if (_syncedBoxesRef)
                syncWasmSolidBoxes(_syncedBoxesRef);
            return true;
        }
        catch {
            _wasmReady = false;
            return false;
        }
    })();
    return _wasmInitPromise;
}
export function syncWasmSolidBoxes(solidBoxes) {
    _syncedBoxesRef = solidBoxes;
    if (!_wasmReady || !_wasm || !solidBoxes) {
        _syncedBoxCount = 0;
        return 0;
    }
    if (!_boxBufView || _boxBufView.buffer !== _wasm.memory.buffer)
        _refreshViews();
    if (!_boxBufView)
        return 0;
    let written = 0;
    const limit = Math.min(solidBoxes.length, _maxWasmBoxes);
    for (let i = 0; i < solidBoxes.length && written < limit; i++) {
        const b = solidBoxes[i];
        if (!b || b.isRamp)
            continue;
        const base = written * 6;
        _boxBufView[base] = b.minX;
        _boxBufView[base + 1] = b.maxX;
        _boxBufView[base + 2] = b.minY;
        _boxBufView[base + 3] = b.maxY;
        _boxBufView[base + 4] = b.minZ;
        _boxBufView[base + 5] = b.maxZ;
        written++;
    }
    _wasm.set_box_count(written);
    _syncedBoxCount = written;
    return written;
}
function _applyBoundsClamp(pos, vel, radius, minX, maxX, minZ, maxZ) {
    let hit = false;
    const limMinX = minX + radius;
    const limMaxX = maxX - radius;
    const limMinZ = minZ + radius;
    const limMaxZ = maxZ - radius;
    if (pos.x > limMaxX) {
        pos.x = limMaxX;
        if (vel && vel.x > 0)
            vel.x = 0;
        hit = true;
    }
    else if (pos.x < limMinX) {
        pos.x = limMinX;
        if (vel && vel.x < 0)
            vel.x = 0;
        hit = true;
    }
    if (pos.z > limMaxZ) {
        pos.z = limMaxZ;
        if (vel && vel.z > 0)
            vel.z = 0;
        hit = true;
    }
    else if (pos.z < limMinZ) {
        pos.z = limMinZ;
        if (vel && vel.z < 0)
            vel.z = 0;
        hit = true;
    }
    return hit;
}
function _resolveSinglePass(pos, vel, radius, halfHeight, solidBoxes, extraBoxes, stepHeight, useBounds, minX, maxX, minZ, maxZ) {
    if (_wasmReady && _wasm && extraBoxes === null && solidBoxes === _syncedBoxesRef && _syncedBoxCount > 0) {
        if (!_outBufView || _outBufView.buffer !== _wasm.memory.buffer)
            _refreshViews();
        const hit = _wasm.resolve_solid_collisions(pos.x, pos.y, pos.z, vel ? vel.x : 0, vel ? vel.z : 0, radius, halfHeight, stepHeight, minX, maxX, minZ, maxZ, useBounds ? 1 : 0);
        if (_outBufView) {
            pos.x = _outBufView[0];
            pos.z = _outBufView[1];
            if (vel) {
                vel.x = _outBufView[2];
                vel.z = _outBufView[3];
            }
        }
        return hit !== 0;
    }
    let collided = false;
    const len = solidBoxes ? solidBoxes.length : 0;
    const eLen = extraBoxes ? extraBoxes.length : 0;
    const totalLen = len + eLen;
    const rSq = radius * radius;
    const bodyBottom = pos.y - halfHeight;
    const bodyTop = pos.y + halfHeight;
    for (let pass = 0; pass < 4; pass++) {
        let hitPass = false;
        for (let i = 0; i < totalLen; i++) {
            const box = i < len ? solidBoxes[i] : extraBoxes[i - len];
            if (!box || box.isRamp)
                continue;
            if (bodyTop <= box.minY + 0.08 || bodyBottom >= box.maxY - stepHeight)
                continue;
            const cx = pos.x < box.minX ? box.minX : (pos.x > box.maxX ? box.maxX : pos.x);
            const cz = pos.z < box.minZ ? box.minZ : (pos.z > box.maxZ ? box.maxZ : pos.z);
            const dx = pos.x - cx;
            const dz = pos.z - cz;
            const distSq = dx * dx + dz * dz;
            if (distSq >= rSq)
                continue;
            let nx = 0, nz = 0, pen = 0;
            if (distSq > 1e-8) {
                const dist = Math.sqrt(distSq);
                nx = dx / dist;
                nz = dz / dist;
                pen = radius - dist;
            }
            else {
                const dL = pos.x - box.minX;
                const dR = box.maxX - pos.x;
                const dF = pos.z - box.minZ;
                const dB = box.maxZ - pos.z;
                const m = Math.min(dL, dR, dF, dB);
                if (m === dL) {
                    nx = -1;
                    pen = dL + radius;
                }
                else if (m === dR) {
                    nx = 1;
                    pen = dR + radius;
                }
                else if (m === dF) {
                    nz = -1;
                    pen = dF + radius;
                }
                else {
                    nz = 1;
                    pen = dB + radius;
                }
            }
            pos.x += nx * (pen + 0.001);
            pos.z += nz * (pen + 0.001);
            if (vel) {
                const vn = vel.x * nx + vel.z * nz;
                if (vn < 0) {
                    vel.x -= vn * nx;
                    vel.z -= vn * nz;
                }
            }
            hitPass = true;
            collided = true;
        }
        if (useBounds && _applyBoundsClamp(pos, vel, radius, minX, maxX, minZ, maxZ)) {
            collided = true;
        }
        if (!hitPass)
            break;
    }
    return collided;
}
// ----------------------------------------------------------------------------
// 4-PASS SOLVER WITH SUBSTEPPING & POST-COLLISION SEALED BOUNDS CLAMP (Zero-GC)
// ----------------------------------------------------------------------------
export function resolveSolidCollisions(body, radius, halfHeight, solidBoxes, bounds, extraBoxes = null, stepHeight = 0.14, clampRect = null) {
    const pos = body.position;
    const vel = body.velocity;
    const useBounds = Boolean(clampRect || bounds > 0);
    const minX = clampRect ? clampRect.minX : -bounds;
    const maxX = clampRect ? clampRect.maxX : bounds;
    const minZ = clampRect ? clampRect.minZ : -bounds;
    const maxZ = clampRect ? clampRect.maxZ : bounds;
    let collided = false;
    const prev = body.previousPosition;
    if (prev) {
        const moveDx = pos.x - prev.x;
        const moveDz = pos.z - prev.z;
        const moveDist = Math.hypot(moveDx, moveDz);
        if (moveDist > 0.20 && moveDist < 4.5) {
            const steps = Math.min(4, Math.ceil(moveDist / 0.18));
            const startX = prev.x;
            const startZ = prev.z;
            for (let s = 1; s <= steps; s++) {
                const t = s / steps;
                pos.x = startX + moveDx * t;
                pos.z = startZ + moveDz * t;
                if (_resolveSinglePass(pos, vel, radius, halfHeight, solidBoxes, extraBoxes, stepHeight, useBounds, minX, maxX, minZ, maxZ)) {
                    collided = true;
                    // Re-anchor remaining sweep from resolved position so we slide instead of tunneling
                    if (s < steps) {
                        const remDx = (startX + moveDx) - pos.x;
                        const remDz = (startZ + moveDz) - pos.z;
                        if (Math.hypot(remDx, remDz) < 0.02)
                            break;
                    }
                }
            }
        }
        else {
            collided = _resolveSinglePass(pos, vel, radius, halfHeight, solidBoxes, extraBoxes, stepHeight, useBounds, minX, maxX, minZ, maxZ);
        }
        prev.x = pos.x;
        prev.z = pos.z;
    }
    else {
        collided = _resolveSinglePass(pos, vel, radius, halfHeight, solidBoxes, extraBoxes, stepHeight, useBounds, minX, maxX, minZ, maxZ);
    }
    // Final hard safety clamp so nothing can ever escape sealed bounds
    if (useBounds && _applyBoundsClamp(pos, vel, radius, minX, maxX, minZ, maxZ)) {
        collided = true;
    }
    return collided;
}
// ----------------------------------------------------------------------------
// Zero-allocation AABB slab raycast (Rust WASM accelerated when full map synced)
// ----------------------------------------------------------------------------
export function _raySolidBoxesDist(ox, oy, oz, dx, dy, dz, maxDist, solidBoxes) {
    if (_wasmReady && _wasm && solidBoxes === _syncedBoxesRef && _syncedBoxCount > 0) {
        return _wasm.ray_solid_boxes_dist(ox, oy, oz, dx, dy, dz, maxDist);
    }
    let closest = maxDist;
    const len = solidBoxes ? solidBoxes.length : 0;
    for (let i = 0; i < len; i++) {
        const b = solidBoxes[i];
        if (b.isRamp)
            continue;
        let tmin = 0, tmax = closest;
        if (Math.abs(dx) < 1e-8) {
            if (ox < b.minX || ox > b.maxX)
                continue;
        }
        else {
            const inv = 1 / dx;
            let t1 = (b.minX - ox) * inv;
            let t2 = (b.maxX - ox) * inv;
            if (t1 > t2) {
                const tmp = t1;
                t1 = t2;
                t2 = tmp;
            }
            if (t1 > tmin)
                tmin = t1;
            if (t2 < tmax)
                tmax = t2;
            if (tmin > tmax)
                continue;
        }
        if (Math.abs(dy) < 1e-8) {
            if (oy < b.minY || oy > b.maxY)
                continue;
        }
        else {
            const inv = 1 / dy;
            let t1 = (b.minY - oy) * inv;
            let t2 = (b.maxY - oy) * inv;
            if (t1 > t2) {
                const tmp = t1;
                t1 = t2;
                t2 = tmp;
            }
            if (t1 > tmin)
                tmin = t1;
            if (t2 < tmax)
                tmax = t2;
            if (tmin > tmax)
                continue;
        }
        if (Math.abs(dz) < 1e-8) {
            if (oz < b.minZ || oz > b.maxZ)
                continue;
        }
        else {
            const inv = 1 / dz;
            let t1 = (b.minZ - oz) * inv;
            let t2 = (b.maxZ - oz) * inv;
            if (t1 > t2) {
                const tmp = t1;
                t1 = t2;
                t2 = tmp;
            }
            if (t1 > tmin)
                tmin = t1;
            if (t2 < tmax)
                tmax = t2;
            if (tmin > tmax)
                continue;
        }
        if (tmin >= 0 && tmin < closest)
            closest = tmin;
    }
    return closest;
}
export function _rayWalkWidthClear(ox, gy, oz, tx, tz, solidBoxes, shoulderHalf = 0.42) {
    if (_wasmReady && _wasm && solidBoxes === _syncedBoxesRef && _syncedBoxCount > 0) {
        return _wasm.ray_walk_width_clear(ox, gy, oz, tx, tz, shoulderHalf) !== 0;
    }
    const dx = tx - ox;
    const dz = tz - oz;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.25)
        return true;
    const inv = 1 / dist;
    const nx = dx * inv;
    const nz = dz * inv;
    const px = -nz;
    const pz = nx;
    const rayY = gy + 0.65;
    const maxD = dist - 0.32;
    if (maxD <= 0.05)
        return true;
    if (_raySolidBoxesDist(ox, rayY, oz, nx, 0, nz, maxD, solidBoxes) < maxD)
        return false;
    if (_raySolidBoxesDist(ox + px * shoulderHalf, rayY, oz + pz * shoulderHalf, nx, 0, nz, maxD, solidBoxes) < maxD)
        return false;
    if (_raySolidBoxesDist(ox - px * shoulderHalf, rayY, oz - pz * shoulderHalf, nx, 0, nz, maxD, solidBoxes) < maxD)
        return false;
    return true;
}
