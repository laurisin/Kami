import {
  AllTrackParams,
  ChorusMode,
  createDefaultTrackParams,
  DEFAULT_MASTER_FX,
  DEFAULT_MIXER_LEVELS,
  DEFAULT_MIXER_PANS,
  DEFAULT_QUANTIZE_GRID,
  DEFAULT_QUANTIZE_LEVELS,
  DEFAULT_STEP_MULTIPLIER_LABELS,
  DEFAULT_STEP_MULTIPLIERS,
  DEFAULT_TRACK_HUMORS,
  DistortionMode,
  FmCarrierWave,
  FmModWave,
  FmResKeyTrackMode,
  HatMode,
  HUMOR_DEFINITIONS,
  HumorId,
  KickMode,
  KnobDefinition,
  MasterFxParams,
  MasterKnobDefinition,
  MAX_OCTAVE_OFFSET,
  MAX_QUANTIZE_PERCENT,
  MAX_STEP_MULTIPLIER,
  MIN_OCTAVE_OFFSET,
  MIN_QUANTIZE_PERCENT,
  MIN_STEP_MULTIPLIER,
  PartParams,
  QuantizeGridMode,
  QuantizeTarget,
  RESONATOR_DEFINITIONS,
  RESONATOR_DETUNE_KNOB,
  ResonatorKeyTrackMode,
  SCALE_ROOT_NAMES,
  STEP_COUNT,
  StepMultiplierLabels,
  StepMultipliers,
  TRACK_ORDER,
  TrackHumorMap,
  TrackId,
} from './synthConfig';

export type StepGrid = Record<TrackId, boolean[]>;
export type RatchetGrid = Record<TrackId, number[]>;
export type PartStepCounts = Record<TrackId, number>;
export type MixerLevels = Record<TrackId, number>;
export type MixerPans = Record<TrackId, number>;
export type QuantizeLevels = Record<TrackId, number>;
export type FmNoteLanes = Record<TrackId, number[]>;

export const TRIG_CONDITIONS = [
  '100%',
  '75%',
  '50%',
  '25%',
  '1:2',
  '2:2',
  '1:4',
  '4:4',
] as const;

export type TrigCondition = (typeof TRIG_CONDITIONS)[number];
export type TrigConditionGrid = Record<TrackId, TrigCondition[]>;
export type ParameterLockGrid = Record<TrackId, Array<Partial<PartParams> | null>>;

export const MIN_PART_STEPS = 1;
export const MAX_PART_STEPS = STEP_COUNT;
export const RATCHET_OPTIONS = [1, 2, 3, 4, 6, 8] as const;
export const MIN_GLIDE_MS = 0;
export const MAX_GLIDE_MS = 150;

export type TrackSwings = Record<TrackId, number>;

export interface SequencerState {
  bpm: number;
  swing: number; // Global swing -50 to +50 percent
  trackSwings: TrackSwings; // Per-track swing offset -50 to +50 percent
  masterVolume: number; // 0 to 100
  mixerLevels: MixerLevels;
  mixerPans: MixerPans;
  selectedPart: TrackId;
  trackHumors: TrackHumorMap;
  masterTarget: QuantizeTarget;
  scaleRoot: number; // 0 (C) .. 11 (B)
  seqLength: number; // 1 to 16 global maximum sequencer length
  masterStepCount: number; // 1 to 16 steps for the 5th Master Beat Track
  masterSteps: boolean[];
  quantizeGrid: QuantizeGridMode; // '1/2x' | '1x' | '2x' | '3x' | '4x' M-Beat Pulse quantization grid
  quantize: QuantizeLevels; // 0 to 100% per track probability of snapping to master target
  steps: StepGrid;
  stepCounts: PartStepCounts;
  stepMultipliers: StepMultipliers;
  stepMultiplierLabels?: StepMultiplierLabels;
  ratchets: RatchetGrid;
  conditions: TrigConditionGrid;
  pLocks: ParameterLockGrid;
  fmNotes: FmNoteLanes;
  muted: Record<TrackId, boolean>;
  soloed: Record<TrackId, boolean>;
  params: AllTrackParams;
  masterFx: MasterFxParams;
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function midiToNoteName(midi: number): string {
  const clamped = Math.max(0, Math.min(127, Math.round(midi)));
  const octave = Math.floor(clamped / 12) - 1;
  const note = NOTE_NAMES[clamped % 12];
  return `${note}${octave}`;
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function cloneSteps(steps: StepGrid): StepGrid {
  return {
    track1: [...steps.track1],
    track2: [...steps.track2],
    track3: [...steps.track3],
    track4: [...steps.track4],
  };
}

export function createEmptySteps(): StepGrid {
  return {
    track1: Array(STEP_COUNT).fill(false),
    track2: Array(STEP_COUNT).fill(false),
    track3: Array(STEP_COUNT).fill(false),
    track4: Array(STEP_COUNT).fill(false),
  };
}

export function createDefaultStepCounts(): PartStepCounts {
  return {
    track1: STEP_COUNT,
    track2: STEP_COUNT,
    track3: STEP_COUNT,
    track4: STEP_COUNT,
  };
}

export function createDefaultStepMultipliers(): StepMultipliers {
  return { ...DEFAULT_STEP_MULTIPLIERS };
}

export function createDefaultStepMultiplierLabels(): StepMultiplierLabels {
  return { ...DEFAULT_STEP_MULTIPLIER_LABELS };
}

/**
 * Clamps a track step multiplier to musical bounds [0.25x .. 16.0x] while
 * preserving full IEEE-754 double precision so rational fractions like 4/3
 * or 2/3 stay phase-accurate across bars with zero decimal drift.
 */
export function clampStepMultiplier(val: number): number {
  if (!Number.isFinite(val)) return 1;
  return Math.max(MIN_STEP_MULTIPLIER, Math.min(MAX_STEP_MULTIPLIER, val));
}

export interface ParsedStepMultiplier {
  value: number;
  label: string | null;
  clamped: boolean;
}

/**
 * Safely parses decimal ("1.5", "2.75") or rational fraction ("4/3", "3/2", "2/3", "7/4")
 * multiplier inputs. Rejects division by zero, negatives, multiple slashes, and malformed strings,
 * and clamps the resulting ratio cleanly to [MIN_STEP_MULTIPLIER .. MAX_STEP_MULTIPLIER].
 */
export function parseStepMultiplierInput(raw: string): ParsedStepMultiplier | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/[xX]$/, '').trim();
  if (!cleaned || cleaned.length > 16) return null;

  if (cleaned.includes('/')) {
    const parts = cleaned.split('/');
    if (parts.length !== 2) return null;
    const numStr = parts[0].trim();
    const denStr = parts[1].trim();
    if (!/^\d+(?:\.\d+)?$/.test(numStr) || !/^\d+(?:\.\d+)?$/.test(denStr)) return null;
    const num = Number(numStr);
    const den = Number(denStr);
    if (!Number.isFinite(num) || !Number.isFinite(den) || num <= 0 || den <= 0) return null;
    const exactRatio = num / den;
    if (!Number.isFinite(exactRatio) || exactRatio <= 0) return null;

    const clampedVal = clampStepMultiplier(exactRatio);
    const wasClamped = Math.abs(clampedVal - exactRatio) > 1e-9;
    const isCleanIntegerRatio =
      !wasClamped &&
      /^\d+$/.test(numStr) &&
      /^\d+$/.test(denStr) &&
      Math.round(den) > 1 &&
      Math.round(num) % Math.round(den) !== 0;

    return {
      value: clampedVal,
      label: isCleanIntegerRatio ? `${Math.round(num)}/${Math.round(den)}` : null,
      clamped: wasClamped,
    };
  }

  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(cleaned)) return null;
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  const clampedVal = clampStepMultiplier(parsed);
  return {
    value: clampedVal,
    label: null,
    clamped: Math.abs(clampedVal - parsed) > 1e-9,
  };
}

export function normalizeStepMultiplierLabel(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const parsed = parseStepMultiplierInput(raw);
  return parsed?.label ?? null;
}

export function formatStepMultiplier(multiplier: number): string {
  const m = clampStepMultiplier(multiplier);
  return `${Number(m.toFixed(2))}x`;
}

export function formatStepMultiplierWithLabel(
  multiplier: number,
  label?: string | null,
  compactInteger: boolean = false
): string {
  const cleanLabel = normalizeStepMultiplierLabel(label);
  if (cleanLabel) {
    return `${cleanLabel}x`;
  }
  const m = clampStepMultiplier(multiplier);
  if (compactInteger && Math.abs(m - Math.round(m)) < 1e-4) {
    return `${Math.round(m)}.0x`;
  }
  return formatStepMultiplier(m);
}

/**
 * Clamps per-instrument SQUELCH gate threshold to [0..100]%.
 */
export function clampSquelchPercent(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(100, Math.round(val)));
}

/**
 * Radio-inspired inverted trigger probability gate:
 * - 0%   -> 100% of triggers pass through
 * - 100% -> 0% chance of triggering (completely gated)
 * - S%   -> independent per-trigger probability (1 - S/100)
 * Evaluated per individual trigger dispatch (after ratchet & arp expansion)
 * without muting or choking already-ringing audio tails.
 */
export function shouldPassSquelchGate(
  squelchPercent: number,
  randomValue: number = Math.random()
): boolean {
  const squelch = clampSquelchPercent(squelchPercent);
  if (squelch <= 0) return true;
  if (squelch >= 100) return false;
  const r = Number.isFinite(randomValue) ? Math.max(0, Math.min(0.999999999, randomValue)) : 0.5;
  return r < 1 - squelch / 100;
}

/**
 * Evaluates a scheduled sequencer trigger through both the Conditional Trigger gate
 * and the Squelch trigger probability gate in strict order:
 * 1) Conditional Trigger (`shouldTriggerCondition`) evaluates first.
 * 2) Squelch probability (`shouldPassSquelchGate`) evaluates next:
 *    - At 0% Squelch: 100% of triggers pass (only conditional triggers can suppress).
 *    - As Squelch increases (0%..100%): probability scales linearly as (1 - squelch / 100).
 */
export function shouldFireScheduledTrigger(
  condition: TrigCondition,
  loopIteration: number,
  squelchPercent: number,
  condRandom: number = Math.random(),
  squelchRandom: number = Math.random()
): boolean {
  if (!shouldTriggerCondition(condition, loopIteration, () => condRandom)) {
    return false;
  }
  return shouldPassSquelchGate(squelchPercent, squelchRandom);
}

/**
 * Clamps per-voice tunable OCTAVE offset strictly to integer [-2..+2].
 */
export function clampOctaveOffset(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(MIN_OCTAVE_OFFSET, Math.min(MAX_OCTAVE_OFFSET, Math.round(val)));
}

/**
 * Clamps per-voice OCT INSTAB probability strictly to integer [0..100]%.
 */
export function clampOctInstabilityPercent(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(100, Math.round(val)));
}

/**
 * Non-destructive per-trigger Octave Instability roll:
 * - 0%   -> always returns 0 (completely stable)
 * - p%   -> p/100 probability of jumping +/-1 octave (exact 50% +1, 50% -1)
 * - 100% -> 100% of triggers jump +/-1 octave (50% +1, 50% -1)
 * Evaluated independently for every individual trigger dispatch (including each
 * ratchet sub-hit and arpeggiator step) immediately after SQUELCH.
 */
export function rollOctaveInstabilityShift(
  octInstabilityPercent: number,
  triggerRoll: number = Math.random(),
  dirRoll: number = Math.random()
): -1 | 0 | 1 {
  const instab = clampOctInstabilityPercent(octInstabilityPercent);
  if (instab <= 0) return 0;
  const tRoll = Number.isFinite(triggerRoll)
    ? Math.max(0, Math.min(0.999999999, triggerRoll))
    : 0.5;
  if (instab < 100 && tRoll >= instab / 100) return 0;
  const dRoll = Number.isFinite(dirRoll)
    ? Math.max(0, Math.min(0.999999999, dirRoll))
    : 0.5;
  return dRoll < 0.5 ? 1 : -1;
}

export interface OctaveFreqScaleResult {
  baseOctave: number;
  instabShift: -1 | 0 | 1;
  totalOctShift: number;
  freqScale: number;
}

/**
 * Computes unified per-trigger octave shift and frequency multiplier `2^totalOctShift`
 * combining the active base/P-locked octave (`-2..+2`) with a non-destructive
 * per-trigger instability shift (`-1 | 0 | +1`).
 */
export function computeOctaveFreqScale(
  baseOrLockedOctave: number,
  instabShift: number = 0
): OctaveFreqScaleResult {
  const baseOctave = clampOctaveOffset(baseOrLockedOctave);
  const clampedInstab: -1 | 0 | 1 =
    Number.isFinite(instabShift) && instabShift > 0
      ? 1
      : Number.isFinite(instabShift) && instabShift < 0
      ? -1
      : 0;
  const totalOctShift = baseOctave + clampedInstab;
  return {
    baseOctave,
    instabShift: clampedInstab,
    totalOctShift,
    freqScale: Math.pow(2, totalOctShift),
  };
}

/**
 * Clamps an audio synthesis frequency safely between `minHz` (default 20 Hz, preventing
 * DC thumps on -2/-1 octave drops) and `0.45 * sampleRate` (strict Nyquist headroom).
 */
export function clampVoiceFrequencyHz(
  hz: number,
  sampleRate: number = 48000,
  minHz: number = 20
): number {
  const safeSr = Number.isFinite(sampleRate) && sampleRate >= 8000 ? sampleRate : 48000;
  const safeMin = Number.isFinite(minHz) && minHz > 0 ? minHz : 20;
  const nyquistMax = Math.max(safeMin, safeSr * 0.45);
  const safeHz = Number.isFinite(hz) ? hz : safeMin;
  return Math.max(safeMin, Math.min(nyquistMax, safeHz));
}

export function getMultiplierCycleBars(multiplier: number): number {
  const m = clampStepMultiplier(multiplier);
  return Math.max(1, Math.ceil(m - 1e-9));
}

export function getMultiplierCycleEventCount(
  partStepCount: number,
  multiplier: number,
  seqLength: number = STEP_COUNT
): number {
  const n = getEffectiveStepCount(partStepCount, seqLength);
  const m = clampStepMultiplier(multiplier);
  const cycleBars = getMultiplierCycleBars(m);
  return Math.max(1, Math.ceil(((cycleBars - 1e-7) * n) / m));
}

export function getMultiplierStepAtBarPhase(
  barPhaseInCycle: number,
  partStepCount: number,
  multiplier: number,
  seqLength: number = STEP_COUNT
): number {
  const n = getEffectiveStepCount(partStepCount, seqLength);
  const m = clampStepMultiplier(multiplier);
  const cycleBars = getMultiplierCycleBars(m);
  const safePhi = Number.isFinite(barPhaseInCycle) ? barPhaseInCycle : 0;
  const phiInCycle = ((safePhi % cycleBars) + cycleBars) % cycleBars;
  const modM = ((phiInCycle % m) + m) % m;
  const wrappedRatio = modM < 1e-9 || Math.abs(modM - m) < 1e-9 ? 0 : modM / m;
  return Math.min(n - 1, Math.max(0, Math.floor(wrappedRatio * n + 1e-9)));
}

export function createEmptyRatchets(): RatchetGrid {
  return {
    track1: Array(STEP_COUNT).fill(1),
    track2: Array(STEP_COUNT).fill(1),
    track3: Array(STEP_COUNT).fill(1),
    track4: Array(STEP_COUNT).fill(1),
  };
}

export function createDefaultMixerLevels(): MixerLevels {
  return { ...DEFAULT_MIXER_LEVELS };
}

export function clampMixerLevel(val: number): number {
  if (!Number.isFinite(val)) return 80;
  return Math.max(0, Math.min(100, Math.round(val)));
}

export function createDefaultMixerPans(): MixerPans {
  return { ...DEFAULT_MIXER_PANS };
}

export function clampMixerPan(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(-100, Math.min(100, Math.round(val)));
}

export function formatMixerPan(pan: number): string {
  const clamped = clampMixerPan(pan);
  if (Math.abs(clamped) <= 1) return 'C';
  return clamped < 0 ? `L${Math.abs(clamped)}` : `R${clamped}`;
}

export function createEmptyConditions(): TrigConditionGrid {
  return {
    track1: Array(STEP_COUNT).fill('100%'),
    track2: Array(STEP_COUNT).fill('100%'),
    track3: Array(STEP_COUNT).fill('100%'),
    track4: Array(STEP_COUNT).fill('100%'),
  };
}

export function createEmptyPLocks(): ParameterLockGrid {
  return {
    track1: Array(STEP_COUNT).fill(null),
    track2: Array(STEP_COUNT).fill(null),
    track3: Array(STEP_COUNT).fill(null),
    track4: Array(STEP_COUNT).fill(null),
  };
}

export function nextTrigCondition(current: TrigCondition): TrigCondition {
  const idx = TRIG_CONDITIONS.indexOf(current);
  return TRIG_CONDITIONS[(idx + 1) % TRIG_CONDITIONS.length];
}

export function shouldTriggerCondition(
  condition: TrigCondition,
  barIndex: number,
  rng: () => number = Math.random
): boolean {
  switch (condition) {
    case '100%':
      return true;
    case '75%':
      return rng() < 0.75;
    case '50%':
      return rng() < 0.5;
    case '25%':
      return rng() < 0.25;
    case '1:2':
      return barIndex % 2 === 0;
    case '2:2':
      return barIndex % 2 === 1;
    case '1:4':
      return barIndex % 4 === 0;
    case '4:4':
      return barIndex % 4 === 3;
    default:
      return true;
  }
}

export function resolveEffectiveStepParams(
  baseParams: PartParams,
  lock: Partial<PartParams> | null | undefined
): PartParams {
  if (!lock) return baseParams;
  return { ...baseParams, ...lock } as PartParams;
}

export function countStepPLocks(lock: Partial<PartParams> | null | undefined): number {
  if (!lock) return 0;
  return Object.keys(lock).length;
}

export interface ActiveRecGesture {
  trackId: TrackId;
  humorId: HumorId;
  key: string;
  value: number | string;
  expiresAt: number;
  oneShot?: boolean;
}

/**
 * Computes an adaptive automation-capture window (ms) scaled by tempo so discrete
 * switch toggles during REC reliably latch onto the upcoming step even at slow BPMs.
 */
export function computeRecGestureWindowMs(bpm: number, isDiscrete: boolean): number {
  const stepMs = bpmToStepDurationMs(bpm);
  if (isDiscrete) {
    return Math.max(900, Math.min(8000, Math.round(stepMs * 4.2)));
  }
  return Math.max(360, Math.min(2400, Math.round(stepMs * 1.45)));
}

export function registerPatchRecGestures(
  gestures: Map<string, ActiveRecGesture>,
  trackId: TrackId,
  humorId: HumorId,
  patchParams: PartParams,
  nowMs: number,
  windowMs = 2500,
  excludeKeys: readonly string[] = []
): void {
  const expiresAt = nowMs + Math.max(400, windowMs);
  for (const [key, value] of Object.entries(patchParams)) {
    if (excludeKeys.includes(key)) continue;
    gestures.set(`${trackId}:${key}`, {
      trackId,
      humorId,
      key,
      value,
      expiresAt,
      oneShot: true,
    });
  }
}

export function collectActiveGestureLocks(
  gestures: Map<string, ActiveRecGesture>,
  trackId: TrackId,
  humorId: HumorId,
  nowMs: number
): Partial<PartParams> | null {
  let captured: Partial<PartParams> | null = null;
  for (const [mapKey, entry] of gestures.entries()) {
    if (entry.expiresAt < nowMs) {
      gestures.delete(mapKey);
      continue;
    }
    if (entry.trackId === trackId && entry.humorId === humorId) {
      if (!captured) captured = {};
      captured[entry.key] = entry.value;
      if (entry.oneShot) {
        gestures.delete(mapKey);
      }
    }
  }
  return captured;
}

export interface ActiveFmRecNoteGesture {
  trackId: TrackId;
  dialedMidi: number;
  expiresAt: number;
}

export function collectActiveFmRecNote(
  gestures: Map<TrackId, ActiveFmRecNoteGesture>,
  trackId: TrackId,
  nowMs: number
): number | null {
  const entry = gestures.get(trackId);
  if (!entry) return null;
  if (entry.expiresAt < nowMs) {
    gestures.delete(trackId);
    return null;
  }
  return entry.dialedMidi;
}

/**
 * Digitone-inspired FM note commit: records a dialed/played MIDI pitch into the
 * transposable `fmNotes` lane relative to `baseRootPitch` and strips any stale
 * per-step `pLocks.pitch` override so subsequent Root-button transposition
 * shifts the entire recorded melody cleanly.
 */
export function commitRecordedFmStepNote(options: {
  steps: StepGrid;
  fmNotes: FmNoteLanes;
  pLocks: ParameterLockGrid;
  trackId: TrackId;
  stepIndex: number;
  dialedMidi: number;
  baseRootPitch: number;
  activateStep?: boolean;
}): {
  steps: StepGrid;
  fmNotes: FmNoteLanes;
  pLocks: ParameterLockGrid;
  storedNote: number;
} {
  const {
    steps,
    fmNotes,
    pLocks,
    trackId,
    stepIndex,
    dialedMidi,
    baseRootPitch,
    activateStep = false,
  } = options;
  const storedNote = computeStoredFmNoteForTargetMidi(dialedMidi, baseRootPitch);
  if (stepIndex < 0 || stepIndex >= STEP_COUNT) {
    return { steps, fmNotes, pLocks, storedNote };
  }

  let nextNotes = fmNotes;
  if (fmNotes[trackId][stepIndex] !== storedNote) {
    const nextRow = [...fmNotes[trackId]];
    nextRow[stepIndex] = storedNote;
    nextNotes = {
      ...fmNotes,
      [trackId]: nextRow,
    };
  }

  const nextSteps =
    activateStep && !steps[trackId][stepIndex]
      ? toggleStepInGrid(steps, trackId, stepIndex)
      : steps;

  const nextPLocks = removeParamFromStepPLock(pLocks, trackId, stepIndex, 'pitch');

  return {
    steps: nextSteps,
    fmNotes: nextNotes,
    pLocks: nextPLocks,
    storedNote,
  };
}

