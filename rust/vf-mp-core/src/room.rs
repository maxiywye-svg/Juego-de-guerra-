//! Authoritative match room state machine optimized for Cloudflare Durable Objects Free Tier.
//! Supports up to 8 combatants + 8 spectators, FFA & TDM (first to 5 rounds), 15 Hz binary snapshots,
//! leaky-bucket anti-cheat, real player names (`OP_PLAYER_INFO`), ghost pruning, and hibernation persistence.

use crate::anticheat::{self, RateBucket};
use crate::maps;
use crate::protocol::*;

pub const MAX_PLAYERS: usize = 8;      // Combatant slots 0..7
pub const MAX_SPECTATORS: usize = 8;   // Spectator slots 8..15
pub const MAX_SLOTS: usize = MAX_PLAYERS + MAX_SPECTATORS;
pub const TDM_WIN_ROUNDS: u8 = 5;
pub const FFA_WIN_KILLS: u8 = 20;
pub const BLEEDOUT_MS: u32 = 8000;
pub const RESPAWN_DELAY_MS: u32 = 3000;
pub const RESPAWN_LOCK_MS: u32 = 250;
pub const ROUND_END_MS: u32 = 3500;
pub const SNAPSHOT_INTERVAL_MS: u32 = 66; // ~15 Hz
pub const CHAT_COOLDOWN_MS: u32 = 800;

// Modes
pub const MODE_FFA: u8 = 0;
pub const MODE_TDM: u8 = 1;

// Phases
pub const PHASE_WAITING: u8 = 0;
pub const PHASE_LOADOUT: u8 = 1;
pub const PHASE_PLAYING: u8 = 2;
pub const PHASE_ROUND_END: u8 = 3;
pub const PHASE_MATCH_END: u8 = 4;

// Outgoing envelope target modes
pub const TARGET_BROADCAST: u8 = 0;
pub const TARGET_UNICAST: u8 = 1;
pub const TARGET_EXCEPT: u8 = 2;

const STATE_MAGIC: [u8; 4] = *b"VF73";
const STATE_HEADER_LEN: usize = 14;
const STATE_SLOT_LEN: usize = 38; // 21 fixed bytes + 1 name_len + 16 name bytes

#[derive(Clone, Copy)]
pub struct Player {
    pub active: bool,
    pub joined: bool,
    pub is_spectator: bool,
    pub id: u8,
    pub team: u8, // 0 = blue, 1 = red, 255 = spectator
    pub name: [u8; MAX_NAME_LEN],
    pub name_len: u8,
    pub x: f32,
    pub y: f32,
    pub z: f32,
    pub yaw: f32,
    pub pitch: f32,
    pub hp: u8,
    pub alive: bool,
    pub downed: bool,
    pub weapon_id: u8,
    pub primary_weapon: u8,
    pub secondary_weapon: u8,
    pub skin_id: u8,
    pub grenade_type: u8,
    pub flags: u8,
    pub kills: u8,
    pub deaths: u8,
    pub last_seq: u16,
    pub has_seq: bool,
    pub last_move_ms: u32,
    pub last_shot_ms: u32,
    pub last_chat_ms: u32,
    pub shotgun_burst_hits: u8,
    pub bleedout_end_ms: u32,
    pub respawn_at_ms: u32,
    pub respawn_lock_ms: u32,
    pub move_burst_m: f32,
    pub strikes: u8,
    pub rate: RateBucket,
}

impl Player {
    pub const fn empty(id: u8) -> Self {
        Self {
            active: false,
            joined: false,
            is_spectator: false,
            id,
            team: 0,
            name: [0; MAX_NAME_LEN],
            name_len: 0,
            x: 0.0,
            y: 0.0,
            z: 0.0,
            yaw: 0.0,
            pitch: 0.0,
            hp: 100,
            alive: false,
            downed: false,
            weapon_id: 0,
            primary_weapon: 0,
            secondary_weapon: 1,
            skin_id: 0,
            grenade_type: 0,
            flags: 0,
            kills: 0,
            deaths: 0,
            last_seq: 0,
            has_seq: false,
            last_move_ms: 0,
            last_shot_ms: 0,
            last_chat_ms: 0,
            shotgun_burst_hits: 0,
            bleedout_end_ms: 0,
            respawn_at_ms: 0,
            respawn_lock_ms: 0,
            move_burst_m: anticheat::MAX_BURST_BUDGET_M,
            strikes: 0,
            rate: RateBucket { tokens: anticheat::MAX_BURST_TOKENS, last_ms: 0 },
        }
    }
}

pub struct OutWriter<'a> {
    buf: &'a mut [u8],
    pub pos: usize,
}

impl<'a> OutWriter<'a> {
    pub fn new(buf: &'a mut [u8]) -> Self {
        Self { buf, pos: 0 }
    }

    pub fn push_envelope(&mut self, target_mode: u8, target_pid: u8, payload: &[u8]) {
        let need = 4 + payload.len();
        if self.pos + need > self.buf.len() {
            return;
        }
        self.buf[self.pos] = target_mode;
        self.buf[self.pos + 1] = target_pid;
        write_u16(self.buf, self.pos + 2, payload.len() as u16);
        let start = self.pos + 4;
        self.buf[start..start + payload.len()].copy_from_slice(payload);
        self.pos += need;
    }
}

pub struct Room {
    pub mode: u8,
    pub map_id: u8,
    pub phase: u8,
    pub round: u8,
    pub score_blue: u8,
    pub score_red: u8,
    pub server_tick: u32,
    pub last_snapshot_ms: u32,
    pub phase_end_ms: u32,
    pub players: [Player; MAX_SLOTS],
}

impl Room {
    pub const fn new() -> Self {
        Self {
            mode: MODE_TDM,
            map_id: 0,
            phase: PHASE_WAITING,
            round: 1,
            score_blue: 0,
            score_red: 0,
            server_tick: 0,
            last_snapshot_ms: 0,
            phase_end_ms: 0,
            players: [
                Player::empty(0),  Player::empty(1),  Player::empty(2),  Player::empty(3),
                Player::empty(4),  Player::empty(5),  Player::empty(6),  Player::empty(7),
                Player::empty(8),  Player::empty(9),  Player::empty(10), Player::empty(11),
                Player::empty(12), Player::empty(13), Player::empty(14), Player::empty(15),
            ],
        }
    }

    pub fn init(&mut self, mode: u8, map_id: u8, now_ms: u32) {
        self.mode = if mode == MODE_FFA { MODE_FFA } else { MODE_TDM };
        self.map_id = if map_id < maps::MAP_COUNT { map_id } else { 0 };
        self.phase = PHASE_WAITING;
        self.round = 1;
        self.score_blue = 0;
        self.score_red = 0;
        self.server_tick = 0;
        self.last_snapshot_ms = now_ms;
        self.phase_end_ms = 0;
        for i in 0..MAX_SLOTS {
            self.players[i] = Player::empty(i as u8);
        }
    }

