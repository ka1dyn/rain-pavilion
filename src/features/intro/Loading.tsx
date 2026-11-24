import { useEffect, useRef, useState } from "react";
import { addAfterEffect } from "@react-three/fiber";
import { useProgress } from "@react-three/drei";
import { Headphones } from "lucide-react";
import { useCameraBlock, useReady, useStart } from "@/shared/stores";
import { strikeLightning } from "@/features/scene/lightningUniforms";
import { playDrop } from "./drop";
import { startIntroAssets, useIntroAssets } from "./assets";

// 인트로: 일부러 단조롭게 둔다. 어두운 단색 위에 소리 확인(물방울 소리, drop.ts)과 진행 바, 다 되면 Enter뿐이다.
// 진행 바는 실제로 불러오는 것들을 하나씩 센다: 3D 모델·텍스처·소리(three 로딩 매니저), 이미지·글꼴(assets.ts),
// 장면 첫 프레임(셰이더 컴파일·텍스처 올리기). 전부 끝나야 Enter가 나온다. 기다리는 동안 소리 확인을 해 보게 한다.
// Enter를 누르면 페이드 없이 바로 전체 장면으로 끊고(하드컷), 같은 순간 번개와 천둥이 친다.
// 이어지는 제목·카메라 이동은 Cinematic.tsx가 한다.
// 소리를 켜려면 사용자의 클릭이 필요해서(브라우저 자동재생 정책) 자동으로 넘어가지 않는다.

// Enter 뒤 장면이 이만큼 그려진 다음에 인트로를 걷는다. 멈춰 있던 렌더 루프가 다시 돌며 생기는 첫 끊김을 가린다
const CUT_AFTER_FRAMES = 2;

