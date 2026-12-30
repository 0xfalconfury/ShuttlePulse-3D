import * as THREE from "three";
import { COURT } from "@shuttlepulse/shared";
import type { MaterialLibrary } from "./material-library";

export interface CourtBuildResult {
  group: THREE.Group;
  dispose: () => void;
}

const LINE_WIDTH = 0.04; // BWF standard 40mm boundary lines
const LINE_Y = 0.0025;
const NET_DEPTH = 0.76; // BWF standard 760mm net mesh height

function addLineSegment(
  parent: THREE.Group,
  geometries: THREE.BufferGeometry[],
  material: THREE.Material,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  width = LINE_WIDTH
): void {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const length = Math.hypot(dx, dz) + width;
  const geom = new THREE.PlaneGeometry(width, length);
  geom.rotateX(-Math.PI / 2);
  geometries.push(geom);

  const mesh = new THREE.Mesh(geom, material);
  mesh.position.set((x1 + x2) * 0.5, LINE_Y, (z1 + z2) * 0.5);
  mesh.rotation.y = Math.atan2(dx, dz);
  mesh.receiveShadow = true;
  parent.add(mesh);
}

/**
 * Computes realistic BWF net top height with gentle catenary sag
 * from 1.55m at the posts to 1.524m at the center.
 */
function netTopHeightAt(x: number, halfWidth: number): number {
  const t = Math.min(1, Math.abs(x) / halfWidth);
  return COURT.netHeightAtCenter + (COURT.netHeightAtPosts - COURT.netHeightAtCenter) * (t * t);
}