    /// Count active combatant slots (excludes spectators).
    pub fn active_count(&self) -> u32 {
        let mut c = 0u32;
        for i in 0..MAX_PLAYERS {
            if self.players[i].active && !self.players[i].is_spectator {
                c += 1;
            }
        }
        c
    }

    /// Count active spectator slots.
    pub fn spectator_count(&self) -> u32 {
        let mut c = 0u32;
        for i in MAX_PLAYERS..MAX_SLOTS {
            if self.players[i].active && self.players[i].is_spectator {
                c += 1;
            }
        }
        c
    }

    /// Packed room meta for host worker: `mode | (map_id << 8) | (phase << 16) | (round << 24)`.
    pub fn packed_room_info(&self) -> u32 {
        (self.mode as u32)
            | ((self.map_id as u32) << 8)
            | ((self.phase as u32) << 16)
            | ((self.round as u32) << 24)
    }

    /// Returns true if a short Durable Object alarm is needed to advance round-end or respawn timers.
    pub fn needs_short_alarm(&self) -> bool {
        if self.phase == PHASE_ROUND_END || self.phase == PHASE_MATCH_END {
            return true;
        }
        for i in 0..MAX_PLAYERS {
            let p = &self.players[i];
            if p.active && p.joined && !p.is_spectator && !p.alive {
                return true;
            }
        }
        false
    }

    fn check_tdm_round_end(&mut self, killer_team_hint: Option<u8>, now_ms: u32) -> bool {
        if self.mode != MODE_TDM || self.phase != PHASE_PLAYING {
            return false;
        }
        let mut blue_total = 0u8;
        let mut red_total = 0u8;
        let mut blue_alive = 0u8;
        let mut red_alive = 0u8;
        for i in 0..MAX_PLAYERS {
            let pl = &self.players[i];
            if !pl.active || !pl.joined || pl.is_spectator {
                continue;
            }
            if pl.team == 0 {
                blue_total += 1;
                if pl.alive { blue_alive += 1; }
            } else {
                red_total += 1;
                if pl.alive { red_alive += 1; }
            }
        }
        let blue_wiped = blue_total > 0 && blue_alive == 0;
        let red_wiped = red_total > 0 && red_alive == 0;
        if !blue_wiped && !red_wiped {
            return false;
        }
        if blue_wiped && red_total > 0 && !red_wiped {
            self.score_red = self.score_red.saturating_add(1);
        } else if red_wiped && blue_total > 0 && !blue_wiped {
            self.score_blue = self.score_blue.saturating_add(1);
        } else if let Some(kt) = killer_team_hint {
            if kt == 0 { self.score_blue = self.score_blue.saturating_add(1); }
            else { self.score_red = self.score_red.saturating_add(1); }
        }
        self.phase = if self.score_blue >= TDM_WIN_ROUNDS || self.score_red >= TDM_WIN_ROUNDS {
            PHASE_MATCH_END
        } else {
            PHASE_ROUND_END
        };
        self.phase_end_ms = now_ms.wrapping_add(ROUND_END_MS);
        true
    }

    fn choose_team(&self) -> u8 {
        if self.mode == MODE_FFA {
            return (self.active_count() as u8) % 2;
        }
        let mut blue = 0u8;
        let mut red = 0u8;
        for i in 0..MAX_PLAYERS {
            let p = &self.players[i];
            if p.active && !p.is_spectator {
                if p.team == 0 { blue += 1; } else { red += 1; }
            }
        }
        if blue <= red { 0 } else { 1 }
    }

    pub fn connect(&mut self, now_ms: u32) -> i32 {
        self.connect_slot(false, now_ms)
    }

    pub fn connect_slot(&mut self, is_spectator: bool, now_ms: u32) -> i32 {
        let (start, end) = if is_spectator {
            (MAX_PLAYERS, MAX_SLOTS)
        } else {
            (0, MAX_PLAYERS)
        };
        for i in start..end {
            if !self.players[i].active {
                let mut p = Player::empty(i as u8);
                p.active = true;
                p.is_spectator = is_spectator;
                p.rate = RateBucket::new(now_ms);
                p.move_burst_m = anticheat::MAX_BURST_BUDGET_M;
                p.last_move_ms = now_ms;
                p.last_shot_ms = now_ms.wrapping_sub(1000);
                if is_spectator {
                    p.team = TEAM_SPECTATOR;
                    p.hp = 0;
                    p.alive = false;
                    p.flags = 0;
                } else {
                    let team = self.choose_team();
                    p.team = team;
                    let (sx, sy, sz, yaw) = maps::pick_spawn(self.map_id, team, i as u8);
                    p.x = sx;
                    p.y = sy;
                    p.z = sz;
                    p.yaw = yaw;
                    p.hp = 100;
                    p.alive = true;
                    p.flags = FLAG_ALIVE;
                }
                self.players[i] = p;
                return i as i32;
            }
        }
        -1
    }

    pub fn disconnect(&mut self, pid: u8, now_ms: u32, out: &mut OutWriter<'_>) {
        let idx = pid as usize;
        if idx >= MAX_SLOTS || !self.players[idx].active {
            return;
        }
        let was_spec = self.players[idx].is_spectator;
        let was_team = self.players[idx].team;
        self.players[idx] = Player::empty(pid);

        if !was_spec {
            let ev = [OP_PLAYER_EVENT, EV_LEFT, pid, was_team, 0, 0, 0, 0, 0, 0];
            out.push_envelope(TARGET_BROADCAST, 0, &ev);
            if self.active_count() < 2 {
                self.phase = PHASE_WAITING;
                self.phase_end_ms = 0;
                self.respawn_all_players(now_ms, out);
                self.push_round_state(out);
                self.push_snapshot(now_ms, out);
            } else if self.mode == MODE_TDM && self.phase == PHASE_PLAYING && self.check_tdm_round_end(None, now_ms) {
                self.push_round_state(out);
                self.push_snapshot(now_ms, out);
            }
        }
    }

    /// Purge any slot whose bit is NOT set in `live_mask` (clears ghost players after hibernation/redeploy).
    pub fn prune_slots(&mut self, live_mask: u32, now_ms: u32, out: &mut OutWriter<'_>) {
        for i in 0..MAX_SLOTS {
            if self.players[i].active && (live_mask & (1u32 << i)) == 0 {
                self.disconnect(i as u8, now_ms, out);
            }
        }
    }

    pub fn handle_message(&mut self, pid: u8, data: &[u8], now_ms: u32, out: &mut OutWriter<'_>) {
        let idx = pid as usize;
        if idx >= MAX_SLOTS || !self.players[idx].active {
            return;
        }
        if data.is_empty() || data.len() > 128 {
            out.push_envelope(TARGET_UNICAST, pid, &[OP_ERROR, ERR_BAD_PACKET]);
            return;
        }
        // Token-bucket rate limit per slot
        if !self.players[idx].rate.allow(now_ms) {
            out.push_envelope(TARGET_UNICAST, pid, &[OP_ERROR, ERR_RATE_LIMITED]);
            return;
        }

        match data[0] {
            OP_JOIN => self.on_join(pid, data, now_ms, out),
            OP_STATE => self.on_state(pid, data, now_ms),
            OP_HIT_CLAIM => self.on_hit_claim(pid, data, now_ms, out),
            OP_RESPAWN_REQ => self.on_respawn_req(pid, now_ms, out),
            OP_PING => self.on_ping(pid, data, now_ms, out),
            OP_LOADOUT => self.on_loadout(pid, data),
            OP_CHAT => self.on_chat(pid, data, now_ms, out),
            _ => out.push_envelope(TARGET_UNICAST, pid, &[OP_ERROR, ERR_BAD_PACKET]),
        }
    }

