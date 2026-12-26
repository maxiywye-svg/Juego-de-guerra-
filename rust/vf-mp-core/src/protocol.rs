//! Compact little-endian binary wire protocol shared with src-ts/net_mp.ts.
//! Designed for Cloudflare Workers Free Tier (20:1 incoming WS billing, tiny frames).

// Client -> Server opcodes
pub const OP_JOIN: u8 = 0x01;
pub const OP_STATE: u8 = 0x02;
pub const OP_HIT_CLAIM: u8 = 0x03;
pub const OP_RESPAWN_REQ: u8 = 0x04;
pub const OP_PING: u8 = 0x05;
pub const OP_LOADOUT: u8 = 0x06;
pub const OP_CHAT: u8 = 0x07;

// Server -> Client opcodes
pub const OP_WELCOME: u8 = 0x81;
pub const OP_SNAPSHOT: u8 = 0x82;
pub const OP_DAMAGE: u8 = 0x83;
pub const OP_KILL: u8 = 0x84;
pub const OP_PLAYER_EVENT: u8 = 0x85;
pub const OP_ROUND_STATE: u8 = 0x86;
pub const OP_PONG: u8 = 0x87;
pub const OP_ERROR: u8 = 0x88;
pub const OP_CHAT_MSG: u8 = 0x89;
pub const OP_PLAYER_INFO: u8 = 0x8A;

pub const MAX_CHAT_LEN: usize = 96;
pub const TEAM_SPECTATOR: u8 = 255;

// Player event kinds
pub const EV_JOINED: u8 = 1;
pub const EV_LEFT: u8 = 2;
pub const EV_RESPAWN: u8 = 3;
pub const EV_DOWNED: u8 = 4;

// Error codes
pub const ERR_RATE_LIMITED: u8 = 1;
pub const ERR_BAD_PACKET: u8 = 2;
pub const ERR_ROOM_FULL: u8 = 3;
pub const ERR_INVALID_ACTION: u8 = 4;
pub const ERR_ROOM_EMPTY: u8 = 5;

// Player flag bits (u8)
pub const FLAG_ALIVE: u8 = 1 << 0;
pub const FLAG_CROUCH: u8 = 1 << 1;
pub const FLAG_SLIDE: u8 = 1 << 2;
pub const FLAG_ADS: u8 = 1 << 3;
pub const FLAG_FIRING: u8 = 1 << 4;
pub const FLAG_DOWNED: u8 = 1 << 5;
pub const FLAG_JUMP: u8 = 1 << 6;

pub const MAX_NAME_LEN: usize = 16;

#[inline]
pub fn quant_pos(v: f32) -> i16 {
    if !v.is_finite() {
        return 0;
    }
    let cm = (v * 100.0).round();
    if cm < -32767.0 { -32767 }
    else if cm > 32767.0 { 32767 }
    else { cm as i16 }
}

#[inline]
pub fn dequant_pos(v: i16) -> f32 {
    (v as f32) * 0.01
}

#[inline]
pub fn quant_ang(rad: f32) -> i16 {
    if !rad.is_finite() {
        return 0;
    }
    let mrad = (rad * 1000.0).round();
    if mrad < -32767.0 { -32767 }
    else if mrad > 32767.0 { 32767 }
    else { mrad as i16 }
}

#[inline]
pub fn dequant_ang(v: i16) -> f32 {
    (v as f32) * 0.001
}

#[inline]
pub fn read_u16(b: &[u8], off: usize) -> u16 {
    u16::from_le_bytes([b[off], b[off + 1]])
}

#[inline]
pub fn read_i16(b: &[u8], off: usize) -> i16 {
    i16::from_le_bytes([b[off], b[off + 1]])
}

#[inline]
pub fn read_u32(b: &[u8], off: usize) -> u32 {
    u32::from_le_bytes([b[off], b[off + 1], b[off + 2], b[off + 3]])
}

#[inline]
pub fn write_u16(out: &mut [u8], off: usize, v: u16) {
    let bytes = v.to_le_bytes();
    out[off] = bytes[0];
    out[off + 1] = bytes[1];
}

#[inline]
pub fn write_i16(out: &mut [u8], off: usize, v: i16) {
    let bytes = v.to_le_bytes();
    out[off] = bytes[0];
    out[off + 1] = bytes[1];
}

#[inline]
pub fn write_u32(out: &mut [u8], off: usize, v: u32) {
    let bytes = v.to_le_bytes();
    out[off] = bytes[0];
    out[off + 1] = bytes[1];
    out[off + 2] = bytes[2];
    out[off + 3] = bytes[3];
}

#[derive(Clone, Copy, Debug)]
pub struct C2SJoin {
    pub weapon_primary: u8,
    pub weapon_secondary: u8,
    pub skin_id: u8,
    pub name_len: usize,
    pub name: [u8; MAX_NAME_LEN],
}

#[derive(Clone, Copy, Debug)]
pub struct C2SState {
    pub seq: u16,
    pub x: f32,
    pub y: f32,
    pub z: f32,
    pub yaw: f32,
    pub pitch: f32,
    pub weapon_id: u8,
    pub flags: u8,
    pub client_ms: u32,
}

#[derive(Clone, Copy, Debug)]
pub struct C2SHitClaim {
    pub target_id: u8,
    pub weapon_id: u8,
    pub is_headshot: bool,
    pub dist_m: f32,
    pub seq: u16,
}

#[derive(Clone, Copy, Debug)]
pub struct C2SLoadout {
    pub primary: u8,
    pub secondary: u8,
    pub skin_id: u8,
    pub grenade_type: u8,
}

