import { bpmToBarDurationSec, clampBpm, clampPartStepCount } from './sequencerLogic';
import { STEP_COUNT } from './synthConfig';

export const MIN_LOOP_BARS = 1;
export const MAX_LOOP_BARS = 64;
export const DEFAULT_LOOP_BARS = 4;

export type LoopRecorderPhase = 'idle' | 'armed' | 'recording';

export interface LoopRecordingWindow {
  startBarIndex: number;
  startTimeSec: number;
  endTimeSec: number;
  barDurationSec: number;
  totalDurationSec: number;
  startFrame: number;
  endFrame: number;
  totalFrames: number;
}

export interface LoopSessionMeta {
  sessionCode: string;
  dateStr: string;
  fixedBpm: number;
  folderName: string;
}

export interface LoopTakeExportEntry {
  fileName: string;
  data: Uint8Array;
  modifiedAt?: Date;
}

export function clampLoopBars(bars: number): number {
  if (!Number.isFinite(bars)) return DEFAULT_LOOP_BARS;
  return Math.max(MIN_LOOP_BARS, Math.min(MAX_LOOP_BARS, Math.round(bars)));
}

const SESSION_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function generateSessionCode4(rng: () => number = Math.random): string {
  let out = '';
  for (let i = 0; i < 4; i++) {
    const idx = Math.floor(rng() * SESSION_LETTERS.length) % SESSION_LETTERS.length;
    out += SESSION_LETTERS[idx];
  }
  return out;
}

export function formatSessionDate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function buildLoopSessionFolderName(options: {
  dateStr: string;
  bpm: number;
  sessionCode: string;
}): string {
  const safeDate = options.dateStr.replace(/[^0-9-]/g, '') || '0000-00-00';
  const safeBpm = clampBpm(options.bpm);
  const safeCode = options.sessionCode
    .toUpperCase()
    .replace(/[^A-Z]/g, 'X')
    .padEnd(4, 'X')
    .slice(0, 4);
  return `KAMI_${safeDate}_${safeBpm}BPM_${safeCode}`;
}

export function createLoopSessionMeta(options: {
  bpm: number;
  date?: Date;
  sessionCode?: string;
  rng?: () => number;
}): LoopSessionMeta {
  const dateStr = formatSessionDate(options.date ?? new Date());
  const fixedBpm = clampBpm(options.bpm);
  const sessionCode = options.sessionCode ?? generateSessionCode4(options.rng);
  const folderName = buildLoopSessionFolderName({
    dateStr,
    bpm: fixedBpm,
    sessionCode,
  });
  return {
    sessionCode,
    dateStr,
    fixedBpm,
    folderName,
  };
}

export function buildLoopTakeFileName(options: {
  takeNumber: number;
  dateStr: string;
  bpm: number;
  bars: number;
  sessionCode: string;
}): string {
  const takeIdx = String(Math.max(1, Math.round(options.takeNumber))).padStart(2, '0');
  const safeDate = options.dateStr.replace(/[^0-9-]/g, '') || '0000-00-00';
  const safeBpm = clampBpm(options.bpm);
  const safeBars = clampLoopBars(options.bars);
  const safeCode = options.sessionCode
    .toUpperCase()
    .replace(/[^A-Z]/g, 'X')
    .padEnd(4, 'X')
    .slice(0, 4);
  return `${takeIdx}_${safeDate}_${safeBpm}BPM_${safeBars}BAR_${safeCode}.wav`;
}

/**
 * Computes exact sample-aligned loop recording window anchored to bar boundaries.
 * - If not playing yet, starts immediately at bar 0 (`barOriginSec`).
 * - If already playing, arms and starts cleanly on the beginning of the next bar
 *   with at least `minLeadSec` of audio-thread scheduling cushion.
 */
