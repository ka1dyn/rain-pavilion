import { PUBLIC_IMAGES } from "@/shared/constants/images";
import { useModalStore } from "../stores";
import { useRef } from "react";
import { useShallow } from "zustand/shallow";

export default function Folder({
  id,
  name,
  initModalX,
  initModalY,
}: {
  id: string;
  name: string;
  initModalX: number;
  initModalY: number;
}) {
  const folderRef = useRef<HTMLDivElement>(null!);
  // 이번 누름이 마우스인지 터치·펜인지 (pointerdown에서 기억해 click에서 본다)
  const lastPointer = useRef<string>("mouse");
  const { modalState, openModal, bringToFront } = useModalStore(
    useShallow((state) => ({
      ...state,
      modalState: state.modals[name],
    })),
  );

  const folderClick = () => {
    if (modalState?.isClosing) return;
    if (!modalState) {
      openModal(name, initModalX, initModalY);
    }
    bringToFront(name);
  };

  return (
    <div id={id} className="flex justify-center items-center">
      {/* 12-03: 마우스는 데스크톱처럼 한 번 눌러 선택, 두 번 눌러 연다.
          터치에는 믿을 만한 더블클릭이 없어서(두 번 탭은 확대) 터치·펜은 한 번 탭으로 연다.
          키보드(Enter·Space)로 누른 click은 detail이 0이라 그때도 연다.
          touch-action: manipulation으로 두 번 탭 확대와 탭 지연을 막는다 */}
      <button
        className={`flex flex-col items-center group cursor-pointer touch-manipulation`}
        onPointerDown={(e) => (lastPointer.current = e.pointerType)}
        onClick={(e) => {
          if (e.detail === 0 || lastPointer.current !== "mouse") folderClick();
        }}
        onDoubleClick={folderClick}
      >
        <div className="flex flex-col gap-1 items-center">
          <div
            ref={folderRef}
            className="flex justify-center items-center w-25 h-23 border-gray-400/70
            group-focus:bg-black/20 group-focus:border-2"
          >
            <img
              src={PUBLIC_IMAGES.FOLDER}
              className="w-20 h-auto pointer-events-none"
            ></img>
          </div>

          {/* Div for background wrap */}
          <div>
            <span className="break-all text-center lg:text-[18px] leading-none text-white group-focus:bg-blue-600">
              {name}
            </span>
          </div>
        </div>
      </button>
    </div>
  );
}
