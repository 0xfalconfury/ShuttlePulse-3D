import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import type { ShotType } from "@shuttlepulse/shared";
import type { MaterialLibrary } from "./material-library";
import { createBadmintonRacket, type RacketBuildResult } from "./racket-builder";

export interface HumanAvatarAnimationInput {
  localForward: number;
  localRight: number;
  speed: number;
  verticalVelocity: number;
  jumpHeight: number;
  isGrounded: boolean;
  isSprinting: boolean;
  isLunging: boolean;
  isRallyActive: boolean;
  shuttleWorldPos: THREE.Vector3;
  shuttleComingTowardMe: boolean;
  shuttleDistance: number;
}

interface MixamoBones {
  hips: THREE.Bone | null;
  spine: THREE.Bone | null;
  spine1: THREE.Bone | null;
  spine2: THREE.Bone | null;
  neck: THREE.Bone | null;
  head: THREE.Bone | null;
  leftShoulder: THREE.Bone | null;
  leftArm: THREE.Bone | null;
  leftForeArm: THREE.Bone | null;
  rightShoulder: THREE.Bone | null;
  rightArm: THREE.Bone | null;
  rightForeArm: THREE.Bone | null;
  rightHand: THREE.Bone | null;
  leftUpLeg: THREE.Bone | null;
  leftLeg: THREE.Bone | null;
  rightUpLeg: THREE.Bone | null;
  rightLeg: THREE.Bone | null;
}

export interface HumanAvatarInstance {
  root: THREE.Group;
  modelRoot: THREE.Object3D;
  racket: RacketBuildResult;
  triggerShot: (shot: ShotType, isBackhand: boolean, isLongReach: boolean) => void;
  update: (input: HumanAvatarAnimationInput, deltaSeconds: number) => void;
  getRacketHeadWorldPosition: (out: THREE.Vector3) => THREE.Vector3;
  dispose: () => void;
}

interface LoadedAvatarBundle {
  characterScene: THREE.Group;
  clips: {
    idle: THREE.AnimationClip | null;
    walk: THREE.AnimationClip | null;
    run: THREE.AnimationClip | null;
  };
}

let cachedBundlePromise: Promise<LoadedAvatarBundle> | null = null;

/**
 * Retargets a Mixamo AnimationClip from a source character skeleton (Xbot) onto
 * a target character skeleton (Michelle) using exact per-bone world-space
 * quaternion retargeting:
 *   q_target(t) = (W_targetParent^-1 * W_sourceParent) * q_source(t) * (W_sourceBone^-1 * W_targetBone)
 * This handles arbitrary bind-pose / rest-rotation differences (e.g. 90deg Hips,
 * 176deg UpLeg, 131deg Shoulder, 50deg Foot) so every limb moves identically in
 * character space without distorting proportions or root height.
 */
function retargetRotationClip(
  sourceClip: THREE.AnimationClip,
  name: string,
  sourceRoot: THREE.Object3D,
  targetRoot: THREE.Object3D
): THREE.AnimationClip {
  sourceRoot.updateMatrixWorld(true);
  targetRoot.updateMatrixWorld(true);

  const sourceBones = new Map<string, THREE.Object3D>();
  sourceRoot.traverse((obj) => {
    if (obj.name) sourceBones.set(obj.name, obj);
  });

  const targetBones = new Map<string, THREE.Object3D>();
  targetRoot.traverse((obj) => {
    if (obj.name) targetBones.set(obj.name, obj);
  });

  const wSourceParent = new THREE.Quaternion();
  const wTargetParent = new THREE.Quaternion();
  const wSourceBone = new THREE.Quaternion();
  const wTargetBone = new THREE.Quaternion();
  const preQuat = new THREE.Quaternion();
  const postQuat = new THREE.Quaternion();
  const keyQuat = new THREE.Quaternion();
  const outQuat = new THREE.Quaternion();

  const tracks: THREE.KeyframeTrack[] = [];

  for (const track of sourceClip.tracks) {
    if (!track.name.endsWith(".quaternion")) continue;
    const boneName = track.name.slice(0, -".quaternion".length);
    const srcBone = sourceBones.get(boneName);
    const tgtBone = targetBones.get(boneName);
    if (!srcBone || !tgtBone) continue;

    srcBone.getWorldQuaternion(wSourceBone);
    tgtBone.getWorldQuaternion(wTargetBone);

    if (srcBone.parent) {
      srcBone.parent.getWorldQuaternion(wSourceParent);
    } else {
      wSourceParent.identity();
    }
    if (tgtBone.parent) {
      tgtBone.parent.getWorldQuaternion(wTargetParent);
    } else {
      wTargetParent.identity();
    }

    // preQuat = inv(W_targetParent) * W_sourceParent
    preQuat.copy(wTargetParent).invert().multiply(wSourceParent);
    // postQuat = inv(W_sourceBone) * W_targetBone
    postQuat.copy(wSourceBone).invert().multiply(wTargetBone);

    const cloned = track.clone();
    const values = cloned.values;
    for (let i = 0; i < values.length; i += 4) {
      keyQuat.set(values[i] ?? 0, values[i + 1] ?? 0, values[i + 2] ?? 0, values[i + 3] ?? 1);
      outQuat.copy(preQuat).multiply(keyQuat).multiply(postQuat).normalize();
      values[i] = outQuat.x;
      values[i + 1] = outQuat.y;
      values[i + 2] = outQuat.z;
      values[i + 3] = outQuat.w;
    }
    tracks.push(cloned);
  }

  return new THREE.AnimationClip(name, sourceClip.duration, tracks);
}