export function computeLoopRecordingWindow(options: {
  isPlaying: boolean;
  currentTimeSec: number;
  barOriginSec: number;
  bpm: number;
  seqLength?: number;
  bars: number;
  sampleRate: number;
  minLeadSec?: number;
}): LoopRecordingWindow {
  const safeRate = Math.max(8000, Math.round(options.sampleRate));
  const safeBars = clampLoopBars(options.bars);
  const safeSeqLen = clampPartStepCount(options.seqLength ?? STEP_COUNT);
  const barDurationSec = bpmToBarDurationSec(options.bpm, safeSeqLen);
  const totalDurationSec = safeBars * barDurationSec;
  const minLeadSec = Math.max(0.01, options.minLeadSec ?? 0.045);

  let startBarIndex = 0;
  if (options.isPlaying) {
    const targetMinSec = options.currentTimeSec + minLeadSec;
    const rawBarFloat = (targetMinSec - options.barOriginSec) / barDurationSec;
    startBarIndex = Math.max(0, Math.ceil(rawBarFloat - 1e-9));
  }

  const startTimeSec = options.barOriginSec + startBarIndex * barDurationSec;
  const startFrame = Math.max(0, Math.round(startTimeSec * safeRate));
  const totalFrames = Math.max(1, Math.round(totalDurationSec * safeRate));
  const endFrame = startFrame + totalFrames;
  const endTimeSec = endFrame / safeRate;

  return {
    startBarIndex,
    startTimeSec,
    endTimeSec,
    barDurationSec,
    totalDurationSec,
    startFrame,
    endFrame,
    totalFrames,
  };
}

export function computeLoopProgress(options: {
  phase: LoopRecorderPhase;
  currentTimeSec: number;
  startTimeSec: number;
  endTimeSec: number;
  barDurationSec: number;
  bars: number;
}): {
  currentBar: number;
  totalBars: number;
  progressPercent: number;
  waitRemainingSec: number;
} {
  const totalBars = clampLoopBars(options.bars);
  if (options.phase === 'idle') {
    return {
      currentBar: 0,
      totalBars,
      progressPercent: 0,
      waitRemainingSec: 0,
    };
  }
  const safeBarDur = Math.max(0.05, options.barDurationSec);
  if (options.currentTimeSec < options.startTimeSec) {
    return {
      currentBar: 0,
      totalBars,
      progressPercent: 0,
      waitRemainingSec: Math.max(0, options.startTimeSec - options.currentTimeSec),
    };
  }
  const elapsed = options.currentTimeSec - options.startTimeSec;
  const totalDur = Math.max(0.05, options.endTimeSec - options.startTimeSec);
  const progressPercent = Math.max(0, Math.min(100, (elapsed / totalDur) * 100));
  const currentBar = Math.min(totalBars, Math.max(1, Math.floor(elapsed / safeBarDur) + 1));
  return {
    currentBar,
    totalBars,
    progressPercent,
    waitRemainingSec: 0,
  };
}

/**
 * Encodes stereo Float32 [-1..1] audio buffers into a standard 16-bit PCM WAV byte array.
 */
export function encodeStereoWav(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number
): Uint8Array {
  const numFrames = Math.min(left.length, right.length);
  const safeRate = Math.max(8000, Math.round(sampleRate));
  const numChannels = 2;
  const bitsPerSample = 16;
  const blockAlign = numChannels * (bitsPerSample / 8);
  const byteRate = safeRate * blockAlign;
  const dataSize = numFrames * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  // RIFF chunk descriptor
  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, 'WAVE');

  // fmt sub-chunk
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM header size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, safeRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);

  // data sub-chunk
  writeAscii(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    view.setInt16(offset, l < 0 ? Math.round(l * 0x8000) : Math.round(l * 0x7fff), true);
    view.setInt16(offset + 2, r < 0 ? Math.round(r * 0x8000) : Math.round(r * 0x7fff), true);
    offset += 4;
  }

  return new Uint8Array(buffer);
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function computeCrc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC32_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dateToDosTimeDate(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, Math.min(2107, date.getFullYear()));
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);

  const dosTime = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
  return { dosTime, dosDate };
}

/**
 * Builds an uncompressed (STORE) PKZIP archive placing every file inside `<folderName>/`.
 * Zero dependencies, fast for WAV audio, and extracts directly as the named session folder.
 */
