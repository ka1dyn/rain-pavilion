"""실외 소품: 자연석 디딤돌 길, 길가 정원등 2개, 벤치, 장작 더미.
(기둥에 기대 둔 우산은 기둥·덩굴에 가려 어느 화면에서도 안 보여서 뺐다, 11-23)

정자 로컬 three 좌표로 적고 PAV_root에 붙인다. 땅에 닿는 것은 지형 높이(lib.Terrain)에 맞춘다.
시선이 정자에 모이도록 실외 소품은 다듬기만 하고, 정자 뒤 정원등은 뺐다 (params.GARDEN_LIGHTS).
"""

import math
import random

from mathutils import Matrix, Vector, noise

import geo
import lib
import params as P
from lib import V3

col = lib.collection("OUTDOOR")
lib.clear_collection(col)
pav = lib.bpy.data.objects["PAV_root"]  # 10_pavilion.py가 만든 것 (위치·회전을 건드리지 않는다)
terrain = lib.Terrain()
UP = Vector((0, 0, 1))


def ground(lx, lz):
    wx, wz = lib.pav_to_world(lx, lz)
    return terrain.height(wx, wz)


def footprint(x, z, w, d, rot_deg):
    """사각 자리 안 지형 높이 (최소, 최대)"""
    c, s = math.cos(math.radians(rot_deg)), math.sin(math.radians(rot_deg))
    hs = []
    for ax in (-0.5, -0.25, 0, 0.25, 0.5):
        for az in (-0.5, -0.25, 0, 0.25, 0.5):
            px, pz = ax * w, az * d
            hs.append(ground(x + px * c + pz * s, z - px * s + pz * c))
    return min(hs), max(hs)


def place(name, lx, lz, rot_deg=0.0, y=None):
    """땅 위 자리에 빈 객체를 두고, 그 아래에 소품을 만든다"""
    return lib.empty(name, col, V3(lx, ground(lx, lz) if y is None else y, lz), math.radians(rot_deg), parent=pav)


# ---------------------------------------------------------------- 디딤돌 (자연석, 땅에 묻힘)
stones = geo.Part("OUT_stones", col, pav, seed=200)
for i, (x, z, sw, sd, rot) in enumerate(P.PATH_STONES):
    lo, hi = footprint(x, z, sw, sd, rot)
    top, bot = hi + 0.028, lo - 0.05
    stones.rock(V3(x, (top + bot) / 2, z), (sw, sd, top - bot), "M_stone", seed=11 + i, res=0.015, round_xy=0.05,
                round_z=0.016, outline=0.09, bump=0.010, freq=6.0, top_dome=0.006, chip=0.36, chip_depth=0.022,
                taper=0.12, rot=math.radians(rot))
stones.finish()

