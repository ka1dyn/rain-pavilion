import { useAudio, useDive, useOverlay } from "@/shared/stores";
import { useShallow } from "zustand/shallow";
import RightNav from "./RightNav";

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
      <RightNav />

      <div className="absolute left-10 top-10 flex items-center gap-6 text-[15px] animate-slide-up">
        <button
          className="home-link pointer-events-auto cursor-pointer hover:text-white"
          onClick={backClick}
        >
          <span aria-hidden>←</span> back
        </button>
        <span className="h-3.5 w-px bg-[#ffffff40]" />
        <button
          className="home-link pointer-events-auto cursor-pointer hover:text-white"
          onClick={diveClick}
        >
          dive in <span aria-hidden>↗</span>
        </button>
      </div>
    </div>
  );
}
