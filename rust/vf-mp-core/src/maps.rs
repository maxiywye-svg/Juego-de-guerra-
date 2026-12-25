//! Map bounds and deterministic spawn points matching src/map.js (11 maps).

pub const MAP_COUNT: u8 = 11;
pub const PLAYER_RADIUS: f32 = 0.42;
pub const MIN_Y: f32 = 0.0;
pub const MAX_Y: f32 = 28.0;

#[derive(Clone, Copy, Debug)]
pub struct MapBounds {
    pub id: u8,
    pub min_x: f32,
    pub max_x: f32,
    pub min_z: f32,
    pub max_z: f32,
}

/// Exact playable bounds synchronized with `src/map.js` / `src/maps_pack_data.js`.
/// 0: de_polvo, 1: de_helado, 2: de_fabrica, 3: de_templo,
/// 4: de_neblina, 5: de_puerto, 6: de_oasis, 7: de_bunker,
/// 8: de_mercado, 9: de_estadio, 10: de_volcan
pub const MAP_BOUNDS: [MapBounds; MAP_COUNT as usize] = [
    MapBounds { id: 0,  min_x: -62.5, max_x: 62.5, min_z: -61.5, max_z: 66.2 },
    MapBounds { id: 1,  min_x: -58.2, max_x: 58.2, min_z: -58.2, max_z: 58.2 },
    MapBounds { id: 2,  min_x: -58.2, max_x: 58.2, min_z: -58.2, max_z: 58.2 },
    MapBounds { id: 3,  min_x: -58.2, max_x: 58.2, min_z: -58.2, max_z: 58.2 },
    MapBounds { id: 4,  min_x: -58.2, max_x: 58.2, min_z: -58.2, max_z: 58.2 },
    MapBounds { id: 5,  min_x: -58.2, max_x: 58.2, min_z: -58.2, max_z: 58.2 },
    MapBounds { id: 6,  min_x: -58.2, max_x: 58.2, min_z: -58.2, max_z: 58.2 },
    MapBounds { id: 7,  min_x: -58.2, max_x: 58.2, min_z: -58.2, max_z: 58.2 },
    MapBounds { id: 8,  min_x: -58.2, max_x: 58.2, min_z: -58.2, max_z: 58.2 },
    MapBounds { id: 9,  min_x: -58.2, max_x: 58.2, min_z: -58.2, max_z: 58.2 },
    MapBounds { id: 10, min_x: -58.2, max_x: 58.2, min_z: -58.2, max_z: 58.2 },
];

pub fn get_bounds(map_id: u8) -> MapBounds {
    let idx = if map_id < MAP_COUNT { map_id as usize } else { 0 };
    MAP_BOUNDS[idx]
}

pub fn clamp_to_map(map_id: u8, x: f32, y: f32, z: f32) -> (f32, f32, f32, bool) {
    let b = get_bounds(map_id);
    let lx = b.min_x + PLAYER_RADIUS;
    let hx = b.max_x - PLAYER_RADIUS;
    let lz = b.min_z + PLAYER_RADIUS;
    let hz = b.max_z - PLAYER_RADIUS;

    let mut cx = if x.is_finite() { x } else { 0.0 };
    let mut cy = if y.is_finite() { y } else { 0.0 };
    let mut cz = if z.is_finite() { z } else { 0.0 };

    let mut clamped = false;
    if cx < lx { cx = lx; clamped = true; }
    else if cx > hx { cx = hx; clamped = true; }
    if cz < lz { cz = lz; clamped = true; }
    else if cz > hz { cz = hz; clamped = true; }
    if cy < MIN_Y { cy = MIN_Y; clamped = true; }
    else if cy > MAX_Y { cy = MAX_Y; clamped = true; }

    (cx, cy, cz, clamped)
}

/// Deterministic safe spawn coordinates (x, y, z, yaw_rad) per team & slot.
pub fn pick_spawn(map_id: u8, team: u8, slot: u8) -> (f32, f32, f32, f32) {
    let s = (slot % 4) as f32;
    let off_x = (s - 1.5) * 3.0;
    let b = get_bounds(map_id);
    if map_id == 0 {
        // de_polvo exact team zones
        if team == 0 {
            // Blue / CT
            (off_x, 0.0, -56.5 + (slot % 2) as f32 * 1.2, core::f32::consts::PI)
        } else {
            // Red / T
            (off_x * 1.2, 4.0, 64.2 - (slot % 2) as f32 * 0.6, 0.0)
        }
    } else if team == 0 {
        let z = b.min_z + 10.0;
        (off_x, 0.0, z, core::f32::consts::PI)
    } else {
        let z = b.max_z - 10.0;
        (off_x, 0.0, z, 0.0)
    }
}
