"""덩굴 3그루 (아이비 계열 상록 덩굴).

A: 앞 왼쪽 기둥 (가장 무성): 기둥을 감고 올라 왼쪽 처마 보와 앞 평보로 뻗고, 처마 밑을 지나 띠장까지 간다.
B: 뒤 오른쪽 기둥 (중간): 오른쪽 처마 보와 뒤 평보 일부. 홈 화면 오른쪽 끝을 감싼다.
C: 앞 오른쪽 기둥 (조금): 바깥면만. 안쪽 면 아래는 비운다 (예전 우산 자리. 덩굴 모양을 그대로 두려고 남겼다).

뿌리는 데크 모서리 바깥 땅이고, 둘레 땅을 같은 덩굴이 조금 덮는다.
카메라 기준 금지 구역(홈: 제목 뒤와 맥북 둘레, 탐험: 입구 가운데)에 들어가는 줄기는 거기서 멈추고 잎은 뺀다.
정자 로컬 three 좌표로 적고 lib.V3로 바꾼다. 10_pavilion.py 다음에 실행한다.
"""

import math
import zlib

import bpy
from bpy_extras.object_utils import world_to_camera_view

import geo
import lib
import params as P
import vines as VN
from lib import V3

col = lib.collection("VINES")
lib.clear_collection(col)
root = bpy.data.objects["PAV_root"]
scene = bpy.context.scene
terrain = lib.Terrain()
M = root.matrix_world.copy()

# ---------------------------------------------------------------- 금지 구역 (카메라 화면 좌표 0~1, 아래가 0)
HOME_RECTS = [(-0.3, 0.46, 0.08, 0.92), (0.60, 0.815, 0.18, 0.70)]  # 제목 글자 뒤, 맥북 둘레 (맥북 0.63~0.79)
EXPLORE_RECTS = [(0.42, 0.578, 0.30, 0.70)]  # 입구 가운데 (책상 0.475~0.561, 맥북, 의자, 펜던트). 뒤 오른쪽 기둥(0.60)은 밖
CAMS = [(bpy.data.objects["CAM_home"], HOME_RECTS), (bpy.data.objects["CAM_explore"], EXPLORE_RECTS)]


def in_rects(p):
    w = M @ p
    for cam, rects in CAMS:
        c = world_to_camera_view(scene, cam, w)
        if c.z <= 0.05:
            continue
        for x0, x1, y0, y1 in rects:
            if x0 <= c.x <= x1 and y0 <= c.y <= y1:
                return True
    return False


def ground(bx, by):
    """정자 로컬 Blender (x, y) -> 땅 높이 (Blender z)"""
    wx, wz = lib.pav_to_world(bx, -by)
    return terrain.height(wx, wz)


def ground_blocked(q):
    """땅 줄기는 데크 밑으로 들어가지 않는다"""
    return abs(q.x) < P.DECK_HX + 0.03 and abs(q.y) < P.DECK_HZ + 0.03


def at_ground(x, z, lift=0.004):
    b = V3(x, 0, z)
    return V3(x, ground(b.x, b.y) + lift, z)


# ---------------------------------------------------------------- 붙을 곳 (정자 부재 상자)
def box(x0, x1, y0, y1, z0, z1, r=0.006):
    return VN.Box(V3(x0, y0, z0), V3(x1, y1, z1), r)


h = P.POST / 2
bw = P.BEAM_W / 2
tw = P.TIE_W / 2
boxes = []
for sx in (-1, 1):
    for z in P.POST_ZS:
        x = sx * P.POST_X
        boxes.append(box(x - h, x + h, P.POST_BOTTOM, P.POST_TOP, z - h, z + h))
    ze = P.POST_Z + P.BEAM_OVERHANG
    boxes.append(box(sx * P.POST_X - bw, sx * P.POST_X + bw, P.POST_TOP, P.BEAM_TOP, -ze, ze))
for z in P.TRUSS_Z:
    boxes.append(box(-P.POST_X + bw, P.POST_X - bw, P.POST_TOP, P.BEAM_TOP, z - tw, z + tw))