export function mergeStepPLock(
  pLocks: ParameterLockGrid,
  trackId: TrackId,
  stepIndex: number,
  patch: Partial<PartParams>
): ParameterLockGrid {
  if (stepIndex < 0 || stepIndex >= STEP_COUNT) return pLocks;
  const nextRow = [...pLocks[trackId]];
  nextRow[stepIndex] = { ...(nextRow[stepIndex] ?? {}), ...patch };
  return {
    ...pLocks,
    [trackId]: nextRow,
  };
}

export function removeParamFromStepPLock(
  pLocks: ParameterLockGrid,
  trackId: TrackId,
  stepIndex: number,
  key: string
): ParameterLockGrid {
  if (stepIndex < 0 || stepIndex >= STEP_COUNT) return pLocks;
  const existing = pLocks[trackId][stepIndex];
  if (!existing || !(key in existing)) return pLocks;
  const nextLock = { ...existing };
  delete nextLock[key];
  const nextRow = [...pLocks[trackId]];
  nextRow[stepIndex] = Object.keys(nextLock).length > 0 ? nextLock : null;
  return {
    ...pLocks,
    [trackId]: nextRow,
  };
}

export function clampPartStepCount(count: number): number {
  if (!Number.isFinite(count)) return STEP_COUNT;
  return Math.max(MIN_PART_STEPS, Math.min(MAX_PART_STEPS, Math.round(count)));
}

export function clampRatchetCount(ratchet: number): number {
  if (!Number.isFinite(ratchet)) return 1;
  const rounded = Math.round(ratchet);
  if ((RATCHET_OPTIONS as readonly number[]).includes(rounded)) {
    return rounded;
  }
  let closest: number = RATCHET_OPTIONS[0];
  let bestDiff = Math.abs(rounded - closest);
  for (const opt of RATCHET_OPTIONS) {
    const diff = Math.abs(rounded - opt);
    if (diff < bestDiff) {
      bestDiff = diff;
      closest = opt;
    }
  }
  return closest;
}

export function nextRatchetCount(current: number): number {
  const normalized = clampRatchetCount(current);
  const idx = (RATCHET_OPTIONS as readonly number[]).indexOf(normalized);
  return RATCHET_OPTIONS[(idx + 1) % RATCHET_OPTIONS.length];
}

export function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

/**
 * Two-zone response curve for End-of-Chain FX pots:
 * - Lower 0..30% maps gently to 0..16% effect for fine-tuning subtle groove/warmth.
 * - Upper 30..100% ramps progressively (p=1.45) to 100% full aggressive depth.
 */
export function applySubtleAggressiveCurve(percent: number): number {
  const norm = Math.max(0, Math.min(1, percent / 100));
  if (norm <= 0) return 0;
  if (norm >= 1) return 1;
  if (norm <= 0.3) {
    return (norm / 0.3) * 0.16;
  }
  const upper = (norm - 0.3) / 0.7;
  return 0.16 + Math.pow(upper, 1.45) * 0.84;
}

export function computeDistortionSample(
  x: number,
  drivePercent: number,
  mode: DistortionMode
): number {
  if (!Number.isFinite(x)) return 0;
  if (drivePercent <= 1) return x;
  const shaped = applySubtleAggressiveCurve(drivePercent);
  if (shaped <= 0.005) return x;

  if (mode === 'tape') {
    const k = 1 + shaped * 7.2;
    return Math.tanh(x * k) / Math.tanh(k);
  }
  if (mode === 'fuzz') {
    // Asymmetric hard/soft diode clip (DC-zeroed at x=0)
    const k = 1 + shaped * 19;
    const bias = shaped * 0.14;
    const raw = Math.tanh(x * k + bias) - Math.tanh(bias);
    return Math.max(-0.94, Math.min(0.94, raw));
  }
  if (mode === 'fold') {
    // Classic sinusoidal wavefolder crunch
    const foldGain = 1 + shaped * 4.5;
    return Math.sin(x * foldGain * (Math.PI / 2));
  }
  if (mode === 'shred') {
    // Wild Mode 4: Asymmetric Wave-Shred / Half-Wave Rectifier Tear (zero DC at x=0)
    const pre = x * (1 + shaped * 9.5);
    const posTear =
      pre >= 0
        ? Math.tanh(pre * 1.45) - 0.3 * shaped * Math.sin(pre * Math.PI * 1.6)
        : -Math.tanh(Math.pow(Math.abs(pre), 0.78) * 1.65) +
          0.26 * shaped * Math.sin(pre * Math.PI * 2.4);
    return Math.max(-0.95, Math.min(0.95, posTear));
  }
  if (mode === 'crush') {
    // Wild Mode 5: Gritty Bit-Staircase Quantizer + Harsh Clip Degradation
    const levels = Math.max(2.5, 22 - shaped * 19.2);
    const boosted = Math.max(-1, Math.min(1, x * (1 + shaped * 2.8)));
    const stepped = Math.round(boosted * levels) / levels;
    const gritty = Math.tanh((stepped * 0.82 + boosted * 0.18) * (1 + shaped * 2.4));
    return Math.max(-0.94, Math.min(0.94, gritty));
  }
  // Wild Mode 6 ('chaos'): Phase-coherent Multi-Fold Chebyshev Ring-Overdrive (zero cancellation)
  const gain = 1 + shaped * 5.8;
  const u = x * gain;
  const f1 = Math.sin(u * (Math.PI * 0.58));
  const f2 = Math.sin(f1 * (1.5 + shaped * 2.4) * Math.PI * 0.5);
  const cheb = 3 * f1 - 4 * f1 * f1 * f1;
  const mixed = f2 * (0.68 - shaped * 0.14) + cheb * (0.32 + shaped * 0.14);
  return Math.max(-0.95, Math.min(0.95, Math.tanh(mixed * 1.75)));
}

/**
 * Empirically calibrated per-mode RMS loudness compensation trim applied smoothly after the
 * Bus Drive WaveShaper so all 6 modes (Tape, Fuzz, Fold, Shred, Crush, Chaos) match within
 * ~1 dB RMS across 15%..100% Drive without volume cliffs or jumps.
 */
export function computeDistortionOutputTrim(
  drivePercent: number,
  mode: DistortionMode
): number {
  if (!Number.isFinite(drivePercent) || drivePercent <= 1) return 1.0;
  const shaped = applySubtleAggressiveCurve(drivePercent);
  if (shaped <= 0.005) return 1.0;
  let a = 0.78;
  let p = 0.78;
  switch (mode) {
    case 'tape':
      a = 0.78;
      p = 0.78;
      break;
    case 'fuzz':
      a = 0.76;
      p = 0.36;
      break;
    case 'fold':
      a = 0.44;
      p = 0.18;
      break;
    case 'shred':
      a = 0.72;
      p = 0.28;
      break;
    case 'crush':
      a = 0.76;
      p = 0.96;
      break;
    case 'chaos':
      a = 0.36;
      p = 0.14;
      break;
  }
  const raw = 1 / (1 + a * Math.pow(shaped, p));
  return Number(Math.max(0.45, Math.min(1.0, raw)).toFixed(4));
}

export const MASTER_TONE_MIN_HZ = 800;
export const MASTER_TONE_MAX_HZ = 20000;
export const MASTER_TONE_OPEN_THRESHOLD_HZ = 19800;

export function isMasterToneFilterOpen(hz: number): boolean {
  return Number.isFinite(hz) && hz >= MASTER_TONE_OPEN_THRESHOLD_HZ;
}

/**
 * Logarithmic potentiometer mapping for the End-of-Chain Tone lowpass [800 Hz .. 20 kHz]
 * so bass/mid sweeps feel smooth and the top detent sits wide OPEN.
 */
export function toneHzToKnobNorm(hz: number): number {
  if (!Number.isFinite(hz)) return 1;
  const clamped = Math.max(MASTER_TONE_MIN_HZ, Math.min(MASTER_TONE_MAX_HZ, hz));
  if (isMasterToneFilterOpen(clamped)) return 1;
  const minLog = Math.log(MASTER_TONE_MIN_HZ);
  const maxLog = Math.log(MASTER_TONE_MAX_HZ);
  return Math.max(0, Math.min(1, (Math.log(clamped) - minLog) / (maxLog - minLog)));
}

export function knobNormToToneHz(norm: number): number {
  const clampedNorm = Math.max(0, Math.min(1, norm));
  const minLog = Math.log(MASTER_TONE_MIN_HZ);
  const maxLog = Math.log(MASTER_TONE_MAX_HZ);
  const raw = Math.exp(minLog + clampedNorm * (maxLog - minLog));
  if (raw >= MASTER_TONE_OPEN_THRESHOLD_HZ) {
    return MASTER_TONE_MAX_HZ;
  }
  const inc = raw < 2000 ? 50 : 100;
  return Math.max(
    MASTER_TONE_MIN_HZ,
    Math.min(MASTER_TONE_MAX_HZ, Math.round(raw / inc) * inc)
  );
}

export function computeEffectiveMasterToneFilter(
  hz: number,
  sampleRate: number = 48000
): { frequency: number; q: number; isOpen: boolean } {
  if (isMasterToneFilterOpen(hz)) {
    const safeSampleRate = Number.isFinite(sampleRate) && sampleRate > 0 ? sampleRate : 48000;
    // Flat Butterworth passband (Q = 0.707) pushed safely below Nyquist (~21.4-22 kHz)
    const openFreq = Math.min(22000, Math.max(MASTER_TONE_MAX_HZ, safeSampleRate * 0.485));
    return { frequency: openFreq, q: 0.707, isOpen: true };
  }
  const clamped = Number.isFinite(hz)
    ? Math.max(MASTER_TONE_MIN_HZ, Math.min(MASTER_TONE_MAX_HZ, hz))
    : MASTER_TONE_MAX_HZ;
  return { frequency: clamped, q: 0.7, isOpen: false };
}

export function formatMasterFxValue(def: MasterKnobDefinition, value: number): string {
  if (def.key === 'reverbDecay') {
    return formatLineADecaySec(value);
  }
  if (def.key === 'distTone' && isMasterToneFilterOpen(value)) {
    return 'OPEN';
  }
  if (def.unit === 'dB') {
    const r = Math.round(value);
    return r > 0 ? `+${r} dB` : `${r} dB`;
  }
  if (def.unit === 'Hz' && value >= 1000) {
    return `${(value / 1000).toFixed(1)}k`;
  }
  if (def.unit === ':1') {
    return `${Math.round(value)}:1`;
  }
  return `${Math.round(value)}${def.unit === '%' ? '%' : ` ${def.unit}`}`;
}

export const SIDECHAIN_MAX_DUCK_DB = 14;
export const SIDECHAIN_MIN_GAIN = Number(Math.pow(10, -SIDECHAIN_MAX_DUCK_DB / 20).toFixed(4)); // ~0.1995 (-14 dB)
export const SIDECHAIN_ATTACK_SEC = 0.003; // 3 ms punch-preserving ultra-fast attack
export const SIDECHAIN_MIN_RELEASE_SEC = 0.12; // 120 ms tight groove recovery
export const SIDECHAIN_MAX_RELEASE_SEC = 0.22; // 220 ms musical breathing tail

export function calculateDuckMinGain(scPumpPercent: number): number {
  const clamped = Number.isFinite(scPumpPercent)
    ? Math.max(0, Math.min(100, scPumpPercent))
    : 0;
  if (clamped <= 0.001) return 1.0;
  // Musical perceptual curve: 0% = 0 dB (1.0), 50% ~= -6.3 dB, 100% = -14.0 dB (~0.1995)
  const norm = clamped / 100;
  const duckDb = SIDECHAIN_MAX_DUCK_DB * Math.pow(norm, 1.15);
  return Math.max(SIDECHAIN_MIN_GAIN, Number(Math.pow(10, -duckDb / 20).toFixed(4)));
}

export interface SidechainEnvelopeParams {
  minGain: number;
  maxDuckDb: number;
  attackSec: number;
  attackTcSec: number;
  holdSec: number;
  releaseSec: number;
  releaseTcSec: number;
}

export function computeSidechainEnvelopeParams(
  bpm: number,
  scPumpPercent: number,
  compReleaseMs: number
): SidechainEnvelopeParams {
  const minGain = calculateDuckMinGain(scPumpPercent);
  const maxDuckDb = minGain >= 0.9999 ? 0 : Number((-20 * Math.log10(minGain)).toFixed(2));
  const safeBpm = clampBpm(bpm);
  const beatSec = 60 / safeBpm;
  // Tempo-synced musical release (approx 36% of quarter-note beat) gently trimmed by compReleaseMs,
  // strictly locked inside the commercial 120 ms – 220 ms musical ducking window.
  const releaseBias = Number.isFinite(compReleaseMs)
    ? Math.max(0.82, Math.min(1.18, 0.82 + ((compReleaseMs - 40) / 560) * 0.36))
    : 1.0;
  const tempoTargetSec = beatSec * 0.36 * releaseBias;
  const releaseSec = Number(
    Math.max(SIDECHAIN_MIN_RELEASE_SEC, Math.min(SIDECHAIN_MAX_RELEASE_SEC, tempoTargetSec)).toFixed(4)
  );
  return {
    minGain,
    maxDuckDb,
    attackSec: SIDECHAIN_ATTACK_SEC,
    attackTcSec: SIDECHAIN_ATTACK_SEC,
    holdSec: 0.006,
    releaseSec,
    releaseTcSec: Number((releaseSec / 3.0).toFixed(4)),
  };
}

export interface SidechainDuckSnapshot {
  gain: number;
  depth: number; // 0..1 normalized pump visual intensity
  reductionDb: number; // 0..14 dB instantaneous attenuation
}

export function evaluateSidechainDuck(
  elapsedSec: number,
  env: SidechainEnvelopeParams | null
): SidechainDuckSnapshot {
  if (!env || env.minGain >= 0.999 || !Number.isFinite(elapsedSec) || elapsedSec < 0) {
    return { gain: 1, depth: 0, reductionDb: 0 };
  }
  const attackEnd = env.attackSec;
  const holdEnd = attackEnd + env.holdSec;
  const releaseEnd = holdEnd + env.releaseSec;

  if (elapsedSec >= releaseEnd) {
    return { gain: 1, depth: 0, reductionDb: 0 };
  }

  let gain = 1;
  if (elapsedSec <= attackEnd && attackEnd > 0) {
    const t = elapsedSec / attackEnd;
    gain = Math.pow(env.minGain, t);
  } else if (elapsedSec <= holdEnd) {
    gain = env.minGain;
  } else if (env.releaseSec > 0) {
    const t = (elapsedSec - holdEnd) / env.releaseSec;
    // Exact exponential ramp from minGain -> 1.0
    gain = env.minGain * Math.pow(1 / env.minGain, t);
  }

  const clampedGain = Math.max(env.minGain, Math.min(1, gain));
  const reductionDb = clampedGain >= 0.9999 ? 0 : Math.max(0, -20 * Math.log10(clampedGain));
  const depth = Math.max(0, Math.min(1, reductionDb / SIDECHAIN_MAX_DUCK_DB));
  return {
    gain: clampedGain,
    depth,
    reductionDb: Number(reductionDb.toFixed(2)),
  };
}

export interface EndOfChainMixGains {
  fxReturnGain: number;
  dryBypassGain: number;
  sidechainActive: boolean;
}

export function computeEndOfChainMixGains(bypass: boolean): EndOfChainMixGains {
  return bypass
    ? { fxReturnGain: 0, dryBypassGain: 1, sidechainActive: false }
    : { fxReturnGain: 1, dryBypassGain: 0, sidechainActive: true };
}

export interface PlateReverbMixGains {
  dryGain: number;
  wetGain: number;
  active: boolean;
}

export const PLATE_DELAYS_SEC = [0.0173, 0.0251, 0.0347, 0.0463] as const;
export const PLATE_ALLPASS_FREQS_HZ = [710, 1370, 2630, 4490] as const;
export const PLATE_PAN_POSITIONS = [-0.78, 0.78, -0.34, 0.34] as const;
export const PLATE_MAX_FEEDBACK = 0.78;
// Worst-case Whole Note (1/1 = 4 quarter notes) at MIN_BPM = 3 BPM is 4 * (60 / 3) = 80.0s.
// DelayNode capacity is strictly > ECHO_MAX_DELAY_SEC (82.0s < 180s Web Audio spec ceiling)
// so 1/1 sync NEVER throws RangeError or silently clamps at any valid BPM down to MIN_BPM.
export const ECHO_WHOLE_NOTE_AT_MIN_BPM_SEC = 80.0;
export const ECHO_DELAY_NODE_MAX_SEC = 82.0;
export const ECHO_MAX_DELAY_SEC = ECHO_WHOLE_NOTE_AT_MIN_BPM_SEC;
export const ECHO_MAX_FEEDBACK = 0.84;
export const ECHO_MIN_DECAY_SEC = 0.15;
export const ECHO_MAX_DECAY_SEC = 18.0;

export const REVERB_LOWCUT_MIN_HZ = 20;
export const REVERB_LOWCUT_MAX_HZ = 3000;
export const REVERB_PRE_DELAY_MAX_MS = 250;
export const REVERB_PRE_DELAY_SYNC_MAX_SEC = ECHO_MAX_DELAY_SEC;
// Synced subdivisions in 16th-note step units: 1/32 .. 1/4, 1/4D, 1/2, 1/2D, 1/1 (Whole Note)
export const REVERB_PRE_DELAY_DIVS = [0.5, 2 / 3, 1, 4 / 3, 2, 3, 4, 6, 8, 12, 16] as const;
const REVERB_PRE_DELAY_DIV_LABELS = [
  '1/32',
  '1/16T',
  '1/16',
  '1/8T',
  '1/8',
  '1/8D',
  '1/4',
  '1/4D',
  '1/2',
  '1/2D',
  '1/1',
] as const;

export function clampReverbLowCut(hz: number): number {
  if (!Number.isFinite(hz)) return 660;
  const clamped = Math.max(REVERB_LOWCUT_MIN_HZ, Math.min(REVERB_LOWCUT_MAX_HZ, hz));
  return Math.round(clamped / 10) * 10;
}

export function reverbLowCutToKnobNorm(hz: number): number {
  const clamped = clampReverbLowCut(hz);
  const minLog = Math.log(REVERB_LOWCUT_MIN_HZ);
  const maxLog = Math.log(REVERB_LOWCUT_MAX_HZ);
  return Math.max(0, Math.min(1, (Math.log(clamped) - minLog) / (maxLog - minLog)));
}

export function knobNormToReverbLowCut(norm: number): number {
  const clampedNorm = Math.max(0, Math.min(1, norm));
  const minLog = Math.log(REVERB_LOWCUT_MIN_HZ);
  const maxLog = Math.log(REVERB_LOWCUT_MAX_HZ);
  return clampReverbLowCut(Math.exp(minLog + clampedNorm * (maxLog - minLog)));
}

export function clampReverbPreDelayMs(ms: number): number {
  if (!Number.isFinite(ms)) return 12;
  return Math.max(0, Math.min(REVERB_PRE_DELAY_MAX_MS, Math.round(ms)));
}

