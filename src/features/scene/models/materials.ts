import { useThree } from "@react-three/fiber";
import { use, useEffect, useMemo } from "react";
import { useLab } from "@/features/lab/store";
import * as THREE from "three";
import { ktx2Loader } from "./useSceneGLTF";

// 장면 모델(Blender GLB)의 재질. GLB 재질 이름(M_*)을 보고 여기서 만든 재질로 바꾼다.
// 성능: 덩굴 측정에서 비용이 삼각형이 아니라 픽셀마다 도는 PBR(MeshStandardMaterial) 계산이었다.
//   그래서 PBR을 쓰지 않는다. 무광은 Lambert, 젖거나 윤이 나는 것만 Phong(값싼 정반사)으로 둔다.
// 질감: Poly Haven 스캔 텍스처(색 + 노멀, KTX2)를 미터 단위 UV에 반복해 붙인다 (public/textures/scene).
//   짧은 거리 AO는 Blender에서 꼭짓점 색에 구워 왔다 (60_export.py). vertexColors로 기본색에 곱해진다.
//   잎은 꼭짓점 색에 잎마다 다른 초록도 들어 있다.

const TEX = "/textures/scene";

type Spec = {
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
  print?: string; // 그림 텍스처 (TEX/{id}.ktx2). 반복·노멀 없이 UV 0~1을 그대로 쓴다 (스케치북 면, 포스트잇 낙서)
};

const SPECS: Record<string, Spec> = {
  // 정자
  M_charred: { kind: "lambert", tex: "flamed_black_veneer", color: "#ffffff", gain: 1.9, tile: 1.2, normalScale: 1.4 },
  M_deck: { kind: "lambert", tex: "teak_veneer", color: "#a49c96", tile: 1.6 },
  M_ceiling: { kind: "lambert", tex: "oak_veneer_05", color: "#fff2dc", tile: 1.0 },
  M_rafter: { kind: "lambert", tex: "white_oak_veneer", color: "#fff2e2", tile: 1.0, rot: true },
  M_zinc: { kind: "phong", nor: "blue_metal_plate", color: "#5e6469", tile: 1.5, normalScale: 0.35, shininess: 38, specular: "#3c4146" },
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
  M_ceramic: { kind: "phong", color: "#d9d3c7", shininess: 70, specular: "#303030" },
  M_glaze: { kind: "phong", color: "#22262c", shininess: 80, specular: "#444444" },
  M_coffee: { kind: "phong", color: "#1a0d06", shininess: 100, specular: "#505050" },
  M_tea: { kind: "phong", color: "#6a3a10", shininess: 100, specular: "#404040" },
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
  M_leaf: { kind: "phong", color: "#d0d0d0", shininess: 36, specular: "#3a3a3a", double: true, leaf: true },
  // 책상 화분 잎 (11-26): 스탠드 전구에서 0.15~0.2m라 M_leaf 색이면 하얗게 뜬다 (받는 빛이 종이의 약 5배).
  //   기본색만 낮춘 같은 잎 셰이더. 따뜻한 스탠드 빛 아래라 연두빛이 돈다 (조명 단계에서 다듬는다)
  M_leaf_desk: { kind: "phong", color: "#6a6a6a", shininess: 36, specular: "#1e1e1e", double: true, leaf: true },
  M_vine: { kind: "lambert", tex: "pine_bark", color: "#b4a494", tile: 0.3, rot: true },
};

const SETS_WITH_COLOR = new Set(Object.values(SPECS).flatMap((s) => (s.tex ? [s.tex] : [])));
const NORMAL_SETS = new Set(Object.values(SPECS).flatMap((s) => [s.tex, s.nor].filter(Boolean) as string[]));
const PRINT_SETS = new Set(Object.values(SPECS).flatMap((s) => (s.print ? [s.print] : [])));

