// 장면 모델 재질 표 (GLB 재질 이름 M_* -> 앱 재질). 앱(materials.ts)과 scripts/optimize-models.mjs가 같이 읽는다.
// node가 타입만 지우고 바로 읽을 수 있게 import 없이 데이터만 둔다.
// optimize-models.mjs는 라이트맵을 구운 메시에서 이 표를 보고 재질을 합친다:
//   색 텍스처(tex)가 있으면 T_<tex> 하나로 (tile·rot는 UV에, color·gain은 꼭짓점 색에), 그림(print)은 P_<print>,
//   나머지(단색, 노멀만 쓰던 것)는 M_flat 하나로 (색은 꼭짓점 색에). 라이트맵 재질은 노멀맵을 쓰지 않는다.
//   gloss 재질은 합치지 않고 G_<이름>으로 남긴다: 라이트맵 확산광 + 실시간 정반사 (11-27, 짙은 유약이 검게만 보였다).
//   realtime 재질은 굽지 않은 메시(지붕, 덩굴)에서 예전처럼 실시간 Lambert·Phong(+ 노멀맵, 잎 셰이더)으로 그린다.

export type Spec = {
  kind: "lambert" | "phong";
  color: string; // 텍스처에 곱하는 색 (sRGB). 선형으로는 더 작아지므로(#8c = 0.26) 텍스처가 있으면 흰색 가까이 두고 색조만 바꾼다
  tex?: string; // 색 텍스처 세트 (노멀도 같은 세트)
  nor?: string; // 노멀만 쓰는 세트 (색 텍스처 없이)
  tile?: number; // 텍스처 한 장이 덮는 길이 (m)
  rot?: boolean; // 결이 세로인 텍스처를 90° 돌린다 (UV U = 부재의 결 방향)
  normalScale?: number;
  shininess?: number;
  specular?: string;
  double?: boolean;
  lampGlow?: boolean; // 등 빛이 비쳐 보이는 갓 (리넨). 세기는 실험실 "갓 발광"
  gain?: number; // 어두운 스캔 텍스처를 밝힌다 (색에 곱하는 선형 배율, 1보다 클 수 있다)
  leaf?: boolean; // 잎 셰이더: 뒤에서 오는 빛이 비쳐 나오고 젖은 반짝임이 있다 (Phong에 덧붙인다)
  gloss?: boolean; // 라이트맵 위에 실시간 정반사를 더한다 (shininess, specular). 빛을 거의 반사로만 보여 주는 윤나는 것
  realtime?: boolean; // 굽지 않은 메시에서 실시간 조명으로 그린다. 노멀맵을 읽는다 (scripts/build-textures.mjs가 노멀을 만든다)
  print?: string; // 그림 텍스처 (TEX/{id}.ktx2). 반복·노멀 없이 UV 0~1을 그대로 쓴다 (스케치북 면, 포스트잇 낙서)
};

