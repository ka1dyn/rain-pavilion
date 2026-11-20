"""작업 책상 세트: 호두나무 책상, 참나무 의자, 책상 스탠드, 펜던트 등, 머그, 책 더미, 노트와 펜.

좌표: DESK_root(책상 윗면 가운데) 기준 three 좌표. 의자는 DESK_chair(바닥) 기준.
"""

import math

from mathutils import Vector

import geo
import lib
import params as P
from lib import V3

col = lib.collection("DESK")
lib.clear_collection(col)
pav = lib.bpy.data.objects["PAV_root"]  # 10_pavilion.py가 만든 것 (위치·회전을 건드리지 않는다)
dx, dz = P.DESK_CENTER
desk_root = lib.empty("DESK_root", col, V3(dx, P.DESK_TOP, dz), 0.0, parent=pav)
UP = Vector((0, 0, 1))


def finish(part, bevel=0.002, segments=2, smooth=False):
    obj = part.finish(smooth=smooth)
    if bevel:
        lib.add_bevel(obj, width=bevel, segments=segments)
    return obj


# ---------------------------------------------------------------- 책상
hw, hd = P.DESK_W / 2, P.DESK_D / 2
TOP_T = 0.032
desk = geo.Part("DESK_desk", col, desk_root, seed=101)
desk.box3(-hw, hw, -TOP_T, 0, -hd, hd, "M_walnut", long="x")
# 다리: 바닥에서 위로 가늘어지는 둥근 다리, 앞뒤로 살짝 벌어진다
for sx in (-1, 1):
    for sz in (-1, 1):
        top = V3(sx * (hw - 0.08), -TOP_T, sz * (hd - 0.07))
        foot = V3(sx * (hw - 0.05), -P.DESK_H, sz * (hd - 0.04))
        axis = top - foot
        desk.cone(foot, axis, 0.018, 0.026, axis.length, "M_walnut", segments=24)
# 앞치마(상판 아래 띠)
ah = 0.075
desk.box3(-hw + 0.10, hw - 0.10, -TOP_T - ah, -TOP_T, hd - 0.10, hd - 0.08, "M_walnut", long="x")
desk.box3(-hw + 0.10, hw - 0.10, -TOP_T - ah, -TOP_T, -hd + 0.08, -hd + 0.10, "M_walnut", long="x")
for sx in (-1, 1):
    x = sx * (hw - 0.09)
    desk.box3(x - 0.01, x + 0.01, -TOP_T - ah, -TOP_T, -hd + 0.10, hd - 0.10, "M_walnut", long="z")
finish(desk, bevel=0.003)

# ---------------------------------------------------------------- 의자 (바닥 기준, 앉는 사람이 -z를 본다)
cx_, cz_ = P.CHAIR["pos"]
chair_root = lib.empty("DESK_chair_root", col, V3(cx_, P.DECK_TOP, cz_), math.radians(P.CHAIR["rot_deg"]),
                       parent=pav)
chair = geo.Part("DESK_chair", col, chair_root, seed=111)
SEAT_Y = 0.43
for sx in (-1, 1):
    # 앞다리
    chair.cone(V3(sx * 0.200, 0, -0.185), UP, 0.016, 0.019, SEAT_Y, "M_oak", segments=20)
    # 뒷다리 겸 등받이 기둥: 위로 갈수록 뒤로 눕는다
    foot = V3(sx * 0.195, 0, 0.175)
    top = V3(sx * 0.190, 0.80, 0.245)
    chair.cone(foot, top - foot, 0.017, 0.014, (top - foot).length, "M_oak", segments=20)
    # 옆 가로대
    chair.box3(sx * 0.200 - 0.011, sx * 0.200 + 0.011, SEAT_Y - 0.055, SEAT_Y, -0.17, 0.17, "M_oak", long="z")
    chair.box3(sx * 0.200 - 0.008, sx * 0.200 + 0.008, 0.15, 0.17, -0.17, 0.17, "M_oak", long="z")
# 앞뒤 가로대
for z in (-0.185, 0.175):
    chair.box3(-0.19, 0.19, SEAT_Y - 0.055, SEAT_Y, z - 0.011, z + 0.011, "M_oak", long="x")
