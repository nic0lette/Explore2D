/**
 * PWA Service Worker registration (production only, stable './sw.js' URL),
 * install prompt capture, manifest version fetch, and share link helper.
 */

import { fetchAppVersion, getShareUrl } from './persistence.ts';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}

export interface PwaServiceOptions {
  onVersion: (version: string) => void;
  onCanInstall: (canInstall: boolean) => void;
}

export function createPwaService(opts: PwaServiceOptions) {
  let deferredPrompt: BeforeInstallPromptEvent | null = null;
  let mounted = false;

  function attach(): () => void {
    mounted = true;

    fetchAppVersion().then((ver) => {
      if (mounted && ver) opts.onVersion(ver);
    });

    const onBeforeInstall = (e: Event): void => {
      e.preventDefault();
      deferredPrompt = e as BeforeInstallPromptEvent;
      opts.onCanInstall(true);
    };
    const onAppInstalled = (): void => {
      deferredPrompt = null;
      opts.onCanInstall(false);
    };
    const onLoad = (): void => {
      if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
      navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' }).catch(() => {});
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    window.addEventListener('load', onLoad);

    return () => {
      mounted = false;
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
      window.removeEventListener('load', onLoad);
    };
  }

  async function install(): Promise<void> {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    await deferredPrompt.userChoice.catch(() => {});
    deferredPrompt = null;
    opts.onCanInstall(false);
  }

  async function copyShareUrl(seed: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(getShareUrl(seed));
      return true;
    } catch {
      return false;
    }
  }

  return { attach, install, copyShareUrl };
}
