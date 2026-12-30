import { COURT } from "../constants/court.js";
import { SHUTTLE } from "../constants/shuttle.js";
import { getCourtBounds } from "../constants/court.js";
export const NET_CORD_BAND_METERS = 0.075;
export function evaluateNetCrossing(previousPosition, nextPosition) {
    const crossedNetPlane = (previousPosition.z < 0 && nextPosition.z >= 0)
        || (previousPosition.z > 0 && nextPosition.z <= 0);
    if (!crossedNetPlane)
        return false;
    const movementZ = nextPosition.z - previousPosition.z;
    if (movementZ === 0)
        return false;
    const crossingFraction = -previousPosition.z / movementZ;
    const crossingHeight = previousPosition.y
        + (nextPosition.y - previousPosition.y) * crossingFraction;
    // A shuttle whose center is below tape height plus its radius hits the net.
    return crossingHeight - SHUTTLE.collisionRadiusMeters
        <= COURT.netHeightAtCenter;
}
export function classifyLanding(position, format) {
    const bounds = getCourtBounds(format);
    const outsideWidth = position.x < bounds.minX || position.x > bounds.maxX;
    const outsideLength = position.z < bounds.minZ || position.z > bounds.maxZ;
    return {
        isIn: !outsideWidth && !outsideLength,
        format,
        position: { ...position },
        reason: outsideWidth
            ? "outside-width"
            : outsideLength
                ? "outside-length"
                : "inside-court"
    };
}
//# sourceMappingURL=collisions.js.map