    fn push_player_info(&self, target_mode: u8, target_pid: u8, info_pid: usize, out: &mut OutWriter<'_>) {
        let pl = &self.players[info_pid];
        if !pl.active || !pl.joined {
            return;
        }
        let nlen = (pl.name_len as usize).min(MAX_NAME_LEN);
        // [op:1, pid:1, team:1, skin_id:1, is_spec:1, name_len:1, name_bytes...]
        let mut pkt = [0u8; 6 + MAX_NAME_LEN];
        pkt[0] = OP_PLAYER_INFO;
        pkt[1] = pl.id;
        pkt[2] = pl.team;
        pkt[3] = pl.skin_id;
        pkt[4] = if pl.is_spectator { 1 } else { 0 };
        pkt[5] = nlen as u8;
        if nlen > 0 {
            pkt[6..6 + nlen].copy_from_slice(&pl.name[..nlen]);
        }
        out.push_envelope(target_mode, target_pid, &pkt[..6 + nlen]);
    }

    fn push_snapshot(&mut self, now_ms: u32, out: &mut OutWriter<'_>) {
        self.last_snapshot_ms = now_ms;
        self.server_tick = self.server_tick.wrapping_add(1);

        let count = (0..MAX_PLAYERS).filter(|&i| self.players[i].active && !self.players[i].is_spectator).count();
        if count == 0 {
            return;
        }
        // Header: [op:1, tick:4, count:1] = 6 bytes + 17 bytes/player
        let mut snap = [0u8; 6 + MAX_PLAYERS * 17];
        snap[0] = OP_SNAPSHOT;
        write_u32(&mut snap, 1, self.server_tick);
        snap[5] = count as u8;
        let mut off = 6usize;
        for i in 0..MAX_PLAYERS {
            let p = &self.players[i];
            if !p.active || p.is_spectator { continue; }
            snap[off] = p.id;
            snap[off + 1] = p.team;
            write_i16(&mut snap, off + 2, quant_pos(p.x));
            write_i16(&mut snap, off + 4, quant_pos(p.y));
            write_i16(&mut snap, off + 6, quant_pos(p.z));
            write_i16(&mut snap, off + 8, quant_ang(p.yaw));
            write_i16(&mut snap, off + 10, quant_ang(p.pitch));
            snap[off + 12] = p.hp;
            snap[off + 13] = p.weapon_id;
            snap[off + 14] = p.flags;
            snap[off + 15] = p.kills;
            snap[off + 16] = p.deaths;
            off += 17;
        }
        out.push_envelope(TARGET_BROADCAST, 0, &snap[..off]);
    }

    fn on_join(&mut self, pid: u8, data: &[u8], now_ms: u32, out: &mut OutWriter<'_>) {
        let Some(j) = decode_join(data) else {
            out.push_envelope(TARGET_UNICAST, pid, &[OP_ERROR, ERR_BAD_PACKET]);
            return;
        };
        let idx = pid as usize;
        let is_spec = self.players[idx].is_spectator;
        let (sx, sy, sz, yaw) = if is_spec {
            (0.0, 14.0, 0.0, 0.0)
        } else {
            maps::pick_spawn(self.map_id, self.players[idx].team, pid)
        };

        let p = &mut self.players[idx];
        p.joined = true;
        p.primary_weapon = j.weapon_primary;
        p.secondary_weapon = j.weapon_secondary;
        p.weapon_id = j.weapon_primary;
        p.skin_id = j.skin_id;
        p.name = j.name;
        p.name_len = j.name_len as u8;
        p.last_move_ms = now_ms;
        p.has_seq = false;
        p.move_burst_m = anticheat::MAX_BURST_BUDGET_M;
        if is_spec {
            p.team = TEAM_SPECTATOR;
            p.hp = 0;
            p.alive = false;
            p.downed = false;
            p.flags = 0;
        } else {
            p.hp = 100;
            p.alive = true;
            p.downed = false;
            p.flags = FLAG_ALIVE;
            p.x = sx; p.y = sy; p.z = sz; p.yaw = yaw;
            p.respawn_lock_ms = now_ms.wrapping_add(RESPAWN_LOCK_MS);
            p.last_move_ms = p.respawn_lock_ms;
        }
        let team_out = p.team;

        // S2C_WELCOME [op:1, pid:1, team:1, map_id:1, mode:1, round:1, blue:1, red:1, sx:2, sz:2] = 12 bytes
        let mut w = [0u8; 12];
        w[0] = OP_WELCOME;
        w[1] = pid;
        w[2] = team_out;
        w[3] = self.map_id;
        w[4] = self.mode;
        w[5] = self.round;
        w[6] = self.score_blue;
        w[7] = self.score_red;
        write_i16(&mut w, 8, quant_pos(sx));
        write_i16(&mut w, 10, quant_pos(sz));
        out.push_envelope(TARGET_UNICAST, pid, &w);

        // Send existing players' real names & skins to the newcomer
        for i in 0..MAX_PLAYERS {
            if i != idx && self.players[i].active && self.players[i].joined && !self.players[i].is_spectator {
                self.push_player_info(TARGET_UNICAST, pid, i, out);
            }
        }

        if !is_spec {
            // Broadcast newcomer info & join event to everyone
            self.push_player_info(TARGET_BROADCAST, 0, idx, out);

            let mut ev = [0u8; 10];
            ev[0] = OP_PLAYER_EVENT;
            ev[1] = EV_JOINED;
            ev[2] = pid;
            ev[3] = team_out;
            write_i16(&mut ev, 4, quant_pos(sx));
            write_i16(&mut ev, 6, quant_pos(sy));
            write_i16(&mut ev, 8, quant_pos(sz));
            out.push_envelope(TARGET_BROADCAST, 0, &ev);

            // Auto-start when at least 2 combatants are joined
            let joined_cnt = (0..MAX_PLAYERS).filter(|&i| self.players[i].active && self.players[i].joined && !self.players[i].is_spectator).count();
            if joined_cnt >= 2 && self.phase == PHASE_WAITING {
                self.phase = PHASE_PLAYING;
                for i in 0..MAX_PLAYERS {
                    if self.players[i].active && self.players[i].joined && !self.players[i].is_spectator && !self.players[i].alive {
                        self.respawn_player(i, now_ms, out);
                    }
                }
            }
        }

        self.push_round_state(out);
        // Push an immediate snapshot so players/spectators see everyone right away
        self.push_snapshot(now_ms, out);
    }

