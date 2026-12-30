export const SHUTTLE = {
    massKg: 0.005,
    projectedAreaSquareMeters: 0.0035,
    dragCoefficient: 0.65,
    airDensityKgPerCubicMeter: 1.225,
    collisionRadiusMeters: 0.033,
    restitution: 0.18,
    angularAlignmentRate: 12,
    maximumSpeedMetersPerSecond: 120
};
export const SHOT_PROFILES = {
    clear: { initialSpeed: 48, launchAngleDegrees: 58, lateralMultiplier: 0.16 },
    drop: { initialSpeed: 28, launchAngleDegrees: 24, lateralMultiplier: 0.1 },
    smash: { initialSpeed: 78, launchAngleDegrees: -12, lateralMultiplier: 0.08 },
    drive: { initialSpeed: 55, launchAngleDegrees: 4, lateralMultiplier: 0.12 },
    netLift: { initialSpeed: 34, launchAngleDegrees: 68, lateralMultiplier: 0.08 }
};
//# sourceMappingURL=shuttle.js.map