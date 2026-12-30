import * as THREE from "three";
import type { ShotType } from "@shuttlepulse/shared";
import type { PlayerRig } from "./player-rig";

export type PlayerAnimState =
  | "idle"
  | "ready"
  | "moveForward"
  | "moveBackward"
  | "moveLeft"
  | "moveRight"
  | "run"
  | "lunge"
  | "jump"
  | "smashPrep"
  | "forehandSwing"
  | "backhandSwing"
  | "defensive"
  | "landRecover";

export interface AnimatorInput {
  /** Velocity in player-local coordinates: forward (+Z local = toward net), right (+X local) */
  localForward: number;
  localRight: number;
  speed: number;
  isSprinting: boolean;
  isRallyActive: boolean;
  shuttleWorldPos: THREE.Vector3;
  shuttleComingTowardMe: boolean;
  shuttleDistance: number;
}

interface JointPose {
  pelvisY: number;
  pelvisPitch: number;
  pelvisYaw: number;
  pelvisRoll: number;
  torsoPitch: number;
  torsoYaw: number;
  torsoRoll: number;
  lShoulderX: number;
  lShoulderZ: number;
  lElbowX: number;
  rShoulderX: number;
  rShoulderY: number;
  rShoulderZ: number;
  rElbowX: number;
  rWristX: number;
  rWristZ: number;
  lHipX: number;
  lHipZ: number;
  lKneeX: number;
  lAnkleX: number;
  rHipX: number;
  rHipZ: number;
  rKneeX: number;
  rAnkleX: number;
}

const NEUTRAL_POSE: JointPose = {
  pelvisY: 0.90,
  pelvisPitch: 0.05,
  pelvisYaw: 0,
  pelvisRoll: 0,
  torsoPitch: 0.08,
  torsoYaw: 0,
  torsoRoll: 0,
  lShoulderX: -0.22,
  lShoulderZ: 0.28,
  lElbowX: -0.55,
  rShoulderX: -0.42,
  rShoulderY: 0.05,
  rShoulderZ: -0.22,
  rElbowX: -0.82,
  rWristX: 0.12,
  rWristZ: 0,
  lHipX: -0.14,
  lHipZ: 0.08,
  lKneeX: 0.26,
  lAnkleX: -0.12,
  rHipX: -0.14,
  rHipZ: -0.08,
  rKneeX: 0.26,
  rAnkleX: -0.12
};

/**
 * Smoothly blended procedural badminton animation controller.
 * Implements all 14 core badminton stances, footwork cycles, lunges, jumps,
 * smash preparation, forehand/backhand swings, defense, and landing recovery
 * with exponential damping so poses transition fluidly without snapping.
 */
export class PlayerAnimator {
  private currentState: PlayerAnimState = "ready";
  private cycleTime = 0;

  // Timed action states
  private actionState: PlayerAnimState | null = null;
  private actionTimer = 0;
  private actionDuration = 0;
  private queuedRecovery = false;

  // Current smoothed pose
  private readonly pose: JointPose = { ...NEUTRAL_POSE };
  private readonly tempLocalShuttle = new THREE.Vector3();

  get state(): PlayerAnimState {
    return this.currentState;
  }

  /**
   * Triggers a shot animation (automatically choosing smash/jump, lunge,
   * backhand, or forehand based on shot type & shuttle position).
   */
  triggerShot(
    shot: ShotType,
    isBackhand: boolean,
    isLongReach: boolean
  ): void {
    if (shot === "smash") {
      this.startAction("jump", 0.34, true);
    } else if (isLongReach && (shot === "drop" || shot === "netLift")) {
      this.startAction("lunge", 0.36, true);
    } else if (isBackhand) {
      this.startAction("backhandSwing", 0.28, true);
    } else {
      this.startAction("forehandSwing", 0.28, true);
    }
  }

  private startAction(
    state: PlayerAnimState,
    duration: number,
    recoverAfter: boolean
  ): void {
    this.actionState = state;
    this.actionDuration = duration;
    this.actionTimer = duration;
    this.queuedRecovery = recoverAfter;
  }

