"""실외 소품: 디딤돌 길, 정원등, 벤치, 기대 놓은 우산, 장작 더미.

정자 로컬 three 좌표로 적고 PAV_root에 붙인다. 땅에 닿는 것은 지형 높이(lib.Terrain)에 맞춘다.
"""

import math
import random

from mathutils import Vector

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


def place(name, lx, lz, rot_deg=0.0, y=None):
    """땅 위 자리에 빈 객체를 두고, 그 아래에 소품을 만든다"""
    return lib.empty(name, col, V3(lx, ground(lx, lz) if y is None else y, lz), math.radians(rot_deg), parent=pav)


# ---------------------------------------------------------------- 디딤돌
stones = []
for i, (x, z, sw, sd, rot) in enumerate(P.PATH_STONES):
    # 돌 윗면은 자리에서 가장 높은 땅보다 2.5cm 위, 아랫면은 가장 낮은 땅보다 4cm 아래 (땅에 박혀 보이게)
    c, s_ = math.cos(math.radians(rot)), math.sin(math.radians(rot))
    hs = []
    for ax in (-0.5, 0, 0.5):
        for az in (-0.5, 0, 0.5):
            px, pz = ax * sw, az * sd
            hs.append(ground(x + px * c + pz * s_, z - px * s_ + pz * c))
    top, bot = max(hs) + 0.025, min(hs) - 0.04
    root = place(f"OUT_stone_root_{i}", x, z, rot, y=0.0)
    part = geo.Part(f"OUT_stone_{i}", col, root, seed=200 + i)
    part.box3(-sw / 2, sw / 2, bot, top, -sd / 2, sd / 2, "M_stone", long="x")
    obj = part.finish()
    lib.add_bevel(obj, width=0.03, segments=3)
    stones.append(obj)

# ---------------------------------------------------------------- 정원등 (콘크리트 기둥 + 검은 갓 + 빛나는 띠)
for i, (x, z) in enumerate(P.GARDEN_LIGHTS):
    root = place(f"OUT_light_root_{i}", x, z)
    body = geo.Part(f"OUT_light_{i}", col, root, seed=220 + i)
    body.cone(V3(0, -0.08, 0), UP, 0.055, 0.052, 0.08 + 0.40, "M_concrete", segments=40)
    body.cone(V3(0, 0.52, 0), UP, 0.074, 0.070, 0.022, "M_steel_black", segments=40)
    # 빛 띠를 덮는 세로 살 (검은 금속)
    for k in range(6):
        a = k / 6 * math.tau
        p0 = V3(math.cos(a) * 0.056, 0.40, math.sin(a) * 0.056)
        body.cone(p0, UP, 0.006, 0.006, 0.12, "M_steel_black", segments=8)
    lib.add_bevel(body.finish(), width=0.003, segments=2)
    glow = geo.Part(f"OUT_light_glow_{i}", col, root, seed=230 + i)
    glow.cone(V3(0, 0.40, 0), UP, 0.050, 0.050, 0.12, "E_light", segments=40)
    glow.finish(smooth=True)

# ---------------------------------------------------------------- 벤치 (긴 방향이 z, 앉는 쪽이 +x)
b = P.BENCH
bx, bz = b["pos"]
root = place("OUT_bench_root", bx, bz)
bench = geo.Part("OUT_bench", col, root, seed=240)
frame = geo.Part("OUT_bench_frame", col, root, seed=241)
hl = b["len"] / 2
slats = 5
sw = 0.072
gap = (b["depth"] - slats * sw) / (slats - 1)
for k in range(slats):
    x0 = -b["depth"] / 2 + k * (sw + gap)
    bench.box3(x0, x0 + sw, b["height"] - 0.028, b["height"], -hl, hl, "M_bench", long="z")
