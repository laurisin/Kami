import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ARP_MODES,
  ARP_RATES,
  ArpMode,
  ArpOctaveRange,
  ArpRate,
  bpmToBarDurationSec,
  clampArpOctaves,
  clampBpm,
  clampMixerLevel,
  clampMixerPan,
  clampOctaveOffset,
  clampOctInstabilityPercent,
  clampPartStepCount,
  clampQuantizeGridMode,
  clampRatchetCount,
  clampSquelchPercent,
  clampStepMultiplier,
  clampSwing,
  createDefaultMixerPans,
  createDefaultStepMultiplierLabels,
  FM_RANDOM_SCALES,
  FmRandomScale,
  normalizeBinaryQuantize,
  normalizeStepMultiplierLabel,
  parseStepMultiplierInput,
  RANDOMIZE_SCOPES,
  RandomizeScope,
  resolvePeerStepWriteAllowed,
  SequencerState,
  TRIG_CONDITIONS,
  TrigCondition,
} from '../audio/sequencerLogic';
import {
  DEFAULT_MASTER_FX,
  DEFAULT_QUANTIZE_GRID,
  HUMOR_ORDER,
  HumorId,
  MASTER_FX_KNOBS,
  MasterFxParams,
  PartParams,
  PLATE_REVERB_KNOBS,
  QuantizeGridMode,
  QuantizeTarget,
  STEP_COUNT,
  StepMultiplierLabels,
  StepMultipliers,
  TRACK_ORDER,
  TrackId,
} from '../audio/synthConfig';

export type JamSlot = 'p1' | 'p2';
export type JamLinkStatus =
  | 'offline'
  | 'searching'
  | 'linked'
  | 'reconnecting'
  | 'disconnected'
  | 'taken'
  | 'unavailable';
export type JamLinkQuality = 'good' | 'fair' | 'dropped';
export type JamChannelKind = 'reliable' | 'fast';
export type JamSyncMode = 'standard' | 'sync_time' | 'same_room';

export const JAM_SYNC_MODE_ORDER: readonly JamSyncMode[] = [
  'standard',
  'sync_time',
  'same_room',
];

export const SAME_ROOM_LAUNCH_OFFSET_MS = 100;
export const MIN_ROOM_DELAY_MS = -50;
export const MAX_ROOM_DELAY_MS = 50;
export const CONTINUOUS_THROTTLE_MS = 25; // <= 40 Hz max outbound rate
export const MIN_FLOAT_DELTA = 0.01;
export const MAX_INBOUND_QUEUE = 128;
export const HEARTBEAT_INTERVAL_MS = 1200;
export const HEARTBEAT_MISS_THRESHOLD = 3;
export const RECONNECT_WINDOW_MS = 12000;
export const REMOTE_HALO_TTL_MS = 1200;

export const JAM_SLOT_PEER_IDS: Record<JamSlot, string> = {
  p1: 'kami-block-volca-p1',
  p2: 'kami-block-volca-p2',
};

export const JAM_STUN_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

export const JAM_FAST_CHANNEL_INIT: RTCDataChannelInit = {
  negotiated: true,
  id: 7,
  ordered: false,
  maxRetransmits: 0,
};

export const JAM_RELIABLE_CHANNEL_OPTIONS = {
  label: 'reliable',
  reliable: true,
  serialization: 'json',
} as const;

export const MAX_DELTA_PACKET_BYTES = 96;
export const SOFT_OWNERSHIP_TTL_MS = 2000;
export const PARAM_SMOOTH_TAU_SEC = 0.032; // Within 0.02s–0.05s anti-zipper window

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const VALID_QUANTIZE_TARGETS = new Set<QuantizeTarget>(['master', ...TRACK_ORDER]);
const VALID_TRIG_CONDITIONS = new Set<TrigCondition>(TRIG_CONDITIONS);
const VALID_FM_SCALES = new Set<FmRandomScale>(FM_RANDOM_SCALES);
const VALID_RANDOMIZE_SCOPES = new Set<RandomizeScope>(RANDOMIZE_SCOPES);
const VALID_ARP_MODES = new Set<ArpMode>(ARP_MODES);
const VALID_ARP_RATES = new Set<ArpRate>(ARP_RATES);
const VALID_MASTER_FX_KEYS = new Set<string>(Object.keys(DEFAULT_MASTER_FX));
const VALID_SYNC_MODES = new Set<JamSyncMode>(JAM_SYNC_MODE_ORDER);

const DISCRETE_PART_PARAM_KEYS = new Set<string>([
  'mode',
  'kickMode',
  'glideOn',
  'modWave',
  'chorusMode',
  'chorusOn',
  'resKeyTrack',
  'carrierWave',
  'tunedNote',
  'octave',
]);

const DISCRETE_MASTER_FX_KEYS = new Set<string>([
  'bypass',
  'distMode',
  'reverbBypass',
  'reverbPosition',
  'reverbPreDelaySync',
  'reverbPreDelayTrack',
  'reverbPreDelayDiv',
  'reverbLineBSync',
  'reverbLineBTrack',
  'reverbLineBDiv',
]);

function roundWireNumber(val: number): number {
  if (!Number.isFinite(val)) return 0;
  if (Number.isInteger(val)) return val;
  return Math.round(val * 1000) / 1000;
}

export function clampRoomDelayMs(ms: number): number {
  if (!Number.isFinite(ms)) return 0;
  return Math.max(MIN_ROOM_DELAY_MS, Math.min(MAX_ROOM_DELAY_MS, Math.round(ms)));
}

/**
 * Exponential backoff delay for resilient mobile/tablet P2P auto-reconnect
 * (`1000ms -> 2000ms -> 4000ms -> 8000ms -> 15000ms` cap).
 */
export function computeReconnectBackoffMs(
  attempt: number,
  baseMs: number = 1000,
  maxMs: number = 15000
): number {
  const safeBase = Number.isFinite(baseMs) && baseMs > 100 ? baseMs : 1000;
  const safeMax = Number.isFinite(maxMs) && maxMs >= safeBase ? maxMs : 15000;
  const safeAttempt = Number.isFinite(attempt) ? Math.max(0, Math.min(8, Math.floor(attempt))) : 0;
  return Math.min(safeMax, Math.round(safeBase * Math.pow(2, safeAttempt)));
}

export function nextJamSyncMode(mode: JamSyncMode): JamSyncMode {
  const idx = JAM_SYNC_MODE_ORDER.indexOf(mode);
  return JAM_SYNC_MODE_ORDER[(idx + 1) % JAM_SYNC_MODE_ORDER.length];
}

export function getJamSyncModeLabel(mode: JamSyncMode): string {
  if (mode === 'sync_time') return 'SYNC TIME ONLY';
  if (mode === 'same_room') return 'SAME ROOM';
  return 'STANDARD';
}

export function shouldSyncMusicalContent(mode: JamSyncMode): boolean {
  return mode !== 'sync_time';
}

export function resolveP2RoomDelayAdjustment(roomDelayMs: number): {
  engineDelayMs: number;
  schedulerOffsetSec: number;
} {
  const clamped = clampRoomDelayMs(roomDelayMs);
  if (clamped >= 0) {
    return { engineDelayMs: clamped, schedulerOffsetSec: 0 };
  }
  return { engineDelayMs: 0, schedulerOffsetSec: clamped / 1000 };
}

export function computeSameRoomStartEpoch(options: {
  nowPerfMs: number;
  audioTimeSec: number;
  launchOffsetMs?: number;
}): {
  barOriginAudioSec: number;
  barOriginPerfMs: number;
} {
  const offsetMs = Math.max(0, options.launchOffsetMs ?? SAME_ROOM_LAUNCH_OFFSET_MS);
  return {
    barOriginAudioSec: options.audioTimeSec + offsetMs / 1000,
    barOriginPerfMs: options.nowPerfMs + offsetMs,
  };
}

export function getConfiguredTurnServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [];
  const metaEnv =
    typeof import.meta !== 'undefined'
      ? (import.meta as { env?: Record<string, string | undefined> }).env
      : undefined;
  const turnUrl = metaEnv?.VITE_JAM_TURN_URL?.trim();
  if (turnUrl && (turnUrl.startsWith('turn:') || turnUrl.startsWith('turns:'))) {
    const entry: RTCIceServer = { urls: turnUrl };
    if (metaEnv?.VITE_JAM_TURN_USERNAME) entry.username = metaEnv.VITE_JAM_TURN_USERNAME;
    if (metaEnv?.VITE_JAM_TURN_CREDENTIAL) entry.credential = metaEnv.VITE_JAM_TURN_CREDENTIAL;
    servers.push(entry);
  }
  const globalTurn = (globalThis as { __KAMI_TURN_SERVERS__?: RTCIceServer[] })
    .__KAMI_TURN_SERVERS__;
  if (Array.isArray(globalTurn)) {
    for (const item of globalTurn) {
      if (item && item.urls) servers.push(item);
    }
  }
  return servers;
}

export function buildJamIceServers(extraTurnServers?: RTCIceServer[]): RTCIceServer[] {
  const merged: RTCIceServer[] = [...JAM_STUN_SERVERS];
  const configured = extraTurnServers ?? getConfiguredTurnServers();
  for (const s of configured) {
    if (s && s.urls) merged.push(s);
  }
  return merged;
}

export interface JamArpSnapshot {
  enabled: boolean;
  hold: boolean;
  mode: ArpMode;
  rate: ArpRate;
  octaves: ArpOctaveRange;
  latchedNotes: number[];
}

export interface JamSyncSnapshot {
  seqState: SequencerState;
  fmScale: FmRandomScale;
  randomizeScope: RandomizeScope;
  arp: JamArpSnapshot;
  pendingStepMultipliers: Partial<StepMultipliers>;
  pendingStepMultiplierLabels?: Partial<StepMultiplierLabels>;
}

export interface CapturedStepNoteData {
  active: boolean;
  fmNote?: number;
  pLock?: Partial<PartParams> | null;
}

/**
 * Ultra-compact array-tuple delta ops (< 150 bytes serialized per packet):
 * - Sequencing toggle: `['step', trackIndex, stepIndex, val (0|1), isPlock (0|1)]`
 * - Parameter dial/mode: `['param', trackId, humorId, paramId, value]`
 * - Multiplier stretch: `['mult', trackId, multiplierVal, pendingValOrNull, labelOrNull?, pendingLabelOrNull?]`
 * - Channel stereo pan: `['mpan', trackId, pan (-100..100)]`
 */
export type JamDeltaOp =
  | ['step', number, number, 0 | 1, 0 | 1]
  | ['param', TrackId, HumorId, string, number | string]
  | ['mult', TrackId, number, number | null, (string | null)?, (string | null)?]
  | ['bpm', number]
  | ['swg', number]
  | ['tswg', TrackId, number]
  | ['mv', number]
  | ['ml', TrackId, number]
  | ['mpan', TrackId, number]
  | ['humor', TrackId, HumorId]
  | ['mt', QuantizeTarget]
  | ['sr', number]
  | ['sl', number]
  | ['ms', number]
  | ['mstep', number, 0 | 1]
  | ['qg', QuantizeGridMode]
  | ['qnt', TrackId, 0 | 100]
  | ['div', TrackId, number]
  | ['ratch', TrackId, number, number]
  | ['cond', TrackId, number, TrigCondition]
  | ['plock', TrackId, number, Partial<PartParams> | null]
  | ['plk', TrackId, number, string, number | string | null]
  | ['fn', TrackId, number, number]
  | ['mute', TrackId, 0 | 1]
  | ['solo', TrackId, 0 | 1]
  | ['fx', keyof MasterFxParams, MasterFxParams[keyof MasterFxParams]]
  | ['fs', FmRandomScale]
  | ['rs', RandomizeScope]
  | ['arp', 'enabled' | 'hold' | 'mode' | 'rate' | 'octaves' | 'latchedNotes', unknown];

/**
 * Compact real-time gesture tuple: `['note', trackId, pitch, velocity, duration]`
 * `velocity > 0` triggers/notes-on; `velocity === 0` releases held/arpeggiated note.
 * `pitch === -1` triggers the slot's default drum pitch (`TRIG`).
 */
export type JamLiveNoteTuple = ['note', TrackId, number, number, number];

export type JamLiveEventPayload =
  | { k: 'tg'; tr: TrackId; m?: number; p?: Partial<PartParams> }
  | { k: 'no'; tr: TrackId; m: number; vel?: number; dur?: number }
  | { k: 'nf'; tr: TrackId; m: number };

export type JamPacket =
  | { t: 'ping'; id: number; t0: number; o?: JamSlot }
  | { t: 'pong'; id: number; t0: number; t1: number; t2: number; o?: JamSlot }
  | { t: 'hb'; id: number; ts: number; o: JamSlot }
  | { t: 'hba'; id: number; ts: number; o: JamSlot }
  | { t: 'wake'; o: JamSlot; digest: string; ts: number }
  | {
      t: 'reSync';
      o: JamSlot;
      op: ['reSync', number, string, string];
      playing: boolean;
      bpm: number;
      seqLength: number;
      barOriginPerfMs: number;
      sentAtMs: number;
      syncMode?: JamSyncMode;
      ops?: JamDeltaOp[];
      snapshot?: JamSyncSnapshot;
    }
  | { t: 'rc'; id: number; o: JamSlot; ts: number }
  | { t: 'rca'; id: number; o: JamSlot; ts: number }
  | { t: 'bye'; o: JamSlot }
  | { t: 'reqSnap'; o: JamSlot }
  | { t: 'mode'; o: JamSlot; syncMode: JamSyncMode; roomDelayMs: number }
  | { t: 'rdel'; o: JamSlot; roomDelayMs: number }
  | { t: 'lt'; o: JamSlot; op: ['lockTrack' | 'unlockTrack', number] }
  | { t: 'cs'; o: JamSlot; op: ['captureStep', number, number, CapturedStepNoteData] }
  | {
      t: 'snap';
      o: JamSlot;
      snapshot: JamSyncSnapshot;
      playing: boolean;
      barOriginPerfMs: number;
      sentAtMs: number;
      syncMode?: JamSyncMode;
    }
  | {
      t: 'tr';
      o: JamSlot;
      playing: boolean;
      bpm: number;
      seqLength: number;
      barOriginPerfMs: number;
      sentAtMs: number;
      sameRoom?: boolean;
      startBarIndex?: number;
    }
  | { t: 'trq'; o: JamSlot; playing: boolean }
  | { t: 'd'; o?: JamSlot; ts?: number; ops: JamDeltaOp[] }
  | {
      t: 'l';
      o?: JamSlot;
      ts?: number;
      k?: JamLiveEventPayload['k'];
      tr?: TrackId;
      m?: number;
      p?: Partial<PartParams>;
      n?: JamLiveNoteTuple;
    };

export interface NtpSample {
  rttMs: number;
  offsetMs: number; // remoteClockMs - localClockMs
  localSampleMs?: number;
}

export interface ClockSyncDiagnostics {
  offsetMs: number;
  rttMs: number;
  jitterMs: number;
  skewPpm: number;
  ready: boolean;
  quality: JamLinkQuality;
}

/**
 * Computes NTP clock offset (remote - local) and round-trip latency from 4 timestamps.
 * To convert a remote timestamp into local clock time: `localMs = remoteMs - offsetMs`.
 */
export function computeNtpSample(
  t0Ms: number,
  t1Ms: number,
  t2Ms: number,
  t3Ms: number
): NtpSample {
  const rawRtt = t3Ms - t0Ms - (t2Ms - t1Ms);
  const rttMs = Math.max(0, Number.isFinite(rawRtt) ? rawRtt : 0);
  const rawOffset = (t1Ms - t0Ms + (t2Ms - t3Ms)) / 2;
  const offsetMs = Number.isFinite(rawOffset) ? rawOffset : 0;
  return { rttMs, offsetMs, localSampleMs: t3Ms };
}

/**
 * Maintains lowest-RTT transatlantic NTP samples, rolling smoothed offset,
 * jitter dispersion, and sub-ms/s clock drift skew tracking.
 */
export class ClockSyncFilter {
  private samples: NtpSample[] = [];
  private readonly maxSamples: number;
  private smoothedOffsetMs = 0;
  private bestRttMs = 0;
  private jitterMs = 0;
  private skewMsPerSec = 0;
  private anchorSampleMs = 0;
  private initialized = false;

  constructor(maxSamples = 10) {
    this.maxSamples = Math.max(1, maxSamples);
  }

  public reset(): void {
    this.samples = [];
    this.smoothedOffsetMs = 0;
    this.bestRttMs = 0;
    this.jitterMs = 0;
    this.skewMsPerSec = 0;
    this.anchorSampleMs = 0;
    this.initialized = false;
  }

  public push(sample: NtpSample): { offsetMs: number; rttMs: number; jitterMs: number } {
    if (!Number.isFinite(sample.rttMs) || !Number.isFinite(sample.offsetMs)) {
      return {
        offsetMs: this.smoothedOffsetMs,
        rttMs: this.bestRttMs,
        jitterMs: this.jitterMs,
      };
    }
    this.samples.push(sample);
    if (this.samples.length > this.maxSamples) {
      this.samples.shift();
    }

    const sorted = [...this.samples].sort((a, b) => a.rttMs - b.rttMs);
    const anchor = sorted[0];
    const targetOffset =
      sorted.length >= 2 && sorted[1].rttMs <= anchor.rttMs * 1.45
        ? anchor.offsetMs * 0.65 + sorted[1].offsetMs * 0.35
        : anchor.offsetMs;

    if (!this.initialized) {
      this.smoothedOffsetMs = targetOffset;
      this.anchorSampleMs = sample.localSampleMs ?? 0;
      this.initialized = true;
    } else {
      const delta = targetOffset - this.smoothedOffsetMs;
      this.smoothedOffsetMs =
        Math.abs(delta) > 120 ? targetOffset : this.smoothedOffsetMs + delta * 0.35;
      if (sample.localSampleMs !== undefined && sample.localSampleMs > this.anchorSampleMs) {
        const dtSec = (sample.localSampleMs - this.anchorSampleMs) / 1000;
        if (dtSec >= 2 && sample.rttMs <= anchor.rttMs * 1.35) {
          const instSkew = (sample.offsetMs - this.smoothedOffsetMs) / dtSec;
          const clampedSkew = Math.max(-0.5, Math.min(0.5, instSkew));
          this.skewMsPerSec = this.skewMsPerSec * 0.8 + clampedSkew * 0.2;
        }
        this.anchorSampleMs = sample.localSampleMs;
      }
    }

    this.bestRttMs = Math.round(anchor.rttMs);
    if (sorted.length >= 2) {
      const topOffsets = sorted.slice(0, Math.min(4, sorted.length));
      const minRtt = topOffsets[0].rttMs;
      const maxRtt = topOffsets[topOffsets.length - 1].rttMs;
      this.jitterMs = Math.round(Math.max(0, maxRtt - minRtt));
    } else {
      this.jitterMs = 0;
    }

    return {
      offsetMs: this.smoothedOffsetMs,
      rttMs: this.bestRttMs,
      jitterMs: this.jitterMs,
    };
  }

  public predictOffsetMs(localNowMs?: number): number {
    if (!this.initialized || localNowMs === undefined || this.anchorSampleMs <= 0) {
      return this.smoothedOffsetMs;
    }
    const elapsedSec = Math.max(0, Math.min(10, (localNowMs - this.anchorSampleMs) / 1000));
    return this.smoothedOffsetMs + this.skewMsPerSec * elapsedSec;
  }

  public getEstimate(): { offsetMs: number; rttMs: number; ready: boolean } {
    return {
      offsetMs: this.smoothedOffsetMs,
      rttMs: this.bestRttMs,
      ready: this.initialized,
    };
  }

  public getDiagnostics(packetLossOrStale = false): ClockSyncDiagnostics {
    const quality: JamLinkQuality = packetLossOrStale
      ? 'dropped'
      : !this.initialized || this.bestRttMs < 100
      ? 'good'
      : this.bestRttMs <= 250
      ? 'fair'
      : 'dropped';
    return {
      offsetMs: this.smoothedOffsetMs,
      rttMs: this.bestRttMs,
      jitterMs: this.jitterMs,
      skewPpm: Math.round(this.skewMsPerSec * 1000),
      ready: this.initialized,
      quality,
    };
  }
}

export function classifyLatencyQuality(
  rttMs: number | null,
  stale = false
): JamLinkQuality {
  if (stale) return 'dropped';
  if (rttMs === null) return 'good';
  if (rttMs < 100) return 'good';
  if (rttMs <= 250) return 'fair';
  return 'dropped';
}

export interface HeartbeatHealthEvaluation {
  missedBeats: number;
  shouldEnterReconnecting: boolean;
  shouldRestartIce: boolean;
  timedOut: boolean;
}