pub fn decode_join(b: &[u8]) -> Option<C2SJoin> {
    if b.len() < 5 || b[0] != OP_JOIN {
        return None;
    }
    let weapon_primary = b[1].min(8);
    let weapon_secondary = b[2].min(8);
    let skin_id = b[3];
    let nlen = (b[4] as usize).min(MAX_NAME_LEN);
    if b.len() < 5 + nlen {
        return None;
    }
    let mut name = [0u8; MAX_NAME_LEN];
    let mut clean_len = 0usize;
    let raw_slice = &b[5..5 + nlen];
    if let Ok(s) = core::str::from_utf8(raw_slice) {
        for ch in s.chars() {
            let code = ch as u32;
            // Allow ASCII printable and Latin-1 Supplement (accents/ñ), block control chars and emojis
            let safe = (0x20..=0x7E).contains(&code) || (0xC0..=0xFF).contains(&code);
            if !safe {
                continue;
            }
            let mut tmp = [0u8; 4];
            let enc = ch.encode_utf8(&mut tmp).as_bytes();
            if clean_len + enc.len() > MAX_NAME_LEN {
                break;
            }
            name[clean_len..clean_len + enc.len()].copy_from_slice(enc);
            clean_len += enc.len();
        }
    } else {
        for &ch in raw_slice {
            if (0x20..=0x7E).contains(&ch) && clean_len < MAX_NAME_LEN {
                name[clean_len] = ch;
                clean_len += 1;
            }
        }
    }
    // Trim leading/trailing spaces
    let mut trimmed_len = clean_len;
    let mut trimmed_buf = name;
    if let Ok(trimmed_str) = core::str::from_utf8(&name[..clean_len]) {
        let t = trimmed_str.trim();
        let tb = t.as_bytes();
        let mut tbuf = [0u8; MAX_NAME_LEN];
        tbuf[..tb.len()].copy_from_slice(tb);
        trimmed_buf = tbuf;
        trimmed_len = tb.len();
    }
    name = trimmed_buf;
    clean_len = trimmed_len;
    if clean_len == 0 {
        let fallback = b"OPERADOR";
        for (i, ch) in fallback.iter().enumerate() {
            name[i] = *ch;
        }
        clean_len = fallback.len();
    }
    Some(C2SJoin { weapon_primary, weapon_secondary, skin_id, name_len: clean_len, name })
}

pub fn decode_state(b: &[u8]) -> Option<C2SState> {
    // [op:1, seq:2, x:2, y:2, z:2, yaw:2, pitch:2, weapon:1, flags:1, client_ms:4] = 19 bytes min (accept 21 w/ reserved)
    if b.len() < 19 || b[0] != OP_STATE {
        return None;
    }
    Some(C2SState {
        seq: read_u16(b, 1),
        x: dequant_pos(read_i16(b, 3)),
        y: dequant_pos(read_i16(b, 5)),
        z: dequant_pos(read_i16(b, 7)),
        yaw: dequant_ang(read_i16(b, 9)),
        pitch: dequant_ang(read_i16(b, 11)),
        weapon_id: b[13].min(8),
        flags: b[14],
        client_ms: read_u32(b, 15),
    })
}

pub fn decode_hit_claim(b: &[u8]) -> Option<C2SHitClaim> {
    // [op:1, target_id:1, weapon_id:1, headshot:1, dist_cm:2, seq:2] = 8 bytes
    if b.len() < 8 || b[0] != OP_HIT_CLAIM {
        return None;
    }
    Some(C2SHitClaim {
        target_id: b[1],
        weapon_id: b[2].min(8),
        is_headshot: b[3] != 0,
        dist_m: (read_u16(b, 4) as f32) * 0.01,
        seq: read_u16(b, 6),
    })
}

pub fn decode_ping(b: &[u8]) -> Option<u32> {
    if b.len() < 5 || b[0] != OP_PING {
        return None;
    }
    Some(read_u32(b, 1))
}

pub fn decode_loadout(b: &[u8]) -> Option<C2SLoadout> {
    if b.len() < 5 || b[0] != OP_LOADOUT {
        return None;
    }
    Some(C2SLoadout {
        primary: b[1].min(8),
        secondary: b[2].min(8),
        skin_id: b[3],
        grenade_type: b[4].min(2),
    })
}

/// Decodes C2S_CHAT `[op:1, len:1, utf8_bytes...]` preserving UTF-8 accents and stripping control chars.
pub fn decode_chat(b: &[u8]) -> Option<(usize, [u8; MAX_CHAT_LEN])> {
    if b.len() < 3 || b[0] != OP_CHAT {
        return None;
    }
    let raw_len = (b[1] as usize).min(MAX_CHAT_LEN);
    if raw_len == 0 || b.len() < 2 + raw_len {
        return None;
    }
    let slice = &b[2..2 + raw_len];
    let text = core::str::from_utf8(slice).ok()?;
    let mut out = [0u8; MAX_CHAT_LEN];
    let mut len = 0usize;
    for ch in text.chars() {
        let code = ch as u32;
        // Strip ASCII control characters (and DEL) while keeping printable UTF-8
        if code < 0x20 || code == 0x7F {
            continue;
        }
        let mut tmp = [0u8; 4];
        let enc = ch.encode_utf8(&mut tmp).as_bytes();
        if len + enc.len() > MAX_CHAT_LEN {
            break;
        }
        out[len..len + enc.len()].copy_from_slice(enc);
        len += enc.len();
    }
    let trimmed = core::str::from_utf8(&out[..len]).ok()?.trim();
    if trimmed.is_empty() {
        return None;
    }
    let tbytes = trimmed.as_bytes();
    let mut final_buf = [0u8; MAX_CHAT_LEN];
    let flen = tbytes.len().min(MAX_CHAT_LEN);
    final_buf[..flen].copy_from_slice(&tbytes[..flen]);
    Some((flen, final_buf))
}
