import * as THREE from 'three';
import { HairStyle, KitPalette, PITCH_LENGTH, PITCH_WIDTH } from './types';

function setTextureQuality(tex: THREE.CanvasTexture, anisotropy: number, isColor = true) {
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * High-resolution mowed football pitch texture (2048x1024 POT for Android WebGL safety).
 * Pure, lush uniform green grass across the entire surface with subtle natural mowed
 * green stripes, organic green blade micro-grain, and crisp regulation white markings only.
 * Zero wear patches, zero white/gray/black blotches, zero bleached radial sheen.
 */
export function createPitchTexture(
  anisotropy: number,
  planeW = 120,
  planeH = 82,
  maxSize = 2048
): {
  map: THREE.CanvasTexture | null;
  ok: boolean;
} {
  try {
    // Strictly power-of-two (2048x1024 or 1024x512) for 100% Android/Mali/Adreno WebGL compatibility
    const W = maxSize >= 2048 ? 2048 : 1024;
    const H = W / 2;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { map: null, ok: false };

    // 1. Solid lush emerald base covering 100% of the canvas (no untextured/white/black gaps)
    ctx.fillStyle = '#2c9335';
    ctx.fillRect(0, 0, W, H);

    // Subtle green-only outer apron border stripes extending past touchlines & goal lines
    const apronStripes = 22;
    const aw = W / apronStripes;
    for (let i = 0; i < apronStripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#27822f' : '#2f9839';
      ctx.fillRect(i * aw, 0, aw + 1, H);
    }

    // Playable area margins matching the 3D pitch plane exactly (104x68 inside planeW x planeH)
    const padX = Math.round(W * ((planeW - PITCH_LENGTH) / 2 / planeW));
    const padY = Math.round(H * ((planeH - PITCH_WIDTH) / 2 / planeH));
    const fieldW = W - padX * 2;
    const fieldH = H - padY * 2;

    // 2. Alternating natural mowed green stripes (18 crisp longitudinal bands)
    const stripes = 18;
    const sw = fieldW / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#2b8f34' : '#39aa42';
      ctx.fillRect(padX + i * sw, padY, sw + 1, fieldH);
    }

    // 3. Very subtle cross-cut mower direction sheen (pure green hues only — never white/yellow)
    const hStripes = 10;
    const sh = fieldH / hStripes;
    for (let j = 0; j < hStripes; j++) {
      ctx.fillStyle = j % 2 === 0 ? 'rgba(72, 184, 74, 0.055)' : 'rgba(14, 62, 20, 0.045)';
      ctx.fillRect(padX, padY + j * sh, fieldW, sh + 1);
    }

    // 4. Organic grass blade micro-grain across the entire surface (green tones only)
    let seed = 4219;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const bladeCount = W >= 2048 ? 16000 : 8000;
    const bladeScale = W / 2048;
    for (let i = 0; i < bladeCount; i++) {
      const gx = rand() * W;
      const gy = rand() * H;
      const t = rand();
      if (t > 0.62) {
        ctx.fillStyle = 'rgba(76, 178, 72, 0.16)';
      } else if (t > 0.28) {
        ctx.fillStyle = 'rgba(42, 134, 48, 0.16)';
      } else {
        ctx.fillStyle = 'rgba(16, 70, 22, 0.18)';
      }
      ctx.fillRect(gx, gy, (2.2 + rand() * 3.0) * bladeScale, (1.6 + rand() * 2.4) * bladeScale);
    }

    // 5. Crisp regulation white pitch markings ONLY
    const line = '#F5F8F4';
    const pxPerMeterX = fieldW / PITCH_LENGTH;
    const pxPerMeterY = fieldH / PITCH_WIDTH;
    const strokeW = Math.max(3, Math.round(pxPerMeterX * 0.23));

    ctx.strokeStyle = line;
    ctx.lineWidth = strokeW;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Touchlines & goal lines
    ctx.strokeRect(padX, padY, fieldW, fieldH);

    // Halfway line
    ctx.beginPath();
    ctx.moveTo(W / 2, padY);
    ctx.lineTo(W / 2, padY + fieldH);
    ctx.stroke();

    // Center circle (9.15m radius)
    ctx.beginPath();
    ctx.ellipse(W / 2, H / 2, 9.15 * pxPerMeterX, 9.15 * pxPerMeterY, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Center spot
    ctx.fillStyle = line;
    ctx.beginPath();
    ctx.ellipse(W / 2, H / 2, strokeW * 1.3, strokeW * 1.3 * (pxPerMeterY / pxPerMeterX), 0, 0, Math.PI * 2);
    ctx.fill();

    // Penalty areas (16.5m x 40.3m) and Goal areas (5.5m x 18.3m)
    const penW = 16.5 * pxPerMeterX;
    const penH = 40.3 * pxPerMeterY;
    const goalBoxW = 5.5 * pxPerMeterX;
    const goalBoxH = 18.3 * pxPerMeterY;
    const penSpotDist = 11 * pxPerMeterX;
    const arcRx = 9.15 * pxPerMeterX;
    const arcRy = 9.15 * pxPerMeterY;

    // Left side (home goal)
    ctx.strokeRect(padX, H / 2 - penH / 2, penW, penH);
    ctx.strokeRect(padX, H / 2 - goalBoxH / 2, goalBoxW, goalBoxH);
    ctx.beginPath();
    ctx.ellipse(padX + penSpotDist, H / 2, strokeW * 1.1, strokeW * 1.1 * (pxPerMeterY / pxPerMeterX), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(padX + penSpotDist, H / 2, arcRx, arcRy, 0, -0.92, 0.92);
    ctx.stroke();

    // Right side (away goal)
    ctx.strokeRect(padX + fieldW - penW, H / 2 - penH / 2, penW, penH);
    ctx.strokeRect(padX + fieldW - goalBoxW, H / 2 - goalBoxH / 2, goalBoxW, goalBoxH);
    ctx.beginPath();
    ctx.ellipse(padX + fieldW - penSpotDist, H / 2, strokeW * 1.1, strokeW * 1.1 * (pxPerMeterY / pxPerMeterX), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(padX + fieldW - penSpotDist, H / 2, arcRx, arcRy, 0, Math.PI - 0.92, Math.PI + 0.92);
    ctx.stroke();

    // Corner arcs
    const cRx = 1.45 * pxPerMeterX;
    const cRy = 1.45 * pxPerMeterY;
    const corners: Array<[number, number, number, number]> = [
      [padX, padY, 0, Math.PI / 2],
      [padX + fieldW, padY, Math.PI / 2, Math.PI],
      [padX + fieldW, padY + fieldH, Math.PI, Math.PI * 1.5],
      [padX, padY + fieldH, Math.PI * 1.5, Math.PI * 2],
    ];
    for (const [cx, cy, a0, a1] of corners) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, cRx, cRy, 0, a0, a1);
      ctx.stroke();
    }

    // Verify rendered canvas contains valid opaque green turf pixels (Android WebView guard)
    const sample = ctx.getImageData(Math.round(W * 0.25), Math.round(H * 0.25), 1, 1).data;
    if (sample[3] < 200 || sample[1] <= sample[0] || sample[1] <= sample[2]) {
      return { map: null, ok: false };
    }

    const map = new THREE.CanvasTexture(canvas);
    map.wrapS = THREE.ClampToEdgeWrapping;
    map.wrapT = THREE.ClampToEdgeWrapping;
    // Use LinearFilter on lower-res textures to avoid Mali/Adreno mipmap edge bugs
    if (W >= 2048) {
      map.generateMipmaps = true;
      map.minFilter = THREE.LinearMipmapLinearFilter;
    } else {
      map.generateMipmaps = false;
      map.minFilter = THREE.LinearFilter;
    }
    map.magFilter = THREE.LinearFilter;
    setTextureQuality(map, anisotropy, true);
    return { map, ok: true };
  } catch {
    return { map: null, ok: false };
  }
}

/**
 * High-resolution (1024x1024 POT) professional soccer jersey texture wrapped around
 * the 3D torso cylinder (front centered at U=0.5, back centered at U=0/1).
 * Includes:
 *  - Left chest: small official BR shield crest
 *  - Center chest: large bold BR brand emblem
 *  - Back: player name (top) -> small BR logo -> large jersey number
 */
export function createJerseyTexture(
  kit: KitPalette,
  number: number,
  playerName: string,
  isGk: boolean,
  anisotropy: number
): THREE.CanvasTexture {
  const W = 1024;
  const H = 1024;
  const canvas = document.createElement('canvas');
  // Use 512x512 POT backing canvas (4x lower Android VRAM across 22 players while keeping crisp BR logos)
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(0.5, 0.5);

  const primary = isGk ? kit.gkShirt : kit.shirtPrimary;
  const secondary = isGk ? kit.gkShorts : kit.shirtSecondary;
  const accent = isGk ? '#111613' : kit.shirtAccent;
  const numColor = isGk ? '#101613' : kit.numberColor;
  const lightBase = isColorLight(primary);
  const logoMain = isGk ? '#101613' : lightBase ? '#0f1b14' : '#FFFFFF';
  const logoAccent = isGk ? '#FFFFFF' : kit.shirtAccent;

  // Base jersey fabric fill with subtle athletic torso shading (pecs, sternum, rib contour)
  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, W, H);

  // Subtle shoulder yoke darkening & chest light falloff for 3D cloth depth
  const bodyShade = ctx.createLinearGradient(0, 0, 0, H);
  bodyShade.addColorStop(0, 'rgba(0,0,0,0.16)');
  bodyShade.addColorStop(0.18, 'rgba(255,255,255,0.08)');
  bodyShade.addColorStop(0.42, 'rgba(255,255,255,0.04)');
  bodyShade.addColorStop(0.75, 'rgba(0,0,0,0.06)');
  bodyShade.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = bodyShade;
  ctx.fillRect(0, 0, W, H);

  // Subtle side rib ambient occlusion under arms (U=0.25 and U=0.75)
  for (const sx of [W * 0.25, W * 0.75]) {
    const sideAO = ctx.createRadialGradient(sx, H * 0.52, 12, sx, H * 0.52, 125);
    sideAO.addColorStop(0, 'rgba(0,0,0,0.2)');
    sideAO.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sideAO;
    ctx.fillRect(sx - 130, 0, 260, H);
  }

  if (!isGk) {
    if (kit.pattern === 'chevron') {
      // Pro international chevron design with subtle vertical jacquard pin-stripes
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      for (let x = 0; x < W; x += 48) {
        ctx.fillRect(x, 0, 18, H);
      }

      // Dynamic diagonal shoulder yoke + double V-chevron in secondary & accent
      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.moveTo(0, H * 0.14);
      ctx.lineTo(W * 0.25, H * 0.28);
      ctx.lineTo(W * 0.5, H * 0.14);
      ctx.lineTo(W * 0.75, H * 0.28);
      ctx.lineTo(W, H * 0.14);
      ctx.lineTo(W, H * 0.30);
      ctx.lineTo(W * 0.75, H * 0.44);
      ctx.lineTo(W * 0.5, H * 0.30);
      ctx.lineTo(W * 0.25, H * 0.44);
      ctx.lineTo(0, H * 0.30);
      ctx.closePath();
      ctx.fill();

      // Gold accent piping along chevron edges
      ctx.strokeStyle = accent;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(0, H * 0.14);
      ctx.lineTo(W * 0.25, H * 0.28);
      ctx.lineTo(W * 0.5, H * 0.14);
      ctx.lineTo(W * 0.75, H * 0.28);
      ctx.lineTo(W, H * 0.14);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, H * 0.30);
      ctx.lineTo(W * 0.25, H * 0.44);
      ctx.lineTo(W * 0.5, H * 0.30);
      ctx.lineTo(W * 0.75, H * 0.44);
      ctx.lineTo(W, H * 0.30);
      ctx.stroke();

      // Pro side athletic panels (at U=0.25 and U=0.75 under arms)
      ctx.fillStyle = secondary;
      ctx.fillRect(W * 0.22, H * 0.38, W * 0.06, H * 0.54);
      ctx.fillRect(W * 0.72, H * 0.38, W * 0.06, H * 0.54);
      ctx.fillStyle = accent;
      ctx.fillRect(W * 0.215, H * 0.38, 6, H * 0.54);
      ctx.fillRect(W * 0.28, H * 0.38, 6, H * 0.54);
      ctx.fillRect(W * 0.715, H * 0.38, 6, H * 0.54);
      ctx.fillRect(W * 0.78, H * 0.38, 6, H * 0.54);

      // Lower tricolore hem band
      ctx.fillStyle = secondary;
      ctx.fillRect(0, H * 0.89, W, H * 0.11);
      ctx.fillStyle = accent;
      ctx.fillRect(0, H * 0.875, W, 14);
    } else if (kit.pattern === 'stripe') {
      const band = W / 8;
      for (let i = 0; i < 8; i++) {
        if (i % 2 === 1) {
          ctx.fillStyle = secondary;
          ctx.fillRect(i * band, 0, band * 0.58, H);
        }
      }
      ctx.fillStyle = accent;
      ctx.fillRect(0, H * 0.89, W, 16);
      ctx.fillStyle = secondary;
      ctx.fillRect(0, H * 0.905, W, H * 0.095);
    } else if (kit.pattern === 'sash') {
      ctx.fillStyle = secondary;
      ctx.save();
      ctx.translate(W * 0.5, H * 0.5);
      ctx.rotate(-0.42);
      ctx.fillRect(-W, -52, W * 2, 104);
      ctx.restore();
      ctx.fillStyle = accent;
      ctx.fillRect(0, H * 0.89, W, H * 0.04);
      ctx.fillStyle = secondary;
      ctx.fillRect(0, H * 0.93, W, H * 0.07);
    } else if (kit.pattern === 'hoops') {
      for (let y = 130; y < H - 80; y += 165) {
        ctx.fillStyle = secondary;
        ctx.fillRect(0, y, W, 56);
        ctx.fillStyle = accent;
        ctx.fillRect(0, y + 56, W, 10);
      }
      ctx.fillStyle = secondary;
      ctx.fillRect(0, H * 0.91, W, H * 0.09);
    } else {
      ctx.fillStyle = secondary;
      ctx.fillRect(0, H * 0.055, W, H * 0.04);
      ctx.fillStyle = accent;
      ctx.fillRect(0, H * 0.895, W, 14);
      ctx.fillStyle = secondary;
      ctx.fillRect(0, H * 0.91, W, H * 0.09);
    }
  } else {
    // Goalkeeper pro diagonal geometric graphic
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    for (let x = -H; x < W + H; x += 92) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 42, 0);
      ctx.lineTo(x - 320 + 42, H);
      ctx.lineTo(x - 320, H);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = secondary;
    ctx.fillRect(0, H * 0.89, W, H * 0.11);
  }

  // Ribbed athletic collar band + V-neck trim at center front
  ctx.fillStyle = isGk ? '#121815' : accent;
  ctx.fillRect(0, 0, W, 42);
  ctx.fillStyle = secondary;
  ctx.fillRect(0, 42, W, 14);

  const frontX = W * 0.5;
  ctx.fillStyle = isGk ? '#121815' : accent;
  ctx.beginPath();
  ctx.moveTo(frontX - 58, 36);
  ctx.lineTo(frontX, 118);
  ctx.lineTo(frontX + 58, 36);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = primary;
  ctx.beginPath();
  ctx.moveTo(frontX - 38, 34);
  ctx.lineTo(frontX, 92);
  ctx.lineTo(frontX + 38, 34);
  ctx.closePath();
  ctx.fill();

  // Subtle breathable mesh knit fabric grain + stitched shoulder & hem seams
  for (let y = 0; y < H; y += 8) {
    ctx.fillStyle = y % 16 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(0, y, W, 3);
  }
  for (let x = 0; x < W; x += 10) {
    ctx.fillStyle = x % 20 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.03)';
    ctx.fillRect(x, 0, 2, H);
  }
  // Micro-perforated athletic cloth creases near lower waist
  ctx.strokeStyle = 'rgba(0,0,0,0.12)';
  ctx.lineWidth = 4;
  for (const foldY of [H * 0.74, H * 0.80, H * 0.855]) {
    ctx.beginPath();
    ctx.moveTo(W * 0.34, foldY);
    ctx.quadraticCurveTo(W * 0.5, foldY + 12, W * 0.66, foldY - 4);
    ctx.stroke();
  }
  // Double-stitched raglan shoulder seam accents
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 3;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(W * 0.34, 48);
  ctx.lineTo(W * 0.25, H * 0.30);
  ctx.moveTo(W * 0.66, 48);
  ctx.lineTo(W * 0.75, H * 0.30);
  ctx.stroke();
  ctx.setLineDash([]);

  // ---- FRONT: 1. Small BR shield crest (left chest = heart side, U > 0.5 -> +X) ----
  drawBRCrest(ctx, frontX + 94, H * 0.255, 42, kit, isGk, Boolean(kit.crestStar));

  // ---- FRONT: Small front squad number (right chest balance) ----
  ctx.save();
  ctx.font = '800 54px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = lightBase ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 6;
  ctx.strokeText(String(number), frontX - 96, H * 0.255);
  ctx.fillStyle = numColor;
  ctx.fillText(String(number), frontX - 96, H * 0.255);
  ctx.restore();

  // ---- FRONT: 2. Large BR logo centered across the chest ----
  drawBRChestLogo(ctx, frontX, H * 0.51, logoMain, logoAccent, secondary);

  // ---- BACK (seam at U=0 and U=1 so it wraps cleanly & reads left-to-right!) ----
  const cleanName = playerName.toUpperCase().replace(/^B\.\s*/, '');
  const backXs = [0, W];
  for (const bx of backXs) {
    // 1. Player Name at the top of the back
    ctx.save();
    ctx.font = '800 76px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const maxNameWidth = 360;
    ctx.strokeStyle = lightBase ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 8;
    ctx.strokeText(cleanName, bx, H * 0.20, maxNameWidth);
    ctx.fillStyle = numColor;
    ctx.fillText(cleanName, bx, H * 0.20, maxNameWidth);
    ctx.restore();

    // 2. Small official BR logo centered above the back number
    const badgeFg = isColorLight(secondary) ? '#101613' : '#FFFFFF';
    drawBRBadgeInline(ctx, bx, H * 0.315, 34, badgeFg, logoAccent, secondary);

    // 3. Large bold Jersey Number underneath
    ctx.save();
    ctx.font = '800 330px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = lightBase ? 'rgba(255,255,255,0.6)' : 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 14;
    ctx.strokeText(String(number), bx, H * 0.60);
    ctx.fillStyle = numColor;
    ctx.fillText(String(number), bx, H * 0.60);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return setTextureQuality(tex, anisotropy, true);
}

