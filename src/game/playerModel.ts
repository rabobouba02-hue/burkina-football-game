import * as THREE from 'three';
import {
  createFaceTexture,
  createJerseyTexture,
  getSharedFabricBumpTexture,
  getSharedShortsTexture,
} from './textures';
import { HairStyle, KitPalette, PlayerBio } from './types';

export type AnimState =
  | 'idle'
  | 'walk'
  | 'jog'
  | 'sprint'
  | 'dribble'
  | 'pass'
  | 'shoot'
  | 'tackle'
  | 'intercept'
  | 'gk_ready'
  | 'gk_dive_left'
  | 'gk_dive_right'
  | 'celebrate'
  | 'stumble'
  | 'header'
  | 'cross';

export interface PlayerRig {
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  lShoulder: THREE.Group;
  lElbow: THREE.Group;
  rShoulder: THREE.Group;
  rElbow: THREE.Group;
  lHip: THREE.Group;
  lKnee: THREE.Group;
  lAnkle: THREE.Group;
  rHip: THREE.Group;
  rKnee: THREE.Group;
  rAnkle: THREE.Group;
  contactShadow: THREE.Mesh;
  dispose: () => void;
}

// Shared sculpted athletic geometries cached ONCE across all 22 players for crisp Android WebGL FPS
interface SharedPlayerGeos {
  pelvis: THREE.LatheGeometry;
  waistband: THREE.CylinderGeometry;
  torso: THREE.LatheGeometry;
  collar: THREE.TorusGeometry;
  neck: THREE.LatheGeometry;
  head: THREE.LatheGeometry;
  nose: THREE.BufferGeometry;
  brow: THREE.BoxGeometry;
  ear: THREE.SphereGeometry;
  upperArm: THREE.LatheGeometry;
  sleeve: THREE.LatheGeometry;
  sleeveCuff: THREE.CylinderGeometry;
  sleeveCap: THREE.SphereGeometry;
  forearm: THREE.LatheGeometry;
  wristTape: THREE.CylinderGeometry;
  armband: THREE.CylinderGeometry;
  handPalm: THREE.SphereGeometry;
  handThumb: THREE.CapsuleGeometry;
  shortsLeg: THREE.LatheGeometry;
  shortsHem: THREE.CylinderGeometry;
  thigh: THREE.LatheGeometry;
  calf: THREE.LatheGeometry;
  shinGuard: THREE.CylinderGeometry;
  sockBand: THREE.CylinderGeometry;
  sockBand2: THREE.CylinderGeometry;
  ankleTape: THREE.CylinderGeometry;
  bootUpper: THREE.ExtrudeGeometry;
  bootSole: THREE.BoxGeometry;
  bootLace: THREE.BoxGeometry;
  bootStripe: THREE.BoxGeometry;
  bootStud: THREE.CylinderGeometry;
  shadowPlane: THREE.CircleGeometry;
  // Shared hairstyle geometries
  hairBuzzCap: THREE.SphereGeometry;
  hairFadeTop: THREE.LatheGeometry;
  hairAfroMain: THREE.SphereGeometry;
  hairAfroSide: THREE.SphereGeometry;
  hairBraidStrand: THREE.CylinderGeometry;
  hairShortCap: THREE.SphereGeometry;
  hairShortQuiff: THREE.SphereGeometry;
  hairBandBead: THREE.CylinderGeometry;
}

let sharedGeos: SharedPlayerGeos | null = null;
let sharedShadowTex: THREE.CanvasTexture | null = null;
let sharedSoleMat: THREE.MeshStandardMaterial | null = null;
let sharedTapeMat: THREE.MeshStandardMaterial | null = null;
let sharedArmbandMat: THREE.MeshStandardMaterial | null = null;
let sharedLaceMat: THREE.MeshStandardMaterial | null = null;

function buildSculptedTorso(): THREE.LatheGeometry {
  // Athletic V-taper: tucked hem -> narrow waist -> ribcage -> broad pecs/lats -> sloped shoulder yoke
  const pts = [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(0.155, 0.0),
    new THREE.Vector2(0.152, 0.08),
    new THREE.Vector2(0.158, 0.16),
    new THREE.Vector2(0.175, 0.24),
    new THREE.Vector2(0.205, 0.32),
    new THREE.Vector2(0.222, 0.39),
    new THREE.Vector2(0.208, 0.445),
    new THREE.Vector2(0.145, 0.478),
    new THREE.Vector2(0.082, 0.488),
    new THREE.Vector2(0.01, 0.488),
  ];
  return new THREE.LatheGeometry(pts, 16);
}

function buildSculptedHead(): THREE.LatheGeometry {
  // Human cranium profile: defined chin -> tapered jaw -> cheekbones -> temples -> rounded dome
  const pts = [
    new THREE.Vector2(0.005, -0.128),
    new THREE.Vector2(0.044, -0.122),
    new THREE.Vector2(0.072, -0.098),
    new THREE.Vector2(0.096, -0.06),
    new THREE.Vector2(0.112, -0.015),
    new THREE.Vector2(0.12, 0.028),
    new THREE.Vector2(0.118, 0.07),
    new THREE.Vector2(0.102, 0.105),
    new THREE.Vector2(0.066, 0.128),
    new THREE.Vector2(0.005, 0.136),
  ];
  return new THREE.LatheGeometry(pts, 16);
}

