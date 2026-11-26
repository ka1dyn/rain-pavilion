"""작업 책상 세트: 호두나무 책상(얕은 서랍), 참나무 의자(종이끈 엮은 좌판), 황동 스탠드, 리넨 펜던트, 머그,
펠트 데스크 패드, 펼친 스케치북(연필, 가름끈, 고무줄, 붙여 둔 포스트잇), 분홍 포스트잇 한 장, 헤드폰과 거치대, 스탠드 앞 화분(스킨답서스).

11-26 책상 그림자 (앱 light/DeskShadows.tsx): 스탠드 빛이 센 곳은 전구 발밑 반경 약 0.28m(책상 왼쪽 1/3)뿐이고,
홈 카메라가 낮게 봐서 카메라 쪽으로 뻗는 그림자는 짧아 보인다. 그래서 스케치북을 앞으로 옮겨 그 자리에 화분을 세우고,
화분 그림자가 밝은 종이 위에 떨어지게 했다. 의자는 책상 오른쪽 끝으로 붙이고 홈 화면 밖에 둔다 (params.CHAIR).

11-25 홈 화면 다시 잡기: 홈 카메라가 책상 정면 멀리서 좁은 화각(망원)으로 책상 하나만 본다. 하늘을 넓게 두려고
카메라가 책상 윗면보다 약 0.4m만 높아서, 책상 위를 낮은 각도(약 10°)로 본다. 그래서
- 납작한 물건보다 서 있는 실루엣이 장면을 만든다: 왼쪽 스탠드, 가운데 맥북, 오른쪽 헤드폰 거치대 (삼각 구도)
- 맥북 바로 뒤·위에는 아무것도 두지 않는다 (맥북 위로 하늘과 제목까지 여백이 이어지게)
- 스케치북 면은 스탠드 빛을 받는 밝은 면, 포스트잇은 끝이 들떠 낮은 각도에서도 모양이 보이게
- 그림(와이어프레임 스케치, 포스트잇 낙서)은 텍스처 한 장에 모았다: scripts/build-desk-prints.mjs, 앱 재질 print
책 3권, 노트와 펜은 뺐다 (11-23까지).

좌표: DESK_root(책상 윗면 가운데) 기준 three 좌표 (x 오른쪽, y 위, z 앉는 쪽 = 홈 카메라 쪽).
의자는 DESK_chair_root(바닥) 기준, 앉는 사람이 -z를 본다.
맥북(앱 Mac.tsx, 실제보다 약 1.45배 큰 모델)은 움직이지 않는다. 책상 로컬로 x -0.209 ~ 0.247, z -0.137 ~ 0.191,
화면 위 끝 높이 0.33. 1.1m 책상에서 맥북 양옆 빈 곳은 왼쪽 0.34m, 오른쪽 0.30m라 소품은 이 안에 둔다.
"""

import math

import bmesh
from mathutils import Matrix, Vector

import geo
import lib
import params as P
import plants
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
JOINT_Y = P.DESK_LAMP["joint"]  # 11-25: 0.418 -> 0.30 (갓이 맥북 옆 높이에 오게)
joint = V3(lx, JOINT_Y, lz)
lamp.tube([V3(lx, 0.028, lz), joint], 0.0075, "M_brass", sides=16, caps=False)
# 11-25: 팔을 오른쪽(맥북 쪽) 대신 앞쪽으로 뻗는다. 갓이 맥북 왼쪽 위 모서리에 맞닿아 보이지 않게 (예전 0.55, 0.30, 0.35)
arm_dir = Vector((0.30, 0.30, 0.55)).normalized()  # three 방향
arm_end = V3(lx + arm_dir.x * 0.17, JOINT_Y + arm_dir.y * 0.17, lz + arm_dir.z * 0.17)
lamp.tube([joint, arm_end], 0.0065, "M_brass", sides=16, caps=False)
# 관절: 팔에 수직인 가로 원통 + 조임 손잡이 둘
hinge = V3(-arm_dir.z, 0, arm_dir.x).normalized()
lamp.cone(joint - hinge * 0.016, hinge, 0.0115, 0.0115, 0.032, "M_brass", segments=20, smooth=True)
for s_ in (-1, 1):
    lamp.cone(joint + hinge * (0.016 * s_) + (hinge * 0.0 if s_ > 0 else -hinge * 0.008), hinge, 0.009, 0.0085,
              0.008, "M_brass", segments=20, smooth=True)
