import type { Vector3 } from "./vector.js";
/**
 * Returns acceleration from quadratic drag. The force always opposes velocity.
 * Air-relative velocity is used; wind support can be added without changing
 * the integrator by passing velocity minus wind velocity here.
 */
export declare function calculateDragAcceleration(velocity: Vector3): Vector3;
//# sourceMappingURL=drag.d.ts.map