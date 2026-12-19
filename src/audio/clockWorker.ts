export interface ReliableClockTimer {
  start: (onTick: () => void, intervalMs?: number) => void;
  stop: () => void;
  wake?: () => void;
  isRunning: () => boolean;
  dispose: () => void;
}

const WORKER_SCRIPT = `
let timerId = null;
let lastTickMs = 0;
self.onmessage = function (e) {
  const msg = e.data;
  if (!msg) return;
  if (msg.type === 'start') {
    if (timerId !== null) clearInterval(timerId);
    const ms = Math.max(10, Number(msg.intervalMs) || 20);
    lastTickMs = Date.now();
    timerId = setInterval(function () {
      const now = Date.now();
      const elapsedMs = now - lastTickMs;
      lastTickMs = now;
      self.postMessage({ type: 'tick', elapsedMs: elapsedMs, wakeGap: elapsedMs > ms * 10 });
    }, ms);
  } else if (msg.type === 'wake') {
    lastTickMs = Date.now();
    self.postMessage({ type: 'tick', elapsedMs: 0, wakeGap: true });
  } else if (msg.type === 'stop') {
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
  }
};
`;

export function createReliableClockTimer(): ReliableClockTimer {
  let worker: Worker | null = null;
  let blobUrl: string | null = null;
  let fallbackId: number | null = null;
  let tickCallback: (() => void) | null = null;
  let running = false;
  let activeIntervalMs = 20;

  const ensureWorker = (): Worker | null => {
    if (worker) return worker;
    if (
      typeof Worker === 'undefined' ||
      typeof Blob === 'undefined' ||
      typeof URL === 'undefined' ||
      typeof URL.createObjectURL !== 'function'
    ) {
      return null;
    }

    try {
      const blob = new Blob([WORKER_SCRIPT], { type: 'application/javascript' });
      blobUrl = URL.createObjectURL(blob);
      worker = new Worker(blobUrl);
      worker.onmessage = (e) => {
        if ((e.data === 'tick' || e.data?.type === 'tick') && running && tickCallback) {
          tickCallback();
        }
      };
      worker.onerror = () => {
        if (worker) {
          worker.terminate();
          worker = null;
        }
        if (blobUrl) {
          URL.revokeObjectURL(blobUrl);
          blobUrl = null;
        }
        if (running && tickCallback && fallbackId === null) {
          fallbackId = window.setInterval(() => {
            if (running) tickCallback?.();
          }, activeIntervalMs);
        }
      };
      return worker;
    } catch {
      if (blobUrl) {
        URL.revokeObjectURL(blobUrl);
        blobUrl = null;
      }
      worker = null;
      return null;
    }
  };

  const stop = () => {
    running = false;
    tickCallback = null;
    if (worker) {
      worker.postMessage({ type: 'stop' });
    }
    if (fallbackId !== null) {
      window.clearInterval(fallbackId);
      fallbackId = null;
    }
  };

  const start = (onTick: () => void, intervalMs = 20) => {
    stop();
    running = true;
    activeIntervalMs = Math.max(10, intervalMs);
    tickCallback = onTick;
    const w = ensureWorker();
    if (w) {
      w.postMessage({ type: 'start', intervalMs: activeIntervalMs });
    } else {
      fallbackId = window.setInterval(() => {
        if (running) tickCallback?.();
      }, activeIntervalMs);
    }
  };

  const wake = () => {
    if (!running || !tickCallback) return;
    const cb = tickCallback;
    const interval = activeIntervalMs;
    // Cleanly restart the single underlying interval so sleeping tabs / screen locks never stack timers
    stop();
    running = true;
    tickCallback = cb;
    activeIntervalMs = interval;
    const w = ensureWorker();
    if (w) {
      w.postMessage({ type: 'start', intervalMs: activeIntervalMs });
    } else {
      fallbackId = window.setInterval(() => {
        if (running) tickCallback?.();
      }, activeIntervalMs);
    }
    cb();
  };

  const isRunning = () => running;

  const dispose = () => {
    stop();
    if (worker) {
      worker.terminate();
      worker = null;
    }
    if (blobUrl) {
      URL.revokeObjectURL(blobUrl);
      blobUrl = null;
    }
  };

  return { start, stop, wake, isRunning, dispose };
}