lamp_obj = finish(lamp, bevel=0.0006, segments=1)
# 갓: 테두리가 말린 원뿔. 바깥 -> 말린 테두리 -> 안쪽
shade_dir = V3(0.19, -0.81, 0.55).normalized()  # 11-25: 갓이 앞쪽 스케치북을 비춘다 (예전 0.30, -0.85, 0.42)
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
           "E_lamp_desk", base=bulb_base, axis=shade_dir, segments=24)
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
mx, mz = 0.428, 0.146  # 11-26 (2): 사용자가 뒤로 옮겼다 (예전 0.40, 0.255). 11-25: 맥북 오른쪽 앞, 헤드폰보다 확실히 앞 (컵 아래에 맞닿아 보이지 않게). 손잡이는 맥북 반대쪽. 예전 (0.3847, -0.0393)
base = V3(mx, 0, mz)
lathe_y(mug, [(0.0, 0.003), (0.030, 0.003), (0.031, 0.0), (0.036, 0.0), (0.040, 0.004), (0.0405, 0.030),
              (0.042, 0.070), (0.043, 0.092), (0.0425, 0.0945), (0.0392, 0.0945), (0.0388, 0.090), (0.0378, 0.050),
              (0.036, 0.013), (0.030, 0.009), (0.0, 0.009)], "M_ceramic", base, segments=64, sharp=(2, 3))
lathe_y(mug, [(0.0383, 0.072), (0.0, 0.072)], "M_coffee", base, segments=64)
handle_ctrl = [V3(mx + 0.040, 0.076, mz), V3(mx + 0.058, 0.079, mz), V3(mx + 0.068, 0.068, mz), V3(mx + 0.069, 0.045, mz),
               V3(mx + 0.062, 0.030, mz), V3(mx + 0.048, 0.026, mz), V3(mx + 0.039, 0.028, mz)]


def catmull(pts, n):
    """점들을 지나는 매끈한 곡선 (Catmull-Rom, 구간마다 n개). 11-25: 점 7개 꺾은선이라 손잡이가 각져 보였다"""
    out = []
    ext = [pts[0] * 2 - pts[1]] + list(pts) + [pts[-1] * 2 - pts[-2]]
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        for k in range(n):
            t = k / n
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                              + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t))
    out.append(pts[-1].copy())
    return out


mug.sweep(catmull(handle_ctrl, 6),
          [(0.0055 * math.cos(a), 0.0042 * math.sin(a)) for a in (math.tau * k / 16 for k in range(16))],
          "M_ceramic", closed=True, caps=True, smooth=True, up=V3(0, 0, 1))
mug_obj = mug.finish()

# ---------------------------------------------------------------- 작은 소품 도구
# 소품마다 작은 좌표계(Frame)를 두고 그 안의 three 좌표로 적는다. 원점과 y축 회전(°)만 있다.
# 그림 텍스처(아틀라스, 1024px)의 자리. scripts/build-desk-prints.mjs와 같아야 한다 (px, 왼쪽 위 원점)
PRINT_PX = 1024
PRINT_SPREAD_H = 726  # 펼친 면 (0, 0) ~ (1024, 726)
PRINT_NOTES = ((16, 744), (312, 744), (608, 744))  # 포스트잇 280px 정사각형
PRINT_NOTE_PX = 280
PRINT_BLANK = (964, 884)  # 그림 없는 곳 (무늬 없이 칠할 면)


def atlas_uv(x_px, y_px):
    """아틀라스 픽셀 -> Blender UV (v는 위가 1). glTF·three(flipY 없음)를 거쳐 그림이 바로 선다"""
    return (x_px / PRINT_PX, 1.0 - y_px / PRINT_PX)


def rot_y(x, z, th):
    """three y축 회전 (+z가 +x 쪽으로 돈다)"""
    c, s_ = math.cos(th), math.sin(th)
    return x * c + z * s_, -x * s_ + z * c


