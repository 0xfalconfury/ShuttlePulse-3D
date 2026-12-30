import { COURT } from "../constants/court.js";
import { PHYSICS } from "../constants/physics.js";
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

export const DEFAULT_PLAYER_PHYSICS: PlayerPhysicsConfig = {
  walkSpeed: 4.9,
  sprintSpeed: 6.9,
  groundAcceleration: 26,
  groundFriction: 17,
  airControlFactor: 0.28,
  jumpVelocity: 4.75,
  lungeSpeedBoost: 4.2,
  lungeDuration: 0.22,
  lungeCooldown: 0.65,
  lungeStaminaCost: 16,
  jumpStaminaCost: 12,
  sprintStaminaPerSecond: 26,
  staminaRecoveryIdle: 22,
  staminaRecoveryMoving: 11,
  boundaryX: COURT.doublesWidth / 2 - 0.35,
  minZ: 0.95,
  maxZ: COURT.halfLength - 0.4
};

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

export function createPlayerPhysicsState(
  x: number,
  z: number
): PlayerPhysicsState {
  return {
    position: { x, y: 0, z },
    velocity: { x: 0, y: 0, z: 0 },
    isGrounded: true,
    stamina: 100,
    isSprinting: false,
    lungeTimer: 0,
    lungeCooldown: 0,
    landingRecoveryTimer: 0
  };
}

/**
 * Deterministic fixed-step player physics with acceleration, inertia,
 * ground traction, real jump gravity, explosive lunges, stamina fatigue,
 * and physical court/net boundary clamping.
 */
export function stepPlayerPhysics(
  current: PlayerPhysicsState,
  input: PlayerPhysicsInput,
  config: PlayerPhysicsConfig = DEFAULT_PLAYER_PHYSICS,
  deltaSeconds = PHYSICS.fixedDeltaSeconds
): PlayerPhysicsStepResult {
  const pos = { ...current.position };
  const vel = { ...current.velocity };
  let isGrounded = current.isGrounded;
  let stamina = current.stamina;
  let lungeTimer = Math.max(0, current.lungeTimer - deltaSeconds);
  let lungeCooldown = Math.max(0, current.lungeCooldown - deltaSeconds);
  let landingRecoveryTimer = Math.max(0, current.landingRecoveryTimer - deltaSeconds);

  let justJumped = false;
  let justLanded = false;
  let justLunged = false;

  // Normalize movement direction
  const inputLen = Math.hypot(input.moveX, input.moveZ);
  const dirX = inputLen > 1e-4 ? input.moveX / Math.max(1, inputLen) : 0;
  const dirZ = inputLen > 1e-4 ? input.moveZ / Math.max(1, inputLen) : 0;
  const hasMoveInput = inputLen > 0.05;

  // Fatigue multiplier when stamina is critically low
  const fatigueScale = stamina < 15 ? 0.78 + (stamina / 15) * 0.22 : 1;
  const recoveryScale = landingRecoveryTimer > 0 ? 0.65 : 1;

  // Sprint check
  const canSprint = input.sprint && hasMoveInput && isGrounded && stamina > 2 && lungeTimer <= 0;
  const maxSpeed = (canSprint ? config.sprintSpeed : config.walkSpeed) * fatigueScale * recoveryScale;

  // Trigger explosive lunge if requested on ground
  if (
    input.lungePressed &&
    isGrounded &&
    lungeCooldown <= 0 &&
    stamina >= config.lungeStaminaCost &&
    hasMoveInput
  ) {
    vel.x += dirX * config.lungeSpeedBoost;
    vel.z += dirZ * config.lungeSpeedBoost;
    stamina = Math.max(0, stamina - config.lungeStaminaCost);
    lungeTimer = config.lungeDuration;
    lungeCooldown = config.lungeCooldown;
    justLunged = true;
  }

  // Trigger vertical jump
  if (input.jumpPressed && isGrounded && stamina >= config.jumpStaminaCost) {
    vel.y = config.jumpVelocity * (0.9 + 0.1 * fatigueScale);
    isGrounded = false;
    stamina = Math.max(0, stamina - config.jumpStaminaCost);
    justJumped = true;
  }

  // Horizontal acceleration & traction
  const accel = isGrounded
    ? config.groundAcceleration
    : config.groundAcceleration * config.airControlFactor;

  if (lungeTimer > 0) {
    // Sliding lunge deceleration
    const lungeDrag = Math.exp(-5.5 * deltaSeconds);
    vel.x *= lungeDrag;
    vel.z *= lungeDrag;
  } else if (hasMoveInput) {
    const targetVx = dirX * maxSpeed;
    const targetVz = dirZ * maxSpeed;
    const dvx = targetVx - vel.x;
    const dvz = targetVz - vel.z;
    const dvLen = Math.hypot(dvx, dvz);
    const maxDelta = accel * deltaSeconds;
    if (dvLen <= maxDelta) {
      vel.x = targetVx;
      vel.z = targetVz;
    } else if (dvLen > 1e-6) {
      vel.x += (dvx / dvLen) * maxDelta;
      vel.z += (dvz / dvLen) * maxDelta;
    }
  } else if (isGrounded) {
    // Court shoe friction brings player smoothly to a stop
    const speed = Math.hypot(vel.x, vel.z);
    const decel = config.groundFriction * deltaSeconds;
    if (speed <= decel) {
      vel.x = 0;
      vel.z = 0;
    } else {
      const ratio = (speed - decel) / speed;
      vel.x *= ratio;
      vel.z *= ratio;
    }
  }

  // Gravity & vertical integration
  if (!isGrounded) {
    vel.y -= PHYSICS.gravityMetersPerSecondSquared * deltaSeconds;
  }

  pos.x += vel.x * deltaSeconds;
  pos.y += vel.y * deltaSeconds;
  pos.z += vel.z * deltaSeconds;

  // Floor collision & landing detection
  if (pos.y <= COURT.floorHeight) {
    pos.y = COURT.floorHeight;
    if (!isGrounded && vel.y < -0.5) {
      justLanded = true;
      landingRecoveryTimer = 0.14;
    }
    vel.y = 0;
    isGrounded = true;
  }

  // Physical court & net boundary clamping (zero normal velocity on wall/net hit)
  if (pos.x < -config.boundaryX) {
    pos.x = -config.boundaryX;
    if (vel.x < 0) vel.x = 0;
  } else if (pos.x > config.boundaryX) {
    pos.x = config.boundaryX;
    if (vel.x > 0) vel.x = 0;
  }

  if (pos.z < config.minZ) {
    pos.z = config.minZ;
    if (vel.z < 0) vel.z = 0;
  } else if (pos.z > config.maxZ) {
    pos.z = config.maxZ;
    if (vel.z > 0) vel.z = 0;
  }

  // Stamina update
  if (canSprint) {
    stamina = Math.max(0, stamina - config.sprintStaminaPerSecond * deltaSeconds);
  } else if (isGrounded && lungeTimer <= 0) {
    const recoveryRate = hasMoveInput
      ? config.staminaRecoveryMoving
      : config.staminaRecoveryIdle;
    stamina = Math.min(100, stamina + recoveryRate * deltaSeconds);
  }

  return {
    state: {
      position: pos,
      velocity: vel,
      isGrounded,
      stamina,
      isSprinting: canSprint,
      lungeTimer,
      lungeCooldown,
      landingRecoveryTimer
    },
    justJumped,
    justLanded,
    justLunged
  };
}
