"""작업 책상 세트: 호두나무 책상(얕은 서랍), 참나무 의자(종이끈 엮은 좌판), 황동 스탠드, 리넨 펜던트,
머그, 양장 책 3권, 노트(고무줄, 가름끈)와 펜.

좌표: DESK_root(책상 윗면 가운데) 기준 three 좌표. 의자는 DESK_chair_root(바닥) 기준, 앉는 사람이 -z를 본다.
"""

import math

from mathutils import Matrix, Vector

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
X = V3(1, 0, 0)
Z = V3(0, 0, 1)


def finish(part, bevel=0.002, segments=2, smooth=None):
    obj = part.finish(smooth=smooth)
    if bevel:
        lib.add_bevel(obj, width=bevel, segments=segments)
    return obj


def lathe_y(part, profile, mat, base, **kw):
    """three 위(+y) 축 돌림"""
    return part.lathe(profile, mat, base=base, axis=UP, **kw)


# ---------------------------------------------------------------- 책상
hw, hd = P.DESK_W / 2, P.DESK_D / 2
TOP_T = 0.032
EDGE_T = 0.014  # 가장자리 두께 (아래를 비스듬히 깎아 얇아 보이게)
UNDER = 0.035  # 아랫면이 안쪽으로 들어간 거리
desk = geo.Part("DESK_desk", col, desk_root, seed=101)
top_verts = []
for y, ix, iz in ((0.0, hw, hd), (-EDGE_T, hw, hd), (-TOP_T, hw - UNDER, hd - UNDER)):
    for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        top_verts.append(V3(sx * ix, y, sz * iz))
faces = [(0, 3, 2, 1), (8, 9, 10, 11)]
for ring in (0, 4):
    for k in range(4):
        a, b = ring + k, ring + (k + 1) % 4
        faces.append((a, b, b + 4, a + 4))
desk.faces(top_verts, faces, "M_walnut", grain=X)
# 다리: 바닥에서 위로 굵어지는 둥근 다리, 앞뒤로 살짝 벌어진다
for sx in (-1, 1):
    for sz in (-1, 1):
        top = V3(sx * (hw - 0.08), -TOP_T, sz * (hd - 0.07))
        foot = V3(sx * (hw - 0.05), -P.DESK_H, sz * (hd - 0.04))
        axis = top - foot
        desk.cone(foot, axis, 0.018, 0.026, axis.length, "M_walnut", segments=24, smooth=True)
# 앞치마(상판 아래 띠). 앞쪽(+z, 앉는 쪽) 가운데에 서랍
ah = 0.075
ya0, ya1 = -TOP_T - ah, -TOP_T
desk.box3(-hw + 0.10, hw - 0.10, ya0, ya1, hd - 0.10, hd - 0.08, "M_walnut", long="x")
desk.box3(-hw + 0.10, hw - 0.10, ya0, ya1, -hd + 0.08, -hd + 0.10, "M_walnut", long="x")
for sx in (-1, 1):
    x = sx * (hw - 0.09)
    desk.box3(x - 0.01, x + 0.01, ya0, ya1, -hd + 0.10, hd - 0.10, "M_walnut", long="z")
dw = 0.24
desk.box3(-dw, dw, ya0 + 0.008, ya1 - 0.004, hd - 0.080, hd - 0.062, "M_walnut", long="x")  # 서랍 앞판
desk_obj = finish(desk, bevel=0.003)
# 서랍 손잡이 (앞을 보는 황동 꼭지)
pull = geo.Part("DESK_pull", col, desk_root, seed=102)
pull.lathe([(0.0, 0.0), (0.006, 0.0), (0.006, 0.010), (0.011, 0.014), (0.010, 0.019), (0.0, 0.020)], "M_brass",
           base=V3(0, (ya0 + ya1) / 2 + 0.002, hd - 0.062), axis=Z, segments=20)
pull.finish()

