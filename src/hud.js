import { drawOpticReticle } from './optics.js';
import { Bot } from './bots.js';
import { vfEl, vfClamp, vfFormatTime, vfClearChildren } from './utils.js';

/* =====================================================================
 * 2. HUD MANAGER (Zero innerHTML with user strings, 20Hz Map Radar)
 * ===================================================================== */
export class HUDManager {
  constructor(game) {
    this.game = game;
    this.root = vfEl('hud-root');
    this.fpsEl = vfEl('fps-counter');
    this.scoreBlueEl = vfEl('hud-score-blue');
    this.scoreRedEl = vfEl('hud-score-red');
    this.modeTagEl = vfEl('hud-mode-tag');
    this.timerEl = vfEl('hud-timer');
    this.hpValEl = vfEl('hud-hp-val');
    this.hpFillEl = vfEl('hud-hp-fill');
    this.stanceEl = vfEl('hud-stance-badge');
    this.regenNoteEl = vfEl('hud-regen-note');
    this.weaponNameEl = vfEl('hud-weapon-name');
    this.ammoCurEl = vfEl('hud-ammo-cur');
    this.ammoResEl = vfEl('hud-ammo-res');
    this.grenadeCountEl = vfEl('hud-grenade-count');
    this.reloadHintEl = vfEl('hud-reload-hint');
    this.crosshairEl = vfEl('crosshair');
    this.hitmarkerEl = vfEl('hitmarker');
    this.vignetteEl = vfEl('damage-vignette');
    this.scopeEl = vfEl('sniper-scope');
    this.killFeedEl = vfEl('kill-feed');
    this.streakBannerEl = vfEl('killstreak-banner');
    this.countdownEl = vfEl('countdown-overlay');
    this.countdownTextEl = vfEl('countdown-text');
    this.deathEl = vfEl('death-overlay');
    this.deathSubEl = vfEl('death-sub');
    this.scoreboardEl = vfEl('scoreboard-overlay');
    this.scoreboardBodyEl = vfEl('scoreboard-body');
    this.toastEl = vfEl('mp-status-toast');
    this.radarCanvas = vfEl('radar-canvas');
    this.radarCtx = this.radarCanvas ? this.radarCanvas.getContext('2d') : null;
    this.slotEls = Array.from(document.querySelectorAll('#hud-weapon-slots .weapon-slot'));
    this.safeZoneBadgeEl = vfEl('hud-safezone-badge');
    this.coinsValEl = vfEl('hud-coins-val');
    this.grenadeTypeEl = vfEl('hud-grenade-type');
    this.grenadeRowEl = vfEl('hud-grenade-row');
    this.touchGrenadeBtn = vfEl('btn-touch-grenade');
    this.adminBtnEl = vfEl('btn-hud-admin');
    this.quickPlaceBtnEl = vfEl('btn-quick-place');
    this.adminPanelEl = vfEl('admin-panel');
    this.smokeVeilEl = vfEl('smoke-screen-veil');
    this.downedBannerEl = vfEl('downed-banner');
    this.downedFillEl = vfEl('downed-fill');
    this.downedTimerEl = vfEl('downed-timer');
    this.reviveBarEl = vfEl('revive-bar');
    this.reviveFillEl = vfEl('revive-fill');
    this.touchReviveBtn = vfEl('btn-touch-revive');
    this.damageArcsEl = vfEl('damage-arcs');
    this.cookRingEl = vfEl('grenade-cook-ring');
    this.cookProgressEl = vfEl('cook-ring-progress');
    this.cookTimerEl = vfEl('cook-ring-timer');
    this.pcHintEl = vfEl('pc-controls-hint');
    this.pcLockNoteEl = vfEl('pc-lock-note');
    this._cookCircumference = 2 * Math.PI * 19; // r=19 in viewBox 48x48

    // Fixed pool of 8 SVG directional damage arcs (zero combat allocations)
    this._dmgArcPool = [];
    this._initDamageArcPool();

    this.showFps = true;
    this._radarTimer = 0;
    this._fpsFrames = 0;
    this._fpsAccum = 0;
    this._lastFpsText = '60 FPS';
    this._vignetteAlpha = 0;
    this._hitTimer = 0;
    this._streakTimer = 0;
    this._toastTimer = 0;
    this._sbTimer = 0;
    this._hudCache = {};
    this._radarBase = null;
    this._radarBaseMap = null;
  }

  _initDamageArcPool() {
    if (!this.damageArcsEl) return;
    vfClearChildren(this.damageArcsEl);
    const NS = 'http://www.w3.org/2000/svg';
    for (let i = 0; i < 8; i++) {
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('viewBox', '0 0 160 160');
      svg.setAttribute('class', 'dmg-arc-slot');
      svg.style.opacity = '0';
      const arc = document.createElementNS(NS, 'path');
      // Tapered curved tactical indicator centered at 12 o'clock (r=66)
      arc.setAttribute('d', 'M 52 20 A 66 66 0 0 1 108 20');
      arc.setAttribute('class', 'dmg-arc-stroke');
      const inner = document.createElementNS(NS, 'path');
      inner.setAttribute('d', 'M 64 25 A 59 59 0 0 1 96 25');
      inner.setAttribute('class', 'dmg-arc-inner');
      svg.appendChild(arc);
      svg.appendChild(inner);
      this.damageArcsEl.appendChild(svg);
      this._dmgArcPool.push({
        el: svg,
        active: false,
        srcX: 0,
        srcZ: 0,
        deg: 0,
        age: 0,
        duration: 1.0,
        strength: 1.0
      });
    }
  }

