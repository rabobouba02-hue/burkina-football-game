import { FASOFOOT_TEAMS, TEAMS } from './teams';
import {
  CareerState,
  CupMatch,
  CupState,
  CustomTeamConfig,
  LeagueStanding,
  SavedProgress,
  TeamDef,
} from './types';

const STORAGE_KEY = 'burkina_football_game_br_v1';

export function createDefaultCareer(): CareerState {
  return {
    coins: 2500,
    division: 0,
    seasonMatches: 0,
    seasonWins: 0,
    seasonPoints: 0,
    roster: null,
    bench: null,
    purchasedIds: [],
  };
}

export function createDefaultCustomTeam(): CustomTeamConfig {
  return {
    enabled: false,
    name: 'Étalons du Burkina',
    shortName: 'Étalons',
    code: 'BFA',
    kit: { ...TEAMS[0].kit },
  };
}

/** Merges saved custom BR kit / career transfers onto the base home team without mutating presets */
export function applyCustomizationsToTeam(
  base: TeamDef,
  progress: SavedProgress
): TeamDef {
  let out: TeamDef = {
    ...base,
    kit: { ...base.kit },
    roster: base.roster.map((p) => ({ ...p })),
    bench: base.bench.map((p) => ({ ...p })),
  };
  if (base.id === 'burkina' && progress.customTeam?.enabled) {
    out = {
      ...out,
      name: progress.customTeam.name.trim() || base.name,
      shortName: progress.customTeam.shortName.trim() || base.shortName,
      code: (progress.customTeam.code.trim().toUpperCase().slice(0, 3) || base.code),
      kit: { ...progress.customTeam.kit },
    };
  }
  if (base.id === 'burkina' && progress.career?.roster?.length === 11) {
    out.roster = progress.career.roster.map((p) => ({ ...p }));
  }
  if (base.id === 'burkina' && progress.career?.bench?.length) {
    out.bench = progress.career.bench.map((p) => ({ ...p }));
  }
  return out;
}

export function createInitialFasofootTable(): LeagueStanding[] {
  return FASOFOOT_TEAMS.map((t) => ({
    teamId: t.id,
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    gf: 0,
    ga: 0,
    points: 0,
  }));
}

export function createInitialCup(playerTeamId = 'burkina'): CupState {
  const pool = TEAMS.filter((t) => t.id !== playerTeamId).map((t) => t.id);
  const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, 7);
  const quarters: CupMatch[] = [
    { homeId: playerTeamId, awayId: shuffled[0] },
    { homeId: shuffled[1], awayId: shuffled[2] },
    { homeId: shuffled[3], awayId: shuffled[4] },
    { homeId: shuffled[5], awayId: shuffled[6] },
  ];
  return {
    round: 0,
    playerTeamId,
    quarters,
    semis: [],
    final: null,
    championId: null,
  };
}

export function getNextCupOpponent(cup: CupState | null): string | null {
  if (!cup || cup.round >= 3) return null;
  if (cup.round === 0) {
    const m = cup.quarters[0];
    return m ? (m.homeId === cup.playerTeamId ? m.awayId : m.homeId) : null;
  }
  if (cup.round === 1) {
    const m = cup.semis.find((x) => x.homeId === cup.playerTeamId || x.awayId === cup.playerTeamId);
    return m ? (m.homeId === cup.playerTeamId ? m.awayId : m.homeId) : null;
  }
  if (cup.round === 2 && cup.final) {
    return cup.final.homeId === cup.playerTeamId ? cup.final.awayId : cup.final.homeId;
  }
  return null;
}

export function loadProgress(): SavedProgress {
  const fallback: SavedProgress = {
    trophies: 0,
    cupTrophies: 0,
    matchesPlayed: 0,
    wins: 0,
    goalsScored: 0,
    muted: false,
    sfxVolume: 0.8,
    musicVolume: 0.4,
    commentaryVolume: 0.9,
    cameraMode: 'dls',
    lightingMode: 'day',
    graphicsQuality: 'balanced',
    batterySaver: false,
    matchDurationSec: 180,
    formation: '4-3-3',
    fasofootTable: createInitialFasofootTable(),
    fasofootRound: 0,
    cup: createInitialCup('burkina'),
    career: createDefaultCareer(),
    customTeam: createDefaultCustomTeam(),
  };
  try {
    const raw =
      window.localStorage.getItem(STORAGE_KEY) ||
      window.localStorage.getItem('burkina_football_game_v1');
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<SavedProgress>;
    return {
      ...fallback,
      ...parsed,
      fasofootTable:
        Array.isArray(parsed.fasofootTable) && parsed.fasofootTable.length > 0
          ? parsed.fasofootTable
          : fallback.fasofootTable,
      cup: parsed.cup ?? fallback.cup,
      career: {
        ...fallback.career,
        ...(parsed.career ?? {}),
      },
      customTeam: {
        ...fallback.customTeam,
        ...(parsed.customTeam ?? {}),
        kit: {
          ...fallback.customTeam.kit,
          ...(parsed.customTeam?.kit ?? {}),
        },
      },
    };
  } catch {
    return fallback;
  }
}

export function saveProgress(progress: SavedProgress) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Storage quota or unavailable
  }
}

function simulateAiCupMatch(m: CupMatch): CupMatch {
  let g1 = Math.floor(Math.random() * 4);
  let g2 = Math.floor(Math.random() * 4);
  if (g1 === g2) g1 += 1; // No draws in knockout cup
  return {
    ...m,
    homeScore: g1,
    awayScore: g2,
    winnerId: g1 > g2 ? m.homeId : m.awayId,
  };
}

