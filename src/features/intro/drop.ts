import { AudioContext as ThreeAudioContext } from "three";

// 인트로 소리 확인용 물방울 "똑". 파일 없이 합성한다.
// 빗소리는 Enter 뒤 천둥과 함께 처음 들리도록 아껴 두고, 여기서는 방울 하나만 떨어뜨린다.
// three의 AudioContext를 같이 써서, 이 클릭이 장면 소리의 자동재생 잠금도 미리 풀어 준다.

// 방울 하나: 사인파 음높이가 짧게 치솟고 빠르게 사라진다
function plink(ctx: AudioContext, out: AudioNode, at: number, pitch: number, level: number) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(pitch, at);
  osc.frequency.exponentialRampToValueAtTime(pitch * 2.6, at + 0.06);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(level, at + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.2);
  osc.connect(gain).connect(out);
  osc.start(at);
  osc.stop(at + 0.22);
}

export function playDrop() {
  const ctx = ThreeAudioContext.getContext() as AudioContext;
  if (ctx.state === "suspended") void ctx.resume();
  const at = ctx.currentTime + 0.01;
  // 높은음을 조금 깎아 귀에 덜 찌르게
  const tone = ctx.createBiquadFilter();
  tone.type = "lowpass";
  tone.frequency.value = 2400;
  tone.connect(ctx.destination);
  plink(ctx, tone, at, 520, 0.32);
  // 빈 공간에 울리는 작은 잔향 방울
  plink(ctx, tone, at + 0.11, 640, 0.06);
}