boxes.append(box(-P.DECK_HX, P.DECK_HX, P.DECK_TOP - P.BOARD_T, P.DECK_TOP, -P.DECK_HZ, P.DECK_HZ, r=0.003))
ex, ez = P.DECK_HX - 0.06, P.DECK_HZ - 0.06
boxes.append(box(-ex, ex, -0.13, P.DECK_TOP - P.BOARD_T, -ez, ez, r=0.003))
COS_P, SIN_P = math.cos(math.radians(P.PITCH_DEG)), math.sin(math.radians(P.PITCH_DEG))
YT_FASCIA = P.y_top(P.ROOF_EAVE_X) + P.SHEATH_T / COS_P
for sx in (-1, 1):
    xo = sx * P.ROOF_EAVE_X
    boxes.append(box(xo - sx * P.FASCIA_T, xo, YT_FASCIA - P.FASCIA_H, YT_FASCIA, -P.ROOF_GABLE_Z, P.ROOF_GABLE_Z,
                     r=0.003))
    # 박공 띠장 (경사를 따르는 판): 가운데, 경사 아래 방향 u, 박공 바깥 방향 v, 경사면 수직 w
    hc = P.ROOF_EAVE_X / 2
    off = P.SHEATH_T - 0.11
    for g in (-1, 1):
        c = V3(sx * (hc + SIN_P * off), P.y_top(hc) + COS_P * off, g * (P.ROOF_GABLE_Z - P.FASCIA_T / 2))
        boxes.append(VN.OBox(c, (V3(sx * COS_P, -SIN_P, 0), V3(0, 0, 1), V3(sx * SIN_P, COS_P, 0)),
                             (P.ROOF_EAVE_X / COS_P / 2, P.FASCIA_T / 2, 0.11)))
supports = VN.Supports(boxes)
bvh = VN.bvh_from_objects([bpy.data.objects[n] for n in ("PAV_frame", "PAV_rafters", "PAV_ceiling", "PAV_deck",
                                                          "PAV_roof", "PAV_steel")])

PI = math.pi
Y_BEAM = P.POST_TOP + 0.10  # 보 바깥면에서 줄기가 지나는 높이 (보 높이 2.47~2.69 사이)
FASCIA_BOTTOM = P.y_top(P.ROOF_EAVE_X) + P.SHEATH_T / math.cos(math.radians(P.PITCH_DEG)) - P.FASCIA_H


def post_path(px, pz, a0, turns, y0=0.32, y1=2.40, n=30):
    c = V3(px, 0, pz)
    return VN.post_spiral(c.x, c.y, h, y0, y1, a0, turns, n=n)


def soffit(x_from, x_to, z, n=6):
    """처마 밑: 서까래 아랫면을 따라 처마 보 바깥에서 띠장까지 (three x, z)"""
    pts = []
    for k in range(n + 1):
        x = x_from + (x_to - x_from) * k / n
        y = P.y_top(x) - P.RAFTER_V - 0.004
        pts.append(V3(x, y, z))
    return pts


def make_vine(name, seed, block_extra=None):
    def blocked(q):
        if block_extra is not None and block_extra(q):
            return True
        return in_rects(q)

    return VN.Vine(name, supports, bvh=bvh, seed=seed, blocked=blocked, ground=ground, ground_blocked=ground_blocked)


