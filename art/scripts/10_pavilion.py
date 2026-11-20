"""모던 목조 정자: 데크, 기둥·보, 서까래, 천장 판, 징크 지붕(스탠딩심), 뒤쪽 살창.

모든 치수는 params.py. 좌표는 정자 로컬 three 좌표로 적고 PAV_root(월드 위치·회전)에 붙인다.
"""

import math
import random

from mathutils import Vector

import geo
import lib
import params as P
from lib import V3

col = lib.collection("PAVILION")
lib.clear_collection(col)
cx, cz = lib.pav_center()
root = lib.empty("PAV_root", col, V3(cx, 0, cz), lib.PAV_ROT)

pitch = math.radians(P.PITCH_DEG)
TAN, COS, SIN = math.tan(pitch), math.cos(pitch), math.sin(pitch)
BEAM_TOP = P.BEAM_TOP
RAFTER_V = P.RAFTER_V
Y_RIDGE = P.Y_RIDGE
y_top = P.y_top


def slope_axes(side):
    """경사면을 따라 내려가는 U, 폭 방향 V(three z), 경사면에 수직으로 아래인 W (Blender)"""
    U = Vector((side * COS, 0, -SIN))
    V = Vector((0, -1, 0)) if side > 0 else Vector((0, 1, 0))
    W = U.cross(V)
    return U, V, W


def sloped(part, side, x0, x1, z0, z1, top_off, depth, mat, **kw):
    """경사면을 따르는 판·각재. top_off = 서까래 윗면에서 이 부재 윗면까지 수직(경사면 기준) 거리.
    x0~x1은 수평 거리(절댓값), z0~z1은 three z."""
    U, V, W = slope_axes(side)
    zs = z0 if side > 0 else z1  # V가 three +z면 z0에서, -z면 z1에서 시작
    # 윗면 위 점: 서까래 윗면에서 경사면 법선(-W) 쪽으로 top_off
    start = V3(side * x0, y_top(x0), zs) - W * top_off
    length = (x1 - x0) / COS
    return part.block(start, U, V, W, (length, z1 - z0, depth), mat, **kw)


# ---------------------------------------------------------------- 데크 판
deck = geo.Part("PAV_deck", col, root, seed=11)
n = 24
w = (2 * P.DECK_HX - (n - 1) * P.BOARD_GAP) / n
rng = random.Random(5)
for i in range(n):
    x0 = -P.DECK_HX + i * (w + P.BOARD_GAP)
    # 판마다 한 번씩 이음매가 있다 (실제 데크처럼 자리를 엇갈리게)
    cut = rng.uniform(-0.9, 0.9)
    for za, zb in ((-P.DECK_HZ, cut - 0.0015), (cut + 0.0015, P.DECK_HZ)):
        dy = rng.uniform(-0.0008, 0.0008)  # 판마다 아주 조금 높이가 다르다
        deck.box3(x0, x0 + w, P.DECK_TOP - P.BOARD_T + dy, P.DECK_TOP + dy, za, zb, "M_deck", long="z")
deck_obj = deck.finish()

# ---------------------------------------------------------------- 틀 (탄화목)
frame = geo.Part("PAV_frame", col, root, seed=21)
h = P.POST / 2
post_zs = (-P.POST_Z, 0.0, P.POST_Z)
for sx in (-1, 1):
    for z in post_zs:
        x = sx * P.POST_X
        frame.box3(x - h, x + h, P.DECK_TOP - P.BOARD_T, P.POST_TOP, z - h, z + h, "M_charred", long="y")
# 처마 쪽 보 (z 방향), 앞뒤 보 (x 방향)
bh = P.BEAM_W / 2
for sx in (-1, 1):
    x = sx * P.POST_X
    frame.box3(x - bh, x + bh, P.POST_TOP, BEAM_TOP, -P.POST_Z - 0.30, P.POST_Z + 0.30, "M_charred", long="z")
for sz in (-1, 1):
    z = sz * P.POST_Z
    frame.box3(-P.POST_X + bh, P.POST_X - bh, P.POST_TOP, BEAM_TOP, z - bh, z + bh, "M_charred", long="x")
