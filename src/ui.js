import { NANO_BANANA_TEXTURES, VF_TEST_UNLOCK_ALL_SKINS, WEAPON_SKINS } from './textures.js';
import { OPTIC_CATALOG, getOpticMeta, drawOpticReticle } from './optics.js';
import { WEAPON_SPECS } from './weapons.js';
import { MAP_POOL } from './map.js';
import { VF_SETTINGS_KEY, VF_TOUCH_LAYOUT_KEY, VF_DEFAULT_SETTINGS, vfEl, vfClamp, vfClearChildren, vfCreateGrenadeSvg } from './utils.js';

/* =====================================================================
 * 4. SETTINGS, CINEMATIC LOADING, AUTH, MP LOBBY, FULLSCREEN & TOUCH EDITOR
 * ===================================================================== */
export class SettingsAndMenuUI {
  constructor(game) {
    this.game = game;
    this.settings = Object.assign({}, VF_DEFAULT_SETTINGS);
    this.matchConfig = { mode: 'ffa', difficulty: 'normal', botCount: 6 };
    this.hudEditing = false;
    this._savedTouchLayout = {};
    this._tempTouchLayout = {};
    this._loadingRaf = 0;
    this._armoryWeaponIdx = 0;
    this._loadoutDraft = [0, 1];

    const bannerImg = vfEl('menu-skins-banner-img');
    if (bannerImg && typeof NANO_BANANA_TEXTURES !== 'undefined' && NANO_BANANA_TEXTURES.skinsBanner) {
      bannerImg.src = NANO_BANANA_TEXTURES.skinsBanner;
    }

    this._loadSettings();
    this._loadTouchLayout();
    this._bindMenu();
    this._bindArmory();
    this._bindLoadoutPicker();
    this._bindFullscreen();
    this._bindMatchConfig();
    this._bindSettings();
    this._bindTouchControls();
    this._bindAdminPanel();
    this._bindSocial();
    this._bindChat();
    this._bindMultiplayerLobby();
    this._bindGlobalKeys();
    this._applySettings();
    this._initRangeFallback();
    if (this.game.armory) this.game.armory.syncUI();
  }

