import React, { useEffect, useRef, useState } from 'react';
import {
  Archive,
  Circle,
  Download,
  FolderOpen,
  Minus,
  Play,
  Plus,
  RefreshCw,
  Square,
  Trash2,
} from 'lucide-react';
import {
  clampLoopBars,
  LoopRecorderPhase,
  LoopSessionMeta,
  MAX_LOOP_BARS,
  MIN_LOOP_BARS,
} from '../audio/loopRecorderLogic';

export interface RecordedLoopTake {
  id: string;
  fileName: string;
  bpm: number;
  bars: number;
  durationSec: number;
  wavBytes: Uint8Array;
  wavUrl: string;
  savedToFolder: boolean;
  createdAt: Date;
}

interface LoopRecorderBarProps {
  phase: LoopRecorderPhase;
  bars: number;
  waitNextBar: boolean;
  progress: {
    currentBar: number;
    totalBars: number;
    progressPercent: number;
    waitRemainingSec: number;
  };
  sessionMeta: LoopSessionMeta;
  linkedFolderName: string | null;
  directoryPickerSupported: boolean;
  autoDownload: boolean;
  takes: RecordedLoopTake[];
  statusNotice: string | null;
  onToggleLoopRecord: () => void;
  onChangeBars: (bars: number | ((prev: number) => number)) => void;
  onToggleWaitNextBar: () => void;
  onPickDirectory: () => void;
  onNewSession: () => void;
  onToggleAutoDownload: () => void;
  onDownloadTake: (takeId: string) => void;
  onDownloadSessionZip: () => void;
  onDeleteTake: (takeId: string) => void;
  variant?: 'bar' | 'mobile-card';
}

