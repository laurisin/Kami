export type HumorId = 'kick' | 'snare' | 'hihat' | 'fmsynth';
export type TrackId = 'track1' | 'track2' | 'track3' | 'track4';
// Backwards-compatible alias where engine/part types are referenced
export type PartId = TrackId;

export type KickSubMode = 'deep' | 'punch' | 'overdrive';
export type SnareWireTone = 'tight' | 'crisp' | 'trash';
export type HatMode = 'closed' | 'open' | 'sizzle';
export type FmCarrierWave = 'sine' | 'triangle' | 'sawtooth' | 'square' | 'supersaw';
export type FmModWave = 'sine' | 'triangle' | 'sawtooth';
export type ResonatorKeyTrackMode = '1:1' | 'octUp' | 'octDown' | 'off';
export type FmResKeyTrackMode = ResonatorKeyTrackMode | 'fifthUp';
export type KickMode = 'kick' | 'tuned';
export type ChorusMode = 'off' | '1' | '2' | '3';
export type QuantizeGridMode = '1/2x' | '1x' | '2x' | '3x' | '4x';
export const QUANTIZE_GRID_MODES: readonly QuantizeGridMode[] = [
  '1/2x',
  '1x',
  '2x',
  '3x',
  '4x',
];
export const DEFAULT_QUANTIZE_GRID: QuantizeGridMode = '1x';

export const RESONATOR_DETUNE_KNOB: KnobDefinition = {
  key: 'resDetune',
  label: 'Detune',
  min: -12,
  max: 12,
  step: 0.5,
  defaultValue: 0,
  unit: 'st',
};

export const SCALE_ROOT_NAMES = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
] as const;

export interface KnobDefinition {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  unit: 'Hz' | 'ms' | '%' | 'x' | 'Q' | 'note' | 'fb' | 'st';
}

export interface ModeOption<T extends string = string> {
  value: T;
  label: string;
}

export interface HumorDefinition {
  id: HumorId;
  name: string;
  shortName: string;
  humorLabel: string;
  engineLabel: string;
  accentHex: string;
  knobs: KnobDefinition[];
  modeLabel: string;
  modeKey: string;
  modeOptions: ModeOption[];
  defaultMode: string;
}

export interface PartParams {
  [key: string]: number | string;
}

export type TrackHumorMap = Record<TrackId, HumorId>;
export type AllTrackParams = Record<TrackId, Record<HumorId, PartParams>>;
export type QuantizeTarget = 'master' | TrackId;

export const TRACK_ORDER: TrackId[] = ['track1', 'track2', 'track3', 'track4'];
export const HUMOR_ORDER: HumorId[] = ['kick', 'snare', 'hihat', 'fmsynth'];

export const DEFAULT_TRACK_HUMORS: TrackHumorMap = {
  track1: 'kick',
  track2: 'snare',
  track3: 'hihat',
  track4: 'fmsynth',
};

export const STEP_COUNT = 16;
export const MIN_OCTAVE_OFFSET = -2;
export const MAX_OCTAVE_OFFSET = 2;
export const OCTAVE_OFFSET_OPTIONS = [-2, -1, 0, 1, 2] as const;
export type OctaveOffset = (typeof OCTAVE_OFFSET_OPTIONS)[number];
export const MIN_QUANTIZE_PERCENT = 0;
export const MAX_QUANTIZE_PERCENT = 100;
export const MIN_STEP_MULTIPLIER = 0.25;
export const MAX_STEP_MULTIPLIER = 16;
export const STEP_MULTIPLIER_PRESETS = [1, 1.5, 2, 2.5, 3, 4] as const;

export interface RationalMultiplierPreset {
  id: string;
  display: string;
  value: number;
  label: string | null;
}

export const RATIONAL_MULTIPLIER_PRESETS: readonly RationalMultiplierPreset[] = [
  { id: '4_3', display: '4/3', value: 4 / 3, label: '4/3' },
  { id: '3_2', display: '3/2', value: 3 / 2, label: '3/2' },
  { id: '2_3', display: '2/3', value: 2 / 3, label: '2/3' },
  { id: '3_4', display: '3/4', value: 3 / 4, label: '3/4' },
  { id: '5_4', display: '5/4', value: 5 / 4, label: '5/4' },
  { id: '1', display: '1x', value: 1, label: null },
  { id: '1.5', display: '1.5x', value: 1.5, label: null },
  { id: '2', display: '2x', value: 2, label: null },
] as const;

