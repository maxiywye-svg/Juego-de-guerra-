//! Authoritative match room state machine optimized for Cloudflare Durable Objects Free Tier.
//! Supports up to 8 players, FFA & TDM (first to 5 rounds), 15 Hz binary snapshots,
//! anti-cheat validation, and compact hibernation snapshot export/import.

use crate::anticheat::{self, RateBucket};
use crate::maps;
use crate::protocol::*;

pub const MAX_PLAYERS: usize = 8;
pub const TDM_WIN_ROUNDS: u8 = 5;
pub const FFA_WIN_KILLS: u8 = 20;
pub const BLEEDOUT_MS: u32 = 8000;
pub const RESPAWN_DELAY_MS: u32 = 3000;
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

const STATE_MAGIC: [u8; 4] = *b"VF72";

#[derive(Clone, Copy)]
pub struct Player {
    pub active: bool,
    pub joined: bool,
    pub id: u8,
    pub team: u8, // 0 = blue, 1 = red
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
    pub last_move_ms: u32,
    pub last_shot_ms: u32,
    pub last_chat_ms: u32,
    pub shotgun_burst_hits: u8,
    pub bleedout_end_ms: u32,
    pub respawn_at_ms: u32,
    pub strikes: u8,
    pub rate: RateBucket,
}