def grow_all(vine, mains, tendrils, patches, density=1.0):
    """큰 줄기 -> 가지 -> 덩굴손 -> 땅 무리 -> 잎"""
    main_stems = []
    for wps, r0, r1 in mains:
        st = vine.follow(wps, r0, r1)
        if st is None:
            continue
        # follow()는 금지 구역을 모르므로, 들어간 곳부터 잘라 낸다
        cut = next((i for i, p in enumerate(st["pts"]) if vine.blocked(p)), None)
        if cut is not None:
            for k in ("pts", "radii", "nrms"):
                st[k] = st[k][:cut]
            if len(st["pts"]) < 3:
                vine.stems.remove(st)
                continue
        main_stems.append(st)
    kids = []
    for st in main_stems:
        kids += vine.branches(st, every=(0.07 / density, 0.16 / density), length=(0.10, 0.42))
    hangs = []
    for start, length, out in tendrils:
        t = vine.tendril(start, length, out)
        if t is not None:
            hangs.append(t)
            hangs += vine.branches(t, every=(0.08, 0.18), length=(0.06, 0.22), max_depth=1)
    grounds = []
    for cx, cz, r in patches:
        grounds += vine.ground_patch(at_ground(cx, cz, 0.0), r, n=7)
    for st in main_stems:
        vine.leaves(st, spacing=(0.024, 0.038), size=(0.058, 0.092))
    for st in kids:
        vine.leaves(st, spacing=(0.026, 0.040), size=(0.046, 0.078))
    for st in hangs:
        vine.leaves(st, spacing=(0.020, 0.032), size=(0.040, 0.070), young=0.30)
    for st in grounds:
        vine.leaves(st, spacing=(0.026, 0.042), size=(0.046, 0.074))
    return vine


def root_path(x, z, toward):
    """땅의 뿌리 -> 데크 모서리 -> 기둥 아래 (three x, z). toward = 기둥 겉면의 첫 점"""
    g = at_ground(x, z, 0.004)
    return [g, V3(x * 0.985, 0.10, z * 0.985), V3(x * 0.975, P.DECK_TOP - 0.01, z * 0.975),
            V3(x * 0.97, P.DECK_TOP + 0.006, z * 0.97), toward]


def tendril_row(points, lengths, out):
    """(시작점 three, 길이) 목록을 덩굴손 입력으로"""
    return [(V3(*p), L, V3(*out)) for p, L in zip(points, lengths)]


rng_cfg = __import__("random").Random(zlib.crc32(b"vines"))

# ---------------------------------------------------------------- A: 앞 왼쪽 기둥 (주인공)
px, pz = -P.POST_X, P.POST_Z
eave_out = -P.POST_X - bw - 0.004  # 왼쪽 처마 보 바깥면
tie_front = pz + tw + 0.004  # 앞 평보 앞면
spA1 = post_path(px, pz, PI, 1.0)
spA2 = post_path(px, pz, -PI / 2, 1.0)
spA3 = post_path(px, pz, -PI / 4, 0.45, y1=1.95)
spA4 = post_path(px, pz, -3 * PI / 4, -0.6, y1=2.38)
A_mains = [
    (root_path(-1.90, 1.62, spA1[0]) + spA1 + [V3(eave_out, Y_BEAM + 0.02, 1.45), V3(eave_out, Y_BEAM + 0.12, 1.1),
                                                V3(eave_out, Y_BEAM, 0.75), V3(px + 0.02, P.POST_TOP - 0.004, 0.45),
                                                V3(eave_out, Y_BEAM + 0.08, 0.15)], 0.011, 0.004),
    (root_path(-1.84, 1.80, spA2[0]) + spA2 + [V3(-1.55, Y_BEAM + 0.03, tie_front),
                                                V3(-1.30, Y_BEAM + 0.10, tie_front),
                                                V3(-1.05, Y_BEAM, tie_front), V3(-0.85, Y_BEAM + 0.06, tie_front)],
     0.010, 0.0035),
    (root_path(-1.74, 1.86, spA3[0]) + spA3, 0.008, 0.003),
    (root_path(-1.92, 1.74, spA4[0]) + spA4 + [V3(eave_out, Y_BEAM, 1.66), V3(eave_out, Y_BEAM + 0.06, 1.84),
                                                V3(px, Y_BEAM + 0.04, P.POST_Z + P.BEAM_OVERHANG + 0.004)],
     0.008, 0.003),
    # 처마 밑을 지나 띠장까지 (서까래 아랫면을 따라)
    ([V3(eave_out, Y_BEAM + 0.10, 1.40)] + soffit(-1.76, -2.28, 1.33), 0.005, 0.0025),
    ([V3(eave_out, Y_BEAM + 0.10, 0.95)] + soffit(-1.76, -2.28, 0.98), 0.0045, 0.0022),
]
# 앞 박공 모서리: 처마 보 앞 끝 -> 박공 처마 밑 -> 박공 띠장 바깥면 (탐험 화면에서 앞 왼쪽 모서리를 덮는다)
barge_out = P.ROOF_GABLE_Z + 0.004