for sz in (-1, 1):
    z = sz * (hl - 0.18)
    # ㄷ자 강철 다리 (납작한 띠쇠)
    frame.box3(-b["depth"] / 2 + 0.02, b["depth"] / 2 - 0.02, b["height"] - 0.068, b["height"] - 0.028,
               z - 0.006, z + 0.006, "M_steel_black", long="x")
    for sx in (-1, 1):
        x = sx * (b["depth"] / 2 - 0.04)
        frame.box3(x - 0.02, x + 0.02, -0.06, b["height"] - 0.068, z - 0.006, z + 0.006, "M_steel_black", long="y")
lib.add_bevel(bench.finish(), width=0.004, segments=2)
lib.add_bevel(frame.finish(), width=0.0015, segments=2)

# ---------------------------------------------------------------- 우산 (앞 오른쪽 기둥에 기대 둔다, 데크 위)
ux, uz = P.UMBRELLA["pos"]
root = lib.empty("OUT_umbrella_root", col, V3(ux, P.DECK_TOP, uz), 0.0, parent=pav)
umb = geo.Part("OUT_umbrella", col, root, seed=250)
tip = V3(0, 0, 0)
# 기둥 옆면(정자 로컬 x = POST_X - POST/2)에 위쪽이 닿게 기울인다
lean_top = V3(P.POST_X - P.POST / 2 - 0.035 - ux, 0.86, P.POST_Z - 0.02 - uz)
axis = (lean_top - tip).normalized()
umb.cone(tip, axis, 0.004, 0.006, 0.08, "M_steel_black", segments=12)  # 끝 쇠
umb.cone(tip + axis * 0.08, axis, 0.012, 0.042, 0.50, "M_umbrella", segments=8)  # 접힌 천
umb.cone(tip + axis * 0.58, axis, 0.042, 0.010, 0.14, "M_umbrella", segments=8)
umb.cone(tip + axis * 0.72, axis, 0.007, 0.007, 0.08, "M_steel_black", segments=12)  # 대
umb.cone(tip + axis * 0.80, axis, 0.016, 0.016, 0.10, "M_oak", segments=16)  # 손잡이
lib.add_bevel(umb.finish(smooth=True), width=0.001, segments=1)

# ---------------------------------------------------------------- 장작 더미 (뒤 왼쪽 처마 밑)
f = P.FIREWOOD
fx, fz = f["pos"]
root = place("OUT_firewood_root", fx, fz)
rack = geo.Part("OUT_firewood_rack", col, root, seed=260)
logs = geo.Part("OUT_firewood", col, root, seed=261)
hl = f["len"] / 2
hd = f["depth"] / 2
for sz in (-1, 1):
    z = sz * hl
    for sx in (-1, 1):
        x = sx * hd
        rack.box3(x - 0.012, x + 0.012, -0.05, f["height"], z - 0.012, z + 0.012, "M_steel_black", long="y")
    rack.box3(-hd - 0.012, hd + 0.012, 0.06, 0.084, z - 0.012, z + 0.012, "M_steel_black", long="x")
for sx in (-1, 1):
    rack.box3(sx * hd - 0.012, sx * hd + 0.012, 0.06, 0.084, -hl, hl, "M_steel_black", long="z")
lib.add_bevel(rack.finish(), width=0.002, segments=1)
rng = random.Random(7)
y = 0.084
row = 0
while y < f["height"] - 0.10:
    r_row = rng.uniform(0.045, 0.062)
    z = -hl + 0.02 + (r_row if row % 2 == 0 else r_row * 2)
    while z < hl - r_row - 0.01:
        r = r_row * rng.uniform(0.82, 1.12)
        length = rng.uniform(0.30, 0.36)
        x0 = -length / 2 + rng.uniform(-0.02, 0.02)
        a = V3(x0, y + r, z)
        logs.cone(a, Vector((1, 0, 0)), r, r * rng.uniform(0.96, 1.0), length, "M_bark", segments=14)
        z += r_row * 2.02
    y += r_row * 1.78
    row += 1
lib.add_bevel(logs.finish(smooth=True), width=0.004, segments=1)

print("outdoor ok", {o.name: len(o.data.polygons) for o in col.objects if o.type == "MESH"})
