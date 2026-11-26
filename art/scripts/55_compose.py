"""라이트맵 합성. 50_bake.py가 구운 패스(art/bake/<묶음>/*.exr)를 앱(three)과 같은 식으로 합친다 (bakelight.py).

  lightmap = AO' × (하늘빛 + 달 + 펜던트·mix(1, 가림, 0.5) + 스탠드·가림)       값은 params.BAKE_LIGHTS (lab 기본값)
결과
  art/bake/<묶음>/lightmap.exr  선형 float (확인용)
  art/bake/<묶음>/lightmap.png  8bit, (값 / scale)^(1/GAMMA). scripts/build-lightmaps.mjs가 KTX2(선형)로 바꾼다
  src/features/scene/models/bake.json  묶음별 scale, gamma (앱이 pow(텍셀, gamma) × scale로 되돌린다)
그늘(약 0.0005)부터 갓 근처(약 30)까지 6만 배 차이라 8bit sRGB로는 그늘이 몇 단계밖에 남지 않는다. 4제곱근으로 담는다.
섬 밖 빈 곳은 가까운 값으로 채운다 (밉맵에서 이음매가 어둡게 번지지 않게).
"""

import json
import os

import bpy
import numpy as np

import bakelight as L
import lib
import params as P

ONLY = globals().get("ONLY")
GROUPS = {k: v for k, v in P.LIGHTMAP.items() if not ONLY or k in ONLY}
BAKE = os.path.join(lib.ART, "bake")
BAKE_JSON = os.path.join(lib.REPO, "src/features/scene/models/bake.json")
DILATE = 16  # 섬 밖으로 채우는 폭 (px)
GAMMA = 4.0  # 라이트맵 PNG 인코딩 지수
CLIP = 99.9  # scale: 덮인 텍셀 최댓값 채널의 백분위 (이보다 밝은 곳은 잘린다: 갓 안쪽, 전구 바로 옆)


def load(path):
    im = bpy.data.images.load(path, check_existing=False)
    w, h = im.size
    a = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(a)
    bpy.data.images.remove(im)
    return a.reshape(h, w, 4)


def visibility(d, name):
    on, off = load(os.path.join(d, f"{name}_on.exr"))[..., 0], load(os.path.join(d, f"{name}_off.exr"))[..., 0]
    return np.where(off > 1e-6, np.clip(on / np.maximum(off, 1e-6), 0, 1), 1.0).astype(np.float32)


def dilate(img, mask, steps):
    img, mask = img.copy(), mask.copy()
    for _ in range(steps):
        acc = np.zeros_like(img)
        cnt = np.zeros(mask.shape, np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            m = np.roll(mask, (dy, dx), (0, 1))
            acc += np.roll(img, (dy, dx), (0, 1)) * m[..., None]
            cnt += m
        grow = (~mask) & (cnt > 0)
        img[grow] = acc[grow] / cnt[grow][:, None]
        mask = mask | grow
    return img


def save(rgb, path, as_float):
    h, w, _ = rgb.shape
    im = bpy.data.images.new("LM_out", w, h, alpha=False, float_buffer=as_float)
    im.colorspace_settings.is_data = True
    px = np.ones((h, w, 4), np.float32)
    px[..., :3] = rgb
    im.pixels.foreach_set(px.ravel())
    im.filepath_raw = path
    im.file_format = "OPEN_EXR" if as_float else "PNG"
    im.save()
    bpy.data.images.remove(im)


def compose(col_name):
    d = os.path.join(BAKE, col_name.lower())
    nrm = load(os.path.join(d, "normal.exr"))[..., :3]
    mask = nrm.sum(-1) > 0
    n = nrm * 2 - 1
    n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6)
    p = load(os.path.join(d, "position.exr"))[..., :3]
    flags = load(os.path.join(d, "flags.exr"))
    cap = np.rint(flags[..., 1] * 2)
    ao = load(os.path.join(d, "ao.exr"))[..., 0]
    B = P.BAKE_LIGHTS
    e = L.hemi(n, B["hemi"]) + L.moon(n, B["moon"])
    for key, cap_id in (("pendant", 1), ("desk", 2)):
        cfg = B[key]
        pos = np.array(bpy.data.objects[cfg["lamp"]].matrix_world.translation, np.float32)
        e += L.lamp(p, n, pos, cfg, vis=visibility(d, f"vis_{key}"), cap_mask=cap == cap_id)
    e *= L.ao_curve(ao, B["ao"])[..., None]
    e[~mask] = 0
    e = dilate(e, mask, DILATE)
    scale = float(np.percentile(e[mask].max(-1), CLIP))
    scale = float(np.ceil(scale * 4) / 4)  # 0.25 단위로 올린다
    save(e, os.path.join(d, "lightmap.exr"), True)
    save(np.clip(e / scale, 0, 1) ** (1 / GAMMA), os.path.join(d, "lightmap.png"), False)
    clipped = float((e[mask].max(-1) > scale).mean())
    return scale, clipped


data = json.load(open(BAKE_JSON)) if os.path.exists(BAKE_JSON) else {}
data["_comment"] = "art/scripts/55_compose.py가 만든다. 조도 = pow(라이트맵 텍셀, gamma) × scale"
for col_name, cfg in GROUPS.items():
    scale, clipped = compose(col_name)
    data[col_name.lower()] = {"scale": scale, "gamma": GAMMA, "res": cfg["res"]}
    print(f"{col_name}: scale {scale}, 잘린 텍셀 {clipped * 100:.2f}%")
with open(BAKE_JSON, "w") as fp:
    json.dump(data, fp, indent=2, ensure_ascii=False)
    fp.write("\n")
