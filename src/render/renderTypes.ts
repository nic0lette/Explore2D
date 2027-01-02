/**
 * Rendering-layer type contracts (kept out of src/core/types.ts so core stays 100% DOM-free).
 */

export interface ParticleEmitOptions {
  count?: number;
  speed?: number;
  color?: string;
  size?: number;
  life?: number;
  gravity?: number;
  spread?: number;
  angle?: number;
  vyBias?: number;
  ring?: boolean;
  streak?: boolean;
}

export interface ParticleViewport {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface ParticleSystem {
  emit: (x: number, y: number, opts?: ParticleEmitOptions) => void;
  addCallout: (x: number, y: number, text: string, color?: string) => void;
  update: (dt: number) => void;
  render: (ctx: CanvasRenderingContext2D, view?: ParticleViewport) => void;
  clear: () => void;
}

export interface CaveRenderInsets {
  top?: number;
  bottom?: number;
}
