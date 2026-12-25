import * as THREE from 'three';

// ============================================================================
// MODULO 5: GRAFICOS PBR DIURNOS, SKY DOME VOLUMETRICO, MAPA MILITAR Y VFX
// Sin import/export: se concatena dentro de un unico <script type="module">.
// ============================================================================

export class GraphicsManager {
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

  static MAP_THEMES = {
    desert: {
      zenith: 0x2e6db4,
      mid: 0x7caad4,
      horizon: 0xdfcda9,
      ground: 0x9a825c,
      fog: 0xd8c7a6,
      sunColor: 0xfff2d2,
      sunPos: [62, 86, 44],
      hemiSky: 0xffe9c2,
      hemiGround: 0x6b563c,
      hemiBase: 1.05,
      dirColor: 0xfff2d6,
      dirIntensity: 1.95,
      fogScale: 1.0
    },
    arctic: {
      zenith: 0x3b6fa0,
      mid: 0x8eb8dc,
      horizon: 0xd8e8f5,
      ground: 0xa8bfd0,
      fog: 0xcfe2f2,
      sunColor: 0xfff8eb,
      sunPos: [55, 72, 48],
      hemiSky: 0xe6f4ff,
      hemiGround: 0x5c748c,
      hemiBase: 1.15,
      dirColor: 0xfff8eb,
      dirIntensity: 1.85,
      fogScale: 1.08
    },
    dusk: {
      zenith: 0x162238,
      mid: 0x3a4864,
      horizon: 0x7c6052,
      ground: 0x2b2930,
      fog: 0x343d50,
      sunColor: 0xffb878,
      sunPos: [-65, 58, 52],
      hemiSky: 0x8aa8d6,
      hemiGround: 0x5a4c44,
      hemiBase: 1.32,
      dirColor: 0xffb878,
      dirIntensity: 1.85,
      fogScale: 1.18
    },
    jungle: {
      zenith: 0x2c6e78,
      mid: 0x6ea89c,
      horizon: 0xc2d4b8,
      ground: 0x4e6644,
      fog: 0xb0c9aa,
      sunColor: 0xfff0c4,
      sunPos: [58, 84, -40],
      hemiSky: 0xe2f5d4,
      hemiGround: 0x4b5e36,
      hemiBase: 1.12,
      dirColor: 0xfff0c4,
      dirIntensity: 1.95,
      fogScale: 1.12
    },
    metro: {
      zenith: 0x162844,
      mid: 0x355374,
      horizon: 0x5c7c9e,
      ground: 0x2c3440,
      fog: 0x2a3f5a,
      sunColor: 0xfff0d4,
      sunPos: [55, 86, 48],
      hemiSky: 0xcbe4ff,
      hemiGround: 0x3b4252,
      hemiBase: 1.28,
      dirColor: 0xfff0d4,
      dirIntensity: 1.75,
      fogScale: 1.15
    },
    noon: {
      zenith: 0x1d6fd6,
      mid: 0x7cb8f0,
      horizon: 0xcfe8ff,
      ground: 0x6c7d8e,
      fog: 0xbce0fa,
      sunColor: 0xfff8e6,
      sunPos: [68, 96, 48],
      hemiSky: 0xffffff,
      hemiGround: 0x5c728a,
      hemiBase: 1.14,
      dirColor: 0xfff8e6,
      dirIntensity: 2.0,
      fogScale: 0.96
    },
    bunker: {
      zenith: 0x0f1d33,
      mid: 0x1f3554,
      horizon: 0x3a5678,
      ground: 0x1f2833,
      fog: 0x1d2e44,
      sunColor: 0xe0f2fe,
      sunPos: [-54, 88, 52],
      hemiSky: 0xbae6fd,
      hemiGround: 0x2c3a4c,
      hemiBase: 1.35,
      dirColor: 0xe0f2fe,
      dirIntensity: 1.68,
      fogScale: 1.2
    },
    neon: {
      zenith: 0x0e1328,
      mid: 0x252042,
      horizon: 0x45315c,
      ground: 0x1c1e2a,
      fog: 0x211c3a,
      sunColor: 0xc2f2ff,
      sunPos: [-60, 82, 54],
      hemiSky: 0xc2b8f0,
      hemiGround: 0x23293a,
      hemiBase: 1.34,
      dirColor: 0xb2e6ff,
      dirIntensity: 1.55,
      fogScale: 1.18
    },
    volcano: {
      zenith: 0x26151c,
      mid: 0x522826,
      horizon: 0x8a422b,
      ground: 0x36201a,
      fog: 0x46251f,
      sunColor: 0xffd0a0,
      sunPos: [-68, 74, 48],
      hemiSky: 0xffd4ad,
      hemiGround: 0x4f2419,
      hemiBase: 1.24,
      dirColor: 0xffc088,
      dirIntensity: 1.85,
      fogScale: 1.12
    }
  };

  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.quality = 'medium';
    this.activeTheme = 'desert';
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

    const theme = GraphicsManager.MAP_THEMES[this.activeTheme] || GraphicsManager.MAP_THEMES.desert;
    if (this.scene.fog) this.scene.fog.density = preset.fogDensity * (theme.fogScale || 1.0);
    if ('environmentIntensity' in this.scene) {
      this.scene.environmentIntensity = preset.envIntensity;
    }
    if (this.hemiLight) {
      this.hemiLight.intensity = preset.usePMREM ? (theme.hemiBase + 0.16 * preset.envIntensity) : (theme.hemiBase + 0.42);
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

  applyMapTheme(themeId) {
    const key = GraphicsManager.MAP_THEMES[themeId] ? themeId : 'desert';
    const t = GraphicsManager.MAP_THEMES[key];
    this.activeTheme = key;
    const preset = GraphicsManager.PRESETS[this.quality] || GraphicsManager.PRESETS.medium;

    this.renderer.setClearColor(t.fog, 1);
    if (this.scene.background && this.scene.background.setHex) {
      this.scene.background.setHex(t.fog);
    } else {
      this.scene.background = new THREE.Color(t.fog);
    }
    if (this.scene.fog) {
      this.scene.fog.color.setHex(t.fog);
      this.scene.fog.density = preset.fogDensity * (t.fogScale || 1.0);
    }
    if (this.skyUniforms) {
      this.skyUniforms.uZenith.value.setHex(t.zenith);
      this.skyUniforms.uMid.value.setHex(t.mid);
      this.skyUniforms.uHorizon.value.setHex(t.horizon);
      this.skyUniforms.uGround.value.setHex(t.ground);
      this.skyUniforms.uSunColor.value.setHex(t.sunColor);
      this.skyUniforms.uSunDir.value.set(t.sunPos[0], t.sunPos[1], t.sunPos[2]).normalize();
    }
    if (this.hemiLight) {
      this.hemiLight.color.setHex(t.hemiSky);
      this.hemiLight.groundColor.setHex(t.hemiGround);
      this.hemiLight.intensity = preset.usePMREM ? (t.hemiBase + 0.16 * preset.envIntensity) : (t.hemiBase + 0.42);
    }
    if (this.dirLight) {
      this.dirLight.color.setHex(t.dirColor);
      this.dirLight.intensity = t.dirIntensity;
      this.dirLight.position.set(t.sunPos[0], t.sunPos[1], t.sunPos[2]);
      this.dirLight.updateMatrix();
    }
    if (this.renderer.shadowMap.enabled) {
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