    fn on_state(&mut self, pid: u8, data: &[u8], now_ms: u32) {
        let idx = pid as usize;
        let Some(st) = decode_state(data) else { return; };
        let map_id = self.map_id;
        let p = &mut self.players[idx];
        if !p.joined || p.is_spectator || !p.alive || p.downed {
            return;
        }
        // Ignore stale in-flight packets right after spawn/respawn
        if p.respawn_lock_ms != 0 && p.respawn_lock_ms.wrapping_sub(now_ms) < 0x8000_0000 {
            return;
        }
        p.respawn_lock_ms = 0;

        // Drop out-of-order / replayed state packets
        if p.has_seq {
            let diff = st.seq.wrapping_sub(p.last_seq);
            if diff == 0 || diff >= 32768 {
                return;
            }
        }

        let dt_ms = now_ms.wrapping_sub(p.last_move_ms).clamp(16, 400);
        let (vx, vz, speed_clamped) = anticheat::validate_movement(
            p.x,
            p.z,
            st.x,
            st.z,
            dt_ms,
            &mut p.move_burst_m,
        );
        let (cx, cy, cz, bounds_clamped) = maps::clamp_to_map(map_id, vx, st.y, vz);
        if speed_clamped || bounds_clamped {
            p.strikes = p.strikes.saturating_add(1);
        }
        p.x = cx;
        p.y = cy;
        p.z = cz;
        p.yaw = st.yaw;
        p.pitch = st.pitch.clamp(-1.55, 1.55);
        p.weapon_id = st.weapon_id;
        p.flags = (st.flags & !FLAG_DOWNED) | FLAG_ALIVE;
        p.last_seq = st.seq;
        p.has_seq = true;
        p.last_move_ms = now_ms;
    }

    fn on_hit_claim(&mut self, attacker_id: u8, data: &[u8], now_ms: u32, out: &mut OutWriter<'_>) {
        let Some(claim) = decode_hit_claim(data) else {
            out.push_envelope(TARGET_UNICAST, attacker_id, &[OP_ERROR, ERR_BAD_PACKET]);
            return;
        };
        let tid = claim.target_id as usize;
        let aid = attacker_id as usize;
        if aid >= MAX_PLAYERS || tid >= MAX_PLAYERS || tid == aid {
            return;
        }
        if self.players[aid].is_spectator || !self.players[aid].alive || self.players[aid].downed {
            return;
        }
        if !self.players[tid].active || self.players[tid].is_spectator || !self.players[tid].alive {
            return;
        }
        if self.mode == MODE_TDM && self.players[aid].team == self.players[tid].team {
            return;
        }

        let ax = self.players[aid].x;
        let ay = self.players[aid].y;
        let az = self.players[aid].z;
        let tx = self.players[tid].x;
        let ty = self.players[tid].y;
        let tz = self.players[tid].z;
        let server_dist = ((tx - ax) * (tx - ax) + (ty - ay) * (ty - ay) + (tz - az) * (tz - az)).sqrt();
        let since_shot = now_ms.wrapping_sub(self.players[aid].last_shot_ms);

        let is_shotgun = claim.weapon_id == 1;
        if is_shotgun && since_shot >= 550 {
            self.players[aid].shotgun_burst_hits = 0;
        }
        let burst_hits = self.players[aid].shotgun_burst_hits;

        let Some(dmg) = anticheat::validate_hit(
            claim.weapon_id,
            claim.is_headshot,
            claim.dist_m,
            server_dist,
            since_shot,
            burst_hits,
        ) else {
            return;
        };

        if is_shotgun {
            self.players[aid].shotgun_burst_hits = burst_hits.saturating_add(1);
            if burst_hits == 0 {
                self.players[aid].last_shot_ms = now_ms;
            }
        } else {
            self.players[aid].last_shot_ms = now_ms;
        }

        let prev_hp = self.players[tid].hp;
        let new_hp = prev_hp.saturating_sub(dmg.min(255) as u8);
        self.players[tid].hp = new_hp;

        // Broadcast S2C_DAMAGE [op:1, victim:1, attacker:1, dmg:1, new_hp:1, hs:1, ax:2, az:2] = 10 bytes
        let mut dm = [0u8; 10];
        dm[0] = OP_DAMAGE;
        dm[1] = claim.target_id;
        dm[2] = attacker_id;
        dm[3] = dmg.min(255) as u8;
        dm[4] = new_hp;
        dm[5] = if claim.is_headshot { 1 } else { 0 };
        write_i16(&mut dm, 6, quant_pos(ax));
        write_i16(&mut dm, 8, quant_pos(az));
        out.push_envelope(TARGET_BROADCAST, 0, &dm);

        if new_hp == 0 {
            self.players[tid].alive = false;
            self.players[tid].downed = false;
            self.players[tid].flags = 0;
            self.players[tid].deaths = self.players[tid].deaths.saturating_add(1);
            self.players[tid].respawn_at_ms = now_ms.wrapping_add(RESPAWN_DELAY_MS);
            self.players[aid].kills = self.players[aid].kills.saturating_add(1);

            let att_kills = self.players[aid].kills;
            let att_team = self.players[aid].team;

            if self.mode == MODE_FFA && att_kills >= FFA_WIN_KILLS {
                self.phase = PHASE_MATCH_END;
                self.phase_end_ms = now_ms.wrapping_add(ROUND_END_MS);
            }

            // S2C_KILL [op:1, victim:1, attacker:1, weapon:1, hs:1, score_blue:1, score_red:1] = 7 bytes
            let mut km = [0u8; 7];
            km[0] = OP_KILL;
            km[1] = claim.target_id;
            km[2] = attacker_id;
            km[3] = claim.weapon_id;
            km[4] = if claim.is_headshot { 1 } else { 0 };
            km[5] = self.score_blue;
            km[6] = self.score_red;

            if self.mode == MODE_TDM {
                if self.phase == PHASE_WAITING && self.active_count() >= 2 {
                    self.phase = PHASE_PLAYING;
                }
                if self.check_tdm_round_end(Some(att_team), now_ms) {
                    km[5] = self.score_blue;
                    km[6] = self.score_red;
                    out.push_envelope(TARGET_BROADCAST, 0, &km);
                    self.push_round_state(out);
                    self.push_snapshot(now_ms, out);
                    return;
                }
            }
            out.push_envelope(TARGET_BROADCAST, 0, &km);
            if self.phase == PHASE_MATCH_END {
                self.push_round_state(out);
            }
            self.push_snapshot(now_ms, out);
        }
    }

    fn respawn_player(&mut self, pid: usize, now_ms: u32, out: &mut OutWriter<'_>) {
        if pid >= MAX_PLAYERS || !self.players[pid].active || self.players[pid].is_spectator {
            return;
        }
        let team = self.players[pid].team;
        let (sx, sy, sz, yaw) = maps::pick_spawn(self.map_id, team, pid as u8);
        let p = &mut self.players[pid];
        p.x = sx; p.y = sy; p.z = sz; p.yaw = yaw;
        p.hp = 100; p.alive = true; p.downed = false; p.flags = FLAG_ALIVE;
        p.respawn_at_ms = 0;
        p.respawn_lock_ms = now_ms.wrapping_add(RESPAWN_LOCK_MS);
        p.last_move_ms = p.respawn_lock_ms;
        p.move_burst_m = anticheat::MAX_BURST_BUDGET_M;
        p.has_seq = false;
        let mut ev = [0u8; 10];
        ev[0] = OP_PLAYER_EVENT; ev[1] = EV_RESPAWN; ev[2] = pid as u8; ev[3] = team;
        write_i16(&mut ev, 4, quant_pos(sx));
        write_i16(&mut ev, 6, quant_pos(sy));
        write_i16(&mut ev, 8, quant_pos(sz));
        out.push_envelope(TARGET_BROADCAST, 0, &ev);
    }