/**
 * Pure health evaluator for the 1.5s P2P heartbeat monitor.
 * Entering `reconnecting` requires 3 consecutive missed beats (4.5s); ICE restart
 * triggers immediately and retries periodically across the 15s recovery window.
 */
export function evaluateHeartbeatHealth(options: {
  lastRxMs: number;
  nowMs: number;
  heartbeatMs?: number;
  missThreshold?: number;
  reconnectStartedAtMs: number | null;
  reconnectWindowMs?: number;
  isHidden?: boolean;
}): HeartbeatHealthEvaluation {
  if (options.isHidden) {
    return {
      missedBeats: 0,
      shouldEnterReconnecting: false,
      shouldRestartIce: false,
      timedOut: false,
    };
  }
  const hbMs = Math.max(250, options.heartbeatMs ?? HEARTBEAT_INTERVAL_MS);
  const threshold = Math.max(1, options.missThreshold ?? HEARTBEAT_MISS_THRESHOLD);
  const windowMs = Math.max(hbMs, options.reconnectWindowMs ?? RECONNECT_WINDOW_MS);
  const elapsedMs = Math.max(0, options.nowMs - options.lastRxMs);
  const missedBeats = Math.floor(elapsedMs / hbMs);
  const shouldEnterReconnecting = missedBeats >= threshold;
  const shouldRestartIce =
    shouldEnterReconnecting && (missedBeats === threshold || missedBeats % 2 === 0);
  const timedOut =
    options.reconnectStartedAtMs !== null &&
    options.nowMs - options.reconnectStartedAtMs >= windowMs;
  return {
    missedBeats,
    shouldEnterReconnecting,
    shouldRestartIce,
    timedOut,
  };
}

export interface JamLatencyBadgeInfo {
  label: string;
  tone: 'cyan' | 'green' | 'amber' | 'red' | 'muted';
  pulsing: boolean;
}

/**
 * Formats the live latency & sync status indicator beside P1/P2 badges.
 */
export function formatJamLatencyBadge(options: {
  status: JamLinkStatus;
  quality: JamLinkQuality;
  syncMode: JamSyncMode;
  rttMs: number | null;
}): JamLatencyBadgeInfo {
  if (options.status === 'disconnected') {
    return { label: 'DISCONNECTED', tone: 'red', pulsing: false };
  }
  if (
    options.status === 'reconnecting' ||
    (options.status === 'linked' && options.quality === 'dropped')
  ) {
    return { label: 'RECONNECTING', tone: 'amber', pulsing: true };
  }
  if (options.status === 'searching') {
    return { label: 'SEARCHING...', tone: 'amber', pulsing: true };
  }
  if (options.status === 'linked') {
    const ms = options.rttMs !== null ? Math.max(0, Math.round(options.rttMs)) : 0;
    if (options.syncMode === 'same_room') {
      return { label: `${ms}ms (SAME ROOM)`, tone: 'cyan', pulsing: false };
    }
    if (options.rttMs !== null && options.rttMs >= 100) {
      return { label: `${ms}ms (TRANSATLANTIC)`, tone: 'amber', pulsing: false };
    }
    return { label: `${ms}ms (STANDARD)`, tone: 'green', pulsing: false };
  }
  return { label: 'OFFLINE', tone: 'muted', pulsing: false };
}

/**
 * Compact transport digest included in 4-tuple wake catch-up packets:
 * `['reSync', currentMasterTick, transportStateDigest, stateHash]`.
 */
export function computeTransportStateDigest(options: {
  playing: boolean;
  bpm: number;
  seqLength: number;
  syncMode: JamSyncMode;
}): string {
  const modeCode =
    options.syncMode === 'same_room'
      ? 'SR'
      : options.syncMode === 'sync_time'
      ? 'ST'
      : 'STD';
  return `${options.playing ? 'P1' : 'P0'}:${Math.round(clampBpm(options.bpm))}:${clampPartStepCount(
    options.seqLength
  )}:${modeCode}`;
}

/**
 * Computes a deterministic 32-bit FNV-1a hex digest of musical jam state
 * for sub-150ms wake/reconnect state verification (`['reSync', tick, transportDigest, stateHash]`).
 */
export function computeStateDigest(snapshot: JamSyncSnapshot): string {
  const s = snapshot.seqState;
  const canonical = JSON.stringify({
    bpm: Math.round(s.bpm * 10),
    sl: s.seqLength,
    mv: Math.round(s.masterVolume),
    h: s.trackHumors,
    st: s.steps,
    sc: s.stepCounts,
    sm: s.stepMultipliers,
    sml: s.stepMultiplierLabels ?? createDefaultStepMultiplierLabels(),
    ml: s.mixerLevels,
    mp: s.mixerPans,
    mu: s.muted,
    so: s.soloed,
    q: s.quantize,
    qg: clampQuantizeGridMode(s.quantizeGrid),
    msc: s.masterStepCount,
    ms: s.masterSteps,
    fn: s.fmNotes,
    p: s.params,
    fx: s.masterFx,
    scl: snapshot.fmScale,
    arp: snapshot.arp,
  });
  let hash = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i++) {
    hash ^= canonical.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function remoteMsToLocalMs(remoteMs: number, offsetRemoteMinusLocalMs: number): number {
  return remoteMs - offsetRemoteMinusLocalMs;
}

export function remoteOriginMsToAudioSec(options: {
  remoteOriginPerfMs: number;
  offsetRemoteMinusLocalMs: number;
  localPerfNowMs: number;
  localAudioTimeSec: number;
}): number {
  const localOriginPerfMs = remoteMsToLocalMs(
    options.remoteOriginPerfMs,
    options.offsetRemoteMinusLocalMs
  );
  return options.localAudioTimeSec + (localOriginPerfMs - options.localPerfNowMs) / 1000;
}

export function computePhaseAlignedBarStart(options: {
  currentTimeSec: number;
  rawOriginSec: number;
  barDurSec: number;
  lockToNextDownbeat: boolean;
}): { barOriginSec: number; startBarIndex: number } {
  const safeBarDur = Math.max(0.05, options.barDurSec);
  if (options.lockToNextDownbeat) {
    const nextBarIndex = Math.max(
      0,
      Math.ceil((options.currentTimeSec + 0.025 - options.rawOriginSec) / safeBarDur)
    );
    return {
      barOriginSec: options.rawOriginSec,
      startBarIndex: nextBarIndex,
    };
  }
  const elapsedBars = Math.floor(
    Math.max(0, options.currentTimeSec - options.rawOriginSec) / safeBarDur
  );
  return {
    barOriginSec: options.rawOriginSec,
    startBarIndex: Math.max(0, elapsedBars),
  };
}

/**
 * Quantizes an incoming remote live gesture (manual TRIG / FM keyboard hit) to the
 * next 16th-note grid slot relative to `barOriginSec`, keeping transatlantic jams in the pocket.
 */
export function computeNext16thGridSnapTimeSec(options: {
  currentTimeSec: number;
  barOriginSec: number;
  bpm: number;
  minLeadSec?: number;
}): number {
  const safeBpm = clampBpm(options.bpm);
  const sixteenthDurSec = 60 / safeBpm / 4;
  const minTime = options.currentTimeSec + (options.minLeadSec ?? 0.008);
  const slotIndex = Math.ceil((minTime - options.barOriginSec) / sixteenthDurSec);
  const snapped = options.barOriginSec + Math.max(0, slotIndex) * sixteenthDurSec;
  return snapped >= minTime ? snapped : minTime;
}

/**
 * Computes sample-accurate Web Audio playback timestamp for a remote live hit,
 * supporting both "Sync Play (Grid Lock)" and jitter-buffered immediate triggering.
 */
export function computeRemoteEventScheduleSec(options: {
  syncPlay: boolean;
  isPlaying: boolean;
  remoteEventTsMs?: number;
  offsetRemoteMinusLocalMs: number;
  ntpReady: boolean;
  localPerfNowMs: number;
  localAudioTimeSec: number;
  barOriginSec: number;
  bpm: number;
}): number | undefined {
  if (options.syncPlay && options.isPlaying) {
    return computeNext16thGridSnapTimeSec({
      currentTimeSec: options.localAudioTimeSec,
      barOriginSec: options.barOriginSec,
      bpm: options.bpm,
    });
  }
  if (options.ntpReady && options.remoteEventTsMs !== undefined) {
    const expectedLocalMs = remoteMsToLocalMs(
      options.remoteEventTsMs,
      options.offsetRemoteMinusLocalMs
    );
    const targetSec =
      options.localAudioTimeSec + (expectedLocalMs + 18 - options.localPerfNowMs) / 1000;
    const minSec = options.localAudioTimeSec + 0.004;
    const maxSec = options.localAudioTimeSec + 0.075;
    return Math.max(minSec, Math.min(maxSec, targetSec));
  }
  return undefined;
}

/**
 * Filters out tiny float jitter (delta <= 0.01) while always preserving zero/boundary snaps.
 */
export function isSignificantFloatChange(prevVal: number, nextVal: number): boolean {
  if (!Number.isFinite(nextVal)) return false;
  if (prevVal === nextVal) return false;
  if (nextVal === 0 || Number.isInteger(nextVal)) return true;
  return Math.abs(nextVal - prevVal) > MIN_FLOAT_DELTA;
}

/**
 * In `'sync_time'` mode, isolate tempo (`bpm`) and bar length (`sl`) only,
 * suppressing pattern, synth, mixer, pan, FX, and live note ops.
 */
export function filterOpsForSyncMode(ops: JamDeltaOp[], mode: JamSyncMode): JamDeltaOp[] {
  if (mode !== 'sync_time') return ops;
  return ops.filter((op) => op[0] === 'bpm' || op[0] === 'sl');
}

/**
 * Filters out inbound peer step/note/P-lock writes targeting any track currently armed
 * for local REC capture (`resolvePeerStepWriteAllowed`).
 */
export function filterIncomingOpsWithRecLock(
  ops: JamDeltaOp[],
  localRecLockedTracks: Partial<Record<TrackId, boolean>>
): JamDeltaOp[] {
  return ops.filter((op) => {
    switch (op[0]) {
      case 'step': {
        const tid = resolveTrackIdFromIndex(op[1]);
        return tid ? resolvePeerStepWriteAllowed(localRecLockedTracks, tid) : true;
      }
      case 'ratch':
      case 'cond':
      case 'plock':
      case 'plk':
      case 'fn':
        return resolvePeerStepWriteAllowed(localRecLockedTracks, op[1]);
      default:
        return true;
    }
  });
}

/**
 * Bounded FIFO queue used to decouple inbound WebRTC `onmessage` datagrams from
 * React state reconciliations & Web Audio scheduling on mobile Chromium.
 */
export class BoundedAsyncActionQueue<T> {
  private readonly maxItems: number;
  private items: T[] = [];

  constructor(maxItems = MAX_INBOUND_QUEUE) {
    this.maxItems = Math.max(8, maxItems);
  }

  public enqueue(item: T): void {
    if (this.items.length >= this.maxItems) {
      this.items.shift();
    }
    this.items.push(item);
  }

  public drain(): T[] {
    if (this.items.length === 0) return [];
    const out = this.items;
    this.items = [];
    return out;
  }

  public size(): number {
    return this.items.length;
  }

  public clear(): void {
    this.items = [];
  }
}

/**
 * Enforces implicit 2-second "soft-ownership" locks per specific dial/control key so
 * simultaneous dragging on the exact same dial never causes Tug-of-War jitter, while
 * different tracks or step edits merge freely.
 */
export class DialOwnershipTracker {
  private readonly ttlMs: number;
  private localDialLocks = new Map<string, { trackId?: TrackId; expiresAt: number }>();
  private remoteTrackLocks = new Map<TrackId, number>();

  constructor(ttlMs = SOFT_OWNERSHIP_TTL_MS) {
    this.ttlMs = Math.max(200, ttlMs);
  }

  public reset(): void {
    this.localDialLocks.clear();
    this.remoteTrackLocks.clear();
  }

  public touchLocal(dialKey: string, trackId?: TrackId, nowMs = performance.now()): void {
    this.localDialLocks.set(dialKey, {
      trackId,
      expiresAt: nowMs + this.ttlMs,
    });
  }

  public touchRemoteTrack(trackId: TrackId, nowMs = performance.now(), durationMs = 950): void {
    this.remoteTrackLocks.set(trackId, nowMs + durationMs);
  }

  public isLockedLocally(dialKey: string, nowMs = performance.now()): boolean {
    const entry = this.localDialLocks.get(dialKey);
    if (!entry) return false;
    if (nowMs >= entry.expiresAt) {
      this.localDialLocks.delete(dialKey);
      return false;
    }
    return true;
  }

  public prune(nowMs = performance.now()): {
    localLockedTracks: Partial<Record<TrackId, boolean>>;
    remoteActiveTracks: Partial<Record<TrackId, boolean>>;
  } {
    const localLockedTracks: Partial<Record<TrackId, boolean>> = {};
    for (const [k, entry] of this.localDialLocks.entries()) {
      if (nowMs >= entry.expiresAt) {
        this.localDialLocks.delete(k);
      } else if (entry.trackId) {
        localLockedTracks[entry.trackId] = true;
      }
    }

    const remoteActiveTracks: Partial<Record<TrackId, boolean>> = {};
    for (const [tid, exp] of this.remoteTrackLocks.entries()) {
      if (nowMs >= exp) {
        this.remoteTrackLocks.delete(tid);
      } else {
        remoteActiveTracks[tid] = true;
      }
    }
    return { localLockedTracks, remoteActiveTracks };
  }
}

export interface SmoothedChannelEntry {
  current: number;
  target: number;
}

/**
 * Exponential interpolation engine (tau = 0.02s–0.05s) preventing zipper noise
 * and sudden jumps on continuous remote knob twists.
 */
export class RemoteParamSmoother {
  private readonly tauSec: number;
  private entries = new Map<string, SmoothedChannelEntry>();

  constructor(tauSec = PARAM_SMOOTH_TAU_SEC) {
    this.tauSec = Math.max(0.02, Math.min(0.05, tauSec));
  }

  public clear(): void {
    this.entries.clear();
  }

  public cancelKey(key: string): void {
    this.entries.delete(key);
  }

  public hasActive(): boolean {
    return this.entries.size > 0;
  }

  public setTarget(key: string, currentVal: number, targetVal: number): void {
    if (!Number.isFinite(currentVal) || !Number.isFinite(targetVal)) return;
    const existing = this.entries.get(key);
    if (existing) {
      existing.target = targetVal;
      return;
    }
    if (Math.abs(targetVal - currentVal) <= 1e-4) {
      return;
    }
    this.entries.set(key, { current: currentVal, target: targetVal });
  }

  public step(dtSec: number): Map<string, number> {
    const out = new Map<string, number>();
    if (this.entries.size === 0) return out;
    const safeDt = Math.max(0.001, Math.min(0.1, dtSec));
    const alpha = 1 - Math.exp(-safeDt / this.tauSec);

    for (const [key, item] of this.entries.entries()) {
      const diff = item.target - item.current;
      const eps = Math.max(1e-3, Math.abs(item.target) * 5e-4);
      if (Math.abs(diff) <= eps) {
        item.current = item.target;
        out.set(key, item.target);
        this.entries.delete(key);
      } else {
        item.current += diff * alpha;
        out.set(key, item.current);
      }
    }
    return out;
  }
}

export function getDialKeyForOp(op: JamDeltaOp): { dialKey: string; trackId?: TrackId } | null {
  switch (op[0]) {
    case 'param':
      return { dialKey: `param:${op[1]}:${op[2]}:${op[3]}`, trackId: op[1] };
    case 'fx':
      return { dialKey: `fx:${op[1]}` };
    case 'ml':
      return { dialKey: `ml:${op[1]}`, trackId: op[1] };
    case 'mpan':
      return { dialKey: `mpan:${op[1]}`, trackId: op[1] };
    case 'mv':
      return { dialKey: 'mv' };
    case 'bpm':
      return { dialKey: 'bpm' };
    case 'swg':
      return { dialKey: 'swg' };
    case 'tswg':
      return { dialKey: `tswg:${op[1]}`, trackId: op[1] };
    default:
      return null;
  }
}

export function isContinuousParamKey(key: string): boolean {
  return !DISCRETE_PART_PARAM_KEYS.has(key);
}

export function isContinuousMasterFxKey(key: string): boolean {
  return !DISCRETE_MASTER_FX_KEYS.has(key);
}

function shallowEqualRecord(
  a: Record<string, unknown> | null | undefined,
  b: Record<string, unknown> | null | undefined
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i++) {
    const k = keysA[i];
    if (a[k] !== b[k]) return false;
  }
  return true;
}