  update(rig: PlayerRig, input: AnimatorInput, deltaSeconds: number): void {
    this.cycleTime += deltaSeconds;

    // 1. Advance timed action states (jump/smash -> landRecover, lunge -> landRecover, swings)
    if (this.actionState !== null) {
      this.actionTimer -= deltaSeconds;
      if (this.actionTimer <= 0) {
        if (this.queuedRecovery) {
          this.actionState = "landRecover";
          this.actionDuration = 0.22;
          this.actionTimer = 0.22;
          this.queuedRecovery = false;
        } else {
          this.actionState = null;
        }
      }
    }

    // 2. Determine active animation state
    let state: PlayerAnimState;
    if (this.actionState !== null) {
      state = this.actionState;
    } else if (input.speed > 0.25) {
      if (input.isSprinting && input.speed > 4.8) {
        state = "run";
      } else if (Math.abs(input.localForward) >= Math.abs(input.localRight)) {
        state = input.localForward >= 0 ? "moveForward" : "moveBackward";
      } else {
        state = input.localRight >= 0 ? "moveRight" : "moveLeft";
      }
    } else if (!input.isRallyActive) {
      state = "idle";
    } else if (
      input.shuttleComingTowardMe &&
      input.shuttleDistance < 3.4 &&
      input.shuttleWorldPos.y > 2.35
    ) {
      state = "smashPrep";
    } else if (
      input.shuttleComingTowardMe &&
      input.shuttleDistance < 4.4 &&
      input.shuttleWorldPos.y < 1.85
    ) {
      state = "defensive";
    } else {
      state = "ready";
    }
    this.currentState = state;

    // 3. Evaluate target pose for the active state
    const target = this.evaluateTargetPose(state, input);

    // 4. Smoothly blend current pose toward target pose (higher responsiveness for swings/jumps)
    const blendRate =
      state === "forehandSwing" || state === "backhandSwing" || state === "jump"
        ? 22
        : state === "lunge" || state === "smashPrep"
          ? 15
          : 11;

    const keys = Object.keys(this.pose) as (keyof JointPose)[];
    for (const k of keys) {
      this.pose[k] = THREE.MathUtils.damp(this.pose[k], target[k], blendRate, deltaSeconds);
    }

    // 5. Apply smoothed pose to rig hierarchy
    this.applyPoseToRig(rig, input, deltaSeconds);
  }

