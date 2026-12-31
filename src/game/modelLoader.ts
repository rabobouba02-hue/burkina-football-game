import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { AnimState } from './playerModel';
import { KitPalette } from './types';

/** Core animation clips expected in a rigged football player GLB/GLTF asset. */
export const REQUIRED_FOOTBALL_ANIMS: readonly AnimState[] = [
  'walk',
  'jog',
  'dribble',
  'pass',
  'shoot',
  'tackle',
  'celebrate',
] as const;

export type GltfModelStatus = 'procedural_fallback' | 'loading' | 'loaded' | 'error';

export interface GltfLoadOptions {
  /** Base target height in meters before hero scale (defaults to ~1.82m). */
  targetHeight?: number;
  /** Additional per-player scale factor (e.g. bio.heightScale * 1.12). */
  scale?: number;
  /** Whether player is a goalkeeper (uses gkShirt / gkShorts tinting). */
  isGk?: boolean;
  /** Stable key used to share kit materials across teammates (reduces Android draw cost). */
  kitKey?: string;
  /** Disable dynamic shadows on eco/low-end Android devices. */
  castShadows?: boolean;
  /** Max texture anisotropy (1 on low-end Android, up to 4 on high). */
  anisotropy?: number;
  /** Request timeout in ms for remote URLs (prevents stalled menu/match loads). */
  timeoutMs?: number;
}

export interface LoadedGltfPlayerRig {
  sourceKey: string;
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Partial<Record<AnimState, THREE.AnimationAction>>;
  availableStates: AnimState[];
  missingRequiredStates: AnimState[];
  triangleCount: number;
  currentState: AnimState | null;
  play: (state: AnimState, timeScale?: number) => void;
  update: (dt: number) => void;
  setShadowsEnabled: (enabled: boolean) => void;
  dispose: () => void;
}

interface CachedGltfTemplate {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  baseScale: number;
  footOffsetY: number;
  triangleCount: number;
  geometries: Set<THREE.BufferGeometry>;
  baseTextures: Set<THREE.Texture>;
}

/** Verifies the 12-byte binary glTF 2.0 header (`glTF` magic + version 2 + length). */
export function isValidGlbBinary(buffer: ArrayBuffer): boolean {
  if (!buffer || buffer.byteLength < 12) return false;
  const view = new DataView(buffer);
  const magic = view.getUint32(0, true);
  const version = view.getUint32(4, true);
  const declaredLen = view.getUint32(8, true);
  return magic === 0x46546c67 && version === 2 && declaredLen > 0 && declaredLen <= buffer.byteLength + 4;
}

const ONE_SHOT_STATES = new Set<AnimState>([
  'pass',
  'shoot',
  'tackle',
  'intercept',
  'gk_dive_left',
  'gk_dive_right',
  'stumble',
  'header',
  'cross',
]);

/** Matches both English and French clip naming conventions (Mixamo, Blender, ReadyPlayerMe). */
const CLIP_NAME_MATCHERS: Record<AnimState, RegExp> = {
  idle: /idle|stand|attente|repos/i,
  walk: /walk|marche/i,
  jog: /jog|run(?!.*sprint)|course|footing/i,
  sprint: /sprint|fast|accel|run/i,
  dribble: /dribbl|jog|run|course/i,
  pass: /pass|passe|kick/i,
  shoot: /shoot|shot|strike|tir|frappe|kick/i,
  tackle: /tackl|slide|tacle/i,
  intercept: /intercept|lunge|tackl/i,
  gk_ready: /gk.*idle|ready|guard|idle/i,
  gk_dive_left: /dive.*left|save.*left|plongeon.*g/i,
  gk_dive_right: /dive.*right|save.*right|plongeon.*d/i,
  celebrate: /celebrat|cheer|victory|but|joie|dance/i,
  stumble: /stumbl|hit|fall|chute/i,
  header: /head|jump|tete|saut/i,
  cross: /cross|centre|kick/i,
};

const sharedLoader = new GLTFLoader();
const templateCache = new Map<string, Promise<CachedGltfTemplate>>();
const resolvedTemplates = new Map<string, CachedGltfTemplate>();
const sharedKitMaterials = new Map<string, THREE.Material[]>();
const DEFAULT_TARGET_HEIGHT = 1.82;
const DEFAULT_TIMEOUT_MS = 8000;