function arraysEqual<T>(a: readonly T[], b: readonly T[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function cloneJamSyncSnapshot(src: JamSyncSnapshot): JamSyncSnapshot {
  const s = src.seqState;
  const paramsCopy = {} as SequencerState['params'];
  for (const tid of TRACK_ORDER) {
    paramsCopy[tid] = {
      kick: { ...s.params[tid].kick },
      snare: { ...s.params[tid].snare },
      hihat: { ...s.params[tid].hihat },
      fmsynth: { ...s.params[tid].fmsynth },
    };
  }
  return {
    seqState: {
      bpm: s.bpm,
      swing: s.swing,
      trackSwings: { ...s.trackSwings },
      masterVolume: s.masterVolume,
      mixerLevels: { ...s.mixerLevels },
      mixerPans: s.mixerPans ? { ...s.mixerPans } : createDefaultMixerPans(),
      selectedPart: s.selectedPart,
      trackHumors: { ...s.trackHumors },
      masterTarget: s.masterTarget,
      scaleRoot: s.scaleRoot,
      seqLength: s.seqLength,
      masterStepCount: s.masterStepCount,
      masterSteps: [...s.masterSteps],
      quantizeGrid: clampQuantizeGridMode(s.quantizeGrid),
      quantize: { ...s.quantize },
      steps: {
        track1: [...s.steps.track1],
        track2: [...s.steps.track2],
        track3: [...s.steps.track3],
        track4: [...s.steps.track4],
      },
      stepCounts: { ...s.stepCounts },
      stepMultipliers: { ...s.stepMultipliers },
      stepMultiplierLabels: s.stepMultiplierLabels
        ? { ...s.stepMultiplierLabels }
        : createDefaultStepMultiplierLabels(),
      ratchets: {
        track1: [...s.ratchets.track1],
        track2: [...s.ratchets.track2],
        track3: [...s.ratchets.track3],
        track4: [...s.ratchets.track4],
      },
      conditions: {
        track1: [...s.conditions.track1],
        track2: [...s.conditions.track2],
        track3: [...s.conditions.track3],
        track4: [...s.conditions.track4],
      },
      pLocks: {
        track1: s.pLocks.track1.map((l) => (l ? { ...l } : null)),
        track2: s.pLocks.track2.map((l) => (l ? { ...l } : null)),
        track3: s.pLocks.track3.map((l) => (l ? { ...l } : null)),
        track4: s.pLocks.track4.map((l) => (l ? { ...l } : null)),
      },
      fmNotes: {
        track1: [...s.fmNotes.track1],
        track2: [...s.fmNotes.track2],
        track3: [...s.fmNotes.track3],
        track4: [...s.fmNotes.track4],
      },
      muted: { ...s.muted },
      soloed: { ...s.soloed },
      params: paramsCopy,
      masterFx: { ...s.masterFx },
    },
    fmScale: src.fmScale,
    randomizeScope: src.randomizeScope,
    arp: {
      ...src.arp,
      latchedNotes: [...src.arp.latchedNotes],
    },
    pendingStepMultipliers: { ...src.pendingStepMultipliers },
    pendingStepMultiplierLabels: src.pendingStepMultiplierLabels
      ? { ...src.pendingStepMultiplierLabels }
      : {},
  };
}

/**
 * Produces ultra-compact tuple delta ops comparing `prev` vs `next`.
 * Intentionally excludes local-only UI focus (`selectedPart`) and filters sub-0.01 float jitter.
 */
export function diffJamStateToOps(prev: JamSyncSnapshot, next: JamSyncSnapshot): JamDeltaOp[] {
  const ops: JamDeltaOp[] = [];
  const p = prev.seqState;
  const n = next.seqState;

  if (p.bpm !== n.bpm) ops.push(['bpm', n.bpm]);
  if (isSignificantFloatChange(p.swing, n.swing)) ops.push(['swg', roundWireNumber(n.swing)]);
  if (isSignificantFloatChange(p.masterVolume, n.masterVolume)) {
    ops.push(['mv', roundWireNumber(n.masterVolume)]);
  }
  if (p.masterTarget !== n.masterTarget) ops.push(['mt', n.masterTarget]);
  if (p.scaleRoot !== n.scaleRoot) ops.push(['sr', n.scaleRoot]);
  if (p.seqLength !== n.seqLength) ops.push(['sl', n.seqLength]);
  if (p.masterStepCount !== n.masterStepCount) ops.push(['ms', n.masterStepCount]);
  const prevGrid = clampQuantizeGridMode(p.quantizeGrid ?? DEFAULT_QUANTIZE_GRID);
  const nextGrid = clampQuantizeGridMode(n.quantizeGrid ?? DEFAULT_QUANTIZE_GRID);
  if (prevGrid !== nextGrid) ops.push(['qg', nextGrid]);

  for (let i = 0; i < STEP_COUNT; i++) {
    if (p.masterSteps[i] !== n.masterSteps[i]) {
      ops.push(['mstep', i, n.masterSteps[i] ? 1 : 0]);
    }
  }

  for (let trackIdx = 0; trackIdx < TRACK_ORDER.length; trackIdx++) {
    const tid = TRACK_ORDER[trackIdx];
    if (isSignificantFloatChange(p.trackSwings[tid], n.trackSwings[tid])) {
      ops.push(['tswg', tid, roundWireNumber(n.trackSwings[tid])]);
    }
    if (isSignificantFloatChange(p.mixerLevels[tid], n.mixerLevels[tid])) {
      ops.push(['ml', tid, roundWireNumber(n.mixerLevels[tid])]);
    }
    const prevPan = p.mixerPans?.[tid] ?? 0;
    const nextPan = n.mixerPans?.[tid] ?? 0;
    if (isSignificantFloatChange(prevPan, nextPan)) {
      ops.push(['mpan', tid, roundWireNumber(nextPan)]);
    }
    if (p.trackHumors[tid] !== n.trackHumors[tid]) {
      ops.push(['humor', tid, n.trackHumors[tid]]);
    }
    if (p.quantize[tid] !== n.quantize[tid]) {
      ops.push(['qnt', tid, normalizeBinaryQuantize(n.quantize[tid]) === 100 ? 100 : 0]);
    }
    if (p.stepCounts[tid] !== n.stepCounts[tid]) {
      ops.push(['div', tid, n.stepCounts[tid]]);
    }
    const prevPending = prev.pendingStepMultipliers[tid] ?? null;
    const nextPending = next.pendingStepMultipliers[tid] ?? null;
    const prevLabel = normalizeStepMultiplierLabel(p.stepMultiplierLabels?.[tid] ?? null);
    const nextLabel = normalizeStepMultiplierLabel(n.stepMultiplierLabels?.[tid] ?? null);
    const prevPendingLabel = normalizeStepMultiplierLabel(
      prev.pendingStepMultiplierLabels?.[tid] ?? null
    );
    const nextPendingLabel = normalizeStepMultiplierLabel(
      next.pendingStepMultiplierLabels?.[tid] ?? null
    );
    if (
      Math.abs(p.stepMultipliers[tid] - n.stepMultipliers[tid]) > 1e-6 ||
      (prevPending === null) !== (nextPending === null) ||
      (prevPending !== null && nextPending !== null && Math.abs(prevPending - nextPending) > 1e-6) ||
      prevLabel !== nextLabel ||
      prevPendingLabel !== nextPendingLabel
    ) {
      const wireMult = Number(clampStepMultiplier(n.stepMultipliers[tid]).toFixed(6));
      const wirePending =
        nextPending !== null ? Number(clampStepMultiplier(nextPending).toFixed(6)) : null;
      if (
        nextLabel !== null ||
        nextPendingLabel !== null ||
        prevLabel !== null ||
        prevPendingLabel !== null
      ) {
        ops.push(['mult', tid, wireMult, wirePending, nextLabel, nextPendingLabel]);
      } else {
        ops.push(['mult', tid, wireMult, wirePending]);
      }
    }
    if (p.muted[tid] !== n.muted[tid]) ops.push(['mute', tid, n.muted[tid] ? 1 : 0]);
    if (p.soloed[tid] !== n.soloed[tid]) ops.push(['solo', tid, n.soloed[tid] ? 1 : 0]);

    for (let i = 0; i < STEP_COUNT; i++) {
      const nextHasPlock = Boolean(
        n.pLocks[tid][i] && Object.keys(n.pLocks[tid][i] as Record<string, unknown>).length > 0
      );
      if (p.steps[tid][i] !== n.steps[tid][i]) {
        ops.push(['step', trackIdx, i, n.steps[tid][i] ? 1 : 0, nextHasPlock ? 1 : 0]);
      }
      if (p.ratchets[tid][i] !== n.ratchets[tid][i]) {
        ops.push(['ratch', tid, i, n.ratchets[tid][i]]);
      }
      if (p.conditions[tid][i] !== n.conditions[tid][i]) {
        ops.push(['cond', tid, i, n.conditions[tid][i]]);
      }
      if (p.fmNotes[tid][i] !== n.fmNotes[tid][i]) {
        ops.push(['fn', tid, i, n.fmNotes[tid][i]]);
      }
      if (!shallowEqualRecord(p.pLocks[tid][i], n.pLocks[tid][i])) {
        const nextLock = n.pLocks[tid][i];
        const prevLock = p.pLocks[tid][i];
        if (!nextLock) {
          ops.push(['plock', tid, i, null]);
        } else {
          const allKeys = new Set([
            ...Object.keys(prevLock ?? {}),
            ...Object.keys(nextLock),
          ]);
          for (const lk of allKeys) {
            if (FORBIDDEN_KEYS.has(lk)) continue;
            const pv = prevLock?.[lk];
            const nv = nextLock[lk];
            if (pv !== nv) {
              ops.push([
                'plk',
                tid,
                i,
                lk,
                nv === undefined
                  ? null
                  : typeof nv === 'number'
                  ? roundWireNumber(nv)
                  : nv,
              ]);
            }
          }
        }
      }
    }

    for (const hid of HUMOR_ORDER) {
      const prevParams = p.params[tid][hid];
      const nextParams = n.params[tid][hid];
      if (prevParams === nextParams) continue;
      const keys = new Set([...Object.keys(prevParams), ...Object.keys(nextParams)]);
      for (const k of keys) {
        if (FORBIDDEN_KEYS.has(k)) continue;
        const pv = prevParams[k];
        const nv = nextParams[k];
        if (pv !== nv && nv !== undefined) {
          if (typeof pv === 'number' && typeof nv === 'number' && isContinuousParamKey(k)) {
            if (!isSignificantFloatChange(pv, nv)) continue;
          }
          ops.push(['param', tid, hid, k, typeof nv === 'number' ? roundWireNumber(nv) : nv]);
        }
      }
    }
  }

  for (const fxKey of VALID_MASTER_FX_KEYS as Set<keyof MasterFxParams>) {
    const pv = p.masterFx[fxKey];
    const fv = n.masterFx[fxKey];
    if (pv !== fv) {
      if (typeof pv === 'number' && typeof fv === 'number' && isContinuousMasterFxKey(String(fxKey))) {
        if (!isSignificantFloatChange(pv, fv)) continue;
      }
      ops.push([
        'fx',
        fxKey,
        (typeof fv === 'number' ? roundWireNumber(fv) : fv) as MasterFxParams[keyof MasterFxParams],
      ]);
    }
  }

  if (prev.fmScale !== next.fmScale) ops.push(['fs', next.fmScale]);
  if (prev.randomizeScope !== next.randomizeScope) ops.push(['rs', next.randomizeScope]);

  if (prev.arp.enabled !== next.arp.enabled) ops.push(['arp', 'enabled', next.arp.enabled]);
  if (prev.arp.hold !== next.arp.hold) ops.push(['arp', 'hold', next.arp.hold]);
  if (prev.arp.mode !== next.arp.mode) ops.push(['arp', 'mode', next.arp.mode]);
  if (prev.arp.rate !== next.arp.rate) ops.push(['arp', 'rate', next.arp.rate]);
  if (prev.arp.octaves !== next.arp.octaves) ops.push(['arp', 'octaves', next.arp.octaves]);
  if (!arraysEqual(prev.arp.latchedNotes, next.arp.latchedNotes)) {
    ops.push(['arp', 'latchedNotes', [...next.arp.latchedNotes]]);
  }

  return ops;
}

/**
 * Splits delta ops into compact JSON envelopes strictly under `maxPacketBytes`
 * (default 96 bytes, keeping delta payloads < 100 bytes per wire packet).
 */
export function chunkDeltaOps(
  ops: JamDeltaOp[],
  maxPacketBytes = MAX_DELTA_PACKET_BYTES,
  origin: JamSlot = 'p1'
): JamDeltaOp[][] {
  if (ops.length === 0) return [];
  const chunks: JamDeltaOp[][] = [];
  let current: JamDeltaOp[] = [];

  for (let i = 0; i < ops.length; i++) {
    const candidate = [...current, ops[i]];
    const byteLen = JSON.stringify({ t: 'd', o: origin, ops: candidate }).length;
    if (current.length > 0 && byteLen > maxPacketBytes) {
      chunks.push(current);
      current = [ops[i]];
    } else {
      current = candidate;
    }
  }
  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks;
}

function isTrackId(val: unknown): val is TrackId {
  return typeof val === 'string' && (TRACK_ORDER as string[]).includes(val);
}

function resolveTrackIdFromIndex(val: unknown): TrackId | null {
  if (typeof val === 'number' && Number.isInteger(val) && val >= 0 && val < TRACK_ORDER.length) {
    return TRACK_ORDER[val];
  }
  return isTrackId(val) ? val : null;
}

function isHumorId(val: unknown): val is HumorId {
  return typeof val === 'string' && (HUMOR_ORDER as string[]).includes(val);
}

function clampSyncedPartParamNumber(key: string, val: number): number {
  if (key === 'squelch') return clampSquelchPercent(val);
  if (key === 'octave') return clampOctaveOffset(val);
  if (key === 'octInstability') return clampOctInstabilityPercent(val);
  return val;
}

function sanitizePartParamsRecord(raw: unknown): Partial<PartParams> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: Partial<PartParams> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(k)) continue;
    if (typeof v === 'number' && Number.isFinite(v)) {
      out[k] = clampSyncedPartParamNumber(k, v);
    } else if (typeof v === 'string' && v.length <= 32) {
      out[k] = v;
    }
  }
  return out;
}

/**
 * Applies validated delta ops onto a cloned snapshot cleanly.
 */
export function applyJamDeltaOps(base: JamSyncSnapshot, ops: JamDeltaOp[]): JamSyncSnapshot {
  const next = cloneJamSyncSnapshot(base);
  const s = next.seqState;
  if (!s.mixerPans) {
    s.mixerPans = createDefaultMixerPans();
  }

  for (let i = 0; i < ops.length; i++) {
    const op = ops[i];
    if (!Array.isArray(op) || op.length < 2) continue;
    switch (op[0]) {
      case 'bpm':
        if (typeof op[1] === 'number' && Number.isFinite(op[1])) s.bpm = clampBpm(op[1]);
        break;
      case 'swg':
        if (typeof op[1] === 'number' && Number.isFinite(op[1])) s.swing = clampSwing(op[1]);
        break;
      case 'tswg':
        if (isTrackId(op[1]) && typeof op[2] === 'number' && Number.isFinite(op[2])) {
          s.trackSwings[op[1]] = clampSwing(op[2]);
        }
        break;
      case 'mv':
        if (typeof op[1] === 'number' && Number.isFinite(op[1])) {
          s.masterVolume = clampMixerLevel(op[1]);
        }
        break;
      case 'ml':
        if (isTrackId(op[1]) && typeof op[2] === 'number' && Number.isFinite(op[2])) {
          s.mixerLevels[op[1]] = clampMixerLevel(op[2]);
        }
        break;
      case 'mpan':
        if (isTrackId(op[1]) && typeof op[2] === 'number' && Number.isFinite(op[2])) {
          s.mixerPans[op[1]] = clampMixerPan(op[2]);
        }
        break;
      case 'humor':
        if (isTrackId(op[1]) && isHumorId(op[2])) s.trackHumors[op[1]] = op[2];
        break;
      case 'mt':
        if (typeof op[1] === 'string' && VALID_QUANTIZE_TARGETS.has(op[1] as QuantizeTarget)) {
          s.masterTarget = op[1] as QuantizeTarget;
        }
        break;
      case 'sr':
        if (typeof op[1] === 'number' && Number.isFinite(op[1])) {
          s.scaleRoot = ((Math.round(op[1]) % 12) + 12) % 12;
        }
        break;
      case 'sl':
        if (typeof op[1] === 'number' && Number.isFinite(op[1])) {
          s.seqLength = clampPartStepCount(op[1]);
        }
        break;
      case 'ms':
        if (typeof op[1] === 'number' && Number.isFinite(op[1])) {
          s.masterStepCount = clampPartStepCount(op[1]);
        }
        break;
      case 'mstep':
        if (
          typeof op[1] === 'number' &&
          Number.isInteger(op[1]) &&
          op[1] >= 0 &&
          op[1] < STEP_COUNT
        ) {
          s.masterSteps[op[1]] = Boolean(op[2]);
        }
        break;
      case 'qg':
        s.quantizeGrid = clampQuantizeGridMode(op[1]);
        break;
      case 'qnt':
        if (isTrackId(op[1]) && typeof op[2] === 'number' && Number.isFinite(op[2])) {
          s.quantize[op[1]] = normalizeBinaryQuantize(op[2]);
        }
        break;
      case 'step': {
        const tid = resolveTrackIdFromIndex(op[1]);
        if (
          tid &&
          typeof op[2] === 'number' &&
          Number.isInteger(op[2]) &&
          op[2] >= 0 &&
          op[2] < STEP_COUNT
        ) {
          s.steps[tid][op[2]] = Boolean(op[3]);
        }
        break;
      }
      case 'div':
        if (isTrackId(op[1]) && typeof op[2] === 'number' && Number.isFinite(op[2])) {
          s.stepCounts[op[1]] = clampPartStepCount(op[2]);
        }
        break;
      case 'mult':
        if (isTrackId(op[1]) && typeof op[2] === 'number' && Number.isFinite(op[2])) {
          if (!s.stepMultiplierLabels) {
            s.stepMultiplierLabels = createDefaultStepMultiplierLabels();
          }
          if (!next.pendingStepMultiplierLabels) {
            next.pendingStepMultiplierLabels = {};
          }
          const incomingLabel = op.length >= 5 ? normalizeStepMultiplierLabel(op[4]) : null;
          const parsedLabel = incomingLabel ? parseStepMultiplierInput(incomingLabel) : null;
          // Recompute exact double-precision rational ratio when a valid fraction label is present
          s.stepMultipliers[op[1]] = parsedLabel
            ? parsedLabel.value
            : clampStepMultiplier(op[2]);
          s.stepMultiplierLabels[op[1]] = parsedLabel ? parsedLabel.label : null;
          if (op.length >= 4) {
            if (op[3] === null) {
              delete next.pendingStepMultipliers[op[1]];
              delete next.pendingStepMultiplierLabels[op[1]];
            } else if (typeof op[3] === 'number' && Number.isFinite(op[3])) {
              const incomingPendingLabel =
                op.length >= 6 ? normalizeStepMultiplierLabel(op[5]) : null;
              const parsedPendingLabel = incomingPendingLabel
                ? parseStepMultiplierInput(incomingPendingLabel)
                : null;
              next.pendingStepMultipliers[op[1]] = parsedPendingLabel
                ? parsedPendingLabel.value
                : clampStepMultiplier(op[3]);
              next.pendingStepMultiplierLabels[op[1]] = parsedPendingLabel
                ? parsedPendingLabel.label
                : null;
            }
          }
        }
        break;
      case 'ratch':
        if (
          isTrackId(op[1]) &&
          typeof op[2] === 'number' &&
          Number.isInteger(op[2]) &&
          op[2] >= 0 &&
          op[2] < STEP_COUNT &&
          typeof op[3] === 'number' &&
          Number.isFinite(op[3])
        ) {
          s.ratchets[op[1]][op[2]] = clampRatchetCount(op[3]);
        }
        break;
      case 'cond':
        if (
          isTrackId(op[1]) &&
          typeof op[2] === 'number' &&
          Number.isInteger(op[2]) &&
          op[2] >= 0 &&
          op[2] < STEP_COUNT &&
          typeof op[3] === 'string' &&
          VALID_TRIG_CONDITIONS.has(op[3] as TrigCondition)
        ) {
          s.conditions[op[1]][op[2]] = op[3] as TrigCondition;
        }
        break;
      case 'plock':
        if (
          isTrackId(op[1]) &&
          typeof op[2] === 'number' &&
          Number.isInteger(op[2]) &&
          op[2] >= 0 &&
          op[2] < STEP_COUNT
        ) {
          s.pLocks[op[1]][op[2]] = op[3] === null ? null : sanitizePartParamsRecord(op[3]);
        }
        break;
      case 'plk':
        if (
          isTrackId(op[1]) &&
          typeof op[2] === 'number' &&
          Number.isInteger(op[2]) &&
          op[2] >= 0 &&
          op[2] < STEP_COUNT &&
          typeof op[3] === 'string' &&
          !FORBIDDEN_KEYS.has(op[3])
        ) {
          const existing = { ...(s.pLocks[op[1]][op[2]] ?? {}) };
          if (op[4] === null) {
            delete existing[op[3]];
            s.pLocks[op[1]][op[2]] = Object.keys(existing).length > 0 ? existing : null;
          } else if (typeof op[4] === 'number' && Number.isFinite(op[4])) {
            existing[op[3]] = clampSyncedPartParamNumber(op[3], op[4]);
            s.pLocks[op[1]][op[2]] = existing;
          } else if (typeof op[4] === 'string' && op[4].length <= 32) {
            existing[op[3]] = op[4];
            s.pLocks[op[1]][op[2]] = existing;
          }
        }
        break;
      case 'fn':
        if (
          isTrackId(op[1]) &&
          typeof op[2] === 'number' &&
          Number.isInteger(op[2]) &&
          op[2] >= 0 &&
          op[2] < STEP_COUNT &&
          typeof op[3] === 'number' &&
          Number.isFinite(op[3])
        ) {
          s.fmNotes[op[1]][op[2]] = Math.max(-48, Math.min(48, Math.round(op[3])));
        }
        break;
      case 'mute':
        if (isTrackId(op[1])) s.muted[op[1]] = Boolean(op[2]);
        break;
      case 'solo':
        if (isTrackId(op[1])) s.soloed[op[1]] = Boolean(op[2]);
        break;
      case 'param':
        if (
          isTrackId(op[1]) &&
          isHumorId(op[2]) &&
          typeof op[3] === 'string' &&
          !FORBIDDEN_KEYS.has(op[3])
        ) {
          if (typeof op[4] === 'number' && Number.isFinite(op[4])) {
            s.params[op[1]][op[2]][op[3]] = clampSyncedPartParamNumber(op[3], op[4]);
          } else if (typeof op[4] === 'string' && op[4].length <= 32) {
            s.params[op[1]][op[2]][op[3]] = op[4];
          }
        }
        break;
      case 'fx':
        if (
          typeof op[1] === 'string' &&
          VALID_MASTER_FX_KEYS.has(op[1]) &&
          !FORBIDDEN_KEYS.has(op[1])
        ) {
          const val = op[2];
          if (
            (typeof val === 'number' && Number.isFinite(val)) ||
            typeof val === 'boolean' ||
            (typeof val === 'string' && val.length <= 24)
          ) {
            (s.masterFx as unknown as Record<string, unknown>)[op[1]] = val;
          }
        }
        break;
      case 'fs':
        if (typeof op[1] === 'string' && VALID_FM_SCALES.has(op[1] as FmRandomScale)) {
          next.fmScale = op[1] as FmRandomScale;
        }
        break;
      case 'rs':
        if (typeof op[1] === 'string' && VALID_RANDOMIZE_SCOPES.has(op[1] as RandomizeScope)) {
          next.randomizeScope = op[1] as RandomizeScope;
        }
        break;
      case 'arp':
        if (op[1] === 'enabled') next.arp.enabled = Boolean(op[2]);
        else if (op[1] === 'hold') next.arp.hold = Boolean(op[2]);
        else if (op[1] === 'mode' && VALID_ARP_MODES.has(op[2] as ArpMode)) {
          next.arp.mode = op[2] as ArpMode;
        } else if (op[1] === 'rate' && VALID_ARP_RATES.has(op[2] as ArpRate)) {
          next.arp.rate = op[2] as ArpRate;
        } else if (op[1] === 'octaves' && typeof op[2] === 'number' && Number.isFinite(op[2])) {
          next.arp.octaves = clampArpOctaves(op[2]);
        } else if (op[1] === 'latchedNotes' && Array.isArray(op[2])) {
          next.arp.latchedNotes = op[2]
            .filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
            .map((n) => Math.max(0, Math.min(127, Math.round(n))))
            .slice(0, 24);
        }
        break;
      default:
        break;
    }
  }

  return next;
}

