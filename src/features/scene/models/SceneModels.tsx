import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { DESK_LAMP_REF, LAMP_REF, useLab } from "@/features/lab/store";
import ReflectLayer from "../components/ReflectLayer";
import { Splashes } from "../rain/Splashes";
import { useSceneMaterials } from "./materials";
import { useSceneGLTF } from "./useSceneGLTF";

// Blender에서 만든 장면(art/scripts). GLB 노드는 월드 좌표로 나오므로 원점에 그대로 둔다.
//   pavilion: 데크, 기둥·보·트러스, 서까래, 천장, 징크 지붕(PAV_roof), 계단 돌, 철물
//   vines: 덩굴 줄기와 잎 (잎은 양면 재질)
//   desk: 홈 화면의 책상 세트. 책상, 의자, 스탠드, 펜던트, 머그, 데스크 패드, 스케치북·연필, 포스트잇, 헤드폰과 거치대, 화분
//   room: 탐험 화면의 실내 소품. 라운지 의자와 협탁, 나무 상자 선반, 망원경(Sketchfab, CC BY), 발매트 (11-26)
//   outdoor: 디딤돌, 정원등, 벤치, 장작
// 재질(M_*)은 materials.ts에서 Lambert·Phong + 스캔 텍스처로 바꾼다 (PBR은 쓰지 않는다).
// 발광 재질(이름이 E_로 시작)은 조명 계산이 없는 MeshBasicMaterial로 바꾸고,
// 펜던트·스탠드(E_lamp)는 실험실 등 색·세기를 따라간다. 정원등(E_light)은 실험실 "정원등 색·발광"을 따른다.
// 리넨 갓(M_linen)은 등 빛이 비쳐 보이도록 emissive가 같은 등 색·세기를 따라간다 ("갓 발광").

const URL = {
  pavilion: "/models/scene/pavilion.glb",
  vines: "/models/scene/vines.glb",
  desk: "/models/scene/desk.glb",
  room: "/models/scene/room.glb",
  outdoor: "/models/scene/outdoor.glb",
};

// 발광 밝기는 톤 매핑 전 선형값이다. 1보다 크면 톤 매핑에서 하얗게 타며 빛나 보인다.
//   전구: 실험실 "전구 발광" (기본 등 세기 LAMP_REF일 때 값, 세기에 비례). 정원등: "정원등 발광" (11-23: 1.6 -> 1.0, 정자보다 덜 튀게)

function useGlowMaterials(scene: THREE.Object3D) {
  return useMemo(() => {
    const lamp: THREE.MeshBasicMaterial[] = [];
    let desk: THREE.MeshBasicMaterial | null = null; // 책상 스탠드 전구 (펜던트 전구와 따로 밝기를 정한다)
    const garden: THREE.MeshBasicMaterial[] = [];
    const cache = new Map<THREE.Material, THREE.MeshBasicMaterial>();
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const src = mesh.material as THREE.Material;
      if (!src.name.startsWith("E_")) return;
      if (src.name === "E_lamp_desk") {
        desk ??= new THREE.MeshBasicMaterial({ name: "E_lamp_desk" });
        mesh.material = desk;
        return;
      }
      let basic = cache.get(src);
      if (!basic) {
        basic = new THREE.MeshBasicMaterial({ name: src.name });
        if (src.name === "E_light") garden.push(basic);
        else lamp.push(basic);
        cache.set(src, basic);
      }
      mesh.material = basic;
    });
    return { lamp, desk, garden };
  }, [scene]);
}

// 정원등 발광을 실험실 색·세기에 맞춘다. 값이 바뀐 프레임에만 다시 계산한다
function useGardenGlow(materials: THREE.MeshBasicMaterial[]) {
  const last = useRef<{ key: string; list: unknown }>({ key: "", list: null });
  useFrame(() => {
    const s = useLab.getState().scene;
    const key = `${s.gardenColor}|${s.gardenGlow}`;
    if (key === last.current.key && materials === last.current.list) return;
    last.current = { key, list: materials };
    for (const m of materials) m.color.set(s.gardenColor).multiplyScalar(s.gardenGlow);
  });
}

// 펜던트·스탠드 발광을 등 색·세기에 맞춘다. 값이 바뀐 프레임에만 색을 다시 계산한다
function useLampGlow(
  materials: THREE.MeshBasicMaterial[],
  desk: THREE.MeshBasicMaterial | null,
  shades: { emissive: THREE.Color }[],
) {
  // 값이 같아도 재질 목록이 바뀌면 다시 칠한다. 값만 보면 처음 칠한 뒤 새로 만든 재질(같은 값)이 발광 0으로 남는다
  const last = useRef<{ key: string; lists: unknown[] }>({ key: "", lists: [] });
  useFrame(() => {
    const s = useLab.getState().scene;
    const key = `${s.lampOn}|${s.deskLampOn}|${s.lampColor}|${s.lampIntensity}|${s.deskLampIntensity}|${s.bulbGlow}|${s.deskBulbGlow}|${s.shadeGlow}`;
    const lists = [materials, desk, shades];
    if (key === last.current.key && lists.every((l, i) => l === last.current.lists[i])) return;
    last.current = { key, lists };
    const k = s.lampOn ? (s.bulbGlow * s.lampIntensity) / LAMP_REF : 0.02;
    for (const m of materials) m.color.set(s.lampColor).multiplyScalar(k);
    const kd = s.lampOn && s.deskLampOn ? (s.deskBulbGlow * s.deskLampIntensity) / DESK_LAMP_REF : 0.02;
    desk?.color.set(s.lampColor).multiplyScalar(kd);
    const g = s.lampOn ? (s.shadeGlow * s.lampIntensity) / LAMP_REF : 0;
    for (const m of shades) m.emissive.set(s.lampColor).multiplyScalar(g);
  });
}

export function Pavilion() {
  const { scene } = useSceneGLTF(URL.pavilion);
  useSceneMaterials(scene, "pavilion");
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
  useSceneMaterials(scene, "vines");
  return <primitive object={scene} />;
}

// 책상 세트는 정자 안이라 물웅덩이에 비치지 않는다. 반사 레이어에 올리지 않는다
export function DeskSet() {
  const { scene } = useSceneGLTF(URL.desk);
  const shades = useSceneMaterials(scene, "desk");
  const { lamp, desk } = useGlowMaterials(scene);
  useLampGlow(lamp, desk, shades);
  return <primitive object={scene} />;
}

// 실내 소품도 정자 안이라 반사 레이어에 올리지 않는다. 발광 재질은 없다 (실제 조명을 더하지 않았다)
export function Room() {
  const { scene } = useSceneGLTF(URL.room);
  useSceneMaterials(scene, "room");
  return <primitive object={scene} />;
}

export function Outdoor() {
  const { scene } = useSceneGLTF(URL.outdoor);
  useSceneMaterials(scene, "outdoor");
  const { garden } = useGlowMaterials(scene);
  useGardenGlow(garden);
  return (
    <ReflectLayer>
      <primitive object={scene} />
    </ReflectLayer>
  );
}
