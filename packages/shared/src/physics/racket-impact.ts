import { SHOT_PROFILES } from "../constants/shuttle.js";
import type { ShotType } from "../rules/hit-validation.js";
import type { Vector3 } from "./vector.js";

export type ContactQuality = "sweet-spot" | "clean" | "frame";

export interface RacketImpactInput {
  shot: ShotType;
  aimX: number;
  power: number;
  isPlayerShot: boolean;
  /** World-space position of the racket head center */
  racketPosition: Vector3;
  /** World-space position of the shuttle at contact */
  shuttlePosition: Vector3;
  /** Hitter's physical body velocity (transfers momentum into the shot) */
  playerVelocity: Vector3;
  /** Player vertical jump height above floor (enables steeper jump smashes) */
  playerJumpHeight: number;
  /** Maximum reach radius for valid contact */
  maxReachMeters?: number;
}

export interface RacketImpactResult {
  contactPoint: Vector3;
  velocity: Vector3;
  spin: Vector3;
  tumbleRate: number;
  contactQuality: ContactQuality;
  qualityScore: number;
  speedMetersPerSecond: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Computes physically grounded badminton racket-shuttle impact:
 * - Sweet-spot vs clean vs frame contact based on 3D distance from racket head
 * - Momentum transfer from player footwork & jump height
 * - Shot-specific aerodynamic spin (slice drops, net tumbles, smash whip)
 * - Authentic post-impact shuttlecock tumble/flip impulse
 */
export function computeRacketImpact(input: RacketImpactInput): RacketImpactResult {
  const profile = SHOT_PROFILES[input.shot];
  const maxReach = input.maxReachMeters ?? 1.35;

  const dx = input.shuttlePosition.x - input.racketPosition.x;
  const dy = input.shuttlePosition.y - input.racketPosition.y;
  const dz = input.shuttlePosition.z - input.racketPosition.z;
  const offsetDist = Math.hypot(dx, dy, dz);

  // Sweet-spot quality: 1.0 at center of strings (< 0.35m), tapering to frame hit near maxReach
  const normalizedOffset = clamp((offsetDist - 0.28) / Math.max(0.2, maxReach - 0.28), 0, 1);
  const qualityScore = clamp(1 - normalizedOffset * 0.65, 0.35, 1);

  let contactQuality: ContactQuality = "clean";
  if (qualityScore >= 0.84) {
    contactQuality = "sweet-spot";
  } else if (qualityScore < 0.56) {
    contactQuality = "frame";
  }

  const directionZ = input.isPlayerShot ? -1 : 1;
  const clampedAim = clamp(input.aimX, -1, 1);

  // Launch angle adjusts physically with contact height & jump elevation
  let launchAngleDeg = profile.launchAngleDegrees;
  if (input.shot === "smash") {
    // Higher contact point (e.g., jump smash) allows a steeper downward smash angle
    const heightBonus = clamp((input.shuttlePosition.y - 2.0) * 5.5 + input.playerJumpHeight * 7, -4, 12);
    launchAngleDeg -= heightBonus;
  } else if (input.shot === "drop") {
    const heightBonus = clamp((input.shuttlePosition.y - 1.8) * 4, -4, 8);
    launchAngleDeg -= heightBonus;
  }

  // Frame hits slightly pop the shuttle up and reduce power
  if (contactQuality === "frame") {
    launchAngleDeg += 6;
  }

  const launchAngleRad = (launchAngleDeg * Math.PI) / 180;
  const horizontalX = clampedAim * profile.lateralMultiplier;
  const horizontalLength = Math.sqrt(1 + horizontalX * horizontalX);

  // Speed combines profile, user power, sweet-spot efficiency, and jump smash boost
  const sweetSpotMultiplier = contactQuality === "sweet-spot"
    ? 1.07
    : contactQuality === "frame"
      ? 0.76
      : 0.96;
  const jumpBoost = input.shot === "smash" ? 1 + clamp(input.playerJumpHeight, 0, 1.2) * 0.14 : 1;
  const baseSpeed = profile.initialSpeed * clamp(input.power, 0.35, 1.15) * sweetSpotMultiplier * jumpBoost;

  // Transfer 28% of horizontal player body velocity into the shuttle
  const momentumX = input.playerVelocity.x * 0.28;
  const momentumZ = input.playerVelocity.z * 0.22;

  const velocity: Vector3 = {
    x: (horizontalX / horizontalLength) * baseSpeed + momentumX,
    y: Math.sin(launchAngleRad) * baseSpeed + Math.max(0, input.playerVelocity.y) * 0.15,
    z: (directionZ / horizontalLength) * Math.cos(launchAngleRad) * baseSpeed + momentumZ
  };

  // Aerodynamic slice/topspin vector (rad/s) for subtle Magnus drift
  const sliceSpinY = clampedAim * (input.shot === "drop" ? 18 : input.shot === "netLift" ? 14 : 8);
  const topspinX = input.shot === "drop" || input.shot === "netLift"
    ? directionZ * 14
    : input.shot === "smash"
      ? directionZ * 9
      : directionZ * 4;

  const spin: Vector3 = {
    x: topspinX,
    y: sliceSpinY,
    z: 0
  };

  // Tumble rate: frame hits and sliced net shots tumble noticeably before stabilizing
  const tumbleRate = contactQuality === "frame"
    ? 22
    : input.shot === "drop" || input.shot === "netLift"
      ? 12
      : 7;

  // Contact point stays true to shuttle height & racket face
  const contactPoint: Vector3 = {
    x: input.racketPosition.x * 0.45 + input.shuttlePosition.x * 0.55,
    y: Math.max(0.45, input.shuttlePosition.y),
    z: input.racketPosition.z * 0.45 + input.shuttlePosition.z * 0.55
  };

  return {
    contactPoint,
    velocity,
    spin,
    tumbleRate,
    contactQuality,
    qualityScore,
    speedMetersPerSecond: Math.hypot(velocity.x, velocity.y, velocity.z)
  };
}
