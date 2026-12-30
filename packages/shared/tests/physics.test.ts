import { describe, expect, it } from "vitest";
import {
  COURT,
  DEFAULT_PLAYER_PHYSICS,
  SHUTTLE,
  calculateDragAcceleration,
  classifyLanding,
  computeRacketImpact,
  createPlayerPhysicsState,
  createShuttleState,
  evaluateNetCrossing,
  simulateShuttleStep,
  stepPlayerPhysics
} from "../src/index.js";

describe("shared shuttle physics", () => {
  it("applies gravity on every fixed simulation step", () => {
    const state = createShuttleState(
      { x: 0, y: 3, z: 1 },
      { x: 0, y: 0, z: 0 }
    );

    const result = simulateShuttleStep(state);
    expect(result.state.velocity.y).toBeLessThan(0);
    expect(result.state.position.y).toBeLessThan(3);
    expect(result.state.tick).toBe(1);
  });

  it("produces drag opposite to the direction of travel", () => {
    const drag = calculateDragAcceleration({ x: 20, y: 0, z: 0 });
    expect(drag.x).toBeLessThan(0);
    expect(drag.y).toBe(0);
    expect(drag.z).toBe(0);
  });

  it("produces stronger quadratic drag at higher speed", () => {
    const slowDrag = Math.abs(calculateDragAcceleration({ x: 10, y: 0, z: 0 }).x);
    const fastDrag = Math.abs(calculateDragAcceleration({ x: 20, y: 0, z: 0 }).x);
    expect(fastDrag).toBeCloseTo(slowDrag * 4, 5);
  });

  it("detects a shuttle crossing the net below tape height", () => {
    expect(evaluateNetCrossing(
      { x: 0, y: COURT.netHeightAtCenter, z: -0.1 },
      { x: 0, y: COURT.netHeightAtCenter, z: 0.1 }
    )).toBe(true);
  });

  it("allows a shuttle crossing clearly above the net", () => {
    expect(evaluateNetCrossing(
      { x: 0, y: 2, z: -0.1 },
      { x: 0, y: 2, z: 0.1 }
    )).toBe(false);
  });

  it("ends the shuttle trajectory when the shuttle contacts the net", () => {
    const state = createShuttleState(
      { x: 0, y: 1.4, z: -0.01 },
      { x: 0, y: 0, z: 3 }
    );
    const result = simulateShuttleStep(state);
    expect(result.events.some((event) => event.type === "net")).toBe(true);
    expect(result.state.isActive).toBe(false);
  });

  it("classifies a singles landing inside the court", () => {
    const result = classifyLanding({ x: 1, y: 0, z: 2 }, "singles");
    expect(result.isIn).toBe(true);
  });

  it("classifies a landing outside the singles sideline", () => {
    const result = classifyLanding({ x: 2.8, y: 0, z: 2 }, "singles");
    expect(result.isIn).toBe(false);
    expect(result.reason).toBe("outside-width");
  });

  it("uses the shuttle radius as the floor contact height", () => {
    const state = createShuttleState(
      { x: 0, y: SHUTTLE.collisionRadiusMeters + 0.001, z: 2 },
      { x: 0, y: -2, z: 0 }
    );
    const result = simulateShuttleStep(state);
    expect(result.events.some((event) => event.type === "floor")).toBe(true);
    expect(result.state.isActive).toBe(false);
  });

  it("deflects and tumbles a fast shuttle that clips the top net cord", () => {
    const state = createShuttleState(
      { x: 0, y: COURT.netHeightAtCenter - 0.015, z: -0.02 },
      { x: 0, y: 0.4, z: 12 }
    );
    const result = simulateShuttleStep(state);
    const cordEvent = result.events.find((event) => event.type === "net-cord");
    expect(cordEvent).toBeDefined();
    expect(cordEvent?.type === "net-cord" && cordEvent.crossedOver).toBe(true);
    expect(result.state.isActive).toBe(true);
    expect(result.state.tumbleRate).toBeGreaterThan(15);
    expect(result.state.velocity.z).toBeLessThan(12);
    expect(result.state.velocity.z).toBeGreaterThan(0);
  });

  it("applies Magnus lateral drift when the shuttle has slice spin", () => {
    const noSpin = createShuttleState({ x: 0, y: 2.5, z: 2 }, { x: 0, y: 0, z: -20 });
    const withSpin = createShuttleState(
      { x: 0, y: 2.5, z: 2 },
      { x: 0, y: 0, z: -20 },
      { angularVelocity: { x: 0, y: 20, z: 0 }, tumbleRate: 12 }
    );
    const stepNoSpin = simulateShuttleStep(noSpin);
    const stepWithSpin = simulateShuttleStep(withSpin);
    expect(Math.abs(stepWithSpin.state.velocity.x - stepNoSpin.state.velocity.x)).toBeGreaterThan(0.005);
    expect(stepWithSpin.state.tumbleRate).toBeLessThan(12);
  });
});

