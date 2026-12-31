import { FormationId, GamePhase, MatchMode } from '../types';

/**
 * Serializable network protocol foundations for future server-authoritative
 * online multiplayer (WebSocket / WebRTC data channel).
 * No fake network traffic is generated; the current game uses LocalLoopbackTransport.
 */

export interface MatchInputPacket {
  seq: number;
  clientTimeMs: number;
  team: 'home' | 'away';
  moveX: number;
  moveZ: number;
  sprint: boolean;
  passPressed: boolean;
  shootPressed: boolean;
  tacklePressed: boolean;
  formation?: FormationId;
}

export interface PlayerNetState {
  id: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  facing: number;
  stamina: number;
  anim: string;
  yellowCards: number;
  sentOff: boolean;
}

export interface BallNetState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  spinY: number;
  ownerId: number | null;
}

export interface ServerSnapshotPacket {
  tick: number;
  serverTimeMs: number;
  phase: GamePhase;
  mode: MatchMode;
  homeScore: number;
  awayScore: number;
  matchClockSec: number;
  half: 1 | 2 | 3 | 4;
  shootoutHome: number;
  shootoutAway: number;
  ball: BallNetState;
  players: PlayerNetState[];
}

export interface MatchRoomMeta {
  roomId: string;
  hostTeamId: string;
  guestTeamId: string;
  region: string;
  tickRateHz: number;
}

export interface MatchTransport {
  readonly connected: boolean;
  readonly roomId: string | null;
  connect: (roomId: string, token?: string) => Promise<void>;
  sendInput: (packet: MatchInputPacket) => void;
  onSnapshot: (handler: (snap: ServerSnapshotPacket) => void) => () => void;
  disconnect: () => void;
}

/**
 * Offline loopback adapter used while the game runs single-player locally.
 * Swap this implementation for a WebSocketTransport backed by a dedicated
 * authoritative server when deploying real online PvP.
 */
export class LocalLoopbackTransport implements MatchTransport {
  public connected = false;
  public roomId: string | null = null;
  private listeners = new Set<(snap: ServerSnapshotPacket) => void>();

  public async connect(roomId: string): Promise<void> {
    this.roomId = roomId;
    this.connected = true;
  }

  public sendInput(_packet: MatchInputPacket): void {
    // Handled locally by BurkinaFootballEngine
  }

  public emitLocalSnapshot(snapshot: ServerSnapshotPacket): void {
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }

  public onSnapshot(handler: (snap: ServerSnapshotPacket) => void): () => void {
    this.listeners.add(handler);
    return () => {
      this.listeners.delete(handler);
    };
  }

  public disconnect(): void {
    this.connected = false;
    this.roomId = null;
    this.listeners.clear();
  }
}
