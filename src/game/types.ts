export type GamePhase =
  | 'menu'
  | 'kickoff'
  | 'playing'
  | 'goal'
  | 'out_throw'
  | 'out_corner'
  | 'out_goalkick'
  | 'out_freekick'
  | 'out_penalty'
  | 'shootout'
  | 'halftime'
  | 'fulltime'
  | 'paused';

export type CameraMode = 'dls' | 'dynamic' | 'endline';
export type LightingMode = 'day' | 'sunset' | 'night';
export type GraphicsQuality = 'eco' | 'balanced' | 'high';
export type FormationId = '4-3-3' | '4-4-2' | '3-5-2';
export type MatchMode = 'quick' | 'training' | 'fasofoot' | 'cup';

export type PlayerRole = 'GK' | 'DEF' | 'MID' | 'FWD';
export type HairStyle = 'buzz' | 'fade' | 'afro' | 'braids' | 'short';
export type TeamCategory = 'national' | 'international' | 'fasofoot';

export interface PlayerBio {
  number: number;
  name: string;
  role: PlayerRole;
  /** Normalized formation X in [-1, 1] for home team attacking +X */
  fx: number;
  /** Normalized formation Z in [-1, 1] */
  fz: number;
  skin: string;
  hair: string;
  hairStyle: HairStyle;
  heightScale: number;
  bootColor: string;
  speedRating: number;
  shotRating: number;
}

export interface KitPalette {
  shirtPrimary: string;
  shirtSecondary: string;
  shirtAccent: string;
  shortsColor: string;
  socksColor: string;
  socksBand: string;
  gkShirt: string;
  gkShorts: string;
  numberColor: string;
  pattern: 'stripe' | 'chevron' | 'sash' | 'solid' | 'hoops';
  crestStar?: boolean;
}

export interface TeamDef {
  id: string;
  name: string;
  shortName: string;
  code: string;
  category: TeamCategory;
  flagColors: [string, string, string];
  kit: KitPalette;
  strength: number;
  roster: PlayerBio[];
  bench: PlayerBio[];
}

export interface MatchStats {
  homeShots: number;
  awayShots: number;
  homeOnTarget: number;
  awayOnTarget: number;
  homePasses: number;
  awayPasses: number;
  homeTackles: number;
  awayTackles: number;
  homeFouls: number;
  awayFouls: number;
  homeYellow: number;
  awayYellow: number;
  homeRed: number;
  awayRed: number;
  homePossessionTicks: number;
  awayPossessionTicks: number;
}

export interface GoalEvent {
  team: 'home' | 'away';
  scorerName: string;
  scorerNumber: number;
  minute: number;
}

export interface CardEvent {
  team: 'home' | 'away';
  playerName: string;
  playerNumber: number;
  type: 'yellow' | 'red';
  reason: string;
  minute: number;
}

export interface RadarDot {
  x: number;
  z: number;
  team: 'home' | 'away';
  isActive: boolean;
  isGk: boolean;
  sentOff?: boolean;
}

export interface PlayerHudInfo {
  index: number;
  name: string;
  number: number;
  role: PlayerRole;
  stamina: number;
  yellowCards: number;
  sentOff: boolean;
}

export interface ShootoutKickEntry {
  team: 'home' | 'away';
  scored: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  mode: MatchMode;
  homeScore: number;
  awayScore: number;
  matchMinute: number;
  half: 1 | 2 | 3 | 4;
  extraTime: boolean;
  shootoutHome: number;
  shootoutAway: number;
  shootoutTurn: 'home' | 'away';
  shootoutHistory: ShootoutKickEntry[];
  activePlayerName: string;
  activePlayerNumber: number;
  activePlayerRole: PlayerRole;
  activeStamina: number;
  hasBall: boolean;
  isDefending: boolean;
  shotCharge: number;
  passCharge: number;
  restartLabel: string | null;
  goalEvent: GoalEvent | null;
  cardEvent: CardEvent | null;
  ballPos: { x: number; z: number };
  radarDots: RadarDot[];
  stats: MatchStats;
  homeTeam: TeamDef;
  awayTeam: TeamDef;
  homeFormation: FormationId;
  homeSubsUsed: number;
  homeMaxSubs: number;
  homePlayers: PlayerHudInfo[];
  homeBench: PlayerBio[];
  fpsHint: number;
  penaltyTakerIsHome: boolean;
  isWingCrossZone: boolean;
  ballInAirNearUser: boolean;
}

export interface LeagueStanding {
  teamId: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  points: number;
}

export interface CupMatch {
  homeId: string;
  awayId: string;
  homeScore?: number;
  awayScore?: number;
  winnerId?: string;
}

export interface CupState {
  /** 0 = Quarts, 1 = Demi-finales, 2 = Finale, 3 = Champion */
  round: number;
  playerTeamId: string;
  quarters: CupMatch[];
  semis: CupMatch[];
  final: CupMatch | null;
  championId: string | null;
}

export interface CustomTeamConfig {
  enabled: boolean;
  name: string;
  shortName: string;
  code: string;
  kit: KitPalette;
}

export interface TransferPlayer extends PlayerBio {
  id: string;
  nationality: string;
  price: number;
  overall: number;
}

export interface CareerState {
  coins: number;
  division: number; // 0=Ligue BR 3, 1=Ligue BR 2, 2=Ligue BR 1, 3=Élite Africaine
  seasonMatches: number;
  seasonWins: number;
  seasonPoints: number;
  /** Persistent customized home roster (11 starters + 5 bench) when career/custom is active */
  roster: PlayerBio[] | null;
  bench: PlayerBio[] | null;
  purchasedIds: string[];
}

export interface SavedProgress {
  trophies: number;
  cupTrophies: number;
  matchesPlayed: number;
  wins: number;
  goalsScored: number;
  muted: boolean;
  sfxVolume: number;
  musicVolume: number;
  commentaryVolume: number;
  cameraMode: CameraMode;
  lightingMode: LightingMode;
  graphicsQuality: GraphicsQuality;
  batterySaver: boolean;
  matchDurationSec: number;
  formation: FormationId;
  fasofootTable: LeagueStanding[];
  fasofootRound: number;
  cup: CupState | null;
  career: CareerState;
  customTeam: CustomTeamConfig;
}

export interface GameSettings {
  cameraMode: CameraMode;
  lightingMode: LightingMode;
  graphicsQuality: GraphicsQuality;
  batterySaver: boolean;
  matchDurationSec: number;
  muted: boolean;
  sfxVolume: number;
  musicVolume: number;
  commentaryVolume: number;
  formation: FormationId;
}

export const PITCH_LENGTH = 104;
export const PITCH_WIDTH = 68;
export const HALF_L = PITCH_LENGTH / 2; // 52
export const HALF_W = PITCH_WIDTH / 2; // 34
export const GOAL_WIDTH = 7.32;
export const GOAL_HALF_W = GOAL_WIDTH / 2;
export const GOAL_HEIGHT = 2.44;
export const GOAL_DEPTH = 2.6;
export const BALL_RADIUS = 0.24;
