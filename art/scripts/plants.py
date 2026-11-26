"""실내 식물: 스킨답서스(작은 화분, 늘어지는 줄기). 책상(20_desk)과 실내 상자 선반(27_room)이 같이 쓴다.

잎은 덩굴과 같은 방식이다 (vines.build_leaves): 형상 잎을 복제해 한 메시에 모으고 점 속성 leaf_data(나이, 무작위, 번호)를 붙인다.
60_export.py가 leaf_data가 있는 메시마다 잎마다 다른 초록을 꼭짓점 색에 굽는다. 재질은 M_leaf (앱의 양면 잎 셰이더라 역광에 비친다).
좌표: 숫자는 부모(화분 자리 빈 객체나 책상) 기준 three 좌표로 적고 lib.V3로 Blender 좌표로 바꾼다.
방위(az)는 three xz 평면에서 +x가 0°, +z가 90°다.
"""

import math
import random

from mathutils import Vector

import geo
import vines
from lib import V3

UP = Vector((0, 0, 1))  # Blender 위


class Leaves:
    """vines.build_leaves가 읽는 두 목록 (덩굴 Vine과 같은 모양). 좌표는 부모 기준 Blender 좌표"""

    def __init__(self):
        self.leaf_list = []  # (잎 밑, 잎끝 방향, 잎 앞면 방향, 크기, 형상 번호, 나이)
        self.petioles = []  # (줄기 쪽 끝, 잎 밑, 반지름)


def horiz(az_deg):
    """방위 -> Blender 수평 단위 벡터"""
    a = math.radians(az_deg)
    return V3(math.cos(a), 0, math.sin(a))


def pot(part, base, r0, r1, h, rim, mat, soil_mat="M_soil", soil_drop=0.012, segments=40):
    """돌림판 화분: 바닥 반지름 r0 -> 위 r1 (높이 h), 위에 높이 rim의 테두리. 흙은 위에서 soil_drop 아래.
    base: 화분 바닥 가운데 (Blender 좌표). 흙 높이(base 기준)를 돌려준다"""
    t = max(0.004, rim * 0.45)  # 벽 두께
    hs = h - soil_drop
    lip = rim * 0.14  # 테두리가 벽보다 나온 길이
    prof = [(0.0, 0.0), (r0 - 0.003, 0.0), (r0, 0.003), (r1, h - rim), (r1 + lip, h - rim + 0.002), (r1 + lip, h),
            (r1 - t, h), (r1 - t - 0.001, hs), (0.0, hs)]
    mats = [mat] * (len(prof) - 2) + [soil_mat]
    part.lathe(prof, mat, base=base, axis=UP, segments=segments, mats=mats, sharp=(3, 4, 5, 6, 7))
    return hs


def _arch(p0, az, rise, reach, droop, n):
    """흙에서 나오는 줄기 경로 (Blender 점): 위로 rise만큼 오르며 방위 az로 reach만큼 뻗고, 뒤쪽 절반이 droop만큼 처진다"""
    d = horiz(az)
    pts = []
    for i in range(n + 1):
        t = i / n
        up = rise * math.sin(math.pi / 2 * min(1.0, t / 0.55)) - droop * max(0.0, (t - 0.45) / 0.55) ** 2
        pts.append(p0 + d * (reach * t) + UP * up)
    return pts



def _stem_leaves(leaves, pts, rng, size, spacing, sign0, droop_bias=0.25, young=0.05):
    """줄기를 따라 어긋나게 하트 잎을 단다. 잎은 위(빛 쪽)를 보고, 끝으로 갈수록 작고 어리다"""
    acc = [0.0]
    for i in range(1, len(pts)):
        acc.append(acc[-1] + (pts[i] - pts[i - 1]).length)
    total = acc[-1]
    s = rng.uniform(0.012, 0.022)
    sign = sign0
    i = 0
    while s < total - 0.004:
        while i < len(pts) - 2 and acc[i + 1] < s:
            i += 1
        f_ = (s - acc[i]) / max(1e-9, acc[i + 1] - acc[i])
        p = pts[i].lerp(pts[i + 1], f_)
        t = (pts[i + 1] - pts[i]).normalized()
        side = t.cross(UP)
        if side.length < 1e-6:
            side = t.orthogonal()
        side = side.normalized() * sign
        sign = -sign
        frac = s / total
        sz = rng.uniform(*size) * (1.0 - 0.35 * frac)
        age = min(1.0, (total - s) / young)
        jit = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1)))
        p1 = p + side * 0.009 + UP * 0.004
        f = (side * 0.8 + t * 0.4 - UP * droop_bias + jit * 0.12).normalized()
        # 잎 앞면은 위(빛 쪽)와 바깥 사이를 본다: 위를 볼수록 그림자가 크고, 바깥을 볼수록 낮은 카메라에서 잎 면이 보인다
        bn = (UP * 0.75 + side * 0.40 + jit * 0.18).normalized()
        leaves.petioles.append((p, p1, 0.0012))
        leaves.leaf_list.append((p1, f, bn, sz, 2, age))
        s += rng.uniform(*spacing)


def pothos(name, col, parent, base, seed, stems, pot_size=(0.031, 0.044, 0.075), leaf_size=(0.040, 0.060),
           spacing=(0.020, 0.030), pot_mat="M_terracotta", stem_r=0.0021, rim=0.012, leaf_mat="M_leaf"):
    """작은 화분의 스킨답서스. base: 화분 바닥 가운데 (부모 기준 three 좌표).
    pot_size: (바닥 반지름, 위 반지름, 높이). leaf_mat: 잎 재질 (책상 화분은 스탠드 바로 옆이라 어두운 M_leaf_desk)
    stems: [(방위°, 오르는 높이, 뻗는 거리, 처지는 깊이)]. 늘어지는 줄기는 rise를 화분 테두리를 넘을 만큼 준다.
    (화분·흙·줄기 객체, 잎 객체)를 돌려준다"""
    rng = random.Random(seed)
    part = geo.Part(name, col, parent, seed=seed)
    b = V3(*base)
    r0, r1, h = pot_size
    hs = pot(part, b, r0, r1, h, rim, pot_mat)
    leaves = Leaves()
    for k, (az, rise, reach, droop) in enumerate(stems):
        a0 = math.radians(az + 180 + rng.uniform(-30, 30))  # 흙 가운데 건너편에서 나와 뻗는 쪽으로 간다
        start = b + UP * (hs + 0.001) + V3(math.cos(a0), 0, math.sin(a0)) * 0.008
        n = max(6, int((rise + reach + droop) / 0.012))
        pts = _arch(start, az, rise, reach, droop, n)
        part.tube(pts, [stem_r * (1 - 0.35 * i / n) for i in range(n + 1)], "M_stem", sides=5, caps=True, smooth=True)
        _stem_leaves(leaves, pts, rng, leaf_size, spacing, sign0=1 if k % 2 else -1)
    obj = part.finish()
    leaf_obj = vines.build_leaves(leaves, name + "_leaves", col, parent, leaf_mat)
    return obj, leaf_obj