class Frame:
    """책상 로컬 three 좌표 안의 작은 좌표계: 원점과 y축 회전(°). parent가 있으면 그 좌표계 안에 놓인다"""

    def __init__(self, ox, oy, oz, deg, parent=None):
        self.o, self.th, self.parent = (ox, oy, oz), math.radians(deg), parent

    def local(self, x, y, z):
        rx, rz = rot_y(x, z, self.th)
        p = (self.o[0] + rx, self.o[1] + y, self.o[2] + rz)
        return self.parent.local(*p) if self.parent else p

    def p(self, x, y, z):
        """이 좌표계의 점 -> Blender 좌표 (DESK_root 로컬)"""
        return V3(*self.local(x, y, z))

    def d(self, x, y, z):
        """이 좌표계의 방향 -> Blender 단위 벡터"""
        return (self.p(x, y, z) - self.p(0, 0, 0)).normalized()


def face(part, verts, mat, want=None, uvs=None, smooth=False):
    """면 하나. want(Blender 방향)과 법선이 반대면 뒤집는다. uvs: {꼭짓점: (u, v)}"""
    try:
        f = part.bm.faces.new(verts)
    except ValueError:
        return None
    f.material_index = part.slot(mat)
    f.smooth = smooth
    f.normal_update()
    if want is not None and f.normal.dot(want) < 0:
        f.normal_flip()
    if uvs is not None:
        for loop in f.loops:
            loop[part.uv].uv = uvs[loop.vert]
    return f


def sharp_ring(part, verts):
    """이어진 꼭짓점 줄을 따라 날카로운 모서리 (매끈한 면과 평평한 벽 사이)"""
    for a, b in zip(verts[:-1], verts[1:]):
        e = part.bm.edges.get((a, b))
        if e is not None:
            e.smooth = False


def rrect(hx, hy, r, n=4):
    """모서리 둥근 직사각형 (반시계)"""
    pts = []
    for cx, cy, a0 in ((hx - r, -hy + r, -90), (hx - r, hy - r, 0), (-hx + r, hy - r, 90), (-hx + r, -hy + r, 180)):
        for k in range(n + 1):
            a = math.radians(a0 + 90 * k / n)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def outline_slab(part, outline, y0, y1, fr, mat, side_mat=None):
    """평면 윤곽(이 좌표계의 (x, z))을 y0 ~ y1로 세운 판. 윗면·아랫면은 다각형 하나, UV는 미터 단위"""
    top = [part.bm.verts.new(fr.p(x, y1, z)) for x, z in outline]
    bot = [part.bm.verts.new(fr.p(x, y0, z)) for x, z in outline]
    up = fr.d(0, 1, 0)
    made = [face(part, top, mat, up), face(part, list(reversed(bot)), mat, -up)]
    cx = sum(x for x, _ in outline) / len(outline)
    cz = sum(z for _, z in outline) / len(outline)
    n = len(outline)
    for i in range(n):
        j = (i + 1) % n
        mx = (outline[i][0] + outline[j][0]) / 2 - cx
        mz = (outline[i][1] + outline[j][1]) / 2 - cz
        made.append(face(part, [top[i], top[j], bot[j], bot[i]], side_mat or mat, fr.d(mx, 0, mz)))
    made = [f for f in made if f is not None]
    part.regrain(made)
    return made