    fn on_respawn_req(&mut self, pid: u8, now_ms: u32, out: &mut OutWriter<'_>) {
        let idx = pid as usize;
        if idx >= MAX_PLAYERS || self.players[idx].is_spectator {
            return;
        }
        // In TDM, allow respawn only while waiting (not mid-round)
        if self.mode != MODE_FFA && self.phase != PHASE_WAITING {
            out.push_envelope(TARGET_UNICAST, pid, &[OP_ERROR, ERR_INVALID_ACTION]);
            return;
        }
        let p = &self.players[idx];
        if p.alive {
            return;
        }
        // Wrap-safe check: only respawn once now_ms >= respawn_at_ms
        if self.mode == MODE_FFA && p.respawn_at_ms != 0 && now_ms.wrapping_sub(p.respawn_at_ms) >= 0x8000_0000 {
            return;
        }
        self.respawn_player(idx, now_ms, out);
        self.push_snapshot(now_ms, out);
    }

    fn on_ping(&mut self, pid: u8, data: &[u8], now_ms: u32, out: &mut OutWriter<'_>) {
        let Some(client_ms) = decode_ping(data) else { return; };
        let mut pong = [0u8; 9];
        pong[0] = OP_PONG;
        write_u32(&mut pong, 1, client_ms);
        write_u32(&mut pong, 5, now_ms);
        out.push_envelope(TARGET_UNICAST, pid, &pong);
    }

    fn on_loadout(&mut self, pid: u8, data: &[u8]) {
        let idx = pid as usize;
        if idx >= MAX_PLAYERS || self.players[idx].is_spectator {
            return;
        }
        let Some(lo) = decode_loadout(data) else { return; };
        let p = &mut self.players[idx];
        p.primary_weapon = lo.primary;
        p.secondary_weapon = lo.secondary;
        p.skin_id = lo.skin_id;
        p.grenade_type = lo.grenade_type;
    }

    fn on_chat(&mut self, pid: u8, data: &[u8], now_ms: u32, out: &mut OutWriter<'_>) {
        let Some((msg_len, msg_bytes)) = decode_chat(data) else {
            out.push_envelope(TARGET_UNICAST, pid, &[OP_ERROR, ERR_BAD_PACKET]);
            return;
        };
        let p = &mut self.players[pid as usize];
        if p.last_chat_ms != 0 && now_ms.wrapping_sub(p.last_chat_ms) < CHAT_COOLDOWN_MS {
            out.push_envelope(TARGET_UNICAST, pid, &[OP_ERROR, ERR_RATE_LIMITED]);
            return;
        }
        p.last_chat_ms = now_ms;
        let name_len = (p.name_len as usize).min(MAX_NAME_LEN);
        let mut pkt = [0u8; 5 + MAX_NAME_LEN + MAX_CHAT_LEN];
        pkt[0] = OP_CHAT_MSG;
        pkt[1] = pid;
        pkt[2] = p.team;
        pkt[3] = name_len as u8;
        let mut off = 4usize;
        pkt[off..off + name_len].copy_from_slice(&p.name[..name_len]);
        off += name_len;
        pkt[off] = msg_len as u8;
        off += 1;
        pkt[off..off + msg_len].copy_from_slice(&msg_bytes[..msg_len]);
        off += msg_len;
        out.push_envelope(TARGET_BROADCAST, 0, &pkt[..off]);
    }

    pub fn tick(&mut self, now_ms: u32, out: &mut OutWriter<'_>) {
        let mut force_snap = false;

        // Auto-respawn dead players in FFA or WAITING (never stuck dead!)
        if (self.mode == MODE_FFA || self.phase == PHASE_WAITING) && self.phase != PHASE_MATCH_END {
            for i in 0..MAX_PLAYERS {
                let mut should_respawn = false;
                {
                    let p = &mut self.players[i];
                    if p.active && p.joined && !p.is_spectator && !p.alive {
                        if p.respawn_at_ms == 0 {
                            p.respawn_at_ms = now_ms.wrapping_add(RESPAWN_DELAY_MS);
                        } else if now_ms.wrapping_sub(p.respawn_at_ms) < 0x8000_0000 {
                            should_respawn = true;
                        }
                    }
                }
                if should_respawn {
                    self.respawn_player(i, now_ms, out);
                    force_snap = true;
                }
            }
        }

        // Self-healing TDM round-end check in case a state transition missed round completion
        if self.mode == MODE_TDM && self.phase == PHASE_PLAYING && self.check_tdm_round_end(None, now_ms) {
            self.push_round_state(out);
            force_snap = true;
        }

        // Advance round / match end timers
        if (self.phase == PHASE_ROUND_END || self.phase == PHASE_MATCH_END)
            && self.phase_end_ms != 0
            && now_ms.wrapping_sub(self.phase_end_ms) < 0x8000_0000
        {
            if self.phase == PHASE_MATCH_END {
                self.score_blue = 0;
                self.score_red = 0;
                self.round = 1;
                for i in 0..MAX_PLAYERS {
                    if self.players[i].active {
                        self.players[i].kills = 0;
                        self.players[i].deaths = 0;
                    }
                }
            } else {
                self.round = self.round.saturating_add(1);
            }
            self.phase = if self.active_count() >= 2 { PHASE_PLAYING } else { PHASE_WAITING };
            self.phase_end_ms = 0;
            self.respawn_all_players(now_ms, out);
            self.push_round_state(out);
            force_snap = true;
        }

        // Throttled 15 Hz snapshot broadcast (saves Cloudflare Free Tier bandwidth & CPU)
        if !force_snap && now_ms.wrapping_sub(self.last_snapshot_ms) < SNAPSHOT_INTERVAL_MS {
            return;
        }
        self.push_snapshot(now_ms, out);
    }

    fn respawn_all_players(&mut self, now_ms: u32, out: &mut OutWriter<'_>) {
        for i in 0..MAX_PLAYERS {
            if !self.players[i].active || self.players[i].is_spectator { continue; }
            self.respawn_player(i, now_ms, out);
        }
    }

    fn push_round_state(&self, out: &mut OutWriter<'_>) {
        // [op:1, phase:1, round:1, blue:1, red:1, map_id:1, mode:1] = 7 bytes
        let pkt = [OP_ROUND_STATE, self.phase, self.round, self.score_blue, self.score_red, self.map_id, self.mode];
        out.push_envelope(TARGET_BROADCAST, 0, &pkt);
    }

