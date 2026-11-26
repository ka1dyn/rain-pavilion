"""덩굴 생장 계산 (아이비 계열 상록 덩굴). 애드온 없이 직접 계산한다.

좌표는 정자 로컬 Blender 좌표다 (PAV_root 아래, z가 위). three 좌표는 lib.V3로 바꿔 넣는다.

- Box / Supports: 정자 부재(축 정렬 상자)의 겉면. 가장 가까운 점과 바깥 법선을 계산으로 구한다.
- Vine.follow(): 길잡이 점을 따라 기둥과 보를 감고 가는 큰 줄기 (옆으로 흔들리고 겉면에 붙는다)
- Vine.grow(): 가지·덩굴손·땅 줄기. 2cm씩 자란다. 다음 방향 = 이전 방향 + 잡음 + 위/아래 힘
- Vine.leaves(): 줄기를 따라 마디마다 잎자루와 잎. 잎은 표면 바깥과 위를 보고, 끝으로 갈수록 작다.
- build_stems() / build_leaves(): 메시로 만든다. 잎은 형상 잎 3가지(5갈래, 3갈래, 하트)를 복제해 붙인다.
"""

import math
import random
import zlib

import bpy
import numpy as np
from mathutils import Vector, noise

STEP = 0.02
UPV = Vector((0, 0, 1))


# ---------------------------------------------------------------- 붙을 곳
class Box:
    """축 정렬 상자 (Blender 좌표 min/max), 모서리 반지름 r"""

    def __init__(self, mn, mx, r=0.006):
        self.mn = Vector(tuple(min(a, b) for a, b in zip(mn, mx)))
        self.mx = Vector(tuple(max(a, b) for a, b in zip(mn, mx)))
        self.r = r

    def nearest(self, p):
        """(겉면 점, 바깥 법선, 부호 거리). 안쪽이면 거리가 음수"""
        r = self.r
        lo, hi = self.mn + Vector((r, r, r)), self.mx - Vector((r, r, r))
        q = Vector(tuple(max(lo[a], min(hi[a], p[a])) for a in range(3)))
        d = p - q
        ln = d.length
        if ln > 1e-9:
            n = d / ln
            return q + n * r, n, ln - r
        # 안쪽: 가장 가까운 면으로
        best = None
        for a in range(3):
            for dist, s, edge in ((p[a] - lo[a], -1, lo[a]), (hi[a] - p[a], 1, hi[a])):
                if best is None or dist < best[0]:
                    best = (dist, a, s, edge)
        dist, a, s, edge = best
        n = Vector((0, 0, 0))
        n[a] = s
        q = p.copy()
        q[a] = edge + s * r
        return q, n, -(dist + r)


class OBox(Box):
    """기울어진 상자 (박공 띠장처럼 경사를 따르는 부재). center, 단위 축 u/v/w, 반폭 half"""

    def __init__(self, center, axes, half, r=0.004):
        self.c = Vector(center)
        self.ax = [Vector(a).normalized() for a in axes]
        super().__init__(Vector(half) * -1, Vector(half), r)

    def nearest(self, p):
        d = Vector(p) - self.c
        local = Vector((d.dot(self.ax[0]), d.dot(self.ax[1]), d.dot(self.ax[2])))
        q, n, dist = Box.nearest(self, local)
        world_q = self.c + self.ax[0] * q.x + self.ax[1] * q.y + self.ax[2] * q.z
        world_n = (self.ax[0] * n.x + self.ax[1] * n.y + self.ax[2] * n.z).normalized()
        return world_q, world_n, dist


class Supports:
    def __init__(self, boxes):
        self.boxes = boxes

    def nearest(self, p):
        best = None
        for b in self.boxes:
            q, n, d = b.nearest(p)
            if best is None or d < best[2]:
                best = (q, n, d)
        return best


def bvh_from_objects(objs):
    """메시 객체들(정자 로컬 = 객체 로컬)을 하나의 BVH로 (잎과 줄기가 부재를 뚫는지 본다)"""
    from mathutils.bvhtree import BVHTree

    verts, polys = [], []
    for o in objs:
        me = o.data
        off = len(verts)
        verts.extend(v.co.copy() for v in me.vertices)
        polys.extend([off + i for i in p.vertices] for p in me.polygons)
    return BVHTree.FromPolygons(verts, polys)


