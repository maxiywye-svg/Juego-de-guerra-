#!/usr/bin/env python3
"""
Vanguard Field V7.2 — 7-Map Pack Converter & Collision/NavGraph Builder
Converts csgo_7maps_pack.zip (data/maps_7pack_geometry.json) into MAPS_PACK_DATA
and merges it with existing de_helado, de_fabrica, de_templo (10 pack maps + de_polvo = 11 total).
"""

import json
import math
import subprocess
import zipfile
from collections import deque

ZIP_PATH = "/home/antigravity/upload/8bfb6297-0162-41bc-8864-daad503ee297/csgo_7maps_pack.zip"
OUT_JS = "/home/antigravity/src/maps_pack_data.js"

# Flags matching src/map.js
F_COL = 1
F_PERIM = 2
F_WALK = 4
F_ROOF = 8
F_RADAR = 16
F_GROUND = 32

MAP_META = {
    "de_neblina": {
        "title": "Metro",
        "shortLabel": "Metro",
        "subtitle": "Estación Metro Subterránea",
        "theme": "metro",
    },
    "de_puerto": {
        "title": "Puerto",
        "shortLabel": "Puerto",
        "subtitle": "Puerto de Contenedores y Muelles",
        "theme": "noon",
    },
    "de_oasis": {
        "title": "Oasis",
        "shortLabel": "Oasis",
        "subtitle": "Ciudadela Oasis del Cañón",
        "theme": "desert",
    },
    "de_bunker": {
        "title": "Búnker",
        "shortLabel": "Búnker",
        "subtitle": "Silo Nuclear Subterráneo",
        "theme": "bunker",
    },
    "de_mercado": {
        "title": "Mercado",
        "shortLabel": "Mercado",
        "subtitle": "Barrio Nocturno de Luces",
        "theme": "neon",
    },
    "de_estadio": {
        "title": "Estadio",
        "shortLabel": "Estadio",
        "subtitle": "Arena Estadio Táctico",
        "theme": "noon",
    },
    "de_volcan": {
        "title": "Volcán",
        "shortLabel": "Volcán",
        "subtitle": "Observatorio Volcánico y Caldera",
        "theme": "volcano",
    },
}

TYPE_MAP = {"box": 0, "ramp": 1, "cyl": 2}


def box_aabb(px, py, pz, sx, sy, sz, rx, ry, rz, type_idx):
    if type_idx == 2:
        rr = max(sx, sy)
        is_hx = abs(abs(rz) - 1.5708) < 0.35
        is_hz = abs(abs(rx) - 1.5708) < 0.35
        hx = sz * 0.5 if is_hx else rr
        hy = rr if (is_hx or is_hz) else sz * 0.5
        hz = sz * 0.5 if is_hz else rr
        return (px - hx, px + hx, py - hy, py + hy, pz - hz, pz + hz)
    cy = abs(math.cos(ry))
    sy_r = abs(math.sin(ry))
    hx = (sx * cy + sz * sy_r) * 0.5
    hz = (sx * sy_r + sz * cy) * 0.5
    hy = sy * 0.5
    return (px - hx, px + hx, py - hy, py + hy, pz - hz, pz + hz)


def ray_aabb(ox, oy, oz, dx, dy, dz, max_d, boxes):
    closest = max_d
    for b in boxes:
        minx, maxx, miny, maxy, minz, maxz = b
        tmin, tmax = 0.0, closest
        if abs(dx) < 1e-8:
            if ox < minx or ox > maxx:
                continue
        else:
            inv = 1.0 / dx
            t1, t2 = (minx - ox) * inv, (maxx - ox) * inv
            if t1 > t2:
                t1, t2 = t2, t1
            if t1 > tmin:
                tmin = t1
            if t2 < tmax:
                tmax = t2
            if tmin > tmax:
                continue
        if abs(dy) < 1e-8:
            if oy < miny or oy > maxy:
                continue
        else:
            inv = 1.0 / dy
            t1, t2 = (miny - oy) * inv, (maxy - oy) * inv
            if t1 > t2:
                t1, t2 = t2, t1
            if t1 > tmin:
                tmin = t1
            if t2 < tmax:
                tmax = t2
            if tmin > tmax:
                continue
        if abs(dz) < 1e-8:
            if oz < minz or oz > maxz:
                continue
        else:
            inv = 1.0 / dz
            t1, t2 = (minz - oz) * inv, (maxz - oz) * inv
            if t1 > t2:
                t1, t2 = t2, t1
            if t1 > tmin:
                tmin = t1
            if t2 < tmax:
                tmax = t2
            if tmin > tmax:
                continue
        if 0.0 <= tmin < closest:
            closest = tmin
    return closest


