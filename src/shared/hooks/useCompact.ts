import { useSyncExternalStore } from "react";

// 좁은 화면(휴대폰 세로·가로). 기기 종류가 아니라 창 크기로 정한다 (12-03).
// 맥북 화면은 이 크기에서 dive하면 휴대폰 홈 화면처럼 바뀌고(screen/components/mobile), 맥북에 도착하면 바로 dive한다(useCameraAnim의 toScreen)
export const COMPACT_QUERY = "(max-width: 767px), (max-height: 500px)";

// React 밖(카메라 이동 등)에서 지금 값을 읽는다
export const isCompact = () => window.matchMedia(COMPACT_QUERY).matches;

const subscribe = (onChange: () => void) => {
  const mq = window.matchMedia(COMPACT_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
};

// 화면을 돌리거나 창 크기가 바뀌면 다시 그린다
export default function useCompact() {
  return useSyncExternalStore(subscribe, isCompact, () => false);
}
