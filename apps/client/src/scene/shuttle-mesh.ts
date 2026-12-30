import * as THREE from "three";
import type { MaterialLibrary } from "./material-library";

export interface ShuttleVisual {
  root: THREE.Group;
  spinGroup: THREE.Group;
  updateOrientation: (
    orientation: { x: number; y: number; z: number },
    speed: number,
    deltaSeconds: number,
    tumbleRate?: number
  ) => void;
  dispose: () => void;
}

const UP_AXIS = new THREE.Vector3(0, 1, 0);

/**
 * Creates a realistic BWF-style 16-feather shuttlecock.
 * Local +Y points forward along the flight direction (cork nose leading,
 * conical feather skirt trailing toward -Y) to match shared physics `orientation`.
 */
export function createShuttleMesh(materials: MaterialLibrary): ShuttleVisual {
  const root = new THREE.Group();
  root.name = "Shuttlecock";
  const spinGroup = new THREE.Group();
  root.add(spinGroup);

  const geometries: THREE.BufferGeometry[] = [];
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  // Scale slightly above real 9cm for crisp visibility from a third-person camera
  const scale = 1.65;
  spinGroup.scale.setScalar(scale);

  // 1. Hemispherical cork nose (leading at +Y) + short cylindrical collar
  const corkNose = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.022, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55)),
    materials.shuttleCork
  );
  corkNose.position.y = 0.042;
  corkNose.castShadow = true;
  spinGroup.add(corkNose);

  const corkCollar = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.022, 0.020, 0.022, 16)),
    materials.shuttleCork
  );
  corkCollar.position.y = 0.032;
  corkCollar.castShadow = true;
  spinGroup.add(corkCollar);

  // 2. Two thin thread stitching rings securing the feather quills
  const upperThread = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.022, 0.0018, 6, 20)),
    materials.shuttleThread
  );
  upperThread.rotation.x = Math.PI / 2;
  upperThread.position.y = 0.015;
  spinGroup.add(upperThread);

  const lowerThread = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.026, 0.0016, 6, 20)),
    materials.shuttleThread
  );
  lowerThread.rotation.x = Math.PI / 2;
  lowerThread.position.y = -0.002;
  spinGroup.add(lowerThread);

  // 3. 16 overlapping angled goose feathers forming the conical skirt trailing toward -Y
  const featherCount = 16;
  const featherGeom = track(new THREE.PlaneGeometry(0.026, 0.088, 1, 2));
  // Anchor pivot at the quill base (top of plane -> y=0, tip extending down to -0.088)
  featherGeom.translate(0, -0.044, 0);
  // Flip V so v=0 (quill) is at top (y=0) and v=1 (rounded vane tip) is at bottom (-0.088)
  const uv = featherGeom.attributes.uv;
  if (uv) {
    for (let i = 0; i < uv.count; i += 1) {
      uv.setY(i, 1 - uv.getY(i));
    }
    uv.needsUpdate = true;
  }

  for (let i = 0; i < featherCount; i += 1) {
    const angle = (i / featherCount) * Math.PI * 2;
    const pivot = new THREE.Group();
    pivot.position.set(Math.cos(angle) * 0.018, 0.022, Math.sin(angle) * 0.018);
    pivot.rotation.y = -angle + Math.PI / 2;

    const feather = new THREE.Mesh(featherGeom, materials.shuttleFeather);
    // Flare outward ~21 deg to form the authentic 62mm skirt opening + slight overlap cant
    feather.rotation.x = -0.37;
    feather.rotation.y = 0.16;
    feather.castShadow = true;
    pivot.add(feather);
    spinGroup.add(pivot);
  }

  const tempDir = new THREE.Vector3();
  const tempQuat = new THREE.Quaternion();
  let wobblePhase = 0;

  return {
    root,
    spinGroup,
    updateOrientation: (orientation, speed, deltaSeconds, tumbleRate = 0) => {
      tempDir.set(orientation.x, orientation.y, orientation.z);
      if (tempDir.lengthSq() > 0.0001) {
        tempDir.normalize();
        tempQuat.setFromUnitVectors(UP_AXIS, tempDir);
        root.quaternion.slerp(tempQuat, Math.min(1, deltaSeconds * 24));
      }
      // Realistic aerodynamic axial spin proportional to flight speed
      spinGroup.rotation.y += (3.5 + speed * 0.55) * deltaSeconds;

      // Post-impact & net-cord aerodynamic wobble that damps out as feathers stabilize
      if (tumbleRate > 0.25) {
        wobblePhase += (18 + tumbleRate * 1.4) * deltaSeconds;
        const amp = Math.min(0.75, tumbleRate * 0.032);
        spinGroup.rotation.x = Math.sin(wobblePhase) * amp;
        spinGroup.rotation.z = Math.cos(wobblePhase * 1.15) * amp * 0.7;
      } else {
        spinGroup.rotation.x = THREE.MathUtils.damp(spinGroup.rotation.x, 0, 14, deltaSeconds);
        spinGroup.rotation.z = THREE.MathUtils.damp(spinGroup.rotation.z, 0, 14, deltaSeconds);
      }
    },
    dispose: () => {
      for (const g of geometries) {
        g.dispose();
      }
    }
  };
}
