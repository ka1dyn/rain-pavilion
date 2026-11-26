import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import type * as THREE from "three";
import { useLab } from "@/features/lab/store";

// 책상 위 소품 그림자 (11-26). 책상 스탠드 점광원이 그림자를 드리운다 (DirectLights.tsx castShadow).
// 펜던트도 드리울 수 있지만 기본은 끔 (실험실 "펜던트 그림자"). 11-26 홈 측정: 둘 다 +1.01ms·+616mW, 펜던트만 +0.82ms.
// 비용은 그림자 맵 그리기가 아니라 받는 픽셀마다 큐브 그림자 맵을 여러 번(PCF) 읽는 계산이라, 넓게 닿는 펜던트가 비싸다.
// 책상 세트는 움직이지 않으므로 그림자 맵은 매 프레임이 아니라 필요할 때만 그린다 (autoUpdate 끔):
//   GLB가 다 붙는 동안(처음 몇 초)과 실험실에서 등·그림자 설정을 바꿨을 때.
// 그래서 매 프레임 비용은 그림자를 받는 픽셀이 그림자 맵을 읽는 것뿐이다.
// 나중에 이 그림자를 정자·책상에 구울 때(꼭짓점 색·라이트맵) 기준 모습이 된다.
//
// 드리우는 것: 책상·의자, 스탠드 몸체·전선, 머그, 스케치북·연필, 포스트잇, 헤드폰, 화분(11-26), 맥북
// 받는 것: 책상 윗면, 패드, 스케치북, 포스트잇, 머그, 헤드폰, 화분 받침, 의자, 맥북, 정자 바닥
// 실내 소품(room.glb: ROOM_, LOUNGE_, TABLE_)은 이름 접두사로 드리우고 받는다. 스탠드 빛 거리(약 1.6m) 밖이라
//   펜던트 그림자를 켤 때만 그림자가 생긴다. 빛이 닿지 않는 픽셀은 그림자 맵을 읽지 않아 기본 비용은 없다
// 빼는 것: 스탠드 갓·전구, 펜던트 갓·전구·줄. 빛이 그 안에 있어서 드리우면 빛을 통째로 막는다
//   (three는 물체마다 "모든 빛에 대해" 드리울지만 정할 수 있어, 펜던트에서 스탠드 그림자만 따로 켤 수 없다)
const CAST = new Set([
  "DESK_desk",
  "DESK_pull",
  "DESK_chair",
  "DESK_seat",
  "DESK_lamp",
  "DESK_lamp_cable",
  "DESK_mug",
  "DESK_sketchbook",
  "DESK_sticky",
  "DESK_headphones",
  "DESK_plant",
  "DESK_plant_leaves",
]);
const RECEIVE = new Set([
  "DESK_desk",
  "DESK_pad",
  "DESK_sketchbook",
  "DESK_sticky",
  "DESK_mug",
  "DESK_headphones",
  "DESK_plant",
  "DESK_chair",
  "DESK_seat",
  "PAV_deck",
]);
const ROOM = /^(ROOM|LOUNGE|TABLE)_/;
const SETTLE_FRAMES = 300; // GLB가 늦게 붙어도 반영되게 처음 이만큼은 매 프레임 다시 훑고 그린다

// GLTFLoader는 재질이 둘 이상인 메시를 그룹(이름 = 노드)과 자식(이름_1, 이름_2 …)으로 나눈다
const baseName = (o: THREE.Object3D) => {
  const own = o.name.replace(/_\d+$/, "");
  return CAST.has(own) || RECEIVE.has(own) ? own : (o.parent?.name ?? "");
};
// 맥북 GLB의 메시 (화면 평면·drei Html은 빼고 본체만)
const isMac = (o: THREE.Object3D) => {
  for (let p = o.parent; p; p = p.parent) if (p.name === "mac") return /^Object_\d+$/.test(o.name);
  return false;
};

export default function DeskShadows() {
  const get = useThree((s) => s.get);
  const on = useLab((s) => s.scene.deskShadows);
  const soft = useLab((s) => s.scene.shadowSoft);
  const lampPos = useLab((s) => s.scene.lampPos);
  const lampOn = useLab((s) => s.scene.lampOn);
  const pendantShadows = useLab((s) => s.scene.pendantShadows);
  const deskLampOn = useLab((s) => s.scene.deskLampOn);
  const frames = useRef(0);

  // 떠날 때 그림자 맵 자동 갱신을 되돌린다 (끄기는 아래 프레임에서 한다)
  useEffect(
    () => () => {
      get().gl.shadowMap.autoUpdate = true;
    },
    [get],
  );

  // 설정이 바뀌면 다시 훑고 그린다
  useEffect(() => {
    frames.current = 0;
  }, [on, soft, lampPos, lampOn, deskLampOn, pendantShadows]);

  useFrame(({ scene, gl }) => {
    gl.shadowMap.autoUpdate = false;
    if (frames.current >= SETTLE_FRAMES) return;
    frames.current++;
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const name = baseName(mesh);
      const mac = isMac(mesh);
      // 재질이 하나인 소품은 메시 이름, 둘 이상이면 그룹(부모) 이름이 접두사를 가진다
      const room = ROOM.test(mesh.name) || ROOM.test(mesh.parent?.name ?? "");
      mesh.castShadow = on && (mac || room || CAST.has(name));
      mesh.receiveShadow = on && (mac || room || RECEIVE.has(name));
    });
    gl.shadowMap.needsUpdate = true;
  });

  return null;
}
