import { useFrame } from "@react-three/fiber";
import { appliedDpr, targetDpr } from "../dpr";

// 캔버스 해상도 배율(DPR, ../dpr.ts)을 그리기 직전에 바꾼다.
// 11-26: 예전에는 <Canvas dpr>로 넘겨서, 맥북 화면 모드에서 back을 누르는 순간(React 커밋 중) 캔버스 크기가 0.6 → 1.5배로 바뀌었다.
// 크기가 바뀌면 그려 둔 내용이 비워지는데, 다음 프레임을 그리기 전에 브라우저가 한 번 합성하면
// 투명한 빈 캔버스 너머로 그 뒤의 맥북 화면 DOM(창을 거의 채운 배경화면)이 1~2프레임 비쳐 깜빡였다.
// useFrame 안에서 바꾸면 R3F가 그 자리에서 크기를 바꾸고 같은 프레임에 바로 그린다 -> 빈 캔버스가 합성될 틈이 없다.
export default function DprControl() {
  useFrame(({ setDpr }) => {
    const target = targetDpr();
    if (target === appliedDpr.current) return;
    appliedDpr.current = target;
    setDpr(target);
  });
  return null;
}
