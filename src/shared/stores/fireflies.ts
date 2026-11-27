import { create } from "zustand";

// 마우스 반딧불이 켜기·끄기 (화면 왼쪽 아래 상태 줄의 토글, overlay/components/FireflyToggle.tsx).
// 실험실 스위치(scene.cursorFireflies)와 따로 둔다: 둘 다 켜져 있어야 보인다.
// 고른 값은 다음 방문에도 이어지게 localStorage에 남긴다.
const KEY = "cursorFireflies";

function load() {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export interface CursorFirefliesType {
  cursorFireflies: boolean;
  setCursorFireflies: (on: boolean) => void;
}

export const useCursorFireflies = create<CursorFirefliesType>((set) => ({
  cursorFireflies: load(),
  setCursorFireflies: (on: boolean) => {
    try {
      localStorage.setItem(KEY, on ? "on" : "off");
    } catch {
      // 저장이 막힌 환경(사생활 보호 모드 등)에서는 이번 방문에만 적용한다
    }
    set({ cursorFireflies: on });
  },
}));