def densify(pts, step=STEP):
    """꺾은선을 step 간격 점으로"""
    pts = [Vector(p) for p in pts]
    out = [pts[0].copy()]
    for a, b in zip(pts[:-1], pts[1:]):
        seg = b - a
        n = max(1, int(seg.length / step))
        for k in range(1, n + 1):
            out.append(a + seg * (k / n))
    return out


def post_spiral(cx, cy, half, z0, z1, a0, turns, n=24, off=0.006):
    """사각 기둥(Blender 중심 cx, cy, 반폭 half)을 감고 오르는 길잡이 점. a0: 시작 각도(라디안)"""
    pts = []
    for k in range(n + 1):
        t = k / n
        a = a0 + turns * 2 * math.pi * t
        c, s = math.cos(a), math.sin(a)
        m = max(abs(c), abs(s))
        rr = (half + off) / m
        pts.append(Vector((cx + c * rr, cy + s * rr, z0 + (z1 - z0) * t)))
    return pts


# ---------------------------------------------------------------- 덩굴
class Vine:
    def __init__(self, name, supports, bvh=None, seed=1, blocked=None, ground=None, ground_blocked=None):
        self.name = name
        self.supports = supports
        self.bvh = bvh
        self.rng = random.Random(seed)
        self.blocked = blocked
        self.ground = ground
        self.ground_blocked = ground_blocked
        self.stems = []  # dict(pts, radii, nrms, kind)
        self.petioles = []  # (p0, p1, r)
        self.leaf_list = []  # (base, midrib, normal, size, variant, age)

    # ------------------------------------------------------------ 줄기
    def _push_out(self, q, clearance):
        if self.bvh is None:
            return q
        loc, nor, _i, _d = self.bvh.find_nearest(q, clearance + 0.02)
        if loc is not None:
            gap = (q - loc).dot(nor)
            if gap < clearance:
                q = q + nor * (clearance - gap)
        return q

    def add_stem(self, pts, radii, nrms, kind):
        if len(pts) < 3:
            return None
        # 비어 있는 법선은 이웃에서 채운다 (늘어진 줄기는 정자 중심에서 바깥쪽)
        filled = []
        last = None
        for p, n in zip(pts, nrms):
            if n is None:
                if last is not None:
                    n = last
                else:
                    h = Vector((p.x, p.y, 0))
                    n = h.normalized() if h.length > 1e-6 else Vector((1, 0, 0))
            filled.append(n)
            last = n
        stem = {"pts": pts, "radii": radii, "nrms": filled, "kind": kind}
        self.stems.append(stem)
        return stem

    def follow(self, waypoints, r0, r1, wander=0.010, freq=2.2, attach=0.06):
        """길잡이 점을 따라가는 큰 줄기. 옆으로 흔들리고 가까운 부재 겉면에 붙는다"""
        base = densify(waypoints)
        seed = self.rng.uniform(0, 1000)
        n = len(base)
        pts, nrms, radii = [], [], []
        for i, p in enumerate(base):
            r = r0 + (r1 - r0) * i / max(1, n - 1)
            q = p + noise.noise_vector(Vector((seed, i * STEP * freq, 0.0))) * wander
            hit = self.supports.nearest(q)
            if hit is not None and hit[2] < attach:
                q = hit[0] + hit[1] * (r + 0.003)
                nrm = hit[1]
            else:
                nrm = None
            pts.append(q)
            nrms.append(nrm)
            radii.append(r)
        # 모서리에서 꺾인 곳을 살짝 펴고 다시 붙인다
        for _ in range(2):
            sm = [pts[0]] + [(pts[i - 1] + pts[i] * 2 + pts[i + 1]) / 4 for i in range(1, n - 1)] + [pts[-1]]
            for i, q in enumerate(sm):
                hit = self.supports.nearest(q)
                if hit is not None and hit[2] < attach:
                    sm[i] = hit[0] + hit[1] * (radii[i] + 0.003)
                    nrms[i] = hit[1]
            pts = sm
        return self.add_stem(pts, radii, nrms, "climb")

    def grow(self, start, direction, length, r0, r1, kind="climb", up_w=0.0, gravity=0.0, wander=0.6, freq=3.0,
             attach=0.045, target=None, attract=0.0):
        """한 줄기를 자라게 한다. kind: climb(겉면에 붙어 기어감, 붙을 곳이 없으면 멈춤) |
        hang(중력으로 늘어짐) | ground(땅 위를 기어감)"""
        p = Vector(start)
        d = Vector(direction).normalized()
        seed = self.rng.uniform(0, 1000)
        steps = max(2, int(length / STEP))
        pts, nrms, radii = [p.copy()], [None], [r0]
        if kind == "climb":
            hit = self.supports.nearest(p)
            nrms[0] = hit[1] if hit else None
        elif kind == "ground":
            nrms[0] = UPV.copy()
        for i in range(1, steps + 1):
            r = r0 + (r1 - r0) * i / steps
            new = d + noise.noise_vector(Vector((seed, i * STEP * freq, 0.5))) * wander + UPV * (up_w - gravity)
            if target is not None:
                new += (Vector(target) - p).normalized() * attract
            q = p + new.normalized() * STEP
            nrm = None
            if kind == "climb":
                hit = self.supports.nearest(q)
                if hit is None or hit[2] > attach:
                    break
                q = hit[0] + hit[1] * (r + 0.003)
                nrm = hit[1]
            elif kind == "ground":
                q.z = self.ground(q.x, q.y) + r + 0.004
                nrm = UPV.copy()
                if self.ground_blocked is not None and self.ground_blocked(q):
                    break
            else:
                hit = self.supports.nearest(q)
                if hit is not None and hit[2] < r + 0.004:
                    q = hit[0] + hit[1] * (r + 0.004)
            q = self._push_out(q, r + 0.002)
            if self.blocked is not None and self.blocked(q):
                break
            d = (q - p).normalized()
            p = q
            pts.append(q)
            nrms.append(nrm)
            radii.append(r)
        return self.add_stem(pts, radii, nrms, kind)

    def branches(self, stem, every=(0.10, 0.24), length=(0.08, 0.40), angle=(30, 75), r_scale=0.6, up_w=0.15,
                 depth=1, max_depth=2, twig_every=(0.05, 0.12), twig_len=(0.04, 0.14)):
        """줄기에서 옆가지를 낸다 (부모와 같은 종류). 깊이 2까지 잔가지"""
        if stem is None:
            return []
        pts, nrms, radii = stem["pts"], stem["nrms"], stem["radii"]
        n = len(pts)
        kids = []
        s = self.rng.uniform(*every)
        i = int(s / STEP)
        while i < n - 2:
            p = pts[i]
            t = (pts[i + 1] - pts[i - 1]).normalized() if i > 0 else (pts[1] - pts[0]).normalized()
            nrm = nrms[i]
            side = nrm.cross(t)
            if side.length < 1e-6:
                side = t.orthogonal()
            side.normalize()
            if self.rng.random() < 0.5:
                side = -side
            a = math.radians(self.rng.uniform(*angle))
            dirv = t * math.cos(a) + side * math.sin(a)
            kind = stem["kind"]
            if kind == "hang":
                child = self.grow(p, dirv + Vector((0, 0, -0.6)), self.rng.uniform(*length) * 0.5, radii[i] * r_scale,
                                  0.0011, kind="hang", gravity=0.5, wander=0.4)
            else:
                child = self.grow(p, dirv, self.rng.uniform(*length), radii[i] * r_scale, 0.0011, kind=kind,
                                  up_w=up_w if kind == "climb" else 0.0, wander=0.7)
            if child is not None:
                kids.append(child)
                if depth < max_depth:
                    kids += self.branches(child, every=twig_every, length=twig_len, angle=angle, r_scale=0.7,
                                          up_w=up_w, depth=depth + 1, max_depth=max_depth)
            i += max(2, int(self.rng.uniform(*every) / STEP))
        return kids

    def tendril(self, start, length, out_dir, r0=0.0024, r1=0.0009):
        """처마·보에서 늘어진 덩굴손. 바깥쪽으로 조금 밀려 나와 아래로 처지고, 천천히 굽이친다"""
        d = Vector((0, 0, -1)) + Vector(out_dir) * 0.3
        return self.grow(start, d, length, r0, r1, kind="hang", gravity=0.75, wander=0.45, freq=1.1)

    def ground_patch(self, center, radius, n=6, r0=0.0055):
        """뿌리 둘레 땅을 덮는 줄기"""
        out = []
        a0 = self.rng.uniform(0, math.tau)
        for k in range(n):
            a = a0 + math.tau * k / n + self.rng.uniform(-0.3, 0.3)
            d = Vector((math.cos(a), math.sin(a), 0))
            c = Vector(center) + d * 0.03
            c.z = self.ground(c.x, c.y) + r0 + 0.004
            s = self.grow(c, d, radius * self.rng.uniform(0.55, 1.0), r0, 0.0015, kind="ground", wander=0.55,
                          freq=2.5)
            if s is not None:
                out.append(s)
                out += self.branches(s, every=(0.06, 0.14), length=(0.06, 0.18), angle=(35, 80), max_depth=1)
        return out

    # ------------------------------------------------------------ 잎
    def leaves(self, stem, spacing=(0.028, 0.045), size=(0.05, 0.085), tip_shrink=0.42, young=0.45):
        """줄기를 따라 마디마다 잎자루와 잎을 단다 (어긋나기). 끝에서 young(m) 안쪽은 어린 잎"""
        if stem is None:
            return
        pts, nrms, radii, kind = stem["pts"], stem["nrms"], stem["radii"], stem["kind"]
        n = len(pts)
        acc = [0.0]
        for i in range(1, n):
            acc.append(acc[-1] + (pts[i] - pts[i - 1]).length)
        total = acc[-1]
        s = self.rng.uniform(0, spacing[1])
        sign = 1 if self.rng.random() < 0.5 else -1
        i = 0
        rng = self.rng
        while s < total:
            while i < n - 1 and acc[i + 1] < s:
                i += 1
            p = pts[i]
            t = (pts[min(n - 1, i + 1)] - pts[max(0, i - 1)]).normalized()
            nrm = nrms[i]
            age = min(1.0, (total - s) / young)
            sz = rng.uniform(*size) * (tip_shrink + (1 - tip_shrink) * age)
            side = nrm.cross(t)
            if side.length < 1e-6:
                side = t.orthogonal()
            side = side.normalized() * sign
            sign = -sign
            jit = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1)))
            if kind == "climb":
                pet = nrm * 0.9 + side * 0.55 + UPV * 0.2 + jit * 0.22
                bn = nrm * 0.8 + UPV * 0.45 + jit * 0.28
            elif kind == "hang":
                pet = side * 0.8 + nrm * 0.45 + UPV * 0.1 + jit * 0.3
                bn = nrm * 0.6 + UPV * 0.3 + jit * 0.45
            else:
                pet = side * 0.9 + UPV * 0.35 + jit * 0.2
                bn = UPV + jit * 0.32
            pet.normalize()
            bn.normalize()
            p0 = p + pet * radii[i]
            p1 = p0 + pet * (sz * rng.uniform(0.45, 0.8))
            f = pet + Vector((0, 0, -0.55)) + jit * 0.15
            f = f - bn * f.dot(bn)
            if f.length < 1e-6:
                f = bn.orthogonal()
            f.normalize()
            # 부재를 뚫지 않게 바깥으로 민다
            p1 = self._push_out(p1, 0.004)
            c = p1 + f * sz * 0.5
            c2 = self._push_out(c, sz * 0.12)
            p1 = p1 + (c2 - c)
            tip = p1 + f * sz
            tip2 = self._push_out(tip, 0.004)
            p1 = p1 + (tip2 - tip)
            if kind == "ground" and self.ground is not None:
                # 땅에 누운 잎은 잎몸 어디도 땅 밑으로 들어가지 않게 들어 올린다
                lift = 0.0
                for q in (p1, p1 + f * sz * 0.5, p1 + f * sz):
                    lift = max(lift, self.ground(q.x, q.y) + 0.006 - q.z)
                p1 = p1 + UPV * lift
            if self.blocked is not None and (self.blocked(p1 + f * sz * 0.5) or self.blocked(p1)):
                s += rng.uniform(*spacing)
                continue
            if sz > 0.064:
                variant = 0 if rng.random() < 0.8 else 1
            elif sz > 0.040:
                variant = 1 if rng.random() < 0.75 else (0 if rng.random() < 0.5 else 2)
            else:
                variant = 2 if rng.random() < 0.7 else 1
            self.petioles.append((p0, p1, max(0.0009, min(0.0016, sz * 0.022))))
            self.leaf_list.append((p1, f, bn, sz, variant, age))
            s += rng.uniform(*spacing)


