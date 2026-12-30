import type { Vector3 } from "../physics/vector.js";
import type { PlayerSide } from "./scoring.js";
export type ShotType = "clear" | "drop" | "smash" | "drive" | "netLift";
export interface HitRequest {
    playerId: string;
    side: PlayerSide;
    shotType: ShotType;
    racketPosition: Vector3;
    shuttlePosition: Vector3;
    clientTick: number;
}
export interface HitValidationContext {
    expectedSide: PlayerSide;
    serverTick: number;
    maximumTickDifference: number;
    maximumHitDistance: number;
    playerPosition: Vector3;
    maximumRacketReach: number;
}
export type HitValidationResult = {
    accepted: true;
} | {
    accepted: false;
    reason: "wrong-side" | "stale-tick" | "racket-too-far" | "shuttle-out-of-reach";
};
export declare function validateHit(request: HitRequest, context: HitValidationContext): HitValidationResult;
//# sourceMappingURL=hit-validation.d.ts.map