# ---------------------------------------------------------------- 의자 (참나무, 종이끈 좌판)
cx_, cz_ = P.CHAIR["pos"]
chair_root = lib.empty("DESK_chair_root", col, V3(cx_, P.DECK_TOP, cz_), math.radians(P.CHAIR["rot_deg"]),
                       parent=pav)
chair = geo.Part("DESK_chair", col, chair_root, seed=111)
cord = geo.Part("DESK_seat", col, chair_root, seed=112)
SEAT_Y = 0.43
FOOT_B, TOP_B, H_B = (0.195, 0.175), (0.190, 0.245), 0.80  # 뒷다리 발과 꼭대기 (x, z), 높이


def back_leg(y):
    """높이 y에서 뒷다리 중심 (|x|, z)"""
    t = y / H_B
    return FOOT_B[0] + (TOP_B[0] - FOOT_B[0]) * t, FOOT_B[1] + (TOP_B[1] - FOOT_B[1]) * t


FX, FZ = 0.200, -0.185  # 앞다리
for sx in (-1, 1):
    chair.cone(V3(sx * FX, 0, FZ), UP, 0.016, 0.019, SEAT_Y - 0.004, "M_oak", segments=20, smooth=True)
    foot = V3(sx * FOOT_B[0], 0, FOOT_B[1])
    top = V3(sx * TOP_B[0], H_B, TOP_B[1])
    chair.cone(foot, top - foot, 0.017, 0.014, (top - foot).length, "M_oak", segments=20, smooth=True)
    # 옆 아래 가로대 (둥근 막대)
    y = 0.16
    bx, bz = back_leg(y)
    chair.tube([V3(sx * FX, y, FZ), V3(sx * bx, y, bz)], 0.0085, "M_oak", sides=12, caps=False)
# 앞 아래 가로대
chair.tube([V3(-FX, 0.21, FZ), V3(FX, 0.21, FZ)], 0.0085, "M_oak", sides=12, caps=False)

# 좌판 틀: 둥근 막대 4개. 앞뒤는 옆보다 조금 높다 (끈이 엇갈려 감기는 자리)
RAIL_R = 0.011
YF, YS = SEAT_Y - 0.020, SEAT_Y - 0.032
bxs, bzs = back_leg(YF)
rails = {
    "front": (V3(-FX, YF, FZ), V3(FX, YF, FZ)),
    "back": (V3(-bxs, YF, bzs), V3(bxs, YF, bzs)),
    "left": (V3(-FX, YS, FZ), V3(-back_leg(YS)[0], YS, back_leg(YS)[1])),
    "right": (V3(FX, YS, FZ), V3(back_leg(YS)[0], YS, back_leg(YS)[1])),
}
for a, b in rails.values():
    chair.tube([a, b], RAIL_R, "M_oak", sides=14, caps=False)


# 등받이: 앉는 쪽으로 오목하게 휜 판 2개. 양 끝은 뒷다리에 끼워 넣고, 뒷다리 기울기를 따라 눕는다
def back_rail(y0, y1, sag, t, segs=16):
    for i in range(segs):
        corners = {}
        for ii, frac in enumerate((i / segs, (i + 1) / segs)):
            u = -1 + 2 * frac
            for kk, y in enumerate((y0, y1)):
                lx, lz = back_leg(y)
                x = u * lx
                zf = lz - t / 2 + sag * (1 - u * u)  # 가운데가 뒤(+z)로 들어가 앉는 쪽이 오목하다
                for jj, zz in enumerate((zf, zf + t)):
                    corners[(ii, jj, kk)] = V3(x, y, zz)
        chair.hexa(corners, (X, Z, UP), "M_oak", offset=(i * 0.04, 0))


back_rail(0.64, 0.765, 0.034, 0.020)
back_rail(0.50, 0.535, 0.030, 0.018)


# 종이끈 좌판: 네 막대에서 감겨 나온 끈이 가운데 X자 솔기에서 만난다 (삼각형 네 조각)
CORD_R = 0.0028