def point_clear(x, z, boxes, rad=0.72, y_low=0.35, y_high=1.85):
    if abs(x) > 57.2 or abs(z) > 57.2:
        return False
    for b in boxes:
        minx, maxx, miny, maxy, minz, maxz = b
        if maxy <= y_low or miny >= y_high:
            continue
        cx = max(minx, min(maxx, x))
        cz = max(minz, min(maxz, z))
        if (x - cx) ** 2 + (z - cz) ** 2 < rad * rad:
            return False
    return True


def nudge_to_clear(x, z, boxes, rad=0.75):
    if point_clear(x, z, boxes, rad):
        return (round(x, 2), round(z, 2))
    for r in [1.0, 2.0, 3.2, 4.5, 6.0, 8.0, 10.0, 12.5]:
        for k in range(16):
            ang = k * (math.pi * 2.0 / 16.0)
            nx = max(-56.0, min(56.0, x + math.cos(ang) * r))
            nz = max(-56.0, min(56.0, z + math.sin(ang) * r))
            if point_clear(nx, nz, boxes, rad):
                return (round(nx, 2), round(nz, 2))
    return (round(max(-55.0, min(55.0, x)), 2), round(max(-55.0, min(55.0, z)), 2))


def segment_clear(x1, z1, x2, z2, boxes, ray_y=0.95):
    dx, dz = x2 - x1, z2 - z1
    dist = math.hypot(dx, dz)
    if dist < 0.35:
        return True
    nx, nz = dx / dist, dz / dist
    px, pz = -nz, nx
    md = dist - 0.3
    for off in (0.0, 0.38, -0.38):
        if ray_aabb(x1 + px * off, ray_y, z1 + pz * off, nx, 0.0, nz, md, boxes) < md:
            return False
    return True


def add_pit_safety_barriers(map_id, raw_prims):
    """Add solid guardrails along unbridged canal/lava edges so nobody falls into pits."""
    extra = []
    if map_id == "de_puerto":
        # Canal at x = -10..10; bridges at z = -42, -8, 14, 44 (width 7.2)
        segs = [(-59.0, -45.7), (-38.3, -11.7), (-4.3, 10.3), (17.7, 40.3), (47.7, 59.0)]
        for z0, z1 in segs:
            zc = (z0 + z1) * 0.5
            zd = z1 - z0
            for sx in (-10.25, 10.25):
                extra.append({
                    "t": "box", "p": [sx, 0.55, zc], "s": [0.35, 1.10, zd],
                    "m": "hazard_stripe", "c": True, "tag": "canal_guardrail"
                })
    elif map_id == "de_volcan":
        # Lava fissure at x = -8..8; bridges at z = -38, -6, 28 (width 6.8)
        segs = [(-59.0, -41.5), (-34.5, -9.5), (-2.5, 24.5), (31.5, 59.0)]
        for z0, z1 in segs:
            zc = (z0 + z1) * 0.5
            zd = z1 - z0
            for sx in (-8.25, 8.25):
                extra.append({
                    "t": "box", "p": [sx, 0.60, zc], "s": [0.35, 1.20, zd],
                    "m": "hazard_stripe", "c": True, "tag": "lava_guardrail"
                })
    raw_prims.extend(extra)


