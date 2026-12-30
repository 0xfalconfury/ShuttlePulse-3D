import { type CollisionEvent } from "./collisions.js";
import type { ShuttleState } from "./shuttle-state.js";
export interface ShuttleStepResult {
    state: ShuttleState;
    events: CollisionEvent[];
}
export declare function stepShuttle(currentState: ShuttleState, deltaSeconds?: number): ShuttleStepResult;
export declare function simulateShuttleStep(state: ShuttleState): ShuttleStepResult;
//# sourceMappingURL=shuttle-simulation.d.ts.map