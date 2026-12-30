import { describe, expect, it } from "vitest";
import {
  awardRallyPoint,
  calculateEloUpdate,
  createInitialMatchState,
  validateHit
} from "../src/index.js";

describe("badminton rally rules", () => {
  it("awards a point to the rally winner and gives them service", () => {
    const next = awardRallyPoint(createInitialMatchState("left"), "right");
    expect(next.scores).toEqual({ left: 0, right: 1 });
    expect(next.servingSide).toBe("right");
    expect(next.rallyCount).toBe(1);
  });

  it("requires a two-point lead from 21 onward", () => {
    let match = createInitialMatchState();
    for (let point = 0; point < 20; point += 1) {
      match = awardRallyPoint(match, "left");
      match = awardRallyPoint(match, "right");
    }
    match = awardRallyPoint(match, "left");
    expect(match.isComplete).toBe(false);
    match = awardRallyPoint(match, "left");
    expect(match.isComplete).toBe(true);
    expect(match.winner).toBe("left");
  });

  it("rejects a hit from the wrong side", () => {
    const result = validateHit({
      playerId: "player-a",
      side: "right",
      shotType: "clear",
      racketPosition: { x: 0, y: 1, z: 1 },
      shuttlePosition: { x: 0, y: 1, z: 1.2 },
      clientTick: 100
    }, {
      expectedSide: "left",
      serverTick: 100,
      maximumTickDifference: 3,
      maximumHitDistance: 0.5,
      playerPosition: { x: 0, y: 1, z: 1 },
      maximumRacketReach: 2
    });

    expect(result).toEqual({ accepted: false, reason: "wrong-side" });
  });
});

describe("ELO rating engine", () => {
  it("awards equal and opposite rating changes for evenly matched players", () => {
    const res = calculateEloUpdate(1200, 1200, 5, 5);
    expect(res.winnerDelta).toBe(16);
    expect(res.loserDelta).toBe(-16);
    expect(res.winnerNewRating).toBe(1216);
    expect(res.loserNewRating).toBe(1184);
  });

  it("awards larger Elo gains for an upset win over a higher-rated opponent", () => {
    const upset = calculateEloUpdate(1000, 1400, 20, 20);
    const expected = calculateEloUpdate(1400, 1000, 20, 20);
    expect(upset.winnerDelta).toBeGreaterThan(expected.winnerDelta);
    expect(upset.winnerNewRating).toBeGreaterThan(1018);
  });

  it("never drops a player's rating below the minimum floor", () => {
    const res = calculateEloUpdate(1400, 100, 20, 20);
    expect(res.loserNewRating).toBe(100);
  });
});
