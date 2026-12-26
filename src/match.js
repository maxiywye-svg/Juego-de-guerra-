import { vfEl } from './utils.js';

/* =====================================================================
 * 3. MATCH MANAGER (Solo FFA/TDM/Waves + Loadout 15s + Zonas Seguras + Monedas)
 * ===================================================================== */
export class MatchManager {
  constructor(game) {
    this.game = game;
    this.state = 'loading'; // loading | menu | loadout | countdown | playing | paused | gameover
    this.mode = 'ffa';      // ffa | tdm | waves
    this.difficulty = 'normal';
    this.botCount = 6;
    this.isOnline = false;
    this.roomCode = '';

    this.timeLeft = 180;
    this.loadoutTimer = 15.0;
    this.selectedLoadout = [0, 1];
    this.countdownTimer = 0;
    this.scoreBlue = 0;
    this.scoreRed = 0;
    this.round = 1;
    this.maxRoundsToWin = 5;
    this.roundEndTimer = 0;
    this.kills = 0;
    this.deaths = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.headshots = 0;
    this.grenadeKills = 0;
    this.coinsEarned = 0;
    this.wave = 1;
    this.targetScore = 25;
  }

  get isCountdown() {
    return this.state === 'countdown';
  }

  onEntityKilled(attacker, victim, isHead = false) {
    if (this.state !== 'playing') return;
    const isPlayerVictim = victim === this.game.player;
    const isPlayerKiller = attacker === this.game.player;
    const wep = (this.game.weapons && this.game.weapons.spec && this.game.weapons.spec.id) || 'VX-47';
    const atkName = (attacker && attacker.name) || 'HOSTIL';
    const vicName = (victim && victim.name) || 'HOSTIL';
    if (isPlayerVictim) {
      this.onPlayerDeath(atkName, attacker && attacker.weaponId ? attacker.weaponId : 'VX-47', isHead);
    } else if (isPlayerKiller) {
      this.onPlayerKill(vicName, wep, { isHead });
      if (victim && victim.team && this.mode !== 'waves' && this.mode !== 'admin' && this.mode !== 'tdm' && this.game.scheduleBotRespawn) {
        this.game.scheduleBotRespawn(victim, 2.4);
      }
    } else {
      if (this.game.hud) this.game.hud.pushKillFeed(atkName, vicName, (attacker && attacker.weaponId) || 'VX-47', isHead);
      if (victim && this.mode !== 'waves' && this.mode !== 'admin' && this.mode !== 'tdm' && this.game.scheduleBotRespawn) {
        this.game.scheduleBotRespawn(victim, 2.6);
      }
    }
  }

