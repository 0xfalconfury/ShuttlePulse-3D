import crypto from "node:crypto";
import { Pool } from "pg";
import { ELO_CONFIG, calculateEloUpdate } from "@shuttlepulse/shared";
function toProfileDto(row) {
    return {
        id: row.id,
        displayName: row.display_name,
        elo: row.elo,
        wins: row.wins,
        losses: row.losses,
        matchesPlayed: row.matches_played,
        winRate: row.matches_played > 0 ? Math.round((row.wins / row.matches_played) * 1000) / 10 : 0
    };
}
const SCHEMA_STATEMENTS = [
    `CREATE TABLE IF NOT EXISTS players (
    id TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    elo INTEGER NOT NULL DEFAULT 1200,
    wins INTEGER NOT NULL DEFAULT 0,
    losses INTEGER NOT NULL DEFAULT 0,
    matches_played INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
    `CREATE INDEX IF NOT EXISTS idx_players_elo ON players (elo DESC, wins DESC)`,
    `CREATE TABLE IF NOT EXISTS matches (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL,
    left_player_id TEXT NOT NULL REFERENCES players(id),
    left_player_name TEXT NOT NULL,
    right_player_id TEXT NOT NULL REFERENCES players(id),
    right_player_name TEXT NOT NULL,
    left_score INTEGER NOT NULL,
    right_score INTEGER NOT NULL,
    winner_side TEXT NOT NULL CHECK (winner_side IN ('left', 'right')),
    left_elo_delta INTEGER NOT NULL,
    right_elo_delta INTEGER NOT NULL,
    duration_seconds INTEGER NOT NULL,
    played_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
    `CREATE INDEX IF NOT EXISTS idx_matches_played_at ON matches (played_at DESC)`
];
export class PostgresMatchRepository {
    storageKind = "postgres";
    pool;
    constructor(databaseUrl) {
        this.pool = new Pool({ connectionString: databaseUrl });
    }
    async init() {
        const client = await this.pool.connect();
        try {
            for (const stmt of SCHEMA_STATEMENTS) {
                await client.query(stmt);
            }
        }
        finally {
            client.release();
        }
    }
    async upsertPlayer(id, displayName) {
        const cleanName = displayName.trim().slice(0, 32) || "Player";
        const result = await this.pool.query(`INSERT INTO players (id, display_name, elo)
       VALUES ($1, $2, $3)
       ON CONFLICT (id) DO UPDATE SET
         display_name = EXCLUDED.display_name,
         updated_at = NOW()
       RETURNING id, display_name, elo, wins, losses, matches_played`, [id, cleanName, ELO_CONFIG.initialRating]);
        return toProfileDto(result.rows[0]);
    }
    async getPlayer(id) {
        const result = await this.pool.query(`SELECT id, display_name, elo, wins, losses, matches_played FROM players WHERE id = $1`, [id]);
        return result.rows[0] ? toProfileDto(result.rows[0]) : null;
    }
    async getLeaderboard(limit = 25) {
        const capped = Math.max(1, Math.min(100, limit));
        const result = await this.pool.query(`SELECT id, display_name, elo, wins, losses, matches_played
       FROM players
       ORDER BY elo DESC, wins DESC, updated_at DESC
       LIMIT $1`, [capped]);
        return result.rows.map(toProfileDto);
    }
    async getRecentMatches(limit = 20, playerId) {
        const capped = Math.max(1, Math.min(100, limit));
        const result = playerId
            ? await this.pool.query(`SELECT * FROM matches
           WHERE left_player_id = $1 OR right_player_id = $1
           ORDER BY played_at DESC
           LIMIT $2`, [playerId, capped])
            : await this.pool.query(`SELECT * FROM matches ORDER BY played_at DESC LIMIT $1`, [capped]);
        return result.rows.map((r) => ({
            id: r.id,
            roomId: r.room_id,
            leftPlayerId: r.left_player_id,
            leftPlayerName: r.left_player_name,
            rightPlayerId: r.right_player_id,
            rightPlayerName: r.right_player_name,
            leftScore: r.left_score,
            rightScore: r.right_score,
            winnerSide: r.winner_side,
            leftEloDelta: r.left_elo_delta,
            rightEloDelta: r.right_elo_delta,
            durationSeconds: r.duration_seconds,
            playedAt: new Date(r.played_at).toISOString()
        }));
    }
    async recordMatchResult(input) {
        const client = await this.pool.connect();
        try {
            await client.query("BEGIN");
            await client.query(`INSERT INTO players (id, display_name, elo) VALUES ($1, $2, $3)
         ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name`, [input.leftPlayerId, input.leftPlayerName, ELO_CONFIG.initialRating]);
            await client.query(`INSERT INTO players (id, display_name, elo) VALUES ($1, $2, $3)
         ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name`, [input.rightPlayerId, input.rightPlayerName, ELO_CONFIG.initialRating]);
            const leftRes = await client.query(`SELECT elo, matches_played FROM players WHERE id = $1 FOR UPDATE`, [input.leftPlayerId]);
            const rightRes = await client.query(`SELECT elo, matches_played FROM players WHERE id = $1 FOR UPDATE`, [input.rightPlayerId]);
            const leftOld = Number(leftRes.rows[0].elo);
            const leftMatches = Number(leftRes.rows[0].matches_played);
            const rightOld = Number(rightRes.rows[0].elo);
            const rightMatches = Number(rightRes.rows[0].matches_played);
            const leftWon = input.winnerSide === "left";
            const elo = leftWon
                ? calculateEloUpdate(leftOld, rightOld, leftMatches, rightMatches)
                : calculateEloUpdate(rightOld, leftOld, rightMatches, leftMatches);
            const leftNew = leftWon ? elo.winnerNewRating : elo.loserNewRating;
            const rightNew = leftWon ? elo.loserNewRating : elo.winnerNewRating;
            const leftDelta = leftWon ? elo.winnerDelta : elo.loserDelta;
            const rightDelta = leftWon ? elo.loserDelta : elo.winnerDelta;
            await client.query(`UPDATE players
         SET elo = $2,
             wins = wins + $3,
             losses = losses + $4,
             matches_played = matches_played + 1,
             updated_at = NOW()
         WHERE id = $1`, [input.leftPlayerId, leftNew, leftWon ? 1 : 0, leftWon ? 0 : 1]);
            await client.query(`UPDATE players
         SET elo = $2,
             wins = wins + $3,
             losses = losses + $4,
             matches_played = matches_played + 1,
             updated_at = NOW()
         WHERE id = $1`, [input.rightPlayerId, rightNew, leftWon ? 0 : 1, leftWon ? 1 : 0]);
            const matchId = crypto.randomUUID();
            const playedAt = new Date().toISOString();
            await client.query(`INSERT INTO matches (
           id, room_id, left_player_id, left_player_name, right_player_id, right_player_name,
           left_score, right_score, winner_side, left_elo_delta, right_elo_delta, duration_seconds, played_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`, [
                matchId,
                input.roomId,
                input.leftPlayerId,
                input.leftPlayerName,
                input.rightPlayerId,
                input.rightPlayerName,
                input.leftScore,
                input.rightScore,
                input.winnerSide,
                leftDelta,
                rightDelta,
                Math.max(0, Math.round(input.durationSeconds)),
                playedAt
            ]);
            await client.query("COMMIT");
            return {
                match: {
                    id: matchId,
                    roomId: input.roomId,
                    leftPlayerId: input.leftPlayerId,
                    leftPlayerName: input.leftPlayerName,
                    rightPlayerId: input.rightPlayerId,
                    rightPlayerName: input.rightPlayerName,
                    leftScore: input.leftScore,
                    rightScore: input.rightScore,
                    winnerSide: input.winnerSide,
                    leftEloDelta: leftDelta,
                    rightEloDelta: rightDelta,
                    durationSeconds: Math.max(0, Math.round(input.durationSeconds)),
                    playedAt
                },
                eloChanges: {
                    left: { oldRating: leftOld, newRating: leftNew, delta: leftDelta },
                    right: { oldRating: rightOld, newRating: rightNew, delta: rightDelta }
                }
            };
        }
        catch (err) {
            await client.query("ROLLBACK");
            throw err;
        }
        finally {
            client.release();
        }
    }
    async close() {
        await this.pool.end();
    }
}
export class InMemoryMatchRepository {
    storageKind = "memory";
    players = new Map();
    matches = [];
    async init() {
        // No external setup needed
    }
    async upsertPlayer(id, displayName) {
        const cleanName = displayName.trim().slice(0, 32) || "Player";
        const existing = this.players.get(id);
        if (existing) {
            existing.display_name = cleanName;
            return toProfileDto(existing);
        }
        const created = {
            id,
            display_name: cleanName,
            elo: ELO_CONFIG.initialRating,
            wins: 0,
            losses: 0,
            matches_played: 0
        };
        this.players.set(id, created);
        return toProfileDto(created);
    }
    async getPlayer(id) {
        const p = this.players.get(id);
        return p ? toProfileDto(p) : null;
    }
    async getLeaderboard(limit = 25) {
        const capped = Math.max(1, Math.min(100, limit));
        return [...this.players.values()]
            .sort((a, b) => b.elo - a.elo || b.wins - a.wins)
            .slice(0, capped)
            .map(toProfileDto);
    }
    async getRecentMatches(limit = 20, playerId) {
        const capped = Math.max(1, Math.min(100, limit));
        const filtered = playerId
            ? this.matches.filter((m) => m.leftPlayerId === playerId || m.rightPlayerId === playerId)
            : this.matches;
        return filtered.slice(0, capped);
    }
    async recordMatchResult(input) {
        await this.upsertPlayer(input.leftPlayerId, input.leftPlayerName);
        await this.upsertPlayer(input.rightPlayerId, input.rightPlayerName);
        const left = this.players.get(input.leftPlayerId);
        const right = this.players.get(input.rightPlayerId);
        const leftOld = left.elo;
        const rightOld = right.elo;
        const leftWon = input.winnerSide === "left";
        const elo = leftWon
            ? calculateEloUpdate(leftOld, rightOld, left.matches_played, right.matches_played)
            : calculateEloUpdate(rightOld, leftOld, right.matches_played, left.matches_played);
        const leftNew = leftWon ? elo.winnerNewRating : elo.loserNewRating;
        const rightNew = leftWon ? elo.loserNewRating : elo.winnerNewRating;
        const leftDelta = leftWon ? elo.winnerDelta : elo.loserDelta;
        const rightDelta = leftWon ? elo.loserDelta : elo.winnerDelta;
        left.elo = leftNew;
        left.wins += leftWon ? 1 : 0;
        left.losses += leftWon ? 0 : 1;
        left.matches_played += 1;
        right.elo = rightNew;
        right.wins += leftWon ? 0 : 1;
        right.losses += leftWon ? 1 : 0;
        right.matches_played += 1;
        const record = {
            id: crypto.randomUUID(),
            roomId: input.roomId,
            leftPlayerId: input.leftPlayerId,
            leftPlayerName: input.leftPlayerName,
            rightPlayerId: input.rightPlayerId,
            rightPlayerName: input.rightPlayerName,
            leftScore: input.leftScore,
            rightScore: input.rightScore,
            winnerSide: input.winnerSide,
            leftEloDelta: leftDelta,
            rightEloDelta: rightDelta,
            durationSeconds: Math.max(0, Math.round(input.durationSeconds)),
            playedAt: new Date().toISOString()
        };
        this.matches.unshift(record);
        return {
            match: record,
            eloChanges: {
                left: { oldRating: leftOld, newRating: leftNew, delta: leftDelta },
                right: { oldRating: rightOld, newRating: rightNew, delta: rightDelta }
            }
        };
    }
    async close() {
        // Nothing to close
    }
}
export async function createMatchRepository(databaseUrl) {
    if (databaseUrl) {
        const pgRepo = new PostgresMatchRepository(databaseUrl);
        try {
            await pgRepo.init();
            console.log("[db] Connected to PostgreSQL and ensured schema.");
            return pgRepo;
        }
        catch (err) {
            console.warn("[db] PostgreSQL unavailable, falling back to in-memory repository:", err instanceof Error ? err.message : err);
            await pgRepo.close().catch(() => { });
        }
    }
    const memRepo = new InMemoryMatchRepository();
    await memRepo.init();
    console.log("[db] Running with in-memory match & ELO repository.");
    return memRepo;
}
//# sourceMappingURL=repository.js.map