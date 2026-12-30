import * as THREE from "three";
import {
  classifyLanding,
  simulateShuttleStep,
  type ShotType,
  type ShuttleState
} from "@shuttlepulse/shared";
import type { GraphicsQuality } from "./types";

interface ImpactBurst {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
}

interface DustParticle {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  age: number;
  maxAge: number;
}

const MAX_TRAIL_POINTS = 26;

/**
 * Manages all gameplay visual effects:
 * - Dynamic tapered ribbon flight trail (intensifies & turns gold-orange on smashes)
 * - Racket contact shockwave rings & directional sparks
 * - Predicted floor landing indicator (color-coded IN / OUT)
 * - Court floor landing ripple & subtle dust puffs
 */
export class VfxManager {
  private readonly group = new THREE.Group();
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  // Flight ribbon trail
  private readonly trailPoints: THREE.Vector3[] = [];
  private readonly trailGeom: THREE.BufferGeometry;
  private readonly trailMat: THREE.MeshBasicMaterial;
  private readonly trailMesh: THREE.Mesh;
  private trailColor = new THREE.Color(0xc6f36b);
  private trailWidth = 0.055;

  // Landing indicator on court floor
  private readonly landingGroup = new THREE.Group();
  private readonly landingOuterRing: THREE.Mesh;
  private readonly landingInnerDot: THREE.Mesh;
  private readonly landingRingMat: THREE.MeshBasicMaterial;
  private readonly landingDotMat: THREE.MeshBasicMaterial;
  private pulseTime = 0;

  // Active bursts & dust particles
  private readonly bursts: ImpactBurst[] = [];
  private readonly particles: DustParticle[] = [];
  private readonly ringGeom: THREE.RingGeometry;
  private readonly particleGeom: THREE.SphereGeometry;

  private quality: GraphicsQuality = "high";
  private showTrail = true;
  private showLandingIndicator = true;

  // Reusable math vectors
  private readonly tempTangent = new THREE.Vector3();
  private readonly tempSide = new THREE.Vector3();
  private readonly tempCamDir = new THREE.Vector3();

