#!/usr/bin/env python3
"""
Placement audit for src/world/landmarks/MineProps.ts (family `mine`).
Pure geometry, no browser: replays the rotated footprint of every row against (a) the
built geometry Mine.ts installs, (b) the two shipped FormaProps rows in the yard, (c) the
mineN road lane, (d) the mine drift's WALK VOLUME, and reports the minimum clearance.

Footprint half-extents come from the `forma eval` bbox of each cut (glTF X/Z at rotY=0).
Road clearance is measured to the mineN polyline as the game draws it (layout.ts ROADS).
"""
import json, math, itertools

M = (8.0, -95.0)

# ---- row footprints: half extents (hx, hz) + local centre offset (ox, oz), rotY ----
FOOT = {
    'mine_cart_loaded':   (0.86, 2.01, 0.0, 0.0),      # ballast berth 1.72 x 4.02
    'rail_stretcher':     (1.195, 2.70, -0.265, 0.0),  # berth x[-1.46,0.93]
    'ore_vein_copper_a':  (0.81, 0.67, 0.03, 0.02),
    'ore_vein_copper_b':  (0.87, 0.64, 0.01, 0.05),
    'timber_portal_strut':(1.03, 0.26, 0.0, 0.0),
    'mine_lantern_post':  (0.20, 0.42, 0.0, 0.22),     # arm reaches local +Z (glTF)
    'mine_lantern_hung':  (0.15, 0.205, 0.0, -0.005),
}

# ---- rows, transcribed from MineProps.ts (M-relative, evaluated here) ----
ROWS = [
    ('mine_cart_loaded',    M[0]-5.5,  M[1]+5.8,  math.pi/2,  'low'),
    ('rail_stretcher',      M[0]-17.5, M[1]+6.4,  math.pi/2,  'low'),
    ('timber_portal_strut', M[0]-2.9,  M[1]+2.7,  0.0,         'low'),
    ('timber_portal_strut', M[0]+4.0,  M[1]+3.6,  0.0,         'low'),
    ('mine_lantern_hung',   M[0]-2.9,  M[1]+2.7,  0.0,         'full'),
    ('mine_lantern_post',   M[0]-15.2, M[1]+8.1,  math.pi/2,  'full'),
    ('mine_lantern_post',   M[0]+9.4,  M[1]+1.4,  math.pi,    'full'),
    ('ore_vein_copper_a',   M[0]-10.0, M[1]-3.4,  0.15,       'low'),
    ('ore_vein_copper_b',   M[0]-6.4,  M[1]-4.2, -0.10,       'full'),
    ('ore_vein_copper_a',   M[0]-14.4, M[1]-6.2,  0.35,       'low'),
    ('ore_vein_copper_b',   M[0]+11.0, M[1]-2.4, -0.90,       'low'),
    ('ore_vein_copper_a',   M[0]+9.2,  M[1]-4.6, -0.50,       'full'),
]

# ---- obstacles: circles (name,x,z,r) and boxes (name,x0,x1,z0,z1) ----
CIRC = [
    ('Mine.ts bush W',      3.72, -95.4, 1.35), ('Mine.ts bush W sib', 4.62, -94.7, 1.20),
    ('Mine.ts bush E',     12.28, -95.4, 1.35), ('Mine.ts bush E sib', 11.38, -94.7, 1.20),
    ('Mine.ts crate',       3.92, -94.8, 0.57), ('Mine.ts barrel',    12.18, -94.4, 0.40),
    ('Mine.ts road lantern',12.60, -87.6, 0.50), ('Mine.ts post lantern W', 4.60, -96.5, 0.40),
    ('Mine.ts post lantern E', 11.60, -92.8, 0.40),
    ('Mine.ts kobold tent A', -2.0, -91.0, 2.65), ('Mine.ts kobold tent B', 1.5, -85.5, 2.65),
    ('Mine.ts kobold tent C', 17.0, -88.0, 2.65), ('Mine.ts campfire', 9.5, -86.5, 1.60),
    ('Mine.ts bent rail',   8.38, -86.6, 0.40),
    ('Mine.ts seam blob 1', 2.0, -104.6, 3.30), ('Mine.ts seam blob 2', 5.1, -106.8, 3.30),
    ('Mine.ts seam blob 3', 8.2, -104.6, 3.30), ('Mine.ts seam blob 4', 11.3, -106.8, 3.30),
    ('Mine.ts seam blob 5', 14.4, -104.6, 3.30),
]
BOX = [
    ('Mine.ts long-house',      3.30, 12.70, -104.0, -95.40),
    ('Mine.ts portal approach', 6.40,  9.60,  -96.2,  -85.0),   # rails + the walk line
    ('Mine.ts drift walk vol',  5.90, 10.10, -120.0,  -96.20),  # TUN_PATH half-width, north of the portal
    ('FormaProps mine_lift_frame', 13.66, 16.34, -97.05, -95.95),
    ('FormaProps mine_debris',  -6.58, -4.42, -99.59, -97.41),
]
ROAD = [(0, -14), (-2, -36), (2, -58), (8, -90)]
ROAD_HALF = 2.5


