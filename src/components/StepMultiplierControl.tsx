import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import {
  clampPartStepCount,
  clampStepMultiplier,
  formatStepMultiplierWithLabel,
  getMultiplierCycleBars,
  MAX_PART_STEPS,
  MIN_PART_STEPS,
  normalizeStepMultiplierLabel,
  parseStepMultiplierInput,
} from '../audio/sequencerLogic';
import {
  MAX_STEP_MULTIPLIER,
  MIN_STEP_MULTIPLIER,
  RATIONAL_MULTIPLIER_PRESETS,
  RationalMultiplierPreset,
  TrackId,
} from '../audio/synthConfig';

interface StepMultiplierControlProps {
  trackId: TrackId;
  trackName: string;
  stepCount: number;
  value: number;
  label?: string | null;
  pendingValue?: number;
  pendingLabel?: string | null;
  accentHex?: string;
  onChangeStepCount: (nextCount: number | ((prev: number) => number)) => void;
  onChange: (nextMultiplier: number, nextLabel: string | null) => void;
  onReset: () => void;
}

const KEYPAD_DIGITS = ['7', '8', '9', '4', '5', '6', '1', '2', '3'] as const;
const QUICK_STEP_COUNTS = [4, 8, 12, 16] as const;

function buildSeedDraft(val: number, lbl?: string | null): string {
  const cleanLabel = normalizeStepMultiplierLabel(lbl);
  if (cleanLabel) return cleanLabel;
  return String(Number(clampStepMultiplier(val).toFixed(2)));
}

