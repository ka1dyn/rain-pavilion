import { create } from "zustand";

export interface SoundVolType {
  music: number;
  rain: number;
  lightning: number;
  setMusic: (newState: number) => void;
  setRain: (newState: number) => void;
  setLightning: (newState: number) => void;
}

export interface AudioType {
  audioActive: boolean;
  audioPrev: boolean;
  setAudioActive: (newState: boolean) => void;
  setAudioPrev: (newState: boolean) => void;
}

// 기본 음량 (0~1). 11-26: 노래는 조금 줄이고 빗소리를 조금 키웠다 (이전: 둘 다 0.5)
export const DEFAULT_VOL = { music: 0.35, rain: 0.6 };

export const useSoundVol = create<SoundVolType>((set) => ({
  music: DEFAULT_VOL.music,
  rain: DEFAULT_VOL.rain,
  lightning: 0.5,
  setMusic: (newVol: number) => {
    set({ music: newVol });
  },
  setRain: (newVol: number) => {
    set({ rain: newVol });
  },
  setLightning: (newVol: number) => {
    set({ lightning: newVol });
  },
}));

export const useAudio = create<AudioType>((set) => ({
  audioActive: true,
  audioPrev: false,
  setAudioActive: (newState: boolean) => set({ audioActive: newState }),
  setAudioPrev: (newState: boolean) => set({ audioPrev: newState }),
}));
