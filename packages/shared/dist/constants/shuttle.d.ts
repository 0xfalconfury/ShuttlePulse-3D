export declare const SHUTTLE: {
    readonly massKg: 0.005;
    readonly projectedAreaSquareMeters: 0.0035;
    readonly dragCoefficient: 0.65;
    readonly airDensityKgPerCubicMeter: 1.225;
    readonly collisionRadiusMeters: 0.033;
    readonly restitution: 0.18;
    readonly angularAlignmentRate: 12;
    readonly maximumSpeedMetersPerSecond: 120;
};
export interface ShotProfile {
    readonly initialSpeed: number;
    readonly launchAngleDegrees: number;
    readonly lateralMultiplier: number;
}
export declare const SHOT_PROFILES: Readonly<Record<"clear" | "drop" | "smash" | "drive" | "netLift", ShotProfile>>;
//# sourceMappingURL=shuttle.d.ts.map