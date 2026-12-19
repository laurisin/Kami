import test from 'node:test';
import assert from 'node:assert/strict';
import {
  attemptExitApplication,
  blurActiveInputForFullscreen,
  enterFullscreenSafe,
  exitFullscreenSafe,
  FullscreenDocumentLike,
  FullscreenElementLike,
  getFullscreenElement,
  isFullscreenSupported,
  subscribeFullscreenChange,
} from './fullscreen';

test('getFullscreenElement and isFullscreenSupported handle standard & vendor-prefixed APIs', () => {
  const elMock = {} as unknown as Element;

  assert.equal(getFullscreenElement(null), null);
  assert.equal(getFullscreenElement({ fullscreenElement: elMock }), elMock);
  assert.equal(getFullscreenElement({ webkitFullscreenElement: elMock }), elMock);
  assert.equal(getFullscreenElement({ mozFullScreenElement: elMock }), elMock);
  assert.equal(getFullscreenElement({ msFullscreenElement: elMock }), elMock);

  assert.equal(isFullscreenSupported(null, {}), false);
  assert.equal(isFullscreenSupported({}, null), false);
  assert.equal(
    isFullscreenSupported({ fullscreenEnabled: false }, { requestFullscreen: async () => {} }),
    false
  );
  assert.equal(
    isFullscreenSupported(
      { fullscreenEnabled: false, webkitFullscreenEnabled: true },
      { webkitRequestFullscreen: async () => {} }
    ),
    true
  );
  assert.equal(
    isFullscreenSupported({ fullscreenEnabled: true }, { requestFullscreen: async () => {} }),
    true
  );
  assert.equal(isFullscreenSupported({ fullscreenEnabled: true }, {}), false);
});

test('enterFullscreenSafe blurs focused inputs and falls back cleanly on rejected options dict or vendor API', async () => {
  let blurred = false;
  const doc: FullscreenDocumentLike = {
    activeElement: {
      tagName: 'input',
      blur: () => {
        blurred = true;
      },
    },
  };

  // Standard element where { navigationUI: 'hide' } throws TypeError on old WebView, plain requestFullscreen succeeds
  const calls: Array<unknown> = [];
  const flakyEl: FullscreenElementLike = {
    requestFullscreen: async (opts) => {
      calls.push(opts ?? null);
      if (opts) {
        throw new TypeError('Invalid navigationUI dictionary');
      }
    },
  };
  const res = await enterFullscreenSafe(flakyEl, doc);
  assert.equal(blurred, true);
  assert.equal(res.ok, true);
  assert.deepEqual(calls, [{ navigationUI: 'hide' }, null]);

  // Non-input button element is NOT blurred
  let buttonBlurred = false;
  blurActiveInputForFullscreen({
    activeElement: {
      tagName: 'BUTTON',
      blur: () => {
        buttonBlurred = true;
      },
    },
  });
  assert.equal(buttonBlurred, false);

  // Falls back to webkitRequestFullscreen when requestFullscreen fails
  let webkitCalled = false;
  const webkitEl: FullscreenElementLike = {
    requestFullscreen: async () => {
      throw new Error('Blocked');
    },
    webkitRequestFullscreen: async () => {
      webkitCalled = true;
    },
  };
  const webkitRes = await enterFullscreenSafe(webkitEl, null);
  assert.equal(webkitCalled, true);
  assert.equal(webkitRes.ok, true);

  // Fails gracefully when all APIs reject
  const failEl: FullscreenElementLike = {
    requestFullscreen: async () => {
      throw new Error('User gesture required');
    },
  };
  const failRes = await enterFullscreenSafe(failEl, null);
  assert.equal(failRes.ok, false);
  assert.equal(failRes.error, 'User gesture required');
});

test('exitFullscreenSafe & subscribeFullscreenChange handle vendor events and cleanup cleanly', async () => {
  let exited = false;
  const docWithWebkit: FullscreenDocumentLike = {
    webkitExitFullscreen: async () => {
      exited = true;
    },
  };
  const exitRes = await exitFullscreenSafe(docWithWebkit);
  assert.equal(exitRes.ok, true);
  assert.equal(exited, true);

  const listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();
  const docWithEvents: FullscreenDocumentLike = {
    addEventListener: (type, fn) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    },
    removeEventListener: (type, fn) => {
      listeners.get(type)?.delete(fn);
    },
  };
  let changes = 0;
  let errors = 0;
  const unsubscribe = subscribeFullscreenChange(
    docWithEvents,
    () => {
      changes += 1;
    },
    () => {
      errors += 1;
    }
  );
  assert.ok(listeners.get('fullscreenchange')?.size === 1);
  assert.ok(listeners.get('webkitfullscreenchange')?.size === 1);
  assert.ok(listeners.get('fullscreenerror')?.size === 1);
  for (const fn of listeners.get('webkitfullscreenchange') ?? []) {
    if (typeof fn === 'function') fn({} as Event);
  }
  for (const fn of listeners.get('fullscreenerror') ?? []) {
    if (typeof fn === 'function') fn({} as Event);
  }
  assert.equal(changes, 1);
  assert.equal(errors, 1);

  unsubscribe();
  assert.equal(listeners.get('fullscreenchange')?.size, 0);
  assert.equal(listeners.get('webkitfullscreenchange')?.size, 0);
  assert.equal(listeners.get('fullscreenerror')?.size, 0);
});

test('attemptExitApplication stops audio, exits fullscreen, prefers native bridges, and triggers UI fallback when close is blocked', async () => {
  // 1. Browser blocks window.close() -> triggers onFallback after stopping audio & exiting fullscreen
  let stopped = 0;
  let fsExited = 0;
  let fallbackTriggered = 0;
  const activeFsEl = {} as unknown as Element;
  const doc: FullscreenDocumentLike = {
    fullscreenElement: activeFsEl,
    exitFullscreen: async () => {
      fsExited += 1;
    },
  };
  const outcomeBlocked = await attemptExitApplication({
    doc,
    win: {
      closed: false,
      close: () => {
        // simulated browser block leaving closed === false
      },
    },
    stopAudio: () => {
      stopped += 1;
    },
    onFallback: () => {
      fallbackTriggered += 1;
    },
  });
  assert.equal(outcomeBlocked, 'fallback');
  assert.equal(stopped, 1);
  assert.equal(fsExited, 1);
  assert.equal(fallbackTriggered, 1);

  // 2. Native Capacitor/WebView bridge -> exits via native without showing fallback
  let nativeCalls = 0;
  let nativeFallback = 0;
  const outcomeNative = await attemptExitApplication({
    doc: null,
    win: {
      Capacitor: {
        Plugins: {
          App: {
            exitApp: () => {
              nativeCalls += 1;
            },
          },
        },
      },
    },
    stopAudio: () => {},
    onFallback: () => {
      nativeFallback += 1;
    },
  });
  assert.equal(outcomeNative, 'native');
  assert.equal(nativeCalls, 1);
  assert.equal(nativeFallback, 0);

  // 3. Allowed window.close() sets win.closed = true -> returns closed without fallback
  const closeableWin = {
    closed: false,
    close: () => {
      closeableWin.closed = true;
    },
  };
  const outcomeClosed = await attemptExitApplication({
    doc: null,
    win: closeableWin,
    stopAudio: () => {},
    onFallback: () => {
      assert.fail('Should not invoke fallback when window closes cleanly');
    },
  });
  assert.equal(outcomeClosed, 'closed');
});
