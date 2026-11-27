import { useThree } from "@react-three/fiber";
import { use, useEffect, useMemo } from "react";
import * as THREE from "three";
import { useLab } from "@/features/lab/store";
import { LIGHTNING, LIGHTNING_COLOR } from "../lightningUniforms";
import BAKE from "./bake.json";
import { SPECS, type Spec } from "./materialSpecs";
import { ktx2Loader } from "./useSceneGLTF";

// 장면 모델(Blender GLB)의 재질. GLB 재질 이름을 보고 여기서 만든 재질로 바꾼다.
// 11-26부터 조명·그림자·AO는 모두 구워 온다 (art/scripts 35~60, bake.json). 재질은 조명 계산이 없는 MeshBasicMaterial이다.
//   예전 Lambert·Phong + 실시간 점광원 그림자 대비 홈 GPU 약 8 -> 6ms (11-26 측정). 측정 기록: art/review/baseline/
// - 라이트맵 묶음: 라이트맵(TEXCOORD_1)에 AO × 조도(lab 기본값, 앱과 같은 식)가 들어 있다.
//   MeshBasic은 기본색 × 라이트맵 / π라서 예전 Lambert와 같은 모습이 된다.
//   재질은 scripts/optimize-models.mjs가 합쳐 둔 이름으로 온다: T_<텍스처>(색 텍스처), P_<그림>, M_flat(단색).
//   재질마다 다르던 색·tile·rot는 꼭짓점 색과 UV에 들어 있다. 노멀맵·정반사는 쓰지 않는다.
// - 꼭짓점 묶음 (화분 잎): 꼭짓점 색에 AO × 조도 × 잎 색이 들어 있다 (bake.json vertex의 scale).
// - 윤나는 것 (gloss: 유약·도자기·찻물·커피, G_<이름>): 라이트맵 확산광 + 실시간 정반사만 (11-27).
//   짙은 유약(#22262c)은 정반사가 없으면 검게만 보였다.
// - 실시간 (realtime: 지붕, 덩굴, 11-27): 굽지 않는다. 예전처럼 Lambert·Phong + 노멀맵, 잎은 잎 셰이더.
//   구우면 정반사·잎 투과·젖은 반짝임이 빠져 색이 너무 달라졌다. 꼭짓점 색에는 AO(× 잎 색)만 있다. 그림자는 원래부터 받지 않았다.
// 질감: Poly Haven 스캔 색 텍스처(KTX2)를 미터 단위 UV에 반복해 붙인다 (public/textures/scene).

const TEX = "/textures/scene";
type BakeInfo = { scale: number; gamma: number; res: number };
export type BakeGroup = "pavilion" | "vines" | "desk" | "room" | "outdoor";
const BAKED = BAKE as unknown as Partial<Record<BakeGroup, BakeInfo>> & {
  vertex?: Partial<Record<BakeGroup, Record<string, number>>>;
};
const LIGHTMAP_GROUPS = (["pavilion", "vines", "desk", "room", "outdoor"] as const).filter((g) => BAKED[g]?.scale);
// 번개 섬광: 앱 번개 점광원(위 10m, decay 0.3, 최대 6.5)이 위를 향한 면에 주는 조도 약 3.3의 절반(평균 n·l)을 / π로 더한다
const FLASH = 0.5;

const SETS_WITH_COLOR = new Set(Object.values(SPECS).flatMap((s) => (s.tex ? [s.tex] : [])));
const PRINT_SETS = new Set(Object.values(SPECS).flatMap((s) => (s.print ? [s.print] : [])));
const NORMAL_SETS = new Set(Object.values(SPECS).flatMap((s) => (s.realtime ? ([s.nor ?? s.tex].filter(Boolean) as string[]) : [])));

