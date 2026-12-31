import React, { useState } from 'react';
import { Play, RotateCcw, Home, ArrowLeftRight } from 'lucide-react';
import { FormationId, HudSnapshot } from '../game/types';

interface MatchOverlayProps {
  snap: HudSnapshot;
  onResume: () => void;
  onStartSecondHalf: () => void;
  onRestart: () => void;
  onMenu: () => void;
  onChangeFormation: (f: FormationId) => void;
  onSubstitute: (fieldIndex: number, benchIndex: number) => void;
}

export const MatchOverlay: React.FC<MatchOverlayProps> = ({
  snap,
  onResume,
  onStartSecondHalf,
  onRestart,
  onMenu,
  onChangeFormation,
  onSubstitute,
}) => {
  const [tab, setTab] = useState<'stats' | 'subs'>('stats');
  const [selectedOut, setSelectedOut] = useState<number | null>(null);

  if (snap.phase !== 'paused' && snap.phase !== 'halftime' && snap.phase !== 'fulltime') {
    return null;
  }

  const totalPoss = Math.max(1, snap.stats.homePossessionTicks + snap.stats.awayPossessionTicks);
  const homePoss = Math.round((snap.stats.homePossessionTicks / totalPoss) * 100);
  const awayPoss = 100 - homePoss;

  const hasShootout = snap.shootoutHistory.length > 0;
  const homeWon =
    snap.homeScore > snap.awayScore ||
    (snap.homeScore === snap.awayScore && hasShootout && snap.shootoutHome > snap.shootoutAway);
  const awayWon =
    snap.homeScore < snap.awayScore ||
    (snap.homeScore === snap.awayScore && hasShootout && snap.shootoutAway > snap.shootoutHome);

  const title =
    snap.phase === 'paused'
      ? 'Pause'
      : snap.phase === 'halftime'
        ? snap.extraTime
          ? 'Mi-temps Prol.'
          : 'Mi-temps'
        : 'Fin du match';

  const tabSuffix = hasShootout ? ` (${snap.shootoutHome} - ${snap.shootoutAway} aux TAB)` : '';

  const resultSubtitle =
    snap.phase === 'fulltime'
      ? homeWon
        ? `Victoire · ${snap.homeTeam.name}${tabSuffix}`
        : awayWon
          ? `Victoire · ${snap.awayTeam.name}${tabSuffix}`
          : 'Match nul'
      : `${snap.homeTeam.name} vs ${snap.awayTeam.name}`;

  const statRows: Array<{ label: string; home: string | number; away: string | number }> = [
    { label: 'Possession', home: `${homePoss}%`, away: `${awayPoss}%` },
    { label: 'Tirs', home: snap.stats.homeShots, away: snap.stats.awayShots },
    { label: 'Cadrés', home: snap.stats.homeOnTarget, away: snap.stats.awayOnTarget },
    { label: 'Passes', home: snap.stats.homePasses, away: snap.stats.awayPasses },
    { label: 'Tacles', home: snap.stats.homeTackles, away: snap.stats.awayTackles },
    { label: 'Fautes', home: snap.stats.homeFouls, away: snap.stats.awayFouls },
    {
      label: 'Cartons (J/R)',
      home: `${snap.stats.homeYellow}/${snap.stats.homeRed}`,
      away: `${snap.stats.awayYellow}/${snap.stats.awayRed}`,
    },
  ];

  const canManageSquad = snap.phase === 'paused' || snap.phase === 'halftime';

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-lg border border-white/15 bg-[rgba(10,16,13,0.96)] shadow-2xl">
        <div className="flex h-1.5 w-full">
          <div className="flex-1 bg-[#EF2B2D]" />
          <div className="flex-1 bg-[#FCD116]" />
          <div className="flex-1 bg-[#009E49]" />
        </div>

        <div className="p-5 flex flex-col gap-4">
          <div className="text-center">
            <h2 className="font-display text-4xl font-extrabold uppercase tracking-wider text-white leading-none">
              {title}
            </h2>
            <p className="mt-1 text-xs font-medium text-white/70">{resultSubtitle}</p>
          </div>

          {/* Score Line */}
          <div className="flex items-center justify-center gap-5 rounded-md bg-white/[0.05] py-2.5 px-4 border border-white/10">
            <div className="flex flex-col items-center gap-0.5 flex-1">
              <span className="font-display text-base font-bold text-white/90">{snap.homeTeam.code}</span>
              <span className="text-[11px] text-white/55 truncate max-w-[110px]">{snap.homeTeam.shortName}</span>
            </div>
            <div className="font-display text-4xl font-extrabold tabular-nums text-[#FCD116]">
              {snap.homeScore} - {snap.awayScore}
            </div>
            <div className="flex flex-col items-center gap-0.5 flex-1">
              <span className="font-display text-base font-bold text-white/90">{snap.awayTeam.code}</span>
              <span className="text-[11px] text-white/55 truncate max-w-[110px]">{snap.awayTeam.shortName}</span>
            </div>
          </div>

          {/* Tabs during Pause/Halftime: Stats vs Composition/Subs */}
          {canManageSquad && (
            <div className="flex gap-1 rounded-md bg-white/8 p-1">
              <button
                type="button"
                onClick={() => setTab('stats')}
                className={`flex-1 rounded-sm py-1.5 text-xs font-bold ${
                  tab === 'stats' ? 'bg-[#FCD116] text-[#0d1912]' : 'text-white/75'
                }`}
              >
                Statistiques
              </button>
              <button
                type="button"
                onClick={() => setTab('subs')}
                className={`flex-1 flex items-center justify-center gap-1.5 rounded-sm py-1.5 text-xs font-bold ${
                  tab === 'subs' ? 'bg-[#009E49] text-white' : 'text-white/75'
                }`}
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                <span>
                  Remplacements ({snap.homeSubsUsed}/{snap.homeMaxSubs})
                </span>
              </button>
            </div>
          )}

          {/* Stats Tab */}
          {(!canManageSquad || tab === 'stats') && (
            <div className="flex flex-col gap-1.5 text-xs">
              {statRows.map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between border-b border-white/8 pb-1.5 tabular-nums"
                >
                  <span className="w-12 text-left font-bold text-white">{row.home}</span>
                  <span className="text-white/60 font-medium">{row.label}</span>
                  <span className="w-12 text-right font-bold text-white">{row.away}</span>
                </div>
              ))}
            </div>
          )}

          {/* Live Substitutions & Formation Tab */}
          {canManageSquad && tab === 'subs' && (
            <div className="flex flex-col gap-3 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="text-white/65 font-semibold">Tactique :</span>
                {(['4-3-3', '4-4-2', '3-5-2'] as FormationId[]).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => onChangeFormation(f)}
                    className={`rounded-sm px-2.5 py-1 text-[11px] font-bold ${
                      snap.homeFormation === f
                        ? 'bg-[#FCD116] text-[#0d1912]'
                        : 'bg-white/10 text-white/75'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>

              <div>
                <div className="text-[11px] font-semibold text-white/65 mb-1.5">
                  1. Choisissez un joueur à remplacer :
                </div>
                <div className="grid grid-cols-2 gap-1.5 max-h-36 overflow-y-auto pr-1">
                  {snap.homePlayers
                    .filter((p) => p.role !== 'GK' && !p.sentOff)
                    .map((p) => (
                      <button
                        key={p.index}
                        type="button"
                        onClick={() => setSelectedOut(p.index)}
                        className={`flex items-center justify-between rounded-sm border px-2 py-1.5 text-left ${
                          selectedOut === p.index
                            ? 'border-[#CF2124] bg-[#CF2124]/25'
                            : 'border-white/10 bg-white/5 hover:border-white/30'
                        }`}
                      >
                        <div className="truncate">
                          <span className="font-display font-bold text-[#FCD116] mr-1">
                            {p.number}
                          </span>
                          <span className="text-white font-medium">{p.name}</span>
                        </div>
                        <span
                          className={`text-[10px] font-bold tabular-nums ${
                            p.stamina > 0.4 ? 'text-[#00C853]' : 'text-[#EF2B2D]'
                          }`}
                        >
                          {Math.round(p.stamina * 100)}%
                        </span>
                      </button>
                    ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-white/65 mb-1.5">
                  2. Cliquez sur un remplaçant pour le faire entrer :
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {snap.homeBench.length === 0 ? (
                    <div className="col-span-2 text-center text-white/50 py-2">
                      Aucun remplaçant disponible
                    </div>
                  ) : (
                    snap.homeBench.map((b, bi) => (
                      <button
                        key={`${b.name}-${b.number}-${bi}`}
                        type="button"
                        disabled={selectedOut === null || snap.homeSubsUsed >= snap.homeMaxSubs}
                        onClick={() => {
                          if (selectedOut !== null) {
                            onSubstitute(selectedOut, bi);
                            setSelectedOut(null);
                          }
                        }}
                        className={`flex items-center justify-between rounded-sm border px-2 py-1.5 text-left ${
                          selectedOut !== null && snap.homeSubsUsed < snap.homeMaxSubs
                            ? 'border-[#009E49] bg-[#009E49]/20 hover:bg-[#009E49]/35'
                            : 'border-white/10 bg-white/[0.03] opacity-50 cursor-not-allowed'
                        }`}
                      >
                        <div className="truncate">
                          <span className="font-display font-bold text-[#00C853] mr-1">
                            {b.number}
                          </span>
                          <span className="text-white font-medium">{b.name}</span>
                        </div>
                        <span className="text-[10px] text-white/60">{b.role}</span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-col gap-2 pt-1">
            {snap.phase === 'paused' && (
              <button
                type="button"
                onClick={onResume}
                className="dls-btn flex h-12 items-center justify-center gap-2 rounded-md bg-[#009E49] text-white font-display text-xl font-extrabold uppercase tracking-wider"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Reprendre le match</span>
              </button>
            )}

            {snap.phase === 'halftime' && (
              <button
                type="button"
                onClick={onStartSecondHalf}
                className="dls-btn flex h-12 items-center justify-center gap-2 rounded-md bg-[#009E49] text-white font-display text-xl font-extrabold uppercase tracking-wider"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>{snap.extraTime ? '2e mi-temps Prol.' : '2e mi-temps'}</span>
              </button>
            )}

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onRestart}
                className="dls-btn flex h-11 flex-1 items-center justify-center gap-2 rounded-md border border-white/20 bg-white/8 text-sm font-semibold text-white hover:border-[#FCD116]/70"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Rejouer</span>
              </button>
              <button
                type="button"
                onClick={onMenu}
                className="dls-btn flex h-11 flex-1 items-center justify-center gap-2 rounded-md border border-white/20 bg-white/8 text-sm font-semibold text-white hover:border-[#FCD116]/70"
              >
                <Home className="h-4 w-4" />
                <span>Menu</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