describe("shared player physics & racket impact", () => {
  it("accelerates smoothly with inertia and decelerates via court friction", () => {
    let state = createPlayerPhysicsState(0, 4.5);
    const step1 = stepPlayerPhysics(state, {
      moveX: 1,
      moveZ: 0,
      sprint: false,
      jumpPressed: false,
      lungePressed: false
    });
    expect(step1.state.velocity.x).toBeGreaterThan(0);
    expect(step1.state.velocity.x).toBeLessThan(DEFAULT_PLAYER_PHYSICS.walkSpeed);

    // Run 30 steps to reach walk speed
    state = step1.state;
    for (let i = 0; i < 30; i += 1) {
      state = stepPlayerPhysics(state, {
        moveX: 1,
        moveZ: 0,
        sprint: false,
        jumpPressed: false,
        lungePressed: false
      }).state;
    }
    expect(state.velocity.x).toBeCloseTo(DEFAULT_PLAYER_PHYSICS.walkSpeed, 1);

    // Release input — friction decelerates gradually rather than snapping to 0
    const coast = stepPlayerPhysics(state, {
      moveX: 0,
      moveZ: 0,
      sprint: false,
      jumpPressed: false,
      lungePressed: false
    });
    expect(coast.state.velocity.x).toBeGreaterThan(0);
    expect(coast.state.velocity.x).toBeLessThan(state.velocity.x);
  });

  it("simulates real vertical jump arc with gravity and landing recovery", () => {
    let state = createPlayerPhysicsState(0, 4.5);
    const jump = stepPlayerPhysics(state, {
      moveX: 0,
      moveZ: 0,
      sprint: false,
      jumpPressed: true,
      lungePressed: false
    });
    expect(jump.justJumped).toBe(true);
    expect(jump.state.isGrounded).toBe(false);
    expect(jump.state.position.y).toBeGreaterThan(0);

    state = jump.state;
    let peakY = state.position.y;
    let landed = false;
    for (let i = 0; i < 120; i += 1) {
      const res = stepPlayerPhysics(state, {
        moveX: 0,
        moveZ: 0,
        sprint: false,
        jumpPressed: false,
        lungePressed: false
      });
      state = res.state;
      peakY = Math.max(peakY, state.position.y);
      if (res.justLanded) {
        landed = true;
        break;
      }
    }
    expect(peakY).toBeGreaterThan(0.9);
    expect(landed).toBe(true);
    expect(state.isGrounded).toBe(true);
    expect(state.position.y).toBe(0);
  });

  it("computes sweet-spot vs frame racket impacts and transfers player momentum", () => {
    const sweet = computeRacketImpact({
      shot: "smash",
      aimX: 0.2,
      power: 0.9,
      isPlayerShot: true,
      racketPosition: { x: 0.3, y: 2.4, z: 2.0 },
      shuttlePosition: { x: 0.35, y: 2.42, z: 1.98 },
      playerVelocity: { x: 2.0, y: 0, z: -2.0 },
      playerJumpHeight: 0.8
    });
    const frame = computeRacketImpact({
      shot: "smash",
      aimX: 0.2,
      power: 0.9,
      isPlayerShot: true,
      racketPosition: { x: 0.3, y: 2.4, z: 2.0 },
      shuttlePosition: { x: 1.4, y: 2.4, z: 2.0 },
      playerVelocity: { x: 0, y: 0, z: 0 },
      playerJumpHeight: 0
    });
    expect(sweet.contactQuality).toBe("sweet-spot");
    expect(frame.contactQuality).toBe("frame");
    expect(sweet.speedMetersPerSecond).toBeGreaterThan(frame.speedMetersPerSecond);
    expect(sweet.velocity.y).toBeLessThan(frame.velocity.y);
  });
});