export type StepMultipliers = Record<TrackId, number>;
export type StepMultiplierLabels = Record<TrackId, string | null>;

export const DEFAULT_STEP_MULTIPLIERS: StepMultipliers = {
  track1: 1,
  track2: 1,
  track3: 1,
  track4: 1,
};

export const DEFAULT_STEP_MULTIPLIER_LABELS: StepMultiplierLabels = {
  track1: null,
  track2: null,
  track3: null,
  track4: null,
};

export const DEFAULT_MIXER_LEVELS: Record<TrackId, number> = {
  track1: 80,
  track2: 80,
  track3: 80,
  track4: 80,
};

export const DEFAULT_MIXER_PANS: Record<TrackId, number> = {
  track1: 0,
  track2: 0,
  track3: 0,
  track4: 0,
};

export const DEFAULT_QUANTIZE_LEVELS: Record<TrackId, number> = {
  track1: 0,
  track2: 0,
  track3: 0,
  track4: 0,
};

export type DistortionMode = 'tape' | 'fuzz' | 'fold' | 'shred' | 'crush' | 'chaos';
export type ReverbPosition = 'post' | 'pre';

export interface MasterFxParams {
  bypass: boolean;
  scPump: number; // 0..100 % kick sidechain ducking
  compThresh: number; // -42..0 dB
  compRatio: number; // 1..20 :1
  compRelease: number; // 40..600 ms
  distDrive: number; // 0..100 %
  distMode: DistortionMode;
  distTone: number; // 800..20000 Hz (20000 = OPEN)
  makeupGain: number; // -6..12 dB
  reverbBypass: boolean; // Active at 10% wet by default
  reverbPosition: ReverbPosition; // 'post' = end of chain, 'pre' = behind bus effects
  reverbMix: number; // 0..100 %
  reverbDecay: number; // 0..100 %
  reverbLowCut: number; // 20..3000 Hz
  reverbPreDelaySync: boolean;
  reverbPreDelayMs: number; // 0..250 ms (manual mode for Line A Echo)
  reverbPreDelayTrack: QuantizeTarget; // 'master' | 'track1'..'track4' when synced (Line A)
  reverbPreDelayDiv: number; // step multiplier when synced (1/32..1/1) for Line A
  reverbLineBSync: boolean;
  reverbLineBMs: number; // 0..250 ms (manual mode for Line B Diffuse Tank)
  reverbLineBTrack: QuantizeTarget; // 'master' | 'track1'..'track4' when synced (Line B)
  reverbLineBDiv: number; // step multiplier when synced (1/32..1/1) for Line B
}

export const DEFAULT_MASTER_FX: MasterFxParams = {
  bypass: false,
  scPump: 10,
  compThresh: -6,
  compRatio: 2,
  compRelease: 140,
  distDrive: 0,
  distMode: 'tape',
  distTone: 20000,
  makeupGain: 0,
  reverbBypass: false,
  reverbPosition: 'post',
  reverbMix: 10,
  reverbDecay: 48,
  reverbLowCut: 660,
  reverbPreDelaySync: true,
  reverbPreDelayMs: 12,
  reverbPreDelayTrack: 'track1',
  reverbPreDelayDiv: 2, // 1/8 default for Line A
  reverbLineBSync: true,
  reverbLineBMs: 42,
  reverbLineBTrack: 'master',
  reverbLineBDiv: 3, // 1/8D polyrhythmic default for Line B
};

export interface MasterKnobDefinition {
  key: keyof Omit<
    MasterFxParams,
    | 'distMode'
    | 'bypass'
    | 'reverbBypass'
    | 'reverbPosition'
    | 'reverbPreDelaySync'
    | 'reverbPreDelayTrack'
    | 'reverbPreDelayDiv'
    | 'reverbLineBSync'
    | 'reverbLineBTrack'
    | 'reverbLineBDiv'
  >;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  unit: 'dB' | 'ms' | '%' | 'Hz' | ':1';
}

