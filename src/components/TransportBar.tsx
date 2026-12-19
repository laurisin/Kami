import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Circle,
  Delete,
  Maximize2,
  Minimize2,
  Minus,
  Play,
  Plus,
  Power,
  RotateCcw,
  Square,
  X,
} from 'lucide-react';
import {
  clampBpm,
  computeTapTempoBpm,
  MAX_BPM,
  MIN_BPM,
  TrackSwings,
} from '../audio/sequencerLogic';
import { TrackHumorMap, TrackId } from '../audio/synthConfig';
import { PWAInstallButton } from './PWAControls';
import { RotaryKnob } from './RotaryKnob';
import { SwingMixer } from './SwingMixer';

interface TransportBarProps {
  isPlaying: boolean;
  autoRecord: boolean;
  bpm: number;
  swing: number;
  trackSwings: TrackSwings;
  masterVolume: number;
  trackHumors: TrackHumorMap;
  stepReadoutRef: React.RefObject<HTMLDivElement | null>;
  isFullscreen: boolean;
  hideFullscreenButton?: boolean;
  tempoLocked?: boolean;
  jamLinkSlot?: React.ReactNode;
  mobileJamStripSlot?: React.ReactNode;
  remoteControlHalos?: Record<string, 'p1' | 'p2'>;
  loopRecorderSlot?: React.ReactNode;
  onTogglePlay: () => void;
  onToggleAutoRecord: () => void;
  onChangeBpm: (bpm: number | ((prev: number) => number)) => void;
  onChangeSwing: (swing: number) => void;
  onChangeTrackSwing: (trackId: TrackId, swing: number) => void;
  onChangeMasterVolume: (vol: number) => void;
  onToggleFullscreen: () => void;
  onResetSynth: () => void;
  onExitApp: () => void;
}

const KEYPAD_DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;
const QUICK_BPM_PRESETS = [96, 120, 127, 134, 142] as const;