  startMatch({ mode = 'ffa', difficulty = 'normal', botCount = 6, mapId = null, online = false, roomCode = '', spectate = false } = {}) {
    this.mode = (mode === 'tdm' || mode === 'waves' || mode === 'admin') ? mode : 'ffa';
    this.difficulty = (difficulty === 'easy' || difficulty === 'hard' || difficulty === 'extreme') ? difficulty : 'normal';
    const isAdmin = this.mode === 'admin';
    this.isOnline = Boolean(online && !isAdmin);
    this.isSpectator = Boolean(this.isOnline && spectate);
    this.roomCode = this.isOnline ? String(roomCode || 'PUB-TDM-1').slice(0, 16) : '';
    this.botCount = (isAdmin || this.isOnline) ? 0 : Math.max(0, Math.min(8, Math.floor(Number(botCount) || 6)));

    if (typeof this.game.loadMap === 'function') {
      const chosenMap = mapId || (typeof this.game.pickRandomMapId === 'function' ? this.game.pickRandomMapId() : 'de_polvo');
      this.game.loadMap(chosenMap);
    }

    if (!isAdmin && this.game.adminState) {
      this.game.adminState.godMode = false;
      this.game.adminState.infiniteAmmo = false;
      this.game.adminState.noRecoil = false;
      this.game.adminState.superSpeed = false;
    }
    if (this.game.ui && this.game.ui._syncAdminToggles) this.game.ui._syncAdminToggles();
    if (this.game.clearDynamicProps) this.game.clearDynamicProps();

    this.kills = 0;
    this.deaths = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.headshots = 0;
    this.grenadeKills = 0;
    this.coinsEarned = 0;
    this.scoreBlue = 0;
    this.scoreRed = 0;
    this.round = 1;
    this.roundEndTimer = 0;
    this.wave = 1;
    this.timeLeft = isAdmin ? 9999 : (this.mode === 'waves' ? 999 : (this.mode === 'tdm' ? 105 : 180));
    this.targetScore = isAdmin ? 9999 : (this.mode === 'tdm' ? 5 : 20);
    const rbHide = vfEl('round-banner'); if (rbHide) rbHide.hidden = true;
    const sbHide = vfEl('spectator-bar'); if (sbHide) sbHide.hidden = true;
    this.loadoutTimer = 15.0;
    this.countdownTimer = 3.0;
    this.state = (isAdmin || this.isOnline) ? 'playing' : 'loadout';

    // Activate one-way safe zones only in TDM
    const mapRef = this.game.map || this.game.arena;
    if (mapRef && mapRef.setSafeZonesActive) {
      mapRef.setSafeZonesActive(this.mode === 'tdm');
    }
    if (!this.isSpectator && this.game.social && this.game.social.setPresence) {
      this.game.social.setPresence('in_match', {
        mode: this.mode,
        mapId: (mapRef && (mapRef.mapId || mapRef.name)) || 'de_polvo',
        mapTitle: (mapRef && mapRef.title) || 'Polvo',
        roomCode: this.roomCode || ''
      });
    }

    if (isAdmin || this.isOnline) {
      if (this.game.clearBots) this.game.clearBots();
    } else if (this.mode === 'waves') {
      this._spawnWave(1);
    } else if (this.game.spawnBots) {
      this.game.spawnBots(this.botCount, this.difficulty, this.mode);
    }

    if (this.game.player) {
      this.game.player.reset();
      const avoid = [];
      if (Array.isArray(this.game.bots)) {
        for (const b of this.game.bots) {
          if (b && b.alive && (this.mode !== 'tdm' || b.team !== 'ally')) avoid.push(b.pos);
        }
      }
      const sp = (isAdmin && mapRef && mapRef.playerStartSpawn)
        ? mapRef.playerStartSpawn
        : ((mapRef && mapRef.pickSpawn) ? mapRef.pickSpawn('blue', isAdmin ? 'ffa' : this.mode, avoid) : { x: 0, y: 1.1, z: 26.2, yaw: 0 });
      this.game.player.spawnAt(sp, sp.yaw !== undefined ? sp.yaw : 0);
      this.game.player.syncCamera();
    }
    if (this.game.weapons && typeof this.game.weapons.resetAll === 'function') {
      this.game.weapons.resetAll();
      if (this.game.armory) this.game.weapons.applySkin(this.game.armory.equippedSkin);
    }
    if (this.game.grenades && typeof this.game.grenades.clear === 'function') this.game.grenades.clear();
    if (this.game.squadDirector && typeof this.game.squadDirector.resetRound === 'function') this.game.squadDirector.resetRound();

    if (isAdmin) {
      if (this.game.ui) {
        this.game.ui.hideAllScreens();
        if (this.game.ui.setTouchGameplayVisible) this.game.ui.setTouchGameplayVisible(true);
      }
      if (this.game.hud) {
        this.game.hud.setVisible(true);
        this.game.hud.hideDeathOverlay();
        this.game.hud.setCountdown(null);
        if (this.game.hud.adminBtnEl) this.game.hud.adminBtnEl.hidden = false;
        this.game.hud.showToast('MODO ADMIN ACTIVO — Toca ADMIN para probar todo', false, 3.2);
      }
      if (this.game.armory) this.game.armory.syncUI();
      return;
    }

    if (this.isOnline) {
      if (this.game.ui) {
        this.game.ui.hideAllScreens();
        if (this.game.ui.setTouchGameplayVisible) this.game.ui.setTouchGameplayVisible(!this.isSpectator);
      }
      if (this.game.hud) {
        this.game.hud.setVisible(true);
        this.game.hud.hideDeathOverlay();
        this.game.hud.setCountdown(null);
        if (this.game.hud.adminBtnEl) this.game.hud.adminBtnEl.hidden = true;
      }
      if (this.isSpectator && this.game.player && this.game.player.startOnlineSpectating) {
        const prefName = (this.game.online && this.game.online._preferredSpectateName) || '';
        this.game.player.startOnlineSpectating(prefName);
        const specExit = vfEl('btn-spec-exit');
        if (specExit) specExit.hidden = false;
      }
      if (this.game.armory) this.game.armory.syncUI();
      return;
    }

    if (this.game.hud) {
      this.game.hud.setVisible(false);
      this.game.hud.hideDeathOverlay();
      if (this.game.hud.adminBtnEl) this.game.hud.adminBtnEl.hidden = true;
    }
    if (this.game.ui && this.game.ui.setTouchGameplayVisible) {
      this.game.ui.setTouchGameplayVisible(false);
    }
    if (this.game.ui && this.game.ui.openLoadoutPicker) {
      this.selectedLoadout = (this.game.weapons && Array.isArray(this.game.weapons.loadout))
        ? this.game.weapons.loadout.slice(0, 2)
        : [0, 1];
      this.game.ui.openLoadoutPicker(this.selectedLoadout, 15);
    } else {
      this.confirmLoadout(this.selectedLoadout);
    }
  }