export const MASTER_FX_KNOBS: MasterKnobDefinition[] = [
  { key: 'scPump', label: 'SC PUMP T1', min: 0, max: 100, step: 1, defaultValue: 10, unit: '%' },
  { key: 'compThresh', label: 'Thresh', min: -42, max: 0, step: 1, defaultValue: -6, unit: 'dB' },
  { key: 'compRelease', label: 'Release', min: 40, max: 600, step: 5, defaultValue: 140, unit: 'ms' },
  { key: 'distDrive', label: 'Crunch', min: 0, max: 100, step: 1, defaultValue: 0, unit: '%' },
  { key: 'distTone', label: 'Tone', min: 800, max: 20000, step: 50, defaultValue: 20000, unit: 'Hz' },
  { key: 'makeupGain', label: 'Makeup', min: -6, max: 12, step: 1, defaultValue: 0, unit: 'dB' },
];

export const PLATE_REVERB_KNOBS: MasterKnobDefinition[] = [
  { key: 'reverbDecay', label: 'Decay', min: 0, max: 100, step: 1, defaultValue: 48, unit: '%' },
  { key: 'reverbLowCut', label: 'LoCut', min: 20, max: 3000, step: 10, defaultValue: 660, unit: 'Hz' },
  { key: 'reverbPreDelayMs', label: 'Line A', min: 0, max: 250, step: 1, defaultValue: 12, unit: 'ms' },
  { key: 'reverbLineBMs', label: 'Line B', min: 0, max: 250, step: 1, defaultValue: 42, unit: 'ms' },
  { key: 'reverbMix', label: 'Mix', min: 0, max: 100, step: 1, defaultValue: 10, unit: '%' },
];

export const DISTORTION_MODES: ModeOption<DistortionMode>[] = [
  { value: 'tape', label: 'Tape' },
  { value: 'fuzz', label: 'Fuzz' },
  { value: 'fold', label: 'Fold' },
  { value: 'shred', label: 'Shred' },
  { value: 'crush', label: 'Crush' },
  { value: 'chaos', label: 'Chaos' },
];

