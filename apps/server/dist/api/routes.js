import express from "express";
export function createApiRouter(repo) {
    const router = express.Router();
    const startedAt = Date.now();
    router.get("/health", (_req, res) => {
        res.json({
            status: "ok",
            storage: repo.storageKind,
            uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000)
        });
    });
    router.get("/api/leaderboard", async (req, res) => {
        try {
            const limit = Number(req.query.limit ?? 25);
            const players = await repo.getLeaderboard(Number.isFinite(limit) ? limit : 25);
            res.json({ players });
        }
        catch (err) {
            res.status(500).json({ error: err instanceof Error ? err.message : "Failed to fetch leaderboard" });
        }
    });
    router.get("/api/matches", async (req, res) => {
        try {
            const limit = Number(req.query.limit ?? 20);
            const playerId = typeof req.query.playerId === "string" ? req.query.playerId : undefined;
            const matches = await repo.getRecentMatches(Number.isFinite(limit) ? limit : 20, playerId);
            res.json({ matches });
        }
        catch (err) {
            res.status(500).json({ error: err instanceof Error ? err.message : "Failed to fetch matches" });
        }
    });
    router.get("/api/players/:id", async (req, res) => {
        try {
            const profile = await repo.getPlayer(req.params.id);
            if (!profile) {
                res.status(404).json({ error: "Player not found" });
                return;
            }
            const matches = await repo.getRecentMatches(15, profile.id);
            res.json({ profile, matches });
        }
        catch (err) {
            res.status(500).json({ error: err instanceof Error ? err.message : "Failed to fetch player" });
        }
    });
    router.post("/api/players", async (req, res) => {
        try {
            const { id, displayName } = req.body;
            if (!id || typeof id !== "string") {
                res.status(400).json({ error: "Missing player id" });
                return;
            }
            const profile = await repo.upsertPlayer(id, typeof displayName === "string" ? displayName : "Player");
            res.json({ profile });
        }
        catch (err) {
            res.status(500).json({ error: err instanceof Error ? err.message : "Failed to upsert player" });
        }
    });
    return router;
}
//# sourceMappingURL=routes.js.map