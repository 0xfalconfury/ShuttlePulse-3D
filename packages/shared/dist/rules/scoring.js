export const MATCH_RULES = {
    pointsToWin: 21,
    minimumWinningLead: 2,
    maximumPoints: 30
};
export function createInitialMatchState(firstServer = "left") {
    return {
        scores: { left: 0, right: 0 },
        servingSide: firstServer,
        lastRallyWinner: null,
        rallyCount: 0,
        isComplete: false,
        winner: null
    };
}
export function awardRallyPoint(match, rallyWinner) {
    if (match.isComplete) {
        throw new Error("Cannot award a point after the match is complete.");
    }
    const scores = { ...match.scores };
    scores[rallyWinner] += 1;
    const winnerScore = scores[rallyWinner];
    const opponent = rallyWinner === "left" ? "right" : "left";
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
//# sourceMappingURL=scoring.js.map