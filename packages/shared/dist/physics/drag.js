import { SHUTTLE } from "../constants/shuttle.js";
import { magnitude, scale } from "./vector.js";
/**
 * Returns acceleration from quadratic drag. The force always opposes velocity.
 * Air-relative velocity is used; wind support can be added without changing
 * the integrator by passing velocity minus wind velocity here.
 */
export function calculateDragAcceleration(velocity) {
    const speed = magnitude(velocity);
    if (speed === 0)
        return { x: 0, y: 0, z: 0 };
    const dynamicPressure = 0.5 * SHUTTLE.airDensityKgPerCubicMeter * speed ** 2;
    const dragForce = dynamicPressure
        * SHUTTLE.dragCoefficient
        * SHUTTLE.projectedAreaSquareMeters;
    const accelerationMagnitude = dragForce / SHUTTLE.massKg;
    const drag = scale(velocity, -accelerationMagnitude / speed);
    return {
        x: drag.x === 0 ? 0 : drag.x,
        y: drag.y === 0 ? 0 : drag.y,
        z: drag.z === 0 ? 0 : drag.z
    };
}
//# sourceMappingURL=drag.js.map