import * as THREE from 'three';
import { applyPlayerAnimation, buildPlayerRig, PlayerRig } from './playerModel';
import { GamePhase, HALF_L, HALF_W, KitPalette, PlayerBio } from './types';

const REFEREE_BIO: PlayerBio = {
  number: 0,
  name: 'ARBITRE',
  role: 'MID',
  fx: 0,
  fz: 0,
  skin: '#6c422c',
  hair: '#151210',
  hairStyle: 'buzz',
  heightScale: 1.0,
  bootColor: '#16181a',
  speedRating: 0.9,
  shotRating: 0.5,
};

const REFEREE_KIT: KitPalette = {
  shirtPrimary: '#1a1d20',
  shirtSecondary: '#FCD116',
  shirtAccent: '#EF2B2D',
  shortsColor: '#111315',
  socksColor: '#111315',
  socksBand: '#FCD116',
  gkShirt: '#1a1d20',
  gkShorts: '#111315',
  numberColor: '#FCD116',
  pattern: 'solid',
  crestStar: false,
};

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

export class MatchReferee {
  public readonly rig: PlayerRig;
  public x = 0;
  public z = -8;
  private vx = 0;
  private vz = 0;
  private facing = 0;
  private animPhase = 0;

  private cardTimer = 0;
  private cardType: 'yellow' | 'red' | null = null;
  private yellowCardMesh: THREE.Mesh;
  private redCardMesh: THREE.Mesh;
  private cardGeo: THREE.BoxGeometry;
  private yellowMat: THREE.MeshBasicMaterial;
  private redMat: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene, anisotropy: number) {
    this.rig = buildPlayerRig(REFEREE_BIO, REFEREE_KIT, anisotropy);

    this.cardGeo = new THREE.BoxGeometry(0.11, 0.16, 0.012);
    this.yellowMat = new THREE.MeshBasicMaterial({ color: '#FCD116' });
    this.redMat = new THREE.MeshBasicMaterial({ color: '#EF2B2D' });

    this.yellowCardMesh = new THREE.Mesh(this.cardGeo, this.yellowMat);
    this.yellowCardMesh.position.set(0.02, -0.32, 0.06);
    this.yellowCardMesh.visible = false;

    this.redCardMesh = new THREE.Mesh(this.cardGeo, this.redMat);
    this.redCardMesh.position.set(0.02, -0.32, 0.06);
    this.redCardMesh.visible = false;

    this.rig.rElbow.add(this.yellowCardMesh);
    this.rig.rElbow.add(this.redCardMesh);

    this.reset();
    scene.add(this.rig.root);
  }

  public reset() {
    this.x = -2;
    this.z = -9.5;
    this.vx = 0;
    this.vz = 0;
    this.facing = 0;
    this.cardTimer = 0;
    this.cardType = null;
    this.yellowCardMesh.visible = false;
    this.redCardMesh.visible = false;
    this.rig.root.position.set(this.x, 0, this.z);
    this.rig.root.rotation.y = this.facing;
  }

  public showCard(type: 'yellow' | 'red', offenderX: number, offenderZ: number) {
    this.cardType = type;
    this.cardTimer = 2.8;
    this.yellowCardMesh.visible = type === 'yellow';
    this.redCardMesh.visible = type === 'red';
    // Turn referee directly toward the cautioned/sent-off player
    const dx = offenderX - this.x;
    const dz = offenderZ - this.z;
    if (Math.hypot(dx, dz) > 0.2) {
      this.facing = Math.atan2(dx, dz);
    }
  }

  public update(
    dt: number,
    ballX: number,
    ballZ: number,
    phase: GamePhase,
    _elapsed: number
  ) {
    if (phase === 'paused') return;

    // Official diagonal positioning: stay 9-14m away from the ball, outside primary passing lane
    let targetX = clamp(ballX * 0.88 - 6.5, -HALF_L + 8, HALF_L - 8);
    let targetZ = clamp(ballZ * 0.65 - (ballZ >= 0 ? 10.5 : -10.5), -HALF_W + 4, HALF_W - 4);

    if (phase === 'out_penalty' || phase === 'shootout') {
      const sign = ballX >= 0 ? 1 : -1;
      targetX = sign * (HALF_L - 16.5);
      targetZ = -11.5;
    } else if (phase === 'menu') {
      targetX = clamp(ballX * 0.7 - 5, -24, 24);
      targetZ = -10.5;
    }

    const dx = targetX - this.x;
    const dz = targetZ - this.z;
    const dist = Math.hypot(dx, dz);

    // Pause movement while raising a card so the gesture reads cleanly on broadcast camera
    const holdForCard = this.cardTimer > 0 && phase !== 'playing';
    const maxSpeed = holdForCard ? 0 : dist > 10 ? 7.6 : 5.6;
    const tx = dist > 1.1 && maxSpeed > 0 ? (dx / dist) * Math.min(maxSpeed, dist * 2.2) : 0;
    const tz = dist > 1.1 && maxSpeed > 0 ? (dz / dist) * Math.min(maxSpeed, dist * 2.2) : 0;

    this.vx += (tx - this.vx) * (1 - Math.exp(-6.5 * dt));
    this.vz += (tz - this.vz) * (1 - Math.exp(-6.5 * dt));
    this.x = clamp(this.x + this.vx * dt, -HALF_L + 3, HALF_L - 3);
    this.z = clamp(this.z + this.vz * dt, -HALF_W + 2, HALF_W - 2);

    const speed = Math.hypot(this.vx, this.vz);
    if (this.cardTimer > 0) {
      this.cardTimer -= dt;
      if (this.cardTimer <= 0) {
        this.cardType = null;
        this.yellowCardMesh.visible = false;
        this.redCardMesh.visible = false;
      }
    }

    // Face the play (ball) when stationary, or face movement direction while running
    const targetYaw =
      speed > 0.75
        ? Math.atan2(this.vx, this.vz)
        : Math.atan2(ballX - this.x, ballZ - this.z);
    if (!holdForCard) {
      this.facing = dampAngle(this.facing, targetYaw, 8.5, dt);
    }

    const anim = speed > 6.6 ? 'sprint' : speed > 0.65 ? 'jog' : 'idle';
    this.animPhase += dt * (anim === 'idle' ? 2.2 : 3.2 + speed * 1.15);
    applyPlayerAnimation(this.rig, anim, this.animPhase, 0, clamp(speed / 8.5, 0, 1), dt);

    // Override right arm straight up when holding yellow or red card
    if (this.cardType) {
      this.rig.rShoulder.rotation.x = THREE.MathUtils.damp(this.rig.rShoulder.rotation.x, -2.55, 12, dt);
      this.rig.rShoulder.rotation.z = THREE.MathUtils.damp(this.rig.rShoulder.rotation.z, 0.25, 12, dt);
      this.rig.rElbow.rotation.x = THREE.MathUtils.damp(this.rig.rElbow.rotation.x, -0.22, 12, dt);
    }

    this.rig.root.position.set(this.x, 0, this.z);
    this.rig.root.rotation.y = this.facing;
  }

  public dispose(scene: THREE.Scene) {
    scene.remove(this.rig.root);
    this.cardGeo.dispose();
    this.yellowMat.dispose();
    this.redMat.dispose();
    this.rig.dispose();
  }
}
