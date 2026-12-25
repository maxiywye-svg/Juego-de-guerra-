//! Server-authoritative movement, rate-limit, and weapon hit validation.

pub const WEAPON_COUNT: usize = 9;

#[derive(Clone, Copy, Debug)]
pub struct WeaponSpec {
    pub damage: u16,
    pub headshot_mul_x100: u16,
    pub min_fire_ms: u32,
    pub pellets: u8,
    pub max_range_m: f32,
}

/// Synchronized with `WEAPON_SPECS` in `src/weapons.js`.
/// 0: VX-47, 1: M8, 2: K9, 3: SR-90, 4: M249, 5: MK14, 6: Vector, 7: G18, 8: SCAR-H
pub const WEAPON_SPECS: [WeaponSpec; WEAPON_COUNT] = [
    WeaponSpec { damage: 26, headshot_mul_x100: 200, min_fire_ms: 85,  pellets: 1, max_range_m: 140.0 },
    WeaponSpec { damage: 16, headshot_mul_x100: 160, min_fire_ms: 600, pellets: 7, max_range_m: 42.0  },
    WeaponSpec { damage: 18, headshot_mul_x100: 185, min_fire_ms: 56,  pellets: 1, max_range_m: 90.0  },
    WeaponSpec { damage: 92, headshot_mul_x100: 215, min_fire_ms: 950, pellets: 1, max_range_m: 200.0 },
    WeaponSpec { damage: 24, headshot_mul_x100: 185, min_fire_ms: 72,  pellets: 1, max_range_m: 130.0 },
    WeaponSpec { damage: 54, headshot_mul_x100: 210, min_fire_ms: 200, pellets: 1, max_range_m: 170.0 },
    WeaponSpec { damage: 15, headshot_mul_x100: 175, min_fire_ms: 42,  pellets: 1, max_range_m: 75.0  },
    WeaponSpec { damage: 17, headshot_mul_x100: 190, min_fire_ms: 54,  pellets: 1, max_range_m: 70.0  },
    WeaponSpec { damage: 34, headshot_mul_x100: 205, min_fire_ms: 110, pellets: 1, max_range_m: 155.0 },
];

/// Token-bucket rate limit calibrated for Cloudflare Free Tier (15 Hz state + bursts).
pub const MAX_PKTS_PER_SEC: f32 = 24.0;
pub const MAX_BURST_TOKENS: f32 = 30.0;
/// Max horizontal speed including slide/super-jump jitter margin (m/s).
pub const MAX_HORIZ_SPEED: f32 = 13.5;
pub const MAX_MOVE_GRACE_M: f32 = 1.8;

#[derive(Clone, Copy, Debug)]
pub struct RateBucket {
    pub tokens: f32,
    pub last_ms: u32,
}

impl RateBucket {
    pub fn new(now_ms: u32) -> Self {
        Self { tokens: MAX_BURST_TOKENS, last_ms: now_ms }
    }

    pub fn allow(&mut self, now_ms: u32) -> bool {
        let elapsed_ms = now_ms.wrapping_sub(self.last_ms).min(5000);
        self.last_ms = now_ms;
        let refill = (elapsed_ms as f32 * 0.001) * MAX_PKTS_PER_SEC;
        self.tokens = (self.tokens + refill).min(MAX_BURST_TOKENS);
        if self.tokens >= 1.0 {
            self.tokens -= 1.0;
            true
        } else {
            false
        }
    }
}

pub fn get_weapon(weapon_id: u8) -> WeaponSpec {
    let idx = (weapon_id as usize).min(WEAPON_COUNT - 1);
    WEAPON_SPECS[idx]
}

/// Validate horizontal delta; if speed hack / teleport detected, clamp step along vector.
pub fn validate_movement(
    prev_x: f32,
    prev_z: f32,
    next_x: f32,
    next_z: f32,
    dt_ms: u32,
) -> (f32, f32, bool) {
    let dt_s = (dt_ms.clamp(16, 1500) as f32) * 0.001;
    let dx = next_x - prev_x;
    let dz = next_z - prev_z;
    let dist_sq = dx * dx + dz * dz;
    let max_dist = MAX_HORIZ_SPEED * dt_s + MAX_MOVE_GRACE_M;
    if dist_sq <= max_dist * max_dist {
        (next_x, next_z, false)
    } else {
        let dist = dist_sq.sqrt().max(0.001);
        let scale = max_dist / dist;
        (prev_x + dx * scale, prev_z + dz * scale, true)
    }
}

/// Compute authoritative damage (ignoring any client-claimed damage values).
/// Returns `Some(damage)` when fire rate and distance pass server validation.
pub fn validate_hit(
    weapon_id: u8,
    is_headshot: bool,
    claimed_dist_m: f32,
    server_dist_m: f32,
    since_last_shot_ms: u32,
    shotgun_hit_count: u8,
) -> Option<u16> {
    let spec = get_weapon(weapon_id);
    // Allow 15% jitter tolerance for mobile networks
    let min_ms = (spec.min_fire_ms as f32 * 0.85) as u32;
    if spec.pellets == 1 && since_last_shot_ms < min_ms {
        return None;
    }
    if server_dist_m > spec.max_range_m + 3.0 {
        return None;
    }
    if (claimed_dist_m - server_dist_m).abs() > 8.5 {
        return None;
    }
    // Shotgun can land multiple pellets inside one burst window up to spec.pellets
    if spec.pellets > 1 && shotgun_hit_count >= spec.pellets {
        return None;
    }

    let mut dmg = spec.damage as f32;
    // Gentle distance falloff for long shots (except sniper SR-90)
    if weapon_id != 3 && server_dist_m > 38.0 {
        let factor = (1.0 - (server_dist_m - 38.0) / (spec.max_range_m * 1.4)).max(0.55);
        dmg *= factor;
    }
    if is_headshot {
        dmg *= (spec.headshot_mul_x100 as f32) * 0.01;
    }
    Some(dmg.round().clamp(1.0, 220.0) as u16)
}