  _resetDamageArcs() {
    for (let i = 0; i < this._dmgArcPool.length; i++) {
      const slot = this._dmgArcPool[i];
      slot.active = false;
      slot.age = 0;
      slot.el.style.opacity = '0';
    }
  }

  setVisible(vis) {
    if (this.root) this.root.hidden = !vis;
    if (!vis && this.scopeEl) this.scopeEl.hidden = true;
    if (!vis && this.scoreboardEl) this.scoreboardEl.hidden = true;
    if (!vis && this.smokeVeilEl) this.smokeVeilEl.hidden = true;
    if (!vis && this.adminPanelEl) this.adminPanelEl.hidden = true;
    if (!vis && this.adminBtnEl) this.adminBtnEl.hidden = true;
    if (!vis && this.quickPlaceBtnEl) this.quickPlaceBtnEl.hidden = true;
    if (!vis && this.downedBannerEl) this.downedBannerEl.hidden = true;
    if (!vis && this.reviveBarEl) this.reviveBarEl.hidden = true;
    if (!vis && this.touchReviveBtn) this.touchReviveBtn.hidden = true;
    if (!vis && this.cookRingEl) this.cookRingEl.hidden = true;
    if (!vis && this.pcHintEl) this.pcHintEl.hidden = true;
    if (!vis) {
      this._resetDamageArcs();
      if (this.deathEl) this.deathEl.hidden = true;
      const sb = vfEl('spectator-bar'); if (sb) sb.hidden = true;
      const rb = vfEl('round-banner'); if (rb) rb.hidden = true;
    }
  }

  setCrosshairStyle(style) {
    if (!this.crosshairEl) return;
    this.crosshairEl.classList.remove('style-tactical', 'style-dot', 'style-open');
    const safe = (style === 'dot' || style === 'open') ? style : 'tactical';
    this.crosshairEl.classList.add('style-' + safe);
  }

  setShowFps(flag) {
    this.showFps = Boolean(flag);
    if (this.fpsEl) this.fpsEl.hidden = !this.showFps;
  }

  showToast(msg, isError = false, durationSec = 3.6) {
    if (!this.toastEl) return;
    this.toastEl.textContent = String(msg || '').slice(0, 180);
    this.toastEl.classList.toggle('is-error', Boolean(isError));
    this.toastEl.hidden = false;
    this._toastTimer = durationSec;
  }

  flashDamageVignette(strength = 0.6) {
    this._vignetteAlpha = Math.max(this._vignetteAlpha, vfClamp(strength, 0.15, 1));
    if (this.vignetteEl) this.vignetteEl.style.opacity = String(this._vignetteAlpha);
  }

  showHitmarker(kind = 'normal') {
    if (!this.hitmarkerEl) return;
    this.hitmarkerEl.classList.remove('is-head', 'is-kill');
    if (kind === 'head') this.hitmarkerEl.classList.add('is-head');
    if (kind === 'kill') this.hitmarkerEl.classList.add('is-kill');
    this.hitmarkerEl.classList.add('is-visible');
    this._hitTimer = 0.16;
  }

  _calcDamageAngleDeg(srcX, srcZ, playerPos, playerYaw) {
    const dx = srcX - playerPos.x;
    const dz = srcZ - playerPos.z;
    const fwdX = -Math.sin(playerYaw);
    const fwdZ = -Math.cos(playerYaw);
    const rightX = Math.cos(playerYaw);
    const rightZ = -Math.sin(playerYaw);
    const fwdDot = dx * fwdX + dz * fwdZ;
    const rightDot = dx * rightX + dz * rightZ;
    return Math.atan2(rightDot, fwdDot) * (180 / Math.PI);
  }

  showDamageArc(fromPos, playerPos, playerYaw, strength = 1.0) {
    if (!fromPos || !playerPos || this._dmgArcPool.length === 0) return;
    const deg = this._calcDamageAngleDeg(fromPos.x, fromPos.z, playerPos, playerYaw);

    // Refresh existing active slot if within 14 degrees to prevent clutter
    let slot = null;
    for (let i = 0; i < this._dmgArcPool.length; i++) {
      const s = this._dmgArcPool[i];
      if (!s.active) continue;
      let diff = Math.abs(deg - s.deg);
      if (diff > 180) diff = 360 - diff;
      if (diff < 14) {
        slot = s;
        break;
      }
    }
    if (!slot) {
      let oldest = this._dmgArcPool[0];
      for (let i = 0; i < this._dmgArcPool.length; i++) {
        const s = this._dmgArcPool[i];
        if (!s.active) { slot = s; break; }
        if (s.age > oldest.age) oldest = s;
      }
      if (!slot) slot = oldest;
    }

    slot.active = true;
    slot.srcX = fromPos.x;
    slot.srcZ = fromPos.z;
    slot.deg = deg;
    slot.age = 0;
    slot.duration = 1.0;
    slot.strength = vfClamp(Number(strength) || 1.0, 0.5, 1.0);
    slot.el.style.transform = `rotate(${deg.toFixed(1)}deg)`;
    slot.el.style.opacity = String(slot.strength);
  }

