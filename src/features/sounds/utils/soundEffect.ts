import { Audio } from "three";
import gsap from "gsap";

export function fadeOutAndPause(audio: Audio, duration = 2) {
  gsap.killTweensOf(audio.gain.gain);

  gsap.to(audio.gain.gain, {
    value: 0,
    duration: duration,
    ease: "power1.inOut",
    onComplete: () => {
      audio.pause();
    },
  });
}

// 줄이다가 멈추고 처음 위치로 되감는다 (pause와 달리 stop은 재생 위치를 0으로 돌린다).
// 다음 fadeInAndPlay가 처음부터 튼다. 줄이는 도중에 fadeInAndPlay가 불리면 그 tween이 이 tween을 지워 멈추지 않는다
export function fadeOutAndStop(audio: Audio, duration = 2) {
  gsap.killTweensOf(audio.gain.gain);

  gsap.to(audio.gain.gain, {
    value: 0,
    duration: duration,
    ease: "power1.inOut",
    // 음소거로 이미 멈춰(pause) 있어도 stop은 재생 위치만 0으로 돌린다 (three Audio.stop)
    onComplete: () => {
      audio.stop();
    },
  });
}

export function fadeInAndPlay(audio: Audio, duration = 2, volume = 0.5) {
  gsap.killTweensOf(audio.gain.gain);

  if (!audio.isPlaying) audio.play();

  gsap.to(audio.gain.gain, {
    value: volume,
    duration: duration,
    ease: "power1.inOut",
  });
}
