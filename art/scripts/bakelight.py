"""앱(three)과 같은 식으로 조도(irradiance)를 계산한다. 55_compose.py(라이트맵)와 60_export.py(잎 꼭짓점 색)가 쓴다.

three r181 Lambert: 나가는 빛 = 기본색 × 꼭짓점 AO × E / π
  E = 하늘빛 mix(ground, sky, 0.5·n_up + 0.5)·세기
    + 달 색·세기·max(n·l, 0)                              (그림자 없음)
    + 등 색·세기·감쇠(d)·max(n·l, 0)·mix(1, 가림, 그림자 진하기)
  감쇠(d) = 1 / max(d^decay, 0.01) · saturate(1 - (d/distance)^4)^2   (getDistanceAttenuation)
  갓 상한 면(bake_cap): 빛마다 색·세기·감쇠를 cap/최댓값 이하로 자른다 (materials.ts CAPPED_MESHES)
MeshBasic + lightMap은 기본색 × lightMap × lightMapIntensity / π 이므로, 라이트맵에 AO × E를 담으면 같은 모습이 된다.
좌표는 모두 Blender(Z가 위)로 계산한다.
"""

import math

import numpy as np


def srgb(hex_color):
    """sRGB hex -> 선형 RGB (three Color.set과 같다)"""
    h = hex_color.lstrip("#")
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], dtype=np.float32)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(np.float32)


def moon_dir(az_deg, el_deg):
    """앱 setMoonDir (three 좌표) -> Blender 좌표의 빛 쪽 방향"""
    az, el = math.radians(az_deg), math.radians(el_deg)
    x, y, z = math.cos(el) * math.cos(az), math.sin(el), math.cos(el) * math.sin(az)
    return np.array([x, -z, y], dtype=np.float32)


def attenuation(d, distance, decay):
    f = 1.0 / np.maximum(d ** decay, 0.01)
    if distance > 0:
        f *= np.clip(1.0 - (d / distance) ** 4, 0, 1) ** 2
    return f


def ao_curve(ao, cfg):
    return cfg["floor"] + (1 - cfg["floor"]) * np.clip(ao, 0, 1) ** cfg["gamma"]


def hemi(n, cfg, two_sided=False):
    sky, ground = srgb(cfg["sky"]), srgb(cfg["ground"])
    if two_sided:  # 양면 잎: 앞뒤 평균
        return np.broadcast_to((sky + ground) / 2 * cfg["intensity"], n.shape).copy()
    w = (0.5 * n[..., 2:3] + 0.5)
    return (ground * (1 - w) + sky * w) * cfg["intensity"]


def moon(n, cfg, two_sided=False):
    ndl = n @ moon_dir(cfg["az"], cfg["el"])
    ndl = np.abs(ndl) if two_sided else np.maximum(ndl, 0)
    return ndl[..., None] * srgb(cfg["color"]) * cfg["intensity"]


def lamp(p, n, pos, cfg, vis=None, cap_mask=None, two_sided=False):
    """점광원 하나. vis: 그림자 가림 비율(1 = 다 받음), cap_mask: 상한을 적용할 자리(bool)"""
    v = np.asarray(pos, dtype=np.float32) - p
    d = np.linalg.norm(v, axis=-1)
    l = v / np.maximum(d, 1e-6)[..., None]
    c = srgb(cfg["color"]) * cfg["intensity"] * attenuation(d, cfg["distance"], cfg["decay"])[..., None]
    if cap_mask is not None:
        peak = c.max(-1)
        k = np.minimum(1.0, cfg["cap"] / np.maximum(peak, 1e-4))
        c = np.where(cap_mask[..., None], c * k[..., None], c)
    ndl = (n * l).sum(-1)
    ndl = np.abs(ndl) if two_sided else np.maximum(ndl, 0)
    e = c * ndl[..., None]
    if vis is not None:
        e *= (1 - cfg["shadow"] + cfg["shadow"] * vis)[..., None]
    return e
