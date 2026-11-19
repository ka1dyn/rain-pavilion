import { addAfterEffect, useThree } from "@react-three/fiber";
import { useEffect } from "react";
import { useReady, useStart } from "@/shared/stores";
import { captureBackdrop } from "./backdrop";

// 3D 캔버스 안에 둔다. 인트로 동안(start 전) 장면이 그려질 때마다 그 프레임을 인트로 배경으로 복사한다.
// - 그리기 직후(addAfterEffect, 같은 작업 안)에 복사해야 preserveDrawingBuffer 없이도 내용이 남아 있다.
// - 첫 프레임 뒤에는 렌더 루프가 멈추므로(Scene의 covered) 복사는 몇 번뿐이다.
//   텍스처·맥북 화면이 자리 잡도록 잠시 뒤 몇 번 더 그리게 하고, 창 크기가 바뀌면 다시 그려져 다시 복사된다.
export default function IntroCapture() {
  const start = useStart((s) => s.start);
  const frameReady = useReady((s) => s.frameReady);
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);

  useEffect(() => {
    if (start) return;
    return addAfterEffect(() => {
      if (useReady.getState().frameReady && !useStart.getState().start)
        captureBackdrop(gl.domElement);
    });
  }, [start, gl]);

  useEffect(() => {
    if (!frameReady || start) return;
    const ids = [250, 1000, 2500, 5000].map((ms) =>
      setTimeout(() => invalidate(), ms),
    );
    return () => ids.forEach(clearTimeout);
  }, [frameReady, start, invalidate]);

  return null;
}
