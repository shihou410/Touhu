// tslint:disable
/* eslint-disable */
/** 3D Vector. */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** 3D Position as a tuple. */
export type Position3D = [number, number, number];

/** Represents an object in the 3D scene. */
export interface Entity3D {
  id: string | number;
  type?: string;
  position: Vec3 | Position3D;
  rotation?: Vec3 | Position3D;
  scale?: Vec3 | Position3D;
  velocity?: Vec3;
  active?: boolean;
  [key: string]: any;
}

/** Represents a particle in a particle system. */
export interface Particle {
  id: string | number;
  position: Vec3 | Position3D;
  velocity?: Vec3 | Position3D;
  life: number;
  maxLife: number;
  color?: string;
  size?: number;
  [key: string]: any;
}

/** Outcome of a single arrow throw. */
export type HitZone = 'main_mouth' | 'ear_left' | 'ear_right' | 'miss';

/** Settled arrow stored either in the pot (local coordinates) or in the courtyard (world coordinates). */
export interface SettledArrow {
  id: number;
  position: Position3D;
  rotation: Position3D;
  inPot: boolean;
  onPedestal?: boolean;
  hitZone: HitZone;
  [key: string]: any;
}

/** Floating feedback event shown briefly in HUD or 3D space. */
export interface ShotFeedback {
  id: number;
  label: string;
  subLabel?: string;
  points: number;
  combo: number;
  ringsPassed?: number;
  lifeRestored?: boolean;
  zone: HitZone;
}

/** Floating bonus hoop positioned along the flight trajectory (hangs on wall when stowed). */
export interface PathRing {
  id: number;
  z: number;
  baseY: number;
  y: number;
  radius: number;
  tiltX: number;
  bobAmp: number;
  bobSpeed: number;
  phase: number;
  passed: boolean;
  deployed: boolean;
  [key: string]: any;
}

/** Discrete round HUD snapshot synced from Game scene to App HUD. */
export interface RoundHudState {
  combo: number;
  lives: number;
  maxLives: number;
  hits: number;
  wave: number;
  lastFeedback: ShotFeedback | null;
}

/** Screen-space slingshot drag tutorial coordinates projected from 3D scene. */
export interface GuideAnchorState {
  ready: boolean;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}