function optimizeTemplate(
  scene: THREE.Group,
  animations: THREE.AnimationClip[]
): CachedGltfTemplate {
  const geometries = new Set<THREE.BufferGeometry>();
  const baseTextures = new Set<THREE.Texture>();

  // Optimize animation clips once to remove redundant keyframes (cuts Android CPU across 22 mixers)
  for (const clip of animations) {
    try {
      clip.optimize();
    } catch {
      // Keep original clip if optimizer encounters unusual track interpolation
    }
  }

  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  const size = new THREE.Vector3();
  box.getSize(size);

  const rawHeight = size.y > 0.01 ? size.y : DEFAULT_TARGET_HEIGHT;
  const baseScale = DEFAULT_TARGET_HEIGHT / rawHeight;
  const footOffsetY = Number.isFinite(box.min.y) ? -box.min.y * baseScale : 0;

  let triangleCount = 0;
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry) {
      geometries.add(mesh.geometry);
      const idx = mesh.geometry.index;
      const pos = mesh.geometry.getAttribute('position');
      if (idx) triangleCount += Math.floor(idx.count / 3);
      else if (pos) triangleCount += Math.floor(pos.count / 3);
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      const std = mat as THREE.MeshStandardMaterial;
      if (!std) continue;
      if (std.map) {
        std.map.colorSpace = THREE.SRGBColorSpace;
        baseTextures.add(std.map);
      }
      if (std.emissiveMap) baseTextures.add(std.emissiveMap);
      if (std.normalMap) baseTextures.add(std.normalMap);
      if (std.roughnessMap) baseTextures.add(std.roughnessMap);
      if (std.metalnessMap) baseTextures.add(std.metalnessMap);
    }
  });

  return { scene, animations, baseScale, footOffsetY, triangleCount, geometries, baseTextures };
}

function mapClipsToStates(
  mixer: THREE.AnimationMixer,
  animations: THREE.AnimationClip[]
): Partial<Record<AnimState, THREE.AnimationAction>> {
  const actions: Partial<Record<AnimState, THREE.AnimationAction>> = {};
  (Object.keys(CLIP_NAME_MATCHERS) as AnimState[]).forEach((state) => {
    const matcher = CLIP_NAME_MATCHERS[state];
    const clip = animations.find((c) => matcher.test(c.name));
    if (!clip) return;
    const action = mixer.clipAction(clip);
    if (ONE_SHOT_STATES.has(state)) {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
    } else {
      action.setLoop(THREE.LoopRepeat, Infinity);
      action.clampWhenFinished = false;
    }
    actions[state] = action;
  });
  return actions;
}

function tintMaterialForKit(mat: THREE.Material, kit: KitPalette, isGk: boolean): THREE.Material {
  const std = mat as THREE.MeshStandardMaterial;
  if (!std || !std.color) return mat;
  const lower = (std.name || '').toLowerCase();
  if (lower.includes('jersey') || lower.includes('shirt') || lower.includes('maillot')) {
    std.color.set(isGk ? kit.gkShirt : kit.shirtPrimary);
  } else if (lower.includes('short')) {
    std.color.set(isGk ? kit.gkShorts : kit.shortsColor);
  } else if (lower.includes('sock') || lower.includes('chaussette')) {
    std.color.set(isGk ? kit.gkShorts : kit.socksColor);
  }
  return std;
}