export const HUMOR_DEFINITIONS: Record<HumorId, HumorDefinition> = {
  kick: {
    id: 'kick',
    name: 'Bass Drum',
    shortName: 'BD',
    humorLabel: 'Choleric',
    engineLabel: 'Analog Sub + Waveshaper',
    accentHex: '#FF6200',
    modeLabel: 'Sub Drive',
    modeKey: 'subMode',
    defaultMode: 'deep',
    modeOptions: [
      { value: 'deep', label: 'Deep Sub' },
      { value: 'punch', label: 'Punch' },
      { value: 'overdrive', label: 'Overdrive' },
    ],
    knobs: [
      { key: 'pitch', label: 'Pitch', min: 34, max: 80, step: 1, defaultValue: 46, unit: 'Hz' },
      { key: 'sweepAmt', label: 'Swp Amt', min: 0, max: 48, step: 1, defaultValue: 30, unit: 'st' },
      { key: 'sweepTime', label: 'Swp Time', min: 4, max: 450, step: 2, defaultValue: 44, unit: 'ms' },
      { key: 'decay', label: 'Decay', min: 90, max: 850, step: 10, defaultValue: 240, unit: 'ms' },
      { key: 'drive', label: 'Fatness', min: 0, max: 100, step: 1, defaultValue: 58, unit: '%' },
      { key: 'click', label: 'Beater', min: 0, max: 100, step: 1, defaultValue: 45, unit: '%' },
      { key: 'squelch', label: 'Squelch', min: 0, max: 100, step: 1, defaultValue: 0, unit: '%' },
      { key: 'octInstability', label: 'Oct Instab', min: 0, max: 100, step: 1, defaultValue: 0, unit: '%' },
      { key: 'level', label: 'Level', min: 0, max: 100, step: 1, defaultValue: 88, unit: '%' },
    ],
  },
  snare: {
    id: 'snare',
    name: 'FM Snare',
    shortName: 'SD',
    humorLabel: 'Sanguine',
    engineLabel: '2-Op FM Snap + Tight Wires',
    accentHex: '#00D0FF',
    modeLabel: 'Wire Tone',
    modeKey: 'wireTone',
    defaultMode: 'crisp',
    modeOptions: [
      { value: 'tight', label: 'Tight' },
      { value: 'crisp', label: 'Crisp' },
      { value: 'trash', label: 'Trash' },
    ],
    knobs: [
      { key: 'pitch', label: 'Pitch', min: 110, max: 300, step: 2, defaultValue: 196, unit: 'Hz' },
      { key: 'fmDepth', label: 'FM Depth', min: 0, max: 100, step: 1, defaultValue: 74, unit: '%' },
      { key: 'ratio', label: 'Ratio', min: 0.5, max: 7.5, step: 0.1, defaultValue: 2.3, unit: 'x' },
      { key: 'snappy', label: 'Snappy', min: 0, max: 100, step: 1, defaultValue: 76, unit: '%' },
      { key: 'decay', label: 'Decay', min: 60, max: 480, step: 5, defaultValue: 135, unit: 'ms' },
      { key: 'squelch', label: 'Squelch', min: 0, max: 100, step: 1, defaultValue: 0, unit: '%' },
      { key: 'octInstability', label: 'Oct Instab', min: 0, max: 100, step: 1, defaultValue: 0, unit: '%' },
      { key: 'level', label: 'Level', min: 0, max: 100, step: 1, defaultValue: 84, unit: '%' },
    ],
  },
  hihat: {
    id: 'hihat',
    name: 'Hi-Hat',
    shortName: 'HH',
    humorLabel: 'Phlegmatic',
    engineLabel: '6-Osc Metallic + Resonant Filter',
    accentHex: '#9D4EDD',
    modeLabel: 'Hat Mode',
    modeKey: 'hatMode',
    defaultMode: 'closed',
    modeOptions: [
      { value: 'closed', label: 'Closed' },
      { value: 'open', label: 'Open' },
      { value: 'sizzle', label: 'Sizzle' },
    ],
    knobs: [
      { key: 'pitch', label: 'Grain', min: 50, max: 200, step: 2, defaultValue: 106, unit: '%' },
      { key: 'metallic', label: 'Metallic', min: 0, max: 100, step: 1, defaultValue: 74, unit: '%' },
      { key: 'cutoff', label: 'Cutoff', min: 2200, max: 13000, step: 100, defaultValue: 7200, unit: 'Hz' },
      { key: 'resonance', label: 'Reso', min: 0.7, max: 8.0, step: 0.1, defaultValue: 2.2, unit: 'Q' },
      { key: 'decay', label: 'Decay', min: 25, max: 620, step: 5, defaultValue: 55, unit: 'ms' },
      { key: 'squelch', label: 'Squelch', min: 0, max: 100, step: 1, defaultValue: 0, unit: '%' },
      { key: 'octInstability', label: 'Oct Instab', min: 0, max: 100, step: 1, defaultValue: 0, unit: '%' },
      { key: 'level', label: 'Level', min: 0, max: 100, step: 1, defaultValue: 84, unit: '%' },
    ],
  },
  fmsynth: {
    id: 'fmsynth',
    name: 'FM Synth',
    shortName: 'FM',
    humorLabel: 'Melancholic',
    engineLabel: 'True Mono 2-Op FM + Glide',
    accentHex: '#10B981',
    modeLabel: 'Carrier',
    modeKey: 'carrierWave',
    defaultMode: 'triangle',
    modeOptions: [
      { value: 'sine', label: 'Sine' },
      { value: 'triangle', label: 'Tri' },
      { value: 'sawtooth', label: 'Saw' },
      { value: 'square', label: 'Sqr' },
      { value: 'supersaw', label: 'Supersaw' },
    ],
    knobs: [
      { key: 'pitch', label: 'Root', min: 24, max: 72, step: 1, defaultValue: 48, unit: 'note' },
      { key: 'ratio', label: 'Ratio', min: 0.5, max: 8, step: 0.5, defaultValue: 2.0, unit: 'x' },
      { key: 'fmIndex', label: 'Mod Index', min: 0, max: 100, step: 1, defaultValue: 62, unit: '%' },
      { key: 'modEnv', label: 'Mod Env', min: 20, max: 500, step: 5, defaultValue: 95, unit: 'ms' },
      { key: 'drive', label: 'Drive', min: 0, max: 100, step: 1, defaultValue: 0, unit: '%' },
      { key: 'glideTime', label: 'Glide', min: 0, max: 150, step: 1, defaultValue: 35, unit: 'ms' },
      { key: 'decay', label: 'Decay', min: 60, max: 950, step: 10, defaultValue: 175, unit: 'ms' },
      { key: 'squelch', label: 'Squelch', min: 0, max: 100, step: 1, defaultValue: 0, unit: '%' },
      { key: 'octInstability', label: 'Oct Instab', min: 0, max: 100, step: 1, defaultValue: 0, unit: '%' },
      { key: 'level', label: 'Level', min: 0, max: 100, step: 1, defaultValue: 86, unit: '%' },
    ],
  },
};

