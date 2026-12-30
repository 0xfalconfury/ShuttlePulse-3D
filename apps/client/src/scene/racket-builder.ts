import * as THREE from "three";
import type { MaterialLibrary, PlayerAppearanceMaterials } from "./material-library";

export interface RacketBuildResult {
  group: THREE.Group;
  headCenterLocal: THREE.Vector3;
  dispose: () => void;
}

/**
 * Generates points along a realistic isometric badminton racket head
 * (slightly squarer upper shoulders than a pure ellipse).
 */
function buildIsometricHeadPoints(
  radiusX: number,
  radiusY: number,
  centerY: number,
  segments = 40
): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < segments; i += 1) {
    const theta = (i / segments) * Math.PI * 2;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    // Super-ellipse exponent ~2.35 for isometric shoulder profile
    const exp = 0.86;
    const sx = Math.sign(cosT) * Math.pow(Math.abs(cosT), exp);
    const sy = Math.sign(sinT) * Math.pow(Math.abs(sinT), exp);
    // Slightly narrower near the throat (bottom of head)
    const throatTaper = sinT < 0 ? 1 + sinT * 0.1 : 1.0;
    pts.push(new THREE.Vector3(sx * radiusX * throatTaper, centerY + sy * radiusY, 0));
  }
  return pts;
}

/**
 * Creates a detailed 3D tournament badminton racket (~0.68m total length,
 * slightly scaled for desktop 3D readability).
 * Origin (0,0,0) is at the palm grip center so it mounts naturally in the hand.
 */
export function createBadmintonRacket(
  materials: MaterialLibrary,
  appearance: PlayerAppearanceMaterials
): RacketBuildResult {
  const group = new THREE.Group();
  group.name = "BadmintonRacket";
  const geometries: THREE.BufferGeometry[] = [];
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  // 1. Ergonomic octagonal handle with wrapped overgrip
  const gripGeom = track(new THREE.CylinderGeometry(0.0155, 0.0165, 0.19, 8));
  const grip = new THREE.Mesh(gripGeom, materials.racketGrip);
  grip.position.y = 0.02;
  grip.castShadow = true;
  group.add(grip);

  // Butt cap at base of handle
  const capGeom = track(new THREE.CylinderGeometry(0.018, 0.017, 0.022, 8));
  const cap = new THREE.Mesh(capGeom, appearance.racketAccent);
  cap.position.y = -0.082;
  group.add(cap);

  // Tapered cone/ferrule above grip
  const coneGeom = track(new THREE.CylinderGeometry(0.0055, 0.015, 0.055, 10));
  const cone = new THREE.Mesh(coneGeom, appearance.racketFrame);
  cone.position.y = 0.142;
  group.add(cone);

  // 2. Slim carbon-fiber shaft
  const shaftGeom = track(new THREE.CylinderGeometry(0.0046, 0.0054, 0.255, 10));
  const shaft = new THREE.Mesh(shaftGeom, materials.racketShaft);
  shaft.position.y = 0.295;
  shaft.castShadow = true;
  group.add(shaft);

  // T-joint throat reinforcement
  const tJointGeom = track(new THREE.CylinderGeometry(0.011, 0.007, 0.036, 10));
  const tJoint = new THREE.Mesh(tJointGeom, appearance.racketFrame);
  tJoint.position.y = 0.425;
  group.add(tJoint);

  // 3. Isometric Oval Frame
  const headRadiusX = 0.118;
  const headRadiusY = 0.145;
  const headCenterY = 0.57;
  const headPoints = buildIsometricHeadPoints(headRadiusX, headRadiusY, headCenterY, 40);
  const headCurve = new THREE.CatmullRomCurve3(headPoints, true);
  const frameGeom = track(new THREE.TubeGeometry(headCurve, 48, 0.0085, 10, true));
  const frame = new THREE.Mesh(frameGeom, appearance.racketFrame);
  frame.castShadow = true;
  group.add(frame);

  // Accent paint arcs on left/right sides of the isometric frame
  const accentArcGeom = track(new THREE.BoxGeometry(0.019, 0.095, 0.019));
  for (const side of [-1, 1]) {
    const accent = new THREE.Mesh(accentArcGeom, appearance.racketAccent);
    accent.position.set(side * (headRadiusX - 0.002), headCenterY, 0);
    group.add(accent);
  }

  // 4. Tensioned String Bed fitted inside the isometric frame with clean 0..1 UVs
  const stringShape = new THREE.Shape();
  const innerPoints = buildIsometricHeadPoints(
    headRadiusX - 0.006,
    headRadiusY - 0.006,
    headCenterY,
    36
  );
  const firstInner = innerPoints[0];
  if (firstInner) {
    stringShape.moveTo(firstInner.x, firstInner.y);
    for (let i = 1; i < innerPoints.length; i += 1) {
      const pt = innerPoints[i];
      if (pt) stringShape.lineTo(pt.x, pt.y);
    }
  }
  stringShape.closePath();

  const stringGeom = track(new THREE.ShapeGeometry(stringShape, 12));
  // Normalize UVs cleanly to [0, 1] across the isometric bounding box
  const pos = stringGeom.attributes.position;
  const uv = stringGeom.attributes.uv;
  const minX = -headRadiusX;
  const spanX = headRadiusX * 2;
  const minY = headCenterY - headRadiusY;
  const spanY = headRadiusY * 2;
  if (pos && uv) {
    for (let i = 0; i < pos.count; i += 1) {
      const u = (pos.getX(i) - minX) / spanX;
      const v = (pos.getY(i) - minY) / spanY;
      uv.setXY(i, u, v);
    }
    uv.needsUpdate = true;
  }

  const stringBed = new THREE.Mesh(stringGeom, materials.racketStrings);
  group.add(stringBed);

  return {
    group,
    headCenterLocal: new THREE.Vector3(0, headCenterY, 0),
    dispose: () => {
      for (const g of geometries) {
        g.dispose();
      }
    }
  };
}
