import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useLab } from "@/features/lab/store";
import ReflectLayer from "../components/ReflectLayer";
import { Splashes } from "../rain/Splashes";
import { useSceneMaterials } from "./materials";
import { useSceneGLTF } from "./useSceneGLTF";

// Blender에서 만든 장면(art/scripts). GLB 노드는 월드 좌표로 나오므로 원점에 그대로 둔다.
//   pavilion: 데크, 기둥·보·트러스, 서까래, 천장, 징크 지붕(PAV_roof), 계단 돌, 철물
//   vines: 덩굴 줄기와 잎 (잎은 양면 재질)
//   desk: 책상, 의자, 스탠드, 펜던트, 머그, 책, 노트, 라운지 의자와 협탁
//   outdoor: 디딤돌, 정원등, 벤치, 우산, 장작
// 재질(M_*)은 materials.ts에서 Lambert·Phong + 스캔 텍스처로 바꾼다 (PBR은 쓰지 않는다).
// 발광 재질(이름이 E_로 시작)은 조명 계산이 없는 MeshBasicMaterial로 바꾸고,
// 펜던트·스탠드(E_lamp)는 실험실 등 색·세기를 따라간다. 정원등(E_light)은 고정된 따뜻한 빛이다.
// 리넨 갓(M_linen)은 등 빛이 비쳐 보이도록 emissive가 같은 등 색·세기를 따라간다.

const URL = {
  pavilion: "/models/scene/pavilion.glb",
  vines: "/models/scene/vines.glb",
  desk: "/models/scene/desk.glb",
  outdoor: "/models/scene/outdoor.glb",
};

// 등 세기 4일 때의 발광 밝기 (톤 매핑 전 선형값). 1보다 크면 톤 매핑에서 하얗게 타며 빛나 보인다
const LAMP_GLOW = 2.2;
const GARDEN_GLOW = new THREE.Color("#ffb36b").multiplyScalar(1.6);

function useGlowMaterials(scene: THREE.Object3D) {
  return useMemo(() => {
    const lamp: THREE.MeshBasicMaterial[] = [];
    const cache = new Map<THREE.Material, THREE.MeshBasicMaterial>();
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const src = mesh.material as THREE.Material;
      if (!src.name.startsWith("E_")) return;
      let basic = cache.get(src);
      if (!basic) {
        basic = new THREE.MeshBasicMaterial({ name: src.name });
        if (src.name === "E_light") basic.color.copy(GARDEN_GLOW);
        else lamp.push(basic);
        cache.set(src, basic);
      }
      mesh.material = basic;
    });
    return lamp;
  }, [scene]);
}

// 펜던트·스탠드 발광을 등 색·세기에 맞춘다. 값이 바뀐 프레임에만 색을 다시 계산한다
function useLampGlow(materials: THREE.MeshBasicMaterial[], shades: THREE.MeshLambertMaterial[] = []) {
  const last = useRef("");
  useFrame(() => {
    const s = useLab.getState().scene;
    const key = `${s.lampOn}|${s.lampColor}|${s.lampIntensity}`;
    if (key === last.current) return;
    last.current = key;
    const k = s.lampOn ? (LAMP_GLOW * s.lampIntensity) / 4 : 0.02;
    for (const m of materials) m.color.set(s.lampColor).multiplyScalar(k);
    for (const m of shades) {
      const g = s.lampOn ? ((m.userData.lampGlow as number) * s.lampIntensity) / 4 : 0;
      m.emissive.set(s.lampColor).multiplyScalar(g);
    }
  });
}

export function Pavilion() {
  const { scene } = useSceneGLTF(URL.pavilion);
  useSceneMaterials(scene);
  // 지붕은 물튀김을 받는 면이라 따로 Splashes에 넣는다 (위를 향한 면에서만 튄다)
  const roof = useMemo(() => scene.getObjectByName("PAV_roof"), [scene]);
  return (
    <>
      <ReflectLayer>
        <primitive object={scene} />
      </ReflectLayer>
      {roof && (
        <group name="rain">
          <ReflectLayer>
            <Splashes>
              <primitive object={roof} />
            </Splashes>
          </ReflectLayer>
        </group>
      )}
    </>
  );
}

// 덩굴은 잎이 많아 반사 레이어에 올리지 않는다 (물웅덩이에는 정자 틀만 비친다)
export function Vines() {
  const { scene } = useSceneGLTF(URL.vines);
  useSceneMaterials(scene);
  return <primitive object={scene} />;
}

// 책상 세트는 정자 안이라 물웅덩이에 비치지 않는다. 반사 레이어에 올리지 않는다
export function DeskSet() {
  const { scene } = useSceneGLTF(URL.desk);
  const shades = useSceneMaterials(scene);
  const lamp = useGlowMaterials(scene);
  useLampGlow(lamp, shades);
  return <primitive object={scene} />;
}

export function Outdoor() {
  const { scene } = useSceneGLTF(URL.outdoor);
  useSceneMaterials(scene);
  useGlowMaterials(scene);
  return (
    <ReflectLayer>
      <primitive object={scene} />
    </ReflectLayer>
  );
}