export interface ResonatorDefinition {
  humorId: HumorId;
  title: string;
  dampingHz: number;
  maxFeedback: number;
  tuneKnob: KnobDefinition;
  decayKnob: KnobDefinition;
  mixKnob: KnobDefinition;
}

export const RESONATOR_DEFINITIONS: Record<HumorId, ResonatorDefinition> = {
  kick: {
    humorId: 'kick',
    title: 'Sub Body',
    dampingHz: 450,
    maxFeedback: 0.88,
    tuneKnob: {
      key: 'resTune',
      label: 'Tune',
      min: 40,
      max: 160,
      step: 1,
      defaultValue: 55,
      unit: 'Hz',
    },
    decayKnob: {
      key: 'resDecay',
      label: 'Decay',
      min: 0,
      max: 0.88,
      step: 0.01,
      defaultValue: 0.62,
      unit: 'fb',
    },
    mixKnob: {
      key: 'resMix',
      label: 'Mix',
      min: 0,
      max: 100,
      step: 1,
      defaultValue: 0,
      unit: '%',
    },
  },
  snare: {
    humorId: 'snare',
    title: 'Wire / Shell',
    dampingHz: 3200,
    maxFeedback: 0.86,
    tuneKnob: {
      key: 'resTune',
      label: 'Tune',
      min: 120,
      max: 450,
      step: 2,
      defaultValue: 220,
      unit: 'Hz',
    },
    decayKnob: {
      key: 'resDecay',
      label: 'Decay',
      min: 0,
      max: 0.86,
      step: 0.01,
      defaultValue: 0.58,
      unit: 'fb',
    },
    mixKnob: {
      key: 'resMix',
      label: 'Mix',
      min: 0,
      max: 100,
      step: 1,
      defaultValue: 0,
      unit: '%',
    },
  },
  hihat: {
    humorId: 'hihat',
    title: 'Metallic Chime',
    dampingHz: 8500,
    maxFeedback: 0.87,
    tuneKnob: {
      key: 'resTune',
      label: 'Tune',
      min: 300,
      max: 2000,
      step: 10,
      defaultValue: 880,
      unit: 'Hz',
    },
    decayKnob: {
      key: 'resDecay',
      label: 'Decay',
      min: 0,
      max: 0.87,
      step: 0.01,
      defaultValue: 0.64,
      unit: 'fb',
    },
    mixKnob: {
      key: 'resMix',
      label: 'Mix',
      min: 0,
      max: 100,
      step: 1,
      defaultValue: 0,
      unit: '%',
    },
  },
  fmsynth: {
    humorId: 'fmsynth',
    title: 'Pipe / Reed',
    dampingHz: 2400,
    maxFeedback: 0.84,
    tuneKnob: {
      key: 'resTune',
      label: 'Tune',
      min: 55,
      max: 880,
      step: 1,
      defaultValue: 220,
      unit: 'Hz',
    },
    decayKnob: {
      key: 'resDecay',
      label: 'Decay',
      min: 0,
      max: 0.84,
      step: 0.01,
      defaultValue: 0.60,
      unit: 'fb',
    },
    mixKnob: {
      key: 'resMix',
      label: 'Mix',
      min: 0,
      max: 100,
      step: 1,
      defaultValue: 0,
      unit: '%',
    },
  },
};