def smooth01(e0, e1, x):
    t = min(1.0, max(0.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def sticky_sheet(part, fr, size, lift, note_idx, top_mat, edge_mat="M_sticky_edge", nu=12, nv=12, t=0.0003):
    """fr 좌표계(원점 = 메모 가운데 바닥)의 정사각형 포스트잇 한 장. 메모 좌표 (a, b): a 왼쪽->오른쪽,
    b 붙는 띠(위, 먼 쪽)->아래(앉는 쪽), 0~1. lift(a, b): 들뜬 높이. 윗면에 아틀라스 낙서, 아랫면·옆면은 무늬 없음.
    만든 꼭짓점들을 돌려준다 (바닥 높이를 나중에 맞출 때)"""
    nx_, ny_ = PRINT_NOTES[note_idx]
    inset = 4
    top, bot, uvs = [], [], {}
    for i in range(nu + 1):
        rt, rb = [], []
        for j in range(nv + 1):
            a, b = i / nu, j / nv
            x, z = (a - 0.5) * size, (b - 0.5) * size
            y = lift(a, b)
            vt = part.bm.verts.new(fr.p(x, y + t, z))
            vb = part.bm.verts.new(fr.p(x, y, z))
            uvs[vt] = atlas_uv(nx_ + inset + a * (PRINT_NOTE_PX - 2 * inset),
                               ny_ + inset + b * (PRINT_NOTE_PX - 2 * inset))
            uvs[vb] = atlas_uv(*PRINT_BLANK)
            rt.append(vt)
            rb.append(vb)
        top.append(rt)
        bot.append(rb)
    up = fr.d(0, 1, 0)
    for i in range(nu):
        for j in range(nv):
            face(part, [top[i][j], top[i + 1][j], top[i + 1][j + 1], top[i][j + 1]], top_mat, up, uvs, smooth=True)
            face(part, [bot[i][j], bot[i][j + 1], bot[i + 1][j + 1], bot[i + 1][j]], edge_mat, -up, uvs,
                 smooth=True)
    # 옆면 (종이 두께). 바깥쪽 = 메모 가운데에서 멀어지는 쪽
    center = fr.p(0, 0, 0)
    for ring in ([(top[i][0], bot[i][0]) for i in range(nu + 1)], [(top[i][nv], bot[i][nv]) for i in range(nu + 1)],
                 [(top[0][j], bot[0][j]) for j in range(nv + 1)], [(top[nu][j], bot[nu][j]) for j in range(nv + 1)]):
        for (ta, ba), (tb, bb) in zip(ring[:-1], ring[1:]):
            out = (ta.co + tb.co) / 2 - center
            out = out - up * out.dot(up)
            face(part, [ta, tb, bb, ba], edge_mat, out.normalized(), uvs)
        sharp_ring(part, [p_[0] for p_ in ring])
        sharp_ring(part, [p_[1] for p_ in ring])
    return [v for row in top for v in row] + [v for row in bot for v in row]


# ---------------------------------------------------------------- 데스크 패드 (펠트)
# 맥북과 스케치북 아래에 깔아 작업하는 자리를 하나로 묶는다. 맥북(바닥 = 책상 윗면)은 패드에 2.7mm 묻히지만 보이지 않는다.
PAD = {"x0": -0.52, "x1": 0.30, "z0": -0.16, "z1": 0.315, "t": 0.0025, "lift": 0.0002}
PAD_TOP = PAD["lift"] + PAD["t"]
pad = geo.Part("DESK_pad", col, desk_root, seed=171)
outline_slab(pad, rrect((PAD["x1"] - PAD["x0"]) / 2, (PAD["z1"] - PAD["z0"]) / 2, 0.014, n=5), PAD["lift"], PAD_TOP,
             Frame((PAD["x0"] + PAD["x1"]) / 2, 0, (PAD["z0"] + PAD["z1"]) / 2, 0), "M_felt")
pad.finish()

# ---------------------------------------------------------------- 펼친 스케치북 (B6, 검은 하드커버, 점 모눈 종이)
# 책 좌표: 원점 = 제본선 가운데 표지 바닥, x = 오른쪽 쪽으로, z = 쪽 아래(앉는 쪽).
# 종이 묶음 윗면은 제본선 근처에서 내려앉고(골), 조금 바깥에서 부풀었다가 바깥 가장자리로 완만하게 낮아진다.
# 스탠드 빛이 오른쪽 쪽에 떨어진다 (밝은 종이 면이 맥북 왼쪽의 두 번째 초점).
# 11-26: 0.13 -> 0.21로 8cm 앞으로 옮겼다. 스탠드 빛이 가장 센 자리(전구 발밑 반경 약 0.28m)를 스케치북이 다 차지해서
#   그림자를 만들 물건이 설 자리가 없었다. 비운 자리에 화분을 세우고, 종이는 그 그림자를 받는 밝은 면이 된다.
#   x도 -0.354 -> -0.38: 화분 잎 그림자가 앞 왼쪽으로 뻗어 왼쪽 쪽 종이 위에 떨어지게 (왼쪽 뒤 모서리는 패드 끝 안쪽 2mm)
# 11-26 (2): 사용자가 Blender에서 옮기고 돌렸다 (예전 (-0.38, 0.21), 6°)
SK = {"x": -0.3567, "z": 0.1831, "rot": 20.8}
PW, PH = 0.125, 0.176  # 한 쪽 크기 (B6. 그림 아틀라스의 쪽 비율 0.705와 같다)
GUT = 0.0015  # 제본선에서 종이 묶음 안쪽 끝까지
OV = 0.003  # 표지가 종이보다 나온 길이
BT = 0.0025  # 표지 두께
SPINE = 0.016  # 펼쳤을 때 양쪽 표지 사이 (책등 폭)
PAGE_T = 0.0055  # 바깥 가장자리의 종이 묶음 두께 (한쪽)
book = Frame(SK["x"], PAD_TOP + 0.0001, SK["z"], SK["rot"])
sk = geo.Part("DESK_sketchbook", col, desk_root, seed=181)


def page_h(u):
    """종이 묶음 두께 (u = 0 제본선 ~ 1 바깥 가장자리)"""
    return PAGE_T + 0.0042 * math.exp(-((u - 0.20) / 0.17) ** 2) - 0.0050 * math.exp(-((u / 0.06) ** 2))


def page_top(x):
    """책 좌표 x에서 종이 윗면 높이 (표지 바닥 기준)"""
    u = min(1.0, max(0.0, (abs(x) - GUT) / PW))
    return BT + page_h(u)


# 표지 두 장과 책등 (천 덮은 판)
for side in (-1, 1):
    x_in, x_out = side * SPINE / 2, side * (GUT + PW + OV)
    x0, x1 = min(x_in, x_out), max(x_in, x_out)
    sk.block(book.p(x0, 0, -(PH / 2 + OV)), book.d(1, 0, 0), book.d(0, 0, 1), book.d(0, 1, 0),
             (x1 - x0, PH + 2 * OV, BT), "M_board")
sk.block(book.p(-SPINE / 2, 0, -(PH / 2 + OV)), book.d(1, 0, 0), book.d(0, 0, 1), book.d(0, 1, 0),
         (SPINE, PH + 2 * OV, BT * 0.7), "M_board")

# 종이 묶음: 윗면은 그림(아틀라스의 펼친 면), 옆면은 종이 단면
NU, NV = 30, 14
up_b = book.d(0, 1, 0)
base_pt = book.p(0, BT, 0)
for side in (-1, 1):
    top = [[sk.bm.verts.new(book.p(side * (GUT + i / NU * PW), BT + page_h(i / NU), -PH / 2 + j / NV * PH))
            for j in range(NV + 1)] for i in range(NU + 1)]
    uvs = {}
    for i in range(NU + 1):
        for j in range(NV + 1):
            u = i / NU
            x_img = 512 * (1 - u) if side < 0 else 512 + 512 * u
            uvs[top[i][j]] = atlas_uv(min(1022.0, max(2.0, x_img)), j / NV * PRINT_SPREAD_H)
    for i in range(NU):
        for j in range(NV):
            face(sk, [top[i][j], top[i + 1][j], top[i + 1][j + 1], top[i][j + 1]], "M_sketch", up_b, uvs, smooth=True)
    walls = []
    for ring, want in (([top[NU][j] for j in range(NV + 1)], book.d(side, 0, 0)),
                       ([top[i][0] for i in range(NU + 1)], book.d(0, 0, -1)),
                       ([top[i][NV] for i in range(NU + 1)], book.d(0, 0, 1)),
                       ([top[0][j] for j in range(NV + 1)], book.d(-side, 0, 0))):
        low = [sk.bm.verts.new(v.co - up_b * (v.co - base_pt).dot(up_b)) for v in ring]
        for k in range(len(ring) - 1):
            f = face(sk, [ring[k], ring[k + 1], low[k + 1], low[k]], "M_paper", want)
            if f:
                walls.append(f)
        sharp_ring(sk, ring)
    sk.regrain(walls)

# 고무줄: 뒤표지(오른쪽) 바깥 가장자리 옆에 느슨하게 놓인다. 양 끝은 표지 모서리 안으로 들어간다
xe = GUT + PW + OV
zt = PH / 2 - 0.002
sk.tube([book.p(xe - 0.003, BT * 0.5, -zt), book.p(xe + 0.002, 0.0016, -zt + 0.008), book.p(xe + 0.004, 0.0016, -zt * 0.45),
         book.p(xe + 0.005, 0.0016, 0.01), book.p(xe + 0.004, 0.0016, zt * 0.6), book.p(xe + 0.002, 0.0016, zt - 0.008),
         book.p(xe - 0.003, BT * 0.5, zt)], 0.0016, "M_cloth_cord", sides=8, caps=True)
# 가름끈: 제본선 골을 따라 내려와 아래 가장자리를 넘어 패드 위에 눕는다
gy = BT + page_h(0) + 0.0003
hz = PH / 2
sk.sweep([book.p(0.0, gy, -hz + 0.013), book.p(0.0005, gy, -0.02), book.p(0.0008, gy, 0.04), book.p(0.001, gy, hz - 0.004),
          book.p(0.002, gy - 0.001, hz + 0.003), book.p(0.004, 0.0009, hz + 0.012), book.p(0.010, 0.0004, hz + 0.025),
          book.p(0.019, 0.0004, hz + 0.036), book.p(0.026, 0.0004, hz + 0.041)],
         [(-0.0018, -0.0002), (0.0018, -0.0002), (0.0018, 0.0002), (-0.0018, 0.0002)], "M_book_b",
         up=Vector((0, 0, 1)), smooth=False)

# 왼쪽 쪽에 붙여 둔 노랑 포스트잇: 붙는 띠(위)는 종이에 붙고 아래쪽 절반이 들떠 있다.
# 바닥은 종이 윗면을 따라야 해서, 만든 뒤 꼭짓점마다 그 자리의 종이 높이만큼 올린다 (책 좌표 x로 계산)
note_vs = sticky_sheet(sk, Frame(-0.070, 0, -0.034, -8, parent=book), 0.076,
                       lambda a, b: 0.0055 * smooth01(0.40, 1.0, b) ** 1.6 * (0.9 + 0.2 * a), 1, "M_sticky_y")
ax_b = book.d(1, 0, 0)
o_b = book.p(0, 0, 0)
for v in note_vs:
    v.co += up_b * (page_top((v.co - o_b).dot(ax_b)) + 0.0002)

# 쓰던 연필 (초록 칠, 황동 꼭지, 지우개, 13.7cm): 오른쪽 쪽 안에 비스듬히, 깎은 끝이 머리 쪽 바깥 모서리를 본다.
# 육각 몸통의 평평한 면이 종이에 닿고, 깎은 끝은 종이에서 조금 떠 있다 (실제 연필처럼)
APO = 0.0036  # 육각 마주 보는 면 사이의 절반
R_HEX = APO / math.cos(math.radians(30))
L_TIP, L_WOOD, L_BODY, L_FER, L_ERA = 0.0045, 0.019, 0.095, 0.011, 0.0082
L_ALL = L_TIP + L_WOOD + L_BODY + L_FER + L_ERA
tx, tz = 0.095, -0.055
d2 = Vector((0.015 - tx, 0.060 - tz)).normalized()
ex, ez = tx + d2.x * L_ALL, tz + d2.y * L_ALL
R_AX = 0.0039  # 축 높이 = 종이 + 황동 꼭지 반지름
tip3 = book.p(tx, page_top(tx) + R_AX + 0.0004, tz)
end3 = book.p(ex, page_top(ex) + R_AX + 0.0004, ez)
pax = (end3 - tip3).normalized()


def along(s_):
    return tip3 + pax * s_


sk.cone(along(0.0), pax, 0.0003, 0.0011, L_TIP, "M_graphite", segments=12, smooth=True)
sk.cone(along(L_TIP), pax, 0.0011, APO, L_WOOD, "M_pencil_wood", segments=12, smooth=True)
s0 = L_TIP + L_WOOD
sk.sweep([along(s0), along(s0 + L_BODY)],
         [(R_HEX * math.cos(math.radians(60 * k)), R_HEX * math.sin(math.radians(60 * k))) for k in range(6)],
         "M_pencil", up=Vector((0, 0, 1)), smooth=False)
s1 = s0 + L_BODY
sk.cone(along(s1), pax, 0.0039, 0.0039, L_FER, "M_brass", segments=20, smooth=True)
for k in (0.0025, 0.0085):
    sk.cone(along(s1 + k), pax, 0.00405, 0.00405, 0.0011, "M_brass", segments=20, smooth=True)
sk.lathe([(0.0, 0.0), (0.0034, 0.0), (0.0034, 0.0055), (0.0031, 0.0072), (0.0018, 0.0081), (0.0, 0.0082)], "M_eraser",
         base=along(s1 + L_FER), axis=pax, segments=20, sharp=(1,))
sk.finish()

# ---------------------------------------------------------------- 포스트잇 (분홍 한 장, 맥북 오른쪽 앞)
# 11-26 (2): 노랑 포스트잇 묶음은 사용자가 지웠다 (스케치북에 붙인 노랑 한 장은 남는다)
st = geo.Part("DESK_sticky", col, desk_root, seed=191)
NOTE = 0.076
# 분홍: 패드 위에 떨어져 있고 오른쪽 아래 모서리가 들떴다
sticky_sheet(st, Frame(0.20, PAD_TOP + 0.0001, 0.258, 16), NOTE,
             lambda a, b: 0.0060 * max(0.0, (a + b - 1.15) / 0.85) ** 2, 2, "M_sticky_p", "M_sticky_p_edge")
st.finish()

# ---------------------------------------------------------------- 화분 (스킨답서스): 스탠드 앞 빈자리 (11-26)
# 스탠드 빛이 가장 센 곳(전구 발밑 반경 약 0.28m)에 높이 있는 것을 세워 그림자를 만든다. 전구가 뒤 오른쪽 위에 있어서
# 잎 그림자는 앞 왼쪽으로 뻗어 스케치북 왼쪽 쪽(밝은 종이)과 책상에 떨어진다. 홈 카메라 쪽에서는 역광이라 잎이 비쳐 보인다 (앱 잎 셰이더).
# 높이 0.16 이하: 갓 아래 테두리(약 0.20~0.23)와 띄우고 홈 화면에서 잎이 스탠드 기둥을 넘지 않게.
# 갓 바로 밑(뒤 오른쪽)으로는 줄기를 보내지 않는다 (전구에 너무 가까우면 잎이 하얗게 뜬다)
PLANT = {"x": -0.40, "z": 0.026}  # 11-26 (2): 사용자가 Blender에서 옮겼다 (예전 -0.43, 0.06)
plant_obj, plant_leaves = plants.pothos(
    "DESK_plant", col, desk_root, (PLANT["x"], PAD_TOP + 0.0001, PLANT["z"]), seed=211,
    leaf_size=(0.048, 0.072), spacing=(0.015, 0.022), leaf_mat="M_leaf_desk",
    stems=[(100, 0.075, 0.035, 0.012), (40, 0.070, 0.040, 0.015), (160, 0.078, 0.030, 0.010),
           (220, 0.072, 0.035, 0.012), (300, 0.065, 0.030, 0.010), (0, 0.060, 0.035, 0.010),  # 위로 (둥근 덤불)
           (170, 0.026, 0.100, 0.050), (125, 0.026, 0.100, 0.035), (200, 0.026, 0.090, 0.045)])  # 테두리 너머로 늘어진다
print("desk plant top (m above desk):", round(max(v.co.z for v in plant_leaves.data.vertices), 3))

# ---------------------------------------------------------------- 헤드폰과 거치대 (맥북 오른쪽 뒤)
# 거치대: 호두나무 받침, 황동 기둥, 위에 휜 호두나무 안장. 헤드폰: 모래색 몸통, 같은 색 가죽 쿠션, 스테인리스 슬라이더.
# 헤드폰 면(머리띠와 두 컵)이 카메라를 거의 마주 봐서 Ω 실루엣이 된다. 거치대 좌표: x' = 두 컵을 잇는 방향, y 위
hp = geo.Part("DESK_headphones", col, desk_root, seed=201)
fs = Frame(0.385, 0, -0.17, -15)
HP_UP = 0.027  # 11-25: 거치대를 2.7cm 높였다. 앞의 머그 윗면이 컵 아래 선에 맞닿아 보이지 않게
zN = fs.d(0, 0, 1)  # 헤드폰 면의 법선 (쓸기 단면의 기준)
lathe_y(hp, [(0.0, 0.0), (0.058, 0.0), (0.0585, 0.002), (0.0585, 0.009), (0.0555, 0.013), (0.012, 0.013),
             (0.0, 0.013)], "M_walnut", fs.p(0, 0, 0), segments=64, sharp=(1, 3))
hp.cone(fs.p(0, 0.012, 0), fs.d(0, 1, 0), 0.0095, 0.0085, 0.006, "M_brass", segments=24, smooth=True)
hp.cone(fs.p(0, 0.013, 0), fs.d(0, 1, 0), 0.0055, 0.0055, 0.207 + HP_UP, "M_brass", segments=20, smooth=True)
CY = 0.135 + HP_UP  # 머리띠·안장 원호의 중심 높이


def arc(radius, deg0, deg1, n):
    """헤드폰 면의 원호 (거치대 좌표). 각도는 위(+y)에서부터, +는 오른쪽"""
    return [fs.p(radius * math.sin(math.radians(a)), CY + radius * math.cos(math.radians(a)), 0)
            for a in (deg0 + (deg1 - deg0) * k / n for k in range(n + 1))]


hp.sweep(arc(0.088, -24, 24, 12), rrect(0.005, 0.023, 0.003), "M_walnut", up=zN, smooth=True)  # 안장
hp.sweep(arc(0.09725, -52, 52, 26), rrect(0.00375, 0.013, 0.0032), "M_hp_pad", up=zN, smooth=True)  # 머리띠 쿠션
hp.sweep(arc(0.10525, -80, 80, 40), rrect(0.00375, 0.016, 0.0030), "M_hp_shell", up=zN, smooth=True)  # 머리띠
CUP_Y, CUP_X, OVAL = 0.078 + HP_UP, 0.090, 1.216
for s_ in (-1, 1):
    # 슬라이더와 축
    hp.sweep([fs.p(s_ * 0.1035, 0.158 + HP_UP, 0), fs.p(s_ * 0.1035, 0.121 + HP_UP, 0)],
             rrect(0.0015, 0.0065, 0.0006, n=2), "M_stainless", up=zN, smooth=False)
    hp.cone(fs.p(s_ * 0.1035, 0.1215 + HP_UP, -0.009), zN, 0.0042, 0.0042, 0.018, "M_stainless", segments=16,
            smooth=True)
    base = fs.p(s_ * CUP_X, CUP_Y, 0)
    axis = fs.d(s_, 0, 0)
    made = []
    # 바깥 껍데기 (둥근 덮개)
    r1, _ = hp.lathe([(0.0372, 0.0), (0.0380, 0.004), (0.0376, 0.010), (0.0350, 0.016), (0.0290, 0.0205),
                      (0.0190, 0.0228), (0.0, 0.0235)], "M_hp_shell", base=base, axis=axis, segments=48, sharp=(0,))
    # 이음 고리
    r2, _ = hp.lathe([(0.0366, -0.0004), (0.0383, -0.0004), (0.0383, 0.0012), (0.0366, 0.0012), (0.0366, -0.0004)],
                     "M_stainless", base=base, axis=axis, segments=48, sharp=(0, 1, 2, 3))
    # 귀 쿠션 (안쪽을 본다): 가운데 천, 구멍 벽, 부푼 쿠션, 껍데기와 만나는 면
    r3, f3 = hp.lathe([(0.0, -0.016), (0.016, -0.016), (0.0165, -0.0195), (0.020, -0.0225), (0.027, -0.0235),
                       (0.034, -0.0215), (0.0385, -0.016), (0.0392, -0.008), (0.0378, -0.002), (0.0370, 0.0),
                       (0.0, 0.0)], "M_hp_pad", base=base, axis=axis, segments=48,
                      mats=["M_hp_cloth"] + ["M_hp_pad"] * 9, sharp=(1, 9))
    bmesh.ops.recalc_face_normals(hp.bm, faces=f3)
    verts = [v for r in (r1, r2, r3) for ring in r for v in ring]
    m = Matrix.Translation(base) @ Matrix.Diagonal((1.0, 1.0, OVAL, 1.0)) @ Matrix.Translation(-base)
    bmesh.ops.transform(hp.bm, matrix=m, verts=verts)
hp.finish()

# 맥북(앱 모델) 자리와 겹치는 소품이 없는지 본다 (책상 로컬 x, z 상자). 맥북 바닥 앞 가장자리와 소품 사이 여유도 적는다
MAC_BOX = (-0.209, 0.247, -0.137, 0.191)
for o in col.objects:
    if o.type != "MESH" or not o.name.startswith("DESK_") or o.name in ("DESK_desk", "DESK_pull", "DESK_pad"):
        continue
    if o.parent is not desk_root:
        continue
    hit = 0
    for v in o.data.vertices:
        x, z = v.co.x, -v.co.y
        if v.co.z > 0.0005 and MAC_BOX[0] < x < MAC_BOX[1] and MAC_BOX[2] < z < MAC_BOX[3]:
            hit += 1
    if hit:
        print("WARNING overlaps mac box:", o.name, hit, "verts")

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
# 11-26: 의자를 책상 오른쪽 끝에 붙였다. 홈 화면(가로세로비 2.0·2.4, 포인터 시차 ±5cm)에 걸리지 않는지 본다
lib.report_home_view([chair_obj, cord_obj], "chair")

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
