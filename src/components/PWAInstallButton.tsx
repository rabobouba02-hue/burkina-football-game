import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="flex items-center gap-1.5 rounded-md border border-[#FCD116]/70 bg-[#0d2217]/90 px-3 py-1.5 font-display text-xs font-extrabold uppercase tracking-wider text-[#FCD116] hover:bg-[#133322]"
      >
        <Download className="h-3.5 w-3.5" />
        Installer l’app
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="flex items-center gap-1.5 rounded-md border border-white/25 bg-[rgba(12,20,15,0.78)] px-3 py-1.5 font-display text-xs font-bold uppercase tracking-wider text-white/90 hover:border-[#FCD116]/70 hover:text-[#FCD116]"
      >
        <Smartphone className="h-3.5 w-3.5" />
        Installer Android
      </button>

      {showGuide && (
        <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm rounded-lg border border-[#FCD116]/40 bg-[#0c1510] p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-display text-xl font-extrabold uppercase text-white">
                {isIOS ? 'Installer sur iPhone' : 'Installer sur Android'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="flex h-7 w-7 items-center justify-center rounded bg-white/10 text-white hover:bg-white/20"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {isIOS ? (
              <p className="text-xs leading-relaxed text-white/80">
                1. Appuyez sur le bouton <strong>Partager</strong> de Safari.
                <br />
                2. Choisissez <strong>Sur l’écran d’accueil</strong>.
              </p>
            ) : (
              <div className="space-y-2.5 text-xs leading-relaxed text-white/80">
                <p>
                  <strong>Installation immédiate (sans PC) :</strong>
                  <br />
                  1. Ouvrez ce lien dans <strong>Chrome</strong> sur Android.
                  <br />
                  2. Touchez le menu <strong>⋮</strong> en haut à droite.
                  <br />
                  3. Sélectionnez <strong>Installer l’application</strong> ou{' '}
                  <strong>Ajouter à l’écran d’accueil</strong>.
                </p>
                <p className="rounded bg-white/8 p-2 text-[11px] text-white/70">
                  <strong>APK natif (app-debug.apk) :</strong> connectez ce projet à GitHub, ouvrez{' '}
                  <em>Actions → Build Android APK</em>, puis téléchargez l’artefact{' '}
                  <strong>burkina-football-debug-apk</strong> directement depuis votre téléphone.
                </p>
              </div>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-4 w-full rounded-md bg-[#009E49] py-2 font-display text-sm font-extrabold uppercase tracking-wider text-white hover:bg-[#02b354]"
            >
              Compris
            </button>
          </div>
        </div>
      )}
    </>
  );
};