    /// Compact binary serialization for Cloudflare Durable Object hibernation storage (v7.3).
    pub fn export_state(&self, dst: &mut [u8]) -> usize {
        if dst.len() < STATE_HEADER_LEN + MAX_SLOTS * STATE_SLOT_LEN { return 0; }
        dst[0..4].copy_from_slice(&STATE_MAGIC);
        dst[4] = self.mode;
        dst[5] = self.map_id;
        dst[6] = self.phase;
        dst[7] = self.round;
        dst[8] = self.score_blue;
        dst[9] = self.score_red;
        write_u32(dst, 10, self.server_tick);
        let mut off = STATE_HEADER_LEN;
        for p in &self.players {
            dst[off] = if p.active { 1 } else { 0 }
                | if p.joined { 2 } else { 0 }
                | if p.is_spectator { 4 } else { 0 };
            dst[off + 1] = p.team;
            write_i16(dst, off + 2, quant_pos(p.x));
            write_i16(dst, off + 4, quant_pos(p.y));
            write_i16(dst, off + 6, quant_pos(p.z));
            write_i16(dst, off + 8, quant_ang(p.yaw));
            write_i16(dst, off + 10, quant_ang(p.pitch));
            dst[off + 12] = p.hp;
            dst[off + 13] = p.weapon_id;
            dst[off + 14] = p.primary_weapon;
            dst[off + 15] = p.secondary_weapon;
            dst[off + 16] = p.kills;
            dst[off + 17] = p.deaths;
            dst[off + 18] = p.flags;
            dst[off + 19] = p.skin_id;
            dst[off + 20] = p.grenade_type;
            let nlen = (p.name_len as usize).min(MAX_NAME_LEN);
            dst[off + 21] = nlen as u8;
            dst[off + 22..off + 22 + MAX_NAME_LEN].copy_from_slice(&p.name);
            off += STATE_SLOT_LEN;
        }
        off
    }

    pub fn import_state(&mut self, src: &[u8], now_ms: u32) -> bool {
        if src.len() < STATE_HEADER_LEN + MAX_SLOTS * STATE_SLOT_LEN { return false; }
        if src[0..4] != STATE_MAGIC { return false; }
        self.mode = if src[4] == MODE_FFA { MODE_FFA } else { MODE_TDM };
        self.map_id = src[5].min(maps::MAP_COUNT - 1);
        self.phase = src[6];
        self.round = src[7].max(1);
        self.score_blue = src[8];
        self.score_red = src[9];
        self.server_tick = read_u32(src, 10);
        self.last_snapshot_ms = now_ms;
        // If hibernated during round/match end, finish promptly on wake
        self.phase_end_ms = if self.phase == PHASE_ROUND_END || self.phase == PHASE_MATCH_END {
            now_ms.wrapping_add(1000)
        } else {
            0
        };
        let mut off = STATE_HEADER_LEN;
        for i in 0..MAX_SLOTS {
            let mut p = Player::empty(i as u8);
            p.active = (src[off] & 1) != 0;
            p.joined = (src[off] & 2) != 0;
            p.is_spectator = (src[off] & 4) != 0;
            p.team = src[off + 1];
            p.x = dequant_pos(read_i16(src, off + 2));
            p.y = dequant_pos(read_i16(src, off + 4));
            p.z = dequant_pos(read_i16(src, off + 6));
            p.yaw = dequant_ang(read_i16(src, off + 8));
            p.pitch = dequant_ang(read_i16(src, off + 10));
            p.hp = src[off + 12];
            p.weapon_id = src[off + 13].min(8);
            p.primary_weapon = src[off + 14].min(8);
            p.secondary_weapon = src[off + 15].min(8);
            p.kills = src[off + 16];
            p.deaths = src[off + 17];
            p.flags = src[off + 18];
            p.skin_id = src[off + 19];
            p.grenade_type = src[off + 20].min(2);
            let nlen = (src[off + 21] as usize).min(MAX_NAME_LEN);
            p.name_len = nlen as u8;
            p.name.copy_from_slice(&src[off + 22..off + 22 + MAX_NAME_LEN]);
            p.alive = !p.is_spectator && (p.flags & FLAG_ALIVE) != 0 && p.hp > 0;
            p.last_move_ms = now_ms;
            p.last_shot_ms = now_ms.wrapping_sub(1000);
            p.rate = RateBucket::new(now_ms);
            p.move_burst_m = anticheat::MAX_BURST_BUDGET_M;
            p.has_seq = false;
            if (self.mode == MODE_FFA || self.phase == PHASE_WAITING) && p.active && p.joined && !p.is_spectator && !p.alive {
                p.respawn_at_ms = now_ms.wrapping_add(1000);
            }
            self.players[i] = p;
            off += STATE_SLOT_LEN;
        }
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mk_join(w1: u8, w2: u8, name: &[u8]) -> Vec<u8> {
        let mut v = vec![OP_JOIN, w1, w2, 0, name.len() as u8];
        v.extend_from_slice(name);
        v
    }

    fn mk_state(seq: u16, x: f32, y: f32, z: f32, yaw: f32, pitch: f32, w: u8, flags: u8, ms: u32) -> [u8; 19] {
        let mut b = [0u8; 19];
        b[0] = OP_STATE;
        write_u16(&mut b, 1, seq);
        write_i16(&mut b, 3, quant_pos(x));
        write_i16(&mut b, 5, quant_pos(y));
        write_i16(&mut b, 7, quant_pos(z));
        write_i16(&mut b, 9, quant_ang(yaw));
        write_i16(&mut b, 11, quant_ang(pitch));
        b[13] = w;
        b[14] = flags;
        write_u32(&mut b, 15, ms);
        b
    }

    fn mk_hit(target: u8, weapon: u8, hs: bool, dist_m: f32, seq: u16) -> [u8; 8] {
        let mut b = [0u8; 8];
        b[0] = OP_HIT_CLAIM;
        b[1] = target;
        b[2] = weapon;
        b[3] = if hs { 1 } else { 0 };
        write_u16(&mut b, 4, (dist_m * 100.0) as u16);
        write_u16(&mut b, 6, seq);
        b
    }

    fn iter_envelopes<'a>(buf: &'a [u8], len: usize) -> Vec<(u8, u8, &'a [u8])> {
        let mut out = Vec::new();
        let mut off = 0;
        while off + 4 <= len {
            let tm = buf[off];
            let tp = buf[off + 1];
            let pl = u16::from_le_bytes([buf[off + 2], buf[off + 3]]) as usize;
            off += 4;
            if off + pl > len { break; }
            out.push((tm, tp, &buf[off..off + pl]));
            off += pl;
        }
        out
    }

    #[test]
    fn test_protocol_quant_roundtrip() {
        let px = 47.25f32;
        assert!((dequant_pos(quant_pos(px)) - px).abs() < 0.02);
        let ang = -1.57f32;
        assert!((dequant_ang(quant_ang(ang)) - ang).abs() < 0.002);
    }