// 텍스처는 한 번만 읽는다 (모든 모델이 같은 Promise를 기다린다)
let texPromise: Promise<Map<string, THREE.Texture>> | null = null;
function loadTextures(gl: THREE.WebGLRenderer) {
  if (!texPromise) {
    const loader = ktx2Loader(gl);
    const jobs: Promise<[string, THREE.Texture]>[] = [];
    for (const id of SETS_WITH_COLOR) jobs.push(loader.loadAsync(`${TEX}/${id}_col.ktx2`).then((t) => [`${id}_col`, t]));
    for (const id of NORMAL_SETS) jobs.push(loader.loadAsync(`${TEX}/${id}_nor.ktx2`).then((t) => [`${id}_nor`, t]));
    for (const id of PRINT_SETS) jobs.push(loader.loadAsync(`${TEX}/${id}.ktx2`).then((t) => [`${id}_print`, t]));
    texPromise = Promise.all(jobs).then((list) => new Map(list));
  }
  return texPromise;
}

function placed(src: THREE.Texture, spec: Spec, color: boolean) {
  // 같은 이미지를 재질마다 다른 반복·회전으로 쓴다 (GPU 텍스처는 공유된다)
  const t = src.clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  const k = 1 / (spec.tile ?? 1);
  t.repeat.set(k, k);
  if (spec.rot) t.rotation = Math.PI / 2;
  t.anisotropy = 4;
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

// 그림 텍스처: 아틀라스의 한 자리를 UV 0~1로 그대로 붙인다. 비스듬히 보는 종이라 비등방 필터를 높게 둔다
function printed(src: THREE.Texture) {
  const t = src.clone();
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 8;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

function build(name: string, spec: Spec, tex: Map<string, THREE.Texture>, vertexColors: boolean) {
  const map = spec.print
    ? printed(tex.get(`${spec.print}_print`)!)
    : spec.tex
      ? placed(tex.get(`${spec.tex}_col`)!, spec, true)
      : null;
  const norId = spec.nor ?? spec.tex;
  const normalMap = norId ? placed(tex.get(`${norId}_nor`)!, spec, false) : null;
  const common = {
    name,
    color: new THREE.Color(spec.color).multiplyScalar(spec.gain ?? 1),
    map,
    normalMap,
    normalScale: new THREE.Vector2(spec.normalScale ?? 1, spec.normalScale ?? 1),
    vertexColors,
    side: spec.double ? THREE.DoubleSide : THREE.FrontSide,
  };
  const m =
    spec.kind === "phong"
      ? new THREE.MeshPhongMaterial({ ...common, shininess: spec.shininess ?? 30, specular: new THREE.Color(spec.specular ?? "#111111") })
      : new THREE.MeshLambertMaterial(common);
  if (spec.lampGlow) m.userData.lampGlow = true;
  if (spec.leaf && m instanceof THREE.MeshPhongMaterial) {
    // 실험실에서 잎 셰이더를 끄면 이 기본 Phong 사본으로 그린다 (모습·전력 비교용)
    m.userData.plain = m.clone();
    makeLeaf(m);
  }
  return m;
}

// 잎 셰이더. Phong의 직접광 함수(RE_Direct)를 감싸 빛마다 두 가지를 더한다.
//   투과: 얇은 잎은 뒷면에 닿은 빛이 앞으로 비쳐 나온다. 양면 재질이라 법선이 늘 카메라 쪽을 향하므로
//     빛이 법선 반대편에 있으면 잎 뒤에서 오는 빛이다. 빛을 마주 볼수록(역광) 더 밝고 노랗게.
//     정자 안 펜던트가 바깥쪽 잎을 뒤에서, 달이 반대편 잎을 뒤에서 비춘다.
//   젖은 반짝임: 넓은 Phong 정반사 위에 아주 좁은 정반사를 하나 더 둔다 (빗물 막의 날카로운 하이라이트).
// 픽셀마다 빛 하나에 내적 몇 번과 pow 하나라 PBR보다 훨씬 싸다. 세기는 실험실 슬라이더가 uniform으로 바꾼다.
export const LEAF_UNIFORMS = {
  leafTrans: { value: 0.8 },
  leafGlint: { value: 0.5 },
  leafTransTint: { value: new THREE.Color("#e4ff7a") }, // 비쳐 나온 빛의 색조 (엽록소 너머 노란 초록). 실험실 "잎 투과 색"
};

const LEAF_LIGHT = /* glsl */ `
uniform float leafTrans;
uniform float leafGlint;
uniform vec3 leafTransTint;

void RE_Direct_Leaf( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in BlinnPhongMaterial material, inout ReflectedLight reflectedLight ) {
  RE_Direct_BlinnPhong( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  float NL = dot( geometryNormal, directLight.direction );
  // 투과: 뒤에서 오는 빛. 역광(빛을 마주 봄)일 때 앞으로 흩어지는 빛을 더한다
  float back = saturate( -NL );
  float facing = saturate( dot( geometryViewDir, -directLight.direction ) );
  float through = back * ( 0.4 + 0.6 * facing * facing );
  reflectedLight.directDiffuse += directLight.color * through * leafTrans * BRDF_Lambert( material.diffuseColor * leafTransTint );
  // 젖은 반짝임: shininess 400의 정규화된 Blinn-Phong ( (n/2 + 1) / PI / 4 = 16 )
  vec3 H = normalize( directLight.direction + geometryViewDir );
  float NH = saturate( dot( geometryNormal, H ) );
  reflectedLight.directSpecular += directLight.color * ( saturate( NL ) * leafGlint * 16.0 * pow( NH, 400.0 ) );
}
#undef RE_Direct
#define RE_Direct RE_Direct_Leaf
`;

function makeLeaf(m: THREE.MeshPhongMaterial) {
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, LEAF_UNIFORMS);
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <lights_phong_pars_fragment>",
      `#include <lights_phong_pars_fragment>\n${LEAF_LIGHT}`,
    );
  };
  m.customProgramCacheKey = () => "leaf";
}

