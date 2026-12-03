import { useTexture } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { use, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { degToRad } from "three/src/math/MathUtils.js";
import { useLab } from "@/features/lab/store";
import { REFLECT_LAYER } from "../constants";
import { loadKTX2 } from "../models/useSceneGLTF";
import { ALPHA_URL, DISP_URL, terrainLayout } from "../terrain";
import { patchPuddle } from "../water/puddle";
import {
  GroundBaker,
  groundBakeUniforms,
  makeBakeMaterial,
  patchBakedDisplay,
  patchBakedReflect,
} from "./groundBake";

// 지형 가장자리가 사라지며 드러나는 색: 하늘 돔의 지평선 아래쪽(sky/Sky.tsx의 uTree, #03050a).
// 화면에 나가는 값 그대로 써야 하므로 색 공간 변환 없이 넣는다.
const EDGE_COLOR = new THREE.Color().setRGB(
  3 / 255,
  5 / 255,
  10 / 255,
  THREE.LinearSRGBColorSpace,
);

const GROUND_TEX = {
  diff: "/textures/ground/aerial_rocks_diff.ktx2",
  rough: "/textures/ground/aerial_rocks_rough.ktx2",
  nor: "/textures/ground/aerial_rocks_nor.ktx2",
  ao: "/textures/ground/aerial_rocks_ao.ktx2",
};

// 네 장을 한꺼번에 받는다 (use()를 따로 부르면 한 장씩 차례로 받는다)
let groundTextures: Promise<THREE.Texture[]> | null = null;
function loadGroundTextures(gl: THREE.WebGLRenderer) {
  groundTextures ??= Promise.all(
    [GROUND_TEX.diff, GROUND_TEX.rough, GROUND_TEX.nor, GROUND_TEX.ao].map((url) => loadKTX2(gl, url)),
  );
  return groundTextures;
}

// size: 한 변 길이(m). 기준은 15. 넓혀도 질감 밀도와 격자 간격은 terrainLayout이 유지한다.
// opaque: 반투명 대신 불투명으로 그린다 (밤 씬).
//   반투명 재질은 불투명 물체가 다 그려진 뒤에 섞이므로, 지형 뒤에 가려진 하늘 픽셀까지 전부 계산된다.
//   가장자리 뒤에 보이는 것은 어차피 어두운 지평선 아래 색 한 가지라서, 알파로 섞는 대신
//   그 색으로 직접 섞으면 결과는 같고 지형이 뒤의 픽셀을 가려 준다.
export function GroundBase({ size = 15, opaque = false, ...props }: any) {
  const { segments, repeat } = terrainLayout(size);
  // maps: [색, 거칠기, 노멀, 변위, AO]. 변위맵만 PNG이고(terrain.ts와 같은 URL이라 텍스처를 공유한다) 나머지는 KTX2다.
  // KTX2는 GPU에서 압축된 채로 쓰여 받는 양·VRAM이 작다. 위아래를 뒤집어 담아 두어 PNG 변위맵과 무늬가 맞는다 (scripts/build-ground-textures.mjs)
  const gl = useThree((s) => s.gl);
  const [diff, rough, nor, ao] = use(loadGroundTextures(gl));
  const [disp, alphaMap] = useTexture([DISP_URL, ALPHA_URL]);
  const maps = useMemo(() => [diff, rough, nor, disp, ao], [diff, rough, nor, disp, ao]);

  useEffect(() => {
    // maps[0].colorSpace = THREE.SRGBColorSpace;

    [...maps].forEach((texture) => {
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.repeat.set(repeat, repeat);
      texture.needsUpdate = true;
    });
  }, [maps, alphaMap, repeat]);

  // 확산광 굽기 (groundBake.ts). 끄면 예전 PBR 재질로 그린다
  const bakeOn = useLab((s) => s.scene.terrainBake);

  // 화면 메시·반사 메시·굽기 메시가 같은 격자를 쓴다
  const geometry = useMemo(
    () => new THREE.PlaneGeometry(size, size, segments, segments),
    [size, segments],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);

  // variant: "realtime" = 예전 PBR, "display" = 구운 확산광 + 실시간 정반사, "reflect" = 구운 확산광만
  // puddle: 땅 셰이더 안의 물웅덩이 (water/puddle.ts). 화면용 메시에만 붙인다
  const makeMaterial = (variant: "realtime" | "display" | "reflect", puddle: boolean) => {
    const lit = variant !== "reflect";
    const material = new THREE.MeshStandardMaterial({
      transparent: !opaque,
      map: maps[0],
      metalness: 0.5,
      roughness: 0.2,
      roughnessMap: lit ? maps[1] : null,
      aoMap: variant === "realtime" ? maps[4] : null, // 구울 때는 AO가 라이트맵 알파에 들어간다
      normalMap: lit ? maps[2] : null,
      alphaMap: alphaMap,
      alphaTest: 0.01,
      displacementMap: maps[3],
      displacementScale: 0.35,
      displacementBias: -0.12,
    });
    material.onBeforeCompile = (shader) => {
      if (variant === "display") patchBakedDisplay(shader);
      if (variant === "reflect") patchBakedReflect(shader);
      if (puddle) patchPuddle(shader, maps[3]);
      if (!opaque) return;
      shader.uniforms.uEdgeColor = { value: EDGE_COLOR };
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          "#include <common>\nuniform vec3 uEdgeColor;",
        )
        // 불투명 재질은 뒤에서 알파를 1로 덮어쓰므로 알파맵 값을 미리 챙겨 둔다
        .replace(
          "#include <alphatest_fragment>",
          "#include <alphatest_fragment>\nfloat edgeFade = diffuseColor.a;",
        )
        // 안개까지 끝난 최종 색을 가장자리 색과 섞는다 (반투명일 때 뒤 배경과 섞이던 것과 같은 식)
        .replace(
          "#include <fog_fragment>",
          "#include <fog_fragment>\ngl_FragColor.rgb = mix(uEdgeColor, gl_FragColor.rgb, edgeFade);",
        );
    };
    material.customProgramCacheKey = () =>
      `ground-${variant}-${puddle ? "puddle" : "dry"}-${opaque ? "opaque-edge" : "blend"}`;
    return material;
  };
  const rockMaterial = useMemo(
    () => makeMaterial(bakeOn ? "display" : "realtime", true),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [maps, alphaMap, opaque, bakeOn],
  );
  useEffect(() => () => rockMaterial.dispose(), [rockMaterial]);
  const reflectMaterial = useMemo(
    () => makeMaterial(bakeOn ? "reflect" : "realtime", false),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [maps, alphaMap, opaque, bakeOn],
  );
  useEffect(() => () => reflectMaterial.dispose(), [reflectMaterial]);

  const baker = useMemo(() => (bakeOn ? new GroundBaker(makeBakeMaterial(maps)) : null), [bakeOn, maps]);
  useEffect(() => () => baker?.dispose(), [baker]);

  const mesh = useRef<THREE.Mesh>(null!);
  const reflectMesh = useRef<THREE.Mesh>(null!);
  // 화면 메시는 메인 카메라(레이어 0)에만, 반사 메시는 반사 카메라에만 보인다.
  // 화면 메시는 물웅덩이 반사 텍스처를 읽으므로 반사 패스에 그리면 안 된다 (Models.tsx는 지형을 ReflectLayer로 감싸지 않는다)
  useLayoutEffect(() => {
    mesh.current.layers.set(0);
    reflectMesh.current.layers.set(REFLECT_LAYER);
  }, []);

  useFrame(({ gl, scene, camera }) => {
    if (!baker) return;
    const n = useLab.getState().scene;
    // 실시간 정반사에 쓰는 펜던트 값 (DirectLights.tsx의 pointLight와 같은 값)
    const u = groundBakeUniforms;
    u.uLampPos.value.fromArray(n.lampPos);
    const lampOn = n.lampOn && n.lampType === "point";
    u.uLampColor.value.set(n.lampColor).multiplyScalar(lampOn ? n.lampIntensity : 0);
    u.uLampDistance.value = n.lampDistance;
    u.uLampDecay.value = n.lampDecay;
    // 조명·환경맵이 바뀐 프레임에만 다시 굽는다 (실험실 조명 슬라이더도 바로 반영된다)
    baker.update(gl, scene, camera, mesh.current, n.envIntensity);
    u.uGroundBake.value = baker.target.texture;
  });

  return (
    <group {...props}>
      <mesh
        ref={mesh}
        rotation={[degToRad(-90), 0, 0]}
        geometry={geometry}
        material={rockMaterial}
        // 불투명일 때는 잔디·퍼걸러 다음에 그려서, 그 뒤에 가려진 비싼 PBR 픽셀을 깊이 테스트로 거른다
        renderOrder={opaque ? 10 : 0}
      />
      <mesh
        ref={reflectMesh}
        rotation={[degToRad(-90), 0, 0]}
        geometry={geometry}
        material={reflectMaterial}
        renderOrder={opaque ? 10 : 0}
      />
    </group>
  );
}
