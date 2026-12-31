import React from 'react';
import { Pause, Sun, Sunset, Moon, Volume2, VolumeX, Video } from 'lucide-react';
import { CameraMode, HudSnapshot, LightingMode } from '../game/types';

interface MatchHUDProps {
  snap: HudSnapshot;
  muted: boolean;
  cameraMode: CameraMode;
  lightingMode: LightingMode;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onCycleCamera: () => void;
  onCycleLighting: () => void;
}

const CAM_LABELS: Record<CameraMode, string> = {
  dls: 'DLS',
  dynamic: 'TV+',
  endline: 'PRO',
};

export const MatchHUD: React.FC<MatchHUDProps> = ({
  snap,
  muted,
  cameraMode,
  lightingMode,
  onTogglePause,
  onToggleMute,
  onCycleCamera,
  onCycleLighting,
}) => {
  const minuteText =
    snap.mode === 'training'
      ? 'ENTR.'
      : snap.phase === 'shootout'
        ? 'TAB'
        : snap.extraTime
          ? `PROL. ${String(snap.matchMinute).padStart(2, '0')}'`
          : `${String(snap.matchMinute).padStart(2, '0')}'`;

  return (
    <>
      {/* TOP BAR: Compact TV Broadcast Scoreboard + Utility Controls */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between px-3 pt-3 sm:px-5 sm:pt-4">
        {/* Broadcast Scoreboard */}
        <div className="flex items-stretch overflow-hidden rounded-md border border-white/15 bg-[rgba(10,16,13,0.86)] shadow-lg">
          {/* Home Team */}
          <div className="flex items-center gap-2 px-2.5 py-1.5 sm:px-3">
            <span
              className="h-4 w-1.5 rounded-xs"
              style={{ backgroundColor: snap.homeTeam.kit.shirtPrimary }}
            />
            <span className="font-display text-base sm:text-lg font-bold tracking-wide text-white">
              {snap.homeTeam.code}
            </span>
          </div>

          {/* Score */}
          <div className="flex items-center gap-1.5 bg-[#0f2419] px-3 py-1.5 font-display text-xl sm:text-2xl font-extrabold tabular-nums text-[#FCD116]">
            <span>{snap.homeScore}</span>
            <span className="text-white/40 text-base">-</span>
            <span>{snap.awayScore}</span>
          </div>

          {/* Away Team */}
          <div className="flex items-center gap-2 px-2.5 py-1.5 sm:px-3">
            <span className="font-display text-base sm:text-lg font-bold tracking-wide text-white">
              {snap.awayTeam.code}
            </span>
            <span
              className="h-4 w-1.5 rounded-xs"
              style={{ backgroundColor: snap.awayTeam.kit.shirtPrimary }}
            />
          </div>

          {/* Match Clock */}
          <div className="flex items-center border-l border-white/15 bg-[rgba(255,255,255,0.06)] px-2.5 py-1.5 font-display text-base sm:text-lg font-bold tabular-nums text-white/95">
            {minuteText}
          </div>
        </div>

        {/* Right utility controls */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={onCycleLighting}
            aria-label="Changer l'éclairage du terrain"
            className="flex h-9 items-center gap-1 rounded-md border border-white/15 bg-[rgba(10,16,13,0.78)] px-2.5 text-xs font-semibold text-white hover:border-[#FCD116]/70 whitespace-nowrap shrink-0"
          >
            {lightingMode === 'day' ? (
              <Sun className="h-3.5 w-3.5 text-[#FCD116]" />
            ) : lightingMode === 'sunset' ? (
              <Sunset className="h-3.5 w-3.5 text-orange-300" />
            ) : (
              <Moon className="h-3.5 w-3.5 text-sky-300" />
            )}
          </button>

          <button
            type="button"
            onClick={onCycleCamera}
            aria-label="Changer d'angle de caméra"
            className="flex h-9 items-center gap-1.5 rounded-md border border-white/15 bg-[rgba(10,16,13,0.78)] px-2.5 text-xs font-semibold text-white hover:border-[#FCD116]/70 whitespace-nowrap shrink-0"
          >
            <Video className="h-3.5 w-3.5" />
            <span className="font-display text-sm tracking-wide">{CAM_LABELS[cameraMode]}</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Activer le son' : 'Couper le son'}
            className="flex h-9 w-9 items-center justify-center rounded-md border border-white/15 bg-[rgba(10,16,13,0.78)] text-white hover:border-[#FCD116]/70"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onTogglePause}
            aria-label="Pause"
            className="flex h-9 w-9 items-center justify-center rounded-md border border-white/15 bg-[rgba(10,16,13,0.78)] text-white hover:border-[#FCD116]/70"
          >
            <Pause className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Active Controlled Player Nameplate & Stamina (bottom-left above joystick) */}
      {(snap.phase === 'playing' || snap.phase === 'out_penalty' || snap.phase === 'shootout') && (
        <div className="pointer-events-none fixed left-4 bottom-36 sm:left-7 sm:bottom-42 z-10 flex flex-col gap-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
            <span className="font-display text-base font-extrabold text-[#FCD116] tabular-nums">
              {snap.activePlayerNumber}
            </span>
            <span className="tracking-wide uppercase text-white">{snap.activePlayerName}</span>
          </div>
          <div className="h-1.5 w-24 overflow-hidden rounded-full bg-black/55 border border-white/15">
            <div
              className="h-full transition-all duration-100"
              style={{
                width: `${Math.round(snap.activeStamina * 100)}%`,
                backgroundColor: snap.activeStamina > 0.35 ? '#00C853' : '#EF2B2D',
              }}
            />
          </div>
        </div>
      )}

      {/* Restart Label (TOUCHE / CORNER / SIX MÈTRES / COUP FRANC / PENALTY / TIRS AU BUT) */}
      {(snap.restartLabel || snap.phase === 'shootout') && (
        <div className="pointer-events-none fixed inset-x-0 top-16 sm:top-20 z-20 flex flex-col items-center gap-1.5">
          {snap.restartLabel && (
            <div className="rounded-md border border-[#FCD116]/70 bg-[rgba(10,16,13,0.9)] px-5 py-1.5 font-display text-2xl font-extrabold tracking-widest text-[#FCD116] uppercase shadow-lg">
              {snap.restartLabel}
            </div>
          )}
          {snap.phase === 'shootout' && (
            <div className="flex items-center gap-4 rounded-md border border-white/15 bg-[rgba(10,16,13,0.88)] px-4 py-1.5 text-xs font-bold text-white shadow-lg">
              <div className="flex items-center gap-1.5">
                <span className="font-display text-sm text-[#FCD116]">{snap.homeTeam.code}</span>
                <div className="flex gap-1">
                  {Array.from({
                    length: Math.max(5, snap.shootoutHistory.filter((k) => k.team === 'home').length),
                  }).map((_, i) => {
                    const kick = snap.shootoutHistory.filter((k) => k.team === 'home')[i];
                    return (
                      <span
                        key={i}
                        className={`h-2.5 w-2.5 rounded-full border ${
                          !kick
                            ? 'border-white/35 bg-transparent'
                            : kick.scored
                              ? 'border-[#00C853] bg-[#00C853]'
                              : 'border-[#EF2B2D] bg-[#EF2B2D]'
                        }`}
                      />
                    );
                  })}
                </div>
                <span className="font-display text-base tabular-nums text-[#FCD116]">
                  {snap.shootoutHome}
                </span>
              </div>
              <span className="text-white/30">|</span>
              <div className="flex items-center gap-1.5">
                <span className="font-display text-base tabular-nums text-[#FCD116]">
                  {snap.shootoutAway}
                </span>
                <div className="flex gap-1">
                  {Array.from({
                    length: Math.max(5, snap.shootoutHistory.filter((k) => k.team === 'away').length),
                  }).map((_, i) => {
                    const kick = snap.shootoutHistory.filter((k) => k.team === 'away')[i];
                    return (
                      <span
                        key={i}
                        className={`h-2.5 w-2.5 rounded-full border ${
                          !kick
                            ? 'border-white/35 bg-transparent'
                            : kick.scored
                              ? 'border-[#00C853] bg-[#00C853]'
                              : 'border-[#EF2B2D] bg-[#EF2B2D]'
                        }`}
                      />
                    );
                  })}
                </div>
                <span className="font-display text-sm text-white/90">{snap.awayTeam.code}</span>
              </div>
            </div>
          )}
          {((snap.phase === 'out_penalty' && snap.penaltyTakerIsHome) ||
            (snap.phase === 'shootout' && snap.shootoutTurn === 'home')) && (
            <div className="rounded-sm bg-black/75 px-3 py-0.5 text-[11px] font-semibold text-white">
              Visez avec le joystick puis appuyez sur TIRER
            </div>
          )}
        </div>
      )}

      {/* Referee Card Event Banner (Carton Jaune / Rouge) */}
      {snap.cardEvent && (
        <div className="pointer-events-none fixed left-3 top-16 sm:left-5 sm:top-20 z-30">
          <div className="flex items-center gap-2.5 rounded-md border border-white/20 bg-[rgba(10,16,13,0.92)] px-3 py-2 shadow-xl">
            <span
              className={`h-7 w-5 rounded-xs border border-black/30 ${
                snap.cardEvent.type === 'red' ? 'bg-[#EF2B2D]' : 'bg-[#FCD116]'
              }`}
            />
            <div className="flex flex-col leading-tight">
              <span className="font-display text-sm font-extrabold uppercase text-white">
                {snap.cardEvent.type === 'red' ? 'Carton rouge' : 'Carton jaune'} ·{' '}
                {snap.cardEvent.playerNumber} {snap.cardEvent.playerName}
              </span>
              <span className="text-[10px] text-white/65">
                {snap.cardEvent.reason} · {snap.cardEvent.minute}'
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Goal Celebration Banner */}
      {snap.goalEvent && (
        <div className="pointer-events-none fixed inset-x-0 top-16 sm:top-20 z-30 flex justify-center px-4">
          <div className="animate-goal-banner overflow-hidden rounded-md border border-[#FCD116]/70 bg-[rgba(10,16,13,0.92)] shadow-2xl">
            <div className="flex h-1.5 w-full">
              <div className="flex-1 bg-[#EF2B2D]" />
              <div className="flex-1 bg-[#FCD116]" />
              <div className="flex-1 bg-[#009E49]" />
            </div>
            <div className="flex items-center gap-5 px-7 py-3">
              <div className="font-display text-5xl sm:text-6xl font-extrabold tracking-wider text-[#FCD116] leading-none">
                BUT !
              </div>
              <div className="flex flex-col border-l border-white/15 pl-4">
                <span className="font-display text-xl sm:text-2xl font-bold uppercase tracking-wide text-white leading-tight">
                  {snap.goalEvent.scorerNumber} · {snap.goalEvent.scorerName}
                </span>
                <span className="text-xs font-medium text-white/75">
                  {snap.goalEvent.team === 'home' ? snap.homeTeam.name : snap.awayTeam.name}
                  {snap.mode !== 'training' ? ` · ${snap.goalEvent.minute}'` : ' · Entraînement'}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