export function buildCourt(
  scene: THREE.Scene,
  materials: MaterialLibrary
): CourtBuildResult {
  const group = new THREE.Group();
  group.name = "BadmintonCourt";
  const geometries: THREE.BufferGeometry[] = [];
  const trackGeom = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  const halfWidth = COURT.doublesWidth / 2;
  const halfLength = COURT.halfLength;
  const singlesHalfWidth = COURT.singlesWidth / 2;
  const doublesLongZ = halfLength - COURT.doublesLongServiceLineInset;
  const shortServiceZ = COURT.shortServiceLineFromNet;

  // 1. Arena surround sports flooring (dark slate-navy)
  const arenaFloorGeom = trackGeom(new THREE.PlaneGeometry(30, 34));
  arenaFloorGeom.rotateX(-Math.PI / 2);
  const arenaFloor = new THREE.Mesh(arenaFloorGeom, materials.arenaFloor);
  arenaFloor.position.y = -0.014;
  arenaFloor.receiveShadow = true;
  group.add(arenaFloor);

  // 2. Pro tournament PVC court mat (slightly raised with crisp edges)
  const matWidth = COURT.doublesWidth + 1.8;
  const matLength = COURT.length + 2.4;
  const courtMatGeom = trackGeom(new THREE.BoxGeometry(matWidth, 0.014, matLength));
  // Ensure top-face UVs are uniformly mapped without stretch
  const courtMat = new THREE.Mesh(courtMatGeom, materials.courtMat);
  courtMat.position.y = -0.007;
  courtMat.receiveShadow = true;
  group.add(courtMat);

  // 3. Complete BWF-accurate 40mm court boundary & service lines
  const linesGroup = new THREE.Group();
  linesGroup.name = "CourtLines";

  // Outer perimeter (doubles sidelines + back boundary lines)
  addLineSegment(linesGroup, geometries, materials.courtLine, -halfWidth, -halfLength, halfWidth, -halfLength);
  addLineSegment(linesGroup, geometries, materials.courtLine, -halfWidth, halfLength, halfWidth, halfLength);
  addLineSegment(linesGroup, geometries, materials.courtLine, -halfWidth, -halfLength, -halfWidth, halfLength);
  addLineSegment(linesGroup, geometries, materials.courtLine, halfWidth, -halfLength, halfWidth, halfLength);

  // Singles sidelines
  addLineSegment(linesGroup, geometries, materials.courtLine, -singlesHalfWidth, -halfLength, -singlesHalfWidth, halfLength);
  addLineSegment(linesGroup, geometries, materials.courtLine, singlesHalfWidth, -halfLength, singlesHalfWidth, halfLength);

  // Doubles long service lines (0.76m inset from back boundary)
  addLineSegment(linesGroup, geometries, materials.courtLine, -halfWidth, -doublesLongZ, halfWidth, -doublesLongZ);
  addLineSegment(linesGroup, geometries, materials.courtLine, -halfWidth, doublesLongZ, halfWidth, doublesLongZ);

  // Short service lines (1.98m from net)
  addLineSegment(linesGroup, geometries, materials.courtLine, -halfWidth, -shortServiceZ, halfWidth, -shortServiceZ);
  addLineSegment(linesGroup, geometries, materials.courtLine, -halfWidth, shortServiceZ, halfWidth, shortServiceZ);

  // Center lines dividing left & right service courts (from short service line to back line)
  addLineSegment(linesGroup, geometries, materials.courtLine, 0, -shortServiceZ, 0, -halfLength);
  addLineSegment(linesGroup, geometries, materials.courtLine, 0, shortServiceZ, 0, halfLength);

  group.add(linesGroup);

  // 4. Professional BWF Net with realistic catenary sag & authentic 0.76m depth
  const netSegmentsX = 32;
  const netSegmentsY = 6;
  const netGeom = trackGeom(
    new THREE.PlaneGeometry(COURT.doublesWidth, NET_DEPTH, netSegmentsX, netSegmentsY)
  );
  const posAttr = netGeom.attributes.position;
  if (posAttr) {
    for (let i = 0; i < posAttr.count; i += 1) {
      const x = posAttr.getX(i);
      const localY = posAttr.getY(i); // -NET_DEPTH/2 .. +NET_DEPTH/2
      const topY = netTopHeightAt(x, halfWidth);
      posAttr.setY(i, topY - (NET_DEPTH * 0.5 - localY));
    }
  }
  netGeom.computeVertexNormals();
  const netMesh = new THREE.Mesh(netGeom, materials.netMesh);
  netMesh.castShadow = false;
  netMesh.receiveShadow = true;
  group.add(netMesh);

  // Top folded white vinyl net tape following the exact sag curve
  const tapeCurvePoints: THREE.Vector3[] = [];
  for (let i = 0; i <= 24; i += 1) {
    const x = -halfWidth + (i / 24) * COURT.doublesWidth;
    tapeCurvePoints.push(new THREE.Vector3(x, netTopHeightAt(x, halfWidth), 0));
  }
  const tapeCurve = new THREE.CatmullRomCurve3(tapeCurvePoints);
  const topCableGeom = trackGeom(new THREE.TubeGeometry(tapeCurve, 32, 0.018, 8, false));
  const topTapeMesh = new THREE.Mesh(topCableGeom, materials.netTape);
  topTapeMesh.scale.set(1, 1.85, 0.75); // flattened folded vinyl tape profile
  topTapeMesh.castShadow = true;
  group.add(topTapeMesh);

  // Bottom hem cord
  const bottomCurvePoints = tapeCurvePoints.map(
    (p) => new THREE.Vector3(p.x, p.y - NET_DEPTH, 0)
  );
  const bottomCurve = new THREE.CatmullRomCurve3(bottomCurvePoints);
  const bottomCordGeom = trackGeom(new THREE.TubeGeometry(bottomCurve, 24, 0.005, 6, false));
  group.add(new THREE.Mesh(bottomCordGeom, materials.netPost));

  // Side vertical white net binding tapes
  const sideTapeGeom = trackGeom(new THREE.BoxGeometry(0.032, NET_DEPTH, 0.018));
  for (const side of [-1, 1]) {
    const x = side * (halfWidth - 0.016);
    const topY = netTopHeightAt(x, halfWidth);
    const sideTape = new THREE.Mesh(sideTapeGeom, materials.netTape);
    sideTape.position.set(x, topY - NET_DEPTH * 0.5, 0);
    group.add(sideTape);
  }

  // 5. Weighted Tournament Net Posts with bases, wheels & tension ratchets
  const postPoleGeom = trackGeom(new THREE.CylinderGeometry(0.024, 0.026, COURT.netHeightAtPosts + 0.05, 16));
  const postCapGeom = trackGeom(new THREE.CylinderGeometry(0.03, 0.03, 0.035, 16));
  const baseSledGeom = trackGeom(new THREE.BoxGeometry(0.42, 0.075, 0.34));
  const wheelGeom = trackGeom(new THREE.CylinderGeometry(0.036, 0.036, 0.024, 14));
  wheelGeom.rotateX(Math.PI / 2);
  const ratchetGeom = trackGeom(new THREE.CylinderGeometry(0.034, 0.034, 0.04, 14));
  ratchetGeom.rotateZ(Math.PI / 2);
  const crankHandleGeom = trackGeom(new THREE.BoxGeometry(0.016, 0.09, 0.016));
  const tieCordGeom = trackGeom(new THREE.CylinderGeometry(0.004, 0.004, 0.09, 6));
  tieCordGeom.rotateZ(Math.PI / 2);

  for (const side of [-1, 1]) {
    const postGroup = new THREE.Group();
    postGroup.position.set(side * (halfWidth + 0.028), 0, 0);

    // Main vertical steel post
    const pole = new THREE.Mesh(postPoleGeom, materials.netPost);
    pole.position.y = (COURT.netHeightAtPosts + 0.05) * 0.5;
    pole.castShadow = true;
    pole.receiveShadow = true;
    postGroup.add(pole);

    // Chrome top pulley cap
    const cap = new THREE.Mesh(postCapGeom, materials.netPostHardware);
    cap.position.y = COURT.netHeightAtPosts + 0.055;
    postGroup.add(cap);

    // Counterweighted T-base extending outward away from court
    const base = new THREE.Mesh(baseSledGeom, materials.netPostBase);
    base.position.set(side * 0.21, 0.038, 0);
    base.castShadow = true;
    base.receiveShadow = true;
    postGroup.add(base);

    // Transport wheels at outer rear of base
    for (const wz of [-0.13, 0.13]) {
      const wheel = new THREE.Mesh(wheelGeom, materials.netPostHardware);
      wheel.position.set(side * 0.39, 0.036, wz);
      postGroup.add(wheel);
    }

    // Tension ratchet & crank on outer side
    const ratchet = new THREE.Mesh(ratchetGeom, materials.netPostHardware);
    ratchet.position.set(side * 0.04, 0.92, 0);
    postGroup.add(ratchet);

    const crank = new THREE.Mesh(crankHandleGeom, materials.netPostHardware);
    crank.position.set(side * 0.068, 0.89, 0.02);
    crank.rotation.x = 0.45;
    postGroup.add(crank);

    // Net-to-post tie straps
    for (const ty of [COURT.netHeightAtPosts - 0.04, COURT.netHeightAtPosts - NET_DEPTH + 0.04]) {
      const tie = new THREE.Mesh(tieCordGeom, materials.netTape);
      tie.position.set(-side * 0.02, ty, 0);
      postGroup.add(tie);
    }

    group.add(postGroup);
  }

  scene.add(group);

  return {
    group,
    dispose: () => {
      scene.remove(group);
      for (const geom of geometries) {
        geom.dispose();
      }
    }
  };
}
