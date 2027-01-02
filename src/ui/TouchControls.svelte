<script lang="ts">
  import type { GameController } from '../app/gameController.ts';
  import { i18n } from '../i18n/store.svelte.ts';

  interface Props {
    controller: GameController;
    stickZone?: HTMLElement | null;
    stickBase?: HTMLElement | null;
    stickRing?: HTMLElement | null;
    stickKnob?: HTMLElement | null;
    btnPulse?: HTMLElement | null;
    btnAction?: HTMLElement | null;
  }

  let {
    controller,
    stickZone = $bindable(null),
    stickBase = $bindable(null),
    stickRing = $bindable(null),
    stickKnob = $bindable(null),
    btnPulse = $bindable(null),
    btnAction = $bindable(null)
  }: Props = $props();

  const ui = $derived(controller.ui);
  let btnEatEl = $state<HTMLButtonElement | null>(null);
  let lastEatTouchMs = 0;

  $effect(() => {
    const el = btnEatEl;
    if (!el) return;
    const onTouchStart = (e: TouchEvent): void => {
      e.preventDefault();
      lastEatTouchMs = Date.now();
      controller.eatBerry();
    };
    const onClick = (): void => {
      if (Date.now() - lastEatTouchMs < 400) return;
      controller.eatBerry();
    };
    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('click', onClick);
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('click', onClick);
    };
  });
</script>

<div id="touch-layer" class={{ hidden: ui.isTitle }} aria-hidden={ui.isTitle}>
  <div id="stick-zone" bind:this={stickZone}></div>
  <div id="stick-base" bind:this={stickBase}>
    <div id="stick-ring" bind:this={stickRing}></div>
    <div id="stick-knob" bind:this={stickKnob}></div>
  </div>

  <div id="action-cluster">
    <button
      id="btn-eat"
      class={['touch-mini', { hidden: !ui.hud.eatVisible }]}
      type="button"
      aria-label={i18n.t('hud.eatBerryAria')}
      bind:this={btnEatEl}
    >
      <span class="mini-dot berry"></span>
      <span id="eat-count">{i18n.formatNumber(ui.hud.berryCount)}</span>
    </button>
    <button
      id="btn-action"
      class={['touch-btn secondary', { hidden: !ui.hud.actionVisible }]}
      type="button"
      bind:this={btnAction}
    >
      <span id="action-label">{ui.hud.actionLabel}</span>
    </button>
    <button
      id="btn-pulse"
      class={['touch-btn primary', { 'in-cave': ui.hud.inCave, cooling: ui.hud.cooling }]}
      style:--cd-pct="{ui.hud.cdPct}%"
      type="button"
      aria-label={i18n.t('hud.pulseAria')}
      bind:this={btnPulse}
    >
      <span id="pulse-label">{ui.hud.pulseLabel}</span>
    </button>
  </div>
</div>

