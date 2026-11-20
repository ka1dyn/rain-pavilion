"""Poly Haven(CC0)에서 재질 텍스처를 내려받는다.

    python3 -I art/scripts/fetch_textures.py

art/textures/<에셋 ID>/ 아래에 2K JPG로 받는다. 이미 있는 파일은 건너뛴다.
art/textures/는 git에 넣지 않는다 (다시 받을 수 있으므로). 출처는 art/README.md.
"""

import json
import pathlib
import subprocess

ROOT = pathlib.Path(__file__).resolve().parents[1] / "textures"
RES = "2k"
UA = "texture-fetch/1.0"

# 에셋 ID: 받을 맵. Diffuse·nor_gl·Rough는 기본, 형상까지 굴곡을 줄 것만 Displacement를 더 받는다.
BASE = ["Diffuse", "nor_gl", "Rough"]
TEXTURES = {
    "flamed_black_veneer": BASE,  # 겉 기둥·보·살창: 탄화목
    "hinoki_planks": BASE,  # 천장 판
    "white_oak_veneer": BASE,  # 서까래
    "teak_veneer": BASE,  # 데크 판
    "walnut_veneer_02": BASE,  # 책상
    "oak_veneer_05": BASE,  # 의자
    "blue_metal_plate": BASE,  # 징크 지붕 (색은 바꿔 쓴다)
    "mossy_rock": BASE + ["Displacement"],  # 디딤돌 이끼
    "rock_surface": BASE + ["Displacement"],  # 디딤돌
    "brushed_concrete": BASE,  # 주춧돌
    "rough_concrete": BASE,  # 정원등
    "pine_bark": BASE + ["Displacement"],  # 장작 껍질
    "rough_linen": BASE,  # 펜던트 갓
    "hessian_230": BASE,  # 의자 방석
    "stretch_poplin": BASE,  # 우산 천
    "book_pattern": ["col1", "col2", "nor_gl", "Rough"],  # 책 표지 (색이 두 가지)
    "brown_leather": BASE,  # 노트 표지
}


# 시스템 curl을 쓴다 (python.org 빌드는 인증서 묶음이 없어 urllib가 HTTPS에서 실패한다)
def curl(url, dest=None):
    args = ["curl", "-sfL", "-A", UA, url]
    if dest:
        args += ["-o", str(dest)]
    return subprocess.run(args, check=True, capture_output=not dest).stdout


def get_json(url):
    return json.loads(curl(url))


def main():
    total = 0
    for asset, maps in TEXTURES.items():
        files = get_json(f"https://api.polyhaven.com/files/{asset}")
        out = ROOT / asset
        out.mkdir(parents=True, exist_ok=True)
        for m in maps:
            entry = files.get(m, {}).get(RES, {}).get("jpg")
            if not entry:
                print(f"  {asset}: {m} 없음, 건너뜀")
                continue
            url = entry["url"]
            dest = out / url.rsplit("/", 1)[-1]
            if dest.exists() and dest.stat().st_size == entry["size"]:
                continue
            curl(url, dest)
            total += entry["size"]
            print(f"  {dest.relative_to(ROOT)} {entry['size'] / 1e6:.1f}MB")
    print(f"받은 양 {total / 1e6:.0f}MB")


if __name__ == "__main__":
    main()