  constructor(private readonly scene: THREE.Scene) {
    this.group.name = "GameplayVFX";

    // 1. Tapered Ribbon Trail geometry (2 vertices per trail point)
    this.trailGeom = this.trackGeom(new THREE.BufferGeometry());
    const positions = new Float32Array(MAX_TRAIL_POINTS * 2 * 3);
    const colors = new Float32Array(MAX_TRAIL_POINTS * 2 * 3);
    const indices: number[] = [];
    for (let i = 0; i < MAX_TRAIL_POINTS - 1; i += 1) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    this.trailGeom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    this.trailGeom.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    this.trailGeom.setIndex(indices);
    this.trailGeom.setDrawRange(0, 0);

    this.trailMat = this.trackMat(new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    }));
    this.trailMesh = new THREE.Mesh(this.trailGeom, this.trailMat);
    this.trailMesh.frustumCulled = false;
    this.group.add(this.trailMesh);

    // 2. Floor landing target indicator
    const outerGeom = this.trackGeom(new THREE.RingGeometry(0.24, 0.30, 32));
    outerGeom.rotateX(-Math.PI / 2);
    this.landingRingMat = this.trackMat(new THREE.MeshBasicMaterial({
      color: 0xc6f36b,
      transparent: true,
      opacity: 0.78,
      depthWrite: false
    }));
    this.landingOuterRing = new THREE.Mesh(outerGeom, this.landingRingMat);
    this.landingGroup.add(this.landingOuterRing);

    const innerGeom = this.trackGeom(new THREE.CircleGeometry(0.08, 20));
    innerGeom.rotateX(-Math.PI / 2);
    this.landingDotMat = this.trackMat(new THREE.MeshBasicMaterial({
      color: 0xc6f36b,
      transparent: true,
      opacity: 0.45,
      depthWrite: false
    }));
    this.landingInnerDot = new THREE.Mesh(innerGeom, this.landingDotMat);
    this.landingGroup.add(this.landingInnerDot);
    this.landingGroup.position.y = 0.008;
    this.landingGroup.visible = false;
    this.group.add(this.landingGroup);

    // 3. Shared reusable geometries for impact rings and dust/spark particles
    this.ringGeom = this.trackGeom(new THREE.RingGeometry(0.7, 1.0, 24));
    this.particleGeom = this.trackGeom(new THREE.SphereGeometry(0.032, 6, 6));

    this.scene.add(this.group);
  }

  setOptions(
    quality: GraphicsQuality,
    showTrail: boolean,
    showLandingIndicator: boolean
  ): void {
    this.quality = quality;
    this.showTrail = showTrail;
    this.showLandingIndicator = showLandingIndicator;
    this.trailMesh.visible = showTrail;
    if (!showLandingIndicator) this.landingGroup.visible = false;
  }

  clearTrail(): void {
    this.trailPoints.length = 0;
    this.trailGeom.setDrawRange(0, 0);
  }

  spawnRacketImpact(
    position: THREE.Vector3,
    shot: ShotType,
    isPlayer: boolean
  ): void {
    const isSmash = shot === "smash";
    const color = isSmash
      ? 0xffa63b
      : isPlayer
        ? 0xc6f36b
        : 0x5de2e7;

    this.trailColor.setHex(color);
    this.trailWidth = isSmash ? 0.105 : 0.055;
    this.clearTrail();

    // Expanding shockwave ring
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: isSmash ? 0.92 : 0.68,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const ring = new THREE.Mesh(this.ringGeom, mat);
    ring.position.copy(position);
    ring.rotation.y = 0;
    this.group.add(ring);
    this.bursts.push({
      mesh: ring,
      age: 0,
      maxAge: isSmash ? 0.34 : 0.24,
      startScale: 0.08,
      endScale: isSmash ? 0.78 : 0.42
    });

    // Spark / air-puff particles
    const count = this.quality === "low"
      ? (isSmash ? 5 : 2)
      : this.quality === "medium"
        ? (isSmash ? 10 : 5)
        : (isSmash ? 16 : 8);

    for (let i = 0; i < count; i += 1) {
      const pMat = new THREE.MeshBasicMaterial({
        color: isSmash && i % 2 === 0 ? 0xfff0b8 : color,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const pMesh = new THREE.Mesh(this.particleGeom, pMat);
      pMesh.position.copy(position);
      pMesh.scale.setScalar(isSmash ? 1.15 : 0.75);
      this.group.add(pMesh);

      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const spread = isSmash ? 3.2 : 1.7;
      this.particles.push({
        mesh: pMesh,
        velocity: new THREE.Vector3(
          Math.cos(angle) * spread * (0.6 + Math.random() * 0.6),
          (Math.random() - 0.3) * spread,
          Math.sin(angle) * spread * 0.5 + (isPlayer ? -1.4 : 1.4)
        ),
        age: 0,
        maxAge: isSmash ? 0.36 : 0.24
      });
    }
  }

  spawnFloorLanding(position: { x: number; y: number; z: number }, isIn: boolean): void {
    const color = isIn ? 0xc6f36b : 0xf45862;
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const ring = new THREE.Mesh(this.ringGeom, mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(position.x, 0.012, position.z);
    this.group.add(ring);
    this.bursts.push({
      mesh: ring,
      age: 0,
      maxAge: 0.5,
      startScale: 0.1,
      endScale: 0.75
    });

    // Subtle court dust puff
    const dustCount = this.quality === "low" ? 3 : 8;
    for (let i = 0; i < dustCount; i += 1) {
      const pMat = new THREE.MeshBasicMaterial({
        color: 0xd9eee6,
        transparent: true,
        opacity: 0.52,
        depthWrite: false
      });
      const dust = new THREE.Mesh(this.particleGeom, pMat);
      dust.position.set(position.x, 0.04, position.z);
      dust.scale.setScalar(1.1);
      this.group.add(dust);
      const a = (i / dustCount) * Math.PI * 2;
      this.particles.push({
        mesh: dust,
        velocity: new THREE.Vector3(
          Math.cos(a) * (0.7 + Math.random() * 0.5),
          0.55 + Math.random() * 0.45,
          Math.sin(a) * (0.7 + Math.random() * 0.5)
        ),
        age: 0,
        maxAge: 0.42
      });
    }
  }

  /**
   * Predicts shuttle landing point using the exact shared physics integrator
   * without mutating the live simulation state.
   */
  updateLandingPrediction(shuttleState: ShuttleState): void {
    if (!this.showLandingIndicator || !shuttleState.isActive) {
      this.landingGroup.visible = false;
      return;
    }

    let sim = shuttleState;
    let landingPos: { x: number; y: number; z: number } | null = null;
    for (let i = 0; i < 180; i += 1) {
      const step = simulateShuttleStep(sim);
      sim = step.state;
      const ev = step.events[0];
      if (ev) {
        if (ev.type === "floor") {
          landingPos = ev.position;
        }
        break;
      }
      if (!sim.isActive) break;
    }

    if (!landingPos) {
      this.landingGroup.visible = false;
      return;
    }

    const landing = classifyLanding(landingPos, "singles");
    const color = landing.isIn ? 0xc6f36b : 0xf45862;
    this.landingRingMat.color.setHex(color);
    this.landingDotMat.color.setHex(color);
    this.landingGroup.position.set(landingPos.x, 0.008, landingPos.z);
    this.landingGroup.visible = true;
  }

  update(
    shuttleState: ShuttleState,
    cameraPosition: THREE.Vector3,
    deltaSeconds: number
  ): void {
    this.pulseTime += deltaSeconds;

    // 1. Update flight ribbon trail
    if (this.showTrail && shuttleState.isActive) {
      const p = new THREE.Vector3(
        shuttleState.position.x,
        shuttleState.position.y,
        shuttleState.position.z
      );
      const last = this.trailPoints[this.trailPoints.length - 1];
      if (!last || last.distanceToSquared(p) > 0.0025) {
        this.trailPoints.push(p);
        if (this.trailPoints.length > MAX_TRAIL_POINTS) {
          this.trailPoints.shift();
        }
      }
      this.rebuildTrailGeometry(cameraPosition);
    } else if (!shuttleState.isActive && this.trailPoints.length > 0) {
      this.clearTrail();
    }

    // 2. Pulse landing target indicator
    if (this.landingGroup.visible) {
      const s = 0.92 + Math.sin(this.pulseTime * 7.5) * 0.1;
      this.landingOuterRing.scale.setScalar(s);
    }

    // 3. Update shockwave bursts
    for (let i = this.bursts.length - 1; i >= 0; i -= 1) {
      const b = this.bursts[i];
      if (!b) continue;
      b.age += deltaSeconds;
      const t = b.age / b.maxAge;
      if (t >= 1) {
        this.group.remove(b.mesh);
        (b.mesh.material as THREE.Material).dispose();
        this.bursts.splice(i, 1);
      } else {
        const ease = 1 - (1 - t) * (1 - t);
        b.mesh.scale.setScalar(THREE.MathUtils.lerp(b.startScale, b.endScale, ease));
        (b.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.85;
      }
    }

    // 4. Update particles
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      if (!p) continue;
      p.age += deltaSeconds;
      const t = p.age / p.maxAge;
      if (t >= 1) {
        this.group.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
      } else {
        p.mesh.position.addScaledVector(p.velocity, deltaSeconds);
        p.velocity.y -= 2.4 * deltaSeconds;
        p.mesh.scale.setScalar(Math.max(0.01, (1 - t) * 1.0));
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.8;
      }
    }
  }

  private rebuildTrailGeometry(cameraPosition: THREE.Vector3): void {
    const count = this.trailPoints.length;
    if (count < 2) {
      this.trailGeom.setDrawRange(0, 0);
      return;
    }

    const posAttr = this.trailGeom.attributes.position as THREE.BufferAttribute;
    const colAttr = this.trailGeom.attributes.color as THREE.BufferAttribute;

    for (let i = 0; i < count; i += 1) {
      const curr = this.trailPoints[i];
      const prev = this.trailPoints[Math.max(0, i - 1)];
      const next = this.trailPoints[Math.min(count - 1, i + 1)];
      if (!curr || !prev || !next) continue;
      this.tempTangent.subVectors(next, prev).normalize();
      this.tempCamDir.subVectors(cameraPosition, curr).normalize();
      this.tempSide.crossVectors(this.tempTangent, this.tempCamDir).normalize();

      const t = i / (count - 1); // 0 at tail, 1 at shuttle head
      const halfW = this.trailWidth * t;
      const intensity = t * t;

      const vLeft = i * 2;
      const vRight = vLeft + 1;
      posAttr.setXYZ(
        vLeft,
        curr.x + this.tempSide.x * halfW,
        curr.y + this.tempSide.y * halfW,
        curr.z + this.tempSide.z * halfW
      );
      posAttr.setXYZ(
        vRight,
        curr.x - this.tempSide.x * halfW,
        curr.y - this.tempSide.y * halfW,
        curr.z - this.tempSide.z * halfW
      );

      colAttr.setXYZ(
        vLeft,
        this.trailColor.r * intensity,
        this.trailColor.g * intensity,
        this.trailColor.b * intensity
      );
      colAttr.setXYZ(
        vRight,
        this.trailColor.r * intensity,
        this.trailColor.g * intensity,
        this.trailColor.b * intensity
      );
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    this.trailGeom.setDrawRange(0, (count - 1) * 6);
  }

  dispose(): void {
    this.scene.remove(this.group);
    for (const b of this.bursts) {
      (b.mesh.material as THREE.Material).dispose();
    }
    for (const p of this.particles) {
      (p.mesh.material as THREE.Material).dispose();
    }
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }

  private trackGeom<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }
}