export function recordMatchResult(
  prev: SavedProgress,
  homeTeamId: string,
  awayTeamId: string,
  homeScore: number,
  awayScore: number,
  mode: 'quick' | 'training' | 'fasofoot' | 'cup',
  shootoutHome?: number,
  shootoutAway?: number
): SavedProgress {
  if (mode === 'training') return prev;

  const hasShootout =
    typeof shootoutHome === 'number' &&
    typeof shootoutAway === 'number' &&
    (shootoutHome > 0 || shootoutAway > 0);
  const won =
    homeScore > awayScore || (homeScore === awayScore && hasShootout && shootoutHome > shootoutAway);
  let table = prev.fasofootTable.map((r) => ({ ...r }));
  let round = prev.fasofootRound;
  let trophies = prev.trophies;
  let cupTrophies = prev.cupTrophies;
  let cup = prev.cup ? { ...prev.cup } : createInitialCup(homeTeamId);

  if (mode === 'fasofoot') {
    const updateRow = (teamId: string, gf: number, ga: number) => {
      const row = table.find((r) => r.teamId === teamId);
      if (!row) return;
      row.played += 1;
      row.gf += gf;
      row.ga += ga;
      if (gf > ga) {
        row.won += 1;
        row.points += 3;
      } else if (gf === ga) {
        row.drawn += 1;
        row.points += 1;
      } else {
        row.lost += 1;
      }
    };
    updateRow(homeTeamId, homeScore, awayScore);
    updateRow(awayTeamId, awayScore, homeScore);

    const others = table.filter((r) => r.teamId !== homeTeamId && r.teamId !== awayTeamId);
    if (others.length >= 2) {
      const g1 = Math.floor(Math.random() * 3);
      const g2 = Math.floor(Math.random() * 3);
      updateRow(others[0].teamId, g1, g2);
      updateRow(others[1].teamId, g2, g1);
    }

    table.sort((a, b) => b.points - a.points || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf);
    round += 1;
    if (round >= 3 && table[0]?.teamId === homeTeamId) {
      trophies += 1;
    }
  } else if (mode === 'cup') {
    // Advance Coupe du Burkina knockout bracket using real score / penalty shootout result
    const playerWon = won;

    if (cup.round === 0) {
      const quarters = cup.quarters.map((m, i) =>
        i === 0
          ? {
              ...m,
              homeScore,
              awayScore,
              winnerId: playerWon ? m.homeId : m.awayId,
            }
          : simulateAiCupMatch(m)
      );
      const semis: CupMatch[] = [
        { homeId: quarters[0].winnerId!, awayId: quarters[1].winnerId! },
        { homeId: quarters[2].winnerId!, awayId: quarters[3].winnerId! },
      ];
      cup = {
        ...cup,
        quarters,
        semis,
        round: playerWon ? 1 : 0,
      };
      if (!playerWon) {
        cup = createInitialCup(cup.playerTeamId);
      }
    } else if (cup.round === 1) {
      const semis = cup.semis.map((m, i) =>
        i === 0
          ? {
              ...m,
              homeScore,
              awayScore,
              winnerId: playerWon ? m.homeId : m.awayId,
            }
          : simulateAiCupMatch(m)
      );
      if (playerWon) {
        cup = {
          ...cup,
          semis,
          final: { homeId: semis[0].winnerId!, awayId: semis[1].winnerId! },
          round: 2,
        };
      } else {
        cup = createInitialCup(cup.playerTeamId);
      }
    } else if (cup.round === 2 && cup.final) {
      const doneFinal: CupMatch = {
        ...cup.final,
        homeScore,
        awayScore,
        winnerId: playerWon ? cup.final.homeId : cup.final.awayId,
      };
      if (playerWon) {
        trophies += 1;
        cupTrophies += 1;
        cup = { ...cup, final: doneFinal, round: 3, championId: doneFinal.winnerId! };
      } else {
        cup = createInitialCup(cup.playerTeamId);
      }
    } else {
      cup = createInitialCup(cup.playerTeamId);
    }
  } else if (won) {
    trophies += 1;
  }

  // Earn BR Coins & advance Career Division after every real match
  const drawn = homeScore === awayScore && !hasShootout;
  const matchReward =
    80 + (won ? 350 : drawn ? 150 : 0) + homeScore * 50 + (cupTrophies > prev.cupTrophies ? 500 : 0);
  const prevCareer = prev.career ?? createDefaultCareer();
  const nextPoints = prevCareer.seasonPoints + (won ? 3 : drawn ? 1 : 0);
  const nextSeasonMatches = prevCareer.seasonMatches + 1;
  let nextDivision = prevCareer.division;
  let resetSeason = false;
  if (nextPoints >= 9 && nextDivision < 3) {
    nextDivision += 1;
    resetSeason = true;
  } else if (nextSeasonMatches >= 6) {
    resetSeason = true;
  }

  const nextCareer: CareerState = {
    ...prevCareer,
    coins: prevCareer.coins + matchReward + (resetSeason && nextPoints >= 9 ? 600 : 0),
    division: nextDivision,
    seasonMatches: resetSeason ? 0 : nextSeasonMatches,
    seasonWins: resetSeason ? 0 : prevCareer.seasonWins + (won ? 1 : 0),
    seasonPoints: resetSeason ? 0 : nextPoints,
  };

  const next: SavedProgress = {
    ...prev,
    trophies,
    cupTrophies,
    matchesPlayed: prev.matchesPlayed + 1,
    wins: prev.wins + (won ? 1 : 0),
    goalsScored: prev.goalsScored + homeScore,
    fasofootTable: table,
    fasofootRound: round,
    cup,
    career: nextCareer,
  };
  saveProgress(next);
  return next;
}