def samples(x, z, rotY, url, step=0.25):
    """grid-sample the rotated footprint, return world-space points on the prop's base."""
    hx, hz, ox, oz = FOOT[url]
    c, s = math.cos(rotY), math.sin(rotY)
    pts = []
    n = max(2, int(2 * hx / step)), max(2, int(2 * hz / step))
    for i in range(n[0] + 1):
        for j in range(n[1] + 1):
            lx = ox - hx + 2 * hx * i / n[0]
            lz = oz - hz + 2 * hz * j / n[1]
            pts.append((x + lx * c + lz * s, z - lx * s + lz * c))
    return pts


def seg_dist(p, a, b):
    px, pz = p; ax, az = a; bx, bz = b
    dx, dz = bx - ax, bz - az
    l2 = dx * dx + dz * dz or 1.0
    t = max(0.0, min(1.0, ((px - ax) * dx + (pz - az) * dz) / l2))
    return math.hypot(px - (ax + dx * t), pz - (az + dz * t))


def box_dist(p, box):
    _, x0, x1, z0, z1 = box
    px, pz = p
    dx = max(x0 - px, 0.0, px - x1)
    dz = max(z0 - pz, 0.0, pz - z1)
    return math.hypot(dx, dz)


def circ_dist(p, c):
    _, cx, cz, r = c
    return max(0.0, math.hypot(p[0] - cx, p[1] - cz) - r)


out = []
for idx, (url, x, z, rotY, tier) in enumerate(ROWS, 1):
    pts = samples(x, z, rotY, url)
    worst = None
    for ob in BOX:
        d = min(box_dist(p, ob) for p in pts)
        if d <= 0:  # overlapping
            worst = worst if worst and worst[0] <= d else (d, ob[0])
    bad_box = [ob[0] for ob in BOX if min(box_dist(p, ob) for p in pts) <= 0.0]
    bad_circ = [c[0] for c in CIRC if min(circ_dist(p, c) for p in pts) <= 0.0]
    min_circ = min((min(circ_dist(p, c) for p in pts), c[0]) for c in CIRC)
    road = min(min(seg_dist(p, ROAD[i], ROAD[i + 1]) for i in range(len(ROAD) - 1)) for p in pts)
    out.append({
        'row': idx, 'url': url, 'x': round(x, 2), 'z': round(z, 2),
        'rotY': round(rotY, 3), 'minTier': tier,
        'overlaps_built_box': bad_box, 'overlaps_built_circle': bad_circ,
        'min_clearance_circle_m': round(min_circ[0], 2), 'nearest_circle': min_circ[1],
        'road_lane_clearance_m': round(road - ROAD_HALF, 2),   # >0 = outside the 5 m lane
    })

print(json.dumps(out, indent=1))
print('VIOLATIONS:', sum(1 for r in out if r['overlaps_built_box'] or r['overlaps_built_circle'] or r['road_lane_clearance_m'] < 0))
