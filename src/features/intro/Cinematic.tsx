import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import { useStart } from "@/shared/stores";
import { GsapEase } from "@/shared/constants/gsap";
import { arriveHome, introMove } from "@/shared/hooks/useCameraAnim";
import OpeningTitle from "./OpeningTitle";
import { INTRO_TIMING, TITLE_HIDDEN, titleExitY } from "./constants";

// 오프닝 연출: Enter 뒤 전체 장면이 번개와 함께 끊고 들어온 순간(Loading.tsx의 하드컷)부터 홈 오버레이가 뜰 때까지.
//   뙇(장면만) → 정(한 줄 제목이 보이지 않는 선 뒤에서 솟는다) → 동(카메라가 직선으로 홈까지, 제목은 다시 잠긴다)
// 제목·Skip 링·카메라 이동을 한 gsap 타임라인에 넣어서, Skip은 타임라인을 끝으로 보내는 것 하나로 끝난다.
// 남은 시간은 Skip 옆 링이 차오르는 것으로만 보여준다.

const MOVE_AT = INTRO_TIMING.titleIn + INTRO_TIMING.titleInDuration + INTRO_TIMING.hold; // 3.6s
const END = MOVE_AT + INTRO_TIMING.move; // 6.6s
// 움직임 줄이기: 카메라 이동 없이 제목을 잠깐 보이고 홈으로 끊는다
const REDUCED_END = 2.2;

const RING_R = 10;
const RING_C = 2 * Math.PI * RING_R;

export default function Cinematic() {
  const cinematic = useStart((s) => s.cinematic);
  const introDone = useStart((s) => s.introDone);
  if (!cinematic || !introDone) return null;
  return <CinematicRun />;
}

function CinematicRun() {
  const title = useRef<HTMLDivElement>(null!);
  const ring = useRef<SVGCircleElement>(null!);
  const skip = useRef<HTMLButtonElement>(null!);
  const tlRef = useRef<gsap.core.Timeline | null>(null);
  const finishRef = useRef<() => void>(() => {});

  useLayoutEffect(() => {
    const T = INTRO_TIMING;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const end = reduced ? REDUCED_END : END;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      arriveHome();
      useStart.getState().setCinematic(false);
    };
    finishRef.current = finish;

    const words = title.current;
    const tl = gsap.timeline({ onComplete: finish });

    // 처음 모습은 gsap.set으로 지금 바로 정한다. tl.set은 gsap이 다음 틱(1~2 프레임 뒤)을 돌 때 적용돼서,
    // 그 사이 하드컷 첫 화면에 제목·Skip이 제자리에 잠깐 보였다가 사라졌다
    gsap.set(words, { yPercent: TITLE_HIDDEN });
    // 퇴장 방향(위·아래)은 실험실 store. 연출을 시작할 때 한 번 읽는다
    const exitY = titleExitY();
    gsap.set(skip.current, { autoAlpha: 0 });
    tl.fromTo(
      ring.current,
      { strokeDashoffset: RING_C },
      { strokeDashoffset: 0, duration: end, ease: "none" },
      0,
    );
    tl.to(skip.current, { autoAlpha: 1, duration: 0.4 }, T.skipIn);

    if (reduced) {
      tl.set(words, { yPercent: 0 }, 0.3);
      tl.set(words, { yPercent: exitY }, end - 0.4);
      // 끝에서 바로 홈 자세로 (FOV·시야 이동까지)
      const m = introMove(0.01, GsapEase.POWER1_INOUT);
      if (m) tl.add(m, end - 0.01);
    } else {
      tl.to(
        words,
        { yPercent: 0, duration: T.titleInDuration, ease: GsapEase.EXPO_OUT },
        T.titleIn,
      );
      const m = introMove(T.move, GsapEase.POWER3_INOUT);
      if (m) tl.add(m, MOVE_AT);
      tl.to(
        words,
        { yPercent: exitY, duration: T.titleOutDuration, ease: GsapEase.POWER3_IN },
        MOVE_AT + T.titleOutAfter,
      );
    }
    tl.to(skip.current, { autoAlpha: 0, duration: 0.25 }, end - 0.25);

    tlRef.current = tl;
    return () => {
      tl.kill();
    };
  }, []);

  const onSkip = () => {
    tlRef.current?.progress(1);
    finishRef.current();
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-10000002 font-pretendard text-[#f2f0ec]">
      <div
        className="absolute inset-0 flex flex-col items-center justify-center"

        aria-hidden
      >
        {/* 제목 아래 보이지 않는 선 하나: 한 줄 제목이 이 선 아래에서 솟고 다시 잠긴다 (또는 위로 빠진다) */}
        {/* 홈 제목(세리프 + 산세리프 짝)과 달리 여기서는 두 단어 모두 산세리프로 통일한다 */}
        <OpeningTitle ref={title} />
      </div>

      <button
        ref={skip}
        // 11-26: 잘 안 보여서 키우고 밝혔다 (11px·링 18px·#b9bcc4 → 14px·링 24px·#dedede).
        // 밝은 잔디 위에 놓일 때가 있어 글자·링 바깥에 옅은 그림자를 둔다
        className="pointer-events-auto absolute right-4 bottom-5 flex min-h-12 cursor-pointer items-center gap-3 px-3 font-roboto text-[14px] uppercase tracking-[0.22em] text-[#dedede] [filter:drop-shadow(0_1px_6px_rgba(0,0,0,0.75))] transition-colors hover:text-white md:right-8 md:bottom-7"
        onClick={onSkip}
      >
        <svg width="24" height="24" viewBox="0 0 24 24" className="-rotate-90" aria-hidden>
          <circle cx="12" cy="12" r={RING_R} fill="none" stroke="currentColor" strokeOpacity="0.3" strokeWidth="1.5" />
          <circle
            ref={ring}
            cx="12"
            cy="12"
            r={RING_R}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeDasharray={RING_C}
            strokeDashoffset={RING_C}
          />
        </svg>
        Skip
      </button>
    </div>
  );
}
