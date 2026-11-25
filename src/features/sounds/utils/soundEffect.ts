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

export function fadeInAndPlay(audio: Audio, duration = 2, volume = 0.5) {
  gsap.killTweensOf(audio.gain.gain);

  if (!audio.isPlaying) audio.play();

  gsap.to(audio.gain.gain, {
    value: volume,
    duration: duration,
    ease: "power1.inOut",
  });
}
