import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import { GsapEase } from "@/shared/constants/gsap";
import { INTRO_TIMING, TITLE_HIDDEN, titleExitY } from "@/features/intro/constants";
import OpeningTitle from "@/features/intro/OpeningTitle";
import { useLab } from "../store";

// 실험실: 오프닝 제목을 시네마틱 밖에서 바로 본다 (패널 "오프닝 제목").
//   - 계속 보이기: 화면 가운데에 올라온 상태로 띄워 두고 크기·세로 길이·색·질감을 바꿔 본다
//   - 등장·퇴장 재생: 시네마틱과 같은 시간·이징으로 솟았다가 사라진다 (카메라는 움직이지 않는다)
// 실험실 측정에 끼지 않게 둘 다 꺼져 있으면 아무것도 그리지 않는다.
export default function LabTitlePreview() {
  const preview = useLab((s) => s.titlePreview);
  const play = useLab((s) => s.titlePlay);
  const words = useRef<HTMLDivElement>(null);
  const show = preview || play > 0;

  useLayoutEffect(() => {
    const el = words.current;
    if (!el) return;
    if (!play) {
      gsap.set(el, { yPercent: 0 });
      return;
    }
    const T = INTRO_TIMING;
    // 시네마틱에서는 다 올라온 뒤 카메라가 hold만큼 멈췄다가 출발하고, 출발 titleOutAfter 뒤에 제목이 사라진다
    const tl = gsap.timeline({ onComplete: () => useLab.setState({ titlePlay: 0 }) });
    tl.fromTo(
      el,
      { yPercent: TITLE_HIDDEN },
      { yPercent: 0, duration: T.titleInDuration, ease: GsapEase.EXPO_OUT },
    );
    tl.to(
      el,
      { yPercent: titleExitY(), duration: T.titleOutDuration, ease: GsapEase.POWER3_IN },
      `+=${T.hold + T.titleOutAfter}`,
    );
    // 미리보기를 켜 둔 채 재생했으면 끝난 뒤 다시 올라온 상태로 둔다 (위 !play 분기)
    return () => {
      tl.kill();
    };
  }, [play, show]);

  if (!show) return null;
  return (
    <div
      className="pointer-events-none fixed inset-0 z-10000002 flex flex-col items-center justify-center font-pretendard"
      aria-hidden
    >
      <OpeningTitle ref={words} />
    </div>
  );
}
