import { cn } from "@/shared/utils";
import { CornerShade, STATUS_TEXT, StatusItems } from "./StatusCorner";

// 탐험(전체 3D): 조작을 가리지 않게 최소한만 둔다.
// 왼쪽 위 홈으로 돌아가기, 왼쪽 아래 홈과 같은 시간·소리 아이콘.
// 맥북은 장면에서 직접 눌러 연다 (scene/mac/Mac.tsx). 11-26: 오른쪽 아래 "Open the MacBook"·오른쪽 위 아이콘들은 뺐다.
interface ExploreOverlayProps {
  homeClick: () => void;
}

export default function ExploreOverlay({ homeClick }: ExploreOverlayProps) {
  return (
    <div className="font-pretendard text-[#d4d4d4]">
      <CornerShade />

      {/* 11-26: 15px에서 키웠다. 위아래 여백(py)은 주지 않는다 (밑줄이 여백 아래로 내려간다, index.css .home-link) */}
      <button
        className="home-link absolute left-6 top-7 animate-slide-up pointer-events-auto cursor-pointer text-[18px] hover:text-white md:left-10 md:top-9"
        onClick={homeClick}
      >
        <span aria-hidden>←</span> home
      </button>

      {/* 잠깐 보였다 사라지는 안내 */}
      <p className="absolute inset-x-0 bottom-24 text-center font-roboto text-[11px] uppercase tracking-[0.28em] text-[#bdbdbd] animate-hint">
        drag to look around · click the macbook to open it
      </p>

      <div
        className={cn(
          "absolute bottom-0 left-0 flex items-center gap-7 px-6 pb-7 animate-slide-up md:px-10",
          STATUS_TEXT,
        )}
      >
        <StatusItems fireflies />
      </div>
    </div>
  );
}
