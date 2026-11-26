"""형상 도우미: 판재·각재·관·돌림·돌·철물을 bmesh에 쌓는다.

block()/hexa(): 원점(최소 모서리)과 세 축(U = 결 방향, V, W)으로 정한 육면체.
  꼭짓점 순서가 왼손 순서면 알아서 뒤집으므로 면은 늘 바깥을 본다.
sweep(): 2D 단면을 3D 경로를 따라 민다 (지붕 이음매·덮개, 판재 단면). tube()는 둥근 단면이다.
lathe(): (반지름, 높이) 단면을 축을 중심으로 돌린다 (머그, 갓, 정원등).
rock(): 잡음으로 깎은 돌 (디딤돌, 계단 돌). bolt()/screw()/dowel(): 철물.
UV는 미터 단위로 넣는다 (UV 1 = 1m). 나무는 결 방향이 U를 따른다.
offset으로 조각마다 텍스처 자리를 바꿔서 판재끼리 무늬가 겹치지 않게 한다.
재질은 객체의 슬롯 번호로 넣는다 (Part가 슬롯 이름을 관리한다).
"""

import math
import random

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

import lib

# 면 순서: 꼭짓점 번호(i, j, k 비트), 바깥 법선 축
_FACES = {
    "w-": ((0, 0, 0), (0, 1, 0), (1, 1, 0), (1, 0, 0)),
    "w+": ((0, 0, 1), (1, 0, 1), (1, 1, 1), (0, 1, 1)),
    "v-": ((0, 0, 0), (1, 0, 0), (1, 0, 1), (0, 0, 1)),
    "v+": ((0, 1, 0), (0, 1, 1), (1, 1, 1), (1, 1, 0)),
    "u-": ((0, 0, 0), (0, 0, 1), (0, 1, 1), (0, 1, 0)),
    "u+": ((1, 0, 0), (1, 1, 0), (1, 1, 1), (1, 0, 1)),
}
# 면마다 UV에 쓸 두 축 (법선 축을 뺀 나머지, U가 있으면 U를 먼저)
_UV_AXES = {"w-": (0, 1), "w+": (0, 1), "v-": (0, 2), "v+": (0, 2), "u-": (1, 2), "u+": (1, 2)}
_SWAP_V = {"v-": "v+", "v+": "v-"}


def frames(path, up=None):
    """경로 점마다 (T, N, B) 틀. 평행 이동으로 옮겨서 비틀리지 않는다.
    up = 단면의 y축(B)이 처음에 향할 방향 (Blender 좌표). 단면 (x, y)는 x가 N, y가 B다."""
    n = len(path)
    tangents = []
    for i in range(n):
        a = path[max(0, i - 1)]
        b = path[min(n - 1, i + 1)]
        tangents.append((b - a).normalized())
    hint = Vector(up).normalized() if up is not None else Vector((0, 0, 1))
    if abs(hint.dot(tangents[0])) > 0.99:
        hint = Vector((1, 0, 0)) if abs(tangents[0].x) < 0.9 else Vector((0, 1, 0))
    n0 = hint.cross(tangents[0]).normalized()
    out = [(tangents[0], n0, tangents[0].cross(n0))]
    for i in range(1, n):
        q = tangents[i - 1].rotation_difference(tangents[i])
        nv = q @ out[-1][1]
        nv = (nv - tangents[i] * nv.dot(tangents[i])).normalized()
        out.append((tangents[i], nv, tangents[i].cross(nv)))
    return out


def thicken(pts, t):
    """열린 2D 꺾은선의 왼쪽으로 두께 t를 준 닫힌 다각형 (얇은 판의 단면). 반시계 방향이 된다"""
    pts = [Vector((p[0], p[1])) for p in pts]
    n = len(pts)
    off = []
    for i in range(n):
        d0 = (pts[i] - pts[i - 1]).normalized() if i > 0 else None
        d1 = (pts[i + 1] - pts[i]).normalized() if i < n - 1 else None
        if d0 is None:
            d = d1
        elif d1 is None:
            d = d0
        else:
            d = (d0 + d1).normalized()
        left = Vector((-d.y, d.x))
        # 꺾인 곳은 두께가 줄지 않게 늘인다
        scale = 1.0
        if d0 is not None and d1 is not None:
            c = max(0.3, Vector((-d0.y, d0.x)).dot(left))
            scale = 1.0 / c
        off.append(pts[i] + left * (t * scale))
    return [tuple(p) for p in pts] + [tuple(p) for p in reversed(off)]


