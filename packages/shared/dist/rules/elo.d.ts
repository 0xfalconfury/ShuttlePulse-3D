export interface EloUpdateResult {
    winnerNewRating: number;
    loserNewRating: number;
    winnerDelta: number;
    loserDelta: number;
    expectedWinnerScore: number;
}
export declare const ELO_CONFIG: {
    readonly initialRating: 1200;
    readonly kFactorProvisional: 32;
    readonly kFactorEstablished: 24;
    readonly provisionalMatchThreshold: 15;
    readonly minimumRating: 100;
};
export declare function expectedWinProbability(ratingA: number, ratingB: number): number;
/**
 * Computes deterministic Elo rating updates after a completed badminton match.
 */
export declare function calculateEloUpdate(winnerRating: number, loserRating: number, winnerMatchesPlayed?: number, loserMatchesPlayed?: number): EloUpdateResult;
//# sourceMappingURL=elo.d.ts.map