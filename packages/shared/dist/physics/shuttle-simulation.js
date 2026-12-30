import { COURT } from "../constants/court.js";
import { PHYSICS } from "../constants/physics.js";
import { SHUTTLE } from "../constants/shuttle.js";
import { calculateDragAcceleration } from "./drag.js";
import { NET_CORD_BAND_METERS, evaluateNetCrossing } from "./collisions.js";
import { magnitude, normalize } from "./vector.js";
const MAGNUS_COEFFICIENT = 0.0022;
const SPIN_DAMPING_PER_SECOND = 4.2;
const TUMBLE_DAMPING_PER_SECOND = 9.5;
export function stepShuttle(currentState, deltaSeconds = PHYSICS.fixedDeltaSeconds) {
    if (Math.abs(deltaSeconds - PHYSICS.fixedDeltaSeconds) > 1e-12) {
        throw new Error("stepShuttle requires the fixed 1/60 second timestep.");
    }
    if (!currentState.isActive) {
        return {
            state: {
                ...currentState,
                position: { ...currentState.position },
                velocity: { ...currentState.velocity },
                orientation: { ...currentState.orientation },
                angularVelocity: { ...currentState.angularVelocity }
            },
            events: []
        };
    }
    const dragAcceleration = calculateDragAcceleration(currentState.velocity);
    // Aerodynamic Magnus acceleration from slice/topspin: k * (omega x v)
    const omega = currentState.angularVelocity;
    const v = currentState.velocity;
    const magnusX = MAGNUS_COEFFICIENT * (omega.y * v.z - omega.z * v.y);
    const magnusY = MAGNUS_COEFFICIENT * (omega.z * v.x - omega.x * v.z);
    const magnusZ = MAGNUS_COEFFICIENT * (omega.x * v.y - omega.y * v.x);
    const acceleration = {
        x: dragAcceleration.x + magnusX,
        y: dragAcceleration.y + magnusY - PHYSICS.gravityMetersPerSecondSquared,
        z: dragAcceleration.z + magnusZ
    };
    // Semi-implicit Euler is stable for this small fixed timestep and keeps
    // velocity and position updates consistent between client and server.
    const velocity = {
        x: currentState.velocity.x + acceleration.x * deltaSeconds,
        y: currentState.velocity.y + acceleration.y * deltaSeconds,
        z: currentState.velocity.z + acceleration.z * deltaSeconds
    };
    const speed = magnitude(velocity);
    if (speed > SHUTTLE.maximumSpeedMetersPerSecond) {
        const normalizedVelocity = normalize(velocity);
        velocity.x = normalizedVelocity.x * SHUTTLE.maximumSpeedMetersPerSecond;
        velocity.y = normalizedVelocity.y * SHUTTLE.maximumSpeedMetersPerSecond;
        velocity.z = normalizedVelocity.z * SHUTTLE.maximumSpeedMetersPerSecond;
    }
    const spinDecay = Math.exp(-SPIN_DAMPING_PER_SECOND * deltaSeconds);
    const angularVelocity = {
        x: omega.x * spinDecay,
        y: omega.y * spinDecay,
        z: omega.z * spinDecay
    };
    const tumbleRate = currentState.tumbleRate * Math.exp(-TUMBLE_DAMPING_PER_SECOND * deltaSeconds);
    const previousPosition = currentState.position;
    const position = {
        x: previousPosition.x + velocity.x * deltaSeconds,
        y: previousPosition.y + velocity.y * deltaSeconds,
        z: previousPosition.z + velocity.z * deltaSeconds
    };
    const events = [];
    if (evaluateNetCrossing(previousPosition, position)) {
        const movementZ = position.z - previousPosition.z;
        const crossingFraction = movementZ === 0 ? 0 : -previousPosition.z / movementZ;
        const crossingPosition = {
            x: previousPosition.x + (position.x - previousPosition.x) * crossingFraction,
            y: previousPosition.y + (position.y - previousPosition.y) * crossingFraction,
            z: 0
        };
        const cordFloorHeight = COURT.netHeightAtCenter - NET_CORD_BAND_METERS;
        const isTopNetCord = crossingPosition.y >= cordFloorHeight;
        if (isTopNetCord) {
            // Shuttle clips the top vinyl net tape!
            const incomingSign = movementZ >= 0 ? 1 : -1;
            const forwardSpeed = Math.abs(velocity.z);
            const crossedOver = forwardSpeed >= 5.2 && crossingPosition.y >= COURT.netHeightAtCenter - 0.045;
            const deflectedVelocity = crossedOver
                ? {
                    x: velocity.x * 0.45,
                    y: Math.max(1.25, velocity.y * 0.32 + 1.05),
                    z: incomingSign * Math.max(2.1, forwardSpeed * 0.32)
                }
                : {
                    x: velocity.x * 0.35,
                    y: Math.max(0.8, velocity.y * 0.25 + 0.65),
                    z: -incomingSign * Math.max(1.1, forwardSpeed * 0.2)
                };
            const nudgedPosition = {
                x: crossingPosition.x,
                y: Math.max(crossingPosition.y, COURT.netHeightAtCenter + SHUTTLE.collisionRadiusMeters + 0.01),
                z: crossedOver ? incomingSign * 0.05 : -incomingSign * 0.05
            };
            events.push({ type: "net-cord", position: crossingPosition, crossedOver });
            return {
                state: {
                    position: nudgedPosition,
                    velocity: deflectedVelocity,
                    orientation: normalize(deflectedVelocity),
                    angularVelocity: { x: incomingSign * 18, y: angularVelocity.y, z: 0 },
                    tumbleRate: 24,
                    elapsedSeconds: currentState.elapsedSeconds + deltaSeconds,
                    tick: currentState.tick + 1,
                    isActive: true
                },
                events
            };
        }
        events.push({ type: "net", position: crossingPosition });
        // Full net-mesh contact is a dead shuttle for rally resolution.
        return {
            state: {
                ...currentState,
                position: crossingPosition,
                velocity: { x: 0, y: 0, z: 0 },
                angularVelocity: { x: 0, y: 0, z: 0 },
                tumbleRate: 0,
                elapsedSeconds: currentState.elapsedSeconds + deltaSeconds,
                tick: currentState.tick + 1,
                isActive: false
            },
            events
        };
    }
    if (position.y <= SHUTTLE.collisionRadiusMeters) {
        position.y = SHUTTLE.collisionRadiusMeters;
        events.push({ type: "floor", position: { ...position } });
        return {
            state: {
                ...currentState,
                position,
                velocity: { x: 0, y: 0, z: 0 },
                angularVelocity: { x: 0, y: 0, z: 0 },
                tumbleRate: 0,
                elapsedSeconds: currentState.elapsedSeconds + deltaSeconds,
                tick: currentState.tick + 1,
                isActive: false
            },
            events
        };
    }
    const targetOrientation = normalize(velocity);
    const alignmentAmount = Math.min(1, SHUTTLE.angularAlignmentRate * deltaSeconds);
    const orientation = normalize({
        x: currentState.orientation.x
            + (targetOrientation.x - currentState.orientation.x) * alignmentAmount,
        y: currentState.orientation.y
            + (targetOrientation.y - currentState.orientation.y) * alignmentAmount,
        z: currentState.orientation.z
            + (targetOrientation.z - currentState.orientation.z) * alignmentAmount
    });
    return {
        state: {
            position,
            velocity,
            orientation,
            angularVelocity,
            tumbleRate,
            elapsedSeconds: currentState.elapsedSeconds + deltaSeconds,
            tick: currentState.tick + 1,
            isActive: true
        },
        events
    };
}
export function simulateShuttleStep(state) {
    return stepShuttle(state, PHYSICS.fixedDeltaSeconds);
}
//# sourceMappingURL=shuttle-simulation.js.map