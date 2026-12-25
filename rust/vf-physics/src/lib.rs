//! Vanguard Field V7.2 — Zero-GC Rust/WASM AABB physics & raycast core.
//! Fixed-capacity buffers keep runtime allocations strictly at zero.

const MAX_BOXES: usize = 2048;
const BOX_STRIDE: usize = 6; // minX, maxX, minY, maxY, minZ, maxZ

static mut BOX_BUF: [f32; MAX_BOXES * BOX_STRIDE] = [0.0; MAX_BOXES * BOX_STRIDE];
static mut OUT_BUF: [f32; 8] = [0.0; 8];
static mut BOX_COUNT: usize = 0;

#[no_mangle]
pub extern "C" fn get_box_buf_ptr() -> *mut f32 {
    unsafe { core::ptr::addr_of_mut!(BOX_BUF).cast::<f32>() }
}

#[no_mangle]
pub extern "C" fn get_out_buf_ptr() -> *mut f32 {
    unsafe { core::ptr::addr_of_mut!(OUT_BUF).cast::<f32>() }
}

#[no_mangle]
pub extern "C" fn get_max_boxes() -> u32 {
    MAX_BOXES as u32
}

#[no_mangle]
pub extern "C" fn set_box_count(n: u32) {
    let clamped = (n as usize).min(MAX_BOXES);
    unsafe {
        BOX_COUNT = clamped;
    }
}

/// 4-pass cylinder-vs-AABB resolution with per-pass strict boundary clamping
/// so corner pushes can never eject players or bots outside the sealed map.
#[no_mangle]
pub extern "C" fn resolve_solid_collisions(
    mut px: f32,
    py: f32,
    mut pz: f32,
    mut vx: f32,
    mut vz: f32,
    radius: f32,
    half_height: f32,
    step_height: f32,
    min_x: f32,
    max_x: f32,
    min_z: f32,
    max_z: f32,
    use_bounds: i32,
) -> i32 {
    let r_sq = radius * radius;
    let body_bottom = py - half_height;
    let body_top = py + half_height;
    let mut collided = 0i32;

    unsafe {
        let count = BOX_COUNT;
        let boxes = &*core::ptr::addr_of!(BOX_BUF);

        for _pass in 0..4 {
            let mut hit_pass = false;
            for i in 0..count {
                let base = i * BOX_STRIDE;
                let b_min_x = boxes[base];
                let b_max_x = boxes[base + 1];
                let b_min_y = boxes[base + 2];
                let b_max_y = boxes[base + 3];
                let b_min_z = boxes[base + 4];
                let b_max_z = boxes[base + 5];

                if body_top <= b_min_y + 0.08 || body_bottom >= b_max_y - step_height {
                    continue;
                }

                let cx = if px < b_min_x {
                    b_min_x
                } else if px > b_max_x {
                    b_max_x
                } else {
                    px
                };
                let cz = if pz < b_min_z {
                    b_min_z
                } else if pz > b_max_z {
                    b_max_z
                } else {
                    pz
                };

                let dx = px - cx;
                let dz = pz - cz;
                let dist_sq = dx * dx + dz * dz;
                if dist_sq >= r_sq {
                    continue;
                }

                let (nx, nz, pen) = if dist_sq > 1e-8 {
                    let dist = dist_sq.sqrt();
                    (dx / dist, dz / dist, radius - dist)
                } else {
                    let d_l = px - b_min_x;
                    let d_r = b_max_x - px;
                    let d_f = pz - b_min_z;
                    let d_b = b_max_z - pz;
                    let m = d_l.min(d_r).min(d_f.min(d_b));
                    if m == d_l {
                        (-1.0, 0.0, d_l + radius)
                    } else if m == d_r {
                        (1.0, 0.0, d_r + radius)
                    } else if m == d_f {
                        (0.0, -1.0, d_f + radius)
                    } else {
                        (0.0, 1.0, d_b + radius)
                    }
                };

                px += nx * (pen + 0.001);
                pz += nz * (pen + 0.001);
                let vn = vx * nx + vz * nz;
                if vn < 0.0 {
                    vx -= vn * nx;
                    vz -= vn * nz;
                }
                hit_pass = true;
                collided = 1;
            }

            if use_bounds != 0 {
                let lim_min_x = min_x + radius;
                let lim_max_x = max_x - radius;
                let lim_min_z = min_z + radius;
                let lim_max_z = max_z - radius;
                if px > lim_max_x {
                    px = lim_max_x;
                    if vx > 0.0 {
                        vx = 0.0;
                    }
                    collided = 1;
                } else if px < lim_min_x {
                    px = lim_min_x;
                    if vx < 0.0 {
                        vx = 0.0;
                    }
                    collided = 1;
                }
                if pz > lim_max_z {
                    pz = lim_max_z;
                    if vz > 0.0 {
                        vz = 0.0;
                    }
                    collided = 1;
                } else if pz < lim_min_z {
                    pz = lim_min_z;
                    if vz < 0.0 {
                        vz = 0.0;
                    }
                    collided = 1;
                }
            }

            if !hit_pass {
                break;
            }
        }

        let out = &mut *core::ptr::addr_of_mut!(OUT_BUF);
        out[0] = px;
        out[1] = pz;
        out[2] = vx;
        out[3] = vz;
        out[4] = collided as f32;
    }

    collided
}