def weave(name, a, b, inward):
    """막대 a->b(Blender)에 감긴 끈들. inward = 좌판 안쪽 수평 방향. 끈 끝은 대각선 솔기"""
    rail = b - a
    length = rail.length
    n = int(length / (CORD_R * 2.05))
    u_dir = rail.normalized()
    w_dir = Vector(inward).normalized()  # Blender 수평
    c_seat = (rails["front"][0] + rails["front"][1] + rails["back"][0] + rails["back"][1]) / 4
    for k in range(n):
        t = (k + 0.5) / n
        c = a + rail * t  # 막대 중심
        # 대각선 솔기까지의 거리: 삼각형이라 가운데로 갈수록 길다
        reach = (1 - abs(2 * t - 1)) * (c_seat - c).dot(w_dir)
        ring = RAIL_R + CORD_R
        pts = []
        for ang in (-150, -110, -70, -30, 0, 30, 60, 90):
            th = math.radians(ang)
            pts.append(c + (-w_dir * math.cos(th) + UP * math.sin(th)) * ring)
        top = c + UP * ring
        # 네 조각이 솔기에서 같은 높이로 만나게: 막대 높이에서 출발해 공통 솔기 높이로 부드럽게 내려간다
        seam_z = (YF + YS) / 2 + ring - 0.007
        steps = max(2, int(reach / 0.03))
        for s in range(1, steps + 1):
            f = s / steps
            e = f * f * (3 - 2 * f)
            q = top + w_dir * (reach * f)
            q.z = top.z + (seam_z - top.z) * e - 0.004 * math.sin(math.pi * f) * (1 - abs(2 * t - 1))
            pts.append(q)
        cord.tube(pts, CORD_R, "M_cord", sides=5, caps=True)


ctr = (rails["front"][0] + rails["back"][1]) / 2
for name, (a, b) in rails.items():
    mid = (a + b) / 2
    inward = ctr - mid
    inward.z = 0
    weave(name, a, b, inward)
# 끈 아래 판 (사이로 비치지 않게)
cord.box3(-FX + 0.01, FX - 0.01, YS - 0.006, YS - 0.002, FZ + 0.01, bzs - 0.01, "M_cord", long="x")
chair_obj = finish(chair, bevel=0.0015, smooth=None)
cord_obj = cord.finish()

# ---------------------------------------------------------------- 책상 스탠드 (황동)
lx, lz = P.DESK_LAMP["pos"][0] - dx, P.DESK_LAMP["pos"][1] - dz
lamp = geo.Part("DESK_lamp", col, desk_root, seed=121)
lathe_y(lamp, [(0.0, 0.0), (0.068, 0.0), (0.0705, 0.004), (0.0705, 0.010), (0.066, 0.016), (0.034, 0.023),
               (0.013, 0.027), (0.0105, 0.031), (0.0, 0.031)], "M_brass", V3(lx, 0, lz), segments=64,
        sharp=(1, 2, 3))
lamp.box3(lx - 0.006, lx + 0.006, 0.014, 0.022, lz + 0.044, lz + 0.056, "M_steel_black", long="x")  # 스위치
joint = V3(lx, 0.418, lz)
lamp.tube([V3(lx, 0.028, lz), joint], 0.0075, "M_brass", sides=16, caps=False)
arm_dir = Vector((0.55, 0.30, 0.35)).normalized()  # three 방향
arm_end = V3(lx + arm_dir.x * 0.17, 0.418 + arm_dir.y * 0.17, lz + arm_dir.z * 0.17)
lamp.tube([joint, arm_end], 0.0065, "M_brass", sides=16, caps=False)
# 관절: 팔에 수직인 가로 원통 + 조임 손잡이 둘
hinge = V3(-arm_dir.z, 0, arm_dir.x).normalized()
lamp.cone(joint - hinge * 0.016, hinge, 0.0115, 0.0115, 0.032, "M_brass", segments=20, smooth=True)
for s_ in (-1, 1):
    lamp.cone(joint + hinge * (0.016 * s_) + (hinge * 0.0 if s_ > 0 else -hinge * 0.008), hinge, 0.009, 0.0085,
              0.008, "M_brass", segments=20, smooth=True)