class Part:
    """객체 하나에 쌓을 bmesh와 재질 슬롯"""

    def __init__(self, name, col, parent=None, seed=1):
        self.name = name
        self.col = col
        self.parent = parent
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("UVMap")
        self.mats = []
        self.rng = random.Random(seed)

    def slot(self, mat_name):
        if mat_name not in self.mats:
            self.mats.append(mat_name)
        return self.mats.index(mat_name)

    def rand_offset(self):
        return (self.rng.uniform(0, 7), self.rng.uniform(0, 7))

    # ------------------------------------------------------------ 육면체
    def block(self, origin, U, V, W, size, mat, offset=None, face_mats=None, skip=(), smooth=False):
        """origin: Blender 좌표 최소 모서리, U/V/W: 단위 방향, size: (lu, lv, lw)"""
        o = Vector(origin)
        axes = (Vector(U).normalized(), Vector(V).normalized(), Vector(W).normalized())
        corners = {}
        for i in (0, 1):
            for j in (0, 1):
                for k in (0, 1):
                    corners[(i, j, k)] = o + axes[0] * (i * size[0]) + axes[1] * (j * size[1]) + axes[2] * (k * size[2])
        return self.hexa(corners, axes, mat, offset=offset, face_mats=face_mats, skip=skip, smooth=smooth)

    def hexa(self, corners, axes, mat, offset=None, face_mats=None, skip=(), smooth=False):
        """꼭짓점 8개((i, j, k) -> Blender 좌표)로 육면체를 만든다. 비스듬히 자른 부재용.
        axes = UV를 잴 세 방향 (첫 번째가 결 방향). (i, j, k)가 왼손 순서면 j를 뒤집는다."""
        c = corners
        vi = c[(1, 0, 0)] - c[(0, 0, 0)]
        vj = c[(0, 1, 0)] - c[(0, 0, 0)]
        vk = c[(0, 0, 1)] - c[(0, 0, 0)]
        if vi.cross(vj).dot(vk) < 0:
            corners = {(i, 1 - j, k): co for (i, j, k), co in c.items()}
            face_mats = {_SWAP_V.get(k, k): v for k, v in (face_mats or {}).items()}
            skip = tuple(_SWAP_V.get(k, k) for k in skip)
        if offset is None:
            offset = self.rand_offset()
        o = corners[(0, 0, 0)]
        verts = {key: self.bm.verts.new(co) for key, co in corners.items()}
        default = self.slot(mat)
        axes = tuple(Vector(a).normalized() for a in axes)
        for key, idx in _FACES.items():
            if key in skip:
                continue
            f = self.bm.faces.new([verts[t] for t in idx])
            fm = (face_mats or {}).get(key)
            f.material_index = self.slot(fm) if fm else default
            f.smooth = smooth
            a, b = _UV_AXES[key]
            for loop in f.loops:
                d = loop.vert.co - o
                loop[self.uv].uv = (d.dot(axes[a]) + offset[0], d.dot(axes[b]) + offset[1])
        return verts

    def box3(self, x0, x1, y0, y1, z0, z1, mat, long="x", top=None, bottom=None, **kw):
        """정자 로컬 three 좌표의 축 정렬 상자. long = 결 방향 (x, y, z).
        top/bottom: three 위(+y)·아래(-y) 면에만 다른 재질을 줄 때."""
        dirs = {
            "x": (Vector((1, 0, 0)), x1 - x0),
            "y": (Vector((0, 0, 1)), y1 - y0),
            "z": (Vector((0, -1, 0)), z1 - z0),
        }
        # 순환 순서만 쓴다 (오른손 좌표계라 면이 바깥을 본다)
        order = {"x": "xyz", "y": "yzx", "z": "zxy"}[long]
        (U, lu), (V, lv), (W, lw) = (dirs[a] for a in order)
        y_face = "uvw"[order.index("y")]
        face_mats = dict(kw.pop("face_mats", None) or {})
        if top:
            face_mats[y_face + "+"] = top
        if bottom:
            face_mats[y_face + "-"] = bottom
        return self.block(lib.V3(x0, y0, z0), U, V, W, (lu, lv, lw), mat, face_mats=face_mats, **kw)

    # ------------------------------------------------------------ 임의 면
    def grain_uv(self, co, normal, grain, offset):
        """상자 투영 UV. grain(결 방향)이 면 안에 있으면 U = 결 방향"""
        if grain is not None and abs(normal.dot(grain)) < 0.7:
            side = normal.cross(grain).normalized()
            return (co.dot(grain) + offset[0], co.dot(side) + offset[1])
        a = max(range(3), key=lambda k: abs(normal[k]))
        u, v = ((1, 2), (0, 2), (0, 1))[a]
        return (co[u] + offset[0], co[v] + offset[1])

    def regrain(self, faces, grain=None, offset=None):
        """이미 만든 면의 UV를 상자 투영으로 다시 넣는다 (grain이 있으면 결 방향이 U)"""
        if offset is None:
            offset = self.rand_offset()
        g = Vector(grain).normalized() if grain is not None else None
        for f in faces:
            f.normal_update()
            for loop in f.loops:
                loop[self.uv].uv = self.grain_uv(loop.vert.co, f.normal, g, offset)

    def faces(self, verts, faces, mat, grain=None, smooth=False, offset=None, uvs=None):
        """꼭짓점(Blender 좌표)과 면(번호 목록)을 넣는다. uvs가 있으면 꼭짓점별 UV, 없으면 상자 투영"""
        idx = self.slot(mat)
        vs = [self.bm.verts.new(Vector(v)) for v in verts]
        made = []
        for fi in faces:
            try:
                f = self.bm.faces.new([vs[i] for i in fi])
            except ValueError:
                continue
            f.material_index = idx
            f.smooth = smooth
            if uvs is not None:
                for loop, vi in zip(f.loops, fi):
                    loop[self.uv].uv = uvs[vi]
            made.append(f)
        if uvs is None:
            self.regrain(made, grain, offset)
        return vs, made

    # ------------------------------------------------------------ 쓸기
    def sweep(self, path, profile, mat, closed=True, scales=None, up=None, caps=True, smooth=False, sharp=(),
              offset=None, seg_mats=None, cap_mat=None):
        """단면 profile[(x, y)]을 path(Blender 좌표 점)를 따라 민다. 단면은 반시계 방향으로 준다.
        scales: 점마다 숫자 또는 (sx, sy). sharp: 날카롭게 둘 단면 점 번호 (부드러운 면일 때).
        seg_mats: 단면 구간마다 재질 이름. UV: U = 경로 길이, V = 단면 둘레 (미터)."""
        path = [Vector(p) for p in path]
        fr = frames(path, up)
        m = len(profile)
        if scales is None:
            scales = [(1.0, 1.0)] * len(path)
        scales = [(s, s) if isinstance(s, (int, float)) else tuple(s) for s in scales]
        if offset is None:
            offset = self.rand_offset()
        rings = []
        for p, (_t, nv, bv), (sx, sy) in zip(path, fr, scales):
            rings.append([self.bm.verts.new(p + nv * (x * sx) + bv * (y * sy)) for (x, y) in profile])
        length = [0.0]
        for i in range(1, len(path)):
            length.append(length[-1] + (path[i] - path[i - 1]).length)
        segs = m if closed else m - 1
        per = [0.0]
        for j in range(segs):
            a, b = profile[j], profile[(j + 1) % m]
            per.append(per[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
        s_mean = sum((s[0] + s[1]) / 2 for s in scales) / len(scales)
        default = self.slot(mat)
        mats = [self.slot(sm) for sm in seg_mats] if seg_mats else None
        made = []
        for i in range(len(path) - 1):
            for j in range(segs):
                j1 = (j + 1) % m
                f = self.bm.faces.new((rings[i][j], rings[i][j1], rings[i + 1][j1], rings[i + 1][j]))
                f.material_index = mats[j] if mats else default
                f.smooth = smooth
                uvs = ((length[i], per[j]), (length[i], per[j + 1]), (length[i + 1], per[j + 1]),
                       (length[i + 1], per[j]))
                for loop, (u, v) in zip(f.loops, uvs):
                    loop[self.uv].uv = (u + offset[0], v * s_mean + offset[1])
                made.append(f)
        if smooth and sharp:
            for i in range(len(path) - 1):
                for j in sharp:
                    e = self.bm.edges.get((rings[i][j], rings[i + 1][j]))
                    if e is not None:
                        e.smooth = False
        if closed and caps:
            cidx = self.slot(cap_mat) if cap_mat else default
            for ring, (sx, sy), flip in ((rings[0], scales[0], True), (rings[-1], scales[-1], False)):
                vs = list(reversed(ring)) if flip else ring
                try:
                    f = self.bm.faces.new(vs)
                except ValueError:
                    continue
                f.material_index = cidx
                f.smooth = False
                for e in f.edges:
                    e.smooth = False
                prof = list(reversed(profile)) if flip else profile
                for loop, (x, y) in zip(f.loops, prof):
                    loop[self.uv].uv = (x * sx + offset[0], y * sy + offset[1])
                made.append(f)
        return rings, made

    def tube(self, path, radii, mat, sides=8, caps=True, smooth=True, up=None, offset=None):
        """굵기가 변하는 둥근 관. radii: 숫자 또는 점마다 반지름"""
        prof = [(math.cos(2 * math.pi * k / sides), math.sin(2 * math.pi * k / sides)) for k in range(sides)]
        if isinstance(radii, (int, float)):
            radii = [radii] * len(path)
        return self.sweep(path, prof, mat, closed=True, scales=[(r, r) for r in radii], up=up, caps=caps,
                          smooth=smooth, offset=offset)

    # ------------------------------------------------------------ 돌림
    def lathe(self, profile, mat, base=(0, 0, 0), axis=(0, 0, 1), segments=48, smooth=True, sharp=(), offset=None,
              mats=None, phase=0.0):
        """profile[(r, h)]을 축을 중심으로 돌린다. r = 0인 점은 축 위 꼭짓점 하나가 된다.
        바깥 벽은 아래에서 위로, 안쪽 벽은 위에서 아래로 주면 면이 바깥(빈 공간 쪽)을 본다.
        sharp: 날카롭게 둘 단면 점 번호. mats: 단면 구간마다 재질 이름."""
        axis = Vector(axis).normalized()
        base = Vector(base)
        xa = axis.orthogonal().normalized()
        ya = axis.cross(xa)
        if offset is None:
            offset = self.rand_offset()
        rmax = max(r for r, _ in profile) or 1.0
        rings = []
        for (r, h) in profile:
            c = base + axis * h
            if r < 1e-7:
                rings.append([self.bm.verts.new(c)])
            else:
                rings.append([self.bm.verts.new(c + (xa * math.cos(a) + ya * math.sin(a)) * r)
                              for a in (phase + 2 * math.pi * k / segments for k in range(segments))])
        vlen = [0.0]
        for i in range(1, len(profile)):
            vlen.append(vlen[-1] + math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]))
        default = self.slot(mat)
        seg_idx = [self.slot(mm) for mm in mats] if mats else None
        made = []
        for i in range(len(profile) - 1):
            ra, rb = rings[i], rings[i + 1]
            if len(ra) == 1 and len(rb) == 1:
                continue
            idx = seg_idx[i] if seg_idx else default
            for k in range(segments):
                k1 = (k + 1) % segments
                u0 = k / segments * 2 * math.pi * rmax
                u1 = (k + 1) / segments * 2 * math.pi * rmax
                if len(ra) == 1:
                    vs = (ra[0], rb[k1], rb[k])
                    uvs = (((u0 + u1) / 2, vlen[i]), (u1, vlen[i + 1]), (u0, vlen[i + 1]))
                elif len(rb) == 1:
                    vs = (ra[k], ra[k1], rb[0])
                    uvs = ((u0, vlen[i]), (u1, vlen[i]), ((u0 + u1) / 2, vlen[i + 1]))
                else:
                    vs = (ra[k], ra[k1], rb[k1], rb[k])
                    uvs = ((u0, vlen[i]), (u1, vlen[i]), (u1, vlen[i + 1]), (u0, vlen[i + 1]))
                try:
                    f = self.bm.faces.new(vs)
                except ValueError:
                    continue
                f.material_index = idx
                f.smooth = smooth
                for loop, (u, v) in zip(f.loops, uvs):
                    loop[self.uv].uv = (u + offset[0], v + offset[1])
                made.append(f)
        for i in sharp:
            ring = rings[i]
            if len(ring) < 2:
                continue
            for k in range(segments):
                e = self.bm.edges.get((ring[k], ring[(k + 1) % segments]))
                if e is not None:
                    e.smooth = False
        return rings, made

    # ------------------------------------------------------------ 원뿔대
    def cone(self, base, axis, r0, r1, length, mat, segments=32, caps=True, offset=None, smooth=False):
        """원뿔대(원통). base에서 axis 방향으로 length. UV는 미터 단위 원통 투영"""
        axis = Vector(axis).normalized()
        rot = axis.to_track_quat("Z", "Y").to_matrix().to_4x4()
        m = Matrix.Translation(Vector(base) + axis * (length / 2)) @ rot
        res = bmesh.ops.create_cone(self.bm, cap_ends=caps, cap_tris=False, segments=segments, radius1=r0,
                                    radius2=r1, depth=length, matrix=m)
        faces = {f for v in res["verts"] for f in v.link_faces}
        idx = self.slot(mat)
        if offset is None:
            offset = self.rand_offset()
        inv = m.inverted()
        ravg = (r0 + r1) / 2
        for f in faces:
            f.material_index = idx
            cap = abs(f.normal.dot(axis)) > 0.9
            f.smooth = smooth and not cap
            for loop in f.loops:
                lp = inv @ loop.vert.co
                if cap:
                    u, v = lp.x, lp.y
                else:
                    u = (math.atan2(lp.y, lp.x) + math.pi) * ravg
                    v = lp.z + length / 2
                    # 이음매에서 UV가 거꾸로 돌지 않게, 면 중심 각도와 반대편이면 한 바퀴 더한다
                    c = inv @ f.calc_center_median()
                    if abs((math.atan2(c.y, c.x) + math.pi) * ravg - u) > math.pi * ravg:
                        u += 2 * math.pi * ravg if u < math.pi * ravg else -2 * math.pi * ravg
                loop[self.uv].uv = (v + offset[0], u + offset[1])
        if smooth and caps:
            for f in faces:
                if abs(f.normal.dot(axis)) > 0.9:
                    for e in f.edges:
                        e.smooth = False
        return res["verts"]

    # ------------------------------------------------------------ 돌
    def rock(self, center, size, mat, seed=0, res=0.02, round_xy=0.05, round_z=0.016, outline=0.10, bump=0.010,
             freq=7.0, top_dome=0.004, chip=0.35, chip_depth=0.022, taper=0.12, rot=0.0, offset=None):
        """잡음으로 깎은 돌. center: Blender 좌표 중심, size: (x, y, z) 길이 (z가 위), rot: z축 회전.
        윗면은 평평하게 두고, 평면 윤곽과 옆면을 불규칙하게, 위쪽 모서리 몇 곳을 깨뜨린다.
        taper: 아래로 갈수록 좁아지는 정도 (땅에 묻힌 쪽)."""
        sx, sy, sz = size
        nx, ny, nz = (max(2, round(s / res)) for s in size)
        hs = Vector((sx / 2, sy / 2, sz / 2))
        rr = Vector((min(round_xy, hs.x * 0.95), min(round_xy, hs.y * 0.95), min(round_z, hs.z * 0.95)))
        inner = hs - rr
        sd = Vector((seed * 13.7 + 0.31, seed * 7.3 + 0.57, seed * 3.1 + 0.13))
        rng = random.Random(seed)
        chip_cut = 1 - chip * 2

        def make(i, j, k):
            p = Vector((i / nx * sx - hs.x, j / ny * sy - hs.y, k / nz * sz - hs.z))
            q = Vector(tuple(max(-inner[a], min(inner[a], p[a])) for a in range(3)))
            d = p - q
            dn = Vector((d.x / rr.x, d.y / rr.y, d.z / rr.z))
            if dn.length > 1e-9:
                dn.normalize()
                p = q + Vector((dn.x * rr.x, dn.y * rr.y, dn.z * rr.z))
                nrm = Vector((dn.x / rr.x, dn.y / rr.y, dn.z / rr.z)).normalized()
            else:
                nrm = Vector((0, 0, 1))
            ang = math.atan2(p.y / sy, p.x / sx)
            # 윤곽: 낮은 주파수로 크게 + 높은 주파수로 조금 (둥근 베개가 아니라 깎인 돌처럼)
            o = noise.noise(Vector((math.cos(ang) * 1.3, math.sin(ang) * 1.3, 0)) + sd)
            o += 0.35 * noise.noise(Vector((math.cos(ang) * 4.1, math.sin(ang) * 4.1, 0.5)) + sd)
            f = (1.0 + outline * o) * (1.0 - taper * (0.5 - (p.z + hs.z) / sz))
            p.x *= f
            p.y *= f
            top_w = max(0.0, nrm.z)
            p += nrm * (bump * (1 - 0.75 * top_w) * noise.fractal(p * freq + sd, 0.6, 2.2, 4))
            if nrm.z > 0.5:
                rx, ry = p.x / hs.x, p.y / hs.y
                p.z += top_dome * (1 - min(1.0, rx * rx + ry * ry)) + 0.0012 * noise.noise(p * 16 + sd)
            if nrm.z > 0.05 and abs(nrm.x) + abs(nrm.y) > 0.3:
                c = noise.noise(p * 9 + sd * 1.3)
                if c > chip_cut:
                    p -= nrm * (chip_depth * (c - chip_cut) / (1 - chip_cut))
            return p

        verts = {}

        def v(i, j, k):
            key = (i, j, k)
            if key not in verts:
                verts[key] = self.bm.verts.new(make(i, j, k))
            return verts[key]

        quads = []
        for i in range(nx):
            for j in range(ny):
                quads.append((v(i, j, nz), v(i + 1, j, nz), v(i + 1, j + 1, nz), v(i, j + 1, nz)))
                quads.append((v(i, j, 0), v(i, j + 1, 0), v(i + 1, j + 1, 0), v(i + 1, j, 0)))
        for j in range(ny):
            for k in range(nz):
                quads.append((v(nx, j, k), v(nx, j + 1, k), v(nx, j + 1, k + 1), v(nx, j, k + 1)))
                quads.append((v(0, j, k), v(0, j, k + 1), v(0, j + 1, k + 1), v(0, j + 1, k)))
        for i in range(nx):
            for k in range(nz):
                quads.append((v(i, ny, k), v(i, ny, k + 1), v(i + 1, ny, k + 1), v(i + 1, ny, k)))
                quads.append((v(i, 0, k), v(i + 1, 0, k), v(i + 1, 0, k + 1), v(i, 0, k + 1)))
        idx = self.slot(mat)
        made = []
        for q in quads:
            f = self.bm.faces.new(q)
            f.material_index = idx
            f.smooth = True
            made.append(f)
        m = Matrix.Translation(Vector(center)) @ Matrix.Rotation(rot, 4, "Z")
        bmesh.ops.transform(self.bm, matrix=m, verts=list(verts.values()))
        bmesh.ops.recalc_face_normals(self.bm, faces=made)
        self.regrain(made, None, offset or (rng.uniform(0, 7), rng.uniform(0, 7)))
        return list(verts.values()), made

    # ------------------------------------------------------------ 방석
    def pillow(self, matrix, size, mat, res=0.012, round_r=0.03, bulge=(0.006, 0.006, 0.014), dents=(),
               buttons=(), seed=0, wrinkle=0.0012, piping=None, offset=None):
        """둥근 방석. matrix: Blender 변환 (방석 가운데, 로컬 z가 두께 방향), size: 로컬 (x, y, z) 길이.
        bulge: 축마다 면 가운데가 부푼 정도. dents: 윗면(+z) 눌린 자국 [(u, v, 깊이, 반경)] (u, v는 -1~1).
        buttons: 윗면 단추 자리 [(u, v)] (오목하게 들어가고 작은 단추가 붙는다).
        piping: 위·아래 솔기를 따라 도는 관의 재질 이름 (None이면 없음)."""
        sx, sy, sz = size
        nx, ny, nz = (max(2, round(s / res)) for s in size)
        hs = Vector((sx / 2, sy / 2, sz / 2))
        rr = Vector(tuple(min(round_r, hs[a] * 0.95) for a in range(3)))
        inner = hs - rr
        sd = Vector((seed * 5.1 + 0.2, seed * 3.7 + 0.4, seed * 1.9 + 0.6))
        verts = {}

        def make(i, j, k):
            p = Vector((i / nx * sx - hs.x, j / ny * sy - hs.y, k / nz * sz - hs.z))
            q = Vector(tuple(max(-inner[a], min(inner[a], p[a])) for a in range(3)))
            d = p - q
            dn = Vector((d.x / rr.x, d.y / rr.y, d.z / rr.z))
            if dn.length > 1e-9:
                dn.normalize()
                p = q + Vector((dn.x * rr.x, dn.y * rr.y, dn.z * rr.z))
                nrm = Vector((dn.x / rr.x, dn.y / rr.y, dn.z / rr.z)).normalized()
            else:
                nrm = Vector((0, 0, 1))
            u, v, w = p.x / hs.x, p.y / hs.y, p.z / hs.z
            disp = (bulge[0] * abs(nrm.x) * (1 - v * v) * (1 - w * w)
                    + bulge[1] * abs(nrm.y) * (1 - u * u) * (1 - w * w)
                    + bulge[2] * abs(nrm.z) * (1 - u * u) * (1 - v * v))
            p += nrm * disp
            if nrm.z > 0.3:
                for du, dv, depth, rad in dents:
                    dd = ((u - du) * hs.x) ** 2 + ((v - dv) * hs.y) ** 2
                    p.z -= depth * math.exp(-dd / (rad * rad)) * nrm.z
                for bu, bv in buttons:
                    dd = ((u - bu) * hs.x) ** 2 + ((v - bv) * hs.y) ** 2
                    p.z -= 0.010 * math.exp(-dd / (0.028 ** 2)) * nrm.z
            p += nrm * (wrinkle * noise.noise(p * 38 + sd))
            return p

        def vv(i, j, k):
            key = (i, j, k)
            if key not in verts:
                verts[key] = self.bm.verts.new(make(i, j, k))
            return verts[key]

        quads = []
        for i in range(nx):
            for j in range(ny):
                quads.append((vv(i, j, nz), vv(i + 1, j, nz), vv(i + 1, j + 1, nz), vv(i, j + 1, nz)))
                quads.append((vv(i, j, 0), vv(i, j + 1, 0), vv(i + 1, j + 1, 0), vv(i + 1, j, 0)))
        for j in range(ny):
            for k in range(nz):
                quads.append((vv(nx, j, k), vv(nx, j + 1, k), vv(nx, j + 1, k + 1), vv(nx, j, k + 1)))
                quads.append((vv(0, j, k), vv(0, j, k + 1), vv(0, j + 1, k + 1), vv(0, j + 1, k)))
        for i in range(nx):
            for k in range(nz):
                quads.append((vv(i, ny, k), vv(i, ny, k + 1), vv(i + 1, ny, k + 1), vv(i + 1, ny, k)))
                quads.append((vv(i, 0, k), vv(i + 1, 0, k), vv(i + 1, 0, k + 1), vv(i, 0, k + 1)))
        idx = self.slot(mat)
        made = []
        for q in quads:
            f = self.bm.faces.new(q)
            f.material_index = idx
            f.smooth = True
            made.append(f)
        bmesh.ops.recalc_face_normals(self.bm, faces=made)
        self.regrain(made, None, offset)
        # 솔기 관: 윗면·아랫면 둘레 (모서리 둥근 사각형)
        pipes = []
        if piping:
            for zs in (1, -1):
                loop = []
                ins = rr.x * 0.35
                ax, ay = hs.x - ins, hs.y - ins
                cr = max(0.004, rr.x - ins)
                for cx, cy, a0 in ((ax - cr, ay - cr, 0), (-ax + cr, ay - cr, 90), (-ax + cr, -ay + cr, 180),
                                   (ax - cr, -ay + cr, 270)):
                    for k in range(7):
                        a = math.radians(a0 + 90 * k / 6)
                        loop.append(Vector((cx + cr * math.cos(a), cy + cr * math.sin(a),
                                            zs * (hs.z - rr.z * 0.35) + zs * bulge[2] * 0.05)))
                loop.append(loop[0].copy())
                rings, pf = self.tube(loop, 0.0035, piping, sides=6, caps=False, smooth=True)
                pipes += [v for r in rings for v in r]
        btn_verts = []
        for bu, bv in buttons:
            c = Vector((bu * hs.x, bv * hs.y, hs.z + bulge[2] * (1 - bu * bu) * (1 - bv * bv) - 0.010))
            rings, _ = self.lathe([(0.0, 0.0), (0.009, 0.0), (0.0095, 0.002), (0.007, 0.0045), (0.0, 0.005)],
                                  mat, base=c, axis=(0, 0, 1), segments=16)
            btn_verts += [v for r in rings for v in r]
        bmesh.ops.transform(self.bm, matrix=matrix, verts=list(verts.values()) + pipes + btn_verts)
        return made

    # ------------------------------------------------------------ 철물
    def bolt(self, center, normal, mat, d=0.016, washer=True, rot=None):
        """center: 부재 겉면 위 점, normal: 겉면 바깥 방향 (Blender). 와셔 + 육각 머리"""
        n = Vector(normal).normalized()
        c = Vector(center)
        if washer:
            self.cone(c - n * 0.0005, n, d * 1.15, d * 1.15, 0.003, mat, segments=20)
            c = c + n * 0.0025
        verts = self.cone(c - n * 0.0005, n, d * 0.92, d * 0.80, d * 0.62, mat, segments=6)
        ang = self.rng.uniform(0, math.pi / 3) if rot is None else rot
        bmesh.ops.rotate(self.bm, verts=verts, cent=c, matrix=Matrix.Rotation(ang, 3, n))

    def screw(self, center, normal, mat, d=0.0075):
        """접시 나사 머리 (겉면에서 0.6mm 솟음)"""
        n = Vector(normal).normalized()
        self.cone(Vector(center) - n * 0.0004, n, d / 2, d * 0.38, 0.0010, mat, segments=10)

    def dowel(self, center, normal, mat, d=0.016):
        """강철 핀 머리 (겉면과 거의 같은 높이)"""
        n = Vector(normal).normalized()
        self.cone(Vector(center) - n * 0.0006, n, d / 2, d / 2 * 0.95, 0.0016, mat, segments=16)

    # ------------------------------------------------------------ 마무리
    def finish(self, smooth=None):
        """smooth: None이면 면마다 준 값을 그대로, True/False면 모든 면에 적용"""
        bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=1e-6)
        if smooth is not None:
            for f in self.bm.faces:
                f.smooth = smooth
        me = bpy.data.meshes.new(self.name)
        self.bm.normal_update()
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(placeholder(m))
        return lib.new_object(self.name, me, self.col, self.parent)


