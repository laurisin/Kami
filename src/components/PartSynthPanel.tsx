import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Dices, Lock, Volume2, X } from 'lucide-react';
import {
  ArpMode,
  ArpOctaveRange,
  ArpRate,
  clampOctaveOffset,
  clampResonatorDetuneSemitones,
  computeTunedKickPitchFromNoteOctave,
  countStepPLocks,
  DEFAULT_FM_NOTE,
  FmRandomScale,
  formatParamValue,
  getArpModeLabel,
  getChorusModeLabel,
  getFmModWaveShortLabel,
  getFmResKeyTrackLabel,
  isMidiInScale,
  knobNormToLogFreq,
  logFreqToKnobNorm,
  MAX_FM_MIDI,
  MAX_KEYBOARD_MIDI,
  MAX_TUNED_KICK_MIDI,
  midiToFreq,
  midiToNoteName,
  MIN_FM_MIDI,
  MIN_KEYBOARD_MIDI,
  MIN_TUNED_KICK_MIDI,
  nextChorusMode,
  nextFmModWave,
  resolveChorusMode,
  resolveEffectiveFmMidi,
  resolveEffectiveStepParams,
  resolveNextKeyboardBaseOctave,
  RESONATOR_TRACK_MODES,
  shiftTunedKickOctave,
  snapMidiToScale,
  TrigCondition,
} from '../audio/sequencerLogic';
import {
  HUMOR_DEFINITIONS,
  HUMOR_ORDER,
  HumorId,
  OCTAVE_OFFSET_OPTIONS,
  PartParams,
  RESONATOR_DEFINITIONS,
  RESONATOR_DETUNE_KNOB,
  resolveTrackAccentColors,
  SCALE_ROOT_NAMES,
  TRACK_ORDER,
  TrackHumorMap,
  TrackId,
} from '../audio/synthConfig';
import { RotaryKnob } from './RotaryKnob';
import { TouchSelect } from './TouchSelect';

interface PartSynthPanelProps {
  selectedPart: TrackId;
  trackHumors: TrackHumorMap;
  params: PartParams;
  pLockMode?: boolean;
  pLockTarget: { partId: TrackId; stepIndex: number } | null;
  pLockParams: Partial<PartParams> | null;
  pLockCondition?: TrigCondition;
  pLockRatchet?: number;
  selectedStepFmNote?: number;
  activeRibbonMidi: number;
  pitchEditMode: boolean;
  rootEditMode?: boolean;
  recPitchPreview?: number | null;
  autoRecord?: boolean;
  isPlaying?: boolean;
  arpEnabled?: boolean;
  arpHold?: boolean;
  arpMode?: ArpMode;
  arpRate?: ArpRate;
  arpOctaves?: ArpOctaveRange;
  arpActiveNotes?: number[];
  fmScale?: FmRandomScale;
  scaleRoot?: number;
  remoteActiveTrack?: boolean;
  localSoftLockedTrack?: boolean;
  remoteActiveMidi?: number | null;
  remoteControlHalos?: Record<string, 'p1' | 'p2'>;
  onSelectPart: (partId: TrackId) => void;
  onChangeTrackHumor: (partId: TrackId, humorId: HumorId) => void;
  onChangeParam: (partId: TrackId, key: string, value: number | string) => void;
  onChangeRootTranspose?: (partId: TrackId, rootMidi: number) => void;
  onTriggerPart: (
    partId: TrackId,
    overrideMidi?: number,
    overrideParams?: Partial<PartParams>
  ) => void;
  onRandomizeHumorParams: (partId: TrackId) => void;
  onPlayRibbonNote: (partId: TrackId, midi: number) => void;
  onReleaseRibbonNote?: (midi: number) => void;
  onSelectRibbonMidi: (midi: number | ((prev: number) => number)) => void;
  onTogglePitchEditMode: () => void;
  onToggleRootEditMode?: () => void;
  onToggleArpEnabled?: () => void;
  onToggleArpHold?: () => void;
  onCycleArpMode?: () => void;
  onCycleArpRate?: () => void;
  onToggleArpOctaves?: () => void;
  onClearStepPLock: () => void;
  onUnlockStepParam?: (partId: TrackId, stepIndex: number, key: string) => void;
  onExitPLockMode?: () => void;
  onCyclePLockStepCondition: (partId: TrackId, stepIndex: number) => void;
  onCyclePLockStepRatchet?: (partId: TrackId, stepIndex: number) => void;
  onResetPLockStepRatchet?: (partId: TrackId, stepIndex: number) => void;
}

const RIBBED_KNOB_KEYS = new Set([
  'sweepAmt',
  'sweepTime',
  'cutoff',
  'res',
  'tone',
  'hpCutoff',
]);

const CHORUS_PUSH_OPTIONS = [
  { mode: 'off', label: 'OFF' },
  { mode: '1', label: '1' },
  { mode: '2', label: '2' },
  { mode: '3', label: '3' },
] as const;

const RIBBON_SEMITONES = [
  { offset: 0, label: 'C', sharp: false },
  { offset: 1, label: 'C#', sharp: true },
  { offset: 2, label: 'D', sharp: false },
  { offset: 3, label: 'D#', sharp: true },
  { offset: 4, label: 'E', sharp: false },
  { offset: 5, label: 'F', sharp: false },
  { offset: 6, label: 'F#', sharp: true },
  { offset: 7, label: 'G', sharp: false },
  { offset: 8, label: 'G#', sharp: true },
  { offset: 9, label: 'A', sharp: false },
  { offset: 10, label: 'A#', sharp: true },
  { offset: 11, label: 'B', sharp: false },
  { offset: 12, label: 'C', sharp: false },
];

