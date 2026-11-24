import { lazy, Suspense } from "react";
import { StatsGl } from "@react-three/drei";
import { useStart } from "@/shared/stores";
import { useLab } from "../store";
import "../lab.css";

// r3f-perf는 고를 때만, 그리고 인트로가 끝난 뒤에만 불러온다.
// r3f-perf는 자기 전용 drei(9.x) 사본을 갖고 있고, drei의 useProgress는 모듈이 평가되는 순간
// DefaultLoadingManager.onStart/onProgress/onLoad를 자기 것으로 덮어쓴다. 로딩 도중에 r3f-perf가 평가되면
// 앱 drei(10.x)의 useProgress가 더 이상 알림을 받지 못해 인트로 진행 바가 96~97%에서 멈췄다.
const Perf = lazy(() => import("r3f-perf").then((m) => ({ default: m.Perf })));

// 외부 측정 도구를 하나만 골라 켠다. 실험실 HUD(좌상단)와 겹치지 않게 좌하단에 둔다.
// 둘 다 GPU 타이머 쿼리를 쓰므로, 켜는 동안 실험실 HUD의 GPU 측정은 꺼진다.
export default function LabTools() {
  const tool = useLab((state) => state.tool);
  const introDone = useStart((state) => state.introDone);

  if (tool === "statsgl") return <StatsGl trackGPU className="lab-statsgl" />;
  if (tool === "r3fperf" && introDone)
    return (
      // 받는 동안 옆의 실험실 HUD(LabProbe)까지 같이 숨지 않게 따로 감싼다
      <Suspense fallback={null}>
        <Perf position="bottom-left" style={{ zIndex: 10000003 }} />
      </Suspense>
    );
  return null;
}
