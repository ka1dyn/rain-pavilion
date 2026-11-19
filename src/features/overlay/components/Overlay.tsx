import { OverlayTypes, useAudio, useDive, useOverlay } from "@/shared/stores";
import { useShallow } from "zustand/shallow";
import { useMemo } from "react";
import RightNav from "./RightNav";
import RadioNav from "./RadioNav";
import useCameraAnim from "@/shared/hooks/useCameraAnim";

interface HomeOverlayProps {
  screenClick: () => void;
  exploreClick: () => void;
}

interface ExploreOverlayProps {
  screenClick: () => void;
  homeClick: () => void;
}

interface ScreenOverlayProps {
  backClick: () => void;
}

// 홈(첫 화면). 디자인은 다음 단계에서 다시 한다 (지금은 흐름 확인용 배치)
function HomeOverlay({ screenClick, exploreClick }: HomeOverlayProps) {
  return (
    <div>
      <RightNav />
      <RadioNav />

      <div className="absolute left-[8vw] top-1/2 -translate-y-1/2 flex flex-col gap-6 text-[#e5e5e5] animate-slide-up">
        <p className="text-sm tracking-[0.2em] text-[#a3a3a3]">KA1DYN'S WORKSPACE</p>
        <h1 className="text-6xl font-light">Rain Pavilion</h1>
        <div className="flex gap-8 text-lg">
          <button
            className="pointer-events-auto cursor-pointer hover:text-white text-[#c9c9c9]"
            onClick={screenClick}
          >
            {"projects >"}
          </button>
          <button
            className="pointer-events-auto cursor-pointer hover:text-white text-[#c9c9c9]"
            onClick={exploreClick}
          >
            {"explore >"}
          </button>
        </div>
      </div>
    </div>
  );
}

function ExploreOverlay({ screenClick, homeClick }: ExploreOverlayProps) {
  return (
    <div>
      {/* Left nav */}
      <RightNav />

      <button
        className="absolute top-10 left-10 text-xl lg:text-2xl text-[#c9c9c9] font-medium animate-slide-up pointer-events-auto cursor-pointer hover:text-white"
        onClick={homeClick}
      >
        {"< home"}
      </button>

      {/* Screen btn */}
      <button
        className={`
                w-34 h-11 px-5 py-2.5 bg-transparent text-[#c9c9c9] text-[18px]/[18px] font-medium font-roboto  select-none
                border-t border-b border-[#ffffff2c]
                absolute left-1/2 -translate-x-1/2 bottom-18
                
                cursor-pointer pointer-events-auto
                animate-slide-up
                transition-all duration-300 ease-in-out
                
                hover:text-white

                before:content-[''] before:absolute before:top-0 before:right-0 before:h-px before:w-0 before:bg-white
                before:transition-all before:duration-400 before:ease-in-out
                hover:before:w-full hover:before:duration-800

                after:content-[''] after:absolute after:bottom-0 after:left-0 after:h-px after:w-0 after:bg-white
                after:transition-all after:duration-400 after:ease-in-out
                hover:after:w-full hover:after:duration-800
            `}
        onClick={screenClick}
      >
        {"screen >"}
      </button>
    </div>
  );
}

function ScreenOverlay({ backClick }: ScreenOverlayProps) {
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
    <div>
      {/* Left nav */}
      <RightNav />

      <div className="flex flex-col absolute top-10 left-10 h-fit gap-2 text-xl sm:flex-row sm:gap-5 lg:text-2xl">
        <button
          className="
            animate-slide-up
           pointer-events-auto
            text-[#c9c9c9] font-medium 
            hover:cursor-pointer hover:text-white
        "
          onClick={backClick}
        >
          {"< back"}
        </button>

        <div className="w-0.5 bg-gray-400 scale-y-60"></div>

        <button
          className="animate-slide-up
          pointer-events-auto
          text-[#c9c9c9] font-medium
          hover:cursor-pointer hover:text-white
      "
          onClick={diveClick}
        >
          {"dive in"}
        </button>
      </div>
    </div>
  );
}

export default function Overlay() {
  const { active, type } = useOverlay(
    useShallow((state) => ({
      active: state.active,
      type: state.type,
    })),
  );
  const { toHome, toExplore, toScreen, back } = useCameraAnim();

  const RenderOverlay = useMemo(() => {
    switch (type) {
      case OverlayTypes.HOME:
        return <HomeOverlay screenClick={toScreen} exploreClick={toExplore} />;
      case OverlayTypes.EXPLORE:
        return <ExploreOverlay screenClick={toScreen} homeClick={toHome} />;
      case OverlayTypes.SCREEN:
        return <ScreenOverlay backClick={back} />;
      default:
        return null;
    }
  }, [type, toHome, toExplore, toScreen, back]);

  return (
    <div className="absolute w-full h-screen pointer-events-none z-10000000">
      {active && RenderOverlay}
    </div>
  );
}
