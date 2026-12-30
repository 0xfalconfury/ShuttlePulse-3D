export type PlayerSide = "left" | "right";

export interface MatchState {
  scores: Record<PlayerSide, number>;
  servingSide: PlayerSide;
  lastRallyWinner: PlayerSide | null;
  rallyCount: number;
  isComplete: boolean;
  winner: PlayerSide | null;
}

export const MATCH_RULES = {
  pointsToWin: 21,
  minimumWinningLead: 2,
  maximumPoints: 30
} as const;

export function createInitialMatchState(
  firstServer: PlayerSide = "left"
): MatchState {
  return {
    scores: { left: 0, right: 0 },
    servingSide: firstServer,
    lastRallyWinner: null,
    rallyCount: 0,
    isComplete: false,
    winner: null
  };
}

export function awardRallyPoint(
  match: MatchState,
  rallyWinner: PlayerSide
): MatchState {
  if (match.isComplete) {
    throw new Error("Cannot award a point after the match is complete.");
  }

  const scores = { ...match.scores };
  scores[rallyWinner] += 1;

  const winnerScore = scores[rallyWinner];
  const opponent: PlayerSide = rallyWinner === "left" ? "right" : "left";
  const scoreLead = winnerScore - scores[opponent];
  const hasWonByLead = winnerScore >= MATCH_RULES.pointsToWin
    && scoreLead >= MATCH_RULES.minimumWinningLead;
  const hasReachedCap = winnerScore >= MATCH_RULES.maximumPoints;

  return {
    scores,
    servingSide: rallyWinner,
    lastRallyWinner: rallyWinner,
    rallyCount: match.rallyCount + 1,
    isComplete: hasWonByLead || hasReachedCap,
    winner: hasWonByLead || hasReachedCap ? rallyWinner : null
  };
}
