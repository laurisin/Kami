export interface FullscreenElementLike {
  requestFullscreen?: (options?: { navigationUI?: 'auto' | 'hide' | 'show' }) => Promise<void> | void;
  webkitRequestFullscreen?: () => Promise<void> | void;
  webkitRequestFullScreen?: () => Promise<void> | void;
  mozRequestFullScreen?: () => Promise<void> | void;
  msRequestFullscreen?: () => Promise<void> | void;
}

export interface FullscreenDocumentLike {
  fullscreenElement?: Element | null;
  webkitFullscreenElement?: Element | null;
  mozFullScreenElement?: Element | null;
  msFullscreenElement?: Element | null;
  fullscreenEnabled?: boolean;
  webkitFullscreenEnabled?: boolean;
  activeElement?: { tagName?: string; isContentEditable?: boolean; blur?: () => void } | null;
  exitFullscreen?: () => Promise<void> | void;
  webkitExitFullscreen?: () => Promise<void> | void;
  webkitCancelFullScreen?: () => Promise<void> | void;
  mozCancelFullScreen?: () => Promise<void> | void;
  msExitFullscreen?: () => Promise<void> | void;
  addEventListener?: (type: string, listener: EventListenerOrEventListenerObject) => void;
  removeEventListener?: (type: string, listener: EventListenerOrEventListenerObject) => void;
}

export interface ExitBridgeWindowLike {
  close?: () => void;
  closed?: boolean;
  Capacitor?: { Plugins?: { App?: { exitApp?: () => Promise<void> | void } } };
  Android?: { exitApp?: () => void };
  AndroidBridge?: { exitApp?: () => void };
  __TAURI__?: { process?: { exit?: (code?: number) => Promise<void> | void } };
}

export function getFullscreenElement(doc: FullscreenDocumentLike | null | undefined): Element | null {
  if (!doc) return null;
  return (
    doc.fullscreenElement ??
    doc.webkitFullscreenElement ??
    doc.mozFullScreenElement ??
    doc.msFullscreenElement ??
    null
  );
}

export function isFullscreenSupported(
  doc: FullscreenDocumentLike | null | undefined,
  el: FullscreenElementLike | null | undefined
): boolean {
  if (!doc || !el) return false;
  if (doc.fullscreenEnabled === false && doc.webkitFullscreenEnabled !== true) {
    return false;
  }
  return Boolean(
    el.requestFullscreen ||
      el.webkitRequestFullscreen ||
      el.webkitRequestFullScreen ||
      el.mozRequestFullScreen ||
      el.msRequestFullscreen
  );
}

export function blurActiveInputForFullscreen(doc: FullscreenDocumentLike | null | undefined): void {
  const active = doc?.activeElement;
  if (!active || typeof active.blur !== 'function') return;
  const tag = (active.tagName ?? '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || active.isContentEditable) {
    try {
      active.blur();
    } catch {
      // ignore blur errors in synthetic/headless environments
    }
  }
}

export async function enterFullscreenSafe(
  el: FullscreenElementLike | null | undefined,
  doc?: FullscreenDocumentLike | null
): Promise<{ ok: boolean; error?: string }> {
  if (!el) return { ok: false, error: 'Missing target element' };
  blurActiveInputForFullscreen(doc);

  if (typeof el.requestFullscreen === 'function') {
    try {
      await el.requestFullscreen({ navigationUI: 'hide' });
      return { ok: true };
    } catch {
      // Older Android WebViews / embedded browsers throw TypeError on options dict; retry cleanly without options
      try {
        await el.requestFullscreen();
        return { ok: true };
      } catch (err) {
        if (
          !el.webkitRequestFullscreen &&
          !el.webkitRequestFullScreen &&
          !el.mozRequestFullScreen &&
          !el.msRequestFullscreen
        ) {
          return { ok: false, error: err instanceof Error ? err.message : 'Fullscreen rejected' };
        }
      }
    }
  }

  const fallbacks = [
    el.webkitRequestFullscreen,
    el.webkitRequestFullScreen,
    el.mozRequestFullScreen,
    el.msRequestFullscreen,
  ];
  for (let i = 0; i < fallbacks.length; i++) {
    const fn = fallbacks[i];
    if (typeof fn === 'function') {
      try {
        await fn.call(el);
        return { ok: true };
      } catch (err) {
        if (i === fallbacks.length - 1) {
          return { ok: false, error: err instanceof Error ? err.message : 'Fullscreen failed' };
        }
      }
    }
  }

  return { ok: false, error: 'Fullscreen API unavailable' };
}

