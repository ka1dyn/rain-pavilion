# art: Blender 원본

정자, 덩굴, 실내 가구, 실외 소품을 Blender 4.4 스크립트로 만든다. 스크립트가 원본이고, `rain-pavilion.blend`는 그 결과를 저장한 작업 파일이다.
상세 모델이 들어가면 수십 MB가 되어서 `.blend`는 git에 넣지 않는다. 스크립트를 순서대로 실행하면 다시 만들어진다.

## 순서

| 스크립트 | 하는 일 |
|---|---|
| `fetch_textures.py` | Poly Haven(CC0)에서 2K 텍스처를 `art/textures/`에 받는다. 시스템 Python으로 실행 |
| `00_setup.py` | 단위, 컬렉션, 참고 지형과 맥북, 앱과 같은 카메라(홈·탐험·화면)와 조명, Cycles(Metal) 설정 |
| `10_pavilion.py` | 데크(액자식 둘레 판, 나사, 장선), 자연석 계단, 탄화목 틀(기둥, 보, 트러스 3개, 버팀대, 띠장, 살창), 서까래, V홈 천장 판, 징크 지붕, 강철 철물 |
| `15_vines.py` | 덩굴 3그루 (`vines.py`가 생장 계산). 기둥을 감고 올라 보·처마로 뻗고 덩굴손이 늘어진다. 홈·탐험 카메라의 금지 구역(제목 뒤, 맥북 둘레, 입구 가운데)에는 잎을 두지 않는다 |
| `20_desk.py` | 책상(얕은 서랍), 의자(종이끈 엮은 좌판, 앉는 쪽으로 오목한 등받이, 책상 오른쪽 끝에 비스듬히), 스탠드, 펜던트, 머그, 데스크 패드, 펼친 스케치북, 포스트잇, 헤드폰과 거치대, 스탠드 앞 화분(스킨답서스). 참고 맥북과 카메라를 새 책상 높이로 옮긴다. DESK 컬렉션(desk.glb, 홈 화면의 책상 세트) |
| `25_lounge.py` | 라운지 의자(가죽 방석, 팔걸이에 걸친 울 담요: 주름 넣은 단면으로 바로 만들고 방석 면에 붙인다)와 협탁(찻주전자, 찻잔, 엎어 둔 책). ROOM 컬렉션에 넣는다 |
| `27_room.py` | 실내 소품: 나무 상자 선반(LP·책·작은 화분), 망원경(`art/import/telescope_1k.glb`를 가져와 크기·방향을 맞추고 면을 줄인다), 입구 코이어 발매트. ROOM 컬렉션(room.glb, 탐험 화면) |
| `30_outdoor.py` | 자연석 디딤돌, 길가 정원등 2개, 벤치, 통나무와 쪼갠 장작 |
| `35_consolidate.py` | 베이크 준비 1: 모디파이어를 적용하고 `params.THINGS`대로 부품을 사물 하나에 오브젝트 하나로 합친다. 합치기 전에 face 속성 `bake_noshadow`(갓·전구·펜던트 줄, 빛을 가리지 않음)와 `bake_cap`(갓 직접광 상한)을 적는다 |
| `40_optimize.py` | 베이크 준비 2: 받침에 가려진 아랫면을 지우고 `params.DECIMATE` 표의 사물을 줄인다 (라이트맵 UV 전에 줄여야 UV가 깨지지 않는다) |
| `45_lightmap_uv.py` | 묶음마다 두 번째 UV `Lightmap`(TEXCOORD_1)을 아틀라스 한 장에 편다 (`params.LIGHTMAP`: 해상도, 사물별 넓이 배율). 발광 면은 넓이 0인 점으로 모은다 |
| `50_bake.py` | Cycles로 라이트맵 재료를 굽는다 (`art/bake/<묶음>/*.exr`): 월드 법선·위치·AO·face 플래그, 등마다 그림자 켬/끔 직접광(나누면 가림 비율). 조명 자체는 굽지 않는다. 묶음 하나에 수 분 |
| `55_compose.py` | 재료를 앱(three)과 같은 식(`bakelight.py`)과 lab 기본값(`params.BAKE_LIGHTS`)으로 합성해 `lightmap.png`((조도/scale)^(1/4))와 `src/features/scene/models/bake.json`(scale)을 쓴다. 값만 바꿀 때는 이것만 다시 돌린다 |
| `60_export.py` | 묶음별 GLB(`art/export/`), 사물별 GLB(`art/models/`), `layout.json`. 라이트맵 묶음은 UV1을 내보내고 꼭짓점 색이 없다. 덩굴과 잎은 같은 식의 조명(그림자는 등 쪽 광선)·AO·잎 색을 꼭짓점 색에 굽고 scale을 `bake.json` vertex에 적는다. `ONLY = {"desk"}`처럼 일부만 내보낼 수 있다 |
| `npm run textures:build` | 저장소 루트에서 실행. `art/textures/`의 스캔 텍스처를 KTX2(색 ETC1S 1K. 노멀맵은 베이크 뒤로 쓰지 않는다)로 바꿔 `public/textures/scene/`에 쓴다 |
| `node scripts/build-telescope-texture.mjs` | 저장소 루트에서 실행. 망원경 모델의 기본색 텍스처를 KTX2(ETC1S 1K)로 바꿔 `public/textures/scene/telescope.ktx2`에 쓴다 (앱 재질 M_telescope) |
| `npm run lightmaps:build` | 저장소 루트에서 실행. `art/bake/<묶음>/lightmap.png`를 KTX2(ETC1S, 선형)로 바꿔 `public/textures/bake/`에 쓴다 |
| `npm run models:optimize` | 저장소 루트에서 실행. 라이트맵 메시의 재질을 합치고(`T_<텍스처>`, `P_<그림>`, `M_flat`: 색은 꼭짓점 색, tile·rot는 UV0에. 표는 `src/features/scene/models/materialSpecs.ts`) 같은 재질끼리 메시를 합친 뒤(`PAV_roof`는 따로) meshopt로 압축해 `public/models/scene/`에 쓴다 |
| `90_review.py` | 확인용 렌더 (중립 조명 + 점토 재질 또는 자리 표시 색). 끝나면 장면 설정을 되돌린다. `OUT`, `SHOTS`, `MODE`, `SIZE`, `LIGHTS`를 globals로 준다. `LIGHTS="night"`는 앱 기본 밤 조명(스탠드 2.5, 펜던트 6, 갓은 그림자 없음, 펜던트 그림자 끔)으로 홈 화면 그림자를 미리 본다 |