  confirmLoadout(indices) {
    if (this.state !== 'loadout') return;
    const pick = Array.isArray(indices) && indices.length >= 2 ? indices.slice(0, 2) : this.selectedLoadout.slice(0, 2);
    if (pick.length < 2) {
      const fb = pick.includes(0) ? 1 : 0;
      pick.push(fb);
    }
    this.selectedLoadout = pick;
    if (this.game.weapons && typeof this.game.weapons.setLoadout === 'function') {
      this.game.weapons.setLoadout(pick);
      if (this.game.armory) this.game.weapons.applySkin(this.game.armory.equippedSkin);
    }
    this.state = 'countdown';
    this.countdownTimer = 3.0;
    if (this.game.ui) {
      this.game.ui.hideAllScreens();
      if (this.game.ui.setTouchGameplayVisible) this.game.ui.setTouchGameplayVisible(true);
    }
    if (this.game.hud) {
      this.game.hud.setVisible(true);
      this.game.hud.hideDeathOverlay();
      this.game.hud.setCountdown(3);
      const m = this.game.map;
      if (m && m.name) {
        this.game.hud.showToast(`MAPA: ${m.name.toUpperCase()} · ${(m.title || '').toUpperCase()}`, false, 2.8);
      }
    }
  }

  _spawnWave(waveNum) {
    this.wave = waveNum;
    const isBossWave = waveNum % 3 === 0;
    const count = Math.min(8, 3 + waveNum);
    if (this.game.spawnBots) {
      this.game.spawnBots(count, this.difficulty, 'waves', { bossWave: isBossWave, wave: waveNum });
    }
    if (this.game.hud) {
      this.game.hud.showToast(
        isBossWave ? `OLEADA ${waveNum} — ¡JEFE BLINDADO EN ARENA!` : `OLEADA ${waveNum} INICIADA`,
        isBossWave,
        3.2
      );
    }
  }

  onPlayerKill(victimName, weaponName, { isHead = false, isGrenade = false } = {}) {
    this.kills += 1;
    this.streak += 1;
    if (this.streak > this.bestStreak) this.bestStreak = this.streak;
    if (isHead) this.headshots += 1;
    if (isGrenade) this.grenadeKills += 1;
    if (this.mode !== 'tdm') this.scoreBlue += 1;

    const isAdmin = this.mode === 'admin';
    const reward = isAdmin ? 0 : (isHead ? 75 : 50);
    if (reward > 0) {
      this.coinsEarned += reward;
      if (this.game.armory) this.game.armory.addCoins(reward);
    }

    if (this.game.hud) {
      this.game.hud.showHitmarker('kill');
      this.game.hud.pushKillFeed('Tú', victimName, weaponName, isHead);
      this.game.hud.showKillstreakBanner(this.streak);
      if (reward > 0) {
        this.game.hud.showToast(`+${reward} MONEDAS${isHead ? ' (HEADSHOT)' : ''}`, false, 1.5);
      } else {
        this.game.hud.showToast(`BAJA PRÁCTICA${isHead ? ' (HEADSHOT)' : ''}`, false, 1.2);
      }
    }

    if (this.mode !== 'waves' && this.mode !== 'tdm' && this.scoreBlue >= this.targetScore) {
      this.endMatch(true);
    }
  }

