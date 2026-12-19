import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Lock, Minus, Plus, Percent, RotateCcw, Sparkles, X, Zap } from 'lucide-react';
import {
  clampPartStepCount,
  countActiveSteps,
  countStepPLocks,
  DEFAULT_FM_NOTE,
  DragPaintBrush,
  FmNoteLanes,
  FmRandomScale,
  getCarrierShortTag,
  getEffectiveStepCount,
  getFmRandomScaleShortLabel,
  getPulseGridFraction,
  getRandomizeScopeShortLabel,
  getScaleRootLabel,
  isPartAudible,
  MAX_PART_STEPS,
  midiToNoteName,
  MIN_PART_STEPS,
  normalizeBinaryQuantize,
  ParameterLockGrid,
  PartStepCounts,
  QuantizeLevels,
  RandomizeScope,
  RATCHET_OPTIONS,
  RatchetGrid,
  resolveEffectiveFmMidi,
  StepGrid,
  TrigCondition,
  TrigConditionGrid,
} from '../audio/sequencerLogic';
import {
  AllTrackParams,
  HUMOR_DEFINITIONS,
  HumorId,
  QUANTIZE_GRID_MODES,
  QuantizeGridMode,
  QuantizeTarget,
  resolveTrackAccentColors,
  StepMultiplierLabels,
  StepMultipliers,
  TRACK_ORDER,
  TrackHumorMap,
  TrackId,
} from '../audio/synthConfig';
import { QuantizeToggle } from './QuantizePot';
import { StepMultiplierControl } from './StepMultiplierControl';

interface StepDivisionCounterProps {
  partName: string;
  value: number;
  accent?: 'cyan' | 'magenta';
  compact?: boolean;
  onChange: (nextCount: number | ((prev: number) => number)) => void;
}

const StepDivisionCounter: React.FC<StepDivisionCounterProps> = ({
  partName,
  value,
  accent = 'cyan',
  compact = false,
  onChange,
}) => {
  const [draft, setDraft] = useState(String(value));
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (!isFocused) {
      setDraft(String(value));
    }
  }, [value, isFocused]);

  const commitDraft = (raw: string) => {
    const parsed = parseInt(raw, 10);
    if (Number.isFinite(parsed)) {
      const clamped = clampPartStepCount(parsed);
      onChange(clamped);
      setDraft(String(clamped));
    } else {
      setDraft(String(value));
    }
  };

  const borderCls = accent === 'magenta' ? 'border-[#a855f7]/70' : 'border-[#222638]';
  const btnCls =
    accent === 'magenta'
      ? 'bg-[#161322] hover:bg-[#1e1a2e] text-[#d8dde8] border-[#a855f7]/50'
      : 'bg-[#171a27] hover:bg-[#1e2233] text-[#d8dde8] border-[#222638]';

  const heightCls = compact
    ? 'h-[19px] [@media(min-height:730px)]:h-[25px]'
    : 'h-[24px] md:h-[26px] [@media(min-height:730px)]:h-[32px]';

  return (
    <div
      className={`flex items-center ${heightCls} bg-[#0a0c14] rounded-[2px] border ${borderCls} overflow-hidden shrink-0`}
      title={`${partName} steps per bar (1–16 tuplet division)`}
    >
      <button
        type="button"
        onClick={() => onChange((prev) => clampPartStepCount(prev - 1))}
        disabled={value <= MIN_PART_STEPS}
        aria-label={`Decrease bar steps for ${partName}`}
        className={`w-[18px] md:w-5 h-full disabled:opacity-35 ${btnCls} border-r flex items-center justify-center cursor-pointer disabled:cursor-not-allowed`}
      >
        <Minus className="w-2.5 h-2.5 md:w-3 md:h-3" />
      </button>

      <input
        type="text"
        inputMode="numeric"
        value={isFocused ? draft : String(value)}
        aria-label={`Steps per bar for ${partName}`}
        data-testid={`division-input-${partName.toLowerCase().replace(/[^a-z0-9]/g, '')}`}
        onFocus={(e) => {
          setIsFocused(true);
          setDraft(String(value));
          e.currentTarget.select();
        }}
        onChange={(e) => {
          const digits = e.target.value.replace(/[^0-9]/g, '').slice(0, 2);
          setDraft(digits);
          if (digits.length > 0) {
            const parsed = parseInt(digits, 10);
            if (parsed >= MIN_PART_STEPS && parsed <= MAX_PART_STEPS) {
              onChange(parsed);
            }
          }
        }}
        onBlur={() => {
          setIsFocused(false);
          commitDraft(draft);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            const next = clampPartStepCount(value + 1);
            onChange(next);
            setDraft(String(next));
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            const next = clampPartStepCount(value - 1);
            onChange(next);
            setDraft(String(next));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            commitDraft(draft);
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            setDraft(String(value));
            e.currentTarget.blur();
          }
        }}
        onWheel={(e) => {
          e.preventDefault();
          const next = clampPartStepCount(value + (e.deltaY < 0 ? 1 : -1));
          onChange(next);
          if (isFocused) setDraft(String(next));
        }}
        className="w-5 h-full bg-transparent text-center font-mono-tabular text-[11px] font-extrabold text-[#d8dde8] focus:outline-none focus:bg-[#171a27] selection:bg-[#22d3ee] selection:text-[#08090e]"
      />

      <button
        type="button"
        onClick={() => onChange((prev) => clampPartStepCount(prev + 1))}
        disabled={value >= MAX_PART_STEPS}
        aria-label={`Increase bar steps for ${partName}`}
        className={`w-[18px] md:w-5 h-full disabled:opacity-35 ${btnCls} border-l flex items-center justify-center cursor-pointer disabled:cursor-not-allowed`}
      >
        <Plus className="w-2.5 h-2.5 md:w-3 md:h-3" />
      </button>
    </div>
  );
};

interface StepAmountPopoverProps {
  title: string;
  subtitle: string;
  value: number;
  accentHex: string;
  anchorEl?: HTMLElement | null;
  testId: string;
  onChange: (nextCount: number) => void;
  onClose: () => void;
}

const STEP_AMOUNT_GRID = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];