<style>
  #touch-layer {
    position: fixed;
    inset: 0;
    z-index: 14;
    pointer-events: none;
    touch-action: none;
    -webkit-touch-callout: none;
  }

  #stick-zone {
    position: absolute;
    left: 0;
    top: 72px;
    bottom: 0;
    width: 100%;
    pointer-events: auto;
    touch-action: none;
  }

  #stick-base {
    position: fixed;
    width: 96px;
    height: 96px;
    margin-left: -48px;
    margin-top: -48px;
    border-radius: 50%;
    border: 2px solid rgba(246, 239, 224, 0.36);
    background: rgba(24, 30, 26, 0.22);
    display: flex;
    align-items: center;
    justify-content: center;
    opacity: 0;
    pointer-events: none;
    transition: opacity 90ms ease;
    --stretch: 0;
  }

  #stick-base:global(.active) {
    opacity: 0.92;
  }

  #stick-ring {
    position: absolute;
    left: 50%;
    top: 50%;
    width: var(--ring-size, 164px);
    height: var(--ring-size, 164px);
    border-radius: 50%;
    border: 2px dashed rgba(240, 168, 63, 0.42);
    background: radial-gradient(circle, transparent 58%, rgba(240, 168, 63, 0.05) 100%);
    transform: translate(-50%, -50%);
    pointer-events: none;
    transition: border-color 110ms ease, opacity 120ms ease, box-shadow 110ms ease;
  }

  #stick-base:global(.in-cave) #stick-ring {
    border-color: rgba(73, 212, 194, 0.46);
    background: radial-gradient(circle, transparent 58%, rgba(73, 212, 194, 0.05) 100%);
  }

  #stick-base:global(.arming) #stick-ring {
    border-style: solid;
    border-color: rgba(255, 212, 115, calc(0.55 + var(--stretch, 0) * 0.45));
    box-shadow: 0 0 calc(10px + var(--stretch, 0) * 18px) rgba(255, 200, 88, calc(0.2 + var(--stretch, 0) * 0.4));
  }

  #stick-base:global(.in-cave.arming) #stick-ring {
    border-color: rgba(124, 245, 226, calc(0.58 + var(--stretch, 0) * 0.42));
    box-shadow: 0 0 calc(10px + var(--stretch, 0) * 18px) rgba(73, 212, 194, calc(0.22 + var(--stretch, 0) * 0.4));
  }

  #stick-base:global(.cooling) #stick-ring {
    border-style: dotted;
    border-color: rgba(246, 239, 224, 0.2);
    background: none;
    box-shadow: none;
    opacity: 0.45;
  }

  #stick-base:global(.ring-off) #stick-ring,
  #stick-base:global(.dash-blocked) #stick-ring {
    display: none;
  }

  #stick-ring:global(.burst) {
    animation: stick-ring-burst 260ms ease-out;
  }

  #stick-base:global(.bounce-burst)::after {
    content: '';
    position: absolute;
    inset: -6px;
    border-radius: 50%;
    border: 2px solid rgba(255, 212, 115, 0.85);
    pointer-events: none;
    animation: stick-bounce-burst 260ms ease-out;
  }

  #stick-base:global(.in-cave.bounce-burst)::after {
    border-color: rgba(124, 245, 226, 0.9);
  }

  @keyframes stick-ring-burst {
    0% {
      transform: translate(-50%, -50%) scale(0.96);
      opacity: 1;
      border-style: solid;
      box-shadow: 0 0 22px rgba(255, 212, 115, 0.65);
    }
    100% {
      transform: translate(-50%, -50%) scale(1.16);
      opacity: 0.15;
      box-shadow: 0 0 0 rgba(255, 212, 115, 0);
    }
  }

  @keyframes stick-bounce-burst {
    0% {
      transform: scale(0.75);
      opacity: 0.95;
    }
    100% {
      transform: scale(1.42);
      opacity: 0;
    }
  }

  #stick-knob {
    position: relative;
    z-index: 1;
    width: 38px;
    height: 38px;
    border-radius: 50%;
    background: rgba(246, 239, 224, 0.78);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.32);
    transition: background 90ms ease, box-shadow 90ms ease;
  }

  #stick-base:global(.arming) #stick-knob {
    background: rgba(255, 226, 150, 0.94);
    box-shadow: 0 0 calc(8px + var(--stretch, 0) * 14px) rgba(255, 200, 88, calc(0.28 + var(--stretch, 0) * 0.45));
  }

  #stick-base:global(.in-cave.arming) #stick-knob {
    background: rgba(164, 250, 236, 0.94);
    box-shadow: 0 0 calc(8px + var(--stretch, 0) * 14px) rgba(73, 212, 194, calc(0.28 + var(--stretch, 0) * 0.45));
  }

  #action-cluster {
    position: fixed;
    right: calc(16px + env(safe-area-inset-right));
    bottom: calc(56px + env(safe-area-inset-bottom));
    display: flex;
    align-items: flex-end;
    gap: 12px;
    pointer-events: none;
    touch-action: none;
  }

  .touch-btn {
    pointer-events: auto;
    touch-action: none;
    min-width: 72px;
    height: 72px;
    padding: 0 14px;
    border-radius: 999px;
    border: 2px solid rgba(246, 239, 224, 0.35);
    color: #1f241e;
    font-family: "Nunito", sans-serif;
    font-size: 13px;
    font-weight: 800;
    letter-spacing: 0.02em;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    text-align: center;
    box-shadow: 0 10px 26px rgba(0, 0, 0, 0.35);
    cursor: pointer;
    transition: transform 80ms ease;
  }

  .touch-btn.primary {
    background: linear-gradient(145deg, #ffd473, #ea9d34);
    width: 88px;
    height: 88px;
  }

  .touch-btn.secondary {
    background: rgba(246, 239, 224, 0.9);
    min-width: 74px;
    max-width: 150px;
    height: 74px;
  }

  .touch-btn:global(.pressed) {
    transform: scale(0.92);
  }

  #btn-pulse {
    position: relative;
    overflow: hidden;
    width: 72px;
    height: 72px;
    padding: 0 8px;
    font-size: 13px;
    line-height: 1.1;
  }

  #btn-pulse::before {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: 999px;
    background: conic-gradient(rgba(16, 22, 18, 0.56) var(--cd-pct, 0%), transparent 0%);
    pointer-events: none;
  }

  #btn-pulse span {
    position: relative;
    z-index: 1;
  }

  #btn-pulse.cooling {
    opacity: 0.85;
  }

  #btn-pulse.in-cave {
    background: linear-gradient(145deg, #7cf5e2, #38b8a8);
  }

  .touch-mini {
    pointer-events: auto;
    touch-action: none;
    height: 44px;
    padding: 0 12px;
    margin-bottom: 6px;
    border-radius: 999px;
    border: 1px solid var(--panel-border);
    background: var(--panel-bg);
    color: var(--text-main);
    font-weight: 800;
    font-size: 12px;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    cursor: pointer;
  }

  .mini-dot.berry {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: #eb5d6c;
  }

  @media (max-height: 480px) and (orientation: landscape) {
    #action-cluster {
      bottom: calc(16px + env(safe-area-inset-bottom));
    }
    .touch-btn.primary {
      width: 76px;
      height: 76px;
    }
    .touch-btn.secondary {
      height: 62px;
      min-width: 66px;
    }
  }

  @media (min-width: 900px) {
    #action-cluster {
      bottom: calc(56px + env(safe-area-inset-bottom));
    }
  }
</style>