# 등받이: 휜 판 (앉는 쪽이 오목하다)
segs = 12
for i in range(segs):
    a0 = -0.21 + 0.42 * i / segs
    a1 = -0.21 + 0.42 * (i + 1) / segs
    bend = lambda x: 0.228 + 0.06 * (x / 0.21) ** 2  # noqa: E731
    z0, z1 = bend(a0), bend(a1)
    yb, yt = 0.62, 0.75
    t = 0.018
    corners = {
        (0, 0, 0): V3(a0, yb, z0), (1, 0, 0): V3(a1, yb, z1),
        (0, 1, 0): V3(a0, yb, z0 + t), (1, 1, 0): V3(a1, yb, z1 + t),
        (0, 0, 1): V3(a0, yt, z0), (1, 0, 1): V3(a1, yt, z1),
        (0, 1, 1): V3(a0, yt, z0 + t), (1, 1, 1): V3(a1, yt, z1 + t),
    }
    # (i: x, j: three +z -> Blender -y, k: 위) 는 왼손 순서라 j를 뒤집어 넣는다
    fixed = {(i_, 1 - j_, k_): co for (i_, j_, k_), co in corners.items()}
    chair.hexa(fixed, (Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))), "M_oak", offset=(i * 0.035, 0))
chair_obj = finish(chair, bevel=0.002)
# 방석
cush = geo.Part("DESK_cushion", col, chair_root, seed=112)
cush.box3(-0.205, 0.205, SEAT_Y, SEAT_Y + 0.05, -0.20, 0.19, "M_cushion", long="x")
cush_obj = cush.finish()
lib.add_bevel(cush_obj, width=0.018, segments=4)

# ---------------------------------------------------------------- 책상 스탠드 (황동)
lx, lz = P.DESK_LAMP["pos"][0] - dx, P.DESK_LAMP["pos"][1] - dz
lamp = geo.Part("DESK_lamp", col, desk_root, seed=121)
lamp.cone(V3(lx, 0, lz), UP, 0.075, 0.072, 0.018, "M_brass", segments=48)
lamp.cone(V3(lx, 0.018, lz), UP, 0.008, 0.008, 0.40, "M_brass", segments=16)
joint = V3(lx, 0.418, lz)
arm_dir = Vector((0.55, 0.30, 0.35)).normalized()  # three 방향
arm_end_t = (lx + arm_dir.x * 0.17, 0.418 + arm_dir.y * 0.17, lz + arm_dir.z * 0.17)
arm_end = V3(*arm_end_t)
lamp.cone(joint, arm_end - joint, 0.0065, 0.0065, (arm_end - joint).length, "M_brass", segments=16)
finish(lamp, bevel=0.0008)
# 갓: 아래·앞을 향한 원뿔. 두께는 Solidify로 준다
shade_dir = V3(0.30, -0.85, 0.42).normalized()
shade = geo.Part("DESK_lamp_shade", col, desk_root, seed=122)
shade.cone(arm_end, shade_dir, 0.028, 0.088, 0.15, "M_brass", segments=48, caps=False)
shade_obj = shade.finish(smooth=True)
sol = shade_obj.modifiers.new("Solidify", "SOLIDIFY")
sol.thickness = 0.0018
bulb_pos = arm_end + shade_dir * 0.05
bulb = geo.Part("DESK_lamp_bulb", col, desk_root, seed=123)
bulb.cone(bulb_pos - shade_dir * 0.025, shade_dir, 0.024, 0.024, 0.05, "E_lamp", segments=24)
bulb.finish(smooth=True)

# ---------------------------------------------------------------- 펜던트 등 (리넨 드럼 갓)
px, pz = P.PENDANT["pos"]
pd = P.PENDANT
r = pd["shade_d"] / 2
pend_root = lib.empty("DESK_pendant_root", col, V3(px, pd["bottom"], pz), 0.0, parent=pav)
pend = geo.Part("DESK_pendant", col, pend_root, seed=131)
pend.cone(V3(0, 0, 0), UP, r, r, pd["shade_h"], "M_linen", segments=96, caps=False)
pend_obj = pend.finish(smooth=True)
sol = pend_obj.modifiers.new("Solidify", "SOLIDIFY")
sol.thickness = 0.003
glow = geo.Part("DESK_pendant_glow", col, pend_root, seed=132)
glow.cone(V3(0, 0.02, 0), UP, r - 0.006, r - 0.006, 0.004, "E_lamp", segments=96)
glow.finish(smooth=True)
# 전선과 천장 받침 (천장 판 아랫면 높이까지)
ceil_y = P.y_top(px)  # 천장 판 아랫면 = 서까래 윗면
hang = geo.Part("DESK_pendant_cord", col, pend_root, seed=133)
top = ceil_y - pd["bottom"]
hang.cone(V3(0, pd["shade_h"] - 0.02, 0), UP, 0.003, 0.003, top - pd["shade_h"] + 0.02 - 0.025, "M_steel_black",
          segments=12)
