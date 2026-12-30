import type { Vector3 } from "../physics/vector.js";
import type { ShuttleState } from "../physics/shuttle-state.js";
import type { MatchState, PlayerSide } from "../rules/scoring.js";
import type { ShotType } from "../rules/hit-validation.js";
import type { ContactQuality } from "../physics/racket-impact.js";
export interface PlayerInputMessage {
    sequence: number;
    clientTick: number;
    movement: {
        forward: number;
        right: number;
    };
    aimDirection: Vector3;
    aimX: number;
    power: number;
    sprint: boolean;
    jumpPressed: boolean;
    lungePressed: boolean;
    shot: ShotType | null;
}
export interface PlayerSnapshot {
    playerId: string;
    displayName: string;
    elo: number;
    side: PlayerSide;
    position: Vector3;
    velocity: Vector3;
    isGrounded: boolean;
    isSprinting: boolean;
    lungeTimer: number;
    stamina: number;
    lastProcessedInputSequence: number;
}
export interface ServerSnapshot {
    serverTick: number;
    players: PlayerSnapshot[];
    shuttle: ShuttleState;
    match: MatchState;
    pointResetSeconds: number;
    pointResetBanner: string | null;
    lastHitterSide: PlayerSide;
}
export type ServerEvent = {
    type: "player-joined";
    playerId: string;
    displayName: string;
    elo: number;
    side: PlayerSide;
} | {
    type: "player-left";
    playerId: string;
} | {
    type: "shot-accepted";
    playerId: string;
    side: PlayerSide;
    shot: ShotType;
    contactQuality: ContactQuality;
    speedKmh: number;
    isBackhand: boolean;
    isLongReach: boolean;
    contactPoint: Vector3;
    tick: number;
} | {
    type: "shot-rejected";
    playerId: string;
    reason: string;
} | {
    type: "net-cord";
    position: Vector3;
    crossedOver: boolean;
} | {
    type: "rally-ended";
    winner: PlayerSide;
    reason: string;
    landingPosition?: Vector3;
    isIn?: boolean;
    match: MatchState;
} | {
    type: "match-ended";
    winner: PlayerSide;
    finalScore: MatchState["scores"];
    eloChanges?: Record<PlayerSide, {
        oldRating: number;
        newRating: number;
        delta: number;
    }>;
};
export interface PlayerProfileDto {
    id: string;
    displayName: string;
    elo: number;
    wins: number;
    losses: number;
    matchesPlayed: number;
    winRate: number;
}
export interface MatchRecordDto {
    id: string;
    roomId: string;
    leftPlayerId: string;
    leftPlayerName: string;
    rightPlayerId: string;
    rightPlayerName: string;
    leftScore: number;
    rightScore: number;
    winnerSide: PlayerSide;
    leftEloDelta: number;
    rightEloDelta: number;
    durationSeconds: number;
    playedAt: string;
}
export interface MatchmakingJoinOptions {
    playerId: string;
    displayName: string;
    elo?: number;
    roomCode?: string;
}
//# sourceMappingURL=messages.d.ts.map