import React, { useRef, useState } from 'react';
import { Box, Palette, RotateCcw, Upload, X } from 'lucide-react';
import { createDefaultCustomTeam } from '../game/storage';
import { CustomTeamConfig, KitPalette } from '../game/types';

interface CustomKitModalProps {
  customTeam: CustomTeamConfig;
  onSave: (cfg: CustomTeamConfig) => void;
  onClose: () => void;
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

const PATTERNS: Array<{ id: KitPalette['pattern']; label: string }> = [
  { id: 'chevron', label: 'Chevron' },
  { id: 'stripe', label: 'Rayures' },
  { id: 'sash', label: 'Diagonale' },
  { id: 'hoops', label: 'Bandes' },
  { id: 'solid', label: 'Uni' },
];

const QUICK_COLORS = [
  '#008B43',
  '#CF2124',
  '#FCD116',
  '#FFFFFF',
  '#111827',
  '#1D4ED8',
  '#EA580C',
  '#0F766E',
];

export const CustomKitModal: React.FC<CustomKitModalProps> = ({
  customTeam,
  onSave,
  onClose,
  onImportPlayerGlb,
  onResetPlayerGlb,
  getPlayerGlbStatus,
}) => {
  const [name, setName] = useState(customTeam.name);
  const [code, setCode] = useState(customTeam.code);
  const [kit, setKit] = useState<KitPalette>({ ...customTeam.kit });
  const fileInputRef = useRef<HTMLInputElement>(null);
  const initialGlb = getPlayerGlbStatus?.();
  const [glbBusy, setGlbBusy] = useState(false);
  const [glbActive, setGlbActive] = useState(initialGlb?.status === 'loaded');
  const [glbSource, setGlbSource] = useState<string | null>(initialGlb?.sourceLabel ?? null);
  const [glbMsg, setGlbMsg] = useState<string | null>(null);

  const handleGlbFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onImportPlayerGlb) return;
    setGlbBusy(true);
    setGlbMsg('Chargement du modèle GLB...');
    const res = await onImportPlayerGlb(file);
    setGlbBusy(false);
    setGlbActive(res.ok);
    setGlbSource(res.sourceLabel);
    setGlbMsg(res.message);
  };

  const handleGlbReset = () => {
    onResetPlayerGlb?.();
    setGlbActive(false);
    setGlbSource(null);
    setGlbMsg('Retour au modèle humain procédural BR.');
  };

  const setColor = (key: keyof KitPalette, value: string) => {
    setKit((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = () => {
    const cleanName = name.trim() || 'Étalons BR';
    onSave({
      enabled: true,
      name: cleanName,
      shortName: cleanName.split(' ')[0] || 'BR',
      code: (code.trim().toUpperCase().slice(0, 3) || 'BFA'),
      kit,
    });
    onClose();
  };

  const handleReset = () => {
    const def = createDefaultCustomTeam();
    setName(def.name);
    setCode(def.code);
    setKit({ ...def.kit });
    onSave(def);
    onClose();
  };

  return (
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-[#FCD116]/35 bg-[#0c1510] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Palette className="h-5 w-5 text-[#FCD116]" />
            <div>
              <h2 className="font-display text-2xl font-extrabold uppercase text-white leading-none">
                Équipe & Maillot BR
              </h2>
              <p className="text-[11px] text-white/60">
                Appliqué directement aux textures 3D avec les deux logos BR
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-md bg-white/10 text-white hover:bg-white/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Live Front & Back BR Kit Preview */}
          <div className="grid grid-cols-2 gap-4 rounded-md border border-white/12 bg-white/[0.04] p-4">
            {/* Front */}
            <div className="flex flex-col items-center gap-1.5">
              <svg viewBox="0 0 120 145" className="h-32 w-28 drop-shadow-lg">
                {/* Shirt */}
                <path
                  d="M28 18 L46 8 L74 8 L92 18 L112 36 L98 56 L88 46 L88 102 L32 102 L32 46 L22 56 L8 36 Z"
                  fill={kit.shirtPrimary}
                  stroke={kit.shirtAccent}
                  strokeWidth="2.5"
                />
                {kit.pattern === 'chevron' && (
                  <path d="M32 34 L60 50 L88 34 L88 48 L60 64 L32 48 Z" fill={kit.shirtSecondary} />
                )}
                {kit.pattern === 'stripe' && (
                  <>
                    <rect x="44" y="10" width="9" height="92" fill={kit.shirtSecondary} />
                    <rect x="67" y="10" width="9" height="92" fill={kit.shirtSecondary} />
                  </>
                )}
                {kit.pattern === 'sash' && (
                  <polygon points="32,18 52,18 88,92 88,102 68,102 32,28" fill={kit.shirtSecondary} />
                )}
                {kit.pattern === 'hoops' && (
                  <>
                    <rect x="32" y="34" width="56" height="14" fill={kit.shirtSecondary} />
                    <rect x="32" y="72" width="56" height="14" fill={kit.shirtSecondary} />
                  </>
                )}
                {/* Small BR shield crest left chest (viewer right) */}
                <rect x="68" y="25" width="14" height="14" rx="2" fill={kit.shirtSecondary} stroke={kit.shirtAccent} strokeWidth="1.5" />
                <text x="75" y="35" textAnchor="middle" fill={kit.numberColor} fontSize="7" fontWeight="900">BR</text>
                {/* Large center chest BR emblem */}
                <text x="60" y="70" textAnchor="middle" fill={kit.numberColor} stroke={kit.shirtAccent} strokeWidth="0.8" fontSize="26" fontWeight="900">BR</text>
                {/* Shorts */}
                <path d="M34 106 L86 106 L90 132 L64 132 L60 118 L56 132 L30 132 Z" fill={kit.shortsColor} />
                {/* Socks */}
                <rect x="38" y="135" width="14" height="8" fill={kit.socksColor} />
                <rect x="68" y="135" width="14" height="8" fill={kit.socksColor} />
                <rect x="38" y="135" width="14" height="2.5" fill={kit.socksBand} />
                <rect x="68" y="135" width="14" height="2.5" fill={kit.socksBand} />
              </svg>
              <span className="text-[10px] font-bold uppercase tracking-wider text-white/60">
                Avant (écusson + logo BR)
              </span>
            </div>

            {/* Back */}
            <div className="flex flex-col items-center gap-1.5">
              <svg viewBox="0 0 120 145" className="h-32 w-28 drop-shadow-lg">
                <path
                  d="M28 18 L46 8 L74 8 L92 18 L112 36 L98 56 L88 46 L88 102 L32 102 L32 46 L22 56 L8 36 Z"
                  fill={kit.shirtPrimary}
                  stroke={kit.shirtAccent}
                  strokeWidth="2.5"
                />
                <text x="60" y="32" textAnchor="middle" fill={kit.numberColor} fontSize="8" fontWeight="800">
                  {code.toUpperCase().slice(0, 3) || 'BFA'}
                </text>
                <text x="60" y="47" textAnchor="middle" fill={kit.shirtAccent} fontSize="11" fontWeight="900">
                  BR
                </text>
                <text x="60" y="84" textAnchor="middle" fill={kit.numberColor} fontSize="34" fontWeight="900">
                  10
                </text>
                <path d="M34 106 L86 106 L90 132 L64 132 L60 118 L56 132 L30 132 Z" fill={kit.shortsColor} />
                <rect x="38" y="135" width="14" height="8" fill={kit.socksColor} />
                <rect x="68" y="135" width="14" height="8" fill={kit.socksColor} />
                <rect x="38" y="135" width="14" height="2.5" fill={kit.socksBand} />
                <rect x="68" y="135" width="14" height="2.5" fill={kit.socksBand} />
              </svg>
              <span className="text-[10px] font-bold uppercase tracking-wider text-white/60">
                Dos (nom + BR + numéro)
              </span>
            </div>
          </div>

          {/* Club Name & Code */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-bold uppercase text-white/70">
                Nom du club
              </label>
              <input
                type="text"
                maxLength={24}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-sm border border-white/20 bg-white/8 px-3 py-2 text-sm font-semibold text-white outline-none focus:border-[#FCD116]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-white/70">
                Code (3 lettres)
              </label>
              <input
                type="text"
                maxLength={3}
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                className="w-full rounded-sm border border-white/20 bg-white/8 px-3 py-2 text-sm font-bold uppercase text-white outline-none focus:border-[#FCD116]"
              />
            </div>
          </div>

          {/* Pattern */}
          <div>
            <div className="mb-1.5 text-xs font-bold uppercase text-white/70">Motif du maillot</div>
            <div className="flex flex-wrap gap-1.5">
              {PATTERNS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setKit((prev) => ({ ...prev, pattern: p.id }))}
                  className={`rounded-sm px-3 py-1.5 text-xs font-bold ${
                    kit.pattern === p.id
                      ? 'bg-[#FCD116] text-[#0d1912]'
                      : 'bg-white/10 text-white/80 hover:bg-white/20'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Color Controls */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {(
              [
                ['shirtPrimary', 'Maillot principal'],
                ['shirtSecondary', 'Couleur secondaire'],
                ['shirtAccent', 'Liseré / Étoile'],
                ['shortsColor', 'Short'],
                ['socksColor', 'Chaussettes'],
                ['socksBand', 'Bande chaussettes'],
              ] as Array<[keyof KitPalette, string]>
            ).map(([key, label]) => {
              const current = String(kit[key]);
              return (
                <div
                  key={key}
                  className="flex flex-col gap-1.5 rounded-sm border border-white/10 bg-white/[0.03] p-2.5"
                >
                  <div className="flex items-center justify-between text-xs font-semibold text-white">
                    <span>{label}</span>
                    <input
                      type="color"
                      value={current}
                      onChange={(e) => setColor(key, e.target.value)}
                      className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {QUICK_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setColor(key, c)}
                        className={`h-5 w-5 rounded-full border ${
                          current.toLowerCase() === c.toLowerCase()
                            ? 'border-[#FCD116] ring-1 ring-[#FCD116]'
                            : 'border-white/30'
                        }`}
                        style={{ backgroundColor: c }}
                        aria-label={`${label} ${c}`}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Optional Real GLB Player Model Import + Honest Guide */}
          {onImportPlayerGlb && (
            <div className="rounded-md border border-white/12 bg-white/[0.03] p-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Box className="h-4 w-4 text-[#FCD116] shrink-0" />
                  <div>
                    <div className="text-xs font-extrabold uppercase tracking-wide text-white">
                      Modèle humain 3D externe (.GLB)
                    </div>
                    <div className="text-[11px] text-white/65">
                      {glbActive
                        ? `Actif : fichier GLB chargé${glbSource ? ` (${glbSource.replace(/^file:/, '').split(':')[0]})` : ''}`
                        : 'Actif : modèle procédural athlétique BR (aucun fichier GLB inclus)'}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".glb,.gltf"
                    onChange={handleGlbFile}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={glbBusy}
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center gap-1 rounded-sm bg-[#FCD116] px-2.5 py-1.5 text-[11px] font-extrabold uppercase text-[#0d1912] hover:bg-[#ffe047] disabled:opacity-60"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Importer .GLB
                  </button>
                  {glbActive && (
                    <button
                      type="button"
                      onClick={handleGlbReset}
                      className="rounded-sm border border-white/20 bg-white/10 px-2 py-1.5 text-[11px] font-bold text-white/85 hover:bg-white/20"
                    >
                      Modèle BR
                    </button>
                  )}
                </div>
              </div>

              {glbMsg && (
                <div className="rounded-sm bg-black/35 px-2.5 py-1.5 text-[11px] text-[#FCD116]">
                  {glbMsg}
                </div>
              )}

              <p className="text-[10.5px] leading-relaxed text-white/60">
                Aucun personnage GLB photoréaliste n’est embarqué par défaut. Pour importer le vôtre
                (sources légales : Ready Player Me, Mixamo, Sketchfab CC0 ou export Blender en .GLB),
                visez &lt; 15 000 triangles, textures 512–1024 px et clips nommés{' '}
                <span className="text-white/85 font-semibold">
                  walk, jog, sprint, dribble, pass, shoot, tackle, celebrate
                </span>
                . Les matériaux nommés <span className="text-white/85 font-semibold">jersey / shirt / maillot</span>{' '}
                sont teintés automatiquement aux couleurs du club.
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-white/10 px-5 py-3">
          <button
            type="button"
            onClick={handleReset}
            className="flex items-center gap-1.5 rounded-md border border-white/20 bg-white/8 px-3 py-2 text-xs font-bold text-white/80 hover:bg-white/15"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Étalons officiels
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="rounded-md bg-[#009E49] px-5 py-2 font-display text-lg font-extrabold uppercase tracking-wide text-white hover:bg-[#02b354]"
          >
            Appliquer sur le terrain
          </button>
        </div>
      </div>
    </div>
  );
};