  private evaluateTargetPose(
    state: PlayerAnimState,
    input: AnimatorInput
  ): JointPose {
    const p: JointPose = { ...NEUTRAL_POSE };
    const t = this.cycleTime;
    const progress =
      this.actionDuration > 0
        ? 1 - Math.max(0, this.actionTimer / this.actionDuration)
        : 0;

    switch (state) {
      case "idle": {
        const breath = Math.sin(t * 2.2);
        p.pelvisY = 0.92 + breath * 0.012;
        p.torsoPitch = 0.03 + breath * 0.02;
        p.rShoulderX = -0.18 + breath * 0.04;
        p.rElbowX = -0.45;
        p.lShoulderX = -0.08;
        p.lElbowX = -0.28;
        p.lHipX = -0.06;
        p.lKneeX = 0.12;
        p.rHipX = -0.06;
        p.rKneeX = 0.12;
        break;
      }

      case "ready": {
        const bounce = Math.sin(t * 5.2);
        p.pelvisY = 0.84 + bounce * 0.018;
        p.torsoPitch = 0.22;
        p.torsoYaw = -0.12;
        p.lShoulderX = -0.52;
        p.lShoulderZ = 0.35;
        p.lElbowX = -0.85;
        p.rShoulderX = -0.68;
        p.rShoulderZ = -0.24;
        p.rElbowX = -1.05;
        p.rWristX = 0.22;
        p.lHipX = -0.34;
        p.lHipZ = 0.14;
        p.lKneeX = 0.62;
        p.lAnkleX = -0.28;
        p.rHipX = -0.32;
        p.rHipZ = -0.14;
        p.rKneeX = 0.60;
        p.rAnkleX = -0.28;
        break;
      }

      case "defensive": {
        p.pelvisY = 0.74;
        p.torsoPitch = 0.34;
        p.torsoYaw = 0.08;
        p.lShoulderX = -0.45;
        p.lShoulderZ = 0.52;
        p.lElbowX = -0.95;
        p.rShoulderX = -0.55;
        p.rShoulderY = 0.42;
        p.rShoulderZ = 0.25; // Racket held across body for rapid block
        p.rElbowX = -1.15;
        p.rWristX = -0.18;
        p.rWristZ = 0.32;
        p.lHipX = -0.52;
        p.lHipZ = 0.26;
        p.lKneeX = 0.94;
        p.lAnkleX = -0.42;
        p.rHipX = -0.52;
        p.rHipZ = -0.26;
        p.rKneeX = 0.94;
        p.rAnkleX = -0.42;
        break;
      }

      case "moveForward":
      case "moveBackward": {
        const dir = state === "moveForward" ? 1 : -1;
        const phase = t * 10.5 * dir;
        const s = Math.sin(phase);
        const c = Math.cos(phase);
        p.pelvisY = 0.84 + Math.abs(c) * 0.035;
        p.torsoPitch = dir > 0 ? 0.26 : 0.08;
        p.torsoYaw = -s * 0.14;
        p.lHipX = -0.24 + s * 0.52;
        p.lKneeX = 0.42 + Math.max(0, -s) * 0.55;
        p.rHipX = -0.24 - s * 0.52;
        p.rKneeX = 0.42 + Math.max(0, s) * 0.55;
        p.lShoulderX = -0.42 - s * 0.38;
        p.lElbowX = -0.82;
        p.rShoulderX = -0.64 + s * 0.22;
        p.rElbowX = -0.95;
        break;
      }

      case "moveLeft":
      case "moveRight": {
        const side = state === "moveRight" ? 1 : -1;
        const phase = t * 11.5;
        const s = Math.sin(phase);
        p.pelvisY = 0.80 + Math.abs(s) * 0.04;
        p.pelvisRoll = -side * 0.08;
        p.torsoPitch = 0.22;
        p.torsoRoll = side * 0.09;
        p.lHipX = -0.35;
        p.lHipZ = 0.24 + s * 0.22;
        p.lKneeX = 0.66;
        p.rHipX = -0.35;
        p.rHipZ = -0.24 - s * 0.22;
        p.rKneeX = 0.66;
        p.lShoulderZ = 0.48;
        p.lElbowX = -0.82;
        p.rShoulderX = -0.66;
        p.rShoulderZ = -0.32;
        p.rElbowX = -0.92;
        break;
      }

      case "run": {
        const phase = t * 14.5;
        const s = Math.sin(phase);
        const c = Math.cos(phase);
        p.pelvisY = 0.82 + Math.abs(c) * 0.065;
        p.torsoPitch = 0.32;
        p.torsoYaw = -s * 0.24;
        p.lHipX = -0.22 + s * 0.78;
        p.lKneeX = 0.35 + Math.max(0, -s) * 0.92;
        p.lAnkleX = -0.2;
        p.rHipX = -0.22 - s * 0.78;
        p.rKneeX = 0.35 + Math.max(0, s) * 0.92;
        p.rAnkleX = -0.2;
        p.lShoulderX = -0.35 - s * 0.68;
        p.lElbowX = -1.15;
        p.rShoulderX = -0.58 + s * 0.34;
        p.rElbowX = -1.05;
        break;
      }

      case "smashPrep": {
        // Overhead trophy pose: non-racket arm points high, racket cocked behind shoulder
        p.pelvisY = 0.82;
        p.pelvisYaw = -0.45;
        p.torsoPitch = -0.14;
        p.torsoYaw = -0.38;
        p.torsoRoll = -0.12;
        p.lShoulderX = -2.15;
        p.lShoulderZ = 0.25;
        p.lElbowX = -0.25;
        p.rShoulderX = -2.45;
        p.rShoulderY = -0.35;
        p.rShoulderZ = -0.55;
        p.rElbowX = -1.55;
        p.rWristX = -0.35;
        p.lHipX = -0.38;
        p.lKneeX = 0.68;
        p.rHipX = 0.14;
        p.rKneeX = 0.42;
        break;
      }

      case "jump": {
        // Explosive jump smash arc: rise + overhead whip + follow-through
        const arc = Math.sin(progress * Math.PI);
        const swing = THREE.MathUtils.smoothstep(progress, 0.22, 0.78);
        p.pelvisY = 0.92 + arc * 0.56;
        p.pelvisYaw = THREE.MathUtils.lerp(-0.55, 0.45, swing);
        p.torsoPitch = THREE.MathUtils.lerp(-0.22, 0.32, swing);
        p.torsoYaw = THREE.MathUtils.lerp(-0.42, 0.48, swing);
        p.lShoulderX = THREE.MathUtils.lerp(-2.2, -0.25, swing);
        p.lElbowX = -0.7;
        p.rShoulderX = THREE.MathUtils.lerp(-2.75, -0.45, swing);
        p.rShoulderZ = THREE.MathUtils.lerp(-0.45, 0.28, swing);
        p.rElbowX = THREE.MathUtils.lerp(-1.45, -0.25, swing);
        p.rWristX = THREE.MathUtils.lerp(-0.4, 0.72, swing);
        // Tucked airborne legs (scissor kick)
        p.lHipX = -0.45 * arc;
        p.lKneeX = 1.05 * arc;
        p.rHipX = 0.25 * arc;
        p.rKneeX = 0.95 * arc;
        break;
      }

      case "lunge": {
        // Deep badminton net/drop lunge: right leg extended forward, left leg trailing
        const depth = Math.sin(progress * Math.PI);
        p.pelvisY = 0.86 - depth * 0.32;
        p.torsoPitch = 0.22 + depth * 0.32;
        p.torsoYaw = 0.18 * depth;
        p.rHipX = -0.35 - depth * 0.78;
        p.rKneeX = 0.55 + depth * 0.65;
        p.rAnkleX = -0.25;
        p.lHipX = 0.22 + depth * 0.52;
        p.lKneeX = 0.28 + depth * 0.22;
        p.lAnkleX = 0.35;
        p.lShoulderX = 0.55 * depth;
        p.lShoulderZ = 0.65 * depth;
        p.lElbowX = -0.4;
        p.rShoulderX = -1.25 * depth - 0.3;
        p.rElbowX = -0.28;
        p.rWristX = THREE.MathUtils.lerp(-0.3, 0.55, progress);
        break;
      }

      case "forehandSwing": {
        // Full kinetic-chain forehand whip
        const whip = THREE.MathUtils.smoothstep(progress, 0.08, 0.72);
        p.pelvisY = 0.86;
        p.pelvisYaw = THREE.MathUtils.lerp(-0.48, 0.42, whip);
        p.torsoPitch = THREE.MathUtils.lerp(-0.08, 0.24, whip);
        p.torsoYaw = THREE.MathUtils.lerp(-0.45, 0.52, whip);
        p.lShoulderX = THREE.MathUtils.lerp(-1.2, 0.15, whip);
        p.lShoulderZ = 0.35;
        p.lElbowX = -0.85;
        p.rShoulderX = THREE.MathUtils.lerp(-2.35, -0.35, whip);
        p.rShoulderY = THREE.MathUtils.lerp(-0.3, 0.45, whip);
        p.rShoulderZ = THREE.MathUtils.lerp(-0.62, 0.35, whip);
        p.rElbowX = THREE.MathUtils.lerp(-1.35, -0.32, whip);
        p.rWristX = THREE.MathUtils.lerp(-0.45, 0.68, whip);
        p.lHipX = -0.35;
        p.lKneeX = 0.58;
        p.rHipX = -0.15;
        p.rKneeX = 0.42;
        break;
      }

      case "backhandSwing": {
        // Cross-body backhand drive/clear with sharp forearm supination
        const whip = THREE.MathUtils.smoothstep(progress, 0.1, 0.75);
        p.pelvisY = 0.82;
        p.pelvisYaw = THREE.MathUtils.lerp(0.55, -0.25, whip);
        p.torsoPitch = 0.24;
        p.torsoYaw = THREE.MathUtils.lerp(0.52, -0.38, whip);
        p.lShoulderX = 0.22;
        p.lShoulderZ = 0.52;
        p.lElbowX = -0.75;
        p.rShoulderX = THREE.MathUtils.lerp(-0.9, -1.35, whip);
        p.rShoulderY = THREE.MathUtils.lerp(0.85, -0.55, whip);
        p.rShoulderZ = THREE.MathUtils.lerp(0.55, -0.75, whip);
        p.rElbowX = THREE.MathUtils.lerp(-1.35, -0.2, whip);
        p.rWristX = THREE.MathUtils.lerp(0.45, -0.55, whip);
        p.rWristZ = THREE.MathUtils.lerp(0.4, -0.45, whip);
        p.lHipX = -0.25;
        p.lKneeX = 0.52;
        p.rHipX = -0.48;
        p.rKneeX = 0.78;
        break;
      }

      case "landRecover": {
        // Absorption crouch recovering smoothly back into athletic ready stance
        const dip = Math.sin(progress * Math.PI);
        p.pelvisY = 0.84 - dip * 0.11;
        p.torsoPitch = 0.22 + dip * 0.12;
        p.lHipX = -0.36 - dip * 0.18;
        p.lKneeX = 0.65 + dip * 0.28;
        p.rHipX = -0.36 - dip * 0.18;
        p.rKneeX = 0.65 + dip * 0.28;
        p.rShoulderX = -0.62;
        p.rElbowX = -0.95;
        p.lShoulderX = -0.45;
        p.lElbowX = -0.82;
        break;
      }
    }

    // Subtle speed-based lean modulation
    if (input.speed > 0.2 && state !== "jump" && state !== "lunge") {
      p.pelvisRoll += THREE.MathUtils.clamp(-input.localRight * 0.02, -0.1, 0.1);
    }

    return p;
  }