function applySharedKitMaterials(
  cloned: THREE.Object3D,
  cacheKey: string,
  kit: KitPalette,
  options: GltfLoadOptions
) {
  const isGk = Boolean(options.isGk);
  const castShadows = options.castShadows ?? true;
  const anisotropy = Math.max(1, Math.min(4, options.anisotropy ?? 1));
  const kitKey =
    options.kitKey ?? `${kit.shirtPrimary}_${kit.shortsColor}_${kit.socksColor}_${isGk ? 'gk' : 'out'}`;
  const poolKey = `${cacheKey}::${kitKey}`;

  let pooledMats = sharedKitMaterials.get(poolKey);
  if (!pooledMats) {
    pooledMats = [];
    sharedKitMaterials.set(poolKey, pooledMats);
  }

  let matIndex = 0;
  cloned.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = castShadows;
    mesh.receiveShadow = castShadows;

    // Prevent animated SkinnedMesh bones from disappearing on Android WebGL frustum culling
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
      mesh.frustumCulled = false;
    }

    const srcMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const nextMats = srcMats.map((m) => {
      if (!m) return m;
      const existing = pooledMats![matIndex];
      if (existing) {
        matIndex += 1;
        return existing;
      }
      const clonedMat = m.clone();
      const std = clonedMat as THREE.MeshStandardMaterial;
      if (std.map) {
        std.map.anisotropy = anisotropy;
      }
      // Disable overly heavy clearcoat/transmission on mobile player meshes if present
      const phys = clonedMat as THREE.MeshPhysicalMaterial;
      if (typeof phys.transmission === 'number' && phys.transmission > 0) {
        phys.transmission = 0;
      }
      tintMaterialForKit(clonedMat, kit, isGk);
      pooledMats![matIndex] = clonedMat;
      matIndex += 1;
      return clonedMat;
    });

    mesh.material = Array.isArray(mesh.material) ? nextMats : nextMats[0];
  });
}

function instantiateFromTemplate(
  sourceKey: string,
  template: CachedGltfTemplate,
  kit: KitPalette,
  options: GltfLoadOptions
): LoadedGltfPlayerRig {
  // CRITICAL: Use SkeletonUtils.clone so SkinnedMesh bones re-bind properly per player!
  const root = new THREE.Group();
  const cloned = cloneSkinned(template.scene);

  const heightFactor = (options.targetHeight ?? DEFAULT_TARGET_HEIGHT) / DEFAULT_TARGET_HEIGHT;
  const finalScale = template.baseScale * heightFactor * (options.scale ?? 1.0);
  cloned.scale.setScalar(finalScale);
  cloned.position.y = template.footOffsetY * heightFactor * (options.scale ?? 1.0);
  root.add(cloned);

  applySharedKitMaterials(cloned, sourceKey, kit, options);

  const mixer = new THREE.AnimationMixer(cloned);
  const actions = mapClipsToStates(mixer, template.animations);
  const availableStates = Object.keys(actions) as AnimState[];
  const missingRequiredStates = REQUIRED_FOOTBALL_ANIMS.filter((s) => !actions[s]);

  const setShadowsEnabled = (enabled: boolean) => {
    cloned.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = enabled;
        mesh.receiveShadow = enabled;
      }
    });
  };

  const rig: LoadedGltfPlayerRig = {
    sourceKey,
    root,
    mixer,
    actions,
    availableStates,
    missingRequiredStates,
    triangleCount: template.triangleCount,
    currentState: null,
    play(state: AnimState, timeScale = 1.0) {
      const fallbackOrder: AnimState[] =
        state === 'walk'
          ? ['walk', 'jog', 'idle']
          : state === 'dribble'
            ? ['dribble', 'jog', 'walk', 'idle']
            : state === 'sprint'
              ? ['sprint', 'jog', 'walk', 'idle']
              : state === 'header'
                ? ['header', 'shoot', 'idle']
                : state === 'cross'
                  ? ['cross', 'pass', 'shoot', 'idle']
                  : [state, 'idle'];

      let next: THREE.AnimationAction | undefined;
      for (const candidate of fallbackOrder) {
        if (actions[candidate]) {
          next = actions[candidate];
          break;
        }
      }
      if (!next) return;

      const isOneShot = ONE_SHOT_STATES.has(state);
      if (rig.currentState === state && !isOneShot) {
        next.setEffectiveTimeScale(timeScale);
        return;
      }
      const prev = rig.currentState ? actions[rig.currentState] : undefined;
      if (prev && prev !== next) {
        prev.fadeOut(isOneShot ? 0.08 : 0.16);
      }
      next.reset().setEffectiveTimeScale(timeScale).fadeIn(isOneShot ? 0.06 : 0.16).play();
      rig.currentState = state;
    },
    update(dt: number) {
      mixer.update(dt);
    },
    setShadowsEnabled,
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(cloned);
      // Do NOT dispose mesh.geometry or pooled sharedKitMaterials here:
      // they are shared across all 22 players and freed cleanly in clearGltfCache().
    },
  };

  rig.play(options.isGk ? 'gk_ready' : 'idle');
  return rig;
}

