import * as THREE from 'three';
import { _raySolidBoxesDist } from './physics.js';
import { getBotAssets, Bot } from './bots.js';
import { createThrowableModel } from './props_throwables.js';

// ----------------------------------------------------------------------------
// MULTI-TYPE THROWABLE SYSTEM (Frag M67 / Navidad, Humo M18, Molotov)
// ----------------------------------------------------------------------------
export class GrenadeSystem {
  constructor(game) {
    this.game = game;
    this._active = [];
    this._pools = { frag: [], frag_xmas: [], smoke: [], molotov: [] };
    this._smokeZones = [];
    this._fireZones = [];
    this.gravity = -19.5;
    this.radius = 0.145;
    this.blastRadius = 7.5;
    this.maxDamage = 110;
    this.fuseTime = 2.1;

    // Shared pooled materials/geometries for smoke puffs & Molotov flames
    this._smokePuffGeo = new THREE.DodecahedronGeometry(0.95, 0);
    this._smokePuffMatBase = new THREE.MeshLambertMaterial({
      color: 0xd0d8d4, transparent: true, opacity: 0.62, depthWrite: false
    });
    this._fireRingGeo = new THREE.RingGeometry(0.35, 3.85, 24);
    this._fireRingGeo.rotateX(-Math.PI * 0.5);
    this._fireRingMat = new THREE.MeshBasicMaterial({
      color: 0xff5a12, transparent: true, opacity: 0.38, depthWrite: false, side: THREE.DoubleSide
    });
    this._fireConeGeo = new THREE.ConeGeometry(0.36, 1.15, 6);
    this._fireConeOuterMat = new THREE.MeshBasicMaterial({ color: 0xff5e14, transparent: true, opacity: 0.78, depthWrite: false });
    this._fireConeInnerMat = new THREE.MeshBasicMaterial({ color: 0xffc83d, transparent: true, opacity: 0.88, depthWrite: false });

    // Reusable zero-GC 3D grenade trajectory preview
    this._trajMaxPts = 32;
    this._trajPositions = new Float32Array(this._trajMaxPts * 3);
    this._trajLine = null;
    this._trajRing = null;
  }