export const PartSynthPanel: React.FC<PartSynthPanelProps> = React.memo(({
  selectedPart,
  trackHumors,
  params,
  pLockMode = false,
  pLockTarget,
  pLockParams,
  pLockCondition = '100%',
  pLockRatchet = 1,
  selectedStepFmNote,
  activeRibbonMidi,
  pitchEditMode,
  rootEditMode = false,
  recPitchPreview = null,
  autoRecord = false,
  isPlaying = false,
  arpEnabled = false,
  arpHold = false,
  arpMode = 'up',
  arpRate = '1/16',
  arpOctaves = 1,
  arpActiveNotes = [],
  fmScale = 'chrom',
  scaleRoot = 0,
  remoteActiveTrack = false,
  localSoftLockedTrack = false,
  remoteActiveMidi = null,
  remoteControlHalos,
  onSelectPart,
  onChangeTrackHumor,
  onChangeParam,
  onChangeRootTranspose,
  onTriggerPart,
  onRandomizeHumorParams,
  onPlayRibbonNote,
  onReleaseRibbonNote,
  onSelectRibbonMidi,
  onTogglePitchEditMode,
  onToggleRootEditMode,
  onToggleArpEnabled,
  onToggleArpHold,
  onCycleArpMode,
  onCycleArpRate,
  onToggleArpOctaves,
  onClearStepPLock,
  onUnlockStepParam,
  onExitPLockMode,
  onCyclePLockStepCondition,
  onCyclePLockStepRatchet,
  onResetPLockStepRatchet,
}) => {
  const [resonatorOpen, setResonatorOpen] = useState(true);
  const pressedKeysRef = useRef<Map<number, number>>(new Map());
  const suppressKeyClickRef = useRef<{ midi: number; untilMs: number } | null>(null);
  const onReleaseRibbonNoteRef = useRef(onReleaseRibbonNote);
  onReleaseRibbonNoteRef.current = onReleaseRibbonNote;

  useEffect(() => {
    const releasePointer = (e: PointerEvent) => {
      const midi = pressedKeysRef.current.get(e.pointerId);
      if (midi !== undefined) {
        pressedKeysRef.current.delete(e.pointerId);
        onReleaseRibbonNoteRef.current?.(midi);
      }
    };
    window.addEventListener('pointerup', releasePointer);
    window.addEventListener('pointercancel', releasePointer);
    return () => {
      window.removeEventListener('pointerup', releasePointer);
      window.removeEventListener('pointercancel', releasePointer);
      for (const midi of pressedKeysRef.current.values()) {
        onReleaseRibbonNoteRef.current?.(midi);
      }
      pressedKeysRef.current.clear();
    };
  }, []);

  useEffect(() => {
    if (!arpEnabled) {
      for (const midi of pressedKeysRef.current.values()) {
        onReleaseRibbonNoteRef.current?.(midi);
      }
      pressedKeysRef.current.clear();
    }
  }, [arpEnabled, selectedPart]);

  const activeHumor = trackHumors[selectedPart];
  const def = HUMOR_DEFINITIONS[activeHumor];
  const resDef = RESONATOR_DEFINITIONS[activeHumor];
  const trackColors = resolveTrackAccentColors(trackHumors);
  const slotAccent = trackColors[selectedPart];
  const slotNumber = TRACK_ORDER.indexOf(selectedPart) + 1;
  const isPLocking = pLockTarget !== null && pLockTarget.partId === selectedPart;
  const showPLockHeader = pLockMode || isPLocking;
  const effectiveParams = isPLocking
    ? resolveEffectiveStepParams(params, pLockParams)
    : params;
  const fmStepPitchCustom =
    isPLocking &&
    activeHumor === 'fmsynth' &&
    selectedStepFmNote !== undefined &&
    selectedStepFmNote !== DEFAULT_FM_NOTE;
  const lockCount = isPLocking
    ? countStepPLocks(pLockParams) + (fmStepPitchCustom && pLockParams?.pitch === undefined ? 1 : 0)
    : 0;
  const currentMode = String(effectiveParams[def.modeKey] ?? def.defaultMode);
  const isModeLocked = isPLocking && pLockParams?.[def.modeKey] !== undefined;
  const isKickTunedMode = activeHumor === 'kick' && effectiveParams.kickMode === 'tuned';
  const isKickModeLocked = isPLocking && pLockParams?.kickMode !== undefined;
  const tunedKickMidi = Math.max(
    MIN_TUNED_KICK_MIDI,
    Math.min(MAX_TUNED_KICK_MIDI, Math.round(Number(effectiveParams.tunedNote ?? 36)))
  );
  const tunedKickPitchClass = ((tunedKickMidi % 12) + 12) % 12;
  const isTunedNoteLocked = isPLocking && pLockParams?.tunedNote !== undefined;
  const isGlideOn = String(effectiveParams.glideOn ?? 'off') === 'on';
  const isGlideLocked = isPLocking && pLockParams?.glideOn !== undefined;
  const currentModWave = String(effectiveParams.modWave ?? 'sine');
  const isModWaveLocked = isPLocking && pLockParams?.modWave !== undefined;
  const currentChorusMode = resolveChorusMode(effectiveParams);
  const isChorusLocked =
    isPLocking &&
    (pLockParams?.chorusMode !== undefined || pLockParams?.chorusOn !== undefined);
  const currentOctave = clampOctaveOffset(Number(effectiveParams.octave ?? 0));
  const isOctaveLocked = isPLocking && pLockParams?.octave !== undefined;
  const currentRootMidi = Math.max(
    MIN_FM_MIDI,
    Math.min(
      72,
      Math.round(
        Number(
          (activeHumor === 'fmsynth' ? params.pitch : effectiveParams.pitch) ?? DEFAULT_FM_NOTE
        )
      )
    )
  );
  const effectiveStepMidi =
    isPLocking && selectedStepFmNote !== undefined
      ? activeHumor === 'fmsynth'
        ? resolveEffectiveFmMidi(selectedStepFmNote, currentRootMidi)
        : Math.max(MIN_KEYBOARD_MIDI, Math.min(MAX_KEYBOARD_MIDI, Math.round(selectedStepFmNote)))
      : null;
  const displayRibbonMidi =
    rootEditMode && activeHumor === 'fmsynth'
      ? currentRootMidi
      : effectiveStepMidi ?? activeRibbonMidi;
  const minKeyboardBaseOctave = rootEditMode && activeHumor === 'fmsynth' ? MIN_FM_MIDI : MIN_KEYBOARD_MIDI;
  const maxKeyboardBaseOctave =
    rootEditMode && activeHumor === 'fmsynth'
      ? 60
      : Math.max(MIN_KEYBOARD_MIDI, Math.floor((MAX_KEYBOARD_MIDI - 12) / 12) * 12);
  const [keyboardBaseOctave, setKeyboardBaseOctave] = useState<number>(() =>
    Math.max(MIN_KEYBOARD_MIDI, Math.min(108, Math.floor(displayRibbonMidi / 12) * 12))
  );
  const ribbonBaseOctave = resolveNextKeyboardBaseOctave(
    keyboardBaseOctave,
    displayRibbonMidi,
    minKeyboardBaseOctave,
    maxKeyboardBaseOctave
  );
  useEffect(() => {
    setKeyboardBaseOctave((prev) =>
      resolveNextKeyboardBaseOctave(prev, displayRibbonMidi, minKeyboardBaseOctave, maxKeyboardBaseOctave)
    );
  }, [displayRibbonMidi, minKeyboardBaseOctave, maxKeyboardBaseOctave]);
  const applyRootTranspose = onChangeRootTranspose ?? ((partId, rootMidi) => onChangeParam(partId, 'pitch', rootMidi));

  const resTuneVal = Number(effectiveParams[resDef.tuneKnob.key] ?? resDef.tuneKnob.defaultValue);
  const resDetuneVal = clampResonatorDetuneSemitones(Number(effectiveParams.resDetune ?? 0));
  const resDecayVal = Number(effectiveParams[resDef.decayKnob.key] ?? resDef.decayKnob.defaultValue);
  const resMixVal = Number(effectiveParams[resDef.mixKnob.key] ?? resDef.mixKnob.defaultValue);
  const resActive = resMixVal > 0.001;
  const resKeyTrackMode = String(effectiveParams.resKeyTrack ?? '1:1');
  const isResFixedMode = resKeyTrackMode === 'off';
  const isResKeyTrackLocked = isPLocking && pLockParams?.resKeyTrack !== undefined;
  const isResTuneLocked = isPLocking && pLockParams?.[resDef.tuneKnob.key] !== undefined;
  const isResDetuneLocked = isPLocking && pLockParams?.resDetune !== undefined;
  const isResDecayLocked = isPLocking && pLockParams?.[resDef.decayKnob.key] !== undefined;
  const isResMixLocked = isPLocking && pLockParams?.[resDef.mixKnob.key] !== undefined;
  const isResLockedAny =
    isResTuneLocked ||
    isResDetuneLocked ||
    isResDecayLocked ||
    isResMixLocked ||
    isResKeyTrackLocked;
  const resDampLabel =
    resDef.dampingHz >= 1000
      ? `${(resDef.dampingHz / 1000).toFixed(1)}k`
      : `${resDef.dampingHz}Hz`;

  return (
    <section
      aria-label="Synthesis Parameters"
      className={`temple-window h-full flex flex-col overflow-hidden ${
        remoteActiveTrack
          ? 'ring-1 ring-[#FF6B00]/80'
          : localSoftLockedTrack
          ? 'ring-1 ring-[#A855F7]/70'
          : ''
      }`}
    >
      {/* Window Title Bar */}
      <div
        className={`${
          showPLockHeader ? 'temple-titlebar-magenta' : 'temple-titlebar-cyan'
        } px-2.5 py-[2px] flex items-center justify-between gap-2`}
      >
        <span className="font-mono-tabular text-[10.5px] font-bold uppercase tracking-wider text-[#F1F5F9] flex items-center gap-1.5 whitespace-nowrap">
          {showPLockHeader ? (
            <Lock className="w-3 h-3 text-[#00D2FF]" />
          ) : (
            <span
              className="w-2 h-2 rounded-[1px] shrink-0"
              style={{ backgroundColor: slotAccent }}
              aria-hidden="true"
            />
          )}
          <span>
            {isPLocking
              ? `P-LOCK · T${slotNumber} ${def.name} · S${pLockTarget.stepIndex + 1}`
              : pLockMode
              ? `P-LOCK ARMED · T${slotNumber} ${def.name}`
              : `T${slotNumber} · ${def.name}`}
          </span>
          {localSoftLockedTrack && (
            <span
              data-testid="synth-soft-lock-badge"
              className="px-1.5 py-[0.5px] rounded-[2px] bg-[#161B29] border border-[#A855F7]/80 text-[8px] font-bold text-[#C084FC]"
            >
              LOCK·2S
            </span>
          )}
          {remoteActiveTrack && (
            <span
              data-testid="synth-remote-active-badge"
              className="px-1.5 py-[0.5px] rounded-[2px] bg-[#1F1410] border border-[#FF6B00]/80 text-[8px] font-bold text-[#FF8533]"
            >
              PARTNER
            </span>
          )}
        </span>
        <span className="text-[9.5px] font-mono-tabular font-semibold text-[#94A3B8] hidden sm:inline truncate">
          {isPLocking
            ? `${lockCount} locked — turn knobs / ${def.modeLabel} (R-Click unlocks)`
            : pLockMode
            ? 'Tap any step pad below to select & lock'
            : autoRecord
            ? isPlaying
              ? 'REC LIVE · Knobs, patch & keys lock on step'
              : 'REC ARMED · Press Play to record locks'
            : def.engineLabel}
        </span>
      </div>

      <div className="p-[3px] [@media(min-height:780px)]:p-1.5 md:[@media(min-height:730px)]:p-1.5 flex flex-col gap-[2px] [@media(min-height:780px)]:gap-1 md:[@media(min-height:730px)]:gap-1 flex-1 min-h-0 overflow-y-auto md:overflow-visible">
        {/* Slot Selector Tabs + Humor Engine Picker + Patch Rnd + Audition Button */}
        <div className="flex flex-wrap md:flex-nowrap items-center justify-between gap-1 pb-[2px] [@media(min-height:780px)]:pb-1 md:[@media(min-height:730px)]:pb-1 border-b border-[#2C354A]">
          <div className="win95-sunken flex items-center gap-0.5 p-[1.5px] md:[@media(min-height:730px)]:p-[2px] shrink-0">
            {TRACK_ORDER.map((trackId, idx) => {
              const pDef = HUMOR_DEFINITIONS[trackHumors[trackId]];
              const tabColor = trackColors[trackId];
              const isSelected = trackId === selectedPart;
              return (
                <button
                  key={trackId}
                  type="button"
                  onClick={() => onSelectPart(trackId)}
                  aria-pressed={isSelected}
                  aria-label={`Select Slot ${idx + 1} (${pDef.name})`}
                  data-testid={`synth-slot-tab-${trackId}`}
                  className={`temple-bevel-btn h-[23px] [@media(min-height:780px)]:h-[28px] md:[@media(min-height:730px)]:h-[28px] px-1.5 rounded-[2px] text-[10px] font-mono-tabular font-bold uppercase flex items-center gap-1 cursor-pointer whitespace-nowrap border ${
                    isSelected
                      ? 'bg-[#22293A] text-[#F1F5F9] border-[#2C354A]'
                      : 'bg-[#0E121D] text-[#94A3B8] hover:text-[#F1F5F9] border-transparent'
                  }`}
                  style={isSelected ? { borderColor: tabColor } : undefined}
                >
                  <span
                    className="w-2 h-2 rounded-[1px] shrink-0"
                    style={{ backgroundColor: tabColor }}
                    aria-hidden="true"
                  />
                  <span>
                    {idx + 1}:{pDef.shortName}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1 min-w-0">
            <TouchSelect
              value={activeHumor}
              options={HUMOR_ORDER.map((hId) => {
                const hDef = HUMOR_DEFINITIONS[hId];
                return {
                  value: hId,
                  label: hDef.name,
                  shortLabel: `${hDef.name}`,
                  subLabel: hDef.humorLabel,
                  swatchColor: hId === activeHumor ? slotAccent : hDef.accentHex,
                };
              })}
              onChange={(val) => onChangeTrackHumor(selectedPart, val as HumorId)}
              ariaLabel={`Active Humor for Slot ${slotNumber}`}
              testId="active-slot-humor-select"
              variant="synth"
              menuTitle={`Slot ${slotNumber} Synth Humor`}
              className="max-w-[148px] lg:max-w-[175px]"
            />

            <button
              type="button"
              onClick={() => onRandomizeHumorParams(selectedPart)}
              aria-label={`Randomize sound patch for Slot ${slotNumber} ${def.name}`}
              data-testid="randomize-patch-btn"
              title={`Randomize ${def.name} sound parameters (Level untouched)`}
              className="temple-bevel-btn h-[22px] [@media(min-height:730px)]:h-[28px] px-2 rounded-[2px] bg-[#161B29] hover:bg-[#22293A] border border-[#2C354A] font-mono-tabular font-bold text-[10px] uppercase text-[#F1F5F9] flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Dices className="w-3 h-3 text-[#C084FC]" />
              <span>Patch</span>
            </button>

            <button
              type="button"
              onClick={() => onTriggerPart(selectedPart)}
              style={{ backgroundColor: slotAccent }}
              className={`temple-bevel-btn h-[22px] [@media(min-height:730px)]:h-[28px] px-2.5 rounded-[2px] border border-[#080A10]/70 font-mono-tabular font-extrabold text-[10px] uppercase text-[#080A10] flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${
                remoteActiveTrack ? 'ring-1 ring-[#FF8533]' : ''
              }`}
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Trig {slotNumber}.{def.shortName}</span>
            </button>
          </div>
        </div>

        {/* Mode Selector + Portamento / Mod / Chorus Toggles + P-Lock Actions */}
        <div className="flex flex-col gap-2 md:gap-[2px] md:[@media(min-height:730px)]:gap-1 flex-1 justify-start md:justify-center pt-1 md:pt-0">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <div className="flex items-center gap-1 flex-wrap">
              <span className="text-[10px] font-mono-tabular font-bold uppercase text-[#94A3B8]">
                {isModeLocked ? `*${def.modeLabel}:` : `${def.modeLabel}:`}
              </span>
              <div
                className={`flex items-center bg-[#080A10] p-[1.5px] [@media(min-height:730px)]:p-[2px] rounded-[2px] border gap-0.5 flex-wrap ${
                  isModeLocked ? 'border-[#A855F7]' : 'border-[#2C354A]'
                }`}
              >
                {def.modeOptions.map((opt) => {
                  const active = currentMode === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onChangeParam(selectedPart, def.modeKey, opt.value)}
                      aria-pressed={active}
                      className={`h-[19px] [@media(min-height:780px)]:h-[24px] md:[@media(min-height:730px)]:h-[25px] px-1.5 sm:px-2 rounded-[1px] text-[9.5px] sm:text-[10px] font-mono-tabular font-bold uppercase cursor-pointer whitespace-nowrap ${
                        active
                          ? 'text-[#080A10] border border-[#080A10]/40'
                          : isModeLocked
                          ? 'text-[#C084FC] hover:text-[#F1F5F9]'
                          : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#161B29]'
                      }`}
                      style={
                        active
                          ? { backgroundColor: isModeLocked ? '#A855F7' : slotAccent }
                          : undefined
                      }
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {activeHumor === 'kick' && (
                <>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isKickTunedMode}
                    onClick={() =>
                      onChangeParam(selectedPart, 'kickMode', isKickTunedMode ? 'kick' : 'tuned')
                    }
                    aria-label={`Toggle Bass Drum Kick or Tuned mode (${isKickTunedMode ? 'TUNED' : 'KICK'})`}
                    data-testid="bd-mode-toggle"
                    title="KICK: Analog 34–80 Hz thump · TUNED: Scale-quantized 808/Bass pitch (A0–C5)"
                    className={`h-[22px] [@media(min-height:730px)]:h-[26px] px-2 rounded-[2px] bg-[#080A10] border font-mono-tabular text-[9.5px] font-bold uppercase cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                      remoteControlHalos?.[`knob:${selectedPart}:kickMode`] === 'p1'
                        ? 'remote-halo-p1 border-[#00D2FF]'
                        : remoteControlHalos?.[`knob:${selectedPart}:kickMode`] === 'p2'
                        ? 'remote-halo-p2 border-[#FF6B00]'
                        : isKickModeLocked
                        ? 'border-[#A855F7]'
                        : 'border-[#2C354A]'
                    }`}
                    style={
                      !isKickModeLocked &&
                      isKickTunedMode &&
                      !remoteControlHalos?.[`knob:${selectedPart}:kickMode`]
                        ? { borderColor: `${slotAccent}CC` }
                        : undefined
                    }
                  >
                    <span
                      style={{ color: isKickTunedMode ? '#64748B' : slotAccent }}
                    >
                      {isKickModeLocked ? '*KICK' : 'KICK'}
                    </span>
                    <span
                      className="apple-pill-switch w-[28px] h-[14px] shrink-0"
                      style={{
                        backgroundColor: isKickTunedMode
                          ? isKickModeLocked
                            ? '#A855F7'
                            : slotAccent
                          : '#22293A',
                        borderColor: isKickTunedMode ? 'transparent' : '#2C354A',
                      }}
                    >
                      <span
                        className="apple-pill-thumb w-[10px] h-[10px]"
                        style={{
                          transform: isKickTunedMode
                            ? 'translate3d(13px, 0, 0)'
                            : 'translate3d(0, 0, 0)',
                        }}
                      />
                    </span>
                    <span
                      style={{ color: isKickTunedMode ? slotAccent : '#64748B' }}
                    >
                      TUNED
                    </span>
                  </button>

                  {isKickTunedMode && (
                    <div
                      className={`inline-flex items-center gap-0.5 p-[1px] rounded-[2px] border ${
                        isTunedNoteLocked
                          ? 'border-[#A855F7] bg-[#1A1429]'
                          : 'bg-[#080A10]'
                      }`}
                      style={!isTunedNoteLocked ? { borderColor: `${slotAccent}A6` } : undefined}
                    >
                      <TouchSelect
                        value={String(tunedKickPitchClass)}
                        options={SCALE_ROOT_NAMES.map((noteName, pc) => {
                          const octBase = Math.floor(tunedKickMidi / 12) * 12;
                          let previewMidi = octBase + pc;
                          if (previewMidi < MIN_TUNED_KICK_MIDI) previewMidi += 12;
                          if (previewMidi > MAX_TUNED_KICK_MIDI) previewMidi -= 12;
                          const inScale = isMidiInScale(previewMidi, fmScale, scaleRoot);
                          return {
                            value: String(pc),
                            label: `${noteName}${Math.floor(previewMidi / 12) - 1}`,
                            shortLabel: `${isTunedNoteLocked ? '*' : ''}${midiToNoteName(tunedKickMidi)}`,
                            subLabel: inScale ? 'IN SCALE' : 'SNAP',
                            swatchColor: inScale ? slotAccent : '#334155',
                          };
                        })}
                        onChange={(val) => {
                          const nextMidi = computeTunedKickPitchFromNoteOctave(
                            tunedKickMidi,
                            Number(val),
                            fmScale,
                            scaleRoot
                          );
                          onChangeParam(selectedPart, 'tunedNote', nextMidi);
                        }}
                        ariaLabel="Bass Drum Tuned root pitch note"
                        testId="bd-tuned-note-select"
                        variant={isTunedNoteLocked ? 'purple' : 'compact'}
                        menuTitle="BD TUNED PITCH (SCALE QUANTIZED)"
                        className="w-[62px]"
                      />
                      <button
                        type="button"
                        data-testid="bd-tuned-oct-down"
                        aria-label="Bass Drum Tuned octave down"
                        disabled={tunedKickMidi <= MIN_TUNED_KICK_MIDI}
                        onClick={() => {
                          const nextMidi = shiftTunedKickOctave(
                            tunedKickMidi,
                            -1,
                            fmScale,
                            scaleRoot
                          );
                          onChangeParam(selectedPart, 'tunedNote', nextMidi);
                        }}
                        className="h-[18px] [@media(min-height:730px)]:h-[22px] px-1.5 rounded-[2px] bg-[#171a27] hover:bg-[#1e2233] border border-[#2c324a] font-mono-tabular text-[9px] font-extrabold text-[#d8dde8] disabled:opacity-35 cursor-pointer"
                      >
                        -OCT
                      </button>
                      <button
                        type="button"
                        data-testid="bd-tuned-oct-up"
                        aria-label="Bass Drum Tuned octave up"
                        disabled={tunedKickMidi >= MAX_TUNED_KICK_MIDI}
                        onClick={() => {
                          const nextMidi = shiftTunedKickOctave(
                            tunedKickMidi,
                            1,
                            fmScale,
                            scaleRoot
                          );
                          onChangeParam(selectedPart, 'tunedNote', nextMidi);
                        }}
                        className="h-[18px] [@media(min-height:730px)]:h-[22px] px-1.5 rounded-[2px] bg-[#171a27] hover:bg-[#1e2233] border border-[#2c324a] font-mono-tabular text-[9px] font-extrabold text-[#d8dde8] disabled:opacity-35 cursor-pointer"
                      >
                        +OCT
                      </button>
                    </div>
                  )}
                </>
              )}

              {activeHumor === 'fmsynth' && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeParam(selectedPart, 'glideOn', isGlideOn ? 'off' : 'on')
                    }
                    aria-pressed={isGlideOn}
                    aria-label="Toggle FM Synth portamento glide"
                    data-testid="fm-glide-toggle"
                    style={
                      isGlideOn && !isGlideLocked
                        ? { backgroundColor: slotAccent, borderColor: slotAccent }
                        : undefined
                    }
                    className={`h-[21px] [@media(min-height:780px)]:h-[25px] md:[@media(min-height:730px)]:h-[26px] px-1.5 sm:px-2 rounded-[2px] border font-mono-tabular text-[9.5px] sm:text-[10px] font-bold uppercase cursor-pointer whitespace-nowrap ${
                      isGlideOn
                        ? isGlideLocked
                          ? 'bg-[#A855F7] text-[#080A10] border-[#C084FC]'
                          : 'text-[#080A10]'
                        : isGlideLocked
                        ? 'bg-[#161B29] text-[#C084FC] border-[#A855F7]'
                        : 'bg-[#161B29] text-[#94A3B8] border-[#2C354A] hover:bg-[#22293A] hover:text-[#F1F5F9]'
                    }`}
                  >
                    {isGlideLocked ? '*Glide: ' : 'Glide: '}
                    {isGlideOn ? 'ON' : 'OFF'}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onChangeParam(selectedPart, 'modWave', nextFmModWave(currentModWave))
                    }
                    aria-label="Cycle FM modulator waveform"
                    data-testid="fm-modwave-toggle"
                    title="Cycle FM Modulator Oscillator Wave (SIN / TRI / SAW)"
                    style={
                      currentModWave !== 'sine' && !isModWaveLocked
                        ? { backgroundColor: slotAccent, borderColor: slotAccent }
                        : undefined
                    }
                    className={`h-[21px] [@media(min-height:780px)]:h-[25px] md:[@media(min-height:730px)]:h-[26px] px-1.5 sm:px-2 rounded-[2px] border font-mono-tabular text-[9.5px] sm:text-[10px] font-bold uppercase cursor-pointer whitespace-nowrap ${
                      currentModWave !== 'sine'
                        ? isModWaveLocked
                          ? 'bg-[#A855F7] text-[#080A10] border-[#C084FC]'
                          : 'text-[#080A10]'
                        : isModWaveLocked
                        ? 'bg-[#161B29] text-[#C084FC] border-[#A855F7]'
                        : 'bg-[#161B29] text-[#94A3B8] border-[#2C354A] hover:bg-[#22293A] hover:text-[#F1F5F9]'
                    }`}
                  >
                    {isModWaveLocked ? '*Mod: ' : 'Mod: '}
                    {getFmModWaveShortLabel(currentModWave)}
                  </button>
                </>
              )}

              {/* Unified Segmented Chorus Control (OFF / 1 / 2 / 3) */}
              <div
                role="group"
                aria-label={`${def.name} Stereo Chorus Mode (${getChorusModeLabel(currentChorusMode)})`}
                data-testid="track-chorus-bank"
                title="Low-CPU Stereo BBD Chorus: OFF / 1 (Subtle) / 2 (Wide Lush) / 3 (Flanger/Chorus)"
                style={
                  !isChorusLocked &&
                  currentChorusMode !== 'off' &&
                  !remoteControlHalos?.[`knob:${selectedPart}:chorusMode`]
                    ? { borderColor: `${slotAccent}99` }
                    : undefined
                }
                className={`inline-flex items-center gap-[2px] p-[1.5px] rounded-[2px] bg-[#080A10] border ${
                  remoteControlHalos?.[`knob:${selectedPart}:chorusMode`] === 'p1'
                    ? 'remote-halo-p1 border-[#00D2FF]'
                    : remoteControlHalos?.[`knob:${selectedPart}:chorusMode`] === 'p2'
                    ? 'remote-halo-p2 border-[#FF6B00]'
                    : isChorusLocked
                    ? 'border-[#A855F7]'
                    : 'border-[#2C354A]'
                }`}
              >
                <button
                  type="button"
                  onClick={() =>
                    onChangeParam(selectedPart, 'chorusMode', nextChorusMode(currentChorusMode))
                  }
                  data-testid="track-chorus-toggle"
                  aria-label={`Cycle ${def.name} stereo chorus mode (${getChorusModeLabel(currentChorusMode)})`}
                  className="px-1.5 font-mono-tabular text-[9px] font-bold uppercase text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer whitespace-nowrap"
                >
                  {isChorusLocked ? '*CHR' : 'CHR'}
                </button>
                {CHORUS_PUSH_OPTIONS.map((opt) => {
                  const isActive = currentChorusMode === opt.mode;
                  const isLit = isActive && opt.mode !== 'off';
                  return (
                    <button
                      key={opt.mode}
                      type="button"
                      onClick={() => onChangeParam(selectedPart, 'chorusMode', opt.mode)}
                      aria-pressed={isActive}
                      aria-label={`Set ${def.name} Chorus to ${opt.label}`}
                      data-testid={`track-chorus-mode-${opt.mode}`}
                      data-lit={isLit ? 'true' : 'false'}
                      style={
                        isLit && !isChorusLocked
                          ? { backgroundColor: slotAccent, borderColor: slotAccent }
                          : undefined
                      }
                      className={`h-[18px] [@media(min-height:730px)]:h-[22px] min-w-[22px] px-1.5 rounded-[1px] border font-mono-tabular text-[9px] font-bold uppercase cursor-pointer flex items-center justify-center leading-none transition-colors duration-100 ${
                        isLit
                          ? isChorusLocked
                            ? 'bg-[#A855F7] text-[#080A10] border-[#C084FC]'
                            : 'text-[#080A10]'
                          : isActive
                          ? 'bg-[#22293A] text-[#F1F5F9] border-[#2C354A]'
                          : 'bg-[#161B29] text-[#94A3B8] border-transparent hover:text-[#F1F5F9] hover:bg-[#22293A]'
                      }`}
                    >
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Unified Segmented Tunable Octave Control (-2 / -1 / 0 / +1 / +2) */}
              <div
                role="group"
                aria-label={`${def.name} Octave Offset (${currentOctave > 0 ? `+${currentOctave}` : currentOctave})`}
                data-testid="track-octave-bank"
                title="Unified Tunable Octave (-2..+2): scales voice synthesis pitch & harmonic resonance (Click OCT to reset 0, Right-click unlocks P-Lock)"
                onContextMenu={(e) => {
                  if (isOctaveLocked && pLockTarget && onUnlockStepParam) {
                    e.preventDefault();
                    onUnlockStepParam(selectedPart, pLockTarget.stepIndex, 'octave');
                  }
                }}
                className={`inline-flex items-center gap-[2px] p-[1.5px] rounded-[2px] bg-[#080A10] border ${
                  remoteControlHalos?.[`knob:${selectedPart}:octave`] === 'p1'
                    ? 'remote-halo-p1 border-[#00D2FF]'
                    : remoteControlHalos?.[`knob:${selectedPart}:octave`] === 'p2'
                    ? 'remote-halo-p2 border-[#FF6B00]'
                    : isOctaveLocked
                    ? 'border-[#A855F7]'
                    : currentOctave !== 0
                    ? 'border-[#334155]'
                    : 'border-[#2C354A]'
                }`}
                style={
                  !isOctaveLocked &&
                  currentOctave !== 0 &&
                  !remoteControlHalos?.[`knob:${selectedPart}:octave`]
                    ? { borderColor: `${slotAccent}99` }
                    : undefined
                }
              >
                <button
                  type="button"
                  onClick={() => onChangeParam(selectedPart, 'octave', 0)}
                  data-testid="track-octave-reset"
                  aria-label={`Reset ${def.name} octave to 0`}
                  className="px-1.5 font-mono-tabular text-[9px] font-bold uppercase text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer whitespace-nowrap"
                >
                  {isOctaveLocked ? '*OCT' : 'OCT'}
                </button>
                {OCTAVE_OFFSET_OPTIONS.map((oct) => {
                  const isActive = currentOctave === oct;
                  const isShifted = isActive && oct !== 0;
                  const label = oct > 0 ? `+${oct}` : `${oct}`;
                  return (
                    <button
                      key={oct}
                      type="button"
                      onClick={() => onChangeParam(selectedPart, 'octave', oct)}
                      aria-pressed={isActive}
                      aria-label={`Set ${def.name} Octave to ${label}`}
                      data-testid={`track-octave-opt-${oct}`}
                      data-lit={isShifted ? 'true' : 'false'}
                      style={
                        isShifted && !isOctaveLocked
                          ? { backgroundColor: slotAccent, borderColor: slotAccent }
                          : undefined
                      }
                      className={`h-[18px] [@media(min-height:730px)]:h-[22px] min-w-[20px] px-1 rounded-[1px] border font-mono-tabular text-[9px] font-bold cursor-pointer flex items-center justify-center leading-none transition-colors duration-100 ${
                        isShifted
                          ? isOctaveLocked
                            ? 'bg-[#A855F7] text-[#080A10] border-[#C084FC]'
                            : 'text-[#080A10]'
                          : isActive
                          ? isOctaveLocked
                            ? 'bg-[#A855F7]/30 text-[#E9D5FF] border-[#A855F7]'
                            : 'bg-[#22293A] text-[#F1F5F9] border-[#2C354A]'
                          : 'bg-[#161B29] text-[#94A3B8] border-transparent hover:text-[#F1F5F9] hover:bg-[#22293A]'
                      }`}
                    >
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {(isPLocking || pLockMode) && (
              <div className="flex items-center gap-1 flex-wrap">
                {isPLocking && pLockTarget && (
                  <>
                    {onCyclePLockStepRatchet && (
                      <button
                        type="button"
                        onClick={() =>
                          onCyclePLockStepRatchet(selectedPart, pLockTarget.stepIndex)
                        }
                        onContextMenu={(e) => {
                          if (!onResetPLockStepRatchet) return;
                          e.preventDefault();
                          onResetPLockStepRatchet(selectedPart, pLockTarget.stepIndex);
                        }}
                        data-testid="plock-ratchet-btn"
                        aria-label={`Set step ${pLockTarget.stepIndex + 1} ratchet (${pLockRatchet}x)`}
                        title="Click to cycle ratchet (1x..8x), Right-click to reset 1x (Off)"
                        className={`h-[21px] [@media(min-height:730px)]:h-[26px] px-2 border rounded-[2px] text-[9.5px] font-mono-tabular font-extrabold uppercase flex items-center gap-1 cursor-pointer ${
                          pLockRatchet > 1
                            ? 'bg-[#f97316] text-[#08090e] border-[#fb923c]'
                            : 'bg-[#171a27] text-[#c084fc] border-[#222638] hover:bg-[#1e2233]'
                        }`}
                      >
                        <span>Ratch: {pLockRatchet}x</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onCyclePLockStepCondition(selectedPart, pLockTarget.stepIndex)
                      }
                      aria-label={`Set step ${pLockTarget.stepIndex + 1} trig condition (${pLockCondition})`}
                      className={`h-[21px] [@media(min-height:730px)]:h-[26px] px-2 border rounded-[2px] text-[9.5px] font-mono-tabular font-extrabold uppercase flex items-center gap-1 cursor-pointer ${
                        pLockCondition !== '100%'
                          ? 'bg-[#22d3ee] text-[#08090e] border-[#67e8f9]'
                          : 'bg-[#171a27] text-[#38bdf8] border-[#222638] hover:bg-[#1e2233]'
                      }`}
                    >
                      <span>Cond: {pLockCondition}</span>
                    </button>
                    {lockCount > 0 && (
                      <button
                        type="button"
                        onClick={onClearStepPLock}
                        aria-label="Clear step parameter locks"
                        className="h-[21px] [@media(min-height:730px)]:h-[26px] px-2 bg-[#171a27] hover:bg-[#1e2233] border border-[#2c324a] rounded-[2px] text-[9.5px] font-mono-tabular font-extrabold uppercase text-[#c084fc] flex items-center gap-1 cursor-pointer"
                      >
                        <X className="w-2.5 h-2.5" />
                        <span>Clear Lock</span>
                      </button>
                    )}
                  </>
                )}
                {onExitPLockMode && (
                  <button
                    type="button"
                    onClick={onExitPLockMode}
                    aria-label="Exit P-Lock mode"
                    data-testid="exit-plock-btn"
                    className="h-[21px] [@media(min-height:730px)]:h-[26px] px-2 bg-[#22d3ee] hover:bg-[#38bdf8] border border-[#67e8f9] rounded-[2px] text-[9.5px] font-mono-tabular font-extrabold uppercase text-[#08090e] cursor-pointer"
                  >
                    Done
                  </button>
                )}
              </div>
            )}
          </div>

          <div
            data-testid="synth-knob-grid"
            className={`grid gap-1 py-0 [@media(min-height:780px)]:py-1 md:[@media(min-height:730px)]:py-1 justify-items-center ${
              def.knobs.length >= 10
                ? 'grid-cols-5 sm:grid-cols-10'
                : def.knobs.length === 9
                ? 'grid-cols-3 sm:grid-cols-9'
                : def.knobs.length === 8
                ? 'grid-cols-4 sm:grid-cols-8'
                : def.knobs.length === 7
                ? 'grid-cols-4 sm:grid-cols-7'
                : 'grid-cols-3 sm:grid-cols-6'
            }`}
          >
            {def.knobs.map((knob) => {
              const isBdTunedPitchKnob = isKickTunedMode && knob.key === 'pitch';
              const targetKey = isBdTunedPitchKnob ? 'tunedNote' : knob.key;
              const isFmRootKnob = activeHumor === 'fmsynth' && knob.key === 'pitch';
              const isRecPitchPreview =
                isFmRootKnob &&
                !isPLocking &&
                !rootEditMode &&
                recPitchPreview !== null &&
                recPitchPreview !== undefined;
              const isFmStepPitchLocked = isFmRootKnob && fmStepPitchCustom;
              const rawVal = isBdTunedPitchKnob
                ? Number(effectiveParams.tunedNote ?? 36)
                : isFmRootKnob
                ? isPLocking && effectiveStepMidi !== null
                  ? effectiveStepMidi
                  : isRecPitchPreview
                  ? recPitchPreview
                  : Number(params[knob.key] ?? knob.defaultValue)
                : Number(effectiveParams[knob.key] ?? knob.defaultValue);
              const dialMin = isBdTunedPitchKnob ? 21 : knob.min;
              const dialMax = isBdTunedPitchKnob ? 72 : knob.max;
              const dialStep = isBdTunedPitchKnob ? 1 : knob.step;
              const dialDefault = isBdTunedPitchKnob ? 36 : knob.defaultValue;
              const clampedDialVal = Math.max(dialMin, Math.min(dialMax, rawVal));
              const isKnobLocked = isFmRootKnob
                ? isFmStepPitchLocked
                : isPLocking && pLockParams?.[targetKey] !== undefined;
              const knobAccent = isRecPitchPreview || isKnobLocked ? '#a855f7' : slotAccent;
              const baseLabel = isBdTunedPitchKnob ? 'Tuned' : knob.label;
              const knobLabel = isRecPitchPreview
                ? `~${baseLabel}`
                : isKnobLocked
                ? `*${baseLabel}`
                : baseLabel;
              const displayValue = isBdTunedPitchKnob
                ? `${midiToNoteName(clampedDialVal)} · ${Math.round(midiToFreq(clampedDialVal))}Hz`
                : formatParamValue(knob, rawVal);
              return (
                <div
                  key={`${selectedPart}-${activeHumor}-${targetKey}`}
                  onContextMenu={(e) => {
                    if (isKnobLocked && pLockTarget && onUnlockStepParam) {
                      e.preventDefault();
                      onUnlockStepParam(selectedPart, pLockTarget.stepIndex, targetKey);
                    }
                  }}
                >
                  <RotaryKnob
                    label={knobLabel}
                    testId={`synth-knob-${knob.key}`}
                    ariaLabelOverride={baseLabel}
                    value={clampedDialVal}
                    min={dialMin}
                    max={dialMax}
                    step={dialStep}
                    defaultValue={dialDefault}
                    displayValue={displayValue}
                    accentColor={knobAccent}
                    size={def.knobs.length >= 7 ? 'xs' : 'md'}
                    ribbed={RIBBED_KNOB_KEYS.has(knob.key)}
                    remoteHalo={remoteControlHalos?.[`knob:${selectedPart}:${targetKey}`] ?? null}
                    onChange={(nextVal) => {
                      const outVal = isBdTunedPitchKnob
                        ? snapMidiToScale(nextVal, fmScale, scaleRoot, 21, 72)
                        : nextVal;
                      onChangeParam(selectedPart, targetKey, outVal);
                    }}
                  />
                </div>
              );
            })}
          </div>

          {/* Per-Voice Native Harmonic Partial Resonator Stage (Both views mounted to prevent layout bounce or knob unmount glitches) */}
          <div
            data-testid="voice-resonator-panel"
            style={!isResLockedAny && resActive ? { borderColor: `${slotAccent}B3` } : undefined}
            className={`win95-sunken px-2 py-[3px] border min-h-[30px] flex flex-col justify-center ${
              isResLockedAny
                ? 'border-[#a855f7]'
                : 'border-[#222638]'
            }`}
          >
            {/* Expanded View */}
            <div
              className={`${
                resonatorOpen ? 'flex' : 'hidden'
              } flex-col sm:flex-row items-stretch sm:items-center justify-between gap-1 sm:gap-2`}
            >
              <div className="flex flex-col justify-center gap-[2px] min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setResonatorOpen(false)}
                    aria-expanded={true}
                    aria-label={`Collapse ${def.name} Resonator`}
                    data-testid="resonator-collapse-btn"
                    className="flex items-center gap-0.5 text-[9.5px] font-mono-tabular font-extrabold uppercase tracking-wider text-[#d8dde8] hover:text-[#22d3ee] cursor-pointer whitespace-nowrap"
                  >
                    <ChevronDown className="w-3 h-3 text-[#c084fc]" />
                    <span>Resonator</span>
                  </button>
                  <span
                    data-testid="resonator-status-badge"
                    className={`w-[32px] text-center shrink-0 px-1 py-[0.5px] rounded-[2px] text-[8.5px] font-mono-tabular font-extrabold uppercase border leading-tight whitespace-nowrap ${
                      resActive
                        ? 'text-[#08090e] border-[#08090e]/60'
                        : 'bg-[#12141e] text-[#8a93ad] border-[#222638]'
                    }`}
                    style={resActive ? { backgroundColor: slotAccent } : undefined}
                  >
                    {resActive ? 'ON' : 'BYP'}
                  </span>
                  <span className="text-[8.5px] font-mono-tabular font-bold text-[#8a93ad] whitespace-nowrap">
                    {resDef.title} · LP {resDampLabel}
                  </span>
                </div>

                {/* Unified 4-Mode Pitch Tracking Selector across ALL 4 instruments (1:1 / +1 OCT / -1 OCT / FIXED) */}
                <div
                  className="flex items-center gap-1 flex-wrap"
                  role="group"
                  aria-label={`${def.name} Resonator pitch tracking mode`}
                  data-testid="resonator-track-group"
                >
                  <div className="flex items-center bg-[#080A10] border border-[#222638] rounded-[2px] p-[1px] gap-[1px]">
                    {RESONATOR_TRACK_MODES.map((modeOpt) => {
                      const isSelected = resKeyTrackMode === modeOpt;
                      const label = getFmResKeyTrackLabel(modeOpt);
                      return (
                        <button
                          key={modeOpt}
                          type="button"
                          onClick={() => onChangeParam(selectedPart, 'resKeyTrack', modeOpt)}
                          aria-pressed={isSelected}
                          aria-label={`${def.name} Resonator ${label} pitch mode`}
                          data-testid={`resonator-track-${modeOpt}`}
                          title={
                            modeOpt === 'off'
                              ? `Fixed Pitch (${resDef.tuneKnob.defaultValue} Hz default A440 octave)`
                              : `Track voice pitch (${label}) with Detune offset`
                          }
                          style={
                            isSelected && !isResKeyTrackLocked
                              ? { backgroundColor: slotAccent, borderColor: slotAccent }
                              : undefined
                          }
                          className={`h-[17px] [@media(min-height:730px)]:h-[19px] px-1.5 rounded-[1px] border font-mono-tabular text-[8px] font-extrabold uppercase cursor-pointer whitespace-nowrap leading-none ${
                            isSelected
                              ? isResKeyTrackLocked
                                ? 'bg-[#a855f7] text-[#08090e] border-[#d8b4fe]'
                                : 'text-[#08090e]'
                              : 'bg-transparent text-[#8a93ad] border-transparent hover:bg-[#1a1f30] hover:text-[#d8dde8]'
                          }`}
                        >
                          {isSelected && isResKeyTrackLocked ? `*${label}` : label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-around sm:justify-end gap-3 sm:gap-4 shrink-0">
                {([
                  isResFixedMode ? resDef.tuneKnob : RESONATOR_DETUNE_KNOB,
                  resDef.decayKnob,
                  resDef.mixKnob,
                ] as const).map((knob) => {
                  const isTuneHz = knob.key === resDef.tuneKnob.key;
                  const isDetuneSt = knob.key === RESONATOR_DETUNE_KNOB.key;
                  const rawVal = isDetuneSt
                    ? resDetuneVal
                    : Number(effectiveParams[knob.key] ?? knob.defaultValue);
                  const clampedDialVal = Math.max(knob.min, Math.min(knob.max, rawVal));
                  const isLocked = isPLocking && pLockParams?.[knob.key] !== undefined;
                  const knobAccent = isLocked ? '#a855f7' : slotAccent;
                  const displayVal = isDetuneSt
                    ? clampedDialVal === 0
                      ? '0 st'
                      : `${clampedDialVal > 0 ? '+' : ''}${clampedDialVal.toFixed(1)}st`
                    : formatParamValue(knob, clampedDialVal);
                  return (
                    <div
                      key={`${selectedPart}-${activeHumor}-${knob.key}`}
                      onContextMenu={(e) => {
                        if (isLocked && pLockTarget && onUnlockStepParam) {
                          e.preventDefault();
                          onUnlockStepParam(selectedPart, pLockTarget.stepIndex, knob.key);
                        }
                      }}
                    >
                      <RotaryKnob
                        label={isLocked ? `*${knob.label}` : knob.label}
                        testId={`synth-knob-${isDetuneSt ? 'resTune' : knob.key}`}
                        ariaLabelOverride={`Resonator ${knob.label}`}
                        value={clampedDialVal}
                        min={knob.min}
                        max={knob.max}
                        step={knob.step}
                        defaultValue={knob.defaultValue}
                        displayValue={displayVal}
                        accentColor={knobAccent}
                        size="xs"
                        ribbed={isTuneHz || isDetuneSt}
                        remoteHalo={remoteControlHalos?.[`knob:${selectedPart}:${knob.key}`] ?? null}
                        valueToNorm={
                          isTuneHz ? (v) => logFreqToKnobNorm(v, knob.min, knob.max) : undefined
                        }
                        normToValue={
                          isTuneHz ? (n) => knobNormToLogFreq(n, knob.min, knob.max) : undefined
                        }
                        onChange={(nextVal) => onChangeParam(selectedPart, knob.key, nextVal)}
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Collapsed Summary Strip */}
            <div
              className={`${
                resonatorOpen ? 'hidden' : 'flex'
              } items-center justify-between gap-2 min-h-[22px]`}
            >
              <button
                type="button"
                onClick={() => setResonatorOpen(true)}
                aria-expanded={false}
                aria-label={`Expand ${def.name} Resonator`}
                data-testid="resonator-expand-btn"
                className="flex items-center gap-1 text-[9.5px] font-mono-tabular font-extrabold uppercase tracking-wider text-[#d8dde8] hover:text-[#22d3ee] cursor-pointer whitespace-nowrap"
              >
                <ChevronRight className="w-3 h-3 text-[#c084fc]" />
                <span>Resonator</span>
              </button>
              <div className="flex items-center gap-1.5 text-[9px] font-mono-tabular font-bold text-[#8a93ad] truncate">
                <span
                  data-testid="resonator-collapsed-status-badge"
                  className={`w-[32px] text-center shrink-0 px-1 py-[0.5px] rounded-[2px] text-[8px] font-extrabold uppercase border leading-tight whitespace-nowrap ${
                    resActive
                      ? 'text-[#08090e] border-[#08090e]/60'
                      : 'bg-[#12141e] text-[#8a93ad] border-[#222638]'
                  }`}
                  style={resActive ? { backgroundColor: slotAccent } : undefined}
                >
                  {resActive ? 'ON' : 'BYP'}
                </span>
                <span className="truncate">
                  {resDef.title} ·{' '}
                  {isResFixedMode
                    ? `FIXED ${formatParamValue(resDef.tuneKnob, resTuneVal)}`
                    : `${getFmResKeyTrackLabel(resKeyTrackMode)}${
                        resDetuneVal !== 0
                          ? ` ${resDetuneVal > 0 ? '+' : ''}${resDetuneVal}st`
                          : ''
                      }`}{' '}
                  · Dec {formatParamValue(resDef.decayKnob, resDecayVal)} · Mix{' '}
                  {formatParamValue(resDef.mixKnob, resMixVal)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Universal Enlarged Tactile Piano Keyboard (C0..C9) + Upgraded 9-Mode / 1-4 OCT Arpeggiator across ALL Instruments */}
        <div
          className="pt-1 md:pt-[2px] md:[@media(min-height:730px)]:pt-1 border-t border-[#222638] flex flex-col gap-1.5 md:gap-[2px] md:[@media(min-height:730px)]:gap-1 mt-auto shrink-0"
          data-testid="fm-piano-section"
        >
          <div className="flex flex-wrap items-center justify-between gap-1">
            <div className="flex items-center gap-1 flex-wrap">
              <span
                data-testid="fm-piano-readout"
                className={`text-[10px] md:text-[9.5px] font-mono-tabular font-extrabold px-2 h-[28px] sm:h-[30px] md:h-[21px] md:[@media(min-height:730px)]:h-[25px] rounded-[2px] border flex items-center ${
                  rootEditMode && activeHumor === 'fmsynth'
                    ? 'bg-[#c084fc] text-[#08090e] border-[#e9d5ff]'
                    : effectiveStepMidi !== null
                    ? 'bg-[#a855f7] text-[#08090e] border-[#d8b4fe]'
                    : 'bg-[#0a0c14] text-[#22d3ee] border-[#22d3ee]/60'
                }`}
              >
                {rootEditMode && activeHumor === 'fmsynth'
                  ? `ROOT:${midiToNoteName(currentRootMidi)}`
                  : effectiveStepMidi !== null && pLockTarget
                  ? `S${pLockTarget.stepIndex + 1}:${midiToNoteName(effectiveStepMidi)}`
                  : `KEY:${midiToNoteName(activeRibbonMidi)}`}
              </span>

              {/* Octave -/+ (Expanded C0..C9) */}
              <div
                className="h-[28px] sm:h-[30px] md:h-[21px] md:[@media(min-height:730px)]:h-[25px] flex items-center bg-[#080A10] border border-[#2C354A] rounded-[2px] p-[1.5px] gap-0.5 shrink-0"
                data-testid="fm-octave-group"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (rootEditMode && activeHumor === 'fmsynth') {
                      const nextRoot = Math.max(MIN_FM_MIDI, currentRootMidi - 12);
                      setKeyboardBaseOctave(
                        Math.max(MIN_FM_MIDI, Math.min(maxKeyboardBaseOctave, ribbonBaseOctave - 12))
                      );
                      applyRootTranspose(selectedPart, nextRoot);
                      onSelectRibbonMidi(nextRoot);
                    } else {
                      const nextBase = Math.max(MIN_KEYBOARD_MIDI, ribbonBaseOctave - 12);
                      setKeyboardBaseOctave(nextBase);
                      onSelectRibbonMidi((prev) =>
                        Math.max(nextBase, Math.min(nextBase + 12, prev - 12))
                      );
                    }
                  }}
                  className="h-full px-2.5 md:px-2 rounded-[1px] text-[10px] md:text-[9.5px] font-mono-tabular font-bold text-[#F1F5F9] bg-[#161B29] hover:bg-[#22293A] cursor-pointer flex items-center"
                  aria-label={rootEditMode && activeHumor === 'fmsynth' ? 'Root octave down' : 'Octave down'}
                  data-testid="fm-oct-down"
                >
                  Oct-
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (rootEditMode && activeHumor === 'fmsynth') {
                      const nextRoot = Math.min(72, currentRootMidi + 12);
                      setKeyboardBaseOctave(
                        Math.max(MIN_FM_MIDI, Math.min(maxKeyboardBaseOctave, ribbonBaseOctave + 12))
                      );
                      applyRootTranspose(selectedPart, nextRoot);
                      onSelectRibbonMidi(nextRoot);
                    } else {
                      const nextBase = Math.min(maxKeyboardBaseOctave, ribbonBaseOctave + 12);
                      setKeyboardBaseOctave(nextBase);
                      onSelectRibbonMidi((prev) =>
                        Math.max(nextBase, Math.min(nextBase + 12, prev + 12))
                      );
                    }
                  }}
                  className="h-full px-2.5 md:px-2 rounded-[1px] text-[10px] md:text-[9.5px] font-mono-tabular font-bold text-[#F1F5F9] bg-[#161B29] hover:bg-[#22293A] cursor-pointer flex items-center"
                  aria-label={rootEditMode && activeHumor === 'fmsynth' ? 'Root octave up' : 'Octave up'}
                  data-testid="fm-oct-up"
                >
                  Oct+
                </button>
              </div>

              {/* Paint Notes (works across ALL 4 instruments) */}
              <button
                type="button"
                onClick={onTogglePitchEditMode}
                aria-pressed={pitchEditMode}
                data-testid="fm-paint-notes-btn"
                className={`temple-bevel-btn h-[28px] sm:h-[30px] md:h-[21px] md:[@media(min-height:730px)]:h-[25px] px-2.5 md:px-2 rounded-[2px] text-[10px] md:text-[9.5px] font-mono-tabular font-extrabold uppercase border cursor-pointer whitespace-nowrap flex items-center ${
                  pitchEditMode
                    ? 'bg-[#22d3ee] text-[#08090e] border-[#67e8f9]'
                    : 'bg-[#171a27] text-[#d8dde8] border-[#222638] hover:bg-[#1e2233]'
                }`}
              >
                {pitchEditMode ? 'Paint: ON' : 'Paint Notes'}
              </button>

              {/* Root Mode (FM Synth Transpose Root) */}
              {activeHumor === 'fmsynth' && (
                <button
                  type="button"
                  onClick={onToggleRootEditMode}
                  aria-pressed={rootEditMode}
                  data-testid="fm-root-mode-btn"
                  title="Root Mode: tap piano keys or Oct-/Oct+ to set the FM Synth Root note"
                  className={`temple-bevel-btn h-[28px] sm:h-[30px] md:h-[21px] md:[@media(min-height:730px)]:h-[25px] px-2.5 md:px-2 rounded-[2px] text-[10px] md:text-[9.5px] font-mono-tabular font-extrabold uppercase border cursor-pointer whitespace-nowrap flex items-center gap-1 ${
                    rootEditMode
                      ? 'bg-[#c084fc] text-[#08090e] border-[#e9d5ff]'
                      : 'bg-[#171a27] text-[#d8dde8] border-[#222638] hover:bg-[#1e2233]'
                  }`}
                >
                  <span>{rootEditMode ? 'Root: ON' : 'Root'}</span>
                </button>
              )}
            </div>

            {/* Universal Upgraded Arpeggiator Strip (9 Modes · 1–4 OCT · M-Beat Quantized) */}
            <div
              data-testid="fm-arp-strip"
              role="group"
              aria-label={`${def.name} Arpeggiator`}
              className="flex items-center gap-1 md:gap-0.5 bg-[#0a0c14] border border-[#222638] rounded-[2px] p-[2px] md:p-[1.5px] flex-wrap sm:flex-nowrap"
            >
              <button
                type="button"
                onClick={onToggleArpEnabled}
                aria-pressed={arpEnabled}
                aria-label={`Toggle ${def.name} Arpeggiator`}
                data-testid="fm-arp-toggle-btn"
                title="Enable live & M-Beat quantized Arpeggiator on active instrument"
                className={`h-[26px] sm:h-[28px] md:h-[19px] md:[@media(min-height:730px)]:h-[23px] px-2 md:px-1.5 rounded-[1px] border text-[10px] md:text-[9px] font-mono-tabular font-extrabold uppercase cursor-pointer whitespace-nowrap ${
                  arpEnabled
                    ? 'bg-[#22d3ee] text-[#08090e] border-[#67e8f9]'
                    : 'bg-[#171a27] text-[#8a93ad] border-[#222638] hover:text-[#d8dde8]'
                }`}
              >
                ARP
              </button>

              <button
                type="button"
                onClick={onToggleArpHold}
                aria-pressed={arpHold}
                aria-label="Toggle Arpeggiator Hold Latch"
                data-testid="fm-arp-hold-btn"
                title="Latch tapped piano keys into a held arpeggio chord (tap key again to unlatch)"
                className={`h-[26px] sm:h-[28px] md:h-[19px] md:[@media(min-height:730px)]:h-[23px] px-2 md:px-1.5 rounded-[1px] border text-[10px] md:text-[9px] font-mono-tabular font-extrabold uppercase cursor-pointer whitespace-nowrap ${
                  arpEnabled && arpHold
                    ? 'led-red-armed'
                    : arpHold
                    ? 'bg-[#7f1d1d] text-[#fecaca] border-[#dc2626]'
                    : 'bg-[#171a27] text-[#8a93ad] border-[#222638] hover:text-[#d8dde8]'
                }`}
              >
                HOLD
              </button>

              <button
                type="button"
                onClick={onCycleArpMode}
                aria-label={`Cycle Arpeggiator Pattern (${getArpModeLabel(arpMode)})`}
                data-testid="fm-arp-mode-btn"
                title="Cycle 9 Arpeggiator Modes: UP / DN / U-D / D-U / CNV / DIV / RND / ORD / CHD"
                className={`h-[26px] sm:h-[28px] md:h-[19px] md:[@media(min-height:730px)]:h-[23px] min-w-[42px] md:min-w-[34px] px-2 md:px-1.5 rounded-[1px] border text-[10px] md:text-[9px] font-mono-tabular font-extrabold uppercase cursor-pointer whitespace-nowrap ${
                  arpEnabled
                    ? 'bg-[#171a27] text-[#c084fc] border-[#a855f7]/60 hover:bg-[#1e2233]'
                    : 'bg-[#171a27] text-[#8a93ad] border-[#222638] hover:text-[#d8dde8]'
                }`}
              >
                {getArpModeLabel(arpMode)}
              </button>

              <button
                type="button"
                onClick={onCycleArpRate}
                aria-label={`Cycle Arpeggiator Rate (${arpRate})`}
                data-testid="fm-arp-rate-btn"
                title="Cycle Arpeggiator step rate (1/8, 1/16, 1/16T, 1/32)"
                className={`h-[26px] sm:h-[28px] md:h-[19px] md:[@media(min-height:730px)]:h-[23px] px-2 md:px-1.5 rounded-[1px] border text-[10px] md:text-[9px] font-mono-tabular font-extrabold uppercase cursor-pointer whitespace-nowrap ${
                  arpEnabled
                    ? 'bg-[#171a27] text-[#38bdf8] border-[#22d3ee]/50 hover:bg-[#1e2233]'
                    : 'bg-[#171a27] text-[#8a93ad] border-[#222638] hover:text-[#d8dde8]'
                }`}
              >
                {arpRate}
              </button>

              <button
                type="button"
                onClick={onToggleArpOctaves}
                aria-label={`Cycle Arpeggiator Octave Range (${arpOctaves} OCT)`}
                data-testid="fm-arp-oct-btn"
                title="Cycle Arpeggiator Octave Span (1 / 2 / 3 / 4 OCT)"
                className={`h-[26px] sm:h-[28px] md:h-[19px] md:[@media(min-height:730px)]:h-[23px] px-2 md:px-1.5 rounded-[1px] border text-[10px] md:text-[9px] font-mono-tabular font-extrabold uppercase cursor-pointer whitespace-nowrap ${
                  arpOctaves > 1
                    ? 'bg-[#a855f7] text-[#08090e] border-[#d8b4fe]'
                    : 'bg-[#171a27] text-[#8a93ad] border-[#222638] hover:text-[#d8dde8]'
                }`}
              >
                {arpOctaves} OCT
              </button>
            </div>
          </div>

          <div
            className="grid grid-cols-13 gap-1 w-full rounded-[2px] bg-[#0a0c14] p-[3px] md:p-[2px] md:[@media(min-height:730px)]:p-[3px] border border-[#222638] touch-none"
            style={{ touchAction: 'none' }}
            role="group"
            aria-label={`${def.name} multi-touch glissando piano keyboard`}
          >
            {RIBBON_SEMITONES.map((k) => {
              const midi = Math.max(
                MIN_KEYBOARD_MIDI,
                Math.min(MAX_KEYBOARD_MIDI, ribbonBaseOctave + k.offset)
              );
              const isSelected = midi === displayRibbonMidi;
              const isArpActive =
                arpEnabled && !(rootEditMode && activeHumor === 'fmsynth') && !pitchEditMode && arpActiveNotes.includes(midi);
              const isRemoteKeyActive = remoteActiveMidi === midi;
              const inScale = fmScale === 'chrom' || isMidiInScale(midi, fmScale, scaleRoot);
              const octaveNum = Math.floor(midi / 12) - 1;
              const keyLabel = k.offset === 0 || k.offset === 12 ? `C${octaveNum}` : k.label;
              return (
                <button
                  key={`${k.offset}-${k.label}`}
                  type="button"
                  data-piano-midi={midi}
                  data-testid={`fm-key-${k.offset}`}
                  onPointerDown={(e) => {
                    if (e.button !== 0 && e.pointerType === 'mouse') return;
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // ignore synthetic pointers without capture
                    }
                    suppressKeyClickRef.current = {
                      midi,
                      untilMs: performance.now() + 500,
                    };
                    pressedKeysRef.current.set(e.pointerId, midi);
                    if (rootEditMode && activeHumor === 'fmsynth') {
                      const clampedRoot = Math.max(MIN_FM_MIDI, Math.min(72, midi));
                      applyRootTranspose(selectedPart, clampedRoot);
                      onSelectRibbonMidi(clampedRoot);
                    } else if (pitchEditMode) {
                      onSelectRibbonMidi(midi);
                    } else {
                      onSelectRibbonMidi(midi);
                      onPlayRibbonNote(selectedPart, midi);
                    }
                  }}
                  onPointerMove={(e) => {
                    const prevMidi = pressedKeysRef.current.get(e.pointerId);
                    if (prevMidi === undefined) return;
                    const hitEl = document
                      .elementFromPoint(e.clientX, e.clientY)
                      ?.closest<HTMLElement>('[data-piano-midi]');
                    if (!hitEl) return;
                    const nextMidi = Number(hitEl.dataset.pianoMidi);
                    if (!Number.isFinite(nextMidi) || nextMidi === prevMidi) return;

                    pressedKeysRef.current.set(e.pointerId, nextMidi);
                    if (rootEditMode && activeHumor === 'fmsynth') {
                      const clampedRoot = Math.max(MIN_FM_MIDI, Math.min(72, nextMidi));
                      applyRootTranspose(selectedPart, clampedRoot);
                      onSelectRibbonMidi(clampedRoot);
                    } else if (pitchEditMode) {
                      onSelectRibbonMidi(nextMidi);
                    } else {
                      if (arpEnabled) {
                        onReleaseRibbonNoteRef.current?.(prevMidi);
                      }
                      onSelectRibbonMidi(nextMidi);
                      onPlayRibbonNote(selectedPart, nextMidi);
                    }
                  }}
                  onPointerUp={(e) => {
                    const heldMidi = pressedKeysRef.current.get(e.pointerId);
                    if (heldMidi !== undefined) {
                      pressedKeysRef.current.delete(e.pointerId);
                      onReleaseRibbonNoteRef.current?.(heldMidi);
                    }
                  }}
                  onPointerCancel={(e) => {
                    const heldMidi = pressedKeysRef.current.get(e.pointerId);
                    if (heldMidi !== undefined) {
                      pressedKeysRef.current.delete(e.pointerId);
                      onReleaseRibbonNoteRef.current?.(heldMidi);
                    }
                  }}
                  onLostPointerCapture={(e) => {
                    const heldMidi = pressedKeysRef.current.get(e.pointerId);
                    if (heldMidi !== undefined) {
                      pressedKeysRef.current.delete(e.pointerId);
                      onReleaseRibbonNoteRef.current?.(heldMidi);
                    }
                  }}
                  onClick={(e) => {
                    const sup = suppressKeyClickRef.current;
                    const nativeEv = e.nativeEvent as MouseEvent | PointerEvent;
                    const isKeyboardClick =
                      e.detail === 0 &&
                      (!('pointerType' in nativeEv) || nativeEv.pointerType === '');
                    if (
                      !isKeyboardClick &&
                      sup &&
                      sup.midi === midi &&
                      performance.now() < sup.untilMs
                    ) {
                      suppressKeyClickRef.current = null;
                      return;
                    }
                    if (rootEditMode && activeHumor === 'fmsynth') {
                      const clampedRoot = Math.max(MIN_FM_MIDI, Math.min(72, midi));
                      applyRootTranspose(selectedPart, clampedRoot);
                      onSelectRibbonMidi(clampedRoot);
                    } else if (pitchEditMode) {
                      onSelectRibbonMidi(midi);
                    } else {
                      onSelectRibbonMidi(midi);
                      onPlayRibbonNote(selectedPart, midi);
                      if (arpEnabled && !arpHold) {
                        window.setTimeout(() => {
                          onReleaseRibbonNoteRef.current?.(midi);
                        }, 220);
                      }
                    }
                  }}
                  aria-label={
                    rootEditMode && activeHumor === 'fmsynth'
                      ? `Set FM Root to ${midiToNoteName(Math.max(MIN_FM_MIDI, Math.min(72, midi)))}`
                      : pitchEditMode
                      ? `Select paint note ${midiToNoteName(midi)}`
                      : arpEnabled
                      ? `Arpeggiate ${midiToNoteName(midi)}`
                      : `Play ${midiToNoteName(midi)}`
                  }
                  style={
                    isArpActive ||
                    (isSelected && !(rootEditMode && activeHumor === 'fmsynth') && effectiveStepMidi === null)
                      ? { backgroundColor: slotAccent, borderColor: slotAccent }
                      : undefined
                  }
                  className={`touch-none h-[54px] sm:h-[60px] md:h-[30px] md:[@media(min-height:730px)]:h-[36px] rounded-[2px] text-[10px] sm:text-[10.5px] md:text-[9.5px] font-mono-tabular font-bold cursor-pointer border flex flex-col items-center justify-end pb-1 md:pb-0.5 select-none ${
                    isArpActive
                      ? 'text-[#080A10]'
                      : isSelected
                      ? rootEditMode && activeHumor === 'fmsynth'
                        ? 'bg-[#C084FC] text-[#080A10] border-[#E9D5FF]'
                        : effectiveStepMidi !== null
                        ? 'bg-[#A855F7] text-[#080A10] border-[#C084FC]'
                        : 'text-[#080A10]'
                      : k.sharp
                      ? 'bg-[#0E121D] text-[#94A3B8] border-[#2C354A] hover:bg-[#161B29]'
                      : 'bg-[#E2E8F0] text-[#080A10] border-[#94A3B8]/60 hover:bg-[#F8FAFC]'
                  } ${!inScale && !isArpActive && !isSelected ? 'opacity-55' : ''} ${
                    isRemoteKeyActive ? 'ring-1 ring-[#FF6B00]' : ''
                  }`}
                >
                  <span className="leading-none pointer-events-none">{keyLabel}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
});
