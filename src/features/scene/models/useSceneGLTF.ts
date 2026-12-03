import { useGLTF } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { useEffect } from "react";
import type * as THREE from "three";
import { KTX2Loader } from "three-stdlib";
import { warmupTextures } from "../utils/warmupTextures";

// 장면 GLB 로더. art/scripts에서 만든 GLB는 meshopt(메시)와 KTX2(텍스처)로 압축되어 있다.
// - meshopt 해독기는 three-stdlib에 들어 있어 외부 CDN이 필요 없다.
// - KTX2 트랜스코더는 public/basis/에 둔다 (three/examples/jsm/libs/basis에서 복사).
// - Draco는 쓰지 않는다. drei 기본값은 gstatic CDN에서 해독기를 받는다.

let ktx2: KTX2Loader | null = null;
export function ktx2Loader(gl: THREE.WebGLRenderer) {
  if (!ktx2) ktx2 = new KTX2Loader().setTranscoderPath("/basis/").detectSupport(gl);
  return ktx2;
}

// KTX2 텍스처 한 장. 같은 URL은 한 번만 읽는다 (Suspense에서 use()로 기다린다). three 로딩 매니저를 거치므로 인트로 진행 바에 잡힌다
const ktx2Textures = new Map<string, Promise<THREE.Texture>>();
export function loadKTX2(gl: THREE.WebGLRenderer, url: string) {
  let p = ktx2Textures.get(url);
  if (!p) {
    p = ktx2Loader(gl).loadAsync(url);
    ktx2Textures.set(url, p);
  }
  return p;
}

export function useSceneGLTF(url: string) {
  const gl = useThree((s) => s.gl);
  const gltf = useGLTF(url, false, true, (loader) => loader.setKTX2Loader(ktx2Loader(gl)));

  // 셰이더 컴파일과 텍스처 올리기를 첫 프레임 전에 끝낸다 (처음 보일 때 끊기지 않게)
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    gl.compile(scene, camera);
    warmupTextures(scene, gl);
  }, [gl, scene, camera, gltf]);

  return gltf;
}
