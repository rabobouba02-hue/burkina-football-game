import React, { useState } from 'react';
import {
  Play,
  Sun,
  Sunset,
  Moon,
  Trophy,
  Volume2,
  VolumeX,
  Settings,
  Users,
  Shield,
  Dumbbell,
  X,
  Award,
  Coins,
  Palette,
  Briefcase,
} from 'lucide-react';
import { CareerModal } from './CareerModal';
import { CustomKitModal } from './CustomKitModal';
import { PWAInstallButton } from './PWAInstallButton';
import {
  FASOFOOT_TEAMS,
  FORMATIONS,
  getTeamById,
  INTERNATIONAL_TEAMS,
  NATIONAL_TEAMS,
} from '../game/teams';
import { getNextCupOpponent } from '../game/storage';
import {
  CameraMode,
  CareerState,
  CustomTeamConfig,
  FormationId,
  GameSettings,
  GraphicsQuality,
  LightingMode,
  MatchMode,
  SavedProgress,
  TeamDef,
} from '../game/types';

type ActivePanel = null | 'teams' | 'squad' | 'settings' | 'cup' | 'career' | 'kit';

interface MainMenuProps {
  homeTeam: TeamDef;
  awayTeam: TeamDef;
  settings: GameSettings;
  progress: SavedProgress;
  onSelectHome: (t: TeamDef) => void;
  onSelectAway: (t: TeamDef) => void;
  onUpdateSettings: (partial: Partial<GameSettings>) => void;
  onStartMatch: (mode: MatchMode, home: TeamDef, away: TeamDef) => void;
  onResetCup: (teamId: string) => void;
  onUpdateCareer: (career: CareerState) => void;
  onSaveCustomTeam: (cfg: CustomTeamConfig) => void;
  onImportPlayerGlb?: (file: File) => Promise<{
    ok: boolean;
    message: string;
    sourceLabel: string | null;
    availableCount: number;
    missing: string[];
  }>;
  onResetPlayerGlb?: () => void;
  getPlayerGlbStatus?: () => {
    status: string;
    sourceLabel: string | null;
    availableStates: string[];
    missingRequiredStates: string[];
  };
}