function loadGltf(loader: GLTFLoader, url: string): Promise<GLTF> {
  return new Promise((resolve, reject) => {
    loader.load(url, resolve, undefined, reject);
  });
}

export function loadHumanAvatarBundle(): Promise<LoadedAvatarBundle> {
  if (!cachedBundlePromise) {
    const loader = new GLTFLoader();
    cachedBundlePromise = Promise.all([
      loadGltf(loader, "/models/Michelle.glb"),
      loadGltf(loader, "/models/Xbot.glb")
    ]).then(([characterGltf, animSourceGltf]) => {
      const findClip = (clipName: string) =>
        animSourceGltf.animations.find((c) => c.name.toLowerCase() === clipName.toLowerCase()) ?? null;

      const idleSrc = findClip("idle");
      const walkSrc = findClip("walk");
      const runSrc = findClip("run");

      return {
        characterScene: characterGltf.scene,
        clips: {
          idle: idleSrc
            ? retargetRotationClip(idleSrc, "idle", animSourceGltf.scene, characterGltf.scene)
            : null,
          walk: walkSrc
            ? retargetRotationClip(walkSrc, "walk", animSourceGltf.scene, characterGltf.scene)
            : null,
          run: runSrc
            ? retargetRotationClip(runSrc, "run", animSourceGltf.scene, characterGltf.scene)
            : null
        }
      };
    });
  }
  return cachedBundlePromise;
}

function findBone(root: THREE.Object3D, suffix: string): THREE.Bone | null {
  let found: THREE.Bone | null = null;
  const target = suffix.toLowerCase();
  root.traverse((obj) => {
    if (found) return;
    if ((obj as THREE.Bone).isBone) {
      const name = obj.name.toLowerCase();
      if (name === `mixamorig:${target}` || name === `mixamorig${target}` || name.endsWith(target)) {
        found = obj as THREE.Bone;
      }
    }
  });
  return found;
}

type ActionKind = "none" | "forehand" | "backhand" | "smash" | "lunge" | "recover";

const TEMP_EULER = new THREE.Euler(0, 0, 0, "XYZ");
const TEMP_QUAT = new THREE.Quaternion();
const TEMP_LOCAL_OFFSET = new THREE.Quaternion();
const TEMP_LOCAL_SHUTTLE = new THREE.Vector3();

/**
 * Applies an additive character-space Euler rotation (pitch X, yaw Y, roll Z)
 * onto a bone regardless of its internal bind-pose axis orientation:
 *   q_local <- q_local * inv(W_boneRest) * R_char * W_boneRest
 */
function applyCharSpaceOffset(
  bone: THREE.Bone | null,
  restWorldMap: Map<THREE.Bone, { rest: THREE.Quaternion; invRest: THREE.Quaternion }>,
  rx: number,
  ry: number,
  rz: number
): void {
  if (!bone) return;
  if (Math.abs(rx) < 1e-4 && Math.abs(ry) < 1e-4 && Math.abs(rz) < 1e-4) return;
  const entry = restWorldMap.get(bone);
  TEMP_EULER.set(rx, ry, rz, "XYZ");
  TEMP_QUAT.setFromEuler(TEMP_EULER);
  if (entry) {
    TEMP_LOCAL_OFFSET.copy(entry.invRest).multiply(TEMP_QUAT).multiply(entry.rest);
    bone.quaternion.multiply(TEMP_LOCAL_OFFSET);
  } else {
    bone.quaternion.multiply(TEMP_QUAT);
  }
}