function isColorLight(hex: string): boolean {
  const c = hex.replace('#', '');
  if (c.length !== 6) return false;
  const r = parseInt(c.slice(0, 2), 16);
  const g = parseInt(c.slice(2, 4), 16);
  const b = parseInt(c.slice(4, 6), 16);
  return r * 0.299 + g * 0.587 + b * 0.114 > 175;
}

/**
 * Small heraldic official BR crest shield on left chest.
 */
function drawBRCrest(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  kit: KitPalette,
  isGk: boolean,
  showStar: boolean
) {
  ctx.save();
  ctx.translate(cx, cy);

  // Outer shield shape
  const s = size;
  const shieldPath = () => {
    ctx.beginPath();
    ctx.moveTo(-s * 0.85, -s * 0.9);
    ctx.lineTo(s * 0.85, -s * 0.9);
    ctx.lineTo(s * 0.85, -s * 0.05);
    ctx.quadraticCurveTo(s * 0.82, s * 0.72, 0, s * 1.12);
    ctx.quadraticCurveTo(-s * 0.82, s * 0.72, -s * 0.85, -s * 0.05);
    ctx.closePath();
  };

  // Drop shadow for stitched emblem depth
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 2;
  shieldPath();
  ctx.fillStyle = isGk ? '#121815' : '#0f1b14';
  ctx.fill();

  // Clip inside shield for diagonal dual-color club backing
  ctx.shadowColor = 'transparent';
  ctx.save();
  shieldPath();
  ctx.clip();
  ctx.fillStyle = isGk ? kit.gkShorts : kit.shirtSecondary;
  ctx.fillRect(-s, -s, s * 2, s * 2.2);
  ctx.fillStyle = isGk ? '#141a16' : kit.shirtPrimary;
  ctx.beginPath();
  ctx.moveTo(-s, -s);
  ctx.lineTo(s, -s);
  ctx.lineTo(-s, s * 1.2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Gold metallic crest border
  shieldPath();
  ctx.strokeStyle = isGk ? '#FCD116' : kit.shirtAccent;
  ctx.lineWidth = 5;
  ctx.stroke();

  // Star above crest for national champions / Étalons
  if (showStar) {
    drawStar(ctx, 0, -s * 1.22, 5, s * 0.34, s * 0.15, '#FCD116');
  }

  // Bold BR monogram centered inside shield
  ctx.font = `800 ${Math.round(s * 1.05)}px "Barlow Condensed", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 4;
  ctx.strokeText('BR', 0, s * 0.06);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('BR', 0, s * 0.06);

  ctx.restore();
}

/**
 * Large sleek pro club BR brand emblem centered across front chest.
 */
function drawBRChestLogo(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  mainColor: string,
  accentColor: string,
  secondaryColor: string
) {
  ctx.save();
  ctx.translate(cx, cy);

  // Subtle dynamic slanted frame (pro club sponsor silhouette) with contrast matched to logo color
  const mainIsLight = isColorLight(mainColor);
  ctx.fillStyle = mainIsLight ? 'rgba(8, 16, 12, 0.36)' : 'rgba(255, 255, 255, 0.44)';
  ctx.beginPath();
  ctx.moveTo(-116, -68);
  ctx.lineTo(132, -68);
  ctx.lineTo(116, 72);
  ctx.lineTo(-132, 72);
  ctx.closePath();
  ctx.fill();

  // Bold top & bottom speed bars in club accent
  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.moveTo(-114, -74);
  ctx.lineTo(136, -74);
  ctx.lineTo(132, -60);
  ctx.lineTo(-118, -60);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = secondaryColor;
  ctx.beginPath();
  ctx.moveTo(-124, 62);
  ctx.lineTo(122, 62);
  ctx.lineTo(118, 76);
  ctx.lineTo(-128, 76);
  ctx.closePath();
  ctx.fill();

  // Large iconic slanted "BR" lettering
  ctx.transform(1, 0, -0.14, 1, 0, 0);
  ctx.font = '800 132px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = mainIsLight ? 'rgba(0,0,0,0.48)' : 'rgba(255,255,255,0.68)';
  ctx.lineWidth = 10;
  ctx.strokeText('BR', 0, 2);
  ctx.fillStyle = mainColor;
  ctx.fillText('BR', 0, 2);

  // Crisp subtle inner highlight dot/star accent
  drawStar(ctx, 98, -32, 5, 13, 6, accentColor);

  ctx.restore();
}

/**
 * Compact BR emblem placed cleanly above the jersey number on the back.
 */
function drawBRBadgeInline(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  h: number,
  mainColor: string,
  accentColor: string,
  secondaryColor: string
) {
  ctx.save();
  ctx.translate(cx, cy);

  const rx = -h * 1.35;
  const ry = -h * 0.72;
  const rw = h * 2.7;
  const rh = h * 1.44;
  const rad = 6;

  ctx.fillStyle = secondaryColor;
  ctx.beginPath();
  ctx.moveTo(rx + rad, ry);
  ctx.lineTo(rx + rw - rad, ry);
  ctx.quadraticCurveTo(rx + rw, ry, rx + rw, ry + rad);
  ctx.lineTo(rx + rw, ry + rh - rad);
  ctx.quadraticCurveTo(rx + rw, ry + rh, rx + rw - rad, ry + rh);
  ctx.lineTo(rx + rad, ry + rh);
  ctx.quadraticCurveTo(rx, ry + rh, rx, ry + rh - rad);
  ctx.lineTo(rx, ry + rad);
  ctx.quadraticCurveTo(rx, ry, rx + rad, ry);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 3.5;
  ctx.stroke();

  ctx.font = `800 ${Math.round(h * 1.15)}px "Barlow Condensed", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = mainColor;
  ctx.fillText('BR', 0, 2);

  ctx.restore();
}

function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  spikes: number,
  outerR: number,
  innerR: number,
  color: string
) {
  let rot = (Math.PI / 2) * 3;
  const step = Math.PI / spikes;
  ctx.beginPath();
  ctx.moveTo(cx, cy - outerR);
  for (let i = 0; i < spikes; i++) {
    ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
    rot += step;
    ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
    rot += step;
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

/**
 * Shared seamless micro-knit athletic cloth bump map (cached once for all 22 players).
 * Linear data map — stays ultra-light on Android VRAM (~64 KB).
 */
let cachedFabricBump: THREE.CanvasTexture | null = null;

export function getSharedFabricBumpTexture(): THREE.CanvasTexture {
  if (cachedFabricBump) return cachedFabricBump;
  const S = 128;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, S, S);

  // Breathable interlock athletic weave dimples
  for (let y = 0; y < S; y += 4) {
    for (let x = 0; x < S; x += 4) {
      const offset = (y / 4) % 2 === 0 ? 0 : 2;
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect((x + offset) % S, y, 2, 2);
      ctx.fillStyle = 'rgba(0,0,0,0.24)';
      ctx.fillRect((x + offset + 2) % S, (y + 2) % S, 2, 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  cachedFabricBump = tex;
  return tex;
}

/**
 * Cached pro football shorts texture with stitched side stripe, waistband & BR micro-emblem.
 */
const shortsTexCache = new Map<string, THREE.CanvasTexture>();

export function getSharedShortsTexture(
  kit: KitPalette,
  isGk: boolean,
  anisotropy: number
): THREE.CanvasTexture {
  const base = isGk ? kit.gkShorts : kit.shortsColor;
  const stripe = isGk ? kit.gkShirt : kit.shirtSecondary;
  const accent = isGk ? '#111613' : kit.shirtAccent;
  const key = `${base}_${stripe}_${accent}_${isGk ? 'gk' : 'out'}`;
  const existing = shortsTexCache.get(key);
  if (existing) return existing;

  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, S, S);

  // Subtle fabric fold shading
  const shade = ctx.createLinearGradient(0, 0, 0, S);
  shade.addColorStop(0, 'rgba(0,0,0,0.18)');
  shade.addColorStop(0.28, 'rgba(255,255,255,0.06)');
  shade.addColorStop(0.85, 'rgba(0,0,0,0.10)');
  shade.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, S, S);

  // Elasticated ribbed waistband + stitched hem trim
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(0, 0, S, 24);
  ctx.fillStyle = accent;
  ctx.fillRect(0, S - 18, S, 8);
  ctx.fillStyle = stripe;
  ctx.fillRect(0, S - 10, S, 10);

  // Athletic side stripe panels (at U=0.25 and U=0.75)
  for (const sx of [S * 0.25, S * 0.75]) {
    ctx.fillStyle = stripe;
    ctx.fillRect(sx - 10, 24, 20, S - 34);
    ctx.fillStyle = accent;
    ctx.fillRect(sx - 12, 24, 3, S - 34);
    ctx.fillRect(sx + 9, 24, 3, S - 34);
  }

  // Subtle BR micro-emblem on front thigh (U=0.5)
  ctx.save();
  ctx.translate(S * 0.5, S * 0.72);
  ctx.fillStyle = accent;
  ctx.fillRect(-16, -9, 32, 18);
  ctx.fillStyle = '#0e1612';
  ctx.fillRect(-14, -7, 28, 14);
  ctx.font = '800 11px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('BR', 0, 1);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  setTextureQuality(tex, anisotropy, true);
  shortsTexCache.set(key, tex);
  return tex;
}

/**
 * Detailed procedural human face texture with sculpted cheekbones, brow ridge shadow,
 * layered eyes/irises/catchlights, nostrils, lips, and realistic fade hairline.
 */
export function createFaceTexture(
  skinColor: string,
  hairColor: string,
  hairStyle: HairStyle,
  faceSeed = 0
): THREE.CanvasTexture {
  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;

  const s = Math.abs(Math.floor(faceSeed));
  const browThickness = 3.4 + (s % 4) * 0.65;
  const browArch = (s % 3 === 0 ? -1 : s % 3 === 1 ? 0 : 1) * 3.5;
  const eyeScale = 0.92 + ((s >> 2) % 4) * 0.06;
  const irisColors = ['#2b190f', '#3b2416', '#4a2e18', '#1d120c', '#53351c'];
  const irisColor = irisColors[(s >> 3) % irisColors.length];
  const beardStyle = s % 6; // 0: clean, 1: stubble, 2: goatee, 3: full beard, 4: chinstrap, 5: mustache+stubble
  const lipFullness = 0.88 + ((s >> 4) % 4) * 0.12;

  ctx.fillStyle = skinColor;
  ctx.fillRect(0, 0, S, S);

  // Anatomical vertical ambient occlusion shading around forehead, jaw, and chin
  const shade = ctx.createLinearGradient(0, 0, 0, S);
  shade.addColorStop(0, 'rgba(0,0,0,0.22)');
  shade.addColorStop(0.24, 'rgba(255,220,190,0.08)');
  shade.addColorStop(0.45, 'rgba(255,220,190,0.05)');
  shade.addColorStop(0.75, 'rgba(0,0,0,0.08)');
  shade.addColorStop(1, 'rgba(0,0,0,0.34)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, S, S);

  // Front of head LatheGeometry sits at U=0.5 (rotated PI in playerModel.ts)
  const cx = S * 0.5;
  const eyeY = S * 0.445;
  const eyeSep = 23 + (s % 4);

  // Sculpted forehead & cheekbone highlights + temple shadow
  for (const dir of [-1, 1]) {
    const cheek = ctx.createRadialGradient(cx + dir * 32, eyeY + 26, 4, cx + dir * 32, eyeY + 26, 26);
    cheek.addColorStop(0, 'rgba(255,228,200,0.16)');
    cheek.addColorStop(1, 'rgba(255,228,200,0)');
    ctx.fillStyle = cheek;
    ctx.fillRect(cx + dir * 6 - 30, eyeY, 60, 56);

    const temple = ctx.createRadialGradient(cx + dir * 56, eyeY - 12, 4, cx + dir * 56, eyeY - 12, 30);
    temple.addColorStop(0, 'rgba(0,0,0,0.22)');
    temple.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = temple;
    ctx.fillRect(cx + dir * 56 - 32, eyeY - 42, 64, 64);
  }

  // Soft brow ridge highlight
  const browGlow = ctx.createRadialGradient(cx, eyeY - 24, 4, cx, eyeY - 24, 42);
  browGlow.addColorStop(0, 'rgba(255,232,208,0.12)');
  browGlow.addColorStop(1, 'rgba(255,232,208,0)');
  ctx.fillStyle = browGlow;
  ctx.fillRect(cx - 48, eyeY - 56, 96, 56);

  // Hairline & tapered athletic skin-fade around back/sides
  ctx.fillStyle = hairColor;
  if (hairStyle === 'fade' || hairStyle === 'buzz') {
    ctx.fillRect(0, 0, S, S * 0.24);
    const fadeG = ctx.createLinearGradient(0, S * 0.22, 0, S * 0.56);
    fadeG.addColorStop(0, 'rgba(15,12,10,0.52)');
    fadeG.addColorStop(0.55, 'rgba(15,12,10,0.18)');
    fadeG.addColorStop(1, 'rgba(15,12,10,0)');
    ctx.fillStyle = fadeG;
    ctx.fillRect(0, S * 0.22, S * 0.27, S * 0.34);
    ctx.fillRect(S * 0.73, S * 0.22, S * 0.27, S * 0.34);
    // Crisp lined-up temple taper
    ctx.fillStyle = hairColor;
    ctx.fillRect(cx - 56, S * 0.20, 14, 18);
    ctx.fillRect(cx + 42, S * 0.20, 14, 18);
  } else {
    ctx.fillRect(0, 0, S, S * 0.28);
  }

  // Eye socket soft ambient occlusion
  for (const ex of [cx - eyeSep, cx + eyeSep]) {
    const sock = ctx.createRadialGradient(ex, eyeY, 2, ex, eyeY, 18);
    sock.addColorStop(0, 'rgba(20,10,8,0.28)');
    sock.addColorStop(1, 'rgba(20,10,8,0)');
    ctx.fillStyle = sock;
    ctx.fillRect(ex - 20, eyeY - 18, 40, 36);
  }

  // Natural sculpted eyebrows (unique thickness & arch per player)
  ctx.strokeStyle = hairColor;
  ctx.lineWidth = browThickness;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - eyeSep - 11, eyeY - 12);
  ctx.quadraticCurveTo(cx - eyeSep, eyeY - 16 - browArch, cx - eyeSep + 10, eyeY - 11);
  ctx.moveTo(cx + eyeSep - 10, eyeY - 11);
  ctx.quadraticCurveTo(cx + eyeSep, eyeY - 16 - browArch, cx + eyeSep + 11, eyeY - 12);
  ctx.stroke();

  // Layered realistic eyes (sclera, upper lash shadow, varied iris + pupil + specular catchlight)
  for (const ex of [cx - eyeSep, cx + eyeSep]) {
    ctx.fillStyle = '#ece8e0';
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, 8.8 * eyeScale, 5.0 * eyeScale, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = irisColor;
    ctx.beginPath();
    ctx.arc(ex, eyeY + 0.3, 4.3 * eyeScale, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#0c0806';
    ctx.beginPath();
    ctx.arc(ex, eyeY + 0.3, 2.1 * eyeScale, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.beginPath();
    ctx.arc(ex - 1.4, eyeY - 1.3, 1.25, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(18,10,8,0.82)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(ex - 9.2 * eyeScale, eyeY - 0.5);
    ctx.quadraticCurveTo(ex, eyeY - 6.8 * eyeScale, ex + 9.2 * eyeScale, eyeY - 0.5);
    ctx.stroke();
  }

  // Nose bridge highlight + alar sides + nostrils + philtrum
  const noseHighlight = ctx.createLinearGradient(cx, eyeY + 2, cx, eyeY + 30);
  noseHighlight.addColorStop(0, 'rgba(255,232,208,0.18)');
  noseHighlight.addColorStop(1, 'rgba(255,232,208,0.06)');
  ctx.fillStyle = noseHighlight;
  ctx.fillRect(cx - 4.5, eyeY + 2, 9, 28);

  ctx.fillStyle = 'rgba(16,6,4,0.22)';
  ctx.beginPath();
  ctx.ellipse(cx - 8, eyeY + 28, 3.8, 7, 0.25, 0, Math.PI * 2);
  ctx.ellipse(cx + 8, eyeY + 28, 3.8, 7, -0.25, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(18,8,5,0.42)';
  ctx.beginPath();
  ctx.ellipse(cx - 5.2, eyeY + 33, 4.2, 2.5, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + 5.2, eyeY + 33, 4.2, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(0,0,0,0.14)';
  ctx.fillRect(cx - 2.5, eyeY + 37, 5, 10);

  // Varied athletic lips
  ctx.fillStyle = 'rgba(54, 18, 16, 0.62)';
  ctx.beginPath();
  ctx.ellipse(cx, eyeY + 50, 14.5, 3.8 * lipFullness, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(122, 54, 48, 0.45)';
  ctx.beginPath();
  ctx.ellipse(cx, eyeY + 54, 13.0, 4.0 * lipFullness, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 220, 210, 0.22)';
  ctx.beginPath();
  ctx.ellipse(cx, eyeY + 55.5, 6.5, 1.8, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(20, 8, 6, 0.72)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(cx - 14.5, eyeY + 51.5);
  ctx.quadraticCurveTo(cx, eyeY + 52.8, cx + 14.5, eyeY + 51.5);
  ctx.stroke();

  // Varied facial hair per player (6 distinct looks)
  ctx.save();
  ctx.fillStyle = hairColor;
  if (beardStyle === 1) {
    // Light athletic stubble
    ctx.globalAlpha = 0.22;
    ctx.beginPath();
    ctx.ellipse(cx, eyeY + 67, 29, 19, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (beardStyle === 2) {
    // Trimmed goatee + mustache
    ctx.globalAlpha = 0.68;
    ctx.fillRect(cx - 14, eyeY + 41, 28, 5);
    ctx.beginPath();
    ctx.ellipse(cx, eyeY + 71, 15, 11, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (beardStyle === 3) {
    // Full sculpted beard
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.moveTo(cx - 46, eyeY + 26);
    ctx.quadraticCurveTo(cx - 42, eyeY + 86, cx, eyeY + 90);
    ctx.quadraticCurveTo(cx + 42, eyeY + 86, cx + 46, eyeY + 26);
    ctx.lineTo(cx + 34, eyeY + 48);
    ctx.quadraticCurveTo(cx, eyeY + 64, cx - 34, eyeY + 48);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(cx - 16, eyeY + 41, 32, 6);
  } else if (beardStyle === 4) {
    // Sharp chinstrap along jawline
    ctx.globalAlpha = 0.64;
    ctx.strokeStyle = hairColor;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(cx - 46, eyeY + 28);
    ctx.quadraticCurveTo(cx - 34, eyeY + 76, cx, eyeY + 80);
    ctx.quadraticCurveTo(cx + 34, eyeY + 76, cx + 46, eyeY + 28);
    ctx.stroke();
  } else if (beardStyle === 5) {
    // Mustache + subtle chin stubble
    ctx.globalAlpha = 0.6;
    ctx.fillRect(cx - 16, eyeY + 41, 32, 5.5);
    ctx.globalAlpha = 0.25;
    ctx.beginPath();
    ctx.ellipse(cx, eyeY + 69, 21, 12, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Modern match football texture with geometric panels & subtle Burkina gold/red accents.
 */
export function createBallTexture(anisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f6f7f2';
  ctx.fillRect(0, 0, S, S);

  // Subtle leather grain
  for (let i = 0; i < 4000; i++) {
    const v = 228 + (i % 24);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect((i * 73) % S, (i * 137) % S, 2, 2);
  }

  // Stylized dark pentagon panels with Burkina red/gold seams
  const pts: Array<[number, number, string]> = [
    [S * 0.5, S * 0.5, '#191c1a'],
    [S * 0.18, S * 0.25, '#cf2124'],
    [S * 0.82, S * 0.25, '#008b43'],
    [S * 0.18, S * 0.75, '#008b43'],
    [S * 0.82, S * 0.75, '#cf2124'],
    [S * 0.5, S * 0.08, '#191c1a'],
    [S * 0.5, S * 0.92, '#191c1a'],
  ];

  for (const [cx, cy, color] of pts) {
    ctx.beginPath();
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 - Math.PI / 2;
      const px = cx + Math.cos(a) * 46;
      const py = cy + Math.sin(a) * 46;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#e5b81e';
    ctx.stroke();
  }

  // Connecting stitch lines
  ctx.strokeStyle = '#252926';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, S / 2);
  ctx.lineTo(S, S / 2);
  ctx.moveTo(S / 2, 0);
  ctx.lineTo(S / 2, S);
  ctx.stroke();

  const bCanvas = document.createElement('canvas');
  bCanvas.width = 256;
  bCanvas.height = 256;
  const bCtx = bCanvas.getContext('2d')!;
  bCtx.fillStyle = '#c8c8c8';
  bCtx.fillRect(0, 0, 256, 256);
  bCtx.strokeStyle = '#404040';
  bCtx.lineWidth = 4;
  for (const [cx, cy] of pts) {
    bCtx.beginPath();
    bCtx.arc(cx / 2, cy / 2, 23, 0, Math.PI * 2);
    bCtx.stroke();
  }

  const map = new THREE.CanvasTexture(canvas);
  setTextureQuality(map, anisotropy, true);
  const bumpMap = new THREE.CanvasTexture(bCanvas);
  setTextureQuality(bumpMap, anisotropy, false);
  return { map, bumpMap };
}

/**
 * Woven goal net alpha texture so the netting looks sharp and realistic with transparency.
 */
export function createNetTexture(): THREE.CanvasTexture {
  const S = 128;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, S, S);
  ctx.strokeStyle = 'rgba(245, 248, 244, 0.9)';
  ctx.lineWidth = 5;

  const step = 32;
  for (let i = 0; i <= S; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, S);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(S, i);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Digital-style stadium perimeter ad board celebrating Stade du 4-Août and Burkina Faso.
 */
export function createAdBoardTexture(anisotropy: number): THREE.CanvasTexture {
  // Strictly power-of-two (1024 x 128) for Android WebGL compatibility
  const W = 1024;
  const H = 128;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const panels = [
    { bg: '#CF2124', fg: '#FFFFFF', text: 'STADE DU 4-AOÛT · OUAGADOUGOU', accent: '#F8CE21' },
    { bg: '#007C3A', fg: '#F8CE21', text: 'ALLEZ LES ÉTALONS ★ BURKINA FASO', accent: '#EF2B2D' },
    { bg: '#131916', fg: '#FFFFFF', text: 'FASOFOOT · CHAMPIONNAT NATIONAL', accent: '#00A854' },
    { bg: '#EAB914', fg: '#102418', text: 'BURKINA FOOTBALL GAME', accent: '#CF2124' },
  ];

  const pw = W / panels.length;
  panels.forEach((p, idx) => {
    const x = idx * pw;
    ctx.fillStyle = p.bg;
    ctx.fillRect(x, 0, pw, H);
    ctx.fillStyle = p.accent;
    ctx.fillRect(x, 0, pw, 10);
    ctx.fillRect(x, H - 10, pw, 10);
    ctx.fillStyle = p.fg;
    ctx.font = '800 24px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.text, x + pw / 2, H / 2);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return setTextureQuality(tex, anisotropy, true);
}

/**
 * Sky dome gradient texture (Sunny Sahel Day, Golden Hour Sunset, or Floodlit Night).
 */
export function createSkyTexture(mode: 'day' | 'sunset' | 'night'): THREE.CanvasTexture {
  const W = 512;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, H);
  if (mode === 'day') {
    grad.addColorStop(0.0, '#1e6ec4');
    grad.addColorStop(0.32, '#4ea0ea');
    grad.addColorStop(0.50, '#9bd0f7');
    grad.addColorStop(0.60, '#d8eefc');
    grad.addColorStop(0.76, '#b09a7e');
    grad.addColorStop(1.0, '#6e5c48');
  } else if (mode === 'sunset') {
    grad.addColorStop(0.0, '#2a629c');
    grad.addColorStop(0.32, '#5c91c4');
    grad.addColorStop(0.50, '#e39b66');
    grad.addColorStop(0.58, '#f5c484');
    grad.addColorStop(0.72, '#a37256');
    grad.addColorStop(1.0, '#3e332c');
  } else {
    grad.addColorStop(0.0, '#0c182b');
    grad.addColorStop(0.38, '#172e50');
    grad.addColorStop(0.52, '#274368');
    grad.addColorStop(0.64, '#1e2f40');
    grad.addColorStop(1.0, '#121920');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  if (mode === 'day') {
    const sunGrad = ctx.createRadialGradient(W * 0.65, H * 0.24, 6, W * 0.65, H * 0.24, 110);
    sunGrad.addColorStop(0, 'rgba(255, 253, 240, 0.96)');
    sunGrad.addColorStop(0.28, 'rgba(255, 244, 200, 0.48)');
    sunGrad.addColorStop(1, 'rgba(255, 240, 190, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, W, H);

    // Soft distant sunlit clouds
    ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
    for (const [cx, cy, rx, ry] of [
      [110, 96, 48, 10],
      [250, 82, 62, 12],
      [420, 104, 54, 10],
    ]) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (mode === 'sunset') {
    const sunGrad = ctx.createRadialGradient(W * 0.72, H * 0.49, 4, W * 0.72, H * 0.49, 95);
    sunGrad.addColorStop(0, 'rgba(255, 245, 210, 0.92)');
    sunGrad.addColorStop(0.3, 'rgba(255, 190, 110, 0.42)');
    sunGrad.addColorStop(1, 'rgba(255, 150, 75, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, W, H);
  } else {
    for (let i = 0; i < 140; i++) {
      const sx = (i * 197) % W;
      const sy = (i * 83) % Math.floor(H * 0.42);
      const a = 0.28 + ((i * 31) % 60) / 100;
      ctx.fillStyle = `rgba(240, 246, 255, ${a})`;
      ctx.fillRect(sx, sy, 1.5, 1.5);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.UVMapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Red-ochre athletic track texture surrounding Stade du 4-Août pitch.
 */
export function createTrackTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#b45036';
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 5000; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,205,165,0.08)' : 'rgba(65,20,10,0.10)';
    ctx.fillRect((i * 53) % S, (i * 97) % S, 2, 2);
  }
  ctx.strokeStyle = 'rgba(248,244,238,0.42)';
  ctx.lineWidth = 3;
  for (let y = 32; y < S; y += 44) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(S, y);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 4);
  return setTextureQuality(tex, anisotropy, true);
}

/**
 * Active player selection ring texture (crisp golden ring with directional chevron).
 */
export function createSelectionRingTexture(): THREE.CanvasTexture {
  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, S, S);

  ctx.strokeStyle = '#FCD116';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(S / 2, S / 2, 92, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(S / 2, S / 2, 76, 0, Math.PI * 2);
  ctx.stroke();

  // Forward arrow indicator at +Z (bottom in canvas)
  ctx.fillStyle = '#FCD116';
  ctx.beginPath();
  ctx.moveTo(S / 2, S - 6);
  ctx.lineTo(S / 2 - 20, S - 32);
  ctx.lineTo(S / 2 + 20, S - 32);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