export async function exitFullscreenSafe(
  doc: FullscreenDocumentLike | null | undefined
): Promise<{ ok: boolean }> {
  if (!doc) return { ok: false };
  const exitMethods = [
    doc.exitFullscreen,
    doc.webkitExitFullscreen,
    doc.webkitCancelFullScreen,
    doc.mozCancelFullScreen,
    doc.msExitFullscreen,
  ];
  for (let i = 0; i < exitMethods.length; i++) {
    const fn = exitMethods[i];
    if (typeof fn === 'function') {
      try {
        await fn.call(doc);
        return { ok: true };
      } catch {
        // try next vendor fallback
      }
    }
  }
  return { ok: false };
}

const FULLSCREEN_CHANGE_EVENTS = [
  'fullscreenchange',
  'webkitfullscreenchange',
  'mozfullscreenchange',
  'MSFullscreenChange',
] as const;

const FULLSCREEN_ERROR_EVENTS = ['fullscreenerror', 'webkitfullscreenerror'] as const;

export function subscribeFullscreenChange(
  doc: FullscreenDocumentLike | null | undefined,
  onChange: () => void,
  onError?: () => void
): () => void {
  if (!doc || typeof doc.addEventListener !== 'function' || typeof doc.removeEventListener !== 'function') {
    return () => {};
  }
  for (const evt of FULLSCREEN_CHANGE_EVENTS) {
    doc.addEventListener(evt, onChange);
  }
  if (onError) {
    for (const evt of FULLSCREEN_ERROR_EVENTS) {
      doc.addEventListener(evt, onError);
    }
  }
  return () => {
    for (const evt of FULLSCREEN_CHANGE_EVENTS) {
      doc.removeEventListener?.(evt, onChange);
    }
    if (onError) {
      for (const evt of FULLSCREEN_ERROR_EVENTS) {
        doc.removeEventListener?.(evt, onError);
      }
    }
  };
}

export async function attemptExitApplication(options: {
  doc?: FullscreenDocumentLike | null;
  win?: ExitBridgeWindowLike | null;
  stopAudio: () => void | Promise<void>;
  onFallback: () => void;
}): Promise<'native' | 'closed' | 'fallback'> {
  const { doc, win, stopAudio, onFallback } = options;

  try {
    await stopAudio();
  } catch {
    // ensure exit continues even if audio context cleanup rejects
  }

  if (getFullscreenElement(doc)) {
    await exitFullscreenSafe(doc);
  }

  try {
    const capExit = win?.Capacitor?.Plugins?.App?.exitApp;
    if (typeof capExit === 'function') {
      await capExit();
      return 'native';
    }
    const androidExit = win?.Android?.exitApp ?? win?.AndroidBridge?.exitApp;
    if (typeof androidExit === 'function') {
      androidExit();
      return 'native';
    }
    const tauriExit = win?.__TAURI__?.process?.exit;
    if (typeof tauriExit === 'function') {
      await tauriExit(0);
      return 'native';
    }
  } catch {
    // fall through to window.close / UI fallback
  }

  try {
    if (typeof win?.close === 'function') {
      win.close();
    }
  } catch {
    // ignore browser close blocks
  }

  if (win?.closed) {
    return 'closed';
  }

  onFallback();
  return 'fallback';
}