const StepAmountPopover: React.FC<StepAmountPopoverProps> = ({
  title,
  subtitle,
  value,
  accentHex,
  testId,
  onChange,
  onClose,
}) => {
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[95] bg-[#07090F]/72 backdrop-blur-[6px] flex items-center justify-center p-3 md:p-6"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={`${title} Step Amount Picker`}
        data-testid={testId}
        style={{ borderColor: `${accentHex}99` }}
        className="w-[min(340px,calc(100vw-24px))] md:w-[416px] lg:w-[448px] max-h-[calc(100dvh-24px)] overflow-y-auto rounded-[2px] border bg-[#0A0E17] shadow-[0_24px_56px_rgba(0,0,0,0.88)] p-3.5 md:p-5 flex flex-col gap-3 md:gap-3.5 text-[#F1F5F9]"
      >
        <div className="flex items-center justify-between gap-2 border-b border-[#1E2538] pb-2">
          <div className="min-w-0">
            <div className="font-mono-tabular text-xs md:text-sm font-black uppercase tracking-wider flex items-center gap-2">
              <span
                className="w-2.5 h-2.5 rounded-[1px] shrink-0"
                style={{ backgroundColor: accentHex }}
                aria-hidden="true"
              />
              <span>{title}</span>
            </div>
            <div className="font-mono-tabular text-[9.5px] md:text-[11px] font-semibold text-[#94A3B8] mt-0.5">
              {subtitle}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title} picker`}
            className="w-7 h-7 md:w-9 md:h-9 rounded-[2px] bg-[#141A28] hover:bg-[#1E263A] border border-[#2C354A] text-[#CBD5E1] flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5 md:w-4 md:h-4" />
          </button>
        </div>

        {/* Large Steppers + Live Readout */}
        <div className="flex items-center justify-between gap-2 bg-[#060911] border border-[#1E2538] rounded-[2px] p-2 md:p-2.5">
          <button
            type="button"
            onClick={() => onChange(clampPartStepCount(value - 1))}
            disabled={value <= MIN_PART_STEPS}
            aria-label={`Decrement ${title}`}
            className="w-11 h-10 md:w-13 md:h-12 rounded-[2px] bg-[#141A28] hover:bg-[#1E263A] disabled:opacity-35 border border-[#2C354A] text-[#F1F5F9] flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
          >
            <Minus className="w-4 h-4 md:w-5 md:h-5" />
          </button>
          <div className="flex flex-col items-center">
            <span
              className="font-mono-tabular text-2xl md:text-3xl font-black leading-none"
              style={{ color: accentHex }}
            >
              {value}
            </span>
            <span className="font-mono-tabular text-[9px] md:text-[10px] font-bold uppercase tracking-widest text-[#94A3B8] mt-0.5">
              STEPS
            </span>
          </div>
          <button
            type="button"
            onClick={() => onChange(clampPartStepCount(value + 1))}
            disabled={value >= MAX_PART_STEPS}
            aria-label={`Increment ${title}`}
            className="w-11 h-10 md:w-13 md:h-12 rounded-[2px] bg-[#141A28] hover:bg-[#1E263A] disabled:opacity-35 border border-[#2C354A] text-[#F1F5F9] flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
          >
            <Plus className="w-4 h-4 md:w-5 md:h-5" />
          </button>
        </div>

        {/* 4x4 Direct Step Amount Pad Matrix */}
        <div className="grid grid-cols-4 gap-2">
          {STEP_AMOUNT_GRID.map((n) => {
            const isSelected = value === n;
            return (
              <button
                key={n}
                type="button"
                onClick={() => onChange(n)}
                aria-pressed={isSelected}
                aria-label={`Set ${title} to ${n} steps`}
                style={
                  isSelected
                    ? { backgroundColor: accentHex, borderColor: accentHex }
                    : undefined
                }
                className={`h-9 md:h-11 rounded-[2px] border font-mono-tabular text-sm md:text-base font-black transition-colors cursor-pointer ${
                  isSelected
                    ? 'text-[#05070C]'
                    : 'bg-[#121725] hover:bg-[#1C2336] border-[#262E42] text-[#E2E8F0]'
                }`}
              >
                {n}
              </button>
            );
          })}
        </div>
      </div>
    </div>,
    document.body
  );
};

export type SequencerEditMode = 'step' | 'pitch' | 'ratchet' | 'cond' | 'plock';

interface StepSequencerGridProps {
  steps: StepGrid;
  stepCounts: PartStepCounts;
  stepMultipliers: StepMultipliers;
  stepMultiplierLabels?: StepMultiplierLabels;
  pendingStepMultipliers: Partial<StepMultipliers>;
  pendingStepMultiplierLabels?: Partial<StepMultiplierLabels>;
  ratchets: RatchetGrid;
  conditions: TrigConditionGrid;
  pLocks: ParameterLockGrid;
  fmNotes: FmNoteLanes;
  params: AllTrackParams;
  trackHumors: TrackHumorMap;
  masterTarget: QuantizeTarget;
  seqLength: number;
  tempoLocked?: boolean;
  masterStepCount: number;
  masterSteps: boolean[];
  quantizeGrid: QuantizeGridMode;
  quantize: QuantizeLevels;
  selectedPart: TrackId;
  muted: Record<TrackId, boolean>;
  soloed: Record<TrackId, boolean>;
  editMode: SequencerEditMode;
  activeRatchet: number;
  activeCondition: TrigCondition;
  activeRibbonMidi: number;
  fmScale: FmRandomScale;
  scaleRoot: number;
  randomizeScope: RandomizeScope;
  pLockTarget: { partId: TrackId; stepIndex: number } | null;
  remoteActiveTracks?: Partial<Record<TrackId, boolean>>;
  localLockedTracks?: Partial<Record<TrackId, boolean>>;
  remoteActiveSteps?: Record<string, boolean>;
  remoteStepOrigins?: Record<string, 'p1' | 'p2'>;
  registerTrackPulseRef?: (partId: TrackId, el: HTMLSpanElement | null) => void;
  registerStepButtonRef: (
    partId: TrackId,
    stepIndex: number,
    el: HTMLButtonElement | null
  ) => void;
  registerMasterStepButtonRef: (stepIndex: number, el: HTMLButtonElement | null) => void;
  onSelectPart: (partId: TrackId) => void;
  onChangeTrackHumor?: (partId: TrackId, humorId: HumorId) => void;
  onToggleStep: (partId: TrackId, stepIndex: number, shiftKey?: boolean) => void;
  onPaintTrackStepRange: (
    partId: TrackId,
    fromIndex: number,
    toIndex: number,
    brush: DragPaintBrush
  ) => void;
  onCycleStepRatchet: (partId: TrackId, stepIndex: number) => void;
  onChangePartStepCount: (partId: TrackId, count: number | ((prev: number) => number)) => void;
  onChangeTrackMultiplier: (partId: TrackId, multiplier: number, label: string | null) => void;
  onResetTrackTiming: (partId: TrackId) => void;
  onChangeTrackQuantize: (partId: TrackId, percent: number) => void;
  onChangeMasterTarget?: (target: QuantizeTarget) => void;
  onChangeSeqLength: (len: number | ((prev: number) => number)) => void;
  onChangeMasterStepCount: (count: number | ((prev: number) => number)) => void;
  onChangeQuantizeGrid: (mode: QuantizeGridMode) => void;
  onToggleMasterStep: (stepIndex: number) => void;
  onPaintMasterStepRange: (fromIndex: number, toIndex: number, activeValue: boolean) => void;
  onResetMasterSteps: () => void;
  onSelectMasterAsTarget: () => void;
  onToggleRatchetEditMode: () => void;
  onSelectActiveRatchet: (ratchet: number) => void;
  onToggleConditionEditMode: () => void;
  onCycleActiveCondition: () => void;
  onTogglePLockEditMode: () => void;
  onCycleFmScale: () => void;
  onCycleScaleRoot: () => void;
  onCycleRandomizeScope: () => void;
  onToggleMute: (partId: TrackId) => void;
  onToggleSolo: (partId: TrackId) => void;
  onRandomizePart: (partId: TrackId) => void;
  onRandomizeAll: () => void;
  onClearPart: (partId: TrackId) => void;
  onClearAll: () => void;
}

interface ActiveStepDrag {
  pointerId: number;
  kind: 'track' | 'master';
  partId?: TrackId;
  brush?: DragPaintBrush;
  masterActiveValue?: boolean;
  lastStep: number;
  maxStep: number;
}

const RATCHET_BRUSH_VALUES = RATCHET_OPTIONS;

export const StepSequencerGrid: React.FC<StepSequencerGridProps> = React.memo(({
  steps,
  stepCounts,
  stepMultipliers,
  stepMultiplierLabels,
  pendingStepMultipliers,
  pendingStepMultiplierLabels,
  ratchets,
  conditions,
  pLocks,
  fmNotes,
  params,
  trackHumors,
  masterTarget,
  seqLength,
  tempoLocked = false,
  masterStepCount,
  masterSteps,
  quantizeGrid,
  quantize,
  selectedPart,
  muted,
  soloed,
  editMode,
  activeRatchet,
  activeCondition,
  activeRibbonMidi,
  fmScale,
  scaleRoot,
  randomizeScope,
  pLockTarget,
  remoteActiveTracks,
  localLockedTracks,
  remoteActiveSteps,
  remoteStepOrigins,
  registerTrackPulseRef,
  registerStepButtonRef,
  registerMasterStepButtonRef,
  onSelectPart,
  onToggleStep,
  onPaintTrackStepRange,
  onCycleStepRatchet,
  onChangePartStepCount,
  onChangeTrackMultiplier,
  onResetTrackTiming,
  onChangeTrackQuantize,
  onChangeSeqLength,
  onChangeMasterStepCount,
  onChangeQuantizeGrid,
  onToggleMasterStep,
  onPaintMasterStepRange,
  onResetMasterSteps,
  onSelectMasterAsTarget,
  onToggleRatchetEditMode,
  onSelectActiveRatchet,
  onToggleConditionEditMode,
  onCycleActiveCondition,
  onTogglePLockEditMode,
  onCycleFmScale,
  onCycleScaleRoot,
  onCycleRandomizeScope,
  onToggleMute,
  onToggleSolo,
  onRandomizePart,
  onRandomizeAll,
  onClearPart,
  onClearAll,
}) => {
  const ratchetEditMode = editMode === 'ratchet';
  const condEditMode = editMode === 'cond';
  const pLockEditMode = editMode === 'plock';
  const clampedSeqLen = clampPartStepCount(seqLength);
  const clampedMasterLen = getEffectiveStepCount(masterStepCount, clampedSeqLen);
  const activeMasterCount = masterSteps.slice(0, clampedMasterLen).filter(Boolean).length;
  const isMasterTargetActive = masterTarget === 'master';
  const trackColors = resolveTrackAccentColors(trackHumors);

  const [seqLenDraft, setSeqLenDraft] = useState(String(clampedSeqLen));
  const [seqLenFocused, setSeqLenFocused] = useState(false);
  const [stepAmountModal, setStepAmountModal] = useState<'seq' | 'master' | null>(null);
  const seqStepsBtnRef = useRef<HTMLButtonElement | null>(null);
  const masterStepsBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (tempoLocked && stepAmountModal === 'seq') {
      setStepAmountModal(null);
    }
  }, [tempoLocked, stepAmountModal]);

  useEffect(() => {
    if (!seqLenFocused) {
      setSeqLenDraft(String(clampedSeqLen));
    }
  }, [clampedSeqLen, seqLenFocused]);

  const commitSeqLenDraft = (raw: string) => {
    const parsed = parseInt(raw, 10);
    if (Number.isFinite(parsed)) {
      const clamped = clampPartStepCount(parsed);
      onChangeSeqLength(clamped);
      setSeqLenDraft(String(clamped));
    } else {
      setSeqLenDraft(String(clampedSeqLen));
    }
  };

  const activeDragRef = useRef<ActiveStepDrag | null>(null);
  const suppressClickRef = useRef<{ key: string; untilMs: number } | null>(null);
  const rowContainerRefs = useRef<Record<'master' | TrackId, HTMLDivElement | null>>({
    master: null,
    track1: null,
    track2: null,
    track3: null,
    track4: null,
  });

  const paintTrackRef = useRef(onPaintTrackStepRange);
  paintTrackRef.current = onPaintTrackStepRange;
  const paintMasterRef = useRef(onPaintMasterStepRange);
  paintMasterRef.current = onPaintMasterStepRange;

  useEffect(() => {
    const resolveStepUnderPointer = (
      clientX: number,
      clientY: number,
      drag: ActiveStepDrag
    ): number | null => {
      const containerKey: 'master' | TrackId =
        drag.kind === 'master' ? 'master' : drag.partId ?? 'track1';
      const rowEl = rowContainerRefs.current[containerKey];
      const clampedY = rowEl
        ? (() => {
            const rect = rowEl.getBoundingClientRect();
            if (rect.height <= 4) return clientY;
            return Math.max(rect.top + 3, Math.min(rect.bottom - 3, clientY));
          })()
        : clientY;

      const hit =
        document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>(
          drag.kind === 'master' ? '[data-master-step-index]' : '[data-step-index]'
        ) ??
        document.elementFromPoint(clientX, clampedY)?.closest<HTMLElement>(
          drag.kind === 'master' ? '[data-master-step-index]' : '[data-step-index]'
        );

      if (!hit) return null;

      if (drag.kind === 'master') {
        const idx = Number(hit.dataset.masterStepIndex);
        return Number.isInteger(idx) && idx >= 0 && idx <= drag.maxStep ? idx : null;
      }

      if (hit.dataset.stepTrack !== drag.partId) return null;
      const idx = Number(hit.dataset.stepIndex);
      return Number.isInteger(idx) && idx >= 0 && idx <= drag.maxStep ? idx : null;
    };

    const handlePointerMove = (e: PointerEvent) => {
      const drag = activeDragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;

      const nextStep = resolveStepUnderPointer(e.clientX, e.clientY, drag);
      if (nextStep === null || nextStep === drag.lastStep) return;

      if (drag.kind === 'master') {
        paintMasterRef.current(drag.lastStep, nextStep, Boolean(drag.masterActiveValue));
      } else if (drag.partId && drag.brush) {
        paintTrackRef.current(drag.partId, drag.lastStep, nextStep, drag.brush);
      }
      drag.lastStep = nextStep;
    };

    const handlePointerEnd = (e: PointerEvent) => {
      const drag = activeDragRef.current;
      if (drag && e.pointerId !== drag.pointerId) return;
      activeDragRef.current = null;
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', handlePointerEnd);
    window.addEventListener('pointercancel', handlePointerEnd);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerEnd);
      window.removeEventListener('pointercancel', handlePointerEnd);
    };
  }, []);

  const handleTrackStepPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    trackId: TrackId,
    stepIndex: number,
    maxStepCount: number
  ) => {
    if (e.button !== 0 || e.shiftKey || stepIndex >= maxStepCount) return;
    if (editMode === 'plock') return;

    const isActive = steps[trackId][stepIndex];
    let brush: DragPaintBrush;
    if (editMode === 'ratchet') {
      const currentRatchet = ratchets[trackId][stepIndex] ?? 1;
      const targetRatchet =
        activeRatchet === 1
          ? 1
          : isActive && currentRatchet === activeRatchet
          ? 1
          : activeRatchet;
      brush = { mode: 'ratchet', ratchet: targetRatchet };
    } else if (editMode === 'cond') {
      const currentCond = conditions[trackId][stepIndex] ?? '100%';
      const targetCond =
        isActive && currentCond === activeCondition ? '100%' : activeCondition;
      brush = { mode: 'cond', condition: targetCond };
    } else if (editMode === 'pitch' && trackHumors[trackId] === 'fmsynth') {
      brush = { mode: 'pitch', targetMidi: activeRibbonMidi };
    } else {
      brush = { mode: 'step', activeValue: !isActive };
    }

    onPaintTrackStepRange(trackId, stepIndex, stepIndex, brush);
    activeDragRef.current = {
      pointerId: e.pointerId,
      kind: 'track',
      partId: trackId,
      brush,
      lastStep: stepIndex,
      maxStep: maxStepCount - 1,
    };
    suppressClickRef.current = {
      key: `${trackId}:${stepIndex}`,
      untilMs: performance.now() + 600,
    };
  };

  const handleMasterStepPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    stepIndex: number,
    maxStepCount: number
  ) => {
    if (e.button !== 0 || e.shiftKey || stepIndex >= maxStepCount) return;
    const targetActive = !masterSteps[stepIndex];
    onPaintMasterStepRange(stepIndex, stepIndex, targetActive);
    activeDragRef.current = {
      pointerId: e.pointerId,
      kind: 'master',
      masterActiveValue: targetActive,
      lastStep: stepIndex,
      maxStep: maxStepCount - 1,
    };
    suppressClickRef.current = {
      key: `master:${stepIndex}`,
      untilMs: performance.now() + 600,
    };
  };

  return (
    <section
      aria-label="16-Step 4-Part Sequencer"
      data-testid="step-sequencer-section"
      className="temple-window flex-1 min-h-0 [@media(min-height:730px)]:md:max-h-[290px] flex flex-col overflow-hidden"
    >
      {/* Dedicated Action Row Above Sequencer & M.BEAT */}
      <div
        className="shrink-0 temple-titlebar-blue px-1.5 md:px-2.5 py-[2px] md:[@media(min-height:730px)]:py-[3px] flex flex-wrap items-center justify-between gap-1"
        data-testid="sequencer-action-row"
      >
        <div className="flex items-center gap-1 md:gap-1.5 min-w-0">
          <span className="font-mono-tabular text-[9.5px] md:text-[10.5px] font-bold uppercase tracking-wider text-[#F1F5F9] whitespace-nowrap">
            <span className="md:hidden">SEQ</span>
            <span className="hidden md:inline">STEP SEQUENCER</span>
          </span>

          {/* Seq Steps Control */}
          <div
            className="flex items-center gap-1 bg-[#080A10] border border-[#2C354A] rounded-[2px] px-1 md:px-1.5 py-[1px] shrink-0"
            title="Global Maximum Sequencer Loop Length (1–16 steps)"
          >
            <button
              ref={seqStepsBtnRef}
              type="button"
              disabled={tempoLocked}
              onClick={() => setStepAmountModal((prev) => (prev === 'seq' ? null : 'seq'))}
              aria-expanded={stepAmountModal === 'seq'}
              aria-label="Open enlarged Global Sequencer Step Amount picker"
              data-testid="seq-length-picker-btn"
              title="Open enlarged Step Amount picker (1–16 steps)"
              className="text-[8px] md:text-[8.5px] font-mono-tabular font-bold uppercase tracking-wider text-[#00D2FF] hover:text-[#67E8F9] disabled:opacity-50 leading-none whitespace-nowrap cursor-pointer disabled:cursor-not-allowed px-0.5"
            >
              Seq Steps
            </button>
            <div className="flex items-center h-[18px] md:[@media(min-height:730px)]:h-[21px] bg-[#080A10] border border-[#2C354A] rounded-[2px] overflow-hidden">
              <button
                type="button"
                onClick={() => onChangeSeqLength((prev) => clampPartStepCount(prev - 1))}
                disabled={tempoLocked || clampedSeqLen <= MIN_PART_STEPS}
                aria-label="Decrease maximum sequencer length"
                data-testid="seq-length-dec"
                className="w-5 h-full bg-[#0f111a] hover:bg-[#171a27] disabled:opacity-35 text-[#22d3ee] border-r border-[#222638] flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
              >
                <Minus className="w-2.5 h-2.5" />
              </button>
              <input
                type="text"
                inputMode="numeric"
                disabled={tempoLocked}
                value={seqLenFocused ? seqLenDraft : String(clampedSeqLen)}
                aria-label="Maximum sequencer step count"
                data-testid="seq-length-input"
                onFocus={(e) => {
                  setSeqLenFocused(true);
                  setSeqLenDraft(String(clampedSeqLen));
                  e.currentTarget.select();
                }}
                onChange={(e) => {
                  const digits = e.target.value.replace(/[^0-9]/g, '').slice(0, 2);
                  setSeqLenDraft(digits);
                  if (digits.length > 0) {
                    const parsed = parseInt(digits, 10);
                    if (parsed >= MIN_PART_STEPS && parsed <= MAX_PART_STEPS) {
                      onChangeSeqLength(parsed);
                    }
                  }
                }}
                onBlur={() => {
                  setSeqLenFocused(false);
                  commitSeqLenDraft(seqLenDraft);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    const next = clampPartStepCount(clampedSeqLen + 1);
                    onChangeSeqLength(next);
                    setSeqLenDraft(String(next));
                  } else if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    const next = clampPartStepCount(clampedSeqLen - 1);
                    onChangeSeqLength(next);
                    setSeqLenDraft(String(next));
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    commitSeqLenDraft(seqLenDraft);
                    e.currentTarget.blur();
                  } else if (e.key === 'Escape') {
                    setSeqLenDraft(String(clampedSeqLen));
                    e.currentTarget.blur();
                  }
                }}
                onWheel={(e) => {
                  if (tempoLocked) return;
                  e.preventDefault();
                  const next = clampPartStepCount(clampedSeqLen + (e.deltaY < 0 ? 1 : -1));
                  onChangeSeqLength(next);
                  if (seqLenFocused) setSeqLenDraft(String(next));
                }}
                className="w-5 h-full bg-transparent text-center font-mono-tabular text-[10px] font-extrabold text-[#d8dde8] focus:outline-none focus:bg-[#12141e] disabled:opacity-55"
              />
              <button
                type="button"
                onClick={() => onChangeSeqLength((prev) => clampPartStepCount(prev + 1))}
                disabled={tempoLocked || clampedSeqLen >= MAX_PART_STEPS}
                aria-label="Increase maximum sequencer length"
                data-testid="seq-length-inc"
                className="w-5 h-full bg-[#0f111a] hover:bg-[#171a27] disabled:opacity-35 text-[#22d3ee] border-l border-[#222638] flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
              >
                <Plus className="w-2.5 h-2.5" />
              </button>
            </div>
          </div>

          <span className="hidden 2xl:inline font-mono-tabular text-[9.5px] font-bold text-[#8a93ad] truncate">
            {ratchetEditMode
              ? activeRatchet === 1
                ? 'RATCHET OFF (1x): SWIPE OR TAP'
                : `RATCHET ${activeRatchet}x SWIPE PAINT`
              : condEditMode
              ? `TRIG COND SWIPE: ${activeCondition}`
              : pLockEditMode
              ? pLockTarget
                ? `P-LOCK T${TRACK_ORDER.indexOf(pLockTarget.partId) + 1} STEP ${pLockTarget.stepIndex + 1} · TURN KNOBS`
                : 'P-LOCK ARMED: CLICK STEP PAD TO SELECT'
              : editMode === 'pitch'
              ? 'PITCH SWIPE: DRAG ACROSS STEPS'
              : 'DRAG ACROSS STEPS TO PAINT'}
          </span>
        </div>

        <div className="flex items-center gap-[3px] md:gap-1 flex-wrap">
          {/* Ratchet Brush Bar */}
          <div
            className="win95-sunken flex items-center p-[1.5px] md:p-[2px] gap-0.5"
            role="group"
            aria-label="Ratchet controls"
          >
            <button
              type="button"
              onClick={onToggleRatchetEditMode}
              aria-pressed={ratchetEditMode}
              data-testid="ratchet-mode-btn"
              title="Toggle Ratchet paint mode (use 1x to clear ratchets back to normal)"
              className={`h-[19px] md:h-[20px] md:[@media(min-height:730px)]:h-[24px] px-1.5 md:px-2 rounded-[1px] font-mono-tabular text-[9px] md:text-[9.5px] font-extrabold uppercase flex items-center gap-0.5 md:gap-1 cursor-pointer whitespace-nowrap ${
                ratchetEditMode
                  ? 'bg-[#a855f7] text-[#08090e]'
                  : 'bg-[#171a27] text-[#c084fc] hover:bg-[#1e2334]'
              }`}
            >
              <Zap className="w-2.5 h-2.5 md:w-3 md:h-3" />
              <span>Ratch</span>
            </button>

            {RATCHET_BRUSH_VALUES.map((mult) => {
              const isSelected = ratchetEditMode && activeRatchet === mult;
              return (
                <button
                  key={mult}
                  type="button"
                  onClick={() => onSelectActiveRatchet(mult)}
                  aria-pressed={isSelected}
                  aria-label={mult === 1 ? 'Set ratchet brush 1x (off)' : `Set ratchet brush ${mult}x`}
                  data-testid={`ratchet-brush-${mult}`}
                  title={mult === 1 ? '1x (Clear ratchet back to single hit)' : `Paint ${mult}x ratchet`}
                  className={`h-[19px] md:h-[20px] md:[@media(min-height:730px)]:h-[24px] min-w-[20px] md:min-w-[23px] px-1 md:px-1.5 rounded-[1px] font-mono-tabular text-[9px] md:text-[9.5px] font-extrabold cursor-pointer ${
                    isSelected
                      ? mult === 1
                        ? 'bg-[#22d3ee] text-[#08090e]'
                        : 'bg-[#c084fc] text-[#08090e]'
                      : 'bg-[#171a27] text-[#d8dde8] hover:bg-[#1e2334]'
                  }`}
                >
                  {mult}x
                </button>
              );
            })}
          </div>

          {/* Elektron Trig Conditions Brush */}
          <div
            className="win95-sunken flex items-center p-[1.5px] md:p-[2px] gap-0.5"
            role="group"
            aria-label="Elektron trig condition controls"
          >
            <button
              type="button"
              onClick={onToggleConditionEditMode}
              aria-pressed={condEditMode}
              data-testid="cond-mode-btn"
              className={`h-[19px] md:h-[20px] md:[@media(min-height:730px)]:h-[24px] px-1.5 md:px-2 rounded-[1px] font-mono-tabular text-[9px] md:text-[9.5px] font-extrabold uppercase flex items-center gap-0.5 md:gap-1 cursor-pointer whitespace-nowrap ${
                condEditMode
                  ? 'bg-[#22d3ee] text-[#08090e]'
                  : 'bg-[#171a27] text-[#38bdf8] hover:bg-[#1e2334]'
              }`}
            >
              <Percent className="w-2.5 h-2.5 md:w-3 md:h-3" />
              <span>Cond</span>
            </button>

            <button
              type="button"
              onClick={onCycleActiveCondition}
              data-testid="cond-value-btn"
              aria-label={`Cycle trig condition value (${activeCondition})`}
              title="Click to cycle Elektron Trig Condition (100%, 75%, 50%, 25%, 1:2, 2:2, 1:4, 4:4)"
              className="h-[19px] md:h-[20px] md:[@media(min-height:730px)]:h-[24px] min-w-[32px] md:min-w-[36px] px-1 md:px-1.5 rounded-[1px] bg-[#0f111a] hover:bg-[#171a27] font-mono-tabular text-[9px] md:text-[9.5px] font-extrabold text-[#d8dde8] cursor-pointer"
            >
              {activeCondition}
            </button>
          </div>

          {/* Elektron P-Lock Mode */}
          <button
            type="button"
            onClick={onTogglePLockEditMode}
            aria-pressed={pLockEditMode}
            aria-label="Toggle Parameter Lock mode"
            className={`temple-bevel-btn h-[21px] md:h-[22px] md:[@media(min-height:730px)]:h-[26px] px-1.5 md:px-2 rounded-[2px] border font-mono-tabular text-[9px] md:text-[9.5px] font-extrabold uppercase flex items-center gap-0.5 md:gap-1 cursor-pointer whitespace-nowrap ${
              pLockEditMode
                ? 'bg-[#c084fc] text-[#08090e] border-[#d8dde8]/60'
                : 'bg-[#171a27] hover:bg-[#1e2334] text-[#d8dde8] border-[#a855f7]/55'
            }`}
          >
            <Lock className="w-2.5 h-2.5 md:w-3 md:h-3" />
            <span>P-Lock</span>
          </button>

          {/* Randomization Scope & FM Scale + Global Dice */}
          <div
            className="win95-sunken flex items-center p-[1.5px] md:p-[2px] gap-0.5"
            role="group"
            aria-label="Randomization controls"
          >
            <button
              type="button"
              onClick={onCycleRandomizeScope}
              data-testid="rnd-scope-btn"
              aria-label={`Cycle randomize depth (${randomizeScope})`}
              title="Randomize scope: NOTE (steps+notes), +LCK (+ratchets/cond/P-locks), CHAOS (3-oct+wild locks)"
              className={`h-[19px] md:h-[20px] md:[@media(min-height:730px)]:h-[24px] px-1 md:px-1.5 rounded-[1px] font-mono-tabular text-[9px] md:text-[9.5px] font-extrabold uppercase cursor-pointer whitespace-nowrap ${
                randomizeScope === 'chaos'
                  ? 'bg-[#f97316] text-[#08090e]'
                  : randomizeScope === 'groove'
                  ? 'bg-[#22d3ee] text-[#08090e]'
                  : 'bg-[#171a27] text-[#d8dde8] hover:bg-[#1e2334]'
              }`}
            >
              Rnd:{getRandomizeScopeShortLabel(randomizeScope)}
            </button>
            <button
              type="button"
              onClick={onCycleFmScale}
              data-testid="fm-scale-btn"
              aria-label={`Cycle FM random scale (${fmScale})`}
              title="Musical Quantize & Randomize Scale: MIN (Minor), PNT (Pentatonic), PHR (Phrygian), CHR (Chromatic)"
              className="led-segment-readout h-[19px] md:h-[20px] md:[@media(min-height:730px)]:h-[24px] px-1 md:px-1.5 rounded-[1px] bg-[#080a12] hover:bg-[#121626] font-mono-tabular text-[9px] md:text-[9.5px] font-extrabold text-[#22c55e] cursor-pointer whitespace-nowrap"
            >
              Scl:{getFmRandomScaleShortLabel(fmScale)}
            </button>
            <button
              type="button"
              onClick={onCycleScaleRoot}
              data-testid="scale-root-btn"
              aria-label={`Cycle global musical scale root (${getScaleRootLabel(scaleRoot)})`}
              title="Global Scale Root Note (C–B): harmonizes randomizer, universal keyboard & Tuned Bass Drum"
              className="led-segment-readout h-[19px] md:h-[20px] md:[@media(min-height:730px)]:h-[24px] px-1 md:px-1.5 rounded-[1px] bg-[#080a12] hover:bg-[#121626] font-mono-tabular text-[9px] md:text-[9.5px] font-extrabold text-[#38bdf8] cursor-pointer whitespace-nowrap"
            >
              Root:{getScaleRootLabel(scaleRoot)}
            </button>
            <button
              type="button"
              onClick={onRandomizeAll}
              data-testid="randomize-all-btn"
              aria-label="Randomize all 4 tracks"
              title="Randomize patterns & FM notes across all 4 tracks"
              className="h-[19px] md:h-[20px] md:[@media(min-height:730px)]:h-[24px] px-1.5 md:px-2 rounded-[1px] bg-[#171a27] hover:bg-[#221933] font-mono-tabular text-[9px] md:text-[9.5px] font-extrabold text-[#c084fc] flex items-center gap-0.5 md:gap-1 cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-2.5 h-2.5 md:w-3 md:h-3" />
              <span>All</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClearAll}
            aria-label="Clear all patterns"
            className="temple-bevel-btn h-[21px] md:h-[22px] md:[@media(min-height:730px)]:h-[26px] px-1.5 md:px-2 rounded-[2px] bg-[#171a27] hover:bg-[#26140d] border border-[#f97316]/60 font-mono-tabular text-[9px] md:text-[9.5px] font-extrabold uppercase text-[#f97316] flex items-center gap-0.5 md:gap-1 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-2.5 h-2.5 md:w-3 md:h-3" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      <div className="p-[2px] md:p-[2px] md:[@media(min-height:730px)]:p-1 flex flex-col gap-1 md:gap-[2px] md:[@media(min-height:730px)]:gap-[3px] flex-1 min-h-0">
        {/* 5th Master Beat Quantize Track + 4 Synthesized Track Rows */}
        <div className="flex flex-col gap-1 md:gap-[2px] md:[@media(min-height:730px)]:gap-[3px] flex-1 min-h-0" data-testid="sequencer-rows">
          {/* Master Beat Quantize Timeline Row (M-Beat Pulse Quantization strictly before Steps) */}
          <div
            data-testid="master-track-row"
            className={`shrink-0 rounded-[2px] border px-1.5 py-[2px] md:[@media(min-height:730px)]:py-[3px] grid grid-cols-1 md:grid-cols-[374px_1fr] lg:grid-cols-[404px_1fr] gap-1 md:gap-1.5 items-center ${
              isMasterTargetActive
                ? 'bg-[#141526] border-[#9D4EDD]/65'
                : 'bg-[#0C101A] border-[#262E42]'
            }`}
          >
            <div className="flex flex-nowrap items-center justify-between gap-1 min-w-0">
              <button
                type="button"
                onClick={onSelectMasterAsTarget}
                aria-pressed={isMasterTargetActive}
                aria-label="Master Beat Quantize Grid"
                className="temple-bevel-btn h-[25px] md:h-[20px] md:[@media(min-height:730px)]:h-[25px] flex-1 px-1 md:px-1.5 rounded-[2px] bg-[#141A28] hover:bg-[#1E2538] border border-[#9D4EDD]/55 flex items-center justify-between gap-0.5 md:gap-1 cursor-pointer min-w-[46px] md:min-w-[62px]"
              >
                <span className="flex items-center gap-1 min-w-0">
                  <span
                    className="w-1.5 h-1.5 md:w-2 md:h-2 rounded-[1px] bg-[#9D4EDD] shrink-0"
                    aria-hidden="true"
                  />
                  <span className="text-[8px] md:text-[9px] font-mono-tabular font-bold tracking-wide text-[#F1F5F9] truncate">
                    M.BEAT
                  </span>
                </span>
                <span className="hidden sm:inline text-[8px] md:text-[8.5px] font-mono-tabular font-bold text-[#C084FC] shrink-0">
                  {activeMasterCount}/{clampedMasterLen}
                </span>
              </button>

              {/* M-Beat Pulse Quantization Selector (Strictly BEFORE Steps button): 1/2x | 1x | 2x | 3x | 4x */}
              <div
                role="group"
                aria-label="M-Beat Pulse Quantization Rate"
                data-testid="quantize-grid-switch"
                className="h-[25px] md:h-[20px] md:[@media(min-height:730px)]:h-[25px] flex items-center bg-[#080A10] border border-[#2C354A] rounded-[2px] p-[1px] gap-[1px] shrink-0"
              >
                {QUANTIZE_GRID_MODES.map((gridOpt) => {
                  const isActiveGrid = quantizeGrid === gridOpt;
                  const frac = getPulseGridFraction(gridOpt, clampedMasterLen);
                  const modeDesc =
                    gridOpt === '1/2x'
                      ? `1/2x Half-Rate: every 2 Beat Pulses (${frac.label} of Cycle)`
                      : gridOpt === '1x'
                      ? `1x Beat Pulse (Default): direct to Beat Pulse (${frac.label} of Cycle)`
                      : gridOpt === '2x'
                      ? `2x Half Beat Pulse: 2 subdivisions per Beat Pulse (${frac.label} of Cycle)`
                      : gridOpt === '3x'
                      ? `3x Third Beat Pulse: 3 subdivisions per Beat Pulse (${frac.label} of Cycle)`
                      : `4x Quarter Beat Pulse: 4 subdivisions per Beat Pulse (${frac.label} of Cycle)`;
                  return (
                    <button
                      key={gridOpt}
                      type="button"
                      onClick={() => onChangeQuantizeGrid(gridOpt)}
                      aria-pressed={isActiveGrid}
                      aria-label={`Beat Pulse Quantize ${gridOpt} (${frac.label} of Cycle)`}
                      data-testid={`quantize-grid-${gridOpt.replace('/', '-')}`}
                      title={modeDesc}
                      className={`h-full min-w-[24px] md:min-w-0 px-1.5 md:px-[5px] rounded-[1px] text-[8.5px] md:text-[8px] font-mono-tabular font-extrabold cursor-pointer leading-none whitespace-nowrap ${
                        isActiveGrid
                          ? 'bg-[#9D4EDD] text-[#07090F]'
                          : 'bg-transparent text-[#8a93ad] hover:bg-[#1a1f30] hover:text-[#F1F5F9]'
                      }`}
                    >
                      {gridOpt}
                    </button>
                  );
                })}
              </div>

              <button
                ref={masterStepsBtnRef}
                type="button"
                onClick={() => setStepAmountModal((prev) => (prev === 'master' ? null : 'master'))}
                aria-expanded={stepAmountModal === 'master'}
                aria-label="Open enlarged Master Beat Step Amount picker"
                data-testid="master-steps-picker-btn"
                title="Open enlarged Master Beat Step Amount picker (1–16 steps)"
                className="temple-bevel-btn h-[25px] md:h-[20px] md:[@media(min-height:730px)]:h-[25px] px-1.5 rounded-[2px] bg-[#161322] hover:bg-[#221c36] text-[#C084FC] border border-[#a855f7]/55 font-mono-tabular text-[8px] md:text-[8.5px] font-bold uppercase cursor-pointer shrink-0"
              >
                Steps
              </button>

              <StepDivisionCounter
                partName="Master Track"
                value={clampedMasterLen}
                accent="magenta"
                compact
                onChange={onChangeMasterStepCount}
              />

              <button
                type="button"
                onClick={onResetMasterSteps}
                aria-label="Fill all Master Track steps"
                title="Reset all Master Beat steps active"
                className="temple-bevel-btn h-[25px] md:h-[20px] md:[@media(min-height:730px)]:h-[25px] px-1.5 md:px-2 rounded-[2px] bg-[#141A28] hover:bg-[#1E2538] text-[#F1F5F9] border border-[#9D4EDD]/55 font-mono-tabular text-[8px] md:text-[8.5px] font-bold uppercase cursor-pointer shrink-0"
              >
                All
              </button>
            </div>

            <div
              ref={(el) => {
                rowContainerRefs.current.master = el;
              }}
              style={{ touchAction: 'none' }}
              className="grid grid-cols-8 md:grid-cols-[repeat(16,minmax(0,1fr))] gap-[3px] md:gap-1"
            >
              {masterSteps.map((isActive, stepIndex) => {
                const isDisabled = stepIndex >= clampedMasterLen;
                return (
                  <button
                    key={stepIndex}
                    ref={(el) => registerMasterStepButtonRef(stepIndex, el)}
                    type="button"
                    disabled={isDisabled}
                    aria-disabled={isDisabled}
                    aria-pressed={isDisabled ? false : isActive}
                    aria-label={`Master Beat step ${stepIndex + 1}${
                      isDisabled ? ' disabled' : ''
                    }`}
                    data-master-step-index={stepIndex}
                    data-active={!isDisabled && isActive ? 'true' : undefined}
                    data-testid={`master-step-${stepIndex}`}
                    onPointerDown={(e) =>
                      handleMasterStepPointerDown(e, stepIndex, clampedMasterLen)
                    }
                    onClick={(e) => {
                      const key = `master:${stepIndex}`;
                      const sup = suppressClickRef.current;
                      const nativeEv = e.nativeEvent as MouseEvent | PointerEvent;
                      const isKeyboardClick =
                        e.detail === 0 &&
                        (!('pointerType' in nativeEv) || nativeEv.pointerType === '');
                      if (
                        !isKeyboardClick &&
                        sup &&
                        sup.key === key &&
                        performance.now() < sup.untilMs
                      ) {
                        suppressClickRef.current = null;
                        return;
                      }
                      onToggleMasterStep(stepIndex);
                    }}
                    style={{ '--track-accent': '#9D4EDD' } as React.CSSProperties}
                    className={`step-pad touch-none h-[19px] md:h-[18px] md:[@media(min-height:730px)]:h-[23px] rounded-[2px] border flex items-center justify-center font-mono-tabular text-[8px] md:text-[9px] font-bold select-none ${
                      isDisabled
                        ? 'bg-[#07090F] border-[#1A2030] opacity-40 cursor-not-allowed text-[#475569]'
                        : isActive
                        ? 'bg-[#9D4EDD] hover:bg-[#B366F5] border-[#E2E8F0]/40 text-[#07090F] cursor-pointer'
                        : 'bg-[#141A28] border-[#262E42] hover:border-[#9D4EDD]/80 text-[#94A3B8] cursor-pointer'
                    }`}
                  >
                    <span className="step-num leading-none pointer-events-none">{stepIndex + 1}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {TRACK_ORDER.map((trackId, rowIdx) => {
            const humorId = trackHumors[trackId];
            const def = HUMOR_DEFINITIONS[humorId];
            const rowSteps = steps[trackId];
            const rowRatchets = ratchets[trackId];
            const rowConditions = conditions[trackId];
            const rowPLocks = pLocks[trackId];
            const rowFmNotes = fmNotes[trackId];
            const partStepCount = getEffectiveStepCount(stepCounts[trackId], clampedSeqLen);
            const trackQuantize = normalizeBinaryQuantize(quantize[trackId] ?? 100);
            const isSelected = selectedPart === trackId;
            const isMuted = muted[trackId];
            const isSoloed = soloed[trackId];
            const audible = isPartAudible(trackId, muted, soloed);
            const activeCount = countActiveSteps(steps, trackId, partStepCount);
            const slotLabel = `Slot ${rowIdx + 1} ${def.name}`;

            const isRemoteRowActive = Boolean(remoteActiveTracks?.[trackId]);
            const isLocalRowLocked = Boolean(localLockedTracks?.[trackId]);

            const trackAccent = trackColors[trackId];

            return (
              <div
                key={trackId}
                data-testid={`part-row-${trackId}`}
                data-slot-color={trackAccent}
                style={isSelected ? { borderColor: `${trackAccent}B3` } : undefined}
                className={`flex-1 min-h-0 rounded-[2px] border p-[2px] md:p-[2px] md:[@media(min-height:730px)]:p-[3px] flex flex-col md:grid md:grid-cols-[374px_1fr] lg:grid-cols-[404px_1fr] gap-1 md:gap-1.5 items-stretch ${
                  isSelected
                    ? 'bg-[#141A28]'
                    : 'bg-[#0C101A] border-[#262E42]'
                } ${
                  isRemoteRowActive
                    ? 'ring-1 ring-[#FF6200]/80'
                    : isLocalRowLocked
                    ? 'ring-1 ring-[#9D4EDD]/65'
                    : ''
                }`}
              >
                {/* Left Track Strip: Track Instrument Badge | Unified 16 × 1.0x | QNT | M | S | RND | CLR */}
                <div className="flex flex-nowrap items-center justify-between gap-1 shrink-0 md:h-full">
                  <button
                    type="button"
                    onClick={() => onSelectPart(trackId)}
                    data-testid={`track-header-${trackId}`}
                    className={`temple-bevel-btn relative h-[22px] md:h-[26px] md:[@media(min-height:730px)]:h-[32px] flex-1 min-w-[82px] md:min-w-[104px] px-1 md:px-1.5 rounded-[2px] bg-[#141A28] hover:bg-[#1E2538] border flex items-center justify-between gap-1 text-left cursor-pointer ${
                      isSelected ? '' : 'border-[#262E42]'
                    }`}
                    style={isSelected ? { borderColor: trackAccent } : undefined}
                    aria-label={`Select ${slotLabel}`}
                  >
                    <span className="flex items-center gap-1 md:gap-1.5 min-w-0">
                      <span
                        ref={(el) => registerTrackPulseRef?.(trackId, el)}
                        data-testid={`track-pulse-led-${trackId}`}
                        className="neon-pulse-led w-1.5 h-1.5 md:w-2 md:h-2 rounded-[1px] shrink-0"
                        style={
                          {
                            '--pulse-color': trackAccent,
                            opacity: audible ? 1 : 0.32,
                          } as React.CSSProperties
                        }
                        aria-hidden="true"
                      />
                      <span className="text-[9px] md:text-[10px] font-mono-tabular font-bold text-[#F1F5F9] truncate">
                        <span style={{ color: trackAccent }}>T{rowIdx + 1}</span>
                        <span className="text-[#64748B] mx-0.5 md:mx-1">·</span>
                        <span className="hidden sm:inline">{def.name}</span>
                        <span className="sm:hidden">{def.shortName}</span>
                      </span>
                    </span>
                    <span className="text-[8px] md:text-[8.5px] font-mono-tabular font-semibold text-[#94A3B8] shrink-0">
                      {activeCount}/{partStepCount}
                    </span>
                  </button>

                  {/* Unified Inline Step Count × Cycle Multiplier Control (e.g. 16 × 1.0x or 16 × 4/3x) */}
                  <StepMultiplierControl
                    trackId={trackId}
                    trackName={`T${rowIdx + 1} ${def.shortName}`}
                    stepCount={partStepCount}
                    value={stepMultipliers[trackId] ?? 1}
                    label={stepMultiplierLabels?.[trackId] ?? null}
                    pendingValue={pendingStepMultipliers[trackId]}
                    pendingLabel={pendingStepMultiplierLabels?.[trackId] ?? null}
                    accentHex={trackAccent}
                    onChangeStepCount={(nextCount) => onChangePartStepCount(trackId, nextCount)}
                    onChange={(nextMult, nextLabel) =>
                      onChangeTrackMultiplier(trackId, nextMult, nextLabel)
                    }
                    onReset={() => onResetTrackTiming(trackId)}
                  />

                  {/* Per-Track Binary M-Track Quantize Toggle (ON 100% / OFF) */}
                  <QuantizeToggle
                    trackName={`Track ${rowIdx + 1}`}
                    testId={`quantize-toggle-${trackId}`}
                    value={trackQuantize}
                    onChange={(pct) => onChangeTrackQuantize(trackId, pct)}
                  />

                  {/* Unified Keycap Utility Buttons: M | S | RND | CLR */}
                  <div className="flex items-center gap-[2px] shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleMute(trackId)}
                      aria-pressed={isMuted}
                      aria-label={`Mute ${slotLabel}`}
                      title={`Mute ${slotLabel}`}
                      className={`temple-bevel-btn touch-manipulation w-[22px] h-[22px] md:w-[27px] md:h-[26px] md:[@media(min-height:730px)]:h-[32px] rounded-[2px] border flex flex-col items-center justify-between py-[2px] md:[@media(min-height:730px)]:py-[3px] cursor-pointer ${
                        isMuted
                          ? 'bg-[#f97316] text-[#08090e] border-[#fb923c]'
                          : 'bg-[#171a27] text-[#d8dde8] border-[#222638] hover:bg-[#1e2334]'
                      }`}
                    >
                      <span
                        className="w-[70%] h-[2.5px] md:h-[3px] rounded-[1px] border border-[#08090e]/40"
                        style={{ backgroundColor: isMuted ? '#08090e' : '#9a3412' }}
                        aria-hidden="true"
                      />
                      <span className="font-mono-tabular text-[8px] md:text-[9px] font-extrabold leading-none">
                        M
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleSolo(trackId)}
                      aria-pressed={isSoloed}
                      aria-label={`Solo ${slotLabel}`}
                      title={`Solo ${slotLabel}`}
                      className={`temple-bevel-btn touch-manipulation w-[22px] h-[22px] md:w-[27px] md:h-[26px] md:[@media(min-height:730px)]:h-[32px] rounded-[2px] border flex flex-col items-center justify-between py-[2px] md:[@media(min-height:730px)]:py-[3px] cursor-pointer ${
                        isSoloed
                          ? 'bg-[#22c55e] text-[#08090e] border-[#4ade80]'
                          : 'bg-[#171a27] text-[#d8dde8] border-[#222638] hover:bg-[#1e2334]'
                      }`}
                    >
                      <span
                        className="w-[70%] h-[2.5px] md:h-[3px] rounded-[1px] border border-[#08090e]/40"
                        style={{ backgroundColor: isSoloed ? '#08090e' : '#166534' }}
                        aria-hidden="true"
                      />
                      <span className="font-mono-tabular text-[8px] md:text-[9px] font-extrabold leading-none">
                        S
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onRandomizePart(trackId)}
                      aria-label={`Randomize ${slotLabel}`}
                      title={`Randomize ${slotLabel}`}
                      className="temple-bevel-btn touch-manipulation w-[24px] h-[22px] md:w-[29px] md:h-[26px] md:[@media(min-height:730px)]:h-[32px] rounded-[2px] bg-[#171a27] hover:bg-[#1e2334] text-[#d8dde8] border border-[#222638] flex flex-col items-center justify-between py-[2px] md:[@media(min-height:730px)]:py-[3px] cursor-pointer"
                    >
                      <span
                        className="w-[70%] h-[2.5px] md:h-[3px] rounded-[1px] bg-[#22c55e] border border-[#08090e]/40"
                        aria-hidden="true"
                      />
                      <span className="font-mono-tabular text-[7px] md:text-[8.5px] font-extrabold leading-none">
                        RND
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onClearPart(trackId)}
                      aria-label={`Clear ${slotLabel}`}
                      title={`Clear ${slotLabel}`}
                      className="temple-bevel-btn touch-manipulation w-[24px] h-[22px] md:w-[29px] md:h-[26px] md:[@media(min-height:730px)]:h-[32px] rounded-[2px] bg-[#171a27] hover:bg-[#26140d] text-[#fb923c] border border-[#9a3412]/70 flex flex-col items-center justify-between py-[2px] md:[@media(min-height:730px)]:py-[3px] cursor-pointer"
                    >
                      <span
                        className="w-[70%] h-[2.5px] md:h-[3px] rounded-[1px] bg-[#f97316] border border-[#08090e]/40"
                        aria-hidden="true"
                      />
                      <span className="font-mono-tabular text-[7px] md:text-[8.5px] font-extrabold leading-none">
                        CLR
                      </span>
                    </button>
                  </div>
                </div>

                {/* 16-Step Tactile Pad Row (Touch & Mouse Digitakt Drag-Paint Enabled) */}
                <div
                  ref={(el) => {
                    rowContainerRefs.current[trackId] = el;
                  }}
                  style={{ touchAction: 'none' }}
                  className="grid grid-cols-8 md:grid-cols-[repeat(16,minmax(0,1fr))] gap-[3px] md:gap-1 flex-1 min-h-0 md:h-full"
                >
                  {rowSteps.map((isActive, stepIndex) => {
                    const isDisabled = stepIndex >= partStepCount;
                    const isAltBeatQuad = Math.floor(stepIndex / 4) % 2 === 1;
                    const ratchet = rowRatchets[stepIndex] ?? 1;
                    const condition = rowConditions[stepIndex] ?? '100%';
                    const stepLock = rowPLocks[stepIndex];
                    const lockCount = countStepPLocks(stepLock);
                    const lockedCarrier =
                      humorId === 'fmsynth' && stepLock?.carrierWave
                        ? getCarrierShortTag(String(stepLock.carrierWave))
                        : null;
                    const lockBadge = lockedCarrier ? `L·${lockedCarrier}` : 'L';
                    const isPLockSelected =
                      !isDisabled &&
                      pLockTarget !== null &&
                      pLockTarget.partId === trackId &&
                      pLockTarget.stepIndex === stepIndex;
                    const showRatchet = !isDisabled && isActive && ratchet > 1;
                    const showCond = !isDisabled && isActive && condition !== '100%';
                    const showLock =
                      !isDisabled && lockCount > 0 && (isActive || isPLockSelected);
                    const effectiveRootPitch = Number(
                      (humorId === 'fmsynth' ? undefined : stepLock?.pitch) ??
                        params[trackId]?.[humorId]?.pitch ??
                        DEFAULT_FM_NOTE
                    );
                    const effectiveStepMidi = resolveEffectiveFmMidi(
                      rowFmNotes[stepIndex] ?? DEFAULT_FM_NOTE,
                      effectiveRootPitch
                    );
                    const isBdTunedStep =
                      humorId === 'kick' &&
                      String(stepLock?.kickMode ?? params[trackId]?.kick?.kickMode ?? 'kick') === 'tuned';
                    const tunedBdMidi = Math.max(
                      21,
                      Math.min(
                        72,
                        Math.round(
                          Number(stepLock?.tunedNote ?? params[trackId]?.kick?.tunedNote ?? 36)
                        )
                      )
                    );
                    const noteLabel =
                      isActive && !isDisabled
                        ? humorId === 'fmsynth'
                          ? midiToNoteName(effectiveStepMidi)
                          : typeof stepLock?.noteMidi === 'number'
                          ? midiToNoteName(stepLock.noteMidi)
                          : isBdTunedStep
                          ? midiToNoteName(tunedBdMidi)
                          : null
                        : null;

                    const stepOriginKey = `${trackId}:${stepIndex}`;
                    const remoteStepOrigin =
                      remoteStepOrigins?.[stepOriginKey] ??
                      (remoteActiveSteps?.[stepOriginKey] ? 'p2' : null);
                    const remoteHaloClass =
                      remoteStepOrigin === 'p1'
                        ? 'remote-halo-p1'
                        : remoteStepOrigin === 'p2'
                        ? 'remote-halo-p2'
                        : '';

                    return (
                      <button
                        key={stepIndex}
                        ref={(el) => registerStepButtonRef(trackId, stepIndex, el)}
                        type="button"
                        disabled={isDisabled}
                        aria-disabled={isDisabled}
                        data-step-track={trackId}
                        data-step-index={stepIndex}
                        onPointerDown={(e) =>
                          handleTrackStepPointerDown(e, trackId, stepIndex, partStepCount)
                        }
                        onClick={(e) => {
                          const key = `${trackId}:${stepIndex}`;
                          const sup = suppressClickRef.current;
                          const nativeEv = e.nativeEvent as MouseEvent | PointerEvent;
                          const isKeyboardClick =
                            e.detail === 0 &&
                            (!('pointerType' in nativeEv) || nativeEv.pointerType === '');
                          if (
                            !isKeyboardClick &&
                            sup &&
                            sup.key === key &&
                            performance.now() < sup.untilMs
                          ) {
                            suppressClickRef.current = null;
                            return;
                          }
                          onToggleStep(trackId, stepIndex, e.shiftKey);
                        }}
                        onContextMenu={(e) => {
                          if (isDisabled) return;
                          e.preventDefault();
                          onCycleStepRatchet(trackId, stepIndex);
                        }}
                        aria-pressed={isDisabled ? false : isActive}
                        aria-label={`${slotLabel} step ${stepIndex + 1}${
                          isDisabled ? ' disabled' : ''
                        }${showRatchet ? ` ratchet ${ratchet}x` : ''}${
                          showCond ? ` condition ${condition}` : ''
                        }${showLock ? ` locked ${lockBadge}` : ''}${
                          noteLabel ? ` note ${noteLabel}` : ''
                        }`}
                        data-testid={`step-${trackId}-${stepIndex}`}
                        data-active={!isDisabled && isActive ? 'true' : undefined}
                        className={`step-pad touch-none relative min-h-[22px] md:min-h-[21px] md:[@media(min-height:730px)]:min-h-[26px] h-full rounded-[2px] border flex flex-col items-center justify-between py-[1.5px] md:[@media(min-height:730px)]:py-[3px] px-0.5 select-none ${
                          isDisabled
                            ? 'bg-[#07090F] border-[#1A2030] opacity-40 cursor-not-allowed'
                            : isPLockSelected
                            ? 'temple-bevel-btn ring-2 ring-[#9D4EDD] border-[#F1F5F9] cursor-pointer'
                            : isActive
                            ? 'temple-bevel-btn border-[#F1F5F9]/40 cursor-pointer'
                            : isAltBeatQuad
                            ? 'temple-bevel-btn bg-[#1E2538] border-[#262E42] hover:border-[#00D0FF]/70 cursor-pointer'
                            : 'temple-bevel-btn bg-[#141A28] border-[#262E42] hover:border-[#00D0FF]/70 cursor-pointer'
                        } ${remoteHaloClass}`}
                        style={
                          {
                            '--track-accent': trackAccent,
                            ...(!isDisabled && isActive
                              ? {
                                  backgroundColor: audible ? trackAccent : '#262E42',
                                  boxShadow: audible
                                    ? 'inset 0 1px 0 rgba(255,255,255,0.22)'
                                    : undefined,
                                }
                              : {}),
                          } as React.CSSProperties
                        }
                      >
                        {/* Top LED Strip (subdivided into N ticks when Ratchet > 1) */}
                        {showRatchet ? (
                          <span className="w-[88%] h-1 md:h-[5px] flex gap-[1px] pointer-events-none" aria-hidden="true">
                            {Array.from({ length: ratchet }, (_, idx) => (
                              <span
                                key={idx}
                                className="step-led-seg flex-1 h-full rounded-[1px] border border-[#08090e]/45"
                                style={{
                                  backgroundColor: audible ? '#08090e' : '#8a93ad',
                                }}
                              />
                            ))}
                          </span>
                        ) : (
                          <span
                            className="step-led-seg w-4/5 h-1 md:h-[5px] rounded-[1px] border border-[#08090e]/35 pointer-events-none"
                            style={{
                              backgroundColor: isDisabled
                                ? '#1b1f30'
                                : isActive
                                ? audible
                                  ? '#08090e'
                                  : '#8a93ad'
                                : isAltBeatQuad
                                ? '#2c324a'
                                : '#222638',
                            }}
                            aria-hidden="true"
                          />
                        )}

                        {/* Step Label / Note + Ratchet / Cond / Lock Tags */}
                        <div className="flex flex-col items-center justify-center leading-none w-full flex-1 overflow-hidden pointer-events-none">
                          <span
                            className={`step-num text-[9.5px] md:text-[11px] font-mono-tabular font-extrabold leading-none ${
                              isDisabled
                                ? 'text-[#4b536b]'
                                : isActive
                                ? audible
                                  ? 'text-[#08090e]'
                                  : 'text-[#d8dde8]'
                                : 'text-[#8a93ad]'
                            }`}
                          >
                            {noteLabel ?? stepIndex + 1}
                          </span>
                          {(showRatchet || showCond || showLock) && (
                            <div className="flex items-center justify-center gap-[1px] mt-[2px] max-w-full overflow-hidden">
                              {showRatchet && (
                                <span className="px-[2px] rounded-[1px] bg-[#08090e] text-[#c084fc] text-[6.5px] md:text-[7.5px] font-mono-tabular font-extrabold leading-none">
                                  {ratchet}x
                                </span>
                              )}
                              {showCond && (
                                <span className="px-[2px] rounded-[1px] bg-[#08090e] text-[#38bdf8] text-[6.5px] md:text-[7.5px] font-mono-tabular font-extrabold leading-none">
                                  {condition}
                                </span>
                              )}
                              {showLock && (
                                <span className="px-[2px] rounded-[1px] bg-[#171422] text-[#d8dde8] text-[6.5px] md:text-[7.5px] font-mono-tabular font-extrabold leading-none">
                                  {showRatchet && showCond ? 'L' : lockBadge}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {stepAmountModal === 'seq' && (
        <StepAmountPopover
          title="GLOBAL SEQ STEPS"
          subtitle="Maximum sequencer loop length across all tracks (1–16)"
          value={clampedSeqLen}
          accentHex="#00D2FF"
          anchorEl={seqStepsBtnRef.current}
          testId="seq-length-popover"
          onChange={(next) => onChangeSeqLength(next)}
          onClose={() => setStepAmountModal(null)}
        />
      )}

      {stepAmountModal === 'master' && (
        <StepAmountPopover
          title="M.BEAT STEPS"
          subtitle="Master beat quantize timeline division (1–16)"
          value={clampedMasterLen}
          accentHex="#9D4EDD"
          anchorEl={masterStepsBtnRef.current}
          testId="master-steps-popover"
          onChange={(next) => onChangeMasterStepCount(next)}
          onClose={() => setStepAmountModal(null)}
        />
      )}
    </section>
  );
});

