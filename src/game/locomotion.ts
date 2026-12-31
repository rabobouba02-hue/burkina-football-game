import type { AnimState } from './playerModel';

export const JOYSTICK_DEADZONE = 0.12;
export const JOYSTICK_WALK_MAX = 0.36;

export const USER_SPRINT_MULT = 1.48;
export const USER_DRIBBLE_FACTOR = 0.92;
export const USER_SPRINT_DRIBBLE_FACTOR = 0.94;
export const AI_SPRINT_MULT = 1.32;
export const AI_RUN_MULT = 0.96;

export interface MappedMoveInput {
  x: number;
  z: number;
  magnitude: number;
}

/**
 * Remaps raw analog joystick input (normalized radius 0..1) so that:
 * - Centered micro-jitter (< 0.12) stops cleanly.
 * - A gentle intentional micro-tilt (0.12..0.36) produces a slow walk.
 * - Normal thumb movement (>= 0.36) immediately drives a natural run (0.78..1.0).
 * Zero allocations on hot path aside from the small returned tuple.
 */
export function remapJoystick(rawX: number, rawZ: number): MappedMoveInput {
  const dist = Math.hypot(rawX, rawZ);
  if (dist < JOYSTICK_DEADZONE) {
    return { x: 0, z: 0, magnitude: 0 };
  }
  const clamped = Math.min(1, dist);
  const nx = rawX / dist;
  const nz = rawZ / dist;

  let mag: number;
  if (clamped < JOYSTICK_WALK_MAX) {
    const t = (clamped - JOYSTICK_DEADZONE) / (JOYSTICK_WALK_MAX - JOYSTICK_DEADZONE);
    mag = 0.24 + t * 0.1; // 0.24..0.34 -> genuine slow walk band
  } else {
    const t = (clamped - JOYSTICK_WALK_MAX) / (1 - JOYSTICK_WALK_MAX);
    mag = 0.78 + t * 0.22; // 0.78..1.0 -> immediate natural running speed
  }

  return { x: nx * mag, z: nz * mag, magnitude: mag };
}

/**
 * Resolves the distinct locomotion animation state from real ground speed and sprint intent.
 * Keeps walk, jog (normal run), dribble, and sprint cleanly separated.
 */
export function resolveLocomotionAnim(
  isGk: boolean,
  isOwner: boolean,
  isSprinting: boolean,
  speed: number
): AnimState {
  if (isGk) {
    return speed > 1.6 ? 'jog' : 'gk_ready';
  }
  if (speed < 0.35) {
    return 'idle';
  }
  if (isOwner) {
    return isSprinting && speed > 7.8 ? 'sprint' : 'dribble';
  }
  if (isSprinting && speed > 7.6) {
    return 'sprint';
  }
  if (speed < 2.95) {
    return 'walk';
  }
  return 'jog';
}

/**
 * Returns stride phase speed (radians/sec) matched proportionally to ground velocity
 * so foot placement and arm pump stay synchronized across walk, jog, dribble, and sprint.
 */
export function getStridePhaseRate(anim: AnimState, speed: number): number {
  switch (anim) {
    case 'walk':
      return Math.min(6.2, Math.max(2.2, speed * 2.25));
    case 'jog':
      return Math.min(13.2, Math.max(5.6, speed * 1.45));
    case 'dribble':
      return Math.min(14.0, Math.max(6.2, speed * 1.55));
    case 'sprint':
      return Math.min(18.6, Math.max(11.6, speed * 1.32));
    case 'idle':
    case 'gk_ready':
    default:
      return 2.2;
  }
}

/**
 * Returns playback rate multiplier for optional skeletal GLB animation clips
 * so imported models stay synchronized with ground velocity.
 */
export function getGltfPlaybackRate(anim: AnimState, speed: number): number {
  switch (anim) {
    case 'sprint':
      return Math.min(1.75, Math.max(1.05, speed / 8.8));
    case 'jog':
      return Math.min(1.55, Math.max(0.82, speed / 6.8));
    case 'dribble':
      return Math.min(1.55, Math.max(0.85, speed / 6.5));
    case 'walk':
      return Math.min(1.35, Math.max(0.72, speed / 2.2));
    default:
      return 1.0;
  }
}
