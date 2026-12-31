import React, { useState } from 'react';
import { Award, Coins, ShoppingBag, Sparkles, TrendingUp, UserPlus, X } from 'lucide-react';
import { DIVISION_NAMES, scoutYouthProspect, TRANSFER_MARKET } from '../game/market';
import { CareerState, PlayerBio, SavedProgress, TeamDef, TransferPlayer } from '../game/types';

interface CareerModalProps {
  progress: SavedProgress;
  baseHomeTeam: TeamDef;
  onUpdateCareer: (career: CareerState) => void;
  onClose: () => void;
}

const ROLE_LABELS: Record<PlayerBio['role'], string> = {
  GK: 'GB',
  DEF: 'DEF',
  MID: 'MIL',
  FWD: 'ATT',
};

export const CareerModal: React.FC<CareerModalProps> = ({
  progress,
  baseHomeTeam,
  onUpdateCareer,
  onClose,
}) => {
  const [tab, setTab] = useState<'market' | 'academy' | 'upgrade'>('market');
  const [roleFilter, setRoleFilter] = useState<'ALL' | PlayerBio['role']>('ALL');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [lastProspect, setLastProspect] = useState<PlayerBio | null>(null);

  const career = progress.career;
  const activeRoster: PlayerBio[] =
    career.roster?.length === 11
      ? career.roster
      : baseHomeTeam.roster.map((p) => ({ ...p }));
  const activeBench: PlayerBio[] =
    career.bench?.length ? career.bench : baseHomeTeam.bench.map((p) => ({ ...p }));

  const showNotice = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 2800);
  };

  const handleBuyPlayer = (tr: TransferPlayer) => {
    if (career.purchasedIds.includes(tr.id)) {
      showNotice(`${tr.name} fait déjà partie de votre club.`);
      return;
    }
    if (career.coins < tr.price) {
      showNotice(`Budget insuffisant (${tr.price} BR requis). Jouez des matchs pour gagner des BR.`);
      return;
    }

    // Replace the lowest-rated starter of the same role so the player plays immediately in 3D!
    const nextRoster = activeRoster.map((p) => ({ ...p }));
    const nextBench = activeBench.map((p) => ({ ...p }));
    let replaceIdx = nextRoster.findIndex((p) => p.role === tr.role);
    let minRating = Infinity;
    nextRoster.forEach((p, idx) => {
      if (p.role === tr.role) {
        const rating = p.speedRating + p.shotRating;
        if (rating < minRating) {
          minRating = rating;
          replaceIdx = idx;
        }
      }
    });

    if (replaceIdx >= 0) {
      const displaced = nextRoster[replaceIdx];
      nextRoster[replaceIdx] = {
        number: tr.number,
        name: tr.name,
        role: tr.role,
        fx: displaced.fx,
        fz: displaced.fz,
        skin: tr.skin,
        hair: tr.hair,
        hairStyle: tr.hairStyle,
        heightScale: tr.heightScale,
        bootColor: tr.bootColor,
        speedRating: tr.speedRating,
        shotRating: tr.shotRating,
      };
      // Move displaced player to bench (max 5 bench slots)
      if (displaced.role !== 'GK' && nextBench.length > 0) {
        nextBench.pop();
        nextBench.unshift(displaced);
      }
    }

    onUpdateCareer({
      ...career,
      coins: career.coins - tr.price,
      roster: nextRoster,
      bench: nextBench,
      purchasedIds: [...career.purchasedIds, tr.id],
    });
    showNotice(`${tr.name} a signé ! Il est titulaire dans votre équipe 3D.`);
  };

  const handleScoutProspect = () => {
    const cost = 300;
    if (career.coins < cost) {
      showNotice('Il faut 300 BR pour recruter un jeune de l’Académie.');
      return;
    }
    const prospect = scoutYouthProspect();
    const nextBench = [...activeBench.map((p) => ({ ...p }))];
    if (nextBench.length >= 5) {
      nextBench.pop();
    }
    nextBench.unshift(prospect);
    setLastProspect(prospect);
    onUpdateCareer({
      ...career,
      coins: career.coins - cost,
      roster: activeRoster,
      bench: nextBench,
    });
    showNotice(`${prospect.name} (${ROLE_LABELS[prospect.role]}) rejoint votre banc !`);
  };

  const handleUpgradePlayer = (idx: number, stat: 'speed' | 'shot') => {
    const cost = 250;
    if (career.coins < cost) {
      showNotice('Il faut 250 BR pour améliorer un joueur.');
      return;
    }
    const nextRoster = activeRoster.map((p) => ({ ...p }));
    const p = nextRoster[idx];
    if (!p) return;
    if (stat === 'speed') {
      if (p.speedRating >= 1.28) {
        showNotice(`${p.name} est déjà au maximum en vitesse.`);
        return;
      }
      p.speedRating = Number(Math.min(1.28, p.speedRating + 0.04).toFixed(2));
    } else {
      if (p.shotRating >= 1.28) {
        showNotice(`${p.name} est déjà au maximum en frappe.`);
        return;
      }
      p.shotRating = Number(Math.min(1.28, p.shotRating + 0.04).toFixed(2));
    }
    onUpdateCareer({
      ...career,
      coins: career.coins - cost,
      roster: nextRoster,
      bench: activeBench,
    });
    showNotice(
      `${p.name} amélioré en ${stat === 'speed' ? 'Vitesse' : 'Frappe'} !`
    );
  };

  const filteredMarket =
    roleFilter === 'ALL'
      ? TRANSFER_MARKET
      : TRANSFER_MARKET.filter((p) => p.role === roleFilter);

  const divLabel = DIVISION_NAMES[career.division] || DIVISION_NAMES[0];

  return (
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-[#FCD116]/35 bg-[#0c1510] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 sm:px-5">
          <div>
            <h2 className="font-display text-2xl font-extrabold uppercase tracking-wide text-white">
              Carrière · Transferts · BR
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-3 text-xs text-white/75">
              <span className="flex items-center gap-1 font-bold text-[#00C853]">
                <Award className="h-3.5 w-3.5" />
                {divLabel}
              </span>
              <span className="tabular-nums">
                Saison : {career.seasonPoints}/9 pts · {career.seasonMatches}/6 m
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-md border border-[#FCD116]/50 bg-[#FCD116]/12 px-2.5 py-1.5 font-display text-lg font-extrabold text-[#FCD116] tabular-nums">
              <Coins className="h-4 w-4" />
              <span>{career.coins} BR</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-md bg-white/10 text-white hover:bg-white/20"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Feedback Toast */}
        {feedback && (
          <div className="border-b border-[#FCD116]/25 bg-[#009E49]/25 px-4 py-2 text-center text-xs font-bold text-[#FCD116]">
            {feedback}
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-1.5 border-b border-white/10 px-4 py-2.5 sm:px-5">
          <button
            type="button"
            onClick={() => setTab('market')}
            className={`flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-bold uppercase ${
              tab === 'market' ? 'bg-[#FCD116] text-[#0d1912]' : 'bg-white/8 text-white/75'
            }`}
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            Transferts
          </button>
          <button
            type="button"
            onClick={() => setTab('academy')}
            className={`flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-bold uppercase ${
              tab === 'academy' ? 'bg-[#009E49] text-white' : 'bg-white/8 text-white/75'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Recrutement
          </button>
          <button
            type="button"
            onClick={() => setTab('upgrade')}
            className={`flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-bold uppercase ${
              tab === 'upgrade' ? 'bg-[#CF2124] text-white' : 'bg-white/8 text-white/75'
            }`}
          >
            <TrendingUp className="h-3.5 w-3.5" />
            Améliorer
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {tab === 'market' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(['ALL', 'FWD', 'MID', 'DEF', 'GK'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRoleFilter(r)}
                    className={`rounded-xs px-2.5 py-1 text-[11px] font-bold ${
                      roleFilter === r
                        ? 'bg-white text-[#0d1912]'
                        : 'bg-white/8 text-white/70 hover:text-white'
                    }`}
                  >
                    {r === 'ALL' ? 'Tous' : ROLE_LABELS[r]}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {filteredMarket.map((tr) => {
                  const owned = career.purchasedIds.includes(tr.id);
                  const affordable = career.coins >= tr.price;
                  return (
                    <div
                      key={tr.id}
                      className="flex items-center justify-between gap-2 rounded-md border border-white/12 bg-white/[0.04] p-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="rounded-xs bg-[#008B43] px-1.5 py-0.5 font-display text-xs font-extrabold text-[#FCD116]">
                            {ROLE_LABELS[tr.role]}
                          </span>
                          <span className="truncate font-display text-lg font-extrabold text-white">
                            {tr.name}
                          </span>
                          <span className="font-display text-sm font-bold text-[#FCD116] tabular-nums">
                            {tr.overall}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-white/60 tabular-nums">
                          {tr.nationality} · VIT {Math.round(tr.speedRating * 80)} · TIR{' '}
                          {Math.round(tr.shotRating * 80)}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={owned || !affordable}
                        onClick={() => handleBuyPlayer(tr)}
                        className={`shrink-0 rounded-sm px-3 py-1.5 text-xs font-bold tabular-nums ${
                          owned
                            ? 'bg-white/10 text-white/45'
                            : affordable
                              ? 'bg-[#FCD116] text-[#0d1912] hover:bg-[#ffe14d]'
                              : 'bg-white/8 text-white/40'
                        }`}
                      >
                        {owned ? 'Signé' : `${tr.price} BR`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'academy' && (
            <div className="space-y-4">
              <div className="rounded-md border border-[#009E49]/45 bg-[#009E49]/12 p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="flex items-center gap-2 font-display text-xl font-extrabold uppercase text-white">
                      <Sparkles className="h-5 w-5 text-[#FCD116]" />
                      Académie du Burkina Faso
                    </h3>
                    <p className="mt-1 text-xs text-white/75">
                      Recrutez un jeune talent burkinabè généré avec ses propres statistiques et
                      crampons. Il rejoint immédiatement votre banc des remplaçants.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleScoutProspect}
                    className="shrink-0 rounded-md bg-[#009E49] px-4 py-2.5 font-display text-base font-extrabold uppercase text-white hover:bg-[#02b354]"
                  >
                    Recruter (300 BR)
                  </button>
                </div>

                {lastProspect && (
                  <div className="mt-3 rounded-sm border border-[#FCD116]/40 bg-black/35 px-3 py-2 text-xs text-white">
                    Dernière recrue :{' '}
                    <span className="font-bold text-[#FCD116]">
                      #{lastProspect.number} {lastProspect.name}
                    </span>{' '}
                    ({ROLE_LABELS[lastProspect.role]}) · VIT{' '}
                    {Math.round(lastProspect.speedRating * 80)} · TIR{' '}
                    {Math.round(lastProspect.shotRating * 80)}
                  </div>
                )}
              </div>

              <div>
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-white/60">
                  Banc actuel ({activeBench.length}/5)
                </h4>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {activeBench.map((b, i) => (
                    <div
                      key={`${b.name}-${i}`}
                      className="flex items-center justify-between rounded-sm border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white"
                    >
                      <span className="font-semibold">
                        <span className="text-[#FCD116] font-display text-sm mr-1.5">
                          {b.number}
                        </span>
                        {b.name}
                      </span>
                      <span className="text-[11px] text-white/60 tabular-nums">
                        {ROLE_LABELS[b.role]} · VIT {Math.round(b.speedRating * 80)} · TIR{' '}
                        {Math.round(b.shotRating * 80)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'upgrade' && (
            <div className="space-y-2">
              <p className="text-xs text-white/65">
                Entraînez vos titulaires pour augmenter durablement leur vitesse ou leur puissance
                de frappe en match (250 BR par entraînement).
              </p>
              <div className="space-y-1.5">
                {activeRoster.map((p, idx) => (
                  <div
                    key={`${p.name}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-white/10 bg-white/[0.04] px-3 py-2"
                  >
                    <div className="flex items-center gap-2 text-xs text-white">
                      <span className="w-6 text-center font-display text-base font-extrabold text-[#FCD116] tabular-nums">
                        {p.number}
                      </span>
                      <span className="font-bold">{p.name}</span>
                      <span className="text-[10px] text-white/55">{ROLE_LABELS[p.role]}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleUpgradePlayer(idx, 'speed')}
                        className="rounded-xs bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#009E49] tabular-nums"
                      >
                        VIT {Math.round(p.speedRating * 80)} (+4)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpgradePlayer(idx, 'shot')}
                        className="rounded-xs bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#CF2124] tabular-nums"
                      >
                        TIR {Math.round(p.shotRating * 80)} (+4)
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
