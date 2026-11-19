import { create } from "zustand";

// NONE: 인트로(시작 전) · HOME: 첫 화면(좌측 오버레이 + 우측 맥북) · EXPLORE: 전체 3D 둘러보기 · SCREEN: 맥북 화면
export const OverlayTypes = {
  NONE: "none",
  HOME: "home",
  EXPLORE: "explore",
  SCREEN: "screen",
} as const;

export type OverlayTypes = (typeof OverlayTypes)[keyof typeof OverlayTypes];

export interface OverlayType {
  active: boolean;
  type: OverlayTypes;
  lowDpr: boolean;
  prev: OverlayTypes; // SCREEN에서 back을 누르면 돌아갈 곳 (HOME 또는 EXPLORE)
  setActive: (newActive: boolean) => void;
  setType: (newType: OverlayTypes) => void;
  setLowDpr: (newState: boolean) => void;
  setPrev: (newPrev: OverlayTypes) => void;
}

export interface FullsceenType {
  fullscreen: boolean;
  setFullscreen: (newState: boolean) => void;
}

export interface DiveType {
  dive: boolean;
  setDive: (newState: boolean) => void;
}

export const useOverlay = create<OverlayType>((set) => ({
  active: false,
  type: OverlayTypes.NONE,
  lowDpr: false,
  prev: OverlayTypes.HOME,
  setActive: (newActive: boolean) => {
    set({ active: newActive });
  },
  setType: (newType: OverlayTypes) => {
    set({ type: newType });
  },
  setLowDpr: (newState: boolean) => {
    set({ lowDpr: newState });
  },
  setPrev: (newPrev: OverlayTypes) => {
    set({ prev: newPrev });
  },
}));

export const useFullscreen = create<FullsceenType>((set) => ({
  fullscreen: false,
  setFullscreen: (newState: boolean) => {
    set({ fullscreen: newState });
  },
}));

export const useDive = create<DiveType>((set) => ({
  dive: false,
  setDive: (newState: boolean) => {
    set({ dive: newState });
  },
}));
