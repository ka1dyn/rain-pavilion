import { useAudio, useDive, useOverlay } from "@/shared/stores";

// dive 들어가기·나가기. 맥북 화면 아이콘(DiveIcon), 휴대폰 홈 화면의 exit(MobileHome),
// 휴대폰에서 맥북에 도착할 때(useCameraAnim의 toScreen)가 같이 쓴다 (12-03).
// dive 중에는 화면 모드 오버레이(back)를 숨기고 소리를 끈다. 나가면 소리를 들어오기 전 상태로 돌린다

export function enterDive() {
  const audio = useAudio.getState();
  useOverlay.getState().setActive(false);
  useDive.getState().setDive(true);
  audio.setAudioPrev(audio.audioActive);
  audio.setAudioActive(false);
}

export function exitDive() {
  const audio = useAudio.getState();
  useOverlay.getState().setActive(true);
  useDive.getState().setDive(false);
  audio.setAudioActive(audio.audioPrev);
}
