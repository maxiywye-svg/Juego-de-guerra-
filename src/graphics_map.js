// ============================================================================
// MODULO 5: GRAFICOS PBR DIURNOS, SKY DOME VOLUMETRICO, MAPA MILITAR Y VFX
// Sin import/export: se concatena dentro de un unico <script type="module">.
// ============================================================================

class GraphicsManager {
  static PRESETS = {
    low: {
      maxDpr: 0.72,
      shadows: false,
      shadowMapSize: 512,
      shadowType: THREE.BasicShadowMap,
      vfxScale: 0.35,
      fogDensity: 0.0032,
      shadowInterval: 0,
      toneExposure: 1.14,
      envIntensity: 0.0,
      usePMREM: false,
      dynamicLights: false,
      dustEnabled: false,
      skyLow: 1.0
    },
    medium: {
      maxDpr: 1.0,
      shadows: true,
      shadowMapSize: 512,
      shadowType: THREE.PCFShadowMap,
      vfxScale: 0.70,
      fogDensity: 0.0026,
      shadowInterval: 6,
      toneExposure: 1.16,
      envIntensity: 0.75,
      usePMREM: true,
      dynamicLights: true,
      dustEnabled: true,
      skyLow: 0.0
    },
    high: {
      maxDpr: 1.35,
      shadows: true,
      shadowMapSize: 1024,
      shadowType: THREE.PCFShadowMap,
      vfxScale: 1.0,
      fogDensity: 0.0022,
      shadowInterval: 4,
      toneExposure: 1.18,
      envIntensity: 1.0,
      usePMREM: true,
      dynamicLights: true,
      dustEnabled: true,
      skyLow: 0.0
    },
    ultra: {
      maxDpr: 1.75,
      shadows: true,
      shadowMapSize: 1536,
      shadowType: THREE.PCFSoftShadowMap,
      vfxScale: 1.2,
      fogDensity: 0.0019,
      shadowInterval: 2,
      toneExposure: 1.22,
      envIntensity: 1.15,
      usePMREM: true,
      dynamicLights: true,
      dustEnabled: true,
      skyLow: 0.0
    }
  };

  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.quality = 'medium';
    this.vfxScale = 0.70;
    this.shadowInterval = 6;
    this.envIntensity = 0.75;
    this._frameCount = 0;
    this._envRT = null;
    this.autoFps = true;
    this._drsScale = 1.0;
    this._drsEwmaMs = 16.6;
    this._drsCooldown = 0;
    this._lastDpr = 0;

