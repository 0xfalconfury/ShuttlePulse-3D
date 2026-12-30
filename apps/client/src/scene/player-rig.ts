import * as THREE from "three";
import type { MaterialLibrary, PlayerAppearanceMaterials } from "./material-library";
import { createBadmintonRacket, type RacketBuildResult } from "./racket-builder";

export interface PlayerRig {
  root: THREE.Group;
  pelvis: THREE.Group;
  torso: THREE.Group;
  headGroup: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  rightWrist: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  leftAnkle: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  rightAnkle: THREE.Group;
  racket: THREE.Group;
  swingPivot: THREE.Group;
  getRacketHeadWorldPosition: (out: THREE.Vector3) => THREE.Vector3;
  dispose: () => void;
}

export function createPlayerRig(
  materials: MaterialLibrary,
  variant: "home" | "away"
): PlayerRig {
  const appearance: PlayerAppearanceMaterials =
    variant === "home" ? materials.homePlayer : materials.awayPlayer;

  const geometries: THREE.BufferGeometry[] = [];
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  const root = new THREE.Group();
  root.name = variant === "home" ? "HomePlayer" : "AwayPlayer";

  // Pelvis sits at ~0.92m above floor in neutral stance
  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.92, 0);
  root.add(pelvis);

  // Athletic shorts waistband / hips block
  const hipBlock = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.155, 0.165, 0.17, 14)),
    appearance.shorts
  );
  hipBlock.scale.set(1.12, 1, 0.78);
  hipBlock.castShadow = true;
  hipBlock.receiveShadow = true;
  pelvis.add(hipBlock);

  // --- Torso / Upper Body ---
  const torso = new THREE.Group();
  torso.position.set(0, 0.08, 0);
  pelvis.add(torso);

  // Athletic tapered chest/torso jersey
  const chestGeom = track(new THREE.CylinderGeometry(0.185, 0.145, 0.48, 16));
  const chest = new THREE.Mesh(chestGeom, appearance.jersey);
  chest.position.set(0, 0.25, 0);
  chest.scale.set(1.15, 1, 0.72);
  chest.castShadow = true;
  chest.receiveShadow = true;
  torso.add(chest);

  // Rounded shoulder yoke
  const yoke = new THREE.Mesh(
    track(new THREE.CapsuleGeometry(0.115, 0.24, 6, 12)),
    appearance.jersey
  );
  yoke.rotation.z = Math.PI / 2;
  yoke.position.set(0, 0.46, 0);
  yoke.scale.set(1, 1, 0.85);
  yoke.castShadow = true;
  torso.add(yoke);

  // Jersey collar trim
  const collar = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.072, 0.014, 8, 16)),
    appearance.accent
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.505, 0.01);
  torso.add(collar);

  // --- Neck & Sculpted Head ---
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.53, 0);
  torso.add(headGroup);

  const neck = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.048, 0.056, 0.09, 10)),
    appearance.skin
  );
  neck.position.y = 0.03;
  neck.castShadow = true;
  headGroup.add(neck);

  const cranium = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.115, 18, 14)),
    appearance.skin
  );
  cranium.position.y = 0.155;
  cranium.scale.set(0.92, 1.08, 0.98);
  cranium.castShadow = true;
  headGroup.add(cranium);

  // Subtle nose bridge so facing direction is readable
  const nose = new THREE.Mesh(
    track(new THREE.ConeGeometry(0.016, 0.035, 6)),
    appearance.skin
  );
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 0.145, 0.112);
  headGroup.add(nose);

  // Hair cap (slightly different silhouette for Home vs Away)
  const hairCap = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.121, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58)),
    appearance.hair
  );
  hairCap.position.set(0, 0.165, -0.008);
  hairCap.scale.set(0.94, 1.05, 1.0);
  hairCap.castShadow = true;
  headGroup.add(hairCap);

  if (variant === "away") {
    // Athletic tied ponytail / back hair bun for easy visual distinction
    const bun = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.052, 12, 10)),
      appearance.hair
    );
    bun.position.set(0, 0.17, -0.125);
    bun.castShadow = true;
    headGroup.add(bun);
  } else {
    // Athletic sweatband / headband for Home player
    const headband = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.108, 0.015, 8, 20)),
      appearance.accent
    );
    headband.rotation.x = Math.PI / 2 + 0.12;
    headband.position.set(0, 0.195, 0);
    headGroup.add(headband);
  }

  // --- Helper to build articulated arms ---
  const sleeveGeom = track(new THREE.CylinderGeometry(0.058, 0.048, 0.15, 10));
  const upperArmGeom = track(new THREE.CapsuleGeometry(0.042, 0.18, 5, 10));
  const forearmGeom = track(new THREE.CapsuleGeometry(0.035, 0.19, 5, 10));
  const handGeom = track(new THREE.BoxGeometry(0.055, 0.075, 0.038));
  const wristbandGeom = track(new THREE.CylinderGeometry(0.039, 0.038, 0.055, 10));

  function buildArm(isRight: boolean) {
    const side = isRight ? 1 : -1;
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.235, 0.455, 0);
    torso.add(shoulder);

    const sleeve = new THREE.Mesh(sleeveGeom, appearance.jersey);
    sleeve.position.y = -0.055;
    sleeve.castShadow = true;
    shoulder.add(sleeve);

    const upperArm = new THREE.Mesh(upperArmGeom, appearance.skin);
    upperArm.position.y = -0.16;
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.28, 0);
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(forearmGeom, appearance.skin);
    forearm.position.y = -0.13;
    forearm.castShadow = true;
    elbow.add(forearm);

    const wrist = new THREE.Group();
    wrist.position.set(0, -0.26, 0);
    elbow.add(wrist);

    if (isRight) {
      const band = new THREE.Mesh(wristbandGeom, appearance.accent);
      band.position.y = 0.03;
      wrist.add(band);
    }

    const hand = new THREE.Mesh(handGeom, appearance.skin);
    hand.position.y = -0.035;
    hand.castShadow = true;
    wrist.add(hand);

    return { shoulder, elbow, wrist };
  }

  const leftArm = buildArm(false);
  const rightArm = buildArm(true);

  // Attach detailed 3D badminton racket to right hand wrist pivot
  const swingPivot = rightArm.wrist;
  const racketBuild: RacketBuildResult = createBadmintonRacket(materials, appearance);
  // Orient racket extending naturally forward/up from gripping hand
  racketBuild.group.position.set(0, -0.04, 0.02);
  racketBuild.group.rotation.set(Math.PI * 0.42, 0, 0);
  swingPivot.add(racketBuild.group);

  // --- Helper to build articulated legs & detailed court shoes ---
  const shortLegGeom = track(new THREE.CylinderGeometry(0.088, 0.075, 0.23, 12));
  const thighGeom = track(new THREE.CapsuleGeometry(0.064, 0.26, 5, 10));
  const calfGeom = track(new THREE.CapsuleGeometry(0.048, 0.27, 5, 10));
  const sockGeom = track(new THREE.CylinderGeometry(0.044, 0.038, 0.12, 10));
  const shoeUpperGeom = track(new THREE.BoxGeometry(0.095, 0.072, 0.23));
  const shoeToeGeom = track(new THREE.SphereGeometry(0.048, 10, 8));
  const shoeSoleGeom = track(new THREE.BoxGeometry(0.102, 0.026, 0.255));
  const shoeStripeGeom = track(new THREE.BoxGeometry(0.099, 0.018, 0.14));

  function buildLeg(isRight: boolean) {
    const side = isRight ? 1 : -1;
    const hip = new THREE.Group();
    hip.position.set(side * 0.105, -0.05, 0);
    pelvis.add(hip);

    const shortLeg = new THREE.Mesh(shortLegGeom, appearance.shorts);
    shortLeg.position.y = -0.10;
    shortLeg.castShadow = true;
    hip.add(shortLeg);

    const thigh = new THREE.Mesh(thighGeom, appearance.skin);
    thigh.position.y = -0.22;
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.42, 0);
    hip.add(knee);

    const calf = new THREE.Mesh(calfGeom, appearance.skin);
    calf.position.y = -0.18;
    calf.castShadow = true;
    knee.add(calf);

    const sock = new THREE.Mesh(sockGeom, appearance.socks);
    sock.position.y = -0.34;
    knee.add(sock);

    const ankle = new THREE.Group();
    ankle.position.set(0, -0.40, 0);
    knee.add(ankle);

    // Multi-part badminton court shoe
    const shoeUpper = new THREE.Mesh(shoeUpperGeom, appearance.shoeUpper);
    shoeUpper.position.set(0, -0.018, 0.038);
    shoeUpper.castShadow = true;
    ankle.add(shoeUpper);

    const shoeToe = new THREE.Mesh(shoeToeGeom, appearance.shoeUpper);
    shoeToe.scale.set(1.0, 0.72, 1.15);
    shoeToe.position.set(0, -0.022, 0.148);
    ankle.add(shoeToe);

    const shoeSole = new THREE.Mesh(shoeSoleGeom, appearance.shoeSole);
    shoeSole.position.set(0, -0.055, 0.045);
    shoeSole.receiveShadow = true;
    ankle.add(shoeSole);

    const stripe = new THREE.Mesh(shoeStripeGeom, appearance.accent);
    stripe.position.set(0, -0.016, 0.035);
    ankle.add(stripe);

    return { hip, knee, ankle };
  }

  const leftLeg = buildLeg(false);
  const rightLeg = buildLeg(true);

  const getRacketHeadWorldPosition = (out: THREE.Vector3): THREE.Vector3 => {
    out.copy(racketBuild.headCenterLocal);
    return racketBuild.group.localToWorld(out);
  };

  return {
    root,
    pelvis,
    torso,
    headGroup,
    leftShoulder: leftArm.shoulder,
    leftElbow: leftArm.elbow,
    rightShoulder: rightArm.shoulder,
    rightElbow: rightArm.elbow,
    rightWrist: rightArm.wrist,
    leftHip: leftLeg.hip,
    leftKnee: leftLeg.knee,
    leftAnkle: leftLeg.ankle,
    rightHip: rightLeg.hip,
    rightKnee: rightLeg.knee,
    rightAnkle: rightLeg.ankle,
    racket: racketBuild.group,
    swingPivot,
    getRacketHeadWorldPosition,
    dispose: () => {
      racketBuild.dispose();
      for (const g of geometries) {
        g.dispose();
      }
    }
  };
}