function buildSculptedBoot(): THREE.ExtrudeGeometry {
  // Sleek modern football cleat side profile (in X-Y, then rotated so toe points +Z!)
  const shape = new THREE.Shape();
  shape.moveTo(-0.076, -0.028); // heel bottom
  shape.lineTo(0.135, -0.028);  // midfoot sole
  shape.quadraticCurveTo(0.188, -0.026, 0.195, -0.008); // aerodynamic toe tip
  shape.quadraticCurveTo(0.192, 0.014, 0.145, 0.022);   // toe box curve
  shape.quadraticCurveTo(0.075, 0.032, 0.015, 0.046);   // instep / vamp
  shape.lineTo(-0.022, 0.044);  // ankle dip
  shape.quadraticCurveTo(-0.065, 0.052, -0.078, 0.032); // heel counter collar
  shape.quadraticCurveTo(-0.084, 0.0, -0.076, -0.028);  // rounded heel back

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.078,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.007,
    bevelSegments: 2,
    curveSegments: 6,
  });
  // Center thickness left-right around Z=0, then rotate -90° around Y so +X -> +Z!
  geo.translate(0, 0, -0.039);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function getSharedGeos(): SharedPlayerGeos {
  if (sharedGeos) return sharedGeos;

  const pelvisPts = [
    new THREE.Vector2(0.01, -0.08),
    new THREE.Vector2(0.16, -0.075),
    new THREE.Vector2(0.172, -0.02),
    new THREE.Vector2(0.165, 0.05),
    new THREE.Vector2(0.155, 0.095),
    new THREE.Vector2(0.01, 0.095),
  ];

  const neckPts = [
    new THREE.Vector2(0.095, 0.0),
    new THREE.Vector2(0.078, 0.032),
    new THREE.Vector2(0.066, 0.072),
    new THREE.Vector2(0.068, 0.12),
  ];

  const upperArmPts = [
    new THREE.Vector2(0.044, -0.27),
    new THREE.Vector2(0.048, -0.20),
    new THREE.Vector2(0.058, -0.115), // bicep peak
    new THREE.Vector2(0.064, -0.035), // deltoid taper
    new THREE.Vector2(0.055, 0.0),
  ];

  const sleevePts = [
    new THREE.Vector2(0.061, -0.145),
    new THREE.Vector2(0.068, -0.06),
    new THREE.Vector2(0.066, 0.0),
  ];

  const forearmPts = [
    new THREE.Vector2(0.032, -0.25), // wrist
    new THREE.Vector2(0.036, -0.18),
    new THREE.Vector2(0.048, -0.075), // upper forearm muscle
    new THREE.Vector2(0.043, 0.0),
  ];

  const shortsLegPts = [
    new THREE.Vector2(0.096, -0.215),
    new THREE.Vector2(0.102, -0.14),
    new THREE.Vector2(0.108, -0.05),
    new THREE.Vector2(0.104, 0.01),
  ];

  const thighPts = [
    new THREE.Vector2(0.062, -0.405), // knee cap taper
    new THREE.Vector2(0.074, -0.32),
    new THREE.Vector2(0.093, -0.20),  // muscular quad
    new THREE.Vector2(0.095, -0.08),
    new THREE.Vector2(0.086, -0.01),
  ];

  const calfPts = [
    new THREE.Vector2(0.042, -0.39),  // ankle / Achilles
    new THREE.Vector2(0.046, -0.31),
    new THREE.Vector2(0.063, -0.19),  // gastrocnemius calf peak
    new THREE.Vector2(0.069, -0.105),
    new THREE.Vector2(0.06, -0.01),
  ];

  const fadeTopPts = [
    new THREE.Vector2(0.114, 0.0),
    new THREE.Vector2(0.12, 0.03),
    new THREE.Vector2(0.102, 0.055),
    new THREE.Vector2(0.008, 0.062),
  ];

  const noseGeo = new THREE.ConeGeometry(0.019, 0.044, 6);
  noseGeo.scale(0.85, 1.0, 1.15);

  sharedGeos = {
    pelvis: new THREE.LatheGeometry(pelvisPts, 14),
    waistband: new THREE.CylinderGeometry(0.158, 0.162, 0.03, 14),
    torso: buildSculptedTorso(),
    collar: new THREE.TorusGeometry(0.082, 0.013, 6, 16),
    neck: new THREE.LatheGeometry(neckPts, 12),
    head: buildSculptedHead(),
    nose: noseGeo,
    brow: new THREE.BoxGeometry(0.115, 0.018, 0.028),
    ear: new THREE.SphereGeometry(0.024, 6, 6),
    upperArm: new THREE.LatheGeometry(upperArmPts, 10),
    sleeve: new THREE.LatheGeometry(sleevePts, 10),
    sleeveCuff: new THREE.CylinderGeometry(0.061, 0.061, 0.024, 10),
    sleeveCap: new THREE.SphereGeometry(0.068, 10, 8),
    forearm: new THREE.LatheGeometry(forearmPts, 10),
    wristTape: new THREE.CylinderGeometry(0.036, 0.035, 0.038, 10),
    armband: new THREE.CylinderGeometry(0.061, 0.059, 0.058, 10),
    handPalm: new THREE.SphereGeometry(0.042, 8, 8),
    handThumb: new THREE.CapsuleGeometry(0.011, 0.025, 3, 6),
    shortsLeg: new THREE.LatheGeometry(shortsLegPts, 12),
    shortsHem: new THREE.CylinderGeometry(0.098, 0.098, 0.024, 12),
    thigh: new THREE.LatheGeometry(thighPts, 12),
    calf: new THREE.LatheGeometry(calfPts, 12),
    shinGuard: new THREE.CylinderGeometry(0.055, 0.044, 0.15, 8, 1, false, -0.7, 1.4),
    sockBand: new THREE.CylinderGeometry(0.071, 0.068, 0.048, 12),
    sockBand2: new THREE.CylinderGeometry(0.068, 0.065, 0.03, 12),
    ankleTape: new THREE.CylinderGeometry(0.045, 0.044, 0.055, 10),
    bootUpper: buildSculptedBoot(),
    bootSole: new THREE.BoxGeometry(0.096, 0.016, 0.255),
    bootLace: new THREE.BoxGeometry(0.042, 0.016, 0.088),
    bootStripe: new THREE.BoxGeometry(0.104, 0.018, 0.09),
    bootStud: new THREE.CylinderGeometry(0.008, 0.006, 0.014, 6),
    shadowPlane: new THREE.CircleGeometry(0.56, 16),
    hairBuzzCap: new THREE.SphereGeometry(0.123, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairFadeTop: new THREE.LatheGeometry(fadeTopPts, 14),
    hairAfroMain: new THREE.SphereGeometry(0.145, 14, 10),
    hairAfroSide: new THREE.SphereGeometry(0.088, 10, 8),
    hairBraidStrand: new THREE.CylinderGeometry(0.015, 0.011, 0.165, 6),
    hairShortCap: new THREE.SphereGeometry(0.128, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.6),
    hairShortQuiff: new THREE.SphereGeometry(0.068, 10, 8),
    hairBandBead: new THREE.CylinderGeometry(0.013, 0.013, 0.014, 6),
  };
  return sharedGeos;
}

function getSharedUtilMats() {
  if (!sharedSoleMat) {
    sharedSoleMat = new THREE.MeshStandardMaterial({
      color: '#181c1a',
      roughness: 0.62,
      metalness: 0.22,
    });
  }
  if (!sharedTapeMat) {
    sharedTapeMat = new THREE.MeshStandardMaterial({
      color: '#f2f3ef',
      roughness: 0.88,
      metalness: 0.02,
    });
  }
  if (!sharedArmbandMat) {
    sharedArmbandMat = new THREE.MeshStandardMaterial({
      color: '#FCD116',
      roughness: 0.56,
      metalness: 0.08,
    });
  }
  if (!sharedLaceMat) {
    sharedLaceMat = new THREE.MeshStandardMaterial({
      color: '#f7f8f5',
      roughness: 0.86,
      metalness: 0.02,
    });
  }
  return {
    soleMat: sharedSoleMat,
    tapeMat: sharedTapeMat,
    armbandMat: sharedArmbandMat,
    laceMat: sharedLaceMat,
  };
}

function getContactShadowTexture(): THREE.CanvasTexture {
  if (sharedShadowTex) return sharedShadowTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 10, 64, 64, 60);
  g.addColorStop(0, 'rgba(0,0,0,0.56)');
  g.addColorStop(0.62, 'rgba(0,0,0,0.22)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  sharedShadowTex = new THREE.CanvasTexture(c);
  return sharedShadowTex;
}

function createHairMesh(
  style: HairStyle,
  mat: THREE.Material,
  geos: SharedPlayerGeos,
  beadMat: THREE.Material
): THREE.Object3D {
  const g = new THREE.Group();
  if (style === 'buzz') {
    const cap = new THREE.Mesh(geos.hairBuzzCap, mat);
    cap.position.set(0, 0.018, -0.004);
    cap.scale.set(0.95, 1.0, 0.99);
    g.add(cap);
  } else if (style === 'fade') {
    const top = new THREE.Mesh(geos.hairFadeTop, mat);
    top.position.set(0, 0.088, -0.004);
    top.scale.set(0.94, 1.02, 1.02);
    g.add(top);
  } else if (style === 'afro') {
    const puff = new THREE.Mesh(geos.hairAfroMain, mat);
    puff.scale.set(1.0, 0.78, 1.02);
    puff.position.set(0, 0.064, -0.02);
    g.add(puff);
    for (const s of [-1, 1]) {
      const side = new THREE.Mesh(geos.hairAfroSide, mat);
      side.position.set(s * 0.082, 0.048, -0.032);
      g.add(side);
    }
  } else if (style === 'braids') {
    const cap = new THREE.Mesh(geos.hairBuzzCap, mat);
    cap.position.set(0, 0.016, -0.004);
    cap.scale.set(0.96, 1.0, 1.0);
    g.add(cap);
    for (let i = -3; i <= 3; i++) {
      const s = new THREE.Mesh(geos.hairBraidStrand, mat);
      const x = i * 0.026;
      const z = -0.095 - (1 - Math.abs(i) / 4) * 0.018;
      s.position.set(x, 0.004, z);
      s.rotation.x = 0.34;
      s.rotation.z = i * 0.04;
      g.add(s);
      if (Math.abs(i) % 2 === 1) {
        const bead = new THREE.Mesh(geos.hairBandBead, beadMat);
        bead.position.set(x, -0.058, z - 0.022);
        bead.rotation.x = 0.34;
        g.add(bead);
      }
    }
  } else {
    const shortCap = new THREE.Mesh(geos.hairShortCap, mat);
    shortCap.position.set(0, 0.022, -0.01);
    shortCap.scale.set(0.96, 0.98, 1.02);
    g.add(shortCap);
    const quiff = new THREE.Mesh(geos.hairShortQuiff, mat);
    quiff.scale.set(1.18, 0.62, 1.0);
    quiff.position.set(0, 0.118, 0.032);
    g.add(quiff);
  }
  return g;
}

/**
 * Builds an articulated 3D human football player (~1.82m base height) facing +Z
 * with sculpted athletic anatomy (LatheGeometry torso/head/limbs, ExtrudeGeometry cleats
 * with soleplate & studs, shin-guard contour, textured BR jersey & shorts, layered hair,
 * captain armband, and PBR roughness contrast) — fully shared & optimized for Android.
 */
export function buildPlayerRig(
  bio: PlayerBio,
  kit: KitPalette,
  anisotropy: number
): PlayerRig {
  const isGk = bio.role === 'GK';
  const isCaptain = !isGk && bio.number === 10;
  const geos = getSharedGeos();
  const utilMats = getSharedUtilMats();
  const fabricBump = getSharedFabricBumpTexture();
  const disposables: Array<{ dispose: () => void }> = [];

  // Deterministic per-player appearance seed so every footballer looks genuinely distinct
  let nameHash = 0;
  for (let i = 0; i < bio.name.length; i++) {
    nameHash = (nameHash * 31 + bio.name.charCodeAt(i)) | 0;
  }
  const faceSeed = Math.abs(nameHash + bio.number * 97);

  // Subtle athletic physique variation by position + individual build seed
  const baseWidth =
    isGk || bio.role === 'DEF' ? 1.05 : bio.role === 'FWD' ? 0.96 : 1.0;
  const physiqueWidth = baseWidth * (0.96 + (faceSeed % 9) * 0.011);
  const headWidthScale = 0.89 + ((faceSeed >> 2) % 5) * 0.018;
  const limbMuscle = 0.95 + ((faceSeed >> 4) % 5) * 0.025;

  const root = new THREE.Group();
  root.scale.setScalar(bio.heightScale * 1.12); // Slightly heroic DLS mobile scale for crisp readability

  // PBR textures (cached fabric bump + cached shorts tex + per-player BR jersey & unique face)
  const jerseyTex = createJerseyTexture(kit, bio.number, bio.name, isGk, anisotropy);
  const shortsTex = getSharedShortsTexture(kit, isGk, anisotropy);
  const faceTex = createFaceTexture(bio.skin, bio.hair, bio.hairStyle, faceSeed);
  disposables.push(jerseyTex, faceTex);

  // Clear roughness separation (>= 0.25) between matte knit cloth (0.84), skin (0.48), and cleats (0.28)
  const skinMat = new THREE.MeshStandardMaterial({
    color: bio.skin,
    roughness: 0.48,
    metalness: 0.03,
  });
  const faceMat = new THREE.MeshStandardMaterial({
    map: faceTex,
    roughness: 0.46,
    metalness: 0.03,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: bio.hair,
    roughness: 0.9,
    metalness: 0.01,
  });
  const jerseyMat = new THREE.MeshStandardMaterial({
    map: jerseyTex,
    bumpMap: fabricBump,
    bumpScale: 0.013,
    roughness: 0.84,
    metalness: 0.02,
  });
  const sleeveMat = new THREE.MeshStandardMaterial({
    color: isGk ? kit.gkShirt : kit.shirtPrimary,
    bumpMap: fabricBump,
    bumpScale: 0.012,
    roughness: 0.84,
    metalness: 0.02,
  });
  const shortsMat = new THREE.MeshStandardMaterial({
    map: shortsTex,
    bumpMap: fabricBump,
    bumpScale: 0.011,
    roughness: 0.85,
    metalness: 0.02,
  });
  const sockMat = new THREE.MeshStandardMaterial({
    color: isGk ? kit.gkShorts : kit.socksColor,
    bumpMap: fabricBump,
    bumpScale: 0.012,
    roughness: 0.86,
    metalness: 0.02,
  });
  const sockBandMat = new THREE.MeshStandardMaterial({
    color: isGk ? kit.gkShirt : kit.socksBand,
    roughness: 0.78,
    metalness: 0.04,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: bio.bootColor,
    roughness: 0.28,
    metalness: 0.24,
  });
  const gloveMat = new THREE.MeshStandardMaterial({
    color: isGk ? '#f4f7f5' : bio.skin,
    roughness: isGk ? 0.52 : 0.48,
    metalness: 0.04,
  });
  const trimAccentMat = new THREE.MeshStandardMaterial({
    color: isGk ? kit.gkShorts : kit.shirtAccent,
    roughness: 0.62,
    metalness: 0.08,
  });
  const trimSecondaryMat = new THREE.MeshStandardMaterial({
    color: isGk ? kit.gkShirt : kit.shirtSecondary,
    roughness: 0.76,
    metalness: 0.04,
  });
  disposables.push(
    skinMat,
    faceMat,
    hairMat,
    jerseyMat,
    sleeveMat,
    shortsMat,
    sockMat,
    sockBandMat,
    bootMat,
    gloveMat,
    trimAccentMat,
    trimSecondaryMat
  );

  // Soft contact grounding shadow right beneath cleats
  const shadowMat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    depthWrite: false,
    opacity: 0.8,
  });
  const contactShadow = new THREE.Mesh(geos.shadowPlane, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.02;
  root.add(contactShadow);
  disposables.push(shadowMat);

  // Hips / Pelvis pivot (height = 0.90m from ground)
  const hips = new THREE.Group();
  hips.position.y = 0.9;
  root.add(hips);

  const pelvisMesh = new THREE.Mesh(geos.pelvis, shortsMat);
  pelvisMesh.castShadow = true;
  pelvisMesh.rotation.y = Math.PI;
  pelvisMesh.scale.set(1.08 * physiqueWidth, 1.0, 0.8);
  hips.add(pelvisMesh);

  const waistBand = new THREE.Mesh(geos.waistband, trimAccentMat);
  waistBand.position.y = 0.075;
  waistBand.scale.set(1.05 * physiqueWidth, 1.0, 0.78);
  hips.add(waistBand);

  // Torso / Sculpted athletic chest pivot
  const torso = new THREE.Group();
  torso.position.y = 0.07;
  hips.add(torso);

  const chestMesh = new THREE.Mesh(geos.torso, jerseyMat);
  // Rotate torso so front (U=0.5) faces +Z and back number (U=0/1) faces -Z!
  chestMesh.rotation.y = Math.PI;
  chestMesh.scale.set(1.09 * physiqueWidth, 1.0, 0.72);
  chestMesh.castShadow = true;
  chestMesh.receiveShadow = true;
  torso.add(chestMesh);

  // Tailored ribbed collar ring
  const collar = new THREE.Mesh(geos.collar, trimAccentMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.478, 0.008);
  collar.scale.set(1.06, 0.92, 1.0);
  torso.add(collar);

  // Sculpted neck / trapezius transition
  const neck = new THREE.Mesh(geos.neck, skinMat);
  neck.position.y = 0.455;
  torso.add(neck);

  // Sculpted human head pivot
  const head = new THREE.Group();
  head.position.y = 0.652;
  torso.add(head);

  const skull = new THREE.Mesh(geos.head, faceMat);
  // Orient LatheGeometry UV center (U=0.5) toward +Z
  skull.rotation.y = Math.PI;
  skull.scale.set(headWidthScale, 1.02, 0.98);
  skull.castShadow = true;
  head.add(skull);

  // Subtle brow ridge + sculpted nose bridge + ears for strong close-up human silhouette
  const brow = new THREE.Mesh(geos.brow, skinMat);
  brow.position.set(0, 0.036, 0.104);
  brow.rotation.x = 0.12;
  head.add(brow);

  const nose = new THREE.Mesh(geos.nose, skinMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, -0.004, 0.122);
  head.add(nose);

  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(geos.ear, skinMat);
    ear.scale.set(0.55, 1.05, 0.8);
    ear.position.set(s * 0.111, -0.004, -0.008);
    head.add(ear);
  }

  // Layered athletic hairstyle mesh
  const hairObj = createHairMesh(bio.hairStyle, hairMat, geos, utilMats.armbandMat);
  head.add(hairObj);

  // Sculpted arms builder
  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * (0.258 * physiqueWidth), 0.422, 0);
    torso.add(shoulder);

    const sleeveCap = new THREE.Mesh(geos.sleeveCap, sleeveMat);
    sleeveCap.castShadow = true;
    shoulder.add(sleeveCap);

    const upper = new THREE.Mesh(geos.upperArm, isGk ? sleeveMat : skinMat);
    upper.scale.set(limbMuscle, 1.0, limbMuscle);
    upper.castShadow = true;
    shoulder.add(upper);

    if (!isGk) {
      const sleeve = new THREE.Mesh(geos.sleeve, sleeveMat);
      shoulder.add(sleeve);

      const cuff = new THREE.Mesh(geos.sleeveCuff, trimAccentMat);
      cuff.position.y = -0.142;
      shoulder.add(cuff);

      // Captain armband on left upper arm (#10)
      if (isCaptain && side === -1) {
        const band = new THREE.Mesh(geos.armband, utilMats.armbandMat);
        band.position.y = -0.185;
        shoulder.add(band);
      }
    }

    const elbow = new THREE.Group();
    elbow.position.y = -0.27;
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(geos.forearm, isGk ? sleeveMat : skinMat);
    forearm.scale.set(limbMuscle, 1.0, limbMuscle);
    forearm.castShadow = true;
    elbow.add(forearm);

    // Subtle athletic wrist tape / GK latex wrist strap
    if (isGk || bio.number % 3 === 0) {
      const wrap = new THREE.Mesh(geos.wristTape, isGk ? trimAccentMat : utilMats.tapeMat);
      wrap.position.y = -0.232;
      elbow.add(wrap);
    }

    // Hand (palm + thumb silhouette, or padded goalkeeper glove)
    const hand = new THREE.Mesh(geos.handPalm, gloveMat);
    hand.position.y = -0.268;
    hand.scale.set(isGk ? 1.32 : 0.78, isGk ? 1.25 : 1.18, isGk ? 1.15 : 0.62);
    elbow.add(hand);

    const thumb = new THREE.Mesh(geos.handThumb, gloveMat);
    thumb.position.set(-side * (isGk ? 0.044 : 0.026), -0.258, 0.022);
    thumb.rotation.x = 0.5;
    thumb.rotation.z = side * 0.45;
    elbow.add(thumb);

    return { shoulder, elbow };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Sculpted legs & football cleats builder
  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * (0.106 * physiqueWidth), -0.055, 0);
    hips.add(hip);

    const sLeg = new THREE.Mesh(geos.shortsLeg, shortsMat);
    sLeg.rotation.y = Math.PI;
    sLeg.castShadow = true;
    hip.add(sLeg);

    const sHem = new THREE.Mesh(geos.shortsHem, trimAccentMat);
    sHem.position.y = -0.21;
    hip.add(sHem);

    // Sculpted muscular thigh (quad/hamstring taper)
    const thigh = new THREE.Mesh(geos.thigh, skinMat);
    thigh.scale.set(limbMuscle, 1.0, limbMuscle);
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.41;
    hip.add(knee);

    // Sculpted calf + high football sock + subtle shin-guard bump
    const calf = new THREE.Mesh(geos.calf, sockMat);
    calf.castShadow = true;
    knee.add(calf);

    const shin = new THREE.Mesh(geos.shinGuard, sockMat);
    shin.position.set(0, -0.215, 0.012);
    knee.add(shin);

    // Double pro sock turnover bands matching kit
    const band = new THREE.Mesh(geos.sockBand, sockBandMat);
    band.position.y = -0.072;
    knee.add(band);

    const band2 = new THREE.Mesh(geos.sockBand2, trimSecondaryMat);
    band2.position.y = -0.118;
    knee.add(band2);

    // White athletic ankle tape wrap
    const tape = new THREE.Mesh(geos.ankleTape, utilMats.tapeMat);
    tape.position.y = -0.355;
    knee.add(tape);

    const ankle = new THREE.Group();
    ankle.position.y = -0.39;
    knee.add(ankle);

    // Multi-part sculpted football boot / cleat (zero box primitives!)
    const boot = new THREE.Mesh(geos.bootUpper, bootMat);
    boot.position.set(0, -0.002, 0.012);
    boot.castShadow = true;
    ankle.add(boot);

    const sole = new THREE.Mesh(geos.bootSole, utilMats.soleMat);
    sole.position.set(0, -0.03, 0.07);
    ankle.add(sole);

    const lace = new THREE.Mesh(geos.bootLace, utilMats.laceMat);
    lace.position.set(0, 0.034, 0.088);
    lace.rotation.x = 0.24;
    ankle.add(lace);

    const stripe = new THREE.Mesh(geos.bootStripe, trimAccentMat);
    stripe.position.set(0, 0.01, 0.068);
    stripe.scale.set(1.03, 1.0, 1.0);
    ankle.add(stripe);

    // 4 molded studs beneath soleplate (flush at y=0.000m in standing pose)
    const studCoords: ReadonlyArray<[number, number]> = [
      [-0.03, 0.16],
      [0.03, 0.16],
      [-0.03, -0.035],
      [0.03, -0.035],
    ];
    for (const [sx, sz] of studCoords) {
      const stud = new THREE.Mesh(geos.bootStud, utilMats.soleMat);
      stud.position.set(sx, -0.04, sz);
      ankle.add(stud);
    }

    return { hip, knee, ankle };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  return {
    root,
    hips,
    torso,
    head,
    lShoulder: leftArm.shoulder,
    lElbow: leftArm.elbow,
    rShoulder: rightArm.shoulder,
    rElbow: rightArm.elbow,
    lHip: leftLeg.hip,
    lKnee: leftLeg.knee,
    lAnkle: leftLeg.ankle,
    rHip: rightLeg.hip,
    rKnee: rightLeg.knee,
    rAnkle: rightLeg.ankle,
    contactShadow,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

/**
 * Procedural skeletal animation driver with smooth damping across all football actions.
 */
export function applyPlayerAnimation(
  rig: PlayerRig,
  state: AnimState,
  phase: number,
  actionProgress: number,
  speedNorm: number,
  dt: number
) {
  const k = Math.min(1, 1 - Math.exp(-18 * dt));
  const lerp = (a: number, b: number, t = k) => a + (b - a) * t;

  // Target pose angles
  let hipsY = 0.90;
  let hipsRotX = 0;
  let hipsRotY = 0;
  let hipsRotZ = 0;
  let torsoRotX = 0;
  let torsoRotY = 0;
  let torsoRotZ = 0;
  let headRotX = 0;
  let headRotY = 0;

  let lHipX = 0, lHipZ = 0, lKneeX = 0, lAnkleX = 0;
  let rHipX = 0, rHipZ = 0, rKneeX = 0, rAnkleX = 0;
  let lShX = 0, lShZ = -0.14, lElX = -0.25;
  let rShX = 0, rShZ = 0.14, rElX = -0.25;

  switch (state) {
    case 'idle': {
      const breathe = Math.sin(phase * 2.4);
      hipsY = 0.89 + breathe * 0.012;
      torsoRotX = 0.04 + breathe * 0.015;
      lKneeX = 0.12;
      rKneeX = 0.12;
      lHipX = -0.06;
      rHipX = -0.06;
      lHipZ = -0.06;
      rHipZ = 0.06;
      lShZ = -0.18 - breathe * 0.02;
      rShZ = 0.18 + breathe * 0.02;
      lElX = -0.35;
      rElX = -0.35;
      break;
    }

    case 'walk': {
      const stride = Math.sin(phase);
      const opp = -stride;
      const bounce = Math.abs(Math.cos(phase));
      hipsY = 0.90 + bounce * 0.02;
      torsoRotX = 0.05;
      torsoRotY = -stride * 0.06;
      headRotX = -0.03;

      lHipX = stride * 0.34;
      rHipX = opp * 0.34;
      lKneeX = Math.max(0.06, -stride * 0.28 + 0.12);
      rKneeX = Math.max(0.06, -opp * 0.28 + 0.12);
      lAnkleX = stride * 0.08;
      rAnkleX = opp * 0.08;

      lShX = opp * 0.28;
      rShX = stride * 0.28;
      lShZ = -0.16;
      rShZ = 0.16;
      lElX = -0.34;
      rElX = -0.34;
      break;
    }

    case 'jog': {
      const stride = Math.sin(phase);
      const opp = -stride;
      const bounce = Math.abs(Math.cos(phase));
      const amp = 0.78 + Math.min(1, speedNorm) * 0.16;
      hipsY = 0.87 + bounce * 0.075;
      torsoRotX = 0.19;
      torsoRotY = -stride * 0.18;
      headRotX = -0.12;

      lHipX = stride * amp;
      rHipX = opp * amp;
      lKneeX = Math.max(0.09, -stride * 0.98 + 0.38);
      rKneeX = Math.max(0.09, -opp * 0.98 + 0.38);
      lAnkleX = stride * 0.22;
      rAnkleX = opp * 0.22;

      lShX = opp * 0.78;
      rShX = stride * 0.78;
      lShZ = -0.24;
      rShZ = 0.24;
      lElX = -0.96;
      rElX = -0.96;
      break;
    }

    case 'dribble': {
      const stride = Math.sin(phase);
      const opp = -stride;
      const bounce = Math.abs(Math.cos(phase));
      const amp = 0.68 + Math.min(1, speedNorm) * 0.12;
      hipsY = 0.855 + bounce * 0.068;
      torsoRotX = 0.24;
      torsoRotY = -stride * 0.16;
      headRotX = -0.16;

      lHipX = stride * amp;
      rHipX = opp * amp;
      lKneeX = Math.max(0.09, -stride * 0.92 + 0.36);
      rKneeX = Math.max(0.09, -opp * 0.92 + 0.36);
      lAnkleX = stride * 0.2;
      rAnkleX = opp * 0.2;

      lShX = opp * 0.68;
      rShX = stride * 0.68;
      lShZ = -0.26;
      rShZ = 0.26;
      lElX = -0.9;
      rElX = -0.9;

      // Subtle quick touch on right foot while dribbling
      if (stride > 0.74) {
        rHipX -= 0.26;
        rKneeX = 0.24;
      }
      break;
    }

    case 'sprint': {
      const stride = Math.sin(phase);
      const opp = -stride;
      const bounce = Math.abs(Math.cos(phase));
      hipsY = 0.82 + bounce * 0.125;
      torsoRotX = 0.39;
      torsoRotY = -stride * 0.28;
      headRotX = -0.24;

      lHipX = stride * 1.22;
      rHipX = opp * 1.22;
      lKneeX = Math.max(0.14, -stride * 1.38 + 0.48);
      rKneeX = Math.max(0.14, -opp * 1.38 + 0.48);
      lAnkleX = stride * 0.34;
      rAnkleX = opp * 0.34;

      lShX = opp * 1.18;
      rShX = stride * 1.18;
      lShZ = -0.3;
      rShZ = 0.3;
      lElX = -1.32;
      rElX = -1.32;
      break;
    }

    case 'pass': {
      // Natural sweeping right-foot pass with planted left leg
      const t = Math.min(1, actionProgress);
      const swing = t < 0.35 ? -t / 0.35 : (t - 0.35) / 0.65;
      hipsY = 0.86;
      torsoRotX = 0.14;
      torsoRotY = -0.28 + swing * 0.55;
      lHipX = -0.22;
      lKneeX = 0.32;
      lHipZ = -0.16;

      rHipX = -swing * 0.78;
      rHipZ = 0.22;
      rKneeX = t < 0.45 ? 0.55 : 0.18;
      rAnkleX = -0.25;

      lShZ = -0.58;
      lShX = 0.25;
      rShZ = 0.42;
      rShX = -0.35 * swing;
      break;
    }

    case 'shoot': {
      // Explosive full wind-up -> power whip -> follow-through
      const t = Math.min(1, actionProgress);
      hipsY = 0.85 + Math.sin(t * Math.PI) * 0.08;
      if (t < 0.34) {
        const w = t / 0.34;
        torsoRotX = -0.12 * w;
        torsoRotY = -0.38 * w;
        rHipX = 0.85 * w;
        rKneeX = 1.25 * w;
        lHipX = -0.25 * w;
        lKneeX = 0.28 * w;
        lShZ = -0.75 * w;
        rShX = -0.45 * w;
      } else {
        const f = (t - 0.34) / 0.66;
        torsoRotX = 0.26 * f;
        torsoRotY = 0.48 * f;
        rHipX = 0.85 - 1.95 * f;
        rKneeX = Math.max(0.08, 1.25 * (1 - f * 1.4));
        lHipX = -0.25 + 0.15 * f;
        lKneeX = 0.22;
        lShZ = -0.62;
        lShX = 0.55 * f;
        rShX = -0.55 * f;
      }
      lElX = -0.65;
      rElX = -0.55;
      break;
    }

    case 'tackle': {
      // Low dramatic sliding tackle on the turf
      const t = Math.min(1, actionProgress);
      hipsY = 0.28;
      hipsRotX = -1.18;
      hipsRotZ = 0.18;
      torsoRotX = -0.28;
      headRotX = 0.62;
      rHipX = -0.15;
      rKneeX = 0.08;
      rAnkleX = 0.28;
      lHipX = 0.35;
      lKneeX = 1.15;
      lHipZ = -0.38;
      lShX = 0.55;
      lShZ = -0.65;
      rShX = -0.45;
      rShZ = 0.82;
      if (t > 0.78) {
        const rec = (t - 0.78) / 0.22;
        hipsY = 0.28 + rec * 0.58;
        hipsRotX = -1.18 * (1 - rec);
      }
      break;
    }

    case 'intercept': {
      hipsY = 0.74;
      torsoRotX = 0.28;
      rHipX = -0.82;
      rKneeX = 0.25;
      lHipX = 0.42;
      lKneeX = 0.55;
      lShZ = -0.7;
      rShZ = 0.7;
      break;
    }

    case 'gk_ready': {
      const sway = Math.sin(phase * 3.0);
      hipsY = 0.74 + Math.abs(sway) * 0.02;
      torsoRotX = 0.28;
      lHipX = -0.38;
      rHipX = -0.38;
      lHipZ = -0.28;
      rHipZ = 0.28;
      lKneeX = 0.62;
      rKneeX = 0.62;
      lShX = -0.85;
      rShX = -0.85;
      lShZ = -0.58;
      rShZ = 0.58;
      lElX = -0.55;
      rElX = -0.55;
      break;
    }

    case 'gk_dive_left':
    case 'gk_dive_right': {
      const dir = state === 'gk_dive_left' ? 1 : -1;
      const t = Math.sin(Math.min(1, actionProgress) * Math.PI);
      hipsY = 0.52 + t * 0.28;
      hipsRotZ = dir * 1.38;
      hipsRotX = 0.12;
      torsoRotZ = dir * 0.18;
      lShX = -2.4;
      rShX = -2.4;
      lShZ = -0.15;
      rShZ = 0.15;
      lElX = -0.1;
      rElX = -0.1;
      lHipZ = -0.18;
      rHipZ = 0.18;
      lKneeX = 0.35;
      rKneeX = 0.2;
      break;
    }

    case 'celebrate': {
      const hop = Math.abs(Math.sin(phase * 5.2));
      hipsY = 0.90 + hop * 0.28;
      torsoRotX = -0.12;
      headRotX = -0.18;
      headRotY = Math.sin(phase * 2.6) * 0.28;
      lShX = -2.65 + Math.sin(phase * 5.2) * 0.25;
      rShX = -2.65 + Math.cos(phase * 5.2) * 0.25;
      lShZ = -0.36;
      rShZ = 0.36;
      lElX = -0.22;
      rElX = -0.22;
      lHipX = -hop * 0.35;
      rHipX = -hop * 0.22;
      lKneeX = hop * 0.65;
      rKneeX = hop * 0.45;
      break;
    }

    case 'stumble': {
      hipsY = 0.78;
      torsoRotX = -0.36;
      hipsRotZ = Math.sin(phase * 8) * 0.18;
      lShZ = -0.9;
      rShZ = 0.9;
      lShX = -0.45;
      rShX = -0.45;
      lKneeX = 0.55;
      rKneeX = 0.3;
      break;
    }

    case 'header': {
      // Athletic vertical leap with torso arch & forward neck snap for real aerial headers
      const t = Math.min(1, actionProgress);
      const jumpArc = Math.sin(t * Math.PI);
      hipsY = 0.90 + jumpArc * 0.52;
      if (t < 0.42) {
        const coil = t / 0.42;
        torsoRotX = -0.34 * coil;
        headRotX = -0.38 * coil;
      } else {
        const snap = (t - 0.42) / 0.58;
        torsoRotX = -0.34 + snap * 0.78;
        headRotX = -0.38 + snap * 0.92;
      }
      lHipX = -0.25 * jumpArc;
      rHipX = 0.18 * jumpArc;
      lKneeX = 0.72 * jumpArc;
      rKneeX = 0.55 * jumpArc;
      lShZ = -0.92;
      rShZ = 0.92;
      lShX = -0.35;
      rShX = -0.35;
      lElX = -0.45;
      rElX = -0.45;
      break;
    }

    case 'cross': {
      // Wide planted whip-in wing cross motion
      const t = Math.min(1, actionProgress);
      hipsY = 0.85;
      if (t < 0.36) {
        const w = t / 0.36;
        torsoRotZ = -0.22 * w;
        torsoRotY = -0.32 * w;
        rHipX = 0.65 * w;
        rKneeX = 0.92 * w;
        lHipX = -0.22 * w;
        lShZ = -0.82 * w;
        rShZ = 0.55 * w;
      } else {
        const f = (t - 0.36) / 0.64;
        torsoRotZ = -0.22 + 0.34 * f;
        torsoRotY = -0.32 + 0.82 * f;
        rHipX = 0.65 - 1.55 * f;
        rKneeX = Math.max(0.12, 0.92 * (1 - f * 1.1));
        lShZ = -0.85;
        rShZ = 0.35;
        lShX = 0.35 * f;
      }
      lElX = -0.5;
      rElX = -0.5;
      break;
    }
  }

  // Fast exponential blend for buttery-smooth skeletal transitions
  rig.hips.position.y = lerp(rig.hips.position.y, hipsY, k);
  rig.hips.rotation.x = lerp(rig.hips.rotation.x, hipsRotX, k);
  rig.hips.rotation.y = lerp(rig.hips.rotation.y, hipsRotY, k);
  rig.hips.rotation.z = lerp(rig.hips.rotation.z, hipsRotZ, k);

  rig.torso.rotation.x = lerp(rig.torso.rotation.x, torsoRotX, k);
  rig.torso.rotation.y = lerp(rig.torso.rotation.y, torsoRotY, k);
  rig.torso.rotation.z = lerp(rig.torso.rotation.z, torsoRotZ, k);

  rig.head.rotation.x = lerp(rig.head.rotation.x, headRotX, k);
  rig.head.rotation.y = lerp(rig.head.rotation.y, headRotY, k);

  rig.lHip.rotation.x = lerp(rig.lHip.rotation.x, lHipX, k);
  rig.lHip.rotation.z = lerp(rig.lHip.rotation.z, lHipZ, k);
  rig.lKnee.rotation.x = lerp(rig.lKnee.rotation.x, lKneeX, k);
  rig.lAnkle.rotation.x = lerp(rig.lAnkle.rotation.x, lAnkleX, k);

  rig.rHip.rotation.x = lerp(rig.rHip.rotation.x, rHipX, k);
  rig.rHip.rotation.z = lerp(rig.rHip.rotation.z, rHipZ, k);
  rig.rKnee.rotation.x = lerp(rig.rKnee.rotation.x, rKneeX, k);
  rig.rAnkle.rotation.x = lerp(rig.rAnkle.rotation.x, rAnkleX, k);

  rig.lShoulder.rotation.x = lerp(rig.lShoulder.rotation.x, lShX, k);
  rig.lShoulder.rotation.z = lerp(rig.lShoulder.rotation.z, lShZ, k);
  rig.lElbow.rotation.x = lerp(rig.lElbow.rotation.x, lElX, k);

  rig.rShoulder.rotation.x = lerp(rig.rShoulder.rotation.x, rShX, k);
  rig.rShoulder.rotation.z = lerp(rig.rShoulder.rotation.z, rShZ, k);
  rig.rElbow.rotation.x = lerp(rig.rElbow.rotation.x, rElX, k);
}