export const SPECS: Record<string, Spec> = {
  // 정자
  M_charred: { kind: "lambert", tex: "flamed_black_veneer", color: "#ffffff", gain: 1.9, tile: 1.2, normalScale: 1.4 },
  M_deck: { kind: "lambert", tex: "teak_veneer", color: "#a49c96", tile: 1.6 },
  M_ceiling: { kind: "lambert", tex: "oak_veneer_05", color: "#fff2dc", tile: 1.0 },
  M_rafter: { kind: "lambert", tex: "white_oak_veneer", color: "#fff2e2", tile: 1.0, rot: true },
  M_zinc: { kind: "phong", realtime: true, nor: "blue_metal_plate", color: "#5e6469", tile: 1.5, normalScale: 0.35, shininess: 38, specular: "#3c4146" },
  M_steel_black: { kind: "phong", color: "#1d1e20", shininess: 30, specular: "#222222" },
  M_stainless: { kind: "phong", color: "#8c8e90", shininess: 60, specular: "#5a5a5a" },
  M_stone: { kind: "phong", tex: "mossy_rock", color: "#e4e4dc", gain: 2.4, tile: 0.9, shininess: 28, specular: "#262626" },
  M_concrete: { kind: "lambert", tex: "brushed_concrete", color: "#e6e6e2", tile: 0.8 },
  // 실내
  M_walnut: { kind: "phong", tex: "walnut_veneer_02", color: "#a48c7e", tile: 1.2, shininess: 30, specular: "#161616" },
  M_oak: { kind: "lambert", tex: "white_oak_veneer", color: "#fff4e6", tile: 0.8, rot: true },
  M_cord: { kind: "lambert", nor: "hessian_230", color: "#b69c74", tile: 0.15 },
  M_lounge_leather: { kind: "phong", tex: "brown_leather", color: "#ffd6bc", tile: 0.5, shininess: 18, specular: "#1e1e1e" },
  M_leather: { kind: "phong", tex: "brown_leather", color: "#9a7866", tile: 0.3, shininess: 18, specular: "#1a1a1a" },
  M_wool: { kind: "lambert", nor: "hessian_230", color: "#bcae96", tile: 0.25, normalScale: 0.8 },
  M_linen: { kind: "lambert", tex: "rough_linen", color: "#ffffff", tile: 0.4, lampGlow: true },
  M_cloth_cord: { kind: "lambert", color: "#1b1917" },
  M_brass: { kind: "phong", color: "#a27a3e", shininess: 60, specular: "#7a5c2e" },
  M_ceramic: { kind: "phong", gloss: true, color: "#d9d3c7", shininess: 70, specular: "#303030" },
  M_glaze: { kind: "phong", gloss: true, color: "#22262c", shininess: 80, specular: "#444444" },
  M_coffee: { kind: "phong", gloss: true, color: "#1a0d06", shininess: 100, specular: "#505050" },
  M_tea: { kind: "phong", gloss: true, color: "#6a3a10", shininess: 100, specular: "#404040" },
  M_book_a: { kind: "lambert", nor: "book_pattern", color: "#2f4b3d", tile: 0.25 },
  M_book_b: { kind: "lambert", nor: "book_pattern", color: "#6c2b21", tile: 0.25 },
  M_paper: { kind: "lambert", color: "#e7e0d0" },
  M_bamboo: { kind: "lambert", color: "#b8955c" },
  // 책상 소품 (11-25). 그림은 아틀라스 한 장(desk_prints, scripts/build-desk-prints.mjs)이고 재질 색이 종이·포스트잇 색을 정한다
  M_felt: { kind: "lambert", nor: "hessian_230", color: "#4a4642", tile: 0.06, normalScale: 0.5 },
  M_board: { kind: "lambert", nor: "book_pattern", color: "#2b2d30", tile: 0.12 },
  M_sketch: { kind: "lambert", print: "desk_prints", color: "#f4efe4" },
  M_sticky_y: { kind: "lambert", print: "desk_prints", color: "#f4d35e" },
  M_sticky_p: { kind: "lambert", print: "desk_prints", color: "#f3a5b2" },
  M_sticky_edge: { kind: "lambert", color: "#d9b54d" },
  M_sticky_p_edge: { kind: "lambert", color: "#d98e9b" },
  M_pencil: { kind: "phong", color: "#2e4a3c", shininess: 45, specular: "#2a2a2a" },
  M_pencil_wood: { kind: "lambert", color: "#d8ae80" },
  M_graphite: { kind: "phong", color: "#2a2a2c", shininess: 60, specular: "#4a4a4a" },
  M_eraser: { kind: "lambert", color: "#d88c83" },
  M_hp_shell: { kind: "lambert", color: "#cfc6b8" },
  M_hp_pad: { kind: "phong", color: "#b8ad9c", shininess: 14, specular: "#181818" },
  M_hp_cloth: { kind: "lambert", color: "#3d3a37" },
  // 화분 (11-26, art/scripts/plants.py). 잎은 덩굴과 같은 M_leaf (꼭짓점 색에 잎마다 다른 초록)
  M_terracotta: { kind: "lambert", nor: "brushed_concrete", color: "#b5704f", tile: 0.25, normalScale: 0.6 },
  M_soil: { kind: "lambert", nor: "hessian_230", color: "#2b2119", tile: 0.08, normalScale: 0.8 },
  M_stem: { kind: "lambert", color: "#5c6b3c" },
  // 실내 소품 (11-26, art/scripts/27_room.py). 색은 처음 값이고 조명 단계에서 다듬는다
  M_crate: { kind: "lambert", tex: "white_oak_veneer", color: "#fff0d6", tile: 0.6, rot: true },
  M_lp_a: { kind: "lambert", color: "#8c3b2e" },
  M_lp_b: { kind: "lambert", color: "#c99a3c" },
  M_lp_c: { kind: "lambert", color: "#2f4a57" },
  M_vinyl: { kind: "phong", color: "#0d0d0f", shininess: 80, specular: "#3a3a3a" },
  M_book_c: { kind: "lambert", nor: "book_pattern", color: "#8a7650", tile: 0.25 },
  M_book_d: { kind: "lambert", nor: "book_pattern", color: "#3e4a5e", tile: 0.25 },
  M_coir: { kind: "lambert", nor: "hessian_230", color: "#9a7a4e", tile: 0.12, normalScale: 1.2 },
  // 망원경 (Sketchfab "Telescope" by Francesco Coldesina, CC BY 4.0). 모델의 기본색 텍스처 한 장(1K)을 UV 그대로 쓴다.
  //   금속·거칠기 맵은 쓰지 않고 Phong 정반사로 경통·쇠붙이의 윤기만 낸다 (scripts/build-telescope-texture.mjs)
  M_telescope: { kind: "phong", print: "telescope", color: "#ffffff", shininess: 40, specular: "#2a2a2a" },
  // 실외 (비를 맞는 것은 Phong으로 젖은 윤기)
  M_bench: { kind: "phong", tex: "teak_veneer", color: "#cac2b6", tile: 1.0, shininess: 24, specular: "#1c1c1c" },
  M_bark: { kind: "lambert", tex: "pine_bark", color: "#ffffff", tile: 0.6, rot: true },
  M_endgrain: { kind: "lambert", tex: "oak_veneer_05", color: "#f2dab4", tile: 0.3 },
  M_splitwood: { kind: "lambert", tex: "white_oak_veneer", color: "#fff0dc", tile: 0.6, rot: true },
  // 덩굴: 잎은 꼭짓점 색(잎마다 다른 초록 × AO)에 곱한다. 젖은 잎이라 정반사를 조금 준다
  M_leaf: { kind: "phong", realtime: true, color: "#d0d0d0", shininess: 36, specular: "#3a3a3a", double: true, leaf: true },
  // 책상 화분 잎 (11-26): 스탠드 전구에서 0.15~0.2m라 M_leaf 색이면 하얗게 뜬다 (받는 빛이 종이의 약 5배).
  //   기본색만 낮춘 같은 잎 셰이더. 따뜻한 스탠드 빛 아래라 연두빛이 돈다 (조명 단계에서 다듬는다)
  M_leaf_desk: { kind: "phong", color: "#6a6a6a", shininess: 36, specular: "#1e1e1e", double: true, leaf: true },
  M_vine: { kind: "lambert", realtime: true, tex: "pine_bark", color: "#b4a494", tile: 0.3, rot: true },
};