hang.cone(V3(0, top - 0.025, 0), UP, 0.05, 0.045, 0.025, "M_brass", segments=48)
# 갓을 매다는 십자 살
for a in (0, 90):
    v = Vector((math.cos(math.radians(a)), 0, math.sin(math.radians(a))))
    p0 = V3(*(v * -(r - 0.004))) + Vector((0, 0, pd["shade_h"] - 0.02))
    p1 = V3(*(v * (r - 0.004))) + Vector((0, 0, pd["shade_h"] - 0.02))
    hang.cone(p0, p1 - p0, 0.0018, 0.0018, (p1 - p0).length, "M_steel_black", segments=8)
finish(hang, bevel=0)

# ---------------------------------------------------------------- 머그
mug = geo.Part("DESK_mug", col, desk_root, seed=141)
mx, mz = 0.40, 0.10
mug.cone(V3(mx, 0, mz), UP, 0.040, 0.043, 0.094, "M_ceramic", segments=48)
mug.box3(mx + 0.040, mx + 0.068, 0.025, 0.075, mz - 0.007, mz + 0.007, "M_ceramic", long="y")
finish(mug, bevel=0.002)

# ---------------------------------------------------------------- 책 더미와 노트·펜
books = geo.Part("DESK_books", col, desk_root, seed=151)
y = 0.0
for (bw, bt, bd, rot, mat) in ((0.245, 0.034, 0.172, 6, "M_book_a"), (0.225, 0.026, 0.158, -4, "M_book_b"),
                               (0.205, 0.022, 0.142, 11, "M_book_a")):
    c, s = math.cos(math.radians(rot)), math.sin(math.radians(rot))
    cx0, cz0 = -0.43, 0.04
    U = Vector((c, s, 0))  # three에서 y축 회전 -> Blender z축 회전
    V = Vector((-s, c, 0))
    origin = V3(cx0, y, cz0) - U * (bw / 2) - V * (bd / 2)
    books.block(origin, U, V, Vector((0, 0, 1)), (bw, bd, bt), mat)
    y += bt
finish(books, bevel=0.0015)
note = geo.Part("DESK_notebook", col, desk_root, seed=161)
c, s = math.cos(math.radians(-14)), math.sin(math.radians(-14))
U, V = Vector((c, s, 0)), Vector((-s, c, 0))
origin = V3(-0.25, 0, 0.23) - U * 0.105 - V * 0.074
note.block(origin, U, V, Vector((0, 0, 1)), (0.21, 0.148, 0.013), "M_leather")
pen_a = V3(-0.31, 0.0185, 0.25)
pen_b = pen_a + Vector((0.13, 0.05, 0))
note.cone(pen_a, pen_b - pen_a, 0.0052, 0.0052, (pen_b - pen_a).length, "M_steel_black", segments=16)
finish(note, bevel=0.0012)

# 조명 자리 (Blender 확인용 조명을 옮긴다)
lamp_light = lib.bpy.data.objects.get("LAMP_pendant")
if lamp_light is not None:
    lamp_light.parent = pend_root
    lamp_light.location = V3(0, 0.10, 0)
desk_light = lib.bpy.data.objects.get("LAMP_desk")
if desk_light is None:
    data = lib.bpy.data.lights.new("LAMP_desk", "POINT")
    desk_light = lib.bpy.data.objects.new("LAMP_desk", data)
    lib.collection("LIGHTS").objects.link(desk_light)
desk_light.data.color = lamp_light.data.color if lamp_light else (1, 0.6, 0.3)
desk_light.data.energy = 4 * math.pi * 0.6
desk_light.data.shadow_soft_size = 0.02
desk_light.parent = desk_root
desk_light.location = bulb_pos

# 참고 맥북과 홈·화면 카메라를 새 책상 높이로
mac = lib.bpy.data.objects.get("REF_mac")
if mac is not None:
    mac.location = V3(lib.MAC_POS[0], P.MAC_Y, lib.MAC_POS[2])
lib.place_cameras(lib.collection("CAMS"), P.MAC_Y)

print("desk ok", {o.name: len(o.data.polygons) for o in col.objects if o.type == "MESH"})