  _updateDamageArcs(dt, player) {
    const pPos = player && player.body ? player.body.position : null;
    const pYaw = player ? (player.yaw || 0) : 0;
    for (let i = 0; i < this._dmgArcPool.length; i++) {
      const slot = this._dmgArcPool[i];
      if (!slot.active) continue;
      slot.age += dt;
      if (slot.age >= slot.duration) {
        slot.active = false;
        slot.el.style.opacity = '0';
        continue;
      }
      if (pPos) {
        const deg = this._calcDamageAngleDeg(slot.srcX, slot.srcZ, pPos, pYaw);
        slot.deg = deg;
        slot.el.style.transform = `rotate(${deg.toFixed(1)}deg)`;
      }
      const fadeIn = 0.06;
      let alpha;
      if (slot.age < fadeIn) {
        alpha = slot.age / fadeIn;
      } else {
        const t = (slot.age - fadeIn) / (slot.duration - fadeIn);
        alpha = Math.pow(Math.max(0, 1 - t), 1.45);
      }
      slot.el.style.opacity = (alpha * slot.strength).toFixed(3);
    }
  }

  showKillstreakBanner(streak) {
    if (!this.streakBannerEl) return;
    let label = '';
    if (streak === 2) label = 'DOBLE BAJA';
    else if (streak === 3) label = 'RACHA x3';
    else if (streak === 5) label = 'IMPARABLE x5';
    else if (streak >= 7) label = `DOMINACIÓN x${streak}`;
    if (!label) return;
    this.streakBannerEl.textContent = label;
    this.streakBannerEl.classList.add('is-visible');
    this._streakTimer = 2.0;
  }

  pushKillFeed(killer, victim, weapon, isHead = false) {
    if (!this.killFeedEl) return;
    const item = document.createElement('div');
    item.className = 'kill-item' + (isHead ? ' is-head' : '');
    const kText = String(killer || 'Soldado').slice(0, 18);
    const vText = String(victim || 'Enemigo').slice(0, 18);
    const wText = String(weapon || 'VX-47').slice(0, 12);
    item.textContent = `${kText} [${wText}${isHead ? ' HS' : ''}] ${vText}`;
    this.killFeedEl.prepend(item);
    while (this.killFeedEl.children.length > 5) {
      this.killFeedEl.removeChild(this.killFeedEl.lastChild);
    }
    setTimeout(() => {
      item.style.opacity = '0';
      setTimeout(() => {
        if (item.parentNode === this.killFeedEl) this.killFeedEl.removeChild(item);
      }, 360);
    }, 4200);
  }

  setCountdown(val) {
    if (!this.countdownEl || !this.countdownTextEl) return;
    if (val === null || val === undefined || val === '') {
      this.countdownEl.hidden = true;
      return;
    }
    this.countdownEl.hidden = false;
    this.countdownTextEl.textContent = String(val);
  }

  showDeathOverlay(attackerName, sec) {
    if (!this.deathEl) return;
    this.deathEl.hidden = false;
    if (this.deathSubEl) {
      this.deathSubEl.textContent = `Eliminado por ${String(attackerName || 'Enemigo').slice(0, 18)} · Reapareciendo en ${Math.ceil(sec)}s...`;
    }
  }

  updateDeathTimer(sec) {
    if (this.deathSubEl && this.deathEl && !this.deathEl.hidden) {
      this.deathSubEl.textContent = `Reapareciendo en ${Math.max(1, Math.ceil(sec))}s...`;
    }
  }

  hideDeathOverlay() {
    if (this.deathEl) this.deathEl.hidden = true;
  }

  setScoreboardVisible(vis) {
    if (!this.scoreboardEl) return;
    this.scoreboardEl.hidden = !vis;
    if (vis) this.updateScoreboard(this.game);
  }

