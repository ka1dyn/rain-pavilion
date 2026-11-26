import { useThree } from "@react-three/fiber";
import { use, useMemo } from "react";
import * as THREE from "three";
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
// - 꼭짓점 묶음 (덩굴, 화분 잎): 꼭짓점 색에 AO × 조도 × 잎 색이 들어 있다 (bake.json vertex의 scale).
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

// 텍스처는 한 번만 읽는다 (모든 모델이 같은 Promise를 기다린다)
let texPromise: Promise<Map<string, THREE.Texture>> | null = null;
function loadTextures(gl: THREE.WebGLRenderer) {
  if (!texPromise) {
    const loader = ktx2Loader(gl);
    const jobs: Promise<[string, THREE.Texture]>[] = [];
    for (const id of SETS_WITH_COLOR) jobs.push(loader.loadAsync(`${TEX}/${id}_col.ktx2`).then((t) => [`${id}_col`, t]));
    for (const id of PRINT_SETS) jobs.push(loader.loadAsync(`${TEX}/${id}.ktx2`).then((t) => [`${id}_print`, t]));
    for (const g of LIGHTMAP_GROUPS) jobs.push(loader.loadAsync(`/textures/bake/${g}.ktx2`).then((t) => [`lm_${g}`, t]));
    texPromise = Promise.all(jobs).then((list) => new Map(list));
  }
  return texPromise;
}

// 반복·회전을 텍스처 변환으로 거는 색 텍스처 (꼭짓점 묶음: 덩굴 줄기). 라이트맵 묶음은 UV에 이미 들어 있다 (repeated)
function placed(src: THREE.Texture, spec: Spec) {
  // 같은 이미지를 재질마다 다른 반복·회전으로 쓴다 (GPU 텍스처는 공유된다)
  const t = src.clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  const k = 1 / (spec.tile ?? 1);
  t.repeat.set(k, k);
  if (spec.rot) t.rotation = Math.PI / 2;
  t.anisotropy = 4;
  t.colorSpace = THREE.SRGBColorSpace;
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
    map: spec.tex ? placed(tex.get(`${spec.tex}_col`)!, spec) : null,
    vertexColors: true,
    side: spec.double ? THREE.DoubleSide : THREE.FrontSide,
  });
  bakedShader(m, null, null);
  return m;
}

const cache = new Map<string, THREE.Material>();

/** GLB 장면의 재질을 구운 재질로 바꾼다. 텍스처를 다 읽을 때까지 Suspense로 기다린다.
 *  등 색·세기를 따라 발광하는 갓(리넨)의 발광 색 목록을 돌려준다 (SceneModels.tsx useLampGlow가 고친다). */
export function useSceneMaterials(scene: THREE.Object3D, group: BakeGroup) {
  const gl = useThree((s) => s.gl);
  const tex = use(loadTextures(gl));
  return useMemo(() => {
    const lampDriven: { emissive: THREE.Color }[] = [];
    const vertexScale = BAKED.vertex?.[group] ?? {};
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const src = mesh.material as THREE.Material;
      // 발광(E_*)은 SceneModels.tsx가 바꾼다
      const lightmapped = !!mesh.geometry.getAttribute("uv1") && /^(T_|P_|M_flat$)/.test(src.name);
      if (!lightmapped && !vertexScale[src.name]) {
        if (!src.name.startsWith("E_")) console.warn(`[scene] 굽지 않은 재질: ${group}/${src.name} (art/scripts 50~60을 다시 실행)`);
        return;
      }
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
    });
    return lampDriven;
  }, [scene, tex, group]);
}