// 텍스처는 한 번만 읽는다 (모든 모델이 같은 Promise를 기다린다)
let texPromise: Promise<Map<string, THREE.Texture>> | null = null;
function loadTextures(gl: THREE.WebGLRenderer) {
  if (!texPromise) {
    const loader = ktx2Loader(gl);
    const jobs: Promise<[string, THREE.Texture]>[] = [];
    for (const id of SETS_WITH_COLOR) jobs.push(loader.loadAsync(`${TEX}/${id}_col.ktx2`).then((t) => [`${id}_col`, t]));
    for (const id of PRINT_SETS) jobs.push(loader.loadAsync(`${TEX}/${id}.ktx2`).then((t) => [`${id}_print`, t]));
    for (const id of NORMAL_SETS) jobs.push(loader.loadAsync(`${TEX}/${id}_nor.ktx2`).then((t) => [`${id}_nor`, t]));
    for (const g of LIGHTMAP_GROUPS) jobs.push(loader.loadAsync(`/textures/bake/${g}.ktx2`).then((t) => [`lm_${g}`, t]));
    texPromise = Promise.all(jobs).then((list) => new Map(list));
  }
  return texPromise;
}

// 반복·회전을 텍스처 변환으로 거는 텍스처 (실시간 재질). 라이트맵 묶음은 UV에 이미 들어 있다 (repeated)
function placed(src: THREE.Texture, spec: Spec, color = true) {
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

// ---------------------------------------------------------------- 구운 재질 (MeshBasic)
// 라이트맵은 (조도 / scale)^(1/gamma)로 담겨 있다 (55_compose.py). 셰이더에서 pow로 되돌린다.
// 번개 섬광과 갓 발광(리넨)을 더한다. 둘 다 픽셀마다 곱셈 몇 번이다
function bakedShader(m: THREE.MeshBasicMaterial, gamma: number | null, glow: THREE.Color | null) {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uFlash = LIGHTNING;
    shader.uniforms.uFlashColor = { value: LIGHTNING_COLOR };
    if (glow) shader.uniforms.uGlow = { value: glow };
    let f = shader.fragmentShader.replace(
      "void main() {",
      `uniform float uFlash;\nuniform vec3 uFlashColor;\n${glow ? "uniform vec3 uGlow;\n" : ""}void main() {`,
    );
    if (gamma)
      f = f.replace(
        "vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );",
        `vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );\n\t\tlightMapTexel.rgb = pow( lightMapTexel.rgb, vec3( ${gamma.toFixed(1)} ) );`,
      );
    f = f.replace(
      "vec3 outgoingLight = reflectedLight.indirectDiffuse;",
      `vec3 outgoingLight = reflectedLight.indirectDiffuse + diffuseColor.rgb * uFlashColor * ( uFlash * ${FLASH.toFixed(2)} )${glow ? " + uGlow" : ""};`,
    );
    shader.fragmentShader = f;
  };
  m.customProgramCacheKey = () => `baked|${gamma}|${!!glow}`;
}