def build_nav_graph(boxes, ct_xy, t_xy, map_id):
    # Candidate strategic grid + bridge/lane centers
    candidates = [
        (ct_xy[0], ct_xy[1], "CT", "ct_center"),
        (ct_xy[0] - 10, ct_xy[1] + 1, "CT", "ct_west"),
        (ct_xy[0] + 10, ct_xy[1] + 1, "CT", "ct_east"),
        (t_xy[0], t_xy[1], "T", "t_center"),
        (t_xy[0] - 10, t_xy[1] - 1, "T", "t_west"),
        (t_xy[0] + 10, t_xy[1] - 1, "T", "t_east"),
    ]
    if map_id == "de_puerto":
        candidates.extend([
            (-24, -42, "B", "b_n"), (0, -42, "MID", "br_n"), (24, -42, "A", "a_n"),
            (-24, -8, "B", "b_m1"), (0, -8, "MID", "br_m1"), (24, -8, "A", "a_m1"),
            (-24, 14, "B", "b_m2"), (0, 14, "MID", "br_m2"), (24, 14, "A", "a_m2"),
            (-24, 44, "B", "b_s"), (0, 44, "MID", "br_s"), (24, 44, "A", "a_s"),
            (-42, -32, "B", "b_nw"), (-42, 0, "B", "b_w"), (-42, 32, "B", "b_sw"),
            (42, -32, "A", "a_ne"), (42, 0, "A", "a_e"), (42, 32, "A", "a_se"),
            (-20, -24, "B", "b_mid_n"), (20, -24, "A", "a_mid_n"),
            (-20, 28, "B", "b_mid_s"), (20, 28, "A", "a_mid_s"),
        ])
    elif map_id == "de_volcan":
        candidates.extend([
            (-24, -38, "B", "b_n"), (0, -38, "MID", "vb_n"), (24, -38, "A", "a_n"),
            (-24, -6, "B", "b_m"), (0, -6, "MID", "vb_m"), (24, -6, "A", "a_m"),
            (-24, 28, "B", "b_s"), (0, 28, "MID", "vb_s"), (24, 28, "A", "a_s"),
            (-44, -26, "B", "b_nw"), (-44, 8, "B", "b_sw"), (-44, 44, "B", "b_t"),
            (44, -26, "A", "a_ne"), (44, 8, "A", "a_se"), (44, -44, "A", "a_ct"),
            (-18, -22, "B", "b_c1"), (18, -22, "A", "a_c1"),
            (-18, 12, "B", "b_c2"), (18, 12, "A", "a_c2"),
            (-24, 44, "T", "t_lane"), (24, -44, "CT", "ct_lane"),
        ])
    else:
        for z, row_name in [(-34, "n"), (-14, "c1"), (0, "mid"), (16, "c2"), (34, "s")]:
            for x, lane, col_name in [(-44, "B", "w"), (-24, "B", "lw"), (0, "MID", "m"), (24, "A", "le"), (44, "A", "e")]:
                candidates.append((x, z, lane, f"{col_name}_{row_name}"))

    nodes = []
    for x, z, lane, zone in candidates:
        cx, cz = nudge_to_clear(x, z, boxes, 0.72)
        if any(math.hypot(cx - n[0], cz - n[1]) < 4.5 for n in nodes):
            continue
        nodes.append([cx, cz, lane, zone])
        if len(nodes) >= 29:
            break

    n_count = len(nodes)
    edges = []
    edge_set = set()
    for i in range(n_count):
        dists = []
        for j in range(n_count):
            if i == j:
                continue
            d = math.hypot(nodes[i][0] - nodes[j][0], nodes[i][1] - nodes[j][1])
            if d <= 34.0 and segment_clear(nodes[i][0], nodes[i][1], nodes[j][0], nodes[j][1], boxes):
                dists.append((d, j))
        dists.sort()
        for d, j in dists[:4]:
            key = (min(i, j), max(i, j))
            if key not in edge_set:
                edge_set.add(key)
                edges.append([key[0], key[1]])

    # Ensure 100% BFS connectivity by bridging components on nearest pairs
    def get_components():
        adj = [[] for _ in range(n_count)]
        for u, v in edges:
            adj[u].append(v)
            adj[v].append(u)
        seen = [False] * n_count
        comps = []
        for s in range(n_count):
            if seen[s]:
                continue
            comp = []
            q = deque([s])
            seen[s] = True
            while q:
                u = q.popleft()
                comp.append(u)
                for v in adj[u]:
                    if not seen[v]:
                        seen[v] = True
                        q.append(v)
            comps.append(comp)
        return comps

    comps = get_components()
    while len(comps) > 1:
        c0 = comps[0]
        best = None
        for ci in range(1, len(comps)):
            for u in c0:
                for v in comps[ci]:
                    d = math.hypot(nodes[u][0] - nodes[v][0], nodes[u][1] - nodes[v][1])
                    if best is None or d < best[0]:
                        best = (d, u, v)
        _, u, v = best
        key = (min(u, v), max(u, v))
        if key not in edge_set:
            edge_set.add(key)
            edges.append([key[0], key[1]])
        comps = get_components()

    return nodes, edges


def load_existing_3maps():
    cmd = [
        "node", "--input-type=module", "-e",
        'import fs from "fs"; const c = fs.readFileSync("/home/antigravity/src/maps_pack_data.js","utf8"); '
        'const m = await import("data:text/javascript;base64," + Buffer.from(c).toString("base64")); '
        'const out = {}; for (const k of ["de_helado","de_fabrica","de_templo"]) if (m.MAPS_PACK_DATA[k]) out[k] = m.MAPS_PACK_DATA[k]; '
        'process.stdout.write(JSON.stringify(out));'
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, check=True)
    return json.loads(res.stdout)


