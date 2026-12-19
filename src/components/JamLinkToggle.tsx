import React from 'react';
import {
  formatJamLatencyBadge,
  getJamSyncModeLabel,
  JamLinkController,
  JamSlot,
  MAX_ROOM_DELAY_MS,
  MIN_ROOM_DELAY_MS,
} from '../network/jamLink';

interface JamLinkToggleProps {
  controller: JamLinkController;
  variant?: 'desktop' | 'mobile-strip';
}

export const JamLinkToggle: React.FC<JamLinkToggleProps> = React.memo(
  ({ controller, variant = 'desktop' }) => {
    const {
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
      toggleSlot,
      switchToSlot,
      toggleGridSnap,
      cycleSyncMode,
      setRoomDelayMs,
      dismissNotice,
    } = controller;

    const stopBubble = (e: React.SyntheticEvent) => {
      e.stopPropagation();
    };

    const p1Active = activeSlot === 'p1';
    const p2Active = activeSlot === 'p2';
    const isLinked = status === 'linked';
    const isReconnecting = status === 'reconnecting';
    const isDisconnected = status === 'disconnected';
    const hasSession = activeSlot !== null;
    const badge = formatJamLatencyBadge({ status, quality, syncMode, rttMs });

    const renderStatusDot = (slot: JamSlot, large = false) => {
      if (activeSlot !== slot) return null;
      const sizeCls = large ? 'w-2 h-2' : 'w-1.5 h-1.5';
      if (isDisconnected) {
        return (
          <span
            data-testid={
              variant === 'mobile-strip'
                ? `mobile-jam-status-dot-${slot}`
                : `jam-status-dot-${slot}`
            }
            className={`${sizeCls} rounded-[1px] bg-[#EF4444] shrink-0`}
            aria-hidden="true"
          />
        );
      }
      if (status === 'searching' || isReconnecting) {
        return (
          <span
            data-testid={
              variant === 'mobile-strip'
                ? `mobile-jam-status-dot-${slot}`
                : `jam-status-dot-${slot}`
            }
            className={`${sizeCls} rounded-[1px] ${
              isReconnecting ? 'bg-[#FF6B00] animate-pulse' : 'bg-[#F59E0B] animate-pulse'
            } shrink-0`}
            aria-hidden="true"
          />
        );
      }
      if (isLinked) {
        const dotCls =
          quality === 'dropped'
            ? 'bg-[#EF4444] animate-pulse'
            : syncMode === 'same_room'
            ? 'bg-[#00D2FF]'
            : quality === 'fair'
            ? 'bg-[#F59E0B]'
            : 'bg-[#10B981]';
        return (
          <span
            data-testid={
              variant === 'mobile-strip'
                ? `mobile-jam-status-dot-${slot}`
                : `jam-status-dot-${slot}`
            }
            className={`${sizeCls} rounded-[1px] shrink-0 ${dotCls}`}
            aria-hidden="true"
          />
        );
      }
      return null;
    };

    const p1Classes = p1Active
      ? isLinked
        ? 'bg-[#00D2FF] text-[#080A10] border-[#33DDFF] ring-1 ring-[#00D2FF]/50'
        : isDisconnected
        ? 'bg-[#2A1215] text-[#FCA5A5] border-[#EF4444]'
        : isReconnecting
        ? 'bg-[#26190E] text-[#FDBA74] border-[#FF6B00]'
        : 'bg-[#0D212E] text-[#00D2FF] border-[#00D2FF]/80 ring-1 ring-[#00D2FF]/35'
      : 'bg-[#161B29] hover:bg-[#22293A] text-[#94A3B8] hover:text-[#F1F5F9] border-[#2C354A]';

    const p2Classes = p2Active
      ? isLinked
        ? 'bg-[#FF6B00] text-[#080A10] border-[#FF8533] ring-1 ring-[#FF6B00]/50'
        : isDisconnected
        ? 'bg-[#2A1215] text-[#FCA5A5] border-[#EF4444]'
        : isReconnecting
        ? 'bg-[#26190E] text-[#FDBA74] border-[#FF6B00]'
        : 'bg-[#28170D] text-[#FF8533] border-[#FF6B00]/80 ring-1 ring-[#FF6B00]/35'
      : 'bg-[#161B29] hover:bg-[#22293A] text-[#94A3B8] hover:text-[#F1F5F9] border-[#2C354A]';

    const freeAlternativeSlot: JamSlot | null =
      takenSlot === 'p1' ? 'p2' : takenSlot === 'p2' ? 'p1' : null;

    const badgeToneCls =
      badge.tone === 'cyan'
        ? 'text-[#00D2FF] border-[#00D2FF]/50'
        : badge.tone === 'green'
        ? 'text-[#10B981] border-[#10B981]/50'
        : badge.tone === 'amber'
        ? 'text-[#F59E0B] border-[#F59E0B]/50'
        : badge.tone === 'red'
        ? 'text-[#EF4444] border-[#EF4444]/60'
        : 'text-[#94A3B8] border-[#2C354A]';

    const badgeDotCls =
      badge.tone === 'cyan'
        ? 'bg-[#00D2FF]'
        : badge.tone === 'green'
        ? 'bg-[#10B981]'
        : badge.tone === 'amber'
        ? 'bg-[#F59E0B]'
        : badge.tone === 'red'
        ? 'bg-[#EF4444]'
        : 'bg-[#64748B]';

    const syncModeClasses =
      syncMode === 'same_room'
        ? 'bg-[#0D212E] text-[#00D2FF] border-[#00D2FF]/70'
        : syncMode === 'sync_time'
        ? 'bg-[#1E1530] text-[#C084FC] border-[#A855F7]/70'
        : 'bg-[#161B29] hover:bg-[#22293A] text-[#E2E8F0] border-[#2C354A]';

    const modeLabel = getJamSyncModeLabel(syncMode);
    const delayLabel = `${roomDelayMs > 0 ? `+${roomDelayMs}` : roomDelayMs}ms`;

    if (variant === 'mobile-strip') {
      return (
        <section
          aria-label="Multiplayer Jam Link"
          data-testid="mobile-jam-strip"
          onClick={stopBubble}
          onPointerDown={stopBubble}
          style={{ touchAction: 'none' }}
          className="md:hidden shrink-0 temple-window flex flex-col overflow-hidden"
        >
          <div className="temple-titlebar-blue px-2 py-[2px] flex items-center justify-between gap-1.5">
            <span className="font-mono-tabular text-[10px] font-bold uppercase tracking-wider text-[#F1F5F9] whitespace-nowrap flex items-center gap-1.5">
              <span className="inline-block w-2 h-2 rounded-[1px] bg-[#00D2FF] shrink-0" aria-hidden="true" />
              <span>MULTIPLAYER · JAM LINK</span>
            </span>
            <span
              data-testid="mobile-jam-latency-diag"
              className={`h-[17px] px-1.5 rounded-[2px] bg-[#080A10] border font-mono-tabular text-[8.5px] font-semibold uppercase flex items-center gap-1 whitespace-nowrap leading-none ${badgeToneCls}`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-[1px] shrink-0 ${badgeDotCls} ${
                  badge.pulsing ? 'animate-pulse' : ''
                }`}
                aria-hidden="true"
              />
              <span>{badge.label}</span>
            </span>
          </div>

          <div className="p-1 flex flex-col gap-1">
            <div className="flex items-center justify-between gap-1.5 flex-wrap">
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleSlot('p1');
                  }}
                  onPointerDown={stopBubble}
                  style={{ touchAction: 'none' }}
                  aria-pressed={p1Active}
                  aria-label={
                    p1Active
                      ? `Disconnect P1 jam link (${status})`
                      : 'Connect as Player 1 (Clock Leader)'
                  }
                  data-testid="mobile-jam-p1-btn"
                  className={`temple-bevel-btn min-w-[48px] h-[26px] px-2.5 rounded-[2px] border font-mono-tabular text-[10px] font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap leading-none ${p1Classes}`}
                >
                  {renderStatusDot('p1', true)}
                  <span>P1</span>
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleSlot('p2');
                  }}
                  onPointerDown={stopBubble}
                  style={{ touchAction: 'none' }}
                  aria-pressed={p2Active}
                  aria-label={
                    p2Active
                      ? `Disconnect P2 jam link (${status})`
                      : 'Connect as Player 2 (Sync Follower)'
                  }
                  data-testid="mobile-jam-p2-btn"
                  className={`temple-bevel-btn min-w-[48px] h-[26px] px-2.5 rounded-[2px] border font-mono-tabular text-[10px] font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap leading-none ${p2Classes}`}
                >
                  {renderStatusDot('p2', true)}
                  <span>P2</span>
                </button>
              </div>

              {hasSession ? (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      cycleSyncMode();
                    }}
                    onPointerDown={stopBubble}
                    style={{ touchAction: 'none' }}
                    aria-label={`Sync Mode: ${modeLabel}. Tap to cycle`}
                    data-testid="mobile-jam-sync-mode-btn"
                    className={`temple-bevel-btn h-[30px] px-2 rounded-[2px] border font-mono-tabular text-[8.5px] font-bold uppercase tracking-wider flex items-center justify-center cursor-pointer whitespace-nowrap leading-none ${syncModeClasses}`}
                  >
                    <span>{modeLabel}</span>
                  </button>

                  {syncMode !== 'sync_time' && (
                    <button
                      type="button"
                      role="switch"
                      aria-checked={gridSnap}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleGridSnap();
                      }}
                      onPointerDown={stopBubble}
                      style={{ touchAction: 'none' }}
                      aria-label={`Sync Play Grid Lock: ${gridSnap ? 'ON (GRID)' : 'OFF (LIVE)'}`}
                      data-testid="mobile-jam-grid-snap-btn"
                      className={`apple-pill-switch h-[30px] px-2 font-mono-tabular text-[8.5px] font-bold uppercase tracking-wider flex items-center gap-1 cursor-pointer whitespace-nowrap leading-none ${
                        gridSnap
                          ? 'border-[#10B981]/80 text-[#34D399]'
                          : 'border-[#2C354A] text-[#94A3B8]'
                      }`}
                    >
                      <span className="relative w-5 h-3 rounded-[2px] bg-[#161B29] border border-[#2C354A] flex items-center px-[1.5px] shrink-0">
                        <span
                          className={`apple-pill-thumb w-2 h-2 rounded-[1px] ${
                            gridSnap
                              ? 'translate-x-2 bg-[#10B981]'
                              : 'translate-x-0 bg-[#64748B]'
                          }`}
                        />
                      </span>
                      <span>{gridSnap ? 'GRID' : 'LIVE'}</span>
                    </button>
                  )}
                </div>
              ) : (
                <span className="text-[8.5px] font-mono-tabular font-semibold uppercase tracking-wider text-[#64748B]">
                  TAP P1 LEADER OR P2 FOLLOWER
                </span>
              )}
            </div>

            {hasSession && syncMode === 'same_room' && (
              <div
                className="flex items-center gap-2 px-2 py-1 rounded-[2px] bg-[#080A10] border border-[#00D2FF]/45"
                onClick={stopBubble}
                onPointerDown={stopBubble}
                style={{ touchAction: 'none' }}
              >
                <label
                  htmlFor="mobile-room-delay-range"
                  className="text-[8px] font-mono-tabular font-bold uppercase text-[#00D2FF] whitespace-nowrap"
                >
                  ROOM DELAY
                </label>
                <input
                  id="mobile-room-delay-range"
                  type="range"
                  min={MIN_ROOM_DELAY_MS}
                  max={MAX_ROOM_DELAY_MS}
                  step={1}
                  value={roomDelayMs}
                  onChange={(e) => setRoomDelayMs(Number(e.target.value))}
                  onPointerDown={stopBubble}
                  style={{ touchAction: 'none' }}
                  data-testid="mobile-jam-room-delay-slider"
                  aria-label="Room Delay Offset in milliseconds"
                  className="flex-1 min-w-0 accent-[#00D2FF] h-4 cursor-ew-resize"
                />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setRoomDelayMs(0);
                  }}
                  style={{ touchAction: 'none' }}
                  data-testid="mobile-jam-room-delay-readout"
                  title="Tap to zero Room Delay offset"
                  className="px-1.5 py-0.5 rounded-[2px] bg-[#161B29] border border-[#2C354A] font-mono-tabular text-[9px] font-bold text-[#F1F5F9] whitespace-nowrap cursor-pointer"
                >
                  {delayLabel}
                </button>
              </div>
            )}

            {notice && (
              <div
                role="status"
                aria-live="polite"
                data-testid="mobile-jam-link-notice"
                className="px-2 py-0.5 rounded-[2px] bg-[#161B29] border border-[#FF6B00]/70 flex items-center justify-between gap-2"
              >
                {freeAlternativeSlot ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      switchToSlot(freeAlternativeSlot);
                    }}
                    data-testid="mobile-jam-switch-free-slot-btn"
                    className="font-mono-tabular text-[9.5px] font-bold uppercase tracking-wider text-[#FF8533] cursor-pointer"
                  >
                    {notice}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      dismissNotice();
                    }}
                    className="font-mono-tabular text-[9.5px] font-bold uppercase tracking-wider text-[#FF8533] cursor-pointer"
                  >
                    {notice}
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
      );
    }

    return (
      <div
        className="relative flex items-center gap-1 shrink-0"
        onClick={stopBubble}
        onPointerDown={stopBubble}
        data-testid="jam-link-controls"
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggleSlot('p1');
          }}
          onPointerDown={stopBubble}
          aria-pressed={p1Active}
          aria-label={
            p1Active
              ? `Disconnect P1 jam link (${status})`
              : 'Connect as Player 1 (Clock Leader)'
          }
          data-testid="jam-p1-btn"
          title={
            p1Active
              ? `P1 ${status.toUpperCase()}${rttMs !== null ? ` · ${rttMs}ms` : ''} — Tap to disconnect`
              : 'Join Jam Link as P1 (Clock Leader)'
          }
          className={`temple-bevel-btn h-[22px] [@media(min-height:730px)]:h-[25px] px-2 rounded-[2px] border font-mono-tabular text-[9.5px] font-bold uppercase tracking-wider flex items-center gap-1 cursor-pointer whitespace-nowrap leading-none ${p1Classes}`}
        >
          {renderStatusDot('p1')}
          <span>P1</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggleSlot('p2');
          }}
          onPointerDown={stopBubble}
          aria-pressed={p2Active}
          aria-label={
            p2Active
              ? `Disconnect P2 jam link (${status})`
              : 'Connect as Player 2 (Sync Follower)'
          }
          data-testid="jam-p2-btn"
          title={
            p2Active
              ? `P2 ${status.toUpperCase()}${rttMs !== null ? ` · ${rttMs}ms` : ''} — Tap to disconnect`
              : 'Join Jam Link as P2 (Sync Follower)'
          }
          className={`temple-bevel-btn h-[22px] [@media(min-height:730px)]:h-[25px] px-2 rounded-[2px] border font-mono-tabular text-[9.5px] font-bold uppercase tracking-wider flex items-center gap-1 cursor-pointer whitespace-nowrap leading-none ${p2Classes}`}
        >
          {renderStatusDot('p2')}
          <span>P2</span>
        </button>

        {hasSession && (
          <>
            <span
              data-testid="jam-latency-diag"
              title={`NetPlay ${badge.label}${
                jitterMs !== null ? ` · Jitter ${jitterMs}ms` : ''
              } · Quality ${quality.toUpperCase()}`}
              className={`h-[22px] [@media(min-height:730px)]:h-[25px] px-2 rounded-[2px] bg-[#080A10] border font-mono-tabular text-[8.5px] font-semibold uppercase flex items-center gap-1.5 whitespace-nowrap leading-none ${badgeToneCls}`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-[2px] shrink-0 ${badgeDotCls} ${
                  badge.pulsing ? 'animate-pulse' : ''
                }`}
                aria-hidden="true"
              />
              <span>{badge.label}</span>
            </span>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                cycleSyncMode();
              }}
              onPointerDown={stopBubble}
              aria-label={`Sync Mode: ${modeLabel}. Click to switch between STANDARD, SYNC TIME ONLY, and SAME ROOM`}
              data-testid="jam-sync-mode-btn"
              title="SYNC MODE: STANDARD (Full Sync) · SYNC TIME ONLY (Clock/Tempo Only) · SAME ROOM (+120ms Launch & Room Delay)"
              className={`temple-bevel-btn h-[22px] [@media(min-height:730px)]:h-[25px] px-2 rounded-[2px] border font-mono-tabular text-[8.5px] font-bold uppercase tracking-wider cursor-pointer whitespace-nowrap leading-none ${syncModeClasses}`}
            >
              {modeLabel}
            </button>

            {syncMode !== 'sync_time' && (
              <button
                type="button"
                role="switch"
                aria-checked={gridSnap}
                onClick={(e) => {
                  e.stopPropagation();
                  toggleGridSnap();
                }}
                onPointerDown={stopBubble}
                aria-label={`SYNC PLAY (GRID LOCK): ${gridSnap ? 'ON (GRID)' : 'OFF (LIVE)'}`}
                data-testid="jam-grid-snap-btn"
                title={`SYNC PLAY (GRID LOCK): ${
                  gridSnap ? 'ON (GRID)' : 'OFF (LIVE)'
                } — Snap incoming live triggers to next 16th-note or play direct${
                  rttMs !== null ? ` · RTT ${rttMs}ms` : ''
                }`}
                className={`apple-pill-switch h-[22px] [@media(min-height:730px)]:h-[25px] px-2 font-mono-tabular text-[8px] font-bold uppercase tracking-wider cursor-pointer whitespace-nowrap leading-none flex items-center gap-1.5 ${
                  gridSnap
                    ? 'border-[#10B981]/80 text-[#34D399]'
                    : 'border-[#2C354A] text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                <span className="relative w-5 h-3 rounded-[2px] bg-[#161B29] border border-[#2C354A] flex items-center px-[1.5px] shrink-0">
                  <span
                    className={`apple-pill-thumb w-2 h-2 rounded-[2px] ${
                      gridSnap
                        ? 'translate-x-2 bg-[#10B981]'
                        : 'translate-x-0 bg-[#64748B]'
                    }`}
                  />
                </span>
                <span>{gridSnap ? 'GRID LOCK' : 'LIVE'}</span>
              </button>
            )}

            {syncMode === 'same_room' && (
              <div
                className="h-[22px] [@media(min-height:730px)]:h-[25px] px-2 rounded-[2px] bg-[#080A10] border border-[#00D2FF]/50 flex items-center gap-1.5"
                onClick={stopBubble}
                onPointerDown={stopBubble}
                style={{ touchAction: 'none' }}
              >
                <span className="font-mono-tabular text-[7.5px] font-bold uppercase text-[#00D2FF] whitespace-nowrap">
                  ROOM
                </span>
                <input
                  type="range"
                  min={MIN_ROOM_DELAY_MS}
                  max={MAX_ROOM_DELAY_MS}
                  step={1}
                  value={roomDelayMs}
                  onChange={(e) => setRoomDelayMs(Number(e.target.value))}
                  onPointerDown={stopBubble}
                  style={{ touchAction: 'none' }}
                  data-testid="jam-room-delay-slider"
                  aria-label="Room Delay Offset in milliseconds (-50 to +50ms)"
                  title="ROOM DELAY (ms): Acoustic alignment trim (-50ms to +50ms). Click readout to zero."
                  className="w-[54px] accent-[#00D2FF] h-3 cursor-ew-resize"
                />
                <button
                  type="button"
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    setRoomDelayMs(0);
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setRoomDelayMs(0);
                  }}
                  data-testid="jam-room-delay-readout"
                  className="font-mono-tabular text-[8px] font-bold text-[#F1F5F9] whitespace-nowrap cursor-pointer min-w-[28px] text-right"
                >
                  {delayLabel}
                </button>
              </div>
            )}
          </>
        )}

        {notice && (
          <div
            role="status"
            aria-live="polite"
            data-testid="jam-link-notice"
            className="absolute top-full left-0 mt-1 z-50 px-2.5 py-1 rounded-[2px] bg-[#161B29] border border-[#FF6B00]/75 shadow-xl flex items-center gap-1.5 whitespace-nowrap"
          >
            {freeAlternativeSlot ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  switchToSlot(freeAlternativeSlot);
                }}
                data-testid="jam-switch-free-slot-btn"
                className="font-mono-tabular text-[9px] font-bold uppercase tracking-wider text-[#FF8533] hover:text-[#00D2FF] cursor-pointer"
              >
                {notice}
              </button>
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  dismissNotice();
                }}
                className="font-mono-tabular text-[9px] font-bold uppercase tracking-wider text-[#FF8533] cursor-pointer"
              >
                {notice}
              </button>
            )}
          </div>
        )}
      </div>
    );
  }
);