    this._setupDaylightEnvironment();
    this.setQuality(window.__VF_LOW_END__ ? 'low' : 'medium');
  }

  _setupDaylightEnvironment() {
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.16;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.setClearColor(0xd8c7a6, 1);

    this.scene.background = new THREE.Color(0xd8c7a6);
    this.scene.fog = new THREE.FogExp2(0xd8c7a6, 0.0026);

    const sunDir = new THREE.Vector3(62, 86, 44).normalize();

    // Domo de cielo diurno mobile-safe (geometria reducida + modo rapido uLowMode)
    const skyGeo = new THREE.SphereGeometry(185, 18, 10);
    this.skyUniforms = {
      uTime: { value: 0 },
      uLowMode: { value: 0.0 },
      uZenith: { value: new THREE.Color(0x2e6db4) },
      uMid: { value: new THREE.Color(0x7caad4) },
      uHorizon: { value: new THREE.Color(0xdfcda9) },
      uGround: { value: new THREE.Color(0x9a825c) },
      uSunDir: { value: sunDir.clone() },
      uSunColor: { value: new THREE.Color(0xfff2d2) }
    };

    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: this.skyUniforms,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        #ifdef GL_FRAGMENT_PRECISION_HIGH
          precision highp float;
        #else
          precision mediump float;
        #endif
        uniform float uTime;
        uniform float uLowMode;
        uniform vec3 uZenith;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        uniform vec3 uGround;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        varying vec3 vWorldDir;

        float softCloud(vec2 p) {
          vec2 q1 = mod(p, 6.283185);
          float v = sin(q1.x) * cos(q1.y) * 0.5 + 0.5;
          if (uLowMode > 0.5) return v;
          vec2 q2 = mod(p * 1.9 + vec2(1.7, 2.3), 6.283185);
          vec2 q3 = mod(p * 3.3 + vec2(-2.1, 1.4), 6.283185);
          float acc = 0.50 * v;
          acc += 0.32 * (sin(q2.x + 0.6 * cos(q1.y)) * cos(q2.y - 0.5 * sin(q1.x)) * 0.5 + 0.5);
          acc += 0.18 * (sin(q3.x - q3.y) * 0.5 + 0.5);
          return acc;
        }

        void main() {
          float len = max(length(vWorldDir), 0.001);
          vec3 d = vWorldDir / len;
          float h = clamp(d.y, -1.0, 1.0);

          vec3 col;
          if (h >= 0.0) {
            vec3 lower = mix(uHorizon, uMid, smoothstep(0.0, 0.28, h));
            col = mix(lower, uZenith, smoothstep(0.24, 0.90, h));
          } else {
            col = mix(uHorizon, uGround, smoothstep(0.0, -0.25, h));
          }

          float sunAmt = clamp(dot(d, normalize(uSunDir)), 0.0, 1.0);
          float invH = 1.0 - abs(h);
          float invH2 = invH * invH;
          float invH4 = invH2 * invH2;
          float s2 = sunAmt * sunAmt;
          float s4 = s2 * s2;
          float s8 = s4 * s4;
          float s16 = s8 * s8;
          float s64 = s16 * s16;
          s64 = s64 * s64;

          float horizonScatter = invH4 * s2;
          col += vec3(0.95, 0.82, 0.62) * horizonScatter * 0.20;

          float sunDisc = smoothstep(0.9980, 0.9994, sunAmt);
          col += uSunColor * sunDisc * 1.45;
          col += uSunColor * s64 * 0.58;
          col += uSunColor * (s8 * s4) * 0.14;

          if (h > 0.04) {
            float t = mod(uTime * 0.035, 62.83185);
            vec2 cloudUv = (d.xz / (h + 0.26)) * 1.25 + vec2(t, t * 0.42);
            float n = softCloud(cloudUv);
            float cloudMask = smoothstep(0.50, 0.78, n);
            float horizonFade = smoothstep(0.04, 0.22, h);
            float density = cloudMask * horizonFade * (uLowMode > 0.5 ? 0.45 : 0.68);
            vec3 cloudShadow = mix(vec3(0.76, 0.81, 0.86), uHorizon, 0.35);
            vec3 cloudBright = mix(vec3(0.98, 0.97, 0.94), uSunColor, s4 * 0.25);
            vec3 cloudCol = mix(cloudShadow, cloudBright, smoothstep(0.42, 0.76, n));
            col = mix(col, cloudCol, density);
          }

          gl_FragColor = vec4(clamp(col, 0.0, 1.4), 1.0);
        }
      `
    });

    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.skyDome.frustumCulled = false;
    this.skyDome.renderOrder = -10;
    this.scene.add(this.skyDome);

    // Iluminacion diurna principal para de_polvo
    this.hemiLight = new THREE.HemisphereLight(0xffe9c2, 0x6b563c, 1.05);
    this.hemiLight.position.set(0, 80, 0);
    this.hemiLight.updateMatrix();
    this.hemiLight.matrixAutoUpdate = false;
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xfff2d6, 1.95);
    this.dirLight.position.set(62, 86, 44);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.camera.near = 10;
    this.dirLight.shadow.camera.far = 240;
    const d = 78;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.dirLight.shadow.bias = -0.0018;
    this.dirLight.shadow.normalBias = 0.28;
    this.dirLight.updateMatrix();
    this.dirLight.matrixAutoUpdate = false;
    this.scene.add(this.dirLight);
  }

  // Genera envMap diurno bajo demanda (se omite en Gama Baja para ahorrar GPU/VRAM)
  _buildProceduralPMREMEnv() {
    if (this._envRT) return;
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      pmrem.compileEquirectangularShader();

      const envScene = new THREE.Scene();
      const envGeo = new THREE.SphereGeometry(20, 16, 10);
      const envMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          #ifdef GL_FRAGMENT_PRECISION_HIGH
            precision highp float;
          #else
            precision mediump float;
          #endif
          varying vec3 vDir;
          void main() {
            float len = max(length(vDir), 0.001);
            vec3 n = vDir / len;
            float y = clamp(n.y, -1.0, 1.0);
            vec3 skyTop = vec3(0.32, 0.54, 0.80);
            vec3 horizon = vec3(0.86, 0.88, 0.84);
            vec3 ground = vec3(0.42, 0.39, 0.33);
            vec3 col = y >= 0.0
              ? mix(horizon, skyTop, smoothstep(0.0, 0.75, y))
              : mix(horizon, ground, smoothstep(0.0, -0.35, y));
            vec3 sunDir = normalize(vec3(34.0, 46.0, 26.0));
            float s = clamp(dot(n, sunDir), 0.0, 1.0);
            float s2 = s * s;
            float s4 = s2 * s2;
            float s8 = s4 * s4;
            float s16 = s8 * s8;
            float s48 = s16 * s16 * s16;
            col += vec3(1.0, 0.94, 0.80) * s48 * 1.1;
            gl_FragColor = vec4(clamp(col, 0.0, 1.8), 1.0);
          }
        `
      });
      envScene.add(new THREE.Mesh(envGeo, envMat));

      this._envRT = pmrem.fromScene(envScene, 0.04);

      envGeo.dispose();
      envMat.dispose();
      pmrem.dispose();
    } catch (_) {
      // Fallback seguro si el contexto WebGL no soporta PMREM
    }
  }

  update(dt, elapsed) {
    if (this.skyUniforms && this.skyUniforms.uTime) {
      this.skyUniforms.uTime.value = elapsed;
    }
    if (this.skyDome && this.camera) {
      this.skyDome.position.copy(this.camera.position);
    }
  }

  setAutoFps(enabled) {
    this.autoFps = Boolean(enabled);
    if (!this.autoFps) {
      this._drsScale = 1.0;
    }
    this._applyPixelRatio(true);
  }

  _applyPixelRatio(force = false) {
    const preset = GraphicsManager.PRESETS[this.quality] || GraphicsManager.PRESETS.medium;
    const baseDpr = Math.min(window.devicePixelRatio || 1, preset.maxDpr);
    const effDpr = Math.max(0.55, baseDpr * (this.autoFps ? this._drsScale : 1.0));
    if (force || Math.abs(effDpr - this._lastDpr) > 0.01) {
      this._lastDpr = effDpr;
      this.renderer.setPixelRatio(effDpr);
      const vv = window.visualViewport;
      const w = Math.max(1, Math.round((vv && vv.width) || window.innerWidth));
      const h = Math.max(1, Math.round((vv && vv.height) || window.innerHeight));
      this.renderer.setSize(w, h, false);
    }
  }

  trackFrameTime(rawMs, isActiveMatch) {
    if (!Number.isFinite(rawMs) || rawMs <= 0) return;
    const clamped = Math.max(4, Math.min(120, rawMs));
    this._drsEwmaMs = this._drsEwmaMs * 0.92 + clamped * 0.08;
    const dtSec = clamped * 0.001;
    if (this._drsCooldown > 0) this._drsCooldown -= dtSec;
    if (!isActiveMatch || !this.autoFps || this._drsCooldown > 0) return;

    if (this._drsEwmaMs > 24.5 && this._drsScale > 0.62) {
      this._drsScale = Math.max(0.62, +(this._drsScale - 0.12).toFixed(2));
      this._drsCooldown = 1.6;
      this._applyPixelRatio();
    } else if (this._drsEwmaMs < 17.5 && this._drsScale < 1.0) {
      this._drsScale = Math.min(1.0, +(this._drsScale + 0.08).toFixed(2));
      this._drsCooldown = 3.0;
      this._applyPixelRatio();
    }
  }

  setQuality(level) {
    const preset = GraphicsManager.PRESETS[level] || GraphicsManager.PRESETS.medium;
    this.quality = GraphicsManager.PRESETS[level] ? level : 'medium';
    this.vfxScale = preset.vfxScale;
    this.shadowInterval = preset.shadowInterval;
    this.envIntensity = preset.envIntensity;
    this._drsScale = 1.0;
    this._drsCooldown = 1.2;

    if (preset.usePMREM) {
      this._buildProceduralPMREMEnv();
      this.scene.environment = this._envRT ? this._envRT.texture : null;
    } else {
      this.scene.environment = null;
    }

    if (this.skyUniforms && this.skyUniforms.uLowMode) {
      this.skyUniforms.uLowMode.value = preset.skyLow || 0.0;
    }

    this.onResize();
    this.renderer.toneMappingExposure = preset.toneExposure;

    if (this.scene.fog) this.scene.fog.density = preset.fogDensity;
    if ('environmentIntensity' in this.scene) {
      this.scene.environmentIntensity = preset.envIntensity;
    }
    if (this.hemiLight) {
      this.hemiLight.intensity = preset.usePMREM ? (1.2 + 0.18 * preset.envIntensity) : 1.48;
    }

    const prevType = this.renderer.shadowMap.type;
    this.renderer.shadowMap.enabled = preset.shadows;
    this.renderer.shadowMap.autoUpdate = false;
    this.dirLight.castShadow = preset.shadows;

    if (preset.shadows) {
      if (this.dirLight.shadow.mapSize.width !== preset.shadowMapSize || prevType !== preset.shadowType) {
        if (this.dirLight.shadow.map) {
          this.dirLight.shadow.map.dispose();
          this.dirLight.shadow.map = null;
        }
        this.dirLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
        this.renderer.shadowMap.type = preset.shadowType;
      }
      this.dirLight.shadow.bias = -0.0018;
      this.dirLight.shadow.normalBias = Math.max(0.28, (156 / Math.max(256, preset.shadowMapSize)) * 1.4);
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  onResize() {
    const vv = window.visualViewport;
    const w = Math.max(1, Math.round((vv && vv.width) || window.innerWidth));
    const h = Math.max(1, Math.round((vv && vv.height) || window.innerHeight));
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this._applyPixelRatio(true);
  }

  beforeRender(isActiveMatch = true) {
    if (!this.renderer.shadowMap.enabled) return;
    this._frameCount++;
    const interval = isActiveMatch ? Math.max(1, this.shadowInterval || 1) : 30;
    if (this._frameCount % interval === (isActiveMatch ? 0 : 1)) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }
}

// ============================================================================
// MAPA MILITAR DIURNO CON TEXTURAS NANO BANANA + SET-DRESSING INSTANCIADO
// ============================================================================
function createMilitaryMap(scene, world, renderer, physMat, touchFlag) {
  // =========================================================================
  // MAPA TACTICO DE_POLVO (CS:GO Desert Style, 10 zonas, merge por material)
  // Optimizado para movil: ~23 draw calls totales + spatial hash grid 8m
  // =========================================================================
  const mapGroup = new THREE.Group();
  mapGroup.name = 'de_polvo';
  scene.add(mapGroup);

  const wallMeshes = [];
  const solidBoxes = [];
  const walkableFloors = [];
  const ramps = [];
  const radarPrims = [];
  const pickups = [];
  const dynamicProps = [];

  // 1. Texturas procedurales 256px compartidas (alto detalle desertico, bajo costo GPU)
  function _hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function _clampByte(v) { return v < 0 ? 0 : (v > 255 ? 255 : (v | 0)); }
  function _shadeHex(rgb, delta) {
    return `rgb(${_clampByte(rgb[0] + delta)},${_clampByte(rgb[1] + delta)},${_clampByte(rgb[2] + delta)})`;
  }

  function makeProceduralTexture(type, baseHex, accentHex) {
    const S = 256;
    const c = document.createElement('canvas');
    c.width = S;
    c.height = S;
    const ctx = c.getContext('2d');
    const bRgb = _hexToRgb(baseHex);
    const aRgb = _hexToRgb(accentHex);

    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, S, S);

    // Seeded pseudo-random for deterministic crisp art
    let seed = (bRgb[0] * 73 + bRgb[1] * 199 + bRgb[2] * 31 + type.length * 131) | 0;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) | 0;
      return ((seed >>> 0) % 10000) / 10000;
    };

    if (type === 'blocks') {
      const rowH = 64, colW = 128;
      for (let y = 0; y < S; y += rowH) {
        const off = ((y / rowH) % 2) * 64;
        for (let x = -64; x < S + 64; x += colW) {
          const d = Math.round((rnd() - 0.5) * 20);
          ctx.fillStyle = _shadeHex(bRgb, d);
          ctx.fillRect(x + off, y, colW, rowH);
          // Subtle sunlit top bevel highlight & lower shadow
          ctx.fillStyle = 'rgba(255,248,225,0.12)';
          ctx.fillRect(x + off + 2, y + 2, colW - 4, 6);
          ctx.fillStyle = 'rgba(30,20,10,0.10)';
          ctx.fillRect(x + off + 2, y + rowH - 6, colW - 4, 4);
        }
      }
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 4;
      for (let y = 0; y < S; y += rowH) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(S, y); ctx.stroke();
        const off = ((y / rowH) % 2) * 64;
        for (let x = off; x < S; x += colW) {
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + rowH); ctx.stroke();
        }
      }
      // Faint bottom mortar shadow
      ctx.fillStyle = 'rgba(25,16,8,0.12)';
      for (let y = 0; y < S; y += rowH) ctx.fillRect(0, y + 2, S, 3);
    } else if (type === 'brick') {
      const rowH = 32, colW = 64;
      for (let y = 0; y < S; y += rowH) {
        const off = ((y / rowH) % 2) * 32;
        for (let x = -32; x < S + 32; x += colW) {
          const d = Math.round((rnd() - 0.5) * 28);
          ctx.fillStyle = _shadeHex(bRgb, d);
          ctx.fillRect(x + off + 2, y + 2, colW - 4, rowH - 4);
          ctx.fillStyle = 'rgba(255,235,210,0.10)';
          ctx.fillRect(x + off + 3, y + 3, colW - 6, 4);
        }
      }
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 3;
      for (let y = 0; y < S; y += rowH) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(S, y); ctx.stroke();
        const off = ((y / rowH) % 2) * 32;
        for (let x = off; x < S; x += colW) {
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + rowH); ctx.stroke();
        }
      }
    } else if (type === 'plaster') {
      // Soft stucco patches
      for (let i = 0; i < 42; i++) {
        const px = rnd() * S, py = rnd() * S;
        const rad = 18 + rnd() * 42;
        const g = ctx.createRadialGradient(px, py, 2, px, py, rad);
        const col = i % 2 === 0 ? 'rgba(255,248,232,0.09)' : 'rgba(110,82,48,0.08)';
        g.addColorStop(0, col);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
      }
      // Subtle lower weathering gradient
      const grad = ctx.createLinearGradient(0, S * 0.55, 0, S);
      grad.addColorStop(0, 'rgba(70,50,30,0)');
      grad.addColorStop(1, 'rgba(70,50,30,0.16)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, S, S);
      // Hairline stucco cracks
      ctx.strokeStyle = _shadeHex(aRgb, -24);
      ctx.globalAlpha = 0.25;
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 4; i++) {
        let cx = rnd() * S, cy = rnd() * S;
        ctx.beginPath(); ctx.moveTo(cx, cy);
        for (let s = 0; s < 5; s++) {
          cx += (rnd() - 0.5) * 28; cy += 10 + rnd() * 18;
          ctx.lineTo(cx, cy);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else if (type === 'sand') {
      // Wind-rippled desert sand waves
      for (let y = 0; y < S; y += 16) {
        ctx.fillStyle = 'rgba(255,244,210,0.10)';
        ctx.beginPath();
        ctx.moveTo(0, y);
        for (let x = 0; x <= S; x += 32) {
          ctx.lineTo(x, y + Math.sin(x * 0.049 + y * 0.12) * 4);
        }
        ctx.lineTo(S, y + 6); ctx.lineTo(0, y + 6); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(105,78,42,0.09)';
        ctx.fillRect(0, y + 8, S, 3);
      }
      // Subtle pebble speckles
      for (let i = 0; i < 900; i++) {
        const x = rnd() * S, y = rnd() * S;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(85,60,30,0.14)' : 'rgba(255,246,216,0.13)';
        ctx.fillRect(x, y, i % 5 === 0 ? 3 : 2, 2);
      }
    } else if (type === 'asphalt') {
      for (let i = 0; i < 1800; i++) {
        const x = rnd() * S, y = rnd() * S;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.14)';
        ctx.fillRect(x, y, 2, 2);
      }
      // Subtle dusty tire wear tracks
      ctx.fillStyle = 'rgba(176,148,104,0.08)';
      ctx.fillRect(0, 48, S, 34);
      ctx.fillRect(0, 174, S, 34);
    } else if (type === 'wood') {
      for (let y = 0; y < S; y += 3) {
        const d = Math.round((rnd() - 0.5) * 18);
        ctx.fillStyle = _shadeHex(bRgb, d);
        ctx.fillRect(0, y, S, 3);
      }
      ctx.strokeStyle = accentHex;
      ctx.globalAlpha = 0.25;
      ctx.lineWidth = 2;
      for (let y = 32; y < S; y += 64) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(S, y); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else if (type === 'metal') {
      const g = ctx.createLinearGradient(0, 0, S, S);
      g.addColorStop(0, _shadeHex(bRgb, 16));
      g.addColorStop(0.5, baseHex);
      g.addColorStop(1, _shadeHex(bRgb, -18));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      for (let y = 0; y < S; y += 6) ctx.fillRect(0, y, S, 2);
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 3;
      ctx.strokeRect(4, 4, S - 8, S - 8);
      // Rivets
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      for (const rx of [16, S - 16]) {
        for (const ry of [16, 85, 170, S - 16]) {
          ctx.beginPath(); ctx.arc(rx, ry, 4, 0, Math.PI * 2); ctx.fill();
        }
      }
    } else if (type === 'crate') {
      // Horizontal wood planks
      for (let y = 0; y < S; y += 32) {
        ctx.fillStyle = _shadeHex(bRgb, Math.round((rnd() - 0.5) * 18));
        ctx.fillRect(0, y, S, 32);
        ctx.fillStyle = 'rgba(0,0,0,0.16)';
        ctx.fillRect(0, y, S, 2);
      }
      // Subtle military stencil band
      ctx.fillStyle = 'rgba(25,18,10,0.18)';
      ctx.fillRect(36, 110, 184, 34);
      ctx.fillStyle = 'rgba(240,215,160,0.42)';
      ctx.font = 'bold 20px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('VF · POLVO', 128, 128);
      // Heavy frame & X-bracing
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 22;
      ctx.strokeRect(11, 11, S - 22, S - 22);
      ctx.lineWidth = 14;
      ctx.beginPath(); ctx.moveTo(16, 16); ctx.lineTo(S - 16, S - 16); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(S - 16, 16); ctx.lineTo(16, S - 16); ctx.stroke();
      // Corner steel brackets + bolts
      ctx.fillStyle = '#383834';
      for (const cx of [0, S - 26]) {
        for (const cy of [0, S - 26]) {
          ctx.fillRect(cx, cy, 26, 26);
          ctx.fillStyle = '#8b8a82';
          ctx.fillRect(cx + 10, cy + 10, 6, 6);
          ctx.fillStyle = '#383834';
        }
      }
    } else if (type === 'door') {
      for (let x = 0; x < S; x += 64) {
        ctx.fillStyle = _shadeHex(bRgb, Math.round((rnd() - 0.5) * 14));
        ctx.fillRect(x, 0, 64, S);
        ctx.strokeStyle = accentHex;
        ctx.lineWidth = 6;
        ctx.strokeRect(x + 6, 8, 52, S - 16);
        ctx.strokeStyle = 'rgba(255,220,175,0.12)';
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 12, 14, 40, S - 28);
      }
      // Heavy dark iron straps + bolts
      ctx.fillStyle = '#2d2926';
      ctx.fillRect(0, 56, S, 18);
      ctx.fillRect(0, 182, S, 18);
      ctx.fillStyle = '#6f6a64';
      for (let x = 16; x < S; x += 32) {
        ctx.fillRect(x, 62, 6, 6);
        ctx.fillRect(x, 188, 6, 6);
      }
    } else if (type === 'awning') {
      for (let x = 0; x < S; x += 64) {
        ctx.fillStyle = accentHex;
        ctx.fillRect(x, 0, 32, S);
        ctx.fillStyle = 'rgba(0,0,0,0.08)';
        ctx.fillRect(x + 31, 0, 2, S);
      }
      // Woven canvas lines
      ctx.fillStyle = 'rgba(0,0,0,0.05)';
      for (let y = 0; y < S; y += 8) ctx.fillRect(0, y, S, 2);
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(0, S - 10, S, 10);
    } else if (type === 'rug') {
      // Ornate desert bazaar woven tapestry
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, S, S);
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 18;
      ctx.strokeRect(9, 9, S - 18, S - 18);
      ctx.strokeStyle = '#efe2c2';
      ctx.lineWidth = 6;
      ctx.strokeRect(24, 24, S - 48, S - 48);
      // Geometric center diamond medallions
      ctx.fillStyle = '#244659';
      ctx.beginPath(); ctx.moveTo(128, 46); ctx.lineTo(208, 128); ctx.lineTo(128, 210); ctx.lineTo(48, 128); ctx.closePath(); ctx.fill();
      ctx.fillStyle = accentHex;
      ctx.beginPath(); ctx.moveTo(128, 72); ctx.lineTo(182, 128); ctx.lineTo(128, 184); ctx.lineTo(74, 128); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#efe2c2';
      ctx.beginPath(); ctx.moveTo(128, 102); ctx.lineTo(154, 128); ctx.lineTo(128, 154); ctx.lineTo(102, 128); ctx.closePath(); ctx.fill();
      // Woven horizontal striations
      ctx.fillStyle = 'rgba(0,0,0,0.07)';
      for (let y = 0; y < S; y += 6) ctx.fillRect(0, y, S, 2);
    } else if (type === 'foliage') {
      // Palm frond ribbing
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, S, S);
      for (let y = 0; y < S; y += 16) {
        ctx.fillStyle = accentHex;
        ctx.fillRect(0, y, S, 6);
        ctx.fillStyle = 'rgba(185,225,115,0.16)';
        ctx.fillRect(0, y + 6, S, 4);
      }
      ctx.fillStyle = accentHex;
      ctx.fillRect(122, 0, 12, S);
    } else if (type === 'site_a' || type === 'site_b') {
      // High-contrast tactical bombsite floor stencil
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 18;
      ctx.strokeRect(14, 14, S - 28, S - 28);
      // Hazard inner dashed corners
      ctx.strokeStyle = 'rgba(255,244,218,0.6)';
      ctx.lineWidth = 5;
      ctx.strokeRect(30, 30, S - 60, S - 60);
      ctx.fillStyle = '#c42b23';
      ctx.font = 'bold 148px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(type === 'site_a' ? 'A' : 'B', 128, 136);
      // Subtle floor scuffing
      for (let i = 0; i < 420; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(180,150,110,0.16)' : 'rgba(40,30,20,0.08)';
        ctx.fillRect(rnd() * S, rnd() * S, 4, 2);
      }
    }

    if (type !== 'site_a' && type !== 'site_b' && type !== 'asphalt' && type !== 'sand') {
      for (let i = 0; i < 520; i++) {
        const x = rnd() * S, y = rnd() * S;
        ctx.fillStyle = (i % 2 === 0) ? 'rgba(0,0,0,0.055)' : 'rgba(255,248,228,0.045)';
        ctx.fillRect(x, y, 2, 2);
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = window.__VF_LOW_END__ ? 1 : 2;
    return tex;
  }

  const matMap = {
    sandstone:      new THREE.MeshLambertMaterial({ map: makeProceduralTexture('blocks',  '#d8be92', '#b09162') }),
    sandstone_dark: new THREE.MeshLambertMaterial({ map: makeProceduralTexture('blocks',  '#a88c63', '#7f6541') }),
    plaster_warm:   new THREE.MeshLambertMaterial({ map: makeProceduralTexture('plaster', '#e2caa3', '#c4aa82') }),
    plaster_cream:  new THREE.MeshLambertMaterial({ map: makeProceduralTexture('plaster', '#ede0c7', '#cfc0a3') }),
    terracotta:     new THREE.MeshLambertMaterial({ map: makeProceduralTexture('brick',   '#b86140', '#874026') }),
    brick_desert:   new THREE.MeshLambertMaterial({ map: makeProceduralTexture('brick',   '#b07a5a', '#85563b') }),
    concrete:       new THREE.MeshLambertMaterial({ map: makeProceduralTexture('blocks',  '#9e9c95', '#787771') }),
    concrete_dark:  new THREE.MeshLambertMaterial({ map: makeProceduralTexture('plaster', '#6d6d69', '#4f4f4c') }),
    asphalt:        new THREE.MeshLambertMaterial({ map: makeProceduralTexture('asphalt', '#47494f', '#32343a') }),
    sand_ground:    new THREE.MeshLambertMaterial({ map: makeProceduralTexture('sand',    '#cfb483', '#b39562') }),
    wood_crate:     new THREE.MeshLambertMaterial({ map: makeProceduralTexture('crate',   '#ab804e', '#6f4c27') }),
    wood_dark:      new THREE.MeshLambertMaterial({ map: makeProceduralTexture('wood',    '#614229', '#412b19') }),
    wood_door:      new THREE.MeshLambertMaterial({ map: makeProceduralTexture('door',    '#7a5230', '#4f321a') }),
    metal_dark:     new THREE.MeshLambertMaterial({ map: makeProceduralTexture('metal',   '#393d42', '#23262a') }),
    metal_blue:     new THREE.MeshLambertMaterial({ map: makeProceduralTexture('metal',   '#2f5d8c', '#1d3e5f') }),
    metal_red:      new THREE.MeshLambertMaterial({ map: makeProceduralTexture('metal',   '#b02e29', '#7a1b18') }),
    metal_rust:     new THREE.MeshLambertMaterial({ map: makeProceduralTexture('metal',   '#82462c', '#582c1a') }),
    glass_tint:     new THREE.MeshLambertMaterial({ color: 0x35586b, transparent: true, opacity: 0.72 }),
    fabric_awning:  new THREE.MeshLambertMaterial({ map: makeProceduralTexture('awning',  '#c95338', '#f0e6d2') }),
    rug_desert:     new THREE.MeshLambertMaterial({ map: makeProceduralTexture('rug',     '#9c2e28', '#d4a34a') }),
    trim_gold:      new THREE.MeshLambertMaterial({ map: makeProceduralTexture('metal',   '#c99d4a', '#8f6c2c') }),
    site_a_decal:   new THREE.MeshLambertMaterial({ map: makeProceduralTexture('site_a',  '#ccb58b', '#c42b23') }),
    site_b_decal:   new THREE.MeshLambertMaterial({ map: makeProceduralTexture('site_b',  '#ccb58b', '#c42b23') }),
    emissive_lamp:  new THREE.MeshBasicMaterial({ color: 0xffe4a3 }),
    foliage:        new THREE.MeshLambertMaterial({ map: makeProceduralTexture('foliage', '#4b7c38', '#2d4f20') })
  };

  function createRampGeo(w, h, d) {
    const hw = w * 0.5, hh = h * 0.5, hd = d * 0.5;
    const verts = new Float32Array([
      -hw, -hh,  hd,   hw, -hh,  hd,   hw,  hh, -hd,
      -hw, -hh,  hd,   hw,  hh, -hd,  -hw,  hh, -hd,
      -hw, -hh, -hd,   hw, -hh, -hd,   hw, -hh,  hd,
      -hw, -hh, -hd,   hw, -hh,  hd,  -hw, -hh,  hd,
      -hw, -hh, -hd,  -hw,  hh, -hd,   hw,  hh, -hd,
      -hw, -hh, -hd,   hw,  hh, -hd,   hw, -hh, -hd,
      -hw, -hh,  hd,  -hw,  hh, -hd,  -hw, -hh, -hd,
       hw, -hh,  hd,   hw, -hh, -hd,   hw,  hh, -hd
    ]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    geo.computeVertexNormals();
    const uvs = new Float32Array((verts.length / 3) * 2);
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    return geo;
  }

  function applyWorldBoxUV(geo, tile = 3.2) {
    const pos = geo.getAttribute('position');
    const norm = geo.getAttribute('normal');
    let uv = geo.getAttribute('uv');
    if (!uv || uv.count !== pos.count) {
      uv = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
      geo.setAttribute('uv', uv);
    }
    const inv = 1 / tile;
    for (let i = 0; i < pos.count; i++) {
      const nx = Math.abs(norm.getX(i));
      const ny = Math.abs(norm.getY(i));
      const nz = Math.abs(norm.getZ(i));
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (ny >= nx && ny >= nz) {
        uv.setXY(i, x * inv, z * inv);
      } else if (nx >= nz) {
        uv.setXY(i, z * inv, y * inv);
      } else {
        uv.setXY(i, x * inv, y * inv);
      }
    }
    uv.needsUpdate = true;
  }

  // Merge buckets: key = `${matName}_${isPerim ? 'p' : 'm'}_${castShadow ? 's' : 'n'}`
  // Using 2 groups (playable hitscan vs perimeter decorative) keeps ~26 draw calls total!
  const buckets = new Map();
  const baseBoxGeo = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  const m4 = new THREE.Matrix4();
  const q4 = new THREE.Quaternion();
  const e4 = new THREE.Euler();
  const vPos = new THREE.Vector3();
  const vScl = new THREE.Vector3();

  function pushGeoToBucket(key, matName, geo, isPlayable, castSh) {
    let b = buckets.get(key);
    if (!b) {
      b = { matName, isPlayable, castSh, pos: [], nrm: [], uv: [] };
      buckets.set(key, b);
    }
    const pA = geo.getAttribute('position');
    const nA = geo.getAttribute('normal');
    const uA = geo.getAttribute('uv');
    for (let i = 0; i < pA.count; i++) {
      b.pos.push(pA.getX(i), pA.getY(i), pA.getZ(i));
      b.nrm.push(nA.getX(i), nA.getY(i), nA.getZ(i));
      b.uv.push(uA ? uA.getX(i) : 0, uA ? uA.getY(i) : 0);
    }
  }

  // Build primitives from compact DE_POLVO_PRIMS tuples
  for (let i = 0; i < DE_POLVO_PRIMS.length; i++) {
    const t = DE_POLVO_PRIMS[i];
    const typeIdx = t[0], matIdx = t[1];
    const px = t[2], py = t[3], pz = t[4];
    const sx = t[5], sy = t[6], sz = t[7];
    const rx = t[8], ry = t[9], rz = t[10];
    const flags = t[11];

    const isCol = (flags & 1) !== 0;
    const isPerim = (flags & 2) !== 0;
    const isWalk = (flags & 4) !== 0;
    const isRoof = (flags & 8) !== 0;
    const isRadar = (flags & 16) !== 0;
    const isGroundPlane = (flags & 32) !== 0;

    const matName = DE_POLVO_MATS[matIdx] || 'sandstone';
    const isDecal = (matName === 'site_a_decal' || matName === 'site_b_decal');
    const isFullUV = isDecal || matName === 'rug_desert' || matName === 'wood_crate';
    const isLamp = (matName === 'emissive_lamp');
    const isGlass = (matName === 'glass_tint');
    const castSh = (!isPerim && !isGroundPlane && !isDecal && !isLamp && !isGlass);

    let g = null;
    if (typeIdx === 0) {
      g = baseBoxGeo.clone();
      vScl.set(sx, sy, sz);
    } else if (typeIdx === 1) {
      g = createRampGeo(sx, sy, sz);
      vScl.set(1, 1, 1);
    } else {
      const seg = sx >= 1.2 ? 10 : 8;
      g = new THREE.CylinderGeometry(sx, sy, sz, seg).toNonIndexed();
      vScl.set(1, 1, 1);
    }

    e4.set(rx, ry, rz);
    q4.setFromEuler(e4);
    vPos.set(px, py, pz);
    m4.compose(vPos, q4, vScl);
    g.applyMatrix4(m4);

    if (!isFullUV) {
      const tile = (matName === 'wood_door') ? Math.max(1.2, Math.min(2.6, Math.max(sx, sy, sz))) : 3.2;
      applyWorldBoxUV(g, tile);
    }

    const bucketKey = `${matName}_${isPerim ? 'p' : 'm'}_${castSh ? 's' : 'n'}`;
    pushGeoToBucket(bucketKey, matName, g, !isPerim && !isLamp && !isGlass, castSh);
    g.dispose();

    // Register radar primitive
    if (isRadar) {
      radarPrims.push({ x: px, z: pz, w: sx, d: sz, h: sy, y: py, m: matName });
    }

    // Register rotated XZ AABB helper
    let minX, maxX, minZ, maxZ, minY, maxY;
    if (typeIdx === 2) {
      const rr = Math.max(sx, sy);
      const isHorizX = Math.abs(Math.abs(rz) - 1.5708) < 0.35;
      const isHorizZ = Math.abs(Math.abs(rx) - 1.5708) < 0.35;
      const hx = isHorizX ? sz * 0.5 : rr;
      const hy = (isHorizX || isHorizZ) ? rr : sz * 0.5;
      const hz = isHorizZ ? sz * 0.5 : rr;
      minX = px - hx; maxX = px + hx;
      minY = py - hy; maxY = py + hy;
      minZ = pz - hz; maxZ = pz + hz;
    } else {
      const cY = Math.abs(Math.cos(ry)), sY = Math.abs(Math.sin(ry));
      const hx = (sx * cY + sz * sY) * 0.5;
      const hz = (sx * sY + sz * cY) * 0.5;
      const hy = sy * 0.5;
      minX = px - hx; maxX = px + hx;
      minY = py - hy; maxY = py + hy;
      minZ = pz - hz; maxZ = pz + hz;
    }

    if (typeIdx === 1 && !isPerim) {
      ramps.push({
        cx: px, cz: pz, w: sx, h: sy, d: sz,
        ry, baseY: py - sy * 0.5,
        cos: Math.cos(-ry), sin: Math.sin(-ry),
        minX, maxX, minZ, maxZ, maxY
      });
    } else if (isWalk && !isPerim) {
      walkableFloors.push({ minX, maxX, minZ, maxZ, topY: maxY, botY: minY });
    }

    // Solid colliders (walls, crates, pillars, vehicles, elevated sides; skip ramps & flat ground planes)
    if (isCol && typeIdx !== 1 && !isGroundPlane) {
      // Flat floor slabs below walls shouldn't block horizontally when player walks on them,
      // but thick raised platforms (e.g. Site A wall face) still block via bodyBottom < maxY - stepHeight.
      solidBoxes.push({
        minX, maxX, minY, maxY, minZ, maxZ,
        isRamp: false,
        isRoof: isRoof && sy <= 2.6 && minY >= 3.2
      });
    }
  }
  baseBoxGeo.dispose();

  // Create final merged meshes (1 draw call per material bucket!)
  buckets.forEach((b) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.nrm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    geo.computeBoundingSphere();
    const mat = matMap[b.matName] || matMap.sandstone;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = b.castSh;
    mesh.receiveShadow = (b.matName !== 'emissive_lamp');
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    mapGroup.add(mesh);
    if (b.isPlayable) wallMeshes.push(mesh);
  });

  // 2. Spatial Hash Grid (8m cells) for ultra-fast collision & elevation lookups
  const CELL = 8;
  const _boxGrid = new Map();
  const _floorGrid = new Map();
  const _rampGrid = new Map();
  const _cellKey = (cx, cz) => ((cx + 64) << 8) | (cz + 64);

  function _insertToGrid(grid, minX, maxX, minZ, maxZ, item) {
    const x0 = Math.floor(minX / CELL), x1 = Math.floor(maxX / CELL);
    const z0 = Math.floor(minZ / CELL), z1 = Math.floor(maxZ / CELL);
    for (let gx = x0; gx <= x1; gx++) {
      for (let gz = z0; gz <= z1; gz++) {
        const k = _cellKey(gx, gz);
        let arr = grid.get(k);
        if (!arr) { arr = []; grid.set(k, arr); }
        arr.push(item);
      }
    }
  }

  for (let i = 0; i < solidBoxes.length; i++) {
    const sb = solidBoxes[i];
    _insertToGrid(_boxGrid, sb.minX, sb.maxX, sb.minZ, sb.maxZ, sb);
  }
  for (let i = 0; i < walkableFloors.length; i++) {
    const wf = walkableFloors[i];
    _insertToGrid(_floorGrid, wf.minX, wf.maxX, wf.minZ, wf.maxZ, wf);
  }
  for (let i = 0; i < ramps.length; i++) {
    const rp = ramps[i];
    _insertToGrid(_rampGrid, rp.minX, rp.maxX, rp.minZ, rp.maxZ, rp);
  }

  const _seenStamp = new WeakMap();
  let _stampSeq = 1;

  function getNearbySolidBoxes(x, z, pad = 1.6, outArr = []) {
    outArr.length = 0;
    const x0 = Math.floor((x - pad) / CELL), x1 = Math.floor((x + pad) / CELL);
    const z0 = Math.floor((z - pad) / CELL), z1 = Math.floor((z + pad) / CELL);
    const stamp = ++_stampSeq;
    for (let gx = x0; gx <= x1; gx++) {
      for (let gz = z0; gz <= z1; gz++) {
        const arr = _boxGrid.get(_cellKey(gx, gz));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const b = arr[i];
          if (_seenStamp.get(b) === stamp) continue;
          _seenStamp.set(b, stamp);
          outArr.push(b);
        }
      }
    }
    return outArr;
  }

  function getGroundHeight(x, z, curFootY) {
    const hasCur = Number.isFinite(curFootY);
    const maxStepY = hasCur ? curFootY + 0.78 : 999;
    let best = -2.0;

    const k = _cellKey(Math.floor(x / CELL), Math.floor(z / CELL));
    const fArr = _floorGrid.get(k);
    if (fArr) {
      for (let i = 0; i < fArr.length; i++) {
        const f = fArr[i];
        if (x >= f.minX - 0.12 && x <= f.maxX + 0.12 && z >= f.minZ - 0.12 && z <= f.maxZ + 0.12) {
          if (f.topY <= maxStepY && f.topY > best) {
            best = f.topY;
          }
        }
      }
    }

    const rArr = _rampGrid.get(k);
    if (rArr) {
      for (let i = 0; i < rArr.length; i++) {
        const r = rArr[i];
        if (x < r.minX - 0.2 || x > r.maxX + 0.2 || z < r.minZ - 0.2 || z > r.maxZ + 0.2) continue;
        const dx = x - r.cx, dz = z - r.cz;
        const lx = dx * r.cos + dz * r.sin;
        const lz = -dx * r.sin + dz * r.cos;
        if (Math.abs(lx) <= r.w * 0.5 + 0.18 && Math.abs(lz) <= r.d * 0.5 + 0.18) {
          const t = Math.max(0, Math.min(1, 0.5 - lz / r.d));
          const ry = r.baseY + t * r.h;
          if (ry <= maxStepY + 0.25 && ry > best) {
            best = ry;
          }
        }
      }
    }

    return best > -1.9 ? best : 0;
  }

  function getCeilingHeight(x, z, curFootY) {
    let minCeil = 999;
    const k = _cellKey(Math.floor(x / CELL), Math.floor(z / CELL));
    const arr = _boxGrid.get(k);
    if (!arr) return minCeil;
    for (let i = 0; i < arr.length; i++) {
      const b = arr[i];
      if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
      if (b.minY > curFootY + 1.1 && b.minY < minCeil) {
        minCeil = b.minY;
      }
    }
    return minCeil;
  }

  // 3. Pickups tacticos (Botiquin y Caja de Municion V5.0)
  function addPickup(type, x, z, isDyn = false) {
    const gy = getGroundHeight(x, z, 6.0);
    let model;
    if (type === 'medkit' && typeof createMedkitPickupModel === 'function') {
      model = createMedkitPickupModel(0.68);
    } else if (type === 'ammo' && typeof createAmmoBoxPickupModel === 'function') {
      model = createAmmoBoxPickupModel(0.64);
    } else {
      model = new THREE.Mesh(
        new THREE.BoxGeometry(0.6, 0.4, 0.6),
        new THREE.MeshBasicMaterial({ color: type === 'medkit' ? 0x6ee7b7 : 0xf2bc4f })
      );
    }
    const baseY = gy + (type === 'medkit' ? 0.26 : 0.24);
    model.position.set(x, baseY, z);
    mapGroup.add(model);
    const posVec = new THREE.Vector3(x, baseY, z);
    const pk = {
      type,
      mesh: model,
      position: posVec,
      pos: posVec,
      heal: type === 'medkit' ? 40 : 0,
      baseY,
      active: true,
      respawnTimer: 0,
      phase: Math.random() * Math.PI * 2,
      isDynamic: isDyn
    };
    pickups.push(pk);
    return pk;
  }

  addPickup('medkit', -14, -54);
  addPickup('ammo', 8, -52);
  addPickup('medkit', 12, 58);
  addPickup('ammo', -12, 58);
  addPickup('medkit', -6, 2);
  addPickup('ammo', 52, -40);
  addPickup('medkit', -52, -40);
  addPickup('ammo', 46, 18);
  addPickup('medkit', 25.5, -10);
  addPickup('medkit', -47, 12);

  // 4. Dynamic sandbox props (Modo Admin)
  function spawnDynamicCrate(x, y, z, scale = 1.0) {
    if (typeof createWoodCrateModel !== 'function') return null;
    const m = createWoodCrateModel(scale);
    const sz = m.userData.sizeXZ || 1.2 * scale;
    const sy = m.userData.sizeY || 1.2 * scale;
    m.position.set(x, y + sy * 0.5, z);
    mapGroup.add(m);
    const half = sz * 0.5;
    const sb = {
      minX: x - half, maxX: x + half,
      minY: y, maxY: y + sy,
      minZ: z - half, maxZ: z + half,
      isRamp: false
    };
    const wf = { minX: sb.minX, maxX: sb.maxX, minZ: sb.minZ, maxZ: sb.maxZ, topY: y + sy, botY: y };
    solidBoxes.push(sb);
    walkableFloors.push(wf);
    _insertToGrid(_boxGrid, sb.minX, sb.maxX, sb.minZ, sb.maxZ, sb);
    _insertToGrid(_floorGrid, wf.minX, wf.maxX, wf.minZ, wf.maxZ, wf);
    wallMeshes.push(m);
    const dp = { mesh: m, box: sb, floor: wf, kind: 'crate' };
    dynamicProps.push(dp);
    return dp;
  }

  function spawnDynamicPickup(kind, x, y, z) {
    const pk = addPickup(kind === 'ammo' ? 'ammo' : 'medkit', x, z, true);
    pk.baseY = y + (kind === 'ammo' ? 0.24 : 0.26);
    pk.position.y = pk.baseY;
    pk.mesh.position.y = pk.baseY;
    dynamicProps.push({ kind: 'pickup', pickup: pk, mesh: pk.mesh });
    return pk;
  }

  function clearDynamicProps() {
    for (let i = dynamicProps.length - 1; i >= 0; i--) {
      const dp = dynamicProps[i];
      if (dp.mesh) mapGroup.remove(dp.mesh);
      if (dp.box) {
        const idx = solidBoxes.indexOf(dp.box);
        if (idx >= 0) solidBoxes.splice(idx, 1);
      }
      if (dp.floor) {
        const idx = walkableFloors.indexOf(dp.floor);
        if (idx >= 0) walkableFloors.splice(idx, 1);
      }
      if (dp.kind === 'crate' && dp.mesh) {
        const wi = wallMeshes.indexOf(dp.mesh);
        if (wi >= 0) wallMeshes.splice(wi, 1);
      }
      if (dp.pickup) {
        const pi = pickups.indexOf(dp.pickup);
        if (pi >= 0) pickups.splice(pi, 1);
      }
    }
    dynamicProps.length = 0;
  }

  // 5. Spawns y Waypoints de de_polvo
  const mkSpawn = (x, z, yaw) => {
    const v = new THREE.Vector3(x, getGroundHeight(x, z, 5.5), z);
    v.yaw = yaw;
    return v;
  };
  const allySpawns = [
    mkSpawn(-5.5, -57.0, Math.PI),
    mkSpawn(-2.8, -55.5, Math.PI),
    mkSpawn(0.0,  -57.0, Math.PI),
    mkSpawn(2.8,  -55.5, Math.PI),
    mkSpawn(5.5,  -57.0, Math.PI)
  ];
  const enemySpawns = [
    mkSpawn(-8.0, 64.2, 0),
    mkSpawn(-4.0, 65.0, 0),
    mkSpawn(0.0,  64.2, 0),
    mkSpawn(4.0,  65.0, 0),
    mkSpawn(8.0,  64.2, 0)
  ];
  const ffaSafeSpawns = [
    mkSpawn(-5.5, -57.0, Math.PI),
    mkSpawn(5.5,  -57.0, Math.PI),
    mkSpawn(-8.0,  64.2, 0),
    mkSpawn(8.0,   64.2, 0),
    mkSpawn(50.0, -42.0, 0),
    mkSpawn(-48.0,-42.0, 0),
    mkSpawn(44.0,  19.0, 0),
    mkSpawn(-47.0, 12.0, 0),
    mkSpawn(22.0, -12.0, Math.PI),
    mkSpawn(0.0,  -10.0, 0)
  ];
  const playerStartSpawn = mkSpawn(0.0, -56.0, Math.PI);

  const waypoints = [
    // CT & T Spawns
    new THREE.Vector3(0, 0, -56),
    new THREE.Vector3(-14, 0, -52),
    new THREE.Vector3(14, 0, -52),
    new THREE.Vector3(0, 4, 58),
    new THREE.Vector3(-16, 4, 54),
    new THREE.Vector3(24, 4, 52),
    // Mid / Suicide / Lower Mid
    new THREE.Vector3(0, 2, 34),
    new THREE.Vector3(0, 2, 16),
    new THREE.Vector3(0, 1.5, -5),
    new THREE.Vector3(0, 1.0, -21),
    new THREE.Vector3(0, 0, -37),
    // Long A route
    new THREE.Vector3(37, 2, 36),
    new THREE.Vector3(37, 1, 19),
    new THREE.Vector3(50, 1.5, 6),
    new THREE.Vector3(50, 3.0, -10),
    new THREE.Vector3(50, 4.0, -28),
    // Site A
    new THREE.Vector3(46, 4, -44),
    new THREE.Vector3(36, 4, -48),
    new THREE.Vector3(56, 4, -54),
    // Catwalk / Short A
    new THREE.Vector3(21, 2.2, 6),
    new THREE.Vector3(22, 4, -12),
    new THREE.Vector3(27, 4, -28),
    // B Tunnels & Site B
    new THREE.Vector3(-45, 3, 34),
    new THREE.Vector3(-47, 2, 12),
    new THREE.Vector3(-47, 1.5, -10),
    new THREE.Vector3(-48, 1, -38),
    new THREE.Vector3(-34, 1, -44),
    new THREE.Vector3(-54, 2.6, -58)
  ];

  function pickSpawn(team, mode, avoidList) {
    let pool = ffaSafeSpawns;
    if (mode === 'tdm') {
      pool = (team === 'blue' || team === 'ally') ? allySpawns : enemySpawns;
    }
    let best = pool[Math.floor(Math.random() * pool.length)];
    let bestScore = -1;
    for (let i = 0; i < pool.length; i++) {
      const sp = pool[i];
      let minD = 999;
      if (avoidList && avoidList.length) {
        for (let j = 0; j < avoidList.length; j++) {
          const a = avoidList[j];
          if (!a) continue;
          const d = Math.hypot(sp.x - a.x, sp.z - a.z);
          if (d < minD) minD = d;
        }
      }
      const sc = minD + Math.random() * 4.0;
      if (sc > bestScore) { bestScore = sc; best = sp; }
    }
    return best;
  }

  // Polvo atmosferico dorado flotando al sol (1 solo draw call)
  const _dustCount = 75;
  const _dustPos = new Float32Array(_dustCount * 3);
  const _dustDrift = new Float32Array(_dustCount);
  for (let i = 0; i < _dustCount; i++) {
    _dustPos[i * 3]     = ((i * 73.1) % 116) - 58;
    _dustPos[i * 3 + 1] = 1.0 + ((i * 19.7) % 9.5);
    _dustPos[i * 3 + 2] = ((i * 53.9) % 118) - 58;
    _dustDrift[i] = 0.35 + (i % 7) * 0.08;
  }
  const _dustGeo = new THREE.BufferGeometry();
  const _dustAttr = new THREE.BufferAttribute(_dustPos, 3);
  _dustGeo.setAttribute('position', _dustAttr);
  const _dustPoints = new THREE.Points(
    _dustGeo,
    new THREE.PointsMaterial({
      color: 0xffe8b8,
      size: 0.14,
      transparent: true,
      opacity: 0.34,
      depthWrite: false
    })
  );
  _dustPoints.frustumCulled = false;
  mapGroup.add(_dustPoints);

  let _dustLowMode = Boolean(window.__VF_LOW_END__);
  let _dustTick = 0;
  _dustPoints.visible = !_dustLowMode;
  function setLowMode(isLow) {
    _dustLowMode = Boolean(isLow);
    _dustPoints.visible = !_dustLowMode;
  }

  function update(dt, elapsed, player, audio, weapons) {
    if (!_dustLowMode) {
      _dustTick++;
      if ((_dustTick & 1) === 0) {
        const d2 = dt * 2;
        for (let i = 0; i < _dustCount; i++) {
          const ix = i * 3;
          _dustPos[ix] += _dustDrift[i] * d2;
          if (_dustPos[ix] > 58) _dustPos[ix] = -58;
          _dustPos[ix + 1] += Math.sin(elapsed * 0.55 + i) * 0.06 * d2;
        }
        _dustAttr.needsUpdate = true;
      }
    }

    const pPos = (player && player.alive && player.body) ? player.body.position : null;
    for (let i = 0; i < pickups.length; i++) {
      const pk = pickups[i];
      if (!pk.active) {
        pk.respawnTimer -= dt;
        if (pk.respawnTimer <= 0) {
          pk.active = true;
          pk.mesh.visible = true;
        }
        continue;
      }
      pk.mesh.rotation.y += dt * 1.15;
      pk.mesh.position.y = pk.baseY + Math.sin(elapsed * 2.4 + pk.phase) * 0.06;
      if (pk.mesh.userData && typeof pk.mesh.userData.setOpen === 'function') {
        pk.mesh.userData.setOpen(0.18 + Math.sin(elapsed * 2.2 + pk.phase) * 0.14);
      }
      if (pPos) {
        const dx = pPos.x - pk.position.x;
        const dy = pPos.y - pk.position.y;
        const dz = pPos.z - pk.position.z;
        if (dx * dx + dz * dz < 2.56 && Math.abs(dy) < 2.0) {
          let consumed = false;
          if (pk.type === 'medkit' && player.heal && player.heal(pk.heal || 40)) {
            consumed = true;
            if (player.game && player.game.hud && player.game.hud.showToast) {
              player.game.hud.showToast('+40 SALUD', false, 1.4);
            }
          } else if (pk.type === 'ammo') {
            const addedAmmo = (weapons && typeof weapons.addAmmo === 'function') ? weapons.addAmmo(0.5) : 0;
            const needsNades = (typeof player.grenades === 'number' && typeof player.maxGrenades === 'number')
              ? (player.grenades < player.maxGrenades)
              : false;
            if (addedAmmo > 0 || needsNades) {
              if (player.refillGrenades) player.refillGrenades();
              consumed = true;
              if (player.game && player.game.hud && player.game.hud.showToast) {
                player.game.hud.showToast('+MUNICIÓN Y GRANADAS', false, 1.4);
              }
            }
          }
          if (consumed) {
            pk.active = false;
            pk.respawnTimer = 18;
            pk.mesh.visible = false;
            if (audio && audio.playPickup) audio.playPickup(pk.type);
          }
        }
      }
    }
  }

  // 6. Grafo tactico de navegacion (41 nodos, 49 aristas verificadas, caminos O(1) Floyd-Warshall)
  const _navDefs = [
    [0, -56, 'CT', 'ct_center'],       // 0
    [-9, -52, 'CT', 'ct_west'],        // 1
    [14, -52, 'CT', 'ct_east'],        // 2
    [-10, -41, 'CT', 'ct_mid_w'],      // 3
    [0, -40, 'CT', 'ct_mid_c'],        // 4
    [24, -48, 'CT', 'ct_a_ramp_bot'],  // 5
    [38, -50, 'A', 'a_ramp_top'],      // 6
    [47, -43, 'A', 'site_a_center'],   // 7
    [59, -30, 'A', 'site_a_east'],     // 8
    [36, -32, 'A', 'site_a_short'],    // 9
    [50, -26, 'A', 'site_a_long'],     // 10
    [50, -10, 'A', 'long_a_mid'],      // 11
    [50, 8, 'A', 'long_a_cross'],      // 12
    [37, 19, 'A', 'long_doors_out'],   // 13
    [37, 35, 'A', 'long_doors_in'],    // 14
    [37, 51, 'A', 't_east_court'],     // 15
    [26, -24, 'A', 'short_a_arch'],    // 16
    [25.5, -10, 'A', 'catwalk_deck'],  // 17
    [21, 6, 'A', 'catwalk_bot'],       // 18
    [12, 9, 'MID', 'top_mid_cat'],     // 19
    [0, -30, 'MID', 'mid_doors_s'],    // 20
    [0, -18, 'MID', 'lower_mid'],      // 21
    [-4, -8, 'MID', 'mid_west'],       // 22
    [0, 14, 'MID', 'top_mid'],         // 23
    [0, 34, 'MID', 'suicide_bot'],     // 24
    [0, 48, 'MID', 'suicide_top'],     // 25
    [24, 56, 'T', 't_east'],           // 26
    [0, 58, 'T', 't_center'],          // 27
    [-24, 56, 'T', 't_west'],          // 28
    [-42, 54, 'T', 't_west_court'],    // 29
    [-45, 34, 'B', 'b_ramp_out'],      // 30
    [-47, 12, 'B', 'b_tun_south'],     // 31
    [-53, 0, 'B', 'b_tun_west'],       // 32
    [-41, 0, 'B', 'b_tun_east'],       // 33
    [-47, -12, 'B', 'b_tun_north'],    // 34
    [-28, -12, 'B', 'lower_b_tun'],    // 35
    [-47, -26, 'B', 'b_tun_exit'],     // 36
    [-47, -38, 'B', 'site_b_center'],  // 37
    [-32, -41, 'B', 'b_doors_in'],     // 38
    [3.8, -8, 'MID', 'mid_east'],      // 39
    [46, -29, 'A', 'site_a_front']     // 40
  ];
  const _navNodes = _navDefs.map((d, id) => ({
    id, x: d[0], y: getGroundHeight(d[0], d[1], 6.0), z: d[1], lane: d[2], zone: d[3], adj: []
  }));
  const _navEdges = [
    [0,1],[0,2],[0,4],[2,5],[3,4],[3,38],[4,20],
    [5,6],[6,7],[7,40],[8,10],[8,11],[40,9],[40,10],[9,16],
    [10,11],[11,12],[12,13],[13,14],[14,15],[15,26],
    [16,17],[17,18],[18,19],[19,23],
    [20,21],[21,22],[21,39],[21,35],[22,23],[39,23],[23,24],[24,25],
    [25,26],[25,27],[26,27],[27,28],[28,29],[29,30],
    [30,31],[31,32],[31,33],[32,34],[33,34],[34,35],[34,36],[36,37],[37,38],
    [10,7]
  ];
  const _nCount = _navNodes.length;
  const _distMat = new Float32Array(_nCount * _nCount);
  const _nextHop = new Int8Array(_nCount * _nCount);
  _distMat.fill(1e6);
  _nextHop.fill(-1);
  for (let i = 0; i < _nCount; i++) {
    _distMat[i * _nCount + i] = 0;
    _nextHop[i * _nCount + i] = i;
  }
  for (let i = 0; i < _navEdges.length; i++) {
    const u = _navEdges[i][0], v = _navEdges[i][1];
    const nu = _navNodes[u], nv = _navNodes[v];
    _navNodes[u].adj.push(v);
    _navNodes[v].adj.push(u);
    const w = Math.hypot(nv.x - nu.x, nv.z - nu.z) + Math.abs(nv.y - nu.y) * 1.4;
    _distMat[u * _nCount + v] = w;
    _distMat[v * _nCount + u] = w;
    _nextHop[u * _nCount + v] = v;
    _nextHop[v * _nCount + u] = u;
  }
  for (let k = 0; k < _nCount; k++) {
    for (let i = 0; i < _nCount; i++) {
      const dik = _distMat[i * _nCount + k];
      if (dik > 9e5) continue;
      for (let j = 0; j < _nCount; j++) {
        const alt = dik + _distMat[k * _nCount + j];
        if (alt < _distMat[i * _nCount + j]) {
          _distMat[i * _nCount + j] = alt;
          _nextHop[i * _nCount + j] = _nextHop[i * _nCount + k];
        }
      }
    }
  }
  const _laneMap = { A: [], B: [], MID: [], CT: [], T: [] };
  for (let i = 0; i < _nCount; i++) {
    const ln = _navNodes[i].lane;
    if (_laneMap[ln]) _laneMap[ln].push(i);
  }
  const navGraph = {
    nodes: _navNodes,
    count: _nCount,
    nearestNode(x, z, curY = 0) {
      let bestId = 0, bestScore = Infinity;
      for (let i = 0; i < _nCount; i++) {
        const n = _navNodes[i];
        const sc = Math.hypot(n.x - x, n.z - z) + Math.abs(n.y - curY) * 2.5;
        if (sc < bestScore) { bestScore = sc; bestId = i; }
      }
      return bestId;
    },
    nextNode(fromId, toId) {
      if (fromId < 0 || fromId >= _nCount || toId < 0 || toId >= _nCount) return -1;
      return _nextHop[fromId * _nCount + toId];
    },
    dist(fromId, toId) {
      if (fromId < 0 || fromId >= _nCount || toId < 0 || toId >= _nCount) return 1e6;
      return _distMat[fromId * _nCount + toId];
    },
    getLaneNodes(lane) {
      return _laneMap[lane] || _laneMap.MID;
    }
  };

  return {
    name: 'de_polvo',
    group: mapGroup,
    wallMeshes,
    solidBoxes,
    walkableFloors,
    ramps,
    radarPrims,
    callouts: DE_POLVO_CALLOUTS,
    pickups,
    medkits: pickups.filter((p) => p.type === 'medkit'),
    navGraph,
    bounds: 66.5,
    minX: -66.5, maxX: 66.5,
    minZ: -66.5, maxZ: 67.8,
    safeZonesActive: false,
    safeZones: null,
    allySpawns,
    enemySpawns,
    ffaSafeSpawns,
    playerStartSpawn,
    waypoints,
    getNearbySolidBoxes,
    getGroundHeight,
    getCeilingHeight,
    pickSpawn,
    setSafeZonesActive() {},
    isInsideSafeZone() { return false; },
    getBlockedGateBoxes() { return null; },
    spawnDynamicCrate,
    spawnDynamicPickup,
    clearDynamicProps,
    setLowMode,
    update
  };
}

class VFXManager {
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