def barge_y(x, frac):
    """박공 띠장 바깥면의 높이: frac 0 = 아랫모서리, 1 = 윗모서리"""
    bot = P.y_top(abs(x)) + (P.SHEATH_T - 0.22) / COS_P
    return bot + (0.22 / COS_P - 0.08) * frac


A_mains += [
    ([V3(eave_out, Y_BEAM + 0.05, 1.70), V3(-1.70, Y_BEAM + 0.08, P.POST_Z + P.BEAM_OVERHANG + 0.004),
      V3(-1.80, P.y_top(1.80) - 0.004, 1.95), V3(-1.86, barge_y(1.86, 0.0) - 0.004, P.ROOF_GABLE_Z - 0.012),
      V3(-1.92, barge_y(1.92, 0.25), barge_out), V3(-2.08, barge_y(2.08, 0.45), barge_out),
      V3(-2.27, barge_y(2.27, 0.35), barge_out)], 0.006, 0.0028),
    ([V3(-1.92, barge_y(1.92, 0.25), barge_out), V3(-1.70, barge_y(1.70, 0.55), barge_out),
      V3(-1.45, barge_y(1.45, 0.40), barge_out), V3(-1.25, barge_y(1.25, 0.60), barge_out)], 0.0045, 0.0022),
]
A_tendrils = []
xs = [-1.60 + 0.075 * k + rng_cfg.uniform(-0.025, 0.025) for k in range(9)]
A_tendrils += tendril_row([(x, P.POST_TOP - 0.006, tie_front - 0.01) for x in xs],
                          [1.10 - 0.09 * k + rng_cfg.uniform(-0.15, 0.15) for k in range(9)], (0, 0, 1))
zs = [1.52 - 0.11 * k + rng_cfg.uniform(-0.035, 0.035) for k in range(12)]
A_tendrils += tendril_row([(eave_out + 0.01, P.POST_TOP - 0.006, z) for z in zs],
                          [1.0 - 0.06 * k + rng_cfg.uniform(-0.18, 0.18) for k in range(12)], (-1, 0, 0))
A_tendrils += tendril_row([(px, P.POST_TOP + 0.01, P.POST_Z + 0.20), (px - 0.03, P.POST_TOP + 0.02, P.POST_Z + 0.28)],
                          [1.15, 0.8], (0, 0, 1))
zs = [1.97 - 0.09 * k + rng_cfg.uniform(-0.025, 0.025) for k in range(10)]
A_tendrils += tendril_row([(-P.ROOF_EAVE_X + 0.012, FASCIA_BOTTOM - 0.004, z) for z in zs],
                          [0.85 - 0.05 * k + rng_cfg.uniform(-0.2, 0.2) for k in range(10)], (-1, 0, 0))
# 박공 띠장 아랫모서리에서 앞으로 늘어지는 덩굴손 (앞 왼쪽 처마 모서리)
xs = [-1.78 - 0.055 * k + rng_cfg.uniform(-0.02, 0.02) for k in range(9)]
A_tendrils += tendril_row([(x, barge_y(-x, 0.0) - 0.006, P.ROOF_GABLE_Z - 0.01) for x in xs],
                          [0.75 + 0.05 * k + rng_cfg.uniform(-0.2, 0.2) for k in range(9)], (0, 0, 1))
vineA = grow_all(make_vine("A", 101), A_mains, A_tendrils, [P.VINE_PATCHES[0]], density=1.15)