lamp_obj = finish(lamp, bevel=0.0006, segments=1)
# 갓: 테두리가 말린 원뿔. 바깥 -> 말린 테두리 -> 안쪽
shade_dir = V3(0.30, -0.85, 0.42).normalized()
shade = geo.Part("DESK_lamp_shade", col, desk_root, seed=122)
L_SH = 0.15
shade.lathe([(0.0, -0.004), (0.020, -0.004), (0.028, 0.002), (0.086, L_SH), (0.0895, L_SH + 0.002),
             (0.089, L_SH + 0.006), (0.085, L_SH + 0.004), (0.0835, L_SH - 0.002), (0.026, 0.006), (0.0, 0.006)],
            "M_brass", base=arm_end, axis=shade_dir, segments=64, sharp=(2, 7))
# 전구: 갓 밖에서도 보이게 크게(1.35배) 하고 입구 쪽으로 내렸다 (11-23: 갓 바닥에서 0.05 -> 0.085, 입구는 0.15).
# 책상 조명(LAMP_desk)도 이 자리로 따라간다. 갓 바닥에서 전구 목까지는 검은 소켓이 잇는다
BULB_K = 1.35
bulb_pos = arm_end + shade_dir * 0.085
bulb_base = bulb_pos - shade_dir * 0.022 * BULB_K
shade.cone(arm_end + shade_dir * 0.004, shade_dir, 0.0125, 0.0115, (bulb_base - arm_end).length - 0.002,
           "M_steel_black", segments=24, smooth=True)
shade_obj = shade.finish()
bulb = geo.Part("DESK_lamp_bulb", col, desk_root, seed=123)
bulb.lathe([(r * BULB_K, h * BULB_K) for r, h in
            [(0.0, 0.0), (0.010, 0.002), (0.020, 0.012), (0.024, 0.026), (0.022, 0.040), (0.014, 0.050), (0.0, 0.053)]],
           "E_lamp", base=bulb_base, axis=shade_dir, segments=24)
bulb.finish()
# 천 전선: 받침 뒤에서 책상 위를 지나 뒤 모서리로 넘어가 바닥까지
cable = geo.Part("DESK_lamp_cable", col, desk_root, seed=124)
by = 0.004
cable.tube([V3(lx - 0.01, 0.012, lz - 0.066), V3(lx - 0.03, by, lz - 0.10), V3(lx - 0.05, by, -hd + 0.06),
            V3(lx - 0.07, by, -hd + 0.012), V3(lx - 0.075, -0.012, -hd - 0.004), V3(lx - 0.08, -0.06, -hd - 0.012),
            V3(lx - 0.09, -0.40, -hd - 0.02), V3(lx - 0.11, -P.DESK_H + 0.02, -hd - 0.05),
            V3(lx - 0.16, -P.DESK_H + 0.004, -hd - 0.12), V3(lx - 0.30, -P.DESK_H + 0.004, -hd - 0.16)],
           0.0028, "M_cloth_cord", sides=8, caps=True)
cable.finish()

# ---------------------------------------------------------------- 펜던트 등 (리넨 드럼 갓, 아래로 보이는 전구)
px, pz = P.PENDANT["pos"]
pd = P.PENDANT
r = pd["shade_d"] / 2
sh = pd["shade_h"]
pend_root = lib.empty("DESK_pendant_root", col, V3(px, pd["bottom"], pz), 0.0, parent=pav)
pend = geo.Part("DESK_pendant", col, pend_root, seed=131)
t = 0.003
pend.lathe([(r, 0.0), (r, sh), (r - t, sh), (r - t, 0.0), (r, 0.0)], "M_linen", base=V3(0, 0, 0), axis=UP,
           segments=96, sharp=(0, 1, 2, 3))