export function createDefaultHumorParams(humorId: HumorId): PartParams {
  const def = HUMOR_DEFINITIONS[humorId];
  const resDef = RESONATOR_DEFINITIONS[humorId];
  const params: PartParams = {
    [def.modeKey]: def.defaultMode,
    chorusMode: 'off',
    octave: 0,
    resKeyTrack: '1:1',
    resDetune: RESONATOR_DETUNE_KNOB.defaultValue,
  };
  if (humorId === 'kick') {
    params.kickMode = 'kick';
    params.tunedNote = 36;
  }
  if (humorId === 'fmsynth') {
    params.glideOn = 'off';
    params.modWave = 'sine';
  }
  for (const knob of def.knobs) {
    params[knob.key] = knob.defaultValue;
  }
  params[resDef.tuneKnob.key] = resDef.tuneKnob.defaultValue;
  params[resDef.decayKnob.key] = resDef.decayKnob.defaultValue;
  params[resDef.mixKnob.key] = resDef.mixKnob.defaultValue;
  return params;
}

/**
 * Expanded 12-color high-contrast dark-theme accent palette.
 * First 4 entries match the signature instrument colors (Flame Orange, Electric Cyan,
 * Neon Violet, Emerald), followed by 8 vivid distinct hues assigned dynamically whenever
 * multiple slots load the same instrument.
 */
export const EXPANDED_SLOT_PALETTE: readonly string[] = [
  '#FF6200', // 1. Flame Orange (Bass Drum default)
  '#00D0FF', // 2. Electric Cyan (FM Snare default)
  '#9D4EDD', // 3. Neon Violet (Hi-Hat default)
  '#10B981', // 4. Emerald (Micro FM Synth default)
  '#FF2E93', // 5. Hot Magenta
  '#C6FF00', // 6. Acid Lime
  '#FFB800', // 7. Solar Gold
  '#FF4D5A', // 8. Signal Coral
  '#14F1D9', // 9. Cyber Teal
  '#4D7CFE', // 10. Cobalt Blue
  '#FF8C42', // 11. Tangerine
  '#E879F9', // 12. Orchid Pink
] as const;

/**
 * Dynamically resolves a unique, unmistakable accent hex color for every active track slot (T1..T4).
 * - Pass 1 preserves each instrument's signature default color for its first active slot.
 * - Pass 2 assigns any duplicate instrument slot a distinct unused color from EXPANDED_SLOT_PALETTE
 *   (prioritizing indices 4..11 first so duplicate slots never steal another voice's default hue).
 */
export function resolveTrackAccentColors(
  trackHumors: TrackHumorMap
): Record<TrackId, string> {
  const result = {} as Record<TrackId, string>;
  const used = new Set<string>();
  const unassigned: TrackId[] = [];

  for (const trackId of TRACK_ORDER) {
    const humor = trackHumors[trackId];
    const sigColor = HUMOR_DEFINITIONS[humor]?.accentHex ?? EXPANDED_SLOT_PALETTE[0];
    if (!used.has(sigColor)) {
      result[trackId] = sigColor;
      used.add(sigColor);
    } else {
      unassigned.push(trackId);
    }
  }

  if (unassigned.length > 0) {
    const overflowOrder = [
      ...EXPANDED_SLOT_PALETTE.slice(4),
      ...EXPANDED_SLOT_PALETTE.slice(0, 4),
    ];
    for (const trackId of unassigned) {
      const picked =
        overflowOrder.find((hex) => !used.has(hex)) ?? EXPANDED_SLOT_PALETTE[4];
      result[trackId] = picked;
      used.add(picked);
    }
  }

  return result;
}

export function createDefaultTrackParams(): AllTrackParams {
  const result = {} as AllTrackParams;
  for (const trackId of TRACK_ORDER) {
    result[trackId] = {
      kick: createDefaultHumorParams('kick'),
      snare: createDefaultHumorParams('snare'),
      hihat: createDefaultHumorParams('hihat'),
      fmsynth: createDefaultHumorParams('fmsynth'),
    };
  }
  return result;
}