impl Player {
    pub const fn empty(id: u8) -> Self {
        Self {
            active: false,
            joined: false,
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
            last_move_ms: 0,
            last_shot_ms: 0,
            last_chat_ms: 0,
            shotgun_burst_hits: 0,
            bleedout_end_ms: 0,
            respawn_at_ms: 0,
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
    pub players: [Player; MAX_PLAYERS],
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
                Player::empty(0), Player::empty(1), Player::empty(2), Player::empty(3),
                Player::empty(4), Player::empty(5), Player::empty(6), Player::empty(7),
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
        for i in 0..MAX_PLAYERS {
            self.players[i] = Player::empty(i as u8);
        }
    }

    pub fn active_count(&self) -> u32 {
        let mut c = 0u32;
        for p in &self.players {
            if p.active { c += 1; }
        }
        c
    }

    fn choose_team(&self) -> u8 {
        if self.mode == MODE_FFA {
            return self.active_count() as u8 % 2;
        }
        let mut blue = 0u8;
        let mut red = 0u8;
        for p in &self.players {
            if p.active {
                if p.team == 0 { blue += 1; } else { red += 1; }
            }
        }
        if blue <= red { 0 } else { 1 }
    }

    pub fn connect(&mut self, now_ms: u32) -> i32 {
        for i in 0..MAX_PLAYERS {
            if !self.players[i].active {
                let team = self.choose_team();
                let mut p = Player::empty(i as u8);
                p.active = true;
                p.team = team;
                p.rate = RateBucket::new(now_ms);
                let (sx, sy, sz, yaw) = maps::pick_spawn(self.map_id, team, i as u8);
                p.x = sx;
                p.y = sy;
                p.z = sz;
                p.yaw = yaw;
                p.hp = 100;
                p.alive = true;
                p.flags = FLAG_ALIVE;
                p.last_move_ms = now_ms;
                p.last_shot_ms = now_ms.wrapping_sub(1000);
                self.players[i] = p;
                return i as i32;
            }
        }
        -1
    }

    pub fn disconnect(&mut self, pid: u8, _now_ms: u32, out: &mut OutWriter<'_>) {
        if (pid as usize) >= MAX_PLAYERS {
            return;
        }
        if !self.players[pid as usize].active {
            return;
        }
        self.players[pid as usize] = Player::empty(pid);
        let ev = [OP_PLAYER_EVENT, EV_LEFT, pid, 0, 0, 0, 0, 0, 0, 0];
        out.push_envelope(TARGET_BROADCAST, 0, &ev);
        if self.active_count() < 2 && self.phase == PHASE_PLAYING {
            self.phase = PHASE_WAITING;
            self.push_round_state(out);
        }
    }

    pub fn handle_message(&mut self, pid: u8, data: &[u8], now_ms: u32, out: &mut OutWriter<'_>) {
        let idx = pid as usize;
        if idx >= MAX_PLAYERS || !self.players[idx].active {
            return;
        }
        if data.is_empty() || data.len() > 128 {
            out.push_envelope(TARGET_UNICAST, pid, &[OP_ERROR, ERR_BAD_PACKET]);
            return;
        }
        // Token-bucket rate limit per player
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

    fn on_join(&mut self, pid: u8, data: &[u8], now_ms: u32, out: &mut OutWriter<'_>) {
        let Some(j) = decode_join(data) else {
            out.push_envelope(TARGET_UNICAST, pid, &[OP_ERROR, ERR_BAD_PACKET]);
            return;
        };
        let p = &mut self.players[pid as usize];
        p.joined = true;
        p.primary_weapon = j.weapon_primary;
        p.secondary_weapon = j.weapon_secondary;
        p.weapon_id = j.weapon_primary;
        p.skin_id = j.skin_id;
        p.name = j.name;
        p.name_len = j.name_len as u8;
        p.hp = 100;
        p.alive = true;
        p.downed = false;
        p.flags = FLAG_ALIVE;
        let (sx, sy, sz, yaw) = maps::pick_spawn(self.map_id, p.team, pid);
        p.x = sx; p.y = sy; p.z = sz; p.yaw = yaw;
        p.last_move_ms = now_ms;

        // S2C_WELCOME [op:1, pid:1, team:1, map_id:1, mode:1, round:1, blue:1, red:1, sx:2, sz:2] = 12 bytes
        let mut w = [0u8; 12];
        w[0] = OP_WELCOME;
        w[1] = pid;
        w[2] = p.team;
        w[3] = self.map_id;
        w[4] = self.mode;
        w[5] = self.round;
        w[6] = self.score_blue;
        w[7] = self.score_red;
        write_i16(&mut w, 8, quant_pos(sx));
        write_i16(&mut w, 10, quant_pos(sz));
        out.push_envelope(TARGET_UNICAST, pid, &w);

        // Broadcast join event
        let mut ev = [0u8; 10];
        ev[0] = OP_PLAYER_EVENT;
        ev[1] = EV_JOINED;
        ev[2] = pid;
        ev[3] = p.team;
        write_i16(&mut ev, 4, quant_pos(sx));
        write_i16(&mut ev, 6, quant_pos(sy));
        write_i16(&mut ev, 8, quant_pos(sz));
        out.push_envelope(TARGET_BROADCAST, 0, &ev);

        // Auto-start when at least 2 players are joined
        let joined_cnt = self.players.iter().filter(|pl| pl.active && pl.joined).count();
        if joined_cnt >= 2 && self.phase == PHASE_WAITING {
            self.phase = PHASE_PLAYING;
            self.push_round_state(out);
        } else {
            self.push_round_state(out);
        }
    }

    fn on_state(&mut self, pid: u8, data: &[u8], now_ms: u32) {
        let Some(st) = decode_state(data) else { return; };
        let map_id = self.map_id;
        let p = &mut self.players[pid as usize];
        if !p.alive || p.downed {
            return;
        }
        let dt_ms = now_ms.wrapping_sub(p.last_move_ms).max(16);
        let (vx, vz, speed_clamped) = anticheat::validate_movement(p.x, p.z, st.x, st.z, dt_ms);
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
        p.last_move_ms = now_ms;
    }

    fn on_hit_claim(&mut self, attacker_id: u8, data: &[u8], now_ms: u32, out: &mut OutWriter<'_>) {
        let Some(claim) = decode_hit_claim(data) else {
            out.push_envelope(TARGET_UNICAST, attacker_id, &[OP_ERROR, ERR_BAD_PACKET]);
            return;
        };
        let tid = claim.target_id as usize;
        let aid = attacker_id as usize;
        if tid >= MAX_PLAYERS || tid == aid {
            return;
        }
        if !self.players[aid].alive || self.players[aid].downed {
            return;
        }
        if !self.players[tid].active || !self.players[tid].alive {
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

            if self.mode == MODE_TDM && self.phase == PHASE_PLAYING {
                let victim_team = self.players[tid].team;
                let any_alive = self.players.iter().any(|pl| pl.active && pl.joined && pl.team == victim_team && pl.alive);
                if !any_alive {
                    if att_team == 0 { self.score_blue = self.score_blue.saturating_add(1); }
                    else { self.score_red = self.score_red.saturating_add(1); }
                    km[5] = self.score_blue;
                    km[6] = self.score_red;
                    self.phase = if self.score_blue >= TDM_WIN_ROUNDS || self.score_red >= TDM_WIN_ROUNDS {
                        PHASE_MATCH_END
                    } else {
                        PHASE_ROUND_END
                    };
                    self.phase_end_ms = now_ms.wrapping_add(ROUND_END_MS);
                    out.push_envelope(TARGET_BROADCAST, 0, &km);
                    self.push_round_state(out);
                    return;
                }
            }
            out.push_envelope(TARGET_BROADCAST, 0, &km);
        }
    }

    fn on_respawn_req(&mut self, pid: u8, now_ms: u32, out: &mut OutWriter<'_>) {
        if self.mode != MODE_FFA {
            out.push_envelope(TARGET_UNICAST, pid, &[OP_ERROR, ERR_INVALID_ACTION]);
            return;
        }
        let p = &mut self.players[pid as usize];
        if p.alive || now_ms.wrapping_sub(p.respawn_at_ms) > 60_000 {
            return;
        }
        let (sx, sy, sz, yaw) = maps::pick_spawn(self.map_id, p.team, pid);
        p.x = sx; p.y = sy; p.z = sz; p.yaw = yaw;
        p.hp = 100; p.alive = true; p.downed = false; p.flags = FLAG_ALIVE;
        p.last_move_ms = now_ms;
        let mut ev = [0u8; 10];
        ev[0] = OP_PLAYER_EVENT; ev[1] = EV_RESPAWN; ev[2] = pid; ev[3] = p.team;
        write_i16(&mut ev, 4, quant_pos(sx));
        write_i16(&mut ev, 6, quant_pos(sy));
        write_i16(&mut ev, 8, quant_pos(sz));
        out.push_envelope(TARGET_BROADCAST, 0, &ev);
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
        let Some(lo) = decode_loadout(data) else { return; };
        let p = &mut self.players[pid as usize];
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
        // Advance round / match end timers
        if (self.phase == PHASE_ROUND_END || self.phase == PHASE_MATCH_END)
            && self.phase_end_ms != 0
            && now_ms.wrapping_sub(self.phase_end_ms) < 0x8000_0000
        {
            if self.phase == PHASE_MATCH_END {
                self.score_blue = 0;
                self.score_red = 0;
                self.round = 1;
            } else {
                self.round = self.round.saturating_add(1);
            }
            self.phase = PHASE_PLAYING;
            self.phase_end_ms = 0;
            self.respawn_all_players(now_ms, out);
            self.push_round_state(out);
        }

        // Throttled 15 Hz snapshot broadcast (saves Cloudflare Free Tier bandwidth & CPU)
        if now_ms.wrapping_sub(self.last_snapshot_ms) < SNAPSHOT_INTERVAL_MS {
            return;
        }
        self.last_snapshot_ms = now_ms;
        self.server_tick = self.server_tick.wrapping_add(1);

        let count = self.players.iter().filter(|pl| pl.active).count();
        if count == 0 {
            return;
        }
        // Header: [op:1, tick:4, count:1] = 6 bytes + 17 bytes/player
        let mut snap = [0u8; 6 + MAX_PLAYERS * 17];
        snap[0] = OP_SNAPSHOT;
        write_u32(&mut snap, 1, self.server_tick);
        snap[5] = count as u8;
        let mut off = 6usize;
        for p in &self.players {
            if !p.active { continue; }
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

    fn respawn_all_players(&mut self, now_ms: u32, out: &mut OutWriter<'_>) {
        for i in 0..MAX_PLAYERS {
            if !self.players[i].active { continue; }
            let team = self.players[i].team;
            let (sx, sy, sz, yaw) = maps::pick_spawn(self.map_id, team, i as u8);
            let p = &mut self.players[i];
            p.x = sx; p.y = sy; p.z = sz; p.yaw = yaw;
            p.hp = 100; p.alive = true; p.downed = false; p.flags = FLAG_ALIVE;
            p.last_move_ms = now_ms;
            let mut ev = [0u8; 10];
            ev[0] = OP_PLAYER_EVENT; ev[1] = EV_RESPAWN; ev[2] = i as u8; ev[3] = team;
            write_i16(&mut ev, 4, quant_pos(sx));
            write_i16(&mut ev, 6, quant_pos(sy));
            write_i16(&mut ev, 8, quant_pos(sz));
            out.push_envelope(TARGET_BROADCAST, 0, &ev);
        }
    }

    fn push_round_state(&self, out: &mut OutWriter<'_>) {
        // [op:1, phase:1, round:1, blue:1, red:1, map_id:1, mode:1] = 7 bytes
        let pkt = [OP_ROUND_STATE, self.phase, self.round, self.score_blue, self.score_red, self.map_id, self.mode];
        out.push_envelope(TARGET_BROADCAST, 0, &pkt);
    }

    /// Compact binary serialization for Cloudflare Durable Object hibernation storage.
    pub fn export_state(&self, dst: &mut [u8]) -> usize {
        if dst.len() < 16 { return 0; }
        dst[0..4].copy_from_slice(&STATE_MAGIC);
        dst[4] = self.mode;
        dst[5] = self.map_id;
        dst[6] = self.phase;
        dst[7] = self.round;
        dst[8] = self.score_blue;
        dst[9] = self.score_red;
        write_u32(dst, 10, self.server_tick);
        let mut off = 14usize;
        for p in &self.players {
            if off + 20 > dst.len() { break; }
            dst[off] = if p.active { 1 } else { 0 } | if p.joined { 2 } else { 0 };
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
            off += 20;
        }
        off
    }

    pub fn import_state(&mut self, src: &[u8]) -> bool {
        if src.len() < 14 + MAX_PLAYERS * 20 { return false; }
        if src[0..4] != STATE_MAGIC { return false; }
        self.mode = src[4];
        self.map_id = src[5].min(maps::MAP_COUNT - 1);
        self.phase = src[6];
        self.round = src[7];
        self.score_blue = src[8];
        self.score_red = src[9];
        self.server_tick = read_u32(src, 10);
        let mut off = 14usize;
        for i in 0..MAX_PLAYERS {
            let mut p = Player::empty(i as u8);
            p.active = (src[off] & 1) != 0;
            p.joined = (src[off] & 2) != 0;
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
            p.alive = (p.flags & FLAG_ALIVE) != 0 && p.hp > 0;
            self.players[i] = p;
            off += 20;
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

    fn mk_state(seq: u16, x: f32, y: f32, z: f32, yaw: f32, pitch: f32, w: u8, ms: u32) -> [u8; 19] {
        let mut b = [0u8; 19];
        b[0] = OP_STATE;
        write_u16(&mut b, 1, seq);
        write_i16(&mut b, 3, quant_pos(x));
        write_i16(&mut b, 5, quant_pos(y));
        write_i16(&mut b, 7, quant_pos(z));
        write_i16(&mut b, 9, quant_ang(yaw));
        write_i16(&mut b, 11, quant_ang(pitch));
        b[13] = w;
        b[14] = FLAG_ALIVE;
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

    #[test]
    fn test_protocol_quant_roundtrip() {
        let px = 47.25f32;
        assert!((dequant_pos(quant_pos(px)) - px).abs() < 0.02);
        let ang = -1.57f32;
        assert!((dequant_ang(quant_ang(ang)) - ang).abs() < 0.002);
    }

    #[test]
    fn test_join_and_team_autobalance() {
        let mut r = Room::new();
        r.init(MODE_TDM, 0, 1000);
        let p0 = r.connect(1000) as u8;
        let p1 = r.connect(1000) as u8;
        assert_ne!(r.players[p0 as usize].team, r.players[p1 as usize].team);
        let mut buf = [0u8; 2048];
        {
            let mut ow = OutWriter::new(&mut buf);
            r.handle_message(p0, &mk_join(0, 1, b"MaxiDev"), 1010, &mut ow);
            assert!(ow.pos > 0);
        }
        assert_eq!(buf[0], TARGET_UNICAST);
        assert_eq!(buf[4], OP_WELCOME);
        {
            let mut ow = OutWriter::new(&mut buf);
            r.handle_message(p1, &mk_join(3, 7, b"Rival"), 1020, &mut ow);
        }
        assert_eq!(r.phase, PHASE_PLAYING);
    }

    #[test]
    fn test_speed_hack_clamped() {
        let mut r = Room::new();
        r.init(MODE_FFA, 0, 0);
        let p0 = r.connect(0) as u8;
        let mut buf = [0u8; 1024];
        let mut ow = OutWriter::new(&mut buf);
        r.handle_message(p0, &mk_join(0, 1, b"Runner"), 100, &mut ow);
        let start_x = r.players[p0 as usize].x;
        // Teleport +50m in 100ms
        r.handle_message(p0, &mk_state(1, start_x + 50.0, 0.0, 0.0, 0.0, 0.0, 0, 200), 200, &mut ow);
        assert!(r.players[p0 as usize].x - start_x < 5.0);
        assert!(r.players[p0 as usize].strikes >= 1);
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
    fn test_authoritative_headshot_kill_and_tdm_round() {
        let mut r = Room::new();
        r.init(MODE_TDM, 0, 0);
        let p0 = r.connect(0) as u8;
        let p1 = r.connect(0) as u8;
        let mut buf = [0u8; 2048];
        let mut ow = OutWriter::new(&mut buf);
        r.handle_message(p0, &mk_join(3, 1, b"Sniper"), 100, &mut ow);
        r.handle_message(p1, &mk_join(0, 1, b"Target"), 120, &mut ow);
        // Move them 10m apart
        r.players[p0 as usize].x = 0.0; r.players[p0 as usize].y = 0.0; r.players[p0 as usize].z = 0.0;
        r.players[p1 as usize].x = 10.0; r.players[p1 as usize].y = 0.0; r.players[p1 as usize].z = 0.0;
        // SR-90 headshot (92 * 2.15 = 198 -> instant kill!)
        r.handle_message(p0, &mk_hit(p1, 3, true, 10.0, 1), 1500, &mut ow);
        assert!(!r.players[p1 as usize].alive);
        assert_eq!(r.players[p0 as usize].kills, 1);
        assert_eq!(r.score_blue, 1);
        assert_eq!(r.phase, PHASE_ROUND_END);
    }

    #[test]
    fn test_ffa_respawn_allowed_tdm_denied() {
        let mut r = Room::new();
        r.init(MODE_FFA, 1, 0);
        let p0 = r.connect(0) as u8;
        r.players[p0 as usize].alive = false;
        r.players[p0 as usize].respawn_at_ms = 1000;
        let mut buf = [0u8; 512];
        let mut ow = OutWriter::new(&mut buf);
        r.handle_message(p0, &[OP_RESPAWN_REQ], 1500, &mut ow);
        assert!(r.players[p0 as usize].alive);

        r.init(MODE_TDM, 1, 0);
        let q0 = r.connect(0) as u8;
        r.players[q0 as usize].alive = false;
        let mut ow2 = OutWriter::new(&mut buf);
        r.handle_message(q0, &[OP_RESPAWN_REQ], 2000, &mut ow2);
        assert!(!r.players[q0 as usize].alive);
    }

    #[test]
    fn test_hibernation_export_import_roundtrip() {
        let mut r = Room::new();
        r.init(MODE_TDM, 4, 500);
        let p0 = r.connect(500) as u8;
        r.players[p0 as usize].kills = 7;
        r.players[p0 as usize].x = 12.34;
        r.score_blue = 3;
        r.score_red = 2;
        let mut snap = [0u8; 512];
        let len = r.export_state(&mut snap);
        assert!(len > 100);

        let mut r2 = Room::new();
        assert!(r2.import_state(&snap[..len]));
        assert_eq!(r2.map_id, 4);
        assert_eq!(r2.score_blue, 3);
        assert_eq!(r2.score_red, 2);
        assert_eq!(r2.players[p0 as usize].kills, 7);
        assert!((r2.players[p0 as usize].x - 12.34).abs() < 0.02);
    }

    #[test]
    fn test_chat_broadcast_and_cooldown() {
        let mut r = Room::new();
        r.init(MODE_TDM, 0, 1000);
        let p0 = r.connect(1000) as u8;
        let mut buf = [0u8; 512];
        {
            let mut ow = OutWriter::new(&mut buf);
            r.handle_message(p0, &mk_join(0, 1, b"MaxiDev"), 1010, &mut ow);
        }
        let msg = "Hola equipo, ¡vamos a sitio A!".as_bytes();
        let mut pkt = vec![OP_CHAT, msg.len() as u8];
        pkt.extend_from_slice(msg);
        let mut out_len = 0;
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
}