function loadTemplateFromUrl(url: string, timeoutMs: number): Promise<CachedGltfTemplate> {
  const cached = templateCache.get(url);
  if (cached) return cached;

  const pending = new Promise<CachedGltfTemplate>((resolve, reject) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error(`GLB load timeout after ${timeoutMs}ms`));
      }
    }, timeoutMs);

    sharedLoader.load(
      url,
      (gltf) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        const tpl = optimizeTemplate(gltf.scene, gltf.animations || []);
        resolvedTemplates.set(url, tpl);
        resolve(tpl);
      },
      undefined,
      (err) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });

  templateCache.set(url, pending);
  return pending;
}

/**
 * Loads an external rigged GLTF/GLB humanoid player model from a URL (e.g. CDN or `/models/player.glb`).
 * - Clones skeletons properly via `SkeletonUtils.clone` so all 22 players animate independently.
 * - Shares geometries, optimized animation clips, and kit materials across teammates for Android performance.
 * - Returns `null` gracefully if no URL is provided or loading fails so the game never blocks
 *   and always keeps the working procedural articulated `PlayerRig`.
 */
export async function loadGltfPlayerModel(
  url: string,
  kit: KitPalette,
  options: GltfLoadOptions | number = {}
): Promise<LoadedGltfPlayerRig | null> {
  if (!url || !url.trim()) return null;
  const resolvedOpts: GltfLoadOptions = typeof options === 'number' ? { scale: options } : options;

  try {
    const template = await loadTemplateFromUrl(url.trim(), resolvedOpts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    return instantiateFromTemplate(url.trim(), template, kit, resolvedOpts);
  } catch {
    templateCache.delete(url.trim());
    resolvedTemplates.delete(url.trim());
    return null;
  }
}

/**
 * Parses a rigged GLB/GLTF directly from an in-memory ArrayBuffer (e.g. local import or IndexedDB cache).
 */
export async function loadGltfPlayerModelFromBuffer(
  buffer: ArrayBuffer,
  cacheKey: string,
  kit: KitPalette,
  options: GltfLoadOptions = {}
): Promise<LoadedGltfPlayerRig | null> {
  if (!buffer || buffer.byteLength === 0) return null;
  if (cacheKey.toLowerCase().includes('.glb') && !isValidGlbBinary(buffer)) {
    return null;
  }

  try {
    let pending = templateCache.get(cacheKey);
    if (!pending) {
      pending = new Promise<CachedGltfTemplate>((resolve, reject) => {
        sharedLoader.parse(
          buffer,
          '',
          (gltf) => {
            const tpl = optimizeTemplate(gltf.scene, gltf.animations || []);
            resolvedTemplates.set(cacheKey, tpl);
            resolve(tpl);
          },
          (err) => reject(err)
        );
      });
      templateCache.set(cacheKey, pending);
    }
    const template = await pending;
    return instantiateFromTemplate(cacheKey, template, kit, options);
  } catch {
    templateCache.delete(cacheKey);
    resolvedTemplates.delete(cacheKey);
    return null;
  }
}

/**
 * Helper for loading a user-selected local `.glb` File without any backend upload.
 */
export async function loadGltfPlayerModelFromFile(
  file: File,
  kit: KitPalette,
  options: GltfLoadOptions = {}
): Promise<LoadedGltfPlayerRig | null> {
  try {
    const buffer = await file.arrayBuffer();
    return await loadGltfPlayerModelFromBuffer(buffer, `file:${file.name}:${file.size}`, kit, options);
  } catch {
    return null;
  }
}

/** Frees all cached template geometries, base textures, and pooled kit materials. */
export function clearGltfCache() {
  resolvedTemplates.forEach((tpl) => {
    tpl.geometries.forEach((g) => g.dispose());
    tpl.baseTextures.forEach((t) => t.dispose());
  });
  resolvedTemplates.clear();
  templateCache.clear();

  sharedKitMaterials.forEach((mats) => {
    mats.forEach((m) => m.dispose());
  });
  sharedKitMaterials.clear();
}
