import RightNav from "./RightNav";

// 탐험(전체 3D): 조작을 가리지 않게 최소한만 둔다.
// 맥북은 장면에서 직접 눌러도 열린다 (scene/mac/Mac.tsx).
interface ExploreOverlayProps {
  homeClick: () => void;
  screenClick: () => void;
}

export default function ExploreOverlay({
  homeClick,
  screenClick,
}: ExploreOverlayProps) {
  return (
    <div className="font-pretendard text-[#d4d4d4]">
      <RightNav />

      <button
        className="home-link absolute left-10 top-10 animate-slide-up pointer-events-auto cursor-pointer text-[15px] hover:text-white"
        onClick={homeClick}
      >
        <span aria-hidden>←</span> home
      </button>

      {/* 잠깐 보였다 사라지는 안내 */}
      <p className="absolute inset-x-0 bottom-24 text-center font-roboto text-[11px] uppercase tracking-[0.28em] text-[#bdbdbd] animate-hint">
        drag to look around · click the macbook to open it
      </p>

      <button
        className="home-link absolute bottom-10 right-10 animate-slide-up pointer-events-auto cursor-pointer text-[15px] hover:text-white"
        onClick={screenClick}
      >
        Open the MacBook <span aria-hidden>↗</span>
      </button>
    </div>
  );
}
