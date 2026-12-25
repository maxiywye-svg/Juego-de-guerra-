import * as THREE from 'three';

export class VFXManager {
  constructor(scene) {
    this.scene = scene;

    // 1. Tracers batched (max 36) con colores por vertice y fade
    this.maxTracers = 36;
    this._tracerArr = new Float32Array(this.maxTracers * 6);
    this._tracerColArr = new Float32Array(this.maxTracers * 6);
    this._tracerBaseRgb = new Float32Array(this.maxTracers * 3);
    this._tracerLife = new Float32Array(this.maxTracers);
    this._tracerMaxLife = new Float32Array(this.maxTracers);
    this._tracerCursor = 0;

    this._tracerAttr = new THREE.BufferAttribute(this._tracerArr, 3);
    this._tracerAttr.setUsage(THREE.DynamicDrawUsage);
    this._tracerColAttr = new THREE.BufferAttribute(this._tracerColArr, 3);
    this._tracerColAttr.setUsage(THREE.DynamicDrawUsage);

    const tGeo = new THREE.BufferGeometry();
    tGeo.setAttribute('position', this._tracerAttr);
    tGeo.setAttribute('color', this._tracerColAttr);
    this.lineMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.90,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this._tracerLines = new THREE.LineSegments(tGeo, this.lineMat);
    this._tracerLines.frustumCulled = false;
    this.scene.add(this._tracerLines);

    // 2. Chispas de impacto instanciadas (max 48 pared + 48 impacto)
    this.maxSparks = 48;
    const sparkGeo = new THREE.BoxGeometry(0.055, 0.055, 0.055);
    this._wallMesh = new THREE.InstancedMesh(sparkGeo, new THREE.MeshBasicMaterial({ color: 0xe8d098 }), this.maxSparks);
    this._hitMesh = new THREE.InstancedMesh(sparkGeo, new THREE.MeshBasicMaterial({ color: 0xc44536 }), this.maxSparks);
    this._wallMesh.frustumCulled = false;
    this._hitMesh.frustumCulled = false;
    this._wallMesh.count = 0;
    this._hitMesh.count = 0;
    this.scene.add(this._wallMesh, this._hitMesh);
    this._wallSparks = this._makeSparkArray(this.maxSparks);
    this._hitSparks = this._makeSparkArray(this.maxSparks);
    this._wallCursor = 0;
    this._hitCursor = 0;

    // 3. Agujeros de bala / decals de impacto en pared (max 48)
    this.maxDecals = 48;
    const decalCanvas = document.createElement('canvas');
    decalCanvas.width = 64; decalCanvas.height = 64;
    const dCtx = decalCanvas.getContext('2d');
    dCtx.clearRect(0, 0, 64, 64);
    const dGrad = dCtx.createRadialGradient(32, 32, 2, 32, 32, 28);
    dGrad.addColorStop(0, 'rgba(12,12,10,0.95)');
    dGrad.addColorStop(0.32, 'rgba(34,32,28,0.82)');
    dGrad.addColorStop(0.62, 'rgba(92,86,74,0.34)');
    dGrad.addColorStop(1, 'rgba(92,86,74,0)');
    dCtx.fillStyle = dGrad;
    dCtx.beginPath(); dCtx.arc(32, 32, 28, 0, Math.PI * 2); dCtx.fill();
    const decalTex = new THREE.CanvasTexture(decalCanvas);
    decalTex.colorSpace = THREE.SRGBColorSpace;
    const decalGeo = new THREE.PlaneGeometry(0.18, 0.18);
    const decalMat = new THREE.MeshBasicMaterial({
      map: decalTex, transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2
    });
    this._decalMesh = new THREE.InstancedMesh(decalGeo, decalMat, this.maxDecals);
    this._decalMesh.frustumCulled = false;
    this._decalMesh.count = 0;
    this.scene.add(this._decalMesh);
    this._decalCursor = 0;
    this._decalCount = 0;

    // 4. Casquillos 3D bottleneck de laton / escopeta (max 36, 1 draw call)
    this.maxShells = 36;
    const shellProfile = [
      new THREE.Vector2(0.0, -0.028),
      new THREE.Vector2(0.014, -0.028),
      new THREE.Vector2(0.014, -0.024),
      new THREE.Vector2(0.0105, -0.022),
      new THREE.Vector2(0.0122, -0.018),
      new THREE.Vector2(0.0116, 0.008),
      new THREE.Vector2(0.0076, 0.018),
      new THREE.Vector2(0.0072, 0.028),
      new THREE.Vector2(0.0052, 0.028),
      new THREE.Vector2(0.0052, 0.018)
    ];
    const shellGeo = new THREE.LatheGeometry(shellProfile, 8);
    shellGeo.rotateZ(Math.PI * 0.5);
    const shellMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      emissive: 0x3a280a,
      emissiveIntensity: 0.45
    });
    this._shellMesh = new THREE.InstancedMesh(shellGeo, shellMat, this.maxShells);
    this._shellMesh.frustumCulled = false;
    this._shellMesh.count = 0;
    this._shells = new Array(this.maxShells);
    const initCol = new THREE.Color(0xe8c468);
    for (let i = 0; i < this.maxShells; i++) {
      this._shells[i] = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, rvx: 0, rvy: 0, rvz: 0, life: 0, color: 0xe8c468, scale: 1 };
      this._shellMesh.setColorAt(i, initCol);
    }
    if (this._shellMesh.instanceColor) this._shellMesh.instanceColor.needsUpdate = true;
    this.scene.add(this._shellMesh);
    this._shellCursor = 0;

    // 5. Nubes suaves de humo billboard orientadas a camara (max 48, 1 draw call)
    this.maxSmoke = 48;
    const smokeCanvas = document.createElement('canvas');
    smokeCanvas.width = 128; smokeCanvas.height = 128;
    const smCtx = smokeCanvas.getContext('2d');
    smCtx.clearRect(0, 0, 128, 128);
    const lobes = [
      [64, 64, 54, 0.42],
      [48, 56, 38, 0.34],
      [79, 54, 36, 0.30],
      [56, 78, 36, 0.28],
      [76, 74, 34, 0.26]
    ];
    for (let i = 0; i < lobes.length; i++) {
      const [lx, ly, lr, la] = lobes[i];
      const sg = smCtx.createRadialGradient(lx, ly, 2, lx, ly, lr);
      sg.addColorStop(0, `rgba(255,255,255,${la})`);
      sg.addColorStop(0.48, `rgba(242,244,246,${(la * 0.58).toFixed(3)})`);
      sg.addColorStop(1, 'rgba(235,238,242,0)');
      smCtx.fillStyle = sg;
      smCtx.beginPath();
      smCtx.arc(lx, ly, lr, 0, Math.PI * 2);
      smCtx.fill();
    }
    const smokeTex = new THREE.CanvasTexture(smokeCanvas);
    smokeTex.colorSpace = THREE.SRGBColorSpace;
    const smokeGeo = new THREE.PlaneGeometry(0.24, 0.24);
    const smokeMat = new THREE.MeshBasicMaterial({
      map: smokeTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this._smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, this.maxSmoke);
    this._smokeMesh.frustumCulled = false;
    this._smokeMesh.count = 0;
    const initSmokeCol = new THREE.Color(0xc6cdd4);
    this._smokes = new Array(this.maxSmoke);
    for (let i = 0; i < this.maxSmoke; i++) {
      this._smokes[i] = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rot: 0, vrot: 0, scale: 1, grow: 1.5, life: 0, maxLife: 0.5, warm: 0 };
      this._smokeMesh.setColorAt(i, initSmokeCol);
    }
    if (this._smokeMesh.instanceColor) this._smokeMesh.instanceColor.needsUpdate = true;
    this.scene.add(this._smokeMesh);
    this._smokeCursor = 0;

    // 6. Onda expansiva y luz flash de explosion de granada
    this._shockwaveMat = new THREE.MeshBasicMaterial({
      color: 0xffc670, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
    });
    this._shockwaveMesh = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), this._shockwaveMat);
    this._shockwaveMesh.visible = false;
    this.scene.add(this._shockwaveMesh);
    this._shockTimer = 0;
    this._shockDuration = 0.42;

    this._explosionLight = new THREE.PointLight(0xffa042, 0, 18, 1.8);
    this.scene.add(this._explosionLight);

    // 7. Estela de nieve / hielo pooled para Granada Navidad (1 draw call)
    this.maxFrost = 48;
    const frostGeo = new THREE.OctahedronGeometry(0.058, 0);
    const frostMat = new THREE.MeshBasicMaterial({
      color: 0xbdeeff, transparent: true, opacity: 0.85, depthWrite: false
    });
    this._frostMesh = new THREE.InstancedMesh(frostGeo, frostMat, this.maxFrost);
    this._frostMesh.frustumCulled = false;
    this._frostMesh.count = 0;
    this._frosts = new Array(this.maxFrost);
    for (let i = 0; i < this.maxFrost; i++) {
      this._frosts[i] = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, rx: 0, life: 0, maxLife: 0.9, scale: 1 };
    }
    this.scene.add(this._frostMesh);
    this._frostCursor = 0;

    // Temporales pre-alocados (cero GC)
    this._dummyMat = new THREE.Matrix4();
    this._tmpPos = new THREE.Vector3();
    this._tmpQuat = new THREE.Quaternion();
    this._tmpQuat2 = new THREE.Quaternion();
    this._tmpEuler = new THREE.Euler();
    this._tmpScale = new THREE.Vector3();
    this._tmpColor = new THREE.Color();
    this._smokeWarmCol = new THREE.Color(0xf5e2c4);
    this._smokeCoolCol = new THREE.Color(0xc6ced6);
    this._upVec = new THREE.Vector3(0, 0, 1);
    this._tmpNormal = new THREE.Vector3();
    this._useDynamicLights = true;
    this._tracersActive = false;
    this._wallSparksActive = false;
    this._hitSparksActive = false;
    this._shellsActive = false;
    this._smokesActive = false;
    this._frostsActive = false;
  }

  setDynamicLights(enabled) {
    this._useDynamicLights = Boolean(enabled);
    if (!this._explosionLight) return;
    if (this._useDynamicLights) {
      if (this._explosionLight.parent !== this.scene) this.scene.add(this._explosionLight);
    } else {
      this._explosionLight.intensity = 0;
      if (this._explosionLight.parent) this._explosionLight.parent.remove(this._explosionLight);
    }
  }

  _makeSparkArray(n) {
    const arr = new Array(n);
    for (let i = 0; i < n; i++) arr[i] = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.28 };
    return arr;
  }

  spawnTracer(from, to, colorHex = 0xf4cf84) {
    const idx = this._tracerCursor;
    this._tracerCursor = (idx + 1) % this.maxTracers;
    const o = idx * 6;
    const a = this._tracerArr;
    a[o] = from.x; a[o + 1] = from.y; a[o + 2] = from.z;
    a[o + 3] = to.x; a[o + 4] = to.y; a[o + 5] = to.z;

    this._tmpColor.setHex(colorHex);
    const bo = idx * 3;
    this._tracerBaseRgb[bo] = this._tmpColor.r;
    this._tracerBaseRgb[bo + 1] = this._tmpColor.g;
    this._tracerBaseRgb[bo + 2] = this._tmpColor.b;

    const c = this._tracerColArr;
    c[o] = this._tmpColor.r * 0.4; c[o + 1] = this._tmpColor.g * 0.4; c[o + 2] = this._tmpColor.b * 0.4;
    c[o + 3] = this._tmpColor.r; c[o + 4] = this._tmpColor.g; c[o + 5] = this._tmpColor.b;

    this._tracerLife[idx] = 0.068;
    this._tracerMaxLife[idx] = 0.068;
    this._tracerAttr.needsUpdate = true;
    this._tracerColAttr.needsUpdate = true;
    this._tracersActive = true;
  }

  spawnImpact(pos, isFlesh = false, scale = 1, normal = null) {
    const count = Math.max(2, Math.round(5 * scale));
    const pool = isFlesh ? this._hitSparks : this._wallSparks;
    let cur = isFlesh ? this._hitCursor : this._wallCursor;
    const n = this.maxSparks;
    const nx = normal ? normal.x : 0;
    const ny = normal ? normal.y : 1;
    const nz = normal ? normal.z : 0;

    for (let i = 0; i < count; i++) {
      const s = pool[cur];
      cur = (cur + 1) % n;
      s.x = pos.x; s.y = pos.y; s.z = pos.z;
      s.vx = (Math.random() - 0.5) * 5.2 + nx * 2.8;
      s.vy = 1.2 + Math.random() * 3.4 + ny * 1.4;
      s.vz = (Math.random() - 0.5) * 5.2 + nz * 2.8;
      s.life = 0.28 + Math.random() * 0.12;
      s.maxLife = s.life;
    }
    if (isFlesh) { this._hitCursor = cur; this._hitSparksActive = true; }
    else { this._wallCursor = cur; this._wallSparksActive = true; }

    // Decal de impacto de bala en superficies solidas
    if (!isFlesh && normal) {
      this._tmpNormal.set(normal.x, normal.y, normal.z).normalize();
      this._tmpPos.set(
        pos.x + this._tmpNormal.x * 0.015,
        pos.y + this._tmpNormal.y * 0.015,
        pos.z + this._tmpNormal.z * 0.015
      );
      this._tmpQuat.setFromUnitVectors(this._upVec, this._tmpNormal);
      const ds = (0.75 + Math.random() * 0.45) * Math.min(1.8, scale);
      this._tmpScale.set(ds, ds, ds);
      this._dummyMat.compose(this._tmpPos, this._tmpQuat, this._tmpScale);
      this._decalMesh.setMatrixAt(this._decalCursor, this._dummyMat);
      this._decalCursor = (this._decalCursor + 1) % this.maxDecals;
      if (this._decalCount < this.maxDecals) this._decalCount++;
      this._decalMesh.count = this._decalCount;
      this._decalMesh.instanceMatrix.needsUpdate = true;

      if (Math.random() < 0.65) this.spawnSmoke(pos, 0.7 * scale);
    }
  }

  spawnShell(pos, dirRight, dirUp, dirForwardOrColor = 0xe8c468, colorHex = 0xe8c468, shellScale = 1.0) {
    const idx = this._shellCursor;
    this._shellCursor = (idx + 1) % this.maxShells;
    const sh = this._shells[idx];
    sh.x = pos.x; sh.y = pos.y; sh.z = pos.z;

    const hasFwd = dirForwardOrColor && typeof dirForwardOrColor === 'object';
    const fwd = hasFwd ? dirForwardOrColor : null;
    const finalColor = hasFwd ? colorHex : dirForwardOrColor;

    if (fwd) {
      const rSpd = 1.10 + Math.random() * 0.55;
      const uSpd = 1.45 + Math.random() * 0.65;
      const fSpd = 0.55 + Math.random() * 0.45;
      sh.vx = dirRight.x * rSpd + dirUp.x * uSpd + fwd.x * fSpd + (Math.random() - 0.5) * 0.35;
      sh.vy = dirRight.y * rSpd + dirUp.y * uSpd + fwd.y * fSpd;
      sh.vz = dirRight.z * rSpd + dirUp.z * uSpd + fwd.z * fSpd + (Math.random() - 0.5) * 0.35;
    } else {
      const rSpd = 1.9 + Math.random() * 1.3;
      const uSpd = 1.4 + Math.random() * 1.1;
      sh.vx = dirRight.x * rSpd + dirUp.x * uSpd + (Math.random() - 0.5) * 0.7;
      sh.vy = dirRight.y * rSpd + dirUp.y * uSpd;
      sh.vz = dirRight.z * rSpd + dirUp.z * uSpd + (Math.random() - 0.5) * 0.7;
    }

    sh.rx = Math.random() * Math.PI;
    sh.ry = Math.random() * Math.PI;
    sh.rz = Math.random() * Math.PI;
    sh.rvx = (Math.random() - 0.5) * 28;
    sh.rvy = (Math.random() - 0.5) * 28;
    sh.rvz = (Math.random() - 0.5) * 28;
    sh.life = 1.75;
    sh.color = finalColor;
    sh.scale = shellScale;
    this._shellsActive = true;
  }

  spawnSmoke(pos, scale = 1.0) {
    const idx = this._smokeCursor;
    this._smokeCursor = (idx + 1) % this.maxSmoke;
    const sm = this._smokes[idx];
    sm.x = pos.x; sm.y = pos.y; sm.z = pos.z;
    sm.vx = (Math.random() - 0.5) * 0.65;
    sm.vy = 0.52 + Math.random() * 0.72;
    sm.vz = (Math.random() - 0.5) * 0.65;
    sm.rot = Math.random() * Math.PI * 2;
    sm.vrot = (Math.random() - 0.5) * 1.6;
    sm.scale = 0.52 * scale;
    sm.grow = 1.85 * scale;
    sm.life = 0.56 + Math.random() * 0.28;
    sm.maxLife = sm.life;
    sm.warm = 0.15;
    this._smokesActive = true;
  }

  spawnMuzzleSmoke(pos, dirForward, dirUp, count = 3, scale = 1.0) {
    for (let i = 0; i < count; i++) {
      const idx = this._smokeCursor;
      this._smokeCursor = (idx + 1) % this.maxSmoke;
      const sm = this._smokes[idx];
      const fSpd = (0.7 + Math.random() * 1.1) * (1 + i * 0.15);
      const uSpd = 0.38 + Math.random() * 0.55;
      const lat = (Math.random() - 0.5) * 0.55;
      sm.x = pos.x + dirForward.x * (i * 0.045);
      sm.y = pos.y + dirForward.y * (i * 0.045);
      sm.z = pos.z + dirForward.z * (i * 0.045);
      sm.vx = dirForward.x * fSpd + dirUp.x * uSpd + lat;
      sm.vy = dirForward.y * fSpd + dirUp.y * uSpd + 0.14;
      sm.vz = dirForward.z * fSpd + dirUp.z * uSpd + (Math.random() - 0.5) * 0.45;
      sm.rot = Math.random() * Math.PI * 2;
      sm.vrot = (Math.random() - 0.5) * 2.2;
      sm.scale = (0.38 + i * 0.14) * scale;
      sm.grow = (1.6 + Math.random() * 0.8) * scale;
      sm.life = 0.52 + Math.random() * 0.32;
      sm.maxLife = sm.life;
      sm.warm = 1.0;
    }
    this._smokesActive = true;
  }

  spawnFrostTrail(pos, count = 2) {
    let cur = this._frostCursor;
    const n = this.maxFrost;
    for (let i = 0; i < count; i++) {
      const f = this._frosts[cur];
      cur = (cur + 1) % n;
      f.x = pos.x + (Math.random() - 0.5) * 0.18;
      f.y = pos.y + (Math.random() - 0.5) * 0.18;
      f.z = pos.z + (Math.random() - 0.5) * 0.18;
      f.vx = (Math.random() - 0.5) * 0.9;
      f.vy = (Math.random() - 0.25) * 0.85;
      f.vz = (Math.random() - 0.5) * 0.9;
      f.spin = (Math.random() - 0.5) * 6.0;
      f.rx = Math.random() * 6.28;
      f.life = 0.65 + Math.random() * 0.45;
      f.maxLife = f.life;
      f.scale = 0.65 + Math.random() * 0.8;
    }
    this._frostCursor = cur;
    this._frostsActive = true;
  }

  spawnExplosion(pos, isFrost = false) {
    // Onda expansiva y flash de luz (cian helado para Granada Navidad)
    this._shockwaveMat.color.setHex(isFrost ? 0x6ad4ff : 0xffc670);

    this._shockwaveMesh.position.set(pos.x, pos.y, pos.z);
    this._shockwaveMesh.scale.set(0.4, 0.4, 0.4);
    this._shockwaveMesh.visible = true;
    this._shockwaveMat.opacity = 0.92;
    this._shockTimer = this._shockDuration;

    if (this._useDynamicLights && this._explosionLight) {
      this._explosionLight.color.setHex(isFrost ? 0x6ad4ff : 0xffa042);
      this._explosionLight.position.set(pos.x, pos.y + 0.6, pos.z);
      this._explosionLight.intensity = 9.5;
    }

    // Estallido de chispas / cristales de hielo
    let cur = this._wallCursor;
    const n = this.maxSparks;
    for (let i = 0; i < 18; i++) {
      const s = this._wallSparks[cur];
      cur = (cur + 1) % n;
      const a = Math.random() * Math.PI * 2;
      const spd = 4 + Math.random() * 8;
      s.x = pos.x; s.y = pos.y + 0.15; s.z = pos.z;
      s.vx = Math.cos(a) * spd;
      s.vy = 3.5 + Math.random() * 7.5;
      s.vz = Math.sin(a) * spd;
      s.life = 0.5 + Math.random() * 0.25;
      s.maxLife = s.life;
    }
    this._wallCursor = cur;
    this._wallSparksActive = true;

    if (isFrost) {
      this.spawnFrostTrail(pos, 22);
      for (let i = 0; i < 22; i++) {
        const f = this._frosts[(this._frostCursor - 1 - i + this.maxFrost) % this.maxFrost];
        const a = Math.random() * Math.PI * 2;
        const spd = 3.5 + Math.random() * 7.0;
        f.vx = Math.cos(a) * spd;
        f.vy = 2.0 + Math.random() * 6.0;
        f.vz = Math.sin(a) * spd;
        f.scale = 1.2 + Math.random() * 1.1;
      }
    }

    // Nube de humo de explosion
    for (let i = 0; i < 8; i++) {
      this._tmpPos.set(
        pos.x + (Math.random() - 0.5) * 1.4,
        pos.y + Math.random() * 0.8,
        pos.z + (Math.random() - 0.5) * 1.4
      );
      this.spawnSmoke(this._tmpPos, 2.8 + Math.random() * 1.4);
    }
  }

  _updateSparks(pool, mesh, dt) {
    let active = 0;
    for (let i = 0; i < pool.length; i++) {
      const s = pool[i];
      if (s.life <= 0) continue;
      s.life -= dt;
      if (s.life <= 0) { s.life = 0; continue; }
      s.vy -= 14.5 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      if (s.y < 0.02) { s.y = 0.02; s.vy = -s.vy * 0.35; s.vx *= 0.7; s.vz *= 0.7; }
      const sc = Math.max(0.1, s.life / s.maxLife);
      this._tmpPos.set(s.x, s.y, s.z);
      this._tmpQuat.identity();
      this._tmpScale.set(sc, sc, sc);
      this._dummyMat.compose(this._tmpPos, this._tmpQuat, this._tmpScale);
      mesh.setMatrixAt(active++, this._dummyMat);
    }
    mesh.count = active;
    if (active > 0) mesh.instanceMatrix.needsUpdate = true;
    return active > 0;
  }

  update(dt, camera = null) {
    // Tracers con fade suave (skip cuando no hay activos)
    if (this._tracersActive) {
      let tracersAlive = false;
      let tracersDirty = false;
      const a = this._tracerArr;
      const c = this._tracerColArr;
      const rgb = this._tracerBaseRgb;
      for (let i = 0; i < this.maxTracers; i++) {
        if (this._tracerLife[i] <= 0) continue;
        this._tracerLife[i] -= dt;
        const o = i * 6;
        if (this._tracerLife[i] <= 0) {
          this._tracerLife[i] = 0;
          a[o] = a[o + 1] = a[o + 2] = a[o + 3] = a[o + 4] = a[o + 5] = 0;
          c[o] = c[o + 1] = c[o + 2] = c[o + 3] = c[o + 4] = c[o + 5] = 0;
        } else {
          tracersAlive = true;
          const f = this._tracerLife[i] / this._tracerMaxLife[i];
          const bo = i * 3;
          c[o] = rgb[bo] * f * 0.35;
          c[o + 1] = rgb[bo + 1] * f * 0.35;
          c[o + 2] = rgb[bo + 2] * f * 0.35;
          c[o + 3] = rgb[bo] * f;
          c[o + 4] = rgb[bo + 1] * f;
          c[o + 5] = rgb[bo + 2] * f;
        }
        tracersDirty = true;
      }
      if (tracersDirty) {
        this._tracerAttr.needsUpdate = true;
        this._tracerColAttr.needsUpdate = true;
      }
      this._tracersActive = tracersAlive;
    }

    // Chispas
    if (this._wallSparksActive) {
      this._wallSparksActive = this._updateSparks(this._wallSparks, this._wallMesh, dt);
    }
    if (this._hitSparksActive) {
      this._hitSparksActive = this._updateSparks(this._hitSparks, this._hitMesh, dt);
    }

    // Casquillos 3D bottleneck con gravedad, rebote y brillo
    if (this._shellsActive) {
      let shActive = 0;
      for (let i = 0; i < this.maxShells; i++) {
        const sh = this._shells[i];
        if (sh.life <= 0) continue;
        sh.life -= dt;
        if (sh.life <= 0) { sh.life = 0; continue; }
        sh.vy -= 14.0 * dt;
        sh.x += sh.vx * dt;
        sh.y += sh.vy * dt;
        sh.z += sh.vz * dt;
        if (sh.y < 0.018) {
          sh.y = 0.018;
          sh.vy = Math.abs(sh.vy) * 0.38;
          sh.vx *= 0.62;
          sh.vz *= 0.62;
          sh.rvx *= 0.55;
          sh.rvy *= 0.55;
          sh.rvz *= 0.55;
        }
        sh.rx += sh.rvx * dt;
        sh.ry += sh.rvy * dt;
        sh.rz += sh.rvz * dt;
        this._tmpPos.set(sh.x, sh.y, sh.z);
        this._tmpEuler.set(sh.rx, sh.ry, sh.rz);
        this._tmpQuat.setFromEuler(this._tmpEuler);
        const fade = sh.life < 0.28 ? sh.life / 0.28 : 1.0;
        const sc = fade * (sh.scale || 1.0);
        this._tmpScale.set(sc, sc, sc);
        this._dummyMat.compose(this._tmpPos, this._tmpQuat, this._tmpScale);
        this._shellMesh.setMatrixAt(shActive, this._dummyMat);
        this._tmpColor.setHex(sh.color);
        this._shellMesh.setColorAt(shActive, this._tmpColor);
        shActive++;
      }
      this._shellMesh.count = shActive;
      if (shActive > 0) {
        this._shellMesh.instanceMatrix.needsUpdate = true;
        if (this._shellMesh.instanceColor) this._shellMesh.instanceColor.needsUpdate = true;
      } else {
        this._shellsActive = false;
      }
    }

    // Humo billboard orientado a camara con transicion calido -> gris humo
    if (this._smokesActive) {
      let smActive = 0;
      const drag = Math.max(0.2, 1 - 2.4 * dt);
      for (let i = 0; i < this.maxSmoke; i++) {
        const sm = this._smokes[i];
        if (sm.life <= 0) continue;
        sm.life -= dt;
        if (sm.life <= 0) { sm.life = 0; continue; }
        sm.vx *= drag;
        sm.vz *= drag;
        sm.vy += 0.35 * dt;
        sm.x += sm.vx * dt;
        sm.y += sm.vy * dt;
        sm.z += sm.vz * dt;
        sm.rot += sm.vrot * dt;
        sm.scale += sm.grow * dt;
        const f = sm.life / sm.maxLife;
        const fade = Math.min(1, f / 0.30);
        const sc = sm.scale * fade;
        this._tmpPos.set(sm.x, sm.y, sm.z);
        if (camera && camera.quaternion) {
          this._tmpEuler.set(0, 0, sm.rot);
          this._tmpQuat2.setFromEuler(this._tmpEuler);
          this._tmpQuat.copy(camera.quaternion).multiply(this._tmpQuat2);
        } else {
          this._tmpQuat.identity();
        }
        this._tmpScale.set(sc, sc, sc);
        this._dummyMat.compose(this._tmpPos, this._tmpQuat, this._tmpScale);
        this._smokeMesh.setMatrixAt(smActive, this._dummyMat);
        const warmMix = sm.warm * f * f;
        this._tmpColor.copy(this._smokeCoolCol).lerp(this._smokeWarmCol, warmMix);
        this._smokeMesh.setColorAt(smActive, this._tmpColor);
        smActive++;
      }
      this._smokeMesh.count = smActive;
      if (smActive > 0) {
        this._smokeMesh.instanceMatrix.needsUpdate = true;
        if (this._smokeMesh.instanceColor) this._smokeMesh.instanceColor.needsUpdate = true;
      } else {
        this._smokesActive = false;
      }
    }

    // Estela de nieve / hielo (Granada Navidad)
    if (this._frostMesh && this._frostsActive) {
      let frActive = 0;
      for (let i = 0; i < this.maxFrost; i++) {
        const f = this._frosts[i];
        if (f.life <= 0) continue;
        f.life -= dt;
        if (f.life <= 0) { f.life = 0; continue; }
        f.vy -= 1.8 * dt;
        f.x += f.vx * dt;
        f.y = Math.max(0.04, f.y + f.vy * dt);
        f.z += f.vz * dt;
        f.rx += f.spin * dt;
        const sc = f.scale * Math.max(0.1, f.life / f.maxLife);
        this._tmpPos.set(f.x, f.y, f.z);
        this._tmpEuler.set(f.rx, f.rx * 0.7, 0);
        this._tmpQuat.setFromEuler(this._tmpEuler);
        this._tmpScale.set(sc, sc, sc);
        this._dummyMat.compose(this._tmpPos, this._tmpQuat, this._tmpScale);
        this._frostMesh.setMatrixAt(frActive++, this._dummyMat);
      }
      this._frostMesh.count = frActive;
      if (frActive > 0) {
        this._frostMesh.instanceMatrix.needsUpdate = true;
      } else {
        this._frostsActive = false;
      }
    }

    // Onda expansiva y luz flash de explosion
    if (this._shockTimer > 0) {
      this._shockTimer -= dt;
      const p = Math.max(0, Math.min(1, 1 - this._shockTimer / this._shockDuration));
      const s = 0.6 + p * 11.5;
      this._shockwaveMesh.scale.set(s, s * 0.72, s);
      this._shockwaveMat.opacity = (1 - p) * 0.78;
      if (this._useDynamicLights && this._explosionLight) {
        this._explosionLight.intensity = (1 - p) * 9.5;
      }
      if (this._shockTimer <= 0) {
        this._shockwaveMesh.visible = false;
        this._shockwaveMat.opacity = 0;
        if (this._explosionLight) this._explosionLight.intensity = 0;
      }
    }
  }
}
