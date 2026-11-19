import FullscreenIcon from "../icons/fullscreen.svg?react";
import FullscreenExitIcon from "../icons/fullscreen_exit.svg?react";
import GithubIcon from "../icons/github.svg?react";
import AudioVisualizer from "./AudioVisualizer";
import { useAudio, useFullscreen } from "@/shared/stores";
import { useShallow } from "zustand/shallow";
import { cn } from "@/shared/utils";

interface LeftNavProps {
  fullActive?: boolean;
  githubActive?: boolean;
  soundActive?: boolean;
  className?: string; // 기본 위치(오른쪽 위)를 바꿀 때
}

export default function RightNav({
  fullActive = true,
  githubActive = true,
  soundActive = true,
  className,
}: LeftNavProps) {
  const fullscreen = useFullscreen((state) => state.fullscreen);
  const { audioActive, setAudioActive } = useAudio(
    useShallow((state) => ({
      audioActive: state.audioActive,
      setAudioActive: state.setAudioActive,
    })),
  );

  const toggleFullScreen = () => {
    if (!document.fullscreenElement) {
      // 전체 화면 진입
      document.documentElement.requestFullscreen().catch((err) => {
        console.error(`Error: ${err.message}`);
      });
    } else {
      // 전체 화면 해제
      document.exitFullscreen();
    }
  };

  const audioClick = () => {
    setAudioActive(!audioActive);
  };

  return (
    <div
      className={cn(
        "absolute h-8 right-8 top-10 flex items-center gap-6 *:w-8",
        className,
      )}
    >
      {/* Audio btn */}
      {soundActive && (
        <div
          className={`h-full relative group cursor-pointer pointer-events-auto`}
          onClick={audioClick}
        >
          <AudioVisualizer className="absolute w-6 h-4 bottom-1 left-1/2 -translate-x-1/2" />
        </div>
      )}

      {/* Github btn */}
      {githubActive && (
        <div
          className="h-full overflow-hidden flex items-center justify-center cursor-pointer pointer-events-auto group"
          onClick={() =>
            window.open(
              "https://github.com/ka1dyn",
              "_blank",
              "noopener,noreferrer",
            )
          }
        >
          <GithubIcon
            className="w-6 h-6 text-[#a3a3a3] group-hover:text-white transition-all duration-300 ease-out"
            viewBox="0 0 98 96"
            preserveAspectRatio="xMidYMid meet"
          />
        </div>
      )}

      {/* Full screen btn */}
      {fullActive && (
        <div className="">
          <button
            className="
                 flex justify-center items-center cursor-pointer pointer-events-auto"
            onClick={toggleFullScreen}
          >
            {fullscreen ? (
              <FullscreenExitIcon
                className={`w-8 h-8 transition-all duration-300 ease-out text-[#a3a3a3] hover:text-white`}
              />
            ) : (
              <FullscreenIcon
                className={`w-8 h-8 transition-all duration-300 ease-out text-[#a3a3a3] hover:text-white`}
              />
            )}
          </button>
        </div>
      )}
    </div>
  );
}
