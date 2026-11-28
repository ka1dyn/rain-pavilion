import { PUBLIC_IMAGES } from "@/shared/constants/images";
import { useAudio, useDive, useOverlay } from "@/shared/stores";

// 11-28: 맥북 화면 오른쪽 아래의 Dive 아이콘. 폴더(folder.png)와 같은 하늘색 전체 화면 화살표이고, 한 번 누르면 된다.
// 예전에는 dive in이 화면 모드 오버레이 왼쪽 위에 있어 맥북 화면에 가려졌고, 나가는 exit은 상단 바에 작게 있어 잘 안 보였다.
// dive 중에는 같은 자리의 아이콘이 exit으로 바뀐다. 멀리서 보는 대체 그림(ScreenImpostor)에도 같은 모양을 그린다.
export default function DiveIcon() {
  const dive = useDive((s) => s.dive);

  const toggle = () => {
    const audio = useAudio.getState();
    const overlay = useOverlay.getState();
    const { setDive } = useDive.getState();
    if (dive) {
      overlay.setActive(true);
      setDive(false);
      audio.setAudioActive(audio.audioPrev);
    } else {
      overlay.setActive(false);
      setDive(true);
      audio.setAudioPrev(audio.audioActive);
      audio.setAudioActive(false);
    }
  };

  const label = dive ? "exit" : "dive";

  return (
    <button
      className="group flex cursor-pointer flex-col items-center gap-1"
      onClick={toggle}
      aria-label={dive ? "Exit dive" : "Dive in"}
    >
      <div className="flex h-23 w-25 items-center justify-center">
        <img
          src={dive ? PUBLIC_IMAGES.DIVE_EXIT : PUBLIC_IMAGES.DIVE}
          className="pointer-events-none size-[75px] transition-[transform,filter] duration-300 group-hover:brightness-110 group-active:scale-95"
          alt=""
        />
      </div>
      <span className="text-center leading-none text-white lg:text-[18px]">
        {label}
      </span>
    </button>
  );
}