  onPlayerDeath(attackerName, weaponName, isHead = false) {
    if (this.isOnline) return;
    this.deaths += 1;
    this.streak = 0;
    if (this.mode !== 'tdm') this.scoreRed += 1;
    if (this.game.hud) {
      this.game.hud.pushKillFeed(attackerName, 'Tú', weaponName, isHead);
    }
  }

  finishRound(blueWon, reason = '') {
    if (this.mode !== 'tdm' || this.state !== 'playing') return;
    if (blueWon) {
      this.scoreBlue += 1;
      this.coinsEarned += 100;
      if (this.game.armory) this.game.armory.addCoins(100);
    } else {
      this.scoreRed += 1;
    }
    this.state = 'round_end';
    this.roundEndTimer = 2.6;
    const rb = vfEl('round-banner');
    const rt = vfEl('round-banner-title');
    const rs = vfEl('round-banner-sub');
    if (rb && rt && rs) {
      rb.classList.toggle('is-win', blueWon);
      rb.classList.toggle('is-loss', !blueWon);
      rt.textContent = blueWon ? 'RONDA GANADA · AZUL' : 'RONDA PERDIDA · ROJO';
      rs.textContent = `${this.scoreBlue} - ${this.scoreRed} · PRIMERO A ${this.maxRoundsToWin}${blueWon ? ' (+100)' : ''}`;
      rb.hidden = false;
    }
  }

  startNextRound() {
    if (this.scoreBlue >= this.maxRoundsToWin || this.scoreRed >= this.maxRoundsToWin) {
      const rb = vfEl('round-banner'); if (rb) rb.hidden = true;
      const sb = vfEl('spectator-bar'); if (sb) sb.hidden = true;
      this.endMatch(this.scoreBlue >= this.maxRoundsToWin);
      return;
    }
    this.round += 1;
    this.timeLeft = 105;
    const rb = vfEl('round-banner'); if (rb) rb.hidden = true;
    const sb = vfEl('spectator-bar'); if (sb) sb.hidden = true;
    if (this.game.grenades && this.game.grenades.clear) this.game.grenades.clear();
    if (this.game.squadDirector && this.game.squadDirector.resetRound) this.game.squadDirector.resetRound();
    const mapRef = this.game.map || this.game.arena;
    if (this.game.player) {
      const pSp = (mapRef && mapRef.allySpawns && mapRef.allySpawns[0]) || { x: 0, y: 0, z: -56, yaw: Math.PI };
      this.game.player.spawnAt(pSp, pSp.yaw !== undefined ? pSp.yaw : Math.PI);
    }
    if (Array.isArray(this.game.bots)) {
      let ai = 1, ei = 0;
      for (const b of this.game.bots) {
        if (!b) continue;
        const sp = b.team === 'ally'
          ? (mapRef.allySpawns[(ai++) % mapRef.allySpawns.length])
          : (mapRef.enemySpawns[(ei++) % mapRef.enemySpawns.length]);
        b.reset(sp);
      }
    }
    if (this.game.weapons && this.game.weapons.resetAmmo) this.game.weapons.resetAmmo();
    if (this.game.ui && this.game.ui.setTouchGameplayVisible) this.game.ui.setTouchGameplayVisible(true);
    this.state = 'countdown';
    this.countdownTimer = 2.5;
    if (this.game.hud) {
      this.game.hud.hideDeathOverlay();
      this.game.hud.setCountdown(3);
    }
  }

