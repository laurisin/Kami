import React, { useEffect, useRef } from 'react';
import {
  computeReverbPreDelayDivIndex,
  computeReverbPreDelaySec,
  formatMasterFxValue,
  formatReverbPreDelayDiv,
  knobNormToReverbLowCut,
  knobNormToReverbMix,
  knobNormToToneHz,
  REVERB_PRE_DELAY_DIVS,
  reverbLowCutToKnobNorm,
  reverbMixToKnobNorm,
  shouldAnimateScope,
  toneHzToKnobNorm,
} from '../audio/sequencerLogic';
import {
  DISTORTION_MODES,
  DistortionMode,
  HUMOR_DEFINITIONS,
  MASTER_FX_KNOBS,
  MasterFxParams,
  MasterKnobDefinition,
  PLATE_REVERB_KNOBS,
  QuantizeTarget,
  resolveTrackAccentColors,
  TRACK_ORDER,
  TrackHumorMap,
  TrackId,
} from '../audio/synthConfig';
import { RotaryKnob } from './RotaryKnob';
import { TouchSelect } from './TouchSelect';

interface MasterFxPanelProps {
  masterFx: MasterFxParams;
  analyser: AnalyserNode | null;
  isPlaying: boolean;
  activityUntilMs: number;
  bpm: number;
  seqLength: number;
  masterStepCount: number;
  stepCounts: Record<TrackId, number>;
  trackHumors: TrackHumorMap;
  getReductionDb: () => number;
  getSidechainDuckState?: () => { depth: number; reductionDb: number };
  remoteControlHalos?: Record<string, 'p1' | 'p2'>;
  isVisible?: boolean;
  onChangeMasterFx: <K extends keyof MasterFxParams>(key: K, value: MasterFxParams[K]) => void;
}

const COMP_RATIOS = [2, 4, 8, 16];
const COMP_KNOB_KEYS = ['scPump', 'compThresh', 'compRelease', 'makeupGain'] as const;
const DRIVE_KNOB_KEYS = ['distDrive', 'distTone'] as const;
const WILD_DRIVE_MODES = new Set<DistortionMode>(['shred', 'crush', 'chaos']);

const PRE_DELAY_SYNC_DIV_DEF: MasterKnobDefinition = {
  key: 'reverbPreDelayMs',
  label: 'Time',
  min: 0,
  max: REVERB_PRE_DELAY_DIVS.length - 1,
  step: 1,
  defaultValue: 4,
  unit: 'ms',
};

const LINE_B_SYNC_DIV_DEF: MasterKnobDefinition = {
  key: 'reverbLineBMs',
  label: 'Pre',
  min: 0,
  max: REVERB_PRE_DELAY_DIVS.length - 1,
  step: 1,
  defaultValue: 5,
  unit: 'ms',
};

function formatCompactDelayReadout(divLabel: string, ms: number): string {
  if (ms >= 1000) {
    return `${divLabel}·${(ms / 1000).toFixed(1)}s`;
  }
  return `${divLabel}·${ms}m`;
}

const GR_REF_FRACS = [0.5, 1.0] as const;

interface CanvasDims {
  w: number;
  h: number;
  dpr: number;
}

function syncCanvasDpr(canvas: HTMLCanvasElement): CanvasDims {
  const rect = canvas.getBoundingClientRect();
  // Cap DPR at 2 to prevent excessive GPU backing-store VRAM churn on budget Android tablets
  const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
  const cssW = rect.width > 1 ? rect.width : canvas.clientWidth || 120;
  const cssH = rect.height > 1 ? rect.height : canvas.clientHeight || 34;
  const targetW = Math.max(40, Math.round(cssW * dpr));
  const targetH = Math.max(20, Math.round(cssH * dpr));
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  return { w: canvas.width, h: canvas.height, dpr };
}