function isJamSlot(val: unknown): val is JamSlot {
  return val === 'p1' || val === 'p2';
}

export function sanitizeJamPacket(raw: unknown): JamPacket | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const pkt = raw as Record<string, unknown>;
  const t = pkt.t;
  const origin = isJamSlot(pkt.o) ? pkt.o : undefined;

  if (t === 'ping') {
    if (typeof pkt.id === 'number' && typeof pkt.t0 === 'number' && Number.isFinite(pkt.t0)) {
      return { t: 'ping', id: pkt.id, t0: pkt.t0, o: origin };
    }
    return null;
  }
  if (t === 'pong') {
    if (
      typeof pkt.id === 'number' &&
      typeof pkt.t0 === 'number' &&
      typeof pkt.t1 === 'number' &&
      typeof pkt.t2 === 'number' &&
      Number.isFinite(pkt.t0) &&
      Number.isFinite(pkt.t1) &&
      Number.isFinite(pkt.t2)
    ) {
      return { t: 'pong', id: pkt.id, t0: pkt.t0, t1: pkt.t1, t2: pkt.t2, o: origin };
    }
    return null;
  }
  if (t === 'hb' || t === 'hba') {
    if (
      origin &&
      typeof pkt.id === 'number' &&
      Number.isFinite(pkt.id) &&
      typeof pkt.ts === 'number' &&
      Number.isFinite(pkt.ts)
    ) {
      return { t, id: pkt.id, ts: pkt.ts, o: origin };
    }
    return null;
  }
  if (t === 'wake') {
    if (
      origin &&
      typeof pkt.digest === 'string' &&
      pkt.digest.length > 0 &&
      pkt.digest.length <= 32 &&
      typeof pkt.ts === 'number' &&
      Number.isFinite(pkt.ts)
    ) {
      return { t: 'wake', o: origin, digest: pkt.digest, ts: pkt.ts };
    }
    return null;
  }
  if (t === 'reSync') {
    if (
      origin &&
      Array.isArray(pkt.op) &&
      pkt.op.length >= 3 &&
      pkt.op[0] === 'reSync' &&
      typeof pkt.op[1] === 'number' &&
      Number.isFinite(pkt.op[1]) &&
      typeof pkt.op[2] === 'string' &&
      pkt.op[2].length <= 32 &&
      typeof pkt.playing === 'boolean' &&
      typeof pkt.bpm === 'number' &&
      Number.isFinite(pkt.bpm) &&
      typeof pkt.seqLength === 'number' &&
      Number.isFinite(pkt.seqLength) &&
      typeof pkt.barOriginPerfMs === 'number' &&
      Number.isFinite(pkt.barOriginPerfMs) &&
      typeof pkt.sentAtMs === 'number' &&
      Number.isFinite(pkt.sentAtMs)
    ) {
      const hasFourTuple = typeof pkt.op[3] === 'string' && pkt.op[3].length <= 32;
      const transportDigest = hasFourTuple
        ? (pkt.op[2] as string)
        : computeTransportStateDigest({
            playing: pkt.playing,
            bpm: clampBpm(pkt.bpm),
            seqLength: clampPartStepCount(pkt.seqLength),
            syncMode:
              typeof pkt.syncMode === 'string' && VALID_SYNC_MODES.has(pkt.syncMode as JamSyncMode)
                ? (pkt.syncMode as JamSyncMode)
                : 'standard',
          });
      const stateHash = hasFourTuple ? (pkt.op[3] as string) : (pkt.op[2] as string);
      const cleanOps = Array.isArray(pkt.ops)
        ? (pkt.ops.filter((op) => Array.isArray(op) && typeof op[0] === 'string') as JamDeltaOp[])
        : undefined;
      const cleanSnap =
        pkt.snapshot &&
        typeof pkt.snapshot === 'object' &&
        !Array.isArray(pkt.snapshot) &&
        (pkt.snapshot as Record<string, unknown>).seqState
          ? (pkt.snapshot as JamSyncSnapshot)
          : undefined;
      return {
        t: 'reSync',
        o: origin,
        op: ['reSync', Math.max(0, Math.round(pkt.op[1])), transportDigest, stateHash],
        playing: pkt.playing,
        bpm: clampBpm(pkt.bpm),
        seqLength: clampPartStepCount(pkt.seqLength),
        barOriginPerfMs: pkt.barOriginPerfMs,
        sentAtMs: pkt.sentAtMs,
        syncMode:
          typeof pkt.syncMode === 'string' && VALID_SYNC_MODES.has(pkt.syncMode as JamSyncMode)
            ? (pkt.syncMode as JamSyncMode)
            : undefined,
        ops: cleanOps && cleanOps.length > 0 ? cleanOps : undefined,
        snapshot: cleanSnap,
      };
    }
    return null;
  }
  if (t === 'rc' || t === 'rca') {
    if (
      origin &&
      typeof pkt.id === 'number' &&
      Number.isFinite(pkt.id) &&
      typeof pkt.ts === 'number' &&
      Number.isFinite(pkt.ts)
    ) {
      return { t, id: pkt.id, o: origin, ts: pkt.ts };
    }
    return null;
  }
  if (t === 'bye') {
    return origin ? { t: 'bye', o: origin } : null;
  }
  if (t === 'reqSnap') {
    return origin ? { t: 'reqSnap', o: origin } : null;
  }
  if (t === 'mode') {
    if (
      origin &&
      typeof pkt.syncMode === 'string' &&
      VALID_SYNC_MODES.has(pkt.syncMode as JamSyncMode) &&
      typeof pkt.roomDelayMs === 'number' &&
      Number.isFinite(pkt.roomDelayMs)
    ) {
      return {
        t: 'mode',
        o: origin,
        syncMode: pkt.syncMode as JamSyncMode,
        roomDelayMs: clampRoomDelayMs(pkt.roomDelayMs),
      };
    }
    return null;
  }
  if (t === 'rdel') {
    if (origin && typeof pkt.roomDelayMs === 'number' && Number.isFinite(pkt.roomDelayMs)) {
      return {
        t: 'rdel',
        o: origin,
        roomDelayMs: clampRoomDelayMs(pkt.roomDelayMs),
      };
    }
    return null;
  }
  if (t === 'lt') {
    if (
      origin &&
      Array.isArray(pkt.op) &&
      pkt.op.length >= 2 &&
      (pkt.op[0] === 'lockTrack' || pkt.op[0] === 'unlockTrack') &&
      typeof pkt.op[1] === 'number' &&
      Number.isInteger(pkt.op[1]) &&
      pkt.op[1] >= 0 &&
      pkt.op[1] < TRACK_ORDER.length
    ) {
      return { t: 'lt', o: origin, op: [pkt.op[0], pkt.op[1]] };
    }
    return null;
  }
  if (t === 'cs') {
    if (
      origin &&
      Array.isArray(pkt.op) &&
      pkt.op.length >= 4 &&
      pkt.op[0] === 'captureStep' &&
      typeof pkt.op[1] === 'number' &&
      Number.isInteger(pkt.op[1]) &&
      pkt.op[1] >= 0 &&
      pkt.op[1] < TRACK_ORDER.length &&
      typeof pkt.op[2] === 'number' &&
      Number.isInteger(pkt.op[2]) &&
      pkt.op[2] >= 0 &&
      pkt.op[2] < STEP_COUNT &&
      pkt.op[3] &&
      typeof pkt.op[3] === 'object' &&
      !Array.isArray(pkt.op[3])
    ) {
      const rawNote = pkt.op[3] as Record<string, unknown>;
      const active = Boolean(rawNote.active);
      const noteData: CapturedStepNoteData = { active };
      if (typeof rawNote.fmNote === 'number' && Number.isFinite(rawNote.fmNote)) {
        noteData.fmNote = Math.max(-48, Math.min(48, Math.round(rawNote.fmNote)));
      }
      if (rawNote.pLock === null) {
        noteData.pLock = null;
      } else if (rawNote.pLock !== undefined) {
        noteData.pLock = sanitizePartParamsRecord(rawNote.pLock);
      }
      return {
        t: 'cs',
        o: origin,
        op: ['captureStep', pkt.op[1], pkt.op[2], noteData],
      };
    }
    return null;
  }
  if (t === 'tr') {
    if (
      origin &&
      typeof pkt.playing === 'boolean' &&
      typeof pkt.bpm === 'number' &&
      Number.isFinite(pkt.bpm) &&
      typeof pkt.seqLength === 'number' &&
      Number.isFinite(pkt.seqLength) &&
      typeof pkt.barOriginPerfMs === 'number' &&
      Number.isFinite(pkt.barOriginPerfMs) &&
      typeof pkt.sentAtMs === 'number' &&
      Number.isFinite(pkt.sentAtMs)
    ) {
      return {
        t: 'tr',
        o: origin,
        playing: pkt.playing,
        bpm: clampBpm(pkt.bpm),
        seqLength: clampPartStepCount(pkt.seqLength),
        barOriginPerfMs: pkt.barOriginPerfMs,
        sentAtMs: pkt.sentAtMs,
        sameRoom: Boolean(pkt.sameRoom),
        startBarIndex:
          typeof pkt.startBarIndex === 'number' && Number.isFinite(pkt.startBarIndex)
            ? Math.max(0, Math.floor(pkt.startBarIndex))
            : undefined,
      };
    }
    return null;
  }
  if (t === 'trq') {
    if (origin && typeof pkt.playing === 'boolean') {
      return { t: 'trq', o: origin, playing: pkt.playing };
    }
    return null;
  }
  if (t === 'd') {
    if (Array.isArray(pkt.ops)) {
      const ts = typeof pkt.ts === 'number' && Number.isFinite(pkt.ts) ? pkt.ts : undefined;
      return { t: 'd', o: origin, ts, ops: pkt.ops as JamDeltaOp[] };
    }
    return null;
  }
  if (t === 'snap') {
    if (
      origin &&
      pkt.snapshot &&
      typeof pkt.snapshot === 'object' &&
      typeof pkt.playing === 'boolean' &&
      typeof pkt.barOriginPerfMs === 'number' &&
      Number.isFinite(pkt.barOriginPerfMs) &&
      typeof pkt.sentAtMs === 'number' &&
      Number.isFinite(pkt.sentAtMs)
    ) {
      const syncMode =
        typeof pkt.syncMode === 'string' && VALID_SYNC_MODES.has(pkt.syncMode as JamSyncMode)
          ? (pkt.syncMode as JamSyncMode)
          : undefined;
      return {
        ...(pkt as unknown as Exclude<JamPacket, { t: 'snap' }>),
        t: 'snap',
        o: origin,
        snapshot: pkt.snapshot as JamSyncSnapshot,
        playing: pkt.playing,
        barOriginPerfMs: pkt.barOriginPerfMs,
        sentAtMs: pkt.sentAtMs,
        syncMode,
      };
    }
    return null;
  }
  if (t === 'l') {
    const ts = typeof pkt.ts === 'number' && Number.isFinite(pkt.ts) ? pkt.ts : undefined;
    if (Array.isArray(pkt.n) && pkt.n.length >= 5 && pkt.n[0] === 'note' && isTrackId(pkt.n[1])) {
      const tr = pkt.n[1];
      const rawPitch = Number(pkt.n[2]);
      const rawVel = Number(pkt.n[3]);
      const rawDur = Number(pkt.n[4]);
      if (!Number.isFinite(rawPitch) || !Number.isFinite(rawVel) || !Number.isFinite(rawDur)) {
        return null;
      }
      const p = pkt.p !== undefined ? sanitizePartParamsRecord(pkt.p) ?? undefined : undefined;
      return {
        t: 'l',
        o: origin,
        ts,
        k: pkt.k === 'tg' ? 'tg' : rawVel > 0 ? 'no' : 'nf',
        tr,
        m:
          rawPitch < 0
            ? undefined
            : Math.max(-48, Math.min(127, Math.round(rawPitch))),
        p,
        n: [
          'note',
          tr,
          rawPitch < 0 ? -1 : Math.max(-48, Math.min(127, Math.round(rawPitch))),
          Math.max(0, Math.min(127, Math.round(rawVel))),
          Math.max(0, Math.min(16000, Math.round(rawDur))),
        ],
      };
    }
    const k = pkt.k;
    if (
      (k === 'no' || k === 'nf') &&
      isTrackId(pkt.tr) &&
      typeof pkt.m === 'number' &&
      Number.isFinite(pkt.m)
    ) {
      return {
        t: 'l',
        o: origin,
        ts,
        k,
        tr: pkt.tr,
        m: Math.max(0, Math.min(127, Math.round(pkt.m))),
      };
    }
    if (k === 'tg' && isTrackId(pkt.tr)) {
      const m =
        typeof pkt.m === 'number' && Number.isFinite(pkt.m)
          ? Math.max(-48, Math.min(127, Math.round(pkt.m)))
          : undefined;
      const p = pkt.p !== undefined ? sanitizePartParamsRecord(pkt.p) ?? undefined : undefined;
      return { t: 'l', o: origin, ts, k: 'tg', tr: pkt.tr, m, p };
    }
  }
  return null;
}

void MASTER_FX_KNOBS;
void PLATE_REVERB_KNOBS;

export interface JamDataChannelLike {
  readyState: RTCDataChannelState;
  ordered?: boolean;
  maxRetransmits?: number | null;
  send(data: string): void;
  close(): void;
  addEventListener?(type: string, listener: (ev: { data?: unknown }) => void): void;
  removeEventListener?(type: string, listener: (ev: { data?: unknown }) => void): void;
  onopen?: (() => void) | null;
  onclose?: (() => void) | null;
  onerror?: (() => void) | null;
  onmessage?: ((ev: { data: unknown }) => void) | null;
}

export interface JamPeerConnectionLike {
  iceConnectionState?: RTCIceConnectionState;
  oniceconnectionstatechange?: (() => void) | null;
  restartIce?: () => void;
  createDataChannel(label: string, init?: RTCDataChannelInit): JamDataChannelLike;
}

export interface JamDataConnectionLike {
  open: boolean;
  peerConnection?: JamPeerConnectionLike;
  send(data: unknown): void;
  close(): void;
  on(event: string, listener: (...args: unknown[]) => void): void;
}

export interface JamPeerLike {
  id?: string;
  destroyed?: boolean;
  connect(
    peerId: string,
    options?: { label?: string; reliable?: boolean; serialization?: string }
  ): JamDataConnectionLike;
  destroy(): void;
  on(event: string, listener: (...args: unknown[]) => void): void;
}

export type CreatePeerFactory = (peerId: string) => Promise<JamPeerLike>;

async function defaultCreatePeer(peerId: string): Promise<JamPeerLike> {
  const mod = await import('peerjs');
  const PeerCtor = mod.Peer ?? mod.default;
  return new PeerCtor(peerId, {
    debug: 0,
    config: {
      iceServers: buildJamIceServers(),
      iceCandidatePoolSize: 4,
      iceTransportPolicy: 'all',
    },
  }) as unknown as JamPeerLike;
}

export interface RemoteHighlightState {
  remoteActiveTracks: Partial<Record<TrackId, boolean>>;
  localLockedTracks: Partial<Record<TrackId, boolean>>;
  remoteRecLockedTracks: Partial<Record<TrackId, boolean>>;
  localRecLockedTracks: Partial<Record<TrackId, boolean>>;
  remoteActiveSteps: Record<string, boolean>;
  remoteStepOrigins: Record<string, JamSlot>;
  remoteControlHalos: Record<string, JamSlot>;
  remoteActiveMidi: { trackId: TrackId; midi: number } | null;
}

const EMPTY_REMOTE_HIGHLIGHTS: RemoteHighlightState = {
  remoteActiveTracks: {},
  localLockedTracks: {},
  remoteRecLockedTracks: {},
  localRecLockedTracks: {},
  remoteActiveSteps: {},
  remoteStepOrigins: {},
  remoteControlHalos: {},
  remoteActiveMidi: null,
};

export interface UseJamLinkOptions {
  snapshot: JamSyncSnapshot;
  isPlaying: boolean;
  isLocalRecording: boolean;
  localRecordingTrack: TrackId;
  getBarOriginSec: () => number;
  getAudioTimeSec: () => number;
  ensureAudioUnlocked: () => void;
  applyRemoteSnapshot: (
    next: JamSyncSnapshot,
    changedKeys: {
      masterFxChanged: boolean;
      mixerOrAudibilityChanged: boolean;
      resOrChorusTracks: TrackId[];
      humorsChanged: boolean;
      bpmChanged: boolean;
    },
    meta?: { fromRemote: true; origin?: JamSlot }
  ) => void;
  onRemoteStartSequencer: (epoch: { barOriginSec: number; startBarIndex: number }) => void;
  onRemoteStopSequencer: () => void;
  onRemoteUpdateTransportPhase: (epoch: {
    barOriginSec: number;
    bpm: number;
    seqLength: number;
  }) => void;
  onRemoteTransportRequest?: (playing: boolean) => void;
  onRemoteTriggerPart: (
    trackId: TrackId,
    whenSec: number | undefined,
    overrideMidi?: number,
    overrideParams?: Partial<PartParams>
  ) => void;
  onRemoteNoteOn: (trackId: TrackId, midi: number, whenSec: number | undefined) => void;
  onRemoteNoteOff: (trackId: TrackId, midi: number) => void;
  setEngineRoomDelayMs?: (delayMs: number) => void;
  createPeer?: CreatePeerFactory;
}

export interface JamLinkController {
  activeSlot: JamSlot | null;
  status: JamLinkStatus;
  rttMs: number | null;
  jitterMs: number | null;
  quality: JamLinkQuality;
  notice: string | null;
  takenSlot: JamSlot | null;
  gridSnap: boolean;
  syncMode: JamSyncMode;
  roomDelayMs: number;
  highlights: RemoteHighlightState;
  toggleSlot: (slot: JamSlot) => void;
  switchToSlot: (slot: JamSlot) => void;
  toggleGridSnap: () => void;
  cycleSyncMode: () => void;
  setRoomDelayMs: (delayMs: number) => void;
  dismissNotice: () => void;
  emitLiveEvent: (evt: JamLiveEventPayload) => void;
  emitCapturedStep: (trackId: TrackId, stepIndex: number, noteData: CapturedStepNoteData) => void;
  emitTransportToggleRequest: (playing: boolean) => boolean;
}

function summarizeSnapshotChanges(
  prev: JamSyncSnapshot,
  next: JamSyncSnapshot
): {
  masterFxChanged: boolean;
  mixerOrAudibilityChanged: boolean;
  resOrChorusTracks: TrackId[];
  humorsChanged: boolean;
  bpmChanged: boolean;
} {
  const p = prev.seqState;
  const n = next.seqState;
  let masterFxChanged = false;
  for (const k of VALID_MASTER_FX_KEYS as Set<keyof MasterFxParams>) {
    if (p.masterFx[k] !== n.masterFx[k]) {
      masterFxChanged = true;
      break;
    }
  }
  const mixerOrAudibilityChanged =
    p.masterVolume !== n.masterVolume ||
    !shallowEqualRecord(p.mixerLevels, n.mixerLevels) ||
    !shallowEqualRecord(p.mixerPans, n.mixerPans) ||
    !shallowEqualRecord(p.muted, n.muted) ||
    !shallowEqualRecord(p.soloed, n.soloed);

  let humorsChanged = false;
  const resOrChorusTracks: TrackId[] = [];
  for (const tid of TRACK_ORDER) {
    if (p.trackHumors[tid] !== n.trackHumors[tid]) {
      humorsChanged = true;
      resOrChorusTracks.push(tid);
      continue;
    }
    const hid = n.trackHumors[tid];
    if (!shallowEqualRecord(p.params[tid][hid], n.params[tid][hid])) {
      resOrChorusTracks.push(tid);
    }
  }
  return {
    masterFxChanged,
    mixerOrAudibilityChanged,
    resOrChorusTracks,
    humorsChanged,
    bpmChanged: p.bpm !== n.bpm,
  };
}

/**
 * Self-contained serverless WebRTC two-player jam controller (`P1` / `P2`).
 * Initializes zero sockets/peers until the user explicitly activates `P1` or `P2`.
 */