# ---------------------------------------------------------------- 정원등 (콘크리트 기둥 + 검은 강철 머리 + 빛나는 통)
for i, (x, z) in enumerate(P.GARDEN_LIGHTS):
    root = place(f"OUT_light_root_{i}", x, z)
    body = geo.Part(f"OUT_light_{i}", col, root, seed=220 + i)
    o = Vector((0, 0, 0))
    body.lathe([(0.0, -0.09), (0.056, -0.09), (0.056, 0.10), (0.0545, 0.372), (0.0515, 0.384), (0.044, 0.386),
                (0.0, 0.386)], "M_concrete", base=o, axis=UP, segments=40, sharp=(1, 4, 5))
    # 머리: 아래 테 + 세로 날개 6개 + 물끊기가 있는 갓
    body.lathe([(0.0, 0.386), (0.058, 0.386), (0.058, 0.398), (0.050, 0.400), (0.0, 0.400)], "M_steel_black",
               base=o, axis=UP, segments=40, sharp=(1, 2, 3))
    for k in range(6):
        a = k / 6 * math.tau
        c, s = math.cos(a), math.sin(a)
        rad, tan = Vector((c, s, 0)), Vector((-s, c, 0))
        p0 = rad * 0.051 + UP * 0.398
        corners = {}
        for ii, h in enumerate((0.0, 0.124)):
            for jj, rr in enumerate((0.0, 0.013)):
                for kk, tt in enumerate((-0.003, 0.003)):
                    corners[(ii, jj, kk)] = p0 + UP * h + rad * rr + tan * tt
        body.hexa(corners, (UP, rad, tan), "M_steel_black")
    body.lathe([(0.0, 0.520), (0.075, 0.520), (0.0765, 0.512), (0.0785, 0.512), (0.079, 0.524), (0.073, 0.540),
                (0.040, 0.549), (0.0, 0.551)], "M_steel_black", base=o, axis=UP, segments=40, sharp=(1, 2, 3, 4))
    lib.add_bevel(body.finish(), width=0.0015, segments=2)
    glow = geo.Part(f"OUT_light_glow_{i}", col, root, seed=230 + i)
    glow.lathe([(0.0, 0.400), (0.047, 0.400), (0.047, 0.520), (0.0, 0.520)], "E_light", base=o, axis=UP,
               segments=32)
    glow.finish()

# ---------------------------------------------------------------- 벤치 (긴 방향이 z, 앉는 쪽이 +x)
b = P.BENCH
bx, bz = b["pos"]
lo, hi = footprint(bx, bz, b["depth"], b["len"], 0)
root = place("OUT_bench_root", bx, bz, y=hi)
bench = geo.Part("OUT_bench", col, root, seed=240)
frame = geo.Part("OUT_bench_frame", col, root, seed=241)
hl = b["len"] / 2
H = b["height"]
slats = 5
sw = 0.072
gap = (b["depth"] - slats * sw) / (slats - 1)
legs_z = (-(hl - 0.18), hl - 0.18)
for k in range(slats):
    x0 = -b["depth"] / 2 + k * (sw + gap)
    bench.box3(x0, x0 + sw, H - 0.028, H, -hl, hl, "M_bench", long="z")
    for z in legs_z:
        # 둥근 머리 볼트 (널 위)
        frame.lathe([(0.0, 0.0), (0.0075, 0.0), (0.0068, 0.0025), (0.004, 0.0042), (0.0, 0.0047)], "M_steel_black",
                    base=V3(x0 + sw / 2, H - 0.0004, z), axis=UP, segments=16)
lib.add_bevel(bench.finish(), width=0.007, segments=3)
for z in legs_z:
    # ㄷ자 강철 다리 (납작한 띠쇠 40 x 12). 땅에 6cm 묻힌다
    y_ground = ground(bx, bz + z) - hi
    frame.box3(-b["depth"] / 2 + 0.02, b["depth"] / 2 - 0.02, H - 0.068, H - 0.028, z - 0.006, z + 0.006,
               "M_steel_black", long="x")
    for sx in (-1, 1):
        x = sx * (b["depth"] / 2 - 0.04)
        frame.box3(x - 0.02, x + 0.02, y_ground - 0.06, H - 0.068, z - 0.006, z + 0.006, "M_steel_black", long="y")
lib.add_bevel(frame.finish(), width=0.0015, segments=2)

# ---------------------------------------------------------------- 장작 더미 (뒤 왼쪽 처마 밑): 통나무와 쪼갠 장작
f = P.FIREWOOD
fx, fz = f["pos"]
lo, hi = footprint(fx, fz, f["depth"], f["len"], 0)
root = place("OUT_firewood_root", fx, fz, y=hi)
rack = geo.Part("OUT_firewood_rack", col, root, seed=260)
logs = geo.Part("OUT_firewood", col, root, seed=261)
hl = f["len"] / 2
hd = f["depth"] / 2
yg = lo - hi
for sz in (-1, 1):
    z = sz * hl
    for sx in (-1, 1):
        x = sx * hd
        rack.box3(x - 0.0125, x + 0.0125, yg - 0.05, f["height"], z - 0.0125, z + 0.0125, "M_steel_black", long="y")
    rack.box3(-hd - 0.0125, hd + 0.0125, 0.06, 0.085, z - 0.0125, z + 0.0125, "M_steel_black", long="x")
    rack.box3(-hd - 0.0125, hd + 0.0125, f["height"] - 0.025, f["height"], z - 0.0125, z + 0.0125, "M_steel_black",
              long="x")