  private applyPoseToRig(
    rig: PlayerRig,
    input: AnimatorInput,
    deltaSeconds: number
  ): void {
    const p = this.pose;
    rig.pelvis.position.y = p.pelvisY;
    rig.pelvis.rotation.set(p.pelvisPitch, p.pelvisYaw, p.pelvisRoll);

    rig.torso.rotation.set(p.torsoPitch, p.torsoYaw, p.torsoRoll);

    rig.leftShoulder.rotation.set(p.lShoulderX, 0, p.lShoulderZ);
    rig.leftElbow.rotation.set(p.lElbowX, 0, 0);

    rig.rightShoulder.rotation.set(p.rShoulderX, p.rShoulderY, p.rShoulderZ);
    rig.rightElbow.rotation.set(p.rElbowX, 0, 0);
    rig.rightWrist.rotation.set(p.rWristX, 0, p.rWristZ);

    rig.leftHip.rotation.set(p.lHipX, 0, p.lHipZ);
    rig.leftKnee.rotation.set(p.lKneeX, 0, 0);
    rig.leftAnkle.rotation.set(p.lAnkleX, 0, 0);

    rig.rightHip.rotation.set(p.rHipX, 0, p.rHipZ);
    rig.rightKnee.rotation.set(p.rKneeX, 0, 0);
    rig.rightAnkle.rotation.set(p.rAnkleX, 0, 0);

    // Smooth head tracking toward the shuttlecock
    this.tempLocalShuttle.copy(input.shuttleWorldPos);
    rig.root.worldToLocal(this.tempLocalShuttle);
    const desiredHeadYaw = THREE.MathUtils.clamp(
      Math.atan2(this.tempLocalShuttle.x, Math.max(0.5, this.tempLocalShuttle.z)) * 0.45,
      -0.65,
      0.65
    );
    const desiredHeadPitch = THREE.MathUtils.clamp(
      -Math.atan2(this.tempLocalShuttle.y - 1.65, Math.max(1.2, Math.abs(this.tempLocalShuttle.z))) * 0.5,
      -0.55,
      0.35
    );
    rig.headGroup.rotation.y = THREE.MathUtils.damp(rig.headGroup.rotation.y, desiredHeadYaw, 8, deltaSeconds);
    rig.headGroup.rotation.x = THREE.MathUtils.damp(rig.headGroup.rotation.x, desiredHeadPitch, 8, deltaSeconds);
  }
}
