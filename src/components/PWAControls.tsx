import React, { useEffect, useState } from 'react';
import { Download, WifiOff, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function isInstalledFullscreenPwa(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: fullscreen)').matches ||
    Boolean((window.navigator as { standalone?: boolean }).standalone)
  );
}

export function isRunningAsInstalledPwa(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.matchMedia('(display-mode: standalone)').matches ||
    Boolean((window.navigator as { standalone?: boolean }).standalone)
  );
}

export function usePWAInstall() {
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(() => isRunningAsInstalledPwa());
  const [isIOS] = useState(() =>
    typeof navigator !== 'undefined'
      ? /iPad|iPhone|iPod/.test(navigator.userAgent) &&
        !(window as unknown as { MSStream?: unknown }).MSStream
      : false
  );

  useEffect(() => {
    const standaloneMedia = window.matchMedia('(display-mode: standalone)');
    const fullscreenMedia = window.matchMedia('(display-mode: fullscreen)');
    const onDisplayChange = (e: MediaQueryListEvent) => {
      if (e.matches) setIsInstalled(true);
    };
    standaloneMedia.addEventListener('change', onDisplayChange);
    fullscreenMedia.addEventListener('change', onDisplayChange);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setIsInstalled(true);
      setInstallPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);

    return () => {
      standaloneMedia.removeEventListener('change', onDisplayChange);
      fullscreenMedia.removeEventListener('change', onDisplayChange);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const promptInstall = async (): Promise<boolean> => {
    if (!installPrompt) return false;
    await installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    if (outcome === 'accepted') {
      setInstallPrompt(null);
      return true;
    }
    return false;
  };

  return {
    canInstall: Boolean(installPrompt) && !isInstalled,
    isInstalled,
    isIOS: isIOS && !isInstalled,
    promptInstall,
  };
}

export const PWAInstallButton: React.FC = () => {
  const { canInstall, isIOS, isInstalled, promptInstall } = usePWAInstall();
  const [showIOSHint, setShowIOSHint] = useState(false);

  if (isInstalled || (!canInstall && !isIOS)) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (canInstall) {
            void promptInstall();
          } else if (isIOS) {
            setShowIOSHint(true);
          }
        }}
        data-testid="pwa-install-btn"
        aria-label="Install Kami Block app"
        title="Install offline standalone app on device"
        className="temple-bevel-btn h-[22px] px-1.5 bg-[#22d3ee] hover:bg-[#38bdf8] border border-[#d8dde8] rounded-[2px] font-mono-tabular text-[9px] font-extrabold uppercase text-[#08090e] flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
      >
        <Download className="w-2.5 h-2.5 shrink-0" />
        <span>Install</span>
      </button>

      {showIOSHint && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Install app instructions"
          className="fixed inset-0 z-50 bg-[#08090e]/85 flex items-center justify-center p-4"
        >
          <div className="temple-window max-w-xs w-full p-2.5 flex flex-col gap-2">
            <div className="temple-titlebar-blue px-2 py-1 flex items-center justify-between">
              <span className="font-mono-tabular text-[11px] font-extrabold uppercase text-[#d8dde8]">
                Install App
              </span>
              <button
                type="button"
                onClick={() => setShowIOSHint(false)}
                aria-label="Close install instructions"
                className="text-[#d8dde8] hover:text-[#22d3ee] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="font-mono-tabular text-[11px] text-[#d8dde8] leading-snug">
              Tap the browser Share icon and choose <strong className="text-[#c084fc]">Add to Home Screen</strong> to launch Kami Block fullscreen offline.
            </p>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <span
      data-testid="offline-badge"
      className="win95-status-pane px-1.5 py-[1px] font-mono-tabular text-[9px] font-extrabold text-[#c084fc] inline-flex items-center gap-1 whitespace-nowrap"
    >
      <WifiOff className="w-2.5 h-2.5 text-[#c084fc]" />
      OFFLINE
    </span>
  );
};
