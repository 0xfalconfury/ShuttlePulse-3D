import type { Vector3 } from "./vector.js";
import type { CourtFormat } from "../constants/court.js";
export type CollisionEvent = {
    type: "net";
    position: Vector3;
} | {
    type: "net-cord";
    position: Vector3;
    crossedOver: boolean;
} | {
    type: "floor";
    position: Vector3;
};
export declare const NET_CORD_BAND_METERS = 0.075;
export interface LandingResult {
    isIn: boolean;
    format: CourtFormat;
    position: Vector3;
    reason: "inside-court" | "outside-width" | "outside-length";
}
export declare function evaluateNetCrossing(previousPosition: Vector3, nextPosition: Vector3): boolean;
export declare function classifyLanding(position: Vector3, format: CourtFormat): LandingResult;
//# sourceMappingURL=collisions.d.ts.map