export const StepMultiplierControl: React.FC<StepMultiplierControlProps> = React.memo(({
  trackId,
  trackName,
  stepCount,
  value,
  label,
  pendingValue,
  pendingLabel,
  accentHex = '#00D0FF',
  onChangeStepCount,
  onChange,
  onReset,
}) => {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(() => buildSeedDraft(value, label));
  const draftRef = useRef(draft);
  const freshReplaceRef = useRef(true);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const dialogId = useId();

  const clampedSteps = clampPartStepCount(stepCount);
  const activeM = clampStepMultiplier(value);
  const activeLabel = normalizeStepMultiplierLabel(label);
  const hasPending =
    pendingValue !== undefined &&
    (Math.abs(clampStepMultiplier(pendingValue) - activeM) > 1e-4 ||
      normalizeStepMultiplierLabel(pendingLabel) !== activeLabel);
  const displayPending = hasPending ? clampStepMultiplier(pendingValue!) : null;
  const displayPendingLabel = hasPending ? normalizeStepMultiplierLabel(pendingLabel) : null;
  const cycleBars = getMultiplierCycleBars(displayPending ?? activeM);
  const isNonDefaultMultiplier = Math.abs(activeM - 1) > 1e-4 || activeLabel !== null;
  const isModified = isNonDefaultMultiplier || clampedSteps !== 16;

  const activeBadgeText = formatStepMultiplierWithLabel(activeM, activeLabel, true);
  const pendingBadgeText =
    displayPending !== null
      ? formatStepMultiplierWithLabel(displayPending, displayPendingLabel, true)
      : null;

  useEffect(() => {
    if (!open) {
      const synced = buildSeedDraft(activeM, activeLabel);
      draftRef.current = synced;
      freshReplaceRef.current = true;
      setDraft(synced);
    }
  }, [activeM, activeLabel, open]);

  const commitValue = (rawStr: string = draftRef.current) => {
    const parsed = parseStepMultiplierInput(rawStr);
    if (!parsed) return;
    onChangeRef.current(parsed.value, parsed.label);
    const nextStr = buildSeedDraft(parsed.value, parsed.label);
    draftRef.current = nextStr;
    freshReplaceRef.current = true;
    setDraft(nextStr);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleReset = () => {
    onReset();
    draftRef.current = '1';
    freshReplaceRef.current = true;
    setDraft('1');
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleToggle = () => {
    if (open) {
      setOpen(false);
    } else {
      const seedStr = buildSeedDraft(
        displayPending ?? activeM,
        displayPending !== null ? displayPendingLabel : activeLabel
      );
      draftRef.current = seedStr;
      freshReplaceRef.current = true;
      setDraft(seedStr);
      setOpen(true);
    }
  };

  const handleDigit = (d: string) => {
    const base = freshReplaceRef.current ? '' : draftRef.current;
    freshReplaceRef.current = false;
    let next = base;
    if (base.includes('/')) {
      const [numPart, denPart] = base.split('/');
      if (denPart.length < 2) {
        next = `${numPart}/${denPart}${d}`;
      }
    } else if (base.includes('.')) {
      const [, dec] = base.split('.');
      if (dec.length < 2) {
        next = base + d;
      }
    } else if (base.length < 2) {
      next = base + d;
    }
    draftRef.current = next;
    setDraft(next);
  };

  const handleDot = () => {
    const base = freshReplaceRef.current ? '0' : draftRef.current || '0';
    freshReplaceRef.current = false;
    if (base.includes('/') || base.includes('.')) return;
    const next = `${base}.`;
    draftRef.current = next;
    setDraft(next);
  };

  const handleSlash = () => {
    const base = freshReplaceRef.current ? '' : draftRef.current;
    freshReplaceRef.current = false;
    if (!base || base.includes('/') || base.includes('.')) return;
    const next = `${base}/`;
    draftRef.current = next;
    setDraft(next);
  };

  const handleClear = () => {
    freshReplaceRef.current = false;
    draftRef.current = '';
    setDraft('');
  };

  const handleBackspace = () => {
    if (freshReplaceRef.current) {
      handleClear();
      return;
    }
    const next = draftRef.current.slice(0, -1);
    draftRef.current = next;
    setDraft(next);
  };

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        commitValue(draftRef.current);
      } else if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === '.') {
        e.preventDefault();
        handleDot();
      } else if (e.key === '/') {
        e.preventDefault();
        handleSlash();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const handlePreset = (preset: RationalMultiplierPreset) => {
    const nextVal = clampStepMultiplier(preset.value);
    const nextLabel = normalizeStepMultiplierLabel(preset.label);
    onChange(nextVal, nextLabel);
    const nextStr = buildSeedDraft(nextVal, nextLabel);
    draftRef.current = nextStr;
    freshReplaceRef.current = true;
    setDraft(nextStr);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const parsedPreview = parseStepMultiplierInput(draft);
  const previewValue = parsedPreview ? parsedPreview.value : activeM;
  const previewLabel = parsedPreview ? parsedPreview.label : activeLabel;
  const canApply = parsedPreview !== null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggle}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? dialogId : undefined}
        aria-label={`${trackName} step count and multiplier: ${clampedSteps} steps × ${activeBadgeText}${
          pendingBadgeText !== null ? `, queued ${pendingBadgeText}` : ''
        }`}
        data-testid={`multiplier-btn-${trackId}`}
        data-step-count={clampedSteps}
        data-multiplier={activeM}
        data-multiplier-label={activeLabel ?? ''}
        data-pending-multiplier={displayPending ?? ''}
        title={`${trackName}: ${clampedSteps} steps × ${activeBadgeText} (${cycleBars} ${
          cycleBars === 1 ? 'bar' : 'bars'
        } cycle)${pendingBadgeText !== null ? ` · Queued: ${pendingBadgeText}` : ''}`}
        className={`temple-bevel-btn led-segment-readout touch-manipulation h-[22px] md:h-[26px] md:[@media(min-height:730px)]:h-[32px] min-w-[60px] md:min-w-[74px] px-1 md:px-1.5 rounded-[2px] border flex flex-col items-center justify-center leading-none font-mono-tabular cursor-pointer shrink-0 select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00D0FF] ${
          open || hasPending
            ? 'bg-[#1A1429] border-[#9D4EDD] text-[#C084FC]'
            : isModified
            ? 'bg-[#0C1826] hover:bg-[#132538] border-[#00D0FF]/70 text-[#F1F5F9]'
            : 'bg-[#0C101A] hover:bg-[#141A28] border-[#262E42] text-[#F1F5F9]'
        }`}
      >
        <span className="text-[9.5px] md:text-[10px] font-bold tracking-tight pointer-events-none whitespace-nowrap">
          <span style={{ color: clampedSteps !== 16 ? accentHex : '#E2E8F0' }}>{clampedSteps}</span>
          <span className="text-[#64748B] mx-[2px]">×</span>
          <span style={{ color: isNonDefaultMultiplier ? accentHex : '#CBD5E1' }}>
            {activeBadgeText}
          </span>
        </span>
        {pendingBadgeText !== null && (
          <span className="text-[7px] font-bold text-[#F59E0B] leading-none mt-[1px] pointer-events-none">
            &rarr;{pendingBadgeText}
          </span>
        )}
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[95] bg-[#07090F]/72 backdrop-blur-[6px] flex items-center justify-center p-3 md:p-6"
            onPointerDown={(e) => {
              if (e.target === e.currentTarget) {
                e.preventDefault();
                e.stopPropagation();
                setOpen(false);
              }
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              id={dialogId}
              role="dialog"
              aria-modal="true"
              aria-label={`${trackName} Step Count and Multiplier`}
              data-testid={`multiplier-popover-${trackId}`}
              className="w-[min(352px,calc(100vw-24px))] md:w-[440px] lg:w-[480px] max-h-[calc(100dvh-24px)] overflow-y-auto temple-window border border-[#262E42] bg-[#0C101A]/98 p-3.5 md:p-5 flex flex-col gap-2.5 md:gap-3.5 shadow-[0_28px_72px_rgba(0,0,0,0.88)]"
            >
              {/* Header with Dedicated RESET Button */}
              <div className="flex items-center justify-between gap-2 border-b border-[#262E42] pb-2">
                <span className="flex items-center gap-2 text-[10.5px] md:text-xs font-mono-tabular font-bold uppercase tracking-wider text-[#F1F5F9] truncate">
                  <span
                    className="w-2.5 h-2.5 rounded-[1px] shrink-0"
                    style={{ backgroundColor: accentHex }}
                    aria-hidden="true"
                  />
                  {trackName} TIMING
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[9px] md:text-[11px] font-mono-tabular font-semibold text-[#94A3B8]">
                    {getMultiplierCycleBars(previewValue)}B
                  </span>
                  <button
                    type="button"
                    onClick={handleReset}
                    data-testid={`multiplier-reset-${trackId}`}
                    aria-label={`Reset ${trackName} to 16 steps and 1.0x speed`}
                    title="Reset track to 16 steps × 1.0x"
                    className="temple-bevel-btn touch-manipulation h-[22px] md:h-[26px] px-2 rounded-[2px] bg-[#1E1418] hover:bg-[#2E1B20] border border-[#FF6200]/75 text-[#FF8533] font-mono-tabular text-[9px] md:text-[10.5px] font-extrabold uppercase tracking-wider flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>RESET</span>
                  </button>
                </div>
              </div>

              {/* Section 1: Step Count (1..16) */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[9.5px] md:text-[11px] font-mono-tabular font-semibold uppercase tracking-wider text-[#94A3B8]">
                    Step Length ({MIN_PART_STEPS}–{MAX_PART_STEPS})
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onChangeStepCount((prev) => clampPartStepCount(prev - 1))}
                      disabled={clampedSteps <= MIN_PART_STEPS}
                      aria-label={`Decrease steps for ${trackName}`}
                      data-testid={`popover-steps-dec-${trackId}`}
                      className="temple-bevel-btn w-7 h-7 md:w-9 md:h-9 rounded-[2px] bg-[#141A28] hover:bg-[#1E2538] border border-[#262E42] text-[#F1F5F9] flex items-center justify-center cursor-pointer disabled:opacity-35"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span
                      data-testid={`popover-steps-val-${trackId}`}
                      className="min-w-[32px] md:min-w-[40px] text-center font-mono-tabular text-xs md:text-base font-extrabold text-[#F1F5F9]"
                    >
                      {clampedSteps}
                    </span>
                    <button
                      type="button"
                      onClick={() => onChangeStepCount((prev) => clampPartStepCount(prev + 1))}
                      disabled={clampedSteps >= MAX_PART_STEPS}
                      aria-label={`Increase steps for ${trackName}`}
                      data-testid={`popover-steps-inc-${trackId}`}
                      className="temple-bevel-btn w-7 h-7 md:w-9 md:h-9 rounded-[2px] bg-[#141A28] hover:bg-[#1E2538] border border-[#262E42] text-[#F1F5F9] flex items-center justify-center cursor-pointer disabled:opacity-35"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Quick step lengths">
                  {QUICK_STEP_COUNTS.map((cnt) => {
                    const active = clampedSteps === cnt;
                    return (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => onChangeStepCount(cnt)}
                        data-testid={`popover-steps-preset-${trackId}-${cnt}`}
                        className={`temple-bevel-btn h-7 md:h-9 rounded-[2px] border font-mono-tabular text-[10.5px] md:text-xs font-bold cursor-pointer ${
                          active
                            ? 'text-[#07090F] border-transparent'
                            : 'bg-[#141A28] hover:bg-[#1E2538] text-[#CBD5E1] border-[#262E42]'
                        }`}
                        style={active ? { backgroundColor: accentHex } : undefined}
                      >
                        {cnt}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Section 2: Rational & Standard Multiplier Presets */}
              <div className="flex flex-col gap-1.5 border-t border-[#262E42] pt-2">
                <span className="text-[9.5px] md:text-[11px] font-mono-tabular font-semibold uppercase tracking-wider text-[#94A3B8]">
                  Ratio &amp; Multiplier ({MIN_STEP_MULTIPLIER}x–{MAX_STEP_MULTIPLIER}x)
                </span>
                <div
                  className="grid grid-cols-4 gap-1.5"
                  role="group"
                  aria-label="Rational and multiplier presets"
                >
                  {RATIONAL_MULTIPLIER_PRESETS.map((preset) => {
                    const isActive =
                      !hasPending &&
                      Math.abs(activeM - preset.value) < 1e-4 &&
                      activeLabel === preset.label;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handlePreset(preset)}
                        data-testid={`multiplier-preset-${trackId}-${preset.id}`}
                        className={`temple-bevel-btn touch-manipulation h-7 md:h-9 rounded-[2px] border font-mono-tabular text-[10.5px] md:text-xs font-bold cursor-pointer ${
                          isActive
                            ? 'bg-[#00D0FF] text-[#07090F] border-[#38BDF8]'
                            : 'bg-[#141A28] hover:bg-[#1E2538] text-[#F1F5F9] border-[#262E42]'
                        }`}
                      >
                        {preset.display}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Custom Digital Readout & Calculator Keypad (with / Fraction Key) */}
              <div className="win95-sunken led-segment-readout px-2.5 py-1.5 flex items-center justify-between bg-[#07090F] border border-[#262E42]">
                <span className="text-[9.5px] md:text-[11px] font-mono-tabular font-bold uppercase text-[#64748B]">
                  {draft.includes('/') ? 'RATIO' : 'CUSTOM'}
                </span>
                <span
                  data-testid={`multiplier-readout-${trackId}`}
                  className={`font-mono-tabular text-base md:text-xl font-extrabold ${
                    canApply ? 'text-[#00D0FF]' : 'text-[#F59E0B]'
                  }`}
                >
                  {draft ? `${draft}x` : '---'}
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {KEYPAD_DIGITS.slice(0, 3).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => handleDigit(d)}
                    data-testid={`multiplier-key-${trackId}-${d}`}
                    className="temple-bevel-btn touch-manipulation h-7 md:h-9 bg-[#141A28] hover:bg-[#1E2538] border border-[#262E42] text-[#F1F5F9] font-mono-tabular text-xs md:text-sm font-bold cursor-pointer rounded-[2px]"
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handleSlash}
                  data-testid={`multiplier-key-${trackId}-slash`}
                  aria-label="Fraction slash"
                  title="Enter rational fraction (e.g., 4/3 or 7/4)"
                  className="temple-bevel-btn touch-manipulation h-7 md:h-9 bg-[#171229] hover:bg-[#231B3D] border border-[#9D4EDD]/60 text-[#C084FC] font-mono-tabular text-sm md:text-base font-extrabold cursor-pointer rounded-[2px]"
                >
                  /
                </button>

                {KEYPAD_DIGITS.slice(3, 6).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => handleDigit(d)}
                    data-testid={`multiplier-key-${trackId}-${d}`}
                    className="temple-bevel-btn touch-manipulation h-7 md:h-9 bg-[#141A28] hover:bg-[#1E2538] border border-[#262E42] text-[#F1F5F9] font-mono-tabular text-xs md:text-sm font-bold cursor-pointer rounded-[2px]"
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handleDot}
                  data-testid={`multiplier-key-${trackId}-dot`}
                  aria-label="Decimal point"
                  className="temple-bevel-btn touch-manipulation h-7 md:h-9 bg-[#141A28] hover:bg-[#1E2538] border border-[#262E42] text-[#C084FC] font-mono-tabular text-sm md:text-base font-bold cursor-pointer rounded-[2px]"
                >
                  .
                </button>

                {KEYPAD_DIGITS.slice(6, 9).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => handleDigit(d)}
                    data-testid={`multiplier-key-${trackId}-${d}`}
                    className="temple-bevel-btn touch-manipulation h-7 md:h-9 bg-[#141A28] hover:bg-[#1E2538] border border-[#262E42] text-[#F1F5F9] font-mono-tabular text-xs md:text-sm font-bold cursor-pointer rounded-[2px]"
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handleBackspace}
                  data-testid={`multiplier-backspace-${trackId}`}
                  aria-label="Backspace"
                  className="temple-bevel-btn touch-manipulation h-7 md:h-9 bg-[#141A28] hover:bg-[#1E2538] border border-[#262E42] text-[#94A3B8] font-mono-tabular text-[11px] md:text-xs font-bold cursor-pointer rounded-[2px]"
                >
                  DEL
                </button>

                <button
                  type="button"
                  onClick={() => handleDigit('0')}
                  data-testid={`multiplier-key-${trackId}-0`}
                  className="col-span-2 temple-bevel-btn touch-manipulation h-7 md:h-9 bg-[#141A28] hover:bg-[#1E2538] border border-[#262E42] text-[#F1F5F9] font-mono-tabular text-xs md:text-sm font-bold cursor-pointer rounded-[2px]"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={handleClear}
                  data-testid={`multiplier-clear-${trackId}`}
                  className="col-span-2 temple-bevel-btn touch-manipulation h-7 md:h-9 bg-[#141A28] hover:bg-[#241612] border border-[#FF6200]/50 text-[#FF6200] font-mono-tabular text-[10.5px] md:text-xs font-bold uppercase cursor-pointer rounded-[2px]"
                >
                  Clear
                </button>
              </div>

              <button
                type="button"
                onClick={() => commitValue()}
                disabled={!canApply}
                data-testid={`multiplier-apply-${trackId}`}
                className="temple-bevel-btn touch-manipulation h-8 md:h-10 w-full bg-[#00D0FF] hover:bg-[#38BDF8] border border-[#38BDF8] text-[#07090F] font-mono-tabular text-xs md:text-sm font-extrabold uppercase cursor-pointer rounded-[2px] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {canApply
                  ? `Apply (${clampedSteps} × ${formatStepMultiplierWithLabel(
                      previewValue,
                      previewLabel,
                      true
                    )})`
                  : 'Enter valid ratio'}
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
});
