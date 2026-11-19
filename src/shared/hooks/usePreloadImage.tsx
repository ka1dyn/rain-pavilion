import { useEffect, useRef, useState } from "react";

const preloadImage = (src: string) => {
  console.log(`${src} preload start`);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.src = src;
    img.onload = resolve;
    img.onerror = reject;
  });
};

export default function usePreloadImage(imagePaths: string[]) {
  const [isReady, setIsReady] = useState<boolean>(false);
  const lastPathsRef = useRef<string[]>([]);

  useEffect(() => {
    // If imagePaths are same, block load images
    const isSame =
      lastPathsRef.current.length === imagePaths.length &&
      lastPathsRef.current.every((path, i) => path === imagePaths[i]);

    if (isSame) return;

    lastPathsRef.current = imagePaths;

    if (imagePaths.length === 0) {
      setIsReady(true);
      return;
    }

    // 렌더마다 새 배열이 와도(내용이 같으면 위에서 돌아간다) 진행 중인 로드를 취소하지 않는다.
    // 예전에는 정리 함수가 로드를 취소한 뒤 다음 실행이 "같은 목록"이라 다시 시작하지 않아 isReady가 영영 false였다.
    // 결과는 목록이 지금도 같을 때만 반영한다.
    const paths = imagePaths;
    const loadAllImages = async () => {
      setIsReady(false);

      try {
        await Promise.all(paths.map((path) => preloadImage(path)));

        if (lastPathsRef.current === paths) {
          setIsReady(true);
          console.log("Complete all image preload");
        }
      } catch (error) {
        console.error("Error during image preload", error);
      }
    };

    loadAllImages();
  }, [imagePaths]);

  return {
    isReady,
  };
}
