import { useStart } from "@/shared/stores";
import { jumpToOverview } from "@/shared/hooks/useCameraAnim";
import { strikeLightning } from "@/features/scene/lightningUniforms";

// 홈 메뉴 "Intro": 오프닝 연출을 다시 본다.
// 처음 Enter를 눌렀을 때처럼 번개와 함께 전체 장면으로 끊고(카메라를 overview로), 제목·카메라 이동을 다시 돌린다.
// 로딩 화면은 다시 띄우지 않는다 (이미 다 불러왔다). 끝나면 연출이 홈 오버레이를 켠다 (arriveHome).
export function replayIntro() {
  if (useStart.getState().cinematic) return;
  if (!jumpToOverview()) return;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  strikeLightning(!reduced);
  useStart.getState().setCinematic(true);
}