pend_obj = pend.finish()
metal = geo.Part("DESK_pendant_metal", col, pend_root, seed=132)
for y in (0.0, sh):
    ring = [(r - 0.0015 + 0.0025 * math.cos(a), y + 0.0025 * math.sin(a))
            for a in (math.tau * k / 8 for k in range(9))]
    metal.lathe(ring, "M_brass", base=V3(0, 0, 0), axis=UP, segments=96)
# 거미 받침: 가운데 고리에서 윗테로 세 갈래
hub_y = sh - 0.012
for k in range(3):
    a = math.tau * k / 3 + 0.3
    metal.tube([V3(math.cos(a) * 0.022, hub_y, math.sin(a) * 0.022), V3(math.cos(a) * (r - 0.004), sh - 0.002,
                                                                          math.sin(a) * (r - 0.004))],
               0.0018, "M_brass", sides=6, caps=True)
lathe_y(metal, [(0.0, hub_y - 0.06), (0.016, hub_y - 0.06), (0.0165, hub_y - 0.01), (0.023, hub_y - 0.004),
                (0.023, hub_y + 0.004), (0.006, hub_y + 0.006), (0.0, hub_y + 0.006)], "M_brass", V3(0, 0, 0),
        segments=32, sharp=(1, 3, 4))
metal.finish()
glow = geo.Part("DESK_pendant_bulb", col, pend_root, seed=133)
bulb_c = hub_y - 0.06 - 0.055
glow.lathe([(0.0, bulb_c - 0.052), (0.025, bulb_c - 0.045), (0.045, bulb_c - 0.018), (0.050, bulb_c + 0.006),
            (0.042, bulb_c + 0.030), (0.018, bulb_c + 0.050), (0.012, bulb_c + 0.058), (0.0, bulb_c + 0.058)],
           "E_lamp", base=V3(0, 0, 0), axis=UP, segments=32)
glow.finish()
# 전선과 천장 받침: 펜던트 위에 서까래가 지나가면 서까래 아랫면에 단다
ceil_y = P.y_top(px)
for kind, z in P.rafter_zs():
    half = (P.PRINCIPAL_W if kind == "principal" else P.RAFTER_W) / 2 + 0.05
    if abs(z - pz) < half:
        ceil_y = P.y_top(px) - (P.PRINCIPAL_H if kind == "principal" else P.RAFTER_H) / math.cos(
            math.radians(P.PITCH_DEG))
        break
hang = geo.Part("DESK_pendant_cord", col, pend_root, seed=134)
top = ceil_y - pd["bottom"]
hang.tube([V3(0, hub_y + 0.006, 0), V3(0, top - 0.025, 0)], 0.0035, "M_cloth_cord", sides=8, caps=False)
lathe_y(hang, [(0.0, top - 0.026), (0.022, top - 0.026), (0.045, top - 0.008), (0.050, top - 0.002), (0.050, top),
               (0.0, top)], "M_brass", V3(0, 0, 0), segments=48, sharp=(1, 3))
finish(hang, bevel=0)

# ---------------------------------------------------------------- 머그 (돌림판 단면, 손잡이, 커피)
mug = geo.Part("DESK_mug", col, desk_root, seed=141)
mx, mz = 0.3847, -0.0393  # 11-23: 사용자가 Blender에서 옮긴 자리 (책상 로컬. 책상을 옮긴 만큼 뺐다). 손잡이는 맥북 반대쪽
base = V3(mx, 0, mz)
lathe_y(mug, [(0.0, 0.003), (0.030, 0.003), (0.031, 0.0), (0.036, 0.0), (0.040, 0.004), (0.0405, 0.030),
              (0.042, 0.070), (0.043, 0.092), (0.0425, 0.0945), (0.0392, 0.0945), (0.0388, 0.090), (0.0378, 0.050),
              (0.036, 0.013), (0.030, 0.009), (0.0, 0.009)], "M_ceramic", base, segments=64, sharp=(2, 3))