    #[test]
    fn test_join_player_info_and_team_autobalance() {
        let mut r = Room::new();
        r.init(MODE_TDM, 0, 1000);
        let p0 = r.connect(1000) as u8;
        let p1 = r.connect(1000) as u8;
        assert_ne!(r.players[p0 as usize].team, r.players[p1 as usize].team);
        let mut buf = [0u8; 4096];
        {
            let pos = {
                let mut ow = OutWriter::new(&mut buf);
                r.handle_message(p0, &mk_join(0, 1, b"MaxiDev"), 1010, &mut ow);
                ow.pos
            };
            let envs = iter_envelopes(&buf, pos);
            assert!(envs.iter().any(|e| e.0 == TARGET_UNICAST && e.1 == p0 && e.2[0] == OP_WELCOME));
            assert!(envs.iter().any(|e| e.0 == TARGET_BROADCAST && e.2[0] == OP_PLAYER_INFO));
        }
        {
            let pos = {
                let mut ow = OutWriter::new(&mut buf);
                r.handle_message(p1, &mk_join(3, 7, b"Rival"), 1020, &mut ow);
                ow.pos
            };
            let envs = iter_envelopes(&buf, pos);
            assert!(envs.iter().any(|e| e.0 == TARGET_UNICAST && e.1 == p1 && e.2[0] == OP_PLAYER_INFO && e.2[1] == p0));
        }
        assert_eq!(r.phase, PHASE_PLAYING);
    }

    #[test]
    fn test_spectator_isolated_from_combat_and_round_logic() {
        let mut r = Room::new();
        r.init(MODE_TDM, 0, 0);
        let p0 = r.connect_slot(false, 0) as u8;
        let p1 = r.connect_slot(false, 0) as u8;
        let sp = r.connect_slot(true, 0) as u8;
        assert!(sp >= MAX_PLAYERS as u8);
        assert_eq!(r.active_count(), 2);
        assert_eq!(r.spectator_count(), 1);

        let mut buf = [0u8; 4096];
        {
            let (sp_start, sp_end) = {
                let mut ow = OutWriter::new(&mut buf);
                r.handle_message(p0, &mk_join(3, 1, b"BlueOne"), 100, &mut ow);
                r.handle_message(p1, &mk_join(0, 1, b"RedOne"), 110, &mut ow);
                let s = ow.pos;
                r.handle_message(sp, &mk_join(0, 1, b"Watcher"), 120, &mut ow);
                (s, ow.pos)
            };
            let envs = iter_envelopes(&buf[sp_start..], sp_end - sp_start);
            let welcome = envs.iter().find(|e| e.2[0] == OP_WELCOME).expect("spectator welcome");
            assert_eq!(welcome.2[2], TEAM_SPECTATOR);
            assert!(envs.iter().any(|e| e.2[0] == OP_SNAPSHOT));
            assert_eq!(r.players[sp as usize].alive, false);
        }

        // Spectator state/hit packets are ignored
        let mut ow = OutWriter::new(&mut buf);
        r.handle_message(sp, &mk_state(1, 10.0, 0.0, 10.0, 0.0, 0.0, 0, FLAG_ALIVE, 200), 200, &mut ow);
        assert!(!r.players[sp as usize].alive);
        r.players[p0 as usize].x = 0.0; r.players[p0 as usize].z = 0.0;
        r.players[p1 as usize].x = 10.0; r.players[p1 as usize].z = 0.0;
        r.handle_message(p0, &mk_hit(p1, 3, true, 10.0, 1), 1500, &mut ow);
        assert_eq!(r.phase, PHASE_ROUND_END);
    }

    #[test]
    fn test_speed_hack_leaky_bucket_clamps_sustained_cheat() {
        let mut r = Room::new();
        r.init(MODE_FFA, 0, 0);
        let p0 = r.connect(0) as u8;
        let mut buf = [0u8; 1024];
        let mut ow = OutWriter::new(&mut buf);
        r.handle_message(p0, &mk_join(0, 1, b"Runner"), 100, &mut ow);
        let start_x = r.players[p0 as usize].x;

        // Sustained 25 m/s cheat at 15 Hz (dt = 66ms -> 1.65m per tick) must be clamped quickly
        for seq in 1..=10u16 {
            let t = 400 + (seq as u32) * 66; // past respawn lock
            let want_x = start_x + (seq as f32) * 1.65;
            r.handle_message(p0, &mk_state(seq, want_x, 0.0, -57.0, 0.0, 0.0, 0, FLAG_ALIVE, t), t, &mut ow);
        }
        let moved = r.players[p0 as usize].x - start_x;
        assert!(moved < 9.5, "Expected leaky bucket clamp, moved {}", moved);
        assert!(r.players[p0 as usize].strikes >= 1);
    }

    #[test]
    fn test_out_of_order_state_ignored_and_respawn_lock() {
        let mut r = Room::new();
        r.init(MODE_FFA, 0, 0);
        let p0 = r.connect(0) as u8;
        let mut buf = [0u8; 1024];
        let mut ow = OutWriter::new(&mut buf);
        r.handle_message(p0, &mk_join(0, 1, b"SeqTest"), 100, &mut ow);
        let start_x = r.players[p0 as usize].x;
        // During respawn lock (100..350ms), packet must be ignored
        r.handle_message(p0, &mk_state(1, start_x + 2.0, 0.0, -57.0, 0.0, 0.0, 0, FLAG_ALIVE, 150), 150, &mut ow);
        assert!((r.players[p0 as usize].x - start_x).abs() < 0.01);
        // After lock, seq 5 accepted, then stale seq 3 ignored
        r.handle_message(p0, &mk_state(5, start_x + 0.5, 0.0, -57.0, 0.0, 0.0, 0, FLAG_ALIVE, 450), 450, &mut ow);
        let x_after_5 = r.players[p0 as usize].x;
        r.handle_message(p0, &mk_state(3, start_x - 2.0, 0.0, -57.0, 0.0, 0.0, 0, FLAG_ALIVE, 520), 520, &mut ow);
        assert!((r.players[p0 as usize].x - x_after_5).abs() < 0.01);
    }

    #[test]
    fn test_prune_slots_removes_ghosts() {
        let mut r = Room::new();
        r.init(MODE_TDM, 0, 1000);
        let p0 = r.connect(1000) as u8;
        let p1 = r.connect(1000) as u8;
        assert_eq!(r.active_count(), 2);
        let mut buf = [0u8; 1024];
        let mut ow = OutWriter::new(&mut buf);
        r.prune_slots(1u32 << p0, 2000, &mut ow);
        assert_eq!(r.active_count(), 1);
        assert!(r.players[p0 as usize].active);
        assert!(!r.players[p1 as usize].active);
    }

    #[test]
    fn test_out_of_bounds_clamped_all_maps() {
        for map_id in 0..maps::MAP_COUNT {
            let (cx, cy, cz, clamped) = maps::clamp_to_map(map_id, 999.0, -5.0, -999.0);
            assert!(clamped);
            let b = maps::get_bounds(map_id);
            assert!(cx <= b.max_x && cy >= 0.0 && cz >= b.min_z);
        }
    }

