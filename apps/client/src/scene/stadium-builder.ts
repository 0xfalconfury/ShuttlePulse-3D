import * as THREE from "three";
import { COURT } from "@shuttlepulse/shared";
import type { MaterialLibrary } from "./material-library";
import type { GraphicsQuality } from "./types";

export interface StadiumBuildResult {
  group: THREE.Group;
  setQuality: (quality: GraphicsQuality) => void;
  dispose: () => void;
}

/**
 * Builds a professional indoor badminton stadium environment:
 * - Acoustic walls, structural columns, ceiling roof trusses
 * - Suspended linear LED stadium light banks
 * - Court perimeter tournament A-boards
 * - Umpire high chair and service judge chair
 * - Instanced tiered spectator seating stands (single draw call)
 */
export function buildStadium(
  scene: THREE.Scene,
  materials: MaterialLibrary
): StadiumBuildResult {
  const group = new THREE.Group();
  group.name = "IndoorStadium";
  const detailGroup = new THREE.Group();
  detailGroup.name = "StadiumDetails";
  group.add(detailGroup);

  const geometries: THREE.BufferGeometry[] = [];
  const trackGeom = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  const arenaHalfW = 14.5;
  const arenaHalfL = 16.5;
  const ceilingY = 11.4;

  // 1. Surrounding arena walls & dark acoustic ceiling
  const sideWallGeom = trackGeom(new THREE.BoxGeometry(0.4, ceilingY, arenaHalfL * 2));
  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(sideWallGeom, materials.stadiumWall);
    wall.position.set(side * arenaHalfW, ceilingY * 0.5, 0);
    group.add(wall);
  }

  const endWallGeom = trackGeom(new THREE.BoxGeometry(arenaHalfW * 2, ceilingY, 0.4));
  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(endWallGeom, materials.stadiumWall);
    wall.position.set(0, ceilingY * 0.5, side * arenaHalfL);
    group.add(wall);
  }

  const ceilingGeom = trackGeom(new THREE.PlaneGeometry(arenaHalfW * 2, arenaHalfL * 2));
  ceilingGeom.rotateX(Math.PI / 2);
  const ceiling = new THREE.Mesh(ceilingGeom, materials.stadiumWall);
  ceiling.position.y = ceilingY;
  group.add(ceiling);

  // 2. Overhead steel roof trusses
  const mainBeamGeom = trackGeom(new THREE.BoxGeometry(arenaHalfW * 2, 0.28, 0.24));
  const lowerChordGeom = trackGeom(new THREE.BoxGeometry(arenaHalfW * 2, 0.14, 0.18));
  const columnGeom = trackGeom(new THREE.BoxGeometry(0.38, ceilingY, 0.38));

  for (let z = -12; z <= 12; z += 6) {
    const topBeam = new THREE.Mesh(mainBeamGeom, materials.stadiumTruss);
    topBeam.position.set(0, ceilingY - 0.4, z);
    group.add(topBeam);

    const lowBeam = new THREE.Mesh(lowerChordGeom, materials.stadiumTruss);
    lowBeam.position.set(0, ceilingY - 1.35, z);
    group.add(lowBeam);

    for (const side of [-1, 1]) {
      const col = new THREE.Mesh(columnGeom, materials.stadiumTruss);
      col.position.set(side * (arenaHalfW - 0.35), ceilingY * 0.5, z);
      group.add(col);
    }
  }

  // 3. Suspended linear LED stadium light banks (two parallel rows outside court center)
  const fixtureHousingGeom = trackGeom(new THREE.BoxGeometry(0.55, 0.16, 2.8));
  const fixturePanelGeom = trackGeom(new THREE.PlaneGeometry(0.46, 2.65));
  fixturePanelGeom.rotateX(Math.PI / 2);
  const hangerGeom = trackGeom(new THREE.CylinderGeometry(0.02, 0.02, 1.4, 6));

  for (const x of [-4.6, 4.6]) {
    for (const z of [-7.5, -2.5, 2.5, 7.5]) {
      const housing = new THREE.Mesh(fixtureHousingGeom, materials.lightFixtureBody);
      housing.position.set(x, ceilingY - 1.9, z);
      group.add(housing);

      const panel = new THREE.Mesh(fixturePanelGeom, materials.lightFixtureEmissive);
      panel.position.set(x, ceilingY - 1.985, z);
      group.add(panel);

      const hanger = new THREE.Mesh(hangerGeom, materials.stadiumTruss);
      hanger.position.set(x, ceilingY - 1.15, z);
      group.add(hanger);
    }
  }

  // 4. Court perimeter tournament A-boards
  const boardHalfW = COURT.doublesWidth / 2 + 2.65;
  const boardHalfL = COURT.halfLength + 2.55;
  const boardH = 0.72;

  const sideBoardGeom = trackGeom(new THREE.BoxGeometry(0.14, boardH, boardHalfL * 2));
  const sideAccentGeom = trackGeom(new THREE.BoxGeometry(0.16, 0.12, boardHalfL * 2));
  for (const side of [-1, 1]) {
    const board = new THREE.Mesh(sideBoardGeom, materials.stadiumBoard);
    board.position.set(side * boardHalfW, boardH * 0.5, 0);
    board.receiveShadow = true;
    group.add(board);

    const accent = new THREE.Mesh(sideAccentGeom, materials.stadiumBoardAccent);
    accent.position.set(side * boardHalfW, boardH - 0.12, 0);
    group.add(accent);
  }

  const endBoardGeom = trackGeom(new THREE.BoxGeometry(boardHalfW * 2, boardH, 0.14));
  const endAccentGeom = trackGeom(new THREE.BoxGeometry(boardHalfW * 2, 0.12, 0.16));
  for (const side of [-1, 1]) {
    const board = new THREE.Mesh(endBoardGeom, materials.stadiumBoard);
    board.position.set(0, boardH * 0.5, side * boardHalfL);
    board.receiveShadow = true;
    group.add(board);

    const accent = new THREE.Mesh(endAccentGeom, materials.stadiumBoardAccent);
    accent.position.set(0, boardH - 0.12, side * boardHalfL);
    group.add(accent);
  }

  // 5. Elevated Umpire Chair (left of net) & Service Judge Chair (right of net)
  const umpireGroup = new THREE.Group();
  umpireGroup.position.set(-(COURT.doublesWidth / 2 + 1.55), 0, 0);
  const legGeom = trackGeom(new THREE.CylinderGeometry(0.022, 0.026, 1.85, 8));
  for (const lx of [-0.26, 0.26]) {
    for (const lz of [-0.26, 0.26]) {
      const leg = new THREE.Mesh(legGeom, materials.netPost);
      leg.position.set(lx, 0.92, lz);
      leg.castShadow = true;
      umpireGroup.add(leg);
    }
  }
  const seatBase = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.62, 0.07, 0.62)), materials.umpireWood);
  seatBase.position.y = 1.85;
  seatBase.castShadow = true;
  umpireGroup.add(seatBase);

  const seatBack = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.07, 0.52, 0.58)), materials.umpireWood);
  seatBack.position.set(-0.28, 2.12, 0);
  umpireGroup.add(seatBack);

  const desk = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.28, 0.04, 0.55)), materials.netPostHardware);
  desk.position.set(0.32, 2.18, 0);
  umpireGroup.add(desk);
  detailGroup.add(umpireGroup);

  // Service judge chair on right
  const judgeChair = new THREE.Group();
  judgeChair.position.set(COURT.doublesWidth / 2 + 1.65, 0, 0);
  const lowLegGeom = trackGeom(new THREE.CylinderGeometry(0.018, 0.02, 0.52, 8));
  for (const lx of [-0.2, 0.2]) {
    for (const lz of [-0.2, 0.2]) {
      const leg = new THREE.Mesh(lowLegGeom, materials.netPost);
      leg.position.set(lx, 0.26, lz);
      judgeChair.add(leg);
    }
  }
  const lowSeat = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.46, 0.05, 0.46)), materials.umpireWood);
  lowSeat.position.y = 0.52;
  judgeChair.add(lowSeat);
  detailGroup.add(judgeChair);

  // 6. Tiered Spectator Seating Stands (Far end + Left & Right sides) via InstancedMesh
  const tierBlockGeomSide = trackGeom(new THREE.BoxGeometry(0.95, 0.55, 22));
  const tierBlockGeomFar = trackGeom(new THREE.BoxGeometry(20, 0.55, 0.95));

  const seatMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  // Far end stands (4 rows)
  for (let row = 0; row < 4; row += 1) {
    const z = -(boardHalfL + 1.45 + row * 1.05);
    const y = 0.32 + row * 0.58;
    const tier = new THREE.Mesh(tierBlockGeomFar, materials.stadiumWall);
    tier.position.set(0, y * 0.5, z);
    detailGroup.add(tier);

    for (let sx = -9.2; sx <= 9.2; sx += 0.74) {
      dummy.position.set(sx, y + 0.35, z + 0.15);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      seatMatrices.push(dummy.matrix.clone());
    }
  }

  // Left & right side stands (4 rows each)
  for (const side of [-1, 1]) {
    for (let row = 0; row < 4; row += 1) {
      const x = side * (boardHalfW + 1.45 + row * 1.05);
      const y = 0.32 + row * 0.58;
      const tier = new THREE.Mesh(tierBlockGeomSide, materials.stadiumWall);
      tier.position.set(x, y * 0.5, 0);
      detailGroup.add(tier);

      for (let sz = -9.8; sz <= 9.8; sz += 0.76) {
        dummy.position.set(x - side * 0.15, y + 0.35, sz);
        dummy.rotation.set(0, side > 0 ? -Math.PI / 2 : Math.PI / 2, 0);
        dummy.updateMatrix();
        seatMatrices.push(dummy.matrix.clone());
      }
    }
  }

  const seatGeom = trackGeom(new THREE.BoxGeometry(0.46, 0.44, 0.42));
  const instancedSeats = new THREE.InstancedMesh(
    seatGeom,
    materials.seatMaterial,
    seatMatrices.length
  );
  const seatColor = new THREE.Color();
  for (let i = 0; i < seatMatrices.length; i += 1) {
    const mat = seatMatrices[i];
    if (!mat) continue;
    instancedSeats.setMatrixAt(i, mat);
    // Subtle natural shade variation across stadium seats
    const shade = 0.85 + ((i * 37) % 100) / 340;
    seatColor.setRGB(0.09 * shade, 0.18 * shade, 0.27 * shade);
    instancedSeats.setColorAt(i, seatColor);
  }
  instancedSeats.instanceMatrix.needsUpdate = true;
  if (instancedSeats.instanceColor) instancedSeats.instanceColor.needsUpdate = true;
  detailGroup.add(instancedSeats);

  scene.add(group);

  return {
    group,
    setQuality: (quality: GraphicsQuality) => {
      detailGroup.visible = quality !== "low";
    },
    dispose: () => {
      scene.remove(group);
      for (const geom of geometries) {
        geom.dispose();
      }
    }
  };
}