export const LoopRecorderBar: React.FC<LoopRecorderBarProps> = React.memo(({
  phase,
  bars,
  waitNextBar,
  progress,
  sessionMeta,
  linkedFolderName,
  directoryPickerSupported,
  autoDownload,
  takes,
  statusNotice,
  onToggleLoopRecord,
  onChangeBars,
  onToggleWaitNextBar,
  onPickDirectory,
  onNewSession,
  onToggleAutoDownload,
  onDownloadTake,
  onDownloadSessionZip,
  onDeleteTake,
  variant = 'bar',
}) => {
  const [barsDraft, setBarsDraft] = useState(String(bars));
  const [barsFocused, setBarsFocused] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [previewTakeId, setPreviewTakeId] = useState<string | null>(null);
  const audioPreviewRef = useRef<HTMLAudioElement | null>(null);
  const drawerContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!barsFocused) {
      setBarsDraft(String(bars));
    }
  }, [bars, barsFocused]);

  useEffect(() => {
    if (previewTakeId && !takes.some((t) => t.id === previewTakeId)) {
      if (audioPreviewRef.current) {
        audioPreviewRef.current.pause();
        audioPreviewRef.current = null;
      }
      setPreviewTakeId(null);
    }
  }, [previewTakeId, takes]);

  useEffect(() => {
    return () => {
      if (audioPreviewRef.current) {
        audioPreviewRef.current.pause();
        audioPreviewRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;
    const onOutside = (e: PointerEvent) => {
      if (
        drawerContainerRef.current &&
        !drawerContainerRef.current.contains(e.target as Node)
      ) {
        setDrawerOpen(false);
      }
    };
    window.addEventListener('pointerdown', onOutside);
    return () => window.removeEventListener('pointerdown', onOutside);
  }, [drawerOpen]);

  const commitBarsDraft = (raw: string) => {
    const parsed = parseInt(raw, 10);
    if (Number.isFinite(parsed)) {
      const clamped = clampLoopBars(parsed);
      onChangeBars(clamped);
      setBarsDraft(String(clamped));
    } else {
      setBarsDraft(String(bars));
    }
  };

  const handleTogglePreview = (take: RecordedLoopTake) => {
    if (previewTakeId === take.id && audioPreviewRef.current) {
      audioPreviewRef.current.pause();
      audioPreviewRef.current.currentTime = 0;
      setPreviewTakeId(null);
      return;
    }
    if (audioPreviewRef.current) {
      audioPreviewRef.current.pause();
    }
    const audio = new Audio(take.wavUrl);
    audio.loop = true;
    audioPreviewRef.current = audio;
    setPreviewTakeId(take.id);
    void audio.play().catch(() => {
      setPreviewTakeId(null);
    });
  };

  const isLocked = phase !== 'idle';
  const isMobileCard = variant === 'mobile-card';

  return (
    <div
      ref={drawerContainerRef}
      data-testid={isMobileCard ? 'mobile-loop-recorder-card' : 'loop-recorder-bar'}
      data-loop-phase={phase}
      aria-label="Loop Recorder Utility"
      className={
        isMobileCard
          ? 'md:hidden relative w-full flex-[1_1_auto] min-h-fit max-h-[156px] temple-window flex flex-col'
          : 'relative w-full border-t border-[#2C354A] bg-[#0E121D] px-2 py-[2px] [@media(min-height:730px)]:py-[3px] flex flex-wrap lg:flex-nowrap items-center justify-between gap-1'
      }
    >
      {isMobileCard && (
        <div className="temple-titlebar-blue px-2 py-[2px] flex items-center justify-between gap-1.5 shrink-0">
          <span className="font-mono-tabular text-[10px] font-bold uppercase tracking-wider text-[#F1F5F9] whitespace-nowrap flex items-center gap-1.5">
            <span
              className={`inline-block w-2 h-2 rounded-[1px] shrink-0 ${
                phase === 'recording' || phase === 'armed'
                  ? 'bg-[#EF4444]'
                  : 'bg-[#10B981]'
              }`}
              aria-hidden="true"
            />
            <span>LOOP RECORD</span>
          </span>
          <span
            className={`text-[9px] font-mono-tabular font-bold uppercase whitespace-nowrap ${
              phase === 'recording'
                ? 'text-[#FF6B00]'
                : phase === 'armed'
                ? 'text-[#FF8533]'
                : 'text-[#10B981]'
            }`}
          >
            {phase === 'armed'
              ? `WAIT ${progress.waitRemainingSec.toFixed(1)}s`
              : phase === 'recording'
              ? `REC ${progress.currentBar}/${progress.totalBars} (${Math.round(progress.progressPercent)}%)`
              : statusNotice ?? 'READY'}
          </span>
        </div>
      )}

      <div
        className={
          isMobileCard
            ? 'px-2 py-1.5 flex-1 flex flex-col justify-evenly gap-1'
            : 'contents'
        }
      >
      {/* Left: Title + Bars Input + Sync Mode + Primary LOOP REC Trigger + Live Meter */}
      <div className={`flex items-center gap-1.5 ${isMobileCard ? 'justify-between' : 'flex-wrap sm:flex-nowrap'} max-w-full`}>
        {!isMobileCard && (
          <div className="flex items-center gap-1 shrink-0">
            <span
              className={`w-2 h-2 rounded-[1px] shrink-0 ${
                phase === 'recording' || phase === 'armed'
                  ? 'bg-[#EF4444]'
                  : 'bg-[#10B981]'
              }`}
              aria-hidden="true"
            />
            <span className="text-[9.5px] font-mono-tabular font-bold uppercase tracking-wider text-[#94A3B8] whitespace-nowrap">
              Loop Rec
            </span>
          </div>
        )}

        {/* Bar Count Stepper / Numeric Input (1..64) */}
        <div
          className={`flex items-center ${
            isMobileCard ? 'h-[36px]' : 'h-[22px] [@media(min-height:730px)]:h-[26px]'
          } bg-[#080A10] border border-[#2C354A] rounded-[2px] overflow-hidden shrink-0`}
          title="Number of bars to record cleanly from bar start to bar end (1–64)"
        >
          <span className="px-1.5 text-[9px] font-mono-tabular font-bold uppercase text-[#94A3B8] border-r border-[#2C354A]">
            Bars
          </span>
          <button
            type="button"
            disabled={isLocked || bars <= MIN_LOOP_BARS}
            onClick={() => onChangeBars((prev) => clampLoopBars(prev - 1))}
            aria-label="Decrease loop record bars"
            data-testid="loop-bars-dec"
            className="w-5 h-full bg-[#171a27] hover:bg-[#1e2233] disabled:opacity-35 text-[#d8dde8] border-r border-[#222638] flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
          >
            <Minus className="w-3 h-3" />
          </button>
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            disabled={isLocked}
            value={barsFocused ? barsDraft : String(bars)}
            aria-label="Loop record bar count"
            data-testid="loop-bars-input"
            onFocus={(e) => {
              setBarsFocused(true);
              setBarsDraft(String(bars));
              e.currentTarget.select();
            }}
            onChange={(e) => {
              const digits = e.target.value.replace(/[^0-9]/g, '').slice(0, 2);
              setBarsDraft(digits);
              if (digits.length > 0) {
                const parsed = parseInt(digits, 10);
                if (parsed >= MIN_LOOP_BARS && parsed <= MAX_LOOP_BARS) {
                  onChangeBars(parsed);
                }
              }
            }}
            onBlur={() => {
              setBarsFocused(false);
              commitBarsDraft(barsDraft);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                const next = clampLoopBars(bars + 1);
                onChangeBars(next);
                setBarsDraft(String(next));
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                const next = clampLoopBars(bars - 1);
                onChangeBars(next);
                setBarsDraft(String(next));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                commitBarsDraft(barsDraft);
                e.currentTarget.blur();
              } else if (e.key === 'Escape') {
                setBarsDraft(String(bars));
                e.currentTarget.blur();
              }
            }}
            className="w-6 h-full bg-transparent text-center font-mono-tabular text-[10.5px] font-extrabold text-[#d8dde8] focus:outline-none focus:bg-[#171a27] disabled:opacity-65"
          />
          <button
            type="button"
            disabled={isLocked || bars >= MAX_LOOP_BARS}
            onClick={() => onChangeBars((prev) => clampLoopBars(prev + 1))}
            aria-label="Increase loop record bars"
            data-testid="loop-bars-inc"
            className="w-5 h-full bg-[#171a27] hover:bg-[#1e2233] disabled:opacity-35 text-[#d8dde8] border-l border-[#222638] flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
          >
            <Plus className="w-3 h-3" />
          </button>
        </div>

        {/* Bar-Boundary Sync Toggle */}
        <button
          type="button"
          disabled={isLocked}
          onClick={onToggleWaitNextBar}
          aria-pressed={waitNextBar}
          data-testid="loop-sync-toggle"
          title={
            waitNextBar
              ? 'Bar Sync ON: Waits for the beginning of the next loop bar before recording'
              : 'Bar Sync OFF: Starts capturing immediately for the exact bar duration'
          }
          className={`temple-bevel-btn ${
            isMobileCard ? 'h-[36px] px-2.5 text-[10px]' : 'h-[22px] [@media(min-height:730px)]:h-[26px] px-2 text-[9.5px]'
          } rounded-[2px] border font-mono-tabular font-bold uppercase cursor-pointer whitespace-nowrap disabled:opacity-55 disabled:cursor-not-allowed ${
            waitNextBar
              ? 'bg-[#00D2FF] text-[#080A10] border-[#33DDFF]'
              : 'bg-[#161B29] text-[#C084FC] border-[#A855F7]'
          }`}
        >
          {waitNextBar ? 'Next Bar' : 'Instant'}
        </button>

        {/* Primary LOOP REC Trigger */}
        <button
          type="button"
          onClick={onToggleLoopRecord}
          aria-pressed={phase !== 'idle'}
          aria-label={
            phase === 'idle'
              ? `Record ${bars} bar loop`
              : phase === 'armed'
              ? 'Cancel armed loop recording'
              : 'Stop loop recording'
          }
          data-testid="loop-rec-btn"
          className={`temple-bevel-btn ${
            isMobileCard
              ? 'h-[36px] flex-1 min-w-[104px] px-3 text-[10.5px]'
              : 'h-[22px] [@media(min-height:730px)]:h-[26px] min-w-[94px] sm:min-w-[100px] px-2.5 text-[9.5px]'
          } rounded-[2px] border font-mono-tabular font-bold uppercase flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
            phase === 'recording' || phase === 'armed'
              ? 'led-red-armed'
              : 'bg-[#161B29] hover:bg-[#22293A] text-[#F1F5F9] border-[#2C354A]'
          }`}
        >
          {phase === 'recording' ? (
            <>
              <Square className="w-2.5 h-2.5 fill-current" />
              <span>
                REC {progress.currentBar}/{progress.totalBars}
              </span>
            </>
          ) : phase === 'armed' ? (
            <>
              <Circle className="w-2.5 h-2.5 fill-current" />
              <span>WAIT BAR</span>
            </>
          ) : (
            <>
              <Circle className="w-2.5 h-2.5 fill-current text-[#EF4444]" />
              <span>LOOP REC</span>
            </>
          )}
        </button>

        {/* Compact Progress Meter */}
        <div
          className="hidden sm:flex items-center gap-1 win95-sunken h-[22px] [@media(min-height:730px)]:h-[26px] px-1.5 min-w-[92px]"
          data-testid="loop-progress-readout"
        >
          <div className="w-11 h-2 rounded-[1px] bg-[#080A10] border border-[#2C354A] overflow-hidden shrink-0">
            <div
              className={`h-full rounded-none ${
                phase === 'recording'
                  ? 'bg-[#EF4444]'
                  : phase === 'armed'
                  ? 'bg-[#F87171]'
                  : 'bg-[#10B981]'
              }`}
              style={{
                width:
                  phase === 'armed'
                    ? '100%'
                    : phase === 'recording'
                    ? `${Math.round(progress.progressPercent)}%`
                    : '0%',
              }}
            />
          </div>
          <span
            className={`text-[9px] font-mono-tabular font-bold whitespace-nowrap ${
              phase === 'recording'
                ? 'text-[#FF6B00]'
                : phase === 'armed'
                ? 'text-[#FF8533]'
                : 'text-[#10B981]'
            }`}
          >
            {phase === 'armed'
              ? `${progress.waitRemainingSec.toFixed(1)}s`
              : phase === 'recording'
              ? `${Math.round(progress.progressPercent)}%`
              : statusNotice ?? 'READY'}
          </span>
        </div>
      </div>

      {isMobileCard && (
        <div
          className="w-full h-2 rounded-[1px] bg-[#06080E] border border-[#232B3E] overflow-hidden"
          aria-hidden="true"
        >
          <div
            className={`h-full transition-all duration-100 ${
              phase === 'recording'
                ? 'bg-[#EF4444]'
                : phase === 'armed'
                ? 'bg-[#F87171]'
                : 'bg-[#10B981]/40'
            }`}
            style={{
              width:
                phase === 'armed'
                  ? '100%'
                  : phase === 'recording'
                  ? `${Math.round(progress.progressPercent)}%`
                  : '0%',
            }}
          />
        </div>
      )}

      {/* Right: Session Folder Badge + New Session + Folder Link + Auto DL + ZIP + Takes Drawer */}
      <div
        className={`flex items-center gap-1 ${
          isMobileCard ? 'flex-nowrap w-full min-w-0' : 'flex-wrap sm:flex-nowrap max-w-full'
        }`}
      >
        {/* Session Folder Name Badge */}
        <div
          className={`win95-sunken ${
            isMobileCard
              ? 'h-[30px] px-1.5 flex-1 min-w-0'
              : 'h-[22px] [@media(min-height:730px)]:h-[26px] px-2 max-w-[220px]'
          } flex items-center gap-1`}
          title={`Session folder: ${sessionMeta.folderName} (Date ${sessionMeta.dateStr}, Fixed ${sessionMeta.fixedBpm} BPM, 4-letter ID ${sessionMeta.sessionCode})`}
        >
          <span
            className={`${isMobileCard ? 'text-[8.5px]' : 'text-[9.5px]'} font-mono-tabular font-extrabold text-[#d8dde8] truncate`}
            data-testid="loop-session-folder"
          >
            {sessionMeta.folderName}
          </span>
          <button
            type="button"
            disabled={isLocked}
            onClick={onNewSession}
            aria-label="Start new loop recording session folder"
            data-testid="loop-new-session-btn"
            title="Start a new session folder with fresh 4-letter ID & current BPM"
            className="text-[#8a93ad] hover:text-[#22d3ee] disabled:opacity-40 cursor-pointer shrink-0 p-0.5"
          >
            <RefreshCw className="w-3 h-3" />
          </button>
        </div>

        {/* Link Local Folder */}
        <button
          type="button"
          onClick={onPickDirectory}
          aria-label={
            linkedFolderName
              ? `Change target folder (${linkedFolderName})`
              : 'Pick local downloads folder for session subfolder'
          }
          data-testid="loop-pick-dir-btn"
          title={
            linkedFolderName
              ? `Saving loops into ${linkedFolderName}/${sessionMeta.folderName}/ (click to change)`
              : directoryPickerSupported
              ? 'Choose Downloads (or any local folder) to auto-create the named session folder & write WAVs directly'
              : 'Direct folder creation requires top-level Desktop Chromium; use ZIP or Auto DL here'
          }
          className={`temple-bevel-btn ${
            isMobileCard
              ? 'h-[30px] px-2 text-[9px] shrink-0'
              : 'h-[22px] [@media(min-height:730px)]:h-[26px] px-2 text-[9.5px]'
          } rounded-[2px] border font-mono-tabular font-bold uppercase flex items-center gap-1 cursor-pointer whitespace-nowrap ${
            linkedFolderName
              ? 'bg-[#00D2FF] text-[#080A10] border-[#33DDFF]'
              : 'bg-[#161B29] hover:bg-[#22293A] text-[#F1F5F9] border-[#2C354A]'
          }`}
        >
          <FolderOpen className="w-3 h-3 shrink-0" />
          <span className="max-w-[54px] sm:max-w-[68px] truncate">
            {linkedFolderName ? linkedFolderName : 'DIR'}
          </span>
        </button>

        {/* Auto-Download Fallback Toggle */}
        <button
          type="button"
          onClick={onToggleAutoDownload}
          aria-pressed={autoDownload}
          data-testid="loop-auto-dl-btn"
          title="Automatically download WAV loop when finished (used when no local folder is linked)"
          className={`temple-bevel-btn ${
            isMobileCard
              ? 'h-[30px] px-2 text-[9px] shrink-0'
              : 'h-[22px] [@media(min-height:730px)]:h-[26px] px-2 text-[9.5px]'
          } rounded-[2px] border font-mono-tabular font-bold uppercase cursor-pointer whitespace-nowrap ${
            autoDownload
              ? 'bg-[#00D2FF] text-[#080A10] border-[#33DDFF]'
              : 'bg-[#161B29] text-[#94A3B8] border-[#2C354A] hover:text-[#F1F5F9]'
          }`}
        >
          {isMobileCard ? 'DL' : 'Auto DL'}
        </button>

        {/* Session Folder ZIP Export */}
        <button
          type="button"
          disabled={takes.length === 0}
          onClick={onDownloadSessionZip}
          aria-label={`Download session folder ZIP (${takes.length} takes)`}
          data-testid="loop-export-zip-btn"
          title={`Export ${sessionMeta.folderName}.zip containing all ${takes.length} session WAVs inside the folder`}
          className={`temple-bevel-btn ${
            isMobileCard
              ? 'h-[30px] px-2 text-[9px] shrink-0'
              : 'h-[22px] [@media(min-height:730px)]:h-[26px] px-2 text-[9.5px]'
          } rounded-[2px] border border-[#2C354A] bg-[#161B29] hover:bg-[#22293A] disabled:opacity-45 text-[#F1F5F9] font-mono-tabular font-bold uppercase flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap`}
        >
          <Archive className="w-3 h-3 shrink-0 text-[#A855F7]" />
          <span>ZIP</span>
        </button>

        {/* Recorded Takes Drawer Toggle */}
        <button
          type="button"
          onClick={() => setDrawerOpen((prev) => !prev)}
          aria-expanded={drawerOpen}
          data-testid={isMobileCard ? 'mobile-loop-takes-toggle' : 'loop-takes-toggle'}
          className={`temple-bevel-btn ${
            isMobileCard
              ? 'h-[30px] px-2 text-[9px] shrink-0'
              : 'h-[22px] md:[@media(min-height:730px)]:h-[26px] px-2 text-[9.5px]'
          } rounded-[2px] border font-mono-tabular font-bold uppercase cursor-pointer whitespace-nowrap ${
            drawerOpen
              ? 'bg-[#00D2FF] text-[#080A10] border-[#33DDFF]'
              : takes.length > 0
              ? 'bg-[#A855F7] text-[#080A10] border-[#C084FC]'
              : 'bg-[#161B29] text-[#94A3B8] border-[#2C354A] hover:bg-[#22293A] hover:text-[#F1F5F9]'
          }`}
        >
          {isMobileCard ? `T:${takes.length}` : `Takes (${takes.length})`}
        </button>
      </div>
      </div>

      {/* Floating Session Takes Drawer */}
      {drawerOpen && (
        <div
          role="dialog"
          aria-label="Loop Recorder Session Takes"
          data-testid="loop-takes-drawer"
          className={`absolute ${
            isMobileCard ? 'bottom-full mb-1 right-0' : 'top-full right-1.5 mt-1'
          } z-50 w-[340px] max-w-[calc(100vw-16px)] temple-window p-1.5 flex flex-col gap-1 border-[#2c324a]`}
        >
          <div className="flex items-center justify-between border-b border-[#222638] pb-1">
            <div className="min-w-0">
              <div className="text-[10px] font-mono-tabular font-extrabold text-[#d8dde8] truncate">
                {sessionMeta.folderName}/
              </div>
              <div className="text-[8px] font-mono-tabular text-[#22d3ee]">
                {linkedFolderName
                  ? `Writing directly to ${linkedFolderName}/${sessionMeta.folderName}`
                  : 'Download WAVs or export folder as .ZIP'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="temple-bevel-btn h-5 px-1.5 bg-[#171a27] hover:bg-[#1e2233] text-[#d8dde8] border border-[#222638] text-[9px] font-mono-tabular font-bold uppercase cursor-pointer shrink-0 rounded-[2px]"
            >
              Close
            </button>
          </div>

          {takes.length === 0 ? (
            <div className="win95-sunken p-2 text-center text-[10px] font-mono-tabular text-[#8a93ad]">
              No loops recorded in this session yet. Set Bars &amp; press LOOP REC.
            </div>
          ) : (
            <div className="max-h-[210px] overflow-y-auto flex flex-col gap-1 pr-0.5">
              {takes.map((take) => {
                const isPreviewing = previewTakeId === take.id;
                return (
                  <div
                    key={take.id}
                    className="win95-sunken px-1.5 py-1 flex items-center justify-between gap-1.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-[9px] font-mono-tabular font-extrabold text-[#d8dde8] truncate">
                        {take.fileName}
                      </div>
                      <div className="text-[8px] font-mono-tabular text-[#8a93ad]">
                        {take.bpm} BPM · {take.bars} bars · {take.durationSec.toFixed(2)}s
                        {take.savedToFolder ? ' · IN FOLDER' : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleTogglePreview(take)}
                        aria-label={isPreviewing ? `Stop ${take.fileName}` : `Play ${take.fileName}`}
                        className={`temple-bevel-btn w-6 h-6 border rounded-[2px] flex items-center justify-center cursor-pointer ${
                          isPreviewing
                            ? 'bg-[#a855f7] text-[#08090e] border-[#d8b4fe]'
                            : 'bg-[#22d3ee] text-[#08090e] border-[#67e8f9]'
                        }`}
                      >
                        {isPreviewing ? (
                          <Square className="w-2.5 h-2.5 fill-current" />
                        ) : (
                          <Play className="w-2.5 h-2.5 fill-current" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDownloadTake(take.id)}
                        aria-label={`Download ${take.fileName}`}
                        className="temple-bevel-btn w-6 h-6 bg-[#171a27] hover:bg-[#1e2233] border border-[#222638] text-[#d8dde8] rounded-[2px] flex items-center justify-center cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (previewTakeId === take.id && audioPreviewRef.current) {
                            audioPreviewRef.current.pause();
                            setPreviewTakeId(null);
                          }
                          onDeleteTake(take.id);
                        }}
                        aria-label={`Remove ${take.fileName}`}
                        className="temple-bevel-btn w-6 h-6 bg-[#171a27] hover:bg-[#1e2233] border border-[#2c324a] text-[#c084fc] rounded-[2px] flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
});
