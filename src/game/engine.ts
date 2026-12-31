import * as THREE from 'three';
import { StadiumAudio } from './audio';
import { AnimState, applyPlayerAnimation, buildPlayerRig, PlayerRig } from './playerModel';
import { buildStadium, StadiumRig } from './stadium';
import { FORMATIONS } from './teams';
import { createBallTexture, createSelectionRingTexture } from './textures';
import { MatchReferee } from './referee';
import { ServerSnapshotPacket } from './net/protocol';
import {
  AI_RUN_MULT,
  AI_SPRINT_MULT,
  getGltfPlaybackRate,
  getStridePhaseRate,
  resolveLocomotionAnim,
  USER_DRIBBLE_FACTOR,
  USER_SPRINT_DRIBBLE_FACTOR,
  USER_SPRINT_MULT,
} from './locomotion';
import {
  clearGltfCache,
  GltfModelStatus,
  LoadedGltfPlayerRig,
  loadGltfPlayerModel,
  loadGltfPlayerModelFromBuffer,
} from './modelLoader';
import {
  BALL_RADIUS,
  CameraMode,
  CardEvent,
  FormationId,
  GamePhase,
  GameSettings,
  GOAL_DEPTH,
  GOAL_HALF_W,
  GOAL_HEIGHT,
  GoalEvent,
  HALF_L,
  HALF_W,
  HudSnapshot,
  MatchMode,
  MatchStats,
  PlayerBio,
  ShootoutKickEntry,
  TeamDef,
} from './types';

interface PlayerEntity {
  id: number;
  team: 'home' | 'away';
  bio: PlayerBio;
  rig: PlayerRig;
  gltfRig: LoadedGltfPlayerRig | null;
  x: number;
  z: number;
  vx: number;
  vz: number;
  facing: number; // yaw angle (0 = +Z)
  stamina: number;
  isSprinting: boolean;
  anim: AnimState;
  animPhase: number;
  actionTimer: number;
  actionDuration: number;
  kickCooldown: number;
  tackleDirX: number;
  tackleDirZ: number;
  isGk: boolean;
  yellowCards: number;
  sentOff: boolean;
  /** Target formation anchor in pitch space when playing */
  homeAnchorX: number;
  homeAnchorZ: number;
}

interface DustParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface InputState {
  moveX: number;
  moveZ: number;
  sprint: boolean;
  shootHeld: boolean;
  passHeld: boolean;
}

// Pre-allocated scratch helpers (zero GC inside render loop)
const _camTargetPos = new THREE.Vector3();
const _camLookAt = new THREE.Vector3();
const _curLookAt = new THREE.Vector3();
const _rollAxis = new THREE.Vector3();
const _rollQuat = new THREE.Quaternion();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  const diff = normalizeAngle(target - current);
  return current + diff * (1 - Math.exp(-lambda * dt));
}