// 갓·받침(광원 바로 옆) 메시. 점광원은 거리 제곱으로 줄어서 몇 cm 옆의 면은 수백 배 밝아지고
// 갓 안쪽이 하얗게 탄다. 이 메시들만 빛마다 받는 직접광을 상한으로 자른다.
// 등이 정자·책상을 비추는 세기는 그대로라 "등은 밝게, 갓은 은은하게"가 된다.
//   pendant: 펜던트 리넨 갓·받침 (실험실 "펜던트 갓 직접광 상한")
//   desk: 책상 스탠드 갓 (실험실 "스탠드 갓 직접광 상한"). 갓 안쪽이 하얗게 타면 전구 모양이 묻힌다.
//     바깥면은 스탠드 빛을 받지 않고 펜던트 빛(약 10 이하)만 받아서, 상한을 높게 두면 바깥 모습은 그대로다
const CAPPED_MESHES = new Map<string, "pendant" | "desk">([
  ["DESK_pendant", "pendant"],
  ["DESK_pendant_metal", "pendant"],
  ["DESK_lamp_shade", "desk"],
]);
export const LAMP_CAP = {
  pendant: { value: 8 },
  desk: { value: 30 },
};

const capLight = (fn: string, struct: string) => /* glsl */ `
uniform float lampLightCap;
void RE_Direct_Capped( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ${struct} material, inout ReflectedLight reflectedLight ) {
  IncidentLight l = directLight;
  float peak = max( l.color.r, max( l.color.g, l.color.b ) );
  l.color *= min( 1.0, lampLightCap / max( peak, 1e-4 ) );
  ${fn}( l, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
}
#undef RE_Direct
#define RE_Direct RE_Direct_Capped
`;

function makeCapped(m: THREE.MeshLambertMaterial | THREE.MeshPhongMaterial, group: "pendant" | "desk") {
  const phong = m instanceof THREE.MeshPhongMaterial;
  const chunk = phong ? "lights_phong_pars_fragment" : "lights_lambert_pars_fragment";
  const code = phong ? capLight("RE_Direct_BlinnPhong", "BlinnPhongMaterial") : capLight("RE_Direct_Lambert", "LambertMaterial");
  m.onBeforeCompile = (shader) => {
    shader.uniforms.lampLightCap = LAMP_CAP[group]; // 프로그램은 같고 uniform만 묶음마다 다르다
    shader.fragmentShader = shader.fragmentShader.replace(`#include <${chunk}>`, `#include <${chunk}>\n${code}`);
  };
  m.customProgramCacheKey = () => "lampcap";
}

const cache = new Map<string, THREE.Material>();