export const MainMenu: React.FC<MainMenuProps> = ({
  homeTeam,
  awayTeam,
  settings,
  progress,
  onSelectHome,
  onSelectAway,
  onUpdateSettings,
  onStartMatch,
  onResetCup,
  onUpdateCareer,
  onSaveCustomTeam,
  onImportPlayerGlb,
  onResetPlayerGlb,
  getPlayerGlbStatus,
}) => {
  const [mode, setMode] = useState<MatchMode>('quick');
  const [panel, setPanel] = useState<ActivePanel>(null);
  const [pickingSide, setPickingSide] = useState<'home' | 'away'>('home');
  const [teamTab, setTeamTab] = useState<'national' | 'international' | 'fasofoot'>('national');

  const handleModeChange = (next: MatchMode) => {
    setMode(next);
    if (next === 'fasofoot') {
      onSelectHome(FASOFOOT_TEAMS[0]);
      onSelectAway(FASOFOOT_TEAMS[1]);
    } else if (next === 'cup') {
      const oppId = getNextCupOpponent(progress.cup);
      const h = getTeamById(progress.cup?.playerTeamId || 'burkina');
      const a = oppId ? getTeamById(oppId) : NATIONAL_TEAMS[1];
      onSelectHome(h);
      onSelectAway(a);
    } else {
      onSelectHome(NATIONAL_TEAMS[0]);
      onSelectAway(NATIONAL_TEAMS[1]);
    }
  };

  const openTeamPicker = (side: 'home' | 'away') => {
    setPickingSide(side);
    setTeamTab(mode === 'fasofoot' ? 'fasofoot' : 'national');
    setPanel('teams');
  };

  const visibleTeams =
    teamTab === 'national'
      ? NATIONAL_TEAMS
      : teamTab === 'international'
        ? INTERNATIONAL_TEAMS
        : FASOFOOT_TEAMS;

  const cupRoundLabel =
    !progress.cup || progress.cup.round === 0
      ? 'Quarts de finale'
      : progress.cup.round === 1
        ? 'Demi-finales'
        : progress.cup.round === 2
          ? 'Finale'
          : 'Champion !';

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between">
      {/* Top Bar: Official BR Edition Brand + Utility Actions */}
      <div className="pointer-events-auto flex items-start justify-between gap-3 px-4 pt-3 sm:px-8 sm:pt-5">
        <div className="flex flex-col">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 sm:h-12 sm:w-12 shrink-0 items-center justify-center rounded-md border-2 border-[#FCD116] bg-[#008B43] shadow-lg">
              <span className="font-display text-xl sm:text-2xl font-extrabold text-white tracking-tight leading-none">
                BR
              </span>
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)] leading-none">
                  BURKINA FOOTBALL GAME
                </h1>
                <span className="rounded-xs bg-[#CF2124] px-2 py-0.5 font-display text-xs sm:text-sm font-extrabold tracking-wider text-[#FCD116] uppercase">
                  BR EDITION
                </span>
              </div>
              <p className="mt-0.5 text-[11px] sm:text-xs font-medium text-white/85 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                Burkina Faso · Stade du 4-Août · 11 contre 11 · Français
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => setPanel('career')}
            aria-label="Budget Carrière BR"
            className="hidden sm:flex h-9 items-center gap-1.5 rounded-md border border-[#FCD116]/45 bg-[rgba(10,16,13,0.85)] px-2.5 text-xs font-bold text-[#FCD116] tabular-nums hover:border-[#FCD116]"
          >
            <Coins className="h-3.5 w-3.5" />
            <span>{progress.career.coins} BR</span>
          </button>

          {progress.trophies > 0 && (
            <div className="hidden md:flex items-center gap-1.5 rounded-md border border-[#FCD116]/40 bg-[rgba(10,16,13,0.82)] px-2.5 py-1.5 text-xs font-semibold text-[#FCD116] tabular-nums">
              <Trophy className="h-3.5 w-3.5" />
              <span>{progress.trophies}</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              const order: LightingMode[] = ['day', 'sunset', 'night'];
              const next = order[(order.indexOf(settings.lightingMode) + 1) % order.length];
              onUpdateSettings({ lightingMode: next });
            }}
            aria-label="Changer l'éclairage du stade"
            className="flex h-9 items-center gap-1.5 rounded-md border border-white/20 bg-[rgba(10,16,13,0.82)] px-2.5 text-xs font-medium text-white hover:border-[#FCD116]/70"
          >
            {settings.lightingMode === 'day' ? (
              <Sun className="h-3.5 w-3.5 text-[#FCD116]" />
            ) : settings.lightingMode === 'sunset' ? (
              <Sunset className="h-3.5 w-3.5 text-orange-300" />
            ) : (
              <Moon className="h-3.5 w-3.5 text-sky-300" />
            )}
            <span className="hidden sm:inline">
              {settings.lightingMode === 'day'
                ? 'Jour'
                : settings.lightingMode === 'sunset'
                  ? 'Crépuscule'
                  : 'Nocturne'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onUpdateSettings({ muted: !settings.muted })}
            aria-label={settings.muted ? 'Activer le son' : 'Couper le son'}
            className="flex h-9 w-9 items-center justify-center rounded-md border border-white/20 bg-[rgba(10,16,13,0.82)] text-white hover:border-[#FCD116]/70"
          >
            {settings.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => setPanel('settings')}
            aria-label="Paramètres"
            className="flex h-9 items-center gap-1.5 rounded-md border border-white/20 bg-[rgba(10,16,13,0.82)] px-2.5 text-xs font-semibold text-white hover:border-[#FCD116]/70"
          >
            <Settings className="h-4 w-4" />
            <span className="hidden sm:inline">Paramètres</span>
          </button>
        </div>
      </div>

      {/* Bottom Dock: Clean Modes & Action Buttons leaving center 3D stadium open */}
      <div className="pointer-events-auto mx-auto w-full max-w-5xl px-3 pb-3 sm:px-6 sm:pb-5">
        <div className="overflow-hidden rounded-lg border border-white/15 bg-[rgba(10,16,13,0.9)] shadow-2xl">
          <div className="flex h-1 w-full">
            <div className="flex-1 bg-[#EF2B2D]" />
            <div className="flex-1 bg-[#FCD116]" />
            <div className="flex-1 bg-[#009E49]" />
          </div>

          <div className="p-3 sm:p-4 flex flex-col gap-3">
            {/* Mode Tabs + Squad/Cup buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1 rounded-md bg-white/8 p-1">
                {(
                  [
                    { id: 'quick', label: 'Match rapide' },
                    { id: 'training', label: 'Entraînement' },
                    { id: 'fasofoot', label: 'Championnat' },
                    { id: 'cup', label: 'Coupe du Burkina' },
                  ] as Array<{ id: MatchMode; label: string }>
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleModeChange(m.id)}
                    className={`rounded-sm px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold uppercase tracking-wide transition-colors whitespace-nowrap shrink-0 ${
                      mode === m.id
                        ? 'bg-[#FCD116] text-[#0d1912]'
                        : 'text-white/80 hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPanel('career')}
                  className="flex h-8 items-center gap-1.5 rounded-md border border-[#FCD116]/45 bg-[#FCD116]/12 px-2.5 text-[11px] font-bold text-[#FCD116] hover:bg-[#FCD116]/20 whitespace-nowrap"
                >
                  <Briefcase className="h-3.5 w-3.5" />
                  <span>Carrière / Transferts</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPanel('kit')}
                  className="flex h-8 items-center gap-1.5 rounded-md border border-white/20 bg-white/8 px-2.5 text-[11px] font-semibold text-white hover:border-[#FCD116]/70 whitespace-nowrap"
                >
                  <Palette className="h-3.5 w-3.5 text-[#EF2B2D]" />
                  <span>Maillot BR</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPanel('squad')}
                  className="flex h-8 items-center gap-1.5 rounded-md border border-white/20 bg-white/8 px-2.5 text-[11px] font-semibold text-white hover:border-[#FCD116]/70 whitespace-nowrap"
                >
                  <Shield className="h-3.5 w-3.5 text-[#FCD116]" />
                  <span>Composition ({settings.formation})</span>
                </button>
                <button
                  type="button"
                  onClick={() => openTeamPicker('home')}
                  className="flex h-8 items-center gap-1.5 rounded-md border border-white/20 bg-white/8 px-2.5 text-[11px] font-semibold text-white hover:border-[#FCD116]/70 whitespace-nowrap"
                >
                  <Users className="h-3.5 w-3.5 text-[#00C853]" />
                  <span>Équipes</span>
                </button>
                {mode === 'cup' && (
                  <button
                    type="button"
                    onClick={() => setPanel('cup')}
                    className="flex h-8 items-center gap-1.5 rounded-md border border-[#FCD116]/40 bg-[#FCD116]/15 px-2.5 text-[11px] font-semibold text-[#FCD116] whitespace-nowrap"
                  >
                    <Award className="h-3.5 w-3.5" />
                    <span>{cupRoundLabel}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Matchup Bar + Primary Play Buttons */}
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-1 items-center justify-between gap-2 sm:gap-3 rounded-md border border-white/10 bg-white/[0.04] px-3 py-2">
                <button
                  type="button"
                  onClick={() => openTeamPicker('home')}
                  className="flex flex-1 items-center gap-2 text-left group min-w-0"
                >
                  <span
                    className="h-9 w-9 shrink-0 rounded-full border-2 border-white/30 flex items-center justify-center font-display text-xs font-extrabold shadow-inner"
                    style={{
                      backgroundColor: homeTeam.kit.shirtPrimary,
                      color: homeTeam.kit.numberColor,
                    }}
                  >
                    {homeTeam.code}
                  </span>
                  <div className="min-w-0">
                    <div className="font-display text-base sm:text-xl font-bold text-white leading-tight truncate group-hover:text-[#FCD116]">
                      {homeTeam.name}
                    </div>
                    <div className="text-[10px] text-white/55">Domicile · changer</div>
                  </div>
                </button>

                <span className="font-display text-lg font-extrabold text-white/40 px-1">VS</span>

                <button
                  type="button"
                  onClick={() => openTeamPicker('away')}
                  className="flex flex-1 items-center justify-end gap-2 text-right group min-w-0"
                >
                  <div className="min-w-0">
                    <div className="font-display text-base sm:text-xl font-bold text-white leading-tight truncate group-hover:text-[#FCD116]">
                      {awayTeam.name}
                    </div>
                    <div className="text-[10px] text-white/55">Visiteur · changer</div>
                  </div>
                  <span
                    className="h-9 w-9 shrink-0 rounded-full border-2 border-white/30 flex items-center justify-center font-display text-xs font-extrabold shadow-inner"
                    style={{
                      backgroundColor: awayTeam.kit.shirtPrimary,
                      color: awayTeam.kit.numberColor,
                    }}
                  >
                    {awayTeam.code}
                  </span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => onStartMatch(mode, homeTeam, awayTeam)}
                className="dls-btn flex h-12 sm:h-[58px] sm:px-7 items-center justify-center gap-2 rounded-md bg-[#009E49] hover:bg-[#02b354] text-white font-display text-xl sm:text-2xl font-extrabold tracking-wider uppercase shadow-lg shrink-0"
              >
                {mode === 'training' ? (
                  <Dumbbell className="h-5 w-5" />
                ) : (
                  <Play className="h-5 w-5 fill-current" />
                )}
                <span>{mode === 'training' ? 'S’entraîner' : 'Jouer maintenant'}</span>
              </button>
            </div>

            {/* Standings strip for Fasofoot Championship */}
            {mode === 'fasofoot' && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/10 pt-2 text-[11px]">
                <span className="font-bold text-[#FCD116]">Classement Fasofoot</span>
                {progress.fasofootTable.slice(0, 4).map((row, i) => {
                  const t = getTeamById(row.teamId);
                  return (
                    <div key={row.teamId} className="flex items-center gap-1.5 text-white/85 tabular-nums">
                      <span className="text-white/45">{i + 1}.</span>
                      <span className="font-semibold">{t.shortName}</span>
                      <span className="text-[#FCD116] font-bold">{row.points} pts</span>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="hidden md:flex items-center justify-between text-[11px] text-white/55 border-t border-white/8 pt-1.5">
              <span>Déplacer : Flèches / WASD · Sprint : Shift · Changer : Q</span>
              <span>Passer : Espace · Tirer : J / Entrée · Tacle / Lob : L</span>
            </div>
          </div>
        </div>
      </div>

      {/* ---- MODAL: SÉLECTION DES ÉQUIPES ---- */}
      {panel === 'teams' && (
        <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-2xl max-h-[85vh] overflow-hidden rounded-lg border border-white/20 bg-[#0c1510] shadow-2xl flex flex-col">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
              <div>
                <h2 className="font-display text-2xl font-extrabold uppercase text-white">
                  Sélection des équipes
                </h2>
                <p className="text-xs text-white/60">
                  Choisissez l’équipe {pickingSide === 'home' ? 'domicile' : 'visiteur'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPanel(null)}
                className="flex h-8 w-8 items-center justify-center rounded-md bg-white/10 text-white hover:bg-white/20"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex gap-2 border-b border-white/10 px-5 py-2.5">
              {(
                [
                  { id: 'national', label: 'Burkina & Afrique' },
                  { id: 'international', label: 'Mondial' },
                  { id: 'fasofoot', label: 'Fasofoot' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTeamTab(tab.id)}
                  className={`rounded-sm px-3 py-1 text-xs font-bold ${
                    teamTab === tab.id ? 'bg-[#FCD116] text-[#0d1912]' : 'bg-white/8 text-white/75'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 overflow-y-auto p-5">
              {visibleTeams.map((t) => {
                const blocked =
                  (pickingSide === 'home' && t.id === awayTeam.id) ||
                  (pickingSide === 'away' && t.id === homeTeam.id);
                const selected =
                  (pickingSide === 'home' && t.id === homeTeam.id) ||
                  (pickingSide === 'away' && t.id === awayTeam.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    disabled={blocked}
                    onClick={() => {
                      if (pickingSide === 'home') onSelectHome(t);
                      else onSelectAway(t);
                      setPanel(null);
                    }}
                    className={`flex items-center justify-between gap-3 rounded-md border p-3 text-left transition-colors ${
                      selected
                        ? 'border-[#FCD116] bg-[#FCD116]/12'
                        : blocked
                          ? 'border-white/5 bg-white/[0.02] opacity-40 cursor-not-allowed'
                          : 'border-white/10 bg-white/[0.04] hover:border-[#009E49]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="h-10 w-10 shrink-0 rounded-full border-2 border-white/30 flex items-center justify-center font-display text-xs font-extrabold"
                        style={{
                          backgroundColor: t.kit.shirtPrimary,
                          color: t.kit.numberColor,
                        }}
                      >
                        {t.code}
                      </span>
                      <div className="min-w-0">
                        <div className="font-display text-lg font-bold text-white truncate">
                          {t.name}
                        </div>
                        <div className="flex items-center gap-1 mt-0.5">
                          {t.flagColors.map((c, idx) => (
                            <span
                              key={idx}
                              className="h-1.5 w-4 rounded-xs"
                              style={{ backgroundColor: c }}
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                    <span className="font-display text-lg font-extrabold text-[#FCD116] tabular-nums">
                      {Math.round(t.strength * 100)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ---- MODAL: COMPOSITION DE L'ÉQUIPE ---- */}
      {panel === 'squad' && (
        <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-2xl max-h-[85vh] overflow-hidden rounded-lg border border-white/20 bg-[#0c1510] shadow-2xl flex flex-col">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
              <div>
                <h2 className="font-display text-2xl font-extrabold uppercase text-white">
                  Composition · {homeTeam.name}
                </h2>
                <p className="text-xs text-white/60">
                  Choisissez la tactique (modifiable aussi en pause)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPanel(null)}
                className="flex h-8 w-8 items-center justify-center rounded-md bg-white/10 text-white hover:bg-white/20"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-2 border-b border-white/10 px-5 py-3">
              <span className="text-xs font-semibold text-white/70 mr-1">Formation :</span>
              {(['4-3-3', '4-4-2', '3-5-2'] as FormationId[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => onUpdateSettings({ formation: f })}
                  className={`rounded-sm px-3 py-1 text-xs font-extrabold ${
                    settings.formation === f
                      ? 'bg-[#009E49] text-white'
                      : 'bg-white/10 text-white/75'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 overflow-y-auto p-5 text-xs">
              <div>
                <h3 className="font-display text-sm font-bold uppercase text-[#FCD116] mb-2">
                  Titulaires (11)
                </h3>
                <div className="flex flex-col gap-1.5">
                  {homeTeam.roster.map((p, i) => {
                    const role = FORMATIONS[settings.formation][i]?.role ?? p.role;
                    return (
                      <div
                        key={`${p.name}-${p.number}-${i}`}
                        className="flex items-center justify-between rounded-sm bg-white/[0.05] px-2.5 py-1.5"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-display font-extrabold text-[#FCD116] w-6 tabular-nums">
                            {p.number}
                          </span>
                          <span className="font-semibold text-white">{p.name}</span>
                        </div>
                        <span className="text-[10px] font-bold text-white/60">{role}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <h3 className="font-display text-sm font-bold uppercase text-[#00C853] mb-2">
                  Remplaçants ({homeTeam.bench.length})
                </h3>
                <div className="flex flex-col gap-1.5">
                  {homeTeam.bench.map((b, i) => (
                    <div
                      key={`${b.name}-${b.number}-${i}`}
                      className="flex items-center justify-between rounded-sm bg-white/[0.04] px-2.5 py-1.5 border border-white/5"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-display font-extrabold text-white/80 w-6 tabular-nums">
                          {b.number}
                        </span>
                        <span className="font-medium text-white/90">{b.name}</span>
                      </div>
                      <span className="text-[10px] font-bold text-white/55">{b.role}</span>
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-[11px] text-white/55">
                  Les remplacements en direct sont disponibles depuis le menu Pause pendant un match.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ---- MODAL: COUPE DU BURKINA ---- */}
      {panel === 'cup' && progress.cup && (
        <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg rounded-lg border border-[#FCD116]/40 bg-[#0c1510] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
              <div>
                <h2 className="font-display text-2xl font-extrabold uppercase text-[#FCD116]">
                  Coupe du Burkina
                </h2>
                <p className="text-xs text-white/65">
                  {cupRoundLabel} · Coupes remportées : {progress.cupTrophies}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPanel(null)}
                className="flex h-8 w-8 items-center justify-center rounded-md bg-white/10 text-white hover:bg-white/20"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 flex flex-col gap-3 text-xs">
              <div>
                <div className="font-bold text-white/60 uppercase mb-1.5">Quarts de finale</div>
                <div className="grid grid-cols-1 gap-1.5">
                  {progress.cup.quarters.map((m, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between rounded-sm bg-white/[0.05] px-3 py-2"
                    >
                      <span className="font-semibold text-white">{getTeamById(m.homeId).shortName}</span>
                      <span className="font-display font-bold text-[#FCD116] tabular-nums">
                        {m.homeScore !== undefined ? `${m.homeScore} - ${m.awayScore}` : 'VS'}
                      </span>
                      <span className="font-semibold text-white">{getTeamById(m.awayId).shortName}</span>
                    </div>
                  ))}
                </div>
              </div>
              {progress.cup.semis.length > 0 && (
                <div>
                  <div className="font-bold text-white/60 uppercase mb-1.5">Demi-finales</div>
                  {progress.cup.semis.map((m, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between rounded-sm bg-white/[0.05] px-3 py-2 mb-1.5"
                    >
                      <span className="font-semibold text-white">{getTeamById(m.homeId).shortName}</span>
                      <span className="font-display font-bold text-[#FCD116] tabular-nums">
                        {m.homeScore !== undefined ? `${m.homeScore} - ${m.awayScore}` : 'VS'}
                      </span>
                      <span className="font-semibold text-white">{getTeamById(m.awayId).shortName}</span>
                    </div>
                  ))}
                </div>
              )}
              {progress.cup.final && (
                <div>
                  <div className="font-bold text-[#FCD116] uppercase mb-1.5">Finale</div>
                  <div className="flex items-center justify-between rounded-sm bg-[#FCD116]/12 border border-[#FCD116]/40 px-3 py-2">
                    <span className="font-bold text-white">
                      {getTeamById(progress.cup.final.homeId).name}
                    </span>
                    <span className="font-display font-extrabold text-[#FCD116]">
                      {progress.cup.final.homeScore !== undefined
                        ? `${progress.cup.final.homeScore} - ${progress.cup.final.awayScore}`
                        : 'VS'}
                    </span>
                    <span className="font-bold text-white">
                      {getTeamById(progress.cup.final.awayId).name}
                    </span>
                  </div>
                </div>
              )}
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => onResetCup(homeTeam.id)}
                  className="rounded-md border border-white/20 px-3 py-2 text-xs font-semibold text-white/80 hover:border-white/50"
                >
                  Nouveau tirage
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPanel(null);
                    onStartMatch('cup', homeTeam, awayTeam);
                  }}
                  className="rounded-md bg-[#009E49] px-4 py-2 font-display text-base font-extrabold uppercase text-white"
                >
                  Jouer le match
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ---- MODAL: PARAMÈTRES ---- */}
      {panel === 'settings' && (
        <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md max-h-[88vh] overflow-y-auto rounded-lg border border-white/20 bg-[#0c1510] shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
              <h2 className="font-display text-2xl font-extrabold uppercase text-white">
                Paramètres
              </h2>
              <button
                type="button"
                onClick={() => setPanel(null)}
                className="flex h-8 w-8 items-center justify-center rounded-md bg-white/10 text-white hover:bg-white/20"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 flex flex-col gap-4 text-xs text-white">
              {/* Graphics Quality */}
              <div>
                <div className="mb-1.5 font-semibold text-white/80">Qualité graphique (Android)</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'eco', label: 'Éco' },
                      { id: 'balanced', label: 'Standard' },
                      { id: 'high', label: 'Élevée' },
                    ] as Array<{ id: GraphicsQuality; label: string }>
                  ).map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => onUpdateSettings({ graphicsQuality: q.id })}
                      className={`rounded-sm py-2 font-bold ${
                        settings.graphicsQuality === q.id
                          ? 'bg-[#009E49] text-white'
                          : 'bg-white/10 text-white/75'
                      }`}
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Battery Saver */}
              <div className="flex items-center justify-between rounded-md bg-white/5 px-3 py-2.5">
                <div>
                  <div className="font-semibold">Économie de batterie</div>
                  <div className="text-[10px] text-white/55">Limite la fréquence d’images mobile</div>
                </div>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ batterySaver: !settings.batterySaver })}
                  className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                    settings.batterySaver ? 'bg-[#FCD116] text-[#0d1912]' : 'bg-white/15 text-white'
                  }`}
                >
                  {settings.batterySaver ? 'Activé' : 'Désactivé'}
                </button>
              </div>

              {/* Camera & Duration */}
              <div>
                <div className="mb-1.5 font-semibold text-white/80">Caméra</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['dls', 'dynamic', 'endline'] as CameraMode[]).map((cam) => (
                    <button
                      key={cam}
                      type="button"
                      onClick={() => onUpdateSettings({ cameraMode: cam })}
                      className={`rounded-sm py-2 font-bold ${
                        settings.cameraMode === cam
                          ? 'bg-white text-[#0d1912]'
                          : 'bg-white/10 text-white/75'
                      }`}
                    >
                      {cam === 'dls' ? 'Caméra DLS' : cam === 'dynamic' ? 'TV+' : 'Pro'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 font-semibold text-white/80">Durée du match</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { sec: 120, label: '2 min' },
                    { sec: 180, label: '3 min' },
                    { sec: 300, label: '5 min' },
                  ].map((d) => (
                    <button
                      key={d.sec}
                      type="button"
                      onClick={() => onUpdateSettings({ matchDurationSec: d.sec })}
                      className={`rounded-sm py-2 font-bold tabular-nums ${
                        settings.matchDurationSec === d.sec
                          ? 'bg-white text-[#0d1912]'
                          : 'bg-white/10 text-white/75'
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Volume Sliders */}
              <div className="flex flex-col gap-3 border-t border-white/10 pt-3">
                <label className="flex flex-col gap-1">
                  <div className="flex justify-between">
                    <span>Supporters & effets</span>
                    <span className="tabular-nums text-[#FCD116]">
                      {Math.round(settings.sfxVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.sfxVolume}
                    onChange={(e) => onUpdateSettings({ sfxVolume: Number(e.target.value) })}
                    className="accent-[#009E49]"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <div className="flex justify-between">
                    <span>Musique du menu</span>
                    <span className="tabular-nums text-[#FCD116]">
                      {Math.round(settings.musicVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.musicVolume}
                    onChange={(e) => onUpdateSettings({ musicVolume: Number(e.target.value) })}
                    className="accent-[#FCD116]"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <div className="flex justify-between">
                    <span>Commentaires audio (français)</span>
                    <span className="tabular-nums text-[#FCD116]">
                      {Math.round(settings.commentaryVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.commentaryVolume}
                    onChange={(e) =>
                      onUpdateSettings({ commentaryVolume: Number(e.target.value) })
                    }
                    className="accent-[#CF2124]"
                  />
                  <span className="text-[10px] text-white/50">
                    Utilise la voix française intégrée à votre navigateur ou appareil Android.
                  </span>
                </label>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ---- MODAL: CARRIÈRE, TRANSFERTS & RECRUTEMENT ---- */}
      {panel === 'career' && (
        <CareerModal
          progress={progress}
          baseHomeTeam={NATIONAL_TEAMS[0]}
          onUpdateCareer={onUpdateCareer}
          onClose={() => setPanel(null)}
        />
      )}

      {/* ---- MODAL: ÉQUIPE & MAILLOT BR PERSONNALISABLES ---- */}
      {panel === 'kit' && (
        <CustomKitModal
          customTeam={progress.customTeam}
          onSave={onSaveCustomTeam}
          onClose={() => setPanel(null)}
          onImportPlayerGlb={onImportPlayerGlb}
          onResetPlayerGlb={onResetPlayerGlb}
          getPlayerGlbStatus={getPlayerGlbStatus}
        />
      )}
    </div>
  );
};

export type { LightingMode };
