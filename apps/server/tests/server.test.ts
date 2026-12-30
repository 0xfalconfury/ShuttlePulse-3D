import { describe, expect, it } from "vitest";
import { InMemoryMatchRepository } from "../src/db/repository.js";

describe("MatchRepository & ELO persistence", () => {
  it("upserts players with default 1200 ELO and updates leaderboard after matches", async () => {
    const repo = new InMemoryMatchRepository();
    await repo.init();

    const p1 = await repo.upsertPlayer("p1", "Lin Dan");
    const p2 = await repo.upsertPlayer("p2", "Lee Chong Wei");
    expect(p1.elo).toBe(1200);
    expect(p2.elo).toBe(1200);

    const outcome = await repo.recordMatchResult({
      roomId: "room-001",
      leftPlayerId: "p1",
      leftPlayerName: "Lin Dan",
      rightPlayerId: "p2",
      rightPlayerName: "Lee Chong Wei",
      leftScore: 21,
      rightScore: 18,
      winnerSide: "left",
      durationSeconds: 310
    });

    expect(outcome.eloChanges.left.delta).toBeGreaterThan(0);
    expect(outcome.eloChanges.right.delta).toBeLessThan(0);
    expect(outcome.match.winnerSide).toBe("left");

    const leaderboard = await repo.getLeaderboard(10);
    expect(leaderboard[0]?.id).toBe("p1");
    expect(leaderboard[0]?.wins).toBe(1);
    expect(leaderboard[0]?.winRate).toBe(100);
    expect(leaderboard[1]?.id).toBe("p2");
    expect(leaderboard[1]?.losses).toBe(1);

    const history = await repo.getRecentMatches(10, "p1");
    expect(history).toHaveLength(1);
    expect(history[0]?.leftScore).toBe(21);
    expect(history[0]?.rightScore).toBe(18);
  });
});