lathe_y(mug, [(0.0383, 0.072), (0.0, 0.072)], "M_coffee", base, segments=64)
handle = [V3(mx + 0.040, 0.076, mz), V3(mx + 0.058, 0.079, mz), V3(mx + 0.068, 0.068, mz), V3(mx + 0.069, 0.045, mz),
          V3(mx + 0.062, 0.030, mz), V3(mx + 0.048, 0.026, mz), V3(mx + 0.039, 0.028, mz)]
mug.sweep(handle, [(0.0055 * math.cos(a), 0.0042 * math.sin(a)) for a in (math.tau * k / 12 for k in range(12))],
          "M_ceramic", closed=True, caps=True, smooth=True, up=V3(0, 0, 1))
mug_obj = mug.finish()

# ---------------------------------------------------------------- 양장 책 3권과 노트·펜
books = geo.Part("DESK_books", col, desk_root, seed=151)
y = 0.0
for (bw_, bt, bd, rot, mat) in ((0.245, 0.034, 0.172, 6, "M_book_a"), (0.225, 0.026, 0.158, -4, "M_book_b"),
                                (0.205, 0.022, 0.142, 11, "M_book_a")):
    c, s = math.cos(math.radians(rot)), math.sin(math.radians(rot))
    cx0, cz0 = -0.4571, -0.0287  # 11-23: 사용자가 Blender에서 옮긴 자리 (책상 로컬. 책상을 옮긴 만큼 뺐다)
    U = Vector((c, s, 0))  # three에서 y축 회전 -> Blender z축 회전
    V = Vector((-s, c, 0))
    ct = 0.0025  # 표지 두께
    ov = 0.003  # 표지가 책장보다 나온 길이
    o = V3(cx0, y, cz0) - U * (bw_ / 2) - V * (bd / 2)
    books.block(o, U, V, UP, (bw_, bd, ct), mat)  # 아래 표지
    books.block(o + UP * (bt - ct), U, V, UP, (bw_, bd, ct), mat)  # 위 표지
    books.block(o + U * ov + V * ov + UP * ct, U, V, UP, (bw_ - 2 * ov, bd - ov - 0.002, bt - 2 * ct), "M_paper")
    # 둥근 책등 (-V 쪽): 단면 x = V 방향, y = 위. 책 안쪽 2mm에서 시작해 바깥으로 4.5mm 둥글게 나온다 (반시계)
    prof = [(0.002, -bt / 2), (0.002, bt / 2)]
    prof += [(-0.0045 * math.sin(math.pi * k / 8), bt / 2 * math.cos(math.pi * k / 8)) for k in range(9)]
    spine_path = [o + V * 0.0005 + UP * (bt / 2), o + U * bw_ + V * 0.0005 + UP * (bt / 2)]
    books.sweep(spine_path, prof, mat, closed=True, caps=True, smooth=False, up=UP)
    y += bt
books_obj = finish(books, bevel=0.0012, segments=1)