export class BurkinaFootballEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private stadium: StadiumRig;
  private audio: StadiumAudio;
  private isSoftwareGl: boolean;
  private anisotropy: number;

  private onSnapshot: (snap: HudSnapshot) => void;
  private onMatchEnd: (snap: HudSnapshot) => void;

  private homeTeam: TeamDef;
  private awayTeam: TeamDef;
  private settings: GameSettings;

  private players: PlayerEntity[] = [];
  private activeHomeIndex = 9; // striker default
  private owner: PlayerEntity | null = null;
  private lastTouchTeam: 'home' | 'away' = 'home';
  private lastTouchPlayer: PlayerEntity | null = null;

  // Ball physics state
  private ballMesh: THREE.Mesh;
  private ballShadow: THREE.Mesh;
  private ballX = 0;
  private ballY = BALL_RADIUS;
  private ballZ = 0;
  private ballVX = 0;
  private ballVY = 0;
  private ballVZ = 0;
  private ballSpinY = 0;
  private lastBallPickupCooldown = 0;

  // Selection ring under user-controlled player
  private activeRing: THREE.Mesh;
  private passTargetRing: THREE.Mesh;

  // Turf dust & goal confetti particles
  private particles: DustParticle[] = [];
  private particleGroup = new THREE.Group();
  private dustGeo: THREE.SphereGeometry;
  private dustMat: THREE.MeshBasicMaterial;
  private confettiMats: THREE.MeshBasicMaterial[];

  // Visible animated 3D referee
  private referee: MatchReferee;

  // Match state
  private phase: GamePhase = 'menu';
  private previousPhase: GamePhase = 'playing';
  private mode: MatchMode = 'quick';
  private phaseTimer = 0;
  private matchClockSec = 0; // real seconds played
  private half: 1 | 2 | 3 | 4 = 1;
  private extraTime = false;
  private homeScore = 0;
  private awayScore = 0;
  private goalEvent: GoalEvent | null = null;
  private cardEvent: CardEvent | null = null;
  private cardEventTimer = 0;
  private restartLabel: string | null = null;
  private restartSpot = { x: 0, z: 0, team: 'home' as 'home' | 'away' };
  private penaltyTakerIsHome = true;

  // Animated free-kick defensive wall
  private wallPlayerIds: number[] = [];
  private wallJumpTimer = 0;

  // Interactive Coupe du Burkina penalty shootout state
  private shootoutHome = 0;
  private shootoutAway = 0;
  private shootoutTurn: 'home' | 'away' = 'home';
  private shootoutHistory: ShootoutKickEntry[] = [];
  private shootoutKickInFlight = false;
  private shootoutResolveTimer = 0;
  private shootoutKickScored = false;
  private shootoutNextDelay = 0;

  private stats: MatchStats = this.emptyStats();
  private possessionAccum = 0;
  private crowdExcitement = 0.15;
  private netTick = 0;

  // Squad & substitutions
  private homeFormation: FormationId = '4-3-3';
  private homeBench: PlayerBio[] = [];
  private homeSubsUsed = 0;
  private readonly homeMaxSubs = 5;

  // Input state
  private input: InputState = { moveX: 0, moveZ: 0, sprint: false, shootHeld: false, passHeld: false };
  private shotCharge = 0;
  private passCharge = 0;
  private keyState = new Set<string>();

  // Loop & timing
  private frameId = 0;
  private lastTime = 0;
  private lastBatteryFrame = 0;
  private elapsed = 0;
  private snapshotAccum = 0;
  private fpsAvg = 60;
  private disposed = false;

  // Optional external GLB skeletal player model state (falls back to procedural PlayerRig)
  private gltfModelUrl: string | null = null;
  private gltfModelBuffer: { buffer: ArrayBuffer; key: string } | null = null;
  private gltfStatus: GltfModelStatus = 'procedural_fallback';
  private gltfLoadGen = 0;

  // AI decision timer (avoids hammering every frame)
  private aiTeamAttackTimer = 0;
  private goalCelebrationScorer: PlayerEntity | null = null;

  constructor(
    container: HTMLElement,
    homeTeam: TeamDef,
    awayTeam: TeamDef,
    settings: GameSettings,
    onSnapshot: (snap: HudSnapshot) => void,
    onMatchEnd: (snap: HudSnapshot) => void
  ) {
    this.container = container;
    this.homeTeam = homeTeam;
    this.awayTeam = awayTeam;
    this.settings = { ...settings };
    this.onSnapshot = onSnapshot;
    this.onMatchEnd = onMatchEnd;
    this.audio = new StadiumAudio();
    this.audio.setMuted(settings.muted);
    this.audio.setVolumes(settings.sfxVolume, settings.musicVolume, settings.commentaryVolume);
    this.audio.setMenuMusicActive(true);
    this.homeFormation = settings.formation;
    this.homeBench = homeTeam.bench.map((b) => ({ ...b }));

    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && settings.graphicsQuality !== 'eco',
      alpha: false,
      powerPreference: settings.batterySaver ? 'low-power' : 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    const clearColors = { day: '#9bd0f7', sunset: '#d9a578', night: '#172e50' };
    this.renderer.setClearColor(clearColors[settings.lightingMode] || '#9bd0f7', 1);
    const targetDpr =
      this.isSoftwareGl || settings.graphicsQuality === 'eco'
        ? 1
        : settings.graphicsQuality === 'balanced'
          ? Math.min(window.devicePixelRatio || 1, 1.5)
          : Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(targetDpr);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && settings.graphicsQuality !== 'eco';
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    this.anisotropy =
      this.isSoftwareGl || settings.graphicsQuality === 'eco'
        ? 1
        : Math.min(4, Math.max(1, this.renderer.capabilities.getMaxAnisotropy()));
    const maxTexSize = this.renderer.capabilities.maxTextureSize || 2048;
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';

    this.scene = new THREE.Scene();

    // Outdoor stadium uses calibrated Ambient + Sky/Turf Hemisphere + Sun/Floodlight + Rim lighting
    // (no RoomEnvironment indoor white lightbox, which overwrites envMapIntensity in Three.js r188 and bleaches grass white).
    this.scene.environment = null;

    const aspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(42, aspect, 0.5, 420);
    this.camera.position.set(0, 15, 36);
    _curLookAt.set(0, 1.2, 0);
    this.camera.lookAt(_curLookAt);

    // Build Stade du 4-Août
    const effectivePitchMax = settings.graphicsQuality === 'eco' ? 1024 : maxTexSize;
    this.stadium = buildStadium(this.scene, this.anisotropy, settings.lightingMode, effectivePitchMax);
    this.stadium.setShadowQuality(settings.graphicsQuality === 'high' ? 2048 : 1024);

    // Build Ball
    const { map: ballMap, bumpMap: ballBump } = createBallTexture(this.anisotropy);
    const ballGeo = new THREE.SphereGeometry(BALL_RADIUS, 20, 16);
    const ballMat = new THREE.MeshStandardMaterial({
      map: ballMap,
      bumpMap: ballBump,
      bumpScale: 0.015,
      roughness: 0.42,
      metalness: 0.06,
    });
    this.ballMesh = new THREE.Mesh(ballGeo, ballMat);
    this.ballMesh.castShadow = true;
    this.ballMesh.position.set(0, BALL_RADIUS, 0);
    this.scene.add(this.ballMesh);

    const bShadowGeo = new THREE.CircleGeometry(BALL_RADIUS * 1.6, 16);
    const bShadowMat = new THREE.MeshBasicMaterial({
      color: '#000000',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.ballShadow = new THREE.Mesh(bShadowGeo, bShadowMat);
    this.ballShadow.rotation.x = -Math.PI / 2;
    this.ballShadow.position.set(0, 0.032, 0);
    this.scene.add(this.ballShadow);

    // Active player golden ground ring
    const ringTex = createSelectionRingTexture();
    const ringGeo = new THREE.PlaneGeometry(1.9, 1.9);
    const ringMat = new THREE.MeshBasicMaterial({
      map: ringTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.92,
    });
    this.activeRing = new THREE.Mesh(ringGeo, ringMat);
    this.activeRing.rotation.x = -Math.PI / 2;
    this.activeRing.position.y = 0.045;
    this.scene.add(this.activeRing);

    const targetMat = new THREE.MeshBasicMaterial({
      color: '#00e676',
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    this.passTargetRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 24), targetMat);
    this.passTargetRing.rotation.x = -Math.PI / 2;
    this.passTargetRing.position.y = 0.04;
    this.scene.add(this.passTargetRing);

    // Particle pool assets
    this.dustGeo = new THREE.SphereGeometry(0.14, 6, 5);
    this.dustMat = new THREE.MeshBasicMaterial({ color: '#c4b898', transparent: true, opacity: 0.55 });
    this.confettiMats = [
      new THREE.MeshBasicMaterial({ color: '#EF2B2D' }),
      new THREE.MeshBasicMaterial({ color: '#FCD116' }),
      new THREE.MeshBasicMaterial({ color: '#009E49' }),
      new THREE.MeshBasicMaterial({ color: '#FFFFFF' }),
    ];
    this.scene.add(this.particleGroup);

    // Spawn visible animated 3D referee
    this.referee = new MatchReferee(this.scene, this.anisotropy);

    // Spawn 22 players
    this.buildTeams();
    this.resetPositionsForKickoff('home');

    // WebGL context loss guard
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    // Pre-warm shaders on GPU
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Input & resize listeners
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    this.lastTime = performance.now();
    this.emitSnapshot();
    this.startLoop();
  }

  private emptyStats(): MatchStats {
    return {
      homeShots: 0,
      awayShots: 0,
      homeOnTarget: 0,
      awayOnTarget: 0,
      homePasses: 0,
      awayPasses: 0,
      homeTackles: 0,
      awayTackles: 0,
      homeFouls: 0,
      awayFouls: 0,
      homeYellow: 0,
      awayYellow: 0,
      homeRed: 0,
      awayRed: 0,
      homePossessionTicks: 0,
      awayPossessionTicks: 0,
    };
  }

  private buildTeams() {
    for (const p of this.players) {
      if (p.gltfRig) {
        p.rig.root.remove(p.gltfRig.root);
        p.gltfRig.dispose();
        p.gltfRig = null;
      }
      this.scene.remove(p.rig.root);
      p.rig.dispose();
    }
    this.players = [];

    const spawnSide = (teamDef: TeamDef, side: 'home' | 'away') => {
      const sign = side === 'home' ? 1 : -1;
      const formationSlots = side === 'home' ? FORMATIONS[this.homeFormation] : FORMATIONS['4-3-3'];
      teamDef.roster.forEach((rawBio, i) => {
        const slot = formationSlots[i] ?? { role: rawBio.role, fx: rawBio.fx, fz: rawBio.fz };
        const bio: PlayerBio = { ...rawBio, role: slot.role, fx: slot.fx, fz: slot.fz };
        const rig = buildPlayerRig(bio, teamDef.kit, this.anisotropy);
        const startX = bio.fx * (HALF_L - 2) * sign;
        const startZ = bio.fz * (HALF_W - 3) * (side === 'home' ? 1 : -1);
        rig.root.position.set(startX, 0, startZ);
        this.scene.add(rig.root);

        this.players.push({
          id: side === 'home' ? i : 11 + i,
          team: side,
          bio,
          rig,
          gltfRig: null,
          x: startX,
          z: startZ,
          vx: 0,
          vz: 0,
          facing: side === 'home' ? Math.PI / 2 : -Math.PI / 2,
          stamina: 1,
          isSprinting: false,
          anim: bio.role === 'GK' ? 'gk_ready' : 'idle',
          animPhase: Math.random() * 6.28,
          actionTimer: 0,
          actionDuration: 0.35,
          kickCooldown: 0,
          tackleDirX: 0,
          tackleDirZ: 0,
          isGk: bio.role === 'GK',
          yellowCards: 0,
          sentOff: false,
          homeAnchorX: startX,
          homeAnchorZ: startZ,
        });
      });
    };

    spawnSide(this.homeTeam, 'home');
    spawnSide(this.awayTeam, 'away');
    this.homeBench = this.homeTeam.bench.map((b) => ({ ...b }));
    this.homeSubsUsed = 0;
    this.activeHomeIndex = 9;

    // Non-blocking optional GLB upgrade if a real model URL/buffer was supplied
    if (this.gltfModelUrl || this.gltfModelBuffer) {
      void this.attachGltfToAllPlayers();
    }
  }

  /**
   * Non-blocking opt-in loader for a real rigged `.glb` player model URL.
   * Keeps the procedural articulated `PlayerRig` active if `url` is empty, missing,
   * or fails to load — never blocks gameplay and never throws 404s by default.
   */
  public async setPlayerModelUrl(url: string | null): Promise<boolean> {
    this.gltfModelBuffer = null;
    if (!url || !url.trim()) {
      this.gltfModelUrl = null;
      this.detachAllGltfRigs();
      this.gltfStatus = 'procedural_fallback';
      return false;
    }
    this.gltfModelUrl = url.trim();
    return this.attachGltfToAllPlayers();
  }

  /** Loads a user-provided local `.glb` File onto all 22 players with fallback on failure. */
  public async loadPlayerModelFile(file: File): Promise<boolean> {
    try {
      const buffer = await file.arrayBuffer();
      this.gltfModelUrl = null;
      this.gltfModelBuffer = { buffer, key: `file:${file.name}:${file.size}` };
      return this.attachGltfToAllPlayers();
    } catch {
      this.gltfStatus = 'error';
      return false;
    }
  }

  public getGltfModelStatus(): GltfModelStatus {
    return this.gltfStatus;
  }

  public getGltfModelSummary(): {
    status: GltfModelStatus;
    sourceLabel: string | null;
    availableStates: AnimState[];
    missingRequiredStates: AnimState[];
    triangleCount: number;
  } {
    const sample = this.players.find((p) => p.gltfRig)?.gltfRig ?? null;
    return {
      status: this.gltfStatus,
      sourceLabel: this.gltfModelBuffer?.key ?? this.gltfModelUrl ?? null,
      availableStates: sample ? [...sample.availableStates] : [],
      missingRequiredStates: sample ? [...sample.missingRequiredStates] : [],
      triangleCount: sample ? sample.triangleCount : 0,
    };
  }

  private detachAllGltfRigs() {
    this.gltfLoadGen += 1;
    for (const p of this.players) {
      if (p.gltfRig) {
        p.rig.root.remove(p.gltfRig.root);
        p.gltfRig.dispose();
        p.gltfRig = null;
      }
      p.rig.hips.visible = true;
    }
  }

  private async attachGltfToPlayer(p: PlayerEntity, gen: number): Promise<boolean> {
    const teamDef = p.team === 'home' ? this.homeTeam : this.awayTeam;
    const opts = {
      isGk: p.isGk,
      kitKey: `${teamDef.id}_${p.isGk ? 'gk' : 'out'}`,
      castShadows: !this.isSoftwareGl && this.settings.graphicsQuality !== 'eco',
      anisotropy: this.anisotropy,
      scale: 1.0, // p.rig.root already applies bio.heightScale * 1.12
    };

    const loaded = this.gltfModelBuffer
      ? await loadGltfPlayerModelFromBuffer(
          this.gltfModelBuffer.buffer,
          this.gltfModelBuffer.key,
          teamDef.kit,
          opts
        )
      : this.gltfModelUrl
        ? await loadGltfPlayerModel(this.gltfModelUrl, teamDef.kit, opts)
        : null;

    if (!loaded) return false;
    if (this.disposed || gen !== this.gltfLoadGen || !this.players.includes(p)) {
      loaded.dispose();
      return false;
    }

    if (p.gltfRig) {
      p.rig.root.remove(p.gltfRig.root);
      p.gltfRig.dispose();
    }
    p.gltfRig = loaded;
    p.rig.hips.visible = false;
    p.rig.root.add(loaded.root);
    loaded.play(p.anim, 1.0);
    return true;
  }

  private async attachGltfToAllPlayers(): Promise<boolean> {
    const gen = ++this.gltfLoadGen;
    this.gltfStatus = 'loading';
    const results = await Promise.all(this.players.map((p) => this.attachGltfToPlayer(p, gen)));
    if (this.disposed || gen !== this.gltfLoadGen) return false;
    const anyLoaded = results.some(Boolean);
    this.gltfStatus = anyLoaded ? 'loaded' : 'procedural_fallback';
    return anyLoaded;
  }

  private animatePlayerVisual(
    p: PlayerEntity,
    state: AnimState,
    progress: number,
    speedNorm: number,
    dt: number,
    speed = 0
  ) {
    if (p.gltfRig) {
      const rate = getGltfPlaybackRate(state, speed);
      p.gltfRig.play(state, rate);
      p.gltfRig.update(dt);
    } else {
      applyPlayerAnimation(p.rig, state, p.animPhase, progress, speedNorm, dt);
    }
  }

  private resetPositionsForKickoff(kickoffTeam: 'home' | 'away') {
    this.owner = null;
    this.ballX = 0;
    this.ballY = BALL_RADIUS;
    this.ballZ = 0;
    this.ballVX = 0;
    this.ballVY = 0;
    this.ballVZ = 0;
    this.ballSpinY = 0;
    this.lastBallPickupCooldown = 0.25;
    this.goalCelebrationScorer = null;
    this.wallPlayerIds = [];
    this.wallJumpTimer = 0;
    this.referee.reset();

    // Attack direction: half 1 home attacks +X, half 2 stays consistent (+X) for crisp mobile play
    for (const p of this.players) {
      const sign = p.team === 'home' ? 1 : -1;
      let tx = p.bio.fx * (HALF_L - 3) * sign;
      let tz = p.bio.fz * (HALF_W - 4) * (p.team === 'home' ? 1 : -1);

      // Keep kickoff team striker right beside ball at center spot
      if (p.team === kickoffTeam && p.bio.fx > -0.05) {
        tx = -1.2 * sign;
        tz = 0;
      } else if (p.team !== kickoffTeam && Math.hypot(tx, tz) < 10.5) {
        tx = -11.5 * sign;
      }

      p.x = tx;
      p.z = tz;
      p.vx = 0;
      p.vz = 0;
      p.facing = p.team === 'home' ? Math.PI / 2 : -Math.PI / 2;
      p.isSprinting = false;
      p.anim = p.isGk ? 'gk_ready' : 'idle';
      p.actionTimer = 0;
      p.kickCooldown = 0;
      p.rig.root.position.set(p.x, 0, p.z);
      p.rig.root.rotation.y = p.facing;
    }

    this.activeHomeIndex = 9;
  }

  // ---- Public API called from React ----

  public setTeams(homeTeam: TeamDef, awayTeam: TeamDef) {
    this.homeTeam = homeTeam;
    this.awayTeam = awayTeam;
    this.buildTeams();
    this.resetPositionsForKickoff('home');
    this.emitSnapshot();
  }

  public startMatch(homeTeam?: TeamDef, awayTeam?: TeamDef, mode: MatchMode = 'quick') {
    this.audio.unlock();
    this.audio.setMenuMusicActive(false);
    this.mode = mode;
    const teamsChanged =
      this.players.length !== 22 ||
      (homeTeam &&
        (homeTeam.id !== this.homeTeam.id ||
          homeTeam.kit.shirtPrimary !== this.homeTeam.kit.shirtPrimary ||
          homeTeam.kit.shirtSecondary !== this.homeTeam.kit.shirtSecondary ||
          homeTeam.kit.pattern !== this.homeTeam.kit.pattern ||
          homeTeam.roster[9]?.name !== this.homeTeam.roster[9]?.name ||
          homeTeam.roster[0]?.name !== this.homeTeam.roster[0]?.name)) ||
      (awayTeam && awayTeam.id !== this.awayTeam.id);
    if (homeTeam && awayTeam && teamsChanged) {
      this.homeTeam = homeTeam;
      this.awayTeam = awayTeam;
      this.buildTeams();
    } else {
      this.homeBench = this.homeTeam.bench.map((b) => ({ ...b }));
      this.homeSubsUsed = 0;
    }
    // Sync canvas dimensions (handles Android URL bar shifts) and verify green pitch material
    this.handleResize();
    this.stadium.verifyPitch(this.settings.lightingMode, false);
    this.renderer.shadowMap.needsUpdate = true;
    this.homeScore = 0;
    this.awayScore = 0;
    this.half = 1;
    this.extraTime = false;
    this.matchClockSec = 0;
    this.stats = this.emptyStats();
    this.goalEvent = null;
    this.cardEvent = null;
    this.cardEventTimer = 0;
    this.restartLabel = null;
    this.wallPlayerIds = [];
    this.wallJumpTimer = 0;
    this.shootoutHome = 0;
    this.shootoutAway = 0;
    this.shootoutTurn = 'home';
    this.shootoutHistory = [];
    this.shootoutKickInFlight = false;
    this.shootoutResolveTimer = 0;
    this.shootoutKickScored = false;
    this.shootoutNextDelay = 0;
    this.shotCharge = 0;
    this.passCharge = 0;
    for (const p of this.players) {
      p.stamina = 1;
      p.yellowCards = 0;
      p.sentOff = false;
      p.rig.root.visible = true;
      p.rig.root.position.y = 0;
    }

    if (mode === 'training') {
      this.setupTrainingSpot();
      this.phase = 'playing';
      this.crowdExcitement = 0.1;
      this.audio.speakCommentary(
        `Session d'entraînement au Stade du 4-Août avec les ${this.homeTeam.shortName}. À vous de jouer !`,
        'intro',
        'high'
      );
    } else {
      this.resetPositionsForKickoff('home');
      this.phase = 'kickoff';
      this.phaseTimer = 1.25;
      this.crowdExcitement = 0.38;
      this.audio.playWhistle('short');
      this.audio.speakCommentary(
        `Bienvenue au Stade du 4-Août ! Match entre ${this.homeTeam.name} et ${this.awayTeam.name}. Coup d'envoi !`,
        'intro',
        'high'
      );
    }
    this.emitSnapshot();
  }

  private setupTrainingSpot() {
    this.owner = null;
    this.restartLabel = null;
    this.goalEvent = null;
    const striker = this.players[9];
    for (const p of this.players) {
      if (p.team === 'away' && !p.isGk) {
        // Keep away outfielders farther back so training is open & fun
        p.x = -26 - (p.id % 5) * 4;
        p.z = ((p.id % 4) - 1.5) * 10;
      } else if (p.isGk && p.team === 'away') {
        p.x = HALF_L - 1.5;
        p.z = 0;
      } else if (p.team === 'home') {
        p.x = p.id === 9 ? 20 : 12 + (p.id % 3) * 4;
        p.z = p.id === 9 ? 0 : ((p.id % 5) - 2) * 8;
      }
      p.vx = 0;
      p.vz = 0;
      p.rig.root.position.set(p.x, 0, p.z);
    }
    if (striker) {
      this.activeHomeIndex = striker.id;
      this.owner = striker;
      this.ballX = striker.x + 0.8;
      this.ballZ = striker.z;
      this.ballY = BALL_RADIUS;
      this.ballVX = 0;
      this.ballVY = 0;
      this.ballVZ = 0;
    }
  }

  public applyFormation(formation: FormationId) {
    this.homeFormation = formation;
    const slots = FORMATIONS[formation];
    for (let i = 0; i < 11; i++) {
      const p = this.players[i];
      if (!p || !slots[i]) continue;
      p.bio.role = slots[i].role;
      p.bio.fx = slots[i].fx;
      p.bio.fz = slots[i].fz;
      p.homeAnchorX = slots[i].fx * (HALF_L - 2);
      p.homeAnchorZ = slots[i].fz * (HALF_W - 3);
    }
    this.emitSnapshot();
  }

  public makeSubstitution(fieldIndex: number, benchIndex: number): boolean {
    if (this.homeSubsUsed >= this.homeMaxSubs) return false;
    const p = this.players[fieldIndex];
    const incoming = this.homeBench[benchIndex];
    if (!p || p.team !== 'home' || p.isGk || p.sentOff || !incoming) return false;

    const outgoingBio: PlayerBio = { ...p.bio };
    const newBio: PlayerBio = {
      ...incoming,
      role: p.bio.role,
      fx: p.bio.fx,
      fz: p.bio.fz,
    };

    // Rebuild 3D rig with incoming player's real BR jersey name, number & look
    if (p.gltfRig) {
      p.rig.root.remove(p.gltfRig.root);
      p.gltfRig.dispose();
      p.gltfRig = null;
    }
    this.scene.remove(p.rig.root);
    p.rig.dispose();
    const newRig = buildPlayerRig(newBio, this.homeTeam.kit, this.anisotropy);
    newRig.root.position.set(p.x, 0, p.z);
    newRig.root.rotation.y = p.facing;
    this.scene.add(newRig.root);

    p.rig = newRig;
    p.bio = newBio;
    p.stamina = 1.0;
    p.yellowCards = 0;
    if (this.gltfModelUrl || this.gltfModelBuffer) {
      void this.attachGltfToPlayer(p, this.gltfLoadGen);
    }

    // Remove incoming from bench (keep outgoing unavailable)
    this.homeBench.splice(benchIndex, 1);
    this.homeSubsUsed += 1;

    this.audio.speakCommentary(
      `Changement pour ${this.homeTeam.shortName} : ${newBio.name} entre à la place de ${outgoingBio.name}.`,
      'restart',
      'high'
    );
    this.emitSnapshot();
    return true;
  }

  public resumeSecondHalf() {
    this.audio.unlock();
    if (this.half === 3 || this.half === 4) {
      this.half = 4;
      this.resetPositionsForKickoff('away');
      this.audio.speakCommentary("C'est reparti pour la 2e mi-temps de la prolongation !", 'half', 'high');
    } else {
      this.half = 2;
      this.resetPositionsForKickoff('away');
      this.audio.speakCommentary('C’est reparti pour la seconde mi-temps !', 'half', 'high');
    }
    this.stadium.verifyPitch(this.settings.lightingMode, false);
    this.renderer.shadowMap.needsUpdate = true;
    this.phase = 'kickoff';
    this.phaseTimer = 1.0;
    this.audio.playWhistle('short');
    this.emitSnapshot();
  }

  public togglePause() {
    if (
      this.phase === 'playing' ||
      this.phase === 'kickoff' ||
      this.phase === 'out_throw' ||
      this.phase === 'out_corner' ||
      this.phase === 'out_goalkick' ||
      this.phase === 'out_freekick' ||
      this.phase === 'out_penalty'
    ) {
      this.previousPhase = this.phase;
      this.phase = 'paused';
      this.emitSnapshot();
    } else if (this.phase === 'paused') {
      this.stadium.verifyPitch(this.settings.lightingMode, false);
      this.renderer.shadowMap.needsUpdate = true;
      this.phase = this.previousPhase;
      this.emitSnapshot();
    }
  }

  public returnToMenu() {
    this.phase = 'menu';
    this.goalEvent = null;
    this.cardEvent = null;
    this.restartLabel = null;
    this.wallPlayerIds = [];
    this.wallJumpTimer = 0;
    this.extraTime = false;
    this.shootoutHistory = [];
    this.homeScore = 0;
    this.awayScore = 0;
    this.audio.stopCommentary();
    this.audio.setMenuMusicActive(true);
    this.resetPositionsForKickoff('home');
    this.emitSnapshot();
  }

  public updateSettings(partial: Partial<GameSettings>) {
    this.settings = { ...this.settings, ...partial };
    if (partial.muted !== undefined) {
      this.audio.setMuted(partial.muted);
    }
    if (
      partial.sfxVolume !== undefined ||
      partial.musicVolume !== undefined ||
      partial.commentaryVolume !== undefined
    ) {
      this.audio.setVolumes(
        this.settings.sfxVolume,
        this.settings.musicVolume,
        this.settings.commentaryVolume
      );
    }
    if (partial.lightingMode !== undefined) {
      this.stadium.applyLighting(partial.lightingMode);
      const clearColors = { day: '#9bd0f7', sunset: '#d9a578', night: '#172e50' };
      this.renderer.setClearColor(clearColors[partial.lightingMode], 1);
      this.renderer.shadowMap.needsUpdate = true;
    }
    if (partial.formation !== undefined) {
      this.applyFormation(partial.formation);
    }
    if (partial.graphicsQuality !== undefined) {
      const q = partial.graphicsQuality;
      const targetDpr =
        this.isSoftwareGl || q === 'eco'
          ? 1
          : q === 'balanced'
            ? Math.min(window.devicePixelRatio || 1, 1.5)
            : Math.min(window.devicePixelRatio || 1, 2);
      this.renderer.setPixelRatio(targetDpr);
      this.renderer.shadowMap.enabled = !this.isSoftwareGl && q !== 'eco';
      const castPlayerShadows = !this.isSoftwareGl && q !== 'eco';
      for (const p of this.players) {
        p.gltfRig?.setShadowsEnabled(castPlayerShadows);
      }
      this.stadium.setShadowQuality(q === 'high' ? 2048 : 1024);
      this.renderer.shadowMap.needsUpdate = true;
      this.renderer.setSize(
        this.container.clientWidth || window.innerWidth,
        Math.max(1, this.container.clientHeight || window.innerHeight)
      );
      this.stadium.verifyPitch(this.settings.lightingMode, false);
    }
    this.emitSnapshot();
  }

  public setJoystick(x: number, z: number) {
    this.input.moveX = clamp(x, -1, 1);
    this.input.moveZ = clamp(z, -1, 1);
  }

  public setSprint(active: boolean) {
    this.input.sprint = active;
  }

  public beginPass() {
    this.audio.unlock();
    if (this.phase !== 'playing') return;
    this.input.passHeld = true;
    this.passCharge = 0.25;
  }

  public releasePass() {
    if (!this.input.passHeld) return;
    this.input.passHeld = false;
    const power = clamp(this.passCharge, 0.25, 1);
    this.passCharge = 0;
    if (this.phase !== 'playing') return;
    const active = this.players[this.activeHomeIndex];
    if (!this.owner && this.ballY >= 1.1 && this.ballY <= 3.1 && this.distToBall(active) < 3.4) {
      this.executeHeader(active, false, power);
    } else if (this.owner === active || this.distToBall(active) < 2.2) {
      this.executeUserPass(active, power);
    } else {
      // Pressing without ball triggers player switch + quick lunge
      this.switchActivePlayer();
    }
  }

  public beginShoot() {
    this.audio.unlock();
    if (
      this.phase !== 'playing' &&
      this.phase !== 'out_penalty' &&
      !(this.phase === 'shootout' && this.shootoutTurn === 'home' && !this.shootoutKickInFlight && this.shootoutNextDelay <= 0)
    ) {
      return;
    }
    this.input.shootHeld = true;
    this.shotCharge = 0.22;
  }

  public releaseShoot() {
    if (!this.input.shootHeld) return;
    this.input.shootHeld = false;
    const power = clamp(this.shotCharge, 0.25, 1);
    this.shotCharge = 0;
    if (this.phase === 'out_penalty' && this.penaltyTakerIsHome) {
      this.executePenaltyKick(power);
      return;
    }
    if (
      this.phase === 'shootout' &&
      this.shootoutTurn === 'home' &&
      !this.shootoutKickInFlight &&
      this.shootoutNextDelay <= 0
    ) {
      this.executeShootoutKick(power);
      return;
    }
    if (this.phase !== 'playing') return;
    const active = this.players[this.activeHomeIndex];
    if (!this.owner && this.ballY >= 1.1 && this.ballY <= 3.1 && this.distToBall(active) < 3.6) {
      this.executeHeader(active, true, power);
    } else if (this.owner === active || this.distToBall(active) < 2.45) {
      this.executeUserShot(active, power);
    } else {
      // Quick tackle when pressing shoot while defending
      this.executeTackle(active);
    }
  }

  public triggerTackleOrLob() {
    this.audio.unlock();
    if (this.phase !== 'playing') return;
    const active = this.players[this.activeHomeIndex];
    if (this.owner === active || this.distToBall(active) < 2.0) {
      this.executeLobPass(active);
    } else {
      this.executeTackle(active);
    }
  }

  public switchActivePlayer() {
    let bestIdx = this.activeHomeIndex;
    let bestScore = Infinity;
    for (let i = 0; i < 11; i++) {
      const p = this.players[i];
      if (p.isGk || p.sentOff) continue;
      if (i === this.activeHomeIndex) continue;
      const d = Math.hypot(p.x - this.ballX, p.z - this.ballZ);
      if (d < bestScore) {
        bestScore = d;
        bestIdx = i;
      }
    }
    this.activeHomeIndex = bestIdx;
  }

  // ---- Input handlers ----

  private handleResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
  };

  private handleContextRestored = () => {
    // Re-upload all procedural CanvasTextures so pitch, jerseys & track never turn black after WebGL context loss
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (!m) continue;
        const std = m as THREE.MeshStandardMaterial;
        if (std.map) std.map.needsUpdate = true;
        if (std.emissiveMap) std.emissiveMap.needsUpdate = true;
        if (std.bumpMap) std.bumpMap.needsUpdate = true;
        std.needsUpdate = true;
      }
    });
    this.stadium.verifyPitch(this.settings.lightingMode, true);
    this.renderer.shadowMap.needsUpdate = true;
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(code)) {
      e.preventDefault();
    }
    if (this.keyState.has(code)) return;
    this.keyState.add(code);

    if (code === 'Escape' || code === 'KeyP') {
      this.togglePause();
      return;
    }
    if (code === 'KeyQ' || code === 'Tab') {
      this.switchActivePlayer();
    }
    if (code === 'Space' || code === 'KeyB' || code === 'KeyK') {
      this.beginPass();
    }
    if (code === 'KeyJ' || code === 'KeyC' || code === 'Enter') {
      this.beginShoot();
    }
    if (code === 'KeyL' || code === 'KeyX' || code === 'KeyE') {
      this.triggerTackleOrLob();
    }
    if (code === 'ShiftLeft' || code === 'ShiftRight') {
      this.input.sprint = true;
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    const code = e.code;
    this.keyState.delete(code);
    if (code === 'Space' || code === 'KeyB' || code === 'KeyK') {
      this.releasePass();
    }
    if (code === 'KeyJ' || code === 'KeyC' || code === 'Enter') {
      this.releaseShoot();
    }
    if (code === 'ShiftLeft' || code === 'ShiftRight') {
      this.input.sprint = false;
    }
  };

  private getEffectiveMoveInput(): { x: number; z: number } {
    let kx = 0;
    let kz = 0;
    if (this.keyState.has('KeyA') || this.keyState.has('ArrowLeft')) kx -= 1;
    if (this.keyState.has('KeyD') || this.keyState.has('ArrowRight')) kx += 1;
    if (this.keyState.has('KeyW') || this.keyState.has('ArrowUp')) kz -= 1;
    if (this.keyState.has('KeyS') || this.keyState.has('ArrowDown')) kz += 1;

    if (kx !== 0 || kz !== 0) {
      const len = Math.hypot(kx, kz);
      return { x: kx / len, z: kz / len };
    }
    return { x: this.input.moveX, z: this.input.moveZ };
  }

  // ---- Main loop (software-WebGL safe) ----

  private startLoop() {
    this.lastTime = performance.now();
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      if (this.settings.batterySaver && !this.isSoftwareGl && now - this.lastBatteryFrame < 30) {
        this.frameId = requestAnimationFrame(tick);
        return;
      }
      this.lastBatteryFrame = now;
      const rawDt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const dt = Number.isFinite(rawDt) ? clamp(rawDt, 0, 0.05) : 0.016;
      if (rawDt > 0.001) {
        this.fpsAvg = this.fpsAvg * 0.9 + (1 / rawDt) * 0.1;
      }

      this.elapsed += dt;
      if (this.phase !== 'paused') {
        this.update(dt);
      }

      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };
    this.frameId = requestAnimationFrame(tick);
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  // ---- Core Simulation ----

  private update(dt: number) {
    // Update shot/pass charge rings
    if (this.input.shootHeld) {
      this.shotCharge = Math.min(1, this.shotCharge + dt * 1.45);
    }
    if (this.input.passHeld) {
      this.passCharge = Math.min(1, this.passCharge + dt * 1.35);
    }

    if (this.lastBallPickupCooldown > 0) this.lastBallPickupCooldown -= dt;
    if (this.cardEventTimer > 0) {
      this.cardEventTimer -= dt;
      if (this.cardEventTimer <= 0) this.cardEvent = null;
    }
    this.aiTeamAttackTimer += dt;

    // Phase state machine
    if (this.phase === 'kickoff') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.phase = 'playing';
      }
    } else if (this.phase === 'goal') {
      this.phaseTimer -= dt;
      this.crowdExcitement = clamp(this.crowdExcitement - dt * 0.15, 0.45, 1.0);
      if (this.phaseTimer <= 0) {
        this.goalEvent = null;
        if (this.mode === 'training') {
          this.setupTrainingSpot();
          this.phase = 'playing';
        } else {
          const conceding = this.goalCelebrationScorer?.team === 'home' ? 'away' : 'home';
          this.resetPositionsForKickoff(conceding);
          this.phase = 'kickoff';
          this.phaseTimer = 0.95;
          this.audio.playWhistle('short');
        }
      }
    } else if (
      this.phase === 'out_throw' ||
      this.phase === 'out_corner' ||
      this.phase === 'out_goalkick' ||
      this.phase === 'out_freekick'
    ) {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.executeRestart();
      }
    } else if (this.phase === 'out_penalty') {
      // AI penalty kicks automatically after a short beat; home player shoots with Shoot button
      if (!this.penaltyTakerIsHome) {
        this.phaseTimer -= dt;
        if (this.phaseTimer <= 0) {
          this.executePenaltyKick(0.78);
        }
      }
    } else if (this.phase === 'shootout') {
      this.updateShootout(dt);
    } else if (this.phase === 'playing') {
      // Advance match clock (paused in training mode)
      if (this.mode !== 'training') {
        this.matchClockSec += dt;
        const regDur = this.settings.matchDurationSec;
        const halfDur = regDur / 2;
        const etHalfDur = Math.max(15, regDur / 6);
        const etEnd1 = regDur + etHalfDur;
        const etEnd2 = regDur + etHalfDur * 2;

        if (this.half === 1 && this.matchClockSec >= halfDur) {
          this.half = 2;
          this.matchClockSec = halfDur;
          this.phase = 'halftime';
          this.audio.playWhistle('double');
          this.audio.speakCommentary(
            `C'est la mi-temps au Stade du 4-Août ! Score : ${this.homeScore} à ${this.awayScore}.`,
            'half',
            'high'
          );
          this.emitSnapshot();
        } else if (this.half === 2 && this.matchClockSec >= regDur) {
          this.matchClockSec = regDur;
          if (this.mode === 'cup' && this.homeScore === this.awayScore) {
            // Coupe du Burkina: start real extra time (2 short halves) when tied at 90'
            this.half = 3;
            this.extraTime = true;
            this.resetPositionsForKickoff('home');
            this.phase = 'kickoff';
            this.phaseTimer = 1.4;
            this.restartLabel = 'PROLONGATIONS';
            this.audio.playWhistle('double');
            this.audio.speakCommentary(
              'Égalité à la fin du temps réglementaire ! Place aux prolongations !',
              'half',
              'high'
            );
            this.emitSnapshot();
          } else {
            this.finishMatch();
            return;
          }
        } else if (this.half === 3 && this.matchClockSec >= etEnd1) {
          this.matchClockSec = etEnd1;
          this.half = 4;
          this.phase = 'halftime';
          this.audio.playWhistle('double');
          this.audio.speakCommentary('Mi-temps de la prolongation !', 'half', 'high');
          this.emitSnapshot();
        } else if (this.half === 4 && this.matchClockSec >= etEnd2) {
          this.matchClockSec = etEnd2;
          if (this.mode === 'cup' && this.homeScore === this.awayScore) {
            this.startShootout();
          } else {
            this.finishMatch();
            return;
          }
        }
      }

      // Clear kickoff banner once play begins
      if (this.restartLabel === 'PROLONGATIONS' && this.matchClockSec > this.settings.matchDurationSec + 2.5) {
        this.restartLabel = null;
      }

      // Possession tracking
      this.possessionAccum += dt;
      if (this.possessionAccum >= 0.25) {
        this.possessionAccum = 0;
        const possTeam = this.owner ? this.owner.team : this.lastTouchTeam;
        if (possTeam === 'home') this.stats.homePossessionTicks++;
        else this.stats.awayPossessionTicks++;
      }

      // Crowd excitement rises when ball enters either final third
      const danger = clamp((Math.abs(this.ballX) - 24) / 28, 0, 1);
      this.crowdExcitement = THREE.MathUtils.damp(this.crowdExcitement, 0.14 + danger * 0.55, 2.5, dt);
      this.audio.setCrowdExcitement(this.crowdExcitement);

      if (danger > 0.7 && this.owner && this.owner.team === 'home') {
        this.audio.speakCommentary('Attention, grosse occasion !', 'chance', 'low');
      }
    }

    // Animate defensive wall jump arc right after free kick is struck
    if (this.wallJumpTimer > 0) {
      this.wallJumpTimer = Math.max(0, this.wallJumpTimer - dt);
      const jumpProgress = 1 - this.wallJumpTimer / 0.58;
      const jumpY = Math.sin(clamp(jumpProgress, 0, 1) * Math.PI) * 0.78;
      for (const wid of this.wallPlayerIds) {
        const wp = this.players[wid];
        if (wp && !wp.sentOff) {
          wp.rig.root.position.y = jumpY;
        }
      }
      if (this.wallJumpTimer <= 0) {
        for (const wid of this.wallPlayerIds) {
          const wp = this.players[wid];
          if (wp) wp.rig.root.position.y = 0;
        }
        this.wallPlayerIds = [];
      }
    }

    // Update all 22 players
    const isMenuDemo = this.phase === 'menu';
    if (this.phase === 'playing' || isMenuDemo || this.phase === 'goal') {
      this.updatePlayers(dt, isMenuDemo);
    } else if (this.phase !== 'shootout') {
      // Gentle idle animations during kickoff/restarts (wall stands firm facing ball)
      for (const p of this.players) {
        if (p.sentOff) continue;
        p.animPhase += dt * 2.5;
        this.animatePlayerVisual(p, p.isGk ? 'gk_ready' : 'idle', 0, 0, dt);
      }
    }

    // Update ball physics
    this.updateBall(dt, isMenuDemo);

    // Update visible animated 3D referee
    this.referee.update(dt, this.ballX, this.ballZ, this.phase, this.elapsed);

    // Update stadium (flags, crowd bounce, goal net ripple)
    this.stadium.update(this.elapsed, dt, this.crowdExcitement);

    // Update dust/confetti particles
    this.updateParticles(dt);

    // Update active player ring & pass indicator
    this.updateRings();

    // Update DLS broadcast camera
    this.updateCamera(dt);

    // Throttled HUD snapshot emit (~12Hz)
    this.snapshotAccum += dt;
    if (this.snapshotAccum >= 0.082) {
      this.snapshotAccum = 0;
      this.emitSnapshot();
    }
  }

  private updatePlayers(dt: number, isMenuDemo: boolean) {
    // Identify closest outfielder per team to ball for smart pressing/auto-switch
    let closestHome: PlayerEntity | null = null;
    let closestHomeDist = Infinity;
    let closestAway: PlayerEntity | null = null;
    let closestAwayDist = Infinity;

    for (const p of this.players) {
      if (p.isGk) continue;
      const d = Math.hypot(p.x - this.ballX, p.z - this.ballZ);
      if (p.team === 'home' && d < closestHomeDist) {
        closestHomeDist = d;
        closestHome = p;
      } else if (p.team === 'away' && d < closestAwayDist) {
        closestAwayDist = d;
        closestAway = p;
      }
    }

    // Auto-switch active home player if ball is loose & user isn't right next to it
    if (!isMenuDemo && this.phase === 'playing') {
      const cur = this.players[this.activeHomeIndex];
      if (this.owner && this.owner.team === 'home' && !this.owner.isGk) {
        this.activeHomeIndex = this.owner.id;
      } else if (!this.owner && closestHome && cur && cur !== closestHome && !cur.isGk) {
        const curDist = Math.hypot(cur.x - this.ballX, cur.z - this.ballZ);
        if (closestHomeDist + 3.2 < curDist) {
          this.activeHomeIndex = closestHome.id;
        }
      }
    }

    const moveInput = this.getEffectiveMoveInput();
    const ballPossTeam = this.owner ? this.owner.team : this.lastTouchTeam;

    for (const p of this.players) {
      if (p.sentOff) {
        p.rig.root.visible = false;
        continue;
      }
      if (p.kickCooldown > 0) p.kickCooldown -= dt;

      // Celebration phase behavior
      if (this.phase === 'goal') {
        const scorer = this.goalCelebrationScorer;
        if (scorer && p.id === scorer.id) {
          p.anim = 'celebrate';
          p.animPhase += dt * 3.8;
          p.vx *= 0.92;
          p.vz *= 0.92;
          p.facing = dampAngle(p.facing, Math.atan2(this.camera.position.x - p.x, this.camera.position.z - p.z), 6, dt);
        } else if (scorer && p.team === scorer.team && Math.hypot(p.x - scorer.x, p.z - scorer.z) < 16) {
          const dx = scorer.x - p.x;
          const dz = scorer.z - p.z;
          const d = Math.hypot(dx, dz);
          if (d > 2.8) {
            p.vx = (dx / d) * 4.8;
            p.vz = (dz / d) * 4.8;
            p.x += p.vx * dt;
            p.z += p.vz * dt;
            p.facing = dampAngle(p.facing, Math.atan2(p.vx, p.vz), 8, dt);
            p.anim = 'jog';
            p.animPhase += dt * 10;
          } else {
            p.anim = 'celebrate';
            p.animPhase += dt * 3.4;
          }
        } else {
          p.anim = 'idle';
          p.animPhase += dt * 2.0;
        }
        p.rig.root.position.set(p.x, 0, p.z);
        p.rig.root.rotation.y = p.facing;
        this.animatePlayerVisual(p, p.anim, 0, 0, dt);
        continue;
      }

      // Action override timer (shoot, pass, tackle, dive, stumble)
      if (p.actionTimer > 0) {
        p.actionTimer -= dt;
        const progress = 1 - Math.max(0, p.actionTimer / p.actionDuration);

        if (p.anim === 'tackle') {
          const slideSpeed = 10.2 * (1 - progress * 0.72);
          p.x = clamp(p.x + p.tackleDirX * slideSpeed * dt, -HALF_L + 1, HALF_L - 1);
          p.z = clamp(p.z + p.tackleDirZ * slideSpeed * dt, -HALF_W + 1, HALF_W - 1);
          if (Math.random() < 0.45) {
            this.spawnDust(p.x, 0.12, p.z);
          }
          // Check tackle ball win vs foul!
          if (this.distToBall(p) < 1.55 && (!this.owner || this.owner.team !== p.team)) {
            const victim = this.owner;
            const foulChance = this.mode === 'training' || !victim ? 0 : 0.24;
            if (victim && victim.team !== p.team && Math.random() < foulChance && this.phase === 'playing') {
              this.callFoul(p, victim);
              continue;
            }
            this.owner = p;
            this.lastTouchTeam = p.team;
            this.lastTouchPlayer = p;
            if (p.team === 'home') this.stats.homeTackles++;
            else this.stats.awayTackles++;
            this.audio.playTackle();
          }
        } else if (p.anim === 'gk_dive_left' || p.anim === 'gk_dive_right') {
          p.x = clamp(p.x + p.vx * dt, -HALF_L + 0.5, HALF_L - 0.5);
          p.z = clamp(p.z + p.vz * dt, -HALF_W + 1, HALF_W - 1);
          p.vx *= 0.94;
          p.vz *= 0.94;
          // Dive save check
          if (this.distToBall(p) < 1.9 && this.ballY < 2.38 && p.kickCooldown <= 0) {
            const awayX = p.team === 'home' ? 1 : -1;
            this.owner = null;
            this.ballVX = awayX * (11 + Math.random() * 5);
            this.ballVZ = (Math.random() - 0.5) * 10;
            this.ballVY = 4.2 + Math.random() * 2.5;
            this.lastTouchTeam = p.team;
            this.lastTouchPlayer = p;
            this.lastBallPickupCooldown = 0.5;
            p.kickCooldown = 0.85;
            this.audio.playKick(0.6);
            this.audio.speakCommentary('Le gardien réalise un arrêt exceptionnel !', 'save', 'high');
          }
        }

        p.rig.root.position.set(p.x, 0, p.z);
        p.rig.root.rotation.y = p.facing;
        this.animatePlayerVisual(p, p.anim, progress, 0.5, dt);
        continue;
      }

      const isUser = !isMenuDemo && p.team === 'home' && p.id === this.activeHomeIndex && !p.isGk;

      if (p.isGk) {
        this.updateGoalkeeperAI(p, dt);
      } else if (isUser) {
        this.updateUserControlledPlayer(p, moveInput.x, moveInput.z, dt);
      } else {
        const isPresser = (p.team === 'home' && p === closestHome) || (p.team === 'away' && p === closestAway);
        this.updateOutfieldAI(p, isPresser, ballPossTeam, dt, isMenuDemo);
      }

      // Soft body separation so players don't stack inside each other
      for (const other of this.players) {
        if (other.id <= p.id) continue;
        const dx = p.x - other.x;
        const dz = p.z - other.z;
        const dSq = dx * dx + dz * dz;
        if (dSq > 0.001 && dSq < 1.15) {
          const d = Math.sqrt(dSq);
          const push = (1.07 - d) * 0.42;
          const nx = dx / d;
          const nz = dz / d;
          p.x += nx * push;
          p.z += nz * push;
          other.x -= nx * push;
          other.z -= nz * push;
        }
      }

      // Clamp to field bounds (slight margin outside lines allowed for authentic play)
      p.x = clamp(p.x, -HALF_L - 1.5, HALF_L + 1.5);
      p.z = clamp(p.z, -HALF_W - 1.5, HALF_W + 1.5);

      // Update mesh transform & animation
      const speed = Math.hypot(p.vx, p.vz);
      const speedNorm = clamp(speed / 9.2, 0, 1);
      if (speed > 0.35) {
        const targetYaw = Math.atan2(p.vx, p.vz);
        p.facing = dampAngle(p.facing, targetYaw, p.isSprinting ? 13.5 : 11.5, dt);
      }

      p.anim = resolveLocomotionAnim(p.isGk, this.owner === p, p.isSprinting, speed);
      p.animPhase += dt * getStridePhaseRate(p.anim, speed);
      p.rig.root.position.set(p.x, 0, p.z);
      p.rig.root.rotation.y = p.facing;
      this.animatePlayerVisual(p, p.anim, 0, speedNorm, dt, speed);

      // Sprint dust puff feedback
      if (p.anim === 'sprint' && speed > 9.5 && Math.random() < 0.14) {
        this.spawnDust(p.x, 0.06, p.z);
      }
    }
  }

  private updateUserControlledPlayer(p: PlayerEntity, ix: number, iz: number, dt: number) {
    const teamStrength = this.homeTeam.strength;
    const baseMax = (7.4 + p.bio.speedRating * 1.45) * (0.95 + teamStrength * 0.08);
    const inputLen = Math.hypot(ix, iz);
    const sprinting = this.input.sprint && p.stamina > 0.08 && inputLen > 0.15;
    p.isSprinting = sprinting;
    const dribbleFactor =
      this.owner === p
        ? sprinting
          ? USER_SPRINT_DRIBBLE_FACTOR
          : USER_DRIBBLE_FACTOR
        : 1.0;
    const maxSpeed = baseMax * (sprinting ? USER_SPRINT_MULT : 1.0) * dribbleFactor;

    if (sprinting) {
      p.stamina = Math.max(0.05, p.stamina - dt * 0.12);
      if (this.owner === p && Math.abs(p.z) > 15 && this.phase === 'playing') {
        this.audio.speakCommentary('Il accélère sur le côté !', 'sprint', 'low');
      }
    } else {
      p.stamina = Math.min(1, p.stamina + dt * 0.11);
    }

    const moveMag = inputLen > 0.05 ? Math.min(1, inputLen) : 0;
    const tx = moveMag > 0 ? (ix / inputLen) * moveMag * maxSpeed : 0;
    const tz = moveMag > 0 ? (iz / inputLen) * moveMag * maxSpeed : 0;

    const accel = moveMag > 0 ? (sprinting ? 16.5 : 14.0) : 10.0;
    p.vx += (tx - p.vx) * (1 - Math.exp(-accel * dt));
    p.vz += (tz - p.vz) * (1 - Math.exp(-accel * dt));
    p.x += p.vx * dt;
    p.z += p.vz * dt;
  }

  private updateGoalkeeperAI(p: PlayerEntity, dt: number) {
    const goalX = p.team === 'home' ? -HALF_L + 1.4 : HALF_L - 1.4;
    const dirToField = p.team === 'home' ? 1 : -1;

    // Position on angle bisector between ball and goal center
    const distFromGoal = Math.abs(this.ballX - goalX);
    const stepOut = clamp(distFromGoal * 0.12, 0.8, 5.2);
    const targetX = goalX + dirToField * stepOut;
    const targetZ = clamp(this.ballZ * 0.48, -GOAL_HALF_W + 0.65, GOAL_HALF_W - 0.65);

    // Check incoming fast shot to trigger dramatic diving save!
    const ballMovingTowardGoal = p.team === 'home' ? this.ballVX < -9 : this.ballVX > 9;
    if (
      !this.owner &&
      ballMovingTowardGoal &&
      Math.abs(this.ballX - goalX) < 16 &&
      Math.abs(this.ballZ) < GOAL_HALF_W + 2.5 &&
      p.kickCooldown <= 0
    ) {
      const eta = Math.abs((goalX - this.ballX) / this.ballVX);
      if (eta > 0 && eta < 0.72) {
        const predZ = this.ballZ + this.ballVZ * eta;
        const diffZ = predZ - p.z;
        if (Math.abs(diffZ) > 0.9 && Math.abs(predZ) < GOAL_HALF_W + 1.8) {
          p.isSprinting = false;
          p.anim = diffZ > 0 ? (p.team === 'home' ? 'gk_dive_left' : 'gk_dive_right') : (p.team === 'home' ? 'gk_dive_right' : 'gk_dive_left');
          p.actionDuration = 0.62;
          p.actionTimer = 0.62;
          p.vz = Math.sign(diffZ) * clamp(Math.abs(diffZ) * 4.5, 4.5, 9.2);
          p.vx = 0;
          return;
        }
      }
    }

    // If goalkeeper owns ball, quickly clear/distribute to teammate
    if (this.owner === p) {
      p.isSprinting = false;
      p.kickCooldown = 0.5;
      const forwardDir = p.team === 'home' ? 1 : -1;
      const target = this.findBestPassTarget(p, forwardDir, (Math.random() - 0.5) * 0.6);
      if (target) {
        this.kickBallTo(p, target.x, target.z, 19, 3.8);
      } else {
        this.kickBallTo(p, p.x + forwardDir * 28, (Math.random() - 0.5) * 18, 22, 5.0);
      }
      this.audio.playKick(0.65);
      return;
    }

    const dx = targetX - p.x;
    const dz = targetZ - p.z;
    const d = Math.hypot(dx, dz);
    p.isSprinting = d > 3.2;
    const maxS = 7.4;
    const tx = d > 0.2 ? (dx / d) * Math.min(maxS, d * 4.6) : 0;
    const tz = d > 0.2 ? (dz / d) * Math.min(maxS, d * 4.6) : 0;
    p.vx += (tx - p.vx) * (1 - Math.exp(-10 * dt));
    p.vz += (tz - p.vz) * (1 - Math.exp(-10 * dt));
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    p.facing = Math.atan2(this.ballX - p.x, this.ballZ - p.z);
  }

  private updateOutfieldAI(
    p: PlayerEntity,
    isPresser: boolean,
    ballPossTeam: 'home' | 'away',
    dt: number,
    isMenuDemo: boolean
  ) {
    const teamDef = p.team === 'home' ? this.homeTeam : this.awayTeam;
    const dir = p.team === 'home' ? 1 : -1;
    const enemyGoalX = dir * HALF_L;
    const baseSpeed = (6.9 + p.bio.speedRating * 1.45) * (0.92 + teamDef.strength * 0.12);

    // If AI player has the ball
    if (this.owner === p) {
      const distGoal = Math.hypot(enemyGoalX - p.x, -p.z);
      // Shoot when close enough and facing goal
      if (distGoal < 23 && Math.random() < dt * (distGoal < 15 ? 2.4 : 0.85)) {
        const aimZ = (Math.random() < 0.5 ? -1 : 1) * (GOAL_HALF_W * (0.35 + Math.random() * 0.45));
        const power = clamp(0.65 + Math.random() * 0.35, 0.65, 1.0);
        this.kickBallTo(p, enemyGoalX, aimZ, 20 + power * 11, 1.6 + power * 2.2);
        p.isSprinting = false;
        p.anim = 'shoot';
        p.actionDuration = 0.42;
        p.actionTimer = 0.42;
        this.audio.playKick(0.9);
        if (p.team === 'home') {
          this.stats.homeShots++;
          if (Math.abs(aimZ) <= GOAL_HALF_W) this.stats.homeOnTarget++;
        } else {
          this.stats.awayShots++;
          if (Math.abs(aimZ) <= GOAL_HALF_W) this.stats.awayOnTarget++;
        }
        return;
      }

      // Check opponent pressure for smart pass
      let nearestOpp = Infinity;
      for (const o of this.players) {
        if (o.team === p.team) continue;
        const od = Math.hypot(o.x - p.x, o.z - p.z);
        if (od < nearestOpp) nearestOpp = od;
      }
      if ((nearestOpp < 4.5 && Math.random() < dt * 2.6) || (Math.random() < dt * 0.45 && isMenuDemo)) {
        const mate = this.findBestPassTarget(p, dir, (Math.random() - 0.5) * 0.5);
        if (mate) {
          this.kickBallTo(p, mate.x + mate.vx * 0.35, mate.z + mate.vz * 0.35, 16.5, 0.35);
          p.isSprinting = false;
          p.anim = 'pass';
          p.actionDuration = 0.34;
          p.actionTimer = 0.34;
          this.audio.playKick(0.5);
          if (p.team === 'home') this.stats.homePasses++;
          else this.stats.awayPasses++;
          return;
        }
      }

      // Drive forward toward enemy goal — sprint when open space is ahead
      const hasOpenSpace = nearestOpp > 6.5 && distGoal > 16;
      p.isSprinting = hasOpenSpace;
      const carrySpeed = baseSpeed * (hasOpenSpace ? 1.2 : 0.92);
      const tx = enemyGoalX;
      const tz = clamp(p.z * 0.85, -14, 14);
      const dx = tx - p.x;
      const dz = tz - p.z;
      const d = Math.hypot(dx, dz) || 1;
      p.vx += ((dx / d) * carrySpeed - p.vx) * (1 - Math.exp(-8.5 * dt));
      p.vz += ((dz / d) * carrySpeed - p.vz) * (1 - Math.exp(-8.5 * dt));
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      return;
    }

    // Without the ball: Pressing or tactical formation anchor
    let targetX = p.homeAnchorX;
    let targetZ = p.homeAnchorZ;
    let wantsSprint = false;

    if (isPresser && (p.team === 'away' || isMenuDemo || !this.owner || this.owner.team === 'away')) {
      targetX = this.ballX - (this.owner && this.owner.team !== p.team ? dir * 0.6 : 0);
      targetZ = this.ballZ;
      wantsSprint = Math.hypot(targetX - p.x, targetZ - p.z) > 3.2;

      // Occasional AI sliding tackle when chasing opposing ball carrier
      if (this.owner && this.owner.team !== p.team && this.distToBall(p) < 2.6 && Math.random() < dt * 0.65) {
        p.isSprinting = false;
        this.executeTackle(p);
        return;
      }
    } else {
      // Shift tactical formation dynamically with ball position
      const attacking = ballPossTeam === p.team;
      const shiftX = this.ballX * 0.56 + (attacking ? dir * 11 : -dir * 7);
      const baseOffX = p.bio.fx * 42 * dir;
      targetX = clamp(baseOffX + shiftX * 0.72, -HALF_L + 6, HALF_L - 6);
      targetZ = clamp(p.bio.fz * (HALF_W - 6) * (p.team === 'home' ? 1 : -1) + this.ballZ * 0.34, -HALF_W + 4, HALF_W - 4);
    }

    const dx = targetX - p.x;
    const dz = targetZ - p.z;
    const d = Math.hypot(dx, dz);
    if (!wantsSprint && d > 10.5) wantsSprint = true;
    p.isSprinting = wantsSprint;

    const maxS = isPresser
      ? baseSpeed * (wantsSprint ? AI_SPRINT_MULT : 1.06)
      : baseSpeed * (wantsSprint ? 1.18 : AI_RUN_MULT);
    const vxT = d > 0.55 ? (dx / d) * Math.min(maxS, d * 3.8) : 0;
    const vzT = d > 0.55 ? (dz / d) * Math.min(maxS, d * 3.8) : 0;

    p.vx += (vxT - p.vx) * (1 - Math.exp(-8.5 * dt));
    p.vz += (vzT - p.vz) * (1 - Math.exp(-8.5 * dt));
    p.x += p.vx * dt;
    p.z += p.vz * dt;
  }

  // ---- Actions ----

  private executeUserPass(p: PlayerEntity, power: number) {
    const move = this.getEffectiveMoveInput();
    const dirX = Math.hypot(move.x, move.z) > 0.15 ? move.x : Math.sin(p.facing);
    const dirZ = Math.hypot(move.x, move.z) > 0.15 ? move.z : Math.cos(p.facing);
    const target = this.findBestPassTarget(p, dirX, dirZ);

    p.anim = 'pass';
    p.actionDuration = 0.32;
    p.actionTimer = 0.32;
    this.stats.homePasses++;
    this.audio.playKick(0.45 + power * 0.35);
    this.audio.speakCommentary('Bien joué ! Quelle belle passe !', 'pass', 'low');

    if (target) {
      const dist = Math.hypot(target.x - p.x, target.z - p.z);
      const speed = clamp(12 + dist * 0.36 + power * 6, 13, 25);
      this.kickBallTo(p, target.x + target.vx * 0.28, target.z + target.vz * 0.28, speed, power > 0.72 ? 2.1 : 0.25);
    } else {
      this.kickBallTo(p, p.x + dirX * 18, p.z + dirZ * 18, 15 + power * 7, 0.35);
    }
  }

  private isInWingCrossZone(p: PlayerEntity): boolean {
    return p.x > 10 && Math.abs(p.z) > 13;
  }

  private executeLobPass(p: PlayerEntity) {
    const move = this.getEffectiveMoveInput();
    const isCross = this.isInWingCrossZone(p);
    if (isCross) {
      // Real curling wing cross into the penalty box targeting best attacker
      let target: PlayerEntity | null = null;
      let bestX = -Infinity;
      for (const mate of this.players) {
        if (mate.team !== p.team || mate.id === p.id || mate.isGk || mate.sentOff) continue;
        if (mate.x > bestX && mate.x > 18) {
          bestX = mate.x;
          target = mate;
        }
      }
      const tx = target ? clamp(target.x + 2.8, HALF_L - 16, HALF_L - 6) : HALF_L - 9.5;
      const tz = target ? clamp(target.z * 0.45, -7.5, 7.5) : 0;
      p.anim = 'cross';
      p.actionDuration = 0.42;
      p.actionTimer = 0.42;
      p.facing = Math.atan2(tx - p.x, tz - p.z);
      this.stats.homePasses++;
      this.kickBallTo(p, tx, tz, 20.5, 7.6);
      this.ballSpinY = -Math.sign(p.z || 1) * 3.8;
      this.audio.playKick(0.82);
      this.audio.speakCommentary('Centre dans la surface !', 'chance', 'normal');
      return;
    }

    const dirX = Math.hypot(move.x, move.z) > 0.15 ? move.x : 1;
    const dirZ = Math.hypot(move.x, move.z) > 0.15 ? move.z : 0;
    const target = this.findBestPassTarget(p, dirX, dirZ);
    p.anim = 'pass';
    p.actionDuration = 0.36;
    p.actionTimer = 0.36;
    this.stats.homePasses++;
    this.audio.playKick(0.75);
    if (target) {
      this.kickBallTo(p, target.x + 2.5, target.z, 19, 6.4);
    } else {
      this.kickBallTo(p, p.x + dirX * 26, p.z + dirZ * 20, 19, 6.8);
    }
  }

  private executeHeader(p: PlayerEntity, isShot: boolean, power: number) {
    const dir = p.team === 'home' ? 1 : -1;
    const goalX = dir * HALF_L;
    p.anim = 'header';
    p.actionDuration = 0.48;
    p.actionTimer = 0.48;
    this.audio.playKick(0.68);
    this.spawnDust(p.x, 0.1, p.z);

    if (isShot) {
      const move = this.getEffectiveMoveInput();
      const aimZ =
        p.team === 'home'
          ? clamp(move.z * (GOAL_HALF_W * 0.8), -GOAL_HALF_W * 0.88, GOAL_HALF_W * 0.88)
          : (Math.random() < 0.5 ? -1 : 1) * GOAL_HALF_W * 0.55;
      p.facing = Math.atan2(goalX - p.x, aimZ - p.z);
      // Downward snap header with strong velocity toward the net
      this.kickBallTo(p, goalX, aimZ, 19 + power * 8 * p.bio.shotRating, -1.2 + power * 1.4);
      if (p.team === 'home') {
        this.stats.homeShots++;
        this.stats.homeOnTarget++;
      } else {
        this.stats.awayShots++;
        this.stats.awayOnTarget++;
      }
      this.audio.speakCommentary('Quelle tête !', 'shot', 'high');
    } else {
      const mate = this.findBestPassTarget(p, dir, 0);
      if (mate) {
        this.kickBallTo(p, mate.x, mate.z, 14, 1.2);
      } else {
        this.kickBallTo(p, p.x + dir * 14, p.z * 0.5, 13.5, 1.4);
      }
      if (p.team === 'home') this.stats.homePasses++;
      else this.stats.awayPasses++;
      this.audio.speakCommentary('Déviation de la tête !', 'pass', 'low');
    }
  }

  private executeUserShot(p: PlayerEntity, power: number) {
    const move = this.getEffectiveMoveInput();
    const goalX = HALF_L;
    const aimZ = clamp(move.z * (GOAL_HALF_W * 0.86) + p.z * 0.1, -GOAL_HALF_W * 0.92, GOAL_HALF_W * 0.92);
    const shotSpeed = 21 + power * 13.5 * p.bio.shotRating;
    const loft = 1.2 + power * 3.1;

    p.anim = 'shoot';
    p.actionDuration = 0.42;
    p.actionTimer = 0.42;
    p.facing = Math.atan2(goalX - p.x, aimZ - p.z);
    this.kickBallTo(p, goalX, aimZ, shotSpeed, loft);
    this.ballSpinY = -move.z * 4.2;
    this.audio.playKick(0.85 + power * 0.15);
    this.audio.speakCommentary('Quelle frappe !', 'shot', 'normal');
    this.stats.homeShots++;
    if (Math.abs(aimZ) <= GOAL_HALF_W) this.stats.homeOnTarget++;
  }

  private executeTackle(p: PlayerEntity) {
    if (p.actionTimer > 0) return;
    const dx = this.ballX - p.x;
    const dz = this.ballZ - p.z;
    const d = Math.hypot(dx, dz) || 1;
    p.tackleDirX = dx / d;
    p.tackleDirZ = dz / d;
    p.facing = Math.atan2(p.tackleDirX, p.tackleDirZ);
    p.anim = 'tackle';
    p.actionDuration = 0.52;
    p.actionTimer = 0.52;
    this.audio.playTackle();
  }

  private kickBallTo(kicker: PlayerEntity, tx: number, tz: number, speed: number, vy: number) {
    this.owner = null;
    this.lastTouchTeam = kicker.team;
    this.lastTouchPlayer = kicker;
    kicker.kickCooldown = 0.34;
    this.lastBallPickupCooldown = 0.14;

    const dx = tx - this.ballX;
    const dz = tz - this.ballZ;
    const len = Math.hypot(dx, dz) || 1;
    this.ballVX = (dx / len) * speed;
    this.ballVZ = (dz / len) * speed;
    this.ballVY = vy;
    this.ballY = Math.max(this.ballY, BALL_RADIUS + 0.04);
    this.spawnDust(this.ballX, 0.08, this.ballZ);
  }

  private findBestPassTarget(passer: PlayerEntity, dirX: number, dirZ: number): PlayerEntity | null {
    const dl = Math.hypot(dirX, dirZ) || 1;
    const nx = dirX / dl;
    const nz = dirZ / dl;
    let best: PlayerEntity | null = null;
    let bestScore = -Infinity;

    for (const mate of this.players) {
      if (mate.team !== passer.team || mate.id === passer.id || mate.isGk) continue;
      const dx = mate.x - passer.x;
      const dz = mate.z - passer.z;
      const d = Math.hypot(dx, dz);
      if (d < 4 || d > 44) continue;
      const dot = (dx * nx + dz * nz) / d;
      if (dot < -0.15) continue;
      const score = dot * 2.2 - d * 0.025;
      if (score > bestScore) {
        bestScore = score;
        best = mate;
      }
    }
    return best;
  }

  // ---- Ball Physics ----

  private updateBall(dt: number, isMenuDemo: boolean) {
    if (this.owner) {
      // Smooth dribble tether right in front of carrier's boots even during sprint
      const leadDist = 0.72 + Math.hypot(this.owner.vx, this.owner.vz) * 0.032;
      const targetX = this.owner.x + Math.sin(this.owner.facing) * leadDist;
      const targetZ = this.owner.z + Math.cos(this.owner.facing) * leadDist;
      const prevX = this.ballX;
      const prevZ = this.ballZ;
      this.ballX += (targetX - this.ballX) * (1 - Math.exp(-22 * dt));
      this.ballZ += (targetZ - this.ballZ) * (1 - Math.exp(-22 * dt));
      this.ballY = BALL_RADIUS + Math.abs(Math.sin(this.elapsed * 12)) * 0.02;
      this.ballVX = (this.ballX - prevX) / Math.max(dt, 0.001);
      this.ballVZ = (this.ballZ - prevZ) / Math.max(dt, 0.001);
      this.ballVY = 0;
    } else {
      // Free flight physics with subtle Magnus curve & gravity
      if (Math.abs(this.ballSpinY) > 0.05) {
        this.ballVZ += this.ballSpinY * (this.ballVX / 25) * dt * 2.2;
        this.ballSpinY *= Math.exp(-1.5 * dt);
      }

      this.ballX += this.ballVX * dt;
      this.ballZ += this.ballVZ * dt;
      this.ballVY -= 19.6 * dt;
      this.ballY += this.ballVY * dt;

      // Ground bounce & rolling friction
      if (this.ballY <= BALL_RADIUS) {
        this.ballY = BALL_RADIUS;
        if (this.ballVY < -2.2) {
          this.ballVY = -this.ballVY * 0.56;
          this.ballVX *= 0.88;
          this.ballVZ *= 0.88;
        } else {
          this.ballVY = 0;
          const drag = Math.exp(-1.65 * dt);
          this.ballVX *= drag;
          this.ballVZ *= drag;
        }
      } else {
        // Air drag
        const airDrag = Math.exp(-0.28 * dt);
        this.ballVX *= airDrag;
        this.ballVZ *= airDrag;
      }

      // Check goalpost / crossbar collisions
      this.checkGoalpostCollision(HALF_L);
      this.checkGoalpostCollision(-HALF_L);

      // Check ball deflection off jumping free-kick defensive wall
      if (this.wallPlayerIds.length > 0 && this.wallJumpTimer > 0 && this.ballY < 2.65) {
        for (const wid of this.wallPlayerIds) {
          const wp = this.players[wid];
          if (!wp || wp.sentOff) continue;
          const dx = this.ballX - wp.x;
          const dz = this.ballZ - wp.z;
          const d = Math.hypot(dx, dz);
          if (d < 0.62) {
            const nx = dx / (d || 1);
            const nz = dz / (d || 1);
            this.ballX = wp.x + nx * 0.64;
            this.ballZ = wp.z + nz * 0.64;
            const dot = this.ballVX * nx + this.ballVZ * nz;
            if (dot < 0) {
              this.ballVX = (this.ballVX - 1.55 * dot * nx) * 0.65;
              this.ballVZ = (this.ballVZ - 1.55 * dot * nz) * 0.65 + (Math.random() - 0.5) * 4;
              this.ballVY = Math.max(2.0, this.ballVY * 0.7);
              this.lastTouchTeam = wp.team;
              this.lastTouchPlayer = wp;
              this.audio.playKick(0.55);
              this.audio.speakCommentary('Le ballon est contré par le mur !', 'shot', 'normal');
            }
            break;
          }
        }
      }

      // Check aerial headers on crosses/corners inside either penalty box
      if (this.phase === 'playing' && this.lastBallPickupCooldown <= 0 && this.ballY >= 1.25 && this.ballY <= 2.75) {
        if (Math.abs(this.ballX) > HALF_L - 17 && Math.abs(this.ballZ) < 18) {
          for (const p of this.players) {
            if (p.sentOff || p.isGk || p.kickCooldown > 0 || p.actionTimer > 0.05) continue;
            if (p.team === 'home' && p.id === this.activeHomeIndex) continue; // User controls own jump!
            if (this.distToBall(p) < 1.35) {
              const attackingGoal = p.team === 'home' ? this.ballX > 0 : this.ballX < 0;
              if (attackingGoal && Math.random() < 0.72) {
                this.executeHeader(p, true, 0.72);
                break;
              } else if (!attackingGoal) {
                this.executeHeader(p, false, 0.55);
                break;
              }
            }
          }
        }
      }

      // Check player ball pickup / interception (fixed: GK 1.45m reach no longer capped by 1.05m!)
      if (this.phase === 'playing' || isMenuDemo) {
        if (this.lastBallPickupCooldown <= 0 && this.ballY < 1.85) {
          let winner: PlayerEntity | null = null;
          let minD = Infinity;
          for (const p of this.players) {
            if (p.sentOff || p.kickCooldown > 0 || p.actionTimer > 0.12) continue;
            const d = this.distToBall(p);
            const reach = p.isGk ? 1.48 : 1.04;
            if (d < reach && d < minD) {
              minD = d;
              winner = p;
            }
          }
          if (winner) {
            this.owner = winner;
            this.lastTouchTeam = winner.team;
            this.lastTouchPlayer = winner;
          }
        }
      }
    }

    // Check goals & out-of-bounds
    if (this.phase === 'playing' || isMenuDemo) {
      if (Math.abs(this.ballZ) < GOAL_HALF_W && this.ballY < GOAL_HEIGHT + 0.08) {
        if (this.ballX > HALF_L + BALL_RADIUS * 0.85) {
          this.handleGoalScored('home', isMenuDemo);
        } else if (this.ballX < -HALF_L - BALL_RADIUS * 0.85) {
          this.handleGoalScored('away', isMenuDemo);
        }
      } else {
        // Clamp net back stop inside goal
        if (Math.abs(this.ballX) > HALF_L + GOAL_DEPTH) {
          if (this.phase === 'goal') {
            this.ballX = clamp(this.ballX, -HALF_L - GOAL_DEPTH, HALF_L + GOAL_DEPTH);
            this.ballVX *= -0.2;
          }
        }

        // Touchline / Endline out of bounds (in training mode, reset straight back to striker!)
        if (this.phase === 'playing') {
          if (Math.abs(this.ballZ) > HALF_W + 0.6 || (Math.abs(this.ballX) > HALF_L + 0.9 && Math.abs(this.ballZ) >= GOAL_HALF_W)) {
            if (this.mode === 'training') {
              this.setupTrainingSpot();
            } else if (Math.abs(this.ballZ) > HALF_W + 0.6) {
              const throwTeam = this.lastTouchTeam === 'home' ? 'away' : 'home';
              this.restartSpot = {
                x: clamp(this.ballX, -HALF_L + 3, HALF_L - 3),
                z: Math.sign(this.ballZ) * (HALF_W - 0.6),
                team: throwTeam,
              };
              this.owner = null;
              this.ballVX = 0;
              this.ballVZ = 0;
              this.ballVY = 0;
              this.phase = 'out_throw';
              this.phaseTimer = 1.05;
              this.restartLabel = 'TOUCHE';
              this.audio.playWhistle('short');
            } else {
              const defendingTeam = this.ballX > 0 ? 'away' : 'home';
              const isGoalKick = this.lastTouchTeam !== defendingTeam;
              this.owner = null;
              this.ballVX = 0;
              this.ballVZ = 0;
              this.ballVY = 0;
              if (isGoalKick) {
                this.restartSpot = {
                  x: this.ballX > 0 ? HALF_L - 5.5 : -HALF_L + 5.5,
                  z: Math.sign(this.ballZ || 1) * 4.5,
                  team: defendingTeam,
                };
                this.phase = 'out_goalkick';
                this.restartLabel = 'SIX MÈTRES';
              } else {
                this.restartSpot = {
                  x: this.ballX > 0 ? HALF_L - 0.6 : -HALF_L + 0.6,
                  z: Math.sign(this.ballZ || 1) * (HALF_W - 0.6),
                  team: this.lastTouchTeam,
                };
                this.phase = 'out_corner';
                this.restartLabel = 'CORNER';
                this.audio.speakCommentary('Corner ! Attention dans la surface !', 'restart', 'normal');
              }
              this.phaseTimer = 1.15;
              this.audio.playWhistle('short');
            }
          }
        }
      }
    }

    // Dampen ball inside the net after goal
    if (this.phase === 'goal' && Math.abs(this.ballX) > HALF_L) {
      this.ballVX *= 0.86;
      this.ballVZ *= 0.86;
      this.ballX = clamp(this.ballX, -HALF_L - GOAL_DEPTH + 0.3, HALF_L + GOAL_DEPTH - 0.3);
      this.ballZ = clamp(this.ballZ, -GOAL_HALF_W + 0.3, GOAL_HALF_W - 0.3);
    }

    // Keep demo ball looping inside stadium bounds
    if (isMenuDemo && (Math.abs(this.ballX) > HALF_L + 0.8 || Math.abs(this.ballZ) > HALF_W + 0.8)) {
      this.ballX *= 0.85;
      this.ballZ *= 0.85;
      this.ballVX *= -0.7;
      this.ballVZ *= -0.7;
    }

    // Update ball mesh transform & rolling rotation
    this.ballMesh.position.set(this.ballX, this.ballY, this.ballZ);
    const groundSpeed = Math.hypot(this.ballVX, this.ballVZ);
    if (groundSpeed > 0.1) {
      _rollAxis.set(this.ballVZ / groundSpeed, 0, -this.ballVX / groundSpeed);
      _rollQuat.setFromAxisAngle(_rollAxis, (groundSpeed * dt) / BALL_RADIUS);
      this.ballMesh.quaternion.premultiply(_rollQuat);
    }

    // Contact shadow shrinks subtly as ball rises into air
    const heightScale = clamp(1 - this.ballY * 0.12, 0.4, 1.0);
    this.ballShadow.position.set(this.ballX, 0.032, this.ballZ);
    this.ballShadow.scale.setScalar(heightScale);
    (this.ballShadow.material as THREE.MeshBasicMaterial).opacity = 0.42 * heightScale;
  }

  private checkGoalpostCollision(goalX: number) {
    const postR = 0.08 + BALL_RADIUS;
    for (const zSign of [-1, 1]) {
      const pz = zSign * GOAL_HALF_W;
      const dx = this.ballX - goalX;
      const dz = this.ballZ - pz;
      const d = Math.hypot(dx, dz);
      if (d < postR && this.ballY < GOAL_HEIGHT + 0.15) {
        const nx = dx / (d || 1);
        const nz = dz / (d || 1);
        this.ballX = goalX + nx * postR;
        this.ballZ = pz + nz * postR;
        const dot = this.ballVX * nx + this.ballVZ * nz;
        if (dot < 0) {
          this.ballVX -= 1.65 * dot * nx;
          this.ballVZ -= 1.65 * dot * nz;
          this.audio.playPostClang();
        }
      }
    }
    // Crossbar
    if (
      Math.abs(this.ballX - goalX) < postR &&
      Math.abs(this.ballY - GOAL_HEIGHT) < postR &&
      Math.abs(this.ballZ) < GOAL_HALF_W + 0.1
    ) {
      this.ballVY = -Math.abs(this.ballVY) * 0.65 - 1.5;
      this.ballVX *= -0.75;
      this.audio.playPostClang();
    }
  }

  private handleGoalScored(scoringTeam: 'home' | 'away', isMenuDemo: boolean) {
    if (isMenuDemo) {
      this.stadium.triggerGoalRipple(scoringTeam === 'home' ? 'right' : 'left', 1.1);
      this.resetPositionsForKickoff(scoringTeam === 'home' ? 'away' : 'home');
      return;
    }

    this.owner = null;
    this.stadium.triggerGoalRipple(scoringTeam === 'home' ? 'right' : 'left', 1.25);

    if (scoringTeam === 'home') this.homeScore++;
    else this.awayScore++;

    // Choose scorer (last touch on scoring team, else striker)
    let scorer = this.lastTouchPlayer && this.lastTouchPlayer.team === scoringTeam
      ? this.lastTouchPlayer
      : this.players.find((p) => p.team === scoringTeam && p.bio.role === 'FWD') ?? this.players[9];

    this.goalCelebrationScorer = scorer;
    this.goalEvent = {
      team: scoringTeam,
      scorerName: scorer.bio.name,
      scorerNumber: scorer.bio.number,
      minute: this.getMatchMinute(),
    };
    this.phase = 'goal';
    this.phaseTimer = this.mode === 'training' ? 1.8 : 2.8;
    this.crowdExcitement = 1.0;
    this.audio.playGoalRoar();
    this.audio.playWhistle('short');
    this.audio.speakCommentary(
      `BUUUUT ! Quel magnifique but de ${scorer.bio.name} !`,
      'goal',
      'high'
    );

    // Burst Burkina-colored confetti around goal mouth
    this.spawnConfetti(scoringTeam === 'home' ? HALF_L - 2 : -HALF_L + 2, 2.2, 0);
    this.emitSnapshot();
  }

  private callFoul(offender: PlayerEntity, victim: PlayerEntity) {
    this.owner = null;
    this.ballVX = 0;
    this.ballVY = 0;
    this.ballVZ = 0;
    this.ballX = victim.x;
    this.ballZ = victim.z;
    this.ballY = BALL_RADIUS;

    if (offender.team === 'home') this.stats.homeFouls++;
    else this.stats.awayFouls++;

    // Issue yellow / second-yellow red card probabilistically
    const cardRoll = Math.random();
    if (cardRoll < 0.42) {
      offender.yellowCards += 1;
      const isRed = offender.yellowCards >= 2;
      if (isRed) {
        offender.sentOff = true;
        offender.rig.root.visible = false;
        if (offender.team === 'home') {
          this.stats.homeRed++;
          if (offender.id === this.activeHomeIndex) {
            this.switchActivePlayer();
          }
        } else {
          this.stats.awayRed++;
        }
      } else {
        if (offender.team === 'home') this.stats.homeYellow++;
        else this.stats.awayYellow++;
      }
      this.cardEvent = {
        team: offender.team,
        playerName: offender.bio.name,
        playerNumber: offender.bio.number,
        type: isRed ? 'red' : 'yellow',
        reason: isRed ? 'Deuxième avertissement' : 'Tacle irrégulier',
        minute: this.getMatchMinute(),
      };
      this.cardEventTimer = 3.2;
      this.referee.showCard(isRed ? 'red' : 'yellow', offender.x, offender.z);
      this.audio.speakCommentary(
        isRed
          ? `Carton rouge ! ${offender.bio.name} est expulsé !`
          : `Carton jaune pour ${offender.bio.name} après ce tacle !`,
        'card',
        'high'
      );
    }

    // Check if foul happened inside the defending team's penalty box
    const victimAttackingRight = victim.team === 'home';
    const inPenaltyBox = victimAttackingRight
      ? victim.x > HALF_L - 16.5 && Math.abs(victim.z) < 20.15
      : victim.x < -HALF_L + 16.5 && Math.abs(victim.z) < 20.15;

    this.audio.playWhistle('foul');

    if (inPenaltyBox) {
      const spotX = victimAttackingRight ? HALF_L - 11 : -HALF_L + 11;
      this.penaltyTakerIsHome = victimAttackingRight;
      this.restartSpot = { x: spotX, z: 0, team: victim.team };
      this.ballX = spotX;
      this.ballZ = 0;
      this.phase = 'out_penalty';
      this.phaseTimer = 1.6;
      this.restartLabel = 'PENALTY !';
      this.audio.speakCommentary('Penalty ! Quelle faute dans la surface !', 'foul', 'high');

      // Place taker & opposing GK at the spot
      victim.x = spotX + (victimAttackingRight ? -1.1 : 1.1);
      victim.z = 0;
      victim.facing = victimAttackingRight ? Math.PI / 2 : -Math.PI / 2;
      victim.rig.root.position.set(victim.x, 0, victim.z);
      const oppGk = this.players.find((x) => x.isGk && x.team !== victim.team);
      if (oppGk) {
        oppGk.x = victimAttackingRight ? HALF_L - 0.8 : -HALF_L + 0.8;
        oppGk.z = 0;
        oppGk.rig.root.position.set(oppGk.x, 0, oppGk.z);
      }
      if (victim.team === 'home') this.activeHomeIndex = victim.id;
    } else {
      this.restartSpot = { x: victim.x, z: victim.z, team: victim.team };
      this.phase = 'out_freekick';
      this.phaseTimer = 1.65;
      this.wallPlayerIds = [];
      this.wallJumpTimer = 0;

      // Form animated 3-4 player defensive wall at 9.15m for dangerous free kicks
      const attackDir = victim.team === 'home' ? 1 : -1;
      const targetGoalX = attackDir * HALF_L;
      const distToGoal = Math.hypot(targetGoalX - victim.x, -victim.z);
      if (distToGoal < 30) {
        const gdx = (targetGoalX - victim.x) / (distToGoal || 1);
        const gdz = -victim.z / (distToGoal || 1);
        const perpX = -gdz;
        const perpZ = gdx;
        const wallCenterX = clamp(victim.x + gdx * 9.15, -HALF_L + 4, HALF_L - 4);
        const wallCenterZ = clamp(victim.z + gdz * 9.15, -HALF_W + 4, HALF_W - 4);
        const defenders = this.players
          .filter((p) => p.team !== victim.team && !p.isGk && !p.sentOff)
          .sort((a, b) => Math.hypot(a.x - wallCenterX, a.z - wallCenterZ) - Math.hypot(b.x - wallCenterX, b.z - wallCenterZ))
          .slice(0, distToGoal < 22 ? 4 : 3);
        const spacing = 0.78;
        const halfSpan = ((defenders.length - 1) * spacing) / 2;
        defenders.forEach((def, idx) => {
          const off = idx * spacing - halfSpan;
          def.x = clamp(wallCenterX + perpX * off, -HALF_L + 2, HALF_L - 2);
          def.z = clamp(wallCenterZ + perpZ * off, -HALF_W + 2, HALF_W - 2);
          def.vx = 0;
          def.vz = 0;
          def.facing = Math.atan2(victim.x - def.x, victim.z - def.z);
          def.anim = 'idle';
          def.actionTimer = 0;
          def.rig.root.position.set(def.x, 0, def.z);
          def.rig.root.rotation.y = def.facing;
          this.wallPlayerIds.push(def.id);
        });
        this.restartLabel = 'COUP FRANC · MUR À 9M15';
      } else {
        this.restartLabel = 'COUP FRANC';
      }

      if (!this.cardEvent) {
        this.audio.speakCommentary("Faute sifflée par l'arbitre ! Coup franc.", 'foul', 'normal');
      }
    }
    this.emitSnapshot();
  }

  private executePenaltyKick(power: number) {
    const isHome = this.penaltyTakerIsHome;
    const goalX = isHome ? HALF_L : -HALF_L;
    const move = this.getEffectiveMoveInput();
    const aimZ = isHome
      ? clamp(move.z * (GOAL_HALF_W * 0.84), -GOAL_HALF_W * 0.9, GOAL_HALF_W * 0.9)
      : (Math.random() < 0.5 ? -1 : 1) * GOAL_HALF_W * (0.45 + Math.random() * 0.38);

    const activeHome = this.players[this.activeHomeIndex];
    const taker =
      isHome && activeHome && !activeHome.isGk && !activeHome.sentOff
        ? activeHome
        : (this.players.find((p) => p.team === (isHome ? 'home' : 'away') && !p.isGk && !p.sentOff) ??
          this.players[9]);
    this.kickBallTo(taker, goalX, aimZ, 26 + power * 8, 1.8 + power * 1.4);
    taker.anim = 'shoot';
    taker.actionDuration = 0.44;
    taker.actionTimer = 0.44;
    this.restartLabel = null;
    this.audio.playKick(0.95);
    if (isHome) {
      this.stats.homeShots++;
      this.stats.homeOnTarget++;
    } else {
      this.stats.awayShots++;
      this.stats.awayOnTarget++;
    }
    this.audio.speakCommentary('Quelle frappe sur le penalty !', 'shot', 'high');
    this.phase = 'playing';
  }

  private executeRestart() {
    const { x, z, team } = this.restartSpot;
    this.restartLabel = null;
    this.ballX = x;
    this.ballZ = z;
    this.ballY = BALL_RADIUS;

    // Pick closest non-sent-off teammate to spot
    let taker: PlayerEntity | null = null;
    let bestD = Infinity;
    for (const p of this.players) {
      if (p.team !== team || p.sentOff) continue;
      if (this.phase === 'out_goalkick' && p.isGk) {
        taker = p;
        break;
      }
      if (p.isGk) continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bestD) {
        bestD = d;
        taker = p;
      }
    }

    if (taker) {
      taker.x = x;
      taker.z = z;
      if (team === 'home' && !taker.isGk) this.activeHomeIndex = taker.id;
      const dir = team === 'home' ? 1 : -1;
      const mate = this.findBestPassTarget(taker, dir, -Math.sign(z) * 0.4);
      if (this.phase === 'out_freekick' && Math.abs(x - dir * HALF_L) < 30) {
        // Direct shot on goal over/past the defensive wall
        this.kickBallTo(taker, dir * HALF_L, (Math.random() - 0.5) * GOAL_HALF_W * 1.2, 24.5, 4.1);
        if (this.wallPlayerIds.length > 0) {
          this.wallJumpTimer = 0.58;
        }
      } else if (mate) {
        this.wallPlayerIds = [];
        this.kickBallTo(
          taker,
          mate.x,
          mate.z,
          this.phase === 'out_throw' ? 12 : 17.5,
          this.phase === 'out_corner' ? 5.8 : 2.2
        );
      } else {
        this.wallPlayerIds = [];
        this.kickBallTo(taker, x + dir * 16, 0, 15, 3.0);
      }
      this.audio.playKick(0.5);
    }

    this.phase = 'playing';
  }

  // ---- Finish Match & Interactive Coupe du Burkina Penalty Shootout ----

  private finishMatch() {
    this.phase = 'fulltime';
    this.restartLabel = null;
    this.audio.playWhistle('fulltime');
    let endMsg: string;
    if (this.shootoutHistory.length > 0 && this.shootoutHome !== this.shootoutAway) {
      endMsg =
        this.shootoutHome > this.shootoutAway
          ? `Victoire de ${this.homeTeam.name} aux tirs au but (${this.shootoutHome} à ${this.shootoutAway}) !`
          : `${this.awayTeam.name} remporte la séance de tirs au but (${this.shootoutAway} à ${this.shootoutHome}).`;
    } else if (this.homeScore > this.awayScore) {
      endMsg = `Coup de sifflet final ! Victoire de ${this.homeTeam.name} ${this.homeScore} à ${this.awayScore} !`;
    } else if (this.homeScore < this.awayScore) {
      endMsg = `Fin du match ! ${this.awayTeam.name} l'emporte ${this.awayScore} à ${this.homeScore}.`;
    } else {
      endMsg = `Fin du match ! Score nul ${this.homeScore} partout !`;
    }
    this.audio.speakCommentary(endMsg, 'end', 'high');
    const snap = this.buildSnapshot();
    this.onSnapshot(snap);
    this.onMatchEnd(snap);
  }

  private startShootout() {
    this.phase = 'shootout';
    this.shootoutHome = 0;
    this.shootoutAway = 0;
    this.shootoutHistory = [];
    this.shootoutTurn = 'home';
    this.shootoutKickInFlight = false;
    this.shootoutResolveTimer = 0;
    this.shootoutNextDelay = 0.8;
    this.wallPlayerIds = [];
    this.wallJumpTimer = 0;
    this.restartLabel = 'TIRS AU BUT !';
    this.audio.playWhistle('double');
    this.audio.speakCommentary(
      'Toujours égalité ! Séance de tirs au but au Stade du 4-Août !',
      'half',
      'high'
    );
    this.setupShootoutSpot();
    this.emitSnapshot();
  }

  private setupShootoutSpot() {
    const spotX = HALF_L - 11;
    this.owner = null;
    this.ballX = spotX;
    this.ballY = BALL_RADIUS;
    this.ballZ = 0;
    this.ballVX = 0;
    this.ballVY = 0;
    this.ballVZ = 0;
    this.ballSpinY = 0;

    // Position all non-involved players around center circle watching the shootout
    for (const p of this.players) {
      if (p.sentOff) continue;
      p.vx = 0;
      p.vz = 0;
      p.actionTimer = 0;
      p.rig.root.position.y = 0;
      const sideOff = p.team === 'home' ? -4 : -1;
      const zOff = ((p.id % 11) - 5) * 1.4;
      p.x = sideOff;
      p.z = zOff;
      p.facing = Math.PI / 2;
      p.anim = p.isGk ? 'gk_ready' : 'idle';
      p.rig.root.position.set(p.x, 0, p.z);
      p.rig.root.rotation.y = p.facing;
    }

    const takerTeam = this.shootoutTurn;
    const defTeam = takerTeam === 'home' ? 'away' : 'home';
    const taker =
      this.players.find((p) => p.team === takerTeam && !p.isGk && !p.sentOff && p.bio.role === 'FWD') ??
      this.players.find((p) => p.team === takerTeam && !p.isGk && !p.sentOff) ??
      this.players[takerTeam === 'home' ? 9 : 20];
    const gk =
      this.players.find((p) => p.team === defTeam && p.isGk) ??
      this.players[defTeam === 'home' ? 0 : 11];

    if (taker) {
      taker.x = spotX - 1.4;
      taker.z = 0;
      taker.facing = Math.PI / 2;
      taker.rig.root.position.set(taker.x, 0, taker.z);
      taker.rig.root.rotation.y = taker.facing;
      if (takerTeam === 'home') this.activeHomeIndex = taker.id;
    }
    if (gk) {
      gk.x = HALF_L - 0.7;
      gk.z = 0;
      gk.facing = -Math.PI / 2;
      gk.anim = 'gk_ready';
      gk.rig.root.position.set(gk.x, 0, gk.z);
      gk.rig.root.rotation.y = gk.facing;
    }
    this.penaltyTakerIsHome = takerTeam === 'home';
  }

  private executeShootoutKick(power: number) {
    const takerTeam = this.shootoutTurn;
    const defTeam = takerTeam === 'home' ? 'away' : 'home';
    const taker =
      this.players.find((p) => p.team === takerTeam && !p.isGk && !p.sentOff && p.bio.role === 'FWD') ??
      this.players.find((p) => p.team === takerTeam && !p.isGk && !p.sentOff) ??
      this.players[takerTeam === 'home' ? 9 : 20];
    const gk =
      this.players.find((p) => p.team === defTeam && p.isGk) ??
      this.players[defTeam === 'home' ? 0 : 11];

    const move = this.getEffectiveMoveInput();
    const aimZ =
      takerTeam === 'home'
        ? clamp(move.z * (GOAL_HALF_W * 0.86), -GOAL_HALF_W * 0.94, GOAL_HALF_W * 0.94)
        : (Math.random() < 0.5 ? -1 : 1) * GOAL_HALF_W * (0.4 + Math.random() * 0.5);

    // Goalkeeper guesses left/right/center
    const diveSide = Math.random() < 0.42 ? 1 : Math.random() < 0.84 ? -1 : 0;
    const keeperGuessZ = diveSide * (GOAL_HALF_W * 0.65);
    const saved = Math.abs(aimZ - keeperGuessZ) < 1.15 && power < 0.92;
    this.shootoutKickScored = !saved && Math.abs(aimZ) <= GOAL_HALF_W;

    if (gk) {
      if (diveSide !== 0) {
        gk.anim = diveSide > 0 ? 'gk_dive_left' : 'gk_dive_right';
        gk.actionDuration = 0.72;
        gk.actionTimer = 0.72;
        gk.vz = diveSide * 5.2;
      }
    }

    if (taker) {
      taker.anim = 'shoot';
      taker.actionDuration = 0.45;
      taker.actionTimer = 0.45;
      this.kickBallTo(taker, HALF_L, aimZ, 26 + power * 8, saved ? 1.5 : 1.8 + power * 1.4);
    }

    this.shootoutKickInFlight = true;
    this.shootoutResolveTimer = 0.95;
    this.audio.playKick(0.95);
    this.audio.speakCommentary(
      takerTeam === 'home' ? `Tir au but de ${taker?.bio.name ?? 'BFA'} !` : 'Tir au but adverse !',
      'shot',
      'high'
    );
  }

  private hasShootoutWinner(): boolean {
    const homeTaken = this.shootoutHistory.filter((k) => k.team === 'home').length;
    const awayTaken = this.shootoutHistory.filter((k) => k.team === 'away').length;
    if (homeTaken <= 5 && awayTaken <= 5) {
      const homeLeft = 5 - homeTaken;
      const awayLeft = 5 - awayTaken;
      if (this.shootoutHome > this.shootoutAway + awayLeft) return true;
      if (this.shootoutAway > this.shootoutHome + homeLeft) return true;
      return false;
    }
    // Sudden death: decided only after both teams have taken the same number of kicks
    return homeTaken === awayTaken && this.shootoutHome !== this.shootoutAway;
  }

  private updateShootout(dt: number) {
    // Animate players & GK dive cleanly
    for (const p of this.players) {
      if (p.sentOff) continue;
      if (p.actionTimer > 0) {
        p.actionTimer -= dt;
        const progress = 1 - Math.max(0, p.actionTimer / Math.max(0.01, p.actionDuration));
        if (p.anim === 'gk_dive_left' || p.anim === 'gk_dive_right') {
          p.z = clamp(p.z + p.vz * dt, -GOAL_HALF_W + 0.5, GOAL_HALF_W - 0.5);
          p.vz *= 0.93;
          p.rig.root.position.set(p.x, 0, p.z);
        }
        this.animatePlayerVisual(p, p.anim, progress, 0.5, dt);
      } else {
        p.animPhase += dt * 2.4;
        this.animatePlayerVisual(p, p.isGk ? 'gk_ready' : 'idle', 0, 0, dt);
      }
    }

    if (this.shootoutKickInFlight) {
      this.shootoutResolveTimer -= dt;
      if (this.shootoutResolveTimer <= 0.42 && !this.shootoutKickScored && this.ballX > HALF_L - 2.6) {
        // Deflect saved shot away cleanly
        this.ballVX = -Math.abs(this.ballVX) * 0.55;
        this.ballVY = Math.max(2.5, this.ballVY);
      }
      if (this.shootoutResolveTimer <= 0) {
        this.shootoutKickInFlight = false;
        this.shootoutHistory.push({ team: this.shootoutTurn, scored: this.shootoutKickScored });
        if (this.shootoutKickScored) {
          if (this.shootoutTurn === 'home') this.shootoutHome++;
          else this.shootoutAway++;
          this.stadium.triggerGoalRipple('right', 1.1);
          this.audio.playGoalRoar();
          this.audio.speakCommentary('Et c’est au fond !', 'goal', 'high');
          this.restartLabel = 'MARQUÉ !';
        } else {
          this.audio.playPostClang();
          this.audio.speakCommentary('Arrêt du gardien !', 'save', 'high');
          this.restartLabel = 'ARRÊTÉ !';
        }

        if (this.hasShootoutWinner()) {
          this.finishMatch();
          return;
        }
        this.shootoutTurn = this.shootoutTurn === 'home' ? 'away' : 'home';
        this.shootoutNextDelay = 1.45;
        this.phaseTimer = 1.4;
        this.emitSnapshot();
      }
      return;
    }

    if (this.shootoutNextDelay > 0) {
      this.shootoutNextDelay -= dt;
      if (this.shootoutNextDelay <= 0) {
        this.setupShootoutSpot();
        this.restartLabel =
          this.shootoutTurn === 'home' ? 'À VOUS DE TIRER' : 'TIR ADVERSE...';
        this.emitSnapshot();
      }
      return;
    }

    // AI shoots automatically after brief beat
    if (this.shootoutTurn === 'away') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.phaseTimer = 1.4;
        this.executeShootoutKick(0.62 + Math.random() * 0.28);
      }
    }
  }

  // ---- Particles & Rings ----

  private spawnDust(x: number, y: number, z: number) {
    if (this.particles.length > 48) return;
    const mesh = new THREE.Mesh(this.dustGeo, this.dustMat);
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(0.6 + Math.random() * 0.8);
    this.particleGroup.add(mesh);
    this.particles.push({
      mesh,
      vx: (Math.random() - 0.5) * 2.2,
      vy: 0.9 + Math.random() * 1.4,
      vz: (Math.random() - 0.5) * 2.2,
      life: 0.45,
      maxLife: 0.45,
    });
  }

  private spawnConfetti(x: number, y: number, z: number) {
    for (let i = 0; i < 28; i++) {
      const mat = this.confettiMats[i % this.confettiMats.length];
      const mesh = new THREE.Mesh(this.dustGeo, mat);
      mesh.position.set(x + (Math.random() - 0.5) * 4, y, z + (Math.random() - 0.5) * 8);
      mesh.scale.set(1.3, 0.45, 0.9);
      this.particleGroup.add(mesh);
      this.particles.push({
        mesh,
        vx: (Math.random() - 0.5) * 9,
        vy: 4 + Math.random() * 7,
        vz: (Math.random() - 0.5) * 10,
        life: 1.6 + Math.random() * 0.8,
        maxLife: 2.2,
      });
    }
  }

  private updateParticles(dt: number) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particleGroup.remove(pt.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      pt.vy -= 8.2 * dt;
      pt.mesh.position.x += pt.vx * dt;
      pt.mesh.position.y = Math.max(0.05, pt.mesh.position.y + pt.vy * dt);
      pt.mesh.position.z += pt.vz * dt;
      const s = pt.life / pt.maxLife;
      pt.mesh.scale.setScalar(s);
    }
  }

  private updateRings() {
    const active = this.players[this.activeHomeIndex];
    if (active && this.phase !== 'menu' && this.phase !== 'goal') {
      this.activeRing.visible = true;
      this.activeRing.position.set(active.x, 0.045, active.z);
      this.activeRing.rotation.z = active.facing;
    } else {
      this.activeRing.visible = false;
    }

    // Show subtle green receiver ring under intended pass target when home user owns ball
    const targetMat = this.passTargetRing.material as THREE.MeshBasicMaterial;
    if (active && this.owner === active && this.phase === 'playing') {
      const move = this.getEffectiveMoveInput();
      const dx = Math.hypot(move.x, move.z) > 0.15 ? move.x : Math.sin(active.facing);
      const dz = Math.hypot(move.x, move.z) > 0.15 ? move.z : Math.cos(active.facing);
      const mate = this.findBestPassTarget(active, dx, dz);
      if (mate) {
        this.passTargetRing.position.set(mate.x, 0.04, mate.z);
        targetMat.opacity = 0.52;
      } else {
        targetMat.opacity = 0;
      }
    } else {
      targetMat.opacity = 0;
    }
  }

  // ---- DLS Broadcast Camera Choreography ----

  private updateCamera(dt: number) {
    if (this.phase === 'menu') {
      // Sweeping golden stadium showcase orbit over the live pitch
      const a = this.elapsed * 0.16;
      _camTargetPos.set(Math.sin(a) * 38 + 4, 15.5 + Math.sin(a * 0.7) * 2.5, Math.cos(a) * 34 + 10);
      _camLookAt.set(this.ballX * 0.45, 1.4, this.ballZ * 0.4);
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camTargetPos.x, 2.2, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camTargetPos.y, 2.2, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camTargetPos.z, 2.2, dt);
      _curLookAt.x = THREE.MathUtils.damp(_curLookAt.x, _camLookAt.x, 2.5, dt);
      _curLookAt.y = THREE.MathUtils.damp(_curLookAt.y, _camLookAt.y, 2.5, dt);
      _curLookAt.z = THREE.MathUtils.damp(_curLookAt.z, _camLookAt.z, 2.5, dt);
      this.camera.lookAt(_curLookAt);
      return;
    }

    if (this.phase === 'goal' && this.goalCelebrationScorer) {
      // Dramatic close-up broadcast zoom on the celebrating scorer!
      const s = this.goalCelebrationScorer;
      _camTargetPos.set(s.x - 4.2, 3.6, s.z + 8.6);
      _camLookAt.set(s.x, 1.65, s.z);
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camTargetPos.x, 3.5, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camTargetPos.y, 3.5, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camTargetPos.z, 3.5, dt);
      _curLookAt.x = THREE.MathUtils.damp(_curLookAt.x, _camLookAt.x, 4.5, dt);
      _curLookAt.y = THREE.MathUtils.damp(_curLookAt.y, _camLookAt.y, 4.5, dt);
      _curLookAt.z = THREE.MathUtils.damp(_curLookAt.z, _camLookAt.z, 4.5, dt);
      this.camera.lookAt(_curLookAt);
      return;
    }

    if (this.phase === 'out_penalty' || this.phase === 'shootout') {
      const sign = this.phase === 'shootout' ? 1 : this.penaltyTakerIsHome ? 1 : -1;
      const focusX = this.phase === 'shootout' ? HALF_L - 11 : this.ballX;
      _camTargetPos.set(focusX - sign * 8.5, 4.6, 1.4);
      _camLookAt.set(sign * HALF_L, 1.35, 0);
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camTargetPos.x, 4.5, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camTargetPos.y, 4.5, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camTargetPos.z, 4.5, dt);
      _curLookAt.x = THREE.MathUtils.damp(_curLookAt.x, _camLookAt.x, 5.2, dt);
      _curLookAt.y = THREE.MathUtils.damp(_curLookAt.y, _camLookAt.y, 5.2, dt);
      _curLookAt.z = THREE.MathUtils.damp(_curLookAt.z, _camLookAt.z, 5.2, dt);
      this.camera.lookAt(_curLookAt);
      return;
    }

    const active = this.players[this.activeHomeIndex];
    const focusX = this.owner === active ? this.ballX * 0.72 + active.x * 0.28 : this.ballX;
    const focusZ = this.owner === active ? this.ballZ * 0.72 + active.z * 0.28 : this.ballZ;

    // Automatic zoom closer near penalty boxes for Dream League Soccer intensity!
    const boxProximity = clamp((Math.abs(focusX) - 24) / 28, 0, 1);

    if (this.settings.cameraMode === 'endline') {
      _camTargetPos.set(focusX - 19, 8.8 - boxProximity * 1.4, focusZ * 0.78 + 3.2);
      _camLookAt.set(focusX + 12, 1.2, focusZ * 0.8);
    } else if (this.settings.cameraMode === 'dynamic') {
      _camTargetPos.set(focusX * 0.88 - 8.5, 11.4 - boxProximity * 2.1, focusZ * 0.6 + 21.5 - boxProximity * 2.6);
      _camLookAt.set(focusX + 3.6, 1.25, focusZ * 0.74);
    } else {
      _camTargetPos.set(focusX * 0.9 - 6.2, 13.0 - boxProximity * 2.4, focusZ * 0.56 + 24.5 - boxProximity * 3.0);
      _camLookAt.set(focusX + 2.8, 1.15, focusZ * 0.76);
    }

    const targetFov = active?.isSprinting && this.phase === 'playing' ? 47 : 42;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5.5, dt);
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camTargetPos.x, 4.4, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camTargetPos.y, 4.2, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camTargetPos.z, 4.4, dt);

    _curLookAt.x = THREE.MathUtils.damp(_curLookAt.x, _camLookAt.x, 5.2, dt);
    _curLookAt.y = THREE.MathUtils.damp(_curLookAt.y, _camLookAt.y, 5.2, dt);
    _curLookAt.z = THREE.MathUtils.damp(_curLookAt.z, _camLookAt.z, 5.2, dt);
    this.camera.lookAt(_curLookAt);
  }

  private distToBall(p: PlayerEntity): number {
    return Math.hypot(p.x - this.ballX, p.z - this.ballZ);
  }

  private getMatchMinute(): number {
    if (this.mode === 'training') return 0;
    const regDur = Math.max(1, this.settings.matchDurationSec);
    if (this.matchClockSec <= regDur) {
      return Math.min(90, Math.floor((this.matchClockSec / regDur) * 90));
    }
    const etHalfDur = Math.max(15, regDur / 6);
    const etRatio = clamp((this.matchClockSec - regDur) / (etHalfDur * 2), 0, 1);
    return Math.min(120, 90 + Math.floor(etRatio * 30));
  }

  /** Exports a serializable multiplayer-ready state snapshot for future authoritative WebSocket sync. */
  public getNetSnapshot(): ServerSnapshotPacket {
    this.netTick += 1;
    return {
      tick: this.netTick,
      serverTimeMs: Date.now(),
      phase: this.phase,
      mode: this.mode,
      homeScore: this.homeScore,
      awayScore: this.awayScore,
      matchClockSec: this.matchClockSec,
      half: this.half,
      shootoutHome: this.shootoutHome,
      shootoutAway: this.shootoutAway,
      ball: {
        x: this.ballX,
        y: this.ballY,
        z: this.ballZ,
        vx: this.ballVX,
        vy: this.ballVY,
        vz: this.ballVZ,
        spinY: this.ballSpinY,
        ownerId: this.owner ? this.owner.id : null,
      },
      players: this.players.map((p) => ({
        id: p.id,
        x: p.x,
        z: p.z,
        vx: p.vx,
        vz: p.vz,
        facing: p.facing,
        stamina: p.stamina,
        anim: p.anim,
        yellowCards: p.yellowCards,
        sentOff: p.sentOff,
      })),
    };
  }

  private buildSnapshot(): HudSnapshot {
    const active = this.players[this.activeHomeIndex] ?? this.players[9];
    const hasBall = this.owner === active;
    const isDefending = !hasBall && this.owner !== null && this.owner.team === 'away';
    return {
      phase: this.phase,
      mode: this.mode,
      homeScore: this.homeScore,
      awayScore: this.awayScore,
      matchMinute: this.getMatchMinute(),
      half: this.half,
      extraTime: this.extraTime,
      shootoutHome: this.shootoutHome,
      shootoutAway: this.shootoutAway,
      shootoutTurn: this.shootoutTurn,
      shootoutHistory: [...this.shootoutHistory],
      activePlayerName: active.bio.name,
      activePlayerNumber: active.bio.number,
      activePlayerRole: active.bio.role,
      activeStamina: active.stamina,
      hasBall,
      isDefending,
      shotCharge: this.shotCharge,
      passCharge: this.passCharge,
      restartLabel: this.restartLabel,
      goalEvent: this.goalEvent,
      cardEvent: this.cardEvent,
      ballPos: { x: this.ballX, z: this.ballZ },
      radarDots: this.players
        .filter((p) => !p.sentOff)
        .map((p) => ({
          x: p.x,
          z: p.z,
          team: p.team,
          isActive: p.id === this.activeHomeIndex,
          isGk: p.isGk,
          sentOff: p.sentOff,
        })),
      stats: { ...this.stats },
      homeTeam: this.homeTeam,
      awayTeam: this.awayTeam,
      homeFormation: this.homeFormation,
      homeSubsUsed: this.homeSubsUsed,
      homeMaxSubs: this.homeMaxSubs,
      homePlayers: this.players
        .filter((p) => p.team === 'home')
        .map((p) => ({
          index: p.id,
          name: p.bio.name,
          number: p.bio.number,
          role: p.bio.role,
          stamina: p.stamina,
          yellowCards: p.yellowCards,
          sentOff: p.sentOff,
        })),
      homeBench: [...this.homeBench],
      fpsHint: Math.round(this.fpsAvg),
      penaltyTakerIsHome: this.penaltyTakerIsHome,
      isWingCrossZone: hasBall && this.isInWingCrossZone(active),
      ballInAirNearUser:
        !this.owner && this.ballY >= 1.1 && this.ballY <= 3.1 && this.distToBall(active) < 3.6,
    };
  }

  private emitSnapshot() {
    this.onSnapshot(this.buildSnapshot());
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    for (const p of this.players) {
      if (p.gltfRig) {
        p.rig.root.remove(p.gltfRig.root);
        p.gltfRig.dispose();
        p.gltfRig = null;
      }
      p.rig.dispose();
    }
    clearGltfCache();
    this.referee.dispose(this.scene);
    this.stadium.dispose();
    this.audio.dispose();
    this.dustGeo.dispose();
    this.dustMat.dispose();
    for (const m of this.confettiMats) m.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