// 반복 텍스처 (tile·rot는 UV에 들어 있다)
function repeated(src: THREE.Texture) {
  const t = src.clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

const lightmaps = new Map<string, THREE.Texture>();
function lightmapOf(group: BakeGroup, tex: Map<string, THREE.Texture>) {
  let t = lightmaps.get(group);
  if (!t) {
    t = tex.get(`lm_${group}`)!.clone();
    t.channel = 1; // TEXCOORD_1
    t.colorSpace = THREE.NoColorSpace;
    t.needsUpdate = true;
    lightmaps.set(group, t);
  }
  return t;
}

/** 라이트맵 재질: T_<텍스처>, P_<그림>, M_flat. colorScale: 꼭짓점 색을 1 이하로 담느라 나눈 값 (optimize-models.mjs) */
function buildLightmapped(name: string, group: BakeGroup, tex: Map<string, THREE.Texture>, colorScale: number) {
  const info = BAKED[group]!;
  const id = name.slice(2);
  const map = name.startsWith("T_") ? repeated(tex.get(`${id}_col`)!) : name.startsWith("P_") ? printed(tex.get(`${id}_print`)!) : null;
  const m = new THREE.MeshBasicMaterial({
    name,
    color: new THREE.Color(1, 1, 1).multiplyScalar(colorScale),
    map,
    lightMap: lightmapOf(group, tex),
    lightMapIntensity: info.scale,
    vertexColors: true,
  });
  // 등 빛이 비쳐 보이는 갓 (리넨): 같은 텍스처 세트를 쓰는 재질 중 lampGlow가 있으면 발광을 더한다
  const glow = name.startsWith("T_") && Object.values(SPECS).some((s) => s.tex === id && s.lampGlow) ? new THREE.Color(0, 0, 0) : null;
  if (glow) m.userData.glow = glow;
  bakedShader(m, info.gamma, glow);
  return m;
}

// ---------------------------------------------------------------- 라이트맵 + 실시간 정반사 (gloss)
// Phong에서 확산광은 라이트맵만 쓰고(하늘빛 빼고, 점광원은 정반사만), 정반사는 실시간 점광원·달로 계산한다.
// 하늘빛과 점광원 확산광은 이미 라이트맵에 들어 있어 그대로 두면 두 번 더해진다
const SPEC_ONLY = /* glsl */ `
uniform float uFlash;
uniform vec3 uFlashColor;
void RE_Direct_SpecOnly( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in BlinnPhongMaterial material, inout ReflectedLight reflectedLight ) {
  ReflectedLight tmp = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
  RE_Direct_BlinnPhong( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, tmp );
  reflectedLight.directSpecular += tmp.directSpecular;
}
#undef RE_Direct
#define RE_Direct RE_Direct_SpecOnly
`;

function buildGloss(name: string, group: BakeGroup, tex: Map<string, THREE.Texture>, colorScale: number) {
  const info = BAKED[group]!;
  const spec = SPECS[name.slice(2)];
  const m = new THREE.MeshPhongMaterial({
    name,
    color: new THREE.Color(1, 1, 1).multiplyScalar(colorScale),
    lightMap: lightmapOf(group, tex),
    lightMapIntensity: info.scale,
    vertexColors: true,
    shininess: spec.shininess ?? 30,
    specular: new THREE.Color(spec.specular ?? "#111111"),
  });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uFlash = LIGHTNING;
    shader.uniforms.uFlashColor = { value: LIGHTNING_COLOR };
    const begin = THREE.ShaderChunk.lights_fragment_begin.replace(
      "irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );",
      "",
    );
    const maps = THREE.ShaderChunk.lights_fragment_maps.replace(
      "vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );",
      `vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );\n\t\tlightMapTexel.rgb = pow( lightMapTexel.rgb, vec3( ${info.gamma.toFixed(1)} ) );`,
    );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <lights_phong_pars_fragment>", `#include <lights_phong_pars_fragment>\n${SPEC_ONLY}`)
      .replace("#include <lights_fragment_begin>", begin)
      .replace("#include <lights_fragment_maps>", maps)
      .replace(
        "vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance;",
        `vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance + diffuseColor.rgb * uFlashColor * ( uFlash * ${FLASH.toFixed(2)} );`,
      );
  };
  m.customProgramCacheKey = () => `gloss|${info.gamma}`;
  return m;
}

