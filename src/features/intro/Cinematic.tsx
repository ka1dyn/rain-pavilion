import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import { useStart } from "@/shared/stores";
import { GsapEase } from "@/shared/constants/gsap";
import { arriveHome, introMove } from "@/shared/hooks/useCameraAnim";
import { HOME_COPY } from "@/features/overlay/content";
import { useLab, type TitleColor } from "@/features/lab/store";

// 오프닝 연출: Enter 뒤 전체 장면이 번개와 함께 끊고 들어온 순간(Loading.tsx의 하드컷)부터 홈 오버레이가 뜰 때까지.
//   뙇(장면만) → 정(한 줄 제목이 보이지 않는 선 뒤에서 솟는다) → 동(카메라가 직선으로 홈까지, 제목은 다시 잠긴다)
// 제목·Skip 링·카메라 이동을 한 gsap 타임라인에 넣어서, Skip은 타임라인을 끝으로 보내는 것 하나로 끝난다.
// 남은 시간은 Skip 옆 링이 차오르는 것으로만 보여준다.

// 시각(s)은 하드컷 기준. 여기만 고치면 된다
// 전체(도착 6.6s + 홈 오버레이 등장 약 1.2s)가 10초 안에 끝나게 맞췄다
const INTRO_TIMING = {
  titleIn: 2.2, // 장면만 보여준 뒤 제목이 솟는다
  titleInDuration: 0.9,
  hold: 1.1, // 제목이 다 올라온 뒤 카메라가 멈춰 있는 시간
  move: 4.1, // 홈까지 걸리는 시간. power3로 출발·도착은 부드럽게, 가운데는 빠르게 (속도감)
  titleOutAfter: 1.0, // 카메라가 출발하고 이만큼 뒤에 제목이 잠긴다
  titleOutDuration: 0.6,
  skipIn: 0.5, // 하드컷 순간은 장면만 보이게, Skip은 조금 뒤에
};
const MOVE_AT = INTRO_TIMING.titleIn + INTRO_TIMING.titleInDuration + INTRO_TIMING.hold; // 3.6s
const END = MOVE_AT + INTRO_TIMING.move; // 6.6s
// 움직임 줄이기: 카메라 이동 없이 제목을 잠깐 보이고 홈으로 끊는다
const REDUCED_END = 2.2;

// 제목: 장면 디딤돌과 같은 돌 질감(rock_surface)을 색 위에 곱해 글자 속을 채운다. 번지는 빛(glow) 없이 둔탁하게.
// 질감 이미지는 scripts/build-title-texture.mjs가 만든 "검은색 + 반투명" 무늬라, 색 위에 겹치면 곱하기와 같다
// (CSS 곱하기 background-blend-mode는 background-clip: text와 함께 쓰면 Chrome이 무시한다).
// 겹치면 평균 63% 밝기가 되므로 기본 색은 그만큼 밝게 잡는다.
// 색·질감 기본값은 실험실 store의 titleColor·titleTexture (?lab 패널 "오프닝 제목"에서 바꿔 볼 수 있다)
export const TITLE_TEXTURE = "/textures/title/rock_surface.webp";
const TITLE_COLORS: Record<TitleColor, string> = {
  white: "#f2f0ec",
  blue: "#4f86f0", // 진한 파랑 (질감을 곱하면 코발트·남색 사이)
  ochre: "#f0b63a", // 진한 노랑 (질감을 곱하면 누런 황토색)
};

function titleFill(color: string, texture: boolean): React.CSSProperties {
  if (!texture) return { color };
  return {
    color: "transparent",
    backgroundColor: color,
    // 위는 조금 밝고 아래는 조금 어둡게 해서 무게를 아래에 둔다
    backgroundImage: `linear-gradient(180deg, rgba(255,255,255,0.1), rgba(0,0,0,0.25)), url(${TITLE_TEXTURE})`,
    backgroundSize: "100% 100%, 3.2em 3.2em",
    WebkitBackgroundClip: "text",
    backgroundClip: "text",
  };
}

const RING_R = 7;
const RING_C = 2 * Math.PI * RING_R;

export default function Cinematic() {
  const cinematic = useStart((s) => s.cinematic);
  const introDone = useStart((s) => s.introDone);
  if (!cinematic || !introDone) return null;
  return <CinematicRun />;
}

function CinematicRun() {
  const title = useRef<HTMLDivElement>(null!);
  const titleColor = useLab((s) => s.titleColor);
  const titleTexture = useLab((s) => s.titleTexture);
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
    gsap.set(words, { yPercent: 115 });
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
      tl.set(words, { yPercent: 115 }, end - 0.4);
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
        { yPercent: 115, duration: T.titleOutDuration, ease: GsapEase.POWER3_IN },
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
        {/* 제목 아래 보이지 않는 선 하나: 한 줄 제목이 이 선 아래에서 솟고 다시 잠긴다 */}
        {/* 홈 제목(세리프 + 산세리프 짝)과 달리 여기서는 두 단어 모두 산세리프로 통일한다 */}
        <div className="overflow-hidden px-[0.5em] pb-[0.12em] text-[min(16vh,11vw)]">
          <div
            ref={title}
            className="whitespace-nowrap font-bold leading-[1.1] tracking-[-0.03em]"
            // 글자 속을 비우면 text-shadow가 글자 안으로 비치므로, 그림자는 filter로 글자 바깥에만 둔다
            style={{
              ...titleFill(TITLE_COLORS[titleColor], titleTexture),
              filter: "drop-shadow(0 3px 14px rgba(0,0,0,0.55))",
            }}
          >
            {HOME_COPY.title.serif} {HOME_COPY.title.sans}
          </div>
        </div>
      </div>

      <button
        ref={skip}
        className="pointer-events-auto absolute right-4 bottom-5 flex min-h-11 cursor-pointer items-center gap-2.5 px-2 font-roboto text-[11px] uppercase tracking-[0.24em] text-[#b9bcc4] transition-colors hover:text-white md:right-8 md:bottom-7"
        onClick={onSkip}
      >
        <svg width="18" height="18" viewBox="0 0 18 18" className="-rotate-90" aria-hidden>
          <circle cx="9" cy="9" r={RING_R} fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="1.2" />
          <circle
            ref={ring}
            cx="9"
            cy="9"
            r={RING_R}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeDasharray={RING_C}
            strokeDashoffset={RING_C}
          />
        </svg>
        Skip
      </button>
    </div>
  );
}