/**
 * Creates a fully rigged, skinned 3D human badminton player using the Mixamo
 * GLB character, with real skeletal locomotion blending + layered procedural
 * badminton swings, jump-smashes, lunges, head-tracking, and hand-mounted racket.
 */
export function createHumanAvatar(
  bundle: LoadedAvatarBundle,
  materials: MaterialLibrary,
  variant: "home" | "away"
): HumanAvatarInstance {
  const root = new THREE.Group();
  root.name = variant === "home" ? "HomeHumanAvatar" : "AwayHumanAvatar";

  const clonedModel = SkeletonUtils.clone(bundle.characterScene);
  const ownedGeometries: THREE.BufferGeometry[] = [];
  const ownedMaterials: THREE.Material[] = [];

  // Normalize character height to ~1.76m athletic stature and plant feet at y=0
  clonedModel.updateMatrixWorld(true);
  const bbox = new THREE.Box3().setFromObject(clonedModel);
  const rawHeight = bbox.max.y - bbox.min.y;
  const targetHeight = variant === "home" ? 1.76 : 1.74;
  if (rawHeight > 0.1) {
    const scaleFactor = targetHeight / rawHeight;
    clonedModel.scale.multiplyScalar(scaleFactor);
    clonedModel.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(clonedModel);
    clonedModel.position.y -= scaledBox.min.y;
  }

  // Configure PBR shadows & subtle Home vs Away team color grading
  const tintColor = new THREE.Color(variant === "home" ? 0xf2f7ff : 0xffe4dc);
  clonedModel.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false; // Skinned meshes deform outside bind-pose bounds
      if (mesh.material) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const clonedMats = mats.map((m) => {
          const copy = m.clone();
          if ("color" in copy && copy.color instanceof THREE.Color) {
            copy.color.multiply(tintColor);
          }
          if ("roughness" in copy && typeof copy.roughness === "number") {
            copy.roughness = Math.max(0.45, Math.min(0.88, copy.roughness));
          }
          ownedMaterials.push(copy);
          return copy;
        });
        if (Array.isArray(mesh.material)) {
          mesh.material = clonedMats;
        } else if (clonedMats[0]) {
          mesh.material = clonedMats[0];
        }
      }
    }
  });

  root.add(clonedModel);

  // Locate Mixamo skeleton bones
  const bones: MixamoBones = {
    hips: findBone(clonedModel, "hips"),
    spine: findBone(clonedModel, "spine"),
    spine1: findBone(clonedModel, "spine1"),
    spine2: findBone(clonedModel, "spine2"),
    neck: findBone(clonedModel, "neck"),
    head: findBone(clonedModel, "head"),
    leftShoulder: findBone(clonedModel, "leftshoulder"),
    leftArm: findBone(clonedModel, "leftarm"),
    leftForeArm: findBone(clonedModel, "leftforearm"),
    rightShoulder: findBone(clonedModel, "rightshoulder"),
    rightArm: findBone(clonedModel, "rightarm"),
    rightForeArm: findBone(clonedModel, "rightforearm"),
    rightHand: findBone(clonedModel, "righthand"),
    leftUpLeg: findBone(clonedModel, "leftupleg"),
    leftLeg: findBone(clonedModel, "leftleg"),
    rightUpLeg: findBone(clonedModel, "rightupleg"),
    rightLeg: findBone(clonedModel, "rightleg")
  };

  // Capture each bone's rest-pose world quaternion (relative to identity root)
  // and local rest quaternion so additive & override poses always rotate cleanly
  // in character space without fighting locomotion arm tracks.
  root.updateMatrixWorld(true);
  const restWorldMap = new Map<
    THREE.Bone,
    { rest: THREE.Quaternion; invRest: THREE.Quaternion; localRest: THREE.Quaternion }
  >();
  for (const b of Object.values(bones)) {
    if (b) {
      const rest = new THREE.Quaternion();
      b.getWorldQuaternion(rest);
      restWorldMap.set(b, {
        rest,
        invRest: rest.clone().invert(),
        localRest: b.quaternion.clone()
      });
    }
  }

  // Subtle team accent accessories (athletic wristbands + headband) so Home & Away are instantly readable
  const accentMat = variant === "home" ? materials.homePlayer.accent : materials.awayPlayer.accent;

  if (bones.rightForeArm) {
    const wristBandGeom = new THREE.CylinderGeometry(3.8, 3.6, 5.2, 12);
    ownedGeometries.push(wristBandGeom);
    const band = new THREE.Mesh(wristBandGeom, accentMat);
    band.position.set(0, 20, 0);
    bones.rightForeArm.add(band);
  }
  if (bones.head) {
    const headBandGeom = new THREE.TorusGeometry(9.4, 1.15, 8, 22);
    ownedGeometries.push(headBandGeom);
    const headBand = new THREE.Mesh(headBandGeom, accentMat);
    headBand.rotation.x = Math.PI / 2 + 0.14;
    headBand.position.set(0, 12.2, 0.8);
    bones.head.add(headBand);
  }

  // Attach our isometric badminton racket directly to the right hand bone!
  // Note: Mixamo skeleton is in centimeters (parent Armature/Character has scale 0.01),
  // so objects parented under a bone are scaled up by 100 to match world meters.
  const appearance = variant === "home" ? materials.homePlayer : materials.awayPlayer;
  const racket = createBadmintonRacket(materials, appearance);
  const racketMount = new THREE.Group();
  racketMount.name = "RacketHandMount";
  racketMount.scale.setScalar(100);
  racketMount.position.set(0, 7.5, 2.2);
  racketMount.rotation.set(Math.PI * 0.42, 0.18, -0.25);
  racketMount.add(racket.group);

  if (bones.rightHand) {
    bones.rightHand.add(racketMount);
  } else {
    root.add(racket.group);
  }

  // Subtle tournament footing ring at floor level (y=0.012) to ground the player visually
  const ringGeom = new THREE.RingGeometry(0.34, 0.41, 32);
  ringGeom.rotateX(-Math.PI / 2);
  ownedGeometries.push(ringGeom);
  const ringMat = new THREE.MeshBasicMaterial({
    color: variant === "home" ? 0x84cc16 : 0xf43f5e,
    transparent: true,
    opacity: 0.34,
    depthWrite: false
  });
  ownedMaterials.push(ringMat);
  const footRing = new THREE.Mesh(ringGeom, ringMat);
  footRing.position.y = 0.012;
  root.add(footRing);

  // Setup skeletal AnimationMixer with smooth locomotion cross-fading
  const mixer = new THREE.AnimationMixer(clonedModel);
  const idleAction = bundle.clips.idle ? mixer.clipAction(bundle.clips.idle) : null;
  const walkAction = bundle.clips.walk ? mixer.clipAction(bundle.clips.walk) : null;
  const runAction = bundle.clips.run ? mixer.clipAction(bundle.clips.run) : null;

  idleAction?.play();
  walkAction?.play();
  runAction?.play();

  if (idleAction) idleAction.setEffectiveWeight(1);
  if (walkAction) walkAction.setEffectiveWeight(0);
  if (runAction) runAction.setEffectiveWeight(0);

  let idleWeight = 1;
  let walkWeight = 0;
  let runWeight = 0;

  // Layered badminton action state
  let actionKind: ActionKind = "none";
  let actionTimer = 0;
  let actionDuration = 0;
  let queuedRecover = false;

  // Smoothed procedural bone offset channels (character-space radians)
  // Note: From T-pose, RightArm extends along -X (character right):
  //   rArmZ < 0 raises arm UP overhead; rArmZ > 0 lowers arm toward hip.
  //   rArmY > 0 swings arm FORWARD (+Z); rArmY < 0 pulls arm BACKWARD (-Z).
  const smooth = {
    spinePitch: 0.1,
    spineYaw: -0.08,
    rArmX: 0,
    rArmY: 0.72,
    rArmZ: 0.65,
    rForeX: 0,
    rForeY: 0.85,
    rForeZ: -0.65,
    rHandX: 0,
    racketWhip: 0,
    lArmX: 0,
    lArmY: -0.45,
    lArmZ: -0.65,
    headYaw: 0,
    headPitch: 0,
    airTuck: 0,
    lungeBend: 0
  };

  function triggerShot(shot: ShotType, isBackhand: boolean, isLongReach: boolean): void {
    if (shot === "smash" || shot === "clear") {
      actionKind = "smash";
      actionDuration = 0.46;
    } else if (isLongReach || shot === "netLift") {
      actionKind = "lunge";
      actionDuration = 0.44;
    } else if (isBackhand) {
      actionKind = "backhand";
      actionDuration = 0.42;
    } else {
      actionKind = "forehand";
      actionDuration = 0.42;
    }
    actionTimer = actionDuration;
    queuedRecover = true;
  }

  function update(input: HumanAvatarAnimationInput, deltaSeconds: number): void {
    // 1. Update foot ring so it stays on floor even when the player physically jumps!
    footRing.position.y = Math.max(0.012, 0.012 - input.jumpHeight);
    const jumpScale = Math.max(0.6, 1 - input.jumpHeight * 0.28);
    footRing.scale.setScalar(jumpScale);
    ringMat.opacity = input.isGrounded ? 0.32 : 0.18;

    // 2. Blend real Mixamo locomotion clips (idle / walk / run) based on physical velocity
    let targetIdle = 1;
    let targetWalk = 0;
    let targetRun = 0;

    if (!input.isGrounded) {
      targetIdle = 0.65;
      targetWalk = 0.35;
      targetRun = 0;
    } else if (input.speed > 4.6 && input.isSprinting) {
      targetIdle = 0;
      targetWalk = 0.15;
      targetRun = 0.85;
    } else if (input.speed > 0.35) {
      const t = THREE.MathUtils.clamp((input.speed - 0.35) / 4.2, 0, 1);
      targetIdle = 1 - t;
      targetWalk = t;
      targetRun = 0;
    }

    idleWeight = THREE.MathUtils.damp(idleWeight, targetIdle, 10, deltaSeconds);
    walkWeight = THREE.MathUtils.damp(walkWeight, targetWalk, 10, deltaSeconds);
    runWeight = THREE.MathUtils.damp(runWeight, targetRun, 10, deltaSeconds);

    const totalW = idleWeight + walkWeight + runWeight || 1;
    if (idleAction) idleAction.setEffectiveWeight(idleWeight / totalW);
    if (walkAction) {
      walkAction.setEffectiveWeight(walkWeight / totalW);
      walkAction.setEffectiveTimeScale(THREE.MathUtils.clamp(input.speed / 2.6, 0.65, 1.85));
    }
    if (runAction) {
      runAction.setEffectiveWeight(runWeight / totalW);
      runAction.setEffectiveTimeScale(THREE.MathUtils.clamp(input.speed / 5.4, 0.85, 1.5));
    }

    mixer.update(deltaSeconds);

    // 3. Advance timed badminton swing/lunge actions
    if (actionKind !== "none") {
      actionTimer -= deltaSeconds;
      if (actionTimer <= 0) {
        if (queuedRecover) {
          actionKind = "recover";
          actionDuration = 0.2;
          actionTimer = 0.2;
          queuedRecover = false;
        } else {
          actionKind = "none";
        }
      }
    }

    const progress =
      actionDuration > 0 ? 1 - Math.max(0, actionTimer / actionDuration) : 0;

    // 4. Compute target upper-body badminton pose in character space
    // Ready guard: racket held up in front of chest, elbow bent, ready to strike
    let tSpinePitch = input.isRallyActive ? 0.14 : 0.03;
    let tSpineYaw = -0.14;
    let tRArmX = 0;
    let tRArmY = 0.72;
    let tRArmZ = 0.62;
    let tRForeX = 0;
    let tRForeY = 0.85;
    let tRForeZ = -0.78;
    let tRHandX = 0;
    let tRacketWhip = 0;
    let tLArmX = 0;
    let tLArmY = -0.35;
    let tLArmZ = -0.72;
    let tAirTuck = input.isGrounded ? 0 : THREE.MathUtils.clamp(input.jumpHeight * 0.9, 0, 0.75);
    let tLungeBend = input.isLunging ? 0.55 : 0;

    // Anticipation stances when rally is active
    if (actionKind === "none" && input.isRallyActive) {
      if (
        input.shuttleComingTowardMe &&
        input.shuttleDistance < 3.8 &&
        input.shuttleWorldPos.y > 2.25
      ) {
        // Overhead smash/clear preparation: racket cocked high behind head
        tSpinePitch = -0.14;
        tSpineYaw = -0.52;
        tRArmY = -0.35;
        tRArmZ = -1.25;
        tRForeY = 0.3;
        tRForeZ = -0.85;
        tRacketWhip = -0.45;
        tLArmY = -0.75;
        tLArmZ = 0.45;
      } else if (
        input.shuttleComingTowardMe &&
        input.shuttleDistance < 4.5 &&
        input.shuttleWorldPos.y < 1.8
      ) {
        // Low defensive ready crouch: racket out in front
        tSpinePitch = 0.26;
        tSpineYaw = 0;
        tRArmY = 1.05;
        tRArmZ = 0.78;
        tRForeY = 0.55;
        tRForeZ = -0.45;
      }
    } else if (actionKind === "smash") {
      // 3-phase explosive overhead whip:
      // 0..0.28: high cock-back behind shoulder
      // 0.28..0.68: rapid overhead strike down across body + wrist snap
      // 0.68..1.0: cross-body follow-through
      if (progress < 0.28) {
        const w = progress / 0.28;
        tSpinePitch = -0.22 * w;
        tSpineYaw = -0.65 * w;
        tRArmY = -0.48 * w;
        tRArmZ = -1.38 * w;
        tRForeY = 0.25;
        tRForeZ = -1.15 * w;
        tRacketWhip = -0.75 * w;
        tLArmY = -0.85 * w;
        tLArmZ = 0.65 * w;
      } else {
        const s = THREE.MathUtils.smoothstep((progress - 0.28) / 0.42, 0, 1);
        tSpinePitch = THREE.MathUtils.lerp(-0.22, 0.36, s);
        tSpineYaw = THREE.MathUtils.lerp(-0.65, 0.68, s);
        tRArmY = THREE.MathUtils.lerp(-0.48, 1.55, s);
        tRArmZ = THREE.MathUtils.lerp(-1.38, 0.85, s);
        tRForeY = THREE.MathUtils.lerp(0.25, 0.65, s);
        tRForeZ = THREE.MathUtils.lerp(-1.15, -0.15, s);
        tRacketWhip = THREE.MathUtils.lerp(-0.75, 0.95, s);
        tLArmY = THREE.MathUtils.lerp(-0.85, 0.35, s);
        tLArmZ = THREE.MathUtils.lerp(0.65, -0.95, s);
      }
      tAirTuck = Math.max(tAirTuck, Math.sin(progress * Math.PI) * 0.55);
    } else if (actionKind === "forehand") {
      // Wide forehand drive / drop sweep: pull right-back -> whip across front -> follow-through
      if (progress < 0.26) {
        const w = progress / 0.26;
        tSpinePitch = 0.12;
        tSpineYaw = -0.62 * w;
        tRArmY = THREE.MathUtils.lerp(0.4, -0.85, w);
        tRArmZ = THREE.MathUtils.lerp(0.5, 0.22, w);
        tRForeY = 0.35;
        tRForeZ = -0.35;
        tRacketWhip = -0.65 * w;
      } else {
        const s = THREE.MathUtils.smoothstep((progress - 0.26) / 0.44, 0, 1);
        tSpinePitch = 0.18;
        tSpineYaw = THREE.MathUtils.lerp(-0.62, 0.72, s);
        tRArmY = THREE.MathUtils.lerp(-0.85, 1.72, s);
        tRArmZ = THREE.MathUtils.lerp(0.22, -0.32, s);
        tRForeY = THREE.MathUtils.lerp(0.35, 1.05, s);
        tRForeZ = THREE.MathUtils.lerp(-0.35, -0.65, s);
        tRacketWhip = THREE.MathUtils.lerp(-0.65, 0.85, s);
      }
    } else if (actionKind === "backhand") {
      // Cross-body backhand flick: tuck across chest -> snap outward to right
      if (progress < 0.26) {
        const w = progress / 0.26;
        tSpinePitch = 0.2;
        tSpineYaw = 0.65 * w;
        tRArmY = THREE.MathUtils.lerp(0.8, 1.85, w);
        tRArmZ = 0.42;
        tRForeY = 1.25;
        tRForeZ = -0.45;
        tRacketWhip = 0.65 * w;
      } else {
        const s = THREE.MathUtils.smoothstep((progress - 0.26) / 0.44, 0, 1);
        tSpinePitch = 0.14;
        tSpineYaw = THREE.MathUtils.lerp(0.65, -0.48, s);
        tRArmY = THREE.MathUtils.lerp(1.85, -0.25, s);
        tRArmZ = THREE.MathUtils.lerp(0.42, -0.45, s);
        tRForeY = THREE.MathUtils.lerp(1.25, 0.15, s);
        tRForeZ = THREE.MathUtils.lerp(-0.45, -0.2, s);
        tRacketWhip = THREE.MathUtils.lerp(0.65, -0.85, s);
      }
    } else if (actionKind === "lunge") {
      // Deep underhand net lift / lunge scoop
      const reach = Math.sin(progress * Math.PI);
      const lift = THREE.MathUtils.smoothstep((progress - 0.25) / 0.5, 0, 1);
      tSpinePitch = 0.42 * reach;
      tSpineYaw = 0.25 * reach;
      tRArmY = THREE.MathUtils.lerp(0.95, 1.45, reach);
      tRArmZ = THREE.MathUtils.lerp(0.85, -0.75, lift);
      tRForeY = 0.35;
      tRForeZ = THREE.MathUtils.lerp(-0.15, -0.85, lift);
      tRacketWhip = THREE.MathUtils.lerp(0.45, -0.8, lift);
      tLArmY = -0.65 * reach;
      tLArmZ = 0.35 * reach;
      tLungeBend = Math.max(tLungeBend, reach * 0.68);
    }

    // 5. Head tracking toward shuttlecock in player-local space
    TEMP_LOCAL_SHUTTLE.copy(input.shuttleWorldPos);
    root.worldToLocal(TEMP_LOCAL_SHUTTLE);
    const desiredHeadYaw = THREE.MathUtils.clamp(
      Math.atan2(TEMP_LOCAL_SHUTTLE.x, Math.max(0.5, TEMP_LOCAL_SHUTTLE.z)) * 0.55,
      -0.65,
      0.65
    );
    const horizDist = Math.max(0.8, Math.hypot(TEMP_LOCAL_SHUTTLE.x, TEMP_LOCAL_SHUTTLE.z));
    const desiredHeadPitch = THREE.MathUtils.clamp(
      -Math.atan2(TEMP_LOCAL_SHUTTLE.y - 1.65, horizDist) * 0.55,
      -0.55,
      0.35
    );

    const isSwinging =
      actionKind === "smash" ||
      actionKind === "forehand" ||
      actionKind === "backhand" ||
      actionKind === "lunge";
    const blend = isSwinging ? 38 : 12;

    smooth.spinePitch = THREE.MathUtils.damp(smooth.spinePitch, tSpinePitch, blend, deltaSeconds);
    smooth.spineYaw = THREE.MathUtils.damp(smooth.spineYaw, tSpineYaw, blend, deltaSeconds);
    smooth.rArmX = THREE.MathUtils.damp(smooth.rArmX, tRArmX, blend, deltaSeconds);
    smooth.rArmY = THREE.MathUtils.damp(smooth.rArmY, tRArmY, blend, deltaSeconds);
    smooth.rArmZ = THREE.MathUtils.damp(smooth.rArmZ, tRArmZ, blend, deltaSeconds);
    smooth.rForeX = THREE.MathUtils.damp(smooth.rForeX, tRForeX, blend, deltaSeconds);
    smooth.rForeY = THREE.MathUtils.damp(smooth.rForeY, tRForeY, blend, deltaSeconds);
    smooth.rForeZ = THREE.MathUtils.damp(smooth.rForeZ, tRForeZ, blend, deltaSeconds);
    smooth.rHandX = THREE.MathUtils.damp(smooth.rHandX, tRHandX, blend, deltaSeconds);
    smooth.racketWhip = THREE.MathUtils.damp(smooth.racketWhip, tRacketWhip, blend, deltaSeconds);
    smooth.lArmX = THREE.MathUtils.damp(smooth.lArmX, tLArmX, blend, deltaSeconds);
    smooth.lArmY = THREE.MathUtils.damp(smooth.lArmY, tLArmY, blend, deltaSeconds);
    smooth.lArmZ = THREE.MathUtils.damp(smooth.lArmZ, tLArmZ, blend, deltaSeconds);
    smooth.headYaw = THREE.MathUtils.damp(smooth.headYaw, desiredHeadYaw, 10, deltaSeconds);
    smooth.headPitch = THREE.MathUtils.damp(smooth.headPitch, desiredHeadPitch, 10, deltaSeconds);
    smooth.airTuck = THREE.MathUtils.damp(smooth.airTuck, tAirTuck, 14, deltaSeconds);
    smooth.lungeBend = THREE.MathUtils.damp(smooth.lungeBend, tLungeBend, 14, deltaSeconds);

    // 6. Apply spine twist & lean on top of Mixamo locomotion
    applyCharSpaceOffset(bones.spine, restWorldMap, smooth.spinePitch * 0.45, smooth.spineYaw * 0.4, 0);
    applyCharSpaceOffset(bones.spine1, restWorldMap, smooth.spinePitch * 0.35, smooth.spineYaw * 0.35, 0);
    applyCharSpaceOffset(bones.spine2, restWorldMap, smooth.spinePitch * 0.25, smooth.spineYaw * 0.25, 0);

    // Reset racket arm bones to clean T-pose rest before applying badminton guard/swing
    // so idle/walk/run arm tracks never dampen or fight the racket shot animation!
    for (const armBone of [bones.rightArm, bones.rightForeArm, bones.rightHand]) {
      if (armBone) {
        const entry = restWorldMap.get(armBone);
        if (entry) armBone.quaternion.copy(entry.localRest);
      }
    }
    applyCharSpaceOffset(bones.rightArm, restWorldMap, smooth.rArmX, smooth.rArmY, smooth.rArmZ);
    applyCharSpaceOffset(bones.rightForeArm, restWorldMap, smooth.rForeX, smooth.rForeY, smooth.rForeZ);
    applyCharSpaceOffset(bones.rightHand, restWorldMap, smooth.rHandX, 0, 0);

    // Crisp wrist-snap rotation directly on the hand-mounted racket
    racketMount.rotation.set(Math.PI * 0.42 + smooth.racketWhip, 0.18, -0.25);

    // Counter-balance left arm during swings/prep
    if (bones.leftArm) {
      const lEntry = restWorldMap.get(bones.leftArm);
      if (lEntry && isSwinging) {
        bones.leftArm.quaternion.copy(lEntry.localRest);
        applyCharSpaceOffset(bones.leftArm, restWorldMap, smooth.lArmX, smooth.lArmY, smooth.lArmZ);
      }
    }

    applyCharSpaceOffset(bones.head, restWorldMap, smooth.headPitch, smooth.headYaw, 0);

    // Airborne knee tuck & explosive lunge leg posture
    if (smooth.airTuck > 0.01) {
      applyCharSpaceOffset(bones.leftUpLeg, restWorldMap, -smooth.airTuck * 0.5, 0, 0);
      applyCharSpaceOffset(bones.leftLeg, restWorldMap, smooth.airTuck * 0.95, 0, 0);
      applyCharSpaceOffset(bones.rightUpLeg, restWorldMap, -smooth.airTuck * 0.45, 0, 0);
      applyCharSpaceOffset(bones.rightLeg, restWorldMap, smooth.airTuck * 0.9, 0, 0);
    }
    if (smooth.lungeBend > 0.01) {
      applyCharSpaceOffset(bones.rightUpLeg, restWorldMap, -smooth.lungeBend * 0.85, 0, 0);
      applyCharSpaceOffset(bones.rightLeg, restWorldMap, smooth.lungeBend * 1.15, 0, 0);
      applyCharSpaceOffset(bones.leftUpLeg, restWorldMap, smooth.lungeBend * 0.45, 0, 0);
    }
  }

  function getRacketHeadWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    root.updateMatrixWorld(true);
    out.copy(racket.headCenterLocal);
    return racket.group.localToWorld(out);
  }

  function dispose(): void {
    mixer.stopAllAction();
    racket.dispose();
    for (const g of ownedGeometries) g.dispose();
    for (const m of ownedMaterials) m.dispose();
  }

  return {
    root,
    modelRoot: clonedModel,
    racket,
    triggerShot,
    update,
    getRacketHeadWorldPosition,
    dispose
  };
}
