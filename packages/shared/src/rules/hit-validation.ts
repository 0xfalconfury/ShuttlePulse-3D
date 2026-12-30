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

export type HitValidationResult =
  | { accepted: true }
  | { accepted: false; reason: "wrong-side" | "stale-tick" | "racket-too-far" | "shuttle-out-of-reach" };

function distanceBetween(a: Vector3, b: Vector3): number {
  return Math.sqrt(
    (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2
  );
}

export function validateHit(
  request: HitRequest,
  context: HitValidationContext
): HitValidationResult {
  if (request.side !== context.expectedSide) {
    return { accepted: false, reason: "wrong-side" };
  }

  if (
    Math.abs(context.serverTick - request.clientTick)
    > context.maximumTickDifference
  ) {
    return { accepted: false, reason: "stale-tick" };
  }

  if (
    distanceBetween(request.racketPosition, context.playerPosition)
    > context.maximumRacketReach
  ) {
    return { accepted: false, reason: "racket-too-far" };
  }

  if (
    distanceBetween(request.racketPosition, request.shuttlePosition)
    > context.maximumHitDistance
  ) {
    return { accepted: false, reason: "shuttle-out-of-reach" };
  }

  return { accepted: true };
}
