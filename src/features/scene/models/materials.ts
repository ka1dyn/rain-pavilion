import { useThree } from "@react-three/fiber";
import { use, useEffect, useMemo } from "react";
import { useLab } from "@/features/lab/store";
import * as THREE from "three";
import { LIGHTNING, LIGHTNING_COLOR } from "../lightningUniforms";
import BAKE from "./bake.json";
import { SPECS, type Spec } from "./materialSpecs";
import { ktx2Loader } from "./useSceneGLTF";

// 장면 모델(Blender GLB)의 재질. GLB 재질 이름(M_*)을 보고 여기서 만든 재질로 바꾼다.
// 성능: 덩굴 측정에서 비용이 삼각형이 아니라 픽셀마다 도는 PBR(MeshStandardMaterial) 계산이었다.
//   그래서 PBR을 쓰지 않는다. 무광은 Lambert, 젖거나 윤이 나는 것만 Phong(값싼 정반사)으로 둔다.
// 질감: Poly Haven 스캔 텍스처(색 + 노멀, KTX2)를 미터 단위 UV에 반복해 붙인다 (public/textures/scene).
//   짧은 거리 AO는 Blender에서 꼭짓점 색에 구워 왔다 (60_export.py). vertexColors로 기본색에 곱해진다.
//   잎은 꼭짓점 색에 잎마다 다른 초록도 들어 있다.
// 조명을 구운 묶음 (11-26, art/scripts 35~60, bake.json): 조명 계산 없는 MeshBasicMaterial.
//   라이트맵(TEXCOORD_1)에 AO × 조도가 들어 있다. 기본색 × 라이트맵 / π라서 Lambert와 같은 모습이 된다.
//   재질은 scripts/optimize-models.mjs가 합쳐 둔 이름으로 온다: T_<텍스처>(색 텍스처), P_<그림>, M_flat(단색).
//   재질마다 다르던 색·tile·rot는 꼭짓점 색과 UV에 들어 있다. 노멀맵·정반사는 쓰지 않는다.
//   잎·덩굴(꼭짓점에 구운 묶음 재질)은 꼭짓점 색에 AO × 조도 × 잎 색이 들어 있다 (bake.json vertex의 scale).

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
    for (const g of LIGHTMAP_GROUPS) jobs.push(loader.loadAsync(`/textures/bake/${g}.ktx2`).then((t) => [`lm_${g}`, t]));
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

/** 꼭짓점에 구운 재질 (잎·덩굴): 꼭짓점 색 = AO × 조도 × 잎 색 / scale */
function buildVertexLit(name: string, spec: Spec, tex: Map<string, THREE.Texture>, scale: number) {
  const m = new THREE.MeshBasicMaterial({
    name,
    color: new THREE.Color(spec.color).multiplyScalar(((spec.gain ?? 1) * scale) / Math.PI),
    map: spec.tex ? placed(tex.get(`${spec.tex}_col`)!, spec, true) : null,
    vertexColors: true,
    side: spec.double ? THREE.DoubleSide : THREE.FrontSide,
  });
  bakedShader(m, null, null);
  return m;
}

// ---------------------------------------------------------------- 실시간 조명 재질 (굽지 않은 묶음)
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
export function useSceneMaterials(scene: THREE.Object3D, group: BakeGroup) {
  const gl = useThree((s) => s.gl);
  const tex = use(loadTextures(gl));
  const result = useMemo(() => {
    // 등 색·세기를 따라 발광하는 갓. 실시간 재질은 emissive, 구운 재질은 uGlow (같은 Color를 고친다)
    const lampDriven: { emissive: THREE.Color }[] = [];
    const pairs: [THREE.Mesh, THREE.Material][] = [];
    const vertexScale = BAKED.vertex?.[group] ?? {};
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const src = mesh.material as THREE.Material;
      // 구운 묶음: 라이트맵 재질(T_, P_, M_flat) 또는 꼭짓점에 구운 재질
      const lightmapped = mesh.geometry.getAttribute("uv1") && /^(T_|P_|M_flat$)/.test(src.name);
      if (lightmapped || vertexScale[src.name]) {
        const colorScale = (src.userData.colorScale as number | undefined) ?? 1;
        const key = `${group}|${src.name}|${colorScale}`;
        let m = cache.get(key);
        if (!m) {
          m = lightmapped
            ? buildLightmapped(src.name, group, tex, colorScale)
            : buildVertexLit(src.name, SPECS[src.name], tex, vertexScale[src.name]);
          cache.set(key, m);
        }
        mesh.material = m;
        const glow = m.userData.glow as THREE.Color | undefined;
        if (glow && !lampDriven.some((d) => d.emissive === glow)) lampDriven.push({ emissive: glow });
        return;
      }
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
      const lambert = m as THREE.MeshLambertMaterial;
      if (m.userData.lampGlow && !lampDriven.some((d) => d.emissive === lambert.emissive)) lampDriven.push(lambert);
    });
    return { lampDriven, pairs };
  }, [scene, tex, group]);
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
