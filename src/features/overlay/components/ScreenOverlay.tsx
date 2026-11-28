interface ScreenOverlayProps {
  backClick: () => void;
}

// 화면 모드 오버레이: 왼쪽 위 back만 둔다 (탐험 화면의 home과 같은 모양).
// 11-28: dive in은 맥북 화면 안 오른쪽 아래 아이콘으로 옮겼다 (screen/components/DiveIcon.tsx).
//   오버레이에 두면 맥북 화면이 창을 거의 채워(SCREEN_FILL 0.9) 화면 모서리와 겹쳤다
export default function ScreenOverlay({ backClick }: ScreenOverlayProps) {
  return (
    <div className="font-pretendard text-[#d4d4d4]">
      {/* 11-26: 탐험의 home과 같은 크기로 키웠다 (15px → 18px). 오른쪽 위 아이콘들은 뺐다 */}
      <div className="absolute left-6 top-7 flex items-center gap-6 text-[18px] animate-slide-up md:left-10 md:top-9">
        <button
          className="home-link pointer-events-auto cursor-pointer hover:text-white"
          onClick={backClick}
        >
          <span aria-hidden>←</span> back
        </button>
      </div>
    </div>
  );
}
