import { GroundBase } from "./ground/TestGround";
import { degToRad } from "three/src/math/MathUtils.js";
import { RainClouds } from "./sky/Cloud";
import Mac from "./mac/Mac";
import { useLab } from "@/features/lab/store";
import Landscape from "./Landscape";
import ReflectLayer from "./components/ReflectLayer";
import Lightning from "./effects/Lightning";
import { DeskSet, Outdoor, Pavilion, Room, Vines } from "./models/SceneModels";

export default function Models() {
  const m = useLab((state) => state.models);
  const groundSize = useLab((state) => state.scene.groundSize);
  const terrainOpaque = useLab((state) => state.scene.terrainOpaque);
  const lightning = useLab((state) => state.scene.lightning);

  return (
    <>
      <Landscape />
      {m.groundBase && (
        // 물웅덩이에 비치도록 반사 레이어에도 올린다 (위치·회전은 terrain.ts와 같아야 한다)
        <ReflectLayer>
          <GroundBase
            size={groundSize}
            opaque={terrainOpaque}
            position={[0, -0.03, 0]}
            rotation={[0, degToRad(50), 0]}
          />
        </ReflectLayer>
      )}

      {/* Blender에서 만든 정자·덩굴·실내 가구·실외 소품 (art/scripts, models/SceneModels.tsx) */}
      {m.pavilion && <Pavilion />}
      {m.vines && <Vines />}
      {m.desk && <DeskSet />}
      {m.room && <Room />}
      {m.outdoor && <Outdoor />}

      {m.mac && <Mac />}

      {m.clouds && <RainClouds />}

      {/* 번개는 구름과 따로 켠다. 반사 레이어에 올려 물웅덩이 속 정자도 같이 번쩍이게 한다 */}
      {lightning && (
        <ReflectLayer>
          <Lightning />
        </ReflectLayer>
      )}
    </>
  );
}
