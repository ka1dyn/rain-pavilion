import { create } from "zustand";

export interface StartType {
  start: boolean; // 인트로에서 start를 눌렀다 (3D 루프·소리 시작)
  introDone: boolean; // 인트로 전환(물감 번짐)까지 끝나 인트로 화면을 내렸다
  setStart: (newStart: boolean) => void;
  setIntroDone: (newState: boolean) => void;
}

export interface ReadyType {
  frameReady: boolean;
  textureReady: boolean;
  screenReady: boolean;
  setFrameReady: (newState: boolean) => void;
  setTextureReady: (newState: boolean) => void;
  setScreenReady: (newState: boolean) => void;
}

export const useStart = create<StartType>((set) => ({
  start: false,
  introDone: false,
  setStart: (newStart: boolean) => {
    set({ start: newStart });
  },
  setIntroDone: (newState: boolean) => {
    set({ introDone: newState });
  },
}));

export const useReady = create<ReadyType>((set) => ({
  frameReady: false,
  textureReady: false,
  screenReady: false,
  setFrameReady: (newState: boolean) => {
    set({ frameReady: newState });
  },
  setTextureReady: (newState: boolean) => {
    set({ textureReady: newState });
  },
  setScreenReady: (newState: boolean) => {
    set({ screenReady: newState });
  },
}));