  updateScoreboard(game) {
    if (!this.scoreboardBodyEl || !game) return;
    vfClearChildren(this.scoreboardBodyEl);

    const rows = [];
    const match = game.match;
    const isOnline = Boolean(match && match.isOnline && game.mpClient);
    if (isOnline && game.online && !game.online.isSpectator) {
      const myName = (game.social && game.social.user && game.social.user.username) || 'Tú';
      rows.push({
        name: myName,
        team: game.online.myTeam === 1 ? 'red' : 'blue',
        kills: (match && match.kills) || 0,
        deaths: (match && match.deaths) || 0,
        alive: game.player ? game.player.alive : true,
        self: true
      });
    } else if (!isOnline) {
      rows.push({
        name: 'Tú',
        team: (game.player && game.player.team) || 'blue',
        kills: (match && match.kills) || 0,
        deaths: (match && match.deaths) || 0,
        alive: game.player ? game.player.alive : true,
        self: true
      });
    }

    if (isOnline) {
      game.mpClient.remotePlayers.forEach((rp) => {
        if (!rp || rp.id === game.mpClient.playerId) return;
        rows.push({
          name: String((game.mpClient.playerNames && game.mpClient.playerNames.get(rp.id)) || rp.name || `OP-${rp.id}`).slice(0, 16),
          team: rp.team === 1 ? 'red' : 'blue',
          kills: Number(rp.kills) || 0,
          deaths: Number(rp.deaths) || 0,
          alive: (rp.flags & 1) !== 0 && rp.hp > 0,
          self: false
        });
      });
    } else if (game.bots && Array.isArray(game.bots.bots || game.bots.list || game.bots)) {
      const botArr = Array.isArray(game.bots) ? game.bots : (game.bots.bots || game.bots.list || []);
      for (const b of botArr) {
        if (!b) continue;
        rows.push({
          name: String(b.name || 'Bot IA').slice(0, 16),
          team: b.team === 'blue' ? 'blue' : 'red',
          kills: Number(b.kills) || 0,
          deaths: Number(b.deaths) || 0,
          alive: b.alive !== false,
          self: false
        });
      }
    }

    rows.sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);

