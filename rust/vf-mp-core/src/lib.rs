//! Vanguard Field Multiplayer Core — Pure Rust WASM module for Cloudflare Durable Objects.
//! Zero external crates, fixed static buffers (no per-tick heap allocation).

pub mod anticheat;
pub mod maps;
pub mod protocol;
pub mod room;

use core::ptr::addr_of_mut;
use room::{OutWriter, Room};

const IN_BUF_CAP: usize = 4096;
const OUT_BUF_CAP: usize = 16384;
const STATE_BUF_CAP: usize = 4096;

static mut IN_BUF: [u8; IN_BUF_CAP] = [0; IN_BUF_CAP];
static mut OUT_BUF: [u8; OUT_BUF_CAP] = [0; OUT_BUF_CAP];
static mut STATE_BUF: [u8; STATE_BUF_CAP] = [0; STATE_BUF_CAP];
static mut ROOM: Room = Room::new();

#[no_mangle]
pub extern "C" fn mp_get_in_buf_ptr() -> *mut u8 {
    addr_of_mut!(IN_BUF) as *mut u8
}

#[no_mangle]
pub extern "C" fn mp_get_out_buf_ptr() -> *const u8 {
    addr_of_mut!(OUT_BUF) as *const u8
}

#[no_mangle]
pub extern "C" fn mp_get_state_buf_ptr() -> *mut u8 {
    addr_of_mut!(STATE_BUF) as *mut u8
}

#[no_mangle]
pub extern "C" fn mp_init_room(mode: u8, map_id: u8, now_ms: u32) {
    unsafe {
        (*addr_of_mut!(ROOM)).init(mode, map_id, now_ms);
    }
}

#[no_mangle]
pub extern "C" fn mp_player_connect(now_ms: u32) -> i32 {
    unsafe { (*addr_of_mut!(ROOM)).connect(now_ms) }
}

#[no_mangle]
pub extern "C" fn mp_connect_slot(is_spectator: u8, now_ms: u32) -> i32 {
    unsafe { (*addr_of_mut!(ROOM)).connect_slot(is_spectator != 0, now_ms) }
}

#[no_mangle]
pub extern "C" fn mp_player_disconnect(pid: u8, now_ms: u32) -> u32 {
    unsafe {
        let out_slice = core::slice::from_raw_parts_mut(addr_of_mut!(OUT_BUF) as *mut u8, OUT_BUF_CAP);
        let mut ow = OutWriter::new(out_slice);
        (*addr_of_mut!(ROOM)).disconnect(pid, now_ms, &mut ow);
        ow.pos as u32
    }
}

#[no_mangle]
pub extern "C" fn mp_prune_slots(live_mask: u32, now_ms: u32) -> u32 {
    unsafe {
        let out_slice = core::slice::from_raw_parts_mut(addr_of_mut!(OUT_BUF) as *mut u8, OUT_BUF_CAP);
        let mut ow = OutWriter::new(out_slice);
        (*addr_of_mut!(ROOM)).prune_slots(live_mask, now_ms, &mut ow);
        ow.pos as u32
    }
}

#[no_mangle]
pub extern "C" fn mp_handle_message(pid: u8, in_len: u32, now_ms: u32) -> u32 {
    unsafe {
        let len = (in_len as usize).min(IN_BUF_CAP);
        let in_slice = core::slice::from_raw_parts(addr_of_mut!(IN_BUF) as *const u8, len);
        let out_slice = core::slice::from_raw_parts_mut(addr_of_mut!(OUT_BUF) as *mut u8, OUT_BUF_CAP);
        let mut ow = OutWriter::new(out_slice);
        (*addr_of_mut!(ROOM)).handle_message(pid, in_slice, now_ms, &mut ow);
        ow.pos as u32
    }
}

#[no_mangle]
pub extern "C" fn mp_tick(now_ms: u32) -> u32 {
    unsafe {
        let out_slice = core::slice::from_raw_parts_mut(addr_of_mut!(OUT_BUF) as *mut u8, OUT_BUF_CAP);
        let mut ow = OutWriter::new(out_slice);
        (*addr_of_mut!(ROOM)).tick(now_ms, &mut ow);
        ow.pos as u32
    }
}

#[no_mangle]
pub extern "C" fn mp_export_state() -> u32 {
    unsafe {
        let st_slice = core::slice::from_raw_parts_mut(addr_of_mut!(STATE_BUF) as *mut u8, STATE_BUF_CAP);
        (*addr_of_mut!(ROOM)).export_state(st_slice) as u32
    }
}

#[no_mangle]
pub extern "C" fn mp_import_state(len: u32, now_ms: u32) -> u32 {
    unsafe {
        let n = (len as usize).min(STATE_BUF_CAP);
        let st_slice = core::slice::from_raw_parts(addr_of_mut!(STATE_BUF) as *const u8, n);
        if (*addr_of_mut!(ROOM)).import_state(st_slice, now_ms) { 1 } else { 0 }
    }
}

#[no_mangle]
pub extern "C" fn mp_player_count() -> u32 {
    unsafe { (*addr_of_mut!(ROOM)).active_count() }
}

#[no_mangle]
pub extern "C" fn mp_spectator_count() -> u32 {
    unsafe { (*addr_of_mut!(ROOM)).spectator_count() }
}

#[no_mangle]
pub extern "C" fn mp_get_room_info() -> u32 {
    unsafe { (*addr_of_mut!(ROOM)).packed_room_info() }
}

#[no_mangle]
pub extern "C" fn mp_needs_short_alarm() -> u32 {
    unsafe { if (*addr_of_mut!(ROOM)).needs_short_alarm() { 1 } else { 0 } }
}