note = geo.Part("DESK_notebook", col, desk_root, seed=161)
# 11-23: (-0.25, 0.23, -14°)에 있을 때 맥북 왼쪽 아래에 깔려 있었다 -> (-0.45, 0.23, -4°)로 뺐고,
# 그 뒤 사용자가 Blender에서 다시 옮겼다 (책상 중심 둘레로 -16.3° 돌리고 밀었다 -> 노트 중심과 각도로 옮겨 적음)
NOTE_X, NOTE_Z, NOTE_ROT = -0.3522, 0.1778, -20.3191  # 책상 로컬 (책상을 옮긴 만큼 뺐다)
c, s = math.cos(math.radians(NOTE_ROT)), math.sin(math.radians(NOTE_ROT))
U, V = Vector((c, s, 0)), Vector((-s, c, 0))
nw, nd, nt = 0.21, 0.148, 0.013
o = V3(NOTE_X, 0, NOTE_Z) - U * (nw / 2) - V * (nd / 2)
note.block(o, U, V, UP, (nw, nd, 0.0016), "M_leather")
note.block(o + UP * (nt - 0.0016), U, V, UP, (nw, nd, 0.0016), "M_leather")
note.block(o + U * 0.0015 + V * 0.002 + UP * 0.0016, U, V, UP, (nw - 0.003, nd - 0.004, nt - 0.0032), "M_paper")
note.block(o, U, V, UP, (0.0025, nd, nt), "M_leather")  # 책등 쪽 표지
# 고무줄: 오른쪽 끝 가까이 세로로 한 바퀴
eb = o + U * (nw - 0.025)
for yy in (-0.0006, nt):
    note.block(eb + UP * yy - V * 0.0006, U, V, UP, (0.006, nd + 0.0012, 0.0006), "M_steel_black")
# 가름끈: 아래로 삐져나와 책상에 눕는다
rb = o + U * (nw * 0.55)
note.tube([rb + UP * (nt * 0.5) + V * 0.002, rb - V * 0.012 + UP * 0.0012, rb - V * 0.045 + U * 0.006 + UP * 0.0006],
          0.0016, "M_book_b", sides=4, caps=True, smooth=True)
note_obj = finish(note, bevel=0.0008, segments=1)
pen = geo.Part("DESK_pen", col, desk_root, seed=162)
# 펜은 노트 위에 노트와 함께 놓인다. 노트 각도 -4°일 때 정한 자리를 노트 기준(U, V)으로 바꿔 둔다
c0, s0 = math.cos(math.radians(-4)), math.sin(math.radians(-4))
U0, V0 = Vector((c0, s0, 0)), Vector((-s0, c0, 0))
off, pd0 = V3(-0.06, 0, 0.02), Vector((0.13, 0.05, 0))
pen_a = V3(NOTE_X, 0.0185, NOTE_Z) + U * off.dot(U0) + V * off.dot(V0)
pen_b = pen_a + U * pd0.dot(U0) + V * pd0.dot(V0)
pdir = (pen_b - pen_a).normalized()
L_PEN = (pen_b - pen_a).length
pen.lathe([(0.0, 0.0), (0.0012, 0.0), (0.0035, 0.012), (0.0046, 0.030), (0.0048, L_PEN * 0.58),
           (0.0053, L_PEN * 0.58 + 0.001), (0.0053, L_PEN - 0.004), (0.0045, L_PEN - 0.0005), (0.0, L_PEN)],
          "M_steel_black", base=pen_a, axis=pdir, segments=20, sharp=(4, 5))
# 클립: 뚜껑 위쪽에 붙은 가는 띠
side = pdir.cross(UP).normalized()
up_n = side.cross(pdir).normalized()
clip0 = pen_a + pdir * (L_PEN * 0.66) + up_n * 0.0056
clip1 = pen_a + pdir * (L_PEN - 0.010) + up_n * 0.0058
pen.tube([clip0, clip0 + pdir * 0.004 + up_n * 0.0015, clip1 + up_n * 0.0012], 0.0009, "M_brass", sides=4,
         caps=True)
pen.finish(smooth=None)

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

# 의자 등받이 검사: 등받이 판 양 끝 꼭짓점이 뒷다리 원통(반지름 약 1.5cm) 안에 있어야 한다
worst = 0.0
for v in chair_obj.data.vertices:
    co = v.co
    y = co.z
    if not (0.495 <= y <= 0.77):
        continue
    lx_, lz_ = back_leg(y)
    tz = -co.y
    if abs(abs(co.x) - lx_) < 0.004 and abs(tz - lz_) < 0.03:
        worst = max(worst, math.hypot(abs(co.x) - lx_, tz - lz_))
print("desk ok", {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in col.objects if o.type == "MESH"},
      "backrest end max distance from leg axis (m):", round(worst, 4))