export const TransportBar: React.FC<TransportBarProps> = React.memo(({
  isPlaying,
  autoRecord,
  bpm,
  swing,
  trackSwings,
  masterVolume,
  trackHumors,
  stepReadoutRef,
  isFullscreen,
  hideFullscreenButton = false,
  tempoLocked = false,
  jamLinkSlot,
  mobileJamStripSlot,
  remoteControlHalos,
  loopRecorderSlot,
  onTogglePlay,
  onToggleAutoRecord,
  onChangeBpm,
  onChangeSwing,
  onChangeTrackSwing,
  onChangeMasterVolume,
  onToggleFullscreen,
  onResetSynth,
  onExitApp,
}) => {
  const clockContainerRef = useRef<HTMLDivElement | null>(null);
  const bpmInputRef = useRef<HTMLInputElement | null>(null);
  const tapTimestampsRef = useRef<number[]>([]);
  const tapFlashTimeoutRef = useRef<number | null>(null);

  const [tapFlashing, setTapFlashing] = useState(false);
  const [bpmDraft, setBpmDraft] = useState(String(bpm));
  const [bpmEditorOpen, setBpmEditorOpen] = useState(false);
  const [bpmFreshReplace, setBpmFreshReplace] = useState(false);
  const bpmDialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!bpmEditorOpen) {
      setBpmDraft(String(bpm));
    }
  }, [bpm, bpmEditorOpen]);

  useEffect(() => {
    return () => {
      if (tapFlashTimeoutRef.current !== null) {
        window.clearTimeout(tapFlashTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!bpmEditorOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setBpmDraft(String(bpm));
        setBpmEditorOpen(false);
        setBpmFreshReplace(false);
        bpmInputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [bpm, bpmEditorOpen]);

  const commitBpmDraft = (raw: string, closePopover = true) => {
    const parsed = parseInt(raw, 10);
    if (Number.isFinite(parsed)) {
      const clamped = clampBpm(parsed);
      onChangeBpm(clamped);
      setBpmDraft(String(clamped));
    } else {
      setBpmDraft(String(bpm));
    }
    if (closePopover) {
      setBpmEditorOpen(false);
      setBpmFreshReplace(false);
    }
  };

  const handleTapTempo = () => {
    const res = computeTapTempoBpm(tapTimestampsRef.current, performance.now());
    tapTimestampsRef.current = res.timestamps;
    if (res.bpm !== null) {
      onChangeBpm(res.bpm);
      setBpmDraft(String(res.bpm));
    }
    setTapFlashing(true);
    if (tapFlashTimeoutRef.current !== null) {
      window.clearTimeout(tapFlashTimeoutRef.current);
    }
    tapFlashTimeoutRef.current = window.setTimeout(() => {
      setTapFlashing(false);
    }, 110);
  };

  const handleKeypadDigit = (digit: string) => {
    const nextDigits = bpmFreshReplace
      ? digit
      : (bpmDraft + digit).slice(0, 3);
    setBpmFreshReplace(false);
    setBpmDraft(nextDigits);
  };

  const handleKeypadBackspace = () => {
    if (bpmFreshReplace) {
      setBpmFreshReplace(false);
      setBpmDraft('');
      return;
    }
    setBpmDraft((prev) => prev.slice(0, -1));
  };

  return (
    <header className="shrink-0 border-b border-[#2C354A] flex flex-col">
      <div className="temple-titlebar-blue rounded-none px-1.5 md:px-2 py-[3px] md:[@media(min-height:730px)]:py-[5px] flex flex-wrap md:flex-nowrap items-center justify-between gap-1 md:gap-1.5">
        {/* Brand + (Mobile: Play & REC stacked directly underneath logo; Desktop: inline Brand + JamLink + Play/REC) */}
        <div className="flex flex-col md:flex-row md:items-center gap-1 md:gap-2 shrink-0">
          {/* Inert Kami Block Pixel-Art Tower Emblem + Title */}
          <div
            data-testid="kami-block-brand"
            className="flex items-center gap-1.5 md:gap-2 shrink-0 text-left px-0.5 md:px-1 py-0.5 select-none"
          >
            <div
              className="w-5 h-5 md:w-6 md:h-6 rounded-[2px] border border-[#2C354A] bg-[#080A10] flex items-center justify-center shrink-0 overflow-hidden"
              aria-hidden="true"
              data-testid="kami-block-logo"
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                shapeRendering="crispEdges"
                className="block w-6 h-6"
              >
                <rect width="24" height="24" fill="#080A10" />
                <rect x="6" y="1" width="1" height="1" fill="#FF6B00" />
                <rect x="6" y="2" width="1" height="2" fill="#94A3B8" />
                <rect x="13" y="2" width="4" height="2" fill="#00D2FF" />
                <rect x="14" y="4" width="2" height="1" fill="#64748B" />
                <rect x="5" y="4" width="5" height="2" fill="#2C354A" />
                <rect x="4" y="5" width="16" height="1" fill="#94A3B8" />
                <rect x="4" y="6" width="16" height="16" fill="#161B29" />
                <rect x="10" y="6" width="3" height="16" fill="#22293A" />
                <rect x="4" y="9" width="16" height="1" fill="#0E121D" />
                <rect x="4" y="13" width="16" height="1" fill="#0E121D" />
                <rect x="4" y="17" width="16" height="1" fill="#0E121D" />
                <rect x="6" y="7" width="2" height="2" fill="#00D2FF" />
                <rect x="14" y="7" width="2" height="2" fill="#10B981" />
                <rect x="17" y="7" width="2" height="2" fill="#FF6B00" />
                <rect x="6" y="10" width="2" height="2" fill="#A855F7" />
                <rect x="14" y="10" width="2" height="2" fill="#00D2FF" />
                <rect x="17" y="10" width="2" height="2" fill="#0E121D" />
                <rect x="6" y="14" width="2" height="2" fill="#FF6B00" />
                <rect x="14" y="14" width="2" height="2" fill="#A855F7" />
                <rect x="17" y="14" width="2" height="2" fill="#10B981" />
                <rect x="6" y="18" width="2" height="3" fill="#00D2FF" />
                <rect x="14" y="18" width="4" height="3" fill="#0E121D" />
                <rect x="15" y="19" width="2" height="2" fill="#FF6B00" />
                <rect x="3" y="21" width="18" height="2" fill="#2C354A" />
              </svg>
            </div>
            <div>
              <h1 className="font-display text-sm font-bold tracking-wider text-[#F1F5F9] uppercase leading-none whitespace-nowrap">
                KAMI <span className="text-[#00D2FF]">BLOCK</span>
              </h1>
              <div className="flex items-center gap-1 mt-[3px] hidden lg:flex">
                <span className="inline-flex h-[3px] w-12 rounded-none overflow-hidden" aria-hidden="true">
                  <span className="flex-1 bg-[#FF6B00]" />
                  <span className="flex-1 bg-[#00D2FF]" />
                  <span className="flex-1 bg-[#A855F7]" />
                  <span className="flex-1 bg-[#10B981]" />
                </span>
              </div>
            </div>
          </div>

          <div className="hidden md:flex items-center shrink-0">{jamLinkSlot}</div>

          {/* Play & REC: Directly underneath Kami Block logo on mobile (< md); vertical stack beside clock on desktop */}
          <div
            data-testid="transport-play-rec-group"
            className="flex flex-row md:flex-col gap-1 md:gap-[2px] md:[@media(min-height:730px)]:gap-[3px] shrink-0"
          >
            <button
              type="button"
              onClick={onTogglePlay}
              aria-pressed={isPlaying}
              data-testid="transport-play-btn"
              className={`temple-bevel-btn h-[26px] md:h-[23px] md:[@media(min-height:730px)]:h-[28px] min-w-[68px] px-2.5 rounded-[2px] font-mono-tabular font-bold text-[10.5px] uppercase flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap border ${
                isPlaying
                  ? 'bg-[#10B981] hover:bg-[#34D399] text-[#080A10] border-[#34D399]'
                  : 'bg-[#161B29] hover:bg-[#22293A] text-[#F1F5F9] border-[#10B981]/60'
              }`}
            >
              {isPlaying ? (
                <Square className="w-3 h-3 fill-current" />
              ) : (
                <Play className="w-3 h-3 fill-current text-[#10B981]" />
              )}
              <span>{isPlaying ? 'Stop' : 'Play'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleAutoRecord}
              aria-pressed={autoRecord}
              aria-label="Toggle per-step automation record"
              data-testid="auto-record-btn"
              title="Per-Step Automation Record: captures knob values onto each triggered step start"
              className={`temple-bevel-btn h-[26px] md:h-[21px] md:[@media(min-height:730px)]:h-[26px] min-w-[54px] md:min-w-[68px] px-2 rounded-[2px] font-mono-tabular font-bold text-[10px] uppercase flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap border ${
                autoRecord
                  ? 'led-red-armed'
                  : 'bg-[#161B29] hover:bg-[#22293A] text-[#94A3B8] border-[#2C354A]'
              }`}
            >
              <Circle className={`w-2 h-2 fill-current ${autoRecord ? 'text-current' : 'text-[#EF4444]'}`} />
              <span>REC</span>
            </button>
          </div>
        </div>

        {/* Clock/Tap/Keypad */}
        <div className="flex items-center gap-1 md:gap-1.5 flex-nowrap">
          {/* Clock: Editable Tempo + On-Screen Keypad + Tap Tempo + Step */}
          <div ref={clockContainerRef} className="relative shrink-0">
            <div className="temple-led-screen led-segment-readout px-1 md:px-1.5 py-[2px] md:[@media(min-height:730px)]:py-[3px] flex flex-col gap-[2px] md:[@media(min-height:730px)]:gap-[3px]">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={tempoLocked}
                  onClick={() => onChangeBpm((prev) => clampBpm(prev - 1))}
                  aria-label="Decrease BPM"
                  className="temple-bevel-btn w-5 h-[22px] bg-[#161B29] hover:bg-[#22293A] disabled:opacity-40 border border-[#2C354A] text-[#F1F5F9] flex items-center justify-center cursor-pointer disabled:cursor-not-allowed rounded-[2px]"
                >
                  <Minus className="w-3 h-3" />
                </button>

                <div
                  className="px-0.5 text-center"
                  onWheel={(e) => {
                    if (tempoLocked) return;
                    e.preventDefault();
                    onChangeBpm(clampBpm(bpm + (e.deltaY < 0 ? 1 : -1)));
                  }}
                >
                  <div className="text-[7px] font-mono-tabular uppercase tracking-wider text-[#8a93ad] leading-none mb-[1px]">
                    Tempo
                  </div>
                  <input
                    ref={bpmInputRef}
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    disabled={tempoLocked}
                    value={bpmEditorOpen ? bpmDraft : String(bpm)}
                    aria-label="Tempo BPM"
                    data-testid="bpm-input"
                    title={tempoLocked ? 'BPM locked while recording loop' : 'Tap or type BPM (3–333)'}
                    onFocus={(e) => {
                      setBpmEditorOpen(true);
                      setBpmDraft(String(bpm));
                      setBpmFreshReplace(true);
                      e.currentTarget.select();
                    }}
                    onClick={() => {
                      setBpmEditorOpen(true);
                    }}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/[^0-9]/g, '').slice(0, 3);
                      setBpmFreshReplace(false);
                      setBpmDraft(digits);
                    }}
                    onKeyDown={(e) => {
                      const step = e.shiftKey ? 10 : 1;
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        commitBpmDraft(bpmDraft, true);
                        e.currentTarget.blur();
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setBpmDraft(String(bpm));
                        setBpmEditorOpen(false);
                        setBpmFreshReplace(false);
                        e.currentTarget.blur();
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        const next = clampBpm(bpm + step);
                        onChangeBpm(next);
                        setBpmDraft(String(next));
                        setBpmFreshReplace(false);
                      } else if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        const next = clampBpm(bpm - step);
                        onChangeBpm(next);
                        setBpmDraft(String(next));
                        setBpmFreshReplace(false);
                      }
                    }}
                    className="w-[40px] h-[18px] rounded-[2px] bg-[#080A10] hover:bg-[#161B29] focus:bg-[#161B29] border border-[#2C354A] focus:border-[#00D2FF] text-center font-mono-tabular text-[11px] font-extrabold text-[#F1F5F9] leading-none focus:outline-none selection:bg-[#00D2FF] selection:text-[#080A10] cursor-text"
                  />
                </div>

                <button
                  type="button"
                  disabled={tempoLocked}
                  onClick={() => onChangeBpm((prev) => clampBpm(prev + 1))}
                  aria-label="Increase BPM"
                  className="temple-bevel-btn w-5 h-[22px] bg-[#161B29] hover:bg-[#22293A] disabled:opacity-40 border border-[#2C354A] text-[#F1F5F9] flex items-center justify-center cursor-pointer disabled:cursor-not-allowed rounded-[2px]"
                >
                  <Plus className="w-3 h-3" />
                </button>

                <div className="h-5 w-[1px] bg-[#2C354A] mx-0.5" aria-hidden="true" />

                <div className="px-0.5 text-center min-w-[26px]">
                  <div className="text-[7px] font-mono-tabular uppercase tracking-wider text-[#94A3B8] leading-none mb-[1px]">
                    Step
                  </div>
                  <div
                    ref={stepReadoutRef}
                    className="font-mono-tabular text-[11.5px] font-extrabold text-[#00D2FF] leading-none"
                    data-testid="step-readout"
                  >
                    --
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={tempoLocked}
                  onClick={handleTapTempo}
                  aria-label="Tap tempo"
                  data-testid="tap-tempo-btn"
                  title="Tap repeatedly to set BPM"
                  className={`temple-bevel-btn flex-1 h-[18px] md:h-[19px] md:[@media(min-height:730px)]:h-[22px] rounded-[2px] border font-mono-tabular text-[9px] md:text-[9.5px] font-bold uppercase tracking-wider cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed leading-none ${
                    tapFlashing
                      ? 'bg-[#00D2FF] text-[#080A10] border-[#33DDFF]'
                      : 'bg-[#161B29] hover:bg-[#22293A] text-[#F1F5F9] border-[#2C354A]'
                  }`}
                >
                  TAP
                </button>
                <button
                  type="button"
                  disabled={tempoLocked}
                  onClick={() => {
                    if (bpmEditorOpen) {
                      commitBpmDraft(bpmDraft, true);
                    } else {
                      setBpmEditorOpen(true);
                      setBpmDraft(String(bpm));
                      setBpmFreshReplace(true);
                      bpmInputRef.current?.focus();
                    }
                  }}
                  aria-expanded={bpmEditorOpen}
                  aria-label="Open BPM numeric keypad"
                  data-testid="bpm-keypad-toggle"
                  className={`temple-bevel-btn h-[18px] md:h-[19px] md:[@media(min-height:730px)]:h-[22px] px-1.5 md:px-2 rounded-[2px] border font-mono-tabular text-[9px] md:text-[9.5px] font-bold uppercase cursor-pointer leading-none ${
                    bpmEditorOpen
                      ? 'bg-[#A855F7] text-[#080A10] border-[#C084FC]'
                      : 'bg-[#161B29] hover:bg-[#22293A] text-[#94A3B8] border-[#2C354A]'
                  }`}
                >
                  123
                </button>
              </div>
            </div>

            {/* Portaled Viewport-Centered Enlarged Numeric Keypad for Direct BPM Entry */}
            {bpmEditorOpen &&
              typeof document !== 'undefined' &&
              createPortal(
                <div
                  className="fixed inset-0 z-[96] bg-[#07090F]/72 backdrop-blur-[6px] flex items-center justify-center p-3 md:p-6"
                  onPointerDown={(e) => {
                    if (e.target === e.currentTarget) {
                      e.preventDefault();
                      e.stopPropagation();
                      commitBpmDraft(bpmDraft, true);
                      bpmInputRef.current?.blur();
                    }
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div
                    ref={bpmDialogRef}
                    role="dialog"
                    aria-modal="true"
                    aria-label="BPM Numeric Keypad"
                    data-testid="bpm-keypad"
                    onMouseDown={(e) => e.preventDefault()}
                    className="w-[min(340px,calc(100vw-24px))] md:w-[400px] lg:w-[432px] max-h-[calc(100dvh-24px)] overflow-y-auto temple-window p-3.5 md:p-5 flex flex-col gap-3 border border-[#2C354A] bg-[#0C101A]/98 shadow-[0_28px_72px_rgba(0,0,0,0.88)]"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-[#262E42] pb-2">
                      <span className="text-[11px] md:text-xs font-mono-tabular font-extrabold uppercase tracking-wider text-[#22d3ee]">
                        TEMPO BPM ({MIN_BPM}–{MAX_BPM})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setBpmDraft(String(bpm));
                          setBpmEditorOpen(false);
                          setBpmFreshReplace(false);
                          bpmInputRef.current?.blur();
                        }}
                        aria-label="Close BPM keypad"
                        className="w-7 h-7 md:w-8 md:h-8 rounded-[2px] bg-[#141A28] hover:bg-[#1E2538] border border-[#2C354A] text-[#CBD5E1] flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5 md:w-4 md:h-4" />
                      </button>
                    </div>
                    <div className="win95-sunken px-3 py-2 md:py-2.5 flex items-center justify-between bg-[#07090F] border border-[#262E42]">
                      <span className="text-[10px] md:text-xs font-mono-tabular font-bold uppercase tracking-wider text-[#94A3B8]">
                        TARGET BPM
                      </span>
                      <span
                        className="font-mono-tabular text-2xl md:text-3xl font-extrabold text-[#F1F5F9]"
                        data-testid="bpm-keypad-display"
                      >
                        {bpmDraft || '---'}
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {QUICK_BPM_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => commitBpmDraft(String(preset), true)}
                          className={`temple-bevel-btn h-8 md:h-10 rounded-[2px] border font-mono-tabular text-xs md:text-sm font-bold cursor-pointer ${
                            bpm === preset
                              ? 'bg-[#00D0FF] text-[#07090F] border-[#38BDF8]'
                              : 'bg-[#141A28] hover:bg-[#1E2538] text-[#CBD5E1] border-[#262E42]'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {KEYPAD_DIGITS.map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => handleKeypadDigit(d)}
                          className="temple-bevel-btn h-10 md:h-12 bg-[#141A28] hover:bg-[#1E2538] border border-[#262E42] text-[#F1F5F9] font-mono-tabular text-base md:text-lg font-extrabold cursor-pointer rounded-[2px]"
                        >
                          {d}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={handleKeypadBackspace}
                        aria-label="Backspace BPM digit"
                        className="temple-bevel-btn h-10 md:h-12 bg-[#141A28] hover:bg-[#1E2538] border border-[#2C354A] text-[#C084FC] font-mono-tabular text-xs md:text-sm font-extrabold flex items-center justify-center cursor-pointer rounded-[2px]"
                      >
                        <Delete className="w-4 h-4 md:w-5 md:h-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleKeypadDigit('0')}
                        className="temple-bevel-btn h-10 md:h-12 bg-[#141A28] hover:bg-[#1E2538] border border-[#262E42] text-[#F1F5F9] font-mono-tabular text-base md:text-lg font-extrabold cursor-pointer rounded-[2px]"
                      >
                        0
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          commitBpmDraft(bpmDraft, true);
                          bpmInputRef.current?.blur();
                        }}
                        aria-label="Confirm BPM"
                        data-testid="bpm-keypad-ok"
                        className="temple-bevel-btn h-10 md:h-12 bg-[#00D0FF] hover:bg-[#38BDF8] border border-[#67E8F9] text-[#07090F] font-mono-tabular text-xs md:text-sm font-extrabold uppercase cursor-pointer rounded-[2px]"
                      >
                        SET
                      </button>
                    </div>
                  </div>
                </div>,
                document.body
              )}
          </div>
        </div>

        {/* Swing Mixer (Global Swing + Equal-Size Per-Track Swing Pots) & Master Volume */}
        <div className="flex items-center gap-1 md:gap-1.5 flex-nowrap w-full md:w-auto justify-between md:justify-start">
          <div className="flex items-center gap-1 md:gap-1.5 min-w-0">
            <SwingMixer
              globalSwing={swing}
              trackSwings={trackSwings}
              trackHumors={trackHumors}
              onChangeGlobalSwing={onChangeSwing}
              onChangeTrackSwing={onChangeTrackSwing}
            />
            <div className="win95-sunken px-1.5 md:px-2 py-[2px] md:py-[3px] shrink-0">
              <RotaryKnob
                label="Master"
                value={masterVolume}
                min={0}
                max={100}
                step={1}
                defaultValue={80}
                displayValue={`${masterVolume}%`}
                accentColor="#00D2FF"
                size="xs"
                remoteHalo={remoteControlHalos?.mv ?? null}
                onChange={onChangeMasterVolume}
              />
            </div>
          </div>

          {/* Mobile Compact Utility Column (Reset / Full / Exit) tucked beside Master knob */}
          <div className="flex md:hidden flex-col gap-[2px] shrink-0">
            <button
              type="button"
              onClick={onResetSynth}
              aria-label="Reset synth to default state"
              title="Reset synth to factory default"
              className="temple-bevel-btn h-[18px] px-1.5 rounded-[2px] border border-[#2C354A] bg-[#161B29] hover:bg-[#22293A] text-[#94A3B8] hover:text-[#F1F5F9] font-mono-tabular text-[8.5px] font-bold uppercase flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-2.5 h-2.5 shrink-0" />
              <span>Rst</span>
            </button>
            <div className="flex items-center gap-[2px]">
              {!hideFullscreenButton && (
                <button
                  type="button"
                  onClick={onToggleFullscreen}
                  aria-pressed={isFullscreen}
                  aria-label={isFullscreen ? 'Exit Full Screen' : 'Full Screen'}
                  className={`temple-bevel-btn h-[18px] px-1.5 rounded-[2px] border font-mono-tabular text-[8px] font-bold uppercase flex items-center justify-center cursor-pointer whitespace-nowrap ${
                    isFullscreen
                      ? 'bg-[#00D2FF] text-[#080A10] border-[#33DDFF]'
                      : 'bg-[#161B29] hover:bg-[#22293A] text-[#F1F5F9] border-[#2C354A]'
                  }`}
                >
                  {isFullscreen ? <Minimize2 className="w-2.5 h-2.5" /> : <Maximize2 className="w-2.5 h-2.5" />}
                </button>
              )}
              <button
                type="button"
                onClick={onExitApp}
                aria-label="Exit application"
                title="Stop audio and exit application"
                className="temple-bevel-btn h-[18px] px-1.5 rounded-[2px] border border-[#2C354A] hover:border-[#FF6B00]/70 bg-[#161B29] hover:bg-[#1F1410] text-[#94A3B8] hover:text-[#FF8533] font-mono-tabular text-[8px] font-bold uppercase flex items-center justify-center cursor-pointer whitespace-nowrap"
              >
                <Power className="w-2.5 h-2.5 shrink-0" />
              </button>
            </div>
          </div>
        </div>

        {/* Desktop Reset + PWA Install + Persistent Full Screen Toggle Button */}
        <div className="hidden md:flex flex-col gap-[3px] shrink-0">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onResetSynth}
              data-testid="reset-synth-btn"
              aria-label="Reset synth to default state"
              title="Reset all synth parameters, sequences, P-locks, mixer & FX to factory default"
              className="temple-bevel-btn h-[23px] [@media(min-height:730px)]:h-[28px] px-2 rounded-[2px] border border-[#2C354A] bg-[#161B29] hover:bg-[#22293A] text-[#94A3B8] hover:text-[#F1F5F9] font-mono-tabular text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3 shrink-0" />
              <span>Reset</span>
            </button>
            {!hideFullscreenButton && (
              <button
                type="button"
                onClick={onToggleFullscreen}
                data-testid="fullscreen-toggle-btn"
                aria-pressed={isFullscreen}
                aria-label={isFullscreen ? 'Exit Full Screen' : 'Full Screen'}
                className={`temple-bevel-btn h-[23px] [@media(min-height:730px)]:h-[28px] px-2 rounded-[2px] border font-mono-tabular text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                  isFullscreen
                    ? 'bg-[#00D2FF] text-[#080A10] border-[#33DDFF]'
                    : 'bg-[#161B29] hover:bg-[#22293A] text-[#F1F5F9] border-[#2C354A]'
                }`}
              >
                {isFullscreen ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
                <span>{isFullscreen ? 'Exit FS' : 'Full'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onExitApp}
              data-testid="exit-app-btn"
              aria-label="Exit application"
              title="Stop audio, exit fullscreen, and close application"
              className="temple-bevel-btn h-[23px] [@media(min-height:730px)]:h-[28px] px-2 rounded-[2px] border border-[#2C354A] hover:border-[#FF6B00]/70 bg-[#161B29] hover:bg-[#1F1410] text-[#94A3B8] hover:text-[#FF8533] font-mono-tabular text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Power className="w-3 h-3 shrink-0" />
              <span>Exit</span>
            </button>
          </div>
          <PWAInstallButton />
        </div>
      </div>
      {mobileJamStripSlot}
      {loopRecorderSlot && <div className="hidden md:block">{loopRecorderSlot}</div>}
    </header>
  );
});
