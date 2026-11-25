import { useAudio, useDive, useOverlay } from "@/shared/stores";
import { useShallow } from "zustand/shallow";

interface ScreenOverlayProps {
  backClick: () => void;
}

export default function ScreenOverlay({ backClick }: ScreenOverlayProps) {
  const { audioActive, setAudioActive, setAudioPrev } = useAudio(
    useShallow((state) => ({
      ...state,
    })),
  );
  const setDive = useDive((state) => state.setDive);
  const setActive = useOverlay((state) => state.setActive);

  const diveClick = () => {
    setActive(false);
    setDive(true);
    setAudioPrev(audioActive);
    setAudioActive(false);
  };

  return (
    <div className="font-pretendard text-[#d4d4d4]">
      {/* 11-26: 탐험의 home과 같은 크기로 키웠다 (15px → 18px). 오른쪽 위 아이콘들은 뺐다 */}
      <div className="absolute left-6 top-7 flex items-center gap-6 text-[18px] animate-slide-up md:left-10 md:top-9">
        <button
          className="home-link pointer-events-auto cursor-pointer py-1.5 hover:text-white"
          onClick={backClick}
        >
          <span aria-hidden>←</span> back
        </button>
        <span className="h-4 w-px bg-[#ffffff40]" />
        <button
          className="home-link pointer-events-auto cursor-pointer py-1.5 hover:text-white"
          onClick={diveClick}
        >
          dive in <span aria-hidden>↗</span>
        </button>
      </div>
    </div>
  );
}