  _ensureTrajectoryVisual() {
    if (this._trajLine) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this._trajPositions, 3));
    geo.setDrawRange(0, 0);
    const mat = new THREE.LineBasicMaterial({
      color: 0xd8ccb4,
      transparent: true,
      opacity: 0.68,
      depthWrite: false
    });
    this._trajLine = new THREE.Line(geo, mat);
    this._trajLine.frustumCulled = false;
    this._trajLine.visible = false;
    this._trajLine.renderOrder = 4;

    const ringGeo = new THREE.RingGeometry(0.18, 0.31, 24);
    ringGeo.rotateX(-Math.PI * 0.5);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xd8b46a,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this._trajRing = new THREE.Mesh(ringGeo, ringMat);
    this._trajRing.visible = false;
    this._trajRing.renderOrder = 4;

    this.game.scene.add(this._trajLine);
    this.game.scene.add(this._trajRing);
  }

  updateTrajectoryPreview(origin, dir, speed = 17.5) {
    if (!origin || !dir) return false;
    this._ensureTrajectoryVisual();
    const ox = origin.x !== undefined ? origin.x : origin[0];
    const oy = origin.y !== undefined ? origin.y : origin[1];
    const oz = origin.z !== undefined ? origin.z : origin[2];
    const dx = dir.x !== undefined ? dir.x : dir[0];
    const dy = dir.y !== undefined ? dir.y : dir[1];
    const dz = dir.z !== undefined ? dir.z : dir[2];
    const dLen = Math.hypot(dx, dy, dz) || 1;

    let px = ox, py = oy, pz = oz;
    let vx = (dx / dLen) * speed;
    let vy = (dy / dLen) * speed + 3.2;
    let vz = (dz / dLen) * speed;

    const mapRef = this.game.map;
    const solidBoxes = mapRef ? mapRef.solidBoxes : null;
    const stepDt = 0.055;
    const pos = this._trajPositions;
    let count = 0;
    pos[count * 3] = px; pos[count * 3 + 1] = py; pos[count * 3 + 2] = pz;
    count++;

    let hitX = px, hitY = py, hitZ = pz;
    for (let i = 1; i < this._trajMaxPts; i++) {
      vy += this.gravity * stepDt;
      const nx = px + vx * stepDt;
      const ny = py + vy * stepDt;
      const nz = pz + vz * stepDt;

      // Check solid wall ray segment
      if (solidBoxes) {
        const sdx = nx - px, sdy = ny - py, sdz = nz - pz;
        const segLen = Math.hypot(sdx, sdy, sdz);
        if (segLen > 0.001) {
          const hitD = _raySolidBoxesDist(px, py, pz, sdx / segLen, sdy / segLen, sdz / segLen, segLen, solidBoxes);
          if (hitD < segLen) {
            const t = Math.max(0, hitD / segLen);
            hitX = px + sdx * t;
            hitY = py + sdy * t;
            hitZ = pz + sdz * t;
            pos[count * 3] = hitX; pos[count * 3 + 1] = hitY; pos[count * 3 + 2] = hitZ;
            count++;
            break;
          }
        }
      }

      // Check ground / ramp surface
      const gy = (mapRef && mapRef.getGroundHeight) ? mapRef.getGroundHeight(nx, nz, Math.max(py, ny) + 0.3) : 0;
      if (ny <= gy + this.radius) {
        const denom = py - ny;
        const t = denom > 0.001 ? Math.max(0, Math.min(1, (py - (gy + this.radius)) / denom)) : 1;
        hitX = px + (nx - px) * t;
        hitY = gy + 0.04;
        hitZ = pz + (nz - pz) * t;
        pos[count * 3] = hitX; pos[count * 3 + 1] = hitY; pos[count * 3 + 2] = hitZ;
        count++;
        break;
      }

      px = nx; py = ny; pz = nz;
      hitX = px; hitY = py; hitZ = pz;
      pos[count * 3] = px; pos[count * 3 + 1] = py; pos[count * 3 + 2] = pz;
      count++;
    }

    const geo = this._trajLine.geometry;
    geo.setDrawRange(0, count);
    geo.attributes.position.needsUpdate = true;
    this._trajLine.visible = count >= 2;
    this._trajRing.position.set(hitX, hitY + 0.03, hitZ);
    this._trajRing.visible = count >= 2;
    return true;
  }

  hideTrajectoryPreview() {
    if (this._trajLine) this._trajLine.visible = false;
    if (this._trajRing) this._trajRing.visible = false;
  }

  detonateInHand(origin, owner, type = 'frag', isXmas = false) {
    if (!origin) return;
    const safeType = (type === 'smoke' || type === 'molotov') ? type : 'frag';
    const gObj = {
      type: safeType,
      isXmas: Boolean(safeType === 'frag' && isXmas),
      pos: new THREE.Vector3(origin.x, origin.y, origin.z),
      owner,
      isRemote: false,
      inHand: true
    };
    this._detonate(gObj);
  }

  get count() {
    return this._active.length;
  }

  _poolKey(type, isXmas) {
    if (type === 'smoke') return 'smoke';
    if (type === 'molotov') return 'molotov';
    return isXmas ? 'frag_xmas' : 'frag';
  }

  _acquireMesh(type = 'frag', isXmas = false) {
    const key = this._poolKey(type, isXmas);
    const pool = this._pools[key];
    if (pool && pool.length > 0) return pool.pop();
    if (typeof createThrowableModel === 'function') {
      const m = createThrowableModel(type, isXmas ? 'navidad' : 'default', 0.30);
      m.userData._poolKey = key;
      return m;
    }
    const { g, m } = getBotAssets();
    const grp = new THREE.Group();
    grp.add(new THREE.Mesh(g.grenBody, m.grenOlive));
    grp.userData._poolKey = key;
    return grp;
  }

  _releaseMesh(mesh) {
    if (!mesh) return;
    mesh.visible = false;
    this.game.scene.remove(mesh);
    const key = mesh.userData._poolKey || 'frag';
    if (this._pools[key]) this._pools[key].push(mesh);
  }

  throwGrenade(origin, dir, speed = 17, owner = null, isRemote = false, type = 'frag', grenadeSkin = 'default', fuseOverride = null) {
    if (!origin || !dir) return null;
    const safeType = (type === 'smoke' || type === 'molotov') ? type : 'frag';
    const isXmas = safeType === 'frag' && grenadeSkin === 'navidad';
    const mesh = this._acquireMesh(safeType, isXmas);
    if (mesh.userData && mesh.userData.setArmed) mesh.userData.setArmed(1);

    const ox = origin.x !== undefined ? origin.x : origin[0];
    const oy = origin.y !== undefined ? origin.y : origin[1];
    const oz = origin.z !== undefined ? origin.z : origin[2];
    const dx = dir.x !== undefined ? dir.x : dir[0];
    const dy = dir.y !== undefined ? dir.y : dir[1];
    const dz = dir.z !== undefined ? dir.z : dir[2];
    const dLen = Math.hypot(dx, dy, dz) || 1;

    const fuse = (typeof fuseOverride === 'number' && Number.isFinite(fuseOverride))
      ? Math.max(0.05, fuseOverride)
      : (safeType === 'smoke' ? 1.45 : (safeType === 'molotov' ? 2.8 : this.fuseTime));
    const gObj = {
      type: safeType,
      isXmas,
      mesh,
      pos: new THREE.Vector3(ox, oy, oz),
      vel: new THREE.Vector3((dx / dLen) * speed, (dy / dLen) * speed + 3.2, (dz / dLen) * speed),
      spinX: safeType === 'molotov' ? 8.2 : (6.8 + Math.random() * 3.8),
      spinY: (Math.random() - 0.5) * 4.5,
      spinZ: (Math.random() - 0.5) * 7.5,
      fuse,
      age: 0,
      owner,
      isRemote: Boolean(isRemote),
      bounces: 0,
      trailTimer: 0
    };

    mesh.position.copy(gObj.pos);
    mesh.rotation.set(0, 0, 0);
    mesh.visible = true;
    this.game.scene.add(mesh);
    this._active.push(gObj);

    if (this.game.audio && typeof this.game.audio.playGrenadeThrow === 'function' && !isRemote) {
      this.game.audio.playGrenadeThrow();
    }
    return gObj;
  }

  _spawnSmokeZone(pos) {
    const grp = new THREE.Group();
    const gy = (this.game.map && this.game.map.getGroundHeight) ? this.game.map.getGroundHeight(pos.x, pos.z) : 0;
    const basePos = new THREE.Vector3(pos.x, Math.max(pos.y, gy + 0.15), pos.z);
    grp.position.copy(basePos);

    const puffs = [];
    const puffCount = 12;
    for (let i = 0; i < puffCount; i++) {
      const ang = (i / puffCount) * Math.PI * 2 + Math.random() * 0.4;
      const dist = i < 4 ? Math.random() * 1.1 : (1.5 + Math.random() * 2.2);
      const mat = this._smokePuffMatBase.clone();
      mat.color.setHex(i % 2 === 0 ? 0xd8e0dc : 0x8fa899);
      const mesh = new THREE.Mesh(this._smokePuffGeo, mat);
      const tx = Math.cos(ang) * dist;
      const ty = 0.75 + (i < 4 ? 1.5 + Math.random() * 0.8 : Math.random() * 1.45);
      const tz = Math.sin(ang) * dist;
      mesh.position.set(tx * 0.25, 0.3, tz * 0.25);
      mesh.scale.setScalar(0.35);
      grp.add(mesh);
      puffs.push({ mesh, mat, tx, ty, tz, baseScale: 1.55 + Math.random() * 0.85, phase: Math.random() * 6.28 });
    }
    this.game.scene.add(grp);
    this._smokeZones.push({ group: grp, pos: basePos, radius: 5.8, age: 0, duration: 11.0, puffs });

    if (this.game.audio && typeof this.game.audio.playSmokeDeploy === 'function') {
      this.game.audio.playSmokeDeploy(basePos);
    }
  }

  _spawnFireZone(pos, owner) {
    const grp = new THREE.Group();
    const gy = (this.game.map && this.game.map.getGroundHeight) ? this.game.map.getGroundHeight(pos.x, pos.z) : 0;
    const basePos = new THREE.Vector3(pos.x, gy + 0.04, pos.z);
    grp.position.copy(basePos);

    const ring = new THREE.Mesh(this._fireRingGeo, this._fireRingMat.clone());
    ring.scale.setScalar(0.25);
    grp.add(ring);

    const flames = [];
    const flameCount = 14;
    for (let i = 0; i < flameCount; i++) {
      const ang = (i / flameCount) * Math.PI * 2 + Math.random() * 0.35;
      const dist = i < 4 ? Math.random() * 0.95 : (1.1 + Math.random() * 2.25);
      const fm = new THREE.Mesh(this._fireConeGeo, i % 3 === 0 ? this._fireConeInnerMat : this._fireConeOuterMat);
      fm.position.set(Math.cos(ang) * dist, 0.45, Math.sin(ang) * dist);
      fm.scale.set(0.7 + Math.random() * 0.7, 0.65 + Math.random() * 0.95, 0.7 + Math.random() * 0.7);
      grp.add(fm);
      flames.push({ mesh: fm, phase: Math.random() * 6.28, baseSy: fm.scale.y });
    }
    this.game.scene.add(grp);
    this._fireZones.push({ group: grp, ring, flames, pos: basePos, radius: 4.0, age: 0, duration: 7.5, tickTimer: 0.1, owner });

    if (this.game.audio && typeof this.game.audio.playMolotovBreak === 'function') {
      this.game.audio.playMolotovBreak(basePos);
    }
    if (this.game.vfx && typeof this.game.vfx.spawnSmoke === 'function') {
      for (let i = 0; i < 6; i++) {
        this.game.vfx.spawnSmoke(new THREE.Vector3(basePos.x + (Math.random() - 0.5) * 2.2, basePos.y + 0.4, basePos.z + (Math.random() - 0.5) * 2.2), 2.2);
      }
    }
  }

  isObscuredBySmoke(ax, ay, az, bx, by, bz) {
    if (this._smokeZones.length === 0) return false;
    const abx = bx - ax, aby = by - ay, abz = bz - az;
    const abLenSq = abx * abx + aby * aby + abz * abz;
    if (abLenSq < 1e-4) return false;
    for (let i = 0; i < this._smokeZones.length; i++) {
      const sz = this._smokeZones[i];
      if (sz.age < 0.4 || sz.age > sz.duration - 1.2) continue;
      const cx = sz.pos.x, cy = sz.pos.y + 1.4, cz = sz.pos.z;
      const t = Math.max(0, Math.min(1, ((cx - ax) * abx + (cy - ay) * aby + (cz - az) * abz) / abLenSq));
      const px = ax + abx * t - cx;
      const py = ay + aby * t - cy;
      const pz = az + abz * t - cz;
      const effR = sz.radius * 0.78;
      if (px * px + py * py + pz * pz < effR * effR) return true;
    }
    return false;
  }

  isPointInSmoke(x, y, z) {
    for (let i = 0; i < this._smokeZones.length; i++) {
      const sz = this._smokeZones[i];
      if (sz.age < 0.35 || sz.age > sz.duration - 1.0) continue;
      const dx = x - sz.pos.x, dz = z - sz.pos.z, dy = y - (sz.pos.y + 1.2);
      if (dx * dx + dz * dz < sz.radius * sz.radius * 0.72 && Math.abs(dy) < 2.6) return true;
    }
    return false;
  }

  _detonate(gObj) {
    const pos = gObj.pos;
    const player = this.game.player;
    if (gObj.type === 'smoke') {
      this._spawnSmokeZone(pos);
      if (gObj.inHand && gObj.owner === player && player && player.alive) {
        if (typeof player.addCameraShake === 'function') player.addCameraShake(0.45);
        if (typeof player.damage === 'function') player.damage(15, pos, 'Granada Humo', 'HUMO', false);
      }
      return;
    }
    if (gObj.type === 'molotov') {
      this._spawnFireZone(pos, gObj.owner);
      if (gObj.inHand && gObj.owner === player && player && player.alive) {
        if (typeof player.addCameraShake === 'function') player.addCameraShake(0.45);
        if (typeof player.damage === 'function') player.damage(35, pos, 'Molotov', 'FUEGO', false);
      }
      return;
    }

    const solidBoxes = this.game.map ? this.game.map.solidBoxes : null;
    const rMax = this.blastRadius;

    if (this.game.vfx && typeof this.game.vfx.spawnExplosion === 'function') {
      this.game.vfx.spawnExplosion(pos, gObj.isXmas);
    }
    if (this.game.audio) {
      if (gObj.isXmas && typeof this.game.audio.playFrostExplosion === 'function') this.game.audio.playFrostExplosion(pos);
      else if (typeof this.game.audio.playExplosion === 'function') this.game.audio.playExplosion(pos);
    }

    const calcDamage = (tx, ty, tz) => {
      const dx = tx - pos.x, dy = ty - pos.y, dz = tz - pos.z;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (dist >= rMax) return 0;
      if (solidBoxes && dist > 0.35) {
        const inv = 1 / dist;
        const hitDist = _raySolidBoxesDist(pos.x, pos.y + 0.15, pos.z, dx * inv, dy * inv, dz * inv, dist - 0.18, solidBoxes);
        if (hitDist < dist - 0.22) return 0;
      }
      return Math.round(this.maxDamage * (1 - dist / rMax));
    };

    if (player && player.body) {
      const pPos = player.body.position;
      const pDist = Math.hypot(pPos.x - pos.x, pPos.y - pos.y, pPos.z - pos.z);
      if (pDist < rMax * 2.2 && typeof player.addCameraShake === 'function') {
        const shake = Math.pow(1 - pDist / (rMax * 2.2), 1.5) * 0.85;
        if (shake > 0.02) player.addCameraShake(shake);
      }
      if (player.alive && !gObj.isRemote) {
        let applied;
        if (gObj.inHand && gObj.owner === player) {
          applied = Math.round(this.maxDamage * 0.80);
        } else {
          const pDmg = calcDamage(pPos.x, pPos.y, pPos.z);
          applied = gObj.owner === player ? Math.round(pDmg * 0.5) : pDmg;
        }
        if (applied > 0 && typeof player.damage === 'function') {
          player.damage(applied, pos, gObj.isXmas ? 'Granada Navidad' : 'Granada', gObj.isXmas ? 'HIELO' : 'FRAG', false);
        }
      }
    }

    const bots = this.game.bots;
    if (bots && !gObj.isRemote) {
      const mode = this.game.match ? this.game.match.mode : 'ffa';
      for (let i = 0; i < bots.length; i++) {
        const b = bots[i];
        if (!b.alive) continue;
        if (gObj.owner === player && (mode === 'tdm' || mode === 'waves') && b.team === 'ally') continue;
        const bDmg = calcDamage(b.pos.x, b.pos.y + 0.35, b.pos.z);
        if (bDmg > 0) {
          const killed = b.takeDamage(bDmg, gObj.owner || player, false);
          if (gObj.owner === player && this.game.hud && typeof this.game.hud.showHitmarker === 'function') {
            this.game.hud.showHitmarker(killed ? 'kill' : 'normal');
          }
          if (gObj.owner === player && this.game.audio) {
            if (killed && typeof this.game.audio.playKill === 'function') this.game.audio.playKill(false);
            else if (typeof this.game.audio.playHit === 'function') this.game.audio.playHit(false);
          }
        }
      }
    }
  }

  _updateZones(dt) {
    const elapsed = this.game.elapsedTime || 0;
    // Update Smoke zones
    for (let i = this._smokeZones.length - 1; i >= 0; i--) {
      const sz = this._smokeZones[i];
      sz.age += dt;
      if (sz.age >= sz.duration) {
        this.game.scene.remove(sz.group);
        for (let k = 0; k < sz.puffs.length; k++) sz.puffs[k].mat.dispose();
        this._smokeZones.splice(i, 1);
        continue;
      }
      const grow = Math.min(1, sz.age / 1.4);
      const fadeOut = sz.age > sz.duration - 2.0 ? Math.max(0, (sz.duration - sz.age) / 2.0) : 1.0;
      const eased = 1 - Math.pow(1 - grow, 2.2);
      for (let k = 0; k < sz.puffs.length; k++) {
        const pf = sz.puffs[k];
        const drift = Math.sin(elapsed * 0.9 + pf.phase) * 0.28;
        pf.mesh.position.set(pf.tx * eased + drift, pf.ty * (0.4 + 0.6 * eased) + Math.cos(elapsed * 0.7 + pf.phase) * 0.14, pf.tz * eased);
        pf.mesh.scale.setScalar(pf.baseScale * (0.35 + 0.65 * eased) * (0.94 + Math.sin(elapsed * 1.1 + pf.phase) * 0.06));
        pf.mat.opacity = 0.64 * Math.min(1, sz.age / 0.35) * fadeOut;
      }
    }

    // Update Molotov fire zones
    const player = this.game.player;
    const bots = this.game.bots || [];
    const mode = this.game.match ? this.game.match.mode : 'ffa';
    for (let i = this._fireZones.length - 1; i >= 0; i--) {
      const fz = this._fireZones[i];
      fz.age += dt;
      if (fz.age >= fz.duration) {
        this.game.scene.remove(fz.group);
        if (fz.ring.material) fz.ring.material.dispose();
        this._fireZones.splice(i, 1);
        continue;
      }
      const spread = Math.min(1, fz.age / 0.35);
      const fadeOut = fz.age > fz.duration - 1.4 ? Math.max(0, (fz.duration - fz.age) / 1.4) : 1.0;
      fz.ring.scale.setScalar(0.25 + 0.78 * spread);
      fz.ring.material.opacity = 0.38 * fadeOut * (0.86 + Math.sin(elapsed * 12 + i) * 0.14);
      for (let k = 0; k < fz.flames.length; k++) {
        const fl = fz.flames[k];
        fl.mesh.scale.y = fl.baseSy * fadeOut * (0.72 + Math.sin(elapsed * 15 + fl.phase) * 0.32);
        fl.mesh.rotation.y = elapsed * 1.8 + fl.phase;
      }
      fz.tickTimer -= dt;
      if (fz.tickTimer <= 0) {
        fz.tickTimer = 0.45;
        const rSq = fz.radius * fz.radius;
        if (player && player.alive && player.body) {
          const dx = player.body.position.x - fz.pos.x, dz = player.body.position.z - fz.pos.z;
          if (dx * dx + dz * dz < rSq && Math.abs(player.body.position.y - fz.pos.y) < 2.2) {
            player.damage(5, fz.pos, 'Molotov', 'FUEGO', false);
          }
        }
        for (let bIdx = 0; bIdx < bots.length; bIdx++) {
          const b = bots[bIdx];
          if (!b.alive) continue;
          if (fz.owner === player && (mode === 'tdm' || mode === 'waves') && b.team === 'ally') continue;
          const dx = b.pos.x - fz.pos.x, dz = b.pos.z - fz.pos.z;
          if (dx * dx + dz * dz < rSq && Math.abs(b.pos.y - fz.pos.y) < 2.2) {
            const killed = b.takeDamage(9, fz.owner || player, false);
            if (fz.owner === player && this.game.hud && typeof this.game.hud.showHitmarker === 'function') {
              this.game.hud.showHitmarker(killed ? 'kill' : 'normal');
            }
            if (fz.owner === player && this.game.audio) {
              if (killed && typeof this.game.audio.playKill === 'function') this.game.audio.playKill(false);
              else if (typeof this.game.audio.playHit === 'function') this.game.audio.playHit(false);
            }
          }
        }
      }
    }
  }

  update(dt) {
    this._updateZones(dt);
    if (this._active.length === 0) return;

    const mapRef = this.game.map;
    const solidBoxes = mapRef ? mapRef.solidBoxes : null;
    const bounds = mapRef && mapRef.bounds ? mapRef.bounds : 29;
    const bLen = solidBoxes ? solidBoxes.length : 0;
    const bots = this.game.bots || [];
    const elapsed = this.game.elapsedTime || 0;
    const subSteps = 2;
    const hDt = dt / subSteps;

    for (let i = this._active.length - 1; i >= 0; i--) {
      const gObj = this._active[i];
      gObj.age += dt;
      gObj.fuse -= dt;

      if (gObj.fuse <= 0) {
        this._detonate(gObj);
        this._releaseMesh(gObj.mesh);
        this._active.splice(i, 1);
        continue;
      }

      let impactSpd = 0;
      let hitSurface = false;
      let shatterNow = false;

      for (let s = 0; s < subSteps; s++) {
        gObj.vel.y += this.gravity * hDt;
        gObj.pos.x += gObj.vel.x * hDt;
        gObj.pos.y += gObj.vel.y * hDt;
        gObj.pos.z += gObj.vel.z * hDt;

        // Ground & elevated platform/ramp collision
        const groundH = (mapRef && mapRef.getGroundHeight) ? mapRef.getGroundHeight(gObj.pos.x, gObj.pos.z) : 0;
        const floorY = groundH + this.radius;
        if (gObj.pos.y < floorY) {
          gObj.pos.y = floorY;
          if (gObj.vel.y < 0) {
            impactSpd = Math.max(impactSpd, -gObj.vel.y);
            gObj.vel.y = -gObj.vel.y * 0.42;
            gObj.vel.x *= 0.72;
            gObj.vel.z *= 0.72;
            if (Math.abs(gObj.vel.y) < 0.45) gObj.vel.y = 0;
            hitSurface = true;
          }
        }
        if (gObj.pos.y <= floorY + 0.018) {
          const drag = Math.exp(-3.4 * hDt);
          gObj.vel.x *= drag;
          gObj.vel.z *= drag;
          gObj.spinX *= drag;
          gObj.spinZ *= drag;
        }

        // Bounds reflection
        const limit = bounds - this.radius;
        if (gObj.pos.x > limit) { gObj.pos.x = limit; impactSpd = Math.max(impactSpd, Math.abs(gObj.vel.x)); gObj.vel.x = -gObj.vel.x * 0.48; hitSurface = true; }
        else if (gObj.pos.x < -limit) { gObj.pos.x = -limit; impactSpd = Math.max(impactSpd, Math.abs(gObj.vel.x)); gObj.vel.x = -gObj.vel.x * 0.48; hitSurface = true; }
        if (gObj.pos.z > limit) { gObj.pos.z = limit; impactSpd = Math.max(impactSpd, Math.abs(gObj.vel.z)); gObj.vel.z = -gObj.vel.z * 0.48; hitSurface = true; }
        else if (gObj.pos.z < -limit) { gObj.pos.z = -limit; impactSpd = Math.max(impactSpd, Math.abs(gObj.vel.z)); gObj.vel.z = -gObj.vel.z * 0.48; hitSurface = true; }

        // Solid cover boxes & wooden crates
        for (let j = 0; j < bLen; j++) {
          const box = solidBoxes[j];
          if (box.isRamp) continue;
          const cx = gObj.pos.x < box.minX ? box.minX : (gObj.pos.x > box.maxX ? box.maxX : gObj.pos.x);
          const cy = gObj.pos.y < box.minY ? box.minY : (gObj.pos.y > box.maxY ? box.maxY : gObj.pos.y);
          const cz = gObj.pos.z < box.minZ ? box.minZ : (gObj.pos.z > box.maxZ ? box.maxZ : gObj.pos.z);
          const dx = gObj.pos.x - cx, dy = gObj.pos.y - cy, dz = gObj.pos.z - cz;
          const dSq = dx * dx + dy * dy + dz * dz;
          if (dSq >= this.radius * this.radius || dSq < 1e-8) continue;

          const dist = Math.sqrt(dSq);
          const nx = dx / dist, ny = dy / dist, nz = dz / dist;
          const pen = this.radius - dist;
          gObj.pos.x += nx * pen; gObj.pos.y += ny * pen; gObj.pos.z += nz * pen;

          const vn = gObj.vel.x * nx + gObj.vel.y * ny + gObj.vel.z * nz;
          if (vn < 0) {
            impactSpd = Math.max(impactSpd, -vn);
            gObj.vel.x -= 1.48 * vn * nx;
            gObj.vel.y -= 1.48 * vn * ny;
            gObj.vel.z -= 1.48 * vn * nz;
            gObj.vel.multiplyScalar(0.84);
            hitSurface = true;
          }
        }

        // Bot cylinder collision (bonk or instant Molotov shatter)
        if (gObj.age > 0.14) {
          for (let bIdx = 0; bIdx < bots.length; bIdx++) {
            const b = bots[bIdx];
            if (!b.alive) continue;
            const by0 = (b.groundY !== undefined ? b.groundY : Math.max(0, (b.pos.y || 0) - 0.9)), by1 = by0 + (b.halfHeight ? b.halfHeight * 2 : 1.80);
            if (gObj.pos.y < by0 - 0.1 || gObj.pos.y > by1 + 0.15) continue;
            const dx = gObj.pos.x - b.pos.x, dz = gObj.pos.z - b.pos.z;
            const hitR = (b.radius || 0.42) + this.radius;
            const dSq = dx * dx + dz * dz;
            if (dSq < hitR * hitR && dSq > 1e-6) {
              const d = Math.sqrt(dSq);
              const nx = dx / d, nz = dz / d;
              gObj.pos.x = b.pos.x + nx * hitR;
              gObj.pos.z = b.pos.z + nz * hitR;
              const vn = gObj.vel.x * nx + gObj.vel.z * nz;
              if (vn < 0) { gObj.vel.x -= 1.45 * vn * nx; gObj.vel.z -= 1.45 * vn * nz; gObj.vel.multiplyScalar(0.75); }
              if (gObj.owner === this.game.player && gObj.bounces === 0) {
                b.takeDamage(12, gObj.owner, false);
                if (this.game.hud && this.game.hud.showHitmarker) this.game.hud.showHitmarker('normal');
              }
              hitSurface = true;
              impactSpd = Math.max(impactSpd, 4.0);
              if (gObj.type === 'molotov') { shatterNow = true; break; }
            }
          }
        }

        if (gObj.type === 'molotov' && hitSurface) { shatterNow = true; break; }
      }

      if (shatterNow) {
        this._detonate(gObj);
        this._releaseMesh(gObj.mesh);
        this._active.splice(i, 1);
        continue;
      }

      if (hitSurface && impactSpd > 1.2 && gObj.bounces < 6) {
        gObj.bounces++;
        if (this.game.audio && typeof this.game.audio.playGrenadeBounce === 'function') {
          this.game.audio.playGrenadeBounce(Math.min(1, impactSpd / 11), gObj.pos);
        }
      }

      // Visual animation + frost trail
      gObj.mesh.position.copy(gObj.pos);
      gObj.mesh.rotation.x += gObj.spinX * dt;
      gObj.mesh.rotation.y += gObj.spinY * dt;
      gObj.mesh.rotation.z += gObj.spinZ * dt;
      if (gObj.mesh.userData && typeof gObj.mesh.userData.update === 'function') {
        gObj.mesh.userData.update(elapsed);
      }
      if (gObj.isXmas && this.game.vfx && typeof this.game.vfx.spawnFrostTrail === 'function') {
        gObj.trailTimer -= dt;
        if (gObj.trailTimer <= 0) {
          gObj.trailTimer = 0.04;
          this.game.vfx.spawnFrostTrail(gObj.pos, 2);
        }
      }
    }
  }

  clear() {
    this.hideTrajectoryPreview();
    for (let i = 0; i < this._active.length; i++) {
      this._releaseMesh(this._active[i].mesh);
    }
    this._active.length = 0;
    for (let i = 0; i < this._smokeZones.length; i++) {
      this.game.scene.remove(this._smokeZones[i].group);
      this._smokeZones[i].puffs.forEach((p) => p.mat.dispose());
    }
    this._smokeZones.length = 0;
    for (let i = 0; i < this._fireZones.length; i++) {
      this.game.scene.remove(this._fireZones[i].group);
      if (this._fireZones[i].ring.material) this._fireZones[i].ring.material.dispose();
    }
    this._fireZones.length = 0;
  }
}