# ---------------------------------------------------------------- 잎 모양 (단위 크기: 잎몸 길이 1, +Y가 잎끝, +Z가 앞면)
def _outline(variant, m):
    """잎 윤곽 반지름 r(θ). θ는 잎끝(+Y)에서 잰 각도. 중심은 (0, 0.42)"""
    out = []
    for k in range(m):
        th = -math.pi + 2 * math.pi * (k + 0.5) / m
        a = abs(th)

        def bump(center, width, amp, sharp=1.6):
            dd = abs(a - center)
            return amp * max(0.0, 1 - dd / width) ** sharp

        if variant == 0:  # 5갈래 (어린 아이비)
            r = 0.17 + bump(0.0, 0.62, 0.41) + bump(0.92, 0.55, 0.29) + bump(1.95, 0.5, 0.20)
            r = max(r, 0.20 + 0.16 * (a / math.pi))
        elif variant == 1:  # 3갈래
            r = 0.22 + bump(0.0, 0.75, 0.36) + bump(1.05, 0.65, 0.22)
            r = max(r, 0.26 + 0.10 * (a / math.pi))
        else:  # 하트형 (끝이 뾰족)
            r = 0.30 + 0.12 * math.cos(th) + bump(0.0, 0.55, 0.16, 2.2)
            r = max(r, 0.34)
        if a > 2.75:  # 잎자루가 붙는 오목한 곳
            r = min(r, 0.34 + (math.pi - a) * 0.25)
        out.append((th, r))
    return out


