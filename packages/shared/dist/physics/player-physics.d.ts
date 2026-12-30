import type { Vector3 } from "./vector.js";
export interface PlayerPhysicsConfig {
    readonly walkSpeed: number;
    readonly sprintSpeed: number;
    readonly groundAcceleration: number;
    readonly groundFriction: number;
    readonly airControlFactor: number;
    readonly jumpVelocity: number;
    readonly lungeSpeedBoost: number;
    readonly lungeDuration: number;
    readonly lungeCooldown: number;
    readonly lungeStaminaCost: number;
    readonly jumpStaminaCost: number;
    readonly sprintStaminaPerSecond: number;
    readonly staminaRecoveryIdle: number;
    readonly staminaRecoveryMoving: number;
    readonly boundaryX: number;
    readonly minZ: number;
    readonly maxZ: number;
}
export declare const DEFAULT_PLAYER_PHYSICS: PlayerPhysicsConfig;
export interface PlayerPhysicsState {
    position: Vector3;
    velocity: Vector3;
    isGrounded: boolean;
    stamina: number;
    isSprinting: boolean;
    lungeTimer: number;
    lungeCooldown: number;
    landingRecoveryTimer: number;
}
export interface PlayerPhysicsInput {
    /** World-space desired movement X (-1..1) */
    moveX: number;
    /** World-space desired movement Z (-1..1) */
    moveZ: number;
    sprint: boolean;
    jumpPressed: boolean;
    lungePressed: boolean;
}
export interface PlayerPhysicsStepResult {
    state: PlayerPhysicsState;
    justJumped: boolean;
    justLanded: boolean;
    justLunged: boolean;
}
export declare function createPlayerPhysicsState(x: number, z: number): PlayerPhysicsState;
/**
 * Deterministic fixed-step player physics with acceleration, inertia,
 * ground traction, real jump gravity, explosive lunges, stamina fatigue,
 * and physical court/net boundary clamping.
 */
export declare function stepPlayerPhysics(current: PlayerPhysicsState, input: PlayerPhysicsInput, config?: PlayerPhysicsConfig, deltaSeconds?: number): PlayerPhysicsStepResult;
//# sourceMappingURL=player-physics.d.ts.map