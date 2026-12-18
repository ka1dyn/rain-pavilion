import type { Dpr } from "@react-three/fiber";
import { useOverlay } from "@/shared/stores";
import { useLab } from "@/features/lab/store";
import { IS_MOBILE } from "@/shared/utils/device";

// 캔버스 해상도 배율(DPR). 바꾸는 일은 components/DprControl.tsx가 프레임 안에서 한다 (이유는 그 파일 주석).
//   기본 1~1.5 (레티나에서 1.5). 맥북 화면 모드(lowDpr)는 0.6: 화면 DOM이 창을 거의 덮어 장면이 잘 안 보인다.
//   모바일(shared/utils/device.ts)은 상한 1.3 (12-19): iPhone 진단에서 해상도를 줄이면 드랍이 사라졌다.
//   실험실 "DPR"을 고르면 그 값.
export const MAX_DPR = IS_MOBILE ? 1.3 : 1.5;
export const DEFAULT_DPR: Dpr = [1, MAX_DPR];
const LOW_DPR = 0.6;

// 지금 적용한 값. Scene이 다시 그려질 때 <Canvas dpr>도 이 값을 넘겨, R3F가 예전 값으로 되돌리지 않게 한다
export const appliedDpr: { current: Dpr } = { current: DEFAULT_DPR };

export function targetDpr(): Dpr {
  const lab = useLab.getState().dpr;
  if (lab !== "default") return lab;
  return useOverlay.getState().lowDpr ? LOW_DPR : DEFAULT_DPR;
}
