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
/**
 * Computes physically grounded badminton racket-shuttle impact:
 * - Sweet-spot vs clean vs frame contact based on 3D distance from racket head
 * - Momentum transfer from player footwork & jump height
 * - Shot-specific aerodynamic spin (slice drops, net tumbles, smash whip)
 * - Authentic post-impact shuttlecock tumble/flip impulse
 */
export declare function computeRacketImpact(input: RacketImpactInput): RacketImpactResult;
//# sourceMappingURL=racket-impact.d.ts.map