# 윤곽 점 각도 (잎끝에서 잰 라디안, 0 = 잎끝, π = 잎자루가 붙는 오목한 곳). 갈래 끝과 사이 골에만 점을 둔다.
# 먼 거리에서 잎 하나가 몇 픽셀이라 부채꼴 삼각형 10~14개로 충분하다 (예전 48~66개)
_TIPS = (
    (0.0, 0.45, 0.92, 1.42, 1.95, 2.55),  # 5갈래
    (0.0, 0.52, 1.05, 1.90, 2.70),  # 3갈래
    (0.0, 0.60, 1.40, 2.20, 2.80),  # 하트형
)


def leaf_template(variant):
    """(꼭짓점 Nx3, 삼각형 Fx3, UV Nx2). 원점 = 잎자루가 붙는 곳. 가운데 한 점에서 펼친 부채꼴"""
    cy = 0.42
    angs = sorted({a for t in _TIPS[variant] for a in (t, -t) if t > 0} | {0.0} | {-math.pi})
    ol = {th: r for th, r in _outline_at(variant, angs)}
    verts = [(0.0, cy, 0.0)]
    uvs = [(0.5, cy)]
    for th in angs:
        r = ol[th]
        x = -math.sin(th) * r
        y = cy + math.cos(th) * r
        verts.append((x, y, 0.0))
        uvs.append((x + 0.5, y))
    m = len(angs)
    faces = [(0, 1 + k, 1 + (k + 1) % m) for k in range(m)]
    v = np.array(verts, dtype=np.float64)
    # 모양: 가운데 잎맥을 따라 V자로 접히고, 끝과 밑이 뒤로 휜다
    x, y = v[:, 0], v[:, 1]
    v[:, 2] = 0.20 * np.abs(x) * (1 - 0.25 * y) - 0.22 * (y - 0.45) ** 2
    # 잎자루가 붙는 곳(밑의 오목한 곳)이 원점이 되게 옮긴다
    v[:, 1] -= cy - 0.34
    return v, np.array(faces, dtype=np.int64), np.array(uvs, dtype=np.float64)