- 00부터 60까지 이 순서로 한 번에 실행하면 처음부터 다시 만들어진다. 35부터는 씬을 바꾸므로(부품 합치기, 면 지우기) 그 전 상태가 필요하면 .blend를 따로 저장해 둔다.
- 조명은 앱에서 계산하지 않는다 (11-26 베이크). 장면 모델은 MeshBasic(결 텍스처 × 라이트맵 / π)이고, 라이트맵에 AO × 조도(lab 기본값)가 들어 있다. 조명 값을 바꾸려면 `params.BAKE_LIGHTS`를 고치고 55 -> `npm run lightmaps:build` (덩굴·잎은 60도)를 다시 돌린다. 덩굴 금지 구역은 홈 카메라를 쓰므로 00이 카메라를 새 맥북 높이에 둔다.
- 식물(`plants.py`: 스킨답서스)은 덩굴 잎 코드(`vines.leaf_template`, `vines.build_leaves`)로 잎을 만들고 점 속성 `leaf_data`를 붙인다. 60이 이 속성이 있는 메시마다 잎 색을 굽고, 이런 메시는 나누지 않는다.
- 홈 카메라는 정자 안 앞 오른쪽(약 0.70, 1.21, 높이 1.51)에 서서 책상을 본다. 소품을 놓으면 `lib.report_home_view()`로 홈 화면(가로세로비 2.0·2.4, 포인터 시차 ±5cm)에 걸리는지 확인한다. 카메라 앞쪽은 양옆이라도 화면 아래 경계보다 높으면 걸린다.
- 맞닿는 부재는 폭을 조금씩 다르게 둔다(평보 < 처마 보, ㅅ자보 < 평보). 같은 평면에서 겹치는 면은 화면에서 깜빡인다.
- `geo.py`의 자리 표시 재질은 뒷면을 그리지 않는다(glTF `doubleSided: false`). 양면은 잎(`M_leaf`)뿐이다.
- 재질은 Blender가 아니라 앱(`src/features/scene/models/materials.ts`)이 GLB 재질 이름을 보고 만든다. 재질 색·텍스처 표는 `materialSpecs.ts`. Blender는 UV(미터 단위), 라이트맵 UV와 라이트맵, 꼭짓점 색(덩굴·잎의 구운 조명)을 넘긴다.
- 치수와 자리는 모두 `params.py`에 있다. 좌표는 three.js 기준(Y가 위)으로 적고 `lib.V3()`로 Blender(Z가 위)로 바꾼다.
- 정자는 맥북 화면이 정면을 보도록 20° 돌아 있다. 맥북은 예전 자리(x, z, 회전)를 그대로 두고 높이만 새 책상에 맞췄다.
- 지형 높이는 `lib.Terrain`이 앱의 `terrain.ts`와 같은 식으로 계산한다. 실외 소품을 땅에 앉히는 데 쓴다.

Blender MCP에서 실행할 때:

```python
import sys, importlib
P = "<저장소>/art/scripts"
sys.path.insert(0, P)
import lib, geo, params, vines, plants
for m in (lib, params, geo, vines, plants):
    importlib.reload(m)
exec(compile(open(f"{P}/10_pavilion.py").read(), "10_pavilion.py", "exec"), {"__name__": "__main__"})
```

## 만들어지는 것 (git 제외)

| 경로 | 내용 |
|---|---|
| `art/textures/` | Poly Haven 원본 텍스처 (다시 받을 수 있다) |
| `art/import/` | 사이트에서 받은 모델 원본 (`telescope_1k.glb`) |
| `art/export/` | 최적화 전 GLB (묶음별) |
| `art/models/` | 사물별 GLB (월드 위치 그대로, 라이트맵 UV 포함) |
| `art/bake/` | 라이트맵 재료 EXR, 합성한 `lightmap.png`·`lightmap.exr` |

## 가져온 모델

| 모델 | 출처 | 라이선스 | 쓰는 곳 |
|---|---|---|---|
| Telescope (Francesco Coldesina) | [Sketchfab](https://sketchfab.com/3d-models/telescope-7220b6283360440fbbf8ccff08e25a7f) | CC BY 4.0 (출처 표시 필요) | 망원경 `ROOM_telescope`. 1k 텍스처판을 받아 `art/import/telescope_1k.glb`에 둔다 |

## 텍스처 출처

모두 [Poly Haven](https://polyhaven.com) CC0. 에셋 ID와 쓰는 곳은 `fetch_textures.py`의 `TEXTURES`에 있다.
