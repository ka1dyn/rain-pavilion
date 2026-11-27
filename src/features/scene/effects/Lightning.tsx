import * as THREE from "three";
import { random } from "maath";
import { useCallback, useEffect, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { useSound } from "@/features/sounds/hooks/useSound";
import { DEFAULT_VOL, useSoundVol, useStart, useAudio } from "@/shared/stores";
import { useLab } from "@/features/lab/store";
import { fadeInAndPlay, fadeOutAndPause } from "@/features/sounds/utils/soundEffect";
import { LIGHTNING, LIGHTNING_HEX, LIGHTNING_STRIKE } from "../lightningUniforms";

const THUNDER_AT_DEFAULT = 0.5; // 기본 빗소리일 때 천둥 음량

// 번개: 섬광 리듬(maath FlashGen) + 천둥 소리 + 섬광 세기.
// 예전에는 구름(Cloud.tsx) 안에 있어서 밤 씬에서 구름을 끄면(8e397e7) 번개도 같이 사라졌다.
// 이제 구름과 따로 켜고 끈다.
//
// 섬광이 닿는 곳:
// - PBR 재질(퍼걸러·맥북·소품·타일 바닥·돌 지형): 아래 pointLight. ReflectLayer 안에 두면 물웅덩이 반사에서도 번쩍인다.
//   DirectLights가 환경맵 세기도 함께 올려 퍼걸러 아래까지 고르게 밝힌다.
// - 조명을 받지 않는 셰이더(잔디·수면·하늘): 공유 uniform LIGHTNING (lightningUniforms.ts)
const MAX_LIGHT = 6.5; // 예전 번개 라이트 최대 세기 (2.5 ~ 6.5)

// 오프닝 번개(strikeLightning): 정해 둔 세 번의 번쩍임 [시작 s, 끝 s, 세기]. 세 번을 넘기지 않는다 (광과민 배려)
const STRIKE_PULSES: [number, number, number][] = [
  [0, 0.09, 1],
  [0.09, 0.14, 0.2],
  [0.14, 0.26, 0.85],
  [0.26, 0.32, 0.25],
  [0.32, 0.4, 0.65],
];
const STRIKE_END = 0.4;
const STRIKE_DECAY = 0.45; // 마지막 번쩍임이 사그라드는 시간 (s)
const STRIKE_GAIN = 1.3; // 평소 번개보다 세게
// 천둥 소리에서 바로 크게 터지는 구간 (thunder.mp3 4.64s에 첫 굉음)
const STRIKE_THUNDER = { offset: 4.6, duration: 4 };

function strikeEnvelope(t: number) {
  if (t < STRIKE_END) {
    const p = STRIKE_PULSES.find(([a, b]) => t >= a && t < b);
    return p ? p[2] : 0;
  }
  const k = (t - STRIKE_END) / STRIKE_DECAY;
  return k >= 1 ? 0 : STRIKE_PULSES[STRIKE_PULSES.length - 1][2] * (1 - k) * (1 - k);
}

// 진행 중인 평소 번개를 끄고 다음 번개를 지금부터 다시 10~25초 뒤로 미룬다
function postponeBurst(flash: random.FlashGen, now: number) {
  flash.currentCount = 0;
  flash.isDecaying = false;
  flash.flashIntensity = 0;
  flash.scheduleNextBurst(now);
}

export default function Lightning() {
  const lightRef = useRef<THREE.PointLight>(null!);
  // 꺼도 섬광 계산(LIGHTNING)은 계속한다. visible=false인 조명은 셰이더의 조명 수에서 빠진다
  const lightOn = useLab((s) => s.scene.lightningLight);
  const audioActive = useAudio((state) => state.audioActive);
  const [flash] = useState(
    () =>
      new random.FlashGen({
        count: 8,
        minDuration: 40,
        maxDuration: 200,
        minInterval: 10000,
        maxInterval: 25000,
      }),
  );
  const start = useStart((state) => state.start);
  const rain = useSoundVol((state) => state.rain);

  const { soundRef, isReady } = useSound("audio/thunder.mp3");

  useEffect(() => {
    if (!isReady || !start) return;
    // 천둥은 빗소리 음량을 따르되, 기본 빗소리에서 예전 크기(0.5)가 되게 둔다.
    // 11-26에 기본 빗소리를 0.5 → 0.6으로 올리면서 천둥까지 같이 커지지 않게 했다
    soundRef.current.gain.gain.value = rain * (THUNDER_AT_DEFAULT / DEFAULT_VOL.rain);
  }, [isReady, start, rain]);

  useEffect(() => {
    if (!isReady || !start) return;
    if (audioActive) {
      fadeInAndPlay(soundRef.current, rain);
    } else {
      fadeOutAndPause(soundRef.current, rain);
    }
  }, [audioActive]);

  const playThunder = useCallback(() => {
    const thunder = soundRef.current;
    if (!isReady || !start) return;

    const thundertype = [
      { start: 4, end: 12 },
      { start: 18, end: 26 },
      { start: 28, end: 33 },
    ];
    const playType = thundertype[Math.floor(Math.random() * 3)];
    thunder.offset = playType.start;
    thunder.duration = playType.end - playType.start;

    const delay = Math.random() * 2 + 0.5;
    thunder.play(delay);
  }, [isReady, start, soundRef]);

  // 오프닝 번개의 천둥: Enter를 누른 클릭으로 소리가 준비되는(isReady) 즉시 지연 없이
  const thunderPending = useRef(false);
  const playStrikeThunder = useCallback(() => {
    if (!isReady || !start) return false;
    const thunder = soundRef.current;
    if (thunder.isPlaying) thunder.stop();
    thunder.offset = STRIKE_THUNDER.offset;
    thunder.duration = STRIKE_THUNDER.duration;
    thunder.play();
    return true;
  }, [isReady, start, soundRef]);
  useEffect(() => {
    if (thunderPending.current && playStrikeThunder()) thunderPending.current = false;
  }, [playStrikeThunder]);

  // 실험실 "번개 바로 보기" 버튼
  const now = useLab((s) => s.scene.lightningNow);
  useEffect(() => {
    if (now > 0) flash.burst();
  }, [now, flash]);

  // 언마운트되면 섬광이 켜진 채로 남지 않게 끈다
  useEffect(
    () => () => {
      LIGHTNING.value = 0;
    },
    [],
  );

  const prevCnt = useRef<number>(0);
  const strikeAt = useRef(-1);
  useFrame((state, delta) => {
    const strength = useLab.getState().scene.lightningStrength;
    const now = state.clock.elapsedTime;

    // 오프닝 번개를 받으면 정해 둔 번쩍임을 시작하고, 평소 번개는 지금부터 다시 10~25초 뒤로 미룬다
    if (LIGHTNING_STRIKE.pending) {
      LIGHTNING_STRIKE.pending = false;
      if (LIGHTNING_STRIKE.flash) strikeAt.current = now;
      postponeBurst(flash, now);
      prevCnt.current = 0;
      if (!playStrikeThunder()) thunderPending.current = true;
    }

    // 섬광 하나가 켜져 있는 동안 매 프레임 세기를 흔들어 깜빡이게 하고, 꺼질 때는 FlashGen의 감쇠를 따른다
    const impulse = flash.update(now, delta);
    let f = impulse > 0 ? impulse * (0.4 + 0.6 * Math.random()) * strength : 0;
    if (strikeAt.current >= 0) {
      const t = now - strikeAt.current;
      if (t > STRIKE_END + STRIKE_DECAY) strikeAt.current = -1;
      else f = Math.max(f, strikeEnvelope(t) * (0.85 + 0.15 * Math.random()) * strength * STRIKE_GAIN);
    }
    LIGHTNING.value = f;
    lightRef.current.intensity = f * MAX_LIGHT;

    // 버스트가 시작될 때 천둥을 예약한다
    if (flash.currentCount != 0 && prevCnt.current == 0) playThunder();
    prevCnt.current = flash.currentCount;
  });

  return (
    <pointLight
      // 땅 확산광 굽기(ground/groundBake.ts)가 이 이름으로 번개 라이트를 뺀다
      name="lightning"
      ref={lightRef}
      visible={lightOn}
      color={LIGHTNING_HEX}
      intensity={0}
      decay={0.3}
      position={[0, 10, 0]}
    />
  );
}