def convert_7maps():
    with zipfile.ZipFile(ZIP_PATH, "r") as zf:
        raw_maps = json.loads(zf.read("data/maps_7pack_geometry.json").decode("utf-8"))

    out = {}
    for m in raw_maps:
        map_id = m["map_id"]
        meta = MAP_META[map_id]
        raw_prims = []
        for z in m["zones"]:
            raw_prims.extend(z["primitives"])

        add_pit_safety_barriers(map_id, raw_prims)

        mats = []
        mat_idx_map = {}

        def get_mat_idx(name):
            if name not in mat_idx_map:
                mat_idx_map[name] = len(mats)
                mats.append(name)
            return mat_idx_map[name]

        prims = []
        solid_aabbs = []

        for p in raw_prims:
            t_str = p.get("t", "box")
            type_idx = TYPE_MAP.get(t_str, 0)
            mat_name = p.get("m", "concrete")
            mat_i = get_mat_idx(mat_name)
            px, py, pz = p["p"]
            s_arr = p["s"]
            sx, sy, sz = float(s_arr[0]), float(s_arr[1]), float(s_arr[2])
            r = p.get("r", [0, 0, 0])
            rx = float(r[0]) if len(r) > 0 else 0.0
            ry = float(r[1]) if len(r) > 1 else 0.0
            rz = float(r[2]) if len(r) > 2 else 0.0
            tag = (p.get("tag") or "").lower()

            # Note: pack cylinders have [rt, rb, height, segs]
            is_perim = "perim" in tag
            is_flat_cyl_pad = (type_idx == 2 and sz <= 0.45 and max(sx, sy) >= 2.5 and abs(rx) < 0.2 and abs(rz) < 0.2)
            is_ground = (
                (type_idx == 0 and py <= 0.12 and sy <= 1.2 and max(sx, sz) >= 20.0)
                or is_flat_cyl_pad
                or tag in ("floor_main", "dock_west", "dock_east", "floor_sand", "floor_bunker", "floor_street", "floor_conc", "volc_west", "volc_east")
            )

            is_water_or_lava = mat_name in ("water_turquoise", "lava_glow")
            is_walk = (
                is_ground
                or "bridge" in tag
                or "plaza" in tag
                or "pad" in tag
                or "deck" in tag
                or "platform" in tag
                or "walkway" in tag
                or "floor" in tag
                or "pitch_turf" in tag
                or (type_idx == 0 and sy <= 0.65 and min(sx, sz) >= 3.0 and not is_water_or_lava)
            )
            if is_water_or_lava:
                is_walk = False

            is_col = bool(p.get("c", False))
            if is_perim:
                is_col = True
            if tag == "ct_glass" or (mat_name == "glass_tint" and (py - sy * 0.5) < 2.2 and (py + sy * 0.5) > 0.4):
                is_col = True
            if is_ground or is_water_or_lava:
                is_col = False

            is_roof = (py - sy * 0.5) >= 3.2 and sy <= 2.6 and type_idx == 0
            is_radar = (not is_ground and not is_perim and type_idx == 0 and (sy >= 0.8 or max(sx, sz) >= 4.0) and not mat_name.startswith("emissive_"))

            flags = 0
            if is_col:
                flags |= F_COL
            if is_perim:
                flags |= F_PERIM
            if is_walk:
                flags |= F_WALK
            if is_roof:
                flags |= F_ROOF
            if is_radar:
                flags |= F_RADAR
            if is_ground:
                flags |= F_GROUND

            prims.append([
                type_idx, mat_i,
                round(px, 3), round(py, 3), round(pz, 3),
                round(sx, 3), round(sy, 3), round(sz, 3),
                round(rx, 4), round(ry, 4), round(rz, 4),
                flags,
            ])

            if is_col and type_idx != 1 and not is_ground:
                solid_aabbs.append(box_aabb(px, py, pz, sx, sy, sz, rx, ry, rz, type_idx))

        ct_raw = m["spawns"]["ct"]
        t_raw = m["spawns"]["t"]
        ct_xy = nudge_to_clear(ct_raw[0], ct_raw[2], solid_aabbs, 0.85)
        t_xy = nudge_to_clear(t_raw[0], t_raw[2], solid_aabbs, 0.85)

        ally_spawns = []
        for ox, oz in [(0, 0), (-3.0, -1.5), (3.0, -1.5), (-3.0, 2.0), (3.0, 2.0), (0, -3.2)]:
            ax, az = nudge_to_clear(ct_xy[0] + ox, ct_xy[1] + oz, solid_aabbs, 0.72)
            ally_spawns.append([ax, az, 3.1416])

        enemy_spawns = []
        for ox, oz in [(0, 0), (-3.0, 1.5), (3.0, 1.5), (-3.0, -2.0), (3.0, -2.0), (0, 3.2)]:
            ex, ez = nudge_to_clear(t_xy[0] + ox, t_xy[1] + oz, solid_aabbs, 0.72)
            enemy_spawns.append([ex, ez, 0.0])

        ffa_spawns = [
            ally_spawns[0], ally_spawns[1],
            enemy_spawns[0], enemy_spawns[1],
            [*nudge_to_clear(-34, -22, solid_aabbs, 0.72), 1.57],
            [*nudge_to_clear(34, -22, solid_aabbs, 0.72), -1.57],
            [*nudge_to_clear(-34, 24, solid_aabbs, 0.72), 1.57],
            [*nudge_to_clear(34, 24, solid_aabbs, 0.72), -1.57],
        ]

        psx, psz = nudge_to_clear(t_xy[0], t_xy[1] - 4.0, solid_aabbs, 0.8)
        player_start = [psx, psz, 0.0]

        pickups = [
            ["medkit", *nudge_to_clear(ct_xy[0] - 8, ct_xy[1] + 2, solid_aabbs, 0.75)],
            ["ammo", *nudge_to_clear(ct_xy[0] + 8, ct_xy[1] + 2, solid_aabbs, 0.75)],
            ["medkit", *nudge_to_clear(t_xy[0] + 8, t_xy[1] - 2, solid_aabbs, 0.75)],
            ["ammo", *nudge_to_clear(t_xy[0] - 8, t_xy[1] - 2, solid_aabbs, 0.75)],
            ["medkit", *nudge_to_clear(-32, -12, solid_aabbs, 0.75)],
            ["ammo", *nudge_to_clear(32, -12, solid_aabbs, 0.75)],
            ["medkit", *nudge_to_clear(0, 0 if map_id not in ("de_puerto", "de_volcan") else -8, solid_aabbs, 0.75)],
            ["ammo", *nudge_to_clear(0, 20 if map_id not in ("de_puerto", "de_volcan") else 28, solid_aabbs, 0.75)],
        ]

        callouts = [[c.get("name", ""), round(c["p"][0], 1), round(c["p"][2], 1)] for c in m.get("callouts", [])[:8]]
        radar_markers = {"A": [34, -14], "B": [-34, -14], "T": [t_xy[0], t_xy[1]], "CT": [ct_xy[0], ct_xy[1]]}

        nav_defs, nav_edges = build_nav_graph(solid_aabbs, ct_xy, t_xy, map_id)

        out[map_id] = {
            "id": map_id,
            "title": meta["title"],
            "shortLabel": meta["shortLabel"],
            "subtitle": meta["subtitle"],
            "theme": meta["theme"],
            "bounds": 58.2,
            "minX": -58.2,
            "maxX": 58.2,
            "minZ": -58.2,
            "maxZ": 58.2,
            "mats": mats,
            "callouts": callouts,
            "radarMarkers": radar_markers,
            "allySpawns": ally_spawns,
            "enemySpawns": enemy_spawns,
            "ffaSafeSpawns": ffa_spawns,
            "playerStartSpawn": player_start,
            "pickups": pickups,
            "navDefs": nav_defs,
            "navEdges": nav_edges,
            "prims": prims,
        }
        print(f"CONVERTED {map_id}: prims={len(prims)} solid={len(solid_aabbs)} mats={len(mats)} nav={len(nav_defs)}/{len(nav_edges)}")

    return out


def main():
    existing = load_existing_3maps()
    new7 = convert_7maps()
    merged = {}
    for k in ["de_helado", "de_fabrica", "de_templo"]:
        if k in existing:
            merged[k] = existing[k]
    merged.update(new7)
    js_body = (
        "// Auto-generated by scripts/build_7maps_pack.py — Vanguard Field V7.2 (10 pack maps + de_polvo = 11 total)\n"
        "export const MAPS_PACK_DATA = " + json.dumps(merged, separators=(",", ":")) + ";\n"
    )
    with open(OUT_JS, "w", encoding="utf-8") as f:
        f.write(js_body)
    print(f"WROTE {OUT_JS} ({len(js_body) // 1024} KB, {len(merged)} maps)")


if __name__ == "__main__":
    main()