export const MasterFxPanel: React.FC<MasterFxPanelProps> = React.memo(({
  masterFx,
  analyser,
  isPlaying,
  activityUntilMs,
  bpm,
  seqLength,
  masterStepCount,
  stepCounts,
  trackHumors,
  getReductionDb,
  getSidechainDuckState,
  remoteControlHalos,
  isVisible = true,
  onChangeMasterFx,
}) => {
  const telemetryBarRef = useRef<HTMLDivElement | null>(null);
  const scopeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const grCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const grTextRef = useRef<HTMLSpanElement | null>(null);
  const scReadoutRef = useRef<HTMLSpanElement | null>(null);
  const grReadoutRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!isVisible) return;
    const scopeCanvas = scopeCanvasRef.current;
    const scCanvas = scCanvasRef.current;
    const grCanvas = grCanvasRef.current;
    if (!scopeCanvas || !scCanvas || !grCanvas) return;
    const scopeCtx = scopeCanvas.getContext('2d');
    const scCtx = scCanvas.getContext('2d');
    const grCtx = grCanvas.getContext('2d');
    if (!scopeCtx || !scCtx || !grCtx) return;

    const historyLen = 36;
    const scHistory = new Float32Array(historyLen);
    const grHistory = new Float32Array(historyLen);
    let histCursor = 0;
    let grPeakNorm = 0;
    let scPeakNorm = 0;

    // Cache canvas backing dimensions on mount/resize only — zero getBoundingClientRect() calls inside RAF
    let scopeDims: CanvasDims = syncCanvasDpr(scopeCanvas);
    let scDims: CanvasDims = syncCanvasDpr(scCanvas);
    let grDims: CanvasDims = syncCanvasDpr(grCanvas);
    const refreshCanvasDims = () => {
      scopeDims = syncCanvasDpr(scopeCanvas);
      scDims = syncCanvasDpr(scCanvas);
      grDims = syncCanvasDpr(grCanvas);
    };

    const drawScopeFrame = (samples: Uint8Array | null) => {
      const { w, h, dpr } = scopeDims;
      scopeCtx.fillStyle = '#06080E';
      scopeCtx.fillRect(0, 0, w, h);

      const gridW = Math.max(1, Math.round(dpr * 0.75));
      const midY = Math.round(h * 0.56) + 0.5;
      // Precision horizontal/vertical graticule
      scopeCtx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      scopeCtx.lineWidth = gridW;
      scopeCtx.beginPath();
      scopeCtx.moveTo(0, midY);
      scopeCtx.lineTo(w, midY);
      scopeCtx.moveTo(Math.round(w * 0.25) + 0.5, 0);
      scopeCtx.lineTo(Math.round(w * 0.25) + 0.5, h);
      scopeCtx.moveTo(Math.round(w * 0.5) + 0.5, 0);
      scopeCtx.lineTo(Math.round(w * 0.5) + 0.5, h);
      scopeCtx.moveTo(Math.round(w * 0.75) + 0.5, 0);
      scopeCtx.lineTo(Math.round(w * 0.75) + 0.5, h);
      scopeCtx.stroke();

      scopeCtx.strokeStyle = '#00D0FF';
      scopeCtx.lineWidth = Math.max(1.35 * dpr, h * 0.042);
      scopeCtx.beginPath();
      if (!samples) {
        scopeCtx.moveTo(0, midY);
        scopeCtx.lineTo(w, midY);
      } else {
        const sliceW = w / samples.length;
        const padY = Math.max(2, Math.round(2 * dpr));
        for (let i = 0; i < samples.length; i++) {
          const v = samples[i] / 128.0;
          const y = Math.max(padY, Math.min(h - padY, (v * h) / 2));
          if (i === 0) scopeCtx.moveTo(0, y);
          else scopeCtx.lineTo(i * sliceW, y);
        }
      }
      scopeCtx.stroke();
    };

    const drawSidechainFrame = (scNorm: number) => {
      const { w, h, dpr } = scDims;
      scCtx.fillStyle = '#06080E';
      scCtx.fillRect(0, 0, w, h);

      const topInset = Math.max(Math.round(11 * dpr), Math.round(h * 0.39));
      const bottomInset = Math.max(2, Math.round(2.5 * dpr));
      const usableH = Math.max(6, h - topInset - bottomInset);

      // 50% reference line inside meter area (below header readout)
      scCtx.strokeStyle = 'rgba(255, 98, 0, 0.24)';
      scCtx.lineWidth = Math.max(1, Math.round(dpr * 0.75));
      scCtx.beginPath();
      const midMeterY = Math.round(topInset + usableH * 0.5) + 0.5;
      scCtx.moveTo(0, midMeterY);
      scCtx.lineTo(w, midMeterY);
      scCtx.stroke();

      // Left vertical bottom-up pump energy bar with subtle recessed hairline trough
      const barPad = Math.max(Math.round(3 * dpr), Math.round(w * 0.035));
      const barW = Math.max(Math.round(8 * dpr), Math.round(w * 0.18));
      scCtx.fillStyle = '#0A0E18';
      scCtx.fillRect(barPad, topInset, barW, usableH);
      scCtx.strokeStyle = 'rgba(255, 122, 26, 0.24)';
      scCtx.lineWidth = Math.max(1, Math.round(dpr * 0.75));
      scCtx.strokeRect(barPad + 0.5, topInset + 0.5, Math.max(1, barW - 1), Math.max(1, usableH - 1));

      const filledH = Math.round(usableH * scNorm);
      if (filledH > 0) {
        scCtx.fillStyle = '#FF6B00';
        scCtx.fillRect(barPad, topInset + (usableH - filledH), barW, filledH);
      }
      if (scPeakNorm > 0.02) {
        const peakH = Math.max(1.8, Math.round(1.8 * dpr));
        const peakY = topInset + Math.round(usableH * (1 - scPeakNorm));
        scCtx.fillStyle = '#FED7AA';
        scCtx.fillRect(barPad, peakY, barW, peakH);
      }

      // Rolling key/ducking envelope trace on right ~78%
      const traceGap = Math.max(3, Math.round(4 * dpr));
      const traceX = barPad + barW + traceGap;
      const traceW = Math.max(12, w - traceX - barPad);
      scCtx.beginPath();
      for (let i = 0; i < historyLen; i++) {
        const idx = (histCursor + i) % historyLen;
        const val = scHistory[idx];
        const x = traceX + (i / (historyLen - 1)) * traceW;
        const y = topInset + usableH * (1 - val);
        if (i === 0) scCtx.moveTo(x, y);
        else scCtx.lineTo(x, y);
      }
      scCtx.strokeStyle = '#FF7A1A';
      scCtx.lineWidth = Math.max(1.5 * dpr, h * 0.044);
      scCtx.stroke();

      scCtx.lineTo(traceX + traceW, topInset + usableH);
      scCtx.lineTo(traceX, topInset + usableH);
      scCtx.closePath();
      scCtx.fillStyle = 'rgba(255, 107, 0, 0.30)';
      scCtx.fill();
    };

    const drawGainReductionFrame = (grNorm: number) => {
      const { w, h, dpr } = grDims;
      grCtx.fillStyle = '#06080E';
      grCtx.fillRect(0, 0, w, h);

      // -6 / -12 dB reference ticks cleanly below the header text strip
      const topInset = Math.max(Math.round(11 * dpr), Math.round(h * 0.39));
      const bottomInset = Math.max(2, Math.round(2.5 * dpr));
      const usableH = Math.max(6, h - topInset - bottomInset);
      grCtx.strokeStyle = 'rgba(0, 208, 255, 0.16)';
      grCtx.lineWidth = Math.max(1, Math.round(dpr * 0.75));
      for (let i = 0; i < GR_REF_FRACS.length; i++) {
        const ty = Math.round(topInset + usableH * GR_REF_FRACS[i]) + 0.5;
        grCtx.beginPath();
        grCtx.moveTo(0, ty);
        grCtx.lineTo(w, ty);
        grCtx.stroke();
      }

      // Left vertical top-down downward-deflecting GR bar with subtle recessed hairline trough
      const barPad = Math.max(Math.round(3 * dpr), Math.round(w * 0.04));
      const barW = Math.max(Math.round(7 * dpr), Math.round(w * 0.15));
      grCtx.fillStyle = '#0A0E18';
      grCtx.fillRect(barPad, topInset, barW, usableH);
      grCtx.strokeStyle = 'rgba(0, 208, 255, 0.22)';
      grCtx.lineWidth = Math.max(1, Math.round(dpr * 0.75));
      grCtx.strokeRect(barPad + 0.5, topInset + 0.5, Math.max(1, barW - 1), Math.max(1, usableH - 1));

      const dropH = Math.round(usableH * grNorm);
      if (dropH > 0) {
        grCtx.fillStyle = '#00D0FF';
        grCtx.fillRect(barPad, topInset, barW, dropH);
      }
      if (grPeakNorm > 0.02) {
        const peakH = Math.max(1.5, Math.round(1.5 * dpr));
        const peakY = topInset + Math.min(usableH - peakH, Math.round(usableH * grPeakNorm));
        grCtx.fillStyle = '#E0F2FE';
        grCtx.fillRect(barPad, peakY, barW, peakH);
      }

      // Rolling top-down GR deflection trace on right 75%
      const traceGap = Math.max(3, Math.round(4 * dpr));
      const traceX = barPad + barW + traceGap;
      const traceW = Math.max(12, w - traceX - barPad);
      grCtx.beginPath();
      for (let i = 0; i < historyLen; i++) {
        const idx = (histCursor + i) % historyLen;
        const val = grHistory[idx];
        const x = traceX + (i / (historyLen - 1)) * traceW;
        const y = topInset + usableH * val;
        if (i === 0) grCtx.moveTo(x, y);
        else grCtx.lineTo(x, y);
      }
      grCtx.strokeStyle = '#00D0FF';
      grCtx.lineWidth = Math.max(1.3 * dpr, h * 0.038);
      grCtx.stroke();

      grCtx.lineTo(traceX + traceW, topInset);
      grCtx.lineTo(traceX, topInset);
      grCtx.closePath();
      grCtx.fillStyle = 'rgba(0, 208, 255, 0.22)';
      grCtx.fill();
    };

    const drawBaseline = () => {
      refreshCanvasDims();
      scHistory.fill(0);
      grHistory.fill(0);
      grPeakNorm = 0;
      scPeakNorm = 0;
      drawScopeFrame(null);
      drawSidechainFrame(0);
      drawGainReductionFrame(0);
      if (grTextRef.current) grTextRef.current.textContent = '-0.0dB';
      if (scReadoutRef.current) scReadoutRef.current.textContent = '0%';
      if (grReadoutRef.current) grReadoutRef.current.textContent = '-0.0dB';
    };

    const bindDimensionObservers = (onResize: () => void) => {
      window.addEventListener('resize', onResize);
      let resizeObserver: ResizeObserver | null = null;
      if (typeof ResizeObserver !== 'undefined' && telemetryBarRef.current) {
        resizeObserver = new ResizeObserver(onResize);
        resizeObserver.observe(telemetryBarRef.current);
      }
      let scaleObserver: MutationObserver | null = null;
      const mainEl = typeof document !== 'undefined' ? document.querySelector('main') : null;
      if (typeof MutationObserver !== 'undefined' && mainEl) {
        scaleObserver = new MutationObserver(onResize);
        scaleObserver.observe(mainEl, {
          attributes: true,
          attributeFilter: ['data-viewport-scale', 'style'],
        });
      }
      return () => {
        window.removeEventListener('resize', onResize);
        resizeObserver?.disconnect();
        scaleObserver?.disconnect();
      };
    };

    if (!analyser || !shouldAnimateScope(isPlaying, performance.now(), activityUntilMs)) {
      drawBaseline();
      let syncRaf1 = 0;
      let syncRaf2 = 0;
      const scheduleBaselineSync = () => {
        if (typeof document !== 'undefined' && document.hidden) return;
        if (syncRaf1) cancelAnimationFrame(syncRaf1);
        if (syncRaf2) cancelAnimationFrame(syncRaf2);
        syncRaf1 = requestAnimationFrame(() => {
          drawBaseline();
          syncRaf2 = requestAnimationFrame(() => {
            drawBaseline();
          });
        });
      };
      const unbind = bindDimensionObservers(scheduleBaselineSync);
      return () => {
        if (syncRaf1) cancelAnimationFrame(syncRaf1);
        if (syncRaf2) cancelAnimationFrame(syncRaf2);
        unbind();
      };
    }

    let rafId = 0;
    let lastDrawMs = 0;
    let lastGrLabel = '-0.0dB';
    let lastScLabel = '0%';
    let lastCompGrLabel = '-0.0dB';
    const buffer = new Uint8Array(analyser.frequencyBinCount);

    const draw = (nowMs: number) => {
      if (typeof document !== 'undefined' && document.hidden) {
        rafId = 0;
        return;
      }
      if (!shouldAnimateScope(isPlaying, nowMs, activityUntilMs)) {
        rafId = 0;
        drawBaseline();
        return;
      }
      rafId = requestAnimationFrame(draw);
      if (nowMs - lastDrawMs < 24) return;
      lastDrawMs = nowMs;

      analyser.getByteTimeDomainData(buffer);
      const grDb = getReductionDb();
      const scState = getSidechainDuckState?.() ?? { depth: 0, reductionDb: 0 };
      const grNorm = Math.max(0, Math.min(1, grDb / 18));
      const scNorm = Math.max(0, Math.min(1, scState.depth));

      scHistory[histCursor] = scNorm;
      grHistory[histCursor] = grNorm;
      histCursor = (histCursor + 1) % historyLen;

      scPeakNorm = scNorm >= scPeakNorm ? scNorm : Math.max(0, scPeakNorm * 0.94);
      grPeakNorm = grNorm >= grPeakNorm ? grNorm : Math.max(0, grPeakNorm * 0.94);

      drawScopeFrame(buffer);
      drawSidechainFrame(scNorm);
      drawGainReductionFrame(grNorm);

      const nextScLabel = `${Math.round(scNorm * 100)}%`;
      if (scReadoutRef.current && nextScLabel !== lastScLabel) {
        lastScLabel = nextScLabel;
        scReadoutRef.current.textContent = nextScLabel;
      }

      const nextCompGrLabel = `-${grDb.toFixed(1)}dB`;
      if (grReadoutRef.current && nextCompGrLabel !== lastCompGrLabel) {
        lastCompGrLabel = nextCompGrLabel;
        grReadoutRef.current.textContent = nextCompGrLabel;
      }

      const peakDb = Math.max(grDb, scState.reductionDb);
      const nextLabel = `-${peakDb.toFixed(1)}dB`;
      if (grTextRef.current && nextLabel !== lastGrLabel) {
        lastGrLabel = nextLabel;
        grTextRef.current.textContent = nextLabel;
      }
    };

    const handleVisibility = () => {
      if (typeof document === 'undefined') return;
      if (document.hidden) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else {
        refreshCanvasDims();
        if (!rafId && shouldAnimateScope(isPlaying, performance.now(), activityUntilMs)) {
          rafId = requestAnimationFrame(draw);
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    const unbind = bindDimensionObservers(refreshCanvasDims);

    if (typeof document === 'undefined' || !document.hidden) {
      rafId = requestAnimationFrame(draw);
    }
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', handleVisibility);
      unbind();
    };
  }, [analyser, getReductionDb, getSidechainDuckState, isPlaying, activityUntilMs, isVisible]);

  const isBypassed = masterFx.bypass;
  const isReverbBypassed = masterFx.reverbBypass;
  const isReverbPre = masterFx.reverbPosition === 'pre';
  const isPreDelaySynced = masterFx.reverbPreDelaySync;
  const isLineBSynced = masterFx.reverbLineBSync;

  const effectivePreDelaySec = computeReverbPreDelaySec({
    sync: isPreDelaySynced,
    freeMs: masterFx.reverbPreDelayMs,
    track: masterFx.reverbPreDelayTrack,
    stepDiv: masterFx.reverbPreDelayDiv,
    bpm,
    seqLength,
    masterStepCount,
    stepCounts,
  });
  const effectivePreDelayMs = Math.round(effectivePreDelaySec * 1000);
  const preDelayDivIdx = computeReverbPreDelayDivIndex(masterFx.reverbPreDelayDiv);
  const preDelayDivLabel = formatReverbPreDelayDiv(masterFx.reverbPreDelayDiv);

  const effectiveLineBSec = computeReverbPreDelaySec({
    sync: isLineBSynced,
    freeMs: masterFx.reverbLineBMs,
    track: masterFx.reverbLineBTrack,
    stepDiv: masterFx.reverbLineBDiv,
    bpm,
    seqLength,
    masterStepCount,
    stepCounts,
  });
  const effectiveLineBMs = Math.round(effectiveLineBSec * 1000);
  const lineBDivIdx = computeReverbPreDelayDivIndex(masterFx.reverbLineBDiv);
  const lineBDivLabel = formatReverbPreDelayDiv(masterFx.reverbLineBDiv);

  const compKnobs = COMP_KNOB_KEYS.map((key) =>
    MASTER_FX_KNOBS.find((k) => k.key === key)!
  );
  const driveKnobs = DRIVE_KNOB_KEYS.map((key) =>
    MASTER_FX_KNOBS.find((k) => k.key === key)!
  );
  const decayKnobDef = PLATE_REVERB_KNOBS.find((k) => k.key === 'reverbDecay')!;
  const lowCutKnobDef = PLATE_REVERB_KNOBS.find((k) => k.key === 'reverbLowCut')!;
  const lineAKnobDef = PLATE_REVERB_KNOBS.find((k) => k.key === 'reverbPreDelayMs')!;
  const lineBKnobDef = PLATE_REVERB_KNOBS.find((k) => k.key === 'reverbLineBMs')!;
  const mixKnobDef = PLATE_REVERB_KNOBS.find((k) => k.key === 'reverbMix')!;

  const trackColors = resolveTrackAccentColors(trackHumors);

  const buildTrackSyncOptions = (masterAccent: string) => [
    {
      value: 'master',
      label: 'M.BEAT (Master Grid)',
      shortLabel: 'M.BT',
      subLabel: 'MASTER',
      swatchColor: masterAccent,
    },
    ...TRACK_ORDER.map((tid, idx) => {
      const hDef = HUMOR_DEFINITIONS[trackHumors[tid]];
      return {
        value: tid,
        label: `T${idx + 1} · ${hDef.name}`,
        shortLabel: `T${idx + 1}`,
        subLabel: hDef.shortName,
        swatchColor: trackColors[tid],
      };
    }),
  ];

  return (
    <section
      aria-label="Master Bus Compressor and Distortion"
      className="temple-window flex-[3.6_1_auto] min-h-fit md:flex-1 md:min-h-0 md:h-full flex flex-col md:overflow-hidden"
    >
      {/* Title Bar */}
      <div className="temple-titlebar-magenta px-2 py-[2px] flex items-center justify-between gap-1.5 shrink-0">
        <span className="font-mono-tabular text-[10.5px] font-bold uppercase tracking-wider text-[#F1F5F9] whitespace-nowrap flex items-center gap-1.5">
          <span className="inline-block w-2 h-2 rounded-[1px] bg-[#A855F7] shrink-0" aria-hidden="true" />
          <span>MASTER BUS FX</span>
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onChangeMasterFx('bypass', !isBypassed)}
            aria-pressed={isBypassed}
            aria-label="Bypass end-of-chain circuit"
            className={`temple-bevel-btn px-1.5 py-0 rounded-[2px] text-[9px] font-mono-tabular font-bold uppercase tracking-wider border cursor-pointer ${
              isBypassed
                ? 'bg-[#161B29] text-[#94A3B8] border-[#2C354A] hover:text-[#F1F5F9]'
                : 'bg-[#10B981] text-[#080A10] border-[#34D399]'
            }`}
          >
            {isBypassed ? 'BYPASSED' : 'ACTIVE'}
          </button>
          <span
            ref={grTextRef}
            className={`font-mono-tabular text-[10px] font-bold ${
              isBypassed ? 'text-[#64748B]' : 'text-[#FF6B00]'
            }`}
            aria-label="Compressor gain reduction"
          >
            -0.0dB
          </span>
        </div>
      </div>

      {/* Physical Stage-Grouped Body (Flush Rectilinear 1px Dividers — Priority-Weighted Fill on Mobile Page 3) */}
      <div className="p-1 md:p-[2px] md:[@media(min-height:730px)]:p-1 flex flex-col gap-1 md:gap-[2px] md:[@media(min-height:730px)]:gap-[3px] flex-1 min-h-fit md:min-h-0 md:justify-between md:overflow-hidden">
        {/* Stage 0: Oscilloscope | Sidechain Key (Enhanced Presence) | Gain Reduction Telemetry Bar */}
        <div
          ref={telemetryBarRef}
          data-testid="master-telemetry-bar"
          data-visualizer-active={isVisible ? 'true' : 'false'}
          className={`temple-led-screen flex-[0.75_1_36px] min-h-[34px] max-h-[64px] md:flex-none md:min-h-0 md:max-h-none grid grid-cols-[minmax(0,1.75fr)_minmax(0,1.25fr)_minmax(0,1fr)] divide-x divide-[#232B3E] overflow-hidden md:h-[28px] md:[@media(min-height:730px)]:h-[32px] ${
            isBypassed ? 'border-[#232B3E]' : 'border-[#9D4EDD]/45'
          }`}
        >
          {/* Oscilloscope */}
          <div className="relative min-w-0 h-full overflow-hidden bg-[#06080E]" data-testid="telemetry-scope-pane">
            <canvas
              ref={scopeCanvasRef}
              data-testid="oscilloscope-canvas"
              aria-label="Audio waveform monitor"
              className="w-full h-full block"
            />
            <span className="pointer-events-none absolute top-[2px] left-1.5 text-[7px] font-mono-tabular font-bold uppercase tracking-wider text-[#94A3B8]/85 leading-none">
              SCOPE
            </span>
          </div>

          {/* Sidechain Key / Pump Meter */}
          <div className="relative min-w-0 h-full overflow-hidden bg-[#06080E]" data-testid="telemetry-sc-pane">
            <canvas
              ref={scCanvasRef}
              data-testid="master-sc-pump-meter"
              aria-label="Sidechain pump envelope meter"
              className="w-full h-full block"
            />
            <div className="pointer-events-none absolute top-[2px] inset-x-1 flex items-center justify-between leading-none">
              <span
                className={`text-[7.5px] font-mono-tabular font-extrabold uppercase tracking-wider ${
                  isBypassed ? 'text-[#64748B]' : 'text-[#FF7A1A]'
                }`}
              >
                SC PUMP
              </span>
              <span
                ref={scReadoutRef}
                className={`text-[7.5px] font-mono-tabular font-extrabold ${
                  isBypassed ? 'text-[#64748B]' : 'text-[#FED7AA]'
                }`}
              >
                0%
              </span>
            </div>
          </div>

          {/* Gain Reduction Meter */}
          <div className="relative min-w-0 h-full overflow-hidden bg-[#06080E]" data-testid="telemetry-gr-pane">
            <canvas
              ref={grCanvasRef}
              data-testid="master-gr-meter"
              aria-label="Compressor gain reduction meter"
              className="w-full h-full block"
            />
            <div className="pointer-events-none absolute top-[2px] inset-x-1 flex items-center justify-between leading-none">
              <span
                className={`text-[7px] font-mono-tabular font-bold uppercase tracking-wider ${
                  isBypassed ? 'text-[#64748B]' : 'text-[#00D0FF]'
                }`}
              >
                {isBypassed ? 'BYP' : 'GR'}
              </span>
              <span
                ref={grReadoutRef}
                className={`text-[7px] font-mono-tabular font-bold ${
                  isBypassed ? 'text-[#64748B]' : 'text-[#7DD3FC]'
                }`}
              >
                -0.0dB
              </span>
            </div>
          </div>
        </div>

        {/* Stage 1: Bus Compressor & Sidechain Ducking */}
        <div
          className={`bg-[#090C14] border border-[#1E2538] rounded-[2px] flex-[1_1_auto] min-h-fit md:flex-none px-1.5 py-1 md:py-[1px] md:[@media(min-height:730px)]:py-[2px] flex flex-col gap-0.5 md:gap-[1px] md:[@media(min-height:730px)]:gap-[2px] ${
            isBypassed ? 'opacity-80' : 'opacity-100'
          }`}
        >
          <div className="flex items-center justify-between gap-1 border-b border-[#1E2538] pb-[2px] md:pb-[1px]">
            <div className="flex items-center gap-1.5">
              <span className="text-[8.5px] font-mono-tabular font-bold uppercase tracking-wider text-[#94A3B8] whitespace-nowrap">
                Comp / Duck
              </span>
              {isBypassed && (
                <span className="px-1 py-0 rounded-[2px] bg-[#161B29] border border-[#2C354A] text-[7.5px] font-mono-tabular font-bold uppercase text-[#64748B] leading-tight">
                  BYP
                </span>
              )}
            </div>
            <div className="flex items-center gap-0.5 bg-[#06080E] p-[1px] border border-[#232B3E] rounded-[2px]">
              {COMP_RATIOS.map((r) => {
                const active = masterFx.compRatio === r;
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => onChangeMasterFx('compRatio', r)}
                    aria-pressed={active}
                    aria-label={`Compressor ratio ${r}:1`}
                    data-testid={`comp-ratio-${r}`}
                    className={`h-[20px] md:h-[15px] md:[@media(min-height:730px)]:h-[17px] px-2 md:px-1.5 py-0 rounded-[1px] text-[9px] md:text-[8.5px] font-mono-tabular font-bold cursor-pointer leading-none ${
                      active
                        ? 'bg-[#00D2FF] text-[#080A10] border border-[#33DDFF]'
                        : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#161B29]'
                    }`}
                  >
                    {r}:1
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 md:flex-none grid grid-cols-4 gap-1.5 justify-items-center items-center">
            {compKnobs.map((knob) => {
              const val = Number(masterFx[knob.key]);
              return (
                <RotaryKnob
                  key={knob.key}
                  label={knob.label}
                  value={val}
                  min={knob.min}
                  max={knob.max}
                  step={knob.step}
                  defaultValue={knob.defaultValue}
                  displayValue={formatMasterFxValue(knob, val)}
                  accentColor={
                    knob.key === 'scPump'
                      ? trackColors.track1
                      : knob.key === 'makeupGain'
                      ? '#10B981'
                      : '#00D0FF'
                  }
                  size="xs"
                  testId={`master-fx-${knob.key}`}
                  remoteHalo={remoteControlHalos?.[`fx:${knob.key}`] ?? null}
                  onChange={(nextVal) => onChangeMasterFx(knob.key, nextVal)}
                />
              );
            })}
          </div>
        </div>

        {/* Stage 2: Bus Saturation & Wild Drive Modes (Tape, Fuzz, Fold, Shred, Crush, Chaos) */}
        <div
          className={`bg-[#090C14] border border-[#1E2538] rounded-[2px] flex-[0.9_1_auto] min-h-fit md:flex-none px-1.5 py-1 md:py-[1px] md:[@media(min-height:730px)]:py-[2px] flex items-center justify-between gap-1.5 ${
            isBypassed ? 'opacity-80' : 'opacity-100'
          }`}
        >
          <div className="flex flex-col gap-0.5 md:gap-[2px] shrink-0">
            <div className="flex items-center gap-1.5">
              <span className="text-[8.5px] font-mono-tabular font-bold uppercase tracking-wider text-[#FF8533] leading-none">
                Bus Drive
              </span>
              {isBypassed && (
                <span className="px-1 py-0 rounded-[2px] bg-[#161B29] border border-[#2C354A] text-[7.5px] font-mono-tabular font-bold uppercase text-[#64748B] leading-tight">
                  BYP
                </span>
              )}
            </div>
            <div
              className="flex items-center gap-[2px] bg-[#06080E] p-[1.5px] border border-[#232B3E] rounded-[2px]"
              role="group"
              aria-label="Bus Drive modes"
            >
              {DISTORTION_MODES.map((m) => {
                const active = masterFx.distMode === m.value;
                const isWild = WILD_DRIVE_MODES.has(m.value);
                return (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => onChangeMasterFx('distMode', m.value as DistortionMode)}
                    aria-pressed={active}
                    data-testid={`dist-mode-${m.value}`}
                    title={`Bus Drive mode: ${m.label}`}
                    className={`h-[24px] md:h-[16px] md:[@media(min-height:730px)]:h-[18px] px-1.5 md:px-1 lg:px-1.5 py-0 rounded-[1px] text-[8px] md:text-[7.5px] lg:text-[8px] font-mono-tabular font-bold uppercase cursor-pointer leading-none whitespace-nowrap ${
                      active
                        ? isWild
                          ? 'bg-[#A855F7] text-[#080A10] border border-[#C084FC]'
                          : 'bg-[#FF6B00] text-[#080A10] border border-[#FF8533]'
                        : isWild
                        ? 'text-[#C084FC]/85 hover:text-[#F1F5F9] hover:bg-[#1A1429]'
                        : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#161B29]'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1 flex-1 justify-items-center">
            {driveKnobs.map((knob) => {
              const val = Number(masterFx[knob.key]);
              const isTone = knob.key === 'distTone';
              return (
                <RotaryKnob
                  key={knob.key}
                  label={knob.label}
                  value={val}
                  min={knob.min}
                  max={knob.max}
                  step={knob.step}
                  defaultValue={knob.defaultValue}
                  displayValue={formatMasterFxValue(knob, val)}
                  accentColor={isTone ? '#00D2FF' : '#FF6B00'}
                  size="xs"
                  ribbed={isTone}
                  testId={`master-fx-${knob.key}`}
                  remoteHalo={remoteControlHalos?.[`fx:${knob.key}`] ?? null}
                  valueToNorm={isTone ? toneHzToKnobNorm : undefined}
                  normToValue={isTone ? knobNormToToneHz : undefined}
                  onChange={(nextVal) => onChangeMasterFx(knob.key, nextVal)}
                />
              );
            })}
          </div>
        </div>

        {/* Stage 3: Flush Rectilinear Plate + Echo (Priority-Weighted Dynamic Fill on Mobile Page 3) */}
        <div
          className="bg-[#090C14] border border-[#1E2538] rounded-[2px] flex-[1.7_1_auto] min-h-fit md:flex-none flex flex-col justify-between"
          data-testid="plate-reverb-strip"
          aria-label="Dual-Synced Plate Reverb and Tempo Echo"
        >
          {/* Stage 3 Header: Plate+Echo | ON/BYP | POST/PRE */}
          <div className="flex items-center justify-between gap-1 px-1.5 py-[3px] md:py-[2px] border-b border-[#1E2538] bg-[#0D111C] shrink-0">
            <div className="flex items-center gap-1.5 md:gap-1 shrink-0">
              <span className="text-[8.5px] md:text-[8px] font-mono-tabular font-bold uppercase tracking-wider text-[#C084FC] leading-none whitespace-nowrap">
                Plate+Echo
              </span>
              <button
                type="button"
                onClick={() => onChangeMasterFx('reverbBypass', !isReverbBypassed)}
                aria-pressed={isReverbBypassed}
                aria-label="Bypass plate reverb and echo"
                data-testid="reverb-bypass-btn"
                className={`temple-bevel-btn h-[18px] md:h-[15px] md:[@media(min-height:730px)]:h-[16px] px-2 md:px-1.5 py-0 rounded-[2px] text-[8px] md:text-[7.5px] font-mono-tabular font-bold uppercase border cursor-pointer leading-none ${
                  isReverbBypassed
                    ? 'bg-[#161B29] text-[#94A3B8] border-[#2C354A] hover:text-[#F1F5F9]'
                    : 'bg-[#10B981] text-[#080A10] border-[#34D399]'
                }`}
              >
                {isReverbBypassed ? 'BYP' : 'ON'}
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangeMasterFx('reverbPosition', isReverbPre ? 'post' : 'pre')
                }
                aria-pressed={isReverbPre}
                aria-label="Switch plate reverb before or after Bus FX"
                data-testid="reverb-position-btn"
                title={
                  isReverbPre
                    ? 'PRE: Plate + Echo feed INTO Bus FX (Crunch, Comp, Pump, Tone)'
                    : 'POST: Plate + Echo sit at END of chain (ducked by SC Pump)'
                }
                className={`temple-bevel-btn h-[18px] md:h-[15px] md:[@media(min-height:730px)]:h-[16px] px-2 md:px-1.5 py-0 rounded-[2px] text-[8px] md:text-[7.5px] font-mono-tabular font-bold uppercase border cursor-pointer leading-none ${
                  isReverbPre
                    ? 'bg-[#FF6B00] text-[#080A10] border-[#FF8533]'
                    : 'bg-[#161B29] text-[#94A3B8] border-[#2C354A] hover:text-[#F1F5F9]'
                }`}
              >
                {isReverbPre ? 'PRE' : 'POST'}
              </button>
            </div>
            <span className="text-[7px] font-mono-tabular font-semibold uppercase tracking-wider text-[#64748B] truncate hidden sm:inline">
              A·ECHO / B·PLATE / MIX LAST
            </span>
          </div>

          {/* Flush Partitioned Plate+Echo Rack: [A·Echo] | [B·Plate Tank] | [Out · Mix LAST] */}
          <div
            data-testid="plate-reverb-knobs-row"
            className={`flex-1 md:flex-none grid grid-cols-2 sm:flex sm:flex-nowrap items-stretch sm:divide-x sm:divide-[#1E2538] ${
              isReverbBypassed ? 'opacity-75' : 'opacity-100'
            }`}
          >
            {/* Group 1: LINE A · ECHO */}
            <div
              data-testid="reverb-line-a-group"
              className="col-span-1 order-1 sm:flex-[1.35_1_0%] min-w-0 overflow-hidden px-1.5 py-[2px] flex flex-col justify-between gap-[2px] border-r border-b sm:border-r-0 sm:border-b-0 border-[#1E2538]"
            >
              <div className="flex items-center justify-between gap-0.5 border-b border-[#9D4EDD]/30 pb-[1px] min-w-0">
                <span className="text-[7px] md:text-[6.5px] font-mono-tabular font-extrabold uppercase tracking-tight text-[#C084FC] whitespace-nowrap shrink-0">
                  A·ECHO
                </span>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onChangeMasterFx('reverbPreDelaySync', !isPreDelaySynced)}
                    aria-pressed={isPreDelaySynced}
                    aria-label="Toggle Line A tempo-synced echo"
                    data-testid="reverb-predelay-sync-btn"
                    title={
                      isPreDelaySynced
                        ? 'Line A SYNC: Echo follows selected track subdivision (1/32..1/1)'
                        : 'Line A FREE: Echo set manually in milliseconds (0..250 ms)'
                    }
                    className={`h-[14px] px-1 rounded-[2px] text-[6.5px] font-mono-tabular font-extrabold uppercase border cursor-pointer leading-none ${
                      isPreDelaySynced
                        ? 'bg-[#a855f7] text-[#08090e] border-[#c084fc]'
                        : 'bg-[#171a27] text-[#8a93ad] border-[#222638] hover:text-[#d8dde8]'
                    }`}
                  >
                    {isPreDelaySynced ? 'SYN' : 'MS'}
                  </button>
                  {isPreDelaySynced && (
                    <TouchSelect
                      value={masterFx.reverbPreDelayTrack}
                      options={buildTrackSyncOptions('#a855f7')}
                      onChange={(val) =>
                        onChangeMasterFx('reverbPreDelayTrack', val as QuantizeTarget)
                      }
                      ariaLabel="Line A echo polyrhythmic sync track"
                      testId="reverb-predelay-track-select"
                      variant="compact"
                      menuTitle="Line A Echo Track Sync"
                    />
                  )}
                </div>
              </div>
              <div className="flex-1 flex items-center justify-center">
                {isPreDelaySynced ? (
                  <RotaryKnob
                    label={PRE_DELAY_SYNC_DIV_DEF.label}
                    ariaLabelOverride="Plate Reverb Line A Echo Sync"
                    value={preDelayDivIdx}
                    min={PRE_DELAY_SYNC_DIV_DEF.min}
                    max={PRE_DELAY_SYNC_DIV_DEF.max}
                    step={PRE_DELAY_SYNC_DIV_DEF.step}
                    defaultValue={PRE_DELAY_SYNC_DIV_DEF.defaultValue}
                    displayValue={formatCompactDelayReadout(preDelayDivLabel, effectivePreDelayMs)}
                    titleOverride={`Line A Echo Sync: ${preDelayDivLabel} on ${
                      masterFx.reverbPreDelayTrack === 'master'
                        ? 'M.BEAT'
                        : masterFx.reverbPreDelayTrack.toUpperCase()
                    } (${effectivePreDelayMs} ms)`}
                    accentColor="#a855f7"
                    size="xs"
                    testId="reverb-pot-reverbPreDelayMs"
                    remoteHalo={
                      remoteControlHalos?.['fx:reverbPreDelayDiv'] ??
                      remoteControlHalos?.['fx:reverbPreDelayMs'] ??
                      null
                    }
                    onChange={(nextIdx) =>
                      onChangeMasterFx('reverbPreDelayDiv', REVERB_PRE_DELAY_DIVS[nextIdx] ?? 2)
                    }
                  />
                ) : (
                  <RotaryKnob
                    label={PRE_DELAY_SYNC_DIV_DEF.label}
                    ariaLabelOverride={`Plate Reverb ${lineAKnobDef.label}`}
                    value={Number(masterFx.reverbPreDelayMs)}
                    min={lineAKnobDef.min}
                    max={lineAKnobDef.max}
                    step={lineAKnobDef.step}
                    defaultValue={lineAKnobDef.defaultValue}
                    displayValue={formatMasterFxValue(lineAKnobDef, Number(masterFx.reverbPreDelayMs))}
                    accentColor="#a855f7"
                    size="xs"
                    testId="reverb-pot-reverbPreDelayMs"
                    remoteHalo={remoteControlHalos?.['fx:reverbPreDelayMs'] ?? null}
                    onChange={(nextVal) => onChangeMasterFx('reverbPreDelayMs', nextVal)}
                  />
                )}
              </div>
            </div>

            {/* Group 2: LINE B · PLATE TANK (Pre-Delay, Decay, LoCut) */}
            <div
              data-testid="reverb-line-b-group"
              className="col-span-2 order-3 sm:order-2 sm:flex-[2.95_1_0%] min-w-0 overflow-hidden px-1.5 py-[2px] flex flex-col justify-between gap-[2px]"
            >
              <div className="flex items-center justify-between gap-1 border-b border-[#00D0FF]/30 pb-[1px] min-w-0">
                <span className="text-[7px] md:text-[6.5px] font-mono-tabular font-extrabold uppercase tracking-tight text-[#22d3ee] whitespace-nowrap shrink-0">
                  B·PLATE
                </span>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onChangeMasterFx('reverbLineBSync', !isLineBSynced)}
                    aria-pressed={isLineBSynced}
                    aria-label="Toggle Line B tempo-synced diffuse tank"
                    data-testid="reverb-lineb-sync-btn"
                    title={
                      isLineBSynced
                        ? 'Line B SYNC: Diffuse reverb pre-delay follows selected track subdivision (1/32..1/1)'
                        : 'Line B FREE: Diffuse reverb pre-delay set manually in milliseconds (0..250 ms)'
                    }
                    className={`h-[14px] px-1 rounded-[2px] text-[6.5px] font-mono-tabular font-extrabold uppercase border cursor-pointer leading-none ${
                      isLineBSynced
                        ? 'bg-[#22d3ee] text-[#08090e] border-[#22d3ee]'
                        : 'bg-[#171a27] text-[#8a93ad] border-[#222638] hover:text-[#d8dde8]'
                    }`}
                  >
                    {isLineBSynced ? 'SYN' : 'MS'}
                  </button>
                  {isLineBSynced && (
                    <TouchSelect
                      value={masterFx.reverbLineBTrack}
                      options={buildTrackSyncOptions('#22d3ee')}
                      onChange={(val) =>
                        onChangeMasterFx('reverbLineBTrack', val as QuantizeTarget)
                      }
                      ariaLabel="Line B diffuse tank polyrhythmic sync track"
                      testId="reverb-lineb-track-select"
                      variant="compact"
                      menuTitle="Line B Tank Track Sync"
                    />
                  )}
                </div>
              </div>
              <div className="flex-1 grid grid-cols-3 gap-0.5 justify-items-center items-center">
                {isLineBSynced ? (
                  <RotaryKnob
                    label={LINE_B_SYNC_DIV_DEF.label}
                    ariaLabelOverride="Plate Reverb Line B Diffuse Tank Sync"
                    value={lineBDivIdx}
                    min={LINE_B_SYNC_DIV_DEF.min}
                    max={LINE_B_SYNC_DIV_DEF.max}
                    step={LINE_B_SYNC_DIV_DEF.step}
                    defaultValue={LINE_B_SYNC_DIV_DEF.defaultValue}
                    displayValue={formatCompactDelayReadout(lineBDivLabel, effectiveLineBMs)}
                    titleOverride={`Line B Tank Sync: ${lineBDivLabel} on ${
                      masterFx.reverbLineBTrack === 'master'
                        ? 'M.BEAT'
                        : masterFx.reverbLineBTrack.toUpperCase()
                    } (${effectiveLineBMs} ms)`}
                    accentColor="#22d3ee"
                    size="xs"
                    testId="reverb-pot-reverbLineBMs"
                    remoteHalo={
                      remoteControlHalos?.['fx:reverbLineBDiv'] ??
                      remoteControlHalos?.['fx:reverbLineBMs'] ??
                      null
                    }
                    onChange={(nextIdx) =>
                      onChangeMasterFx('reverbLineBDiv', REVERB_PRE_DELAY_DIVS[nextIdx] ?? 3)
                    }
                  />
                ) : (
                  <RotaryKnob
                    label={LINE_B_SYNC_DIV_DEF.label}
                    ariaLabelOverride={`Plate Reverb ${lineBKnobDef.label}`}
                    value={Number(masterFx.reverbLineBMs)}
                    min={lineBKnobDef.min}
                    max={lineBKnobDef.max}
                    step={lineBKnobDef.step}
                    defaultValue={lineBKnobDef.defaultValue}
                    displayValue={formatMasterFxValue(lineBKnobDef, Number(masterFx.reverbLineBMs))}
                    accentColor="#22d3ee"
                    size="xs"
                    testId="reverb-pot-reverbLineBMs"
                    remoteHalo={remoteControlHalos?.['fx:reverbLineBMs'] ?? null}
                    onChange={(nextVal) => onChangeMasterFx('reverbLineBMs', nextVal)}
                  />
                )}
                <RotaryKnob
                  label={decayKnobDef.label}
                  ariaLabelOverride={`Plate Reverb ${decayKnobDef.label}`}
                  value={Number(masterFx.reverbDecay)}
                  min={decayKnobDef.min}
                  max={decayKnobDef.max}
                  step={decayKnobDef.step}
                  defaultValue={decayKnobDef.defaultValue}
                  displayValue={formatMasterFxValue(decayKnobDef, Number(masterFx.reverbDecay))}
                  accentColor="#c084fc"
                  size="xs"
                  testId="reverb-pot-reverbDecay"
                  remoteHalo={remoteControlHalos?.['fx:reverbDecay'] ?? null}
                  onChange={(nextVal) => onChangeMasterFx('reverbDecay', nextVal)}
                />
                <RotaryKnob
                  label={lowCutKnobDef.label}
                  ariaLabelOverride={`Plate Reverb ${lowCutKnobDef.label}`}
                  value={Number(masterFx.reverbLowCut)}
                  min={lowCutKnobDef.min}
                  max={lowCutKnobDef.max}
                  step={lowCutKnobDef.step}
                  defaultValue={lowCutKnobDef.defaultValue}
                  displayValue={formatMasterFxValue(lowCutKnobDef, Number(masterFx.reverbLowCut))}
                  accentColor="#22c55e"
                  size="xs"
                  ribbed
                  testId="reverb-pot-reverbLowCut"
                  remoteHalo={remoteControlHalos?.['fx:reverbLowCut'] ?? null}
                  valueToNorm={reverbLowCutToKnobNorm}
                  normToValue={knobNormToReverbLowCut}
                  onChange={(nextVal) => onChangeMasterFx('reverbLowCut', nextVal)}
                />
              </div>
            </div>

            {/* Group 3: OUTPUT MIX (Strictly LAST in Plate+Echo on sm+/desktop) */}
            <div
              data-testid="reverb-mix-group"
              className="col-span-1 order-2 sm:order-3 sm:flex-[1.0_1_0%] min-w-0 overflow-hidden px-1.5 py-[2px] flex flex-col justify-between items-center gap-[2px] border-b sm:border-b-0 border-[#1E2538]"
            >
              <span className="w-full text-center text-[7px] font-mono-tabular font-extrabold uppercase tracking-wider text-[#10B981] border-b border-[#10B981]/30 pb-[1px] leading-[14px]">
                OUT
              </span>
              <div className="flex-1 flex items-center justify-center">
                <RotaryKnob
                  label={mixKnobDef.label}
                  ariaLabelOverride={`Plate Reverb ${mixKnobDef.label}`}
                  value={Number(masterFx.reverbMix)}
                  min={mixKnobDef.min}
                  max={mixKnobDef.max}
                  step={mixKnobDef.step}
                  defaultValue={mixKnobDef.defaultValue}
                  displayValue={formatMasterFxValue(mixKnobDef, Number(masterFx.reverbMix))}
                  accentColor="#10B981"
                  size="xs"
                  testId="reverb-pot-reverbMix"
                  remoteHalo={remoteControlHalos?.['fx:reverbMix'] ?? null}
                  valueToNorm={reverbMixToKnobNorm}
                  normToValue={knobNormToReverbMix}
                  onChange={(nextVal) => onChangeMasterFx('reverbMix', nextVal)}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
});