export function buildStoreZip(
  folderName: string,
  entries: readonly LoopTakeExportEntry[]
): Uint8Array {
  const encoder = new TextEncoder();
  const cleanFolder = folderName.replace(/[/\\]+/g, '_').replace(/^_+|_+$/g, '') || 'KAMI_SESSION';

  interface PreparedEntry {
    pathBytes: Uint8Array;
    data: Uint8Array;
    crc: number;
    dosTime: number;
    dosDate: number;
    localHeaderOffset: number;
  }

  const prepared: PreparedEntry[] = [];
  let localSectionSize = 0;
  let centralDirSize = 0;

  for (const entry of entries) {
    const cleanFile = entry.fileName.replace(/[/\\]+/g, '_');
    const pathBytes = encoder.encode(`${cleanFolder}/${cleanFile}`);
    const crc = computeCrc32(entry.data);
    const { dosTime, dosDate } = dateToDosTimeDate(entry.modifiedAt ?? new Date());

    prepared.push({
      pathBytes,
      data: entry.data,
      crc,
      dosTime,
      dosDate,
      localHeaderOffset: localSectionSize,
    });

    localSectionSize += 30 + pathBytes.length + entry.data.length;
    centralDirSize += 46 + pathBytes.length;
  }

  const totalSize = localSectionSize + centralDirSize + 22;
  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);

  let cursor = 0;

  // Local file headers + file payloads
  for (const item of prepared) {
    view.setUint32(cursor, 0x04034b50, true);
    view.setUint16(cursor + 4, 20, true); // version needed
    view.setUint16(cursor + 6, 0x0800, true); // UTF-8 flag
    view.setUint16(cursor + 8, 0, true); // compression: 0 (STORE)
    view.setUint16(cursor + 10, item.dosTime, true);
    view.setUint16(cursor + 12, item.dosDate, true);
    view.setUint32(cursor + 14, item.crc, true);
    view.setUint32(cursor + 18, item.data.length, true);
    view.setUint32(cursor + 22, item.data.length, true);
    view.setUint16(cursor + 26, item.pathBytes.length, true);
    view.setUint16(cursor + 28, 0, true); // extra length
    out.set(item.pathBytes, cursor + 30);
    out.set(item.data, cursor + 30 + item.pathBytes.length);
    cursor += 30 + item.pathBytes.length + item.data.length;
  }

  const centralDirOffset = cursor;

  // Central directory headers
  for (const item of prepared) {
    view.setUint32(cursor, 0x02014b50, true);
    view.setUint16(cursor + 4, 20, true); // version made by
    view.setUint16(cursor + 6, 20, true); // version needed
    view.setUint16(cursor + 8, 0x0800, true); // UTF-8 flag
    view.setUint16(cursor + 10, 0, true); // STORE
    view.setUint16(cursor + 12, item.dosTime, true);
    view.setUint16(cursor + 14, item.dosDate, true);
    view.setUint32(cursor + 16, item.crc, true);
    view.setUint32(cursor + 20, item.data.length, true);
    view.setUint32(cursor + 24, item.data.length, true);
    view.setUint16(cursor + 28, item.pathBytes.length, true);
    view.setUint16(cursor + 30, 0, true);
    view.setUint16(cursor + 32, 0, true);
    view.setUint16(cursor + 34, 0, true);
    view.setUint16(cursor + 36, 0, true);
    view.setUint32(cursor + 38, 0, true);
    view.setUint32(cursor + 42, item.localHeaderOffset, true);
    out.set(item.pathBytes, cursor + 46);
    cursor += 46 + item.pathBytes.length;
  }

  // End of central directory record
  view.setUint32(cursor, 0x06054b50, true);
  view.setUint16(cursor + 4, 0, true);
  view.setUint16(cursor + 6, 0, true);
  view.setUint16(cursor + 8, prepared.length, true);
  view.setUint16(cursor + 10, prepared.length, true);
  view.setUint32(cursor + 12, centralDirSize, true);
  view.setUint32(cursor + 16, centralDirOffset, true);
  view.setUint16(cursor + 20, 0, true);

  return out;
}