// ---------------------------------------------------------------- 실시간 조명 재질 (지붕, 덩굴)
function buildRealtime(name: string, spec: Spec, tex: Map<string, THREE.Texture>, vertexColors: boolean) {
  const map = spec.tex ? placed(tex.get(`${spec.tex}_col`)!, spec) : null;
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

/** 꼭짓점에 구운 재질 (화분 잎): 꼭짓점 색 = AO × 조도 × 잎 색 / scale */
function buildVertexLit(name: string, spec: Spec, tex: Map<string, THREE.Texture>, scale: number) {
  const m = new THREE.MeshBasicMaterial({
    name,
    color: new THREE.Color(spec.color).multiplyScalar(((spec.gain ?? 1) * scale) / Math.PI),
    map: spec.tex ? placed(tex.get(`${spec.tex}_col`)!, spec) : null,
    vertexColors: true,
    side: spec.double ? THREE.DoubleSide : THREE.FrontSide,
  });
  bakedShader(m, null, null);
  return m;
}

const cache = new Map<string, THREE.Material>();

// 실험실 "잎 셰이더"를 끄면 같은 색의 기본 Phong 사본으로 그린다
function applyLeafShader(leaves: [THREE.Mesh, THREE.Material][], on: boolean) {
  for (const [mesh, m] of leaves) mesh.material = on ? m : (m.userData.plain as THREE.Material);
}

/** GLB 장면의 재질을 바꾼다. 텍스처를 다 읽을 때까지 Suspense로 기다린다.
 *  등 색·세기를 따라 발광하는 갓(리넨)의 발광 색 목록을 돌려준다 (SceneModels.tsx useLampGlow가 고친다). */
export function useSceneMaterials(scene: THREE.Object3D, group: BakeGroup) {
  const gl = useThree((s) => s.gl);
  const tex = use(loadTextures(gl));
  const result = useMemo(() => {
    const lampDriven: { emissive: THREE.Color }[] = [];
    const leaves: [THREE.Mesh, THREE.Material][] = []; // 잎 셰이더를 끄고 켤 실시간 잎
    const vertexScale = BAKED.vertex?.[group] ?? {};
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const src = mesh.material as THREE.Material;
      const name = src.name;
      const uv1 = !!mesh.geometry.getAttribute("uv1");
      const vc = !!mesh.geometry.getAttribute("color");
      // 발광(E_*)은 SceneModels.tsx가 바꾼다
      let kind: "lightmap" | "gloss" | "vertex" | "realtime" | null = null;
      if (uv1 && /^(T_|P_|M_flat$)/.test(name)) kind = "lightmap";
      else if (uv1 && name.startsWith("G_")) kind = "gloss";
      else if (vertexScale[name]) kind = "vertex";
      else if (SPECS[name]?.realtime) kind = "realtime";
      if (!kind) {
        if (!name.startsWith("E_")) console.warn(`[scene] 굽지 않은 재질: ${group}/${name} (art/scripts 50~60을 다시 실행)`);
        return;
      }
      const colorScale = (src.userData.colorScale as number | undefined) ?? 1;
      const key = `${group}|${name}|${colorScale}|${vc}`;
      let m = cache.get(key);
      if (!m) {
        if (kind === "lightmap") m = buildLightmapped(name, group, tex, colorScale);
        else if (kind === "gloss") m = buildGloss(name, group, tex, colorScale);
        else if (kind === "vertex") m = buildVertexLit(name, SPECS[name], tex, vertexScale[name]);
        else m = buildRealtime(name, SPECS[name], tex, vc);
        cache.set(key, m);
      }
      mesh.material = m;
      if (m.userData.plain) leaves.push([mesh, m]);
      const glow = m.userData.glow as THREE.Color | undefined;
      if (glow && !lampDriven.some((d) => d.emissive === glow)) lampDriven.push({ emissive: glow });
    });
    return { lampDriven, leaves };
  }, [scene, tex, group]);
  const leafShader = useLab((s) => s.scene.leafShader);
  useEffect(() => {
    applyLeafShader(result.leaves, leafShader);
  }, [leafShader, result]);
  const leafTrans = useLab((s) => s.scene.leafTrans);
  const leafGlint = useLab((s) => s.scene.leafGlint);
  const leafTint = useLab((s) => s.scene.leafTint);
  useEffect(() => {
    LEAF_UNIFORMS.leafTrans.value = leafTrans;
    LEAF_UNIFORMS.leafGlint.value = leafGlint;
    LEAF_UNIFORMS.leafTransTint.value.set(leafTint);
  }, [leafTrans, leafGlint, leafTint]);
  return result.lampDriven;
}
