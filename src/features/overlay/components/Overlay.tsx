import { OverlayTypes, useOverlay } from "@/shared/stores";
import { useShallow } from "zustand/shallow";
import useCameraAnim from "@/shared/hooks/useCameraAnim";
import HomeOverlay from "./HomeOverlay";
import ExploreOverlay from "./ExploreOverlay";
import ScreenOverlay from "./ScreenOverlay";

// 화면 상태(OverlayTypes)에 맞는 오버레이를 고른다.
// 홈은 늘 마운트해 두고 등장·퇴장 애니메이션을 직접 한다. 탐험·맥북은 카메라가 도착하면(active) 나타난다.
export default function Overlay() {
  const { active, type } = useOverlay(
    useShallow((state) => ({
      active: state.active,
      type: state.type,
    })),
  );
  const { toHome, toExplore, toScreen, back } = useCameraAnim();

  const homePhase =
    type === OverlayTypes.NONE
      ? "pre"
      : type === OverlayTypes.HOME && active
        ? "in"
        : "out";

  return (
    <div className="absolute w-full h-screen pointer-events-none z-10000000">
      <HomeOverlay
        phase={homePhase}
        onProjects={toScreen}
        onExplore={toExplore}
      />
      {active && type === OverlayTypes.EXPLORE && (
        <ExploreOverlay homeClick={toHome} screenClick={toScreen} />
      )}
      {active && type === OverlayTypes.SCREEN && (
        <ScreenOverlay backClick={back} />
      )}
    </div>
  );
}
