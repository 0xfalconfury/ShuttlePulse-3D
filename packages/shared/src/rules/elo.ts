export interface EloUpdateResult {
  winnerNewRating: number;
  loserNewRating: number;
  winnerDelta: number;
  loserDelta: number;
  expectedWinnerScore: number;
}

export const ELO_CONFIG = {
  initialRating: 1200,
  kFactorProvisional: 32,
  kFactorEstablished: 24,
  provisionalMatchThreshold: 15,
  minimumRating: 100
} as const;

export function expectedWinProbability(ratingA: number, ratingB: number): number {
  return 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
}

/**
 * Computes deterministic Elo rating updates after a completed badminton match.
 */
export function calculateEloUpdate(
  winnerRating: number,
  loserRating: number,
  winnerMatchesPlayed = 0,
  loserMatchesPlayed = 0
): EloUpdateResult {
  const expectedWinner = expectedWinProbability(winnerRating, loserRating);
  const expectedLoser = 1 - expectedWinner;

  const kWinner =
    winnerMatchesPlayed < ELO_CONFIG.provisionalMatchThreshold
      ? ELO_CONFIG.kFactorProvisional
      : ELO_CONFIG.kFactorEstablished;
  const kLoser =
    loserMatchesPlayed < ELO_CONFIG.provisionalMatchThreshold
      ? ELO_CONFIG.kFactorProvisional
      : ELO_CONFIG.kFactorEstablished;

  const winnerDelta = Math.max(1, Math.round(kWinner * (1 - expectedWinner)));
  const loserDelta = -Math.max(1, Math.round(kLoser * expectedLoser));

  const winnerNewRating = Math.max(ELO_CONFIG.minimumRating, winnerRating + winnerDelta);
  const loserNewRating = Math.max(ELO_CONFIG.minimumRating, loserRating + loserDelta);

  return {
    winnerNewRating,
    loserNewRating,
    winnerDelta,
    loserDelta,
    expectedWinnerScore: expectedWinner
  };
}