    for (const r of rows) {
      const tr = document.createElement('tr');
      tr.className = (r.self ? 'is-self ' : '') + (r.team === 'blue' ? 'is-blue' : 'is-red');
      const tdName = document.createElement('td');
      tdName.textContent = r.name;
      const tdTeam = document.createElement('td');
      tdTeam.textContent = r.team === 'blue' ? 'AZUL' : 'ROJO';
      const tdK = document.createElement('td');
      tdK.textContent = String(r.kills);
      const tdD = document.createElement('td');
      tdD.textContent = String(r.deaths);
      const tdSt = document.createElement('td');
      tdSt.textContent = r.alive ? 'VIVO' : 'CAÍDO';
      tr.append(tdName, tdTeam, tdK, tdD, tdSt);
      this.scoreboardBodyEl.appendChild(tr);
    }
  }

  update(dt) {
    const safeDt = Math.max(0.0001, dt);

    // Toast decay
    if (this._toastTimer > 0) {
      this._toastTimer -= safeDt;
      if (this._toastTimer <= 0 && this.toastEl) this.toastEl.hidden = true;
    }

    // Vignette & hitmarker decay
    if (this._vignetteAlpha > 0) {
      this._vignetteAlpha = Math.max(0, this._vignetteAlpha - safeDt * 1.9);
      if (this.vignetteEl) this.vignetteEl.style.opacity = String(this._vignetteAlpha);
    }
    if (this._hitTimer > 0) {
      this._hitTimer -= safeDt;
      if (this._hitTimer <= 0 && this.hitmarkerEl) this.hitmarkerEl.classList.remove('is-visible');
    }
    if (this._streakTimer > 0) {
      this._streakTimer -= safeDt;
      if (this._streakTimer <= 0 && this.streakBannerEl) this.streakBannerEl.classList.remove('is-visible');
    }

    // FPS / ms / Ping
    this._fpsFrames += 1;
    this._fpsAccum += safeDt;
    if (this._fpsAccum >= 0.45) {
      const fps = Math.round(this._fpsFrames / this._fpsAccum);
      const ms = ((this._fpsAccum / this._fpsFrames) * 1000).toFixed(1);
      const onlineTag = (this.game && this.game.match && this.game.match.isOnline && this.game.mpClient && this.game.mpClient.connected)
        ? ` · ${this.game.online.roomCode || 'ONLINE'} · ${this.game.mpClient.pingMs || 0}ms`
        : '';
      this._lastFpsText = `${fps} FPS · ${ms}ms${onlineTag}`;
      this._fpsFrames = 0;
      this._fpsAccum = 0;
      if (this.fpsEl && this.showFps) this.fpsEl.textContent = this._lastFpsText;
    }

    const player = this.game.player;
    const weapons = this.game.weapons;
    const match = this.game.match;

    const hc = this._hudCache;

    if (player) {
      const hpInt = Math.ceil(player.hp);
      const isLow = hpInt <= 30;
      if (this.hpValEl && hc.hpInt !== hpInt) {
        hc.hpInt = hpInt;
        this.hpValEl.textContent = String(hpInt);
        if (hc.hpLow !== isLow) {
          hc.hpLow = isLow;
          this.hpValEl.classList.toggle('is-low', isLow);
        }
      }
      if (this.hpFillEl) {
        const hpRatio = Math.round(vfClamp(player.hp / player.maxHp, 0, 1) * 200) / 200;
        if (hc.hpRatio !== hpRatio) {
          hc.hpRatio = hpRatio;
          this.hpFillEl.style.transform = `scaleX(${hpRatio})`;
        }
        if (hc.hpFillLow !== isLow) {
          hc.hpFillLow = isLow;
          this.hpFillEl.classList.toggle('is-low', isLow);
        }
      }
      if (this.stanceEl) {
        const stTxt = player.isSliding ? 'DESLIZANDO' : (player.isCrouching ? 'AGACHADO' : 'DE PIE');
        if (hc.stTxt !== stTxt) { hc.stTxt = stTxt; this.stanceEl.textContent = stTxt; }
      }
      if (this.regenNoteEl) {
        const hideRegen = !player.isRegenerating;
        if (hc.hideRegen !== hideRegen) { hc.hideRegen = hideRegen; this.regenNoteEl.hidden = hideRegen; }
      }
      if (this.grenadeCountEl) {
        const inf = Boolean(this.game.adminState && this.game.adminState.infiniteAmmo);
        const gTxt = inf ? '∞' : String(player.grenades);
        if (hc.gTxt !== gTxt) { hc.gTxt = gTxt; this.grenadeCountEl.textContent = gTxt; }
      }
      if (this.game.armory && this.grenadeTypeEl) {
        const gt = this.game.armory.equippedGrenade;
        const gs = this.game.armory.grenadeSkin;
        const gKey = gt + '|' + gs;
        if (hc.gKey !== gKey) {
          hc.gKey = gKey;
          this.grenadeTypeEl.textContent = gt === 'smoke' ? 'HUMO' : (gt === 'molotov' ? 'MOLOTOV' : (gs === 'navidad' ? 'FRAG NAV' : 'FRAG'));
          if (this.touchGrenadeBtn) {
            this.touchGrenadeBtn.classList.toggle('is-smoke', gt === 'smoke');
            this.touchGrenadeBtn.classList.toggle('is-molotov', gt === 'molotov');
            this.touchGrenadeBtn.classList.toggle('is-xmas', gt === 'frag' && gs === 'navidad');
          }
        }
      }
      if (this.smokeVeilEl && this.game.grenades && typeof this.game.grenades.isPointInSmoke === 'function' && this.game.camera) {
        const cp = this.game.camera.position;
        const hideSmoke = !this.game.grenades.isPointInSmoke(cp.x, cp.y, cp.z);
        if (hc.hideSmoke !== hideSmoke) { hc.hideSmoke = hideSmoke; this.smokeVeilEl.hidden = hideSmoke; }
      }
      if (this.downedBannerEl) {
        const showDowned = Boolean(player.alive && player.downed);
        if (hc.hideDowned !== !showDowned) {
          hc.hideDowned = !showDowned;
          this.downedBannerEl.hidden = !showDowned;
        }
        if (showDowned) {
          const bt = Math.max(0, Number(player.bleedoutTimer) || 0);
          const dRatio = Math.round(vfClamp(bt / 8.0, 0, 1) * 100) / 100;
          if (this.downedFillEl && hc.dRatio !== dRatio) {
            hc.dRatio = dRatio;
            this.downedFillEl.style.transform = `scaleX(${dRatio})`;
          }
          const dTxt = `${bt.toFixed(1)}s`;
          if (this.downedTimerEl && hc.dTxt !== dTxt) {
            hc.dTxt = dTxt;
            this.downedTimerEl.textContent = dTxt;
          }
        }
      }
      if (this.touchReviveBtn) {
        const hideRevBtn = !(player.alive && !player.downed && player.nearbyDownedAlly);
        if (hc.hideRevBtn !== hideRevBtn) {
          hc.hideRevBtn = hideRevBtn;
          this.touchReviveBtn.hidden = hideRevBtn;
        }
      }
      if (this.reviveBarEl) {
        const showRevBar = Boolean(player.alive && player.isReviving && player.reviveTarget);
        if (hc.hideRevBar !== !showRevBar) {
          hc.hideRevBar = !showRevBar;
          this.reviveBarEl.hidden = !showRevBar;
        }
        if (showRevBar && this.reviveFillEl) {
          const rRatio = Math.round(vfClamp(player.reviveTarget.reviveProgress || 0, 0, 1) * 100) / 100;
          if (hc.rRatio !== rRatio) {
            hc.rRatio = rRatio;
            this.reviveFillEl.style.transform = `scaleX(${rRatio})`;
          }
        }
      }
      if (this.cookRingEl) {
        const showCook = Boolean(player.alive && player.isCookingGrenade);
        if (hc.hideCook !== !showCook) {
          hc.hideCook = !showCook;
          this.cookRingEl.hidden = !showCook;
        }
        if (showCook) {
          const maxF = Math.max(0.1, Number(player.cookFuseMax) || 3.0);
          const leftF = Math.max(0, Number(player.cookFuseLeft) || 0);
          const cRatio = vfClamp(leftF / maxF, 0, 1);
          const dashOff = (1 - cRatio) * this._cookCircumference;
          const dashKey = Math.round(dashOff * 10);
          if (this.cookProgressEl && hc.dashKey !== dashKey) {
            hc.dashKey = dashKey;
            this.cookProgressEl.style.strokeDashoffset = dashOff.toFixed(2);
          }
          const cTxt = `${leftF.toFixed(1)}s`;
          if (this.cookTimerEl && hc.cTxt !== cTxt) {
            hc.cTxt = cTxt;
            this.cookTimerEl.textContent = cTxt;
          }
          const isWarn = leftF <= 1.6 && leftF > 0.9;
          const isDanger = leftF <= 0.9;
          if (hc.cookWarn !== isWarn) { hc.cookWarn = isWarn; this.cookRingEl.classList.toggle('is-warn', isWarn); }
          if (hc.cookDanger !== isDanger) { hc.cookDanger = isDanger; this.cookRingEl.classList.toggle('is-danger', isDanger); }
        }
      }
      if (this.pcLockNoteEl && !this.game.isTouch) {
        const lockTxt = player.pointerLocked ? 'RATÓN BLOQUEADO (ESC PAUSA)' : 'CLIC PARA APUNTAR';
        if (hc.lockTxt !== lockTxt) {
          hc.lockTxt = lockTxt;
          this.pcLockNoteEl.textContent = lockTxt;
        }
      }
      this._updateDamageArcs(safeDt, player);
    }

    if (weapons) {
      const spec = weapons.spec || (weapons.currentWeapon && weapons.currentWeapon.spec) || null;
      const wName = (spec && (spec.id || spec.name)) || 'VX-47';
      const curAmmo = weapons.currentAmmo ?? (weapons.currentWeapon && weapons.currentWeapon.ammo) ?? 0;
      const curRes = weapons.currentReserve ?? (weapons.currentWeapon && weapons.currentWeapon.reserve) ?? 0;
      if (this.weaponNameEl && hc.wName !== wName) { hc.wName = wName; this.weaponNameEl.textContent = wName; }
      if (this.ammoCurEl) {
        if (hc.curAmmo !== curAmmo) { hc.curAmmo = curAmmo; this.ammoCurEl.textContent = String(curAmmo); }
        const lowMag = spec ? curAmmo <= Math.ceil((spec.magSize || 10) * 0.25) : curAmmo <= 5;
        if (hc.lowMag !== lowMag) { hc.lowMag = lowMag; this.ammoCurEl.classList.toggle('is-low', lowMag); }
      }
      if (this.ammoResEl && hc.curRes !== curRes) { hc.curRes = curRes; this.ammoResEl.textContent = `/ ${curRes}`; }
      if (this.reloadHintEl) {
        const hideRel = !weapons.reloading;
        if (hc.hideRel !== hideRel) { hc.hideRel = hideRel; this.reloadHintEl.hidden = hideRel; }
      }
      // Tactical Optic Scope Overlay (ACOG, LPVO, ATACR, Combo 3x, Thermal IR, NVG, XM157)
      const opticMeta = (weapons.getActiveOpticMeta && weapons.getActiveOpticMeta()) || null;
      const usesOverlay = Boolean((opticMeta && opticMeta.useOverlay) || (spec && spec.hasScopeOverlay));
      const adsNow = weapons.adsAlpha || 0;
      const showScope = Boolean(
        player && player.alive && match && String(match.state).toLowerCase() === 'playing' &&
        usesOverlay && adsNow > 0.72
      );
      if (this.scopeEl) {
        const hideScope = !showScope;
        if (hc.hideScope !== hideScope) { hc.hideScope = hideScope; this.scopeEl.hidden = hideScope; }
        if (showScope && opticMeta) {
          const tint = opticMeta.scopeTint || 'clear';
          if (this._lastScopeTint !== tint) {
            this.scopeEl.classList.remove('scope-tint-nvg', 'scope-tint-thermal', 'scope-tint-ballistic', 'scope-tint-sniper');
            if (tint !== 'clear') this.scopeEl.classList.add('scope-tint-' + tint);
            this._lastScopeTint = tint;
          }
          const lbl = vfEl('scope-label');
          const lblTxt = `${opticMeta.name.toUpperCase()} · ${opticMeta.mag}`;
          if (lbl && hc.scopeLbl !== lblTxt) { hc.scopeLbl = lblTxt; lbl.textContent = lblTxt; }
          const rngEl = vfEl('scope-range');
          let liveRange = this._lastScopeRange || 0;
          if (opticMeta.id === 'xm157' || opticMeta.id === 'thermal') {
            this._lrfTimer = (this._lrfTimer || 0) - safeDt;
            if (this._lrfTimer <= 0 && this.game.measureAimRange) {
              this._lrfTimer = 0.12;
              liveRange = Math.round(this.game.measureAimRange());
              this._lastScopeRange = liveRange;
              this._lastScopeId = ''; // trigger redraw with live range
            }
            if (rngEl) {
              if (hc.hideRng !== false) { hc.hideRng = false; rngEl.hidden = false; }
              const rTxt = liveRange > 0 ? `${liveRange}m` : '--m';
              if (hc.rTxt !== rTxt) { hc.rTxt = rTxt; rngEl.textContent = rTxt; }
            }
          } else if (rngEl && hc.hideRng !== true) {
            hc.hideRng = true;
            rngEl.hidden = true;
          }
          if (this._lastScopeId !== opticMeta.id) {
            const sc = vfEl('optic-scope-canvas');
            if (sc && typeof drawOpticReticle === 'function') {
              const hdg = ((-player.yaw * 180 / Math.PI) % 360 + 360) % 360;
              drawOpticReticle(opticMeta.id, sc.getContext('2d'), sc.width, sc.height, {
                brightness: 1.0,
                rangeM: liveRange || undefined,
                headingDeg: hdg
              });
            }
            this._lastScopeId = opticMeta.id;
          }
        }
      }
      if (this.crosshairEl) {
        const chOp = (showScope || adsNow > 0.62) ? '0' : '1';
        if (hc.chOp !== chOp) { hc.chOp = chOp; this.crosshairEl.style.opacity = chOp; }
        const aaLock = Boolean(player && player._aaActive && player.alive);
        if (hc.aaLock !== aaLock) { hc.aaLock = aaLock; this.crosshairEl.classList.toggle('aa-locked', aaLock); }
      }
      const activeSlot = Number(weapons.loadoutSlot ?? 0);
      if (hc.activeSlot !== activeSlot) {
        hc.activeSlot = activeSlot;
        for (const el of this.slotEls) {
          el.classList.toggle('is-active', Number(el.dataset.slot) === activeSlot);
        }
      }
    }

    if (match) {
      const isAdmin = match.mode === 'admin';
      if (this.scoreBlueEl && hc.sb !== match.scoreBlue) { hc.sb = match.scoreBlue; this.scoreBlueEl.textContent = String(match.scoreBlue); }
      if (this.scoreRedEl && hc.sr !== match.scoreRed) { hc.sr = match.scoreRed; this.scoreRedEl.textContent = String(match.scoreRed); }
      if (this.timerEl) {
        const tTxt = isAdmin ? '∞' : vfFormatTime(match.timeLeft);
        if (hc.tTxt !== tTxt) { hc.tTxt = tTxt; this.timerEl.textContent = tTxt; }
      }
      if (this.modeTagEl) {
        let mTxt;
        if (isAdmin) {
          mTxt = 'ADMIN';
        } else if (match.mode === 'tdm') {
          let bAlive = (player && player.alive && !player.downed) ? 1 : 0, rAlive = 0;
          const bList = Array.isArray(this.game.bots) ? this.game.bots : [];
          for (let i = 0; i < bList.length; i++) {
            if (!bList[i] || !bList[i].alive || bList[i].downed) continue;
            if (bList[i].team === 'ally') bAlive++;
            else rAlive++;
          }
          mTxt = `R${match.round || 1} · ${bAlive}v${rAlive}`;
        } else {
          mTxt = match.mode === 'waves' ? `OLEADA ${match.wave}` : match.mode.toUpperCase();
        }
        if (hc.mTxt !== mTxt) { hc.mTxt = mTxt; this.modeTagEl.textContent = mTxt; }
      }
      if (this.adminBtnEl && hc.hideAdminBtn !== !isAdmin) { hc.hideAdminBtn = !isAdmin; this.adminBtnEl.hidden = !isAdmin; }
      if (this.quickPlaceBtnEl && hc.hideQuickPlaceBtn !== !isAdmin) { hc.hideQuickPlaceBtn = !isAdmin; this.quickPlaceBtnEl.hidden = !isAdmin; }
      if (!isAdmin && this.adminPanelEl && !this.adminPanelEl.hidden) this.adminPanelEl.hidden = true;
      if (this.safeZoneBadgeEl) {
        const hideSz = !(player && player.alive && player.inOwnSafeZone && match.mode === 'tdm');
        if (hc.hideSz !== hideSz) { hc.hideSz = hideSz; this.safeZoneBadgeEl.hidden = hideSz; }
      }
      if (this.coinsValEl && this.game.armory && hc.coins !== this.game.armory.coins) {
        hc.coins = this.game.armory.coins;
        this.coinsValEl.textContent = String(hc.coins);
      }
    }

    // Refresh scoreboard periodically if open
    if (this.scoreboardEl && !this.scoreboardEl.hidden) {
      this._sbTimer += safeDt;
      if (this._sbTimer >= 0.4) {
        this._sbTimer = 0;
        this.updateScoreboard(this.game);
      }
    }

    // Radar throttled (12Hz Gama Baja / 15Hz resto)
    const radarInt = (this.game.gfx && this.game.gfx.quality === 'low') ? 0.083 : 0.066;
    this._radarTimer += safeDt;
    if (this._radarTimer >= radarInt) {
      this._radarTimer = 0;
      this._drawRadar();
    }
  }

  _ensureRadarBase(mapRef) {
    if (this._radarBase && this._radarBaseMap === mapRef) return this._radarBase;
    const S = 240;
    const half = S * 0.5;
    const scale = 1.02;
    const c = document.createElement('canvas');
    c.width = S;
    c.height = S;
    const bctx = c.getContext('2d');
    const rPrims = (mapRef && mapRef.radarPrims) || [];
    const theme = mapRef && mapRef.theme;
    bctx.fillStyle = theme === 'arctic' ? 'rgba(170, 210, 238, 0.48)'
      : (theme === 'dusk' ? 'rgba(130, 148, 178, 0.50)'
      : (theme === 'jungle' ? 'rgba(132, 176, 128, 0.48)' : 'rgba(182, 152, 108, 0.44)'));
    for (let i = 0; i < rPrims.length; i++) {
      const rp = rPrims[i];
      bctx.fillRect(
        half + (rp.x - rp.w * 0.5) * scale,
        half + (rp.z - rp.d * 0.5) * scale,
        rp.w * scale,
        rp.d * scale
      );
    }
    const markers = (mapRef && mapRef.radarMarkers) || { A: [46, -46], B: [-48, -46] };
    const mA = markers.A || [46, -46];
    const mB = markers.B || [-48, -46];
    bctx.font = 'bold 10px monospace';
    bctx.textAlign = 'center';
    bctx.textBaseline = 'middle';
    bctx.fillStyle = '#f2bc4f';
    bctx.fillText('A', half + mA[0] * scale, half + mA[1] * scale);
    bctx.fillText('B', half + mB[0] * scale, half + mB[1] * scale);
    this._radarBase = c;
    this._radarBaseMap = mapRef;
    return c;
  }

  _drawRadar() {
    const ctx = this.radarCtx;
    const player = this.game.player;
    if (!ctx || !player || !player.body) return;
    const W = this.radarCanvas.width;
    const H = this.radarCanvas.height;
    const cx = W * 0.5;
    const cy = H * 0.5;
    const scale = 1.02;
    const px = player.body.position.x;
    const pz = player.body.position.z;
    const cos = Math.cos(player.yaw);
    const sin = Math.sin(player.yaw);

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(22, 20, 16, 0.92)';
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, cx - 2, 0, Math.PI * 2);
    ctx.clip();

    // Range rings
    ctx.strokeStyle = 'rgba(229, 216, 184, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.arc(cx, cy, 46, 0, Math.PI * 2);
    ctx.stroke();

    // Pre-rendered de_polvo radar architecture (1 drawImage call!)
    const mapRef = this.game.map || this.game.arena;
    const base = this._ensureRadarBase(mapRef);
    const baseHalf = base.width * 0.5;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(player.yaw);
    ctx.drawImage(base, -px * scale - baseHalf, -pz * scale - baseHalf);
    ctx.restore();

    // Pickups (inline scalar projection, zero GC allocations)
    const pickups = (this.game.pickups || (this.game.arena && this.game.arena.pickups) || []);
    for (let i = 0; i < pickups.length; i++) {
      const pk = pickups[i];
      if (!pk || pk.active === false) continue;
      const pos = pk.position || (pk.mesh && pk.mesh.position);
      if (!pos) continue;
      const dx = pos.x - px;
      const dz = pos.z - pz;
      const rx = cx + (dx * cos - dz * sin) * scale;
      const ry = cy + (dx * sin + dz * cos) * scale;
      if (pk.type === 'medkit' || pk.type === 'health') {
        ctx.fillStyle = '#7be36f';
        ctx.fillRect(rx - 1, ry - 3, 2, 6);
        ctx.fillRect(rx - 3, ry - 1, 6, 2);
      } else {
        ctx.fillStyle = '#f2bc4f';
        ctx.beginPath();
        ctx.arc(rx, ry, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Bots
    const botArr = Array.isArray(this.game.bots)
      ? this.game.bots
      : ((this.game.bots && (this.game.bots.bots || this.game.bots.list)) || []);
    const isTdm = Boolean(this.game.match && this.game.match.mode === 'tdm');
    for (let i = 0; i < botArr.length; i++) {
      const bot = botArr[i];
      if (!bot || bot.alive === false) continue;
      const pos = bot.position || (bot.group && bot.group.position) || (bot.body && bot.body.position);
      if (!pos) continue;
      const dx = pos.x - px;
      const dz = pos.z - pz;
      const rx = cx + (dx * cos - dz * sin) * scale;
      const ry = cy + (dx * sin + dz * cos) * scale;
      ctx.fillStyle = (bot.team === 'blue' && isTdm) ? '#6eb8ec' : '#ef6351';
      ctx.beginPath();
      ctx.arc(rx, ry, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player Arrow (center, facing up)
    ctx.fillStyle = '#f8d483';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 6);
    ctx.lineTo(cx + 4.5, cy + 5);
    ctx.lineTo(cx, cy + 2.5);
    ctx.lineTo(cx - 4.5, cy + 5);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }
}