  _loadSettings() {
    let hasSaved = false;
    try {
      const raw = localStorage.getItem(VF_SETTINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          this.settings = Object.assign({}, VF_DEFAULT_SETTINGS, parsed);
          hasSaved = true;
        }
      }
    } catch {
      this.settings = Object.assign({}, VF_DEFAULT_SETTINGS);
    }
    if (!hasSaved && window.__VF_LOW_END__) {
      this.settings.graphics = 'low';
    }
    if (!hasSaved && !this.game.isTouch) {
      this.settings.aimAssist = 'off';
    }
  }

  _saveSettings() {
    try {
      localStorage.setItem(VF_SETTINGS_KEY, JSON.stringify(this.settings));
    } catch { /* ignore */ }
  }

  _applySettings() {
    const s = this.settings;
    if (this.game.player) {
      this.game.player.sensitivity = Number(s.sensitivity) || 1.0;
      this.game.player.invertY = Boolean(s.invertY);
      this.game.player.adsFire = Boolean(s.adsFire);
      const rawAa = s.aimAssist;
      const aaLvl = (rawAa === 'off' || rawAa === 'medium' || rawAa === 'max') ? rawAa : (rawAa === false ? 'off' : 'max');
      this.game.player.aimAssistLevel = aaLvl;
      this.game.player.aimAssist = aaLvl !== 'off';
    }
    if (this.game.hud) {
      this.game.hud.setShowFps(Boolean(s.showFps));
      this.game.hud.setCrosshairStyle(s.crosshair);
    }
    if (this.game.camera) {
      const fov = vfClamp(Number(s.fov) || 75, 65, 95);
      this.game.camera.fov = fov;
      if (this.game.weapons) this.game.weapons.baseFov = fov;
      if (this.game.camera.updateProjectionMatrix) this.game.camera.updateProjectionMatrix();
    }
    if (this.game.audio) {
      if (typeof this.game.audio.setMuted === 'function') this.game.audio.setMuted(!s.sound);
      const vol = (Number(s.volume) || 0) / 100;
      if (typeof this.game.audio.setMasterVolume === 'function') this.game.audio.setMasterVolume(vol);
      else if (typeof this.game.audio.setVolume === 'function') this.game.audio.setVolume(vol);
    }
    if (this.game.applyGraphicsQuality) {
      this.game.applyGraphicsQuality(s.graphics);
    }
    if (this.game.setAutoFps) {
      this.game.setAutoFps(s.autoFps !== false);
    }
    this._reflectSettingsUI();
  }

  _reflectSettingsUI() {
    const s = this.settings;
    document.querySelectorAll('#settings-screen [data-gfx]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.gfx === s.graphics);
    });
    document.querySelectorAll('#settings-screen [data-crosshair]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.crosshair === s.crosshair);
    });
    const fov = vfEl('set-fov');
    if (fov) { fov.value = String(s.fov); const v = vfEl('set-fov-val'); if (v) v.textContent = s.fov + '°'; }
    const sens = vfEl('set-sens');
    if (sens) { sens.value = String(s.sensitivity); const v = vfEl('set-sens-val'); if (v) v.textContent = Number(s.sensitivity).toFixed(1); }
    const vol = vfEl('set-volume');
    if (vol) { vol.value = String(s.volume); const v = vfEl('set-volume-val'); if (v) v.textContent = s.volume + '%'; }
    const snd = vfEl('set-sound'); if (snd) snd.checked = Boolean(s.sound);
    const fps = vfEl('set-fps'); if (fps) fps.checked = Boolean(s.showFps);
    const inv = vfEl('set-invert-y'); if (inv) inv.checked = Boolean(s.invertY);
    const afps = vfEl('set-auto-fps'); if (afps) afps.checked = s.autoFps !== false;
    const adsF = vfEl('set-ads-fire'); if (adsF) adsF.checked = Boolean(s.adsFire);
    const rawAa = s.aimAssist;
    const aaLvl = (rawAa === 'off' || rawAa === 'medium' || rawAa === 'max') ? rawAa : (rawAa === false ? 'off' : 'max');
    document.querySelectorAll('#settings-screen [data-aim-assist]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.aimAssist === aaLvl);
    });
  }

  _initRangeFallback() {
    if (typeof CSS !== 'undefined' && CSS.supports && CSS.supports('accent-color', 'auto')) return;
    document.querySelectorAll('input[type="range"]').forEach((slider) => {
      const update = () => {
        const min = Number(slider.min) || 0;
        const max = Number(slider.max) || 100;
        const pct = ((Number(slider.value) - min) / Math.max(0.001, max - min)) * 100;
        slider.style.setProperty('--progress', pct.toFixed(1) + '%');
      };
      update();
      slider.addEventListener('input', update);
    });
  }

  hideAllScreens() {
    const ids = [
      'loading-screen', 'menu-screen', 'skins-screen', 'loadout-screen',
      'match-config-screen', 'settings-screen', 'pause-screen', 'gameover-screen',
      'mp-lobby-screen', 'social-screen'
    ];
    for (const id of ids) {
      const el = vfEl(id);
      if (el) el.hidden = true;
    }
    if (this.game && this.game.closeArmoryPreview) {
      this.game.closeArmoryPreview();
    }
  }

  showScreen(id) {
    this.hideAllScreens();
    const target = vfEl(id);
    if (target) target.hidden = false;
    if (id === 'settings-screen') {
      this._reflectSettingsUI();
    }
    if (id !== 'skins-screen' && this.game.closeArmoryPreview) {
      this.game.closeArmoryPreview();
    }
    if (id === 'menu-screen') {
      if (this.game.online && typeof this.game.online.disconnect === 'function') {
        this.game.online.disconnect();
      }
      if (this.game.match) {
        this.game.match.isOnline = false;
        this.game.match.isSpectator = false;
        this.game.match.state = 'menu';
      }
      if (this.game.player) {
        this.game.player.spectating = false;
      }
      const deathOv = vfEl('death-overlay');
      if (deathOv) deathOv.hidden = true;
      const specBar = vfEl('spectator-bar');
      if (specBar) specBar.hidden = true;
      const roundBan = vfEl('round-banner');
      if (roundBan) roundBan.hidden = true;
      const specExit = vfEl('btn-spec-exit');
      if (specExit) specExit.hidden = true;
      if (this.game.hud) this.game.hud.setVisible(false);
      this.setTouchGameplayVisible(false);
      if (this.game.armory) this.game.armory.syncUI();
      const mapRef = this.game.map || this.game.arena;
      if (mapRef && mapRef.setSafeZonesActive) mapRef.setSafeZonesActive(false);
      if (this.game.social && this.game.social.setPresence) {
        this.game.social.setPresence('online', null);
      }
      const chatPanel = vfEl('mp-chat-panel');
      if (chatPanel) chatPanel.hidden = true;
    }
  }

  /* ----- Cinematic Loading Sequence ----- */
  runLoadingSequence(onComplete) {
    const screen = vfEl('loading-screen');
    const bar = vfEl('loading-bar');
    const pb = vfEl('loading-progressbar');
    const pctEl = vfEl('loading-pct');
    const phaseEl = vfEl('loading-phase');
    const canvas = vfEl('loading-bg-canvas');
    if (screen) screen.hidden = false;

    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const durationMs = reduceMotion ? 750 : 3000;
    const phases = [
      [0.00, 'INICIALIZANDO MOTOR 3D...'],
      [0.24, 'GENERANDO TEXTURAS PBR Y ARENA...'],
      [0.50, 'CALIBRANDO ARMAS Y BALÍSTICA...'],
      [0.72, 'INICIANDO BOTS TÁCTICOS IA...'],
      [0.88, 'CARGANDO ARMERÍA Y SKINS...'],
      [0.98, 'LISTO PARA DESPLIEGUE']
    ];

    const ctx = canvas ? canvas.getContext('2d') : null;
    const particles = [];
    for (let i = 0; i < 42; i++) {
      particles.push({
        x: Math.random(),
        y: Math.random(),
        r: 1 + Math.random() * 2.2,
        vx: (Math.random() - 0.5) * 0.015,
        vy: -0.01 - Math.random() * 0.02,
        a: 0.25 + Math.random() * 0.5
      });
    }

    const startTime = performance.now();
    const renderFrame = (now) => {
      const elapsed = now - startTime;
      const p = vfClamp(elapsed / durationMs, 0, 1);
      const eased = 1 - Math.pow(1 - p, 2.2);

      if (bar) bar.style.transform = `scaleX(${Math.max(0.02, eased)})`;
      const pct = Math.round(eased * 100);
      if (pctEl) pctEl.textContent = pct + '%';
      if (pb) pb.setAttribute('aria-valuenow', String(pct));

      if (phaseEl) {
        let label = phases[0][1];
        for (const [threshold, txt] of phases) {
          if (eased >= threshold) label = txt;
        }
        phaseEl.textContent = label;
      }

      if (ctx && canvas) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = Math.floor(window.innerWidth * dpr);
        const h = Math.floor(window.innerHeight * dpr);
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        ctx.clearRect(0, 0, w, h);
        const cx = w * 0.5;
        const cy = h * 0.48;
        const maxR = Math.min(w, h) * 0.48;

        // Tactical grid
        ctx.strokeStyle = 'rgba(229, 216, 184, 0.045)';
        ctx.lineWidth = Math.max(1, dpr);
        const step = Math.round(48 * dpr);
        ctx.beginPath();
        for (let x = 0; x < w; x += step) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
        for (let y = 0; y < h; y += step) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
        ctx.stroke();

        // Concentric radar rings
        ctx.strokeStyle = 'rgba(242, 188, 79, 0.14)';
        for (let i = 1; i <= 4; i++) {
          ctx.beginPath();
          ctx.arc(cx, cy, (maxR * i) / 4, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Radar sweep wedge
        if (!reduceMotion) {
          const ang = (elapsed * 0.0014) % (Math.PI * 2);
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(ang);
          const grad = ctx.createLinearGradient(0, 0, maxR, 0);
          grad.addColorStop(0, 'rgba(242, 188, 79, 0.22)');
          grad.addColorStop(1, 'rgba(242, 188, 79, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.arc(0, 0, maxR, -0.45, 0.08);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        // Drifting particles
        for (const pt of particles) {
          if (!reduceMotion) {
            pt.x = (pt.x + pt.vx * 0.016 + 1) % 1;
            pt.y = (pt.y + pt.vy * 0.016 + 1) % 1;
          }
          ctx.fillStyle = `rgba(242, 188, 79, ${pt.a})`;
          ctx.beginPath();
          ctx.arc(pt.x * w, pt.y * h, pt.r * dpr, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (p < 1) {
        this._loadingRaf = requestAnimationFrame(renderFrame);
      } else {
        if (screen) screen.classList.add('is-leaving');
        setTimeout(() => {
          if (screen) {
            screen.hidden = true;
            screen.classList.remove('is-leaving');
          }
          this.showScreen('menu-screen');
          if (typeof onComplete === 'function') onComplete();
        }, reduceMotion ? 60 : 420);
      }
    };

    this._loadingRaf = requestAnimationFrame(renderFrame);
  }

  /* ----- Event Bindings ----- */
  _bindMenu() {
    const on = (id, fn) => { const el = vfEl(id); if (el) el.addEventListener('click', fn); };
    on('btn-play-solo', () => this.showScreen('match-config-screen'));
    on('btn-open-skins', () => this.openArmory());
    on('btn-open-multiplayer', () => this.openMultiplayerLobby());
    on('btn-close-mp-lobby', () => this.showScreen('menu-screen'));
    on('btn-open-settings', () => {
      this._returnScreen = 'menu-screen';
      this.showScreen('settings-screen');
    });
    on('btn-pause-hud', () => this.game.match && this.game.match.pause());
    on('btn-resume', () => this.game.match && this.game.match.resume());
    on('btn-pause-settings', () => {
      this._returnScreen = 'pause-screen';
      this.showScreen('settings-screen');
    });
    on('btn-pause-menu', () => this.showScreen('menu-screen'));
    on('btn-go-rematch', () => {
      this.hideAllScreens();
      if (this.game.match) {
        this.game.match.startMatch({
          mode: this.game.match.mode,
          difficulty: this.game.match.difficulty,
          botCount: this.game.match.botCount
        });
      }
    });
    on('btn-go-menu', () => this.showScreen('menu-screen'));
  }

  openArmory() {
    this.showScreen('skins-screen');
    this._renderArmoryWeaponTabs();
    this._renderArmorySkins();
    this._renderArmoryOptics();
    this._renderArmoryGrenades();
    this._setArmoryTab(this._armoryTab || 'skins');
    if (this._armoryTab !== 'grenades') {
      this._selectArmoryWeapon(this._armoryWeaponIdx);
    }
    if (this.game.armory) this.game.armory.syncUI();
  }

  _setArmoryTab(tab) {
    this._armoryTab = (tab === 'optics' || tab === 'grenades') ? tab : 'skins';
    const bS = vfEl('btn-armory-tab-skins');
    const bO = vfEl('btn-armory-tab-optics');
    const bG = vfEl('btn-armory-tab-grenades');
    const gS = vfEl('armory-skins-grid');
    const gO = vfEl('armory-optics-grid');
    const gG = vfEl('armory-grenades-grid');
    const wTabs = vfEl('armory-weapon-tabs');
    if (bS) { bS.classList.toggle('is-active', this._armoryTab === 'skins'); bS.setAttribute('aria-selected', String(this._armoryTab === 'skins')); }
    if (bO) { bO.classList.toggle('is-active', this._armoryTab === 'optics'); bO.setAttribute('aria-selected', String(this._armoryTab === 'optics')); }
    if (bG) { bG.classList.toggle('is-active', this._armoryTab === 'grenades'); bG.setAttribute('aria-selected', String(this._armoryTab === 'grenades')); }
    if (gS) gS.hidden = this._armoryTab !== 'skins';
    if (gO) gO.hidden = this._armoryTab !== 'optics';
    if (gG) gG.hidden = this._armoryTab !== 'grenades';
    if (wTabs) wTabs.hidden = this._armoryTab === 'grenades';

    if (this._armoryTab === 'grenades') {
      this._renderArmoryGrenades();
      const armory = this.game.armory;
      const gt = (armory && armory.equippedGrenade) || 'frag';
      const gs = (armory && armory.grenadeSkin) || 'default';
      this._previewArmoryGrenade(gt, gt === 'frag' ? gs : 'default');
    } else if (this.game.openArmoryPreview) {
      this._selectArmoryWeapon(this._armoryWeaponIdx);
    }
  }

  _previewArmoryGrenade(type, skinId) {
    const safeType = (type === 'smoke' || type === 'molotov') ? type : 'frag';
    const safeSkin = (safeType === 'frag' && skinId === 'navidad') ? 'navidad' : 'default';
    const nm = vfEl('armory-weapon-name');
    const rl = vfEl('armory-weapon-role');
    const op = vfEl('armory-weapon-optic');
    if (safeType === 'smoke') {
      if (nm) nm.textContent = 'HUMO M18';
      if (rl) rl.textContent = 'ARROJADIZO · CORTINA';
      if (op) op.textContent = 'BLOQUEA VISIÓN 11s';
    } else if (safeType === 'molotov') {
      if (nm) nm.textContent = 'MOLOTOV';
      if (rl) rl.textContent = 'ARROJADIZO · INCENDIARIO';
      if (op) op.textContent = 'FUEGO EN ÁREA 7.5s';
    } else if (safeSkin === 'navidad') {
      if (nm) nm.textContent = 'HIELO NAVIDAD';
      if (rl) rl.textContent = 'SKIN ESPECIAL · FRAG';
      if (op) op.textContent = 'ESTELA Y EXPLOSIÓN GÉLIDA';
    } else {
      if (nm) nm.textContent = 'FRAG M67';
      if (rl) rl.textContent = 'ARROJADIZO · EXPLOSIVO';
      if (op) op.textContent = 'FRAGMENTACIÓN ESTÁNDAR';
    }
    if (this.game.openArmoryGrenadePreview) {
      this.game.openArmoryGrenadePreview(safeType, safeSkin);
    }
  }

  _renderArmoryGrenades() {
    const grid = vfEl('armory-grenades-grid');
    if (!grid || !this.game.armory) return;
    vfClearChildren(grid);
    const armory = this.game.armory;
    const eqType = armory.equippedGrenade || 'frag';
    const eqSkin = armory.grenadeSkin || 'default';
    const cards = [
      { id: 'frag_std', type: 'frag', skin: 'default', name: 'Frag M67', sub: 'EXPLOSIVA', tag: 'ESTÁNDAR', thumbCls: 'gren-thumb-frag', cardCls: '' },
      { id: 'frag_xmas', type: 'frag', skin: 'navidad', name: 'Hielo Navidad', sub: 'SKIN FRAG', tag: 'PRUEBA', thumbCls: 'gren-thumb-xmas', cardCls: ' gren-card-xmas' },
      { id: 'smoke', type: 'smoke', skin: 'default', name: 'Humo M18', sub: 'TÁCTICA', tag: 'CORTINA', thumbCls: 'gren-thumb-smoke', cardCls: '' },
      { id: 'molotov', type: 'molotov', skin: 'default', name: 'Molotov', sub: 'INCENDIARIA', tag: 'FUEGO', thumbCls: 'gren-thumb-molotov', cardCls: '' }
    ];
    for (const c of cards) {
      const isActive = (c.type === 'frag')
        ? (eqType === 'frag' && eqSkin === c.skin)
        : (eqType === c.type);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'optic-card' + c.cardCls + (isActive ? ' is-equipped' : '');
      card.dataset.grenCard = c.id;

      const thumb = document.createElement('div');
      thumb.className = 'gren-thumb-badge ' + c.thumbCls;
      thumb.appendChild(vfCreateGrenadeSvg(c.id, 34));

      const nameEl = document.createElement('div');
      nameEl.className = 'optic-card-name';
      nameEl.textContent = c.name;

      const meta = document.createElement('div');
      meta.className = 'optic-card-meta';
      const subEl = document.createElement('span');
      subEl.textContent = c.sub;
      const stEl = document.createElement('span');
      stEl.textContent = isActive ? 'ACTIVA' : c.tag;
      meta.append(subEl, stEl);

      card.append(thumb, nameEl, meta);
      card.addEventListener('click', () => {
        if (c.type === 'frag') {
          armory.equipGrenadeSkin(c.skin);
        }
        armory.equipGrenade(c.type);
        this._previewArmoryGrenade(c.type, c.skin);
        this._renderArmoryGrenades();
        if (this.game.hud && this.game.hud.showToast) {
          this.game.hud.showToast(`Granada equipada: ${c.name}`, false, 1.8);
        }
      });
      grid.appendChild(card);
    }
  }

  _syncGrenadeSelectors() {
    const armory = this.game && this.game.armory;
    if (!armory) return;
    const gt = armory.equippedGrenade || 'frag';
    const gs = armory.grenadeSkin || 'default';
    document.querySelectorAll('#loadout-grenade-row .loadout-gren-btn[data-gren]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.gren === gt);
    });
    document.querySelectorAll('#admin-gren-grid [data-agren]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.agren === gt);
    });
    const xBtn = vfEl('btn-admin-gren-skin');
    const xLbl = vfEl('admin-gren-skin-lbl');
    if (xBtn) {
      const on = gs === 'navidad';
      xBtn.classList.toggle('is-active', on);
      if (xLbl) {
        xLbl.textContent = on ? 'Granada Navidad: ON' : 'Granada Navidad: OFF';
      }
    }
    const gG = vfEl('armory-grenades-grid');
    if (gG && !gG.hidden) {
      this._renderArmoryGrenades();
    }
  }

  _bindArmory() {
    const closeBtn = vfEl('btn-close-skins');
    if (closeBtn) closeBtn.addEventListener('click', () => this.showScreen('menu-screen'));
    const tabS = vfEl('btn-armory-tab-skins');
    if (tabS) tabS.addEventListener('click', () => this._setArmoryTab('skins'));
    const tabO = vfEl('btn-armory-tab-optics');
    if (tabO) tabO.addEventListener('click', () => { this._setArmoryTab('optics'); this._renderArmoryOptics(); });
    const tabG = vfEl('btn-armory-tab-grenades');
    if (tabG) tabG.addEventListener('click', () => this._setArmoryTab('grenades'));

    const stage = vfEl('armory-stage-touch');
    if (stage) {
      let dragging = false;
      let lastX = 0;
      let lastY = 0;
      stage.addEventListener('pointerdown', (e) => {
        dragging = true;
        lastX = e.clientX;
        lastY = e.clientY;
        stage.setPointerCapture(e.pointerId);
      });
      stage.addEventListener('pointermove', (e) => {
        if (!dragging || !this.game.armoryPreview) return;
        this.game.armoryPreview.yaw += (e.clientX - lastX) * 0.012;
        this.game.armoryPreview.pitch = vfClamp(this.game.armoryPreview.pitch + (e.clientY - lastY) * 0.007, -0.55, 0.55);
        lastX = e.clientX;
        lastY = e.clientY;
      });
      const stop = () => { dragging = false; };
      stage.addEventListener('pointerup', stop);
      stage.addEventListener('pointercancel', stop);
    }
  }

  _selectArmoryWeapon(idx) {
    const specs = (typeof WEAPON_SPECS !== 'undefined') ? WEAPON_SPECS : [];
    const safe = Math.max(0, Math.min(specs.length - 1, Number(idx) || 0));
    this._armoryWeaponIdx = safe;
    document.querySelectorAll('#armory-weapon-tabs .armory-wtab').forEach((b) => {
      b.classList.toggle('is-active', Number(b.dataset.widx) === safe);
    });
    const sp = specs[safe];
    const nm = vfEl('armory-weapon-name');
    const rl = vfEl('armory-weapon-role');
    if (nm && sp) nm.textContent = sp.id;
    if (rl && sp) rl.textContent = sp.label;
    this._updateArmoryOpticLabel();
    this._renderArmoryOptics();
    if (this.game.openArmoryPreview) {
      this.game.openArmoryPreview(safe);
    }
  }

  _updateArmoryOpticLabel() {
    const el = vfEl('armory-weapon-optic');
    if (!el || !this.game.armory || typeof getOpticMeta !== 'function') return;
    const oMeta = getOpticMeta(this.game.armory.getOpticId(this._armoryWeaponIdx));
    el.textContent = `MIRA: ${oMeta.name} (${oMeta.mag})`;
  }

  _renderArmoryOptics() {
    const grid = vfEl('armory-optics-grid');
    if (!grid || typeof OPTIC_CATALOG === 'undefined' || !this.game.armory) return;
    vfClearChildren(grid);
    const curOpticId = this.game.armory.getOpticId(this._armoryWeaponIdx);
    for (const o of OPTIC_CATALOG) {
      const isEq = o.id === curOpticId;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'optic-card' + (isEq ? ' is-equipped' : '');
      card.dataset.opticId = o.id;

      const thumb = document.createElement('canvas');
      thumb.className = 'optic-thumb';
      thumb.width = 104; thumb.height = 56;
      if (typeof drawOpticReticle === 'function') {
        drawOpticReticle(o.id, thumb.getContext('2d'), 104, 56, { brightness: 1.05 });
      }

      const nameEl = document.createElement('div');
      nameEl.className = 'optic-card-name';
      nameEl.textContent = o.name;

      const meta = document.createElement('div');
      meta.className = 'optic-card-meta';
      const magEl = document.createElement('span');
      magEl.textContent = o.mag;
      const stEl = document.createElement('span');
      stEl.textContent = isEq ? 'ACTIVA' : 'EQUIPAR';
      meta.append(magEl, stEl);

      card.append(thumb, nameEl, meta);
      card.addEventListener('click', () => {
        this.game.armory.equipOptic(this._armoryWeaponIdx, o.id);
        this._updateArmoryOpticLabel();
        this._renderArmoryOptics();
        if (this.game.reframeArmoryPreview) this.game.reframeArmoryPreview();
        if (this.game.hud && this.game.hud.showToast) {
          this.game.hud.showToast(`Mira equipada: ${o.name}`, false, 1.8);
        }
      });
      grid.appendChild(card);
    }
  }

  _renderArmoryWeaponTabs() {
    const wrap = vfEl('armory-weapon-tabs');
    if (!wrap) return;
    vfClearChildren(wrap);
    const specs = (typeof WEAPON_SPECS !== 'undefined') ? WEAPON_SPECS : [];
    specs.forEach((sp, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'armory-wtab' + (i === this._armoryWeaponIdx ? ' is-active' : '');
      btn.dataset.widx = String(i);
      btn.textContent = sp.shortLabel || sp.id;
      btn.addEventListener('click', () => this._selectArmoryWeapon(i));
      wrap.appendChild(btn);
    });
  }

  _renderArmorySkins() {
    const grid = vfEl('armory-skins-grid');
    if (!grid || !this.game.armory) return;
    vfClearChildren(grid);
    const cat = this.game.armory.getCatalog();
    const tabBtn = vfEl('btn-armory-tab-skins');
    if (tabBtn) tabBtn.textContent = `SKINS (${cat.length})`;
    const equipped = this.game.armory.equippedSkin;
    const texSrc = (typeof NANO_BANANA_TEXTURES !== 'undefined') ? NANO_BANANA_TEXTURES : {};

    const makeLockSvg = () => {
      const ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('width', '12');
      svg.setAttribute('height', '12');
      svg.setAttribute('aria-hidden', 'true');
      const rect = document.createElementNS(ns, 'rect');
      rect.setAttribute('x', '5');
      rect.setAttribute('y', '11');
      rect.setAttribute('width', '14');
      rect.setAttribute('height', '10');
      rect.setAttribute('rx', '2');
      rect.setAttribute('fill', 'none');
      rect.setAttribute('stroke', 'currentColor');
      rect.setAttribute('stroke-width', '2.2');
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', 'M8 11V8a4 4 0 0 1 8 0v3');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '2.2');
      path.setAttribute('stroke-linecap', 'round');
      svg.append(rect, path);
      return svg;
    };

    for (const sk of cat) {
      const isEq = sk.id === equipped;
      const unlocked = this.game.armory.isUnlocked(sk.id);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'skin-card' + (isEq ? ' is-equipped' : '') + (!unlocked ? ' is-locked' : '');
      card.dataset.skinId = sk.id;

      const thumb = document.createElement('div');
      thumb.className = 'skin-thumb';
      const imgUrl = sk.texUrl || (sk.texKey && texSrc[sk.texKey]) || '';
      if (imgUrl) {
        thumb.style.backgroundImage = `url(${imgUrl})`;
      } else {
        thumb.style.background = 'linear-gradient(135deg, #32393e 0%, #525d44 52%, #b9a47c 100%)';
      }
      if (!unlocked) {
        const lockWrap = document.createElement('span');
        lockWrap.className = 'skin-lock-icon';
        lockWrap.appendChild(makeLockSvg());
        thumb.appendChild(lockWrap);
      }

      const nameEl = document.createElement('div');
      nameEl.className = 'skin-card-name';
      nameEl.textContent = sk.name;

      const meta = document.createElement('div');
      meta.className = 'skin-card-meta';
      const priceEl = document.createElement('span');
      priceEl.textContent = sk.price > 0 ? `${sk.price} MC` : 'GRATIS';
      const tagEl = document.createElement('span');
      tagEl.textContent = sk.price > 0 && sk.testFree ? 'PRUEBA' : (unlocked ? 'LISTA' : 'BLOQ.');
      meta.append(priceEl, tagEl);

      const st = document.createElement('div');
      st.className = 'skin-card-state';
      st.textContent = isEq ? 'EQUIPADA' : (unlocked ? 'EQUIPAR' : `COMPRAR ${sk.price}`);

      card.append(thumb, nameEl, meta, st);
      card.addEventListener('click', () => {
        const wasUnlocked = this.game.armory.isUnlocked(sk.id);
        if (this.game.armory.equipSkin(sk.id)) {
          this._renderArmorySkins();
          if (this.game.hud && this.game.hud.showToast) {
            this.game.hud.showToast(
              wasUnlocked ? `Skin equipada: ${sk.name}` : `Skin comprada y equipada: ${sk.name}`,
              false,
              2.0
            );
          }
        } else if (this.game.hud && this.game.hud.showToast) {
          this.game.hud.showToast(`Monedas insuficientes (${sk.price} MC)`, true, 2.2);
        }
      });
      grid.appendChild(card);
    }
  }

  _bindLoadoutPicker() {
    const confirmBtn = vfEl('btn-loadout-confirm');
    if (confirmBtn) {
      confirmBtn.addEventListener('click', () => {
        if (this.game.match && this.game.match.state === 'loadout') {
          this.game.match.confirmLoadout(this._loadoutDraft);
        }
      });
    }
    document.querySelectorAll('#loadout-grenade-row .loadout-gren-btn[data-gren]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.game.armory && this.game.armory.equipGrenade) {
          this.game.armory.equipGrenade(btn.dataset.gren);
        }
        this._syncGrenadeSelectors();
      });
    });
  }

  openLoadoutPicker(initialSlots = [0, 1], seconds = 15) {
    this._loadoutDraft = Array.isArray(initialSlots) ? initialSlots.slice(0, 2) : [0, 1];
    this.showScreen('loadout-screen');
    this._renderLoadoutGrid();
    this._syncGrenadeSelectors();
    this.updateLoadoutTimer(seconds, seconds);
  }

  updateLoadoutTimer(left, total = 15) {
    const tEl = vfEl('loadout-timer-val');
    if (tEl) tEl.textContent = `${Math.ceil(Math.max(0, left))}s`;
    const bar = vfEl('loadout-timer-bar');
    if (bar) bar.style.transform = `scaleX(${vfClamp(left / Math.max(1, total), 0, 1)})`;
  }

  _renderLoadoutGrid() {
    const grid = vfEl('loadout-weapons-grid');
    const specs = (typeof WEAPON_SPECS !== 'undefined') ? WEAPON_SPECS : [];
    const s0 = vfEl('loadout-slot-0');
    const s1 = vfEl('loadout-slot-1');
    const cBtn = vfEl('btn-loadout-confirm');
    const idx0 = this._loadoutDraft[0];
    const idx1 = this._loadoutDraft[1];
    if (s0) {
      s0.textContent = idx0 !== undefined && specs[idx0] ? `1 · ${specs[idx0].shortLabel}` : '1 · Vacía';
      s0.classList.toggle('is-filled', idx0 !== undefined);
    }
    if (s1) {
      s1.textContent = idx1 !== undefined && specs[idx1] ? `2 · ${specs[idx1].shortLabel}` : '2 · Vacía';
      s1.classList.toggle('is-filled', idx1 !== undefined);
    }
    if (cBtn) {
      cBtn.textContent = `DESPLEGAR (${this._loadoutDraft.length}/2)`;
    }
    if (!grid) return;
    vfClearChildren(grid);

    specs.forEach((sp, i) => {
      const slotPos = this._loadoutDraft.indexOf(i);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'loadout-wcard' + (slotPos >= 0 ? ' is-selected' : '');
      card.dataset.widx = String(i);

      if (slotPos >= 0) {
        const badge = document.createElement('span');
        badge.className = 'loadout-slot-badge';
        badge.textContent = String(slotPos + 1);
        card.appendChild(badge);
      }

      const top = document.createElement('div');
      top.className = 'loadout-wcard-top';
      const nm = document.createElement('span');
      nm.className = 'loadout-wname';
      nm.textContent = sp.id;
      const rl = document.createElement('span');
      rl.className = 'loadout-wrole';
      rl.textContent = sp.label;
      top.append(nm, rl);
      card.appendChild(top);

      const st = sp.stats || { dmg: 50, rof: 50, mob: 50 };
      for (const [lbl, val] of [['DAÑO', st.dmg], ['CAD.', st.rof], ['MOV.', st.mob]]) {
        const row = document.createElement('div');
        row.className = 'loadout-stat-row';
        const lSpan = document.createElement('span');
        lSpan.textContent = lbl;
        const track = document.createElement('div');
        track.className = 'loadout-stat-track';
        const fill = document.createElement('div');
        fill.className = 'loadout-stat-fill';
        fill.style.width = `${vfClamp(val, 10, 100)}%`;
        track.appendChild(fill);
        row.append(lSpan, track);
        card.appendChild(row);
      }

      card.addEventListener('click', () => {
        const pos = this._loadoutDraft.indexOf(i);
        if (pos >= 0) {
          this._loadoutDraft.splice(pos, 1);
        } else if (this._loadoutDraft.length < 2) {
          this._loadoutDraft.push(i);
        } else {
          this._loadoutDraft.shift();
          this._loadoutDraft.push(i);
        }
        if (this.game.match) this.game.match.selectedLoadout = this._loadoutDraft.slice(0, 2);
        this._renderLoadoutGrid();
      });

      grid.appendChild(card);
    });
  }

  _syncMatchConfigUI() {
    const isAdmin = this.matchConfig.mode === 'admin';
    const hint = vfEl('cfg-admin-hint');
    const diff = vfEl('cfg-diff-field');
    const bots = vfEl('cfg-bots-field');
    const start = vfEl('btn-start-match');
    if (hint) hint.hidden = !isAdmin;
    if (diff) diff.hidden = isAdmin;
    if (bots) bots.hidden = isAdmin;
    if (start) start.textContent = isAdmin ? 'ENTRAR AL MODO ADMIN' : 'ELEGIR 2 ARMAS Y DESPLEGAR';
  }

  _bindMatchConfig() {
    const back = vfEl('btn-back-match-config');
    if (back) back.addEventListener('click', () => this.showScreen('menu-screen'));
    document.querySelectorAll('#match-config-screen [data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.matchConfig.mode = btn.dataset.mode;
        document.querySelectorAll('#match-config-screen [data-mode]').forEach((b) => b.classList.toggle('is-active', b === btn));
        this._syncMatchConfigUI();
      });
    });
    this._syncMatchConfigUI();
    document.querySelectorAll('#match-config-screen [data-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.matchConfig.difficulty = btn.dataset.diff;
        document.querySelectorAll('#match-config-screen [data-diff]').forEach((b) => b.classList.toggle('is-active', b === btn));
      });
    });
    const slider = vfEl('cfg-bots-slider');
    const val = vfEl('cfg-bots-val');
    if (slider) {
      slider.addEventListener('input', () => {
        this.matchConfig.botCount = Number(slider.value) || 6;
        if (val) val.textContent = String(this.matchConfig.botCount);
      });
    }
    const start = vfEl('btn-start-match');
    if (start) {
      start.addEventListener('click', () => {
        this.enterFullscreen();
        this.hideAllScreens();
        if (this.game.match) {
          this.game.match.startMatch({
            mode: this.matchConfig.mode,
            difficulty: this.matchConfig.difficulty,
            botCount: this.matchConfig.botCount,
            // offline solo/TDM/waves
          });
        }
      });
    }
  }

  _bindSettings() {
    const close = vfEl('btn-close-settings');
    if (close) close.addEventListener('click', () => this.showScreen(this._returnScreen || 'menu-screen'));

    document.querySelectorAll('#settings-screen [data-gfx]').forEach((b) => {
      b.addEventListener('click', () => {
        this.settings.graphics = b.dataset.gfx;
        this._saveSettings();
        this._applySettings();
      });
    });
    document.querySelectorAll('#settings-screen [data-crosshair]').forEach((b) => {
      b.addEventListener('click', () => {
        this.settings.crosshair = b.dataset.crosshair;
        this._saveSettings();
        this._applySettings();
      });
    });
    document.querySelectorAll('#settings-screen [data-aim-assist]').forEach((b) => {
      b.addEventListener('click', () => {
        this.settings.aimAssist = b.dataset.aimAssist;
        this._saveSettings();
        this._applySettings();
      });
    });
    const bindRange = (id, key) => {
      const el = vfEl(id);
      if (!el) return;
      el.addEventListener('input', () => {
        this.settings[key] = Number(el.value);
        this._saveSettings();
        this._applySettings();
      });
    };
    bindRange('set-fov', 'fov');
    bindRange('set-sens', 'sensitivity');
    bindRange('set-volume', 'volume');

    const bindChk = (id, key) => {
      const el = vfEl(id);
      if (!el) return;
      el.addEventListener('change', () => {
        this.settings[key] = Boolean(el.checked);
        this._saveSettings();
        this._applySettings();
      });
    };
    bindChk('set-sound', 'sound');
    bindChk('set-fps', 'showFps');
    bindChk('set-invert-y', 'invertY');
    bindChk('set-auto-fps', 'autoFps');
    bindChk('set-ads-fire', 'adsFire');

    const editTouch = vfEl('btn-edit-touch');
    if (editTouch) editTouch.addEventListener('click', () => this.startTouchEditor());
  }

  _bindFullscreen() {
    const bind = (id) => {
      const el = vfEl(id);
      if (el) el.addEventListener('click', () => this.toggleFullscreen());
    };
    bind('btn-fullscreen-menu');
    bind('btn-fullscreen-hud');
    bind('btn-fullscreen-settings');

    const onChange = () => {
      this._syncFullscreenButtons();
      if (this.game.gfx && this.game.gfx.onResize) {
        this.game.gfx.onResize();
        setTimeout(() => { if (this.game.gfx && this.game.gfx.onResize) this.game.gfx.onResize(); }, 140);
      }
    };
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    this._syncFullscreenButtons();
  }

  _isFullscreenActive() {
    return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  }

  _syncFullscreenButtons() {
    const active = this._isFullscreenActive();
    const label = active ? 'SALIR PANTALLA COMPLETA' : 'PANTALLA COMPLETA';
    const menuBtn = vfEl('btn-fullscreen-menu');
    if (menuBtn) menuBtn.textContent = label;
    const setBtn = vfEl('btn-fullscreen-settings');
    if (setBtn) setBtn.textContent = label;
    const hudBtn = vfEl('btn-fullscreen-hud');
    if (hudBtn) {
      hudBtn.setAttribute('aria-label', label);
      hudBtn.title = label;
      hudBtn.classList.toggle('is-fs', active);
    }
  }

  async enterFullscreen() {
    const root = document.documentElement;
    try {
      if (!this._isFullscreenActive()) {
        if (root.requestFullscreen) {
          await root.requestFullscreen({ navigationUI: 'hide' });
        } else if (root.webkitRequestFullscreen) {
          root.webkitRequestFullscreen();
        } else {
          try { window.scrollTo(0, 1); } catch { /* ignore */ }
          if (this.game.hud) {
            this.game.hud.showToast('En iOS: Compartir → Añadir a pantalla de inicio para pantalla completa', false, 4.0);
          }
          return false;
        }
      }
      if (screen.orientation && screen.orientation.lock) {
        screen.orientation.lock('landscape').catch(() => {});
      }
      return true;
    } catch {
      try { window.scrollTo(0, 1); } catch { /* ignore */ }
      if (/iPad|iPhone|iPod/i.test(navigator.userAgent || '') && this.game.hud) {
        this.game.hud.showToast('En iOS: Compartir → Añadir a pantalla de inicio para pantalla completa', false, 4.0);
      }
      return false;
    }
  }

  async toggleFullscreen() {
    if (this._isFullscreenActive()) {
      try {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      } catch { /* ignore */ }
    } else {
      await this.enterFullscreen();
    }
    this._syncFullscreenButtons();
  }

  setTouchGameplayVisible(show) {
    const tc = vfEl('touch-controls');
    const pcHint = vfEl('pc-controls-hint');
    const isTouch = this.game ? Boolean(this.game.isTouch) : true;
    if (!isTouch) {
      if (tc && !this.hudEditing) tc.hidden = true;
      if (pcHint) pcHint.hidden = !show;
      return;
    }
    if (pcHint) pcHint.hidden = true;
    if (!tc || this.hudEditing) return;
    tc.hidden = !show;
  }

  _bindGlobalKeys() {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') {
        if (this.hudEditing) {
          this.cancelTouchEditor();
          return;
        }
        const sk = vfEl('skins-screen');
        if (sk && !sk.hidden) {
          this.showScreen('menu-screen');
          return;
        }
        const soc = vfEl('social-screen');
        if (soc && !soc.hidden) {
          this.showScreen('menu-screen');
          return;
        }
        const mpl = vfEl('mp-lobby-screen');
        if (mpl && !mpl.hidden) {
          this.showScreen('menu-screen');
          return;
        }
        const chatP = vfEl('mp-chat-panel');
        if (chatP && !chatP.hidden) {
          chatP.hidden = true;
          return;
        }
        const ap = vfEl('admin-panel');
        if (ap && !ap.hidden) {
          ap.hidden = true;
          return;
        }
        if (this.game.match) {
          if (this.game.match.state === 'playing') this.game.match.pause();
          else if (this.game.match.state === 'paused') this.game.match.resume();
        }
      }
    });
  }

  /* ----- Touch Controls v2 + Drag-and-Drop Editor (8 controls) ----- */
  _loadTouchLayout() {
    try {
      const raw = localStorage.getItem(VF_TOUCH_LAYOUT_KEY);
      this._savedTouchLayout = raw ? JSON.parse(raw) : {};
    } catch {
      this._savedTouchLayout = {};
    }
    this._applyTouchLayout(this._savedTouchLayout);
  }

  _applyTouchLayout(layout) {
    if (!layout || typeof layout !== 'object') return;
    document.querySelectorAll('#touch-controls .touch-editable').forEach((el) => {
      const key = el.dataset.ctrl;
      const pos = layout[key];
      if (pos && Number.isFinite(pos.left) && Number.isFinite(pos.top)) {
        el.style.left = pos.left + 'px';
        el.style.top = pos.top + 'px';
        el.style.right = 'auto';
        el.style.bottom = 'auto';
      } else {
        el.style.left = '';
        el.style.top = '';
        el.style.right = '';
        el.style.bottom = '';
      }
    });
  }

  startTouchEditor() {
    this.hudEditing = true;
    this._tempTouchLayout = Object.assign({}, this._savedTouchLayout);
    this.hideAllScreens();
    const tc = vfEl('touch-controls'); if (tc) { tc.hidden = false; tc.classList.add('is-hud-editing'); }
    const bar = vfEl('hud-editor-bar'); if (bar) bar.hidden = false;
  }

  saveTouchEditor() {
    this.hudEditing = false;
    this._savedTouchLayout = Object.assign({}, this._tempTouchLayout);
    try { localStorage.setItem(VF_TOUCH_LAYOUT_KEY, JSON.stringify(this._savedTouchLayout)); } catch { /* ignore */ }
    const tc = vfEl('touch-controls'); if (tc) tc.classList.remove('is-hud-editing');
    const bar = vfEl('hud-editor-bar'); if (bar) bar.hidden = true;
    this.showScreen('settings-screen');
  }

  cancelTouchEditor() {
    this.hudEditing = false;
    this._applyTouchLayout(this._savedTouchLayout);
    const tc = vfEl('touch-controls'); if (tc) tc.classList.remove('is-hud-editing');
    const bar = vfEl('hud-editor-bar'); if (bar) bar.hidden = true;
    this.showScreen('settings-screen');
  }

  _bindTouchControls() {
    const tc = vfEl('touch-controls');
    if (tc) tc.hidden = true;

    document.querySelectorAll('#hud-weapon-slots .weapon-slot').forEach((slotEl) => {
      slotEl.addEventListener('click', () => {
        if (!this.game.player || !this.game.player.alive) return;
        if (this.game.weapons && this.game.weapons.switchSlot) {
          this.game.weapons.switchSlot(Number(slotEl.dataset.slot) || 0);
        }
      });
    });

    const specNext = vfEl('btn-spec-next');
    if (specNext) {
      specNext.addEventListener('click', () => {
        if (this.game.player && this.game.player.cycleSpectateTarget) this.game.player.cycleSpectateTarget();
      });
    }

    const specExit = vfEl('btn-spec-exit');
    if (specExit) {
      specExit.addEventListener('click', () => this.showScreen('menu-screen'));
    }

    const grenRow = vfEl('hud-grenade-row');
    if (grenRow) {
      grenRow.addEventListener('click', () => {
        if (this.game.player && this.game.player.alive && this.game.player.cycleGrenade) {
          this.game.player.cycleGrenade();
        }
      });
    }

    const saveBtn = vfEl('btn-hud-save'); if (saveBtn) saveBtn.addEventListener('click', () => this.saveTouchEditor());
    const cancelBtn = vfEl('btn-hud-cancel'); if (cancelBtn) cancelBtn.addEventListener('click', () => this.cancelTouchEditor());
    const resetBtn = vfEl('btn-hud-reset');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        this._tempTouchLayout = {};
        this._applyTouchLayout({});
      });
    }

    // Drag editor for all 8 editable controls
    document.querySelectorAll('#touch-controls .touch-editable').forEach((el) => {
      let dragging = false;
      let startX = 0, startY = 0, origL = 0, origT = 0;
      el.addEventListener('pointerdown', (e) => {
        if (!this.hudEditing) return;
        dragging = true;
        const rect = el.getBoundingClientRect();
        startX = e.clientX; startY = e.clientY;
        origL = rect.left; origT = rect.top;
        el.setPointerCapture(e.pointerId);
        e.stopPropagation();
      });
      el.addEventListener('pointermove', (e) => {
        if (!dragging || !this.hudEditing) return;
        const left = vfClamp(origL + (e.clientX - startX), 4, window.innerWidth - el.offsetWidth - 4);
        const top = vfClamp(origT + (e.clientY - startY), 4, window.innerHeight - el.offsetHeight - 4);
        el.style.left = left + 'px';
        el.style.top = top + 'px';
        el.style.right = 'auto';
        el.style.bottom = 'auto';
        this._tempTouchLayout[el.dataset.ctrl] = { left, top };
      });
      el.addEventListener('pointerup', () => { dragging = false; });
    });

    // Joystick movement
    const joy = vfEl('touch-joystick');
    const knob = vfEl('touch-stick-knob');
    if (joy && knob) {
      let joyId = null;
      joy.addEventListener('pointerdown', (e) => {
        if (this.hudEditing || !this.game.player || !this.game.player.alive) return;
        joyId = e.pointerId;
        joy.setPointerCapture(e.pointerId);
      });
      joy.addEventListener('pointermove', (e) => {
        if (e.pointerId !== joyId || this.hudEditing) return;
        if (!this.game.player || !this.game.player.alive) {
          joyId = null;
          knob.style.transform = 'translate(0px, 0px)';
          if (this.game.player) {
            this.game.player.touchMoveX = 0;
            this.game.player.touchMoveY = 0;
          }
          return;
        }
        const r = joy.getBoundingClientRect();
        const dx = e.clientX - (r.left + r.width * 0.5);
        const dy = e.clientY - (r.top + r.height * 0.5);
        const maxD = r.width * 0.36;
        const dist = Math.hypot(dx, dy);
        const cl = dist > maxD ? maxD / dist : 1;
        knob.style.transform = `translate(${dx * cl}px, ${dy * cl}px)`;
        this.game.player.touchMoveX = vfClamp((dx * cl) / maxD, -1, 1);
        this.game.player.touchMoveY = vfClamp((dy * cl) / maxD, -1, 1);
      });
      const endJoy = (e) => {
        if (e.pointerId !== joyId) return;
        joyId = null;
        knob.style.transform = 'translate(0px, 0px)';
        if (this.game.player) {
          this.game.player.touchMoveX = 0;
          this.game.player.touchMoveY = 0;
        }
      };
      joy.addEventListener('pointerup', endJoy);
      joy.addEventListener('pointercancel', endJoy);
    }

    // Touch look on canvas
    let lookId = null, lx = 0, ly = 0;
    window.addEventListener('touchstart', (e) => {
      if (this.hudEditing || !this.game.match || this.game.match.state !== 'playing' || !this.game.player || !this.game.player.alive) return;
      for (const t of e.changedTouches) {
        if (lookId === null && t.clientX > window.innerWidth * 0.32 && !t.target.closest('#touch-joystick, .touch-btn, .weapon-slot, #btn-pause-hud, #btn-fullscreen-hud, #btn-hud-admin, #btn-hud-chat, #mp-chat-panel, #btn-quick-place, #admin-panel, #hud-grenade-row, #spectator-bar')) {
          lookId = t.identifier; lx = t.clientX; ly = t.clientY;
        }
      }
    }, { passive: true });
    window.addEventListener('touchmove', (e) => {
      if (lookId === null || this.hudEditing) return;
      if (!this.game.player || !this.game.player.alive) {
        lookId = null;
        return;
      }
      for (const t of e.changedTouches) {
        if (t.identifier === lookId) {
          this.game.player.applyLookDelta((t.clientX - lx) * 1.4, (t.clientY - ly) * 1.4);
          lx = t.clientX; ly = t.clientY;
        }
      }
    }, { passive: true });
    const clearLookTouch = (e) => {
      for (const t of e.changedTouches) if (t.identifier === lookId) lookId = null;
    };
    window.addEventListener('touchend', clearLookTouch, { passive: true });
    window.addEventListener('touchcancel', clearLookTouch, { passive: true });

    // Action buttons (standard tap/hold + drag-to-aim buttons for 2-thumb mobile play)
    const holdBtn = (id, onDown, onUp) => {
      const b = vfEl(id);
      if (!b) return;
      b.addEventListener('pointerdown', () => {
        if (!this.hudEditing && this.game.player && this.game.player.alive) {
          b.classList.add('is-active');
          onDown();
        }
      });
      const end = () => { b.classList.remove('is-active'); if (onUp) onUp(); };
      b.addEventListener('pointerup', end);
      b.addEventListener('pointercancel', end);
    };

    const dragActionBtn = (id, { onDown, onUp } = {}) => {
      const b = vfEl(id);
      if (!b) return;
      let activeId = null;
      let lastX = 0;
      let lastY = 0;
      let startX = 0;
      let startY = 0;
      let moved = false;
      b.addEventListener('pointerdown', (e) => {
        if (this.hudEditing || !this.game.player || !this.game.player.alive || activeId !== null) return;
        activeId = e.pointerId;
        lastX = e.clientX;
        lastY = e.clientY;
        startX = e.clientX;
        startY = e.clientY;
        moved = false;
        try { b.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        b.classList.add('is-active');
        if (onDown) onDown();
      });
      b.addEventListener('pointermove', (e) => {
        if (e.pointerId !== activeId || this.hudEditing) return;
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        if (Math.hypot(e.clientX - startX, e.clientY - startY) > 8) moved = true;
        if (lookId === null && this.game.player && this.game.player.alive && (dx !== 0 || dy !== 0)) {
          this.game.player.applyLookDelta(dx * 1.4, dy * 1.4);
        }
      });
      const end = (e) => {
        if (e.pointerId !== activeId) return;
        activeId = null;
        b.classList.remove('is-active');
        if (onUp) onUp(moved);
      };
      b.addEventListener('pointerup', end);
      b.addEventListener('pointercancel', end);
      b.addEventListener('lostpointercapture', end);
    };

    dragActionBtn('btn-touch-fire', {
      onDown: () => { if (this.game.player) this.game.player.touchFiring = true; },
      onUp: () => { if (this.game.player) this.game.player.touchFiring = false; }
    });
    dragActionBtn('btn-touch-aim', {
      onDown: () => { if (this.game.player && !this.game.player.downed && !this.game.player.isReviving) this.game.player.touchAiming = !this.game.player.touchAiming; }
    });
    holdBtn('btn-touch-jump', () => { if (this.game.player && !this.game.player.downed && !this.game.player.isReviving) this.game.player.touchJumpQueued = true; });
    holdBtn('btn-touch-reload', () => { if (this.game.player && (this.game.player.downed || this.game.player.isReviving)) return; if (this.game.weapons && this.game.weapons.reload) this.game.weapons.reload(); });
    holdBtn('btn-touch-weapon', () => { if (this.game.player && (this.game.player.downed || this.game.player.isReviving)) return; if (this.game.weapons && this.game.weapons.cycle) this.game.weapons.cycle(1); });
    holdBtn('btn-touch-crouch', () => { if (this.game.player) this.game.player.toggleCrouchTouch(); });
    dragActionBtn('btn-touch-grenade', {
      onDown: () => { if (this.game.player) this.game.player.startGrenadeCook(); },
      onUp: () => { if (this.game.player) this.game.player.releaseGrenadeCook(); }
    });
    holdBtn('btn-touch-revive', () => { if (this.game.player) this.game.player.touchReviving = true; }, () => { if (this.game.player) this.game.player.touchReviving = false; });
  }

  _syncAdminToggles() {
    const st = (this.game && this.game.adminState) || {};
    document.querySelectorAll('#admin-panel [data-atoggle]').forEach((btn) => {
      btn.classList.toggle('is-active', Boolean(st[btn.dataset.atoggle]));
    });
    this._syncGrenadeSelectors();
  }

  _bindAdminPanel() {
    const panel = vfEl('admin-panel');
    const toggleBtn = vfEl('btn-hud-admin');
    const closeBtn = vfEl('btn-close-admin');
    if (toggleBtn && panel) {
      toggleBtn.addEventListener('click', () => {
        panel.hidden = !panel.hidden;
        if (!panel.hidden) this._syncAdminToggles();
      });
    }
    if (closeBtn && panel) {
      closeBtn.addEventListener('click', () => { panel.hidden = true; });
    }

    const wGrid = vfEl('admin-weapons-grid');
    const specs = (typeof WEAPON_SPECS !== 'undefined') ? WEAPON_SPECS : [];
    if (wGrid) {
      vfClearChildren(wGrid);
      specs.forEach((sp, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'admin-chip';
        b.dataset.awidx = String(i);
        b.textContent = sp.shortLabel || sp.id;
        b.addEventListener('click', () => {
          if (this.game.weapons && this.game.weapons.switchTo) {
            this.game.weapons.switchTo(i);
            if (this.game.armory) this.game.weapons.applySkin(this.game.armory.equippedSkin);
          }
          wGrid.querySelectorAll('.admin-chip').forEach((c) => c.classList.toggle('is-active', Number(c.dataset.awidx) === i));
          if (this.game.hud && this.game.hud.showToast) {
            this.game.hud.showToast(`Arma: ${sp.id}`, false, 1.2);
          }
        });
        wGrid.appendChild(b);
      });
    }

    const oGrid = vfEl('admin-optics-grid');
    const optics = (typeof OPTIC_CATALOG !== 'undefined') ? OPTIC_CATALOG : [];
    if (oGrid) {
      vfClearChildren(oGrid);
      optics.forEach((o) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'admin-chip';
        b.dataset.aoptic = o.id;
        b.textContent = o.name.split(' ')[0];
        b.title = o.name;
        b.addEventListener('click', () => {
          const wIdx = (this.game.weapons && Number.isFinite(this.game.weapons.activeIdx)) ? this.game.weapons.activeIdx : 0;
          if (this.game.armory && this.game.armory.equipOptic) {
            this.game.armory.equipOptic(wIdx, o.id);
          }
          oGrid.querySelectorAll('.admin-chip').forEach((c) => c.classList.toggle('is-active', c === b));
          if (this.game.hud && this.game.hud.showToast) {
            this.game.hud.showToast(`Mira: ${o.name}`, false, 1.2);
          }
        });
        oGrid.appendChild(b);
      });
    }

    const sGrid = vfEl('admin-skins-grid');
    const skins = (typeof WEAPON_SKINS !== 'undefined') ? WEAPON_SKINS : [];
    if (sGrid) {
      vfClearChildren(sGrid);
      skins.forEach((s) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'admin-chip';
        b.dataset.askin = s.id;
        b.textContent = s.name.split(' ')[0];
        b.title = s.name;
        b.addEventListener('click', () => {
          if (this.game.weapons && typeof this.game.weapons.applySkin === 'function') {
            this.game.weapons.applySkin(s.id);
          }
          sGrid.querySelectorAll('.admin-chip').forEach((c) => c.classList.toggle('is-active', c === b));
          if (this.game.hud && this.game.hud.showToast) {
            this.game.hud.showToast(`Vista previa skin: ${s.name}`, false, 1.4);
          }
        });
        sGrid.appendChild(b);
      });
    }

    const grenSkinBtn = vfEl('btn-admin-gren-skin');
    if (grenSkinBtn) {
      grenSkinBtn.addEventListener('click', () => {
        if (!this.game.armory) return;
        const next = this.game.armory.grenadeSkin === 'navidad' ? 'default' : 'navidad';
        this.game.armory.equipGrenadeSkin(next);
        this.game.armory.equipGrenade('frag');
        this._syncGrenadeSelectors();
        if (this.game.hud && this.game.hud.showToast) {
          this.game.hud.showToast(next === 'navidad' ? 'Granada Navidad ACTIVADA' : 'Granada Estándar', false, 1.5);
        }
      });
    }

    document.querySelectorAll('#admin-gren-grid [data-agren]').forEach((b) => {
      b.addEventListener('click', () => {
        if (this.game.armory && this.game.armory.equipGrenade) {
          this.game.armory.equipGrenade(b.dataset.agren);
        }
        this._syncGrenadeSelectors();
      });
    });

    const addGren = vfEl('btn-admin-add-gren');
    if (addGren) {
      addGren.addEventListener('click', () => {
        if (this.game.player) {
          this.game.player.grenades = Math.min(99, (this.game.player.grenades || 0) + 5);
          if (this.game.hud && this.game.hud.showToast) this.game.hud.showToast('+5 Granadas', false, 1.1);
        }
      });
    }

    document.querySelectorAll('#admin-panel [data-atoggle]').forEach((b) => {
      b.addEventListener('click', () => {
        const key = b.dataset.atoggle;
        if (!this.game.adminState || !(key in this.game.adminState)) return;
        this.game.adminState[key] = !this.game.adminState[key];
        this._syncAdminToggles();
        if (this.game.hud && this.game.hud.showToast) {
          this.game.hud.showToast(`${b.textContent}: ${this.game.adminState[key] ? 'ON' : 'OFF'}`, false, 1.1);
        }
      });
    });

    document.querySelectorAll('#admin-panel [data-aact]').forEach((b) => {
      b.addEventListener('click', () => {
        const act = b.dataset.aact;
        if (act === 'heal' && this.game.player) {
          this.game.player.hp = this.game.player.maxHp;
          this.game.player.alive = true;
        } else if (act === 'refill') {
          if (this.game.weapons && this.game.weapons.resetAmmo) this.game.weapons.resetAmmo();
          if (this.game.player && this.game.player.refillGrenades) this.game.player.refillGrenades();
        } else if (act === 'center' && this.game.player) {
          this.game.player.spawnAt({ x: 0, y: 1.5, z: 0 }, 0);
        } else if (act === 'clearBots' && this.game.clearBots) {
          this.game.clearBots();
        } else if (act === 'clearProps' && this.game.clearDynamicProps) {
          this.game.clearDynamicProps();
        }
        if (this.game.hud && this.game.hud.showToast) {
          this.game.hud.showToast(`Acción: ${b.textContent}`, false, 1.1);
        }
      });
    });

    const quickLabels = {
      crate: 'CAJA',
      dummy: 'DIANA',
      enemy: 'ENEM.',
      boss: 'BOSS',
      ally: 'ALIADO',
      medkit: 'BOTIQ.',
      ammo: 'MUNIC.'
    };
    const syncQuickPlaceUI = () => {
      const activeKind = this.game.adminPlaceKind || 'crate';
      const lblEl = vfEl('quick-place-lbl');
      if (lblEl) lblEl.textContent = quickLabels[activeKind] || activeKind.toUpperCase().slice(0, 6);
      document.querySelectorAll('#admin-panel [data-aspawn]').forEach((x) => {
        x.classList.toggle('is-active', x.dataset.aspawn === activeKind);
      });
    };
    const quickBtn = vfEl('btn-quick-place');
    if (quickBtn) {
      let lastTap = 0;
      const triggerQuickPlace = (e) => {
        if (e && e.type === 'touchstart') e.preventDefault();
        const now = performance.now();
        if (now - lastTap < 160) return;
        lastTap = now;
        const ok = this.game.adminQuickPlace ? this.game.adminQuickPlace() : false;
        const lbl = quickLabels[this.game.adminPlaceKind || 'crate'] || 'OBJETO';
        if (this.game.hud && this.game.hud.showToast) {
          this.game.hud.showToast(ok ? `COLOCADO: ${lbl}` : 'No se pudo colocar', !ok, 1.0);
        }
      };
      quickBtn.addEventListener('touchstart', triggerQuickPlace, { passive: false });
      quickBtn.addEventListener('click', triggerQuickPlace);
    }

    document.querySelectorAll('#admin-panel [data-aspawn]').forEach((b) => {
      b.addEventListener('click', () => {
        const kind = b.dataset.aspawn;
        this.game.adminPlaceKind = kind;
        syncQuickPlaceUI();
        const ok = this.game.adminSpawn ? this.game.adminSpawn(kind) : false;
        if (panel) panel.hidden = true;
        const lbl = quickLabels[kind] || b.textContent.replace(/^\+\s*/, '').toUpperCase();
        if (this.game.hud && this.game.hud.showToast) {
          this.game.hud.showToast(ok ? `COLOCADO · BOTÓN RÁPIDO: ${lbl}` : 'No se pudo spawnear', !ok, 1.3);
        }
      });
    });

    document.querySelectorAll('#admin-panel [data-amap]').forEach((b) => {
      b.addEventListener('click', () => {
        const mid = b.dataset.amap;
        if (typeof this.game.loadMap === 'function') {
          const m = this.game.loadMap(mid);
          if (this.game.player && m && m.playerStartSpawn) {
            this.game.player.spawnAt(m.playerStartSpawn, m.playerStartSpawn.yaw || 0);
            this.game.player.syncCamera();
          }
          if (this.game.hud && this.game.hud.showToast) {
            this.game.hud.showToast(`MAPA: ${m.name.toUpperCase()} · ${m.title.toUpperCase()}`, false, 2.0);
          }
          document.querySelectorAll('#admin-panel [data-amap]').forEach((x) => {
            x.classList.toggle('is-active', x.dataset.amap === mid);
          });
        }
      });
    });

    syncQuickPlaceUI();
    this._syncAdminToggles();
  }

  /* ----- Social / Friends / Firebase Auth UI ----- */
  _bindSocial() {
    this._socialTab = 'friends';
    this._socialAuthMode = 'login';
    this._socialFeedbackTimer = 0;
    this._viewingFriendMatch = null;

    const social = this.game ? this.game.social : null;
    const on = (id, fn) => { const el = vfEl(id); if (el) el.addEventListener('click', fn); };

    on('btn-friends-corner', () => this.showScreen('social-screen'));
    on('btn-close-social', () => this.showScreen('menu-screen'));

    document.querySelectorAll('#social-screen .social-tab[data-stab]').forEach((tab) => {
      tab.addEventListener('click', () => this._setSocialTab(tab.dataset.stab));
    });

    on('btn-social-copy-id', () => {
      const code = social && social.user ? social.user.friendCode : '';
      if (!code) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code).then(
          () => this._showSocialFeedback(`ID copiado: ${code}`, false),
          () => this._showSocialFeedback(`Tu ID: ${code}`, false)
        );
      } else {
        this._showSocialFeedback(`Tu ID: ${code}`, false);
      }
    });

    const sendFriendReq = async () => {
      if (!social) return;
      const inp = vfEl('social-add-input');
      if (!inp) return;
      const res = await social.sendFriendRequest(inp.value);
      this._showSocialFeedback(res.message || (res.ok ? 'Solicitud enviada.' : 'Error al enviar.'), !res.ok);
      if (res.ok) inp.value = '';
    };
    on('btn-social-send-req', sendFriendReq);
    const addInp = vfEl('social-add-input');
    if (addInp) {
      addInp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          sendFriendReq();
        }
      });
    }

    on('btn-social-save-name', async () => {
      if (!social) return;
      const inp = vfEl('social-username-input');
      if (!inp) return;
      const res = await social.updateUsername(inp.value);
      this._showSocialFeedback(res.message || (res.ok ? 'Nombre actualizado.' : 'No se pudo actualizar.'), !res.ok);
    });

    const syncAuthMode = (mode) => {
      this._socialAuthMode = mode === 'register' ? 'register' : 'login';
      const bLogin = vfEl('btn-auth-mode-login');
      const bReg = vfEl('btn-auth-mode-register');
      const regName = vfEl('social-reg-name-input');
      const submitBtn = vfEl('btn-social-auth-submit');
      if (bLogin) bLogin.classList.toggle('is-active', this._socialAuthMode === 'login');
      if (bReg) bReg.classList.toggle('is-active', this._socialAuthMode === 'register');
      if (regName) regName.hidden = this._socialAuthMode !== 'register';
      if (submitBtn) submitBtn.textContent = this._socialAuthMode === 'register' ? 'CREAR CUENTA' : 'ENTRAR';
    };
    on('btn-auth-mode-login', () => syncAuthMode('login'));
    on('btn-auth-mode-register', () => syncAuthMode('register'));
    syncAuthMode('login');

    on('btn-social-auth-submit', async () => {
      if (!social) return;
      const emailEl = vfEl('social-email-input');
      const passEl = vfEl('social-pass-input');
      const regNameEl = vfEl('social-reg-name-input');
      const email = emailEl ? emailEl.value : '';
      const pass = passEl ? passEl.value : '';
      const regName = regNameEl ? regNameEl.value : '';
      const res = this._socialAuthMode === 'register'
        ? await social.registerAccount(email, pass, regName)
        : await social.signIn(email, pass);
      this._showSocialFeedback(res.message || (res.ok ? 'Listo.' : 'Error de sesión.'), !res.ok);
      if (res.ok && passEl) passEl.value = '';
    });

    on('btn-social-logout', async () => {
      if (!social) return;
      await social.signOut();
      this._showSocialFeedback('Sesión cerrada.', false);
    });

    on('btn-social-match-close', () => {
      this._viewingFriendMatch = null;
      const card = vfEl('social-match-card');
      if (card) card.hidden = true;
    });

    on('btn-social-match-spectate', async () => {
      const m = this._viewingFriendMatch;
      if (!m) return;
      if (!m.roomCode) {
        this._showSocialFeedback('Tu amigo está jugando una partida local sin sala online.', true);
        return;
      }
      const res = await this.launchOnlineMatch({
        roomCode: m.roomCode,
        mapId: m.mapId || 'de_polvo',
        mode: m.mode === 'ffa' ? 'ffa' : 'tdm',
        spectate: true,
        targetName: m.friendName || ''
      });
      if (!res.ok) this._showSocialFeedback(res.message || 'No se pudo espectar la sala.', true);
    });

    on('btn-social-match-join', async () => {
      const m = this._viewingFriendMatch;
      if (!m) return;
      if (!m.roomCode) {
        this.openMultiplayerLobby({
          roomCode: '',
          mapId: m.mapId || 'de_polvo',
          mode: m.mode === 'ffa' ? 'ffa' : 'tdm',
          tab: 'join'
        });
        return;
      }
      const res = await this.launchOnlineMatch({
        roomCode: m.roomCode,
        mapId: m.mapId || 'de_polvo',
        mode: m.mode === 'ffa' ? 'ffa' : 'tdm',
        spectate: false
      });
      if (!res.ok) this._showSocialFeedback(res.message || 'No se pudo unir a la sala.', true);
    });

    this._setSocialTab('friends');
    if (social && typeof social.subscribe === 'function') {
      social.subscribe((snap) => this._renderSocial(snap));
    }
  }

  _showSocialFeedback(message, isError = false) {
    const el = vfEl('social-feedback');
    if (!el) return;
    el.textContent = String(message || '');
    el.classList.toggle('is-error', Boolean(isError));
    el.hidden = !message;
    if (this._socialFeedbackTimer) clearTimeout(this._socialFeedbackTimer);
    if (message) {
      this._socialFeedbackTimer = setTimeout(() => {
        el.hidden = true;
      }, 3600);
    }
  }

  _setSocialTab(tab) {
    const safe = (tab === 'requests' || tab === 'add' || tab === 'account') ? tab : 'friends';
    this._socialTab = safe;
    document.querySelectorAll('#social-screen .social-tab[data-stab]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.stab === safe);
    });
    const panes = {
      friends: vfEl('social-pane-friends'),
      requests: vfEl('social-pane-requests'),
      add: vfEl('social-pane-add'),
      account: vfEl('social-pane-account')
    };
    Object.keys(panes).forEach((k) => {
      if (panes[k]) panes[k].hidden = k !== safe;
    });
  }

  _renderSocial(snap) {
    if (!snap) return;
    const social = this.game ? this.game.social : null;
    const u = snap.user;

    const myNameEl = vfEl('social-my-name');
    const myIdEl = vfEl('social-my-id');
    const pillEl = vfEl('social-status-pill');
    const nameInput = vfEl('social-username-input');

    if (myNameEl) myNameEl.textContent = u ? u.username : 'Invitado';
    if (myIdEl) myIdEl.textContent = u ? u.friendCode : 'VF------';
    if (nameInput && u && document.activeElement !== nameInput) {
      nameInput.value = u.username;
    }
    if (pillEl) {
      const isCloudOnline = Boolean(snap.cloudEnabled && u);
      pillEl.classList.toggle('is-local', !isCloudOnline);
      pillEl.textContent = isCloudOnline ? 'En línea' : (snap.cloudEnabled ? 'Desconectado' : 'Cuenta local');
    }

    const notifCount = social && typeof social.getNotificationCount === 'function'
      ? social.getNotificationCount()
      : ((snap.incomingRequests || []).length + (snap.roomInvites || []).length);
    const cornerBadge = vfEl('friends-corner-badge');
    const tabBadge = vfEl('social-req-count');
    if (cornerBadge) {
      cornerBadge.hidden = notifCount <= 0;
      cornerBadge.textContent = String(notifCount > 9 ? '9+' : notifCount);
    }
    if (tabBadge) {
      tabBadge.hidden = notifCount <= 0;
      tabBadge.textContent = String(notifCount);
    }

    const makeEmpty = (txt) => {
      const d = document.createElement('div');
      d.className = 'social-empty';
      d.textContent = txt;
      return d;
    };

    const makeBtn = (label, cls, onClick) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `btn btn-sm ${cls}`;
      b.textContent = label;
      b.addEventListener('click', onClick);
      return b;
    };

    // 1. Friends list
    const frList = vfEl('social-friends-list');
    if (frList) {
      vfClearChildren(frList);
      const friends = snap.friends || [];
      if (!friends.length) {
        frList.appendChild(makeEmpty('Aún no tienes amigos agregados.'));
      } else {
        for (const f of friends) {
          const row = document.createElement('div');
          row.className = 'social-row';

          const info = document.createElement('div');
          info.className = 'social-row-info';

          const dot = document.createElement('span');
          const stKey = (f.status === 'in_match' || f.status === 'online') ? f.status : 'offline';
          dot.className = `status-dot ${stKey}`;

          const textWrap = document.createElement('div');
          textWrap.className = 'social-row-text';

          const nm = document.createElement('div');
          nm.className = 'social-row-name';
          nm.textContent = f.username || 'Operador';

          const sub = document.createElement('div');
          sub.className = 'social-row-sub';
          const statusLbl = stKey === 'in_match' ? 'En partida' : (stKey === 'online' ? 'En línea' : 'Desconectado');
          sub.textContent = f.friendCode ? `${statusLbl} · ${f.friendCode}` : statusLbl;

          textWrap.append(nm, sub);
          info.append(dot, textWrap);

          const actions = document.createElement('div');
          actions.className = 'social-row-actions';
          if (stKey === 'in_match' && f.currentMatch) {
            actions.appendChild(makeBtn('VER PARTIDA', 'btn-ghost', () => {
              this._viewingFriendMatch = {
                ...f.currentMatch,
                friendName: f.username || 'Operador'
              };
              const card = vfEl('social-match-card');
              const det = vfEl('social-match-details');
              if (det) {
                const mapStr = f.currentMatch.mapTitle || f.currentMatch.mapId || 'Arena';
                const modeStr = String(f.currentMatch.mode || 'tdm').toUpperCase();
                const roomStr = f.currentMatch.roomCode ? ` · Sala ${f.currentMatch.roomCode}` : ' · Local';
                det.textContent = `${f.username}: ${mapStr} (${modeStr})${roomStr}`;
              }
              const specBtn = vfEl('btn-social-match-spectate');
              if (specBtn) specBtn.disabled = !f.currentMatch.roomCode;
              if (card) card.hidden = false;
            }));
          }
          actions.appendChild(makeBtn('INVITAR', 'btn-primary', async () => {
            if (!social) return;
            const onlineRoom = (this.game.match && this.game.match.isOnline && this.game.online && this.game.online.roomCode)
              ? this.game.online.roomCode
              : '';
            const curMode = (this.game.match && this.game.match.isOnline && this.game.match.mode === 'ffa') ? 'ffa' : 'tdm';
            const res = await social.sendRoomInvite(f.uid, {
              roomCode: onlineRoom || undefined,
              mapId: (this.game.map && this.game.map.name) || 'de_polvo',
              mapTitle: (this.game.map && this.game.map.title) || 'Polvo',
              mode: curMode
            });
            this._showSocialFeedback(res.message || 'Invitación enviada.', !res.ok);
          }));

          row.append(info, actions);
          frList.appendChild(row);
        }
      }
    }

    // 2. Incoming friend requests
    const reqList = vfEl('social-requests-list');
    if (reqList) {
      vfClearChildren(reqList);
      const reqs = snap.incomingRequests || [];
      if (!reqs.length) {
        reqList.appendChild(makeEmpty('Sin solicitudes pendientes.'));
      } else {
        for (const r of reqs) {
          const row = document.createElement('div');
          row.className = 'social-row';
          const info = document.createElement('div');
          info.className = 'social-row-info';
          const tw = document.createElement('div');
          tw.className = 'social-row-text';
          const nm = document.createElement('div');
          nm.className = 'social-row-name';
          nm.textContent = r.fromName || 'Operador';
          const sub = document.createElement('div');
          sub.className = 'social-row-sub';
          sub.textContent = r.fromCode || '';
          tw.append(nm, sub);
          info.appendChild(tw);

          const actions = document.createElement('div');
          actions.className = 'social-row-actions';
          actions.appendChild(makeBtn('ACEPTAR', 'btn-primary', async () => {
            if (!social) return;
            const res = await social.respondFriendRequest(r.id, true);
            this._showSocialFeedback(res.message || 'Solicitud aceptada.', !res.ok);
          }));
          actions.appendChild(makeBtn('RECHAZAR', 'btn-ghost', async () => {
            if (!social) return;
            const res = await social.respondFriendRequest(r.id, false);
            this._showSocialFeedback(res.message || 'Solicitud rechazada.', !res.ok);
          }));
          row.append(info, actions);
          reqList.appendChild(row);
        }
      }
    }

    // 3. Incoming PvP room invites
    const invList = vfEl('social-invites-list');
    if (invList) {
      vfClearChildren(invList);
      const invs = snap.roomInvites || [];
      if (!invs.length) {
        invList.appendChild(makeEmpty('Sin invitaciones a sala.'));
      } else {
        for (const inv of invs) {
          const row = document.createElement('div');
          row.className = 'social-row';
          const info = document.createElement('div');
          info.className = 'social-row-info';
          const tw = document.createElement('div');
          tw.className = 'social-row-text';
          const nm = document.createElement('div');
          nm.className = 'social-row-name';
          nm.textContent = inv.fromName || 'Operador';
          const sub = document.createElement('div');
          sub.className = 'social-row-sub';
          sub.textContent = `${inv.mapTitle || inv.mapId || 'Arena'} · Sala ${inv.roomCode || ''}`;
          tw.append(nm, sub);
          info.appendChild(tw);

          const actions = document.createElement('div');
          actions.className = 'social-row-actions';
          actions.appendChild(makeBtn('UNIRSE', 'btn-primary', async () => {
            if (!social) return;
            const res = await social.respondRoomInvite(inv.id, true);
            if (res.ok) {
              const joinRes = await this.launchOnlineMatch({
                roomCode: inv.roomCode || '',
                mapId: inv.mapId || 'de_polvo',
                mode: inv.mode === 'ffa' ? 'ffa' : 'tdm',
                spectate: false
              });
              if (!joinRes.ok) {
                this._showSocialFeedback(joinRes.message || 'No se pudo entrar a la sala.', true);
                this.openMultiplayerLobby({
                  roomCode: inv.roomCode || '',
                  mapId: inv.mapId || 'de_polvo',
                  mode: inv.mode === 'ffa' ? 'ffa' : 'tdm',
                  tab: 'join'
                });
              }
            }
          }));
          actions.appendChild(makeBtn('DESCARTAR', 'btn-ghost', async () => {
            if (!social) return;
            await social.respondRoomInvite(inv.id, false);
          }));
          row.append(info, actions);
          invList.appendChild(row);
        }
      }
    }

    // 4. Outgoing friend requests
    const outList = vfEl('social-outgoing-list');
    if (outList) {
      vfClearChildren(outList);
      const outs = snap.outgoingRequests || [];
      if (!outs.length) {
        outList.appendChild(makeEmpty('No has enviado solicitudes.'));
      } else {
        for (const r of outs) {
          const row = document.createElement('div');
          row.className = 'social-row';
          const tw = document.createElement('div');
          tw.className = 'social-row-text';
          const nm = document.createElement('div');
          nm.className = 'social-row-name';
          nm.textContent = r.toName || 'Operador';
          const sub = document.createElement('div');
          sub.className = 'social-row-sub';
          sub.textContent = r.toCode ? `${r.toCode} · Pendiente` : 'Pendiente';
          tw.append(nm, sub);
          row.appendChild(tw);
          outList.appendChild(row);
        }
      }
    }

    // 5. Saved accounts switcher
    const accList = vfEl('social-saved-accounts');
    if (accList) {
      vfClearChildren(accList);
      const accs = snap.savedAccounts || [];
      if (!accs.length) {
        accList.appendChild(makeEmpty('Sin cuentas guardadas.'));
      } else {
        for (const acc of accs) {
          const isCurrent = Boolean(u && u.uid === acc.uid);
          const row = document.createElement('div');
          row.className = 'social-row';
          const tw = document.createElement('div');
          tw.className = 'social-row-text';
          const nm = document.createElement('div');
          nm.className = 'social-row-name';
          nm.textContent = acc.username || 'Operador';
          const sub = document.createElement('div');
          sub.className = 'social-row-sub';
          sub.textContent = isCurrent ? `${acc.friendCode} · Activa` : acc.friendCode;
          tw.append(nm, sub);

          const actions = document.createElement('div');
          actions.className = 'social-row-actions';
          if (!isCurrent) {
            actions.appendChild(makeBtn('USAR', 'btn-ghost', () => {
              if (!social) return;
              const res = social.switchAccount(acc.uid);
              if (res && res.email) {
                const emailEl = vfEl('social-email-input');
                if (emailEl) emailEl.value = res.email;
              }
              this._showSocialFeedback(res.message || 'Cuenta seleccionada.', !res.ok);
            }));
          }
          row.append(tw, actions);
          accList.appendChild(row);
        }
      }
    }
  }

  /* ----- In-Game Multiplayer Chat UI ----- */
  _bindChat() {
    const toggleBtn = vfEl('btn-hud-chat');
    const closeBtn = vfEl('btn-mp-chat-close');
    const panel = vfEl('mp-chat-panel');
    const form = vfEl('mp-chat-form');
    const input = vfEl('mp-chat-input');

    if (toggleBtn && panel) {
      toggleBtn.addEventListener('click', () => {
        if (panel.hidden) this.openChat(true);
        else panel.hidden = true;
      });
    }
    if (closeBtn && panel) {
      closeBtn.addEventListener('click', () => { panel.hidden = true; });
    }
    if (form && input) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const raw = input.value;
        input.value = '';
        this.sendChatMessage(raw);
      });
    }
  }

  openChat(focus = false) {
    const panel = vfEl('mp-chat-panel');
    if (!panel) return;
    panel.hidden = false;
    if (focus) {
      if (document.pointerLockElement && document.exitPointerLock) {
        try { document.exitPointerLock(); } catch { /* ignore */ }
      }
      const input = vfEl('mp-chat-input');
      if (input) setTimeout(() => input.focus(), 10);
    }
  }

  sendChatMessage(rawText) {
    const text = String(rawText || '').trim().slice(0, 96);
    if (!text) return false;
    if (this.game && this.game.mpClient && this.game.mpClient.connected && typeof this.game.mpClient.sendChat === 'function') {
      return this.game.mpClient.sendChat(text);
    }
    const senderName = (this.game && this.game.social && this.game.social.user && this.game.social.user.username) || 'Operador';
    this.appendChatMessage({ senderName, text, team: 0 });
    return true;
  }

  appendChatMessage(msg) {
    const list = vfEl('mp-chat-messages');
    if (!list || !msg) return;
    const text = String(msg.text || '').trim().slice(0, 96);
    if (!text) return;
    const senderName = String(msg.senderName || 'Operador').slice(0, 20);

    const row = document.createElement('div');
    row.className = 'mp-chat-msg';

    const senderEl = document.createElement('span');
    senderEl.className = 'mp-chat-sender' + (msg.team === 1 ? ' team-red' : (msg.team === 2 ? ' team-blue' : ''));
    senderEl.textContent = `${senderName}:`;

    const bodyEl = document.createElement('span');
    bodyEl.textContent = ` ${text}`;

    row.append(senderEl, bodyEl);
    list.appendChild(row);
    while (list.children.length > 40) {
      list.removeChild(list.firstChild);
    }
    list.scrollTop = list.scrollHeight;
  }

  /* ----- Online Multiplayer Lobby UI ----- */
  _makeRoomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = 'VF-';
    for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }

  async launchOnlineMatch({ roomCode = '', mode = 'tdm', mapId = 'de_polvo', spectate = false, targetName = '' } = {}) {
    const online = this.game && this.game.online;
    if (!online) return { ok: false, message: 'Módulo online no disponible.' };
    await online.loadConfig();
    if (!online.isServerConfigured) {
      return { ok: false, message: 'Servidor online aún no configurado.' };
    }
    const cleanCode = String(roomCode || '').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 16) || this._makeRoomCode();
    const safeMode = mode === 'ffa' ? 'ffa' : 'tdm';
    const safeMap = mapId || 'de_polvo';
    const res = online.connectAndJoin({
      roomCode: cleanCode,
      mode: safeMode,
      mapId: safeMap,
      spectate: Boolean(spectate),
      targetName: String(targetName || '')
    });
    if (!res || !res.ok) {
      return { ok: false, message: (res && res.message) || 'No se pudo conectar.' };
    }
    if (this.game.social) this.game.social.activeRoom = res.roomCode;
    this.enterFullscreen();
    this.hideAllScreens();
    if (this.game.match) {
      this.game.match.startMatch({
        mode: res.mode,
        mapId: res.mapId,
        online: true,
        roomCode: res.roomCode,
        spectate: Boolean(spectate)
      });
    }
    return { ok: true, roomCode: res.roomCode, mode: res.mode, mapId: res.mapId, spectate: Boolean(spectate) };
  }

  _setMpTab(tab) {
    const safe = (tab === 'create' || tab === 'join') ? tab : 'quick';
    this._mpTab = safe;
    document.querySelectorAll('#mp-lobby-screen .mp-lobby-tab[data-mptab]').forEach((b) => {
      const act = b.dataset.mptab === safe;
      b.classList.toggle('is-active', act);
      b.setAttribute('aria-selected', String(act));
    });
    const panes = {
      quick: vfEl('mp-pane-quick'),
      create: vfEl('mp-pane-create'),
      join: vfEl('mp-pane-join')
    };
    Object.keys(panes).forEach((k) => {
      if (panes[k]) panes[k].hidden = k !== safe;
    });
    if (safe === 'join') {
      const jInp = vfEl('mp-join-code');
      if (jInp && jInp.value.trim()) this._refreshJoinRoomPreview(jInp.value);
    }
  }

  _syncMpModeButtons() {
    document.querySelectorAll('#mp-lobby-screen [data-mpmode]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.mpmode === this._mpMode);
    });
  }

  async _refreshJoinRoomPreview(rawCode) {
    const box = vfEl('mp-join-room-info');
    if (!box) return;
    const code = String(rawCode || '').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 16);
    if (code.length < 3) {
      box.className = 'mp-room-preview';
      box.textContent = 'Escribe un código para ver el estado de la sala en tiempo real.';
      this._joinPreviewInfo = null;
      return;
    }
    const online = this.game && this.game.online;
    if (!online || typeof online.fetchRoomInfo !== 'function') {
      box.className = 'mp-room-preview is-error';
      box.textContent = 'No se pudo consultar el servidor.';
      return;
    }
    const seq = (this._joinPreviewSeq = (this._joinPreviewSeq || 0) + 1);
    box.className = 'mp-room-preview';
    box.textContent = `Consultando sala ${code}...`;
    const info = await online.fetchRoomInfo(code);
    if (seq !== this._joinPreviewSeq) return;
    if (!info) {
      this._joinPreviewInfo = null;
      box.className = 'mp-room-preview is-error';
      box.textContent = `No se pudo verificar la sala ${code}.`;
      return;
    }
    this._joinPreviewInfo = { code, info };
    const modeLbl = (info.mode === 'ffa' || info.mode === 0) ? 'FFA' : 'EQUIPOS';
    const mapKey = (typeof info.mapId === 'string') ? info.mapId : (MAP_POOL[info.mapId] || 'de_polvo');
    const mapSel = vfEl('mp-map-select');
    let mapLabel = mapKey || 'Polvo';
    if (mapSel && mapKey) {
      const opt = Array.from(mapSel.options).find((o) => o.value === mapKey);
      if (opt) mapLabel = opt.textContent;
    }
    const pCount = Number(info.players) || 0;
    const maxP = Number(info.maxPlayers) || 8;
    const spCount = Number(info.spectators) || 0;
    if (pCount === 0) {
      box.className = 'mp-room-preview';
      box.textContent = `Sala ${code} libre (0/${maxP}). Al entrar la crearás tú.`;
    } else {
      box.className = 'mp-room-preview is-live';
      box.textContent = `Sala ${code} ACTIVA · ${modeLbl} · ${mapLabel} · ${pCount}/${maxP} jugadores${spCount > 0 ? ` · ${spCount} esp.` : ''}`;
    }
  }

  _bindMultiplayerLobby() {
    this._mpMode = 'tdm';
    this._mpTab = 'quick';
    this._mpFeedbackTimer = 0;
    this._joinPreviewTimer = 0;
    this._joinPreviewInfo = null;
    const on = (id, fn) => { const el = vfEl(id); if (el) el.addEventListener('click', fn); };

    document.querySelectorAll('#mp-lobby-screen .mp-lobby-tab[data-mptab]').forEach((btn) => {
      btn.addEventListener('click', () => this._setMpTab(btn.dataset.mptab));
    });

    document.querySelectorAll('#mp-lobby-screen [data-mpmode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._mpMode = btn.dataset.mpmode === 'ffa' ? 'ffa' : 'tdm';
        this._syncMpModeButtons();
      });
    });

    on('btn-mp-new-code', () => {
      const inp = vfEl('mp-room-code');
      if (inp) inp.value = this._makeRoomCode();
    });

    on('btn-mp-copy-code', () => {
      const inp = vfEl('mp-room-code');
      const code = (inp && inp.value.trim().toUpperCase()) || '';
      if (!code) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code).then(
          () => this._showMpLobbyFeedback(`Código copiado: ${code}`, false),
          () => this._showMpLobbyFeedback(`Sala: ${code}`, false)
        );
      } else {
        this._showMpLobbyFeedback(`Sala: ${code}`, false);
      }
    });

    on('btn-mp-save-endpoint', () => {
      const inp = vfEl('mp-endpoint-input');
      if (!inp || !this.game.online) return;
      const res = this.game.online.setCustomEndpoint(inp.value);
      this._showMpLobbyFeedback(res.message || 'Guardado.', !res.ok);
      this._syncMpServerStatus();
    });

    on('btn-mp-quickplay', async () => {
      const btn = vfEl('btn-mp-quickplay');
      const online = this.game.online;
      if (!online) return;
      if (btn) btn.disabled = true;
      try {
        await online.loadConfig();
        if (!online.isServerConfigured) {
          this._showMpLobbyFeedback('Servidor online no configurado. Usa "PRÁCTICA CON BOTS" o configura una URL abajo.', true);
          const det = vfEl('mp-server-advanced');
          if (det) det.open = true;
          this._syncMpServerStatus();
          return;
        }
        this._showMpLobbyFeedback('Buscando partida pública...', false);
        const found = await online.findPublicRoom(this._mpMode);
        const targetMode = (found.mode === 'ffa' || found.mode === 0) ? 'ffa' : 'tdm';
        const res = await this.launchOnlineMatch({
          roomCode: found.roomCode,
          mode: targetMode,
          mapId: found.mapId || 'de_polvo',
          spectate: false
        });
        if (!res.ok) this._showMpLobbyFeedback(res.message || 'No se pudo conectar.', true);
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    on('btn-mp-connect', async () => {
      const online = this.game.online;
      if (!online) return;
      await online.loadConfig();
      const codeInp = vfEl('mp-room-code');
      const mapSel = vfEl('mp-map-select');
      const roomCode = ((codeInp && codeInp.value) || this._makeRoomCode()).toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 16) || this._makeRoomCode();
      if (codeInp) codeInp.value = roomCode;
      const mapId = (mapSel && mapSel.value) || 'de_polvo';
      const mode = this._mpMode === 'ffa' ? 'ffa' : 'tdm';

      if (!online.isServerConfigured) {
        this._showMpLobbyFeedback('Servidor online aún no publicado. Pega una URL wss:// abajo o usa "PRÁCTICA CON BOTS".', true);
        const det = vfEl('mp-server-advanced');
        if (det) det.open = true;
        this._syncMpServerStatus();
        return;
      }

      const res = await this.launchOnlineMatch({ roomCode, mode, mapId, spectate: false });
      if (!res.ok) this._showMpLobbyFeedback(res.message || 'No se pudo conectar.', true);
    });

    const joinInp = vfEl('mp-join-code');
    if (joinInp) {
      joinInp.addEventListener('input', () => {
        if (this._joinPreviewTimer) clearTimeout(this._joinPreviewTimer);
        this._joinPreviewTimer = setTimeout(() => {
          this._refreshJoinRoomPreview(joinInp.value);
        }, 320);
      });
    }

    const doJoinByCode = async (spectate) => {
      const codeInp = vfEl('mp-join-code');
      const cleanCode = ((codeInp && codeInp.value) || '').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 16);
      if (cleanCode.length < 3) {
        this._showMpLobbyFeedback('Escribe un código de sala válido.', true);
        return;
      }
      const pInfo = (this._joinPreviewInfo && this._joinPreviewInfo.code === cleanCode)
        ? this._joinPreviewInfo.info
        : null;
      if (spectate && pInfo && Number(pInfo.players) === 0) {
        this._showMpLobbyFeedback('Esa sala está vacía; no hay partida para espectar.', true);
        return;
      }
      const mode = pInfo
        ? ((pInfo.mode === 'ffa' || pInfo.mode === 0) ? 'ffa' : 'tdm')
        : (this._mpMode === 'ffa' ? 'ffa' : 'tdm');
      const mapId = pInfo
        ? (typeof pInfo.mapId === 'string' ? pInfo.mapId : (MAP_POOL[pInfo.mapId] || 'de_polvo'))
        : 'de_polvo';
      const res = await this.launchOnlineMatch({ roomCode: cleanCode, mode, mapId, spectate });
      if (!res.ok) this._showMpLobbyFeedback(res.message || 'No se pudo conectar.', true);
    };
    on('btn-mp-join-play', () => doJoinByCode(false));
    on('btn-mp-join-spectate', () => doJoinByCode(true));

    on('btn-mp-practice-room', () => {
      const codeInp = vfEl('mp-room-code');
      const mapSel = vfEl('mp-map-select');
      const roomCode = ((codeInp && codeInp.value) || this._makeRoomCode()).toUpperCase().slice(0, 16);
      const mapId = (mapSel && mapSel.value) || 'de_polvo';
      const mode = this._mpMode === 'ffa' ? 'ffa' : 'tdm';
      if (this.game.social) this.game.social.activeRoom = roomCode;
      this.enterFullscreen();
      this.hideAllScreens();
      if (this.game.match) {
        this.game.match.startMatch({
          mode,
          difficulty: this.matchConfig.difficulty || 'normal',
          botCount: this.matchConfig.botCount || 6,
          mapId,
          online: false,
          roomCode
        });
      }
    });

    if (this.game.online && typeof this.game.online.onStatus === 'function') {
      this.game.online.onStatus(() => this._syncMpServerStatus());
    }
    if (this.game.social && typeof this.game.social.subscribe === 'function') {
      this.game.social.subscribe((snap) => this._renderLobbyFriends(snap));
    }
    this._setMpTab('quick');
  }

  openMultiplayerLobby(opts = {}) {
    this.showScreen('mp-lobby-screen');
    const codeInp = vfEl('mp-room-code');
    if (codeInp) {
      codeInp.value = opts.roomCode ? String(opts.roomCode).toUpperCase().slice(0, 16) : (codeInp.value || this._makeRoomCode());
    }
    const joinInp = vfEl('mp-join-code');
    if (joinInp && opts.roomCode) {
      joinInp.value = String(opts.roomCode).toUpperCase().slice(0, 16);
    }
    if (opts.mode === 'ffa' || opts.mode === 'tdm') {
      this._mpMode = opts.mode;
      this._syncMpModeButtons();
    }
    const mapSel = vfEl('mp-map-select');
    if (mapSel && opts.mapId) {
      mapSel.value = opts.mapId;
    }
    if (opts.tab) {
      this._setMpTab(opts.tab);
    } else if (opts.roomCode) {
      this._setMpTab('join');
    } else {
      this._setMpTab('quick');
    }
    const epInp = vfEl('mp-endpoint-input');
    if (epInp && this.game.online && document.activeElement !== epInp) {
      epInp.value = this.game.online.getEndpoint();
    }
    if (this.game.online) {
      this.game.online.loadConfig().then(() => {
        this._syncMpServerStatus();
        if (epInp && document.activeElement !== epInp) epInp.value = this.game.online.getEndpoint();
      }).catch(() => {});
    }
    this._syncMpServerStatus();
    if (this.game.social && typeof this.game.social.getSnapshot === 'function') {
      this._renderLobbyFriends(this.game.social.getSnapshot());
    }
  }

  _syncMpServerStatus() {
    const pill = vfEl('mp-server-status');
    if (!pill) return;
    const online = this.game && this.game.online;
    const ready = Boolean(online && online.isServerConfigured);
    const connected = Boolean(this.game && this.game.mpClient && this.game.mpClient.connected);
    pill.classList.toggle('is-local', !ready && !connected);
    pill.textContent = connected ? 'Conectado' : (ready ? 'Servidor listo' : 'Sin servidor');
  }

  _showMpLobbyFeedback(message, isError = false) {
    const el = vfEl('mp-lobby-feedback');
    if (!el) return;
    el.textContent = String(message || '');
    el.classList.toggle('is-error', Boolean(isError));
    el.hidden = !message;
    if (this._mpFeedbackTimer) clearTimeout(this._mpFeedbackTimer);
    if (message) {
      this._mpFeedbackTimer = setTimeout(() => { el.hidden = true; }, 4200);
    }
  }

  _renderLobbyFriends(snap) {
    const list = vfEl('mp-lobby-friends');
    if (!list || !snap) return;
    vfClearChildren(list);
    const friends = snap.friends || [];
    if (!friends.length) {
      const empty = document.createElement('div');
      empty.className = 'social-empty';
      empty.textContent = 'Agrega amigos desde el ícono de persona para invitarlos.';
      list.appendChild(empty);
      return;
    }
    for (const f of friends) {
      const row = document.createElement('div');
      row.className = 'social-row';
      const info = document.createElement('div');
      info.className = 'social-row-info';
      const dot = document.createElement('span');
      const stKey = (f.status === 'in_match' || f.status === 'online') ? f.status : 'offline';
      dot.className = `status-dot ${stKey}`;
      const tw = document.createElement('div');
      tw.className = 'social-row-text';
      const nm = document.createElement('div');
      nm.className = 'social-row-name';
      nm.textContent = f.username || 'Operador';
      const sub = document.createElement('div');
      sub.className = 'social-row-sub';
      sub.textContent = stKey === 'in_match' ? 'En partida' : (stKey === 'online' ? 'En línea' : 'Desconectado');
      tw.append(nm, sub);
      info.append(dot, tw);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-sm btn-primary';
      btn.textContent = 'INVITAR';
      btn.addEventListener('click', async () => {
        const codeInp = vfEl('mp-room-code');
        const mapSel = vfEl('mp-map-select');
        const roomCode = ((codeInp && codeInp.value) || this._makeRoomCode()).toUpperCase().slice(0, 16);
        const mapId = (mapSel && mapSel.value) || 'de_polvo';
        const mapTitle = (mapSel && mapSel.selectedOptions && mapSel.selectedOptions[0]) ? mapSel.selectedOptions[0].textContent : 'Polvo';
        const res = await this.game.social.sendRoomInvite(f.uid, {
          roomCode,
          mapId,
          mapTitle,
          mode: this._mpMode === 'ffa' ? 'ffa' : 'tdm'
        });
        this._showMpLobbyFeedback(res.message || 'Invitación enviada.', !res.ok);
      });

      row.append(info, btn);
      list.appendChild(row);
    }
  }

  showGameOver({ won, kills, deaths, headshots, bestStreak, grenadeKills }) {
    this.showScreen('gameover-screen');
    const title = vfEl('gameover-title');
    if (title) title.textContent = won ? 'VICTORIA TÁCTICA' : 'OPERACIÓN FALLIDA';
    const sub = vfEl('gameover-subtitle');
    const mName = (this.game.map && this.game.map.name) || 'de_polvo';
    if (sub) sub.textContent = won ? `Victoria en ${mName}.` : 'El equipo enemigo ganó la serie.';
    const set = (id, v) => { const el = vfEl(id); if (el) el.textContent = String(v); };
    set('go-kills', kills);
    set('go-deaths', deaths);
    set('go-headshots', headshots);
    set('go-streak', bestStreak);
    set('go-grenades', grenadeKills);
    set('go-kd', (kills / Math.max(1, deaths)).toFixed(2));
  }
}
