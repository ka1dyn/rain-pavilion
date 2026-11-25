import Scene from "@/features/scene/Scene";
import { useFullscreen, useStart } from "@/shared/stores";
import Loading from "@/features/intro/Loading";
import Cinematic from "@/features/intro/Cinematic";
import { Route } from "wouter";
import Overlay from "@/features/overlay/components/Overlay";
import { lazy, Suspense, useEffect } from "react";
import Home from "@/features/screen/components/Home"; // 노트북 화면 디버깅용
import { IS_LAB } from "@/features/lab/store";

// 실험실 패널(leva)은 ?lab일 때만 내려받는다
const LabPanel = lazy(() => import("@/features/lab/components/LabPanel"));

// 디자인 피드백 툴바 (Agentation, 오른쪽 아래): 개발 서버에서만 띄운다 (빌드에는 들어가지 않는다).
// 요소를 찍고 메모하면 Claude Code에 등록한 agentation MCP 서버(.mcp.json, 포트 4747)로 간다.
// 서버가 꺼져 있으면 메모는 브라우저에만 남고, 툴바의 복사 버튼으로 붙여넣을 수 있다.
// 휴대폰 화면은 지원하지 않는다 (데스크톱 브라우저 전용).
const Agentation = import.meta.env.DEV
  ? lazy(() => import("agentation").then((m) => ({ default: m.Agentation })))
  : null;

function App() {
  const introDone = useStart((state) => state.introDone);
  const setFullscreen = useFullscreen((state) => state.setFullscreen);

  useEffect(() => {
    const handleFullscreenChange = () => {
      const isNowFullscreen = !!document.fullscreenElement;
      setFullscreen(isNowFullscreen);
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);

    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
    };
  }, []);

  return (
    <>
      {/* Set bg color For occlude blending option on screen */}
      <div className="w-screen h-screen bg-[#010203] font-roboto">
        <Route path="/">
          {/* <Scene /> */}
          <>
            {IS_LAB && (
              <Suspense fallback={null}>
                <LabPanel />
              </Suspense>
            )}
            <Overlay />
            <Cinematic />
            <Scene />
            {!introDone && <Loading />}
          </>
        </Route>
      </div>
      {Agentation && (
        <Suspense fallback={null}>
          {/* 툴바의 z-index(약 10만)는 인트로·오버레이(z-10000001 등)보다 낮아 가려진다.
              portalContainer를 넘기면 브라우저 최상위 레이어(Popover API)에 떠서 z-index와 상관없이 맨 위에 온다 */}
          <Agentation
            endpoint="http://localhost:4747"
            appName="Rain Pavilion"
            portalContainer={document.body}
          />
        </Suspense>
      )}
    </>
  );
}

export default App;