# ---------------------------------------------------------------- B: 뒤 오른쪽 기둥 (중간)
px, pz = P.POST_X, -P.POST_Z
eave_out = P.POST_X + bw + 0.004
tie_back = pz - tw - 0.004
spB1 = post_path(px, pz, 0.0, 1.0)
spB2 = post_path(px, pz, PI / 2, 0.9)
B_mains = [
    (root_path(1.88, -1.64, spB1[0]) + spB1 + [V3(eave_out, Y_BEAM + 0.03, -1.45), V3(eave_out, Y_BEAM + 0.11, -1.15),
                                                V3(eave_out, Y_BEAM, -0.85)], 0.009, 0.0035),
    (root_path(1.80, -1.82, spB2[0]) + spB2 + [V3(1.55, Y_BEAM + 0.04, tie_back), V3(1.30, Y_BEAM + 0.10, tie_back),
                                                V3(1.08, Y_BEAM + 0.02, tie_back)], 0.008, 0.003),
    ([V3(eave_out, Y_BEAM + 0.10, -1.30)] + soffit(1.76, 2.28, -1.38), 0.0045, 0.0022),
]
xs = [1.60 - 0.08 * k + rng_cfg.uniform(-0.025, 0.025) for k in range(6)]
B_tendrils = tendril_row([(x, P.POST_TOP - 0.006, tie_back + 0.01) for x in xs],
                         [0.9 - 0.1 * k + rng_cfg.uniform(-0.12, 0.12) for k in range(6)], (0, 0, -1))
zs = [-1.52 + 0.12 * k + rng_cfg.uniform(-0.035, 0.035) for k in range(6)]
B_tendrils += tendril_row([(eave_out - 0.01, P.POST_TOP - 0.006, z) for z in zs],
                          [0.75 - 0.08 * k + rng_cfg.uniform(-0.12, 0.12) for k in range(6)], (1, 0, 0))
zs = [-1.95 + 0.14 * k for k in range(4)]
B_tendrils += tendril_row([(P.ROOF_EAVE_X - 0.012, FASCIA_BOTTOM - 0.004, z) for z in zs],
                          [0.6, 0.5, 0.42, 0.3], (1, 0, 0))
vineB = grow_all(make_vine("B", 202), B_mains, B_tendrils, [P.VINE_PATCHES[1]], density=0.9)


# ---------------------------------------------------------------- C: 앞 오른쪽 기둥 (조금, 바깥면만)
def inner_face_zone(q):
    lx, ly, lz = q.x, q.z, -q.y
    return lx < P.POST_X - h + 0.02 and lz < P.POST_Z + h + 0.01 and ly < 1.3


px, pz = P.POST_X, P.POST_Z
eave_out = P.POST_X + bw + 0.004
spC1 = post_path(px, pz, -0.15, 0.08, y1=2.25)
spC2 = post_path(px, pz, -PI / 2 + 0.2, -0.05, y1=1.20)
C_mains = [
    (root_path(1.90, 1.66, spC1[0]) + spC1 + [V3(eave_out, Y_BEAM + 0.04, 1.45)], 0.0065, 0.0028),
    (root_path(1.82, 1.82, spC2[0]) + spC2, 0.0055, 0.0025),
]
C_tendrils = tendril_row([(px + 0.01, P.POST_TOP + 0.01, P.POST_Z + 0.20)], [0.55], (1, 0, 0))
vineC = grow_all(make_vine("C", 303, block_extra=inner_face_zone), C_mains, C_tendrils, [P.VINE_PATCHES[2]],
                 density=0.40)

# ---------------------------------------------------------------- 메시
allv = (vineA, vineB, vineC)
stems = geo.Part("VINE_stems", col, root, seed=401)
VN.build_stems(allv, stems)
stems_obj = stems.finish()
leaf_objs = [VN.build_leaves(v, f"VINE_leaves_{v.name}", col, root, "M_leaf") for v in allv]


def tri_count(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


print("vines ok", {v.name: (len(v.stems), len(v.leaf_list)) for v in allv},
      {o.name: tri_count(o) for o in [stems_obj, *leaf_objs] if o is not None})