  update(dt) {
    // Server is 100% authoritative in online mode
    if (this.isOnline) return;
    if (this.state === 'loadout') {
      this.loadoutTimer -= dt;
      if (this.game.ui && this.game.ui.updateLoadoutTimer) {
        this.game.ui.updateLoadoutTimer(Math.max(0, this.loadoutTimer), 15.0);
      }
      if (this.loadoutTimer <= 0) {
        this.confirmLoadout(this.selectedLoadout);
      }
      return;
    }

    if (this.state === 'countdown') {
      this.countdownTimer -= dt;
      if (this.countdownTimer > 0) {
        if (this.game.hud) this.game.hud.setCountdown(Math.ceil(this.countdownTimer));
      } else {
        this.state = 'playing';
        if (this.game.hud) {
          this.game.hud.setCountdown('¡YA!');
          setTimeout(() => {
            if (this.game.hud && this.state === 'playing') this.game.hud.setCountdown(null);
          }, 650);
        }
      }
      return;
    }

    if (this.state === 'round_end') {
      this.roundEndTimer -= dt;
      if (this.roundEndTimer <= 0) this.startNextRound();
      return;
    }

    if (this.state !== 'playing') return;

    if (this.mode === 'tdm') {
      this.timeLeft -= dt;
      let blueStanding = (this.game.player && this.game.player.alive && !this.game.player.downed) ? 1 : 0;
      let redStanding = 0;
      const bList = Array.isArray(this.game.bots) ? this.game.bots : [];
      for (let i = 0; i < bList.length; i++) {
        const b = bList[i];
        if (!b || !b.alive || b.downed) continue;
        if (b.team === 'ally') blueStanding++;
        else redStanding++;
      }
      if (redStanding === 0) {
        for (let i = 0; i < bList.length; i++) {
          if (bList[i] && bList[i].alive && bList[i].downed && bList[i].team !== 'ally' && bList[i]._finalizeDeath) {
            bList[i]._finalizeDeath(null, false, false);
          }
        }
        this.finishRound(true, 'elim');
        return;
      }
      if (blueStanding === 0) {
        for (let i = 0; i < bList.length; i++) {
          if (bList[i] && bList[i].alive && bList[i].downed && bList[i].team === 'ally' && bList[i]._finalizeDeath) {
            bList[i]._finalizeDeath(null, false, false);
          }
        }
        if (this.game.player && this.game.player.alive && this.game.player.downed && this.game.player._finalizePlayerDeath) {
          this.game.player._finalizePlayerDeath('HOSTIL', 'VX-47', false, false);
        }
        this.finishRound(false, 'elim');
        return;
      }
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        this.finishRound(blueStanding >= redStanding, 'time');
        return;
      }
    } else if (this.mode !== 'waves' && this.mode !== 'admin') {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        this.endMatch(this.scoreBlue >= this.scoreRed);
        return;
      }
    } else if (this.mode === 'waves') {
      const botArr = Array.isArray(this.game.bots) ? this.game.bots : [];
      const aliveCount = botArr.filter((b) => b && b.alive !== false).length;
      if (botArr.length > 0 && aliveCount === 0) {
        this._spawnWave(this.wave + 1);
      }
    }
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    if (this.game.player) {
      if (this.game.player.cancelGrenadeCook) this.game.player.cancelGrenadeCook();
      if (this.game.player.clearInputs) this.game.player.clearInputs();
    }
    if (document.pointerLockElement && document.exitPointerLock) {
      try { document.exitPointerLock(); } catch { /* ignore */ }
    }
    if (this.game.ui && this.game.ui.setTouchGameplayVisible) this.game.ui.setTouchGameplayVisible(false);
    if (this.game.ui) this.game.ui.showScreen('pause-screen');
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    if (this.game.ui) this.game.ui.hideAllScreens();
    if (this.game.ui && this.game.ui.setTouchGameplayVisible) this.game.ui.setTouchGameplayVisible(true);
  }

  endMatch(won) {
    if (this.state === 'gameover') return;
    this.state = 'gameover';
    if (this.game.social && this.game.social.setPresence) {
      this.game.social.setPresence('online', null);
    }
    if (this.game.player) {
      if (this.game.player.cancelGrenadeCook) this.game.player.cancelGrenadeCook();
      if (this.game.player.clearInputs) this.game.player.clearInputs();
    }
    if (document.pointerLockElement && document.exitPointerLock) {
      try { document.exitPointerLock(); } catch { /* ignore */ }
    }
    if (this.game.ui && this.game.ui.setTouchGameplayVisible) this.game.ui.setTouchGameplayVisible(false);

    if (this.game.ui) {
      this.game.ui.showGameOver({
        won,
        kills: this.kills,
        deaths: this.deaths,
        headshots: this.headshots,
        bestStreak: this.bestStreak,
        grenadeKills: this.grenadeKills
      });
    }

    const syncEl = vfEl('go-sync-status');
    const total = this.game.armory ? this.game.armory.coins : this.coinsEarned;
    if (syncEl) syncEl.textContent = `+${this.coinsEarned} MONEDAS GANADAS · TOTAL: ${total}`;
  }
}