# 자리 표시 재질 (모델링 확인용). 40_materials.py가 같은 이름의 노드 트리를 다시 만든다.
PLACEHOLDER_COLORS = {
    "M_charred": (0.025, 0.024, 0.023),
    "M_rafter": (0.42, 0.30, 0.19),
    "M_ceiling": (0.50, 0.38, 0.25),
    "M_deck": (0.30, 0.18, 0.10),
    "M_zinc": (0.10, 0.11, 0.115),
    "M_concrete": (0.30, 0.30, 0.29),
    "M_walnut": (0.16, 0.09, 0.05),
    "M_oak": (0.45, 0.32, 0.20),
    "M_cushion": (0.42, 0.36, 0.28),
    "M_brass": (0.60, 0.45, 0.20),
    "M_ceramic": (0.65, 0.62, 0.56),
    "M_book_a": (0.08, 0.14, 0.11),
    "M_book_b": (0.30, 0.10, 0.07),
    "M_paper": (0.80, 0.77, 0.70),
    "M_leather": (0.22, 0.12, 0.07),
    "M_steel_black": (0.02, 0.02, 0.02),
    "M_stainless": (0.45, 0.45, 0.44),
    "M_linen": (0.75, 0.70, 0.60),
    "M_cloth_cord": (0.06, 0.055, 0.05),
    "M_stone": (0.20, 0.20, 0.19),
    "M_bench": (0.33, 0.30, 0.26),
    "M_bark": (0.15, 0.09, 0.05),
    "M_endgrain": (0.45, 0.32, 0.20),
    "M_splitwood": (0.52, 0.40, 0.27),
    "M_leaf": (0.035, 0.085, 0.03),
    "M_vine": (0.13, 0.09, 0.06),
    "M_cord": (0.55, 0.45, 0.30),
    "M_lounge_leather": (0.32, 0.14, 0.06),
    "M_wool": (0.42, 0.38, 0.31),
    "M_glaze": (0.06, 0.06, 0.07),
    "M_bamboo": (0.55, 0.42, 0.24),
    "M_coffee": (0.05, 0.025, 0.012),
    "M_tea": (0.28, 0.14, 0.04),
    "M_felt": (0.07, 0.065, 0.06),
    "M_board": (0.03, 0.032, 0.034),
    "M_sketch": (0.85, 0.82, 0.75),
    "M_sticky_y": (0.85, 0.65, 0.12),
    "M_sticky_p": (0.85, 0.40, 0.45),
    "M_sticky_edge": (0.70, 0.52, 0.10),
    "M_sticky_p_edge": (0.70, 0.32, 0.36),
    "M_pencil": (0.03, 0.08, 0.05),
    "M_pencil_wood": (0.62, 0.42, 0.22),
    "M_graphite": (0.03, 0.03, 0.03),
    "M_eraser": (0.70, 0.30, 0.27),
    "M_hp_shell": (0.56, 0.52, 0.45),
    "M_hp_pad": (0.42, 0.38, 0.32),
    "M_hp_cloth": (0.05, 0.045, 0.04),
    # 11-26 화분·실내 소품 (plants.py, 27_room.py)
    "M_leaf_desk": (0.035, 0.085, 0.03),
    "M_terracotta": (0.45, 0.17, 0.08),
    "M_soil": (0.03, 0.02, 0.012),
    "M_stem": (0.10, 0.14, 0.05),
    "M_crate": (0.62, 0.50, 0.33),
    "M_lp_a": (0.27, 0.05, 0.03),
    "M_lp_b": (0.58, 0.32, 0.05),
    "M_lp_c": (0.03, 0.07, 0.10),
    "M_vinyl": (0.006, 0.006, 0.007),
    "M_book_c": (0.25, 0.19, 0.08),
    "M_book_d": (0.05, 0.065, 0.11),
    "M_coir": (0.32, 0.20, 0.08),
    "M_telescope": (0.12, 0.10, 0.09),
    "E_lamp": (1.0, 0.75, 0.45),
    "E_lamp_desk": (1.0, 0.75, 0.45),  # 책상 스탠드 전구 (앱이 펜던트와 따로 밝기를 정한다)
    "E_light": (1.0, 0.75, 0.45),
}
# 양면으로 그릴 재질 (얇은 잎). 나머지는 뒷면을 그리지 않는다 (glTF doubleSided = false)
DOUBLE_SIDED = {"M_leaf", "M_leaf_desk"}


def placeholder(name):
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        col = PLACEHOLDER_COLORS.get(name, (0.5, 0.5, 0.5))
        bsdf.inputs["Base Color"].default_value = (*col, 1)
        bsdf.inputs["Roughness"].default_value = 0.6
        if name.startswith("E_"):
            bsdf.inputs["Emission Color"].default_value = (*col, 1)
            bsdf.inputs["Emission Strength"].default_value = 6.0
        mat.diffuse_color = (*col, 1)
    mat.use_backface_culling = name not in DOUBLE_SIDED
    return mat


def deg(a):
    return math.radians(a)
