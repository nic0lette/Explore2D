export interface AudioSystem {
  play: (eventType: string, meta?: { combo?: number; streak?: number; stoneIndex?: number }) => void;
  unlock: () => AudioContext | null;
  suspend: () => void;
  destroy: () => void;
  isMuted: () => boolean;
  setMuted: (val: boolean) => boolean;
  toggleMute: () => boolean;
}
