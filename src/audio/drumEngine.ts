import {
  clampBpm,
  clampFeedbackDelaySec,
  clampGlideTimeMs,
  clampMixerLevel,
  clampMixerPan,
  clampReverbLowCut,
  clampVoiceFrequencyHz,
  computeAdaptiveOversampleMode,
  computeBassDrumPitchEnvelope,
  computeDistortionOutputTrim,
  computeDistortionSample,
  computeEchoDelayParams,
  computeEffectiveMasterToneFilter,
  computeFmKeyScaleFactor,
  computeHiHatFilterTargets,
  computeInstantaneousGlideFreq,
  computeLineBReverbParams,
  computeOctaveFreqScale,
  computePlateReverbMixGains,
  computePlateSaturationSample,
  computePreResonatorCeilingSample,
  computeResonatorLoopSaturationSample,
  computeReverbLoopSaturationSample,
  computeSidechainEnvelopeParams,
  computeVoiceChorusTargets,
  computeVoicePreGainTrim,
  computeVoiceResonatorTargets,
  dbToGain,
  DEFAULT_BPM,
  ECHO_DELAY_NODE_MAX_SEC,
  ECHO_MAX_DELAY_SEC,
  evaluateSidechainDuck,
  getFmCarrierGainCompensation,
  isPartAudible,
  midiToFreq,
  PLATE_ALLPASS_FREQS_HZ,
  PLATE_DELAYS_SEC,
  PLATE_PAN_POSITIONS,
  RESONATOR_MAX_DELAY_SEC,
  RESONATOR_MIN_DELAY_SEC,
  RESONATOR_PARAM_TC_SEC,
  RESONATOR_RENDER_QUANTUM_SAMPLES,
  resolveChorusMode,
  resolveEffectiveFmMidi,
  resolveReverbPositionInChain,
  shouldSkipInactiveResonatorUpdate,
  SidechainDuckSnapshot,
  SidechainEnvelopeParams,
} from './sequencerLogic';
import type { AudioEnginePort } from '../platform/ports';
import {
  ChorusMode,
  DEFAULT_MASTER_FX,
  DEFAULT_MIXER_LEVELS,
  DEFAULT_MIXER_PANS,
  DEFAULT_TRACK_HUMORS,
  DistortionMode,
  FmCarrierWave,
  FmModWave,
  HatMode,
  HumorId,
  KickSubMode,
  MasterFxParams,
  PartParams,
  RESONATOR_DEFINITIONS,
  SnareWireTone,
  TRACK_ORDER,
  TrackHumorMap,
  TrackId,
} from './synthConfig';

const SUPERSAW_DETUNE_CENTS = [-18, 0, 18];
const METALLIC_HAT_RATIOS = [205.3, 304.8, 369.6, 522.7, 540.0, 800.4];

interface ActiveFmVoice {
  startTime: number;
  stopAt: number;
  startFreq: number;
  targetFreq: number;
  glideSec: number;
  ampGain: GainNode;
  carriers: OscillatorNode[];
  modulator: OscillatorNode | null;
  cleanup: () => void;
}

interface ScheduledVoiceHandle {
  startTime: number;
  stopAt: number;
  cancel: (now: number) => void;
}

interface TrackResonatorChain {
  input: GainNode;
  preTrim: GainNode;
  preLimiter: WaveShaperNode;
  dryGain: GainNode;
  wetInput: GainNode;
  delay: DelayNode;
  dcBlocker: BiquadFilterNode;
  dampFilter: BiquadFilterNode;
  loopShaper: WaveShaperNode;
  feedbackGain: GainNode;
  wetGain: GainNode;
  safetyComp: DynamicsCompressorNode;
  initialized: boolean;
  wasActive: boolean;
}

interface TrackChorusChain {
  dryGain: GainNode;
  hpf: BiquadFilterNode;
  delayL: DelayNode;
  delayR: DelayNode;
  dampL: BiquadFilterNode;
  dampR: BiquadFilterNode;
  fbGainL: GainNode;
  fbGainR: GainNode;
  lfoL: OscillatorNode;
  lfoR: OscillatorNode;
  depthGainL: GainNode;
  depthGainR: GainNode;
  wetGainL: GainNode;
  wetGainR: GainNode;
  panL: StereoPannerNode | null;
  panR: StereoPannerNode | null;
  currentMode: ChorusMode;
  lfoStarted: boolean;
}


export interface LoopCaptureCallbacks {
  onLoopCaptureStarted?: (jobId: number) => void;
  onLoopCaptureComplete?: (result: {
    jobId: number;
    left: Float32Array;
    right: Float32Array;
    sampleRate: number;
  }) => void;
}

const LOOP_CAPTURE_WORKLET_CODE = `
class KamiLoopCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.job = null;
    this.port.onmessage = (e) => {
      const msg = e.data;
      if (!msg) return;
      if (msg.type === 'arm') {
        this.job = {
          jobId: msg.jobId,
          startFrame: msg.startFrame,
          endFrame: msg.endFrame,
          totalFrames: Math.max(1, msg.endFrame - msg.startFrame),
          startedSent: false,
          chunksL: [],
          chunksR: [],
          capturedFrames: 0,
        };
      } else if (msg.type === 'retarget') {
        if (
          this.job &&
          this.job.jobId === msg.jobId &&
          !this.job.startedSent &&
          currentFrame < msg.startFrame
        ) {
          this.job.startFrame = msg.startFrame;
          this.job.endFrame = msg.endFrame;
          this.job.totalFrames = Math.max(1, msg.endFrame - msg.startFrame);
        }
      } else if (msg.type === 'cancel') {
        this.job = null;
      }
    };
  }

  process(inputs) {
    const job = this.job;
    if (!job) return true;

    const input = inputs[0];
    const ch0 = input && input[0] ? input[0] : null;
    const ch1 = input && input[1] ? input[1] : ch0;
    const qLen = ch0 ? ch0.length : 128;
    const qStart = currentFrame;
    const qEnd = qStart + qLen;

    if (qEnd <= job.startFrame) {
      return true;
    }

    if (!job.startedSent) {
      job.startedSent = true;
      this.port.postMessage({ type: 'started', jobId: job.jobId });
    }

    const copyStart = Math.max(0, job.startFrame - qStart);
    const copyEnd = Math.min(qLen, job.endFrame - qStart);
    const remaining = job.totalFrames - job.capturedFrames;
    const sliceLen = Math.min(remaining, Math.max(0, copyEnd - copyStart));

    if (sliceLen > 0) {
      const sliceL = new Float32Array(sliceLen);
      const sliceR = new Float32Array(sliceLen);
      if (ch0) {
        sliceL.set(ch0.subarray(copyStart, copyStart + sliceLen));
      }
      if (ch1) {
        sliceR.set(ch1.subarray(copyStart, copyStart + sliceLen));
      }
      job.chunksL.push(sliceL);
      job.chunksR.push(sliceR);
      job.capturedFrames += sliceLen;
    }

    if (qEnd >= job.endFrame || job.capturedFrames >= job.totalFrames) {
      const total = job.totalFrames;
      const outL = new Float32Array(total);
      const outR = new Float32Array(total);
      let offset = 0;
      for (let i = 0; i < job.chunksL.length; i++) {
        const cL = job.chunksL[i];
        const cR = job.chunksR[i];
        const take = Math.min(cL.length, total - offset);
        if (take <= 0) break;
        outL.set(cL.subarray(0, take), offset);
        outR.set(cR.subarray(0, take), offset);
        offset += take;
      }
      const completedId = job.jobId;
      this.job = null;
      this.port.postMessage(
        {
          type: 'complete',
          jobId: completedId,
          sampleRate,
          left: outL,
          right: outR,
        },
        [outL.buffer, outR.buffer]
      );
    }

    return true;
  }
}
registerProcessor('kami-loop-capture-processor', KamiLoopCaptureProcessor);
`;

export class VolcaDrumEngine implements AudioEnginePort {
  private ctx: AudioContext | null = null;
  private channelGains: Record<TrackId, GainNode> | null = null;
  private channelPanners: Record<TrackId, StereoPannerNode> | null = null;
  private trackResonators: Record<TrackId, TrackResonatorChain> | null = null;
  private trackHumors: TrackHumorMap = { ...DEFAULT_TRACK_HUMORS };
  private routedAsKick: Record<TrackId, boolean> = {
    track1: true,
    track2: false,
    track3: false,
    track4: false,
  };
  private duckBus: GainNode | null = null;
  private lastSidechainTriggerTimeSec = -10;
  private lastSidechainEnv: SidechainEnvelopeParams | null = null;
  private masterMixBus: GainNode | null = null;
  private subCleanFilter: BiquadFilterNode | null = null;
  private trackChoruses: Record<TrackId, TrackChorusChain> | null = null;
  private busFxInNode: GainNode | null = null;
  private busFxDryBypassGain: GainNode | null = null;
  private busFxWetGain: GainNode | null = null;
  private busFxOutNode: GainNode | null = null;
  private distShaperA: WaveShaperNode | null = null;
  private distShaperB: WaveShaperNode | null = null;
  private distFadeA: GainNode | null = null;
  private distFadeB: GainNode | null = null;
  private activeDistSlot: 'A' | 'B' = 'A';
  private distDcBlocker: BiquadFilterNode | null = null;
  private distPostTrim: GainNode | null = null;
  private toneFilter: BiquadFilterNode | null = null;
  private pumpCompressor: DynamicsCompressorNode | null = null;
  private makeupNode: GainNode | null = null;
  private endOfChainFadeGain: GainNode | null = null;
  private activeReverbPosition: 'post' | 'pre' | null = null;
  private routingSwitchToken = 0;
  private routingSwitchTimer: ReturnType<typeof setTimeout> | null = null;
  private fxChainConnected = false;
  private reverbInNode: GainNode | null = null;
  private reverbMixOut: GainNode | null = null;
  private reverbSendNode: GainNode | null = null;
  private reverbDryGain: GainNode | null = null;
  private reverbPreDelay: DelayNode | null = null;
  private reverbLowCutFilter: BiquadFilterNode | null = null;
  private reverbDriveShaper: WaveShaperNode | null = null;
  private reverbTankDamp: BiquadFilterNode | null = null;
  private echoInputTrim: GainNode | null = null;
  private echoDelayNode: DelayNode | null = null;
  private echoDcBlocker: BiquadFilterNode | null = null;
  private echoDampFilter: BiquadFilterNode | null = null;
  private echoSoftShaper: WaveShaperNode | null = null;
  private echoFbGain: GainNode | null = null;
  private echoTapGain: GainNode | null = null;
  private lineBInputTrim: GainNode | null = null;
  private lineBDcBlocker: BiquadFilterNode | null = null;
  private lineBDampFilter: BiquadFilterNode | null = null;
  private lineBSoftShaper: WaveShaperNode | null = null;
  private lineBFbGain: GainNode | null = null;
  private lineBTapGain: GainNode | null = null;
  private reverbWetGain: GainNode | null = null;
  private reverbDuckGain: GainNode | null = null;
  private reverbConnected = false;
  private currentPreDelaySec = 0.25;
  private currentLineBSec = 0.375;
  private currentBpm = DEFAULT_BPM;
  private masterGain: GainNode | null = null;
  private safetyLimiter: DynamicsCompressorNode | null = null;
  private roomDelayNode: DelayNode | null = null;
  private roomDelayMs = 0;
  private analyser: AnalyserNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private metallicHatBufferLow: AudioBuffer | null = null;
  private metallicHatBufferHigh: AudioBuffer | null = null;
  private metallicHatBufferUltra: AudioBuffer | null = null;
  private masterVolume = 0.8;
  private mixerLevels: Record<TrackId, number> = { ...DEFAULT_MIXER_LEVELS };
  private mixerPans: Record<TrackId, number> = { ...DEFAULT_MIXER_PANS };
  private muted: Record<TrackId, boolean> = {
    track1: false,
    track2: false,
    track3: false,
    track4: false,
  };
  private soloed: Record<TrackId, boolean> = {
    track1: false,
    track2: false,
    track3: false,
    track4: false,
  };
  private masterFx: MasterFxParams = { ...DEFAULT_MASTER_FX };
  private distortionCurveCache = new Map<number, Float32Array<ArrayBuffer>>();
  private asymmetricKickCurveCache = new Map<number, Float32Array<ArrayBuffer>>();
  private masterCurveCache = new Map<string, Float32Array<ArrayBuffer>>();
  private plateDriveCurve: Float32Array<ArrayBuffer> | null = null;
  private preCeilingCurve: Float32Array<ArrayBuffer> | null = null;
  private resLoopCurve: Float32Array<ArrayBuffer> | null = null;
  private reverbLoopCurve: Float32Array<ArrayBuffer> | null = null;

  // True monophonic FM voice state per track slot + tracked future-scheduled drum/hat/snare handles
  private activeFmVoices = new Map<TrackId, ActiveFmVoice>();
  private lastFmFreq = new Map<TrackId, number>();
  private activeScheduledVoices: Record<TrackId, Set<ScheduledVoiceHandle>> = {
    track1: new Set(),
    track2: new Set(),
    track3: new Set(),
    track4: new Set(),
  };

  // Sample-accurate stereo PCM loop capture state
  private loopWorkletNode: AudioWorkletNode | null = null;
  private loopScriptNode: ScriptProcessorNode | null = null;
  private loopSilentSink: GainNode | null = null;
  private loopInitPromise: Promise<void> | null = null;
  private loopCallbacks: LoopCaptureCallbacks = {};
  private fallbackLoopJob: {
    jobId: number;
    startFrame: number;
    endFrame: number;
    totalFrames: number;
    startedSent: boolean;
    chunksL: Float32Array[];
    chunksR: Float32Array[];
    capturedFrames: number;
  } | null = null;

  private getCachedDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
    const key = Math.round(Math.max(0, Math.min(1, amount)) * 100);
    const hit = this.distortionCurveCache.get(key);
    if (hit) return hit;