    #[test]
    fn test_rate_limit_drops_flood() {
        let mut r = Room::new();
        r.init(MODE_FFA, 0, 0);
        let p0 = r.connect(0) as u8;
        let mut buf = [0u8; 4096];
        let mut saw_rate_err = false;
        for i in 0..40u32 {
            let mut ow = OutWriter::new(&mut buf);
            r.handle_message(p0, &[OP_PING, i as u8, 0, 0, 0], 10, &mut ow);
            if ow.pos >= 6 && buf[4] == OP_ERROR && buf[5] == ERR_RATE_LIMITED {
                saw_rate_err = true;
                break;
            }
        }
        assert!(saw_rate_err);
    }

    #[test]
    fn test_ffa_auto_respawn_in_tick_and_tdm_waiting() {
        let mut r = Room::new();
        r.init(MODE_FFA, 1, 0);
        let p0 = r.connect(0) as u8;
        let mut buf = [0u8; 2048];
        let mut ow = OutWriter::new(&mut buf);
        r.handle_message(p0, &mk_join(0, 1, b"Respawner"), 100, &mut ow);
        r.players[p0 as usize].alive = false;
        r.players[p0 as usize].hp = 0;
        r.players[p0 as usize].respawn_at_ms = 3100;
        // Too early: still dead
        r.tick(2500, &mut ow);
        assert!(!r.players[p0 as usize].alive);
        // Past timer: auto-respawned!
        r.tick(3200, &mut ow);
        assert!(r.players[p0 as usize].alive);
        assert_eq!(r.players[p0 as usize].hp, 100);
    }

    #[test]
    fn test_hibernation_export_import_preserves_names_and_spectators() {
        let mut r = Room::new();
        r.init(MODE_TDM, 4, 500);
        let p0 = r.connect(500) as u8;
        let sp = r.connect_slot(true, 500) as u8;
        let mut buf = [0u8; 2048];
        {
            let mut ow = OutWriter::new(&mut buf);
            r.handle_message(p0, &mk_join(0, 1, b"MaxiDev"), 550, &mut ow);
            r.handle_message(sp, &mk_join(0, 1, b"SpecOne"), 560, &mut ow);
        }
        r.players[p0 as usize].kills = 7;
        r.players[p0 as usize].x = 12.34;
        r.score_blue = 3;
        r.score_red = 2;
        let mut snap = [0u8; 1024];
        let len = r.export_state(&mut snap);
        assert!(len >= STATE_HEADER_LEN + MAX_SLOTS * STATE_SLOT_LEN);

        let mut r2 = Room::new();
        assert!(r2.import_state(&snap[..len], 9000));
        assert_eq!(r2.map_id, 4);
        assert_eq!(r2.score_blue, 3);
        assert_eq!(r2.score_red, 2);
        assert_eq!(r2.players[p0 as usize].kills, 7);
        assert_eq!(&r2.players[p0 as usize].name[..r2.players[p0 as usize].name_len as usize], b"MaxiDev");
        assert!(r2.players[sp as usize].is_spectator);
        assert_eq!(r2.spectator_count(), 1);
    }

    #[test]
    fn test_chat_broadcast_and_cooldown() {
        let mut r = Room::new();
        r.init(MODE_TDM, 0, 1000);
        let p0 = r.connect(1000) as u8;
        let mut buf = [0u8; 2048];
        {
            let mut ow = OutWriter::new(&mut buf);
            r.handle_message(p0, &mk_join(0, 1, b"MaxiDev"), 1010, &mut ow);
        }
        let msg = "Hola equipo, ¡vamos a sitio A!".as_bytes();
        let mut pkt = vec![OP_CHAT, msg.len() as u8];
        pkt.extend_from_slice(msg);
        let out_len;
        {
            let mut ow = OutWriter::new(&mut buf);
            r.handle_message(p0, &pkt, 2000, &mut ow);
            out_len = ow.pos;
        }
        assert!(out_len > 10);
        assert_eq!(buf[0], TARGET_BROADCAST);
        assert_eq!(buf[4], OP_CHAT_MSG);
        assert_eq!(buf[5], p0);
        // Immediate spam within 800ms cooldown must be rate-limited
        {
            let mut ow = OutWriter::new(&mut buf);
            r.handle_message(p0, &pkt, 2200, &mut ow);
            assert!(ow.pos >= 6);
        }
        assert_eq!(buf[4], OP_ERROR);
        assert_eq!(buf[5], ERR_RATE_LIMITED);
    }

    #[test]
    fn test_tdm_disconnect_revives_remaining_dead_player() {
        let mut r = Room::new();
        r.init(MODE_TDM, 0, 1000);
        let p0 = r.connect(1000) as u8;
        let p1 = r.connect(1010) as u8;
        let mut buf = [0u8; 4096];
        {
            let mut ow = OutWriter::new(&mut buf);
            r.handle_message(p0, &mk_join(0, 1, b"Alpha"), 1020, &mut ow);
            r.handle_message(p1, &mk_join(0, 1, b"Bravo"), 1030, &mut ow);
        }
        assert_eq!(r.phase, PHASE_PLAYING);
        // Simulate p1 killed by p0
        r.players[p1 as usize].alive = false;
        r.players[p1 as usize].hp = 0;
        r.players[p1 as usize].flags = 0;
        // Winner disconnects: remaining dead player MUST immediately respawn in WAITING
        {
            let mut ow = OutWriter::new(&mut buf);
            r.disconnect(p0, 2000, &mut ow);
        }
        assert_eq!(r.phase, PHASE_WAITING);
        assert!(r.players[p1 as usize].alive);
        assert_eq!(r.players[p1 as usize].hp, 100);
    }

    #[test]
    fn test_tdm_kill_in_waiting_still_respawns() {
        let mut r = Room::new();
        r.init(MODE_TDM, 0, 1000);
        let p0 = r.connect(1000) as u8;
        let p1 = r.connect(1010) as u8;
        let mut buf = [0u8; 4096];
        {
            let mut ow = OutWriter::new(&mut buf);
            r.handle_message(p0, &mk_join(0, 1, b"Alpha"), 1020, &mut ow);
            r.handle_message(p1, &mk_join(0, 1, b"Bravo"), 1030, &mut ow);
        }
        // Force stale PHASE_WAITING while both are connected and alive
        r.phase = PHASE_WAITING;
        r.players[p1 as usize].x = r.players[p0 as usize].x + 2.0;
        r.players[p1 as usize].y = r.players[p0 as usize].y;
        r.players[p1 as usize].z = r.players[p0 as usize].z;
        r.players[p1 as usize].hp = 10;
        {
            let mut ow = OutWriter::new(&mut buf);
            r.handle_message(p0, &mk_hit(p1, 0, true, 2.0, 1), 2000, &mut ow);
        }
        assert!(!r.players[p1 as usize].alive);
        assert_eq!(r.phase, PHASE_ROUND_END);
        assert!(r.needs_short_alarm());
        {
            let mut ow = OutWriter::new(&mut buf);
            r.tick(2000 + ROUND_END_MS + 50, &mut ow);
        }
        assert!(r.players[p1 as usize].alive);
        assert_eq!(r.phase, PHASE_PLAYING);
    }
}
