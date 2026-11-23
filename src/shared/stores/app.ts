import { create } from "zustand";

export interface StartType {
  start: boolean; // 인트로에서 start를 눌렀다 (3D 루프·소리 시작)
  introDone: boolean; // 인트로 화면(로딩·Enter)을 내렸다. Enter 뒤 장면이 처음 그려진 순간 (하드컷)
  cinematic: boolean; // Enter 뒤 오프닝 연출(제목·카메라 이동) 중. 끝나거나 Skip하면 false
  setStart: (newStart: boolean) => void;
  setIntroDone: (newState: boolean) => void;
  setCinematic: (newState: boolean) => void;
}

export interface ReadyType {
  frameReady: boolean;
  textureReady: boolean;
  setFrameReady: (newState: boolean) => void;
  setTextureReady: (newState: boolean) => void;
}

export const useStart = create<StartType>((set) => ({
  start: false,
  introDone: false,
  cinematic: false,
  setStart: (newStart: boolean) => {
    set({ start: newStart });
  },
  setIntroDone: (newState: boolean) => {
    set({ introDone: newState });
  },
  setCinematic: (newState: boolean) => {
    set({ cinematic: newState });
  },
}));

export const useReady = create<ReadyType>((set) => ({
  frameReady: false,
  textureReady: false,
  setFrameReady: (newState: boolean) => {
    set({ frameReady: newState });
  },
  setTextureReady: (newState: boolean) => {
    set({ textureReady: newState });
  },
}));
