/**
 * FIFO toast queue preventing simultaneous gameplay/story events from clobbering
 * earlier messages while deduplicating consecutive identical toasts.
 */

export interface ToastSnapshot {
  message: string;
  visible: boolean;
}

export function createToastQueue(maxSize = 4) {
  const queue: Array<{ message: string; duration: number }> = [];
  let activeMsg = '';
  let remaining = 0;

  function showNext(): void {
    const next = queue.shift();
    if (!next) {
      activeMsg = '';
      remaining = 0;
      return;
    }
    activeMsg = next.message;
    remaining = next.duration;
  }

  function push(message: string, duration = 2.4): void {
    if (!message) return;
    if (activeMsg === message && remaining > 0) {
      remaining = Math.max(remaining, duration);
      return;
    }
    const lastQueued = queue[queue.length - 1];
    if (lastQueued && lastQueued.message === message) return;

    if (!activeMsg) {
      activeMsg = message;
      remaining = duration;
      return;
    }
    if (queue.length >= maxSize) {
      queue.shift();
    }
    queue.push({ message, duration });
  }

  function tick(dt: number): boolean {
    if (!activeMsg) return false;
    remaining -= dt;
    if (remaining <= 0) {
      showNext();
      return true;
    }
    return false;
  }

  function clear(): void {
    queue.length = 0;
    activeMsg = '';
    remaining = 0;
  }

  function current(): ToastSnapshot {
    return {
      message: activeMsg,
      visible: activeMsg.length > 0
    };
  }

  return { push, tick, clear, current };
}

export type ToastQueue = ReturnType<typeof createToastQueue>;
