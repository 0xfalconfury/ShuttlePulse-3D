import type { Vector3 } from "./vector.js";
export interface ShuttleState {
    position: Vector3;
    velocity: Vector3;
    /** Unit vector representing the shuttle's nose direction. */
    orientation: Vector3;
    /** Aerodynamic spin vector (rad/s) causing subtle slice/topspin drift. */
    angularVelocity: Vector3;
    /** Post-impact / net-cord tumble amplitude (rad/s), damped by feather skirt. */
    tumbleRate: number;
    elapsedSeconds: number;
    tick: number;
    isActive: boolean;
}
export interface CreateShuttleOptions {
    angularVelocity?: Vector3;
    tumbleRate?: number;
}
export declare function createShuttleState(position: Vector3, velocity: Vector3, options?: CreateShuttleOptions): ShuttleState;
//# sourceMappingURL=shuttle-state.d.ts.map