import * as THREE from 'three';

// ============================================================================
// MODULO 3 & 7: COLISIONES, ENTIDADES (BOTS, AVATARES ONLINE) Y GRANADAS v2.0
// ============================================================================

// ----------------------------------------------------------------------------
// SOLVER ANTI-TRASPASO DE COLISIONES SOLIDAS (Zero-GC)
// ----------------------------------------------------------------------------
export function resolveSolidCollisions(body, radius, halfHeight, solidBoxes, bounds, extraBoxes = null, stepHeight = 0.14) {
  let collided = false;
  const pos = body.position;
  const vel = body.velocity;
  const len = solidBoxes ? solidBoxes.length : 0;
  const eLen = extraBoxes ? extraBoxes.length : 0;
  const totalLen = len + eLen;

  for (let pass = 0; pass < 2; pass++) {
    let hitPass = false;
    const bodyBottom = pos.y - halfHeight;
    const bodyTop = pos.y + halfHeight;

    for (let i = 0; i < totalLen; i++) {
      const box = i < len ? solidBoxes[i] : extraBoxes[i - len];
      if (!box || box.isRamp) continue;
      if (bodyTop <= box.minY + 0.08 || bodyBottom >= box.maxY - stepHeight) continue;

      const cx = pos.x < box.minX ? box.minX : (pos.x > box.maxX ? box.maxX : pos.x);
      const cz = pos.z < box.minZ ? box.minZ : (pos.z > box.maxZ ? box.maxZ : pos.z);
      const dx = pos.x - cx;
      const dz = pos.z - cz;
      const distSq = dx * dx + dz * dz;
      if (distSq >= radius * radius) continue;

      let nx = 0, nz = 0, pen = 0;
      if (distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        nx = dx / dist;
        nz = dz / dist;
        pen = radius - dist;
      } else {
        const dL = pos.x - box.minX;
        const dR = box.maxX - pos.x;
        const dF = pos.z - box.minZ;
        const dB = box.maxZ - pos.z;
        const m = Math.min(dL, dR, dF, dB);
        if (m === dL) { nx = -1; pen = dL + radius; }
        else if (m === dR) { nx = 1; pen = dR + radius; }
        else if (m === dF) { nz = -1; pen = dF + radius; }
        else { nz = 1; pen = dB + radius; }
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

    if (bounds > 0) {
      const limit = bounds - radius;
      if (pos.x > limit) { pos.x = limit; if (vel && vel.x > 0) vel.x = 0; collided = true; }
      else if (pos.x < -limit) { pos.x = -limit; if (vel && vel.x < 0) vel.x = 0; collided = true; }
      if (pos.z > limit) { pos.z = limit; if (vel && vel.z > 0) vel.z = 0; collided = true; }
      else if (pos.z < -limit) { pos.z = -limit; if (vel && vel.z < 0) vel.z = 0; collided = true; }
    }
    if (!hitPass) break;
  }

  if (body.previousPosition) {
    body.previousPosition.x = pos.x;
    body.previousPosition.z = pos.z;
  }
  return collided;
}

// ----------------------------------------------------------------------------
// Zero-allocation AABB slab raycast against map.solidBoxes (ignores ramps)
// ----------------------------------------------------------------------------
export function _raySolidBoxesDist(ox, oy, oz, dx, dy, dz, maxDist, solidBoxes) {
  let closest = maxDist;
  const len = solidBoxes ? solidBoxes.length : 0;
  for (let i = 0; i < len; i++) {
    const b = solidBoxes[i];
    if (b.isRamp) continue;

    let tmin = 0, tmax = closest;

    if (Math.abs(dx) < 1e-8) {
      if (ox < b.minX || ox > b.maxX) continue;
    } else {
      const inv = 1 / dx;
      let t1 = (b.minX - ox) * inv;
      let t2 = (b.maxX - ox) * inv;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) continue;
    }

    if (Math.abs(dy) < 1e-8) {
      if (oy < b.minY || oy > b.maxY) continue;
    } else {
      const inv = 1 / dy;
      let t1 = (b.minY - oy) * inv;
      let t2 = (b.maxY - oy) * inv;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) continue;
    }

    if (Math.abs(dz) < 1e-8) {
      if (oz < b.minZ || oz > b.maxZ) continue;
    } else {
      const inv = 1 / dz;
      let t1 = (b.minZ - oz) * inv;
      let t2 = (b.maxZ - oz) * inv;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) continue;
    }

    if (tmin >= 0 && tmin < closest) closest = tmin;
  }
  return closest;
}

