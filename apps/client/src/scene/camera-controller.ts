import * as THREE from "three";
import type { CameraMode, GameSettings } from "./types";

interface CameraPreset {
  basePos: THREE.Vector3;
  baseLookAt: THREE.Vector3;
  playerFollowX: number;
  playerFollowZ: number;
  shuttleBiasX: number;
  shuttleBiasY: number;
  shuttleBiasZ: number;
}

const CAMERA_PRESETS: Record<CameraMode, CameraPreset> = {
  dynamic: {
    basePos: new THREE.Vector3(0, 5.4, 11.4),
    baseLookAt: new THREE.Vector3(0, 1.35, -0.8),
    playerFollowX: 0.42,
    playerFollowZ: 0.28,
    shuttleBiasX: 0.22,
    shuttleBiasY: 0.20,
    shuttleBiasZ: 0.18
  },
  broadcast: {
    basePos: new THREE.Vector3(0, 8.6, 12.6),
    baseLookAt: new THREE.Vector3(0, 1.0, -0.2),
    playerFollowX: 0.14,
    playerFollowZ: 0.08,
    shuttleBiasX: 0.16,
    shuttleBiasY: 0.14,
    shuttleBiasZ: 0.10
  },
  close: {
    basePos: new THREE.Vector3(0, 3.6, 9.6),
    baseLookAt: new THREE.Vector3(0, 1.45, -1.6),
    playerFollowX: 0.62,
    playerFollowZ: 0.46,
    shuttleBiasX: 0.26,
    shuttleBiasY: 0.24,
    shuttleBiasZ: 0.20
  }
};

/**
 * Professional third-person badminton camera controller:
 * - Smooth damped follow of player & dynamic shuttlecock tracking
 * - Automatic subtle zoom/FOV adjustment during deep clears vs net play
 * - Hard floor/wall/player collision prevention (never clips)
 * - Subtle smash impact punch & instant smooth camera reset
 */
export class CameraController {
  private readonly currentPos = new THREE.Vector3(0, 5.4, 11.4);
  private readonly currentLookAt = new THREE.Vector3(0, 1.35, -0.8);
  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredLookAt = new THREE.Vector3();
  private shakeIntensity = 0;

  constructor(private readonly camera: THREE.PerspectiveCamera) {
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLookAt);
  }

  triggerImpactShake(intensity: number): void {
    this.shakeIntensity = Math.min(0.22, Math.max(this.shakeIntensity, intensity));
  }

  reset(mode: CameraMode, baseFov: number, sideSign: 1 | -1 = 1): void {
    const preset = CAMERA_PRESETS[mode];
    this.currentPos.set(preset.basePos.x, preset.basePos.y, preset.basePos.z * sideSign);
    this.currentLookAt.set(
      preset.baseLookAt.x,
      preset.baseLookAt.y,
      preset.baseLookAt.z * sideSign
    );
    this.camera.fov = baseFov;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLookAt);
  }

  update(
    playerPos: THREE.Vector3,
    shuttlePos: THREE.Vector3,
    isShuttleActive: boolean,
    settings: GameSettings,
    deltaSeconds: number,
    sideSign: 1 | -1 = 1
  ): void {
    const preset = CAMERA_PRESETS[settings.cameraMode];
    const track = settings.cameraTracking;

    // 1. Compute desired camera position following player + subtle shuttle framing
    const shuttleX = isShuttleActive ? shuttlePos.x : 0;
    const shuttleY = isShuttleActive ? shuttlePos.y : 1.5;
    const shuttleZ = isShuttleActive ? shuttlePos.z : 0;

    // Dynamic depth pull-back when shuttle is high or deep on player's side
    const highLiftPull = THREE.MathUtils.clamp((shuttleY - 2.6) * 0.25, 0, 1.35);
    const playerDepthOffset = (playerPos.z - 4.6 * sideSign) * preset.playerFollowZ;

    this.desiredPos.set(
      playerPos.x * preset.playerFollowX + shuttleX * preset.shuttleBiasX * track,
      preset.basePos.y + highLiftPull * 0.45,
      preset.basePos.z * sideSign + playerDepthOffset + highLiftPull * sideSign
    );

    // 2. Hard arena & player clearance clamp (prevent clipping through floor, walls, ceiling, or player)
    this.desiredPos.x = THREE.MathUtils.clamp(this.desiredPos.x, -11.5, 11.5);
    this.desiredPos.y = THREE.MathUtils.clamp(this.desiredPos.y, 2.2, 9.8);
    if (sideSign === 1) {
      this.desiredPos.z = THREE.MathUtils.clamp(
        this.desiredPos.z,
        Math.max(playerPos.z + 2.9, 6.2),
        15.2
      );
    } else {
      this.desiredPos.z = THREE.MathUtils.clamp(
        this.desiredPos.z,
        -15.2,
        Math.min(playerPos.z - 2.9, -6.2)
      );
    }

    // 3. Compute desired look target keeping both player & shuttle visible
    this.desiredLookAt.set(
      playerPos.x * 0.28 + shuttleX * 0.42 * track,
      THREE.MathUtils.clamp(
        preset.baseLookAt.y + (shuttleY - 1.5) * preset.shuttleBiasY * track,
        0.85,
        2.85
      ),
      preset.baseLookAt.z * sideSign + shuttleZ * preset.shuttleBiasZ * track
    );

    // 4. Smooth exponential damping
    const dampSpeed = 5.5;
    this.currentPos.x = THREE.MathUtils.damp(this.currentPos.x, this.desiredPos.x, dampSpeed, deltaSeconds);
    this.currentPos.y = THREE.MathUtils.damp(this.currentPos.y, this.desiredPos.y, dampSpeed, deltaSeconds);
    this.currentPos.z = THREE.MathUtils.damp(this.currentPos.z, this.desiredPos.z, dampSpeed, deltaSeconds);

    this.currentLookAt.x = THREE.MathUtils.damp(this.currentLookAt.x, this.desiredLookAt.x, dampSpeed + 1, deltaSeconds);
    this.currentLookAt.y = THREE.MathUtils.damp(this.currentLookAt.y, this.desiredLookAt.y, dampSpeed + 1, deltaSeconds);
    this.currentLookAt.z = THREE.MathUtils.damp(this.currentLookAt.z, this.desiredLookAt.z, dampSpeed + 1, deltaSeconds);

    // 5. Dynamic FOV breathing (slight widen on high clears to keep court + shuttle framed)
    const targetFov = THREE.MathUtils.clamp(
      settings.cameraFov + highLiftPull * 3.2,
      36,
      58
    );
    if (Math.abs(this.camera.fov - targetFov) > 0.02) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 4.5, deltaSeconds);
      this.camera.updateProjectionMatrix();
    }

    // 6. Apply micro-shake if active
    this.camera.position.copy(this.currentPos);
    if (this.shakeIntensity > 0.002) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity;
      this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 18, deltaSeconds);
    }

    this.camera.lookAt(this.currentLookAt);
  }
}