export function computeReverbPreDelayDivIndex(div: number): number {
  if (!Number.isFinite(div)) return 4; // 1/8 default
  let bestIdx = 4;
  let bestDiff = Infinity;
  for (let i = 0; i < REVERB_PRE_DELAY_DIVS.length; i++) {
    const diff = Math.abs(REVERB_PRE_DELAY_DIVS[i] - div);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function formatReverbPreDelayDiv(div: number): string {
  const idx = computeReverbPreDelayDivIndex(div);
  if (Number.isFinite(div) && Math.abs(REVERB_PRE_DELAY_DIVS[idx] - div) < 0.02) {
    return REVERB_PRE_DELAY_DIV_LABELS[idx];
  }
  return `${Number((Number.isFinite(div) ? div : 2).toFixed(2))}S`;
}

export function computeReverbPreDelaySec(options: {
  sync: boolean;
  freeMs: number;
  track: QuantizeTarget;
  stepDiv: number;
  bpm: number;
  seqLength: number;
  masterStepCount: number;
  stepCounts: PartStepCounts;
}): number {
  if (!options.sync) {
    return clampReverbPreDelayMs(options.freeMs) / 1000;
  }
  const rawSteps =
    options.track === 'master'
      ? options.masterStepCount
      : options.stepCounts[options.track] ?? STEP_COUNT;
  const effSteps = getEffectiveStepCount(rawSteps, options.seqLength);
  const barDurSec = bpmToBarDurationSec(options.bpm, options.seqLength);
  const stepDurSec = barDurSec / Math.max(1, effSteps);
  const div = Number.isFinite(options.stepDiv) && options.stepDiv > 0 ? options.stepDiv : 2;
  return Math.max(0, Math.min(REVERB_PRE_DELAY_SYNC_MAX_SEC, Number((stepDurSec * div).toFixed(4))));
}

/**
 * Clamps a feedback-loop DelayNode delayTime to Web Audio's 1-render-quantum minimum
 * (128 samples / sampleRate) up to maxSec while guarding against non-finite inputs.
 */
export function clampFeedbackDelaySec(
  seconds: number,
  maxSec: number = ECHO_MAX_DELAY_SEC,
  sampleRate: number = 48000
): number {
  const safeSr = Number.isFinite(sampleRate) && sampleRate >= 8000 ? sampleRate : 48000;
  const minQuantumSec = Math.max(0.001, RESONATOR_RENDER_QUANTUM_SAMPLES / safeSr);
  const safeMax = Number.isFinite(maxSec) && maxSec > minQuantumSec ? maxSec : ECHO_MAX_DELAY_SEC;
  const val = Number.isFinite(seconds) ? seconds : minQuantumSec;
  return Math.max(minQuantumSec, Math.min(safeMax, val));
}

export function resolveReverbPositionInChain(
  busBypass: boolean,
  reverbPosition: 'post' | 'pre'
): 'post' | 'pre' | 'bus-bypassed' {
  if (busBypass) return 'bus-bypassed';
  return reverbPosition === 'pre' ? 'pre' : 'post';
}

export function computePlateSaturationSample(x: number): number {
  // Warm brickwall plate drive so roaring drums/FM crash into harmonics instead of square clipping
  const drive = 1.45;
  return Math.tanh(x * drive) / Math.tanh(drive);
}

export function computeReverbLoopSaturationSample(x: number): number {
  // Soft-knee saturator placed directly inside delay feedback loops with strictly sub-unity small-signal slope (<= 0.94)
  // guaranteeing unconditional stability (loop spectral norm < 0.80 even at 100% Decay)
  if (!Number.isFinite(x)) return 0;
  const drive = 1.25;
  return (0.94 * Math.tanh(x * drive)) / drive;
}

export function computeResonatorLoopSaturationSample(x: number): number {
  // Soft-knee saturator inside per-voice Resonator delay feedback loops with strictly sub-unity small-signal slope
  if (!Number.isFinite(x)) return 0;
  const drive = 1.45;
  return (0.94 * Math.tanh(x * drive)) / drive;
}

/**
 * Early-path gain staging applied upstream immediately after each voice's output envelope
 * and before per-voice Resonator, Channel Fader, and Bus FX:
 * - Anchors Bass Drum forward with punch (0.96) into the active -6 dB Bus Compressor
 * - Pulls Snare (0.83), Hi-Hat (1.02), and FM Synth (1.05) down ~2 dB for cleaner mix pocket
 */
export function computeVoicePreGainTrim(humorId: HumorId): number {
  switch (humorId) {
    case 'kick':
      return 0.96;
    case 'snare':
      return 0.83;
    case 'hihat':
      return 1.02;
    case 'fmsynth':
      return 1.05;
    default:
      return 1.0;
  }
}

/**
 * Upstream transparent soft-ceiling Waveshaper placed right after preTrim and before
 * the Resonator dry/wet split: passes <= 0.80 almost linear, softly rounds peaks into ~0.88.
 */
export function computePreResonatorCeilingSample(x: number): number {
  const drive = 1.15;
  return Math.tanh(x * drive) / drive;
}

export function computePlateReverbMixGains(
  reverbBypass: boolean,
  mixPercent: number
): PlateReverbMixGains {
  if (reverbBypass || !Number.isFinite(mixPercent) || mixPercent <= 0.5) {
    return { dryGain: 1, wetGain: 0, active: false };
  }
  const clamped = Math.max(0, Math.min(100, mixPercent));
  const norm = clamped / 100;
  // True 0..100% crossfade: at 100% mix, dryGain = 0.0 (100% pure wet dual-synced space)
  const dryGain = Number(Math.cos(norm * (Math.PI / 2)).toFixed(4));
  const wetGain = Number((Math.sin(norm * (Math.PI / 2)) * 0.96).toFixed(4));
  return { dryGain, wetGain, active: true };
}

export const REVERB_MIX_CURVE_EXPONENT = 2.2;

/**
 * Nonlinear potentiometer taper for Plate Reverb Mix [0..100%]:
 * dedicates the first half of knob travel to subtle 0..22% settings for easy fine dialing,
 * while ramping smoothly all the way up to 100% pure wet at full turn.
 */
export function reverbMixToKnobNorm(mixPercent: number): number {
  if (!Number.isFinite(mixPercent)) return 0;
  const clamped = Math.max(0, Math.min(100, mixPercent));
  if (clamped <= 0) return 0;
  if (clamped >= 100) return 1;
  return Math.max(0, Math.min(1, Math.pow(clamped / 100, 1 / REVERB_MIX_CURVE_EXPONENT)));
}

export function knobNormToReverbMix(norm: number): number {
  if (!Number.isFinite(norm)) return 0;
  const clampedNorm = Math.max(0, Math.min(1, norm));
  return Math.max(
    0,
    Math.min(100, Math.round(Math.pow(clampedNorm, REVERB_MIX_CURVE_EXPONENT) * 100))
  );
}

export function computePlateFeedbackGain(
  decayPercent: number,
  delaySec: number = 0.0463
): number {
  const norm = Number.isFinite(decayPercent)
    ? Math.max(0, Math.min(100, decayPercent)) / 100
    : 0.48;
  // Smooth exponential taper hard-clamped <= PLATE_MAX_FEEDBACK (0.82) for finite non-oscillating tails
  const taper = (1 - Math.exp(-2.8 * norm)) / (1 - Math.exp(-2.8));
  const delayFactor = 0.97 + 0.03 * Math.max(0, Math.min(1, delaySec / 0.0463));
  const raw = (0.18 + (PLATE_MAX_FEEDBACK - 0.18) * taper) * delayFactor;
  return Number(Math.max(0.15, Math.min(PLATE_MAX_FEEDBACK, raw)).toFixed(5));
}

export function computePlateRt60Sec(decayPercent: number): number {
  const g = computePlateFeedbackGain(decayPercent, 0.0463);
  const rt60 = (-3 * 0.125) / Math.log10(Math.max(0.1, Math.min(PLATE_MAX_FEEDBACK, g)));
  return Number(Math.max(0.25, Math.min(4.8, rt60)).toFixed(2));
}

export function formatPlateRt60(decayPercent: number): string {
  const rt60 = computePlateRt60Sec(decayPercent);
  return rt60 < 10 ? `${rt60.toFixed(1)}s` : `${Math.round(rt60)}s`;
}

export function computePlateInputTrim(decayPercent: number): number {
  const g = computePlateFeedbackGain(decayPercent, 0.0463);
  const steadyEnergyNorm = Math.sqrt(Math.max(0.12, 1 - g * g));
  const refG = computePlateFeedbackGain(48, 0.0463);
  const refEnergyNorm = Math.sqrt(Math.max(0.12, 1 - refG * refG));
  const raw = Math.min(1.15, Math.max(0.55, steadyEnergyNorm / refEnergyNorm));
  return Number((0.68 * raw).toFixed(4));
}

export function computeLineADecaySec(decayPercent: number): number {
  const norm = Number.isFinite(decayPercent)
    ? Math.max(0, Math.min(100, decayPercent)) / 100
    : 0.48;
  // Calibrated exponential curve: 0% -> 0.15s, 48% default -> ~2.30s, 100% -> 30.0s
  const ratio = ECHO_MAX_DECAY_SEC / ECHO_MIN_DECAY_SEC;
  const sec = ECHO_MIN_DECAY_SEC * Math.pow(ratio, Math.pow(norm, 0.9034));
  return Number(Math.max(ECHO_MIN_DECAY_SEC, Math.min(ECHO_MAX_DECAY_SEC, sec)).toFixed(2));
}

export function formatLineADecaySec(decayPercent: number): string {
  const sec = computeLineADecaySec(decayPercent);
  return `${sec.toFixed(1)}s`;
}

export interface EchoDelayParams {
  inputTrim: number;
  tapGain: number;
  feedbackGain: number;
  dampHz: number;
  decaySec: number;
}

/**
 * Line A: Rhythmic Echo / Slap Tap parameters calibrated for lush, stable tails with ZERO
 * runaway self-oscillation at 100% Decay:
 * - Delay-time-dependent ceiling caps short slap delays (< 120ms) <= 0.72..0.84 to prevent resonant comb howl
 * - Progressive high-frequency loop damping (6200 Hz -> 2600 Hz) tames metallic ring at high decay
 * - Energy-normalized inputTrim keeps perceived loudness smooth across 0%..100% Decay
 */
export function computeEchoDelayParams(
  decayPercent: number,
  delaySec: number = 0.25
): EchoDelayParams {
  const norm = Number.isFinite(decayPercent)
    ? Math.max(0, Math.min(100, decayPercent)) / 100
    : 0.48;
  const decaySec = computeLineADecaySec(decayPercent);
  const safeDelaySec = Math.max(
    0.012,
    Math.min(ECHO_MAX_DELAY_SEC, Number.isFinite(delaySec) ? delaySec : 0.25)
  );
  // Short slapback delays build resonant peaks faster; taper max loop gain smoothly below 120 ms
  const shortDelayFactor = Math.min(1, safeDelaySec / 0.12);
  const dynamicFbCeiling = Math.min(ECHO_MAX_FEEDBACK, 0.70 + 0.14 * shortDelayFactor);
  const rawTargetFb = Math.pow(10, (-3 * safeDelaySec) / decaySec);
  const feedbackGain = Number(
    Math.max(0.08, Math.min(dynamicFbCeiling, rawTargetFb)).toFixed(4)
  );
  const energyTrim = Math.sqrt(Math.max(0.28, 1 - feedbackGain * feedbackGain));
  const inputTrim = Number(Math.max(0.36, Math.min(0.70, 0.72 * energyTrim)).toFixed(4));
  return {
    inputTrim,
    tapGain: Number((0.46 + 0.18 * norm).toFixed(4)),
    feedbackGain,
    dampHz: Math.round(6200 - 3600 * Math.pow(norm, 1.1)),
    decaySec,
  };
}

export interface LineBReverbParams {
  inputTrim: number;
  feedbackGain: number;
  tapGain: number;
  dampHz: number;
}

/**
 * Line B: Diffuse Plate Reverb / Polyrhythmic Diffusion parameters (hard-clamped <= PLATE_MAX_FEEDBACK = 0.78)
 * with dynamic high-frequency loop damping and energy-normalized input trim to prevent self-oscillation.
 */
export function computeLineBReverbParams(decayPercent: number): LineBReverbParams {
  const norm = Number.isFinite(decayPercent)
    ? Math.max(0, Math.min(100, decayPercent)) / 100
    : 0.48;
  const feedbackGain = Math.min(PLATE_MAX_FEEDBACK, computePlateFeedbackGain(decayPercent, 0.0463));
  const energyTrim = Math.sqrt(Math.max(0.34, 1 - feedbackGain * feedbackGain));
  const inputTrim = Number(Math.max(0.38, Math.min(0.66, 0.68 * energyTrim)).toFixed(4));
  return {
    inputTrim,
    feedbackGain,
    tapGain: Number((0.48 + 0.20 * norm).toFixed(4)),
    dampHz: Math.round(6800 - 4000 * Math.pow(norm, 1.15)),
  };
}

export const RESONATOR_PARAM_TC_SEC = 0.015;
export const RESONATOR_GLOBAL_MAX_FEEDBACK = 0.88;
export const RESONATOR_FM_MAX_FEEDBACK = 0.84;
export const RESONATOR_INPUT_TRIM = 0.62;
export const RESONATOR_FM_INPUT_TRIM = 0.44;
export const RESONATOR_MAX_DELAY_SEC = 0.05;
export const RESONATOR_MIN_DELAY_SEC = 0.0001;
export const RESONATOR_RENDER_QUANTUM_SAMPLES = 128;

export const RESONATOR_TRACK_MODES: readonly ResonatorKeyTrackMode[] = [
  '1:1',
  'octUp',
  'octDown',
  'off',
];

export const FM_RES_KEY_TRACK_MODES: readonly FmResKeyTrackMode[] = RESONATOR_TRACK_MODES;

export function nextFmResKeyTrackMode(current: string | undefined): ResonatorKeyTrackMode {
  const idx = RESONATOR_TRACK_MODES.indexOf(current as ResonatorKeyTrackMode);
  if (idx < 0) return '1:1';
  return RESONATOR_TRACK_MODES[(idx + 1) % RESONATOR_TRACK_MODES.length];
}

export function getFmResKeyTrackLabel(mode: string | undefined): string {
  switch (mode) {
    case '1:1':
      return '1:1';
    case 'octUp':
      return '+1 OCT';
    case 'octDown':
      return '-1 OCT';
    case 'fifthUp':
      return '+5TH';
    case 'off':
      return 'FIXED';
    default:
      return '1:1';
  }
}

export function getFmResKeyTrackMultiplier(mode: string | undefined): number {
  switch (mode) {
    case '1:1':
      return 1;
    case 'octUp':
      return 2;
    case 'octDown':
      return 0.5;
    case 'fifthUp':
      return 1.5;
    default:
      return 1;
  }
}

export function clampResonatorDetuneSemitones(st: number | undefined): number {
  if (!Number.isFinite(st)) return 0;
  const clamped = Math.max(
    RESONATOR_DETUNE_KNOB.min,
    Math.min(RESONATOR_DETUNE_KNOB.max, Number(st))
  );
  return Math.round(clamped * 2) / 2;
}

export function computeVoiceResonatorBaseFreqHz(
  humorId: HumorId,
  params: PartParams,
  sampleRate: number = 48000,
  instabShift: number = 0
): number {
  const safeSampleRate = Number.isFinite(sampleRate) && sampleRate >= 8000 ? sampleRate : 48000;
  const { freqScale } = computeOctaveFreqScale(Number(params.octave ?? 0), instabShift);

  switch (humorId) {
    case 'kick': {
      const env = computeBassDrumPitchEnvelope(params, instabShift, safeSampleRate);
      return clampVoiceFrequencyHz(env.baseHz, safeSampleRate, 20);
    }
    case 'snare': {
      const rawPitch = Number(params.pitch ?? 190);
      const pitchHz = Number.isFinite(rawPitch) ? Math.max(100, Math.min(420, rawPitch)) : 190;
      return clampVoiceFrequencyHz(pitchHz * freqScale, safeSampleRate, 20);
    }
    case 'hihat': {
      const rawPitch = Number(params.pitch ?? 106);
      const pitchPct = Number.isFinite(rawPitch) ? Math.max(50, Math.min(200, rawPitch)) : 106;
      // A440-referenced metallic fundamental scaled by Hi-Hat Pitch % and Octave
      return clampVoiceFrequencyHz(440 * (pitchPct / 100) * freqScale, safeSampleRate, 20);
    }
    case 'fmsynth':
    default: {
      const rawPitch = Number(params.pitch ?? 48);
      const midi = Number.isFinite(rawPitch) ? rawPitch : 48;
      return clampVoiceFrequencyHz(midiToFreq(midi) * freqScale, safeSampleRate, 20);
    }
  }
}

export function logFreqToKnobNorm(hz: number, minHz: number, maxHz: number): number {
  if (!Number.isFinite(hz) || maxHz <= minHz || minHz <= 0) return 0;
  const clamped = Math.max(minHz, Math.min(maxHz, hz));
  return Math.max(0, Math.min(1, Math.log(clamped / minHz) / Math.log(maxHz / minHz)));
}

export function knobNormToLogFreq(norm: number, minHz: number, maxHz: number): number {
  if (!Number.isFinite(norm) || maxHz <= minHz || minHz <= 0) return minHz;
  const clamped = Math.max(0, Math.min(1, norm));
  return minHz * Math.pow(maxHz / minHz, clamped);
}

export interface VoiceResonatorTargets {
  active: boolean;
  dryGain: number;
  wetGain: number;
  wetInputGain: number;
  delayTimeSec: number;
  feedbackGain: number;
  dampingHz: number;
  effectiveTuneHz: number;
}

/**
 * Pure DSP parameter resolver for the unified per-voice native Web Audio Harmonic Partial Resonator
 * (`wetInput -> DelayNode(0.05) -> dcBlocker -> BiquadFilterNode(lowpass) -> loopShaper -> feedbackGain -> DelayNode`).
 * Supports all 4 pitch tracking modes across every instrument (`1:1`, `+1 OCT`, `-1 OCT`, `FIXED`) with
 * A440-octave fixed defaults (`55 / 220 / 880 / 220 Hz`), musical semitone detune (`resDetune` ±12 st) in
 * tracked modes, strict sub-unity feedback, 128-sample delay floor with exact octave folding, and true 0% Mix bypass.
 */
export function computeVoiceResonatorTargets(
  humorId: HumorId,
  params: PartParams,
  noteFreqHz?: number,
  sampleRate: number = 48000,
  instabShift: number = 0
): VoiceResonatorTargets {
  const resDef = RESONATOR_DEFINITIONS[humorId];
  const rawMix = Number(params.resMix ?? resDef.mixKnob.defaultValue);
  const mixPercent = Number.isFinite(rawMix) ? Math.max(0, Math.min(100, rawMix)) : 0;

  const rawDecay = Number(params.resDecay ?? resDef.decayKnob.defaultValue);
  const voiceCap =
    humorId === 'fmsynth'
      ? Math.min(RESONATOR_FM_MAX_FEEDBACK, resDef.maxFeedback)
      : resDef.maxFeedback;
  const voiceMaxFb = Math.min(RESONATOR_GLOBAL_MAX_FEEDBACK, voiceCap);
  const clampedDecay = Number.isFinite(rawDecay)
    ? Math.max(0, Math.min(voiceMaxFb, rawDecay))
    : Math.min(voiceMaxFb, resDef.decayKnob.defaultValue);
  const decayNorm = voiceMaxFb > 0 ? clampedDecay / voiceMaxFb : 0;
  const expScale = 3.2;
  const expTaper =
    decayNorm <= 0
      ? 0
      : (1 - Math.exp(-expScale * decayNorm)) / (1 - Math.exp(-expScale));
  const taperedFeedback = Number(
    Math.min(voiceMaxFb, voiceMaxFb * expTaper).toFixed(4)
  );

  const safeSampleRate = Number.isFinite(sampleRate) && sampleRate >= 8000 ? sampleRate : 48000;
  const rawTune = Number(params.resTune ?? resDef.tuneKnob.defaultValue);
  const manualTuneHz = Number.isFinite(rawTune)
    ? Math.max(resDef.tuneKnob.min, Math.min(resDef.tuneKnob.max, rawTune))
    : resDef.tuneKnob.defaultValue;

  const keyTrack = String(params.resKeyTrack ?? '1:1');
  let effectiveTuneHz: number;
  if (keyTrack === 'off') {
    // FIXED mode locks squarely to the exact A440-octave Hz dial regardless of note/octave pitch
    effectiveTuneHz = clampVoiceFrequencyHz(manualTuneHz, safeSampleRate, 20);
  } else {
    const baseFreq =
      noteFreqHz !== undefined && Number.isFinite(noteFreqHz) && noteFreqHz > 0
        ? noteFreqHz
        : computeVoiceResonatorBaseFreqHz(humorId, params, safeSampleRate, instabShift);
    const detuneSt = clampResonatorDetuneSemitones(Number(params.resDetune ?? 0));
    const detuneScale = detuneSt === 0 ? 1 : Math.pow(2, detuneSt / 12);
    const trackedHz = baseFreq * getFmResKeyTrackMultiplier(keyTrack) * detuneScale;
    effectiveTuneHz = clampVoiceFrequencyHz(
      Math.min(10000, trackedHz),
      safeSampleRate,
      20
    );
  }

  const minQuantumDelaySec = RESONATOR_RENDER_QUANTUM_SAMPLES / safeSampleRate;
  const delayFloorSec = Math.max(RESONATOR_MIN_DELAY_SEC, minQuantumDelaySec);
  let delayTimeSec = 1 / Math.max(20, effectiveTuneHz);
  while (delayTimeSec < delayFloorSec && delayTimeSec * 2 <= RESONATOR_MAX_DELAY_SEC) {
    delayTimeSec *= 2;
  }
  delayTimeSec = Math.max(delayFloorSec, Math.min(RESONATOR_MAX_DELAY_SEC, delayTimeSec));

  const dampingHz =
    humorId === 'fmsynth'
      ? Math.round(Math.max(1050, Math.min(4200, effectiveTuneHz * 3.6 + 700)))
      : Math.round(clampVoiceFrequencyHz(resDef.dampingHz, safeSampleRate, 120));

  if (mixPercent <= 0.001) {
    return {
      active: false,
      dryGain: 1,
      wetGain: 0,
      wetInputGain: 0,
      delayTimeSec,
      feedbackGain: 0,
      dampingHz,
      effectiveTuneHz,
    };
  }

  const m = mixPercent / 100;
  const dryGain = m >= 0.999 ? 0 : Math.cos(m * Math.PI * 0.5);
  const wetGain = Math.sin(m * Math.PI * 0.5);
  const wetInputGain = humorId === 'fmsynth' ? RESONATOR_FM_INPUT_TRIM : RESONATOR_INPUT_TRIM;

  return {
    active: true,
    dryGain,
    wetGain,
    wetInputGain,
    delayTimeSec,
    feedbackGain: taperedFeedback,
    dampingHz,
    effectiveTuneHz,
  };
}

export function computeTapTempoBpm(
  prevTimestampsMs: readonly number[],
  nowMs: number,
  maxGapMs: number = 3000
): { bpm: number | null; timestamps: number[] } {
  const validPrev =
    prevTimestampsMs.length > 0 && nowMs - prevTimestampsMs[prevTimestampsMs.length - 1] <= maxGapMs
      ? prevTimestampsMs
      : [];
  const nextTimestamps = [...validPrev, nowMs].slice(-6);
  if (nextTimestamps.length < 2) {
    return { bpm: null, timestamps: nextTimestamps };
  }
  const totalSpan = nextTimestamps[nextTimestamps.length - 1] - nextTimestamps[0];
  const intervals = nextTimestamps.length - 1;
  const avgMs = totalSpan / intervals;
  if (!Number.isFinite(avgMs) || avgMs <= 0) {
    return { bpm: null, timestamps: nextTimestamps };
  }
  return {
    bpm: clampBpm(60000 / avgMs),
    timestamps: nextTimestamps,
  };
}

export const MIN_BPM = 3;
export const MAX_BPM = 333;
export const MIN_SWING = -50;
export const MAX_SWING = 50;
export const SWING_FINE_KNEE = 12;
export const SWING_FINE_DIAL_FRAC = 0.56;

/**
 * Maps a swing value in [-50, +50] to normalized potentiometer position [0, 1],
 * giving the lower +/-12% pocket 56% of total dial travel for fine groove dialing.
 */
export function swingToKnobNorm(swing: number): number {
  const s = clampSwing(swing);
  const abs = Math.abs(s);
  const sign = s < 0 ? -1 : 1;
  let t: number;
  if (abs <= SWING_FINE_KNEE) {
    t = (abs / SWING_FINE_KNEE) * SWING_FINE_DIAL_FRAC;
  } else {
    const outer = (abs - SWING_FINE_KNEE) / (MAX_SWING - SWING_FINE_KNEE);
    t = SWING_FINE_DIAL_FRAC + Math.pow(outer, 1 / 1.25) * (1 - SWING_FINE_DIAL_FRAC);
  }
  return Math.max(0, Math.min(1, (sign * t + 1) / 2));
}

/**
 * Inverse potentiometer taper: maps normalized dial position [0, 1] back to integer swing in [-50, +50].
 */
export function knobNormToSwing(norm: number): number {
  const clampedNorm = Math.max(0, Math.min(1, norm));
  const t = clampedNorm * 2 - 1;
  const absT = Math.abs(t);
  const sign = t < 0 ? -1 : 1;
  let absVal: number;
  if (absT <= SWING_FINE_DIAL_FRAC) {
    absVal = (absT / SWING_FINE_DIAL_FRAC) * SWING_FINE_KNEE;
  } else {
    const outer = (absT - SWING_FINE_DIAL_FRAC) / (1 - SWING_FINE_DIAL_FRAC);
    absVal = SWING_FINE_KNEE + Math.pow(outer, 1.25) * (MAX_SWING - SWING_FINE_KNEE);
  }
  return clampSwing(sign * absVal);
}

export const DEFAULT_FM_NOTE = 48; // Neutral C3 root (zero preset melody transpose)
export const MIN_FM_MIDI = 24;
export const MAX_FM_MIDI = 127;
export const MIN_KEYBOARD_MIDI = 12; // C0
export const MAX_KEYBOARD_MIDI = 120; // C9 (C8..C9 top octave view)

export function createDefaultFmNoteRow(): number[] {
  return Array(STEP_COUNT).fill(DEFAULT_FM_NOTE);
}

export function createDefaultFmNoteLanes(): FmNoteLanes {
  return {
    track1: createDefaultFmNoteRow(),
    track2: createDefaultFmNoteRow(),
    track3: createDefaultFmNoteRow(),
    track4: createDefaultFmNoteRow(),
  };
}

export function clearPartFmNotes(fmNotes: FmNoteLanes, partId: TrackId): FmNoteLanes {
  return {
    ...fmNotes,
    [partId]: createDefaultFmNoteRow(),
  };
}

export function resolveEffectiveFmMidi(stepMidiNote: number | undefined, rootPitch: number): number {
  const effective =
    stepMidiNote !== undefined ? stepMidiNote + (rootPitch - DEFAULT_FM_NOTE) : rootPitch;
  return Math.max(MIN_FM_MIDI, Math.min(MAX_FM_MIDI, Math.round(effective)));
}

export function computeStoredFmNoteForTargetMidi(targetMidi: number, rootPitch: number): number {
  const stored = targetMidi - (rootPitch - DEFAULT_FM_NOTE);
  return Math.max(MIN_FM_MIDI, Math.min(MAX_FM_MIDI, Math.round(stored)));
}

export function createDefaultMasterSteps(): boolean[] {
  return Array(STEP_COUNT).fill(true);
}

export function createDefaultQuantizeLevels(): QuantizeLevels {
  return { ...DEFAULT_QUANTIZE_LEVELS };
}

export function clampQuantizePercent(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(MIN_QUANTIZE_PERCENT, Math.min(MAX_QUANTIZE_PERCENT, Math.round(val)));
}

export function isTrackQuantizeEnabled(val: number): boolean {
  return Number.isFinite(val) && val > 0;
}

export function normalizeBinaryQuantize(val: number): 0 | 100 {
  return isTrackQuantizeEnabled(val) ? 100 : 0;
}

export function toggleBinaryQuantize(current: number): 0 | 100 {
  return isTrackQuantizeEnabled(current) ? 0 : 100;
}

export function toggleMasterStep(steps: boolean[], stepIndex: number): boolean[] {
  if (stepIndex < 0 || stepIndex >= STEP_COUNT) return steps;
  const next = [...steps];
  next[stepIndex] = !next[stepIndex];
  return next;
}

export function createDefaultTrackSwings(): TrackSwings {
  return {
    track1: 0,
    track2: 0,
    track3: 0,
    track4: 0,
  };
}

export const DEFAULT_BPM = 127;

export function createInitialSequencerState(): SequencerState {
  return {
    bpm: DEFAULT_BPM,
    swing: 0,
    trackSwings: createDefaultTrackSwings(),
    masterVolume: 80,
    mixerLevels: createDefaultMixerLevels(),
    mixerPans: createDefaultMixerPans(),
    selectedPart: 'track1',
    trackHumors: { ...DEFAULT_TRACK_HUMORS },
    masterTarget: 'master',
    scaleRoot: 0,
    seqLength: STEP_COUNT,
    masterStepCount: STEP_COUNT,
    masterSteps: createDefaultMasterSteps(),
    quantizeGrid: DEFAULT_QUANTIZE_GRID,
    quantize: createDefaultQuantizeLevels(),
    steps: createEmptySteps(),
    stepCounts: createDefaultStepCounts(),
    stepMultipliers: createDefaultStepMultipliers(),
    stepMultiplierLabels: createDefaultStepMultiplierLabels(),
    ratchets: createEmptyRatchets(),
    conditions: createEmptyConditions(),
    pLocks: createEmptyPLocks(),
    fmNotes: createDefaultFmNoteLanes(),
    muted: {
      track1: false,
      track2: false,
      track3: false,
      track4: false,
    },
    soloed: {
      track1: false,
      track2: false,
      track3: false,
      track4: false,
    },
    params: createDefaultTrackParams(),
    masterFx: { ...DEFAULT_MASTER_FX },
  };
}

export function clampGlideTimeMs(ms: number): number {
  if (!Number.isFinite(ms)) return 0;
  return Math.max(MIN_GLIDE_MS, Math.min(MAX_GLIDE_MS, Math.round(ms)));
}

export function computeInstantaneousGlideFreq(
  startFreq: number,
  targetFreq: number,
  startTime: number,
  glideSec: number,
  queryTime: number
): number {
  if (glideSec <= 0.0005 || queryTime >= startTime + glideSec || startFreq <= 0) {
    return targetFreq;
  }
  if (queryTime <= startTime) {
    return startFreq;
  }
  const u = (queryTime - startTime) / glideSec;
  return startFreq * Math.pow(targetFreq / startFreq, u);
}

export function getCarrierShortTag(wave: FmCarrierWave | string): string {
  switch (wave) {
    case 'sine':
      return 'SN';
    case 'triangle':
      return 'TR';
    case 'sawtooth':
      return 'SW';
    case 'square':
      return 'SQ';
    case 'supersaw':
      return 'SS';
    default:
      return 'FM';
  }
}

const FM_MOD_WAVES: readonly FmModWave[] = ['sine', 'triangle', 'sawtooth'];

export function nextFmModWave(current: FmModWave | string): FmModWave {
  const idx = FM_MOD_WAVES.indexOf(current as FmModWave);
  return FM_MOD_WAVES[(idx + 1) % FM_MOD_WAVES.length];
}

export function getFmModWaveShortLabel(wave: FmModWave | string): string {
  switch (wave) {
    case 'triangle':
      return 'TRI';
    case 'sawtooth':
      return 'SAW';
    default:
      return 'SIN';
  }
}

/**
 * Digitone-inspired gentle keyboard scaling for FM index so bass stays rich
 * while upper-octave notes avoid excessive aliasing & digital mud.
 */
export function computeFmKeyScaleFactor(carrierFreqHz: number): number {
  if (carrierFreqHz <= 260) return 1.0;
  const ratio = 260 / carrierFreqHz;
  return Math.max(0.45, Math.min(1.0, 0.45 + 0.55 * ratio));
}

export function clampBpm(bpm: number): number {
  if (!Number.isFinite(bpm)) return DEFAULT_BPM;
  return Math.max(MIN_BPM, Math.min(MAX_BPM, Math.round(bpm)));
}

export function clampSwing(swing: number): number {
  if (!Number.isFinite(swing)) return 0;
  return Math.max(MIN_SWING, Math.min(MAX_SWING, Math.round(swing)));
}

export function resolveEffectiveTrackSwing(
  globalSwing: number,
  trackSwingOffset: number = 0
): number {
  return clampSwing(globalSwing + trackSwingOffset);
}

export function formatSwingValue(swing: number): string {
  const s = clampSwing(swing);
  return s > 0 ? `+${s}%` : `${s}%`;
}

export function bpmToStepDurationMs(bpm: number): number {
  const safeBpm = clampBpm(bpm);
  // 16th note duration = (60 / bpm) / 4 seconds
  return (60000 / safeBpm) / 4;
}

export function getEffectiveStepCount(
  trackSteps: number,
  seqLength: number = STEP_COUNT
): number {
  return Math.min(clampPartStepCount(trackSteps), clampPartStepCount(seqLength));
}

export function bpmToBarDurationSec(bpm: number, seqLength: number = STEP_COUNT): number {
  // Default 16 steps = 1 four-beat bar; shortening seqLength (e.g. 13) shortens the bar loop length cleanly
  return (clampPartStepCount(seqLength) * bpmToStepDurationMs(bpm)) / 1000;
}

export function partStepDurationSec(
  bpm: number,
  partStepCount: number,
  seqLength: number = STEP_COUNT
): number {
  const n = getEffectiveStepCount(partStepCount, seqLength);
  return bpmToBarDurationSec(bpm, seqLength) / n;
}

/**
 * Continuous piecewise-linear bar-phase groove warp across eighth-note cells (seqLength / 2).
 * Anchors downbeats & 8th-notes at 0 offset so N=8, N=12 beats, and N=16 even steps stay
 * phase-locked across all polyrhythmic divisions, while swinging offbeat phases
 * (and cleanly preserving any trailing odd 16th when seqLength is odd, e.g. 13 steps).
 */
export function warpBarPhase(
  barPhase: number,
  swingPercent: number,
  seqLength: number = STEP_COUNT
): number {
  if (barPhase <= 0) return 0;
  if (barPhase >= 1) return 1;

  const s = clampSwing(swingPercent) / 100;
  if (s === 0) return barPhase;

  const cells = clampPartStepCount(seqLength) / 2;
  if (cells <= 0.5) return barPhase;

  const scaled = barPhase * cells;
  const maxCellIdx = Math.max(0, Math.ceil(cells) - 1);
  const cell = Math.min(maxCellIdx, Math.floor(scaled));
  const cellSpan = Math.min(1, cells - cell);
  if (cellSpan < 0.999) {
    // Trailing odd 16th-note at end of an odd-length loop (e.g. step 13 of 13) stays linear to the boundary
    return barPhase;
  }
  const u = scaled - cell;

  const warpedU =
    u <= 0.5 ? u * (1 + s) : 0.5 * (1 + s) + (u - 0.5) * (1 - s);

  return (cell + warpedU) / cells;
}

export function calculateSwingDelayMs(
  stepIndex: number,
  stepDurationMs: number,
  swingPercent: number
): number {
  const clampedSwing = clampSwing(swingPercent);
  if (stepIndex % 2 === 1) {
    // Negative swing anticipates odd steps (down to -50%), positive delays up to +50% (triplet pocket)
    return (clampedSwing / 100) * stepDurationMs;
  }
  return 0;
}

export function calculatePolyrhythmSwingOffsetSec(
  stepIndex: number,
  partStepCount: number,
  bpm: number,
  swingPercent: number,
  seqLength: number = STEP_COUNT
): number {
  const n = getEffectiveStepCount(partStepCount, seqLength);
  if (n <= 1) return 0;
  const nominalPhase = stepIndex / n;
  const warpedPhase = warpBarPhase(nominalPhase, swingPercent, seqLength);
  return (warpedPhase - nominalPhase) * bpmToBarDurationSec(bpm, seqLength);
}

export function calculatePartStepHitTimeSec(
  barOriginSec: number,
  barIndex: number,
  stepIndex: number,
  partStepCount: number,
  bpm: number,
  swingPercent: number,
  seqLength: number = STEP_COUNT
): number {
  const n = getEffectiveStepCount(partStepCount, seqLength);
  const barDurSec = bpmToBarDurationSec(bpm, seqLength);
  const warpedPhase = warpBarPhase(stepIndex / n, swingPercent, seqLength);
  return barOriginSec + (barIndex + warpedPhase) * barDurSec;
}

export function calculateMultiplierStepHitTimeSec(
  barOriginSec: number,
  cycleStartBar: number,
  cycleStepIndex: number,
  partStepCount: number,
  multiplier: number,
  bpm: number,
  swingPercent: number,
  seqLength: number = STEP_COUNT
): number {
  const m = clampStepMultiplier(multiplier);
  const n = getEffectiveStepCount(partStepCount, seqLength);
  const barDurSec = bpmToBarDurationSec(bpm, seqLength);
  const barOffset = (Math.max(0, cycleStepIndex) / n) * m;
  const wholeBar = Math.floor(barOffset + 1e-9);
  const subBarPhase = Math.max(0, Math.min(1, barOffset - wholeBar));
  const warpedBarOffset = wholeBar + warpBarPhase(subBarPhase, swingPercent, seqLength);
  return barOriginSec + (cycleStartBar + warpedBarOffset) * barDurSec;
}

export function calculateRatchetSubHitTimesSec(
  hitTimeSec: number,
  stepIndex: number,
  partStepCount: number,
  bpm: number,
  swingPercent: number,
  ratchetCount: number,
  seqLength: number = STEP_COUNT
): number[] {
  const count = clampRatchetCount(ratchetCount);
  if (count <= 1) return [hitTimeSec];

  const n = getEffectiveStepCount(partStepCount, seqLength);
  const barDurSec = bpmToBarDurationSec(bpm, seqLength);
  const startPhase = warpBarPhase(stepIndex / n, swingPercent, seqLength);
  const endPhase = warpBarPhase((stepIndex + 1) / n, swingPercent, seqLength);
  const gapToNextStepSec = (endPhase - startPhase) * barDurSec;

  // Keep burst comfortably inside the exact swung step pocket
  const spanSec = Math.max(0.014, gapToNextStepSec);
  return Array.from({ length: count }, (_, i) => hitTimeSec + (i / count) * spanSec);
}

export function alignPartStepToBarPhase(
  barPhase: number,
  newStepCount: number
): { barIndex: number; stepIndex: number } {
  const n = clampPartStepCount(newStepCount);
  const safePhase = Number.isFinite(barPhase) ? Math.max(0, barPhase) : 0;
  const globalStep = Math.ceil(safePhase * n - 1e-9);
  return {
    barIndex: Math.floor(globalStep / n),
    stepIndex: globalStep % n,
  };
}

/**
 * Re-aligns a track cursor after a live step-division (Div 1..16) change using
 * the furthest already-scheduled nominal timestamp (`max(currentTime, lastRawScheduledSec + eps)`)
 * so steps inside the lookahead window are never double-triggered or dropped.
 */
export function realignCursorAfterHorizon(
  currentTimeSec: number,
  lastRawScheduledSec: number,
  barOriginSec: number,
  barDurSec: number,
  newStepCount: number,
  swingPercent: number = 0,
  seqLength: number = STEP_COUNT
): { barIndex: number; stepIndex: number } {
  const safeBarDur = Math.max(0.05, Number.isFinite(barDurSec) ? barDurSec : 2.0);
  const n = clampPartStepCount(newStepCount);
  const clampedSwing = clampSwing(swingPercent);
  const horizonAnchor = Number.isFinite(lastRawScheduledSec)
    ? Math.max(currentTimeSec, lastRawScheduledSec + 0.0005)
    : currentTimeSec;
  const barPhase = Math.max(0, (horizonAnchor - barOriginSec) / safeBarDur);
  const aligned = alignPartStepToBarPhase(barPhase, n);

  // When negative swing anticipates an odd step before its unswung phase, advance past any
  // swung step that already lies strictly behind horizonAnchor (prevents late-step spin on clock jump)
  if (clampedSwing !== 0) {
    let barIndex = aligned.barIndex;
    let stepIndex = aligned.stepIndex;
    for (let guard = 0; guard < n + 2; guard++) {
      const warpedPhase = warpBarPhase(stepIndex / n, clampedSwing, seqLength);
      const hitSec = barOriginSec + (barIndex + warpedPhase) * safeBarDur;
      if (hitSec >= horizonAnchor - 1e-4) {
        return { barIndex, stepIndex };
      }
      stepIndex += 1;
      if (stepIndex >= n) {
        stepIndex = 0;
        barIndex += 1;
      }
    }
    return { barIndex, stepIndex };
  }

  return aligned;
}

/**
 * Re-aligns a multi-cycle track cursor after a live Div (1..16) edit or clock wake-up,
 * preserving bar-boundary phase lock across fractional/integer step multipliers and swing.
 */
export function realignMultiplierCursorAfterHorizon(
  currentTimeSec: number,
  lastRawScheduledSec: number,
  barOriginSec: number,
  barDurSec: number,
  cycleStartBar: number,
  multiplier: number,
  newStepCount: number,
  seqLength: number = STEP_COUNT,
  swingPercent: number = 0
): { cycleStartBar: number; cycleStepIndex: number; stepIndex: number; wrappedCycle: boolean } {
  const m = clampStepMultiplier(multiplier);
  const n = getEffectiveStepCount(newStepCount, seqLength);
  const cycleBars = getMultiplierCycleBars(m);
  const eventCount = getMultiplierCycleEventCount(n, m, seqLength);
  const safeBarDur = Math.max(0.05, Number.isFinite(barDurSec) ? barDurSec : 2.0);
  const clampedSwing = clampSwing(swingPercent);
  const horizonAnchor = Number.isFinite(lastRawScheduledSec)
    ? Math.max(currentTimeSec, lastRawScheduledSec + 0.0005)
    : currentTimeSec;
  const cycleStartSec = barOriginSec + cycleStartBar * safeBarDur;
  const elapsedBars = Math.max(0, (horizonAnchor - cycleStartSec) / safeBarDur);
  const currentCycleIndex = Math.floor(elapsedBars / cycleBars);
  const phaseInCycle = elapsedBars - currentCycleIndex * cycleBars;

  const rawCycleStep = Math.max(0, Math.ceil((phaseInCycle / m) * n - 1e-9));
  let resolvedCycleStartBar =
    rawCycleStep >= eventCount
      ? cycleStartBar + (currentCycleIndex + 1) * cycleBars
      : cycleStartBar + currentCycleIndex * cycleBars;
  let resolvedCycleStep = rawCycleStep >= eventCount ? 0 : rawCycleStep;
  let wrappedCycle = rawCycleStep >= eventCount ? true : currentCycleIndex > 0;

  // Advance past any negative-swung hit that still lands strictly before horizonAnchor
  if (clampedSwing !== 0) {
    const maxGuard = Math.min(64, eventCount + 2);
    for (let guard = 0; guard < maxGuard; guard++) {
      const barOffset = (resolvedCycleStep / n) * m;
      const wholeBar = Math.floor(barOffset + 1e-9);
      const subBarPhase = Math.max(0, Math.min(1, barOffset - wholeBar));
      const warpedOffset = wholeBar + warpBarPhase(subBarPhase, clampedSwing, seqLength);
      const hitSec = barOriginSec + (resolvedCycleStartBar + warpedOffset) * safeBarDur;
      if (hitSec >= horizonAnchor - 1e-4) {
        break;
      }
      resolvedCycleStep += 1;
      if (resolvedCycleStep >= eventCount) {
        resolvedCycleStep = 0;
        resolvedCycleStartBar += cycleBars;
        wrappedCycle = true;
      }
    }
  }

  return {
    cycleStartBar: resolvedCycleStartBar,
    cycleStepIndex: resolvedCycleStep,
    stepIndex: resolvedCycleStep % n,
    wrappedCycle,
  };
}

export function computeLookaheadHorizonSec(
  currentTimeSec: number,
  baseLookaheadSec: number,
  bpm: number,
  minSwingPercent: number
): number {
  const clampedSwing = clampSwing(minSwingPercent);
  const stepDurSec = bpmToStepDurationMs(bpm) / 1000;
  const maxAnticipationSec = clampedSwing < 0 ? (-clampedSwing / 100) * stepDurSec : 0;
  return currentTimeSec + baseLookaheadSec + maxAnticipationSec;
}

export function resolveMasterTargetConfig(
  state: Pick<
    SequencerState,
    | 'masterTarget'
    | 'seqLength'
    | 'masterStepCount'
    | 'masterSteps'
    | 'stepCounts'
    | 'steps'
    | 'swing'
    | 'trackSwings'
  >
): { stepCount: number; activeMask: boolean[]; targetSwing: number } {
  const maxLen = clampPartStepCount(state.seqLength ?? STEP_COUNT);
  if (state.masterTarget === 'master') {
    return {
      stepCount: getEffectiveStepCount(state.masterStepCount, maxLen),
      activeMask: state.masterSteps,
      targetSwing: clampSwing(state.swing),
    };
  }
  return {
    stepCount: getEffectiveStepCount(state.stepCounts[state.masterTarget], maxLen),
    activeMask: state.steps[state.masterTarget],
    targetSwing: resolveEffectiveTrackSwing(
      state.swing,
      state.trackSwings?.[state.masterTarget] ?? 0
    ),
  };
}

export const MAX_QUANTIZE_LOOKAHEAD_STEPS = 4; // 1 quarter-note beat (4 x 16th steps)

export function computeMaxQuantizeLookaheadSec(
  bpm: number,
  seqLength: number = STEP_COUNT,
  targetStepCount: number = STEP_COUNT
): number {
  const barDurSec = bpmToBarDurationSec(bpm, seqLength);
  const oneBeatSec = (MAX_QUANTIZE_LOOKAHEAD_STEPS * bpmToStepDurationMs(bpm)) / 1000;
  const effTargetSteps = Math.max(1, getEffectiveStepCount(targetStepCount, seqLength));
  const targetGridCellSec = barDurSec / effTargetSteps;
  return Math.min(barDurSec, Math.max(oneBeatSec, targetGridCellSec));
}

/**
 * Forward-only, beat-bounded target quantization:
 * Never pulls a note early into the past (important when target steps are disabled, e.g. `X _ _ _ X`).
 * Snaps `hitTimeSec` forward to the earliest active target step within `1 beat` (or 1 target step when M-Track Div < 4);
 * if no active target step falls within the forward window (or none are active),
 * preserves `hitTimeSec` as-is.
 */
export function findNextMasterGridTimeSec(
  hitTimeSec: number,
  barOriginSec: number,
  targetStepCount: number,
  targetActiveMask: readonly boolean[] | null | undefined,
  bpm: number,
  swingPercent: number,
  seqLength: number = STEP_COUNT,
  maxAllowedSec?: number
): number {
  const n = getEffectiveStepCount(targetStepCount, seqLength);
  const barDurSec = bpmToBarDurationSec(bpm, seqLength);
  const clampedSwing = clampSwing(swingPercent);
  const maxForwardSec = computeMaxQuantizeLookaheadSec(bpm, seqLength, n);

  let hasAnyActive = false;
  if (targetActiveMask) {
    for (let i = 0; i < n; i++) {
      if (targetActiveMask[i]) {
        hasAnyActive = true;
        break;
      }
    }
  }
  if (targetActiveMask && !hasAnyActive) {
    return hitTimeSec;
  }

  const approxBar = Math.floor((hitTimeSec - barOriginSec) / barDurSec);
  const minBar = Math.max(0, approxBar - 1);
  const barsAhead = Math.max(2, Math.ceil(maxForwardSec / Math.max(0.01, barDurSec)) + 1);
  const maxBar = minBar + barsAhead;
  // 50 us tolerance absorbs IEEE-754 float drift on rational multipliers (4/3, 2/3, 7/4)
  // so an event mathematically aligned to a 16th-note boundary never jumps a full step late
  const pastEpsSec = 5e-5;
  const windowUpperSec = hitTimeSec + maxForwardSec + pastEpsSec;
  const maxAllowedTimeSec =
    maxAllowedSec !== undefined && Number.isFinite(maxAllowedSec)
      ? Math.min(windowUpperSec, maxAllowedSec)
      : windowUpperSec;

  if (maxAllowedTimeSec < hitTimeSec - pastEpsSec) {
    return hitTimeSec;
  }

  let bestTime = Infinity;
  const invN = 1 / n;

  for (let s = 0; s < n; s++) {
    if (targetActiveMask && !targetActiveMask[s]) {
      continue;
    }
    const warpedPhase =
      clampedSwing === 0 ? s * invN : warpBarPhase(s * invN, clampedSwing, seqLength);
    for (let b = minBar; b <= maxBar; b++) {
      const candidate = barOriginSec + (b + warpedPhase) * barDurSec;
      if (candidate >= hitTimeSec - pastEpsSec && candidate <= maxAllowedTimeSec) {
        if (candidate < bestTime) {
          bestTime = candidate;
        }
      }
    }
  }

  return Number.isFinite(bestTime) ? bestTime : hitTimeSec;
}

export function clampQuantizeGridMode(value: unknown): QuantizeGridMode {
  if (
    value === '1/2x' ||
    value === '1x' ||
    value === '2x' ||
    value === '3x' ||
    value === '4x'
  ) {
    return value;
  }
  return DEFAULT_QUANTIZE_GRID;
}

export interface PulseGridFraction {
  numerator: number;
  denominator: number;
  label: string;
}

/**
 * Computes the exact Cycle fraction for an M-Beat Pulse Quantization mode given M active Beat Pulses.
 * - 1/2x: 2 / M of the Cycle (every 2 Beat Pulses, e.g. 2/15)
 * - 1x:   1 / M of the Cycle (1 Beat Pulse, e.g. 1/15)
 * - 2x:   1 / (2M) of the Cycle (half Beat Pulse, e.g. 1/30)
 * - 3x:   1 / (3M) of the Cycle (third Beat Pulse, e.g. 1/45)
 * - 4x:   1 / (4M) of the Cycle (quarter Beat Pulse, e.g. 1/60)
 */
export function getPulseGridFraction(
  mode: QuantizeGridMode,
  mBeats: number
): PulseGridFraction {
  const safeMode = clampQuantizeGridMode(mode);
  const m = Math.max(1, Math.min(STEP_COUNT, Math.round(mBeats)));
  if (safeMode === '1/2x') {
    return { numerator: 2, denominator: m, label: `2/${m}` };
  }
  const subDivs = safeMode === '1x' ? 1 : safeMode === '2x' ? 2 : safeMode === '3x' ? 3 : 4;
  const denom = m * subDivs;
  return { numerator: 1, denominator: denom, label: `1/${denom}` };
}

/**
 * Generates exact sorted Cycle phases in [0, 1) for the active M-Beat Pulse grid.
 * When `targetActiveMask` is supplied, only M-Beat Pulses `s` with `targetActiveMask[s] === true`
 * emit grid points (and their `2x`/`3x`/`4x` subdivisions).
 */
export function collectBeatPulseGridPhases(
  mBeats: number,
  mode: QuantizeGridMode,
  targetActiveMask?: readonly boolean[] | null
): number[] {
  const safeMode = clampQuantizeGridMode(mode);
  const m = Math.max(1, Math.min(STEP_COUNT, Math.round(mBeats)));
  const phases: number[] = [];

  if (safeMode === '1/2x') {
    for (let s = 0; s < m; s += 2) {
      if (targetActiveMask && !targetActiveMask[s]) continue;
      phases.push(s / m);
    }
    return phases;
  }

  const subDivs = safeMode === '1x' ? 1 : safeMode === '2x' ? 2 : safeMode === '3x' ? 3 : 4;
  const denom = m * subDivs;
  for (let s = 0; s < m; s++) {
    if (targetActiveMask && !targetActiveMask[s]) continue;
    for (let sub = 0; sub < subDivs; sub++) {
      phases.push((s * subDivs + sub) / denom);
    }
  }
  return phases;
}

export const WAKE_GAP_RESET_THRESHOLD_SEC = 0.15;
export const WAKE_RESUME_OFFSET_SEC = 0.025;

/**
 * Wake-Up / Screen-Lock Backlog Guard:
 * Returns true whenever `AudioContext.currentTime` jumped forward by more than 150ms
 * or more than 1 beat (or stepped backward), signaling that missed cycles MUST be
 * discarded immediately and cursors snapped forward in O(1) without burst playback.
 */
export function shouldResetSchedulerForWakeGap(
  deltaSec: number,
  bpm: number
): boolean {
  if (!Number.isFinite(deltaSec)) return false;
  if (deltaSec < -0.02) return true;
  const beatDurSec = 60 / clampBpm(bpm);
  return deltaSec > WAKE_GAP_RESET_THRESHOLD_SEC || deltaSec > beatDurSec;
}

/**
 * Computes a clean O(1) resume timestamp strictly ahead of `currentTimeSec`
 * so post-wake playback resumes smoothly at real BPM with zero backlog catch-up.
 */
export function computeWakeResumeAnchorSec(
  currentTimeSec: number,
  offsetSec: number = WAKE_RESUME_OFFSET_SEC
): number {
  const safeNow = Number.isFinite(currentTimeSec) ? Math.max(0, currentTimeSec) : 0;
  const safeOffset = Number.isFinite(offsetSec) ? Math.max(0.005, Math.min(0.1, offsetSec)) : WAKE_RESUME_OFFSET_SEC;
  return safeNow + safeOffset;
}

/**
 * Clock-First Sync ("Frame-Skipping" for Audio):
 * Returns the maximum lateness threshold (bounded to 32ms..65ms or half a step) before a
 * missed scheduler step must be skipped instead of burst-played at `currentTime`.
 */
export function computeLateStepSkipThresholdSec(stepDurationSec: number): number {
  const safeStep = Number.isFinite(stepDurationSec) && stepDurationSec > 0 ? stepDurationSec : 0.125;
  return Math.min(0.065, Math.max(0.032, safeStep * 0.5));
}

export function shouldSkipLateScheduledStep(
  rawHitSec: number,
  currentTimeSec: number,
  stepDurationSec: number
): boolean {
  if (!Number.isFinite(rawHitSec) || !Number.isFinite(currentTimeSec)) return false;
  return rawHitSec < currentTimeSec - computeLateStepSkipThresholdSec(stepDurationSec);
}

/**
 * Resolves the visible 13-key FM keyboard base octave (`C..C+12`).
 * Crucial invariant: pressing the topmost 13th key (`currentBaseOctave + 12`, e.g., C4 in C3 view)
 * stays strictly inside `[currentBaseOctave, currentBaseOctave + 12]` and NEVER shifts the view!
 */
export function resolveNextKeyboardBaseOctave(
  currentBaseOctave: number,
  targetMidi: number,
  minMidi: number,
  maxBaseOctave: number
): number {
  const safeMin = Math.floor(minMidi / 12) * 12;
  const safeMax = Math.max(safeMin, Math.floor(maxBaseOctave / 12) * 12);
  const clampedBase = Math.max(
    safeMin,
    Math.min(safeMax, Math.floor((Number.isFinite(currentBaseOctave) ? currentBaseOctave : safeMin) / 12) * 12)
  );
  if (!Number.isFinite(targetMidi)) return clampedBase;
  if (targetMidi >= clampedBase && targetMidi <= clampedBase + 12) {
    return clampedBase;
  }
  return Math.max(safeMin, Math.min(safeMax, Math.floor(targetMidi / 12) * 12));
}

/**
 * Unconditionally snaps `hitTimeSec` forward to the exact next swung grid boundary
 * for any bar division count (`1..64`, supporting up to `4x` subdivisions of `16` Beat Pulses),
 * absorbing IEEE-754 float drift from rational/prime multipliers (3x, 5x, 7x, 4/3, 3/2, 2/3, 0.33x).
 */
export function snapTimeToGridBoundarySec(
  hitTimeSec: number,
  barOriginSec: number,
  gridDivisions: number,
  bpm: number,
  swingPercent: number = 0,
  seqLength: number = STEP_COUNT
): number {
  const safeLen = clampPartStepCount(seqLength);
  const divisions = Math.max(1, Math.min(STEP_COUNT * 4, Math.round(gridDivisions)));
  const barDurSec = bpmToBarDurationSec(bpm, safeLen);
  if (!Number.isFinite(hitTimeSec) || !Number.isFinite(barOriginSec) || barDurSec <= 0) {
    return hitTimeSec;
  }
  const clampedSwing = clampSwing(swingPercent);
  const approxBar = Math.floor((hitTimeSec - barOriginSec) / barDurSec);
  const minBar = Math.max(0, approxBar - 1);
  const maxBar = minBar + 3;
  const pastEpsSec = 5e-5;
  const invD = 1 / divisions;

  let bestTime = Infinity;
  for (let s = 0; s < divisions; s++) {
    const warpedPhase =
      clampedSwing === 0 ? s * invD : warpBarPhase(s * invD, clampedSwing, safeLen);
    for (let b = minBar; b <= maxBar; b++) {
      const candidate = barOriginSec + (b + warpedPhase) * barDurSec;
      if (candidate >= hitTimeSec - pastEpsSec && candidate < bestTime) {
        bestTime = candidate;
      }
    }
  }
  return Number.isFinite(bestTime) ? bestTime : hitTimeSec;
}

/**
 * Unconditionally snaps `hitTimeSec` forward to the exact next swung M-Beat Pulse grid slot
 * (`1/2x` = 2/M, `1x` = 1/M, `2x` = 1/(2M), `3x` = 1/(3M), `4x` = 1/(4M)) relative to the Cycle.
 */
export function snapTimeToBeatPulseGridSec(
  hitTimeSec: number,
  barOriginSec: number,
  targetStepCount: number,
  quantizeGrid: QuantizeGridMode,
  bpm: number,
  swingPercent: number = 0,
  seqLength: number = STEP_COUNT
): number {
  const safeLen = clampPartStepCount(seqLength);
  const effTargetCount = getEffectiveStepCount(targetStepCount, safeLen);
  const mode = clampQuantizeGridMode(quantizeGrid);
  const barDurSec = bpmToBarDurationSec(bpm, safeLen);
  if (!Number.isFinite(hitTimeSec) || !Number.isFinite(barOriginSec) || barDurSec <= 0) {
    return hitTimeSec;
  }
  const phases = collectBeatPulseGridPhases(effTargetCount, mode, null);
  if (phases.length === 0) return hitTimeSec;

  const clampedSwing = clampSwing(swingPercent);
  const subDivs = mode === '1/2x' ? 0.5 : mode === '1x' ? 1 : mode === '2x' ? 2 : mode === '3x' ? 3 : 4;
  const approxSlotDurSec = barDurSec / Math.max(0.5, effTargetCount * subDivs);
  const approxBar = Math.floor((hitTimeSec - barOriginSec) / barDurSec);
  const minBar = Math.max(0, approxBar - 1);
  const maxBar = minBar + 3;
  const pastEpsSec = Math.min(5e-5, Math.max(1e-6, approxSlotDurSec * 0.004));

  let bestTime = Infinity;
  for (let i = 0; i < phases.length; i++) {
    const phase = phases[i];
    const warpedPhase =
      clampedSwing === 0 ? phase : warpBarPhase(phase, clampedSwing, safeLen);
    for (let b = minBar; b <= maxBar; b++) {
      const candidate = barOriginSec + (b + warpedPhase) * barDurSec;
      if (candidate >= hitTimeSec - pastEpsSec && candidate < bestTime) {
        bestTime = candidate;
      }
    }
  }
  return Number.isFinite(bestTime) ? bestTime : hitTimeSec;
}

/**
 * Unconditionally snaps `hitTimeSec` forward to the exact next swung 16th-note boundary
 * (derived from `barOriginSec`, `bpm`, `swingPercent`, `seqLength`) — used by NetPlay grid-lock utilities.
 */
export function snapTimeToNext16thBoundarySec(
  hitTimeSec: number,
  barOriginSec: number,
  bpm: number,
  swingPercent: number = 0,
  seqLength: number = STEP_COUNT
): number {
  return snapTimeToGridBoundarySec(
    hitTimeSec,
    barOriginSec,
    clampPartStepCount(seqLength),
    bpm,
    swingPercent,
    seqLength
  );
}

export const findNearestMasterGridTimeSec = findNextMasterGridTimeSec;

function findMatchedBeatPulseGridSlotSec(
  hitTimeSec: number,
  barOriginSec: number,
  targetStepCount: number,
  quantizeGrid: QuantizeGridMode,
  targetActiveMask: readonly boolean[] | null | undefined,
  bpm: number,
  swingPercent: number,
  seqLength: number = STEP_COUNT,
  maxAllowedSec?: number
): number | null {
  const safeLen = clampPartStepCount(seqLength);
  const n = getEffectiveStepCount(targetStepCount, safeLen);
  const mode = clampQuantizeGridMode(quantizeGrid);
  const barDurSec = bpmToBarDurationSec(bpm, safeLen);
  if (!Number.isFinite(hitTimeSec) || !Number.isFinite(barOriginSec) || barDurSec <= 0) {
    return null;
  }

  const phases = collectBeatPulseGridPhases(n, mode, targetActiveMask);
  if (phases.length === 0) return null;

  const clampedSwing = clampSwing(swingPercent);
  const subDivs = mode === '1/2x' ? 0.5 : mode === '1x' ? 1 : mode === '2x' ? 2 : mode === '3x' ? 3 : 4;
  const approxSlotDurSec = barDurSec / Math.max(0.5, n * subDivs);
  // For odd N in 1/2x mode when step 0 is muted, the cycle wrap gap from (N-1)/N to bar+1 + 2/N is 3/N (1.5 * pulseCellSec)
  const pulseCellSec = mode === '1/2x' ? (3 * barDurSec) / n : barDurSec / n;
  const maxForwardSec = Math.min(
    barDurSec,
    Math.max(computeMaxQuantizeLookaheadSec(bpm, safeLen, n), pulseCellSec)
  );

  const approxBar = Math.floor((hitTimeSec - barOriginSec) / barDurSec);
  const minBar = Math.max(0, approxBar - 1);
  const barsAhead = Math.max(2, Math.ceil(maxForwardSec / Math.max(0.01, barDurSec)) + 1);
  const maxBar = minBar + barsAhead;
  const pastEpsSec = Math.min(5e-5, Math.max(1e-6, approxSlotDurSec * 0.004));
  const windowUpperSec = hitTimeSec + maxForwardSec + pastEpsSec;
  const maxAllowedTimeSec =
    maxAllowedSec !== undefined && Number.isFinite(maxAllowedSec)
      ? Math.min(windowUpperSec, maxAllowedSec)
      : windowUpperSec;

  if (maxAllowedTimeSec < hitTimeSec - pastEpsSec) {
    return null;
  }

  let bestTime = Infinity;
  for (let i = 0; i < phases.length; i++) {
    const phase = phases[i];
    const warpedPhase =
      clampedSwing === 0 ? phase : warpBarPhase(phase, clampedSwing, safeLen);
    for (let b = minBar; b <= maxBar; b++) {
      const candidate = barOriginSec + (b + warpedPhase) * barDurSec;
      if (candidate >= hitTimeSec - pastEpsSec && candidate <= maxAllowedTimeSec) {
        if (candidate < bestTime) {
          bestTime = candidate;
        }
      }
    }
  }

  return Number.isFinite(bestTime) ? bestTime : null;
}

export function quantizeHitTimeToMasterTrack(
  hitTimeSec: number,
  quantizePercent: number,
  barOriginSec: number,
  targetStepCount: number,
  targetActiveMask: readonly boolean[] | null | undefined,
  bpm: number,
  swingPercent: number,
  rng: () => number = Math.random,
  seqLength: number = STEP_COUNT
): number {
  const q = clampQuantizePercent(quantizePercent);
  if (q <= 0) return hitTimeSec;
  if (q < 100 && rng() >= q / 100) {
    return hitTimeSec;
  }
  return findNextMasterGridTimeSec(
    hitTimeSec,
    barOriginSec,
    targetStepCount,
    targetActiveMask,
    bpm,
    swingPercent,
    seqLength
  );
}

export interface QuantizedStepTimingResolution {
  scheduledRawSec: number;
  anchorSec: number;
  ratchetSpanSec: number;
  collidesWithPreviousSlot: boolean;
}

/**
 * Computes the extra lookahead margin needed so candidate triggers that fall slightly
 * after an upcoming M-Beat grid line (e.g. fractional multipliers like 2.7x) are evaluated
 * proactively BEFORE that M-Beat grid line passes, eliminating quantization drag.
 */
export function computeProactiveMBeatLookaheadSec(
  baseLookaheadSec: number,
  bpm: number,
  targetStepCount: number,
  quantizeGrid: QuantizeGridMode,
  seqLength: number = STEP_COUNT
): number {
  const safeBase = Number.isFinite(baseLookaheadSec) && baseLookaheadSec > 0 ? baseLookaheadSec : 0.1;
  const safeLen = clampPartStepCount(seqLength);
  const m = getEffectiveStepCount(targetStepCount, safeLen);
  const mode = clampQuantizeGridMode(quantizeGrid);
  const barDurSec = bpmToBarDurationSec(bpm, safeLen);
  const subDivs = mode === '1/2x' ? 0.5 : mode === '1x' ? 1 : mode === '2x' ? 2 : mode === '3x' ? 3 : 4;
  const slotDurSec = barDurSec / Math.max(0.5, m * subDivs);
  const halfSlotPadSec = Math.min(0.18, slotDurSec * 0.55);
  return safeBase + halfSlotPadSec;
}

/**
 * Generates all raw candidate timestamps for a step (primary hit + ratcheted sub-triggers)
 * evenly across `[rawHitSec, nextRawHitSec)`. Makes zero distinction between primary hits
 * and ratcheted sub-triggers so every individual trigger passes through the identical
 * M-Beat quantization snap function.
 */
export function expandRawStepTriggersWithRatchets(
  rawHitSec: number,
  nextRawHitSec: number,
  ratchetCount: number
): number[] {
  const count = clampRatchetCount(ratchetCount);
  if (count <= 1) return [rawHitSec];
  const rawSpanSec = Math.max(0.014, Number.isFinite(nextRawHitSec - rawHitSec) ? nextRawHitSec - rawHitSec : 0.08);
  return Array.from({ length: count }, (_, i) => rawHitSec + (i / count) * rawSpanSec);
}

export interface QuantizedTriggerResolution {
  scheduledRawSec: number;
  anchorSec: number;
  collidesWithPreviousSlot: boolean;
}

/**
 * Unified proactive lookahead M-Beat trigger quantizer:
 * Evaluates a single candidate trigger timestamp (`candidateHitSec`) proactively and snaps it
 * mathematically to the NEAREST valid playable M-Beat pulse grid slot (`1/2x`, `1x`, `2x`, `3x`, `4x`)
 * that is `>= minPlayableSec` (falling forward only if the closer earlier slot has already passed).
 * Eliminates timing drag on odd/fractional multipliers (such as 2.7x) and applies identically to
 * primary step triggers, ratcheted sub-triggers, and arpeggiator triggers.
 */
export function quantizeTriggerToMBeatGrid(params: {
  candidateHitSec: number;
  quantizeEnabled: boolean;
  quantizeGrid?: QuantizeGridMode;
  barOriginSec: number;
  targetStepCount: number;
  targetActiveMask: readonly boolean[] | null | undefined;
  targetSwing: number;
  bpm: number;
  seqLength?: number;
  minPlayableSec: number;
  lastScheduledSlotSec?: number;
  maxAllowedSec?: number;
}): QuantizedTriggerResolution {
  const {
    candidateHitSec,
    quantizeEnabled,
    quantizeGrid = DEFAULT_QUANTIZE_GRID,
    barOriginSec,
    targetStepCount,
    targetActiveMask,
    targetSwing,
    bpm,
    seqLength = STEP_COUNT,
    minPlayableSec,
    lastScheduledSlotSec = -Infinity,
    maxAllowedSec,
  } = params;

  if (!quantizeEnabled) {
    const anchorSec = Math.max(minPlayableSec, candidateHitSec);
    return {
      scheduledRawSec: candidateHitSec,
      anchorSec,
      collidesWithPreviousSlot: false,
    };
  }

  const safeLen = clampPartStepCount(seqLength);
  const m = getEffectiveStepCount(targetStepCount, safeLen);
  const mode = clampQuantizeGridMode(quantizeGrid);
  const barDurSec = bpmToBarDurationSec(bpm, safeLen);
  const subDivs = mode === '1/2x' ? 0.5 : mode === '1x' ? 1 : mode === '2x' ? 2 : mode === '3x' ? 3 : 4;
  const approxSlotDurSec = barDurSec / Math.max(0.5, m * subDivs);
  const collisionEpsSec = Math.min(0.002, Math.max(0.0004, approxSlotDurSec * 0.18));
  const pastEpsSec = Math.min(5e-5, Math.max(1e-6, approxSlotDurSec * 0.004));

  const phases = collectBeatPulseGridPhases(m, mode, targetActiveMask);
  const activePhases =
    phases.length > 0 ? phases : collectBeatPulseGridPhases(m, mode, null);

  const clampedSwing = clampSwing(targetSwing);
  const pulseCellSec = mode === '1/2x' ? (3 * barDurSec) / m : barDurSec / m;
  const maxForwardSec = Math.min(
    barDurSec,
    Math.max(computeMaxQuantizeLookaheadSec(bpm, safeLen, m), pulseCellSec)
  );
  // Allow proactive backward-to-nearest snapping up to half an M-Beat grid slot (only if still playable!)
  const maxBackwardNearestSec = Math.min(approxSlotDurSec * 0.5 + pastEpsSec, barDurSec * 0.5);
  const windowUpperSec =
    maxAllowedSec !== undefined && Number.isFinite(maxAllowedSec)
      ? Math.min(candidateHitSec + maxForwardSec + pastEpsSec, maxAllowedSec)
      : candidateHitSec + maxForwardSec + pastEpsSec;

  const approxBar = Math.floor((candidateHitSec - barOriginSec) / barDurSec);
  const minBar = Math.max(0, approxBar - 1);
  const barsAhead = Math.max(2, Math.ceil(maxForwardSec / Math.max(0.01, barDurSec)) + 1);
  const maxBar = minBar + barsAhead;

  let bestNearestSec = Infinity;
  let bestNearestDist = Infinity;
  let bestForwardSec = Infinity;

  for (let i = 0; i < activePhases.length; i++) {
    const phase = activePhases[i];
    const warpedPhase =
      clampedSwing === 0 ? phase : warpBarPhase(phase, clampedSwing, safeLen);
    for (let b = minBar; b <= maxBar; b++) {
      const slotSec = barOriginSec + (b + warpedPhase) * barDurSec;
      if (slotSec > windowUpperSec) continue;
      if (slotSec >= minPlayableSec - 1e-5) {
        // Track nearest playable slot within [-halfSlot, +maxForward]
        const signedDelta = slotSec - candidateHitSec;
        if (signedDelta >= -maxBackwardNearestSec) {
          const dist = Math.abs(signedDelta);
          if (
            dist < bestNearestDist - 1e-7 ||
            (Math.abs(dist - bestNearestDist) <= 1e-7 && slotSec < bestNearestSec)
          ) {
            bestNearestDist = dist;
            bestNearestSec = slotSec;
          }
        }
        // Also track earliest playable forward slot as fallback
        if (slotSec >= candidateHitSec - pastEpsSec && slotSec < bestForwardSec) {
          bestForwardSec = slotSec;
        }
      }
    }
  }

  let scheduledRawSec: number;
  if (Number.isFinite(bestNearestSec)) {
    scheduledRawSec = bestNearestSec;
  } else if (Number.isFinite(bestForwardSec)) {
    scheduledRawSec = bestForwardSec;
  } else {
    scheduledRawSec = snapTimeToBeatPulseGridSec(
      Math.max(candidateHitSec, minPlayableSec),
      barOriginSec,
      m,
      mode,
      bpm,
      targetSwing,
      safeLen
    );
  }

  const anchorSec = Math.max(minPlayableSec, scheduledRawSec);
  const collidesWithPreviousSlot =
    Number.isFinite(lastScheduledSlotSec) &&
    (scheduledRawSec <= lastScheduledSlotSec + collisionEpsSec ||
      anchorSec <= lastScheduledSlotSec + collisionEpsSec);

  return {
    scheduledRawSec,
    anchorSec,
    collidesWithPreviousSlot,
  };
}

export interface UnifiedStepTriggersResolution {
  triggerTimesSec: number[];
  lastScheduledSlotSec: number;
}

/**
 * Unified M-Beat step + ratchet trigger pipeline:
 * 1) Generates every raw trigger timestamp for the step (primary hit + all ratchet sub-triggers).
 * 2) Routes EVERY individual trigger identically through `quantizeTriggerToMBeatGrid` so
 *    primary hits and ratcheted sub-triggers receive zero special-casing and snap cleanly
 *    to the M-Beat pulse grid with monotonic collision coalescing.
 */
export function resolveUnifiedStepTriggersWithMBeat(params: {
  rawHitSec: number;
  nextRawHitSec: number;
  ratchetCount: number;
  quantizeEnabled: boolean;
  quantizeGrid?: QuantizeGridMode;
  barOriginSec: number;
  targetStepCount: number;
  targetActiveMask: readonly boolean[] | null | undefined;
  targetSwing: number;
  bpm: number;
  seqLength?: number;
  minPlayableSec: number;
  lastScheduledSlotSec?: number;
}): UnifiedStepTriggersResolution {
  const rawTriggers = expandRawStepTriggersWithRatchets(
    params.rawHitSec,
    params.nextRawHitSec,
    params.ratchetCount
  );
  const triggerTimesSec: number[] = [];
  let runningLastSlotSec = params.lastScheduledSlotSec ?? -Infinity;

  for (let i = 0; i < rawTriggers.length; i++) {
    const resolved = quantizeTriggerToMBeatGrid({
      candidateHitSec: rawTriggers[i],
      quantizeEnabled: params.quantizeEnabled,
      quantizeGrid: params.quantizeGrid,
      barOriginSec: params.barOriginSec,
      targetStepCount: params.targetStepCount,
      targetActiveMask: params.targetActiveMask,
      targetSwing: params.targetSwing,
      bpm: params.bpm,
      seqLength: params.seqLength,
      minPlayableSec: params.minPlayableSec,
      lastScheduledSlotSec: runningLastSlotSec,
    });
    if (resolved.collidesWithPreviousSlot) {
      continue;
    }
    if (params.quantizeEnabled) {
      runningLastSlotSec = resolved.scheduledRawSec;
    }
    triggerTimesSec.push(resolved.anchorSec);
  }

  return {
    triggerTimesSec,
    lastScheduledSlotSec: runningLastSlotSec,
  };
}

/**
 * Resolves phase-locked step trigger timing, collision coalescing, and bounded ratchet span
 * strictly relative to the active M-Beat Pulse Quantization grid (`1/2x` = 2/M, `1x` = 1/M,
 * `2x` = 1/(2M), `3x` = 1/(3M), `4x` = 1/(4M)) and the Cycle downbeat.
 * Guarantees zero off-grid drift and zero stall-induced double-triggers across prime,
 * decimal, and rational track multipliers (3x, 5x, 7x, 0.33x, 1.5x, 4/3x, 2/3x, 7/4x).
 */
export function resolveQuantizedTrackStepTiming(params: {
  rawHitSec: number;
  nextRawHitSec: number;
  quantizeEnabled: boolean;
  quantizeGrid?: QuantizeGridMode;
  barOriginSec: number;
  targetStepCount: number;
  targetActiveMask: readonly boolean[] | null | undefined;
  targetSwing: number;
  bpm: number;
  seqLength?: number;
  minPlayableSec: number;
  lastScheduledSlotSec?: number;
  maxAllowedSec?: number;
}): QuantizedStepTimingResolution {
  const {
    rawHitSec,
    nextRawHitSec,
    quantizeEnabled,
    quantizeGrid = DEFAULT_QUANTIZE_GRID,
    barOriginSec,
    targetStepCount,
    targetActiveMask,
    targetSwing,
    bpm,
    seqLength = STEP_COUNT,
    minPlayableSec,
    lastScheduledSlotSec = -Infinity,
    maxAllowedSec,
  } = params;

  const safeLen = clampPartStepCount(seqLength);
  const effTargetCount = getEffectiveStepCount(targetStepCount, safeLen);
  const mode = clampQuantizeGridMode(quantizeGrid);
  const barDurSec = bpmToBarDurationSec(bpm, safeLen);
  const subDivs = mode === '1/2x' ? 0.5 : mode === '1x' ? 1 : mode === '2x' ? 2 : mode === '3x' ? 3 : 4;
  const approxSlotDurSec = barDurSec / Math.max(0.5, effTargetCount * subDivs);
  const collisionEpsSec = Math.min(0.002, Math.max(0.0004, approxSlotDurSec * 0.18));
  const minNextSlotDeltaSec = Math.min(0.012, Math.max(0.002, approxSlotDurSec * 0.45));
  const nextSlotProbeSec = Math.min(0.002, Math.max(0.0004, approxSlotDurSec * 0.2));
  const nominalSpanSec = Math.max(0.014, nextRawHitSec - rawHitSec);
  const hasExplicitCap = maxAllowedSec !== undefined && Number.isFinite(maxAllowedSec);

  const snapForwardToGrid = (tSec: number, capSec?: number): number => {
    const matched = findMatchedBeatPulseGridSlotSec(
      tSec,
      barOriginSec,
      effTargetCount,
      mode,
      targetActiveMask,
      bpm,
      targetSwing,
      safeLen,
      capSec
    );
    if (matched !== null) return matched;
    if (capSec !== undefined && Number.isFinite(capSec)) return tSec;
    return snapTimeToBeatPulseGridSec(
      tSec,
      barOriginSec,
      effTargetCount,
      mode,
      bpm,
      targetSwing,
      safeLen
    );
  };

  let scheduledRawSec = quantizeEnabled ? snapForwardToGrid(rawHitSec, maxAllowedSec) : rawHitSec;

  if (quantizeEnabled && !hasExplicitCap && scheduledRawSec < minPlayableSec - 1e-5) {
    scheduledRawSec = snapForwardToGrid(minPlayableSec);
  }

  const anchorSec = Math.max(minPlayableSec, scheduledRawSec);

  const collidesWithPreviousSlot =
    quantizeEnabled &&
    Number.isFinite(lastScheduledSlotSec) &&
    (scheduledRawSec <= lastScheduledSlotSec + collisionEpsSec ||
      anchorSec <= lastScheduledSlotSec + collisionEpsSec);

  let nextBoundarySec = nextRawHitSec;
  if (quantizeEnabled) {
    const nextTrackSnapped = snapForwardToGrid(nextRawHitSec);
    if (nextTrackSnapped > scheduledRawSec + minNextSlotDeltaSec) {
      nextBoundarySec = nextTrackSnapped;
    } else {
      const nextGridSlot = snapTimeToBeatPulseGridSec(
        scheduledRawSec + nextSlotProbeSec,
        barOriginSec,
        effTargetCount,
        mode,
        bpm,
        targetSwing,
        safeLen
      );
      if (nextGridSlot > scheduledRawSec + minNextSlotDeltaSec) {
        nextBoundarySec = nextGridSlot;
      } else {
        nextBoundarySec = anchorSec + nominalSpanSec;
      }
    }
  }

  const boundedGapSec =
    nextBoundarySec > anchorSec + 0.014
      ? nextBoundarySec - anchorSec - 0.004
      : nominalSpanSec;
  const ratchetSpanSec = Math.max(0.014, Math.min(nominalSpanSec, boundedGapSec));

  return {
    scheduledRawSec,
    anchorSec,
    ratchetSpanSec,
    collidesWithPreviousSlot,
  };
}

export function calculatePhaseLockedRatchetTimesSec(
  anchorSec: number,
  ratchetSpanSec: number,
  ratchetCount: number
): number[] {
  const count = clampRatchetCount(ratchetCount);
  if (count <= 1) return [anchorSec];
  const span = Math.max(0.014, Number.isFinite(ratchetSpanSec) ? ratchetSpanSec : 0.08);
  return Array.from({ length: count }, (_, i) => anchorSec + (i / count) * span);
}

export function getFmCarrierGainCompensation(wave: FmCarrierWave): number {
  if (wave === 'supersaw') return 0.48;
  if (wave === 'square') return 0.55;
  if (wave === 'sawtooth') return 0.58;
  if (wave === 'triangle') return 0.94;
  return 1.0;
}

export function toggleStepInGrid(grid: StepGrid, partId: TrackId, stepIndex: number): StepGrid {
  if (stepIndex < 0 || stepIndex >= STEP_COUNT) {
    return grid;
  }
  const nextRow = [...grid[partId]];
  nextRow[stepIndex] = !nextRow[stepIndex];
  return {
    ...grid,
    [partId]: nextRow,
  };
}

export function setStepRatchetInGrid(
  ratchets: RatchetGrid,
  partId: TrackId,
  stepIndex: number,
  ratchet: number
): RatchetGrid {
  if (stepIndex < 0 || stepIndex >= STEP_COUNT) {
    return ratchets;
  }
  const nextRow = [...ratchets[partId]];
  nextRow[stepIndex] = clampRatchetCount(ratchet);
  return {
    ...ratchets,
    [partId]: nextRow,
  };
}

/**
 * Toggling a step OFF (or re-engaging from OFF -> ON) cleanly wipes ratchets,
 * parameter locks, trig conditions, and stored step notes so re-enabled steps
 * always initialize clean with track defaults.
 */
export function toggleStepWithFullCleanup(
  state: Pick<SequencerState, 'steps' | 'ratchets' | 'conditions' | 'pLocks' | 'fmNotes'>,
  partId: TrackId,
  stepIndex: number
): {
  steps: StepGrid;
  ratchets: RatchetGrid;
  conditions: TrigConditionGrid;
  pLocks: ParameterLockGrid;
  fmNotes: FmNoteLanes;
  wasActive: boolean;
} {
  if (stepIndex < 0 || stepIndex >= STEP_COUNT) {
    return {
      steps: state.steps,
      ratchets: state.ratchets,
      conditions: state.conditions,
      pLocks: state.pLocks,
      fmNotes: state.fmNotes,
      wasActive: false,
    };
  }
  const wasActive = Boolean(state.steps[partId][stepIndex]);
  const nextSteps = toggleStepInGrid(state.steps, partId, stepIndex);
  const nextRatchetsRow = [...state.ratchets[partId]];
  nextRatchetsRow[stepIndex] = 1;
  const nextConditionsRow = [...state.conditions[partId]];
  nextConditionsRow[stepIndex] = '100%';
  const nextPLocksRow = [...state.pLocks[partId]];
  nextPLocksRow[stepIndex] = null;
  const nextFmNotesRow = [...state.fmNotes[partId]];
  nextFmNotesRow[stepIndex] = DEFAULT_FM_NOTE;

  return {
    steps: nextSteps,
    ratchets: { ...state.ratchets, [partId]: nextRatchetsRow },
    conditions: { ...state.conditions, [partId]: nextConditionsRow },
    pLocks: { ...state.pLocks, [partId]: nextPLocksRow },
    fmNotes: { ...state.fmNotes, [partId]: nextFmNotesRow },
    wasActive,
  };
}

/**
 * Toggling a step OFF also resets any locked ratchet back to 1x so re-enabling
 * the step later starts clean without resurrecting stale ratchets.
 */
export function toggleStepWithRatchetCleanup(
  steps: StepGrid,
  ratchets: RatchetGrid,
  partId: TrackId,
  stepIndex: number
): { steps: StepGrid; ratchets: RatchetGrid } {
  if (stepIndex < 0 || stepIndex >= STEP_COUNT) {
    return { steps, ratchets };
  }
  const wasActive = steps[partId][stepIndex];
  const nextSteps = toggleStepInGrid(steps, partId, stepIndex);
  const nextRatchets = wasActive
    ? setStepRatchetInGrid(ratchets, partId, stepIndex, 1)
    : ratchets;
  return { steps: nextSteps, ratchets: nextRatchets };
}

/**
 * Applies the selected ratchet brush (including 1x / Off) to a step:
 * - Brush 1x always clears any active ratchet back to 1x without disabling an active step
 *   (and activates an inactive step cleanly at 1x).
 * - Brush 2x..8x toggles back to 1x if the active step already matches activeRatchet.
 */
export function applyRatchetBrushToStep(
  steps: StepGrid,
  ratchets: RatchetGrid,
  partId: TrackId,
  stepIndex: number,
  activeRatchet: number
): { steps: StepGrid; ratchets: RatchetGrid } {
  if (stepIndex < 0 || stepIndex >= STEP_COUNT) {
    return { steps, ratchets };
  }
  const targetBrush = clampRatchetCount(activeRatchet);
  const isStepOn = steps[partId][stepIndex];
  const currentRatchet = ratchets[partId][stepIndex] ?? 1;
  const nextRatchet =
    targetBrush === 1
      ? 1
      : isStepOn && currentRatchet === targetBrush
      ? 1
      : targetBrush;
  const nextSteps = isStepOn ? steps : toggleStepInGrid(steps, partId, stepIndex);
  return {
    steps: nextSteps,
    ratchets: setStepRatchetInGrid(ratchets, partId, stepIndex, nextRatchet),
  };
}

/**
 * Returns inclusive step indices between `fromIndex` and `toIndex` so rapid
 * pointer/touch swipes never leave gaps across intermediate steps.
 */
export function interpolateStepIndices(
  fromIndex: number,
  toIndex: number,
  maxAllowedIndex: number = STEP_COUNT - 1
): number[] {
  const limit = Math.max(0, Math.min(STEP_COUNT - 1, Math.floor(maxAllowedIndex)));
  const a = Math.max(0, Math.min(limit, Math.round(fromIndex)));
  const b = Math.max(0, Math.min(limit, Math.round(toIndex)));
  const out: number[] = [];
  if (a <= b) {
    for (let i = a; i <= b; i++) out.push(i);
  } else {
    for (let i = a; i >= b; i--) out.push(i);
  }
  return out;
}

export type DragPaintBrush =
  | { mode: 'step'; activeValue: boolean }
  | { mode: 'ratchet'; ratchet: number }
  | { mode: 'cond'; condition: TrigCondition }
  | { mode: 'pitch'; targetMidi: number };

/**
 * Digitakt-style range paint across `[fromIndex..toIndex]` within `stepLimit`:
 * mutates no input state and updates steps, ratchets, conditions, P-locks, and chromatic notes coherently.
 * Turning a step OFF (or re-enabling an OFF step ON via step brush) completely wipes all stored
 * parameter locks, ratchets, conditions, and step notes so re-triggered steps initialize clean.
 */
export function paintTrackStepRange(options: {
  state: Pick<
    SequencerState,
    'steps' | 'ratchets' | 'conditions' | 'fmNotes' | 'pLocks' | 'params' | 'trackHumors'
  >;
  partId: TrackId;
  fromIndex: number;
  toIndex: number;
  stepLimit: number;
  brush: DragPaintBrush;
}): {
  steps: StepGrid;
  ratchets: RatchetGrid;
  conditions: TrigConditionGrid;
  pLocks: ParameterLockGrid;
  fmNotes: FmNoteLanes;
  changedIndices: number[];
} {
  const { state, partId, fromIndex, toIndex, stepLimit, brush } = options;
  const safeLimit = clampPartStepCount(stepLimit);
  const indices = interpolateStepIndices(fromIndex, toIndex, safeLimit - 1);

  let nextStepsRow: boolean[] | null = null;
  let nextRatchetsRow: number[] | null = null;
  let nextConditionsRow: TrigCondition[] | null = null;
  let nextPLocksRow: Array<Partial<PartParams> | null> | null = null;
  let nextFmNotesRow: number[] | null = null;
  const changedIndices: number[] = [];

  for (const idx of indices) {
    if (brush.mode === 'step') {
      const targetOn = brush.activeValue;
      const prevOn = Boolean(state.steps[partId][idx]);
      if (prevOn !== targetOn) {
        if (!nextStepsRow) nextStepsRow = [...state.steps[partId]];
        nextStepsRow[idx] = targetOn;
        changedIndices.push(idx);
      }
      // Erase ALL parameter locks, ratchets, conditions & step notes when turning OFF,
      // and defensively ensure any step transitioning OFF -> ON starts completely clean.
      if (!targetOn || !prevOn) {
        if ((state.ratchets[partId][idx] ?? 1) !== 1) {
          if (!nextRatchetsRow) nextRatchetsRow = [...state.ratchets[partId]];
          nextRatchetsRow[idx] = 1;
        }
        if ((state.conditions[partId][idx] ?? '100%') !== '100%') {
          if (!nextConditionsRow) nextConditionsRow = [...state.conditions[partId]];
          nextConditionsRow[idx] = '100%';
        }
        if (state.pLocks[partId][idx] !== null) {
          if (!nextPLocksRow) nextPLocksRow = [...state.pLocks[partId]];
          nextPLocksRow[idx] = null;
        }
        if (state.fmNotes[partId][idx] !== DEFAULT_FM_NOTE) {
          if (!nextFmNotesRow) nextFmNotesRow = [...state.fmNotes[partId]];
          nextFmNotesRow[idx] = DEFAULT_FM_NOTE;
        }
      }
    } else if (brush.mode === 'ratchet') {
      const targetRatchet = clampRatchetCount(brush.ratchet);
      if (!state.steps[partId][idx]) {
        if (!nextStepsRow) nextStepsRow = [...state.steps[partId]];
        nextStepsRow[idx] = true;
        changedIndices.push(idx);
      }
      if ((state.ratchets[partId][idx] ?? 1) !== targetRatchet) {
        if (!nextRatchetsRow) nextRatchetsRow = [...state.ratchets[partId]];
        nextRatchetsRow[idx] = targetRatchet;
        if (!changedIndices.includes(idx)) changedIndices.push(idx);
      }
    } else if (brush.mode === 'cond') {
      if (!state.steps[partId][idx]) {
        if (!nextStepsRow) nextStepsRow = [...state.steps[partId]];
        nextStepsRow[idx] = true;
        changedIndices.push(idx);
      }
      if ((state.conditions[partId][idx] ?? '100%') !== brush.condition) {
        if (!nextConditionsRow) nextConditionsRow = [...state.conditions[partId]];
        nextConditionsRow[idx] = brush.condition;
        if (!changedIndices.includes(idx)) changedIndices.push(idx);
      }
    } else if (brush.mode === 'pitch') {
      const clampedTarget = Math.max(
        MIN_KEYBOARD_MIDI,
        Math.min(MAX_FM_MIDI, Math.round(brush.targetMidi))
      );
      if (!state.steps[partId][idx]) {
        if (!nextStepsRow) nextStepsRow = [...state.steps[partId]];
        nextStepsRow[idx] = true;
        changedIndices.push(idx);
      }
      if (state.trackHumors[partId] === 'fmsynth') {
        const effectiveRoot = Number(state.params[partId].fmsynth.pitch ?? DEFAULT_FM_NOTE);
        const compensated = computeStoredFmNoteForTargetMidi(clampedTarget, effectiveRoot);
        if (state.fmNotes[partId][idx] !== compensated) {
          if (!nextFmNotesRow) nextFmNotesRow = [...state.fmNotes[partId]];
          nextFmNotesRow[idx] = compensated;
          if (!changedIndices.includes(idx)) changedIndices.push(idx);
        }
      } else {
        // Universal chromatic pitch painting across Bass Drum, FM Snare & Hi-Hat
        const existingLock = (nextPLocksRow ?? state.pLocks[partId])[idx];
        if (existingLock?.noteMidi !== clampedTarget) {
          if (!nextPLocksRow) nextPLocksRow = [...state.pLocks[partId]];
          nextPLocksRow[idx] = { ...(existingLock ?? {}), noteMidi: clampedTarget };
          if (!changedIndices.includes(idx)) changedIndices.push(idx);
        }
        if (state.fmNotes[partId][idx] !== clampedTarget) {
          if (!nextFmNotesRow) nextFmNotesRow = [...state.fmNotes[partId]];
          nextFmNotesRow[idx] = clampedTarget;
        }
      }
    }
  }

  return {
    steps: nextStepsRow ? { ...state.steps, [partId]: nextStepsRow } : state.steps,
    ratchets: nextRatchetsRow ? { ...state.ratchets, [partId]: nextRatchetsRow } : state.ratchets,
    conditions: nextConditionsRow
      ? { ...state.conditions, [partId]: nextConditionsRow }
      : state.conditions,
    pLocks: nextPLocksRow ? { ...state.pLocks, [partId]: nextPLocksRow } : state.pLocks,
    fmNotes: nextFmNotesRow ? { ...state.fmNotes, [partId]: nextFmNotesRow } : state.fmNotes,
    changedIndices,
  };
}

export function paintMasterStepRange(
  masterSteps: boolean[],
  fromIndex: number,
  toIndex: number,
  stepLimit: number,
  activeValue: boolean
): boolean[] {
  const safeLimit = clampPartStepCount(stepLimit);
  const indices = interpolateStepIndices(fromIndex, toIndex, safeLimit - 1);
  let next: boolean[] | null = null;
  for (const idx of indices) {
    if (masterSteps[idx] !== activeValue) {
      if (!next) next = [...masterSteps];
      next[idx] = activeValue;
    }
  }
  return next ?? masterSteps;
}

const METALLIC_HARMONICS = [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21] as const;

/**
 * Computes band-limited 6-oscillator metallic sample spanning 2–16 kHz harmonics plus
 * pairwise ring-modulated sidebands so precomputed hi-hat oscillators remain rich above
 * highpass cutoffs while staying alias-free and strictly bounded.
 */
export function computeBandlimitedMetallicSample(
  timeSec: number,
  ratios: readonly number[],
  pitchScale: number,
  maxFreqHz: number = 17500
): number {
  let sum = 0;
  const count = ratios.length;
  if (count === 0) return 0;
  const twoPi = Math.PI * 2;
  for (let r = 0; r < count; r++) {
    const baseFreq = ratios[r] * pitchScale;
    const w = twoPi * baseFreq * timeSec;
    for (let hi = 0; hi < METALLIC_HARMONICS.length; hi++) {
      const h = METALLIC_HARMONICS[hi];
      if (baseFreq * h >= maxFreqHz) break;
      const amp = 1 / Math.pow(h, 0.58);
      sum += (hi % 2 === 0 ? amp : -amp) * Math.sin(h * w);
    }
  }
  let ringSum = 0;
  const half = Math.floor(count / 2);
  for (let p = 0; p < half; p++) {
    const fA = Math.min(maxFreqHz * 0.48, ratios[p] * pitchScale * 5.2);
    const fB = Math.min(maxFreqHz * 0.48, ratios[p + half] * pitchScale * 4.1);
    ringSum += Math.sin(twoPi * fA * timeSec) * Math.sin(twoPi * fB * timeSec);
  }
  const linearPart = sum / (count * 5.2);
  const ringPart = half > 0 ? (ringSum / half) * 0.22 : 0;
  return linearPart + ringPart;
}

export interface HiHatFilterTargets {
  hpFreq: number;
  hpQ: number;
  bpFreq: number;
  bpQ: number;
  qGainComp: number;
  metallicGain: number;
  noiseGain: number;
}

export function computeHiHatFilterTargets(options: {
  cutoffHz: number;
  resonance: number;
  hatMode: HatMode;
  metallicAmt: number;
  pitchPercent: number;
  octaveFreqScale?: number;
  sampleRate?: number;
}): HiHatFilterTargets {
  const cutoff = Number.isFinite(options.cutoffHz)
    ? Math.max(2200, Math.min(13000, options.cutoffHz))
    : 7200;
  const qRaw = Number.isFinite(options.resonance)
    ? Math.max(0.7, Math.min(8.0, options.resonance))
    : 2.2;
  const qNorm = (qRaw - 0.7) / (8.0 - 0.7);
  const hpQ = Number((0.7 + qNorm * 4.2).toFixed(3));
  const bpQ = Number((0.7 + Math.pow(qNorm, 1.15) * 6.3).toFixed(3));
  const qGainComp = Number((1 / Math.sqrt(1 + qNorm * 1.1)).toFixed(4));

  const pitchRaw = Number.isFinite(options.pitchPercent) ? options.pitchPercent : 106;
  const pitchNorm = Math.max(0.5, Math.min(2.0, pitchRaw / 100));
  const grainFormant = 0.72 + (pitchNorm - 0.5) * 0.38;
  const modeShift = options.hatMode === 'sizzle' ? 1.08 : options.hatMode === 'open' ? 0.96 : 1.0;
  const octScale =
    options.octaveFreqScale !== undefined &&
    Number.isFinite(options.octaveFreqScale) &&
    options.octaveFreqScale > 0
      ? options.octaveFreqScale
      : 1;
  const safeSr =
    options.sampleRate !== undefined &&
    Number.isFinite(options.sampleRate) &&
    options.sampleRate >= 8000
      ? options.sampleRate
      : 48000;
  const nyquistMax = safeSr * 0.45;
  const baseHpFreq = Math.max(1800, Math.min(12500, cutoff * (0.88 + 0.12 * grainFormant)));
  const baseBpFreq = Math.max(2400, Math.min(15500, cutoff * 1.15 * grainFormant * modeShift));
  const hpFreq =
    octScale === 1
      ? Math.min(nyquistMax, baseHpFreq)
      : clampVoiceFrequencyHz(baseHpFreq * octScale, safeSr, 120);
  const bpFreq =
    octScale === 1
      ? Math.min(nyquistMax, baseBpFreq)
      : clampVoiceFrequencyHz(baseBpFreq * octScale, safeSr, 180);

  const rawMet = Number.isFinite(options.metallicAmt) ? options.metallicAmt : 0.74;
  const met = Math.max(0, Math.min(1, rawMet));
  const metallicGain = Number((met * 1.24).toFixed(4));
  const noiseGain = Number((0.94 * (1 - met * 0.78)).toFixed(4));

  return {
    hpFreq,
    hpQ,
    bpFreq,
    bpQ,
    qGainComp,
    metallicGain,
    noiseGain,
  };
}

export function clearPartInGrid(grid: StepGrid, partId: TrackId): StepGrid {
  return {
    ...grid,
    [partId]: Array(STEP_COUNT).fill(false),
  };
}

export function clearPartRatchets(ratchets: RatchetGrid, partId: TrackId): RatchetGrid {
  return {
    ...ratchets,
    [partId]: Array(STEP_COUNT).fill(1),
  };
}

export function clearPartConditions(
  conditions: TrigConditionGrid,
  partId: TrackId
): TrigConditionGrid {
  return {
    ...conditions,
    [partId]: Array(STEP_COUNT).fill('100%'),
  };
}

export function clearPartPLocks(
  pLocks: ParameterLockGrid,
  partId: TrackId
): ParameterLockGrid {
  return {
    ...pLocks,
    [partId]: Array(STEP_COUNT).fill(null),
  };
}

export type FmRandomScale = 'minor' | 'penta' | 'phryg' | 'chrom';
export type RandomizeScope = 'pattern' | 'groove' | 'chaos';

export const FM_RANDOM_SCALES: readonly FmRandomScale[] = ['minor', 'penta', 'phryg', 'chrom'];
export const RANDOMIZE_SCOPES: readonly RandomizeScope[] = ['pattern', 'groove', 'chaos'];

const SCALE_INTERVALS: Record<FmRandomScale, readonly number[]> = {
  minor: [0, 2, 3, 5, 7, 8, 10],
  penta: [0, 3, 5, 7, 10],
  phryg: [0, 1, 3, 5, 7, 8, 10],
  chrom: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
};

export function nextFmRandomScale(current: FmRandomScale): FmRandomScale {
  const idx = FM_RANDOM_SCALES.indexOf(current);
  return FM_RANDOM_SCALES[(idx + 1) % FM_RANDOM_SCALES.length];
}

export function getFmRandomScaleShortLabel(scale: FmRandomScale): string {
  switch (scale) {
    case 'minor':
      return 'MIN';
    case 'penta':
      return 'PNT';
    case 'phryg':
      return 'PHR';
    case 'chrom':
      return 'CHR';
  }
}

export function nextRandomizeScope(current: RandomizeScope): RandomizeScope {
  const idx = RANDOMIZE_SCOPES.indexOf(current);
  return RANDOMIZE_SCOPES[(idx + 1) % RANDOMIZE_SCOPES.length];
}

export function getRandomizeScopeShortLabel(scope: RandomizeScope): string {
  switch (scope) {
    case 'pattern':
      return 'NOTE';
    case 'groove':
      return '+LCK';
    case 'chaos':
      return 'CHAOS';
  }
}

export function clampScaleRoot(root: number): number {
  if (!Number.isFinite(root)) return 0;
  return ((Math.round(root) % 12) + 12) % 12;
}

export function nextScaleRoot(current: number): number {
  return (clampScaleRoot(current) + 1) % 12;
}

export function getScaleRootLabel(root: number): string {
  return SCALE_ROOT_NAMES[clampScaleRoot(root)];
}

export function isMidiInScale(
  midi: number,
  scale: FmRandomScale,
  scaleRoot: number = 0
): boolean {
  const intervals = SCALE_INTERVALS[scale];
  const rel = (((Math.round(midi) - clampScaleRoot(scaleRoot)) % 12) + 12) % 12;
  return intervals.includes(rel);
}

export function snapMidiToScale(
  midi: number,
  scale: FmRandomScale,
  scaleRoot: number = 0,
  minMidi: number = MIN_FM_MIDI,
  maxMidi: number = MAX_FM_MIDI
): number {
  const clamped = Math.max(minMidi, Math.min(maxMidi, Math.round(Number.isFinite(midi) ? midi : 48)));
  if (scale === 'chrom') return clamped;
  const root = clampScaleRoot(scaleRoot);
  const intervals = SCALE_INTERVALS[scale];
  let best = clamped;
  let bestDist = Infinity;
  for (let cand = minMidi; cand <= maxMidi; cand++) {
    const rel = (((cand - root) % 12) + 12) % 12;
    if (!intervals.includes(rel)) continue;
    const dist = Math.abs(cand - clamped);
    if (dist < bestDist) {
      bestDist = dist;
      best = cand;
      if (dist === 0) break;
    }
  }
  return best;
}

export function buildScaleNotePool(
  scale: FmRandomScale,
  minMidi = 36,
  maxMidi = 63,
  scaleRoot: number = 0
): number[] {
  const intervals = SCALE_INTERVALS[scale];
  const root = clampScaleRoot(scaleRoot);
  const pool: number[] = [];
  for (let midi = minMidi; midi <= maxMidi; midi++) {
    const rel = (((midi - root) % 12) + 12) % 12;
    if (intervals.includes(rel)) {
      pool.push(midi);
    }
  }
  return pool.length > 0 ? pool : [snapMidiToScale(48 + root, scale, root, minMidi, maxMidi)];
}

export function randomizeFmNotes(
  scale: FmRandomScale = 'chrom',
  scope: RandomizeScope = 'pattern',
  rng: () => number = Math.random,
  scaleRoot: number = 0
): number[] {
  const maxMidi = scope === 'chaos' ? 72 : 60;
  const minMidi = 36;
  const pool = buildScaleNotePool(scale, minMidi, maxMidi, scaleRoot);
  let lastPicked = -1;

  return Array.from({ length: STEP_COUNT }, () => {
    let pick = pool[Math.floor(rng() * pool.length) % pool.length];
    if (pool.length > 1 && pick === lastPicked && rng() < 0.72) {
      pick = pool[(pool.indexOf(pick) + 1 + Math.floor(rng() * (pool.length - 1))) % pool.length];
    }
    lastPicked = pick;
    return pick;
  });
}

export function randomizePartSteps(
  humorId: HumorId,
  rng: () => number = Math.random,
  stepCount: number = STEP_COUNT,
  scope: RandomizeScope = 'pattern'
): boolean[] {
  const limit = clampPartStepCount(stepCount);
  const densityBoost = scope === 'chaos' ? 0.16 : 0;
  const steps = Array.from({ length: STEP_COUNT }, (_, idx) => {
    if (idx >= limit) return false;
    const r = rng();
    if (humorId === 'kick') {
      return idx % 4 === 0 ? r < 0.78 + densityBoost * 0.5 : r < 0.16 + densityBoost;
    }
    if (humorId === 'snare') {
      return idx % 8 === 4 ? r < 0.85 : r < 0.18 + densityBoost;
    }
    if (humorId === 'hihat') {
      return idx % 2 === 0 ? r < 0.7 + densityBoost * 0.5 : r < 0.35 + densityBoost;
    }
    return r < 0.44 + densityBoost;
  });

  // Guarantee at least one active step inside the visible bar division
  if (limit >= 1 && !steps.slice(0, limit).some(Boolean)) {
    const fallbackIdx =
      humorId === 'snare' && limit > 4 ? 4 : Math.floor(rng() * limit) % limit;
    steps[fallbackIdx] = true;
  }
  return steps;
}

const FM_CARRIER_WAVES: readonly FmCarrierWave[] = [
  'sine',
  'triangle',
  'sawtooth',
  'square',
  'supersaw',
];
const GROOVE_CONDITIONS: readonly TrigCondition[] = ['75%', '50%', '1:2', '2:2', '1:4', '4:4'];
const GROOVE_RATCHETS = [2, 3, 4] as const;
const CHAOS_RATCHETS = [2, 3, 4, 6] as const;

export interface RandomizedTrackData {
  steps: boolean[];
  fmNotes?: number[];
  ratchets: number[];
  conditions: TrigCondition[];
  pLocks: Array<Partial<PartParams> | null>;
}

export function randomizePartTrackData(options: {
  humorId: HumorId;
  stepCount: number;
  scale?: FmRandomScale;
  scaleRoot?: number;
  scope?: RandomizeScope;
  rng?: () => number;
}): RandomizedTrackData {
  const {
    humorId,
    stepCount,
    scale = 'chrom',
    scaleRoot = 0,
    scope = 'pattern',
    rng = Math.random,
  } = options;
  const limit = clampPartStepCount(stepCount);
  const steps = randomizePartSteps(humorId, rng, limit, scope);
  const fmNotes = humorId === 'fmsynth' ? randomizeFmNotes(scale, scope, rng, scaleRoot) : undefined;
  const ratchets = Array(STEP_COUNT).fill(1);
  const conditions: TrigCondition[] = Array(STEP_COUNT).fill('100%');
  const pLocks: Array<Partial<PartParams> | null> = Array(STEP_COUNT).fill(null);

  if (scope !== 'pattern') {
    const ratchetProb = scope === 'chaos' ? 0.32 : 0.18;
    const condProb = scope === 'chaos' ? 0.3 : 0.18;
    const lockProb = scope === 'chaos' ? 0.55 : 0.32;
    const ratchetChoices = scope === 'chaos' ? CHAOS_RATCHETS : GROOVE_RATCHETS;

    for (let i = 0; i < limit; i++) {
      if (!steps[i]) continue;

      if (rng() < ratchetProb) {
        ratchets[i] = ratchetChoices[Math.floor(rng() * ratchetChoices.length)];
      }
      if (rng() < condProb) {
        conditions[i] = GROOVE_CONDITIONS[Math.floor(rng() * GROOVE_CONDITIONS.length)];
      }
      if (rng() < lockProb) {
        if (humorId === 'fmsynth') {
          const lock: Partial<PartParams> = {
            carrierWave: FM_CARRIER_WAVES[Math.floor(rng() * FM_CARRIER_WAVES.length)],
            fmIndex: Math.round(20 + rng() * 75),
            decay: Math.round(90 + rng() * (scope === 'chaos' ? 520 : 300)),
          };
          if (scope === 'chaos') {
            lock.modWave = FM_MOD_WAVES[Math.floor(rng() * FM_MOD_WAVES.length)];
            lock.drive = Math.round(rng() * 70);
          }
          pLocks[i] = lock;
        } else if (humorId === 'kick') {
          pLocks[i] = {
            pitch: Math.round(38 + rng() * 28),
            drive: Math.round(30 + rng() * 65),
          };
        } else if (humorId === 'snare') {
          pLocks[i] = {
            pitch: Math.round(130 + rng() * 140),
            fmDepth: Math.round(25 + rng() * 70),
          };
        } else {
          pLocks[i] = {
            cutoff: Math.round((3200 + rng() * 8800) / 100) * 100,
            decay: Math.round((45 + rng() * 280) / 5) * 5,
          };
        }
      }
    }
  }

  return {
    steps,
    fmNotes,
    ratchets,
    conditions,
    pLocks,
  };
}

export function randomizeHumorParams(
  humorId: HumorId,
  rng: () => number = Math.random,
  currentParams?: PartParams
): PartParams {
  const def = HUMOR_DEFINITIONS[humorId];
  const modeOpt = def.modeOptions[Math.floor(rng() * def.modeOptions.length)];
  const next: PartParams = {
    [def.modeKey]: modeOpt.value,
  };

  for (const knob of def.knobs) {
    if (knob.key === 'level' || knob.key === 'squelch' || knob.key === 'octInstability') {
      // Preserve each instrument's voice Level, Squelch gate, and Octave Instability across patch randomization
      const preservedVal = Number(currentParams?.[knob.key] ?? knob.defaultValue);
      next[knob.key] = clampParamValue(
        knob,
        Number.isFinite(preservedVal) ? preservedVal : knob.defaultValue
      );
      continue;
    }
    if (knob.key === 'pitch' && humorId === 'fmsynth') {
      // Never randomize FM Synth Root note — preserve current Root pitch cleanly
      const preserved = Number(currentParams?.pitch ?? knob.defaultValue);
      next.pitch = clampParamValue(knob, Number.isFinite(preserved) ? preserved : knob.defaultValue);
      continue;
    }
    const raw = knob.min + rng() * (knob.max - knob.min);
    next[knob.key] = clampParamValue(knob, raw);
  }

  // Preserve base octave tuning across Patch randomization
  next.octave = clampOctaveOffset(Number(currentParams?.octave ?? 0));

  if (humorId === 'kick') {
    next.kickMode = currentParams?.kickMode === 'tuned' ? 'tuned' : 'kick';
    const curTuned = Number(currentParams?.tunedNote ?? 36);
    next.tunedNote = Number.isFinite(curTuned) ? Math.max(21, Math.min(72, Math.round(curTuned))) : 36;
  }

  if (humorId === 'fmsynth') {
    next.glideOn = rng() < 0.45 ? 'on' : 'off';
    next.modWave = FM_MOD_WAVES[Math.floor(rng() * FM_MOD_WAVES.length)];
  }

  next.chorusMode = rng() < 0.72 ? 'off' : CHORUS_MODES[1 + (Math.floor(rng() * 3) % 3)];

  // Preserve per-voice Resonator settings across Patch randomization so unused resonators stay dry
  const resDef = RESONATOR_DEFINITIONS[humorId];
  const preservedTune = Number(currentParams?.resTune ?? resDef.tuneKnob.defaultValue);
  const preservedDecay = Number(currentParams?.resDecay ?? resDef.decayKnob.defaultValue);
  const preservedMix = Number(currentParams?.resMix ?? resDef.mixKnob.defaultValue);
  next.resKeyTrack = String(currentParams?.resKeyTrack ?? '1:1');
  next.resDetune = clampResonatorDetuneSemitones(Number(currentParams?.resDetune ?? 0));
  next.resTune = clampParamValue(
    resDef.tuneKnob,
    Number.isFinite(preservedTune) ? preservedTune : resDef.tuneKnob.defaultValue
  );
  next.resDecay = clampParamValue(
    resDef.decayKnob,
    Number.isFinite(preservedDecay) ? preservedDecay : resDef.decayKnob.defaultValue
  );
  next.resMix = clampParamValue(
    resDef.mixKnob,
    Number.isFinite(preservedMix) ? preservedMix : resDef.mixKnob.defaultValue
  );

  return next;
}

export function isPartAudible(
  partId: TrackId,
  muted: Record<TrackId, boolean>,
  soloed: Record<TrackId, boolean>
): boolean {
  const anySolo = TRACK_ORDER.some((id) => soloed[id]);
  if (anySolo) {
    return Boolean(soloed[partId]);
  }
  return !muted[partId];
}

/**
 * Smart 4-track solo toggle: if 3 tracks are already soloed and the user engages Solo
 * on the remaining 4th track, automatically disengages all solo flags so all 4 tracks
 * return cleanly to normal active playback without redundant solo lights lit.
 */
export function toggleTrackSoloWithAutoClear(
  soloed: Record<TrackId, boolean>,
  partId: TrackId
): Record<TrackId, boolean> {
  const nextValue = !soloed[partId];
  if (nextValue) {
    const othersAlreadySoloed = TRACK_ORDER.every((id) => id === partId || Boolean(soloed[id]));
    if (othersAlreadySoloed) {
      return {
        track1: false,
        track2: false,
        track3: false,
        track4: false,
      };
    }
  }
  return {
    ...soloed,
    [partId]: nextValue,
  };
}

export function clampParamValue(def: KnobDefinition, rawValue: number): number {
  if (!Number.isFinite(rawValue)) return def.defaultValue;
  const step = Number.isFinite(def.step) && def.step > 0 ? def.step : 1;
  const clamped = Math.max(def.min, Math.min(def.max, rawValue));
  const steps = Math.round((clamped - def.min) / step);
  const snapped = def.min + steps * step;
  // Avoid floating point drift like 2.7000000000000002 or rounding 0.01 step feedback
  const decimals = step < 0.05 ? 2 : step < 1 ? 1 : 0;
  return Number(Math.min(def.max, Math.max(def.min, snapped)).toFixed(decimals));
}

export function formatParamValue(def: KnobDefinition, value: number): string {
  if (def.unit === 'note') {
    return midiToNoteName(value);
  }
  if (def.unit === 'fb') {
    return value.toFixed(2);
  }
  if (def.unit === 'x') {
    return `${value.toFixed(1)}x`;
  }
  if (def.unit === 'Q') {
    return `${value.toFixed(1)} Q`;
  }
  if (def.unit === 'st') {
    return `${Math.round(value)} st`;
  }
  if (def.unit === 'Hz' && value >= 1000) {
    return `${(value / 1000).toFixed(1)}kHz`;
  }
  return `${Math.round(value)}${def.unit === '%' ? '%' : ` ${def.unit}`}`;
}

export function countActiveSteps(
  grid: StepGrid,
  partId: TrackId,
  stepLimit: number = STEP_COUNT
): number {
  const limit = clampPartStepCount(stepLimit);
  return grid[partId].slice(0, limit).filter(Boolean).length;
}

export function getKnobDefinition(humorId: HumorId, key: string): KnobDefinition | undefined {
  const main = HUMOR_DEFINITIONS[humorId].knobs.find((k) => k.key === key);
  if (main) return main;
  const resDef = RESONATOR_DEFINITIONS[humorId];
  if (key === resDef.tuneKnob.key) return resDef.tuneKnob;
  if (key === resDef.decayKnob.key) return resDef.decayKnob;
  if (key === resDef.mixKnob.key) return resDef.mixKnob;
  return undefined;
}

export function computeAdaptiveOversampleMode(saturationActive: boolean): '2x' | 'none' {
  return saturationActive ? '2x' : 'none';
}

export function shouldSkipInactiveResonatorUpdate(
  initialized: boolean,
  wasActive: boolean,
  nextActive: boolean
): boolean {
  return initialized && !wasActive && !nextActive;
}

export function shouldAnimateScope(
  isPlaying: boolean,
  nowMs: number,
  activeUntilMs: number
): boolean {
  return isPlaying || nowMs < activeUntilMs;
}

export type ArpMode =
  | 'up'
  | 'down'
  | 'updown'
  | 'downup'
  | 'converge'
  | 'diverge'
  | 'random'
  | 'order'
  | 'chord';
export type ArpRate = '1/8' | '1/16' | '1/16T' | '1/32';
export type ArpOctaveRange = 1 | 2 | 3 | 4;

export const ARP_MODES: readonly ArpMode[] = [
  'up',
  'down',
  'updown',
  'downup',
  'converge',
  'diverge',
  'random',
  'order',
  'chord',
];
export const ARP_RATES: readonly ArpRate[] = ['1/8', '1/16', '1/16T', '1/32'];
export const ARP_OCTAVE_OPTIONS: readonly ArpOctaveRange[] = [1, 2, 3, 4];

export function clampArpOctaves(val: number): ArpOctaveRange {
  if (!Number.isFinite(val)) return 1;
  const r = Math.max(1, Math.min(4, Math.round(val)));
  return r as ArpOctaveRange;
}

export function nextArpOctaves(current: ArpOctaveRange): ArpOctaveRange {
  const idx = ARP_OCTAVE_OPTIONS.indexOf(current);
  return ARP_OCTAVE_OPTIONS[(idx + 1) % ARP_OCTAVE_OPTIONS.length];
}

export function nextArpMode(mode: ArpMode): ArpMode {
  const idx = ARP_MODES.indexOf(mode);
  return ARP_MODES[(idx + 1) % ARP_MODES.length];
}

export function getArpModeLabel(mode: ArpMode): string {
  switch (mode) {
    case 'up':
      return 'UP';
    case 'down':
      return 'DN';
    case 'updown':
      return 'UP/DN';
    case 'downup':
      return 'DN/UP';
    case 'converge':
      return 'CONV';
    case 'diverge':
      return 'DIV';
    case 'random':
      return 'RND';
    case 'order':
      return 'ORDER';
    case 'chord':
      return 'CHORD';
  }
}

export function nextArpRate(rate: ArpRate): ArpRate {
  const idx = ARP_RATES.indexOf(rate);
  return ARP_RATES[(idx + 1) % ARP_RATES.length];
}

export function computeArpStepDurationSec(bpm: number, rate: ArpRate): number {
  const beatSec = 60 / clampBpm(bpm);
  switch (rate) {
    case '1/8':
      return beatSec * 0.5;
    case '1/16':
      return beatSec * 0.25;
    case '1/16T':
      return beatSec / 6;
    case '1/32':
      return beatSec * 0.125;
  }
}

export function buildArpNotePool(
  sourceNotes: readonly number[],
  octaves: ArpOctaveRange,
  preserveOrder: boolean = false
): number[] {
  if (!sourceNotes || sourceNotes.length === 0) return [];
  const safeOcts = clampArpOctaves(octaves);

  if (preserveOrder) {
    const baseOrdered: number[] = [];
    const seenBase = new Set<number>();
    for (let i = 0; i < sourceNotes.length; i++) {
      const n = sourceNotes[i];
      if (!Number.isFinite(n)) continue;
      const clamped = Math.max(MIN_KEYBOARD_MIDI, Math.min(MAX_FM_MIDI, Math.round(n)));
      if (!seenBase.has(clamped)) {
        seenBase.add(clamped);
        baseOrdered.push(clamped);
      }
    }
    const ordered: number[] = [];
    const seenAll = new Set<number>();
    for (let oct = 0; oct < safeOcts; oct++) {
      const shift = oct * 12;
      for (let i = 0; i < baseOrdered.length; i++) {
        const shifted = baseOrdered[i] + shift;
        if (shifted <= MAX_FM_MIDI && !seenAll.has(shifted)) {
          seenAll.add(shifted);
          ordered.push(shifted);
        }
      }
    }
    return ordered;
  }

  const unique = new Set<number>();
  for (let i = 0; i < sourceNotes.length; i++) {
    const n = sourceNotes[i];
    if (!Number.isFinite(n)) continue;
    const clamped = Math.max(MIN_KEYBOARD_MIDI, Math.min(MAX_FM_MIDI, Math.round(n)));
    for (let oct = 0; oct < safeOcts; oct++) {
      const shifted = clamped + oct * 12;
      if (shifted <= MAX_FM_MIDI) {
        unique.add(shifted);
      }
    }
  }
  return Array.from(unique).sort((a, b) => a - b);
}

function buildConvergeIndices(len: number): number[] {
  const out: number[] = [];
  let left = 0;
  let right = len - 1;
  while (left <= right) {
    out.push(left);
    if (left !== right) out.push(right);
    left += 1;
    right -= 1;
  }
  return out;
}

/**
 * Selects the note(s) to trigger on the current arpeggiator step across all 9 modes.
 * Returns an array (length 1 for single-note modes, full active chord for `'chord'`).
 */
export function selectNextArpNotes(
  pool: readonly number[],
  stepCounter: number,
  mode: ArpMode,
  prevMidi?: number | null,
  rng: () => number = Math.random
): number[] {
  const len = pool.length;
  if (len === 0) return [];
  if (mode === 'chord') {
    return [...pool];
  }
  if (len === 1) return [pool[0]];

  const safeStep = Math.max(0, Math.floor(stepCounter));
  if (mode === 'up' || mode === 'order') {
    return [pool[safeStep % len]];
  }
  if (mode === 'down') {
    return [pool[len - 1 - (safeStep % len)]];
  }
  if (mode === 'updown') {
    const period = (len - 1) * 2;
    const pos = safeStep % period;
    const idx = pos < len ? pos : period - pos;
    return [pool[idx]];
  }
  if (mode === 'downup') {
    const period = (len - 1) * 2;
    const pos = safeStep % period;
    const idx = pos < len ? len - 1 - pos : pos - len + 1;
    return [pool[idx]];
  }
  if (mode === 'converge') {
    const order = buildConvergeIndices(len);
    return [pool[order[safeStep % order.length]]];
  }
  if (mode === 'diverge') {
    const order = buildConvergeIndices(len).reverse();
    return [pool[order[safeStep % order.length]]];
  }

  // Random mode avoids immediate duplicate when >= 2 notes are available
  const candidates =
    prevMidi !== undefined && prevMidi !== null
      ? pool.filter((n) => n !== prevMidi)
      : pool;
  const pickFrom = candidates.length > 0 ? candidates : pool;
  const idx = Math.min(pickFrom.length - 1, Math.floor(rng() * pickFrom.length));
  return [pickFrom[idx]];
}

export function selectNextArpNote(
  pool: readonly number[],
  stepCounter: number,
  mode: ArpMode,
  prevMidi?: number | null,
  rng: () => number = Math.random
): number | null {
  const notes = selectNextArpNotes(pool, stepCounter, mode, prevMidi, rng);
  return notes.length > 0 ? notes[0] : null;
}

export function toggleArpLatchedNote(
  latchedNotes: readonly number[],
  midi: number,
  preserveOrder: boolean = false
): number[] {
  const clamped = Math.max(MIN_KEYBOARD_MIDI, Math.min(MAX_FM_MIDI, Math.round(midi)));
  if (latchedNotes.includes(clamped)) {
    return latchedNotes.filter((n) => n !== clamped);
  }
  const next = [...latchedNotes, clamped];
  return preserveOrder ? next : next.sort((a, b) => a - b);
}

export function mergeArpActiveNotes(
  heldNotes: readonly number[],
  latchedNotes: readonly number[],
  holdEnabled: boolean,
  preserveOrder: boolean = false
): number[] {
  const ordered: number[] = [];
  const seen = new Set<number>();
  const pushNote = (n: number) => {
    if (!Number.isFinite(n)) return;
    const clamped = Math.max(MIN_KEYBOARD_MIDI, Math.min(MAX_FM_MIDI, Math.round(n)));
    if (!seen.has(clamped)) {
      seen.add(clamped);
      ordered.push(clamped);
    }
  };
  if (holdEnabled) {
    for (let i = 0; i < latchedNotes.length; i++) pushNote(latchedNotes[i]);
  }
  for (let i = 0; i < heldNotes.length; i++) pushNote(heldNotes[i]);
  return preserveOrder ? ordered : ordered.sort((a, b) => a - b);
}

export function mapTimeToTrackStepIndex(
  hitTimeSec: number,
  barOriginSec: number,
  stepCount: number,
  multiplier: number,
  bpm: number,
  seqLength: number = STEP_COUNT
): number {
  const barDurSec = bpmToBarDurationSec(bpm, seqLength);
  const m = clampStepMultiplier(multiplier);
  const cycleBars = getMultiplierCycleBars(m);
  const elapsedBars = Math.max(0, (hitTimeSec - barOriginSec) / Math.max(0.05, barDurSec));
  const phiInCycle = (elapsedBars + 1e-4) % cycleBars;
  return getMultiplierStepAtBarPhase(phiInCycle, stepCount, m, seqLength);
}

export function computeClockBeatPulseActive(
  elapsedSec: number,
  bpm: number
): boolean {
  if (!Number.isFinite(elapsedSec) || elapsedSec < 0) return false;
  const safeBpm = clampBpm(bpm);
  const beatDurSec = 60 / safeBpm;
  const beats = elapsedSec / beatDurSec;
  const secIntoBeat = (beats - Math.floor(beats)) * beatDurSec;
  const pulseWindowSec = Math.min(0.14, beatDurSec * 0.45);
  return secIntoBeat < pulseWindowSec;
}

export interface BassDrumPitchEnvelope {
  kickMode: KickMode;
  baseHz: number;
  startHz: number;
  sweepTimeSec: number;
  sweepSemitones: number;
  tunedMidi: number;
}

export function computeBassDrumPitchEnvelope(
  params: PartParams,
  instabShift: number = 0,
  sampleRate: number = 48000
): BassDrumPitchEnvelope {
  const kickMode: KickMode = params.kickMode === 'tuned' ? 'tuned' : 'kick';
  const rawTuned = Number(params.tunedNote ?? 36);
  const tunedMidi = Number.isFinite(rawTuned)
    ? Math.max(21, Math.min(72, Math.round(rawTuned)))
    : 36;
  const rawKickPitch = Number(params.pitch ?? 46);
  const kickBaseHz = Number.isFinite(rawKickPitch)
    ? Math.max(24, Math.min(200, rawKickPitch))
    : 46;
  const { totalOctShift, freqScale } = computeOctaveFreqScale(
    Number(params.octave ?? 0),
    instabShift
  );
  const unscaledBaseHz = kickMode === 'tuned' ? midiToFreq(tunedMidi) : kickBaseHz;
  const baseHz = clampVoiceFrequencyHz(unscaledBaseHz * freqScale, sampleRate, 20);

  const rawSweepTime = Number(params.sweepTime ?? 44);
  const sweepTimeMs = Number.isFinite(rawSweepTime)
    ? Math.max(4, Math.min(450, rawSweepTime))
    : 44;
  const sweepTimeSec = sweepTimeMs / 1000;

  let sweepSemitones = 30;
  if (params.sweepAmt !== undefined && Number.isFinite(Number(params.sweepAmt))) {
    sweepSemitones = Math.max(0, Math.min(48, Number(params.sweepAmt)));
  } else if (params.sweep !== undefined && Number.isFinite(Number(params.sweep))) {
    const legacyTop = Math.max(unscaledBaseHz, unscaledBaseHz + Math.max(0, Number(params.sweep)));
    sweepSemitones = Math.max(
      0,
      Math.min(48, 12 * Math.log2(legacyTop / Math.max(20, unscaledBaseHz)))
    );
  }

  const rawStartHz = baseHz * Math.pow(2, sweepSemitones / 12);
  const startCapHz = totalOctShift === 0 ? 2400 : Math.min(sampleRate * 0.45, Math.max(2400, 2400 * freqScale));
  const startHz = clampVoiceFrequencyHz(Math.min(startCapHz, rawStartHz), sampleRate, baseHz);
  return {
    kickMode,
    baseHz,
    startHz,
    sweepTimeSec,
    sweepSemitones,
    tunedMidi: tunedMidi + totalOctShift * 12,
  };
}

export const CHORUS_MODES: readonly ChorusMode[] = ['off', '1', '2', '3'];

export function resolveChorusMode(params: PartParams): ChorusMode {
  const mode = params.chorusMode;
  if (mode === '1' || mode === '2' || mode === '3' || mode === 'off') {
    return mode;
  }
  return params.chorusOn === 'on' ? '1' : 'off';
}

export function nextChorusMode(current: ChorusMode | string | undefined): ChorusMode {
  const idx = CHORUS_MODES.indexOf(current as ChorusMode);
  return idx < 0 ? '1' : CHORUS_MODES[(idx + 1) % CHORUS_MODES.length];
}

export function getChorusModeLabel(mode: ChorusMode | string | undefined): string {
  switch (mode) {
    case '1':
      return '1';
    case '2':
      return '2';
    case '3':
      return '3';
    default:
      return 'OFF';
  }
}

export interface VoiceChorusTargets {
  active: boolean;
  mode: ChorusMode;
  hpfHz: number;
  baseDelayLSec: number;
  baseDelayRSec: number;
  lfoRateHz: number;
  depthSec: number;
  feedbackGain: number;
  wetGain: number;
  panSpread: number;
}

export function computeVoiceChorusTargets(mode: ChorusMode): VoiceChorusTargets {
  switch (mode) {
    case '1':
      return {
        active: true,
        mode: '1',
        hpfHz: 140,
        baseDelayLSec: 0.0085,
        baseDelayRSec: 0.0115,
        lfoRateHz: 0.45,
        depthSec: 0.0022,
        feedbackGain: 0,
        wetGain: 0.34,
        panSpread: 0.68,
      };
    case '2':
      return {
        active: true,
        mode: '2',
        hpfHz: 140,
        baseDelayLSec: 0.0155,
        baseDelayRSec: 0.0205,
        lfoRateHz: 0.85,
        depthSec: 0.0036,
        feedbackGain: 0.08,
        wetGain: 0.46,
        panSpread: 0.88,
      };
    case '3':
      return {
        active: true,
        mode: '3',
        hpfHz: 160,
        baseDelayLSec: 0.0048,
        baseDelayRSec: 0.0076,
        lfoRateHz: 2.4,
        depthSec: 0.0024,
        feedbackGain: 0.42,
        wetGain: 0.44,
        panSpread: 0.82,
      };
    default:
      return {
        active: false,
        mode: 'off',
        hpfHz: 140,
        baseDelayLSec: 0.0085,
        baseDelayRSec: 0.0115,
        lfoRateHz: 0.45,
        depthSec: 0,
        feedbackGain: 0,
        wetGain: 0,
        panSpread: 0.72,
      };
  }
}


/**
 * Pure conflict guard for collaborative REC mode:
 * When the local performer has armed REC and locked `trackId` for capture,
 * incoming peer step/note/P-lock writes targeting that track MUST be ignored/rejected
 * to prevent destructive overwrites while live notes are being recorded.
 */
export function resolvePeerStepWriteAllowed(
  localRecLockedTracks: Readonly<Partial<Record<TrackId, boolean>>> | null | undefined,
  trackId: TrackId
): boolean {
  if (!localRecLockedTracks) return true;
  return !localRecLockedTracks[trackId];
}

export const MIN_TUNED_KICK_MIDI = 21; // A0
export const MAX_TUNED_KICK_MIDI = 72; // C5

/**
 * Resolves a quantized MIDI pitch for Bass Drum TUNED mode from a chosen pitch class
 * (0 = C .. 11 = B) while preserving the current octave and clamping safely to A0..C5.
 */
export function computeTunedKickPitchFromNoteOctave(
  currentMidi: number,
  pitchClass: number,
  scale: FmRandomScale,
  scaleRoot: number = 0
): number {
  const safeCurrent = Math.max(
    MIN_TUNED_KICK_MIDI,
    Math.min(MAX_TUNED_KICK_MIDI, Math.round(Number.isFinite(currentMidi) ? currentMidi : 36))
  );
  const pc = ((Math.round(pitchClass) % 12) + 12) % 12;
  const currentOctaveBase = Math.floor(safeCurrent / 12) * 12;
  let candidate = currentOctaveBase + pc;
  if (candidate < MIN_TUNED_KICK_MIDI) candidate += 12;
  if (candidate > MAX_TUNED_KICK_MIDI) candidate -= 12;
  return snapMidiToScale(
    candidate,
    scale,
    scaleRoot,
    MIN_TUNED_KICK_MIDI,
    MAX_TUNED_KICK_MIDI
  );
}

/**
 * Shifts Bass Drum TUNED pitch by octaveDelta octaves within A0..C5, quantized to scale + root.
 */
export function shiftTunedKickOctave(
  currentMidi: number,
  octaveDelta: number,
  scale: FmRandomScale,
  scaleRoot: number = 0
): number {
  const safeCurrent = Math.max(
    MIN_TUNED_KICK_MIDI,
    Math.min(MAX_TUNED_KICK_MIDI, Math.round(Number.isFinite(currentMidi) ? currentMidi : 36))
  );
  const target = safeCurrent + Math.round(octaveDelta) * 12;
  return snapMidiToScale(
    target,
    scale,
    scaleRoot,
    MIN_TUNED_KICK_MIDI,
    MAX_TUNED_KICK_MIDI
  );
}

export const CHASSIS_DESIGN_WIDTH = 1360;
export const CHASSIS_DESIGN_HEIGHT = 800;

export interface ChassisViewportScale {
  scaled: boolean;
  scale: number;
  baseWidth: number;
  baseHeight: number;
}

/**
 * Computes proportional desktop viewport scaling so 15"+ laptops and wide monitors
 * fill the screen edge-to-edge without black bars while locking aspect ratio and
 * leaving mobile (<768px) and compact tablets (<=1360x800) in their native 1:1 fluid layout.
 */
export function computeChassisViewportScale(
  viewportWidth: number,
  viewportHeight: number
): ChassisViewportScale {
  if (
    !Number.isFinite(viewportWidth) ||
    !Number.isFinite(viewportHeight) ||
    viewportWidth < 768
  ) {
    return {
      scaled: false,
      scale: 1,
      baseWidth: CHASSIS_DESIGN_WIDTH,
      baseHeight: CHASSIS_DESIGN_HEIGHT,
    };
  }
  const pad = 8;
  const availW = Math.max(760, viewportWidth - pad);
  const availH = Math.max(540, viewportHeight - pad);

  if (availW <= CHASSIS_DESIGN_WIDTH && availH <= CHASSIS_DESIGN_HEIGHT) {
    return {
      scaled: false,
      scale: 1,
      baseWidth: CHASSIS_DESIGN_WIDTH,
      baseHeight: CHASSIS_DESIGN_HEIGHT,
    };
  }

  const rawScale = Math.min(availW / CHASSIS_DESIGN_WIDTH, availH / CHASSIS_DESIGN_HEIGHT);
  if (rawScale <= 1.005) {
    return {
      scaled: false,
      scale: 1,
      baseWidth: CHASSIS_DESIGN_WIDTH,
      baseHeight: CHASSIS_DESIGN_HEIGHT,
    };
  }
  const clampedScale = Number(Math.min(2.4, rawScale).toFixed(4));
  return {
    scaled: true,
    scale: clampedScale,
    baseWidth: CHASSIS_DESIGN_WIDTH,
    baseHeight: CHASSIS_DESIGN_HEIGHT,
  };
}


