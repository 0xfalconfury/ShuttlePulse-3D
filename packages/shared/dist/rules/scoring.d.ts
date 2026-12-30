export type PlayerSide = "left" | "right";
export interface MatchState {
    scores: Record<PlayerSide, number>;
    servingSide: PlayerSide;
    lastRallyWinner: PlayerSide | null;
    rallyCount: number;
    isComplete: boolean;
    winner: PlayerSide | null;
}
export declare const MATCH_RULES: {
    readonly pointsToWin: 21;
    readonly minimumWinningLead: 2;
    readonly maximumPoints: 30;
};
export declare function createInitialMatchState(firstServer?: PlayerSide): MatchState;
export declare function awardRallyPoint(match: MatchState, rallyWinner: PlayerSide): MatchState;
//# sourceMappingURL=scoring.d.ts.map