def _outline_at(variant, angs):
    """_outline()과 같은 반지름 식을 정해진 각도에서 계산한다"""
    full = _outline(variant, 720)
    out = []
    for th in angs:
        best = min(full, key=lambda tr: abs(math.remainder(tr[0] - th, math.tau)))
        out.append((th, best[1]))
    return out


# ---------------------------------------------------------------- 메시 만들기
def build_stems(vines, part, mat="M_vine"):
    """줄기 관. 가는 줄기일수록 면 수를 줄이고 경로 점을 건너뛴다 (2cm 간격 -> 4~6cm).
    잎자루는 잎 메시(build_leaves)에 납작한 띠로 들어간다"""
    for vine in vines:
        for st in vine.stems:
            r0 = st["radii"][0]
            sides, stride = (6, 1) if r0 > 0.006 else ((4, 2) if r0 > 0.003 else (3, 3))
            idx = list(range(0, len(st["pts"]), stride))
            if idx[-1] != len(st["pts"]) - 1:
                idx.append(len(st["pts"]) - 1)
            part.tube([st["pts"][i] for i in idx], [st["radii"][i] for i in idx], mat, sides=sides, caps=False,
                      smooth=True)


def build_leaves(vine, name, col, parent, mat, templates=None, strips=True):
    """잎을 한 메시로. 점 속성 leaf_data = (나이, 무작위, 잎 번호/전체, 1): 재질 단계에서 색 변화에 쓴다.
    vine: leaf_list와 petioles 목록만 읽는다 (화분 식물은 plants.Leaves를 넘긴다).
    templates: 잎 모양 목록 (기본은 덩굴 잎 3가지, leaf_list의 형상 번호가 가리킨다). strips: 잎자루 띠를 넣을지"""
    import lib

    temps = templates or [leaf_template(k) for k in range(3)]
    all_v, all_f, all_uv, all_data = [], [], [], []
    off = 0
    rng = random.Random(zlib.crc32(name.encode()))
    nleaf = len(vine.leaf_list)
    for li, (base, f, bn, sz, variant, age) in enumerate(vine.leaf_list):
        tv, tf, tuv = temps[variant]
        yl = np.array(f, dtype=np.float64)
        zl = np.array(bn, dtype=np.float64)
        zl = zl - yl * zl.dot(yl)
        zl /= np.linalg.norm(zl) + 1e-12
        xl = np.cross(yl, zl)
        # 잎마다 너비와 접힘을 조금씩 다르게 (같은 잎이 복제된 티가 나지 않게)
        wx = rng.uniform(0.85, 1.12)
        local = tv * np.array([wx, 1.0, rng.uniform(0.6, 1.3)])
        rot = np.stack([xl, yl, zl], axis=1) * sz
        pts = local @ rot.T + np.array(base)
        all_v.append(pts)
        all_f.append(tf + off)
        all_uv.append(tuv)
        data = [age, rng.random(), li / max(1, nleaf - 1), 1.0]
        all_data.append(np.tile(data, (len(tv), 1)))
        off += len(tv)
        if not strips:
            continue
        # 잎자루: 줄기에서 잎 밑까지 납작한 띠 (삼각형 2개, 양면 잎 재질)
        p0, p1, r = vine.petioles[li]
        a0, a1 = np.array(p0), np.array(p1)
        side = np.cross(a1 - a0, zl)
        side /= np.linalg.norm(side) + 1e-12
        w0, w1 = side * max(0.0012, r * 1.4), side * max(0.0009, r * 1.0)
        all_v.append(np.array([a0 - w0, a0 + w0, a1 + w1, a1 - w1]))
        all_f.append(np.array([[off, off + 1, off + 2], [off, off + 2, off + 3]], dtype=np.int64))
        all_uv.append(np.array([[0.49, 0.0], [0.51, 0.0], [0.51, 0.02], [0.49, 0.02]]))
        all_data.append(np.tile(data, (4, 1)))
        off += 4
    if not all_v:
        return None
    V = np.concatenate(all_v)
    F = np.concatenate(all_f)
    UV = np.concatenate(all_uv)
    D = np.concatenate(all_data)
    me = bpy.data.meshes.new(name)
    me.from_pydata(V.tolist(), [], F.tolist())
    me.update()
    uvl = me.uv_layers.new(name="UVMap")
    loop_v = np.zeros(len(me.loops), dtype=np.int64)
    me.loops.foreach_get("vertex_index", loop_v)
    uvl.data.foreach_set("uv", UV[loop_v].astype(np.float32).ravel())
    me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), dtype=bool))
    attr = me.color_attributes.new("leaf_data", "FLOAT_COLOR", "POINT")
    attr.data.foreach_set("color", D.astype(np.float32).ravel())
    import geo

    me.materials.append(geo.placeholder(mat))
    return lib.new_object(name, me, col, parent)