    const samples = 1025;
    const buffer = new ArrayBuffer(samples * 4);
    const curve = new Float32Array(buffer);
    const drive = 1 + (key / 100) * 14;
    const norm = Math.tanh(drive);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / (samples - 1) - 1;
      curve[i] = Math.tanh(x * drive) / norm;
    }
    this.distortionCurveCache.set(key, curve);
    return curve;
  }

  private getCachedAsymmetricKickCurve(amount: number): Float32Array<ArrayBuffer> {
    const key = Math.round(Math.max(0, Math.min(1, amount)) * 100);
    const hit = this.asymmetricKickCurveCache.get(key);
    if (hit) return hit;

    const samples = 1025;
    const buffer = new ArrayBuffer(samples * 4);
    const curve = new Float32Array(buffer);
    const posDrive = 1.15 + (key / 100) * 5.2;
    const negDrive = 1.05 + (key / 100) * 3.1;
    const posNorm = Math.tanh(posDrive);
    const negNorm = Math.tanh(negDrive);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / (samples - 1) - 1;
      curve[i] = x >= 0 ? Math.tanh(x * posDrive) / posNorm : (Math.tanh(x * negDrive) / negNorm) * 0.94;
    }
    this.asymmetricKickCurveCache.set(key, curve);
    return curve;
  }

  private getCachedMasterDistortionCurve(
    drivePercent: number,
    mode: DistortionMode
  ): Float32Array<ArrayBuffer> {
    const quantizedDrive = Math.round(Math.max(0, Math.min(100, drivePercent)));
    const key = `${mode}:${quantizedDrive}`;
    const hit = this.masterCurveCache.get(key);
    if (hit) return hit;

    const samples = 1025;
    const buffer = new ArrayBuffer(samples * 4);
    const curve = new Float32Array(buffer);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / (samples - 1) - 1;
      curve[i] = computeDistortionSample(x, quantizedDrive, mode);
    }
    this.masterCurveCache.set(key, curve);
    return curve;
  }

  private getPlateDriveCurve(): Float32Array<ArrayBuffer> {
    if (this.plateDriveCurve) return this.plateDriveCurve;
    const samples = 1025;
    const buffer = new ArrayBuffer(samples * 4);
    const curve = new Float32Array(buffer);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / (samples - 1) - 1;
      curve[i] = computePlateSaturationSample(x);
    }
    this.plateDriveCurve = curve;
    return curve;
  }

  private getResonatorLoopCurve(): Float32Array<ArrayBuffer> {
    if (this.resLoopCurve) return this.resLoopCurve;
    const samples = 1025;
    const buffer = new ArrayBuffer(samples * 4);
    const curve = new Float32Array(buffer);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / (samples - 1) - 1;
      curve[i] = computeResonatorLoopSaturationSample(x);
    }
    this.resLoopCurve = curve;
    return curve;
  }

  private getPreCeilingCurve(): Float32Array<ArrayBuffer> {
    if (this.preCeilingCurve) return this.preCeilingCurve;
    const samples = 1025;
    const buffer = new ArrayBuffer(samples * 4);
    const curve = new Float32Array(buffer);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / (samples - 1) - 1;
      curve[i] = computePreResonatorCeilingSample(x);
    }
    this.preCeilingCurve = curve;
    return curve;
  }

  private getReverbLoopCurve(): Float32Array<ArrayBuffer> {
    if (this.reverbLoopCurve) return this.reverbLoopCurve;
    const samples = 1025;
    const buffer = new ArrayBuffer(samples * 4);
    const curve = new Float32Array(buffer);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / (samples - 1) - 1;
      curve[i] = computeReverbLoopSaturationSample(x);
    }
    this.reverbLoopCurve = curve;
    return curve;
  }

  private lockChannelMode(node: AudioNode, channels: 1 | 2): void {
    try {
      node.channelCount = channels;
      node.channelCountMode = 'explicit';
    } catch {
      // Ignore on restricted Web Audio implementations
    }
  }

  public ensureContext(): AudioContext {
    const isFreshContext = !this.ctx;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });

      this.duckBus = this.ctx.createGain();
      this.duckBus.gain.value = 1.0;
      this.lockChannelMode(this.duckBus, 2);

      this.masterMixBus = this.ctx.createGain();
      this.masterMixBus.gain.value = 1.0;
      this.lockChannelMode(this.masterMixBus, 2);

      this.channelGains = {
        track1: this.ctx.createGain(),
        track2: this.ctx.createGain(),
        track3: this.ctx.createGain(),
        track4: this.ctx.createGain(),
      };
      this.trackResonators = {} as Record<TrackId, TrackResonatorChain>;
      const preCeilingCurve = this.getPreCeilingCurve();
      const minQuantumSec = RESONATOR_RENDER_QUANTUM_SAMPLES / this.ctx.sampleRate;
      for (const trackId of TRACK_ORDER) {
        const audible = isPartAudible(trackId, this.muted, this.soloed);
        this.channelGains[trackId].gain.value = audible ? this.mixerLevels[trackId] / 100 : 0;
        this.lockChannelMode(this.channelGains[trackId], 2);
        const humorId = this.trackHumors[trackId];
        const resDef = RESONATOR_DEFINITIONS[humorId];

        const input = this.ctx.createGain();
        input.gain.value = 1.0;
        this.lockChannelMode(input, 1);

        const preTrim = this.ctx.createGain();
        preTrim.gain.value = computeVoicePreGainTrim(humorId);
        this.lockChannelMode(preTrim, 1);

        const preLimiter = this.ctx.createWaveShaper();
        preLimiter.oversample = 'none';
        preLimiter.curve = preCeilingCurve;
        this.lockChannelMode(preLimiter, 1);

        const dryGain = this.ctx.createGain();
        dryGain.gain.value = 1.0;
        this.lockChannelMode(dryGain, 1);

        const wetInput = this.ctx.createGain();
        wetInput.gain.value = 0;
        this.lockChannelMode(wetInput, 1);

        const delay = this.ctx.createDelay(RESONATOR_MAX_DELAY_SEC);
        let initDelay = 1 / resDef.tuneKnob.defaultValue;
        while (initDelay < minQuantumSec && initDelay * 2 <= RESONATOR_MAX_DELAY_SEC) {
          initDelay *= 2;
        }
        delay.delayTime.value = Math.max(
          Math.max(RESONATOR_MIN_DELAY_SEC, minQuantumSec),
          Math.min(RESONATOR_MAX_DELAY_SEC, initDelay)
        );
        this.lockChannelMode(delay, 1);

        const dcBlocker = this.ctx.createBiquadFilter();
        dcBlocker.type = 'highpass';
        dcBlocker.frequency.value = 22;
        dcBlocker.Q.value = 0.707;
        this.lockChannelMode(dcBlocker, 1);

        const dampFilter = this.ctx.createBiquadFilter();
        dampFilter.type = 'lowpass';
        dampFilter.frequency.value = resDef.dampingHz;
        dampFilter.Q.value = 0.707;
        this.lockChannelMode(dampFilter, 1);

        const loopShaper = this.ctx.createWaveShaper();
        loopShaper.oversample = 'none';
        loopShaper.curve = this.getResonatorLoopCurve();
        this.lockChannelMode(loopShaper, 1);

        const feedbackGain = this.ctx.createGain();
        feedbackGain.gain.value = 0;
        this.lockChannelMode(feedbackGain, 1);

        const wetGain = this.ctx.createGain();
        wetGain.gain.value = 0;
        this.lockChannelMode(wetGain, 1);

        const safetyComp = this.ctx.createDynamicsCompressor();
        safetyComp.threshold.value = -3.0;
        safetyComp.knee.value = 2;
        safetyComp.ratio.value = 16;
        safetyComp.attack.value = 0.001;
        safetyComp.release.value = 0.035;
        this.lockChannelMode(safetyComp, 1);

        // Early-path conditioning BEFORE resonator split & pre-fader sends:
        // voice -> input -> preTrim (per-humor gain norm) -> preLimiter (soft headroom ceiling) -> dry/wet resonator split -> safetyComp -> channelGain
        input.connect(preTrim);
        preTrim.connect(preLimiter);

        preLimiter.connect(dryGain);
        dryGain.connect(safetyComp);

        preLimiter.connect(wetInput);
        wetInput.connect(delay);
        delay.connect(wetGain);
        wetGain.connect(safetyComp);
        safetyComp.connect(this.channelGains[trackId]);

        delay.connect(dcBlocker);
        dcBlocker.connect(dampFilter);
        dampFilter.connect(loopShaper);
        loopShaper.connect(feedbackGain);
        feedbackGain.connect(delay);

        this.trackResonators[trackId] = {
          input,
          preTrim,
          preLimiter,
          dryGain,
          wetInput,
          delay,
          dcBlocker,
          dampFilter,
          loopShaper,
          feedbackGain,
          wetGain,
          safetyComp,
          initialized: false,
          wasActive: false,
        };
      }

      // Per-voice low-CPU stereo BBD Chorus network (OFF / Mode 1 / Mode 2 / Mode 3) between safetyComp and channelGain
      this.trackChoruses = {} as Record<TrackId, TrackChorusChain>;
      const offTargets = computeVoiceChorusTargets('off');
      const hasStereoPannerForChorus = typeof this.ctx.createStereoPanner === 'function';
      for (const trackId of TRACK_ORDER) {
        const resChain = this.trackResonators[trackId];
        const chGain = this.channelGains[trackId];
        try {
          resChain.safetyComp.disconnect(chGain);
        } catch {
          // ignore if not connected
        }

        const dryGain = this.ctx.createGain();
        dryGain.gain.value = 1.0;
        this.lockChannelMode(dryGain, 1);

        const hpf = this.ctx.createBiquadFilter();
        hpf.type = 'highpass';
        hpf.frequency.value = offTargets.hpfHz;
        hpf.Q.value = 0.707;
        this.lockChannelMode(hpf, 1);

        const delayL = this.ctx.createDelay(0.06);
        delayL.delayTime.value = offTargets.baseDelayLSec;
        this.lockChannelMode(delayL, 1);

        const delayR = this.ctx.createDelay(0.06);
        delayR.delayTime.value = offTargets.baseDelayRSec;
        this.lockChannelMode(delayR, 1);

        const dampL = this.ctx.createBiquadFilter();
        dampL.type = 'lowpass';
        dampL.frequency.value = 7200;
        dampL.Q.value = 0.55;
        this.lockChannelMode(dampL, 1);

        const dampR = this.ctx.createBiquadFilter();
        dampR.type = 'lowpass';
        dampR.frequency.value = 7200;
        dampR.Q.value = 0.55;
        this.lockChannelMode(dampR, 1);

        const fbGainL = this.ctx.createGain();
        fbGainL.gain.value = 0;
        this.lockChannelMode(fbGainL, 1);

        const fbGainR = this.ctx.createGain();
        fbGainR.gain.value = 0;
        this.lockChannelMode(fbGainR, 1);

        const lfoL = this.ctx.createOscillator();
        lfoL.type = 'sine';
        lfoL.frequency.value = offTargets.lfoRateHz;

        const lfoR = this.ctx.createOscillator();
        lfoR.type = 'sine';
        lfoR.frequency.value = offTargets.lfoRateHz * 1.11;

        const depthGainL = this.ctx.createGain();
        depthGainL.gain.value = 0;
        const depthGainR = this.ctx.createGain();
        depthGainR.gain.value = 0;

        const wetGainL = this.ctx.createGain();
        wetGainL.gain.value = 0;
        this.lockChannelMode(wetGainL, 1);

        const wetGainR = this.ctx.createGain();
        wetGainR.gain.value = 0;
        this.lockChannelMode(wetGainR, 1);

        let panL: StereoPannerNode | null = null;
        let panR: StereoPannerNode | null = null;

        resChain.safetyComp.connect(dryGain);
        dryGain.connect(chGain);

        resChain.safetyComp.connect(hpf);
        hpf.connect(delayL);
        hpf.connect(delayR);

        delayL.connect(dampL);
        delayR.connect(dampR);

        dampL.connect(fbGainL);
        fbGainL.connect(delayL);
        dampR.connect(fbGainR);
        fbGainR.connect(delayR);

        dampL.connect(wetGainL);
        dampR.connect(wetGainR);

        lfoL.connect(depthGainL);
        depthGainL.connect(delayL.delayTime);
        lfoR.connect(depthGainR);
        depthGainR.connect(delayR.delayTime);

        if (hasStereoPannerForChorus) {
          panL = this.ctx.createStereoPanner();
          panL.pan.value = -offTargets.panSpread;
          panR = this.ctx.createStereoPanner();
          panR.pan.value = offTargets.panSpread;
          wetGainL.connect(panL);
          wetGainR.connect(panR);
          panL.connect(chGain);
          panR.connect(chGain);
        } else {
          wetGainL.connect(chGain);
          wetGainR.connect(chGain);
        }

        this.trackChoruses[trackId] = {
          dryGain,
          hpf,
          delayL,
          delayR,
          dampL,
          dampR,
          fbGainL,
          fbGainR,
          lfoL,
          lfoR,
          depthGainL,
          depthGainR,
          wetGainL,
          wetGainR,
          panL,
          panR,
          currentMode: 'off',
          lfoStarted: false,
        };
      }

      // Zero-click Bus FX module: permanent parallel Dry Bypass + Wet chain, with Dual A/B
      // crossfading WaveShapers (oversample fixed at '2x') and an 18 Hz post-shaper DC blocker
      this.busFxInNode = this.ctx.createGain();
      this.busFxInNode.gain.value = 1.0;
      this.lockChannelMode(this.busFxInNode, 2);

      this.busFxDryBypassGain = this.ctx.createGain();
      this.busFxDryBypassGain.gain.value = this.masterFx.bypass ? 1.0 : 0.0;
      this.lockChannelMode(this.busFxDryBypassGain, 2);

      this.busFxWetGain = this.ctx.createGain();
      this.busFxWetGain.gain.value = this.masterFx.bypass ? 0.0 : 1.0;
      this.lockChannelMode(this.busFxWetGain, 2);

      this.busFxOutNode = this.ctx.createGain();
      this.busFxOutNode.gain.value = 1.0;
      this.lockChannelMode(this.busFxOutNode, 2);

      const initDistCurve = this.getCachedMasterDistortionCurve(
        this.masterFx.distDrive,
        this.masterFx.distMode
      );
      this.distShaperA = this.ctx.createWaveShaper();
      this.distShaperA.oversample = '2x';
      this.distShaperA.curve = initDistCurve;
      this.lockChannelMode(this.distShaperA, 2);

      this.distShaperB = this.ctx.createWaveShaper();
      this.distShaperB.oversample = '2x';
      this.distShaperB.curve = initDistCurve;
      this.lockChannelMode(this.distShaperB, 2);

      this.distFadeA = this.ctx.createGain();
      this.distFadeA.gain.value = 1.0;
      this.lockChannelMode(this.distFadeA, 2);

      this.distFadeB = this.ctx.createGain();
      this.distFadeB.gain.value = 0.0;
      this.lockChannelMode(this.distFadeB, 2);
      this.activeDistSlot = 'A';

      // 18 Hz Butterworth DC blocker strips asymmetric waveshaper DC bias (Fuzz/Shred) before compression
      this.distDcBlocker = this.ctx.createBiquadFilter();
      this.distDcBlocker.type = 'highpass';
      this.distDcBlocker.frequency.value = 18;
      this.distDcBlocker.Q.value = 0.707;
      this.lockChannelMode(this.distDcBlocker, 2);

      this.distPostTrim = this.ctx.createGain();
      this.distPostTrim.gain.value = computeDistortionOutputTrim(
        this.masterFx.distDrive,
        this.masterFx.distMode
      );
      this.lockChannelMode(this.distPostTrim, 2);

      const initTone = computeEffectiveMasterToneFilter(
        this.masterFx.distTone,
        this.ctx.sampleRate
      );
      this.toneFilter = this.ctx.createBiquadFilter();
      this.toneFilter.type = 'lowpass';
      this.toneFilter.frequency.value = initTone.frequency;
      this.toneFilter.Q.value = initTone.q;
      this.lockChannelMode(this.toneFilter, 2);

      this.pumpCompressor = this.ctx.createDynamicsCompressor();
      this.pumpCompressor.threshold.value = this.masterFx.compThresh;
      this.pumpCompressor.knee.value = 5;
      this.pumpCompressor.ratio.value = this.masterFx.compRatio;
      this.pumpCompressor.attack.value = 0.003;
      this.pumpCompressor.release.value = this.masterFx.compRelease / 1000;
      this.lockChannelMode(this.pumpCompressor, 2);

      this.makeupNode = this.ctx.createGain();
      this.makeupNode.gain.value = dbToGain(this.masterFx.makeupGain);
      this.lockChannelMode(this.makeupNode, 2);

      this.endOfChainFadeGain = this.ctx.createGain();
      this.endOfChainFadeGain.gain.value = 1.0;
      this.lockChannelMode(this.endOfChainFadeGain, 2);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.masterVolume;
      this.lockChannelMode(this.masterGain, 2);

      this.safetyLimiter = this.ctx.createDynamicsCompressor();
      this.safetyLimiter.threshold.value = -1.0;
      this.safetyLimiter.knee.value = 0;
      this.safetyLimiter.ratio.value = 20;
      this.safetyLimiter.attack.value = 0.001;
      this.safetyLimiter.release.value = 0.05;
      this.lockChannelMode(this.safetyLimiter, 2);

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.72;
      this.lockChannelMode(this.analyser, 2);

      // Sub-rumble cleaner (26 Hz HPF) preserves punch while preventing inaudible mud from pumping the compressor
      this.subCleanFilter = this.ctx.createBiquadFilter();
      this.subCleanFilter.type = 'highpass';
      this.subCleanFilter.frequency.value = 26;
      this.subCleanFilter.Q.value = 0.7;
      this.lockChannelMode(this.subCleanFilter, 2);

      // Signal Chain:
      // [non-kick slots] -> channelGain -> channelPanner -> duckBus -> masterMixBus -> subCleanFilter
      // [kick slots] -> channelGain -> channelPanner -> masterMixBus -> subCleanFilter (trigger sidechain ducking)
      this.duckBus.connect(this.masterMixBus);
      const canCreatePan = typeof this.ctx.createStereoPanner === 'function';
      if (canCreatePan) {
        this.channelPanners = {
          track1: this.ctx.createStereoPanner(),
          track2: this.ctx.createStereoPanner(),
          track3: this.ctx.createStereoPanner(),
          track4: this.ctx.createStereoPanner(),
        };
      }
      for (const trackId of TRACK_ORDER) {
        const isKick = trackId === 'track1' || this.trackHumors[trackId] === 'kick';
        this.routedAsKick[trackId] = isKick;
        const dest = isKick ? this.masterMixBus : this.duckBus;
        if (this.channelPanners) {
          this.channelPanners[trackId].pan.value = clampMixerPan(this.mixerPans[trackId]) / 100;
          this.lockChannelMode(this.channelPanners[trackId], 2);
          this.channelGains[trackId].connect(this.channelPanners[trackId]);
          this.channelPanners[trackId].connect(dest);
        } else {
          this.channelGains[trackId].connect(dest);
        }
      }

      this.masterMixBus.connect(this.subCleanFilter);
      // Permanent Bus FX internal wiring (dry bypass + dual A/B wet shaper -> DC block -> tone -> comp -> makeup)
      this.busFxInNode.connect(this.busFxDryBypassGain);
      this.busFxDryBypassGain.connect(this.busFxOutNode);

      this.busFxInNode.connect(this.distShaperA);
      this.distShaperA.connect(this.distFadeA);
      this.distFadeA.connect(this.distDcBlocker);

      this.busFxInNode.connect(this.distShaperB);
      this.distShaperB.connect(this.distFadeB);
      this.distFadeB.connect(this.distDcBlocker);

      this.distDcBlocker.connect(this.distPostTrim);
      this.distPostTrim.connect(this.toneFilter);
      this.toneFilter.connect(this.pumpCompressor);
      this.pumpCompressor.connect(this.makeupNode);
      this.makeupNode.connect(this.busFxWetGain);
      this.busFxWetGain.connect(this.busFxOutNode);
      this.endOfChainFadeGain.connect(this.masterGain);

      // Persistent Dual-Synced Hybrid Reverb/Delay Engine (Zero Resonant Comb Self-Oscillation)
      // Low Cut HPF feeds BOTH independent beat-synced feedback delay lines:
      // Line A (Echo): echoInputTrim -> echoDelayNode -> echoDampFilter -> echoSoftShaper -> echoFbGain (<= 0.80) -> echoDelayNode
      // Line B (Diffuse Tank): lineBInputTrim -> reverbPreDelay (4s) -> lineBDampFilter -> lineBSoftShaper -> lineBFbGain (<= 0.82) -> reverbPreDelay
      // Line B output feeds a non-resonant 4-stage staggered Allpass cascade + 4 stereo-panned feedforward delay taps -> reverbDriveShaper -> reverbTankDamp -> reverbWetGain
      const initRevMix = computePlateReverbMixGains(
        this.masterFx.reverbBypass,
        this.masterFx.reverbMix
      );

      this.reverbInNode = this.ctx.createGain();
      this.reverbInNode.gain.value = 1.0;
      this.lockChannelMode(this.reverbInNode, 2);

      this.reverbMixOut = this.ctx.createGain();
      this.reverbMixOut.gain.value = 1.0;
      this.lockChannelMode(this.reverbMixOut, 2);

      this.reverbDryGain = this.ctx.createGain();
      this.reverbDryGain.gain.value = initRevMix.dryGain;
      this.lockChannelMode(this.reverbDryGain, 2);
      this.reverbInNode.connect(this.reverbDryGain);
      this.reverbDryGain.connect(this.reverbMixOut);

      this.reverbSendNode = this.ctx.createGain();
      this.reverbSendNode.gain.value = initRevMix.active ? 1.0 : 0;
      this.lockChannelMode(this.reverbSendNode, 2);
      this.reverbInNode.connect(this.reverbSendNode);

      this.reverbLowCutFilter = this.ctx.createBiquadFilter();
      this.reverbLowCutFilter.type = 'highpass';
      this.reverbLowCutFilter.frequency.value = clampReverbLowCut(this.masterFx.reverbLowCut);
      this.reverbLowCutFilter.Q.value = 0.707;
      this.lockChannelMode(this.reverbLowCutFilter, 2);

      const reverbLoopCurve = this.getReverbLoopCurve();
      const echoInit = computeEchoDelayParams(this.masterFx.reverbDecay, this.currentPreDelaySec);
      const lineBInit = computeLineBReverbParams(this.masterFx.reverbDecay);

      // Line A: Independent Synced Echo Delay Loop
      this.echoInputTrim = this.ctx.createGain();
      this.echoInputTrim.gain.value = echoInit.inputTrim;
      this.lockChannelMode(this.echoInputTrim, 2);

      this.echoDelayNode = this.ctx.createDelay(ECHO_DELAY_NODE_MAX_SEC);
      this.echoDelayNode.delayTime.value = clampFeedbackDelaySec(
        this.currentPreDelaySec,
        ECHO_MAX_DELAY_SEC,
        this.ctx.sampleRate
      );
      this.lockChannelMode(this.echoDelayNode, 2);

      this.echoDcBlocker = this.ctx.createBiquadFilter();
      this.echoDcBlocker.type = 'highpass';
      this.echoDcBlocker.frequency.value = 32;
      this.echoDcBlocker.Q.value = 0.707;
      this.lockChannelMode(this.echoDcBlocker, 2);

      this.echoDampFilter = this.ctx.createBiquadFilter();
      this.echoDampFilter.type = 'lowpass';
      this.echoDampFilter.frequency.value = echoInit.dampHz;
      this.echoDampFilter.Q.value = 0.5;
      this.lockChannelMode(this.echoDampFilter, 2);

      this.echoSoftShaper = this.ctx.createWaveShaper();
      this.echoSoftShaper.oversample = 'none';
      this.echoSoftShaper.curve = reverbLoopCurve;
      this.lockChannelMode(this.echoSoftShaper, 2);

      this.echoFbGain = this.ctx.createGain();
      this.echoFbGain.gain.value = initRevMix.active ? echoInit.feedbackGain : 0;
      this.lockChannelMode(this.echoFbGain, 2);

      this.echoTapGain = this.ctx.createGain();
      this.echoTapGain.gain.value = echoInit.tapGain;
      this.lockChannelMode(this.echoTapGain, 2);

      this.reverbWetGain = this.ctx.createGain();
      this.reverbWetGain.gain.value = initRevMix.wetGain;
      this.lockChannelMode(this.reverbWetGain, 2);

      this.reverbDuckGain = this.ctx.createGain();
      this.reverbDuckGain.gain.value = 1.0;
      this.lockChannelMode(this.reverbDuckGain, 2);

      this.reverbLowCutFilter.connect(this.echoInputTrim);
      this.echoInputTrim.connect(this.echoDelayNode);
      this.echoDelayNode.connect(this.echoDcBlocker);
      this.echoDcBlocker.connect(this.echoDampFilter);
      this.echoDampFilter.connect(this.echoSoftShaper);
      this.echoSoftShaper.connect(this.echoFbGain);
      this.echoFbGain.connect(this.echoDelayNode);
      this.echoDampFilter.connect(this.echoTapGain);
      this.echoTapGain.connect(this.reverbWetGain);

      // Line B: Independent Synced Polyrhythmic Delay Loop + Non-Resonant Allpass/Tap Tank
      this.lineBInputTrim = this.ctx.createGain();
      this.lineBInputTrim.gain.value = lineBInit.inputTrim;
      this.lockChannelMode(this.lineBInputTrim, 2);

      this.reverbPreDelay = this.ctx.createDelay(ECHO_DELAY_NODE_MAX_SEC);
      this.reverbPreDelay.delayTime.value = clampFeedbackDelaySec(
        this.currentLineBSec,
        ECHO_MAX_DELAY_SEC,
        this.ctx.sampleRate
      );
      this.lockChannelMode(this.reverbPreDelay, 2);

      this.lineBDcBlocker = this.ctx.createBiquadFilter();
      this.lineBDcBlocker.type = 'highpass';
      this.lineBDcBlocker.frequency.value = 32;
      this.lineBDcBlocker.Q.value = 0.707;
      this.lockChannelMode(this.lineBDcBlocker, 2);

      this.lineBDampFilter = this.ctx.createBiquadFilter();
      this.lineBDampFilter.type = 'lowpass';
      this.lineBDampFilter.frequency.value = lineBInit.dampHz;
      this.lineBDampFilter.Q.value = 0.5;
      this.lockChannelMode(this.lineBDampFilter, 2);

      this.lineBSoftShaper = this.ctx.createWaveShaper();
      this.lineBSoftShaper.oversample = 'none';
      this.lineBSoftShaper.curve = reverbLoopCurve;
      this.lockChannelMode(this.lineBSoftShaper, 2);

      this.lineBFbGain = this.ctx.createGain();
      this.lineBFbGain.gain.value = initRevMix.active ? lineBInit.feedbackGain : 0;
      this.lockChannelMode(this.lineBFbGain, 2);

      this.reverbLowCutFilter.connect(this.lineBInputTrim);
      this.lineBInputTrim.connect(this.reverbPreDelay);
      this.reverbPreDelay.connect(this.lineBDcBlocker);
      this.lineBDcBlocker.connect(this.lineBDampFilter);
      this.lineBDampFilter.connect(this.lineBSoftShaper);
      this.lineBSoftShaper.connect(this.lineBFbGain);
      this.lineBFbGain.connect(this.reverbPreDelay);

      // 4-Stage Staggered Allpass Diffuser Cascade (Pure IIR Phase Dispersion, Zero Comb Feedback)
      let allpassTail: AudioNode = this.lineBDampFilter;
      for (let i = 0; i < PLATE_ALLPASS_FREQS_HZ.length; i++) {
        const ap = this.ctx.createBiquadFilter();
        ap.type = 'allpass';
        ap.frequency.value = PLATE_ALLPASS_FREQS_HZ[i];
        ap.Q.value = 0.82;
        this.lockChannelMode(ap, 2);
        allpassTail.connect(ap);
        allpassTail = ap;
      }

      const tapSum = this.ctx.createGain();
      tapSum.gain.value = 0.42;
      this.lockChannelMode(tapSum, 2);

      const hasStereoPanner = typeof this.ctx.createStereoPanner === 'function';
      for (let i = 0; i < PLATE_DELAYS_SEC.length; i++) {
        const tapDelay = this.ctx.createDelay(0.15);
        tapDelay.delayTime.value = PLATE_DELAYS_SEC[i];
        const tapSign = this.ctx.createGain();
        tapSign.gain.value = i % 2 === 0 ? 1 : -1;

        allpassTail.connect(tapDelay);
        tapDelay.connect(tapSign);

        if (hasStereoPanner) {
          const pan = this.ctx.createStereoPanner();
          pan.pan.value = PLATE_PAN_POSITIONS[i];
          tapSign.connect(pan);
          pan.connect(tapSum);
        } else {
          tapSign.connect(tapSum);
        }
      }

      this.reverbDriveShaper = this.ctx.createWaveShaper();
      this.reverbDriveShaper.oversample = 'none';
      this.reverbDriveShaper.curve = this.getPlateDriveCurve();
      this.lockChannelMode(this.reverbDriveShaper, 2);

      this.reverbTankDamp = this.ctx.createBiquadFilter();
      this.reverbTankDamp.type = 'lowpass';
      this.reverbTankDamp.frequency.value = 12800;
      this.reverbTankDamp.Q.value = 0.55;
      this.lockChannelMode(this.reverbTankDamp, 2);

      this.lineBTapGain = this.ctx.createGain();
      this.lineBTapGain.gain.value = lineBInit.tapGain;
      this.lockChannelMode(this.lineBTapGain, 2);

      tapSum.connect(this.reverbDriveShaper);
      this.reverbDriveShaper.connect(this.reverbTankDamp);
      this.reverbTankDamp.connect(this.lineBTapGain);
      this.lineBTapGain.connect(this.reverbWetGain);
      this.reverbWetGain.connect(this.reverbDuckGain);

      this.applyEndOfChainRouting(this.masterFx.bypass, this.masterFx.reverbPosition);
      this.applyPlateReverbRouting();

      this.roomDelayNode = this.ctx.createDelay(0.25);
      this.roomDelayNode.delayTime.value = Math.max(0, Math.min(0.2, this.roomDelayMs / 1000));
      this.lockChannelMode(this.roomDelayNode, 2);

      this.masterGain.connect(this.safetyLimiter);
      this.safetyLimiter.connect(this.roomDelayNode);
      this.roomDelayNode.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      this.initMetallicHatBank(this.ctx);
    }

    if (this.ctx.state !== 'running') {
      void this.ctx.resume();
    }
    if (!isFreshContext && this.masterGain) {
      const now = this.ctx.currentTime;
      this.cancelAndHold(this.masterGain.gain, now);
      this.masterGain.gain.setTargetAtTime(this.masterVolume, now, 0.01);
    }

    return this.ctx;
  }

  public setTrackHumors(humors: TrackHumorMap): void {
    this.trackHumors = { ...humors };
    for (const trackId of TRACK_ORDER) {
      if (humors[trackId] !== 'fmsynth') {
        this.chokeTrackMonoVoice(trackId);
        this.lastFmFreq.delete(trackId);
      }
    }

    if (!this.ctx || !this.channelGains || !this.masterMixBus || !this.duckBus) {
      return;
    }

    const now = this.ctx.currentTime;
    for (const trackId of TRACK_ORDER) {
      if (this.trackResonators?.[trackId]) {
        this.trackResonators[trackId].preTrim.gain.setTargetAtTime(
          computeVoicePreGainTrim(humors[trackId]),
          now,
          0.015
        );
      }
      const shouldBeKick = trackId === 'track1' || humors[trackId] === 'kick';
      if (this.routedAsKick[trackId] !== shouldBeKick) {
        const routeNode = this.channelPanners?.[trackId] ?? this.channelGains[trackId];
        try {
          routeNode.disconnect();
        } catch {
          // ignore if disconnected
        }
        routeNode.connect(shouldBeKick ? this.masterMixBus : this.duckBus);
        this.routedAsKick[trackId] = shouldBeKick;
      }
    }
  }

  private cancelAndHold(param: AudioParam, time: number): void {
    if (typeof param.cancelAndHoldAtTime === 'function') {
      param.cancelAndHoldAtTime(time);
    } else {
      param.cancelScheduledValues(time);
    }
  }

  private safeStopNode(node: AudioScheduledSourceNode | null | undefined, when: number): void {
    if (!node) return;
    try {
      node.stop(when);
    } catch {
      // ignore nodes already ended or double-stopped
    }
  }

  private chokeTrackMonoVoice(trackId: TrackId, atTime?: number): void {
    const prev = this.activeFmVoices.get(trackId);
    if (!prev || !this.ctx) return;

    const chokeAt = Math.max(this.ctx.currentTime + 0.001, atTime ?? this.ctx.currentTime + 0.001);
    if (chokeAt >= prev.stopAt - 0.002) {
      this.activeFmVoices.delete(trackId);
      return;
    }

    if (chokeAt < prev.startTime) {
      // Voice was quantized into the future and hasn't started yet: mute & disconnect entire voice graph cleanly
      prev.ampGain.gain.cancelScheduledValues(0);
      prev.ampGain.gain.setValueAtTime(0, this.ctx.currentTime);
      const safeStopAt = prev.startTime + 0.002;
      for (let i = 0; i < prev.carriers.length; i++) {
        this.safeStopNode(prev.carriers[i], safeStopAt);
      }
      this.safeStopNode(prev.modulator, safeStopAt);
      prev.cleanup();
    } else {
      this.cancelAndHold(prev.ampGain.gain, chokeAt);
      // Smooth exponential choke tail eliminates slope-corner clicks during fast mono ratchets
      prev.ampGain.gain.setTargetAtTime(0.00001, chokeAt, 0.003);
      const stopAt = chokeAt + 0.022;
      for (let i = 0; i < prev.carriers.length; i++) {
        this.safeStopNode(prev.carriers[i], stopAt);
      }
      this.safeStopNode(prev.modulator, stopAt);
      // Fallback cleanup ensures 100% disconnect even if AudioContext suspends before onended fires
      const fallbackDelayMs = Math.max(40, Math.min(250, Math.round((stopAt - this.ctx.currentTime) * 1000) + 28));
      setTimeout(() => {
        prev.cleanup();
      }, fallbackDelayMs);
    }
    this.activeFmVoices.delete(trackId);
  }

  public stopAllMonoVoices(): void {
    for (const trackId of TRACK_ORDER) {
      this.chokeTrackMonoVoice(trackId);
    }
  }

  public stopAllVoices(): void {
    this.stopAllMonoVoices();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const trackId of TRACK_ORDER) {
      const handles = this.activeScheduledVoices[trackId];
      if (handles.size > 0) {
        for (const handle of handles) {
          handle.cancel(now);
        }
        handles.clear();
      }
    }
    if (this.duckBus) {
      this.cancelAndHold(this.duckBus.gain, now);
      this.duckBus.gain.setTargetAtTime(1.0, now, 0.015);
    }
    if (this.reverbDuckGain) {
      this.cancelAndHold(this.reverbDuckGain.gain, now);
      this.reverbDuckGain.gain.setTargetAtTime(1.0, now, 0.015);
    }
  }

  public async suspendAudio(): Promise<void> {
    if (this.ctx && this.ctx.state === 'running' && this.masterGain) {
      const now = this.ctx.currentTime;
      this.cancelAndHold(this.masterGain.gain, now);
      this.masterGain.gain.setTargetAtTime(0.00001, now, 0.004);
    }
    this.stopAllVoices();
    if (this.ctx && this.ctx.state === 'running') {
      await new Promise((resolve) => setTimeout(resolve, 24));
      try {
        await this.ctx.suspend();
      } catch {
        // Ignore suspend errors on closed/restricted contexts
      }
    }
  }

  private wireReverbOrderImmediate(position: 'post' | 'pre'): void {
    if (
      !this.subCleanFilter ||
      !this.busFxInNode ||
      !this.busFxOutNode ||
      !this.reverbInNode ||
      !this.reverbMixOut ||
      !this.endOfChainFadeGain
    ) {
      return;
    }

    try {
      this.subCleanFilter.disconnect();
    } catch {
      // ignore if nothing connected yet
    }
    try {
      this.busFxOutNode.disconnect();
    } catch {
      // ignore if nothing connected yet
    }
    try {
      this.reverbMixOut.disconnect();
    } catch {
      // ignore if nothing connected yet
    }

    if (position === 'pre') {
      // Plate Reverb -> Bus FX (parallel wet/dry bypass) -> End-of-Chain Fade -> Master
      this.subCleanFilter.connect(this.reverbInNode);
      this.reverbMixOut.connect(this.busFxInNode);
      this.busFxOutNode.connect(this.endOfChainFadeGain);
    } else {
      // Standard end-of-chain: Bus FX (parallel wet/dry bypass) -> Plate Reverb -> End-of-Chain Fade -> Master
      this.subCleanFilter.connect(this.busFxInNode);
      this.busFxOutNode.connect(this.reverbInNode);
      this.reverbMixOut.connect(this.endOfChainFadeGain);
    }
    this.activeReverbPosition = position;
  }

  private applyEndOfChainRouting(
    bypass: boolean,
    reverbPosition: 'post' | 'pre' = this.masterFx.reverbPosition
  ): void {
    if (
      !this.ctx ||
      !this.busFxDryBypassGain ||
      !this.busFxWetGain ||
      !this.endOfChainFadeGain
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    const mode = resolveReverbPositionInChain(bypass, reverbPosition);
    this.fxChainConnected = mode !== 'bus-bypassed';

    // Bus FX ACTIVE <-> BYP: true zero-disconnect parallel crossfade (15ms smooth ramp)
    this.cancelAndHold(this.busFxWetGain.gain, now);
    this.cancelAndHold(this.busFxDryBypassGain.gain, now);
    this.busFxWetGain.gain.linearRampToValueAtTime(bypass ? 0.0 : 1.0, now + 0.015);
    this.busFxDryBypassGain.gain.linearRampToValueAtTime(bypass ? 1.0 : 0.0, now + 0.015);

    const targetPosition: 'post' | 'pre' = reverbPosition === 'pre' ? 'pre' : 'post';
    if (this.activeReverbPosition === null) {
      // Initial context build (before audio runs): wire synchronously
      this.wireReverbOrderImmediate(targetPosition);
      return;
    }

    if (this.activeReverbPosition !== targetPosition) {
      // Reverb PRE <-> POST order swap: 8ms fade-out -> silent graph rewire -> 12ms fade-in (zero click)
      const token = ++this.routingSwitchToken;
      if (this.routingSwitchTimer !== null) {
        clearTimeout(this.routingSwitchTimer);
        this.routingSwitchTimer = null;
      }
      this.cancelAndHold(this.endOfChainFadeGain.gain, now);
      this.endOfChainFadeGain.gain.linearRampToValueAtTime(0.0001, now + 0.008);
      this.routingSwitchTimer = setTimeout(() => {
        this.routingSwitchTimer = null;
        if (token !== this.routingSwitchToken || !this.ctx || !this.endOfChainFadeGain) return;
        this.wireReverbOrderImmediate(targetPosition);
        const t = this.ctx.currentTime;
        this.cancelAndHold(this.endOfChainFadeGain.gain, t);
        this.endOfChainFadeGain.gain.linearRampToValueAtTime(1.0, t + 0.012);
      }, 12);
    }
  }

  private applyPlateReverbRouting(): void {
    if (
      !this.ctx ||
      !this.reverbSendNode ||
      !this.reverbDryGain ||
      !this.reverbLowCutFilter ||
      !this.reverbWetGain ||
      !this.reverbDuckGain ||
      !this.reverbMixOut
    ) {
      return;
    }
    const revMix = computePlateReverbMixGains(
      this.masterFx.reverbBypass,
      this.masterFx.reverbMix
    );
    const now = this.ctx.currentTime;
    this.reverbDryGain.gain.setTargetAtTime(revMix.dryGain, now, 0.015);

    if (revMix.active) {
      if (!this.reverbConnected) {
        this.reverbSendNode.connect(this.reverbLowCutFilter);
        this.reverbDuckGain.connect(this.reverbMixOut);
        this.reverbConnected = true;
      }
      this.reverbSendNode.gain.setTargetAtTime(1.0, now, 0.015);
      this.reverbWetGain.gain.setTargetAtTime(revMix.wetGain, now, 0.015);
      const echoParams = computeEchoDelayParams(this.masterFx.reverbDecay, this.currentPreDelaySec);
      const lineBParams = computeLineBReverbParams(this.masterFx.reverbDecay);
      this.echoFbGain?.gain.setTargetAtTime(echoParams.feedbackGain, now, 0.015);
      this.lineBFbGain?.gain.setTargetAtTime(lineBParams.feedbackGain, now, 0.015);
    } else {
      // Gain-gate smoothly to 0 and drain delay feedback loops so stale energy never pops out on un-bypass
      this.reverbSendNode.gain.setTargetAtTime(0, now, 0.015);
      this.reverbWetGain.gain.setTargetAtTime(0, now, 0.015);
      this.echoFbGain?.gain.setTargetAtTime(0, now, 0.025);
      this.lineBFbGain?.gain.setTargetAtTime(0, now, 0.025);
    }
  }

  public setBpm(bpm: number): void {
    this.currentBpm = clampBpm(bpm);
  }

  public setReverbPreDelaySec(seconds: number): void {
    this.setReverbDelayTimesSec(seconds, this.currentLineBSec);
  }

  public setReverbDelayTimesSec(lineASec: number, lineBSec: number): void {
    const sr = this.ctx?.sampleRate ?? 48000;
    const clampedA = clampFeedbackDelaySec(
      Number.isFinite(lineASec) ? lineASec : 0.25,
      ECHO_MAX_DELAY_SEC,
      sr
    );
    const clampedB = clampFeedbackDelaySec(
      Number.isFinite(lineBSec) ? lineBSec : 0.375,
      ECHO_MAX_DELAY_SEC,
      sr
    );
    this.currentPreDelaySec = clampedA;
    this.currentLineBSec = clampedB;
    if (this.ctx) {
      const now = this.ctx.currentTime;
      if (this.echoDelayNode) {
        this.echoDelayNode.delayTime.setTargetAtTime(clampedA, now, 0.015);
      }
      if (this.reverbPreDelay) {
        this.reverbPreDelay.delayTime.setTargetAtTime(clampedB, now, 0.015);
      }
      const revMix = computePlateReverbMixGains(
        this.masterFx.reverbBypass,
        this.masterFx.reverbMix
      );
      const echoParams = computeEchoDelayParams(this.masterFx.reverbDecay, clampedA);
      if (this.echoInputTrim) {
        this.echoInputTrim.gain.setTargetAtTime(echoParams.inputTrim, now, 0.015);
      }
      if (this.echoDampFilter) {
        this.echoDampFilter.frequency.setTargetAtTime(echoParams.dampHz, now, 0.015);
      }
      if (this.echoFbGain) {
        this.echoFbGain.gain.setTargetAtTime(
          revMix.active ? echoParams.feedbackGain : 0,
          now,
          revMix.active ? 0.015 : 0.025
        );
      }
    }
  }

  public ensureReady(): number {
    return this.ensureContext().currentTime;
  }

  public getContextState(): AudioContextState | 'uninitialized' {
    return this.ctx ? this.ctx.state : 'uninitialized';
  }

  public getCurrentTimeSec(): number {
    return this.getCurrentTime();
  }

  public getCurrentTime(): number {
    return this.ensureContext().currentTime;
  }

  public setMasterVolume(volumePercent: number): void {
    const safePct = Number.isFinite(volumePercent) ? volumePercent : 80;
    this.masterVolume = Math.max(0, Math.min(1, safePct / 100));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.015);
    }
  }

  public setChannelVolume(trackId: TrackId, volumePercent: number): void {
    const clamped = clampMixerLevel(volumePercent);
    this.mixerLevels[trackId] = clamped;
    if (this.channelGains && this.ctx) {
      const now = this.ctx.currentTime;
      const audible = isPartAudible(trackId, this.muted, this.soloed);
      const linearGain = audible ? clamped / 100 : 0;
      this.channelGains[trackId].gain.setTargetAtTime(linearGain, now, 0.012);
    }
  }

  public setAllChannelVolumes(levels: Record<TrackId, number>): void {
    for (const trackId of TRACK_ORDER) {
      this.setChannelVolume(trackId, levels[trackId]);
    }
  }

  public setChannelPan(trackId: TrackId, panPercent: number): void {
    const clamped = clampMixerPan(panPercent);
    this.mixerPans[trackId] = clamped;
    if (this.channelPanners && this.ctx) {
      this.channelPanners[trackId].pan.setTargetAtTime(
        clamped / 100,
        this.ctx.currentTime,
        0.015
      );
    }
  }

  public setAllChannelPans(pans: Record<TrackId, number>): void {
    for (const trackId of TRACK_ORDER) {
      this.setChannelPan(trackId, pans[trackId]);
    }
  }

  public setRoomDelayMs(delayMs: number): void {
    const clampedMs = Number.isFinite(delayMs) ? Math.max(0, Math.min(200, delayMs)) : 0;
    this.roomDelayMs = clampedMs;
    if (this.roomDelayNode && this.ctx) {
      this.roomDelayNode.delayTime.setTargetAtTime(
        clampedMs / 1000,
        this.ctx.currentTime,
        0.015
      );
    }
  }

  public setTrackAudibility(
    muted: Record<TrackId, boolean>,
    soloed: Record<TrackId, boolean>
  ): void {
    this.muted = { ...muted };
    this.soloed = { ...soloed };
    if (!this.ctx || !this.channelGains) return;

    const now = this.ctx.currentTime;
    for (const trackId of TRACK_ORDER) {
      const audible = isPartAudible(trackId, this.muted, this.soloed);
      const linearGain = audible ? clampMixerLevel(this.mixerLevels[trackId]) / 100 : 0;
      this.channelGains[trackId].gain.setTargetAtTime(linearGain, now, 0.012);
    }
  }

  public updateTrackChorus(
    trackId: TrackId,
    params: PartParams,
    timeSec?: number
  ): void {
    if (!this.ctx || !this.trackChoruses) return;
    const chain = this.trackChoruses[trackId];
    if (!chain) return;

    const nextMode = resolveChorusMode(params);
    if (chain.currentMode === nextMode) return;

    const when = Math.max(this.ctx.currentTime, timeSec ?? this.ctx.currentTime);
    const targets = computeVoiceChorusTargets(nextMode);
    const tc = 0.015;

    if (targets.active && !chain.lfoStarted) {
      chain.lfoL.start(when);
      chain.lfoR.start(when);
      chain.lfoStarted = true;
    }

    chain.hpf.frequency.setTargetAtTime(targets.hpfHz, when, tc);
    chain.lfoL.frequency.setTargetAtTime(targets.lfoRateHz, when, tc);
    chain.lfoR.frequency.setTargetAtTime(targets.lfoRateHz * 1.11, when, tc);
    chain.delayL.delayTime.setTargetAtTime(targets.baseDelayLSec, when, tc);
    chain.delayR.delayTime.setTargetAtTime(targets.baseDelayRSec, when, tc);
    chain.depthGainL.gain.setTargetAtTime(targets.active ? targets.depthSec : 0, when, tc);
    chain.depthGainR.gain.setTargetAtTime(targets.active ? -targets.depthSec : 0, when, tc);
    chain.fbGainL.gain.setTargetAtTime(targets.feedbackGain, when, tc);
    chain.fbGainR.gain.setTargetAtTime(targets.feedbackGain, when, tc);
    chain.wetGainL.gain.setTargetAtTime(targets.wetGain, when, tc);
    chain.wetGainR.gain.setTargetAtTime(targets.wetGain, when, tc);
    if (chain.panL) chain.panL.pan.setTargetAtTime(-targets.panSpread, when, tc);
    if (chain.panR) chain.panR.pan.setTargetAtTime(targets.panSpread, when, tc);
    chain.currentMode = nextMode;
  }


  private getTrackVoiceDestination(trackId: TrackId): AudioNode | null {
    return this.trackResonators?.[trackId]?.input ?? this.channelGains?.[trackId] ?? null;
  }

  public updateTrackResonator(
    trackId: TrackId,
    humorId: HumorId,
    params: PartParams,
    timeSec?: number,
    noteFreqHz?: number,
    instabOctaveShift: number = 0
  ): void {
    if (!this.ctx || !this.trackResonators) return;
    const chain = this.trackResonators[trackId];
    if (!chain) return;

    const when = Math.max(this.ctx.currentTime, timeSec ?? this.ctx.currentTime);
    const resolvedNoteFreq =
      noteFreqHz !== undefined && Number.isFinite(noteFreqHz) && noteFreqHz > 0
        ? noteFreqHz
        : humorId === 'fmsynth'
        ? this.lastFmFreq.get(trackId)
        : undefined;
    const targets = computeVoiceResonatorTargets(
      humorId,
      params,
      resolvedNoteFreq,
      this.ctx.sampleRate,
      instabOctaveShift
    );
    if (shouldSkipInactiveResonatorUpdate(chain.initialized, chain.wasActive, targets.active)) {
      return;
    }
    const tc = RESONATOR_PARAM_TC_SEC;

    if (!chain.initialized) {
      chain.delay.delayTime.setValueAtTime(targets.delayTimeSec, when);
      chain.dampFilter.frequency.setValueAtTime(targets.dampingHz, when);
      chain.initialized = true;
    } else {
      chain.delay.delayTime.setTargetAtTime(targets.delayTimeSec, when, tc);
      chain.dampFilter.frequency.setTargetAtTime(targets.dampingHz, when, tc);
    }

    chain.dryGain.gain.setTargetAtTime(targets.dryGain, when, tc);
    chain.wetInput.gain.setTargetAtTime(targets.wetInputGain, when, tc);
    chain.wetGain.gain.setTargetAtTime(targets.wetGain, when, tc);
    chain.feedbackGain.gain.setTargetAtTime(targets.feedbackGain, when, tc);
    chain.wasActive = targets.active;
  }

  public setMasterFx(
    nextFx: MasterFxParams,
    resolvedLineASec?: number,
    resolvedLineBSec?: number
  ): void {
    const modeChanged =
      nextFx.distMode !== this.masterFx.distMode ||
      nextFx.distDrive !== this.masterFx.distDrive;
    const bypassChanged = nextFx.bypass !== this.masterFx.bypass;
    const reverbPosChanged = nextFx.reverbPosition !== this.masterFx.reverbPosition;
    this.masterFx = { ...nextFx };

    const sr = this.ctx?.sampleRate ?? 48000;
    if (resolvedLineASec !== undefined && Number.isFinite(resolvedLineASec)) {
      this.currentPreDelaySec = clampFeedbackDelaySec(resolvedLineASec, ECHO_MAX_DELAY_SEC, sr);
    } else if (!nextFx.reverbPreDelaySync) {
      const freeSec = Number.isFinite(nextFx.reverbPreDelayMs)
        ? nextFx.reverbPreDelayMs / 1000
        : 0.012;
      this.currentPreDelaySec = clampFeedbackDelaySec(freeSec, 0.25, sr);
    }

    if (resolvedLineBSec !== undefined && Number.isFinite(resolvedLineBSec)) {
      this.currentLineBSec = clampFeedbackDelaySec(resolvedLineBSec, ECHO_MAX_DELAY_SEC, sr);
    } else if (!nextFx.reverbLineBSync) {
      const freeBSec = Number.isFinite(nextFx.reverbLineBMs) ? nextFx.reverbLineBMs / 1000 : 0.042;
      this.currentLineBSec = clampFeedbackDelaySec(freeBSec, 0.25, sr);
    }

    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    if (bypassChanged || reverbPosChanged || this.fxChainConnected === nextFx.bypass) {
      this.applyEndOfChainRouting(nextFx.bypass, nextFx.reverbPosition);
      if (nextFx.bypass) {
        if (this.duckBus) {
          this.cancelAndHold(this.duckBus.gain, now);
          this.duckBus.gain.setTargetAtTime(1.0, now, 0.015);
        }
        if (this.reverbDuckGain) {
          this.cancelAndHold(this.reverbDuckGain.gain, now);
          this.reverbDuckGain.gain.setTargetAtTime(1.0, now, 0.015);
        }
      }
    }

    const safeDrive = Number.isFinite(nextFx.distDrive)
      ? Math.max(0, Math.min(100, nextFx.distDrive))
      : 0;
    if (
      modeChanged &&
      this.distShaperA &&
      this.distShaperB &&
      this.distFadeA &&
      this.distFadeB
    ) {
      // Zero-click Dual A/B crossfade: load the new curve onto the silent inactive shaper,
      // then linearly crossfade over 12ms (oversample permanently locked at '2x')
      const nextCurve = this.getCachedMasterDistortionCurve(safeDrive, nextFx.distMode);
      const fadeSec = 0.012;
      if (this.activeDistSlot === 'A') {
        this.distShaperB.curve = nextCurve;
        this.cancelAndHold(this.distFadeA.gain, now);
        this.cancelAndHold(this.distFadeB.gain, now);
        this.distFadeA.gain.linearRampToValueAtTime(0.0, now + fadeSec);
        this.distFadeB.gain.linearRampToValueAtTime(1.0, now + fadeSec);
        this.activeDistSlot = 'B';
      } else {
        this.distShaperA.curve = nextCurve;
        this.cancelAndHold(this.distFadeA.gain, now);
        this.cancelAndHold(this.distFadeB.gain, now);
        this.distFadeB.gain.linearRampToValueAtTime(0.0, now + fadeSec);
        this.distFadeA.gain.linearRampToValueAtTime(1.0, now + fadeSec);
        this.activeDistSlot = 'A';
      }
    }
    if (this.distPostTrim) {
      this.distPostTrim.gain.setTargetAtTime(
        computeDistortionOutputTrim(safeDrive, nextFx.distMode),
        now,
        0.015
      );
    }
    if (this.toneFilter) {
      const nextTone = computeEffectiveMasterToneFilter(nextFx.distTone, this.ctx.sampleRate);
      this.toneFilter.frequency.setTargetAtTime(nextTone.frequency, now, 0.015);
      this.toneFilter.Q.setTargetAtTime(nextTone.q, now, 0.015);
    }
    if (this.pumpCompressor) {
      const safeThresh = Number.isFinite(nextFx.compThresh)
        ? Math.max(-60, Math.min(0, nextFx.compThresh))
        : -6;
      const safeRatio = Number.isFinite(nextFx.compRatio)
        ? Math.max(1, Math.min(20, nextFx.compRatio))
        : 2;
      const safeReleaseSec = Number.isFinite(nextFx.compRelease)
        ? Math.max(0.01, Math.min(1.0, nextFx.compRelease / 1000))
        : 0.14;
      this.pumpCompressor.threshold.setTargetAtTime(safeThresh, now, 0.015);
      this.pumpCompressor.ratio.setTargetAtTime(safeRatio, now, 0.015);
      this.pumpCompressor.release.setTargetAtTime(safeReleaseSec, now, 0.015);
    }
    if (this.makeupNode) {
      const safeMakeup = Number.isFinite(nextFx.makeupGain)
        ? Math.max(-24, Math.min(24, nextFx.makeupGain))
        : 0;
      this.makeupNode.gain.setTargetAtTime(dbToGain(safeMakeup), now, 0.015);
    }

    this.applyPlateReverbRouting();

    if (this.reverbLowCutFilter) {
      this.reverbLowCutFilter.frequency.setTargetAtTime(
        clampReverbLowCut(nextFx.reverbLowCut),
        now,
        0.015
      );
    }
    if (this.echoDelayNode) {
      this.echoDelayNode.delayTime.setTargetAtTime(this.currentPreDelaySec, now, 0.015);
    }
    if (this.reverbPreDelay) {
      this.reverbPreDelay.delayTime.setTargetAtTime(this.currentLineBSec, now, 0.015);
    }
    const reverbMixState = computePlateReverbMixGains(nextFx.reverbBypass, nextFx.reverbMix);
    const echoParams = computeEchoDelayParams(nextFx.reverbDecay, this.currentPreDelaySec);
    if (this.echoInputTrim) {
      this.echoInputTrim.gain.setTargetAtTime(echoParams.inputTrim, now, 0.015);
    }
    if (this.echoDampFilter) {
      this.echoDampFilter.frequency.setTargetAtTime(echoParams.dampHz, now, 0.015);
    }
    if (this.echoFbGain) {
      this.echoFbGain.gain.setTargetAtTime(
        reverbMixState.active ? echoParams.feedbackGain : 0,
        now,
        reverbMixState.active ? 0.015 : 0.025
      );
    }
    if (this.echoTapGain) {
      this.echoTapGain.gain.setTargetAtTime(echoParams.tapGain, now, 0.015);
    }

    const lineBParams = computeLineBReverbParams(nextFx.reverbDecay);
    if (this.lineBInputTrim) {
      this.lineBInputTrim.gain.setTargetAtTime(lineBParams.inputTrim, now, 0.015);
    }
    if (this.lineBDampFilter) {
      this.lineBDampFilter.frequency.setTargetAtTime(lineBParams.dampHz, now, 0.015);
    }
    if (this.lineBFbGain) {
      this.lineBFbGain.gain.setTargetAtTime(
        reverbMixState.active ? lineBParams.feedbackGain : 0,
        now,
        reverbMixState.active ? 0.015 : 0.025
      );
    }
    if (this.lineBTapGain) {
      this.lineBTapGain.gain.setTargetAtTime(lineBParams.tapGain, now, 0.015);
    }
  }

  public getCompressionReductionDb(): number {
    if (this.masterFx.bypass || !this.pumpCompressor) return 0;
    return Math.abs(this.pumpCompressor.reduction || 0);
  }

  public getSidechainDuckState(): SidechainDuckSnapshot {
    if (this.masterFx.bypass || this.masterFx.scPump <= 0.5 || !this.ctx) {
      return { gain: 1, depth: 0, reductionDb: 0 };
    }
    return evaluateSidechainDuck(
      this.ctx.currentTime - this.lastSidechainTriggerTimeSec,
      this.lastSidechainEnv
    );
  }

  public getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  public getSampleRate(): number {
    return this.ensureContext().sampleRate;
  }

  public setLoopCaptureCallbacks(callbacks: LoopCaptureCallbacks): void {
    this.loopCallbacks = callbacks;
  }

  public async ensureLoopCaptureReady(): Promise<void> {
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // ignore if called without active user gesture
      }
    }
    if (this.loopWorkletNode || this.loopScriptNode) {
      return;
    }
    if (this.loopInitPromise) {
      return this.loopInitPromise;
    }

    this.loopInitPromise = (async () => {
      if (!this.analyser) return;

      this.loopSilentSink = ctx.createGain();
      this.loopSilentSink.gain.value = 0;
      this.lockChannelMode(this.loopSilentSink, 2);
      this.loopSilentSink.connect(ctx.destination);

      if (
        typeof AudioWorkletNode !== 'undefined' &&
        ctx.audioWorklet &&
        typeof ctx.audioWorklet.addModule === 'function'
      ) {
        let blobUrl: string | null = null;
        try {
          const blob = new Blob([LOOP_CAPTURE_WORKLET_CODE], {
            type: 'application/javascript',
          });
          blobUrl = URL.createObjectURL(blob);
          await ctx.audioWorklet.addModule(blobUrl);
          URL.revokeObjectURL(blobUrl);
          blobUrl = null;

          const node = new AudioWorkletNode(ctx, 'kami-loop-capture-processor', {
            numberOfInputs: 1,
            numberOfOutputs: 1,
            channelCount: 2,
            channelCountMode: 'explicit',
            outputChannelCount: [2],
          });
          node.port.onmessage = (e) => {
            const msg = e.data;
            if (!msg) return;
            if (msg.type === 'started') {
              this.loopCallbacks.onLoopCaptureStarted?.(msg.jobId);
            } else if (msg.type === 'complete') {
              this.loopCallbacks.onLoopCaptureComplete?.({
                jobId: msg.jobId,
                left: msg.left,
                right: msg.right,
                sampleRate: msg.sampleRate,
              });
            }
          };
          this.analyser.connect(node);
          node.connect(this.loopSilentSink);
          this.loopWorkletNode = node;
          return;
        } catch {
          if (blobUrl) {
            URL.revokeObjectURL(blobUrl);
          }
        }
      }

      // Fallback for older browsers / restricted contexts without AudioWorklet
      const proc = ctx.createScriptProcessor(2048, 2, 2);
      proc.onaudioprocess = (ev) => {
        const job = this.fallbackLoopJob;
        if (!job) return;
        const inL = ev.inputBuffer.getChannelData(0);
        const inR = ev.inputBuffer.numberOfChannels > 1 ? ev.inputBuffer.getChannelData(1) : inL;
        const qLen = inL.length;
        const sr = ev.inputBuffer.sampleRate;
        const blockTimeSec =
          typeof ev.playbackTime === 'number' && Number.isFinite(ev.playbackTime)
            ? ev.playbackTime
            : ctx.currentTime;
        const qStart = Math.round(blockTimeSec * sr);
        const qEnd = qStart + qLen;

        if (qEnd <= job.startFrame) return;
        if (!job.startedSent) {
          job.startedSent = true;
          this.loopCallbacks.onLoopCaptureStarted?.(job.jobId);
        }

        const copyStart = Math.max(0, job.startFrame - qStart);
        const copyEnd = Math.min(qLen, job.endFrame - qStart);
        const remaining = job.totalFrames - job.capturedFrames;
        const sliceLen = Math.min(remaining, Math.max(0, copyEnd - copyStart));
        if (sliceLen > 0) {
          const sL = new Float32Array(sliceLen);
          const sR = new Float32Array(sliceLen);
          sL.set(inL.subarray(copyStart, copyStart + sliceLen));
          sR.set(inR.subarray(copyStart, copyStart + sliceLen));
          job.chunksL.push(sL);
          job.chunksR.push(sR);
          job.capturedFrames += sliceLen;
        }

        if (qEnd >= job.endFrame || job.capturedFrames >= job.totalFrames) {
          const total = job.totalFrames;
          const outL = new Float32Array(total);
          const outR = new Float32Array(total);
          let offset = 0;
          for (let i = 0; i < job.chunksL.length; i++) {
            const cL = job.chunksL[i];
            const cR = job.chunksR[i];
            const take = Math.min(cL.length, total - offset);
            if (take <= 0) break;
            outL.set(cL.subarray(0, take), offset);
            outR.set(cR.subarray(0, take), offset);
            offset += take;
          }
          const completedId = job.jobId;
          this.fallbackLoopJob = null;
          this.loopCallbacks.onLoopCaptureComplete?.({
            jobId: completedId,
            left: outL,
            right: outR,
            sampleRate: sr,
          });
        }
      };
      this.analyser.connect(proc);
      proc.connect(this.loopSilentSink);
      this.loopScriptNode = proc;
    })();

    try {
      await this.loopInitPromise;
    } finally {
      this.loopInitPromise = null;
    }
  }

  public armLoopCapture(jobId: number, startFrame: number, endFrame: number): void {
    if (this.loopWorkletNode) {
      this.loopWorkletNode.port.postMessage({
        type: 'arm',
        jobId,
        startFrame,
        endFrame,
      });
      return;
    }
    this.fallbackLoopJob = {
      jobId,
      startFrame,
      endFrame,
      totalFrames: Math.max(1, endFrame - startFrame),
      startedSent: false,
      chunksL: [],
      chunksR: [],
      capturedFrames: 0,
    };
  }

  public retargetLoopCapture(jobId: number, startFrame: number, endFrame: number): void {
    if (this.loopWorkletNode) {
      this.loopWorkletNode.port.postMessage({
        type: 'retarget',
        jobId,
        startFrame,
        endFrame,
      });
      return;
    }
    if (
      this.fallbackLoopJob &&
      this.fallbackLoopJob.jobId === jobId &&
      !this.fallbackLoopJob.startedSent
    ) {
      this.fallbackLoopJob.startFrame = startFrame;
      this.fallbackLoopJob.endFrame = endFrame;
      this.fallbackLoopJob.totalFrames = Math.max(1, endFrame - startFrame);
    }
  }

  public cancelLoopCapture(): void {
    if (this.loopWorkletNode) {
      this.loopWorkletNode.port.postMessage({ type: 'cancel' });
    }
    this.fallbackLoopJob = null;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 1.8);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Subtle high-pass tilt (0.12 one-pole differentiation blend) keeps noise crisp and airy
    let prev = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = white * 0.88 - prev * 0.12;
      prev = white;
    }
    return buffer;
  }

  private getRandomNoiseOffset(): number {
    if (!this.noiseBuffer) return 0;
    return Math.random() * Math.max(0.1, this.noiseBuffer.duration - 0.1);
  }

  private buildMetallicWavetableBuffer(ctx: AudioContext, maxFreqHz: number): AudioBuffer {
    // 2.05s guarantees full open-hat tail even at 200% playbackRate (2x speed -> 1.025s playable span)
    const durationSec = 2.05;
    const sr = ctx.sampleRate;
    const length = Math.floor(sr * durationSec);
    const buffer = ctx.createBuffer(1, length, sr);
    const data = buffer.getChannelData(0);

    // Precompute 4096-entry sine LUT & flattened partial list once at init for zero runtime CPU spikes
    const lutSize = 4096;
    const lutMask = lutSize - 1;
    const sinLut = new Float32Array(lutSize);
    const twoPi = Math.PI * 2;
    for (let i = 0; i < lutSize; i++) {
      sinLut[i] = Math.sin((i / lutSize) * twoPi);
    }

    const oddHarmonics = [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21];
    const partials: Array<{ phaseInc: number; amp: number }> = [];
    const ratioCount = METALLIC_HAT_RATIOS.length;
    for (let r = 0; r < ratioCount; r++) {
      const baseFreq = METALLIC_HAT_RATIOS[r];
      for (let hi = 0; hi < oddHarmonics.length; hi++) {
        const h = oddHarmonics[hi];
        const freq = baseFreq * h;
        if (freq >= maxFreqHz) break;
        const amp = (hi % 2 === 0 ? 1 : -1) / Math.pow(h, 0.58);
        partials.push({ phaseInc: (freq / sr) * lutSize, amp });
      }
    }

    const half = Math.floor(ratioCount / 2);
    const ringPairs: Array<{ incA: number; incB: number }> = [];
    for (let p = 0; p < half; p++) {
      const fA = Math.min(maxFreqHz * 0.48, METALLIC_HAT_RATIOS[p] * 5.2);
      const fB = Math.min(maxFreqHz * 0.48, METALLIC_HAT_RATIOS[p + half] * 4.1);
      ringPairs.push({ incA: (fA / sr) * lutSize, incB: (fB / sr) * lutSize });
    }

    const linearNorm = 1 / (ratioCount * 5.2);
    const ringNorm = half > 0 ? 0.22 / half : 0;
    const fadeLen = Math.min(256, Math.floor(length * 0.015));
    let maxAbs = 0;

    for (let i = 0; i < length; i++) {
      let linearSum = 0;
      for (let p = 0; p < partials.length; p++) {
        const idx = (i * partials[p].phaseInc) & lutMask;
        linearSum += partials[p].amp * sinLut[idx];
      }
      let ringSum = 0;
      for (let r = 0; r < ringPairs.length; r++) {
        const idxA = (i * ringPairs[r].incA) & lutMask;
        const idxB = (i * ringPairs[r].incB) & lutMask;
        ringSum += sinLut[idxA] * sinLut[idxB];
      }
      const sample = linearSum * linearNorm + ringSum * ringNorm;
      const abs = sample < 0 ? -sample : sample;
      if (abs > maxAbs) maxAbs = abs;
      data[i] = sample;
    }

    const normScale = maxAbs > 0.01 ? 0.85 / maxAbs : 1;
    for (let i = 0; i < length; i++) {
      let s = data[i] * normScale;
      if (i < fadeLen) {
        s *= i / fadeLen;
      } else if (i >= length - fadeLen) {
        s *= (length - 1 - i) / fadeLen;
      }
      data[i] = s;
    }
    return buffer;
  }

  private initMetallicHatBank(ctx: AudioContext): void {
    const sr = ctx.sampleRate;
    this.metallicHatBufferLow = this.buildMetallicWavetableBuffer(
      ctx,
      Math.min(17500, sr * 0.44)
    );
    // Upper-rate bank keeps playback rates up to 2.0x strictly below Nyquist
    this.metallicHatBufferHigh = this.buildMetallicWavetableBuffer(
      ctx,
      Math.min(10500, sr * 0.22)
    );
    // Ultra-rate bank keeps +1/+2 octave shifts + instability strictly below Nyquist with zero aliasing
    this.metallicHatBufferUltra = this.buildMetallicWavetableBuffer(
      ctx,
      Math.min(5200, sr * 0.11)
    );
  }

  public triggerPart(
    trackId: TrackId,
    humorId: HumorId,
    params: PartParams,
    time?: number,
    fmMidiNote?: number,
    instabOctaveShift: number = 0,
    isChordVoice: boolean = false
  ): void {
    const ctx = this.ensureContext();
    const when = Math.max(ctx.currentTime + 0.002, time ?? ctx.currentTime + 0.005);
    this.updateTrackChorus(trackId, params, when);

    const lockedNoteMidi =
      typeof params.noteMidi === 'number' && Number.isFinite(params.noteMidi)
        ? params.noteMidi
        : undefined;
    const effectiveNoteMidi = fmMidiNote !== undefined ? fmMidiNote : lockedNoteMidi;

    switch (humorId) {
      case 'kick': {
        this.triggerBassDrum(ctx, trackId, when, params, instabOctaveShift, effectiveNoteMidi);
        break;
      }
      case 'snare':
        this.triggerFmSnare(ctx, trackId, when, params, instabOctaveShift, effectiveNoteMidi);
        break;
      case 'hihat':
        this.triggerHiHat(ctx, trackId, when, params, instabOctaveShift, effectiveNoteMidi);
        break;
      case 'fmsynth':
        this.triggerFmSynth(
          ctx,
          trackId,
          when,
          params,
          effectiveNoteMidi,
          instabOctaveShift,
          isChordVoice
        );
        break;
    }

    if (trackId === 'track1' || humorId === 'kick') {
      const voiceLevel = Number(params.level ?? 88);
      const chLevel = this.mixerLevels[trackId] ?? 80;
      const audible = isPartAudible(trackId, this.muted, this.soloed);
      if (audible && Number.isFinite(voiceLevel) && voiceLevel > 0.5 && chLevel > 0.5) {
        this.triggerSidechainPump(when);
      }
    }
  }

  private triggerSidechainPump(time: number): void {
    if (this.masterFx.bypass || this.masterFx.scPump <= 0.5) return;
    const env = computeSidechainEnvelopeParams(
      this.currentBpm,
      this.masterFx.scPump,
      this.masterFx.compRelease
    );
    if (env.minGain >= 0.999) return;
    this.lastSidechainTriggerTimeSec = time;
    this.lastSidechainEnv = env;

    const attackEnd = time + env.attackSec;
    const holdEnd = attackEnd + env.holdSec;
    const releaseEnd = holdEnd + env.releaseSec;

    const applyDuck = (param: AudioParam) => {
      this.cancelAndHold(param, time);
      const currentVal = Math.max(0.01, Math.min(1.0, Number.isFinite(param.value) ? param.value : 1.0));
      param.setValueAtTime(currentVal, time);
      param.exponentialRampToValueAtTime(env.minGain, attackEnd);
      param.setValueAtTime(env.minGain, holdEnd);
      param.exponentialRampToValueAtTime(1.0, releaseEnd);
    };

    if (this.duckBus) {
      applyDuck(this.duckBus.gain);
    }
    if (this.reverbDuckGain && !this.masterFx.reverbBypass) {
      applyDuck(this.reverbDuckGain.gain);
    }
  }

  private registerScheduledVoice(
    trackId: TrackId,
    handle: ScheduledVoiceHandle,
    now: number
  ): void {
    const handles = this.activeScheduledVoices[trackId];
    // Prune completed handles whose onended may have been deferred during background/sleep
    for (const existing of handles) {
      if (existing.stopAt < now - 0.15) {
        handles.delete(existing);
      }
    }
    // Enforce hard per-track voice ceiling (24) to prevent low-RAM mobile/tablet OOM under rapid triggers
    if (handles.size >= 24) {
      const oldest = handles.values().next().value as ScheduledVoiceHandle | undefined;
      if (oldest) {
        oldest.cancel(now);
        handles.delete(oldest);
      }
    }
    handles.add(handle);
  }

  private disconnectAll(nodes: AudioNode[]): void {
    for (let i = 0; i < nodes.length; i++) {
      try {
        nodes[i].disconnect();
      } catch {
        // ignore already disconnected nodes
      }
    }
    nodes.length = 0;
  }

  private triggerBassDrum(
    ctx: AudioContext,
    trackId: TrackId,
    time: number,
    params: PartParams,
    instabOctaveShift: number = 0,
    chromaticMidiNote?: number
  ): void {
    const kickOut = this.getTrackVoiceDestination(trackId);
    if (!kickOut) return;

    const rawLevel = Number(params.level ?? 88);
    const level = Number.isFinite(rawLevel) ? Math.max(0, Math.min(1.2, rawLevel / 100)) : 0.88;
    if (level <= 0.001) return;

    const sr = ctx.sampleRate;
    const effectiveParams: PartParams =
      chromaticMidiNote !== undefined && Number.isFinite(chromaticMidiNote)
        ? {
            ...params,
            kickMode: 'tuned',
            tunedNote: Math.max(12, Math.min(108, Math.round(chromaticMidiNote))),
          }
        : params;
    const env = computeBassDrumPitchEnvelope(effectiveParams, instabOctaveShift, sr);
    const chromaticOverrideHz =
      chromaticMidiNote !== undefined && Number.isFinite(chromaticMidiNote)
        ? clampVoiceFrequencyHz(
            midiToFreq(chromaticMidiNote) *
              computeOctaveFreqScale(Number(params.octave ?? 0), instabOctaveShift).freqScale,
            sr,
            20
          )
        : null;
    const pitch = chromaticOverrideHz ?? clampVoiceFrequencyHz(env.baseHz, sr, 20);
    const startHz =
      chromaticOverrideHz !== null
        ? clampVoiceFrequencyHz(
            Math.min(sr * 0.45, pitch * Math.pow(2, env.sweepSemitones / 12)),
            sr,
            pitch
          )
        : clampVoiceFrequencyHz(env.startHz, sr, pitch);

    this.updateTrackResonator(
      trackId,
      'kick',
      effectiveParams,
      time,
      chromaticOverrideHz ?? undefined,
      instabOctaveShift
    );
    const rawDecay = Number(params.decay ?? 240);
    const decaySec = Number.isFinite(rawDecay)
      ? Math.max(0.025, Math.min(2.0, rawDecay / 1000))
      : 0.24;
    const rawDrive = Number(params.drive ?? 58);
    const drive = Number.isFinite(rawDrive) ? Math.max(0, Math.min(1, rawDrive / 100)) : 0.58;
    const rawClick = Number(params.click ?? 45);
    const clickAmt = Number.isFinite(rawClick) ? Math.max(0, Math.min(1, rawClick / 100)) : 0.45;
    const subMode = (params.subMode as KickSubMode) ?? 'deep';

    const sweepTime = Number.isFinite(env.sweepTimeSec) ? Math.max(0.004, env.sweepTimeSec) : 0.028;
    const bodySettleTime = Math.max(sweepTime + 0.012, decaySec * 0.62);
    const modeDrive =
      subMode === 'overdrive' ? Math.min(1, drive + 0.32) : subMode === 'punch' ? drive * 0.85 : drive;
    const subAtten =
      env.kickMode === 'tuned' || pitch > 90
        ? Math.max(0.28, Math.min(1, 110 / Math.max(55, pitch)))
        : 1.0;
    const subBoostDb = (subMode === 'deep' ? 3.8 : subMode === 'punch' ? 2.0 : 3.0) * subAtten;

    const bodyOsc = ctx.createOscillator();
    bodyOsc.type = 'sine';
    bodyOsc.frequency.setValueAtTime(startHz, time);
    bodyOsc.frequency.exponentialRampToValueAtTime(
      clampVoiceFrequencyHz(env.kickMode === 'tuned' ? pitch : pitch * 1.12, sr, 20),
      time + sweepTime
    );
    if (env.kickMode === 'kick') {
      bodyOsc.frequency.exponentialRampToValueAtTime(
        clampVoiceFrequencyHz(pitch, sr, 20),
        time + bodySettleTime
      );
    }

    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0, time);
    bodyGain.gain.linearRampToValueAtTime(0.92, time + 0.0018);
    bodyGain.gain.exponentialRampToValueAtTime(0.0008, time + decaySec);
    bodyGain.gain.setTargetAtTime(0.00001, time + decaySec, 0.0065);

    const subOsc = ctx.createOscillator();
    subOsc.type = subMode === 'overdrive' ? 'triangle' : 'sine';
    subOsc.frequency.setValueAtTime(
      clampVoiceFrequencyHz(env.kickMode === 'tuned' ? pitch : pitch * 0.98, sr, 20),
      time
    );
    if (env.kickMode === 'kick') {
      subOsc.frequency.exponentialRampToValueAtTime(
        clampVoiceFrequencyHz(pitch * 0.88, sr, 20),
        time + decaySec
      );
    }

    const subGain = ctx.createGain();
    const subMix = (subMode === 'deep' ? 0.44 : subMode === 'punch' ? 0.3 : 0.38) * subAtten;
    subGain.gain.setValueAtTime(0, time);
    subGain.gain.linearRampToValueAtTime(subMix, time + 0.006);
    subGain.gain.exponentialRampToValueAtTime(0.0008, time + decaySec * 1.05);
    subGain.gain.setTargetAtTime(0.00001, time + decaySec * 1.05, 0.0065);

    const lowShelf = ctx.createBiquadFilter();
    lowShelf.type = 'lowshelf';
    lowShelf.frequency.setValueAtTime(
      env.kickMode === 'tuned' || pitch > 90
        ? clampVoiceFrequencyHz(Math.max(76, Math.min(240, pitch * 1.35)), sr, 60)
        : 76,
      time
    );
    lowShelf.gain.setValueAtTime(subBoostDb, time);

    const kickSum = ctx.createGain();
    kickSum.gain.setValueAtTime(1.0, time);

    const outGain = ctx.createGain();
    outGain.gain.setValueAtTime(level * 0.74, time);

    const nodesToClean: AudioNode[] = [bodyOsc, bodyGain, subOsc, subGain, lowShelf, kickSum, outGain];

    bodyOsc.connect(bodyGain);
    subOsc.connect(subGain);

    const shaper = ctx.createWaveShaper();
    shaper.curve = this.getCachedAsymmetricKickCurve(modeDrive * 0.65);
    shaper.oversample = computeAdaptiveOversampleMode(modeDrive > 0.05);
    bodyGain.connect(shaper);
    subGain.connect(shaper);
    shaper.connect(lowShelf);
    lowShelf.connect(kickSum);
    nodesToClean.push(shaper);
    kickSum.connect(outGain);
    outGain.connect(kickOut);

    const stopTime = time + decaySec * 1.1 + 0.05;
    let clickNoiseRef: AudioBufferSourceNode | null = null;
    const clickNodesToClean: AudioNode[] = [];
    if (clickAmt > 0.02 && this.noiseBuffer) {
      const clickNoise = ctx.createBufferSource();
      clickNoise.buffer = this.noiseBuffer;
      clickNoise.loop = true;

      const clickFilter = ctx.createBiquadFilter();
      clickFilter.type = 'bandpass';
      clickFilter.frequency.setValueAtTime(subMode === 'punch' ? 2500 : 1750, time);
      clickFilter.Q.setValueAtTime(1.5, time);

      const clickGain = ctx.createGain();
      const clickPeak = Math.max(0.001, clickAmt * 0.5);
      clickGain.gain.setValueAtTime(0, time);
      clickGain.gain.linearRampToValueAtTime(clickPeak, time + 0.0016);
      clickGain.gain.exponentialRampToValueAtTime(0.0008, time + 0.015);
      clickGain.gain.setTargetAtTime(0.00001, time + 0.015, 0.0035);

      clickNoise.connect(clickFilter);
      clickFilter.connect(clickGain);
      // Route beater transient through kickSum -> outGain alongside the analog sub body
      clickGain.connect(kickSum);
      clickNodesToClean.push(clickNoise, clickFilter, clickGain);

      clickNoise.onended = () => {
        clickNoise.onended = null;
        this.disconnectAll(clickNodesToClean);
      };
      clickNoise.start(time, this.getRandomNoiseOffset());
      clickNoise.stop(time + 0.034);
      clickNoiseRef = clickNoise;
    }

    let kickCleaned = false;
    const cleanupKickAll = () => {
      if (kickCleaned) return;
      kickCleaned = true;
      subOsc.onended = null;
      if (clickNoiseRef) clickNoiseRef.onended = null;
      this.activeScheduledVoices[trackId].delete(kickHandle);
      this.disconnectAll(clickNodesToClean);
      this.disconnectAll(nodesToClean);
    };

    const kickHandle: ScheduledVoiceHandle = {
      startTime: time,
      stopAt: stopTime,
      cancel: (now: number) => {
        this.activeScheduledVoices[trackId].delete(kickHandle);
        if (now < time) {
          outGain.gain.cancelScheduledValues(0);
          outGain.gain.setValueAtTime(0, now);
          const safeStop = time + 0.001;
          this.safeStopNode(bodyOsc, safeStop);
          this.safeStopNode(subOsc, safeStop);
          this.safeStopNode(clickNoiseRef, safeStop);
          cleanupKickAll();
        } else {
          this.cancelAndHold(outGain.gain, now);
          outGain.gain.setTargetAtTime(0.00001, now, 0.004);
          const safeStop = now + 0.02;
          this.safeStopNode(bodyOsc, safeStop);
          this.safeStopNode(subOsc, safeStop);
          this.safeStopNode(clickNoiseRef, safeStop);
          setTimeout(cleanupKickAll, 45);
        }
      },
    };
    this.registerScheduledVoice(trackId, kickHandle, ctx.currentTime);

    subOsc.onended = cleanupKickAll;

    bodyOsc.start(time);
    subOsc.start(time);
    bodyOsc.stop(time + decaySec + 0.045);
    subOsc.stop(stopTime);
  }

  private triggerFmSnare(
    ctx: AudioContext,
    trackId: TrackId,
    time: number,
    params: PartParams,
    instabOctaveShift: number = 0,
    chromaticMidiNote?: number
  ): void {
    const snareOut = this.getTrackVoiceDestination(trackId);
    if (!snareOut) return;

    const rawLevel = Number(params.level ?? 84);
    const level = Number.isFinite(rawLevel) ? Math.max(0, Math.min(1.2, rawLevel / 100)) : 0.84;
    if (level <= 0.001) return;

    const sr = ctx.sampleRate;
    const nyquistMax = sr * 0.45;
    const { freqScale } = computeOctaveFreqScale(Number(params.octave ?? 0), instabOctaveShift);
    const rawPitch = Number(params.pitch ?? 196);
    const basePitch =
      chromaticMidiNote !== undefined && Number.isFinite(chromaticMidiNote)
        ? midiToFreq(chromaticMidiNote)
        : Number.isFinite(rawPitch)
        ? Math.max(40, Math.min(800, rawPitch))
        : 196;
    const pitch = clampVoiceFrequencyHz(basePitch * freqScale, sr, 20);

    this.updateTrackResonator(
      trackId,
      'snare',
      params,
      time,
      chromaticMidiNote !== undefined ? pitch : undefined,
      instabOctaveShift
    );
    const rawFmDepth = Number(params.fmDepth ?? 74);
    const fmDepth = Number.isFinite(rawFmDepth) ? Math.max(0, Math.min(1.5, rawFmDepth / 100)) : 0.74;
    const rawRatio = Number(params.ratio ?? 2.3);
    const ratio = Number.isFinite(rawRatio) ? Math.max(0.25, Math.min(16, rawRatio)) : 2.3;
    const rawSnappy = Number(params.snappy ?? 76);
    const snappy = Number.isFinite(rawSnappy) ? Math.max(0, Math.min(1.2, rawSnappy / 100)) : 0.76;
    const rawDecay = Number(params.decay ?? 135);
    const decaySec = Number.isFinite(rawDecay)
      ? Math.max(0.025, Math.min(2.0, rawDecay / 1000))
      : 0.135;
    const wireTone = (params.wireTone as SnareWireTone) ?? 'crisp';

    // Shared snare sum node combines FM shell body and noise wires cleanly into track output
    const snareSum = ctx.createGain();
    snareSum.gain.setValueAtTime(1.0, time);
    const sharedNodesToClean: AudioNode[] = [snareSum];
    snareSum.connect(snareOut);

    // Unified octave-tracking FM Snare shell: 2-stage pitch snap + harmonic FM body
    const carrier = ctx.createOscillator();
    carrier.type = 'triangle';
    carrier.frequency.setValueAtTime(clampVoiceFrequencyHz(pitch * 2.45, sr, 20), time);
    carrier.frequency.exponentialRampToValueAtTime(
      clampVoiceFrequencyHz(pitch * 1.18, sr, 20),
      time + 0.008
    );
    carrier.frequency.exponentialRampToValueAtTime(pitch, time + 0.028);

    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0, time);
    bodyGain.gain.linearRampToValueAtTime(Math.max(0.001, 0.78 * level), time + 0.002);
    bodyGain.gain.exponentialRampToValueAtTime(0.0008, time + Math.max(0.032, decaySec * 0.68));
    bodyGain.gain.setTargetAtTime(0.00001, time + Math.max(0.032, decaySec * 0.68), 0.005);

    carrier.connect(bodyGain);
    bodyGain.connect(snareSum);

    const bodyNodesToClean: AudioNode[] = [carrier, bodyGain];

    let snareModulator: OscillatorNode | null = null;
    if (fmDepth > 0.005) {
      const modulator = ctx.createOscillator();
      modulator.type = 'sine';
      modulator.frequency.setValueAtTime(clampVoiceFrequencyHz(pitch * ratio, sr, 20), time);

      const modGain = ctx.createGain();
      const maxIndexHz = Math.min(nyquistMax * 0.7, Math.max(1, pitch * fmDepth * 5.2));
      const modDecayAt = time + Math.max(0.006, Math.min(decaySec * 0.45, 0.068));
      modGain.gain.setValueAtTime(0.01, time);
      modGain.gain.linearRampToValueAtTime(maxIndexHz, time + 0.0015);
      modGain.gain.exponentialRampToValueAtTime(1, modDecayAt);
      modGain.gain.setTargetAtTime(0.0001, modDecayAt, 0.004);

      modulator.connect(modGain);
      modGain.connect(carrier.frequency);
      bodyNodesToClean.push(modulator, modGain);
      modulator.start(time);
      modulator.stop(time + decaySec + 0.04);
      snareModulator = modulator;
    }

    let snareNoiseRef: AudioBufferSourceNode | null = null;
    let snareNoiseGainRef: GainNode | null = null;
    const noiseNodesToClean: AudioNode[] = [];
    const wireDecay =
      wireTone === 'tight'
        ? decaySec * 0.65
        : wireTone === 'crisp'
        ? decaySec * 0.88
        : decaySec * 1.02;

    const hasNoise = snappy > 0.02 && Boolean(this.noiseBuffer);
    let bodyEnded = false;
    let noiseEnded = !hasNoise;
    let snareCleaned = false;
    const releaseSharedSnare = () => {
      if (snareCleaned || !bodyEnded || !noiseEnded) return;
      snareCleaned = true;
      this.activeScheduledVoices[trackId].delete(snareHandle);
      this.disconnectAll(sharedNodesToClean);
    };

    if (hasNoise && this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      noise.loop = true;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(
        wireTone === 'tight' ? 1900 : wireTone === 'crisp' ? 1350 : 820,
        time
      );

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(
        wireTone === 'tight' ? 3400 : wireTone === 'crisp' ? 4600 : 2100,
        time
      );
      bp.Q.setValueAtTime(wireTone === 'trash' ? 1.7 : 0.85, time);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0, time);
      noiseGain.gain.linearRampToValueAtTime(Math.max(0.001, snappy * 0.86 * level), time + 0.0022);
      noiseGain.gain.exponentialRampToValueAtTime(0.0008, time + Math.max(0.028, wireDecay));
      noiseGain.gain.setTargetAtTime(0.00001, time + Math.max(0.028, wireDecay), 0.005);

      noise.connect(hp);
      hp.connect(bp);

      noiseNodesToClean.push(noise, hp, bp, noiseGain);
      if (wireTone === 'trash') {
        const trashClip = ctx.createWaveShaper();
        trashClip.oversample = computeAdaptiveOversampleMode(true);
        trashClip.curve = this.getCachedDistortionCurve(0.55);
        bp.connect(trashClip);
        trashClip.connect(noiseGain);
        noiseNodesToClean.push(trashClip);
      } else {
        bp.connect(noiseGain);
      }

      noiseGain.connect(snareSum);
      noise.onended = () => {
        noise.onended = null;
        noiseEnded = true;
        this.disconnectAll(noiseNodesToClean);
        releaseSharedSnare();
      };
      noise.start(time, this.getRandomNoiseOffset());
      const noiseStopSec = wireDecay + 0.04;
      noise.stop(time + noiseStopSec);
      snareNoiseRef = noise;
      snareNoiseGainRef = noiseGain;
    }

    const carrierStopSec = decaySec + 0.04;
    const stopAt = time + Math.max(carrierStopSec, wireDecay + 0.04);
    const cleanupSnareAll = () => {
      if (snareCleaned) return;
      snareCleaned = true;
      bodyEnded = true;
      noiseEnded = true;
      carrier.onended = null;
      if (snareNoiseRef) snareNoiseRef.onended = null;
      this.activeScheduledVoices[trackId].delete(snareHandle);
      this.disconnectAll(bodyNodesToClean);
      this.disconnectAll(noiseNodesToClean);
      this.disconnectAll(sharedNodesToClean);
    };
    const snareHandle: ScheduledVoiceHandle = {
      startTime: time,
      stopAt,
      cancel: (now: number) => {
        this.activeScheduledVoices[trackId].delete(snareHandle);
        if (now < time) {
          snareSum.gain.cancelScheduledValues(0);
          snareSum.gain.setValueAtTime(0, now);
          bodyGain.gain.cancelScheduledValues(0);
          bodyGain.gain.setValueAtTime(0, now);
          if (snareNoiseGainRef) {
            snareNoiseGainRef.gain.cancelScheduledValues(0);
            snareNoiseGainRef.gain.setValueAtTime(0, now);
          }
          const safeStop = time + 0.001;
          this.safeStopNode(carrier, safeStop);
          this.safeStopNode(snareModulator, safeStop);
          this.safeStopNode(snareNoiseRef, safeStop);
          cleanupSnareAll();
        } else {
          this.cancelAndHold(snareSum.gain, now);
          snareSum.gain.setTargetAtTime(0.00001, now, 0.004);
          this.cancelAndHold(bodyGain.gain, now);
          bodyGain.gain.setTargetAtTime(0.00001, now, 0.004);
          if (snareNoiseGainRef) {
            this.cancelAndHold(snareNoiseGainRef.gain, now);
            snareNoiseGainRef.gain.setTargetAtTime(0.00001, now, 0.004);
          }
          const safeStop = now + 0.02;
          this.safeStopNode(carrier, safeStop);
          this.safeStopNode(snareModulator, safeStop);
          this.safeStopNode(snareNoiseRef, safeStop);
          setTimeout(cleanupSnareAll, 45);
        }
      },
    };
    this.registerScheduledVoice(trackId, snareHandle, ctx.currentTime);

    carrier.onended = () => {
      carrier.onended = null;
      bodyEnded = true;
      this.disconnectAll(bodyNodesToClean);
      releaseSharedSnare();
    };
    carrier.start(time);
    carrier.stop(time + carrierStopSec);
  }

  private triggerHiHat(
    ctx: AudioContext,
    trackId: TrackId,
    time: number,
    params: PartParams,
    instabOctaveShift: number = 0,
    chromaticMidiNote?: number
  ): void {
    const hihatOut = this.getTrackVoiceDestination(trackId);
    if (!hihatOut) return;

    const rawLevel = Number(params.level ?? 84);
    const level = Number.isFinite(rawLevel) ? Math.max(0, Math.min(1, rawLevel / 100)) : 0.84;
    if (level <= 0.001) return;

    const sr = ctx.sampleRate;
    const { freqScale } = computeOctaveFreqScale(Number(params.octave ?? 0), instabOctaveShift);
    const chromaticScale =
      chromaticMidiNote !== undefined && Number.isFinite(chromaticMidiNote)
        ? Math.pow(2, (chromaticMidiNote - 48) / 12)
        : 1.0;
    const combinedScale = freqScale * chromaticScale;

    this.updateTrackResonator(
      trackId,
      'hihat',
      params,
      time,
      chromaticMidiNote !== undefined && Number.isFinite(chromaticMidiNote)
        ? clampVoiceFrequencyHz(midiToFreq(chromaticMidiNote) * freqScale, sr, 40)
        : undefined,
      instabOctaveShift
    );

    const rawPitch = Number(params.pitch ?? 106);
    const pitchPercent = Number.isFinite(rawPitch) ? Math.max(50, Math.min(200, rawPitch)) : 106;
    const pitchScale = pitchPercent / 100;
    const effectivePlaybackRate = Math.max(0.125, Math.min(8.0, pitchScale * combinedScale));
    const rawMet = Number(params.metallic ?? 74);
    const metallicAmt = Number.isFinite(rawMet) ? Math.max(0, Math.min(1, rawMet / 100)) : 0.74;
    const rawCutoff = Number(params.cutoff ?? 7200);
    const cutoff = Number.isFinite(rawCutoff) ? Math.max(2200, Math.min(13000, rawCutoff)) : 7200;
    const rawRes = Number(params.resonance ?? 2.2);
    const resonance = Number.isFinite(rawRes) ? Math.max(0.7, Math.min(8.0, rawRes)) : 2.2;
    const rawDecay = Number(params.decay ?? 55);
    const baseDecaySec = Number.isFinite(rawDecay)
      ? Math.max(0.025, Math.min(0.62, rawDecay / 1000))
      : 0.055;
    const hatMode = (params.hatMode as HatMode) ?? 'closed';

    const decaySec =
      hatMode === 'closed'
        ? Math.min(0.14, Math.max(0.022, baseDecaySec * 0.85))
        : hatMode === 'open'
        ? Math.max(0.20, baseDecaySec * 1.55)
        : Math.max(0.13, baseDecaySec * 1.25);

    const filterTargets = computeHiHatFilterTargets({
      cutoffHz: cutoff,
      resonance,
      hatMode,
      metallicAmt,
      pitchPercent,
      octaveFreqScale: combinedScale,
      sampleRate: sr,
    });

    const effectiveHatDecaySec = Math.max(0.018, decaySec);

    const masterHatGain = ctx.createGain();
    const peakHatGain = Math.max(0.001, level * 0.78 * filterTargets.qGainComp);
    masterHatGain.gain.setValueAtTime(0, time);
    masterHatGain.gain.linearRampToValueAtTime(peakHatGain, time + 0.0022);
    if (hatMode === 'sizzle') {
      masterHatGain.gain.exponentialRampToValueAtTime(
        Math.max(0.001, peakHatGain * 0.28),
        time + effectiveHatDecaySec * 0.35
      );
      masterHatGain.gain.exponentialRampToValueAtTime(0.0008, time + effectiveHatDecaySec);
    } else {
      masterHatGain.gain.exponentialRampToValueAtTime(0.0008, time + effectiveHatDecaySec);
    }
    masterHatGain.gain.setTargetAtTime(0.00001, time + effectiveHatDecaySec, 0.005);

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(filterTargets.hpFreq, time);
    hp.Q.setValueAtTime(filterTargets.hpQ, time);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(filterTargets.bpFreq, time);
    bp.Q.setValueAtTime(filterTargets.bpQ, time);

    const nodesToClean: AudioNode[] = [hp, bp, masterHatGain];
    hp.connect(bp);
    bp.connect(masterHatGain);
    masterHatGain.connect(hihatOut);

    let cleanupSource: AudioBufferSourceNode | null = null;
    let metallicSrcRef: AudioBufferSourceNode | null = null;
    let noiseSrcRef: AudioBufferSourceNode | null = null;
    const stopAt = time + effectiveHatDecaySec + 0.036;

    if (metallicAmt > 0.01) {
      if (
        !this.metallicHatBufferLow ||
        !this.metallicHatBufferHigh ||
        !this.metallicHatBufferUltra
      ) {
        this.initMetallicHatBank(ctx);
      }
      const baseBuffer =
        effectivePlaybackRate > 2.0
          ? this.metallicHatBufferUltra
          : effectivePlaybackRate > 1.25
          ? this.metallicHatBufferHigh
          : this.metallicHatBufferLow;
      if (baseBuffer) {
        const metallicSrc = ctx.createBufferSource();
        metallicSrc.buffer = baseBuffer;
        metallicSrc.playbackRate.setValueAtTime(effectivePlaybackRate, time);
        metallicSrc.loop = true;

        const clusterGain = ctx.createGain();
        clusterGain.gain.setValueAtTime(filterTargets.metallicGain, time);

        metallicSrc.connect(clusterGain);
        clusterGain.connect(hp);
        nodesToClean.push(metallicSrc, clusterGain);
        metallicSrc.start(time);
        metallicSrc.stop(stopAt);
        cleanupSource = metallicSrc;
        metallicSrcRef = metallicSrc;
      }
    }

    if (this.noiseBuffer && filterTargets.noiseGain > 0.01) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      noise.loop = true;

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(filterTargets.noiseGain, time);

      noise.connect(noiseGain);
      noiseGain.connect(hp);
      nodesToClean.push(noise, noiseGain);
      noise.start(time, this.getRandomNoiseOffset());
      noise.stop(stopAt);
      cleanupSource = noise;
      noiseSrcRef = noise;
    }

    if (cleanupSource) {
      const endedSrc = cleanupSource;
      let hatCleaned = false;
      const cleanupHatAll = () => {
        if (hatCleaned) return;
        hatCleaned = true;
        endedSrc.onended = null;
        this.activeScheduledVoices[trackId].delete(hatHandle);
        this.disconnectAll(nodesToClean);
      };
      const hatHandle: ScheduledVoiceHandle = {
        startTime: time,
        stopAt,
        cancel: (now: number) => {
          this.activeScheduledVoices[trackId].delete(hatHandle);
          if (now < time) {
            masterHatGain.gain.cancelScheduledValues(0);
            masterHatGain.gain.setValueAtTime(0, now);
            const safeStop = time + 0.001;
            this.safeStopNode(metallicSrcRef, safeStop);
            this.safeStopNode(noiseSrcRef, safeStop);
            cleanupHatAll();
          } else {
            this.cancelAndHold(masterHatGain.gain, now);
            masterHatGain.gain.setTargetAtTime(0.00001, now, 0.004);
            const safeStop = now + 0.02;
            this.safeStopNode(metallicSrcRef, safeStop);
            this.safeStopNode(noiseSrcRef, safeStop);
            setTimeout(cleanupHatAll, 45);
          }
        },
      };
      this.registerScheduledVoice(trackId, hatHandle, ctx.currentTime);
      endedSrc.onended = cleanupHatAll;
    } else {
      this.disconnectAll(nodesToClean);
    }
  }

  private triggerFmSynth(
    ctx: AudioContext,
    trackId: TrackId,
    time: number,
    params: PartParams,
    stepMidiNote?: number,
    instabOctaveShift: number = 0,
    isChordVoice: boolean = false
  ): void {
    const fmOut = this.getTrackVoiceDestination(trackId);
    if (!fmOut) return;

    const sr = ctx.sampleRate;
    const nyquistCeilingHz = Math.max(8000, sr * 0.45);
    const { totalOctShift } = computeOctaveFreqScale(Number(params.octave ?? 0), instabOctaveShift);
    const rawRootMidi = Number(params.pitch ?? 48);
    const rootMidi = Number.isFinite(rawRootMidi) ? rawRootMidi : 48;
    const baseEffectiveMidi = resolveEffectiveFmMidi(stepMidiNote, rootMidi);
    const effectiveMidi = baseEffectiveMidi + totalOctShift * 12;
    const carrierFreq = clampVoiceFrequencyHz(midiToFreq(effectiveMidi), sr, 20);

    const rawRatio = Number(params.ratio ?? 2.0);
    const ratio = Number.isFinite(rawRatio) ? Math.max(0.25, Math.min(16, rawRatio)) : 2.0;
    const rawFmIndex = Number(params.fmIndex ?? 62);
    const fmIndex = Number.isFinite(rawFmIndex) ? Math.max(0, Math.min(2.0, rawFmIndex / 100)) : 0.62;
    const rawModEnv = Number(params.modEnv ?? 95);
    const modEnvSec = Number.isFinite(rawModEnv)
      ? Math.max(0.005, Math.min(2.0, rawModEnv / 1000))
      : 0.095;
    const rawFmDrive = Number(params.drive ?? 0);
    const fmDrive = Number.isFinite(rawFmDrive) ? Math.max(0, Math.min(100, rawFmDrive)) : 0;
    const rawDecay = Number(params.decay ?? 175);
    const decaySec = Number.isFinite(rawDecay)
      ? Math.max(0.02, Math.min(3.0, rawDecay / 1000))
      : 0.175;
    const rawLevel = Number(params.level ?? 86);
    const level = Number.isFinite(rawLevel) ? Math.max(0, Math.min(1.2, rawLevel / 100)) : 0.86;
    const carrierWave = (params.carrierWave as FmCarrierWave) ?? 'triangle';
    const modWave = (params.modWave as FmModWave) ?? 'sine';
    const glideOn = !isChordVoice && params.glideOn === 'on';
    const glideMs = clampGlideTimeMs(Number(params.glideTime ?? 35));
    const glideSec = glideOn ? glideMs / 1000 : 0;

    // True monophonic behavior (skipped for polyphonic CHORD arp voices so chords ring simultaneously)
    const prevVoice = isChordVoice ? undefined : this.activeFmVoices.get(trackId);
    const when =
      prevVoice && time >= prevVoice.startTime - 0.0005 && time < prevVoice.startTime + 0.004
        ? prevVoice.startTime + 0.004
        : time;

    let prevPitch = this.lastFmFreq.get(trackId) ?? carrierFreq;
    if (prevVoice && when < prevVoice.stopAt) {
      prevPitch = computeInstantaneousGlideFreq(
        prevVoice.startFreq,
        prevVoice.targetFreq,
        prevVoice.startTime,
        prevVoice.glideSec,
        when
      );
      this.chokeTrackMonoVoice(trackId, when);
    } else if (prevVoice) {
      this.activeFmVoices.delete(trackId);
    }

    const useGlide =
      glideOn && glideSec > 0.0005 && prevPitch > 0 && Math.abs(prevPitch - carrierFreq) > 0.01;
    const startFreq = clampVoiceFrequencyHz(useGlide ? prevPitch : carrierFreq, sr, 20);

    if (level <= 0.001) {
      this.lastFmFreq.set(trackId, carrierFreq);
      return;
    }

    this.updateTrackResonator(trackId, 'fmsynth', params, when, carrierFreq, instabOctaveShift);

    const isBrightWave =
      carrierWave === 'sawtooth' ||
      carrierWave === 'square' ||
      carrierWave === 'supersaw';

    const indexScale = (isBrightWave ? 4.2 : 6.5) * computeFmKeyScaleFactor(carrierFreq);
    const modWaveTrim = modWave === 'sawtooth' ? 0.68 : modWave === 'triangle' ? 0.88 : 1.0;
    const rawPeakDev = carrierFreq * fmIndex * indexScale * modWaveTrim;
    const peakDev = Number.isFinite(rawPeakDev)
      ? Math.max(0, Math.min(nyquistCeilingHz * 0.7, rawPeakDev))
      : 0;
    const hasModulation = peakDev >= 0.05;

    const nodesToClean: AudioNode[] = [];

    let modulator: OscillatorNode | null = null;
    let modGain: GainNode | null = null;
    if (hasModulation) {
      const startModFreq = clampVoiceFrequencyHz(startFreq * ratio, sr, 20);
      const targetModFreq = clampVoiceFrequencyHz(carrierFreq * ratio, sr, 20);
      modulator = ctx.createOscillator();
      modulator.type = modWave;
      modulator.frequency.setValueAtTime(startModFreq, when);
      if (useGlide && Number.isFinite(glideSec) && glideSec > 0.0005) {
        modulator.frequency.exponentialRampToValueAtTime(targetModFreq, when + glideSec);
      }

      const modDecayAt = when + Math.max(0.012, modEnvSec);
      modGain = ctx.createGain();
      modGain.gain.setValueAtTime(0.01, when);
      modGain.gain.linearRampToValueAtTime(Math.max(0.05, peakDev), when + 0.003);
      modGain.gain.exponentialRampToValueAtTime(Math.max(0.05, peakDev * 0.08), modDecayAt);
      modGain.gain.setTargetAtTime(0.0001, Math.max(modDecayAt, when + decaySec * 0.9), 0.005);
      modulator.connect(modGain);
      nodesToClean.push(modulator, modGain);
    }

    const waveGain = getFmCarrierGainCompensation(carrierWave);
    const driveTrim = fmDrive > 1 ? 1 / (1 + (fmDrive / 100) * 0.44) : 1;

    // 7ms de-click attack + boosted early output scaling (0.76 * preTrim 1.32) for strong mix presence
    const attackSec = 0.007;
    const chordTrim = isChordVoice ? 0.56 : 1.0;
    const peakAmp = Math.max(0.001, level * 0.76 * waveGain * driveTrim * chordTrim);
    const tailRampStart = when + Math.max(attackSec + 0.012, decaySec);

    const ampGain = ctx.createGain();
    ampGain.gain.setValueAtTime(0, when);
    ampGain.gain.linearRampToValueAtTime(peakAmp, when + attackSec);
    ampGain.gain.exponentialRampToValueAtTime(0.0008, tailRampStart);
    ampGain.gain.setTargetAtTime(0.00001, tailRampStart, 0.0045);
    nodesToClean.push(ampGain);

    const carriers: OscillatorNode[] = [];
    let lastNode: AudioNode;

    if (carrierWave === 'supersaw') {
      const unisonMix = ctx.createGain();
      unisonMix.gain.setValueAtTime(1 / Math.sqrt(SUPERSAW_DETUNE_CENTS.length), when);
      nodesToClean.push(unisonMix);
      for (const cents of SUPERSAW_DETUNE_CENTS) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(startFreq, when);
        if (useGlide) {
          osc.frequency.exponentialRampToValueAtTime(carrierFreq, when + glideSec);
        }
        osc.detune.setValueAtTime(cents, when);
        if (modGain) modGain.connect(osc.frequency);
        osc.connect(unisonMix);
        carriers.push(osc);
        nodesToClean.push(osc);
      }
      lastNode = unisonMix;
    } else {
      const carrier = ctx.createOscillator();
      carrier.type = carrierWave;
      carrier.frequency.setValueAtTime(startFreq, when);
      if (useGlide) {
        carrier.frequency.exponentialRampToValueAtTime(carrierFreq, when + glideSec);
      }
      if (modGain) modGain.connect(carrier.frequency);
      carriers.push(carrier);
      nodesToClean.push(carrier);
      lastNode = carrier;
    }

    if (isBrightWave) {
      const tameFilter = ctx.createBiquadFilter();
      tameFilter.type = 'lowpass';
      const maxFilterCeiling = Math.min(18000, ctx.sampleRate * 0.42);
      tameFilter.frequency.setValueAtTime(
        Math.min(maxFilterCeiling, Math.max(2200, carrierFreq * 6.0)),
        when
      );
      tameFilter.Q.setValueAtTime(0.65, when);
      lastNode.connect(tameFilter);
      nodesToClean.push(tameFilter);
      lastNode = tameFilter;
    }

    if (fmDrive > 1) {
      const fmShaper = ctx.createWaveShaper();
      fmShaper.oversample = computeAdaptiveOversampleMode(true);
      fmShaper.curve = this.getCachedMasterDistortionCurve(fmDrive, 'tape');
      lastNode.connect(fmShaper);
      nodesToClean.push(fmShaper);
      lastNode = fmShaper;
    }

    lastNode.connect(ampGain);
    ampGain.connect(fmOut);

    const stopAt = tailRampStart + 0.028;
    const leadCarrier = carriers.length > 0 ? carriers[0] : null;
    let fmCleaned = false;
    let chordHandle: ScheduledVoiceHandle | null = null;
    const cleanupFmAll = () => {
      if (fmCleaned) return;
      fmCleaned = true;
      if (leadCarrier) leadCarrier.onended = null;
      if (!isChordVoice && this.activeFmVoices.get(trackId)?.ampGain === ampGain) {
        this.activeFmVoices.delete(trackId);
      }
      if (chordHandle) {
        this.activeScheduledVoices[trackId].delete(chordHandle);
      }
      this.disconnectAll(nodesToClean);
    };
    if (leadCarrier) {
      leadCarrier.onended = cleanupFmAll;
    }
    if (isChordVoice) {
      chordHandle = {
        startTime: when,
        stopAt,
        cancel: (now: number) => {
          if (chordHandle) this.activeScheduledVoices[trackId].delete(chordHandle);
          if (now < when) {
            ampGain.gain.cancelScheduledValues(0);
            ampGain.gain.setValueAtTime(0, now);
            const safeStop = when + 0.001;
            for (const c of carriers) this.safeStopNode(c, safeStop);
            this.safeStopNode(modulator, safeStop);
            cleanupFmAll();
          } else {
            this.cancelAndHold(ampGain.gain, now);
            ampGain.gain.setTargetAtTime(0.00001, now, 0.004);
            const safeStop = now + 0.02;
            for (const c of carriers) this.safeStopNode(c, safeStop);
            this.safeStopNode(modulator, safeStop);
            setTimeout(cleanupFmAll, 45);
          }
        },
      };
      this.registerScheduledVoice(trackId, chordHandle, ctx.currentTime);
    }
    for (let i = 0; i < carriers.length; i++) {
      carriers[i].start(when);
      carriers[i].stop(stopAt);
    }
    if (modulator) {
      modulator.start(when);
      modulator.stop(stopAt);
    }

    this.lastFmFreq.set(trackId, carrierFreq);
    if (!isChordVoice) {
      this.activeFmVoices.set(trackId, {
        startTime: when,
        stopAt,
        startFreq,
        targetFreq: carrierFreq,
        glideSec: useGlide ? glideSec : 0,
        ampGain,
        carriers,
        modulator,
        cleanup: cleanupFmAll,
      });
    }
  }
}
