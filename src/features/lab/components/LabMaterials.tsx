import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { useLab } from "../store";

// 재질 Lambert 테스트: 맥북을 뺀 PBR 재질(Standard·Physical)을 같은 맵을 쓰는 Lambert 사본으로 바꾼다.
// 나중에 재질을 바꿀 때의 모습과 전력을 미리 보려는 용도다. 끄면 원래 재질로 돌려놓는다.
// - 맥북(<group name="mac">)은 반사가 중요해서 Standard로 둔다.
// - Lambert는 RectAreaLight와 scene.environment(환경맵)를 받지 않는다.
// - 모델은 나중에 로드되거나 실험실 토글로 다시 만들어지므로 0.5초마다 새 메시를 확인한다.

const CHECK_SECONDS = 0.5;

const isUnderMac = (o: THREE.Object3D) => {
  for (let p: THREE.Object3D | null = o; p; p = p.parent)
    if (p.name === "mac") return true;
  return false;
};

function toLambert(m: THREE.MeshStandardMaterial) {
  const l = new THREE.MeshLambertMaterial({
    name: m.name,
    color: m.color,
    map: m.map,
    emissive: m.emissive,
    emissiveMap: m.emissiveMap,
    emissiveIntensity: m.emissiveIntensity,
    normalMap: m.normalMap,
    normalMapType: m.normalMapType,
    normalScale: m.normalScale,
    aoMap: m.aoMap,
    aoMapIntensity: m.aoMapIntensity,
    lightMap: m.lightMap,
    lightMapIntensity: m.lightMapIntensity,
    alphaMap: m.alphaMap,
    displacementMap: m.displacementMap,
    displacementScale: m.displacementScale,
    displacementBias: m.displacementBias,
    vertexColors: m.vertexColors,
    flatShading: m.flatShading,
    fog: m.fog,
  });
  // 투명도·깊이·면·블렌딩 같은 공통 설정
  l.transparent = m.transparent;
  l.opacity = m.opacity;
  l.alphaTest = m.alphaTest;
  l.side = m.side;
  l.depthWrite = m.depthWrite;
  l.depthTest = m.depthTest;
  l.blending = m.blending;
  l.toneMapped = m.toneMapped;
  l.polygonOffset = m.polygonOffset;
  l.polygonOffsetFactor = m.polygonOffsetFactor;
  l.polygonOffsetUnits = m.polygonOffsetUnits;
  // 돌 지형의 가장자리 색 섞기(onBeforeCompile)는 Lambert 셰이더에도 같은 조각이 있어 그대로 쓴다
  l.onBeforeCompile = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  l.customProgramCacheKey = () => `lambert-test:${key}`;
  return l;
}

export default function LabMaterials() {
  const on = useLab((s) => s.lambert);
  const scene = useThree((s) => s.scene);
  // 바꾼 메시 → 원래 재질. 같은 재질을 쓰는 메시들은 Lambert 사본도 하나를 같이 쓴다
  const swapped = useRef(new Map<THREE.Mesh, THREE.Material>());
  const copies = useRef(new Map<THREE.Material, THREE.MeshLambertMaterial>());
  const elapsed = useRef(CHECK_SECONDS);

  // 끄거나 언마운트하면 원래 재질로 돌려놓는다
  useEffect(() => {
    if (on) return;
    const s = swapped.current;
    const c = copies.current;
    s.forEach((original, mesh) => {
      mesh.material = original;
    });
    s.clear();
    c.forEach((copy) => copy.dispose());
    c.clear();
    elapsed.current = CHECK_SECONDS;
  }, [on]);
  useEffect(() => {
    const s = swapped.current;
    const c = copies.current;
    return () => {
      s.forEach((original, mesh) => {
        mesh.material = original;
      });
      c.forEach((copy) => copy.dispose());
    };
  }, []);

  useFrame((_, delta) => {
    if (!on) return;
    elapsed.current += delta;
    if (elapsed.current < CHECK_SECONDS) return;
    elapsed.current = 0;

    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || swapped.current.has(mesh)) return;
      const m = mesh.material as THREE.MeshStandardMaterial;
      // 여러 재질 배열, PBR이 아닌 재질, CustomShaderMaterial(uniforms가 있음)은 건너뛴다
      if (Array.isArray(mesh.material) || !m.isMeshStandardMaterial) return;
      if ("uniforms" in m) return;
      if (isUnderMac(mesh)) return;

      let copy = copies.current.get(m);
      if (!copy) {
        copy = toLambert(m);
        copies.current.set(m, copy);
      }
      swapped.current.set(mesh, m);
      mesh.material = copy;
    });
  });

  return null;
}