for sx in (-1, 1):
    rack.box3(sx * hd - 0.0125, sx * hd + 0.0125, 0.06, 0.085, -hl, hl, "M_steel_black", long="z")
lib.add_bevel(rack.finish(), width=0.002, segments=2)

rng = random.Random(7)


def log_profile(kind, r, rot):
    """장작 단면 (z, y) 반시계 + 구간 재질. round: 껍질 / half, third: 쪼갠 면 + 껍질"""
    pts, mats = [], []
    if kind == "round":
        n = 14
        for k in range(n):
            a = rot + math.tau * k / n
            rr = r * (1 + 0.05 * noise.noise(Vector((math.cos(a) * 2, math.sin(a) * 2, r * 40))))
            pts.append((rr * math.cos(a), rr * math.sin(a)))
            mats.append("M_bark")
        return pts, mats
    span = math.pi if kind == "half" else math.tau / 3
    n = 10
    # 쪼갠 장작: 가운데(심)에서 시작해 껍질 호를 지나 돌아온다
    pts.append((0.0, 0.0))
    mats.append("M_splitwood")
    for k in range(n + 1):
        a = rot + span * k / n
        rr = r * (1 + 0.05 * noise.noise(Vector((math.cos(a) * 2, math.sin(a) * 2, r * 50))))
        pts.append((rr * math.cos(a), rr * math.sin(a)))
        mats.append("M_bark" if k < n else "M_splitwood")
    return pts, mats


y = 0.085
row = 0
while y < f["height"] - 0.10:
    r_row = rng.uniform(0.045, 0.060)
    z = -hl + 0.02 + (r_row if row % 2 == 0 else r_row * 1.9)
    while z < hl - r_row - 0.01:
        r = r_row * rng.uniform(0.85, 1.12)
        kind = rng.choices(("round", "half", "third"), weights=(0.45, 0.35, 0.20))[0]
        rot = rng.uniform(0, math.tau)
        prof, mats = log_profile(kind, r, rot)
        ys = [p[1] for p in prof]
        cy = y + r_row - (max(ys) + min(ys)) / 2  # 단면 가운데를 줄 가운데 높이에 맞춘다
        length = rng.uniform(0.30, 0.36)
        x0 = -length / 2 + rng.uniform(-0.02, 0.02)
        tilt = rng.uniform(-0.03, 0.03)
        center = V3(0, cy, z)
        path = [center + V3(x0, 0, 0), center + V3(x0 + length / 2, tilt * 0.5, 0), center + V3(x0 + length, tilt, 0)]
        # 쓸기 방향이 three x라 단면 x(N)는 three -z다: z를 뒤집고, 거울이 되므로 순서도 뒤집는다
        prof3 = [(-pz, py) for pz, py in reversed(prof)]
        n3 = len(prof3)
        mats3 = [mats[(n3 - 2 - i) % n3] for i in range(n3)]
        sharp = () if kind == "round" else (0, n3 - 2, n3 - 1)  # 심과 쪼갠 면 모서리
        logs.sweep(path, prof3, mats3[0], closed=True, caps=True, smooth=True, up=UP, seg_mats=mats3,
                   cap_mat="M_endgrain", sharp=sharp)
        z += r_row * 2.02
    y += r_row * 1.78
    row += 1
logs.finish()

print("outdoor ok", {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in col.objects
                     if o.type == "MESH"})
