import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLoopSessionFolderName,
  buildLoopTakeFileName,
  buildStoreZip,
  clampLoopBars,
  computeCrc32,
  computeLoopProgress,
  computeLoopRecordingWindow,
  createLoopSessionMeta,
  encodeStereoWav,
  formatSessionDate,
  generateSessionCode4,
} from './loopRecorderLogic';

test('Loop Recorder session naming uses fixed date, fixed BPM, and 4 uppercase letters', () => {
  const fixedDate = new Date(2026, 10, 22, 14, 30, 0); // 2026-11-22 local
  assert.equal(formatSessionDate(fixedDate), '2026-11-22');

  let step = 0;
  const rng = () => {
    const vals = [0.0, 0.25, 0.5, 0.99];
    return vals[step++ % vals.length];
  };
  const code = generateSessionCode4(rng);
  assert.equal(code.length, 4);
  assert.match(code, /^[A-Z]{4}$/);

  const meta = createLoopSessionMeta({
    bpm: 138,
    date: fixedDate,
    sessionCode: code,
  });
  assert.equal(meta.folderName, `KAMI_2026-11-22_138BPM_${code}`);

  const normalizedFolder = buildLoopSessionFolderName({
    dateStr: '2026-11-22',
    bpm: 999,
    sessionCode: 'ab12',
  });
  assert.equal(normalizedFolder, 'KAMI_2026-11-22_333BPM_ABXX');

  const take1 = buildLoopTakeFileName({
    takeNumber: 1,
    dateStr: meta.dateStr,
    bpm: 138,
    bars: 4,
    sessionCode: meta.sessionCode,
  });
  assert.equal(take1, `01_2026-11-22_138BPM_4BAR_${code}.wav`);
});

test('Loop Recorder clock aligns recording start cleanly to next bar boundary when playing and bar 0 when stopped', () => {
  assert.equal(clampLoopBars(0), 1);
  assert.equal(clampLoopBars(128), 64);

  // When stopped, starts immediately at bar 0 (`barOriginSec`)
  const stoppedWin = computeLoopRecordingWindow({
    isPlaying: false,
    currentTimeSec: 1.0,
    barOriginSec: 1.05,
    bpm: 120,
    seqLength: 16,
    bars: 2,
    sampleRate: 48000,
  });
  assert.equal(stoppedWin.startBarIndex, 0);
  assert.equal(stoppedWin.barDurationSec, 2.0);
  assert.equal(stoppedWin.totalDurationSec, 4.0);
  assert.equal(stoppedWin.totalFrames, 192000);
  assert.equal(stoppedWin.endFrame - stoppedWin.startFrame, 192000);

  // When already playing mid-bar 1 (t = 2.6s, barOrigin = 0, barDur = 2.0 -> bar 1 is [2.0..4.0]),
  // recording arms and waits until exact start of bar 2 (t = 4.0s)
  const midBarWin = computeLoopRecordingWindow({
    isPlaying: true,
    currentTimeSec: 2.6,
    barOriginSec: 0,
    bpm: 120,
    seqLength: 16,
    bars: 4,
    sampleRate: 48000,
    minLeadSec: 0.045,
  });
  assert.equal(midBarWin.startBarIndex, 2);
  assert.equal(midBarWin.startTimeSec, 4.0);
  assert.equal(midBarWin.endTimeSec, 12.0);
  assert.equal(midBarWin.totalFrames, 8 * 48000);

  // When triggered very close to a bar boundary (< minLeadSec away), skip to following bar so downbeat is never clipped
  const edgeWin = computeLoopRecordingWindow({
    isPlaying: true,
    currentTimeSec: 3.98,
    barOriginSec: 0,
    bpm: 120,
    seqLength: 16,
    bars: 2,
    sampleRate: 48000,
    minLeadSec: 0.045,
  });
  assert.equal(edgeWin.startBarIndex, 3);
  assert.equal(edgeWin.startTimeSec, 6.0);

  // Custom global seqLength (e.g. 13 steps at 120 BPM -> bar = 1.625s)
  const oddLenWin = computeLoopRecordingWindow({
    isPlaying: true,
    currentTimeSec: 1.7,
    barOriginSec: 0,
    bpm: 120,
    seqLength: 13,
    bars: 2,
    sampleRate: 48000,
  });
  assert.equal(oddLenWin.barDurationSec, 1.625);
  assert.equal(oddLenWin.startBarIndex, 2);
  assert.equal(oddLenWin.startTimeSec, 3.25);
  assert.equal(oddLenWin.totalDurationSec, 3.25);
});

test('Loop progress tracks armed wait countdown and bar recording index accurately', () => {
  const armed = computeLoopProgress({
    phase: 'armed',
    currentTimeSec: 2.5,
    startTimeSec: 4.0,
    endTimeSec: 12.0,
    barDurationSec: 2.0,
    bars: 4,
  });
  assert.equal(armed.currentBar, 0);
  assert.equal(armed.waitRemainingSec, 1.5);

  const recBar2 = computeLoopProgress({
    phase: 'recording',
    currentTimeSec: 6.5,
    startTimeSec: 4.0,
    endTimeSec: 12.0,
    barDurationSec: 2.0,
    bars: 4,
  });
  assert.equal(recBar2.currentBar, 2);
  assert.equal(recBar2.waitRemainingSec, 0);
  assert.ok(Math.abs(recBar2.progressPercent - 31.25) < 0.01);
});

test('encodeStereoWav writes valid PCM 16-bit RIFF WAVE header and exact sample frames', () => {
  const left = new Float32Array([0, 0.5, -0.5, 1.0]);
  const right = new Float32Array([0, -0.25, 0.25, -1.0]);
  const wav = encodeStereoWav(left, right, 44100);
  assert.equal(wav.length, 44 + 4 * 4);

  const text = (start: number, len: number) =>
    String.fromCharCode(...wav.slice(start, start + len));
  assert.equal(text(0, 4), 'RIFF');
  assert.equal(text(8, 4), 'WAVE');
  assert.equal(text(12, 4), 'fmt ');
  assert.equal(text(36, 4), 'data');

  const view = new DataView(wav.buffer);
  assert.equal(view.getUint32(24, true), 44100);
  assert.equal(view.getUint16(22, true), 2);
  assert.equal(view.getUint32(40, true), 16);
  // Check clamped max positive and min negative samples at frame 3
  assert.equal(view.getInt16(44 + 12, true), 0x7fff);
  assert.equal(view.getInt16(44 + 14, true), -0x8000);
});

test('buildStoreZip packages takes inside the named session folder with valid PKZIP structure and CRC32', () => {
  assert.equal(computeCrc32(new TextEncoder().encode('123456789')), 0xcbf43926);

  const dummyWav = new Uint8Array([1, 2, 3, 4, 5]);
  const zip = buildStoreZip('KAMI_2026-11-22_120BPM_ABCD', [
    { fileName: '01_test.wav', data: dummyWav, modifiedAt: new Date(2026, 10, 22, 12, 0, 0) },
  ]);

  const view = new DataView(zip.buffer);
  // Local file header signature
  assert.equal(view.getUint32(0, true), 0x04034b50);
  const pathStr = new TextDecoder().decode(zip.slice(30, 30 + view.getUint16(26, true)));
  assert.equal(pathStr, 'KAMI_2026-11-22_120BPM_ABCD/01_test.wav');

  // End of central directory signature at tail (-22 bytes)
  assert.equal(view.getUint32(zip.length - 22, true), 0x06054b50);
  assert.equal(view.getUint16(zip.length - 12, true), 1);
});
