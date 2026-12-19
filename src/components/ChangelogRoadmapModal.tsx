import React, { useEffect, useState } from 'react';
import { BookOpen, Cpu, Milestone, X } from 'lucide-react';
import {
  APP_VERSION,
  CHANGELOG_ENTRIES,
  ROADMAP_MILESTONES,
} from '../platform/ports';

interface ChangelogRoadmapModalProps {
  open: boolean;
  onClose: () => void;
}

type ModalTab = 'changelog' | 'roadmap' | 'arch';

export const ChangelogRoadmapModal: React.FC<ChangelogRoadmapModalProps> = ({
  open,
  onClose,
}) => {
  const [tab, setTab] = useState<ModalTab>('changelog');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Kami Block Changelog and Roadmap"
      data-testid="changelog-roadmap-modal"
      className="fixed inset-0 z-50 bg-[#08090e]/85 flex items-center justify-center p-3"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="temple-window max-w-2xl w-full max-h-[84dvh] flex flex-col overflow-hidden border-[#2c324a]">
        <div className="temple-titlebar-blue px-2.5 py-1.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-display text-xs font-bold tracking-wider uppercase text-[#d8dde8] whitespace-nowrap">
              KAMI BLOCK · {APP_VERSION}
            </span>
            <span className="text-[10px] font-mono-tabular text-[#8a93ad] truncate hidden sm:inline">
              /usr/share/doc/kami-block
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close changelog and roadmap"
            data-testid="close-changelog-modal"
            className="temple-bevel-btn w-6 h-6 bg-[#171a27] hover:bg-[#1e2233] border border-[#2c324a] text-[#c084fc] flex items-center justify-center cursor-pointer rounded-[2px]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Sub-navigation Tabs */}
        <div
          role="tablist"
          aria-label="Documentation sections"
          className="bg-[#0f111a] border-b border-[#222638] px-2.5 py-1.5 flex items-center gap-1.5 flex-wrap"
        >
          <button
            type="button"
            role="tab"
            onClick={() => setTab('changelog')}
            data-testid="tab-changelog"
            aria-selected={tab === 'changelog'}
            className={`temple-bevel-btn h-7 px-2.5 border font-mono-tabular text-[11px] font-extrabold uppercase flex items-center gap-1.5 cursor-pointer rounded-[2px] ${
              tab === 'changelog'
                ? 'bg-[#22d3ee] text-[#08090e] border-[#67e8f9]'
                : 'bg-[#171a27] text-[#d8dde8] border-[#222638] hover:bg-[#1e2233]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Changelog</span>
          </button>

          <button
            type="button"
            role="tab"
            onClick={() => setTab('roadmap')}
            data-testid="tab-roadmap"
            aria-selected={tab === 'roadmap'}
            className={`temple-bevel-btn h-7 px-2.5 border font-mono-tabular text-[11px] font-extrabold uppercase flex items-center gap-1.5 cursor-pointer rounded-[2px] ${
              tab === 'roadmap'
                ? 'bg-[#38bdf8] text-[#08090e] border-[#7dd3fc]'
                : 'bg-[#171a27] text-[#d8dde8] border-[#222638] hover:bg-[#1e2233]'
            }`}
          >
            <Milestone className="w-3.5 h-3.5" />
            <span>Roadmap</span>
          </button>

          <button
            type="button"
            role="tab"
            onClick={() => setTab('arch')}
            data-testid="tab-arch"
            aria-selected={tab === 'arch'}
            className={`temple-bevel-btn h-7 px-2.5 border font-mono-tabular text-[11px] font-extrabold uppercase flex items-center gap-1.5 cursor-pointer rounded-[2px] ${
              tab === 'arch'
                ? 'bg-[#a855f7] text-[#08090e] border-[#d8b4fe]'
                : 'bg-[#171a27] text-[#d8dde8] border-[#222638] hover:bg-[#1e2233]'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>Android / Linux Core</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-3 overflow-y-auto flex flex-col gap-2.5 font-mono-tabular text-xs bg-[#0a0c14]">
          {tab === 'changelog' &&
            CHANGELOG_ENTRIES.map((entry) => (
              <article
                key={entry.version}
                className="win95-sunken p-2.5 flex flex-col gap-1.5 rounded-[2px]"
              >
                <div className="flex items-center justify-between gap-2 border-b border-[#222638] pb-1">
                  <span className="font-extrabold text-[#d8dde8]">
                    <span className="text-[#22d3ee]">{entry.version}</span> — {entry.title}
                  </span>
                  <span className="text-[10px] font-bold text-[#c084fc] shrink-0">{entry.date}</span>
                </div>
                <ul className="flex flex-col gap-1 text-[11px] text-[#8a93ad] leading-snug list-disc pl-4">
                  {entry.highlights.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </article>
            ))}

          {tab === 'roadmap' &&
            ROADMAP_MILESTONES.map((milestone) => (
              <article
                key={milestone.phase}
                className="win95-sunken p-2.5 flex flex-col gap-1.5 rounded-[2px]"
              >
                <div className="flex items-center justify-between gap-2 border-b border-[#222638] pb-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-1.5 py-0.5 text-[10px] font-extrabold rounded-[2px] ${
                        milestone.phase === 'NOW'
                          ? 'bg-[#22d3ee] text-[#08090e]'
                          : milestone.phase === 'NEXT'
                          ? 'bg-[#38bdf8] text-[#08090e]'
                          : 'bg-[#a855f7] text-[#08090e]'
                      }`}
                    >
                      {milestone.phase}
                    </span>
                    <span className="font-extrabold text-[#d8dde8]">{milestone.target}</span>
                  </div>
                  <span className="text-[10px] font-bold text-[#38bdf8] shrink-0">{milestone.platform}</span>
                </div>
                <p className="text-[11px] font-bold text-[#c084fc]">{milestone.summary}</p>
                <ul className="flex flex-col gap-1 text-[11px] text-[#8a93ad] leading-snug list-disc pl-4">
                  {milestone.items.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </article>
            ))}

          {tab === 'arch' && (
            <div className="flex flex-col gap-2.5">
              <div className="win95-sunken p-2.5 rounded-[2px] flex flex-col gap-1.5">
                <h3 className="text-xs font-extrabold text-[#d8dde8] uppercase">
                  3-Layer Portable Architecture
                </h3>
                <p className="text-[11px] text-[#8a93ad] leading-relaxed">
                  All sequencing math, polyrhythm groove warp, P-lock resolution, WAV/ZIP encoding, and saturation DSP live in zero-DOM TypeScript (<span className="font-bold text-[#22d3ee]">src/audio/sequencerLogic.ts</span> &amp; <span className="font-bold text-[#22d3ee]">loopRecorderLogic.ts</span>). Platform bindings sit behind <span className="font-bold text-[#c084fc]">src/platform/ports.ts</span>:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                  <div className="bg-[#12141e] border border-[#22d3ee]/45 p-2 rounded-[2px]">
                    <div className="text-[11px] font-extrabold text-[#22d3ee]">Web / PWA</div>
                    <div className="text-[10px] text-[#8a93ad] mt-1 leading-snug">
                      Web Audio + AudioWorklet capture + Web Worker clock + File System Access API.
                    </div>
                  </div>
                  <div className="bg-[#12141e] border border-[#38bdf8]/45 p-2 rounded-[2px]">
                    <div className="text-[11px] font-extrabold text-[#38bdf8]">Android 14+ APK</div>
                    <div className="text-[10px] text-[#8a93ad] mt-1 leading-snug">
                      Capacitor/TWA fullscreen shell first, then C++20 Oboe/AAudio JNI DSP + MediaStore Downloads stems.
                    </div>
                  </div>
                  <div className="bg-[#12141e] border border-[#a855f7]/45 p-2 rounded-[2px]">
                    <div className="text-[11px] font-extrabold text-[#a855f7]">Linux Desktop</div>
                    <div className="text-[10px] text-[#8a93ad] mt-1 leading-snug">
                      Tauri v2 shell (~15MB RAM) + Rust/C++ PipeWire &amp; JACK per-track audio outputs + XDG Downloads.
                    </div>
                  </div>
                </div>
              </div>
              <div className="text-[10px] text-[#8a93ad] px-1">
                Full repo specifications: <span className="font-bold text-[#22d3ee]">CHANGELOG.md</span>,{' '}
                <span className="font-bold text-[#38bdf8]">ROADMAP.md</span>, and{' '}
                <span className="font-bold text-[#c084fc]">ARCHITECTURE.md</span>.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