/// Slab AABB raycast over all loaded solid boxes.
#[no_mangle]
pub extern "C" fn ray_solid_boxes_dist(
    ox: f32,
    oy: f32,
    oz: f32,
    dx: f32,
    dy: f32,
    dz: f32,
    max_dist: f32,
) -> f32 {
    let mut closest = max_dist;
    let eps = 1e-8f32;

    unsafe {
        let count = BOX_COUNT;
        let boxes = &*core::ptr::addr_of!(BOX_BUF);

        for i in 0..count {
            let base = i * BOX_STRIDE;
            let b_min_x = boxes[base];
            let b_max_x = boxes[base + 1];
            let b_min_y = boxes[base + 2];
            let b_max_y = boxes[base + 3];
            let b_min_z = boxes[base + 4];
            let b_max_z = boxes[base + 5];

            let mut tmin = 0.0f32;
            let mut tmax = closest;

            if dx.abs() < eps {
                if ox < b_min_x || ox > b_max_x {
                    continue;
                }
            } else {
                let inv = 1.0 / dx;
                let mut t1 = (b_min_x - ox) * inv;
                let mut t2 = (b_max_x - ox) * inv;
                if t1 > t2 {
                    core::mem::swap(&mut t1, &mut t2);
                }
                if t1 > tmin {
                    tmin = t1;
                }
                if t2 < tmax {
                    tmax = t2;
                }
                if tmin > tmax {
                    continue;
                }
            }

            if dy.abs() < eps {
                if oy < b_min_y || oy > b_max_y {
                    continue;
                }
            } else {
                let inv = 1.0 / dy;
                let mut t1 = (b_min_y - oy) * inv;
                let mut t2 = (b_max_y - oy) * inv;
                if t1 > t2 {
                    core::mem::swap(&mut t1, &mut t2);
                }
                if t1 > tmin {
                    tmin = t1;
                }
                if t2 < tmax {
                    tmax = t2;
                }
                if tmin > tmax {
                    continue;
                }
            }

            if dz.abs() < eps {
                if oz < b_min_z || oz > b_max_z {
                    continue;
                }
            } else {
                let inv = 1.0 / dz;
                let mut t1 = (b_min_z - oz) * inv;
                let mut t2 = (b_max_z - oz) * inv;
                if t1 > t2 {
                    core::mem::swap(&mut t1, &mut t2);
                }
                if t1 > tmin {
                    tmin = t1;
                }
                if t2 < tmax {
                    tmax = t2;
                }
                if tmin > tmax {
                    continue;
                }
            }

            if tmin >= 0.0 && tmin < closest {
                closest = tmin;
            }
        }
    }

    closest
}

/// 3-ray waist-height corridor clearance check (center + +/-shoulder_half).
#[no_mangle]
pub extern "C" fn ray_walk_width_clear(
    ox: f32,
    gy: f32,
    oz: f32,
    tx: f32,
    tz: f32,
    shoulder_half: f32,
) -> i32 {
    let dx = tx - ox;
    let dz = tz - oz;
    let dist = (dx * dx + dz * dz).sqrt();
    if dist < 0.25 {
        return 1;
    }
    let inv = 1.0 / dist;
    let nx = dx * inv;
    let nz = dz * inv;
    let px = -nz;
    let pz = nx;
    let ray_y = gy + 0.65;
    let max_d = dist - 0.32;
    if max_d <= 0.05 {
        return 1;
    }

    if ray_solid_boxes_dist(ox, ray_y, oz, nx, 0.0, nz, max_d) < max_d {
        return 0;
    }
    if ray_solid_boxes_dist(
        ox + px * shoulder_half,
        ray_y,
        oz + pz * shoulder_half,
        nx,
        0.0,
        nz,
        max_d,
    ) < max_d
    {
        return 0;
    }
    if ray_solid_boxes_dist(
        ox - px * shoulder_half,
        ray_y,
        oz - pz * shoulder_half,
        nx,
        0.0,
        nz,
        max_d,
    ) < max_d
    {
        return 0;
    }
    1
}