export function useJamLink(options: UseJamLinkOptions): JamLinkController {
  const [activeSlot, setActiveSlot] = useState<JamSlot | null>(null);
  const [status, setStatus] = useState<JamLinkStatus>('offline');
  const [rttMs, setRttMs] = useState<number | null>(null);
  const [jitterMs, setJitterMs] = useState<number | null>(null);
  const [quality, setQuality] = useState<JamLinkQuality>('good');
  const [notice, setNotice] = useState<string | null>(null);
  const [takenSlot, setTakenSlot] = useState<JamSlot | null>(null);
  // Re-architected SYNC PLAY (GRID LOCK) defaults to ON (true)
  const [gridSnap, setGridSnap] = useState<boolean>(true);
  const [syncMode, setSyncMode] = useState<JamSyncMode>('standard');
  const [roomDelayMs, setRoomDelayMsState] = useState<number>(0);
  const [highlights, setHighlights] = useState<RemoteHighlightState>(EMPTY_REMOTE_HIGHLIGHTS);

  const optionsRef = useRef(options);
  optionsRef.current = options;

  const latestSnapshotRef = useRef<JamSyncSnapshot>(options.snapshot);
  latestSnapshotRef.current = options.snapshot;

  const activeSlotRef = useRef<JamSlot | null>(null);
  const statusRef = useRef<JamLinkStatus>('offline');
  const gridSnapRef = useRef<boolean>(true);
  gridSnapRef.current = gridSnap;
  const syncModeRef = useRef<JamSyncMode>('standard');
  syncModeRef.current = syncMode;
  const roomDelayMsRef = useRef<number>(0);
  roomDelayMsRef.current = roomDelayMs;

  const peerRef = useRef<JamPeerLike | null>(null);
  const connRef = useRef<JamDataConnectionLike | null>(null);
  const fastChannelRef = useRef<JamDataChannelLike | null>(null);
  const sessionTokenRef = useRef(0);

  const clockFilterRef = useRef(new ClockSyncFilter(10));
  const ownershipRef = useRef(new DialOwnershipTracker(SOFT_OWNERSHIP_TTL_MS));
  const smootherRef = useRef(new RemoteParamSmoother(PARAM_SMOOTH_TAU_SEC));
  const smootherKindsRef = useRef<
    Map<
      string,
      | { kind: 'param'; trackId: TrackId; humorId: HumorId; key: string }
      | { kind: 'fx'; key: keyof MasterFxParams }
      | { kind: 'ml'; trackId: TrackId }
      | { kind: 'mpan'; trackId: TrackId }
      | { kind: 'mv' }
    >
  >(new Map());

  const localRecLockedTracksRef = useRef<Partial<Record<TrackId, boolean>>>({});
  const remoteRecLockedTracksRef = useRef<Partial<Record<TrackId, boolean>>>({});

  const inboundQueueRef = useRef(new BoundedAsyncActionQueue<JamPacket>(MAX_INBOUND_QUEUE));
  const inboundDrainRafRef = useRef<number | null>(null);
  const inboundDrainTimerRef = useRef<number | null>(null);
  const snapReceivedRef = useRef<boolean>(false);
  const reqSnapTimerRef = useRef<number | null>(null);

  const remoteStepExpiryRef = useRef<Map<string, { origin: JamSlot; expiresAt: number }>>(
    new Map()
  );
  const remoteControlHaloExpiryRef = useRef<Map<string, { origin: JamSlot; expiresAt: number }>>(
    new Map()
  );
  const remoteNoteHighlightRef = useRef<{ trackId: TrackId; midi: number; expiresAt: number } | null>(
    null
  );
  const highlightTimerRef = useRef<number | null>(null);
  const smoothRafRef = useRef<number | null>(null);
  const lastSmoothTickMsRef = useRef<number>(0);

  const pingIdRef = useRef(1);
  const heartbeatIdRef = useRef(1);
  const rollCallIdRef = useRef(1);
  const reSyncTickRef = useRef(1);
  const pendingPingsRef = useRef<Map<number, number>>(new Map());
  const lastRemoteRxMsRef = useRef<number>(0);
  const missedRollCallsRef = useRef<number>(0);
  const reconnectStartedAtMsRef = useRef<number | null>(null);
  const isBackgroundedRef = useRef<boolean>(false);

  const lastLeaderEpochRef = useRef<{
    barOriginPerfMs: number;
    bpm: number;
    seqLength: number;
    sameRoom?: boolean;
  } | null>(null);
  const lastSyncedRef = useRef<JamSyncSnapshot | null>(null);
  const pendingReliableOpsRef = useRef<JamDeltaOp[]>([]);
  const pendingFastOpsRef = useRef<JamDeltaOp[]>([]);
  const deltaFlushTimerRef = useRef<number | null>(null);
  const pingIntervalRef = useRef<number | null>(null);
  const heartbeatIntervalRef = useRef<number | null>(null);
  const rollCallIntervalRef = useRef<number | null>(null);
  const connectRetryIntervalRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);
  const openTimeoutRef = useRef<number | null>(null);
  const noticeTimeoutRef = useRef<number | null>(null);
  const prevTransportRef = useRef<{ playing: boolean; bpm: number; seqLength: number }>({
    playing: options.isPlaying,
    bpm: options.snapshot.seqState.bpm,
    seqLength: options.snapshot.seqState.seqLength,
  });

  const syncHighlightSnapshot = useCallback(() => {
    const now = performance.now();
    const { localLockedTracks, remoteActiveTracks } = ownershipRef.current.prune(now);

    const remoteActiveSteps: Record<string, boolean> = {};
    const remoteStepOrigins: Record<string, JamSlot> = {};
    for (const [k, entry] of remoteStepExpiryRef.current.entries()) {
      if (now >= entry.expiresAt) {
        remoteStepExpiryRef.current.delete(k);
      } else {
        remoteActiveSteps[k] = true;
        remoteStepOrigins[k] = entry.origin;
      }
    }

    const remoteControlHalos: Record<string, JamSlot> = {};
    for (const [k, entry] of remoteControlHaloExpiryRef.current.entries()) {
      if (now >= entry.expiresAt) {
        remoteControlHaloExpiryRef.current.delete(k);
      } else {
        remoteControlHalos[k] = entry.origin;
      }
    }

    let remoteActiveMidi: { trackId: TrackId; midi: number } | null = null;
    if (remoteNoteHighlightRef.current) {
      if (now >= remoteNoteHighlightRef.current.expiresAt) {
        remoteNoteHighlightRef.current = null;
      } else {
        remoteActiveMidi = {
          trackId: remoteNoteHighlightRef.current.trackId,
          midi: remoteNoteHighlightRef.current.midi,
        };
      }
    }

    const remoteRecLockedTracks: Partial<Record<TrackId, boolean>> = {
      ...remoteRecLockedTracksRef.current,
    };
    const localRecLockedTracks: Partial<Record<TrackId, boolean>> = {
      ...localRecLockedTracksRef.current,
    };

    setHighlights({
      remoteActiveTracks,
      localLockedTracks,
      remoteRecLockedTracks,
      localRecLockedTracks,
      remoteActiveSteps,
      remoteStepOrigins,
      remoteControlHalos,
      remoteActiveMidi,
    });

    const hasPendingExpiry =
      Object.keys(localLockedTracks).length > 0 ||
      Object.keys(remoteActiveTracks).length > 0 ||
      Object.keys(remoteActiveSteps).length > 0 ||
      Object.keys(remoteControlHalos).length > 0 ||
      remoteActiveMidi !== null;

    if (hasPendingExpiry) {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      highlightTimerRef.current = window.setTimeout(() => {
        highlightTimerRef.current = null;
        syncHighlightSnapshot();
      }, 140);
    }
  }, []);

  const clearTimers = useCallback(() => {
    if (deltaFlushTimerRef.current !== null) {
      window.clearTimeout(deltaFlushTimerRef.current);
      deltaFlushTimerRef.current = null;
    }
    if (pingIntervalRef.current !== null) {
      window.clearInterval(pingIntervalRef.current);
      pingIntervalRef.current = null;
    }
    if (heartbeatIntervalRef.current !== null) {
      window.clearInterval(heartbeatIntervalRef.current);
      heartbeatIntervalRef.current = null;
    }
    if (rollCallIntervalRef.current !== null) {
      window.clearInterval(rollCallIntervalRef.current);
      rollCallIntervalRef.current = null;
    }
    if (connectRetryIntervalRef.current !== null) {
      window.clearTimeout(connectRetryIntervalRef.current);
      connectRetryIntervalRef.current = null;
    }
    reconnectAttemptRef.current = 0;
    if (openTimeoutRef.current !== null) {
      window.clearTimeout(openTimeoutRef.current);
      openTimeoutRef.current = null;
    }
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = null;
    }
    if (reqSnapTimerRef.current !== null) {
      window.clearTimeout(reqSnapTimerRef.current);
      reqSnapTimerRef.current = null;
    }
    if (inboundDrainRafRef.current !== null) {
      cancelAnimationFrame(inboundDrainRafRef.current);
      inboundDrainRafRef.current = null;
    }
    if (inboundDrainTimerRef.current !== null) {
      window.clearTimeout(inboundDrainTimerRef.current);
      inboundDrainTimerRef.current = null;
    }
    if (smoothRafRef.current !== null) {
      cancelAnimationFrame(smoothRafRef.current);
      smoothRafRef.current = null;
    }
    inboundQueueRef.current.clear();
    pendingReliableOpsRef.current = [];
    pendingFastOpsRef.current = [];
    pendingPingsRef.current.clear();
    smootherRef.current.clear();
    smootherKindsRef.current.clear();
    remoteStepExpiryRef.current.clear();
    remoteControlHaloExpiryRef.current.clear();
    remoteNoteHighlightRef.current = null;
    remoteRecLockedTracksRef.current = {};
    reconnectStartedAtMsRef.current = null;
    snapReceivedRef.current = false;
  }, []);

  const showTransientNotice = useCallback((msg: string, durationMs = 4500) => {
    if (noticeTimeoutRef.current !== null) {
      window.clearTimeout(noticeTimeoutRef.current);
    }
    setNotice(msg);
    noticeTimeoutRef.current = window.setTimeout(() => {
      setNotice(null);
      setTakenSlot(null);
      noticeTimeoutRef.current = null;
    }, durationMs);
  }, []);

  const sendPacket = useCallback((pkt: JamPacket, channel: JamChannelKind = 'reliable') => {
    // Hibernation Detection: pause non-essential outbound RTC traffic while backgrounded
    const isHibernating =
      isBackgroundedRef.current ||
      (typeof document !== 'undefined' && document.visibilityState === 'hidden');
    if (
      isHibernating &&
      (pkt.t === 'd' || pkt.t === 'l' || pkt.t === 'hb' || pkt.t === 'ping' || pkt.t === 'rc')
    ) {
      return;
    }
    if (channel === 'fast') {
      const fastDc = fastChannelRef.current;
      if (fastDc && fastDc.readyState === 'open') {
        try {
          fastDc.send(JSON.stringify(pkt));
          return;
        } catch {
          // fall through to reliable connection
        }
      }
    }
    const conn = connRef.current;
    if (!conn || !conn.open) return;
    try {
      conn.send(pkt);
    } catch {
      // Ignore transient WebRTC send failures safely
    }
  }, []);

  const computeLeaderBarOriginPerfMs = useCallback((): number => {
    const opts = optionsRef.current;
    const nowPerf = performance.now();
    const audioNow = opts.getAudioTimeSec();
    const barOriginSec = opts.getBarOriginSec();
    return nowPerf + (barOriginSec - audioNow) * 1000;
  }, []);

  const applyP2DelayToOriginSec = useCallback(
    (rawOriginSec: number): number => {
      if (syncModeRef.current !== 'same_room' || activeSlotRef.current !== 'p2') {
        optionsRef.current.setEngineRoomDelayMs?.(0);
        return rawOriginSec;
      }
      const adj = resolveP2RoomDelayAdjustment(roomDelayMsRef.current);
      optionsRef.current.setEngineRoomDelayMs?.(adj.engineDelayMs);
      return rawOriginSec + adj.schedulerOffsetSec;
    },
    []
  );

  const ensureSmoothingLoop = useCallback(() => {
    if (smoothRafRef.current !== null || !smootherRef.current.hasActive()) return;
    lastSmoothTickMsRef.current = performance.now();

    const tick = (nowMs: number) => {
      smoothRafRef.current = null;
      if (statusRef.current !== 'linked') return;
      const dtSec = Math.max(0.004, (nowMs - lastSmoothTickMsRef.current) / 1000);
      lastSmoothTickMsRef.current = nowMs;
      const updates = smootherRef.current.step(dtSec);
      if (updates.size === 0) return;

      const opts = optionsRef.current;
      let nextSnap: JamSyncSnapshot | null = null;
      const changedTracks = new Set<TrackId>();
      let masterFxChanged = false;
      let mixerChanged = false;

      for (const [sKey, val] of updates.entries()) {
        const meta = smootherKindsRef.current.get(sKey);
        if (!meta) continue;
        if (!nextSnap) {
          nextSnap = cloneJamSyncSnapshot(latestSnapshotRef.current);
        }
        if (meta.kind === 'param') {
          nextSnap.seqState.params[meta.trackId][meta.humorId][meta.key] = roundWireNumber(val);
          changedTracks.add(meta.trackId);
        } else if (meta.kind === 'fx') {
          (nextSnap.seqState.masterFx as unknown as Record<string, unknown>)[meta.key] =
            roundWireNumber(val);
          masterFxChanged = true;
        } else if (meta.kind === 'ml') {
          nextSnap.seqState.mixerLevels[meta.trackId] = clampMixerLevel(val);
          mixerChanged = true;
        } else if (meta.kind === 'mpan') {
          if (!nextSnap.seqState.mixerPans) {
            nextSnap.seqState.mixerPans = createDefaultMixerPans();
          }
          nextSnap.seqState.mixerPans[meta.trackId] = clampMixerPan(val);
          mixerChanged = true;
        } else if (meta.kind === 'mv') {
          nextSnap.seqState.masterVolume = clampMixerLevel(val);
          mixerChanged = true;
        }
      }

      if (nextSnap) {
        latestSnapshotRef.current = nextSnap;
        lastSyncedRef.current = cloneJamSyncSnapshot(nextSnap);
        opts.applyRemoteSnapshot(
          nextSnap,
          {
            masterFxChanged,
            mixerOrAudibilityChanged: mixerChanged,
            resOrChorusTracks: Array.from(changedTracks),
            humorsChanged: false,
            bpmChanged: false,
          },
          { fromRemote: true, origin: activeSlotRef.current === 'p1' ? 'p2' : 'p1' }
        );
      }

      if (smootherRef.current.hasActive()) {
        smoothRafRef.current = requestAnimationFrame(tick);
      }
    };

    smoothRafRef.current = requestAnimationFrame(tick);
  }, []);

  const teardownSession = useCallback(
    (nextStatus: JamLinkStatus = 'offline') => {
      if (connRef.current?.open && activeSlotRef.current) {
        try {
          connRef.current.send({ t: 'bye', o: activeSlotRef.current });
        } catch {
          // ignore
        }
      }
      sessionTokenRef.current += 1;
      clearTimers();
      optionsRef.current.setEngineRoomDelayMs?.(0);
      if (fastChannelRef.current) {
        try {
          fastChannelRef.current.onopen = null;
          fastChannelRef.current.onclose = null;
          fastChannelRef.current.onerror = null;
          fastChannelRef.current.onmessage = null;
          fastChannelRef.current.close();
        } catch {
          // ignore
        }
        fastChannelRef.current = null;
      }
      if (connRef.current) {
        try {
          connRef.current.close();
        } catch {
          // ignore
        }
        connRef.current = null;
      }
      if (peerRef.current) {
        try {
          peerRef.current.destroy();
        } catch {
          // ignore
        }
        peerRef.current = null;
      }
      clockFilterRef.current.reset();
      ownershipRef.current.reset();
      lastLeaderEpochRef.current = null;
      lastSyncedRef.current = null;
      activeSlotRef.current = null;
      statusRef.current = nextStatus;
      missedRollCallsRef.current = 0;
      setActiveSlot(null);
      setStatus(nextStatus);
      setRttMs(null);
      setJitterMs(null);
      setQuality('good');
      setHighlights(EMPTY_REMOTE_HIGHLIGHTS);
    },
    [clearTimers]
  );

  const sendPing = useCallback(() => {
    const conn = connRef.current;
    if (!conn || !conn.open) return;
    const id = pingIdRef.current++;
    const t0 = performance.now();
    pendingPingsRef.current.set(id, t0);
    if (pendingPingsRef.current.size > 16) {
      const oldest = pendingPingsRef.current.keys().next().value;
      if (oldest !== undefined) pendingPingsRef.current.delete(oldest);
    }
    const channel: JamChannelKind =
      fastChannelRef.current?.readyState === 'open' ? 'fast' : 'reliable';
    sendPacket({ t: 'ping', id, t0, o: activeSlotRef.current ?? undefined }, channel);
  }, [sendPacket]);

  const sendRollCall = useCallback(() => {
    const conn = connRef.current;
    const slot = activeSlotRef.current;
    if (!conn || !conn.open || !slot) return;
    const now = performance.now();
    if (lastRemoteRxMsRef.current > 0 && now - lastRemoteRxMsRef.current > 4500) {
      missedRollCallsRef.current += 1;
      setQuality('dropped');
    }
    if (missedRollCallsRef.current >= 3) {
      showTransientNotice('LINK TIMEOUT', 5000);
    }
    const id = rollCallIdRef.current++;
    sendPacket({ t: 'rc', id, o: slot, ts: Math.round(now) }, 'reliable');
  }, [sendPacket, showTransientNotice]);

  const sendAuthoritativeSnap = useCallback(() => {
    if (activeSlotRef.current !== 'p1' || !connRef.current?.open) return;
    if (!shouldSyncMusicalContent(syncModeRef.current)) return;
    const opts = optionsRef.current;
    const snapCopy = cloneJamSyncSnapshot(latestSnapshotRef.current);
    lastSyncedRef.current = snapCopy;
    sendPacket(
      {
        t: 'snap',
        o: 'p1',
        snapshot: snapCopy,
        playing: opts.isPlaying,
        barOriginPerfMs: opts.isPlaying
          ? computeLeaderBarOriginPerfMs()
          : performance.now(),
        sentAtMs: performance.now(),
        syncMode: syncModeRef.current,
      },
      'reliable'
    );
  }, [computeLeaderBarOriginPerfMs, sendPacket]);

  const sendCompactReSync = useCallback(
    (peerDigest?: string) => {
      if (activeSlotRef.current !== 'p1' || !connRef.current?.open) return;
      const opts = optionsRef.current;
      const currentSnap = latestSnapshotRef.current;
      const localDigest = computeStateDigest(currentSnap);
      const transportDigest = computeTransportStateDigest({
        playing: opts.isPlaying,
        bpm: currentSnap.seqState.bpm,
        seqLength: currentSnap.seqState.seqLength,
        syncMode: syncModeRef.current,
      });
      const tick = reSyncTickRef.current++;
      const musicalSync = shouldSyncMusicalContent(syncModeRef.current);
      const needsContentDiff = musicalSync && peerDigest !== localDigest;

      let ops: JamDeltaOp[] | undefined;
      let fallbackSnapshot: JamSyncSnapshot | undefined;
      if (needsContentDiff) {
        if (lastSyncedRef.current) {
          const delta = diffJamStateToOps(lastSyncedRef.current, currentSnap);
          if (delta.length > 0 && delta.length <= 24) {
            ops = delta;
          } else {
            fallbackSnapshot = cloneJamSyncSnapshot(currentSnap);
          }
        } else {
          fallbackSnapshot = cloneJamSyncSnapshot(currentSnap);
        }
        lastSyncedRef.current = cloneJamSyncSnapshot(currentSnap);
      }

      sendPacket(
        {
          t: 'reSync',
          o: 'p1',
          op: ['reSync', tick, transportDigest, localDigest],
          playing: opts.isPlaying,
          bpm: currentSnap.seqState.bpm,
          seqLength: currentSnap.seqState.seqLength,
          barOriginPerfMs: opts.isPlaying
            ? computeLeaderBarOriginPerfMs()
            : performance.now(),
          sentAtMs: performance.now(),
          syncMode: syncModeRef.current,
          ...(ops ? { ops } : {}),
          ...(fallbackSnapshot ? { snapshot: fallbackSnapshot } : {}),
        },
        'reliable'
      );
    },
    [computeLeaderBarOriginPerfMs, sendPacket]
  );

  const sendHeartbeat = useCallback(() => {
    const conn = connRef.current;
    const slot = activeSlotRef.current;
    if (!conn || !conn.open || !slot) return;
    const isHidden =
      isBackgroundedRef.current ||
      (typeof document !== 'undefined' && document.visibilityState === 'hidden');
    if (isHidden) return;
    const now = performance.now();
    const health = evaluateHeartbeatHealth({
      lastRxMs: lastRemoteRxMsRef.current || now,
      nowMs: now,
      heartbeatMs: HEARTBEAT_INTERVAL_MS,
      missThreshold: HEARTBEAT_MISS_THRESHOLD,
      reconnectStartedAtMs: reconnectStartedAtMsRef.current,
      reconnectWindowMs: RECONNECT_WINDOW_MS,
      isHidden,
    });

    if (health.shouldEnterReconnecting) {
      if (reconnectStartedAtMsRef.current === null) {
        reconnectStartedAtMsRef.current = now;
      }
      if (statusRef.current !== 'reconnecting') {
        statusRef.current = 'reconnecting';
        setStatus('reconnecting');
        setQuality('dropped');
        showTransientNotice('RECONNECTING...', RECONNECT_WINDOW_MS);
      }
      if (health.shouldRestartIce) {
        try {
          conn.peerConnection?.restartIce?.();
        } catch {
          // ignore ICE restart failure
        }
      }
      if (health.timedOut) {
        reconnectStartedAtMsRef.current = null;
        statusRef.current = 'disconnected';
        setStatus('disconnected');
        setQuality('dropped');
        showTransientNotice('DISCONNECTED — AUTO-RETRYING', 6000);
        try {
          conn.close();
        } catch {
          // ignore
        }
        return;
      }
    }

    const id = heartbeatIdRef.current++;
    const ch: JamChannelKind =
      fastChannelRef.current?.readyState === 'open' ? 'fast' : 'reliable';
    sendPacket({ t: 'hb', id, ts: Math.round(now), o: slot }, ch);
  }, [sendPacket, showTransientNotice]);

  const flushPendingDeltas = useCallback(() => {
    deltaFlushTimerRef.current = null;
    if (!connRef.current?.open) {
      pendingReliableOpsRef.current = [];
      pendingFastOpsRef.current = [];
      return;
    }
    if (
      isBackgroundedRef.current ||
      (typeof document !== 'undefined' && document.visibilityState === 'hidden')
    ) {
      pendingReliableOpsRef.current = [];
      pendingFastOpsRef.current = [];
      return;
    }
    const origin = activeSlotRef.current ?? 'p1';

    if (pendingFastOpsRef.current.length > 0) {
      const fastOps = filterOpsForSyncMode(pendingFastOpsRef.current, syncModeRef.current);
      pendingFastOpsRef.current = [];
      const fastChunks = chunkDeltaOps(fastOps, MAX_DELTA_PACKET_BYTES, origin);
      const fastChannel: JamChannelKind =
        fastChannelRef.current?.readyState === 'open' ? 'fast' : 'reliable';
      for (let i = 0; i < fastChunks.length; i++) {
        sendPacket(
          { t: 'd', o: origin, ts: Math.round(performance.now()), ops: fastChunks[i] },
          fastChannel
        );
      }
    }

    if (pendingReliableOpsRef.current.length > 0) {
      const relOps = filterOpsForSyncMode(pendingReliableOpsRef.current, syncModeRef.current);
      pendingReliableOpsRef.current = [];
      const relChunks = chunkDeltaOps(relOps, MAX_DELTA_PACKET_BYTES, origin);
      for (let i = 0; i < relChunks.length; i++) {
        sendPacket(
          { t: 'd', o: origin, ts: Math.round(performance.now()), ops: relChunks[i] },
          'reliable'
        );
      }
    }
  }, [sendPacket]);

  const processQueuedPacket = useCallback(
    (pkt: JamPacket, slot: JamSlot) => {
      const nowMs = performance.now();
      const opts = optionsRef.current;

      if (pkt.t === 'reqSnap') {
        if (slot === 'p1') {
          sendAuthoritativeSnap();
        }
        return;
      }

      if (pkt.t === 'wake') {
        if (slot === 'p1') {
          sendCompactReSync(pkt.digest);
        } else {
          // Partner P1 woke up; send our digest back so P1 can diff if needed
          sendPacket(
            {
              t: 'wake',
              o: 'p2',
              digest: computeStateDigest(latestSnapshotRef.current),
              ts: Math.round(nowMs),
            },
            'reliable'
          );
        }
        return;
      }

      if (pkt.t === 'reSync') {
        if (slot !== 'p2') return;
        if (pkt.syncMode && pkt.syncMode !== syncModeRef.current) {
          syncModeRef.current = pkt.syncMode;
          setSyncMode(pkt.syncMode);
        }
        const localDigest = computeStateDigest(latestSnapshotRef.current);
        const remoteDigest = pkt.op[3] ?? pkt.op[2];
        if (shouldSyncMusicalContent(syncModeRef.current) && remoteDigest !== localDigest) {
          const base = latestSnapshotRef.current;
          if (pkt.snapshot) {
            smootherRef.current.clear();
            const merged = applyJamDeltaOps(pkt.snapshot, []);
            latestSnapshotRef.current = merged;
            lastSyncedRef.current = cloneJamSyncSnapshot(merged);
            opts.applyRemoteSnapshot(merged, summarizeSnapshotChanges(base, merged), {
              fromRemote: true,
              origin: pkt.o,
            });
          } else if (pkt.ops && pkt.ops.length > 0) {
            const filtered = filterIncomingOpsWithRecLock(
              filterOpsForSyncMode(pkt.ops, syncModeRef.current),
              localRecLockedTracksRef.current
            );
            if (filtered.length > 0) {
              const merged = applyJamDeltaOps(base, filtered);
              latestSnapshotRef.current = merged;
              lastSyncedRef.current = cloneJamSyncSnapshot(merged);
              opts.applyRemoteSnapshot(merged, summarizeSnapshotChanges(base, merged), {
                fromRemote: true,
                origin: pkt.o,
              });
            }
          } else {
            // Digest diverged but compact payload omitted snapshot; request quick authoritative snap
            sendPacket({ t: 'reqSnap', o: 'p2' }, 'reliable');
          }
        }
        lastLeaderEpochRef.current = {
          barOriginPerfMs: pkt.barOriginPerfMs,
          bpm: pkt.bpm,
          seqLength: pkt.seqLength,
        };
        if (pkt.playing) {
          const clockEst = clockFilterRef.current.getEstimate();
          const rawOriginSec = applyP2DelayToOriginSec(
            clockEst.ready
              ? remoteOriginMsToAudioSec({
                  remoteOriginPerfMs: pkt.barOriginPerfMs,
                  offsetRemoteMinusLocalMs: clockFilterRef.current.predictOffsetMs(nowMs),
                  localPerfNowMs: nowMs,
                  localAudioTimeSec: opts.getAudioTimeSec(),
                })
              : opts.getAudioTimeSec() - Math.max(0, (pkt.sentAtMs - pkt.barOriginPerfMs) / 1000)
          );
          if (opts.isPlaying) {
            // Smooth transport phase catch-up without restarting audio or popping
            opts.onRemoteUpdateTransportPhase({
              barOriginSec: rawOriginSec,
              bpm: pkt.bpm,
              seqLength: pkt.seqLength,
            });
          } else {
            const barDurSec = bpmToBarDurationSec(pkt.bpm, pkt.seqLength);
            const aligned = computePhaseAlignedBarStart({
              currentTimeSec: opts.getAudioTimeSec(),
              rawOriginSec,
              barDurSec,
              lockToNextDownbeat: true,
            });
            opts.onRemoteStartSequencer(aligned);
          }
        } else if (opts.isPlaying) {
          opts.onRemoteStopSequencer();
        }
        return;
      }

      if (pkt.t === 'mode') {
        const nextMode = pkt.syncMode;
        const prevMode = syncModeRef.current;
        syncModeRef.current = nextMode;
        setSyncMode(nextMode);
        if (nextMode !== 'same_room' || slot !== 'p2') {
          opts.setEngineRoomDelayMs?.(0);
        } else {
          const adj = resolveP2RoomDelayAdjustment(roomDelayMsRef.current);
          opts.setEngineRoomDelayMs?.(adj.engineDelayMs);
        }
        if (prevMode === 'sync_time' && nextMode !== 'sync_time') {
          if (slot === 'p1') {
            sendAuthoritativeSnap();
          } else {
            sendPacket({ t: 'reqSnap', o: 'p2' }, 'reliable');
          }
        }
        return;
      }

      if (pkt.t === 'rdel') {
        const clamped = clampRoomDelayMs(pkt.roomDelayMs);
        const prevDelay = roomDelayMsRef.current;
        roomDelayMsRef.current = clamped;
        setRoomDelayMsState(clamped);
        if (syncModeRef.current === 'same_room' && slot === 'p2') {
          const prevAdj = resolveP2RoomDelayAdjustment(prevDelay);
          const nextAdj = resolveP2RoomDelayAdjustment(clamped);
          opts.setEngineRoomDelayMs?.(nextAdj.engineDelayMs);
          if (opts.isPlaying) {
            const curSnap = latestSnapshotRef.current;
            const deltaLeadSec = nextAdj.schedulerOffsetSec - prevAdj.schedulerOffsetSec;
            if (Math.abs(deltaLeadSec) > 1e-6) {
              opts.onRemoteUpdateTransportPhase({
                barOriginSec: opts.getBarOriginSec() + deltaLeadSec,
                bpm: curSnap.seqState.bpm,
                seqLength: curSnap.seqState.seqLength,
              });
            }
          }
        }
        return;
      }

      if (pkt.t === 'lt') {
        if (!shouldSyncMusicalContent(syncModeRef.current)) return;
        const tid = resolveTrackIdFromIndex(pkt.op[1]);
        if (!tid) return;
        if (pkt.op[0] === 'lockTrack') {
          remoteRecLockedTracksRef.current = { ...remoteRecLockedTracksRef.current, [tid]: true };
        } else {
          const next = { ...remoteRecLockedTracksRef.current };
          delete next[tid];
          remoteRecLockedTracksRef.current = next;
        }
        syncHighlightSnapshot();
        return;
      }

      if (pkt.t === 'cs') {
        if (!shouldSyncMusicalContent(syncModeRef.current)) return;
        const tid = resolveTrackIdFromIndex(pkt.op[1]);
        const stepIdx = pkt.op[2];
        const noteData = pkt.op[3];
        if (!tid || !resolvePeerStepWriteAllowed(localRecLockedTracksRef.current, tid)) {
          return;
        }
        const curSnap = latestSnapshotRef.current;
        const nextSnap = cloneJamSyncSnapshot(curSnap);
        nextSnap.seqState.steps[tid][stepIdx] = Boolean(noteData.active);
        if (noteData.fmNote !== undefined) {
          nextSnap.seqState.fmNotes[tid][stepIdx] = noteData.fmNote;
        }
        if (noteData.pLock !== undefined) {
          nextSnap.seqState.pLocks[tid][stepIdx] = noteData.pLock
            ? { ...(nextSnap.seqState.pLocks[tid][stepIdx] ?? {}), ...noteData.pLock }
            : null;
        }
        latestSnapshotRef.current = nextSnap;
        lastSyncedRef.current = cloneJamSyncSnapshot(nextSnap);
        ownershipRef.current.touchRemoteTrack(tid, nowMs, REMOTE_HALO_TTL_MS);
        remoteStepExpiryRef.current.set(`${tid}:${stepIdx}`, {
          origin: pkt.o,
          expiresAt: nowMs + REMOTE_HALO_TTL_MS,
        });
        opts.applyRemoteSnapshot(nextSnap, summarizeSnapshotChanges(curSnap, nextSnap), {
          fromRemote: true,
          origin: pkt.o,
        });
        syncHighlightSnapshot();
        return;
      }

      if (pkt.t === 'snap') {
        if (slot !== 'p2') return;
        snapReceivedRef.current = true;
        if (reqSnapTimerRef.current !== null) {
          window.clearTimeout(reqSnapTimerRef.current);
          reqSnapTimerRef.current = null;
        }
        if (pkt.syncMode && pkt.syncMode !== syncModeRef.current) {
          syncModeRef.current = pkt.syncMode;
          setSyncMode(pkt.syncMode);
        }
        if (!shouldSyncMusicalContent(syncModeRef.current)) {
          return;
        }
        smootherRef.current.clear();
        const sanitized = applyJamDeltaOps(pkt.snapshot, []);
        const prev = latestSnapshotRef.current;
        latestSnapshotRef.current = sanitized;
        lastSyncedRef.current = cloneJamSyncSnapshot(sanitized);
        prevTransportRef.current = {
          playing: pkt.playing,
          bpm: sanitized.seqState.bpm,
          seqLength: sanitized.seqState.seqLength,
        };
        lastLeaderEpochRef.current = pkt.playing
          ? {
              barOriginPerfMs: pkt.barOriginPerfMs,
              bpm: sanitized.seqState.bpm,
              seqLength: sanitized.seqState.seqLength,
            }
          : null;
        opts.applyRemoteSnapshot(sanitized, summarizeSnapshotChanges(prev, sanitized), {
          fromRemote: true,
          origin: pkt.o,
        });

        if (pkt.playing) {
          opts.ensureAudioUnlocked();
          const offset = clockFilterRef.current.getEstimate().ready
            ? clockFilterRef.current.predictOffsetMs(performance.now())
            : pkt.sentAtMs - performance.now() + 70;
          const rawOriginSec = applyP2DelayToOriginSec(
            remoteOriginMsToAudioSec({
              remoteOriginPerfMs: pkt.barOriginPerfMs,
              offsetRemoteMinusLocalMs: offset,
              localPerfNowMs: performance.now(),
              localAudioTimeSec: opts.getAudioTimeSec(),
            })
          );
          const barDurSec = bpmToBarDurationSec(
            sanitized.seqState.bpm,
            sanitized.seqState.seqLength
          );
          const aligned = computePhaseAlignedBarStart({
            currentTimeSec: opts.getAudioTimeSec(),
            rawOriginSec,
            barDurSec,
            lockToNextDownbeat: true,
          });
          opts.onRemoteStartSequencer(aligned);
        } else if (opts.isPlaying) {
          opts.onRemoteStopSequencer();
        }
        return;
      }

      if (pkt.t === 'tr') {
        if (slot !== 'p2') return;
        const curSnap = latestSnapshotRef.current;
        if (pkt.bpm !== curSnap.seqState.bpm || pkt.seqLength !== curSnap.seqState.seqLength) {
          const nextSnap = cloneJamSyncSnapshot(curSnap);
          nextSnap.seqState.bpm = pkt.bpm;
          nextSnap.seqState.seqLength = pkt.seqLength;
          latestSnapshotRef.current = nextSnap;
          lastSyncedRef.current = cloneJamSyncSnapshot(nextSnap);
          opts.applyRemoteSnapshot(nextSnap, summarizeSnapshotChanges(curSnap, nextSnap), {
            fromRemote: true,
            origin: pkt.o,
          });
        }

        const offset = clockFilterRef.current.predictOffsetMs(performance.now());
        const rawOriginSec = applyP2DelayToOriginSec(
          remoteOriginMsToAudioSec({
            remoteOriginPerfMs: pkt.barOriginPerfMs,
            offsetRemoteMinusLocalMs: offset,
            localPerfNowMs: performance.now(),
            localAudioTimeSec: opts.getAudioTimeSec(),
          })
        );
        prevTransportRef.current = {
          playing: pkt.playing,
          bpm: pkt.bpm,
          seqLength: pkt.seqLength,
        };
        lastLeaderEpochRef.current = pkt.playing
          ? {
              barOriginPerfMs: pkt.barOriginPerfMs,
              bpm: pkt.bpm,
              seqLength: pkt.seqLength,
              sameRoom: pkt.sameRoom,
            }
          : null;

        if (pkt.playing) {
          opts.ensureAudioUnlocked();
          const barDurSec = bpmToBarDurationSec(pkt.bpm, pkt.seqLength);
          const audioNow = opts.getAudioTimeSec();
          if (!opts.isPlaying) {
            if (pkt.sameRoom && rawOriginSec > audioNow - 0.025) {
              opts.onRemoteStartSequencer({
                barOriginSec: Math.max(audioNow + 0.004, rawOriginSec),
                startBarIndex: pkt.startBarIndex ?? 0,
              });
            } else {
              const aligned = computePhaseAlignedBarStart({
                currentTimeSec: audioNow,
                rawOriginSec,
                barDurSec,
                lockToNextDownbeat: false,
              });
              opts.onRemoteStartSequencer(aligned);
            }
          } else {
            opts.onRemoteUpdateTransportPhase({
              barOriginSec: rawOriginSec,
              bpm: pkt.bpm,
              seqLength: pkt.seqLength,
            });
          }
        } else if (opts.isPlaying) {
          opts.onRemoteStopSequencer();
        }
        return;
      }

      if (pkt.t === 'trq') {
        if (slot === 'p1' && opts.onRemoteTransportRequest) {
          opts.onRemoteTransportRequest(pkt.playing);
        }
        return;
      }

      if (pkt.t === 'd') {
        const modeFilteredOps = filterOpsForSyncMode(pkt.ops, syncModeRef.current);
        const recFilteredOps = filterIncomingOpsWithRecLock(
          modeFilteredOps,
          localRecLockedTracksRef.current
        );
        if (recFilteredOps.length === 0) return;

        const acceptedImmediateOps: JamDeltaOp[] = [];
        const base = latestSnapshotRef.current;
        const remoteOrigin: JamSlot = pkt.o ?? (slot === 'p1' ? 'p2' : 'p1');
        let touchHighlights = false;

        for (let i = 0; i < recFilteredOps.length; i++) {
          const op = recFilteredOps[i];
          const dialInfo = getDialKeyForOp(op);

          if (dialInfo && ownershipRef.current.isLockedLocally(dialInfo.dialKey, nowMs)) {
            continue;
          }

          if (dialInfo?.trackId) {
            ownershipRef.current.touchRemoteTrack(dialInfo.trackId, nowMs, REMOTE_HALO_TTL_MS);
            touchHighlights = true;
          }

          if (op[0] === 'param') {
            remoteControlHaloExpiryRef.current.set(`knob:${op[1]}:${op[3]}`, {
              origin: remoteOrigin,
              expiresAt: nowMs + REMOTE_HALO_TTL_MS,
            });
            touchHighlights = true;
          } else if (op[0] === 'fx') {
            remoteControlHaloExpiryRef.current.set(`fx:${op[1]}`, {
              origin: remoteOrigin,
              expiresAt: nowMs + REMOTE_HALO_TTL_MS,
            });
            touchHighlights = true;
          } else if (op[0] === 'ml') {
            remoteControlHaloExpiryRef.current.set(`ml:${op[1]}`, {
              origin: remoteOrigin,
              expiresAt: nowMs + REMOTE_HALO_TTL_MS,
            });
            touchHighlights = true;
          } else if (op[0] === 'mpan') {
            remoteControlHaloExpiryRef.current.set(`mpan:${op[1]}`, {
              origin: remoteOrigin,
              expiresAt: nowMs + REMOTE_HALO_TTL_MS,
            });
            touchHighlights = true;
          } else if (op[0] === 'mv') {
            remoteControlHaloExpiryRef.current.set('mv', {
              origin: remoteOrigin,
              expiresAt: nowMs + REMOTE_HALO_TTL_MS,
            });
            touchHighlights = true;
          }

          if (op[0] === 'step') {
            const tid = resolveTrackIdFromIndex(op[1]);
            if (tid) {
              ownershipRef.current.touchRemoteTrack(tid, nowMs, REMOTE_HALO_TTL_MS);
              remoteStepExpiryRef.current.set(`${tid}:${op[2]}`, {
                origin: remoteOrigin,
                expiresAt: nowMs + REMOTE_HALO_TTL_MS,
              });
              touchHighlights = true;
            }
            acceptedImmediateOps.push(op);
            continue;
          }

          if (
            op[0] === 'ratch' ||
            op[0] === 'cond' ||
            op[0] === 'plock' ||
            op[0] === 'plk' ||
            op[0] === 'fn' ||
            op[0] === 'mult' ||
            op[0] === 'humor' ||
            op[0] === 'div' ||
            op[0] === 'mute' ||
            op[0] === 'solo' ||
            op[0] === 'qnt'
          ) {
            if (isTrackId(op[1])) {
              ownershipRef.current.touchRemoteTrack(op[1], nowMs, REMOTE_HALO_TTL_MS);
              touchHighlights = true;
            }
            acceptedImmediateOps.push(op);
            continue;
          }

          if (
            op[0] === 'param' &&
            typeof op[4] === 'number' &&
            isContinuousParamKey(op[3])
          ) {
            const sKey = `param:${op[1]}:${op[2]}:${op[3]}`;
            const curVal = Number(base.seqState.params[op[1]][op[2]][op[3]] ?? op[4]);
            smootherKindsRef.current.set(sKey, {
              kind: 'param',
              trackId: op[1],
              humorId: op[2],
              key: op[3],
            });
            smootherRef.current.setTarget(sKey, curVal, op[4]);
            ensureSmoothingLoop();
            continue;
          }

          if (
            op[0] === 'fx' &&
            typeof op[2] === 'number' &&
            isContinuousMasterFxKey(String(op[1]))
          ) {
            const sKey = `fx:${op[1]}`;
            const curVal = Number(base.seqState.masterFx[op[1]] ?? op[2]);
            smootherKindsRef.current.set(sKey, { kind: 'fx', key: op[1] });
            smootherRef.current.setTarget(sKey, curVal, op[2]);
            ensureSmoothingLoop();
            continue;
          }

          if (op[0] === 'ml') {
            const sKey = `ml:${op[1]}`;
            const curVal = Number(base.seqState.mixerLevels[op[1]] ?? op[2]);
            smootherKindsRef.current.set(sKey, { kind: 'ml', trackId: op[1] });
            smootherRef.current.setTarget(sKey, curVal, op[2]);
            ensureSmoothingLoop();
            continue;
          }

          if (op[0] === 'mpan') {
            const sKey = `mpan:${op[1]}`;
            const curVal = Number(base.seqState.mixerPans?.[op[1]] ?? 0);
            smootherKindsRef.current.set(sKey, { kind: 'mpan', trackId: op[1] });
            smootherRef.current.setTarget(sKey, curVal, op[2]);
            ensureSmoothingLoop();
            continue;
          }

          if (op[0] === 'mv') {
            const sKey = 'mv';
            const curVal = Number(base.seqState.masterVolume ?? op[1]);
            smootherKindsRef.current.set(sKey, { kind: 'mv' });
            smootherRef.current.setTarget(sKey, curVal, op[1]);
            ensureSmoothingLoop();
            continue;
          }

          acceptedImmediateOps.push(op);
        }

        if (acceptedImmediateOps.length > 0) {
          const merged = applyJamDeltaOps(base, acceptedImmediateOps);
          latestSnapshotRef.current = merged;
          lastSyncedRef.current = cloneJamSyncSnapshot(merged);
          if (merged.seqState.bpm !== prevTransportRef.current.bpm) {
            prevTransportRef.current.bpm = merged.seqState.bpm;
          }
          if (merged.seqState.seqLength !== prevTransportRef.current.seqLength) {
            prevTransportRef.current.seqLength = merged.seqState.seqLength;
          }
          opts.applyRemoteSnapshot(merged, summarizeSnapshotChanges(base, merged), {
            fromRemote: true,
            origin: pkt.o,
          });
        }

        if (touchHighlights) {
          syncHighlightSnapshot();
        }
        return;
      }

      if (pkt.t === 'l') {
        if (!shouldSyncMusicalContent(syncModeRef.current)) return;
        opts.ensureAudioUnlocked();
        const clockEst = clockFilterRef.current.getEstimate();
        const whenSec = computeRemoteEventScheduleSec({
          syncPlay: gridSnapRef.current,
          isPlaying: opts.isPlaying,
          remoteEventTsMs: pkt.ts,
          offsetRemoteMinusLocalMs: clockFilterRef.current.predictOffsetMs(nowMs),
          ntpReady: clockEst.ready,
          localPerfNowMs: nowMs,
          localAudioTimeSec: opts.getAudioTimeSec(),
          barOriginSec: opts.getBarOriginSec(),
          bpm: latestSnapshotRef.current.seqState.bpm,
        });

        if (pkt.k === 'tg' && pkt.tr) {
          ownershipRef.current.touchRemoteTrack(pkt.tr, nowMs, 320);
          syncHighlightSnapshot();
          opts.onRemoteTriggerPart(
            pkt.tr,
            whenSec,
            pkt.m,
            pkt.p as Partial<PartParams> | undefined
          );
        } else if (pkt.k === 'no' && pkt.tr && pkt.m !== undefined) {
          ownershipRef.current.touchRemoteTrack(pkt.tr, nowMs, 360);
          remoteNoteHighlightRef.current = {
            trackId: pkt.tr,
            midi: pkt.m,
            expiresAt: nowMs + 360,
          };
          syncHighlightSnapshot();
          opts.onRemoteNoteOn(pkt.tr, pkt.m, whenSec);
        } else if (pkt.k === 'nf' && pkt.tr && pkt.m !== undefined) {
          if (
            remoteNoteHighlightRef.current &&
            remoteNoteHighlightRef.current.midi === pkt.m
          ) {
            remoteNoteHighlightRef.current = null;
            syncHighlightSnapshot();
          }
          opts.onRemoteNoteOff(pkt.tr, pkt.m);
        }
      }
    },
    [
      applyP2DelayToOriginSec,
      ensureSmoothingLoop,
      sendAuthoritativeSnap,
      sendCompactReSync,
      sendPacket,
      syncHighlightSnapshot,
    ]
  );

  const scheduleInboundQueueDrain = useCallback(
    (slot: JamSlot, token: number) => {
      if (inboundDrainRafRef.current !== null || inboundDrainTimerRef.current !== null) return;
      const runDrain = () => {
        inboundDrainRafRef.current = null;
        inboundDrainTimerRef.current = null;
        if (sessionTokenRef.current !== token) {
          inboundQueueRef.current.clear();
          return;
        }
        const batch = inboundQueueRef.current.drain();
        for (let i = 0; i < batch.length; i++) {
          processQueuedPacket(batch[i], slot);
        }
      };
      if (
        typeof requestAnimationFrame === 'function' &&
        (typeof document === 'undefined' || !document.hidden)
      ) {
        inboundDrainRafRef.current = requestAnimationFrame(runDrain);
      } else {
        inboundDrainTimerRef.current = window.setTimeout(runDrain, 16);
      }
    },
    [processQueuedPacket]
  );

  const attachConnection = useCallback(
    (conn: JamDataConnectionLike, slot: JamSlot, token: number) => {
      if (sessionTokenRef.current !== token) {
        try {
          conn.close();
        } catch {
          // ignore
        }
        return;
      }

      if (connRef.current && connRef.current !== conn && connRef.current.open) {
        try {
          conn.close();
        } catch {
          // ignore
        }
        return;
      }

      if (connRef.current && connRef.current !== conn) {
        try {
          connRef.current.close();
        } catch {
          // ignore
        }
      }
      connRef.current = conn;

      const handleIncomingPacket = (raw: unknown) => {
        if (sessionTokenRef.current !== token || connRef.current !== conn) return;
        const pkt = sanitizeJamPacket(raw);
        if (!pkt) return;

        // Double-echo guard: ignore any packet stamped with our own role origin
        if ('o' in pkt && pkt.o && pkt.o === slot) {
          return;
        }

        const nowMs = performance.now();
        lastRemoteRxMsRef.current = nowMs;
        missedRollCallsRef.current = 0;

        // If we were recovering from a transient dropout or disconnect, seamlessly restore linked status
        if (statusRef.current === 'reconnecting' || statusRef.current === 'disconnected') {
          reconnectStartedAtMsRef.current = null;
          statusRef.current = 'linked';
          setStatus('linked');
          const recoveredDiag = clockFilterRef.current.getDiagnostics(false);
          setQuality(recoveredDiag.quality);
          setNotice(null);
          if (slot === 'p1') {
            sendCompactReSync();
          } else {
            sendPacket(
              {
                t: 'wake',
                o: 'p2',
                digest: computeStateDigest(latestSnapshotRef.current),
                ts: Math.round(nowMs),
              },
              'reliable'
            );
          }
        }

        // Priority immediate path for timing/heartbeat control packets so NTP RTT stays pristine
        if (pkt.t === 'bye') {
          try {
            conn.close();
          } catch {
            // ignore
          }
          return;
        }

        if (pkt.t === 'hb') {
          const ch: JamChannelKind =
            fastChannelRef.current?.readyState === 'open' ? 'fast' : 'reliable';
          sendPacket({ t: 'hba', id: pkt.id, o: slot, ts: Math.round(nowMs) }, ch);
          return;
        }

        if (pkt.t === 'hba') {
          const diag = clockFilterRef.current.getDiagnostics(false);
          setQuality(diag.quality);
          return;
        }

        if (pkt.t === 'rc') {
          sendPacket({ t: 'rca', id: pkt.id, o: slot, ts: Math.round(nowMs) }, 'reliable');
          return;
        }

        if (pkt.t === 'rca') {
          const diag = clockFilterRef.current.getDiagnostics(false);
          setQuality(diag.quality);
          return;
        }

        if (pkt.t === 'ping') {
          const t1 = performance.now();
          const ch: JamChannelKind =
            fastChannelRef.current?.readyState === 'open' ? 'fast' : 'reliable';
          sendPacket({ t: 'pong', id: pkt.id, t0: pkt.t0, t1, t2: performance.now(), o: slot }, ch);
          return;
        }

        if (pkt.t === 'pong') {
          const t3 = performance.now();
          const sentT0 = pendingPingsRef.current.get(pkt.id) ?? pkt.t0;
          pendingPingsRef.current.delete(pkt.id);
          const wasReady = clockFilterRef.current.getEstimate().ready;
          const est = clockFilterRef.current.push(computeNtpSample(sentT0, pkt.t1, pkt.t2, t3));
          const diag = clockFilterRef.current.getDiagnostics(false);
          setRttMs(est.rttMs);
          setJitterMs(est.jitterMs);
          setQuality(diag.quality);
          const opts = optionsRef.current;
          if (!wasReady && slot === 'p2' && opts.isPlaying && lastLeaderEpochRef.current) {
            const epoch = lastLeaderEpochRef.current;
            const refinedOriginSec = applyP2DelayToOriginSec(
              remoteOriginMsToAudioSec({
                remoteOriginPerfMs: epoch.barOriginPerfMs,
                offsetRemoteMinusLocalMs: est.offsetMs,
                localPerfNowMs: performance.now(),
                localAudioTimeSec: opts.getAudioTimeSec(),
              })
            );
            opts.onRemoteUpdateTransportPhase({
              barOriginSec: refinedOriginSec,
              bpm: epoch.bpm,
              seqLength: epoch.seqLength,
            });
          }
          return;
        }

        // Asynchronous bounded FIFO queue drained via rAF off the WebRTC onmessage thread
        inboundQueueRef.current.enqueue(pkt);
        scheduleInboundQueueDrain(slot, token);
      };

      const setupFastUdpChannel = () => {
        const pc = conn.peerConnection;
        if (!pc || typeof pc.createDataChannel !== 'function') return;
        try {
          if (fastChannelRef.current) {
            fastChannelRef.current.close();
          }
          const dc = pc.createDataChannel('kami-fast', JAM_FAST_CHANNEL_INIT);
          fastChannelRef.current = dc;
          const onMessage = (ev: { data?: unknown }) => {
            if (typeof ev.data !== 'string') return;
            try {
              handleIncomingPacket(JSON.parse(ev.data));
            } catch {
              // ignore malformed transient datagram
            }
          };
          if (typeof dc.addEventListener === 'function') {
            dc.addEventListener('message', onMessage);
          } else {
            dc.onmessage = onMessage as (ev: { data: unknown }) => void;
          }
          pc.oniceconnectionstatechange = () => {
            if (sessionTokenRef.current !== token || connRef.current !== conn) return;
            const st = pc.iceConnectionState;
            if (st === 'failed') {
              setQuality('dropped');
              pc.restartIce?.();
            } else if (st === 'disconnected') {
              setQuality('dropped');
              sendRollCall();
            } else if (st === 'connected' || st === 'completed') {
              const diag = clockFilterRef.current.getDiagnostics(false);
              setQuality(diag.quality);
            }
          };
        } catch {
          // Graceful fallback: reliable channel carries all traffic if unordered channel unavailable
        }
      };

      const handleOpen = () => {
        if (sessionTokenRef.current !== token || connRef.current !== conn) return;
        if (connectRetryIntervalRef.current !== null) {
          window.clearTimeout(connectRetryIntervalRef.current);
          connectRetryIntervalRef.current = null;
        }
        reconnectAttemptRef.current = 0;
        clockFilterRef.current.reset();
        snapReceivedRef.current = false;
        lastRemoteRxMsRef.current = performance.now();
        missedRollCallsRef.current = 0;
        const wasReconnecting = reconnectStartedAtMsRef.current !== null || statusRef.current === 'reconnecting';
        reconnectStartedAtMsRef.current = null;
        statusRef.current = 'linked';
        setStatus('linked');
        setQuality('good');
        setNotice(null);
        setTakenSlot(null);

        setupFastUdpChannel();

        const opts = optionsRef.current;
        latestSnapshotRef.current = opts.snapshot;
        if (!wasReconnecting) {
          lastSyncedRef.current = cloneJamSyncSnapshot(opts.snapshot);
        }
        prevTransportRef.current = {
          playing: opts.isPlaying,
          bpm: opts.snapshot.seqState.bpm,
          seqLength: opts.snapshot.seqState.seqLength,
        };

        // Initial rapid NTP handshake burst + 1.5s unordered heartbeat + 2.5s drift pings + 3s roll call
        sendPing();
        sendHeartbeat();
        sendRollCall();
        window.setTimeout(() => {
          if (sessionTokenRef.current === token) sendPing();
        }, 110);
        window.setTimeout(() => {
          if (sessionTokenRef.current === token) sendPing();
        }, 240);

        if (pingIntervalRef.current !== null) {
          window.clearInterval(pingIntervalRef.current);
        }
        pingIntervalRef.current = window.setInterval(sendPing, 2500);

        if (heartbeatIntervalRef.current !== null) {
          window.clearInterval(heartbeatIntervalRef.current);
        }
        heartbeatIntervalRef.current = window.setInterval(sendHeartbeat, HEARTBEAT_INTERVAL_MS);

        if (rollCallIntervalRef.current !== null) {
          window.clearInterval(rollCallIntervalRef.current);
        }
        rollCallIntervalRef.current = window.setInterval(sendRollCall, 3000);

        // Broadcast active local REC track locks on connection
        for (const tid of TRACK_ORDER) {
          if (localRecLockedTracksRef.current[tid]) {
            sendPacket({ t: 'lt', o: slot, op: ['lockTrack', TRACK_ORDER.indexOf(tid)] }, 'reliable');
          }
        }

        // P1 sends authoritative Sync Mode & state handshake (compact reSync on reconnect, full snap on fresh join)
        if (slot === 'p1') {
          sendPacket(
            { t: 'mode', o: 'p1', syncMode: syncModeRef.current, roomDelayMs: roomDelayMsRef.current },
            'reliable'
          );
          if (wasReconnecting) {
            sendCompactReSync();
          } else {
            sendAuthoritativeSnap();
          }
        } else {
          if (wasReconnecting) {
            sendPacket(
              {
                t: 'wake',
                o: 'p2',
                digest: computeStateDigest(latestSnapshotRef.current),
                ts: Math.round(performance.now()),
              },
              'reliable'
            );
          }
          if (reqSnapTimerRef.current !== null) {
            window.clearTimeout(reqSnapTimerRef.current);
          }
          reqSnapTimerRef.current = window.setTimeout(() => {
            reqSnapTimerRef.current = null;
            if (
              sessionTokenRef.current === token &&
              !snapReceivedRef.current &&
              shouldSyncMusicalContent(syncModeRef.current)
            ) {
              sendPacket({ t: 'reqSnap', o: 'p2' }, 'reliable');
            }
          }, 450);
        }
      };

      const handleDisconnectOrClose = () => {
        if (sessionTokenRef.current !== token || connRef.current !== conn) return;
        const hadEstablishedLink =
          statusRef.current === 'linked' || statusRef.current === 'reconnecting';
        connRef.current = null;
        if (fastChannelRef.current) {
          try {
            fastChannelRef.current.close();
          } catch {
            // ignore
          }
          fastChannelRef.current = null;
        }
        if (pingIntervalRef.current !== null) {
          window.clearInterval(pingIntervalRef.current);
          pingIntervalRef.current = null;
        }
        if (heartbeatIntervalRef.current !== null) {
          window.clearInterval(heartbeatIntervalRef.current);
          heartbeatIntervalRef.current = null;
        }
        if (rollCallIntervalRef.current !== null) {
          window.clearInterval(rollCallIntervalRef.current);
          rollCallIntervalRef.current = null;
        }
        if (reqSnapTimerRef.current !== null) {
          window.clearTimeout(reqSnapTimerRef.current);
          reqSnapTimerRef.current = null;
        }
        clockFilterRef.current.reset();
        smootherRef.current.clear();
        inboundQueueRef.current.clear();
        remoteRecLockedTracksRef.current = {};
        setRttMs(null);
        setJitterMs(null);
        setQuality('dropped');
        setHighlights(EMPTY_REMOTE_HIGHLIGHTS);

        if (activeSlotRef.current) {
          const alreadyDisconnected = statusRef.current === 'disconnected';
          const nextSt: JamLinkStatus = alreadyDisconnected
            ? 'disconnected'
            : hadEstablishedLink
            ? 'reconnecting'
            : 'searching';
          if (hadEstablishedLink && !alreadyDisconnected) {
            if (reconnectStartedAtMsRef.current === null) {
              reconnectStartedAtMsRef.current = performance.now();
            }
            showTransientNotice('RECONNECTING...', RECONNECT_WINDOW_MS);
          }
          statusRef.current = nextSt;
          setStatus(nextSt);
          const partnerId = JAM_SLOT_PEER_IDS[activeSlotRef.current === 'p1' ? 'p2' : 'p1'];
          if (connectRetryIntervalRef.current === null) {
            const scheduleBackoffRetry = () => {
              const delayMs = computeReconnectBackoffMs(
                reconnectAttemptRef.current,
                hadEstablishedLink ? 1000 : 2000,
                15000
              );
              reconnectAttemptRef.current = Math.min(8, reconnectAttemptRef.current + 1);
              connectRetryIntervalRef.current = window.setTimeout(() => {
                connectRetryIntervalRef.current = null;
                if (sessionTokenRef.current !== token || connRef.current?.open) return;
                if (
                  reconnectStartedAtMsRef.current !== null &&
                  performance.now() - reconnectStartedAtMsRef.current >= RECONNECT_WINDOW_MS
                ) {
                  reconnectStartedAtMsRef.current = null;
                  statusRef.current = 'disconnected';
                  setStatus('disconnected');
                  showTransientNotice('DISCONNECTED — AUTO-RETRYING', 5000);
                }
                if (typeof navigator === 'undefined' || navigator.onLine !== false) {
                  try {
                    const peer = peerRef.current as (JamPeerLike & {
                      disconnected?: boolean;
                      reconnect?: () => void;
                    }) | null;
                    if (
                      peer &&
                      !peer.destroyed &&
                      peer.disconnected &&
                      typeof peer.reconnect === 'function'
                    ) {
                      peer.reconnect();
                    }
                    const probe = peer?.connect(partnerId, JAM_RELIABLE_CHANNEL_OPTIONS);
                    if (probe) attachConnection(probe, slot, token);
                  } catch {
                    // wait for incoming connection or next backoff tick
                  }
                }
                if (
                  sessionTokenRef.current === token &&
                  !connRef.current?.open &&
                  activeSlotRef.current === slot
                ) {
                  scheduleBackoffRetry();
                }
              }, delayMs);
            };
            scheduleBackoffRetry();
          }
        }
      };

      conn.on('open', handleOpen);
      conn.on('data', handleIncomingPacket);
      conn.on('close', handleDisconnectOrClose);
      conn.on('error', handleDisconnectOrClose);

      if (conn.open) {
        handleOpen();
      }
    },
    [
      applyP2DelayToOriginSec,
      scheduleInboundQueueDrain,
      sendAuthoritativeSnap,
      sendCompactReSync,
      sendHeartbeat,
      sendPacket,
      sendPing,
      sendRollCall,
      showTransientNotice,
    ]
  );

  const connectToSlot = useCallback(
    async (slot: JamSlot) => {
      teardownSession('searching');
      const token = sessionTokenRef.current;
      activeSlotRef.current = slot;
      statusRef.current = 'searching';
      setActiveSlot(slot);
      setStatus('searching');
      setQuality('good');
      setNotice(null);
      setTakenSlot(null);

      try {
        optionsRef.current.ensureAudioUnlocked();
      } catch {
        // ignore audio unlock errors
      }

      const myPeerId = JAM_SLOT_PEER_IDS[slot];
      const partnerPeerId = JAM_SLOT_PEER_IDS[slot === 'p1' ? 'p2' : 'p1'];

      try {
        const peerFactory = optionsRef.current.createPeer ?? defaultCreatePeer;
        const peer = await peerFactory(myPeerId);
        if (sessionTokenRef.current !== token) {
          peer.destroy();
          return;
        }
        peerRef.current = peer;

        openTimeoutRef.current = window.setTimeout(() => {
          if (sessionTokenRef.current !== token) return;
          if (!peerRef.current?.id) {
            teardownSession('unavailable');
            showTransientNotice('LINK TIMEOUT');
          }
        }, 12000);

        peer.on('open', () => {
          if (sessionTokenRef.current !== token) return;
          if (openTimeoutRef.current !== null) {
            window.clearTimeout(openTimeoutRef.current);
            openTimeoutRef.current = null;
          }
          const tryConnectPartner = () => {
            if (sessionTokenRef.current !== token || connRef.current?.open) return;
            if (typeof navigator === 'undefined' || navigator.onLine !== false) {
              try {
                const outbound = peer.connect(partnerPeerId, JAM_RELIABLE_CHANNEL_OPTIONS);
                attachConnection(outbound, slot, token);
              } catch {
                // ignore; partner may join later
              }
            }
          };
          const scheduleInitialSearchRetry = () => {
            if (connectRetryIntervalRef.current !== null) {
              window.clearTimeout(connectRetryIntervalRef.current);
              connectRetryIntervalRef.current = null;
            }
            const delayMs = computeReconnectBackoffMs(reconnectAttemptRef.current, 1500, 10000);
            reconnectAttemptRef.current = Math.min(8, reconnectAttemptRef.current + 1);
            connectRetryIntervalRef.current = window.setTimeout(() => {
              connectRetryIntervalRef.current = null;
              if (sessionTokenRef.current !== token || connRef.current?.open) return;
              tryConnectPartner();
              if (sessionTokenRef.current === token && !connRef.current?.open) {
                scheduleInitialSearchRetry();
              }
            }, delayMs);
          };
          reconnectAttemptRef.current = 0;
          tryConnectPartner();
          scheduleInitialSearchRetry();
        });

        peer.on('connection', (incoming: unknown) => {
          if (sessionTokenRef.current !== token) return;
          attachConnection(incoming as JamDataConnectionLike, slot, token);
        });

        peer.on('error', (rawErr: unknown) => {
          if (sessionTokenRef.current !== token) return;
          const errType =
            rawErr && typeof rawErr === 'object' && 'type' in rawErr
              ? String((rawErr as { type?: unknown }).type ?? '')
              : '';

          if (errType === 'peer-unavailable') {
            return;
          }

          if (errType === 'unavailable-id') {
            const otherSlot: JamSlot = slot === 'p1' ? 'p2' : 'p1';
            teardownSession('taken');
            setTakenSlot(slot);
            showTransientNotice(
              `${slot.toUpperCase()} TAKEN — TAP ${otherSlot.toUpperCase()}`,
              7000
            );
            return;
          }

          // Transient network/signaling/WebRTC errors: transition cleanly to auto-reconnecting
          // with exponential backoff rather than permanently dropping the jam session
          const isTransientNetworkError =
            errType === 'network' ||
            errType === 'server-error' ||
            errType === 'socket-error' ||
            errType === 'socket-closed' ||
            errType === 'webrtc' ||
            errType === 'disconnected';
          if (isTransientNetworkError && !peer.destroyed) {
            if (statusRef.current !== 'reconnecting') {
              reconnectStartedAtMsRef.current = performance.now();
              statusRef.current = 'reconnecting';
              setStatus('reconnecting');
              setQuality('dropped');
              showTransientNotice('RECONNECTING...', RECONNECT_WINDOW_MS);
            }
            if (connectRetryIntervalRef.current === null) {
              const delayMs = computeReconnectBackoffMs(reconnectAttemptRef.current, 1000, 15000);
              reconnectAttemptRef.current = Math.min(8, reconnectAttemptRef.current + 1);
              connectRetryIntervalRef.current = window.setTimeout(() => {
                connectRetryIntervalRef.current = null;
                if (sessionTokenRef.current !== token || connRef.current?.open) return;
                try {
                  const pLike = peer as JamPeerLike & {
                    disconnected?: boolean;
                    reconnect?: () => void;
                  };
                  if (pLike.disconnected && typeof pLike.reconnect === 'function') {
                    pLike.reconnect();
                  }
                  const probe = peer.connect(partnerPeerId, JAM_RELIABLE_CHANNEL_OPTIONS);
                  if (probe) attachConnection(probe, slot, token);
                } catch {
                  // backoff continues via peer/online wake listeners
                }
              }, delayMs);
            }
            return;
          }

          teardownSession('unavailable');
          showTransientNotice('LINK TIMEOUT');
        });

        peer.on('disconnected', () => {
          if (sessionTokenRef.current !== token) return;
          if (activeSlotRef.current && !peer.destroyed) {
            if (!connRef.current?.open && statusRef.current === 'linked') {
              reconnectStartedAtMsRef.current = performance.now();
              statusRef.current = 'reconnecting';
              setStatus('reconnecting');
              setQuality('dropped');
              showTransientNotice('RECONNECTING...', RECONNECT_WINDOW_MS);
            }
            if (typeof navigator === 'undefined' || navigator.onLine !== false) {
              try {
                (peer as JamPeerLike & { reconnect?: () => void }).reconnect?.();
              } catch {
                // ignore signaling reconnect errors
              }
            }
          }
        });
      } catch {
        if (sessionTokenRef.current === token) {
          teardownSession('unavailable');
          showTransientNotice('LINK TIMEOUT');
        }
      }
    },
    [attachConnection, showTransientNotice, teardownSession]
  );

  const toggleSlot = useCallback(
    (slot: JamSlot) => {
      if (activeSlotRef.current === slot) {
        setNotice(null);
        setTakenSlot(null);
        teardownSession('offline');
        return;
      }
      void connectToSlot(slot);
    },
    [connectToSlot, teardownSession]
  );

  const switchToSlot = useCallback(
    (slot: JamSlot) => {
      setNotice(null);
      setTakenSlot(null);
      void connectToSlot(slot);
    },
    [connectToSlot]
  );

  const toggleGridSnap = useCallback(() => {
    setGridSnap((prev) => !prev);
  }, []);

  const cycleSyncMode = useCallback(() => {
    setSyncMode((prev) => {
      const next = nextJamSyncMode(prev);
      syncModeRef.current = next;
      if (next !== 'same_room' || activeSlotRef.current !== 'p2') {
        optionsRef.current.setEngineRoomDelayMs?.(0);
      } else {
        const adj = resolveP2RoomDelayAdjustment(roomDelayMsRef.current);
        optionsRef.current.setEngineRoomDelayMs?.(adj.engineDelayMs);
      }
      if (statusRef.current === 'linked' && activeSlotRef.current && connRef.current?.open) {
        sendPacket(
          { t: 'mode', o: activeSlotRef.current, syncMode: next, roomDelayMs: roomDelayMsRef.current },
          'reliable'
        );
        if (prev === 'sync_time' && next !== 'sync_time') {
          if (activeSlotRef.current === 'p1') {
            sendAuthoritativeSnap();
          } else {
            sendPacket({ t: 'reqSnap', o: 'p2' }, 'reliable');
          }
        }
      }
      return next;
    });
  }, [sendAuthoritativeSnap, sendPacket]);

  const setRoomDelayMs = useCallback(
    (rawDelayMs: number) => {
      const clamped = clampRoomDelayMs(rawDelayMs);
      const prevDelay = roomDelayMsRef.current;
      roomDelayMsRef.current = clamped;
      setRoomDelayMsState(clamped);

      if (syncModeRef.current === 'same_room' && activeSlotRef.current === 'p2') {
        const prevAdj = resolveP2RoomDelayAdjustment(prevDelay);
        const nextAdj = resolveP2RoomDelayAdjustment(clamped);
        optionsRef.current.setEngineRoomDelayMs?.(nextAdj.engineDelayMs);
        if (optionsRef.current.isPlaying) {
          const curSnap = latestSnapshotRef.current;
          const deltaLeadSec = nextAdj.schedulerOffsetSec - prevAdj.schedulerOffsetSec;
          if (Math.abs(deltaLeadSec) > 1e-6) {
            optionsRef.current.onRemoteUpdateTransportPhase({
              barOriginSec: optionsRef.current.getBarOriginSec() + deltaLeadSec,
              bpm: curSnap.seqState.bpm,
              seqLength: curSnap.seqState.seqLength,
            });
          }
        }
      }

      if (
        clamped !== prevDelay &&
        statusRef.current === 'linked' &&
        syncModeRef.current === 'same_room' &&
        activeSlotRef.current &&
        connRef.current?.open
      ) {
        sendPacket({ t: 'rdel', o: activeSlotRef.current, roomDelayMs: clamped }, 'reliable');
      }
    },
    [sendPacket]
  );

  const dismissNotice = useCallback(() => {
    if (noticeTimeoutRef.current !== null) {
      window.clearTimeout(noticeTimeoutRef.current);
      noticeTimeoutRef.current = null;
    }
    setNotice(null);
    setTakenSlot(null);
    if (statusRef.current === 'taken' || statusRef.current === 'unavailable') {
      statusRef.current = 'offline';
      setStatus('offline');
    }
  }, []);

  // Broadcast Track-Level Record Locking (lockTrack / unlockTrack) when REC arms/disarms or changes track
  useEffect(() => {
    const prevLocked = localRecLockedTracksRef.current;
    const nextLocked: Partial<Record<TrackId, boolean>> = options.isLocalRecording
      ? { [options.localRecordingTrack]: true }
      : {};

    if (shallowEqualRecord(prevLocked, nextLocked)) {
      return;
    }

    localRecLockedTracksRef.current = nextLocked;
    const slot = activeSlotRef.current;
    if (
      status === 'linked' &&
      slot &&
      connRef.current?.open &&
      shouldSyncMusicalContent(syncModeRef.current)
    ) {
      for (let i = 0; i < TRACK_ORDER.length; i++) {
        const tid = TRACK_ORDER[i];
        const wasLocked = Boolean(prevLocked[tid]);
        const isLocked = Boolean(nextLocked[tid]);
        if (wasLocked && !isLocked) {
          sendPacket({ t: 'lt', o: slot, op: ['unlockTrack', i] }, 'reliable');
        } else if (!wasLocked && isLocked) {
          sendPacket({ t: 'lt', o: slot, op: ['lockTrack', i] }, 'reliable');
        }
      }
    }
    if (status === 'linked') {
      syncHighlightSnapshot();
    }
  }, [options.isLocalRecording, options.localRecordingTrack, sendPacket, status, syncHighlightSnapshot]);

  // Automatically compute & transmit ultra-compact (<150B) state deltas on local changes (max 40Hz continuous)
  useEffect(() => {
    if (status !== 'linked' || !connRef.current?.open) {
      return;
    }
    const prevSynced = lastSyncedRef.current;
    if (!prevSynced) {
      lastSyncedRef.current = cloneJamSyncSnapshot(options.snapshot);
      return;
    }
    const rawOps = diffJamStateToOps(prevSynced, options.snapshot);
    const ops = filterOpsForSyncMode(rawOps, syncMode);
    if (ops.length === 0) {
      if (rawOps.length > 0) {
        lastSyncedRef.current = cloneJamSyncSnapshot(options.snapshot);
      }
      return;
    }

    lastSyncedRef.current = cloneJamSyncSnapshot(options.snapshot);

    const nowMs = performance.now();
    let touchedDialLock = false;
    let hasDiscreteOp = false;

    for (let i = 0; i < ops.length; i++) {
      const op = ops[i];
      const dialInfo = getDialKeyForOp(op);
      if (dialInfo) {
        ownershipRef.current.touchLocal(dialInfo.dialKey, dialInfo.trackId, nowMs);
        smootherRef.current.cancelKey(dialInfo.dialKey);
        touchedDialLock = true;
      }

      const isFastContinuous =
        (op[0] === 'param' && typeof op[4] === 'number' && isContinuousParamKey(op[3])) ||
        (op[0] === 'fx' && typeof op[2] === 'number' && isContinuousMasterFxKey(String(op[1]))) ||
        op[0] === 'ml' ||
        op[0] === 'mpan' ||
        op[0] === 'mv';

      if (isFastContinuous) {
        pendingFastOpsRef.current.push(op);
      } else {
        hasDiscreteOp = true;
        pendingReliableOpsRef.current.push(op);
      }
    }

    if (touchedDialLock) {
      syncHighlightSnapshot();
    }

    if (hasDiscreteOp) {
      if (deltaFlushTimerRef.current !== null) {
        window.clearTimeout(deltaFlushTimerRef.current);
        deltaFlushTimerRef.current = null;
      }
      flushPendingDeltas();
    } else if (deltaFlushTimerRef.current === null) {
      deltaFlushTimerRef.current = window.setTimeout(flushPendingDeltas, CONTINUOUS_THROTTLE_MS);
    }
  }, [flushPendingDeltas, options.snapshot, status, syncHighlightSnapshot, syncMode]);

  // P1 Authoritative Clock Leader transport / BPM / seqLength phase broadcast (including SAME ROOM +100ms launch)
  useEffect(() => {
    if (status !== 'linked' || activeSlot !== 'p1' || !connRef.current?.open) {
      prevTransportRef.current = {
        playing: options.isPlaying,
        bpm: options.snapshot.seqState.bpm,
        seqLength: options.snapshot.seqState.seqLength,
      };
      return;
    }
    const prev = prevTransportRef.current;
    const curBpm = options.snapshot.seqState.bpm;
    const curSeqLen = options.snapshot.seqState.seqLength;
    const changed =
      prev.playing !== options.isPlaying ||
      (options.isPlaying && (prev.bpm !== curBpm || prev.seqLength !== curSeqLen));

    prevTransportRef.current = {
      playing: options.isPlaying,
      bpm: curBpm,
      seqLength: curSeqLen,
    };

    if (!changed) return;

    const isSameRoomLaunch = syncMode === 'same_room' && !prev.playing && options.isPlaying;
    sendPacket(
      {
        t: 'tr',
        o: 'p1',
        playing: options.isPlaying,
        bpm: curBpm,
        seqLength: curSeqLen,
        barOriginPerfMs: options.isPlaying ? computeLeaderBarOriginPerfMs() : performance.now(),
        sentAtMs: performance.now(),
        sameRoom: isSameRoomLaunch,
        startBarIndex: isSameRoomLaunch ? 0 : undefined,
      },
      'reliable'
    );
  }, [
    activeSlot,
    computeLeaderBarOriginPerfMs,
    options.isPlaying,
    options.snapshot.seqState.bpm,
    options.snapshot.seqState.seqLength,
    sendPacket,
    status,
    syncMode,
  ]);

  const emitLiveEvent = useCallback(
    (evt: JamLiveEventPayload) => {
      const conn = connRef.current;
      const origin = activeSlotRef.current;
      if (
        !conn ||
        !conn.open ||
        statusRef.current !== 'linked' ||
        !origin ||
        !shouldSyncMusicalContent(syncModeRef.current)
      ) {
        return;
      }
      const ts = Math.round(performance.now());

      if (evt.k === 'no') {
        sendPacket(
          {
            t: 'l',
            o: origin,
            ts,
            n: ['note', evt.tr, evt.m, evt.vel ?? 100, evt.dur ?? 0],
          },
          'reliable'
        );
        return;
      }

      if (evt.k === 'nf') {
        sendPacket(
          {
            t: 'l',
            o: origin,
            ts,
            n: ['note', evt.tr, evt.m, 0, 0],
          },
          'reliable'
        );
        return;
      }

      if (evt.k === 'tg') {
        sendPacket(
          {
            t: 'l',
            o: origin,
            ts,
            k: 'tg',
            n: ['note', evt.tr, evt.m ?? -1, 100, 1],
            ...(evt.p ? { p: evt.p } : {}),
          },
          'reliable'
        );
      }
    },
    [sendPacket]
  );

  const emitCapturedStep = useCallback(
    (trackId: TrackId, stepIndex: number, noteData: CapturedStepNoteData) => {
      const origin = activeSlotRef.current;
      if (
        !connRef.current?.open ||
        statusRef.current !== 'linked' ||
        !origin ||
        !shouldSyncMusicalContent(syncModeRef.current)
      ) {
        return;
      }
      const trackIdx = TRACK_ORDER.indexOf(trackId);
      if (trackIdx < 0 || stepIndex < 0 || stepIndex >= STEP_COUNT) return;
      sendPacket(
        {
          t: 'cs',
          o: origin,
          op: ['captureStep', trackIdx, stepIndex, noteData],
        },
        'reliable'
      );
    },
    [sendPacket]
  );

  const emitTransportToggleRequest = useCallback(
    (playing: boolean): boolean => {
      if (
        statusRef.current === 'linked' &&
        activeSlotRef.current === 'p2' &&
        connRef.current?.open
      ) {
        sendPacket({ t: 'trq', o: 'p2', playing }, 'reliable');
        return true;
      }
      return false;
    },
    [sendPacket]
  );

  // Page Visibility & Mobile Screen-Wake Auto-Reconnection (STRICTLY active only when P1/P2 is enabled)
  useEffect(() => {
    if (!activeSlot || typeof document === 'undefined' || typeof window === 'undefined') {
      return;
    }

    const handleSleep = () => {
      isBackgroundedRef.current = true;
    };

    const handleWake = () => {
      isBackgroundedRef.current = false;
      const slot = activeSlotRef.current;
      const token = sessionTokenRef.current;
      if (!slot) return;

      const now = performance.now();
      // Grant a clean wake grace window so sleep duration does not trigger false disconnect
      lastRemoteRxMsRef.current = now;
      missedRollCallsRef.current = 0;

      const conn = connRef.current;
      if (conn && conn.open) {
        // Fast <200ms background wake handshake without disrupting active audio
        sendPing();
        sendHeartbeat();
        if (slot === 'p1') {
          sendCompactReSync();
        } else {
          sendPacket(
            {
              t: 'wake',
              o: 'p2',
              digest: computeStateDigest(latestSnapshotRef.current),
              ts: Math.round(now),
            },
            'reliable'
          );
        }
        return;
      }

      // Reset backoff immediately on intentional wake or network recovery
      reconnectAttemptRef.current = 0;

      // Data channel dropped while screen was off -> silently reconnect in background
      if (statusRef.current !== 'reconnecting') {
        reconnectStartedAtMsRef.current = now;
        statusRef.current = 'reconnecting';
        setStatus('reconnecting');
        setQuality('dropped');
        showTransientNotice('RECONNECTING...', RECONNECT_WINDOW_MS);
      }

      const peer = peerRef.current as (JamPeerLike & {
        disconnected?: boolean;
        reconnect?: () => void;
      }) | null;
      const partnerId = JAM_SLOT_PEER_IDS[slot === 'p1' ? 'p2' : 'p1'];
      try {
        if (peer && !peer.destroyed) {
          if (peer.disconnected && typeof peer.reconnect === 'function') {
            peer.reconnect();
          }
          const probe = peer.connect(partnerId, JAM_RELIABLE_CHANNEL_OPTIONS);
          if (probe) attachConnection(probe, slot, token);
        }
      } catch {
        // exponential backoff timer will continue background recovery
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        handleSleep();
      } else if (document.visibilityState === 'visible') {
        handleWake();
      }
    };

    const onOnline = () => {
      if (!activeSlotRef.current) return;
      reconnectAttemptRef.current = 0;
      handleWake();
    };

    const onOffline = () => {
      if (!activeSlotRef.current) return;
      if (statusRef.current === 'linked' || statusRef.current === 'searching') {
        reconnectStartedAtMsRef.current = performance.now();
        statusRef.current = 'reconnecting';
        setStatus('reconnecting');
        setQuality('dropped');
        showTransientNotice('OFFLINE — WAITING...', RECONNECT_WINDOW_MS);
      }
    };

    const onNetworkChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      handleWake();
    };

    const navConnection =
      typeof navigator !== 'undefined'
        ? (
            navigator as Navigator & {
              connection?: {
                addEventListener?: (type: string, listener: () => void) => void;
                removeEventListener?: (type: string, listener: () => void) => void;
              };
            }
          ).connection
        : undefined;

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', handleSleep);
    window.addEventListener('pageshow', handleWake);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    navConnection?.addEventListener?.('change', onNetworkChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', handleSleep);
      window.removeEventListener('pageshow', handleWake);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      navConnection?.removeEventListener?.('change', onNetworkChange);
    };
  }, [
    activeSlot,
    attachConnection,
    sendCompactReSync,
    sendHeartbeat,
    sendPacket,
    sendPing,
    showTransientNotice,
  ]);

  useEffect(() => {
    return () => {
      if (noticeTimeoutRef.current !== null) {
        window.clearTimeout(noticeTimeoutRef.current);
      }
      teardownSession('offline');
    };
  }, [teardownSession]);

  return {
    activeSlot,
    status,
    rttMs,
    jitterMs,
    quality,
    notice,
    takenSlot,
    gridSnap,
    syncMode,
    roomDelayMs,
    highlights,
    toggleSlot,
    switchToSlot,
    toggleGridSnap,
    cycleSyncMode,
    setRoomDelayMs,
    dismissNotice,
    emitLiveEvent,
    emitCapturedStep,
    emitTransportToggleRequest,
  };
}