// 실험실 비교용: 같은 텍스처·색·꼭짓점 AO를 쓰는 MeshStandardMaterial 사본 (조명 모델만 다르다)
const pbrCopies = new Map<THREE.Material, THREE.MeshStandardMaterial>();
function toStandard(m: THREE.Material) {
  let s = pbrCopies.get(m);
  if (!s) {
    const src = m as THREE.MeshLambertMaterial | THREE.MeshPhongMaterial;
    s = new THREE.MeshStandardMaterial({
      name: src.name,
      color: src.color,
      map: src.map,
      normalMap: src.normalMap,
      normalScale: src.normalScale,
      vertexColors: src.vertexColors,
      side: src.side,
      roughness: src instanceof THREE.MeshPhongMaterial ? 0.4 : 0.85,
      metalness: 0,
    });
    s.emissive = src.emissive; // 리넨 갓의 등 빛을 같이 따라가게 같은 Color를 쓴다
    pbrCopies.set(m, s);
  }
  return s;
}

function applyVariant(pairs: [THREE.Mesh, THREE.Material][], pbr: boolean, leaf: boolean) {
  for (const [mesh, m] of pairs) {
    const plain = m.userData.plain as THREE.Material | undefined;
    mesh.material = pbr ? toStandard(m) : !leaf && plain ? plain : m;
  }
}

/** GLB 장면의 M_* 재질을 바꾼다. 텍스처를 다 읽을 때까지 Suspense로 기다린다. 등 빛을 받는 재질 목록을 돌려준다.
 *  실험실 "모델 재질 PBR 비교"를 켜면 같은 텍스처의 MeshStandardMaterial로 바꿔 그린다. */
export function useSceneMaterials(scene: THREE.Object3D) {
  const gl = useThree((s) => s.gl);
  const tex = use(loadTextures(gl));
  const result = useMemo(() => {
    const lampDriven: THREE.MeshLambertMaterial[] = [];
    const pairs: [THREE.Mesh, THREE.Material][] = [];
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const src = mesh.material as THREE.Material;
      const spec = SPECS[src.name];
      if (!spec) return;
      const vc = !!mesh.geometry.getAttribute("color");
      // 재질이 둘 이상인 메시는 three가 DESK_lamp_1, DESK_lamp_2처럼 나눠 만든다 -> 끝 번호를 떼고 본다
      const capped = CAPPED_MESHES.get(mesh.name) ?? CAPPED_MESHES.get(mesh.name.replace(/_\d+$/, ""));
      const key = `${src.name}|${vc}|${capped ?? ""}`;
      let m = cache.get(key);
      if (!m) {
        m = build(src.name, spec, tex, vc);
        if (capped) makeCapped(m as THREE.MeshLambertMaterial | THREE.MeshPhongMaterial, capped);
        cache.set(key, m);
      }
      mesh.material = m;
      pairs.push([mesh, m]);
      if (m.userData.lampGlow && !lampDriven.includes(m as THREE.MeshLambertMaterial))
        lampDriven.push(m as THREE.MeshLambertMaterial);
    });
    return { lampDriven, pairs };
  }, [scene, tex]);
  const pbr = useLab((s) => s.pbrModels);
  const leaf = useLab((s) => s.scene.leafShader);
  useEffect(() => applyVariant(result.pairs, pbr, leaf), [pbr, leaf, result]);
  const leafTrans = useLab((s) => s.scene.leafTrans);
  const leafGlint = useLab((s) => s.scene.leafGlint);
  const leafTint = useLab((s) => s.scene.leafTint);
  const lampLightCap = useLab((s) => s.scene.lampLightCap);
  const deskLightCap = useLab((s) => s.scene.deskLightCap);
  useEffect(() => {
    LAMP_CAP.pendant.value = lampLightCap;
    LAMP_CAP.desk.value = deskLightCap;
  }, [lampLightCap, deskLightCap]);
  useEffect(() => {
    LEAF_UNIFORMS.leafTrans.value = leafTrans;
    LEAF_UNIFORMS.leafGlint.value = leafGlint;
    LEAF_UNIFORMS.leafTransTint.value.set(leafTint);
  }, [leafTrans, leafGlint, leafTint]);
  return result.lampDriven;
}