# 용마루 보와 받침 기둥
ridge_top = Y_RIDGE - RAFTER_V
frame.box3(-0.06, 0.06, ridge_top - P.RIDGE_H, ridge_top, -P.ROOF_GABLE_Z + 0.03, P.ROOF_GABLE_Z - 0.03,
           "M_charred", long="z")
for sz in (-1, 1):
    z = sz * P.POST_Z
    frame.box3(-0.05, 0.05, BEAM_TOP, ridge_top - P.RIDGE_H, z - 0.05, z + 0.05, "M_charred", long="y")
# 처마 끝 띠장 (세로판)
for sx in (-1, 1):
    xo = sx * P.ROOF_EAVE_X
    xi = xo - sx * P.FASCIA_T
    yt = y_top(P.ROOF_EAVE_X) + P.SHEATH_T / COS
    frame.box3(min(xo, xi), max(xo, xi), yt - 0.20, yt, -P.ROOF_GABLE_Z, P.ROOF_GABLE_Z, "M_charred", long="z")
# 박공 쪽 띠장 (경사면을 따라)
for sz, (z0, z1) in ((1, (P.ROOF_GABLE_Z - 0.025, P.ROOF_GABLE_Z)), (-1, (-P.ROOF_GABLE_Z, -P.ROOF_GABLE_Z + 0.025))):
    for side in (-1, 1):
        sloped(frame, side, 0.0, P.ROOF_EAVE_X, z0, z1, P.SHEATH_T, 0.22, "M_charred")
# 데크 아래 가림판 (데크 끝에서 6cm 들어가 그림자 줄을 만든다)
inset = 0.06
sk_b, sk_t = -0.13, P.DECK_TOP - P.BOARD_T
ex, ez = P.DECK_HX - inset, P.DECK_HZ - inset
frame.box3(-ex, ex, sk_b, sk_t, ez - 0.022, ez, "M_charred", long="x")
frame.box3(-ex, ex, sk_b, sk_t, -ez, -ez + 0.022, "M_charred", long="x")
frame.box3(ex - 0.022, ex, sk_b, sk_t, -ez + 0.022, ez - 0.022, "M_charred", long="z")
frame.box3(-ex, -ex + 0.022, sk_b, sk_t, -ez + 0.022, ez - 0.022, "M_charred", long="z")

# 살창: 왼쪽 옆벽 뒤 칸 (바닥 ~ 보 아래). 살은 z 방향으로 늘어선다
xc = -P.POST_X
sd = P.SLAT_D / 2
count = int((P.SCREEN_Z1 - P.SCREEN_Z0) / P.SLAT_PITCH)
start = P.SCREEN_Z0 + (P.SCREEN_Z1 - P.SCREEN_Z0 - (count - 1) * P.SLAT_PITCH - P.SLAT_W) / 2
for i in range(count):
    z = start + i * P.SLAT_PITCH
    frame.box3(xc - sd, xc + sd, P.DECK_TOP, P.POST_TOP, z, z + P.SLAT_W, "M_charred", long="y")
zc = -P.POST_Z
# 뒤 박공: 보 위 ~ 서까래 아래, 윗면이 경사를 따른다
xs = -P.POST_X + bh + 0.02
gable_count = int((2 * (P.POST_X - bh - 0.02)) / P.SLAT_PITCH)
for i in range(gable_count):
    x0 = xs + i * P.SLAT_PITCH
    x1 = x0 + P.SLAT_W
    if x1 > -0.06 and x0 < 0.06:
        continue  # 받침 기둥 자리
    top0 = y_top(x0) - RAFTER_V - 0.002
    top1 = y_top(x1) - RAFTER_V - 0.002
    zf, zb = zc + sd, zc - sd
    # (i: 위, j: x, k: three -z) 오른손 순서. i가 결 방향이라 UV의 U가 세로 결을 따른다
    corners = {
        (0, 0, 0): V3(x0, BEAM_TOP, zf), (0, 1, 0): V3(x1, BEAM_TOP, zf),
        (0, 0, 1): V3(x0, BEAM_TOP, zb), (0, 1, 1): V3(x1, BEAM_TOP, zb),
        (1, 0, 0): V3(x0, top0, zf), (1, 1, 0): V3(x1, top1, zf),
        (1, 0, 1): V3(x0, top0, zb), (1, 1, 1): V3(x1, top1, zb),
    }
    frame.hexa(corners, (Vector((0, 0, 1)), Vector((1, 0, 0)), Vector((0, 1, 0))), "M_charred")
