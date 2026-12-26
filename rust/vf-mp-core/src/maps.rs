//! Map bounds and deterministic spawn points matching src/map.js and src/maps_pack_data.js (11 maps).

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

const PI: f32 = core::f32::consts::PI;

/// Exact team spawn coordinates (x, y, z, yaw_rad) synchronized with `src/map.js` and `src/maps_pack_data.js`.
pub fn pick_spawn(map_id: u8, team: u8, slot: u8) -> (f32, f32, f32, f32) {
    let s = (slot as usize) % 4;
    let is_blue = team == 0;
    match map_id {
        // 0: de_polvo
        0 => {
            if is_blue {
                const BLUE: [(f32, f32, f32, f32); 4] = [
                    (-5.5, 0.0, -57.0, PI),
                    (-2.8, 0.0, -55.5, PI),
                    ( 0.0, 0.0, -57.0, PI),
                    ( 2.8, 0.0, -55.5, PI),
                ];
                BLUE[s]
            } else {
                const RED: [(f32, f32, f32, f32); 4] = [
                    (-8.0, 4.0, 64.2, 0.0),
                    (-4.0, 4.0, 65.0, 0.0),
                    ( 0.0, 4.0, 64.2, 0.0),
                    ( 4.0, 4.0, 65.0, 0.0),
                ];
                RED[s]
            }
        }
        // 1: de_helado
        1 => {
            if is_blue {
                const BLUE: [(f32, f32, f32, f32); 4] = [
                    (-4.5, 0.0, -45.0, PI),
                    (-2.0, 0.0, -47.0, PI),
                    ( 0.0, 0.0, -45.0, PI),
                    ( 2.5, 0.0, -47.0, PI),
                ];
                BLUE[s]
            } else {
                const RED: [(f32, f32, f32, f32); 4] = [
                    (-5.0, 0.0, 48.0, 0.0),
                    (-2.5, 0.0, 50.0, 0.0),
                    ( 2.2, 0.0, 48.0, 0.0),
                    ( 2.5, 0.0, 50.0, 0.0),
                ];
                RED[s]
            }
        }
        // 2: de_fabrica
        2 => {
            if is_blue {
                const BLUE: [(f32, f32, f32, f32); 4] = [
                    (-4.5, 0.0, -45.0, PI),
                    (-2.0, 0.0, -47.0, PI),
                    ( 0.0, 0.0, -45.0, PI),
                    ( 2.5, 0.0, -47.0, PI),
                ];
                BLUE[s]
            } else {
                const RED: [(f32, f32, f32, f32); 4] = [
                    (-5.0, 0.0, 46.0, 0.0),
                    (-2.5, 0.0, 48.0, 0.0),
                    ( 0.0, 0.0, 46.0, 0.0),
                    ( 2.5, 0.0, 48.0, 0.0),
                ];
                RED[s]
            }
        }
        // 3: de_templo
        3 => {
            if is_blue {
                const BLUE: [(f32, f32, f32, f32); 4] = [
                    (-4.5, 0.0, -50.0, PI),
                    (-2.0, 0.0, -51.5, PI),
                    ( 0.0, 0.0, -50.0, PI),
                    ( 2.5, 0.0, -51.5, PI),
                ];
                BLUE[s]
            } else {
                const RED: [(f32, f32, f32, f32); 4] = [
                    (-5.0, 0.0, 48.0, 0.0),
                    (-2.5, 0.0, 50.0, 0.0),
                    ( 0.0, 0.0, 48.0, 0.0),
                    ( 2.5, 0.0, 50.0, 0.0),
                ];
                RED[s]
            }
        }
        // 4: de_neblina, 6: de_oasis, 7: de_bunker
        4 | 6 | 7 => {
            if is_blue {
                const BLUE: [(f32, f32, f32, f32); 4] = [
                    ( 0.0, 0.0, -50.0, PI),
                    (-3.0, 0.0, -51.5, PI),
                    ( 3.0, 0.0, -51.5, PI),
                    (-3.0, 0.0, -48.0, PI),
                ];
                BLUE[s]
            } else {
                const RED: [(f32, f32, f32, f32); 4] = [
                    ( 0.0, 0.0, 50.0, 0.0),
                    (-3.0, 0.0, 51.5, 0.0),
                    ( 3.0, 0.0, 51.5, 0.0),
                    (-3.0, 0.0, 48.0, 0.0),
                ];
                RED[s]
            }
        }
        // 5: de_puerto
        5 => {
            if is_blue {
                const BLUE: [(f32, f32, f32, f32); 4] = [
                    (22.0, 0.0, -38.0, PI),
                    (19.0, 0.0, -39.5, PI),
                    (25.0, 0.0, -39.5, PI),
                    (19.0, 0.0, -36.0, PI),
                ];
                BLUE[s]
            } else {
                const RED: [(f32, f32, f32, f32); 4] = [
                    (-22.0, 0.0, 38.0, 0.0),
                    (-25.0, 0.0, 39.5, 0.0),
                    (-19.0, 0.0, 39.5, 0.0),
                    (-25.0, 0.0, 36.0, 0.0),
                ];
                RED[s]
            }
        }
        // 8: de_mercado
        8 => {
            if is_blue {
                const BLUE: [(f32, f32, f32, f32); 4] = [
                    ( 0.0, 0.0, -40.0, PI),
                    (-3.0, 0.0, -41.5, PI),
                    ( 3.0, 0.0, -41.5, PI),
                    (-3.0, 0.0, -38.0, PI),
                ];
                BLUE[s]
            } else {
                const RED: [(f32, f32, f32, f32); 4] = [
                    ( 0.0, 0.0, 48.0, 0.0),
                    (-3.0, 0.0, 49.5, 0.0),
                    ( 3.0, 0.0, 49.5, 0.0),
                    (-3.0, 0.0, 46.0, 0.0),
                ];
                RED[s]
            }
        }
        // 9: de_estadio
        9 => {
            if is_blue {
                const BLUE: [(f32, f32, f32, f32); 4] = [
                    ( 0.0, 0.0, -52.0, PI),
                    (-3.0, 0.0, -53.5, PI),
                    ( 3.0, 0.0, -53.5, PI),
                    (-3.0, 0.0, -50.0, PI),
                ];
                BLUE[s]
            } else {
                const RED: [(f32, f32, f32, f32); 4] = [
                    ( 0.0, 0.0, 52.0, 0.0),
                    (-3.0, 0.0, 53.5, 0.0),
                    ( 3.0, 0.0, 53.5, 0.0),
                    (-3.0, 0.0, 50.0, 0.0),
                ];
                RED[s]
            }
        }
        // 10: de_volcan
        10 => {
            if is_blue {
                const BLUE: [(f32, f32, f32, f32); 4] = [
                    (24.0, 0.0, -52.0, PI),
                    (21.0, 0.0, -53.5, PI),
                    (27.0, 0.0, -53.5, PI),
                    (21.0, 0.0, -50.0, PI),
                ];
                BLUE[s]
            } else {
                const RED: [(f32, f32, f32, f32); 4] = [
                    (-24.0, 0.0, 52.0, 0.0),
                    (-27.0, 0.0, 53.5, 0.0),
                    (-21.0, 0.0, 53.5, 0.0),
                    (-27.0, 0.0, 50.0, 0.0),
                ];
                RED[s]
            }
        }
        _ => {
            let b = get_bounds(map_id);
            let off_x = ((s as f32) - 1.5) * 3.0;
            if is_blue { (off_x, 0.0, b.min_z + 10.0, PI) }
            else { (off_x, 0.0, b.max_z - 10.0, 0.0) }
        }
    }
}
