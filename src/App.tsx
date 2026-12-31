import { useCallback, useEffect, useRef, useState } from 'react';
import { MainMenu } from './components/MainMenu';
import { MatchHUD } from './components/MatchHUD';
import { MatchOverlay } from './components/MatchOverlay';
import { MiniRadar } from './components/MiniRadar';
import { TouchControls } from './components/TouchControls';
import { BurkinaFootballEngine } from './game/engine';
import {
  applyCustomizationsToTeam,
  createInitialCup,
  getNextCupOpponent,
  loadProgress,
  recordMatchResult,
  saveProgress,
} from './game/storage';
import { getTeamById, TEAMS } from './game/teams';
import {
  CameraMode,
  CareerState,
  CustomTeamConfig,
  GameSettings,
  HudSnapshot,
  LightingMode,
  MatchMode,
  SavedProgress,
  TeamDef,
} from './game/types';

export default function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<BurkinaFootballEngine | null>(null);

  const [progress, setProgress] = useState<SavedProgress>(() => loadProgress());
  const progressRef = useRef<SavedProgress>(progress);
  useEffect(() => {
    progressRef.current = progress;
  }, [progress]);

  const [homeTeam, setHomeTeam] = useState<TeamDef>(() =>
    applyCustomizationsToTeam(TEAMS[0], loadProgress())
  ); // Étalons du Burkina (avec personnalisation/transferts)
  const [awayTeam, setAwayTeam] = useState<TeamDef>(TEAMS[1]); // Sénégal
  const homeTeamRef = useRef<TeamDef>(homeTeam);
  const awayTeamRef = useRef<TeamDef>(TEAMS[1]);
  const [matchMode, setMatchMode] = useState<MatchMode>('quick');
  const matchModeRef = useRef<MatchMode>('quick');

  const [settings, setSettings] = useState<GameSettings>(() => {
    const p = loadProgress();
    return {
      cameraMode: p.cameraMode,
      lightingMode: p.lightingMode,
      graphicsQuality: p.graphicsQuality,
      batterySaver: p.batterySaver,
      matchDurationSec: p.matchDurationSec,
      muted: p.muted,
      sfxVolume: p.sfxVolume,
      musicVolume: p.musicVolume,
      commentaryVolume: p.commentaryVolume,
      formation: p.formation,
    };
  });

  const [snap, setSnap] = useState<HudSnapshot | null>(null);

  // Initialize Three.js WebGL engine once
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const initialProgress = loadProgress();
    const initialSettings: GameSettings = {
      cameraMode: initialProgress.cameraMode,
      lightingMode: initialProgress.lightingMode,
      graphicsQuality: initialProgress.graphicsQuality,
      batterySaver: initialProgress.batterySaver,
      matchDurationSec: initialProgress.matchDurationSec,
      muted: initialProgress.muted,
      sfxVolume: initialProgress.sfxVolume,
      musicVolume: initialProgress.musicVolume,
      commentaryVolume: initialProgress.commentaryVolume,
      formation: initialProgress.formation,
    };

    const initialHome = applyCustomizationsToTeam(TEAMS[0], initialProgress);
    homeTeamRef.current = initialHome;
    const engine = new BurkinaFootballEngine(
      el,
      initialHome,
      TEAMS[1],
      initialSettings,
      (nextSnap) => {
        setSnap(nextSnap);
      },
      (finalSnap) => {
        setProgress((prev) =>
          recordMatchResult(
            prev,
            finalSnap.homeTeam.id,
            finalSnap.awayTeam.id,
            finalSnap.homeScore,
            finalSnap.awayScore,
            matchModeRef.current,
            finalSnap.shootoutHistory.length > 0 ? finalSnap.shootoutHome : undefined,
            finalSnap.shootoutHistory.length > 0 ? finalSnap.shootoutAway : undefined
          )
        );
      }
    );

    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleUpdateSettings = useCallback((partial: Partial<GameSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...partial };
      engineRef.current?.updateSettings(partial);
      setProgress((p) => {
        const updated: SavedProgress = {
          ...p,
          cameraMode: next.cameraMode,
          lightingMode: next.lightingMode,
          graphicsQuality: next.graphicsQuality,
          batterySaver: next.batterySaver,
          matchDurationSec: next.matchDurationSec,
          muted: next.muted,
          sfxVolume: next.sfxVolume,
          musicVolume: next.musicVolume,
          commentaryVolume: next.commentaryVolume,
          formation: next.formation,
        };
        saveProgress(updated);
        return updated;
      });
      return next;
    });
  }, []);

  const handleSelectHome = useCallback((team: TeamDef) => {
    const customized = applyCustomizationsToTeam(team, progressRef.current);
    homeTeamRef.current = customized;
    setHomeTeam(customized);
    engineRef.current?.setTeams(customized, awayTeamRef.current);
  }, []);

  const handleSelectAway = useCallback((team: TeamDef) => {
    awayTeamRef.current = team;
    setAwayTeam(team);
    engineRef.current?.setTeams(homeTeamRef.current, team);
  }, []);

  const handleUpdateCareer = useCallback((career: CareerState) => {
    const updated: SavedProgress = { ...progressRef.current, career };
    progressRef.current = updated;
    saveProgress(updated);
    setProgress(updated);
    const customized = applyCustomizationsToTeam(TEAMS[0], updated);
    homeTeamRef.current = customized;
    setHomeTeam(customized);
    engineRef.current?.setTeams(customized, awayTeamRef.current);
  }, []);

  const handleSaveCustomTeam = useCallback((customTeam: CustomTeamConfig) => {
    const updated: SavedProgress = { ...progressRef.current, customTeam };
    progressRef.current = updated;
    saveProgress(updated);
    setProgress(updated);
    const customized = applyCustomizationsToTeam(TEAMS[0], updated);
    homeTeamRef.current = customized;
    setHomeTeam(customized);
    engineRef.current?.setTeams(customized, awayTeamRef.current);
  }, []);

  const handleStartMatch = useCallback((mode: MatchMode, home: TeamDef, away: TeamDef) => {
    setMatchMode(mode);
    matchModeRef.current = mode;
    const finalHome = applyCustomizationsToTeam(home, progressRef.current);
    homeTeamRef.current = finalHome;
    awayTeamRef.current = away;
    setHomeTeam(finalHome);
    setAwayTeam(away);
    engineRef.current?.startMatch(finalHome, away, mode);
  }, []);

  const handleResetCup = useCallback((teamId: string) => {
    const newCup = createInitialCup(teamId);
    setProgress((prev) => {
      const updated: SavedProgress = { ...prev, cup: newCup };
      progressRef.current = updated;
      saveProgress(updated);
      return updated;
    });
    const nextHome = applyCustomizationsToTeam(getTeamById(teamId), progressRef.current);
    const oppId = getNextCupOpponent(newCup);
    const nextAway = oppId ? getTeamById(oppId) : TEAMS[1];
    homeTeamRef.current = nextHome;
    awayTeamRef.current = nextAway;
    setHomeTeam(nextHome);
    setAwayTeam(nextAway);
    engineRef.current?.setTeams(nextHome, nextAway);
  }, []);

  const handleCycleCamera = useCallback(() => {
    const order: CameraMode[] = ['dls', 'dynamic', 'endline'];
    const next = order[(order.indexOf(settings.cameraMode) + 1) % order.length];
    handleUpdateSettings({ cameraMode: next });
  }, [settings.cameraMode, handleUpdateSettings]);

  const handleCycleLighting = useCallback(() => {
    const order: LightingMode[] = ['day', 'sunset', 'night'];
    const next = order[(order.indexOf(settings.lightingMode) + 1) % order.length];
    handleUpdateSettings({ lightingMode: next });
  }, [settings.lightingMode, handleUpdateSettings]);

  const showGameplayUI =
    snap &&
    (snap.phase === 'playing' ||
      snap.phase === 'kickoff' ||
      snap.phase === 'goal' ||
      snap.phase === 'out_throw' ||
      snap.phase === 'out_corner' ||
      snap.phase === 'out_goalkick' ||
      snap.phase === 'out_freekick' ||
      snap.phase === 'out_penalty' ||
      snap.phase === 'shootout');

  const showTouchControls =
    snap &&
    (snap.phase === 'playing' ||
      (snap.phase === 'out_penalty' && snap.penaltyTakerIsHome) ||
      (snap.phase === 'shootout' && snap.shootoutTurn === 'home'));

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#0b1410]">
      {/* Isolated Full-Viewport WebGL Canvas Container */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* Title Screen floating over live animated Stade du 4-Août */}
      {(!snap || snap.phase === 'menu') && (
        <MainMenu
          homeTeam={homeTeam}
          awayTeam={awayTeam}
          settings={settings}
          progress={progress}
          onSelectHome={handleSelectHome}
          onSelectAway={handleSelectAway}
          onUpdateSettings={handleUpdateSettings}
          onStartMatch={handleStartMatch}
          onResetCup={handleResetCup}
          onUpdateCareer={handleUpdateCareer}
          onSaveCustomTeam={handleSaveCustomTeam}
          onImportPlayerGlb={async (file) => {
            const eng = engineRef.current;
            if (!eng) return { ok: false, message: 'Moteur 3D non prêt.', sourceLabel: null, availableCount: 0, missing: [] };
            const ok = await eng.loadPlayerModelFile(file);
            const sum = eng.getGltfModelSummary();
            if (!ok) {
              return {
                ok: false,
                message: 'Impossible de charger ce fichier GLB. Le modèle procédural BR reste actif.',
                sourceLabel: null,
                availableCount: 0,
                missing: [],
              };
            }
            const triInfo =
              sum.triangleCount > 0 ? ` — ${sum.triangleCount.toLocaleString('fr-FR')} triangles` : '';
            const androidWarn =
              sum.triangleCount > 15000 ? ' (lourd pour Android)' : '';
            const missInfo =
              sum.missingRequiredStates.length > 0
                ? ` Manquants : ${sum.missingRequiredStates.join(', ')}.`
                : ' Toutes les animations requises présentes.';
            return {
              ok: true,
              message: `GLB chargé sur 22 joueurs${triInfo}${androidWarn} (${sum.availableStates.length} clips).${missInfo}`,
              sourceLabel: file.name,
              availableCount: sum.availableStates.length,
              missing: sum.missingRequiredStates,
            };
          }}
          onResetPlayerGlb={() => {
            void engineRef.current?.setPlayerModelUrl(null);
          }}
          getPlayerGlbStatus={() =>
            engineRef.current?.getGltfModelSummary() ?? {
              status: 'procedural_fallback',
              sourceLabel: null,
              availableStates: [],
              missingRequiredStates: [],
            }
          }
        />
      )}

      {/* Active Broadcast Match HUD & Controls */}
      {showGameplayUI && snap && (
        <>
          <MatchHUD
            snap={snap}
            muted={settings.muted}
            cameraMode={settings.cameraMode}
            lightingMode={settings.lightingMode}
            onTogglePause={() => engineRef.current?.togglePause()}
            onToggleMute={() => handleUpdateSettings({ muted: !settings.muted })}
            onCycleCamera={handleCycleCamera}
            onCycleLighting={handleCycleLighting}
          />

          <MiniRadar
            dots={snap.radarDots}
            ballPos={snap.ballPos}
            homeColor={snap.homeTeam.kit.shirtPrimary}
            awayColor={snap.awayTeam.kit.shirtPrimary}
          />

          {showTouchControls && (
            <TouchControls
              hasBall={snap.hasBall}
              isWingCrossZone={snap.isWingCrossZone}
              ballInAirNearUser={snap.ballInAirNearUser}
              shotCharge={snap.shotCharge}
              passCharge={snap.passCharge}
              onMove={(x, z) => engineRef.current?.setJoystick(x, z)}
              onSprint={(active) => engineRef.current?.setSprint(active)}
              onPassStart={() => engineRef.current?.beginPass()}
              onPassEnd={() => engineRef.current?.releasePass()}
              onShootStart={() => engineRef.current?.beginShoot()}
              onShootEnd={() => engineRef.current?.releaseShoot()}
              onTackleOrLob={() => engineRef.current?.triggerTackleOrLob()}
              onSwitchPlayer={() => engineRef.current?.switchActivePlayer()}
            />
          )}
        </>
      )}

      {/* Pause / Half-Time / Full-Time Overlays */}
      {snap && (
        <MatchOverlay
          snap={snap}
          onResume={() => engineRef.current?.togglePause()}
          onStartSecondHalf={() => engineRef.current?.resumeSecondHalf()}
          onRestart={() => engineRef.current?.startMatch(homeTeam, awayTeam, matchMode)}
          onMenu={() => engineRef.current?.returnToMenu()}
          onChangeFormation={(f) => handleUpdateSettings({ formation: f })}
          onSubstitute={(fi, bi) => engineRef.current?.makeSubstitution(fi, bi)}
        />
      )}
    </div>
  );
}
