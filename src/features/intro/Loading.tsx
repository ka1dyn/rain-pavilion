import { useState } from "react";
import { useReady, useStart } from "@/shared/stores";
import usePreloadImage from "@/shared/hooks/usePreloadImage";
import { PUBLIC_IMAGES } from "@/shared/constants/images";
import useCameraAnim from "@/shared/hooks/useCameraAnim";
import RainGlass, { type TitleLayout } from "./rain/RainGlass";

// 인트로: 비 내리는 창 너머로 장면이 번져 보이고, 김 너머에서 제목이 떠오른다.
// enter를 누르면 3D 루프와 소리를 켜고, 누른 곳부터 유리가 걷히며 홈 화면이 올라온다.
// 소리를 켜려면 사용자의 클릭이 필요해서(브라우저 자동재생 정책) 자동으로 넘어가지 않는다.

const TITLE = { serif: "Rain", sans: "Pavilion" };
// 맥북 화면에서 바로 쓰는 이미지. 배열을 모듈에 둬서 렌더마다 새 배열이 되지 않게 한다
const PRELOAD = [
  PUBLIC_IMAGES.LOGO,
  PUBLIC_IMAGES.DOG,
  PUBLIC_IMAGES.DOG_THUMBNAIL,
  PUBLIC_IMAGES.BIKE_THUMBNAIL,
  PUBLIC_IMAGES.CITY_THUMBNAIL,
  PUBLIC_IMAGES.FOLDER,
];
const REVEAL_SECONDS = 1.8;
// 걷기가 이만큼 진행됐을 때 홈 오버레이를 띄운다 (오버레이가 걷힘과 함께 올라온다)
const HOME_AT = 0.55;
// 두 번째 방문부터는 제목을 바로 띄운다
const VISITED_KEY = "rain-pavilion:visited";

const visitedBefore = () => {
  try {
    const v = sessionStorage.getItem(VISITED_KEY) === "1";
    sessionStorage.setItem(VISITED_KEY, "1");
    return v;
  } catch {
    return false;
  }
};

export default function Loading() {
  const setStart = useStart((state) => state.setStart);
  const setIntroDone = useStart((state) => state.setIntroDone);
  const frameReady = useReady((state) => state.frameReady);
  const { isReady: preloadReady } = usePreloadImage(PRELOAD);
  const { enterHome } = useCameraAnim();
  const [quick] = useState(visitedBefore);
  const [layout, setLayout] = useState<TitleLayout | null>(null);
  const [origin, setOrigin] = useState<{ x: number; y: number } | null>(null);
  const ready = frameReady && preloadReady;

  const enter = (e: React.MouseEvent) => {
    if (origin || !ready) return;
    // 키보드로 누르면 좌표가 0이라 버튼 가운데에서 시작한다
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.clientX || r.left + r.width / 2;
    const y = e.clientY || r.top + r.height / 2;
    setOrigin({ x, y });
    setStart(true);
    setTimeout(enterHome, REVEAL_SECONDS * HOME_AT * 1000);
  };

  return (
    <div
      className={`absolute top-0 z-10000001 h-screen w-screen ${origin ? "pointer-events-none" : "bg-[#05070c]"}`}
    >
      <RainGlass
        title={TITLE}
        textIn
        reveal={origin}
        revealSeconds={REVEAL_SECONDS}
        onRevealDone={() => setIntroDone(true)}
        onLayout={setLayout}
      />
      <h1 className="sr-only">
        {TITLE.serif} {TITLE.sans}
      </h1>

      {layout && (
        <div
          className={`absolute inset-x-0 flex flex-col items-center gap-9 font-pretendard transition-all duration-500 ease-out ${origin ? "-translate-y-2 opacity-0 blur-sm" : ""}`}
          style={{ top: layout.bottom + 36 }}
        >
          <p
            className="intro-rise font-roboto text-[11px] uppercase tracking-[0.32em] text-[#b9bcc4]"
            style={{ animationDelay: quick ? "0.2s" : "1.4s" }}
          >
            ka1dyn&apos;s workspace · best with sound
          </p>
          <div
            className="intro-rise h-12"
            style={{ animationDelay: quick ? "0.35s" : "1.9s" }}
          >
            {ready ? (
              <button
                className="group cursor-pointer rounded-full border border-[#ffffff4d] px-8 py-3 text-[15px] text-[#ececec] transition-colors duration-300 hover:border-[#f2f0ec] hover:bg-[#f2f0ec] hover:text-[#111]"
                onClick={enter}
              >
                Enter <span aria-hidden>↘</span>
              </button>
            ) : (
              <p className="flex h-12 items-center font-roboto text-[11px] uppercase tracking-[0.32em] text-[#8a8e97]">
                loading
                <span className="intro-dots" aria-hidden />
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