frame_obj = frame.finish()

# ---------------------------------------------------------------- 서까래 (흰 참나무)
rafters = geo.Part("PAV_rafters", col, root, seed=31)
inner = [-P.POST_Z + i * (2 * P.POST_Z) / (P.RAFTER_COUNT - 1) for i in range(P.RAFTER_COUNT)]
zs = [-(P.ROOF_GABLE_Z - 0.06)] + inner + [P.ROOF_GABLE_Z - 0.06]
for z in zs:
    for side in (-1, 1):
        sloped(rafters, side, 0.0, P.ROOF_EAVE_X - P.FASCIA_T, z - P.RAFTER_W / 2, z + P.RAFTER_W / 2,
               0.0, P.RAFTER_H, "M_rafter")
rafters_obj = rafters.finish()

# ---------------------------------------------------------------- 천장 판 (아래는 편백, 옆은 탄화목)
ceiling = geo.Part("PAV_ceiling", col, root, seed=41)
for side in (-1, 1):
    # 아래(경사면 법선 +W 쪽)가 실내에서 보이는 면
    sloped(ceiling, side, 0.0, P.ROOF_EAVE_X, -P.ROOF_GABLE_Z, P.ROOF_GABLE_Z, P.SHEATH_T, P.SHEATH_T,
           "M_charred", face_mats={"w+": "M_ceiling"})
ceiling_obj = ceiling.finish()

# ---------------------------------------------------------------- 징크 지붕 (지붕판, 스탠딩심, 용마루 덮개, 물끊기)
zinc = geo.Part("PAV_roof", col, root, seed=51)
zt = P.SHEATH_T + P.ZINC_T
for side in (-1, 1):
    sloped(zinc, side, 0.0, P.ROOF_EAVE_X + 0.03, -P.ROOF_GABLE_Z - 0.02, P.ROOF_GABLE_Z + 0.02, zt, P.ZINC_T,
           "M_zinc")
    seams = int((2 * P.ROOF_GABLE_Z) / P.SEAM_PITCH)
    for k in range(1, seams + 1):
        z = -P.ROOF_GABLE_Z + k * (2 * P.ROOF_GABLE_Z) / (seams + 1)
        sloped(zinc, side, 0.10, P.ROOF_EAVE_X + 0.02, z - 0.006, z + 0.006, zt + P.SEAM_H, P.SEAM_H, "M_zinc")
    # 처마 물끊기: 지붕판 끝에서 아래로 접힌 띠
    xo = side * (P.ROOF_EAVE_X + 0.03)
    yt = y_top(P.ROOF_EAVE_X + 0.03) + zt / COS
    zinc.box3(min(xo, xo - side * 0.003), max(xo, xo - side * 0.003), yt - 0.06, yt, -P.ROOF_GABLE_Z - 0.02,
              P.ROOF_GABLE_Z + 0.02, "M_zinc", long="z")
    # 용마루 덮개 (양쪽으로 0.15m)
    sloped(zinc, side, 0.0, 0.15, -P.ROOF_GABLE_Z - 0.03, P.ROOF_GABLE_Z + 0.03, zt + P.SEAM_H + 0.006, 0.003,
           "M_zinc")
roof_obj = zinc.finish()

# ---------------------------------------------------------------- 앞 계단 (콘크리트)
conc = geo.Part("PAV_concrete", col, root, seed=61)
conc.box3(P.STEP["x0"], P.STEP["x1"], -0.14, P.DECK_TOP - 0.11, P.STEP["z0"] - 0.02, P.STEP["z1"], "M_concrete",
          long="x")
conc_obj = conc.finish()

# 베벨: 빛을 받는 모서리 (내보낼 때 적용)
for obj, width in ((deck_obj, 0.003), (frame_obj, 0.004), (rafters_obj, 0.004), (ceiling_obj, 0.002),
                   (roof_obj, 0.0012), (conc_obj, 0.008)):
    lib.add_bevel(obj, width=width, segments=2)

print("pavilion ok", {o.name: len(o.data.polygons) for o in col.objects if o.type == "MESH"},
      "ridge", round(Y_RIDGE + P.SHEATH_T / COS, 3))