export default function Loading() {
  const setStart = useStart((state) => state.setStart);
  const setIntroDone = useStart((state) => state.setIntroDone);
  const setCinematic = useStart((state) => state.setCinematic);
  const frameReady = useReady((state) => state.frameReady);
  // three 로딩 매니저: 모델(GLB)·KTX2 텍스처·소리 파일. total은 Suspense가 새 파일을 찾을 때마다 늘어난다
  const { loaded, total, active } = useProgress();
  const assets = useIntroAssets();
  useEffect(startIntroAssets, []);
  const filesDone = total > 0 && !active && loaded >= total;
  const ready = filesDone && frameReady && assets.done >= assets.total;
  const [entered, setEntered] = useState(false);
  const [tested, setTested] = useState(false);
  const [ripples, setRipples] = useState<number[]>([]);
  const rippleId = useRef(0);

  const testSound = () => {
    playDrop();
    setTested(true);
    const id = ++rippleId.current;
    setRipples((r) => [...r, id]);
  };

  // 진행률 = 끝난 항목 수 / 전체 항목 수 (파일 하나, 이미지 하나, 글꼴 하나, 첫 프레임 하나를 각각 한 칸으로).
  // 줄어들지 않게 한다 (Suspense가 새 파일을 찾으면 전체 수가 늘어 비율이 잠깐 내려간다)
  const shown = useRef(0);
  const doneCount = loaded + assets.done + (frameReady ? 1 : 0);
  const totalCount = Math.max(total, loaded) + assets.total + 1;
  // 다 끝나기 전에는 99%에서 멈춘다 (100%는 Enter가 나오는 순간)
  const target = ready ? 100 : Math.min(99, (doneCount / totalCount) * 100);
  shown.current = Math.min(100, Math.max(shown.current, target));
  const percent = Math.round(shown.current);

  // 하드컷: 장면이 실제로 그려진 뒤 같은 순간에 인트로를 내린다 (검은 프레임이나 멈춰 있던 프레임이 보이지 않게)
  useEffect(() => {
    if (!entered) return;
    let frames = 0;
    const done = () => {
      unsub();
      clearTimeout(fallback);
      setIntroDone(true);
    };
    const unsub = addAfterEffect(() => {
      if (++frames >= CUT_AFTER_FRAMES) done();
    });
    const fallback = setTimeout(done, 400);
    return () => {
      unsub();
      clearTimeout(fallback);
    };
  }, [entered, setIntroDone]);

  const enter = () => {
    if (entered || !ready) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    useCameraBlock.getState().setCameraBlock(true);
    strikeLightning(!reduced);
    setStart(true);
    setCinematic(true);
    setEntered(true);
  };

  // 키보드 Enter로도 들어간다. 버튼에 자동 포커스를 주면 포커스 테두리가 그려져 밑줄 링크 모양이 깨져서 이렇게 한다.
  // 다른 버튼(소리 확인)에 포커스가 있으면 그 버튼이 Enter를 받게 둔다.
  const enterRef = useRef(enter);
  enterRef.current = enter;
  useEffect(() => {
    if (!ready || entered) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.repeat) return;
      if (document.activeElement instanceof HTMLButtonElement) return;
      enterRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ready, entered]);

  return (
    // 화면 어디를 눌러도 소리 확인(물방울)이 된다. 버튼(Enter·소리 확인)을 누른 클릭은 그 버튼이 맡는다
    <div
      className="absolute top-0 z-10000001 flex h-screen w-screen items-center justify-center bg-[#05070c] font-roboto"
      onClick={(e) => {
        if (entered || (e.target as HTMLElement).closest("button")) return;
        testSound();
      }}
    >
      {/* 콘텐츠를 따로 합성 레이어로 뺀다(will-change-transform). 배경과 같은 레이어에 그리면 콘텐츠가 걸친 래스터 타일만
          텍스처로 그려지고 나머지는 단색 타일로 처리되는데, macOS + sRGB가 아닌 모니터에서는 두 경로의 색 변환이 달라
          (#05070c → 5,7,12 vs 2,5,12) 타일 높이(뷰포트의 약 1/4)만 한 가로 띠가 보였다 */}
      <div className="flex flex-col items-center gap-7 will-change-transform">
        {/* 소리 확인: 누르면 아이콘에서 물결이 퍼지며 물방울 소리가 난다. 물결은 봤는데 소리가 없으면 볼륨을 올리게.
            아이콘을 위, 문구를 아래에 둬서 문구 길이가 바뀌어도 아이콘은 가운데에 그대로다 */}
        <button
          className="flex cursor-pointer flex-col items-center gap-2.5 px-2 py-1 text-[11px] uppercase tracking-[0.32em] text-[#8a8e97] transition-colors duration-300 hover:text-[#d4d6db] disabled:pointer-events-none"
          onClick={testSound}
          disabled={entered}
        >
          <span className="relative grid size-5 place-items-center">
            <Headphones size={13} strokeWidth={1.5} aria-hidden />
            {ripples.map((id) => (
              <span
                key={id}
                className="intro-ripple absolute inset-0 rounded-full border border-current"
                onAnimationEnd={() => setRipples((r) => r.filter((x) => x !== id))}
                aria-hidden
              />
            ))}
          </span>
          <span aria-live="polite">
            {tested ? "turn it up if you didn't hear it" : "tap to test sound"}
          </span>
        </button>
        <div className="flex h-12 items-center">
          {ready ? (
            // 홈 오버레이 링크와 같은 모양: hover하면 글자 아래 밑줄이 왼쪽에서 자란다 (index.css .home-link)
            <button
              className="intro-rise home-link cursor-pointer font-pretendard text-[15px] text-[#d4d4d4] transition-colors duration-300 hover:text-white disabled:pointer-events-none"
              onClick={enter}
              disabled={entered}
            >
              Enter <span aria-hidden>→</span>
            </button>
          ) : (
            <div
              className="flex items-center gap-4"
              role="progressbar"
              aria-label="Loading"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
            >
              <div className="h-px w-40 overflow-hidden bg-[#ffffff1f]">
                <div
                  className="h-full origin-left bg-[#d9d9d9] transition-transform duration-500 ease-out"
                  style={{ transform: `scaleX(${shown.current / 100})` }}
                />
              </div>
              <span className="w-[4ch] text-right text-[11px] tabular-nums tracking-[0.2em] text-[#8a8e97]">
                {percent}%
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
